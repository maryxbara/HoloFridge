/**
 * Where each V3 bridge key opens, through the screens the app already has.
 * home.inventory.sortExpiry opens the fridge's expiring list (Inventory has no
 * sort by date); shopping.add opens the Shopping list (no "missing items"
 * route yet, Mariia 13 Nov); coach.workout opens today's workout when the
 * trainer set one, else Coach today.
 */

import type { StackNavigationProp } from '@react-navigation/stack';
import { create } from 'zustand';
import type { RootStackParamList } from '@/navigation/types';
import { openInventory } from '@/widgets/links';
import { useCoachStore } from '@/coach/useCoachStore';
import type { Teacher } from '@/academy/poses';
import { isBridgeRoute, type BridgeRoute } from './bridgeRoutes';

type Nav = StackNavigationProp<RootStackParamList>;

/** The page a key opens, for "Open …" (academy.v3.bridge.open.<page>). */
export type BridgePage = 'home' | 'recipes' | 'meal_plan' | 'shopping' | 'scan' | 'workout' | 'coach' | 'progress' | 'messages';

export const BRIDGE_PAGE: Readonly<Record<BridgeRoute, BridgePage>> = {
  'home.inventory': 'home',
  'home.inventory.add': 'home',
  'home.inventory.sortExpiry': 'home',
  'recipes.today': 'recipes',
  'recipes.mealPlan': 'meal_plan',
  'shopping.list': 'shopping',
  'shopping.add': 'shopping',
  scan: 'scan',
  'coach.workout': 'workout',
  'coach.space': 'coach',
  'coach.progress': 'progress',
  messages: 'messages',
};

const OPEN: Readonly<Record<BridgeRoute, (nav: Nav) => void>> = {
  'home.inventory': (nav) => openInventory(nav),
  'home.inventory.add': (nav) => nav.navigate('AddItem'),
  'home.inventory.sortExpiry': (nav) => openInventory(nav, { openExpiring: true }),
  'recipes.today': (nav) => nav.popTo('Main', { screen: 'Recipes' }),
  'recipes.mealPlan': (nav) => nav.popTo('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } }),
  'shopping.list': (nav) => nav.popTo('Main', { screen: 'ShoppingList' }),
  'shopping.add': (nav) => nav.popTo('Main', { screen: 'ShoppingList' }),
  scan: (nav) => nav.navigate('Scan', {}),
  'coach.workout': (nav) => {
    const workout = useCoachStore.getState().today?.workout;
    if (workout) nav.navigate('CoachWorkout', { dayId: workout.id });
    else nav.navigate('CoachSpace', { tab: 'today' });
  },
  'coach.space': (nav) => nav.navigate('CoachSpace', { tab: 'today' }),
  'coach.progress': (nav) => nav.navigate('CoachSpace', { tab: 'progress' }),
  messages: (nav) => nav.navigate('TrainerThread'),
};

/**
 * The control Holo points at, per screen of the opened page: a TourAnchor id.
 * Only the add, scan, list and sort pages have one; the rest show the line
 * alone. Adding goes Add item → Manually → review → Save; the expiring list
 * is already sorted by date, so sortExpiry points at the list.
 */
export const BRIDGE_ANCHOR: Readonly<Record<BridgeRoute, Readonly<Record<string, string>> | null>> = {
  'home.inventory': null,
  'home.inventory.add': { AddItem: 'addItem.manualMethod', AddManualReview: 'bridge.addManual.save', AddManualCreateCustom: 'bridge.addItem.save' },
  'home.inventory.sortExpiry': { Inventory: 'bridge.inventory.expiring', Home: 'bridge.inventory.expiring' },
  'recipes.today': null,
  'recipes.mealPlan': null,
  'shopping.list': { ShoppingList: 'shopping.addButton' },
  'shopping.add': { ShoppingList: 'shopping.addButton' },
  scan: { Scan: 'bridge.scan.capture' },
  'coach.workout': null,
  'coach.space': null,
  'coach.progress': null,
  messages: null,
};

/** The screens (current route names) a key's hint shows on. */
export const BRIDGE_SCREENS: Readonly<Record<BridgeRoute, readonly string[]>> = {
  'home.inventory': ['Inventory', 'Home'],
  'home.inventory.add': ['AddItem', 'AddManualSelect', 'AddManualReview', 'AddManualCreateCustom'],
  'home.inventory.sortExpiry': ['Inventory', 'Home'],
  'recipes.today': ['Recipes'],
  'recipes.mealPlan': ['Recipes'],
  'shopping.list': ['ShoppingList'],
  'shopping.add': ['ShoppingList'],
  scan: ['Scan'],
  'coach.workout': ['CoachWorkout', 'CoachSpace'],
  'coach.space': ['CoachSpace'],
  'coach.progress': ['CoachSpace'],
  messages: ['TrainerThread'],
};

/**
 * What counts as the action done: an item added to the fridge or the shopping list,
 * a recipe opened (its page or cook mode), or — for pages that only need a look —
 * a few seconds on the page. 24 Nov 2026 (Mariia): every bridge can finish, so the
 * lesson always gets its "Done. Back to the lesson." and nobody is stranded.
 */
export type BridgeActionKind = 'inventory' | 'shopping' | 'recipe' | 'view';
export const BRIDGE_ACTION: Readonly<Record<BridgeRoute, BridgeActionKind>> = {
  'home.inventory': 'view',
  'home.inventory.add': 'inventory',
  'home.inventory.sortExpiry': 'view',
  'recipes.today': 'recipe',
  'recipes.mealPlan': 'view',
  'shopping.list': 'shopping',
  'shopping.add': 'shopping',
  scan: 'inventory',
  'coach.workout': 'view',
  'coach.space': 'view',
  'coach.progress': 'view',
  messages: 'view',
};

/** Screens that count as "a recipe opened". */
export const RECIPE_SCREENS: readonly string[] = ['RecipeDetail', 'Cook'];
/** How long a look-only page has to stay open to count. */
export const VIEW_MS = 2500;

export interface BridgeGuideState {
  route: BridgeRoute;
  /** The lesson's action line, already in the user's language. */
  action: string;
  /** The lesson to go back to; null in an exam or a Preview without one. */
  lessonId: string | null;
  /** Holo points at the control with a dot; Legram only lights it up. */
  who: Teacher;
  /** The lesson was opened from Preview, and goes back as one. */
  preview?: boolean;
  /** The action happened: "Done. Back to the lesson." */
  done: boolean;
  /** Where "back" goes when it isn't a track lesson (25 Nov 2026: Knowledge cards). */
  back?: { screen: string; params?: Record<string, unknown> };
}

/** The lesson to reopen at its bridge, with the bridge done. */
export interface BridgeResume {
  lessonId: string;
  preview: boolean;
}

interface BridgeGuideStore {
  guide: BridgeGuideState | null;
  resume: BridgeResume | null;
  start: (g: Omit<BridgeGuideState, 'done' | 'who'> & { who?: Teacher }) => void;
  markDone: () => void;
  clear: () => void;
  /** "Done. Back to the lesson.": the hint goes; a done action with a lesson is kept to resume. */
  backToLesson: () => BridgeResume | null;
  /** The lesson screen took the resume. */
  resumed: () => void;
}

/** The teacher's hint on the page a bridge opened; on the device only, never sent. */
export const useBridgeGuide = create<BridgeGuideStore>()((set, get) => ({
  guide: null,
  resume: null,
  start: (g) => set({ guide: { ...g, who: g.who ?? 'holo', done: false }, resume: null }),
  markDone: () => set((s) => (s.guide && !s.guide.done ? { guide: { ...s.guide, done: true } } : s)),
  clear: () => set({ guide: null }),
  backToLesson: () => {
    const g = get().guide;
    const resume = g?.done && g.lessonId ? { lessonId: g.lessonId, preview: g.preview ?? false } : null;
    set({ guide: null, resume });
    return resume;
  },
  resumed: () => set({ resume: null }),
}));

/**
 * Opens the bridge's page; false (and nothing opens) for a key off the list.
 * With `guide`, the teacher's hint waits on the opened page.
 */
export function openBridge(nav: Nav, route: string, guide?: { action: string; lessonId: string | null; who?: Teacher; preview?: boolean; back?: { screen: string; params?: Record<string, unknown> } }): boolean {
  if (!isBridgeRoute(route)) return false;
  if (guide) useBridgeGuide.getState().start({ route, ...guide });
  OPEN[route](nav);
  return true;
}
