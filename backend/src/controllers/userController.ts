/**
 * User Controller
 * Handles user profile, privacy settings, and social features
 */

import { Response } from 'express';
import * as crypto from 'crypto';
import { supabase } from '../config/supabase.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getAppleTransaction, isAppleAppStoreApiConfigured, decodeAppleTransactionJws } from '../services/appleAppStoreApi.js';
import { getSubscriptionV2, isGooglePlayApiConfigured, acknowledgeSubscription } from '../services/googlePlayApi.js';
import { recordSubscriptionEvent } from '../services/subscriptionAudit.js';
import { isMissingChangedAtColumn, resolveSettingsWrite } from '../services/settingsChangedAt.js';
import { captureMessage } from '../config/sentry.js';
import {
  invalidateUserPlan,
  normalizePlanId,
  UNLIMITED_PLAN_USER_IDS,
  featureUsagePeriod,
  featureUsagePeriodStart,
  usagePeriodStart,
  type PlanId,
} from '../utils/userTier.js';
import { getStoreProductId } from '../utils/storeProducts.js';
import { removeUserPhotoFolder } from '../photo/folder.js';
import { premiumWeekEndsAt } from '../utils/featureGift.js';
import { hasTrainerSponsor } from '../utils/trainerSponsor.js';

/**
 * How long after the sign-up trigger made an account's settings row the
 * sign-up context is still accepted. Matches the default lifetime of a Supabase
 * confirmation link, so an email sign-up confirmed the next day still counts.
 */
export const SIGNUP_CONTEXT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Mint a Google Play Developer API OAuth2 access token from a service-account
 * key (RS256 JWT bearer flow). Uses Node's built-in crypto so we don't pull in
 * `googleapis` just for one call.
 *
 * @param sa Parsed service account JSON ({ client_email, private_key, ... }).
 * @returns Bearer access token string.
 */
async function fetchGoogleAccessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };
  const b64url = (s: string | Buffer) =>
    (Buffer.isBuffer(s) ? s : Buffer.from(s)).toString('base64')
      .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claim))}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = b64url(signer.sign(sa.private_key));
  const jwt = `${unsigned}.${signature}`;

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }).toString(),
  });
  if (!r.ok) {
    throw new Error(`Google token endpoint ${r.status}: ${await r.text().catch(() => '')}`);
  }
  const json = (await r.json()) as { access_token?: string };
  if (!json.access_token) throw new Error('No access_token in response');
  return json.access_token;
}

/**
 * Statuses that mean the store relationship is over. `cancelled` is in here
 * because that is what a refund or a revoke is recorded as, but it also covers
 * plain auto-renew-off — so it only counts once the paid period has actually
 * elapsed, which is what the caller checks next. `past_due` (a renewal that
 * was not paid) keeps access only while its period runs, so it is judged the
 * same way.
 */
const TERMINAL_SUBSCRIPTION_STATUSES = ['expired', 'cancelled', 'past_due'];

/**
 * Safety net for the store webhook we never received.
 *
 * ASN2 / RTDN revoke `plan_id` the moment a subscription ends, but a webhook
 * that arrives while the server is down is gone for good — Apple and Google
 * eventually stop retrying — and the account would keep its paid plan forever.
 * So on the way in, if the stored subscription is terminal and its period is
 * behind us, the entitlement goes with it.
 *
 * @returns true when the plan was downgraded, so the caller can stop treating
 *          the user as paid for the rest of the request.
 */
async function reconcileTerminalSubscription(userId: string): Promise<boolean> {
  try {
    const { data } = await supabase
      .from('subscriptions')
      .select('status, current_period_end')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    // No row at all means the plan came from somewhere other than a store
    // purchase (promo, manual grant, family seat). Not ours to revoke.
    if (!data || !TERMINAL_SUBSCRIPTION_STATUSES.includes(data.status)) return false;

    const periodEnd = data.current_period_end ? Date.parse(data.current_period_end) : NaN;
    if (!Number.isFinite(periodEnd) || periodEnd > Date.now()) return false;

    const { error } = await supabase
      .from('user_settings')
      .update({ plan_id: 'free' })
      .eq('user_id', userId);
    if (error) {
      console.error('[reconcileTerminalSubscription] Failed to downgrade:', error);
      return false;
    }
    invalidateUserPlan(userId);
    console.warn(
      `[reconcileTerminalSubscription] Downgraded userId=${userId} to free: status=${data.status} periodEnd=${data.current_period_end}`,
    );
    return true;
  } catch (err) {
    console.error('[reconcileTerminalSubscription] Error:', err);
    return false;
  }
}

export const userController = {
  // Get current user profile
  getProfile: async (req: AuthRequest, res: Response) => {
    try {
      // First, try to get the user profile
      let { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', req.user!.id)
        .single();

      // If user doesn't exist in public.users table, create it
      if (error && error.code === 'PGRST116') {
        // User record doesn't exist, create it with data from auth.users
        const { data: newUser, error: insertError } = await supabase
          .from('users')
          .insert({
            id: req.user!.id,
            email: req.user!.email || '',
            full_name: req.user!.email?.split('@')[0] || 'User',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (insertError) throw insertError;
        data = newUser;

        // Also create default user settings for the new user
        try {
          await supabase
            .from('user_settings')
            .insert({
              user_id: req.user!.id,
              // NULL, not 'en': "has not chosen yet" has to be distinguishable
              // from "chose English", or the app adopts a language nobody
              // picked and notifications go out in it. Every reader of this
              // column already falls back to 'en' when it is empty.
              language: null,
              units: 'metric',
              holo_tone: 'caring',
              notifications_enabled: true,
              days_before_expiry: 2,
              appearance: 'system',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
        } catch (settingsError) {
          // Log but don't fail - settings can be created later
          console.warn('Failed to create default user settings:', settingsError);
        }
      } else if (error) {
        // Some other error occurred
        throw error;
      }

      res.json({
        success: true,
        data,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch profile',
      });
    }
  },

  // Get public user profile by username or id
  getPublicProfile: async (req: AuthRequest, res: Response) => {
    try {
      const { username, userId } = req.query;

      let query = supabase
        .from('users')
        .select('id, username, full_name, avatar_url, bio, is_public, created_at')
        .eq('is_public', true);

      if (username) {
        query = query.eq('username', username);
      } else if (userId) {
        query = query.eq('id', userId);
      } else {
        return res.status(400).json({
          success: false,
          message: 'Username or userId is required',
        });
      }

      const { data, error } = await query.single();

      if (error) throw error;

      // Get follower/following counts
      const [followersResult, followingResult] = await Promise.all([
        supabase
          .from('user_follows')
          .select('id', { count: 'exact', head: true })
          .eq('following_id', data.id),
        supabase
          .from('user_follows')
          .select('id', { count: 'exact', head: true })
          .eq('follower_id', data.id),
      ]);

      // Check if current user follows this user
      let isFollowing = false;
      if (req.user) {
        const { data: followData } = await supabase
          .from('user_follows')
          .select('id')
          .eq('follower_id', req.user.id)
          .eq('following_id', data.id)
          .single();
        isFollowing = !!followData;
      }

      res.json({
        success: true,
        data: {
          ...data,
          followersCount: followersResult.count || 0,
          followingCount: followingResult.count || 0,
          isFollowing,
        },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch profile',
      });
    }
  },

  // Update user profile
  updateProfile: async (req: AuthRequest, res: Response) => {
    try {
      const { full_name, avatar_url, bio, username, is_public } = req.body;

      // Validate username if provided
      if (username !== undefined && username !== null) {
        const trimmedUsername = username.trim().toLowerCase();
        
        // Validate username format
        if (trimmedUsername.length > 0) {
          if (trimmedUsername.length < 3 || trimmedUsername.length > 30) {
            return res.status(400).json({
              success: false,
              message: 'Username must be between 3 and 30 characters',
            });
          }
          
          if (!/^[a-z0-9_-]+$/.test(trimmedUsername)) {
            return res.status(400).json({
              success: false,
              message: 'Username can only contain letters, numbers, underscores, and hyphens',
            });
          }

          // Check if username is already taken by another user
          const { data: existingUser, error: checkError } = await supabase
            .from('users')
            .select('id')
            .eq('username', trimmedUsername)
            .neq('id', req.user!.id)
            .single();

          if (checkError && checkError.code !== 'PGRST116') {
            throw checkError;
          }

          if (existingUser) {
            return res.status(400).json({
              success: false,
              message: 'This username is already taken',
            });
          }
        }
      }

      const updates: any = {};
      if (full_name !== undefined) updates.full_name = full_name;
      if (avatar_url !== undefined) updates.avatar_url = avatar_url;
      if (bio !== undefined) updates.bio = bio;
      if (username !== undefined) {
        updates.username = username && username.trim().length > 0 
          ? username.trim().toLowerCase() 
          : null;
      }
      if (is_public !== undefined) updates.is_public = is_public;

      const { data, error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', req.user!.id)
        .select()
        .single();

      if (error) {
        // Check for unique constraint violation
        if (error.code === '23505' || error.message.includes('unique') || error.message.includes('duplicate')) {
          return res.status(400).json({
            success: false,
            message: 'This username is already taken',
          });
        }
        throw error;
      }

      res.json({
        success: true,
        data,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to update profile',
      });
    }
  },

  // Follow a user
  followUser: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.body;

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: 'UserId is required',
        });
      }

      if (userId === req.user!.id) {
        return res.status(400).json({
          success: false,
          message: 'Cannot follow yourself',
        });
      }

      // Check if user exists and is public
      const { data: targetUser, error: userError } = await supabase
        .from('users')
        .select('id, is_public')
        .eq('id', userId)
        .single();

      if (userError || !targetUser) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      // Check if already following
      const { data: existingFollow } = await supabase
        .from('user_follows')
        .select('id')
        .eq('follower_id', req.user!.id)
        .eq('following_id', userId)
        .single();

      if (existingFollow) {
        return res.status(400).json({
          success: false,
          message: 'Already following this user',
        });
      }

      const { data, error } = await supabase
        .from('user_follows')
        .insert({
          follower_id: req.user!.id,
          following_id: userId,
        })
        .select()
        .single();

      if (error) throw error;

      res.json({
        success: true,
        data,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to follow user',
      });
    }
  },

  // Unfollow a user
  unfollowUser: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.params;

      const { error } = await supabase
        .from('user_follows')
        .delete()
        .eq('follower_id', req.user!.id)
        .eq('following_id', userId);

      if (error) throw error;

      res.json({
        success: true,
        message: 'Unfollowed successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to unfollow user',
      });
    }
  },

  // Get followers list
  getFollowers: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const targetUserId = userId || req.user!.id;

      const { data, error } = await supabase
        .from('user_follows')
        .select(`
          follower_id,
          created_at,
          follower:users!user_follows_follower_id_fkey(id, username, full_name, avatar_url, is_public)
        `)
        .eq('following_id', targetUserId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      res.json({
        success: true,
        data: data.map((item: any) => ({
          ...item.follower,
          followedAt: item.created_at,
        })),
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch followers',
      });
    }
  },

  // Get following list
  getFollowing: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const targetUserId = userId || req.user!.id;

      const { data, error } = await supabase
        .from('user_follows')
        .select(`
          following_id,
          created_at,
          following:users!user_follows_following_id_fkey(id, username, full_name, avatar_url, is_public)
        `)
        .eq('follower_id', targetUserId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      res.json({
        success: true,
        data: data.map((item: any) => ({
          ...item.following,
          followedAt: item.created_at,
        })),
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch following',
      });
    }
  },

  // Search public users
  searchUsers: async (req: AuthRequest, res: Response) => {
    try {
      const { q } = req.query;
      const limit = parseInt(req.query.limit as string) || 20;

      if (!q || typeof q !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Search query is required',
        });
      }

      const { data, error } = await supabase
        .from('users')
        .select('id, username, full_name, avatar_url, bio, is_public')
        .eq('is_public', true)
        .or(`username.ilike.%${q}%,full_name.ilike.%${q}%`)
        .limit(limit);

      if (error) throw error;

      res.json({
        success: true,
        data,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to search users',
      });
    }
  },

  // Get user settings
  getSettings: async (req: AuthRequest, res: Response) => {
    try {
      const { data, error } = await supabase
        .from('user_settings')
        .select('*')
        .eq('user_id', req.user!.id)
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
        throw error;
      }

      res.json({
        success: true,
        data: data || null,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch settings',
      });
    }
  },

  // Update user settings
  updateSettings: async (req: AuthRequest, res: Response) => {
    try {
      const {
        diet_type,
        allergies,
        disliked_ingredients,
        weekly_budget,
        currency,
        units,
        country,
        holo_tone,
        holo_voice,
        notifications_enabled,
        notification_prefs,
        brief_time,
        morning_time,
        shopping_time,
        days_before_expiry,
        appearance,
        amount_display_style,
        product_sizes,
        jar_goal,
        jar_goal_currency,
        ai_consent_accepted,
      } = req.body;

      // Build update object
      const updates: any = {};
      if (diet_type !== undefined) updates.diet_type = diet_type;
      if (allergies !== undefined) updates.allergies = allergies;
      if (disliked_ingredients !== undefined) updates.disliked_ingredients = disliked_ingredients;
      if (weekly_budget !== undefined) updates.weekly_budget = weekly_budget;
      if (currency !== undefined) updates.currency = currency;
      // `language` is deliberately not accepted here. The app writes that
      // column from one place — the language picker — and every other path
      // only reads it. When this endpoint could write it too, any screen that
      // posted a settings object it had just fetched wrote the language back,
      // and a stale copy became the user's preference.
      if (units !== undefined) updates.units = units;
      if (country !== undefined) updates.country = country;
      if (holo_tone !== undefined) updates.holo_tone = holo_tone;
      if (holo_voice !== undefined) updates.holo_voice = holo_voice;
      if (notifications_enabled !== undefined) updates.notifications_enabled = notifications_enabled;
      if (notification_prefs !== undefined) updates.notification_prefs = notification_prefs;
      if (brief_time !== undefined) updates.brief_time = brief_time;
      if (morning_time !== undefined) updates.morning_time = morning_time;
      if (shopping_time !== undefined) updates.shopping_time = shopping_time;
      if (days_before_expiry !== undefined) updates.days_before_expiry = days_before_expiry;
      if (appearance !== undefined) updates.appearance = appearance;
      // The app has always sent this; it was dropped here, so the column kept
      // its 'simple' default and every launch reset an "exact" choice.
      if (amount_display_style === 'simple' || amount_display_style === 'exact') {
        updates.amount_display_style = amount_display_style;
      }
      if (product_sizes !== undefined) updates.product_sizes = product_sizes;
      // Holo's jar goal: an amount and its currency together, or both cleared.
      // Anything else is left out, so the columns' check never fails the write.
      if (jar_goal !== undefined || jar_goal_currency !== undefined) {
        if (jar_goal === null && jar_goal_currency === null) {
          updates.jar_goal = null;
          updates.jar_goal_currency = null;
        } else if (
          typeof jar_goal === 'number' && Number.isFinite(jar_goal) && jar_goal > 0 && jar_goal <= 99_999_999.99 &&
          typeof jar_goal_currency === 'string' && /^[A-Z]{3}$/.test(jar_goal_currency)
        ) {
          updates.jar_goal = Math.round(jar_goal * 100) / 100;
          updates.jar_goal_currency = jar_goal_currency;
        }
      }

      // `ai_consent_at` is stamped here rather than accepted from the body: the
      // consent record is only worth keeping if the time on it is the server's.
      // Coerced to a strict boolean so the column keeps its three meanings — a
      // request cannot put NULL back and reset the user to "never asked".
      if (ai_consent_accepted !== undefined) {
        updates.ai_consent_accepted = ai_consent_accepted === true;
        updates.ai_consent_at = new Date().toISOString();
      }

      updates.updated_at = new Date().toISOString();

      // Per-column change times decide which phone's write to a setting is
      // kept. Until that migration has run the column is missing, and writes
      // behave as before.
      let timed = true;
      let existing: { data: any; error: any } = await supabase
        .from('user_settings')
        .select('id, settings_changed_at')
        .eq('user_id', req.user!.id)
        .single();
      if (isMissingChangedAtColumn(existing.error)) {
        timed = false;
        existing = await supabase
          .from('user_settings')
          .select('id')
          .eq('user_id', req.user!.id)
          .single();
      }
      const existingSettings = existing.data;

      let row: Record<string, unknown> = updates;
      if (timed) {
        const write = resolveSettingsWrite(updates, req.body.changed_at, existingSettings?.settings_changed_at, Date.now());
        row = { ...write.apply, settings_changed_at: write.changedAt };
      }

      let result;
      if (existingSettings) {
        // Update existing settings
        const { data, error } = await supabase
          .from('user_settings')
          .update(row)
          .eq('user_id', req.user!.id)
          .select()
          .single();

        if (error) throw error;
        result = data;
      } else {
        // Create new settings
        const { data, error } = await supabase
          .from('user_settings')
          .insert({
            user_id: req.user!.id,
            ...row,
          })
          .select()
          .single();

        if (error) throw error;
        result = data;
      }

      res.json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to update settings',
      });
    }
  },

  /**
   * Where an account was created: the phone's platform and its region as an
   * ISO 3166-1 alpha-2 code. Each column is written only while it is NULL, and
   * only for an account whose settings row (made by the sign-up trigger) is
   * younger than SIGNUP_CONTEXT_WINDOW_MS — a later login never fills in an
   * older account. A value that is not a platform or a two-letter code is
   * dropped, never mapped to a guess.
   */
  recordSignupContext: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const platform = req.body?.platform === 'ios' || req.body?.platform === 'android' ? req.body.platform : null;
      const rawCountry = typeof req.body?.country === 'string' ? req.body.country.trim().toUpperCase() : '';
      const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

      const { data: settings, error: settingsError } = await supabase
        .from('user_settings')
        .select('created_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (settingsError) throw settingsError;
      const createdMs = Date.parse(settings?.created_at ?? '');
      if (!Number.isFinite(createdMs) || Date.now() - createdMs > SIGNUP_CONTEXT_WINDOW_MS) {
        return res.json({ success: true, data: { recorded: [] } });
      }

      const recorded: string[] = [];
      const fillIfEmpty = async (column: 'signup_platform' | 'country', value: string) => {
        const { data, error } = await supabase
          .from('user_settings')
          .update({ [column]: value })
          .eq('user_id', userId)
          .is(column, null)
          .select('user_id');
        if (error) {
          // signup_platform is missing until its migration is applied.
          console.warn(`[recordSignupContext] ${column} not written: ${error.code ?? ''} ${error.message}`);
          return;
        }
        if (data && data.length > 0) recorded.push(column);
      };
      if (platform) await fillIfEmpty('signup_platform', platform);
      if (country) await fillIfEmpty('country', country);

      res.json({ success: true, data: { recorded } });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'Failed to record sign-up context' });
    }
  },

  /**
   * Reports the stored language. It no longer sets one, despite the route name.
   *
   * `user_settings.language` decides what the app is written in and what
   * language a user's push notifications arrive in, so it has exactly one
   * writer: the language picker in the app. When this endpoint could write it
   * too, any caller that posted a language it had merely observed — a request
   * header, a stale copy of the settings — made that the user's stored
   * preference, and the app adopted it on the next launch.
   *
   * Nothing has ever called this: it is absent from the app in every revision
   * in the history. It stays only so the mounted route resolves, and answers
   * with the current value so a caller can still read it.
   */
  setLanguage: async (req: AuthRequest, res: Response) => {
    try {
      const { data, error } = await supabase
        .from('user_settings')
        .select('language')
        .eq('user_id', req.user!.id)
        .maybeSingle();

      if (error) throw error;

      res.json({
        success: true,
        data: { language: data?.language ?? null },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to read language',
      });
    }
  },

  // ─── Subscription endpoints ──────────────────────────────────────────────

  getSubscription: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

      // None of these depend on the plan, so they overlap the plan reads below
      // instead of queueing behind them; this runs on every sign-in and restore.
      const subscriptionRead = (async () => {
        const { data } = await supabase
          .from('subscriptions')
          .select('*')
          .eq('user_id', userId)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        return data as any;
      })().catch(() => null);
      // Any row at all, whatever its status: rows are only written for a
      // verified purchase or a granted plan, never for an abandoned checkout.
      const historyRead = (async () => {
        const { data } = await supabase
          .from('subscriptions')
          .select('id')
          .eq('user_id', userId)
          .limit(1);
        return Array.isArray(data) && data.length > 0;
      })().catch(() => false);
      const usageRead = (async () => {
        const { data } = await supabase
          .from('usage_counters')
          .select('feature_key, count, period, period_start')
          .eq('user_id', userId);
        return data;
      })().catch(() => null);
      const costRead = (async () => {
        const { data } = await supabase.rpc('get_monthly_ai_cost', {
          p_user_id: userId,
          p_period_month: usagePeriodStart('monthly'),
        });
        return parseFloat(data) || 0;
      })().catch(() => 0);

      let planId: PlanId = 'free';
      let premiumTrialActionsRemaining = 0;

      if (UNLIMITED_PLAN_USER_IDS.includes(userId)) {
        planId = 'premium';
      } else {
        // Try plan_id column; fall back to is_premium if column doesn't exist
        try {
          const { data: settings } = await supabase
            .from('user_settings')
            .select('plan_id, premium_trial_actions_remaining, is_premium')
            .eq('user_id', userId)
            .single();

          if (settings) {
            if (settings.plan_id && settings.plan_id !== 'free') {
              // Stored value may name a retired tier, so map it before it is
              // returned to the client and used for gating.
              planId = normalizePlanId(settings.plan_id);
            } else if (settings.is_premium) {
              planId = 'premium';
            }
            premiumTrialActionsRemaining = settings.premium_trial_actions_remaining ?? 0;
          }
        } catch {
          // plan_id column may not exist yet — try is_premium only
          try {
            const { data: fallback } = await supabase
              .from('user_settings')
              .select('is_premium')
              .eq('user_id', userId)
              .single();
            if (fallback?.is_premium) planId = 'premium';
          } catch {}
        }
      }

      // The client calls this on every sign-in and session restore, which makes
      // it the cheapest place to catch a subscription that ended while a
      // webhook was lost.
      if (planId !== 'free' && !UNLIMITED_PLAN_USER_IDS.includes(userId)) {
        if (await reconcileTerminalSubscription(userId)) planId = 'free';
      }

      // The Day 21 Premium week: the app runs on Premium while it is open.
      // ownPlanId is what the user holds, for the plan page and the trial line.
      const ownPlanId: PlanId = planId;
      const premiumWeekEnds = planId === 'premium' ? null : await premiumWeekEndsAt(userId);
      if (premiumWeekEnds) planId = 'premium';
      // Linked to a LEGRAM Coach trainer: Standard, covered by the trainer's desk.
      const trainerSponsored = planId === 'free' && (await hasTrainerSponsor(userId));
      if (trainerSponsored) planId = 'standard';

      const subscription: any = await subscriptionRead;

      // Usage the app shows against each limit. `usage_counters` keeps one row
      // per period, so the history of every past day and month is still there;
      // summing the lot reported a number that only ever grew and told the user
      // their daily allowance was long gone on a fresh morning. Only the row
      // for the period each feature is currently counting in belongs here, and
      // which period that is comes from the entitlement matrix — the same
      // source the limit check reads, so the screen cannot disagree with the
      // gate.
      const usageCounters: Record<string, number> = {};
      try {
        const usageRows = await usageRead;
        if (usageRows) {
          for (const row of usageRows) {
            // Matched on the window as well as its start. A feature with a daily
            // guard beside a monthly quota has a row for each, and on the 1st of
            // the month both are filed under the same period_start — matching
            // the start alone would add the two together and report double.
            if (row.period !== featureUsagePeriod(planId, row.feature_key)) continue;
            if (row.period_start !== featureUsagePeriodStart(planId, row.feature_key)) continue;
            usageCounters[row.feature_key] = row.count;
          }
        }
      } catch {}

      const aiCostUsedEur = await costRead;
      const hadSubscription = await historyRead;

      res.json({
        success: true,
        data: {
          planId,
          ownPlanId,
          premiumWeekEndsAt: premiumWeekEnds,
          billingInterval: subscription?.billing_interval ?? null,
          familySeats: subscription?.family_seats ?? 1,
          subscriptionStatus: UNLIMITED_PLAN_USER_IDS.includes(userId) ? 'active' : (subscription?.status ?? null),
          // Profile v2 plan card shows "Renews <date>" (8C). Only a real store
          // period counts; the unlimited allow-list has no renewal.
          renewsAt: subscription?.current_period_end ?? null,
          // The paywall leaves out the store's trial line when this is true:
          // the store judges trial eligibility per store account, so it cannot
          // know about a plan granted here or bought on another account.
          hadSubscription,
          usageCounters,
          premiumTrialActionsRemaining,
          aiCostUsedEur,
          trainerSponsored,
        },
      });
    } catch (error: any) {
      console.error('[getSubscription] Error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  },

  purchaseIntent: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

      const { planId, billingInterval } = req.body;
      if (!planId || !['standard', 'premium'].includes(planId)) {
        return res.status(400).json({ success: false, message: 'Invalid planId' });
      }

      const isDev = process.env.NODE_ENV !== 'production';

      if (isDev) {
        const { error: settingsError } = await supabase
          .from('user_settings')
          .update({ plan_id: planId })
          .eq('user_id', userId);

        if (settingsError) throw settingsError;
        invalidateUserPlan(userId);

        const { error: subError } = await supabase
          .from('subscriptions')
          .upsert({
            user_id: userId,
            plan_id: planId,
            billing_interval: billingInterval ?? 'yearly',
            status: 'active',
            family_seats: 1,
            current_period_start: new Date().toISOString(),
            current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
          }, { onConflict: 'user_id' });

        return res.json({
          success: true,
          data: { planId, message: 'Plan activated (dev mode)' },
        });
      }

      const interval = billingInterval ?? 'yearly';
      res.json({
        success: true,
        data: {
          planId,
          storeProductIds: {
            ios: `com.holofridge.app.${planId}.${interval}`,
            android: `com.holofridge.app.${planId}.${interval}`,
          },
          message: 'Initiate store purchase with these product IDs',
        },
      });
    } catch (error: any) {
      console.error('[purchaseIntent] Error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  },

  /**
   * Validate an iOS or Android subscription receipt with the appropriate
   * store and activate the matching plan.
   *
   * iOS:    POST https://buy.itunes.apple.com/verifyReceipt (with sandbox 21007 fallback).
   * Android: GET https://androidpublisher.googleapis.com/androidpublisher/v3/
   *          applications/{package}/purchases/subscriptions/{sku}/tokens/{token}
   *          using a Google Play service-account JWT (RS256, no external deps).
   *
   * When the relevant validation env var is unset (APPLE_SHARED_SECRET /
   * GOOGLE_PLAY_SERVICE_ACCOUNT_JSON), we trust-the-client and still activate
   * the plan so that TestFlight / Internal Testing remain usable while you
   * finish setting up store products.
   *
   * Expected body: { platform, receipt, planId, billingInterval, productId, transactionId? }
   */
  verifyReceipt: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

      const {
        platform,
        receipt,
        planId,
        billingInterval,
        productId,
        transactionId,
      } = req.body ?? {};

      if (!planId || !['standard', 'premium'].includes(planId)) {
        return res.status(400).json({ success: false, message: 'Invalid planId' });
      }
      if (!receipt) {
        return res.status(400).json({ success: false, message: 'Receipt required' });
      }

      let validated = false;
      let derivedExpiresAt: string | null = null;
      let strictModeEnabled = false;
      let canonicalTransactionId: string | null = null;
      let auditRaw: unknown = null;
      // The product id the store itself reports for this receipt. Null only
      // when no validation ran at all (no credentials configured), in which
      // case there is nothing to compare the claimed plan against.
      let verifiedProductId: string | null = null;

      if (platform === 'ios') {
        // Prefer the modern App Store Server API (JWT-signed) when configured.
        // Fall back to the legacy /verifyReceipt for projects that still ship
        // their APPLE_SHARED_SECRET. New projects should use only the v2 path.
        const appleApiConfigured = isAppleAppStoreApiConfigured();
        const sharedSecret = process.env.APPLE_SHARED_SECRET;
        // As on Android, strictness follows server configuration alone. Keying
        // it off a client-supplied field let a caller that simply omitted
        // transactionId opt itself out of verification entirely.
        strictModeEnabled = appleApiConfigured || !!sharedSecret;

        // StoreKit 2 hands the client the signed transaction as its purchase
        // token, so when no id was sent we can recover one from the receipt.
        const lookupId: string | undefined =
          transactionId ?? decodeAppleTransactionJws(receipt)?.transactionId;

        if (appleApiConfigured && lookupId) {
          const apiResult = await getAppleTransaction(lookupId);
          auditRaw = apiResult.rawResponse ?? { error: apiResult.error };
          if (apiResult.ok && apiResult.isActive) {
            validated = true;
            canonicalTransactionId = apiResult.originalTransactionId ?? lookupId;
            verifiedProductId = apiResult.productId ?? null;
            if (apiResult.expiryMs) {
              derivedExpiresAt = new Date(apiResult.expiryMs).toISOString();
            }
          }
        } else if (sharedSecret) {
          try {
            const body = {
              'receipt-data': receipt,
              password: sharedSecret,
              'exclude-old-transactions': true,
            };
            const verifyOnce = async (url: string) => {
              const r = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              });
              return r.json() as Promise<{ status: number; latest_receipt_info?: any[]; receipt?: any }>;
            };
            let result = await verifyOnce('https://buy.itunes.apple.com/verifyReceipt');
            if (result.status === 21007) {
              result = await verifyOnce('https://sandbox.itunes.apple.com/verifyReceipt');
            }
            auditRaw = result;
            if (result.status === 0) {
              validated = true;
              const latest = result.latest_receipt_info?.[0];
              const expMs = latest?.expires_date_ms ? Number(latest.expires_date_ms) : null;
              if (expMs && !Number.isNaN(expMs)) {
                derivedExpiresAt = new Date(expMs).toISOString();
              }
              canonicalTransactionId = latest?.original_transaction_id ?? transactionId ?? null;
              verifiedProductId = latest?.product_id ?? null;
            }
          } catch (apiErr) {
            auditRaw = { error: String(apiErr) };
          }
        } else if (appleApiConfigured) {
          auditRaw = { error: 'No transactionId, and the receipt is not a decodable StoreKit JWS' };
        }
      } else if (platform === 'android') {
        // purchases.subscriptionsv2 is the only path we support for new
        // installs. The legacy purchases.subscriptions endpoint is kept as a
        // safety net inside googlePlayApi if needed later.
        strictModeEnabled = isGooglePlayApiConfigured();
        if (strictModeEnabled) {
          const result = await getSubscriptionV2(receipt);
          auditRaw = result.rawResponse ?? { error: result.error };
          if (result.ok && result.isActive) {
            validated = true;
            canonicalTransactionId = receipt;
            verifiedProductId = result.productId ?? null;
            if (result.expiryMs) {
              derivedExpiresAt = new Date(result.expiryMs).toISOString();
            }
            // Acknowledge so Google doesn't refund automatically.
            if (productId) {
              acknowledgeSubscription(productId, receipt).catch(() => { /* best-effort */ });
            }
          }
        }
      }

      // Hard rule: in STRICT mode, never activate without verified receipt.
      // STRICT defaults to ON whenever credentials are configured for the
      // platform, AND can be forced globally via STRICT_RECEIPT_VALIDATION=true
      // so that production never silently trusts the client. The legacy
      // "trust the client when no creds" path remains only for TestFlight /
      // Internal Testing during initial setup.
      const forceStrict = process.env.STRICT_RECEIPT_VALIDATION === 'true';
      if (!validated && (strictModeEnabled || forceStrict)) {
        await recordSubscriptionEvent({
          userId,
          source: platform === 'ios' ? 'apple_verify' : 'google_verify',
          eventType: 'verify_failed',
          productId: productId ?? null,
          transactionId: transactionId ?? null,
          originalTransactionId: canonicalTransactionId,
          planId,
          rawPayload: auditRaw ?? { reason: 'validation_failed' },
          verified: false,
        });
        return res.status(400).json({
          success: false,
          message: 'Receipt could not be validated with the store',
        });
      }
      if (!validated) {
        const msg = `[verifyReceipt] No store validation configured for ${platform}; activating WITHOUT server-side validation. Configure store credentials and set STRICT_RECEIPT_VALIDATION=true to close this gap.`;
        console.warn(msg);
        // In production this is a revenue/abuse risk (a forged receipt can grant
        // a paid plan). Don't break activation for testers, but surface it loudly
        // in monitoring so it can't go unnoticed.
        if (process.env.NODE_ENV === 'production') {
          captureMessage('Unverified subscription activation', 'warning', {
            receipt: { platform, planId, userId },
          });
        }
      }

      const interval = billingInterval ?? 'yearly';
      const expectedProductId = getStoreProductId(planId, interval);

      // Bind the tier we are about to grant to the product that was actually
      // bought. `planId` arrives in the request body: without this check a
      // caller could pay for the cheapest SKU and ask for premium, and the
      // receipt would validate perfectly because it is a genuine receipt.
      // Deliberately a refusal rather than a silent downgrade to the real
      // product — the client needs to know its request was wrong so it can
      // retry with the right plan instead of quietly getting less than it
      // thinks it paid for. Not gated on STRICT_RECEIPT_VALIDATION: whenever
      // the store told us a product id, it wins.
      if (verifiedProductId && verifiedProductId !== expectedProductId) {
        console.error(
          `[verifyReceipt] Product mismatch: userId=${userId} claimedPlan=${planId} claimedInterval=${interval} expectedProductId=${expectedProductId} storeProductId=${verifiedProductId} platform=${platform}`,
        );
        await recordSubscriptionEvent({
          userId,
          source: platform === 'ios' ? 'apple_verify' : 'google_verify',
          eventType: 'receipt_product_mismatch',
          productId: verifiedProductId,
          transactionId: transactionId ?? null,
          originalTransactionId: canonicalTransactionId,
          planId,
          rawPayload: { expectedProductId, storeProductId: verifiedProductId, platform },
          verified: false,
        });
        return res.status(400).json({
          success: false,
          code: 'receipt_product_mismatch',
          message: 'Receipt is for a different product than the plan requested',
        });
      }

      // One store subscription belongs to one account. Webhooks find the
      // account by this transaction id, so a second holder makes every later
      // renewal, expiry and refund unattributable and leaves both accounts on
      // whatever they had. Checked across all statuses: an ended row still
      // records who bought it. Only on the validated paths — without a
      // store-confirmed id there is nothing to compare.
      //
      // Rows written before this check existed can share one transaction
      // across accounts. An account that holds a row of it is restoring its
      // own purchase and goes through; dedupeSharedTransactions settles who
      // keeps it.
      if (canonicalTransactionId) {
        const { data: holder, error: holderError } = await supabase
          .from('subscriptions')
          .select('id')
          .eq('store_transaction_id', canonicalTransactionId)
          .neq('user_id', userId)
          .limit(1)
          .maybeSingle();
        if (holderError) throw holderError;
        let requesterHoldsRow = false;
        if (holder) {
          const { data: ownRow, error: ownRowError } = await supabase
            .from('subscriptions')
            .select('id')
            .eq('store_transaction_id', canonicalTransactionId)
            .eq('user_id', userId)
            .limit(1)
            .maybeSingle();
          if (ownRowError) throw ownRowError;
          requesterHoldsRow = !!ownRow;
        }
        if (holder && requesterHoldsRow) {
          const { count: otherHolders } = await supabase
            .from('subscriptions')
            .select('id', { count: 'exact', head: true })
            .eq('store_transaction_id', canonicalTransactionId)
            .neq('user_id', userId);
          console.warn(
            `[verifyReceipt] legacy shared transaction: userId=${userId} otherHolderRows=${otherHolders ?? 'unknown'} platform=${platform}`,
          );
        } else if (holder) {
          console.error(
            `[verifyReceipt] Store subscription already held by another account: userId=${userId} holderSubscriptionId=${holder.id} platform=${platform}`,
          );
          await recordSubscriptionEvent({
            userId,
            source: platform === 'ios' ? 'apple_verify' : 'google_verify',
            eventType: 'subscription_owned_by_other_account',
            productId: verifiedProductId,
            transactionId: transactionId ?? null,
            originalTransactionId: canonicalTransactionId,
            planId,
            rawPayload: { holderSubscriptionId: holder.id, platform },
            verified: false,
          });
          return res.status(409).json({
            success: false,
            code: 'SUBSCRIPTION_OWNED_BY_OTHER_ACCOUNT',
            message: 'This subscription belongs to a different account',
          });
        }
      }

      const periodEnd =
        derivedExpiresAt ??
        new Date(Date.now() + (interval === 'yearly' ? 365 : 30) * 86400000).toISOString();

      const { error: settingsError } = await supabase
        .from('user_settings')
        .update({ plan_id: planId })
        .eq('user_id', userId);
      if (settingsError) throw settingsError;
      invalidateUserPlan(userId);

      const subscriptionRow = {
        user_id: userId,
        plan_id: planId,
        billing_interval: interval,
        status: 'active',
        family_seats: 1,
        current_period_start: new Date().toISOString(),
        current_period_end: periodEnd,
        store_product_id: verifiedProductId ?? productId ?? expectedProductId,
        store_transaction_id: canonicalTransactionId ?? transactionId ?? receipt,
      };

      // `subscriptions` is keyed by its own id, and a user can legitimately
      // hold more than one row (a family grant alongside an earlier plan), so
      // there is no unique constraint on user_id to conflict against — an
      // upsert targeting it makes Postgres reject the statement and every
      // purchase fails after the money has already changed hands. Update the
      // row the entitlement is read from instead: the newest one, matching
      // every read path. Re-submitting the same receipt then lands on the same
      // row rather than stacking duplicates, which is what the store's retry
      // and "restore purchases" both do.
      const { data: existingSub, error: existingSubError } = await supabase
        .from('subscriptions')
        .select('id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingSubError) throw existingSubError;

      const { error: subError } = existingSub
        ? await supabase.from('subscriptions').update(subscriptionRow).eq('id', existingSub.id)
        : await supabase.from('subscriptions').insert(subscriptionRow);
      if (subError) throw subError;

      // Audit. ASN2 / RTDN webhooks will append more events as state evolves.
      await recordSubscriptionEvent({
        userId,
        source: platform === 'ios' ? 'apple_verify' : 'google_verify',
        eventType: validated ? 'verify_success' : 'verify_unverified_activation',
        productId: productId ?? null,
        transactionId: transactionId ?? null,
        originalTransactionId: canonicalTransactionId,
        planId,
        status: 'active',
        rawPayload: auditRaw ?? {},
        verified: validated,
      });

      res.json({
        success: true,
        data: {
          planId,
          message: validated ? 'Receipt verified, plan activated' : 'Plan activated (unverified)',
        },
      });
    } catch (error: any) {
      console.error('[verifyReceipt] Error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  },

  restorePurchases: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

      // Placeholder: In production, query RevenueCat / store for active subscriptions
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('plan_id, status')
        .eq('user_id', userId)
        .eq('status', 'active')
        .single();

      if (sub) {
        res.json({
          success: true,
          data: { planId: sub.plan_id, message: 'Active subscription found' },
        });
      } else {
        res.json({
          success: false,
          message: 'No active subscription found to restore',
        });
      }
    } catch (error: any) {
      console.error('[restorePurchases] Error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  },

  /**
   * Delete all user-owned data WITHOUT removing the auth account.
   * Used by the "Delete my data" privacy action. The account stays alive so
   * the user can keep using the app fresh; we just reset every owned row.
   *
   * Most user-data tables in `supabase/migrations/` are defined with
   * `ON DELETE CASCADE` against `public.users(id)` or `auth.users(id)`, so for
   * a true data wipe we delete the rows in `public.users` referenced cascades
   * (NOT the auth row) by clearing each table directly. This is intentionally
   * verbose and safe: each delete is scoped to the caller's user_id and
   * tolerates "table doesn't exist" so the endpoint stays compatible with
   * earlier deployments.
   */
  deleteData: async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const tables = [
      'inventory_items',
      'shopping_list_items',
      'shopping_lists',
      'meal_plans',
      'meal_plan_items',
      'custom_recipes',
      'recipe_bookmarks',
      'recipe_ratings',
      'chat_messages',
      'chat_sessions',
      'holo_responses',
      'holo_memory_session',
      'holo_memory_persistent',
      'user_events',
      'user_achievements',
      'user_notifications',
      'push_tokens',
      'user_follows',
      'social_posts',
      'profile_insights_events',
      'recipe_suggestion_sessions',
      'scan_history',
      'fridge_snapshots',
      // Holo upgrade (S1 schema, S11 Privacy & data): the user's own rows in the
      // new tables. Children first; `meals` after `meal_items`.
      'meal_items',
      'meals',
      'stock_events',
      'action_commits',
      'guide_dismissals',
      'seen_recipes',
      'recipe_adaptations',
      'recipe_suggestions_daily',
      'user_widgets',
      'user_nutrition_goal',
    ];

    const errors: string[] = [];

    // Photos are storage objects, not rows; the folder goes first so a later
    // failure never leaves images behind a deleted meal row.
    const photos = await removeUserPhotoFolder(supabase, userId);
    if (photos.failed) errors.push('meal-photos: storage remove failed');

    for (const table of tables) {
      try {
        // Some tables use owner_user_id (e.g. chat_entity_index). Try both.
        const r1 = await supabase.from(table).delete().eq('user_id', userId);
        if (r1.error && !/column .* does not exist|relation .* does not exist/i.test(r1.error.message)) {
          errors.push(`${table}/user_id: ${r1.error.message}`);
        }
        if (r1.error && /column .* does not exist/i.test(r1.error.message)) {
          const r2 = await supabase.from(table).delete().eq('owner_user_id', userId);
          if (r2.error && !/column .* does not exist|relation .* does not exist/i.test(r2.error.message)) {
            errors.push(`${table}/owner_user_id: ${r2.error.message}`);
          }
        }
      } catch (e: any) {
        errors.push(`${table}: ${e?.message || 'unknown'}`);
      }
    }

    if (errors.length > 0) {
      console.warn('[deleteData] partial failure', { userId, errors });
    }

    return res.status(200).json({
      success: true,
      data: { tablesProcessed: tables.length, errors: errors.length },
    });
  },

  /**
   * Permanently delete the authenticated user.
   *
   * Required by Apple (App Store Review Guideline 5.1.1(v), since June 2022)
   * and Google Play Data Deletion policy (since May 2024). Every app that
   * collects account data must offer in-app account deletion.
   *
   * Implementation:
   *   1. Best-effort revoke active subscriptions (so renewals stop) — never
   *      block deletion if the upstream call fails.
   *   2. Call `supabase.auth.admin.deleteUser(userId)`. Because every user-data
   *      table in our schema is defined with `ON DELETE CASCADE` against
   *      `auth.users(id)` or `public.users(id)`, Postgres removes all owned
   *      rows automatically. We don't need to manually delete each table.
   *   3. Respond 204; the client logs out and routes back to the login screen.
   */
  deleteAccount: async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    try {
      // Best-effort: mark active subscriptions as cancelled so renewals stop.
      // We intentionally do not block deletion on this — Apple/Google webhooks
      // (Phase 1.2) are the source of truth for billing state.
      try {
        await supabase
          .from('subscriptions')
          .update({ status: 'cancelled' })
          .eq('user_id', userId);
      } catch { /* ignore */ }

      // Storage does not cascade: take the meal-photo folder before the auth row.
      // Best effort — a storage error must not keep the account alive.
      const photos = await removeUserPhotoFolder(supabase, userId);
      if (photos.failed) console.warn('[deleteAccount] meal-photos folder not fully removed', { userId });

      const { error } = await supabase.auth.admin.deleteUser(userId);
      if (error) {
        console.error('[deleteAccount] auth.admin.deleteUser failed', { userId, err: error });
        return res.status(500).json({
          success: false,
          message: 'Failed to delete account. Please contact support.',
        });
      }

      // 200 with a body rather than a bodyless 204. Every client already shipped
      // reads a deletion it cannot parse as a failure and tells the user the
      // account is still there, so the body is what makes those builds work —
      // including the one in App Review, which is where 5.1.1(v) is checked.
      return res.status(200).json({ success: true });
    } catch (e: any) {
      console.error('[deleteAccount] unexpected error', { userId, err: e });
      return res.status(500).json({
        success: false,
        message: e?.message || 'Failed to delete account',
      });
    }
  },
};

