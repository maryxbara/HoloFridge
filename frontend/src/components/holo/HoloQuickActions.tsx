/**
 * HoloQuickActions — the row of chips under an assistant answer, shared by
 * every Holo chat (main chat, topic chats, recipe and shopping panels).
 *
 * The chips come from two places: `actions[]` the server attached to the
 * answer (HoloChatResponseSchema) and what the answer itself is about (a
 * recipe card gets "Open recipe", a shopping card "Shopping list", …). The
 * last answer in a chat always offers a way around the app, so a user is never
 * left with a sentence and nothing to tap.
 *
 * Nothing here mutates anything by itself: a chip either navigates, sends a
 * follow-up the user can read before it goes, or adds the named items to the
 * shopping list on that one tap.
 */

import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import * as Haptics from 'expo-haptics';
import { QuickReplyChips } from './QuickReplyChips';
import type { RootStackParamList } from '@/navigation/types';
import type { ChatMessage } from '@/store/useChatStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { isShoppingLimitError } from '@/features/subscription/shoppingLimit';
import { holoToast } from '@/store/useHoloToastStore';
import { parseIngredientAmount } from '@/utils/ingredientAmount';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { nameKey } from '@/shopping/essentials';
import { openInventory } from '@/widgets/links';

export type HoloQuickActionScope = 'main' | 'topic' | 'recipe' | 'shopping';

export type HoloNavTarget =
  | 'home'
  | 'recipes'
  | 'shopping'
  | 'meal_plan'
  | 'kcal'
  | 'add_item';

export type HoloQuickActionRun =
  | { kind: 'navigate'; target: HoloNavTarget }
  | { kind: 'open_recipe'; recipeId: string }
  /** `suggestion`: the suggested question this repeats, so the server knows it exactly. */
  | { kind: 'send'; text: string; suggestion?: string }
  | {
      kind: 'add_to_shopping';
      items: string[];
      recipeId?: string | null;
      recipeTitle?: string | null;
    };

export interface HoloQuickAction {
  id: string;
  label: string;
  run: HoloQuickActionRun;
}

const MAX_ACTIONS = 4;

/** Server `open_screen` params → a place in the app. Unknown screens are dropped. */
const SCREEN_TARGETS: Record<string, HoloNavTarget> = {
  home: 'home',
  fridge: 'home',
  inventory: 'home',
  recipes: 'recipes',
  recipe: 'recipes',
  shopping: 'shopping',
  shopping_list: 'shopping',
  shoppinglist: 'shopping',
  meal_plan: 'meal_plan',
  mealplan: 'meal_plan',
  plan: 'meal_plan',
  week_plan: 'meal_plan',
  kcal: 'kcal',
  calories: 'kcal',
  nutrition: 'kcal',
  add_item: 'add_item',
  add: 'add_item',
};

const NAV_LABEL_KEYS: Record<HoloNavTarget, string> = {
  home: 'holo.quickActions.openFridge',
  recipes: 'holo.quickActions.openRecipes',
  shopping: 'holo.quickActions.openShopping',
  meal_plan: 'holo.quickActions.openMealPlan',
  kcal: 'holo.quickActions.openKcal',
  add_item: 'holo.quickActions.addItem',
};

// Accepts react-i18next's `t` and a plain stub in tests.
type Translate = TFunction | ((key: string) => string);

const asStringList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim())
    : typeof value === 'string' && value.trim()
      ? [value.trim()]
      : [];

function navAction(target: HoloNavTarget, t: (key: string) => string, label?: string): HoloQuickAction {
  return { id: `nav:${target}`, label: label || t(NAV_LABEL_KEYS[target]), run: { kind: 'navigate', target } };
}

/**
 * Build the chip list for one assistant message.
 *
 * `extra` are the surface's own context actions (the recipe panel's "Add
 * missing to list", the shopping panel's "Recipes"); they come first because
 * they are the ones the user is most likely in that chat for.
 */
export function deriveQuickActions(args: {
  message: Pick<ChatMessage, 'role' | 'content' | 'metadata'> & { pending?: boolean };
  scope: HoloQuickActionScope;
  isLast: boolean;
  t: Translate;
  extra?: HoloQuickAction[];
}): HoloQuickAction[] {
  const { message, isLast } = args;
  if (message.role !== 'assistant' || message.pending) return [];
  const t = (key: string): string => String((args.t as (k: string) => unknown)(key));

  const out: HoloQuickAction[] = [];
  const seen = new Set<string>();
  const push = (action: HoloQuickAction | null | undefined) => {
    if (!action || seen.has(action.id) || out.length >= MAX_ACTIONS) return;
    seen.add(action.id);
    out.push(action);
  };

  (args.extra ?? []).forEach(push);

  const data = (message.metadata?.data ?? {}) as Record<string, any>;
  const type = message.metadata?.type;
  const recipe = data.recipe as Record<string, any> | undefined;
  const recipeId: string | null =
    typeof recipe?.recipe_id === 'string' && recipe.recipe_id ? recipe.recipe_id : null;
  const needToBuy = asStringList(recipe?.ingredients_need_to_buy);
  const missingFromGrounding = asStringList(data.grounding?.missing_items);
  const hasRecipeCard = type === 'recipe_suggestions' && !!recipe;

  // 1. What the server attached to the answer.
  const serverActions: Array<Record<string, any>> = Array.isArray(data.actions) ? data.actions : [];
  for (const a of serverActions) {
    if (!a || typeof a.type !== 'string') continue;
    const label = typeof a.label === 'string' ? a.label.trim() : '';
    const params = (a.params ?? {}) as Record<string, unknown>;
    switch (a.type) {
      case 'open_screen': {
        const screenKey = String(params.screen ?? params.target ?? '').toLowerCase();
        const target = SCREEN_TARGETS[screenKey];
        if (target) push(navAction(target, t, label));
        break;
      }
      case 'add_to_shopping_list': {
        const items = asStringList(params.items ?? params.item);
        const list = items.length ? items : needToBuy.length ? needToBuy : missingFromGrounding;
        // The recipe card already has its own "Add to list" button for these.
        if (list.length && !(hasRecipeCard && list === needToBuy)) {
          push({
            id: 'shopping:add',
            label: label || t('holo.quickActions.addToList'),
            run: { kind: 'add_to_shopping', items: list, recipeId, recipeTitle: recipe?.title ?? null },
          });
        }
        break;
      }
      case 'start_cook_mode':
      case 'save_recipe':
      case 'start_recipe_from_list': {
        const id = typeof params.recipe_id === 'string' ? params.recipe_id : recipeId;
        if (id && !hasRecipeCard) {
          push({ id: `recipe:${id}`, label: label || t('holo.quickActions.openRecipe'), run: { kind: 'open_recipe', recipeId: id } });
        }
        break;
      }
      case 'save_shopping_list':
        push(navAction('shopping', t, label));
        break;
      default:
        // another_recipe, suggest_recipe, show_recipes_for_item, set_reminder,
        // inventory_*: a follow-up Holo answers on the next turn.
        if (label) {
          const suggestion = typeof params.suggestion === 'string' && params.suggestion ? params.suggestion : undefined;
          push({ id: suggestion ? `send:${a.type}:${suggestion}` : `send:${a.type}`, label, run: { kind: 'send', text: label, ...(suggestion ? { suggestion } : {}) } });
        }
    }
  }

  // 2. What the answer is about.
  switch (type) {
    case 'recipe_suggestions':
      // The card carries Cook now / Add to list; offer the next step instead.
      push({ id: 'send:another_recipe', label: t('holo.quickActions.anotherIdea'), run: { kind: 'send', text: t('holo.quickActions.anotherIdeaMessage') } });
      push(navAction('recipes', t));
      break;
    case 'shopping_list':
      if (args.scope !== 'shopping') push(navAction('shopping', t));
      if (missingFromGrounding.length) {
        push({ id: 'shopping:add', label: t('holo.quickActions.addToList'), run: { kind: 'add_to_shopping', items: missingFromGrounding } });
      }
      break;
    case 'expiring_items':
    case 'inventory_list':
    case 'inventory_summary':
      push({ id: 'send:cook_these', label: t('holo.quickActions.cookWithThese'), run: { kind: 'send', text: t('holo.quickActions.cookWithTheseMessage') } });
      push(navAction('home', t));
      break;
    case 'week_plan':
      push(navAction('meal_plan', t));
      push(navAction('shopping', t));
      break;
    case 'storage':
    case 'howto':
      push(navAction('home', t));
      break;
    default:
      if (missingFromGrounding.length) {
        push({ id: 'shopping:add', label: t('holo.quickActions.addToList'), run: { kind: 'add_to_shopping', items: missingFromGrounding } });
      }
  }

  // 3. The last answer always points somewhere in the app — never to the
  // screen the chat is already sitting on.
  if (isLast) {
    push(navAction('recipes', t));
    if (args.scope !== 'shopping') push(navAction('shopping', t));
    push(navAction('home', t));
  }

  return out;
}

export interface UseHoloQuickActionRunnerOptions {
  /** Send a follow-up message in this chat. Chips of kind `send` are hidden without it. */
  send?: (text: string, suggestion?: string) => void | Promise<void>;
  /** Called before leaving the screen (the panels present in a Modal that must close first). */
  beforeNavigate?: () => void;
  /** Where Pricing should return after an upgrade started from this chat. */
  returnRoute?: { route: keyof RootStackParamList; params?: Record<string, unknown> };
}

/** Executes a quick action: navigate, open a recipe, send a follow-up, or add to the shopping list. */
export function useHoloQuickActionRunner(options: UseHoloQuickActionRunnerOptions = {}) {
  const { send, beforeNavigate, returnRoute } = options;
  const { t } = useTranslation();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const handleShoppingLimit = useShoppingLimitGate();
  const { user } = useAuthStore();
  const lists = useShoppingListStore((s) => s.lists);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const createList = useShoppingListStore((s) => s.createList);
  const setCurrentList = useShoppingListStore((s) => s.setCurrentList);
  const addItem = useShoppingListStore((s) => s.addItem);
  const fetchLists = useShoppingListStore((s) => s.fetchLists);
  const fetchListItems = useShoppingListStore((s) => s.fetchListItems);

  const goTo = React.useCallback(
    (target: HoloNavTarget) => {
      beforeNavigate?.();
      switch (target) {
        // Labelled "Open fridge": the product list, wherever Home v2 keeps it.
        case 'home':
          openInventory(navigation as any);
          break;
        case 'recipes':
          navigation.popTo('Main', { screen: 'Recipes' } as never);
          break;
        case 'shopping':
          navigation.popTo('Main', { screen: 'ShoppingList' } as never);
          break;
        case 'meal_plan':
          navigation.navigate('MealPlanWeek');
          break;
        case 'kcal':
          navigation.navigate('KcalDay', undefined);
          break;
        case 'add_item':
          navigation.navigate('AddItem', undefined);
          break;
      }
    },
    [beforeNavigate, navigation]
  );

  const addToShopping = React.useCallback(
    async (run: Extract<HoloQuickActionRun, { kind: 'add_to_shopping' }>) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));
      try {
        const userId = user?.id;
        // The list the user has open, the one Holo read; the newest otherwise.
        let listId = (currentListId && lists.some((l) => l.id === currentListId) ? currentListId : null) ?? lists[0]?.id;
        if (!listId) listId = await createList(t('alerts.myShoppingList') || 'My Shopping List', userId);
        if (!listId) {
          holoToast.error(t('alerts.couldNotCreateShoppingList'), { id: toastId, title: t('holoToast.title.error', 'Oops') });
          return;
        }
        setCurrentList(listId);
        const title = run.recipeTitle ?? '';
        const shortTitle = title.length > 22 ? title.slice(0, 20).trimEnd() + '…' : title;
        // A line already open on the list is not added again: adding merges by
        // name and raises the quantity, so a second tap doubled the milk.
        const openNames = new Set(
          (lists.find((l) => l.id === listId)?.items ?? []).filter((i) => !i.is_checked).map((i) => nameKey(i.name))
        );
        let added = 0;
        for (const line of run.items) {
          const parsed = parseIngredientAmount(line);
          if (!parsed.name) continue;
          const key = nameKey(parsed.name);
          if (openNames.has(key)) continue;
          openNames.add(key);
          added += 1;
          await addItem(listId, {
            name: parsed.name,
            quantity: parsed.quantity || 1,
            unit: parsed.unit || 'pcs',
            is_checked: false,
            aisle_category: getShoppingCategoryFromIngredient(parsed.name) || 'other',
            source: run.recipeId || title ? 'recipe' : 'quick_add',
            recipe_id: run.recipeId ?? null,
            recipe_name: shortTitle || null,
          });
        }
        if (userId) {
          await fetchLists(userId);
          await fetchListItems(listId);
        }
        if (added === 0) holoToast.success(t('holoToast.shopping.alreadyOnList'), { id: toastId });
        else holoToast.success(t('holoToast.shopping.added', { count: added }), { id: toastId });
      } catch (error) {
        if (isShoppingLimitError(error)) {
          beforeNavigate?.();
          handleShoppingLimit(error, {
            toastId,
            returnRoute: returnRoute?.route ?? 'Main',
            returnParams: returnRoute?.params ?? { screen: 'Holo' },
          });
          return;
        }
        holoToast.error(t('holoToast.shopping.failed'), { id: toastId, title: t('holoToast.title.error', 'Oops') });
      }
    },
    [addItem, beforeNavigate, createList, currentListId, fetchListItems, fetchLists, handleShoppingLimit, lists, returnRoute, setCurrentList, t, user?.id]
  );

  return React.useCallback(
    async (action: HoloQuickAction) => {
      const { run } = action;
      switch (run.kind) {
        case 'navigate':
          goTo(run.target);
          return;
        case 'open_recipe':
          beforeNavigate?.();
          navigation.navigate('RecipeDetail', { recipeId: run.recipeId });
          return;
        case 'send':
          await send?.(run.text, run.suggestion);
          return;
        case 'add_to_shopping':
          await addToShopping(run);
          return;
      }
    },
    [addToShopping, beforeNavigate, goTo, navigation, send]
  );
}

interface HoloQuickActionsProps {
  message: Pick<ChatMessage, 'role' | 'content' | 'metadata'> & { pending?: boolean };
  scope: HoloQuickActionScope;
  isLast: boolean;
  extra?: HoloQuickAction[];
  onRun: (action: HoloQuickAction) => void | Promise<void>;
  /** Without a sender, follow-up chips are left out. */
  canSend?: boolean;
  testID?: string;
}

/** The chip row for one assistant message. Renders nothing when there is nothing to offer. */
export const HoloQuickActions: React.FC<HoloQuickActionsProps> = React.memo(function HoloQuickActions({
  message,
  scope,
  isLast,
  extra,
  onRun,
  canSend = true,
  testID = 'holo-quick-actions',
}) {
  const { t } = useTranslation();
  const actions = React.useMemo(() => {
    const all = deriveQuickActions({ message, scope, isLast, t, extra });
    return canSend ? all : all.filter((a) => a.run.kind !== 'send');
  }, [message, scope, isLast, t, extra, canSend]);

  if (actions.length === 0) return null;

  return (
    <QuickReplyChips
      testID={testID}
      replies={actions.map((a) => ({ id: a.id, text: a.label }))}
      onSelect={(reply) => {
        const action = actions.find((a) => a.id === reply.id);
        if (action) void onRun(action);
      }}
    />
  );
});
