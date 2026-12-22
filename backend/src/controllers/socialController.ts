/**
 * Social Controller
 * Handles fridge sharing and social feed features
 */

import { Response } from 'express';
import { supabase } from '../config/supabase.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';

// Shared helpers to keep feed/search/action responses consistent
const getFollowingIds = async (viewerId: string, targetUserIds: string[]): Promise<Set<string>> => {
  const following = new Set<string>();
  if (!viewerId || targetUserIds.length === 0) return following;

  // Try modern follows table first
  const { data: follows, error } = await supabase
    .from('follows')
    .select('followee_id, unfollowed_at')
    .eq('follower_id', viewerId)
    .in('followee_id', targetUserIds);

  if (!error && follows) {
    follows.forEach((row: any) => {
      if (!row.unfollowed_at) {
        following.add(row.followee_id);
      }
    });
    return following;
  }

  // Fallback to legacy user_follows
  const { data: legacyFollows } = await supabase
    .from('user_follows')
    .select('following_id')
    .eq('follower_id', viewerId)
    .in('following_id', targetUserIds);

  legacyFollows?.forEach((row: any) => {
    following.add(row.following_id);
  });

  return following;
};

const buildFridgeResponse = async (viewerId: string, fridgeShares: any[]) => {
  if (!fridgeShares?.length) return [];

  const fridgeShareIds = fridgeShares.map((f: any) => f.id);
  const userIds = [...new Set(fridgeShares.map((f: any) => f.user_id))];

  const [
    { data: users },
    { data: favorites },
    { data: favoritesCount },
    { data: awards },
    { data: userAwards },
    followingIds,
  ] = await Promise.all([
    supabase
      .from('users')
      .select('id, username, full_name, avatar_url')
      .in('id', userIds),
    supabase
      .from('fridge_favorites')
      .select('fridge_share_id')
      .eq('user_id', viewerId)
      .in('fridge_share_id', fridgeShareIds),
    supabase
      .from('fridge_favorites')
      .select('fridge_share_id')
      .in('fridge_share_id', fridgeShareIds),
    supabase
      .from('fridge_awards')
      .select('fridge_share_id, award_type')
      .in('fridge_share_id', fridgeShareIds),
    supabase
      .from('fridge_awards')
      .select('fridge_share_id, award_type')
      .eq('awarded_by_user_id', viewerId)
      .in('fridge_share_id', fridgeShareIds),
    getFollowingIds(viewerId, userIds),
  ]);

  const userMap = new Map();
  users?.forEach((user: any) => userMap.set(user.id, user));

  const favoriteIds = new Set(favorites?.map((f: any) => f.fridge_share_id) || []);

  const favoritesCountMap = new Map<string, number>();
  favoritesCount?.forEach((item: any) => {
    favoritesCountMap.set(item.fridge_share_id, (favoritesCountMap.get(item.fridge_share_id) || 0) + 1);
  });

  const awardsCountMap = new Map<string, number>();
  const awardsByTypeMap = new Map<string, Map<string, number>>();

  awards?.forEach((item: any) => {
    const count = awardsCountMap.get(item.fridge_share_id) || 0;
    awardsCountMap.set(item.fridge_share_id, count + 1);

    if (!awardsByTypeMap.has(item.fridge_share_id)) {
      awardsByTypeMap.set(item.fridge_share_id, new Map());
    }
    const typeMap = awardsByTypeMap.get(item.fridge_share_id)!;
    typeMap.set(item.award_type, (typeMap.get(item.award_type) || 0) + 1);
  });

  const userAwardsMap = new Map<string, Set<string>>();
  userAwards?.forEach((award: any) => {
    if (!userAwardsMap.has(award.fridge_share_id)) {
      userAwardsMap.set(award.fridge_share_id, new Set());
    }
    userAwardsMap.get(award.fridge_share_id)!.add(award.award_type);
  });

  return fridgeShares.map((fridge: any) => {
    const user = userMap.get(fridge.user_id);

    return {
      id: fridge.id,
      user_id: fridge.user_id,
      title: fridge.title,
      description: fridge.description,
      image_url: fridge.image_url,
      items_count: fridge.items_count,
      categories_count: fridge.categories_count,
      shared_at: fridge.shared_at,
      updated_at: fridge.updated_at,
      user: user
        ? {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            avatar_url: user.avatar_url,
            isFollowing: followingIds.has(user.id),
          }
        : null,
      isShared: fridge.user_id === viewerId,
      isFavorite: favoriteIds.has(fridge.id),
      favoritesCount: favoritesCountMap.get(fridge.id) || 0,
      awardsCount: awardsCountMap.get(fridge.id) || 0,
      awardsByType: Object.fromEntries(awardsByTypeMap.get(fridge.id) || []),
      userAwards: Array.from(userAwardsMap.get(fridge.id) || []),
    };
  });
};

export const socialController = {
  // Share a fridge (create or update fridge share)
  shareFridge: async (req: AuthRequest, res: Response) => {
    try {
      const { title, description, image_url } = req.body;

      // Get user's inventory items to calculate stats
      const { data: items, error: itemsError } = await supabase
        .from('inventory_items')
        .select('category')
        .eq('user_id', req.user!.id);

      if (itemsError) throw itemsError;

      const itemsCount = items?.length || 0;
      const categories = new Set(items?.map(item => item.category) || []);
      const categoriesCount = categories.size;

      // Create or update fridge share
      const { data, error } = await supabase
        .from('fridge_shares')
        .upsert({
          user_id: req.user!.id,
          title: title || `My Fridge`,
          description: description || '',
          image_url: image_url || null,
          items_count: itemsCount,
          categories_count: categoriesCount,
        }, {
          onConflict: 'user_id',
        })
        .select()
        .single();

      if (error) throw error;

      res.json({
        success: true,
        data,
        message: 'Fridge shared successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to share fridge',
      });
    }
  },

  // Unshare a fridge
  unshareFridge: async (req: AuthRequest, res: Response) => {
    try {
      const { error } = await supabase
        .from('fridge_shares')
        .delete()
        .eq('user_id', req.user!.id);

      if (error) throw error;

      res.json({
        success: true,
        message: 'Fridge unshared successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to unshare fridge',
      });
    }
  },

  // Favorite a shared fridge
  favoriteFridge: async (req: AuthRequest, res: Response) => {
    try {
      const { fridgeShareId } = req.body;

      if (!fridgeShareId) {
        return res.status(400).json({
          success: false,
          message: 'FridgeShareId is required',
        });
      }

      // Check if fridge share exists
      const { data: fridgeShare, error: fridgeError } = await supabase
        .from('fridge_shares')
        .select('id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at')
        .eq('id', fridgeShareId)
        .single();

      if (fridgeError || !fridgeShare) {
        return res.status(404).json({
          success: false,
          message: 'Fridge share not found',
        });
      }

      // Add to favorites
      const { error } = await supabase
        .from('fridge_favorites')
        .upsert({
          user_id: req.user!.id,
          fridge_share_id: fridgeShareId,
        }, {
          onConflict: 'user_id,fridge_share_id',
        })
        .select();

      if (error) throw error;

      const enriched = await buildFridgeResponse(req.user!.id, [fridgeShare]);

      res.json({
        success: true,
        data: enriched[0],
        message: 'Fridge favorited successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to favorite fridge',
      });
    }
  },

  // Unfavorite a shared fridge
  unfavoriteFridge: async (req: AuthRequest, res: Response) => {
    try {
      const { fridgeShareId } = req.params;

      const { error } = await supabase
        .from('fridge_favorites')
        .delete()
        .eq('user_id', req.user!.id)
        .eq('fridge_share_id', fridgeShareId);

      if (error) throw error;

      const { data: fridgeShare } = await supabase
        .from('fridge_shares')
        .select('id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at')
        .eq('id', fridgeShareId)
        .single();

      const enriched = fridgeShare ? await buildFridgeResponse(req.user!.id, [fridgeShare]) : [];

      res.json({
        success: true,
        data: enriched[0] || null,
        message: 'Fridge unfavorited successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to unfavorite fridge',
      });
    }
  },

  // Award a fridge (best fridge, most organized, etc.)
  awardFridge: async (req: AuthRequest, res: Response) => {
    try {
      const { fridgeShareId, awardType } = req.body;

      if (!fridgeShareId || !awardType) {
        return res.status(400).json({
          success: false,
          message: 'FridgeShareId and awardType are required',
        });
      }

      // Check if fridge share exists
      const { data: fridgeShare, error: fridgeError } = await supabase
        .from('fridge_shares')
        .select('id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at')
        .eq('id', fridgeShareId)
        .single();

      if (fridgeError || !fridgeShare) {
        return res.status(404).json({
          success: false,
          message: 'Fridge share not found',
        });
      }

      if (fridgeShare.user_id === req.user!.id) {
        return res.status(400).json({
          success: false,
          message: 'Cannot award your own fridge',
        });
      }

      // Add award
      const { error } = await supabase
        .from('fridge_awards')
        .upsert({
          fridge_share_id: fridgeShareId,
          awarded_by_user_id: req.user!.id,
          award_type: awardType,
        }, {
          onConflict: 'fridge_share_id,awarded_by_user_id,award_type',
        })
        .select();

      if (error) throw error;

      const enriched = await buildFridgeResponse(req.user!.id, [fridgeShare]);

      res.json({
        success: true,
        data: enriched[0],
        message: 'Award given successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to award fridge',
      });
    }
  },

  // Remove award from a fridge
  removeAward: async (req: AuthRequest, res: Response) => {
    try {
      const { fridgeShareId, awardType } = req.params;

      const { error } = await supabase
        .from('fridge_awards')
        .delete()
        .eq('fridge_share_id', fridgeShareId)
        .eq('awarded_by_user_id', req.user!.id)
        .eq('award_type', awardType);

      if (error) throw error;

      const { data: fridgeShare } = await supabase
        .from('fridge_shares')
        .select('id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at')
        .eq('id', fridgeShareId)
        .single();

      const enriched = fridgeShare ? await buildFridgeResponse(req.user!.id, [fridgeShare]) : [];

      res.json({
        success: true,
        data: enriched[0] || null,
        message: 'Award removed successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to remove award',
      });
    }
  },
  // Share a recipe (make it public and add to shares)
  shareRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { recipeId } = req.body;

      if (!recipeId) {
        return res.status(400).json({
          success: false,
          message: 'RecipeId is required',
        });
      }

      // Verify recipe belongs to user
      const { data: recipe, error: recipeError } = await supabase
        .from('recipes')
        .select('id, user_id')
        .eq('id', recipeId)
        .eq('user_id', req.user!.id)
        .single();

      if (recipeError || !recipe) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found or you do not have permission',
        });
      }

      // Make recipe public and add to shares
      const [updateResult, shareResult] = await Promise.all([
        supabase
          .from('recipes')
          .update({ is_public: true })
          .eq('id', recipeId),
        supabase
          .from('recipe_shares')
          .upsert({
            user_id: req.user!.id,
            recipe_id: recipeId,
          }, {
            onConflict: 'user_id,recipe_id',
          }),
      ]);

      if (updateResult.error) throw updateResult.error;
      if (shareResult.error) throw shareResult.error;

      res.json({
        success: true,
        message: 'Recipe shared successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to share recipe',
      });
    }
  },

  // Unshare a recipe
  unshareRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { recipeId } = req.params;

      // Verify recipe belongs to user
      const { data: recipe, error: recipeError } = await supabase
        .from('recipes')
        .select('id, user_id')
        .eq('id', recipeId)
        .eq('user_id', req.user!.id)
        .single();

      if (recipeError || !recipe) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found or you do not have permission',
        });
      }

      // Make recipe private and remove from shares
      const [updateResult, deleteResult] = await Promise.all([
        supabase
          .from('recipes')
          .update({ is_public: false })
          .eq('id', recipeId),
        supabase
          .from('recipe_shares')
          .delete()
          .eq('user_id', req.user!.id)
          .eq('recipe_id', recipeId),
      ]);

      if (updateResult.error) throw updateResult.error;
      if (deleteResult.error) throw deleteResult.error;

      res.json({
        success: true,
        message: 'Recipe unshared successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to unshare recipe',
      });
    }
  },

  // Mark recipe as favorite
  favoriteRecipe: async (req: AuthRequest, res: Response) => {
    try {
      // Require authentication for favorites
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required to favorite recipes',
        });
      }

      const { recipeId } = req.body;

      if (!recipeId) {
        return res.status(400).json({
          success: false,
          message: 'RecipeId is required',
        });
      }

      // Add to bookmarks (favorites) - no need to check if recipe exists
      // since recipes can come from multiple sources (recipes_core, recipes, AI-generated)
      const { data, error } = await supabase
        .from('recipe_bookmarks')
        .upsert({
          user_id: req.user.id,
          recipe_id: recipeId,
        }, {
          onConflict: 'user_id,recipe_id',
        })
        .select()
        .single();

      if (error) throw error;

      res.json({
        success: true,
        data,
      });
    } catch (error: any) {
      console.error('[FAVORITES] Error favoriting recipe:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to favorite recipe',
      });
    }
  },

  // Unfavorite a recipe
  unfavoriteRecipe: async (req: AuthRequest, res: Response) => {
    try {
      // Require authentication for favorites
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required to unfavorite recipes',
        });
      }

      const { recipeId } = req.params;

      const { error } = await supabase
        .from('recipe_bookmarks')
        .delete()
        .eq('user_id', req.user.id)
        .eq('recipe_id', recipeId);

      if (error) throw error;

      res.json({
        success: true,
        message: 'Recipe unfavorited successfully',
      });
    } catch (error: any) {
      console.error('[FAVORITES] Error unfavoriting recipe:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to unfavorite recipe',
      });
    }
  },

  // Get social feed (shared fridges from followed users and all public fridges)
  getFeed: async (req: AuthRequest, res: Response) => {
    try {
      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;

      const { data: fridgeShares, error: fridgeError } = await supabase
        .from('fridge_shares')
        .select('id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at')
        .order('shared_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (fridgeError) {
        console.error('Error fetching fridge shares:', fridgeError);
        throw fridgeError;
      }

      const enriched = await buildFridgeResponse(req.user!.id, fridgeShares || []);

      res.json({
        success: true,
        data: enriched,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch feed',
      });
    }
  },

  // Get a single shared fridge by id (with status and user)
  getFridgeShare: async (req: AuthRequest, res: Response) => {
    try {
      const { fridgeShareId } = req.params;
      if (!fridgeShareId) {
        return res.status(400).json({
          success: false,
          message: 'FridgeShareId is required',
        });
      }

      const { data: fridgeShare, error: fridgeError } = await supabase
        .from('fridge_shares')
        .select('id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at')
        .eq('id', fridgeShareId)
        .single();

      if (fridgeError || !fridgeShare) {
        return res.status(404).json({
          success: false,
          message: 'Fridge share not found',
        });
      }

      const enriched = await buildFridgeResponse(req.user!.id, [fridgeShare]);

      res.json({
        success: true,
        data: enriched[0] || null,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch shared fridge',
      });
    }
  },

  // Search fridges
  searchFridges: async (req: AuthRequest, res: Response) => {
    try {
      const query = (req.query.q as string)?.trim();
      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;

      if (!query) {
        return res.json({
          success: true,
          data: [],
        });
      }

      // Search fridge shares by title, description, or user info
      const { data: fridgeShares, error: fridgeError } = await supabase
        .from('fridge_shares')
        .select(`
          id, user_id, title, description, image_url, items_count, categories_count, shared_at, updated_at,
          users!inner(username, full_name, avatar_url)
        `)
        .or(`title.ilike.%${query}%,description.ilike.%${query}%,users.username.ilike.%${query}%,users.full_name.ilike.%${query}%`)
        .order('shared_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (fridgeError) {
        console.error('Error searching fridge shares:', fridgeError);
        throw fridgeError;
      }

      console.log(`[Search] Found ${fridgeShares?.length || 0} fridge shares for query "${query}"`);

      const fridgeShareIds = fridgeShares?.map(f => f.id) || [];

      if (fridgeShareIds.length === 0) {
        return res.json({
          success: true,
          data: [],
        });
      }

      // Fetch related data in parallel (similar to getFeed)
      const [
        { data: favorites },
        { data: favoritesCount },
        { data: awards },
        { data: userAwards }
      ] = await Promise.all([
        supabase
          .from('fridge_favorites')
          .select('fridge_share_id')
          .eq('user_id', req.user!.id)
          .in('fridge_share_id', fridgeShareIds),
        supabase
          .from('fridge_favorites')
          .select('fridge_share_id')
          .in('fridge_share_id', fridgeShareIds),
        supabase
          .from('fridge_awards')
          .select('fridge_share_id, award_type')
          .in('fridge_share_id', fridgeShareIds),
        supabase
          .from('fridge_awards')
          .select('fridge_share_id, award_type')
          .eq('awarded_by_user_id', req.user!.id)
          .in('fridge_share_id', fridgeShareIds)
      ]);

      // Build lookup maps
      const favoriteIds = new Set(favorites?.map(f => f.fridge_share_id) || []);
      const favoritesCountMap = new Map<string, number>();
      favoritesCount?.forEach((item: any) => {
        favoritesCountMap.set(item.fridge_share_id, (favoritesCountMap.get(item.fridge_share_id) || 0) + 1);
      });

      const awardsCountMap = new Map<string, number>();
      const awardsByTypeMap = new Map<string, Map<string, number>>();
      awards?.forEach((item: any) => {
        const count = awardsCountMap.get(item.fridge_share_id) || 0;
        awardsCountMap.set(item.fridge_share_id, count + 1);
        if (!awardsByTypeMap.has(item.fridge_share_id)) {
          awardsByTypeMap.set(item.fridge_share_id, new Map());
        }
        const typeMap = awardsByTypeMap.get(item.fridge_share_id)!;
        typeMap.set(item.award_type, (typeMap.get(item.award_type) || 0) + 1);
      });

      const userAwardsMap = new Map<string, Set<string>>();
      userAwards?.forEach((award: any) => {
        if (!userAwardsMap.has(award.fridge_share_id)) {
          userAwardsMap.set(award.fridge_share_id, new Set());
        }
        userAwardsMap.get(award.fridge_share_id)!.add(award.award_type);
      });

      // Combine data
      const fridgesWithStatus = fridgeShares?.map((fridge: any) => ({
        id: fridge.id,
        user_id: fridge.user_id,
        title: fridge.title,
        description: fridge.description,
        image_url: fridge.image_url,
        items_count: fridge.items_count,
        categories_count: fridge.categories_count,
        shared_at: fridge.shared_at,
        updated_at: fridge.updated_at,
        user: {
          id: fridge.user_id,
          username: fridge.users.username,
          full_name: fridge.users.full_name,
          avatar_url: fridge.users.avatar_url,
        },
        isFavorite: favoriteIds.has(fridge.id),
        favoritesCount: favoritesCountMap.get(fridge.id) || 0,
        awardsCount: awardsCountMap.get(fridge.id) || 0,
        awardsByType: Object.fromEntries(awardsByTypeMap.get(fridge.id) || []),
        userAwards: Array.from(userAwardsMap.get(fridge.id) || []),
      })) || [];

      res.json({
        success: true,
        data: fridgesWithStatus,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to search fridges',
      });
    }
  },

  // Get user's shared recipes
  getUserSharedRecipes: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const targetUserId = userId || req.user!.id;

      // Check if user is public or is the current user
      const { data: targetUser } = await supabase
        .from('users')
        .select('id, is_public')
        .eq('id', targetUserId)
        .single();

      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      if (targetUserId !== req.user!.id && !targetUser.is_public) {
        return res.status(403).json({
          success: false,
          message: 'User profile is private',
        });
      }

      const { data, error } = await supabase
        .from('recipe_shares')
        .select(`
          recipe:recipes(*),
          shared_at
        `)
        .eq('user_id', targetUserId)
        .order('shared_at', { ascending: false });

      if (error) throw error;

      res.json({
        success: true,
        data: data?.map((item: any) => ({
          ...item.recipe,
          sharedAt: item.shared_at,
        })) || [],
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch shared recipes',
      });
    }
  },

  // Get user's favorite recipes
  getUserFavorites: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const targetUserId = userId || req.user!.id;

      // Check if user is public or is the current user
      const { data: targetUser } = await supabase
        .from('users')
        .select('id, is_public')
        .eq('id', targetUserId)
        .single();

      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      if (targetUserId !== req.user!.id && !targetUser.is_public) {
        return res.status(403).json({
          success: false,
          message: 'User profile is private',
        });
      }

      const { data, error } = await supabase
        .from('recipe_bookmarks')
        .select(`
          recipe:recipes(*),
          created_at
        `)
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      res.json({
        success: true,
        data: data?.map((item: any) => ({
          ...item.recipe,
          favoritedAt: item.created_at,
        })) || [],
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch favorites',
      });
    }
  },

  // Get items from a shared fridge
  getSharedFridgeItems: async (req: AuthRequest, res: Response) => {
    try {
      const { fridgeShareId } = req.params;

      if (!fridgeShareId) {
        return res.status(400).json({
          success: false,
          message: 'FridgeShareId is required',
        });
      }

      // Get the fridge share to find the user_id
      const { data: fridgeShare, error: fridgeError } = await supabase
        .from('fridge_shares')
        .select('user_id')
        .eq('id', fridgeShareId)
        .single();

      if (fridgeError || !fridgeShare) {
        return res.status(404).json({
          success: false,
          message: 'Fridge share not found',
        });
      }

      const limit = Math.min(Number(req.query.limit) || 200, 500);
      const offset = Number(req.query.offset) || 0;

      const { data: items, error: itemsError, count } = await supabase
        .from('inventory_items')
        .select('*', { count: 'exact' })
        .eq('user_id', fridgeShare.user_id)
        .order('use_first_score', { ascending: false })
        .range(offset, offset + limit - 1);

      if (itemsError) throw itemsError;

      res.json({
        success: true,
        data: items || [],
        pagination: { limit, offset, total: count ?? items?.length ?? 0 },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch fridge items',
      });
    }
  },
};
