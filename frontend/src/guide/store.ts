/**
 * Guide store (S14): the ranked cards per page, merged with the device-side
 * activity cards, plus the "seen" set that drives the red dot on the header
 * Holo. One fetch per page per focus; dismissals echo locally at once.
 *
 * Seen state lives on the device until S21 adds `guide_seen` on the server;
 * only card types are stored, never card contents.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { useActivityCache } from '@/health';
import { normalizePlanId } from '@/features/subscription/plans';
import { dismissGuideCard, fetchGuideCards, type GuideHints } from './guideApi';
import { activityCards, mergeCards } from './activityRules';
import { cardsForWidget, MAX_CARDS_PER_PAGE, type Card, type GuidePage, type GuideWidget, type Tier } from './rules';
import { defaultQuickActions, MAX_QUICK_ACTIONS, quickOptionsFor, type QuickActionKey, type QuickMenu } from './quickActions';

const PAGES: GuidePage[] = ['home', 'recipes', 'shopping', 'profile', 'kcal', 'inventory'];
const REFRESH_MS = 60_000;
const SEEN_TTL_MS = 24 * 60 * 60 * 1000;

interface GuideState {
  cards: Record<GuidePage, Card[]>;
  loadedAt: Partial<Record<GuidePage, number>>;
  loading: Partial<Record<GuidePage, boolean>>;
  /** card type → epoch ms the user last opened the sheet or bubbles containing it. */
  seen: Record<string, number>;
  /** Local echo of 7-day dismissals: type → ISO. */
  dismissed: Record<string, string>;
  /** Quick action usage counts. */
  quickCounts: Partial<Record<QuickActionKey, number>>;
  /** Home's "+" menu as the user chose it, in their order; null = the default `QUICK_ACTIONS`. */
  quickPinned: QuickActionKey[] | null;
  /** The fridge page's own "+" menu (10 Oct); null = the default `FRIDGE_QUICK_ACTIONS`. */
  fridgeQuickPinned: QuickActionKey[] | null;
  /** S20 Profile "Holo suggestions" switch (device-local). Off = no cards anywhere. */
  enabled: boolean;
  /** widget → local day (YYYY-MM-DD) its bubbles last opened; drives the once-a-day auto open. */
  openedOn: Partial<Record<GuideWidget, string>>;

  setEnabled: (enabled: boolean) => void;
  markOpened: (widget: GuideWidget) => void;
  load: (page: GuidePage, hints?: GuideHints, force?: boolean) => Promise<void>;
  dismiss: (card: Card) => void;
  markSeen: (cards: readonly Card[]) => void;
  countQuickAction: (key: QuickActionKey) => void;
  /** Adds or takes off one action; returns false when the menu is already full. */
  toggleQuickAction: (key: QuickActionKey, menu?: QuickMenu) => boolean;
  setQuickOrder: (keys: QuickActionKey[], menu?: QuickMenu) => void;
  moveQuickAction: (key: QuickActionKey, delta: -1 | 1, menu?: QuickMenu) => void;
  reset: () => void;
}

const emptyCards = (): Record<GuidePage, Card[]> => ({ home: [], recipes: [], shopping: [], profile: [], kcal: [], inventory: [] });

function tier(): Tier {
  return normalizePlanId(useSubscriptionStore.getState().planId) as Tier;
}

function deviceCards(page: GuidePage, dismissed: Record<string, string>, now: Date): Card[] {
  const consent = useHealthConsentStore.getState();
  return activityCards(page, {
    tier: tier(),
    accepted: consent.accepted,
    connected: consent.connected,
    today: useActivityCache.getState().today,
    hour: now.getHours(),
    dismissals: dismissed,
    nowIso: now.toISOString(),
  });
}

export const useGuideStore = create<GuideState>()(
  persist(
    (set, get) => ({
      cards: emptyCards(),
      loadedAt: {},
      loading: {},
      seen: {},
      dismissed: {},
      quickCounts: {},
      quickPinned: null,
      fridgeQuickPinned: null,
      enabled: true,
      openedOn: {},

      setEnabled: (enabled) => {
        if (enabled) set({ enabled, loadedAt: {} });
        else set({ enabled, cards: emptyCards(), loadedAt: {} });
      },

      markOpened: (widget) => {
        const day = localDay();
        if (get().openedOn[widget] === day) return;
        set((s) => ({ openedOn: { ...s.openedOn, [widget]: day } }));
      },

      load: async (page, hints = {}, force = false) => {
        const { loadedAt, loading, enabled } = get();
        if (!enabled) return;
        const at = loadedAt[page];
        if (loading[page]) return;
        if (!force && at && Date.now() - at < REFRESH_MS) return;
        set((s) => ({ loading: { ...s.loading, [page]: true } }));
        try {
          const server = await fetchGuideCards(page, hints);
          const now = new Date();
          const dismissed = pruneDismissed(get().dismissed, now.getTime());
          const live = server.filter((c) => !dismissed[c.type]);
          const merged = mergeCards(live, deviceCards(page, dismissed, now), MAX_CARDS_PER_PAGE);
          set((s) => ({ cards: { ...s.cards, [page]: merged }, dismissed, loadedAt: { ...s.loadedAt, [page]: Date.now() }, loading: { ...s.loading, [page]: false } }));
        } catch {
          set((s) => ({ loading: { ...s.loading, [page]: false } }));
        }
      },

      dismiss: (card) => {
        const iso = new Date().toISOString();
        set((s) => {
          const cards = { ...s.cards };
          for (const p of PAGES) cards[p] = cards[p].filter((c) => c.type !== card.type);
          return { cards, dismissed: { ...s.dismissed, [card.type]: iso } };
        });
        void dismissGuideCard(card.type);
      },

      markSeen: (cards) => {
        // Only cards not already seen within the window: the bubbles call this from
        // an effect keyed on a freshly filtered array, so an unconditional set
        // re-rendered the widget host forever ("Maximum update depth", 8 Oct).
        const now = Date.now();
        const current = get().seen;
        const fresh = cards.filter((c) => !(current[c.type] && now - current[c.type] < SEEN_TTL_MS));
        if (!fresh.length) return;
        set((s) => {
          const seen = { ...s.seen };
          for (const c of fresh) seen[c.type] = now;
          return { seen };
        });
      },

      countQuickAction: (key) => set((s) => ({ quickCounts: { ...s.quickCounts, [key]: (s.quickCounts[key] ?? 0) + 1 } })),

      toggleQuickAction: (key, menu = 'home') => {
        const current = pinnedQuickActions(get(), menu);
        if (current.includes(key)) {
          set({ [pinnedField(menu)]: current.filter((k) => k !== key) });
          return true;
        }
        if (current.length >= MAX_QUICK_ACTIONS || !quickOptionsFor(menu).includes(key)) return false;
        set({ [pinnedField(menu)]: [...current, key] });
        return true;
      },

      setQuickOrder: (keys, menu = 'home') => {
        const allowed = quickOptionsFor(menu);
        set({ [pinnedField(menu)]: keys.filter((k) => allowed.includes(k)).slice(0, MAX_QUICK_ACTIONS) });
      },

      moveQuickAction: (key, delta, menu = 'home') => {
        const list = [...pinnedQuickActions(get(), menu)];
        const i = list.indexOf(key);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        set({ [pinnedField(menu)]: list });
      },

      reset: () => set({ cards: emptyCards(), loadedAt: {}, loading: {}, seen: {}, dismissed: {}, quickCounts: {}, openedOn: {}, quickPinned: null, fridgeQuickPinned: null }),
    }),
    {
      name: 'holo-guide',
      storage: zustandStorage,
      partialize: (s) => ({ seen: s.seen, dismissed: s.dismissed, quickCounts: s.quickCounts, quickPinned: s.quickPinned, fridgeQuickPinned: s.fridgeQuickPinned, enabled: s.enabled, openedOn: s.openedOn }),
    },
  ),
);

/** Cards for one widget's Holo button (≤ 3). */
export function selectWidgetCards(state: Pick<GuideState, 'cards'>, page: GuidePage, widget: GuideWidget): Card[] {
  return cardsForWidget(state.cards[page], widget);
}

/** True when a card on this page has not been opened in the last 24 h. */
export function hasUnseen(state: GuideState, page: GuidePage, now = Date.now()): boolean {
  return state.cards[page].some((c) => c.type !== 'tip' && !(state.seen[c.type] && now - state.seen[c.type] < SEEN_TTL_MS));
}

/** True when one of this widget's cards has not been opened in the last 24 h (the widget trigger's dot). */
export function hasUnseenWidget(state: Pick<GuideState, 'cards' | 'seen'>, page: GuidePage, widget: GuideWidget, now = Date.now()): boolean {
  return hasUnseenCards(state, selectWidgetCards(state, page, widget), now);
}

/** Same as `hasUnseenWidget` for a list that also holds device-built cards. */
export function hasUnseenCards(state: Pick<GuideState, 'seen'>, cards: readonly Card[], now = Date.now()): boolean {
  return cards.some((c) => !(state.seen[c.type] && now - state.seen[c.type] < SEEN_TTL_MS));
}

/** Local calendar day, YYYY-MM-DD. */
export function localDay(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Which field holds a menu's choice. */
function pinnedField(menu: QuickMenu): 'quickPinned' | 'fridgeQuickPinned' {
  return menu === 'fridge' ? 'fridgeQuickPinned' : 'quickPinned';
}

/**
 * A "+" menu in the user's order; unknown keys from an older build, and keys
 * that menu does not offer, are dropped. `fridgeQuickPinned` may be missing
 * on a store persisted before 10 Oct, hence the partial type.
 */
export function pinnedQuickActions(state: Pick<GuideState, 'quickPinned'> & Partial<Pick<GuideState, 'fridgeQuickPinned'>>, menu: QuickMenu = 'home'): QuickActionKey[] {
  const saved = menu === 'fridge' ? state.fridgeQuickPinned : state.quickPinned;
  if (!saved) return defaultQuickActions(menu);
  const allowed = quickOptionsFor(menu);
  return saved.filter((k) => allowed.includes(k)).slice(0, MAX_QUICK_ACTIONS);
}

/** Most used first, ties keep the default order. */
export function orderQuickActions(counts: Partial<Record<QuickActionKey, number>>, all: readonly QuickActionKey[]): QuickActionKey[] {
  return all
    .map((k, i) => ({ k, i, n: counts[k] ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map(({ k }) => k);
}

/** Drops local dismissals older than 7 days so the server's answer wins again. */
export function pruneDismissed(dismissed: Record<string, string>, now = Date.now(), days = 7): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, iso] of Object.entries(dismissed)) {
    const t = Date.parse(iso);
    if (!Number.isNaN(t) && now - t < days * 86_400_000) out[k] = iso;
  }
  return out;
}
