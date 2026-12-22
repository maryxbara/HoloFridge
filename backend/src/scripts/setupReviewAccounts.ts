/**
 * Put the two App Review accounts into the state App Store Connect describes.
 *
 * Run with:
 *   cd backend
 *   npx tsx src/scripts/setupReviewAccounts.ts            # report only
 *   npx tsx src/scripts/setupReviewAccounts.ts --apply    # write
 *
 * Why this is a script and not a one-off SQL snippet: the free account is
 * upgraded by the reviewer's own sandbox purchase, so it has to be pushed back
 * to `free` before every resubmission or the next reviewer cannot reach the
 * purchase sheet at all.
 *
 * `plan_id` is unreachable from a client session — trigger
 * trigger_zz_guard_plan_columns (migration 20260819180000) silently discards
 * writes to it from `authenticated` and `anon`. This runs as service_role,
 * which the trigger lets through.
 */

import { supabase } from '../config/supabase.js';
import type { PlanId } from '../utils/userTier.js';

/** Statuses reconcileTerminalSubscription() downgrades a paid plan for. */
const TERMINAL_STATUSES = ['expired', 'cancelled', 'canceled', 'revoked', 'past_due'];

interface ReviewAccount {
  email: string;
  plan: PlanId;
  /** What this account exists to prove during review. */
  purpose: string;
}

interface FridgeItem {
  name: string;
  category: string;
  location: string;
  quantity: number;
  unit: string;
  emoji: string;
  /**
   * Days from the day this script runs, not a fixed date. The original seed
   * used fixed dates and by the time anyone looked, ten of the twelve items
   * had rotted — a reviewer would have opened the app onto an all-expired
   * fridge. Re-run before each submission to re-anchor the spread on today.
   */
  expiresInDays: number;
}

/** The fridge both review accounts show. Spread runs from tomorrow to a year out. */
const CANONICAL_FRIDGE: FridgeItem[] = [
  { name: 'Salmon',    category: 'meat_fish_protein', location: 'fridge', quantity: 300, unit: 'g',   emoji: 'emoji_0168', expiresInDays: 1 },
  { name: 'Chicken',   category: 'meat_fish_protein', location: 'fridge', quantity: 500, unit: 'g',   emoji: 'emoji_0143', expiresInDays: 2 },
  { name: 'Spinach',   category: 'vegetables_fruits', location: 'fridge', quantity: 200, unit: 'g',   emoji: 'emoji_0049', expiresInDays: 2 },
  { name: 'Milk',      category: 'dairy_eggs',        location: 'fridge', quantity: 1,   unit: 'L',   emoji: 'emoji_0031', expiresInDays: 3 },
  { name: 'Bread',     category: 'grains_bakery',     location: 'pantry', quantity: 1,   unit: 'pcs', emoji: 'emoji_0256', expiresInDays: 4 },
  { name: 'Avocado',   category: 'vegetables_fruits', location: 'fridge', quantity: 2,   unit: 'pcs', emoji: 'emoji_0226', expiresInDays: 4 },
  { name: 'Tomatoes',  category: 'vegetables_fruits', location: 'fridge', quantity: 6,   unit: 'pcs', emoji: 'emoji_0173', expiresInDays: 5 },
  { name: 'Yogurt',    category: 'dairy_eggs',        location: 'fridge', quantity: 500, unit: 'g',   emoji: 'emoji_0150', expiresInDays: 6 },
  { name: 'Eggs',      category: 'dairy_eggs',        location: 'fridge', quantity: 10,  unit: 'pcs', emoji: 'emoji_0195', expiresInDays: 12 },
  { name: 'Cheddar',   category: 'dairy_eggs',        location: 'fridge', quantity: 250, unit: 'g',   emoji: 'emoji_0174', expiresInDays: 15 },
  { name: 'Butter',    category: 'dairy_eggs',        location: 'fridge', quantity: 250, unit: 'g',   emoji: 'emoji_0001', expiresInDays: 45 },
  { name: 'Spaghetti', category: 'grains_pasta',      location: 'pantry', quantity: 500, unit: 'g',   emoji: 'emoji_0091', expiresInDays: 365 },
];

function expiryDate(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const ACCOUNTS: ReviewAccount[] = [
  {
    email: 'review@holofridge.com',
    plan: 'free',
    purpose: 'primary demo account — must be able to buy a plan end to end',
  },
  {
    email: 'review-premium@holofridge.com',
    plan: 'premium',
    purpose: 'pre-activated Premium — paid features without a purchase',
  },
];

async function findUserByEmail(email: string) {
  const target = email.toLowerCase();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function syncAccount(account: ReviewAccount, apply: boolean): Promise<boolean> {
  console.log(`\n=== ${account.email} (want: ${account.plan}) ===`);
  console.log(`    ${account.purpose}`);

  const user = await findUserByEmail(account.email);
  if (!user) {
    console.error('  ✗ no such user in auth.users — create it before submitting');
    return false;
  }
  console.log(`  id: ${user.id}`);

  // The auto-confirm trigger is gone (migration 20260808130000), so an account
  // made after that date cannot sign in until the link is clicked. A reviewer
  // who cannot sign in is a guideline 2.1 rejection.
  if (!user.email_confirmed_at) {
    console.error('  ✗ email_confirmed_at is NULL — the reviewer cannot sign in');
    return false;
  }

  const { data: settings, error: readErr } = await supabase
    .from('user_settings')
    .select('plan_id, is_premium')
    .eq('user_id', user.id)
    .maybeSingle();
  if (readErr) {
    console.error(`  ✗ could not read user_settings: ${readErr.message}`);
    return false;
  }
  if (!settings) {
    console.error('  ✗ no user_settings row — sign in once to create it');
    return false;
  }

  const current = settings.plan_id ?? 'free';
  if (current === account.plan) {
    console.log(`  ✓ plan_id already ${account.plan}`);
  } else if (!apply) {
    console.log(`  → would change plan_id: ${current} -> ${account.plan}`);
  } else {
    const { error } = await supabase
      .from('user_settings')
      .update({ plan_id: account.plan })
      .eq('user_id', user.id);
    if (error) {
      console.error(`  ✗ update failed: ${error.message}`);
      return false;
    }
    // The guard trigger discards rather than raises, so a successful response
    // does not prove the column moved. Read it back.
    const { data: after } = await supabase
      .from('user_settings')
      .select('plan_id, is_premium')
      .eq('user_id', user.id)
      .maybeSingle();
    if (after?.plan_id !== account.plan) {
      console.error(
        `  ✗ write was discarded — plan_id is still ${after?.plan_id}. ` +
          'Is this running with the service role key?',
      );
      return false;
    }
    console.log(`  ✓ plan_id ${current} -> ${after.plan_id} (is_premium=${after.is_premium})`);
  }

  // A terminal subscription row whose period has elapsed makes
  // getSubscription() downgrade the plan on the reviewer's next sign-in. No row
  // at all is safe: a manual grant is explicitly not revoked.
  const { data: subs } = await supabase
    .from('subscriptions')
    .select('status, current_period_end')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1);
  const sub = subs?.[0];
  if (!sub) {
    console.log('  ✓ no subscriptions row — manual grant will not be reconciled away');
  } else if (
    account.plan !== 'free' &&
    TERMINAL_STATUSES.includes(sub.status) &&
    Date.parse(sub.current_period_end) < Date.now()
  ) {
    console.error(
      `  ✗ subscriptions row is ${sub.status} and ended ${sub.current_period_end} — ` +
        'this plan will be downgraded to free on next sign-in',
    );
    return false;
  } else {
    console.log(`  · subscriptions row: ${sub.status}, ends ${sub.current_period_end}`);
  }

  return syncInventory(user.id, apply);
}

/**
 * Bring one account's fridge up to CANONICAL_FRIDGE. An empty or wholly
 * expired fridge makes most screens look broken, which is the likeliest way a
 * working demo account still reads as a bug to a reviewer.
 *
 * Matches on name so it can be re-run: existing items are re-dated in place
 * rather than deleted and recreated, and anything extra the reviewer added on
 * a previous pass is reported but left alone.
 */
async function syncInventory(userId: string, apply: boolean): Promise<boolean> {
  const { data: existing, error } = await supabase
    .from('inventory_items')
    .select('id, name, expiration_date')
    .eq('user_id', userId);
  if (error) {
    console.error(`  ✗ could not read inventory_items: ${error.message}`);
    return false;
  }

  const byName = new Map((existing ?? []).map((i) => [String(i.name).toLowerCase(), i]));
  const toInsert: Record<string, unknown>[] = [];
  const toRedate: { id: string; name: string; from: string; to: string }[] = [];

  for (const item of CANONICAL_FRIDGE) {
    const wanted = expiryDate(item.expiresInDays);
    const match = byName.get(item.name.toLowerCase());
    if (!match) {
      toInsert.push({
        user_id: userId,
        name: item.name,
        category: item.category,
        location: item.location,
        quantity: item.quantity,
        unit: item.unit,
        emoji: item.emoji,
        expiration_date: wanted,
        is_open: false,
      });
    } else if (match.expiration_date !== wanted) {
      toRedate.push({
        id: match.id,
        name: item.name,
        from: match.expiration_date,
        to: wanted,
      });
    }
  }

  const extra = (existing ?? []).filter(
    (i) => !CANONICAL_FRIDGE.some((c) => c.name.toLowerCase() === String(i.name).toLowerCase()),
  );
  if (extra.length) {
    console.log(`  · ${extra.length} item(s) not in the canonical set, left alone`);
  }

  if (!toInsert.length && !toRedate.length) {
    console.log(`  ✓ fridge already matches (${CANONICAL_FRIDGE.length} items, none expired)`);
    return true;
  }

  if (!apply) {
    if (toInsert.length) console.log(`  → would add ${toInsert.length} item(s)`);
    if (toRedate.length) console.log(`  → would re-date ${toRedate.length} item(s)`);
    return true;
  }

  if (toInsert.length) {
    const { error: insErr } = await supabase.from('inventory_items').insert(toInsert);
    if (insErr) {
      console.error(`  ✗ insert failed: ${insErr.message}`);
      return false;
    }
    console.log(`  ✓ added ${toInsert.length} item(s)`);
  }

  for (const row of toRedate) {
    const { error: updErr } = await supabase
      .from('inventory_items')
      .update({ expiration_date: row.to })
      .eq('id', row.id);
    if (updErr) {
      console.error(`  ✗ re-dating ${row.name} failed: ${updErr.message}`);
      return false;
    }
  }
  if (toRedate.length) {
    console.log(`  ✓ re-dated ${toRedate.length} item(s) to expire from today`);
  }
  return true;
}

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(apply ? '🔧 applying changes' : '🔍 report only (pass --apply to write)');

  let ok = true;
  for (const account of ACCOUNTS) {
    ok = (await syncAccount(account, apply)) && ok;
  }

  console.log(
    ok
      ? '\n✅ both review accounts are ready'
      : '\n❌ at least one account is not review-ready — see ✗ lines above',
  );
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error('💥 failed:', err);
  process.exit(1);
});
