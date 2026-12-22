/**
 * Remote feature flags — fetched on app launch and cached locally.
 * Wrap every AI entry point with isFeatureEnabled('ai_*') so ops can kill
 * expensive paths from the feature_flags Supabase table without an OTA.
 */

import { apiClient } from '@/services/api';

type FlagMap = Record<string, boolean>;

let cached: FlagMap | null = null;
let fetchedAt = 0;
const TTL_MS = 60_000;

const DEFAULTS: FlagMap = {
  ai_chat: true,
  ai_voice: true,
  ai_scan: true,
  ai_recipe_gen: true,
  ai_holo_free: true,
  ai_image_gen: true,
  // Holo upgrade S5: the widget grid on Home. Off until Mariia approves the
  // Home mockup (R-answers Q18); flip in the feature_flags table to show it.
  home_widget_grid: false,
  // Holo upgrade S9: the one-sentence guide card on Home, Recipes, Shopping and
  // Profile. Off until the page mockups are approved (Q18).
  holo_guide: false,
  // Redesign S14 (Part C3): ranked suggestions per page and widget, the widget
  // Holo bubbles, the "Here's what I'd do now" sheet and the "+" quick actions.
  // Requires holo_guide. Off until Home v2 (S15) mounts the triggers.
  holo_guide_v2: false,
  // Redesign S15 (Part C2): widgets-only Home with the fridge body on its own
  // Inventory page. Off until Mariia approves it on device.
  home_v2: false,
  // S16: Day / Week journal, meal group cards, entry chips, photo result v2, saved meals.
  kcal_v2: false,
  // S17: Recipes top section — pick hero, swap row, diet goals, For you rail, entry cards.
  recipes_v2: false,
  // S18: Ready-for-week block, Essentials / Favourites / Budget filters, origin badges.
  shopping_v2: false,
  // S19: Chat hero + four topic cards with scoped topic chats.
  chat_topics: false,
  // S20: minimal plan-first Profile (header, plan card, Included in, six rows).
  // 9 Oct: now the level card + Progress / Plan / Settings tabs redesign.
  profile_v2: false,
  // 9 Oct: ranks / XP / badges v2 — the calm level-up card and the badge
  // bubble replace the legacy compliment and rank-up overlays. The Profile
  // level card and the Achievements page read the v2 endpoint regardless.
  achievements_v1: false,
  // S21: weekly meal plan with database nutrition — MealPlanWeek page and the
  // Meal plan widget's v2 data state. The Analytics widget is not flagged.
  meal_plan_v2: false,
  // 12 Oct: the one Analytics widget (every plan). The user_widgets CHECK has
  // accepted 'analytics' since 20261012140000; 20261012160000 turns this on.
  analytics_widget: true,
  // Holo upgrade S11: four-group Profile (B5.10). Off until the Profile mockup
  // is approved (Q18); the new subroutes are reachable either way.
  profile_four_groups: false,
  // Coach space (Part 2): the trainer's plans from Legram in one space, the
  // Home Coach widget and the pinned Coach widgets. Off until approved.
  coach_space: false,
  // Lux Coach Line (docs/bridge/coach-line-proposal.md): the trainer chat,
  // Home Coach and Use Soon cards, and the in-app trainer banner. Off until approved.
  coach_line: false,
  // Home H5 (Dec 2026): on a day with something ending, Today with Holo shows the item to use
  // first, a recipe with it and the next short lesson; off brings back the rituals card every day.
  home_today_picks: true,
};

/** The last fetched flags, kept on the device so the next launch can start on them. */
const STORAGE_KEY = 'holo-feature-flags';

function storage(): { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> } | null {
  try {
    const mod = require('@react-native-async-storage/async-storage');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

let inFlight: Promise<FlagMap> | null = null;

export function refreshFeatureFlags(): Promise<FlagMap> {
  // Every flag read past the TTL asks for a refresh; one request answers them all.
  if (!inFlight) {
    inFlight = fetchFeatureFlags().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function fetchFeatureFlags(): Promise<FlagMap> {
  try {
    const res = await apiClient.get<{ flags?: FlagMap }>('/api/config/feature-flags');
    if (res.success && res.data?.flags) {
      cached = { ...DEFAULTS, ...res.data.flags };
      fetchedAt = Date.now();
      storage()?.setItem(STORAGE_KEY, JSON.stringify({ flags: res.data.flags, savedAt: fetchedAt })).catch(() => {});
      return cached;
    }
  } catch {
    // offline — keep last known or defaults
  }
  if (!cached) cached = { ...DEFAULTS };
  return cached;
}

/**
 * Starts the session on the flags the last launch fetched, when they are
 * younger than `maxAgeMs`. Returns false (and changes nothing) when there are
 * none or they are older, so the caller can wait for the network instead.
 */
export async function loadCachedFeatureFlags(maxAgeMs: number): Promise<boolean> {
  try {
    const raw = await storage()?.getItem(STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw) as { flags?: FlagMap; savedAt?: number };
    if (!saved.flags || typeof saved.savedAt !== 'number') return false;
    const age = Date.now() - saved.savedAt;
    if (age < 0 || age >= maxAgeMs) return false;
    if (!cached) cached = { ...DEFAULTS, ...saved.flags };
    return true;
  } catch {
    return false;
  }
}

/**
 * Launch: saved flags of any age start the session at once and the fetch lands
 * in the background. With nothing saved, waits for the fetch, at most `waitMs`,
 * so an unreachable backend never holds the app on the splash.
 */
export async function startFeatureFlags(waitMs: number): Promise<void> {
  const saved = await loadCachedFeatureFlags(Number.POSITIVE_INFINITY);
  const fetched = refreshFeatureFlags().catch(() => null);
  if (saved) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([fetched, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), waitMs)))]);
  clearTimeout(timer);
}

export function getFeatureFlags(): FlagMap {
  if (!cached || Date.now() - fetchedAt > TTL_MS) {
    refreshFeatureFlags().catch(() => {});
    return cached ?? { ...DEFAULTS };
  }
  return cached;
}

/**
 * Coach space testers: EXPO_PUBLIC_COACH_TESTER_IDS, comma-separated user ids,
 * the same ids the backend reads from COACH_TESTER_IDS. For them coach_space
 * reads as on; the flag stays as fetched for everyone else.
 */
export function coachTesterIds(): string[] {
  return (process.env.EXPO_PUBLIC_COACH_TESTER_IDS ?? '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
}

export function isCoachTester(): boolean {
  const ids = coachTesterIds();
  if (ids.length === 0) return false;
  try {
    const { useAuthStore } = require('@/store/useAuthStore');
    const uid: string | undefined = useAuthStore.getState().session?.user?.id;
    return Boolean(uid && ids.includes(uid));
  } catch {
    return false;
  }
}

/** Coach Line testers: EXPO_PUBLIC_COACH_LINE_IDS, comma-separated user ids. For them coach_line reads as on. */
export function isCoachLineTester(): boolean {
  const ids = (process.env.EXPO_PUBLIC_COACH_LINE_IDS ?? '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return false;
  try {
    const { useAuthStore } = require('@/store/useAuthStore');
    const uid: string | undefined = useAuthStore.getState().session?.user?.id;
    return Boolean(uid && ids.includes(uid));
  } catch {
    return false;
  }
}

export function isFeatureEnabled(key: string): boolean {
  if (key === 'coach_space' && isCoachTester()) return true;
  if (key === 'coach_line' && isCoachLineTester()) return true;
  return getFeatureFlags()[key] !== false;
}
