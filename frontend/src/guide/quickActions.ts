/**
 * The quick actions the "+" button can hold (Part C2; editable since 9 Oct).
 * Data only, no imports, so the guide store can read it without pulling in
 * navigation. `runQuickAction` in `navigate.ts` says where each one goes.
 */

export type QuickActionKey =
  | 'photo_meal'
  | 'log_meal'
  | 'add_product'
  | 'scan_barcode'
  | 'add_to_list'
  | 'ask_holo'
  | 'open_fridge'
  | 'expiring_soon'
  | 'scan_receipt'
  | 'scan_multi'
  | 'search_fridge'
  | 'kcal_today'
  | 'kcal_goal'
  | 'find_recipe'
  | 'cook_expiring'
  | 'create_recipe'
  | 'import_recipe'
  | 'my_recipes'
  | 'meal_plan_week'
  | 'open_shopping'
  | 'talk_holo'
  | 'chat_history'
  // 10 Oct: more product actions, and Family mode on both menus.
  | 'scan_product'
  | 'voice_add'
  | 'open_freezer'
  | 'open_pantry'
  | 'recently_deleted'
  | 'family_mode'
  | 'update_inventory';

/**
 * Which "+" menu: Home's holds anything; the fridge page's holds only what you
 * do with products there (Mariia, 10 Oct: "in fridge should be its own quick
 * actions, by functional of fridge page, products"). Each is chosen and
 * ordered on its own.
 */
export type QuickMenu = 'home' | 'fridge';

/** The default "+" menu on Home, before the user edits it. */
export const QUICK_ACTIONS: QuickActionKey[] = ['photo_meal', 'log_meal', 'add_product', 'scan_barcode', 'add_to_list', 'ask_holo'];

/** The default "+" menu on the fridge page: the product actions, scanning first. */
export const FRIDGE_QUICK_ACTIONS: QuickActionKey[] = ['add_product', 'update_inventory', 'scan_receipt', 'scan_multi', 'search_fridge', 'expiring_soon'];

/** The column must fit above the button on the smallest phone (Mariia, 9 Oct: up to 6). */
export const MAX_QUICK_ACTIONS = 6;

export type QuickSectionKey = 'fridge' | 'food' | 'recipes' | 'shopping' | 'family' | 'holo';

export interface QuickSection {
  key: QuickSectionKey;
  actions: QuickActionKey[];
}

/** Every action, by section, in the order the Home editor lists them. */
export const QUICK_SECTIONS: QuickSection[] = [
  // 10 Oct: the fridge page lost its Add item / search row; both live here now.
  // Every way a product gets in (type, barcode, photo, receipt, several, voice),
  // the other storages, and the bin.
  {
    key: 'fridge',
    actions: ['open_fridge', 'open_freezer', 'open_pantry', 'expiring_soon', 'add_product', 'update_inventory', 'search_fridge', 'scan_barcode', 'scan_product', 'scan_receipt', 'scan_multi', 'voice_add', 'recently_deleted'],
  },
  { key: 'food', actions: ['photo_meal', 'log_meal', 'kcal_today', 'kcal_goal'] },
  { key: 'recipes', actions: ['find_recipe', 'cook_expiring', 'create_recipe', 'import_recipe', 'my_recipes', 'meal_plan_week'] },
  { key: 'shopping', actions: ['add_to_list', 'open_shopping'] },
  { key: 'family', actions: ['family_mode'] },
  { key: 'holo', actions: ['ask_holo', 'talk_holo', 'chat_history'] },
];

/**
 * What the fridge page's editor offers: the fridge section without "Open
 * fridge" (the page is already open), putting a product on the shopping list,
 * and Family mode. Nothing about meals, kcal, recipes or chat.
 */
export const FRIDGE_QUICK_SECTIONS: QuickSection[] = [
  {
    key: 'fridge',
    actions: ['add_product', 'update_inventory', 'scan_barcode', 'scan_product', 'scan_receipt', 'scan_multi', 'voice_add', 'search_fridge', 'expiring_soon', 'open_freezer', 'open_pantry', 'recently_deleted'],
  },
  { key: 'shopping', actions: ['add_to_list'] },
  { key: 'family', actions: ['family_mode'] },
];

export const ALL_QUICK_ACTIONS: QuickActionKey[] = QUICK_SECTIONS.flatMap((s) => s.actions);

export function quickSectionsFor(menu: QuickMenu): QuickSection[] {
  return menu === 'fridge' ? FRIDGE_QUICK_SECTIONS : QUICK_SECTIONS;
}

export function defaultQuickActions(menu: QuickMenu): QuickActionKey[] {
  return menu === 'fridge' ? FRIDGE_QUICK_ACTIONS : QUICK_ACTIONS;
}

/** The keys a menu may hold; anything else saved for it is dropped. */
export function quickOptionsFor(menu: QuickMenu): QuickActionKey[] {
  return quickSectionsFor(menu).flatMap((s) => s.actions);
}
