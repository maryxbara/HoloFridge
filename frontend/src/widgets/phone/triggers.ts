/**
 * Snapshot triggers (S12, B5.15): inventory change, shopping change, meal
 * logged / goal changed, plan change, Settings toggle, app → background
 * (flush), sign-out (clear). Installed once from App.tsx; idempotent.
 *
 * Reads only what the stores already hold; never fetches. The one async step
 * is shrinking today's meal pictures for the Meals / Today cards (photos.ts),
 * which works from the image cache and bundled artwork.
 *
 * 13 Oct: On iOS 17+ the shopping widget can toggle items directly via
 * AppIntents. Changes are stored in App Group storage and synced here when
 * the app opens. See modules/holo-widget-sync.
 *
 * Mockup 7 (iOS): Holo's mood, today's rituals and tonight's check-in read one
 * more snapshot, rewritten when the fridge, the check-ins, the rituals, the
 * guide's dismissals or the check-in time change. Check-in taps from the Lock
 * Screen are saved on open and on sign-in (checkins.ts).
 *
 * Store changes are marked, not built: 300 ms after the last one (at most
 * 1.5 s into a steady stream) each changed snapshot is built once and the
 * parts go to `write()` together. Going to the background builds what is
 * marked before the flush; sign-out drops it.
 */

import { AppState, type AppStateStatus, Platform } from 'react-native';
import i18n from 'i18next';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useUserStore } from '@/store/useUserStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlanStore } from '@/plan/usePlanStore';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { localDate } from '@/kcal/helpers';
import { cachedLocalizedTitle } from '@/widgets/data/recipes';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { checkinTimeOf } from '@/checkin/checkin';
import { useGuideStore } from '@/guide/store';
import { useRitualsStore } from '@/rituals/useRitualsStore';
import { translateProductName } from '@/utils/productNameTranslation';
import {
  MEAL_SLOTS,
  buildAppearanceSnapshot,
  buildFridgeSnapshot,
  buildKcalSnapshot,
  buildMealsSnapshot,
  buildProfileSnapshot,
  buildShoppingSnapshot,
  buildWeekSnapshot,
  type MealSource,
} from './build';
import { mealPhoto } from './photos';
import { buildRhythmSnapshot, type RhythmSource } from './rhythm';
import { syncPendingCheckins } from './checkins';
import { peekShoppingTicks, syncShoppingTicks, withQueuedTicks } from './shoppingTicks';
import { clear, flush, write } from './snapshot';
import { buildTonightSnapshot } from './build';

/**
 * The For-you cache, reached lazily: it brings the API client and i18n setup,
 * which this module's own tests (and a widget task) should not have to load.
 */
function familyTonight(): typeof import('@/recipes/familyTonight') | null {
  try {
    return require('@/recipes/familyTonight');
  } catch {
    return null;
  }
}

function forYou(): typeof import('@/recipes/rotation') | null {
  try {
    return require('@/recipes/rotation');
  } catch {
    return null;
  }
}
import type { Snapshots } from './types';

let installed = false;

/** Store changes this close together are built and written once. */
export const TRIGGER_DEBOUNCE_MS = 300;
/** A steady stream of changes is still written this often. */
export const TRIGGER_MAX_WAIT_MS = 1500;

type Part = 'fridge' | 'shopping' | 'kcal' | 'meals' | 'week' | 'appearance' | 'rhythm' | 'tonight' | 'all';

function locale(): string {
  return (i18n.language || 'en').slice(0, 2);
}

function showDetails(): boolean {
  return useUserStore.getState().settings?.widgetShowDetails !== false;
}

function currentShoppingItems() {
  const { lists, currentListId } = useShoppingListStore.getState();
  const list = lists.find((l) => l.id === currentListId) ?? lists[0];
  const items = list?.items ?? [];
  const listId = list?.id ?? '';
  // Map store items to ShoppingSource, attaching the list ID for widget toggles.
  return items.map((it) => ({ id: it.id, name: it.name, is_checked: it.is_checked, list_id: listId }));
}

/** Today's planned dishes from the plan store, titles in the app language when the session has them. */
function todayMeals(now: Date, photos: Record<string, string | null> = {}): MealSource[] {
  const today = usePlanStore.getState().today;
  if (!today || today.date !== localDate(now)) return [];
  const lang = locale();
  return MEAL_SLOTS.flatMap((slot) => {
    const m = today.slots[slot];
    if (!m) return [];
    const id = m.recipe_id ?? m.recipeKey;
    return [{
      slot,
      title: cachedLocalizedTitle(id, lang) ?? m.recipeTitle,
      kcal: m.nutrition?.kcal ?? null,
      photo: photos[m.recipeKey] ?? null,
    }];
  });
}

function weekSource() {
  const entry = useAnalyticsStore.getState().byPeriod.week;
  if (!entry) return null;
  return { usedPct: entry.data.current.fridge.usedPct, perDay: entry.data.current.fridge.perDay };
}

function buildOpts(now: Date) {
  return { now, locale: locale(), showDetails: showDetails() };
}

function tier() {
  return useSubscriptionStore.getState().planId;
}

function userId(): string {
  return useAuthStore.getState().user?.id ?? '';
}

/** Holo's mood and today's rituals read what Home reads; check-ins and the Rescue count only for this account. */
function rhythmSource(): RhythmSource {
  const owner = userId();
  const checkin = useCheckinStore.getState();
  const rows = checkin.userId === owner ? checkin.rows : [];
  const prefs = useUserStore.getState().settings?.notificationPrefs;
  const { lookedDay, rescued } = useRitualsStore.getState();
  return {
    items: useInventoryStore.getState().items ?? [],
    checkins: checkin.userId === owner && (checkin.loadedAt > 0 || rows.length > 0) ? rows : null,
    checkinStart: checkinTimeOf(prefs?.checkinTime),
    checkinWanted: prefs?.checkin !== false,
    dismissals: useGuideStore.getState().dismissed,
    lookedDay,
    rescued: rescued && rescued.owner === owner ? { day: rescued.day, count: rescued.count } : null,
  };
}

const translate = (key: string, params?: Record<string, unknown>): string => String(i18n.t(key, params as never));

/** One snapshot from current store state; a store change rebuilds only its own. */
const build = {
  fridge: (now: Date = new Date()) => buildFridgeSnapshot(useInventoryStore.getState().items, buildOpts(now)),
  // A widget tick still waiting for the server keeps showing as the person left it.
  shopping: (now: Date = new Date()) =>
    buildShoppingSnapshot(withQueuedTicks(currentShoppingItems(), Platform.OS === 'ios' ? peekShoppingTicks() : [], userId(), now.getTime()), buildOpts(now), userId()),
  kcal: (now: Date = new Date()) => {
    const kcal = useKcalStore.getState();
    return buildKcalSnapshot(kcal.today, kcal.goal?.kcal_target ?? null, tier(), buildOpts(now));
  },
  meals: (now: Date = new Date(), photos: Record<string, string | null> = {}) =>
    buildMealsSnapshot(todayMeals(now, photos), tier(), buildOpts(now)),
  week: (now: Date = new Date()) => buildWeekSnapshot(weekSource(), buildOpts(now)),
  profile: (now: Date = new Date()) => buildProfileSnapshot(useUserStore.getState().profile?.fullName, tier(), buildOpts(now)),
  appearance: (now: Date = new Date()) => buildAppearanceSnapshot(useUserStore.getState().settings?.appearance, now),
  rhythm: (now: Date = new Date()) =>
    buildRhythmSnapshot(rhythmSource(), { ...buildOpts(now), owner: userId(), t: translate, itemName: translateProductName }),
  // Tonight (14 Dec 2026): Cook now's first dish for the fridge as it is now.
  tonight: (now: Date = new Date()) => {
    const names = (useInventoryStore.getState().items ?? []).map((i) => i.name).filter(Boolean);
    let dish: { title: string; minutes: number | null; toGet: number; by?: string } | null = null;
    // A family member's pick for today comes first (14 Dec 2026): one dinner, not two.
    const family = familyTonight();
    const pick = family ? family.familyPickToday(family.useFamilyTonight.getState().pick) : null;
    if (pick) dish = { title: pick.title, minutes: null, toGet: 0, by: pick.by ? translate('cookNow.widget_family', { name: pick.by }) : translate('cookNow.widget_family_noname') };
    const rotation = !dish && names.length ? forYou() : null;
    if (rotation) {
      try {
        const { tonightPick } = require('@/recipes/cookNow') as typeof import('@/recipes/cookNow');
        const { recipeTitle } = require('@/utils/recipeTitle') as typeof import('@/utils/recipeTitle');
        const pick = tonightPick(rotation.cachedForYouRecipes(), (pool) => rotation.cookableFromPool(pool, names));
        if (pick) dish = { title: recipeTitle(pick.title), minutes: pick.minutes, toGet: Math.max(0, pick.total - pick.matched) };
      } catch {
        dish = null;
      }
    }
    return buildTonightSnapshot(
      dish,
      {
        eyebrow: translate('cookNow.widget_eyebrow'),
        minutes: (n) => translate('rescue.idea.minutes', { count: n }),
        allIn: translate('cookNow.all_in'),
        toGet: (n) => translate('cookNow.to_get', { count: n }),
        empty: translate('cookNow.widget_empty'),
      },
      buildOpts(now),
    );
  },
};

/** Build every snapshot from current store state (meal pictures only when already resolved). */
export function buildAll(now: Date = new Date(), photos: Record<string, string | null> = {}): Snapshots {
  return {
    fridge: build.fridge(now),
    shopping: build.shopping(now),
    kcal: build.kcal(now),
    meals: build.meals(now, photos),
    week: build.week(now),
    profile: build.profile(now),
    appearance: build.appearance(now),
    rhythm: build.rhythm(now),
    tonight: build.tonight(now),
  };
}

/** Meals snapshot with pictures: resolves each dish's small JPEG first (cached after the first time). */
async function mealsWithPhotos(now: Date = new Date()): Promise<Snapshots['meals']> {
  const today = usePlanStore.getState().today;
  const photos: Record<string, string | null> = {};
  if (today && today.date === localDate(now) && showDetails()) {
    await Promise.all(MEAL_SLOTS.map(async (slot) => {
      const m = today.slots[slot];
      if (m) photos[m.recipeKey] = await mealPhoto(m.image_url, m.recipeKey);
    }));
  }
  return build.meals(now, photos);
}

function signedIn(): boolean {
  return !!useAuthStore.getState().session;
}

export function installPhoneWidgetTriggers(): () => void {
  if (installed) return () => {};
  installed = true;
  const subs: (() => void)[] = [];

  let dirty = new Set<Part>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstMarkAt = 0;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    dirty = new Set();
  };
  const writeMeals = () => {
    void mealsWithPhotos().then((meals) => {
      if (signedIn()) void write({ meals });
    });
  };
  /** Build each marked snapshot once and write them together. */
  const run = () => {
    const parts = dirty;
    cancel();
    if (!parts.size || !signedIn()) return;
    if (parts.has('all')) {
      void write(buildAll());
      writeMeals();
      return;
    }
    const now = new Date();
    const part: Partial<Snapshots> = {};
    if (parts.has('fridge')) part.fridge = build.fridge(now);
    if (parts.has('shopping')) part.shopping = build.shopping(now);
    if (parts.has('kcal')) part.kcal = build.kcal(now);
    if (parts.has('week')) part.week = build.week(now);
    if (parts.has('appearance')) part.appearance = build.appearance(now);
    if (parts.has('rhythm') && Platform.OS === 'ios') part.rhythm = build.rhythm(now);
    if (parts.has('tonight')) part.tonight = build.tonight(now);
    if (Object.keys(part).length) void write(part);
    if (parts.has('meals')) writeMeals();
  };
  const mark = (part: Part) => {
    if (!signedIn()) return;
    dirty.add(part);
    const now = Date.now();
    if (timer) clearTimeout(timer);
    else firstMarkAt = now;
    timer = setTimeout(run, Math.max(0, Math.min(TRIGGER_DEBOUNCE_MS, firstMarkAt + TRIGGER_MAX_WAIT_MS - now)));
  };
  const push = (part: Exclude<Part, 'all' | 'meals' | 'rhythm'>) => mark(part);
  const pushMeals = () => mark('meals');
  const pushAll = () => mark('all');
  const pushRhythm = () => {
    if (Platform.OS === 'ios') mark('rhythm');
  };
  // Tonight's Lock Screen check-in taps (iOS 17+), saved for the signed-in account.
  const syncCheckins = () => {
    if (Platform.OS === 'ios' && signedIn()) void syncPendingCheckins(userId());
  };
  // The shopping widget's ticks (iOS 17+); the list is rebuilt once some have left the queue.
  const syncTicks = () => {
    if (Platform.OS === 'ios' && signedIn()) {
      void syncShoppingTicks(userId()).then((left) => {
        if (left > 0) push('shopping');
      });
    }
  };

  subs.push(useInventoryStore.subscribe((s, prev) => {
    if (s.items !== prev.items) {
      push('fridge');
      push('tonight');
      pushRhythm();
    }
  }));
  // A new For-you answer (new day, language, fridge) changes tonight's dish.
  const rotation = forYou();
  if (rotation) subs.push(rotation.onForYouChange(() => push('tonight')));
  const family = familyTonight();
  if (family) subs.push(family.useFamilyTonight.subscribe((s, prev) => {
    if (s.pick !== prev.pick) push('tonight');
  }));
  subs.push(useCheckinStore.subscribe((s, prev) => {
    if (s.rows !== prev.rows || s.userId !== prev.userId || s.loadedAt !== prev.loadedAt) pushRhythm();
  }));
  subs.push(useRitualsStore.subscribe((s, prev) => {
    if (s.lookedDay !== prev.lookedDay || s.rescued !== prev.rescued) pushRhythm();
  }));
  subs.push(useGuideStore.subscribe((s, prev) => {
    if (s.dismissed !== prev.dismissed) pushRhythm();
  }));
  subs.push(useShoppingListStore.subscribe((s, prev) => {
    if (s.lists !== prev.lists || s.currentListId !== prev.currentListId) push('shopping');
  }));
  subs.push(useKcalStore.subscribe((s, prev) => {
    if (s.today !== prev.today || s.goal !== prev.goal) push('kcal');
  }));
  subs.push(usePlanStore.subscribe((s, prev) => {
    if (s.today !== prev.today) pushMeals();
  }));
  subs.push(useAnalyticsStore.subscribe((s, prev) => {
    if (s.byPeriod.week !== prev.byPeriod.week) push('week');
  }));
  subs.push(useSubscriptionStore.subscribe((s, prev) => {
    if (s.planId !== prev.planId) pushAll();
  }));
  subs.push(useUserStore.subscribe((s, prev) => {
    if (
      s.settings?.widgetShowDetails !== prev.settings?.widgetShowDetails ||
      s.settings?.language !== prev.settings?.language ||
      s.profile?.fullName !== prev.profile?.fullName
    ) pushAll();
    else if (s.settings?.appearance !== prev.settings?.appearance) push('appearance');
    const prefs = s.settings?.notificationPrefs;
    const before = prev.settings?.notificationPrefs;
    if (prefs?.checkin !== before?.checkin || prefs?.checkinTime !== before?.checkinTime) pushRhythm();
  }));
  subs.push(useAuthStore.subscribe((s, prev) => {
    if (prev.session && !s.session) {
      cancel();
      void clear(locale());
    }
    else if (!prev.session && s.session) {
      pushAll();
      syncCheckins();
      syncTicks();
    }
  }));

  const onAppState = (next: AppStateStatus) => {
    if (next === 'background' || next === 'inactive') {
      run();
      void flush();
    }
    if (next === 'active') {
      syncTicks();
      syncCheckins();
    }
  };
  const appState = AppState.addEventListener('change', onAppState);
  subs.push(() => appState.remove());

  // Anything the widgets queued while the app was closed.
  syncTicks();
  syncCheckins();

  // First write so a fresh install does not show the empty state longer than needed.
  pushAll();

  return () => {
    for (const off of subs) off();
    cancel();
    installed = false;
  };
}
