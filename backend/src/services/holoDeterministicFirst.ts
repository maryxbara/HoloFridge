/**
 * Which questions Holo answers from the database, without a model.
 *
 * The problem this solves: a Premium message used to reach `gpt-4o-mini` before
 * anything looked at what it said. "How many eggs do I have?" is a `SELECT`, and
 * we were paying a model to classify it and then paying a second model to phrase
 * the answer — for a number the model does not know and has to be told anyway.
 *
 * Only three questions escaped that, through a hand-written keyword prefilter:
 * what expired, what is expiring, what is in my fridge. Everything else — counts,
 * "show my milk", "add milk to shopping", "what am I missing", "recipes from what
 * I have" — went to GPT, on every plan that could afford it.
 *
 * The prefilter is not the right tool for the rest. There is already a complete
 * deterministic router in this codebase — the v1 pipeline that Free and Standard
 * use, scoring intents against keyword, phrase, regex and heuristic patterns in
 * `holo_chat_intents` — and it costs a pattern match against a table we have
 * already loaded. So Premium now runs that first and uses its answer when it is
 * confident about an intent the database can fully answer. GPT is reached for what
 * it is actually for: reasoning, interpretation, personalisation, generation.
 *
 * The boundary is drawn where a wrong guess is cheap. State and edits are safe:
 * the words for them are unambiguous, and being wrong shows a list nobody asked
 * for. Anything about a recipe is not, because those questions are asked in the
 * same words as the ones only a model can answer — so they are answered from the
 * database when the app names the intent and by the model when a person typed it.
 * See `EXPLICIT_ONLY_INTENT_KEYS`.
 */

import type { IntentMatch } from './holoChatIntentRouter.js';

/**
 * The intents whose answers come entirely from the user's own rows.
 *
 * Membership is a claim about `holoChatActionExecutor` and
 * `holoChatResponseBuilder`: both handle the key, and the answer they produce
 * needs nothing a model could add. Two naming generations are listed because both
 * are live in `holo_chat_intents` — the lower-case v1 keys and the upper-case ones
 * added by the recipe-intent migration.
 *
 * Adding a key here is a deliberate decision to stop paying for a class of
 * question. Adding one whose answer is actually thin makes Holo worse for a
 * Premium user, which is the failure mode to watch for — so anything that needs a
 * judgement, an explanation, a substitution or a written recipe is deliberately
 * absent, however tempting the saving.
 */
const DETERMINISTIC_INTENT_KEYS: ReadonlySet<string> = new Set([
  // Inventory state and counts.
  'show_inventory',
  'show_low_stock',
  'INVENTORY_SUMMARY',
  'INVENTORY_SECTION_LIST',
  'show_expiring',
  'EXPIRING_SOON_LIST',
  'show_expired',
  'EXPIRED_LIST',

  // Inventory edits. The action is the answer; a model cannot add anything to
  // "moved 2 litres of milk to the freezer".
  'pantry_add',
  'pantry_remove',
  'pantry_mark_used',
  'pantry_move_location',
  'INVENTORY_ADD',
  'INVENTORY_REMOVE',
  'INVENTORY_REMOVE_OR_USE',
  'INVENTORY_MOVE',
  'INVENTORY_MOVE_SECTION',

  // Shopping list state and edits.
  'show_shopping',
  'SHOPPING_LIST_SUMMARY',
  'shopping_add',
  'shopping_remove',
  'shopping_mark_bought',
  'SHOPPING_LIST_ADD',
  'SHOPPING_LIST_REMOVE',
  'SHOPPING_LIST_TOGGLE',
  'add_missing_to_shopping',
  'add_recipe_ingredients_to_shopping',
  'RECIPE_ADD_MISSING_TO_SHOPPING_LIST',

  // Fixed copy.
  'greeting',
  'help',
  'HELP',
]);

/**
 * Answered from the database when the app asked for them by name, and by the
 * model when somebody typed a sentence that merely resembles them.
 *
 * These two groups look deterministic and are, but only once it is settled what
 * they are about. Reading a recipe back needs a recipe: `holoChatActionExecutor`
 * takes it from `last_open_recipe_id`, so with nothing open the "answer" is a
 * template with empty slots. Matching the library needs to be what was asked for
 * rather than a word that appeared.
 *
 * The keyword router cannot make that distinction, and its mistakes here are the
 * expensive kind. "How many calories should I eat per day?" scores `show_nutrition`
 * on the word "calories" and gets the macros of whatever recipe was last opened.
 * "Write me a recipe with what I have" scores `suggest_from_inventory` and gets a
 * list of links, which is not what was asked for and is exactly what Premium is
 * bought to avoid.
 *
 * A quick reply carries no such doubt. `RECIPE_OPEN` arriving as `__qr=` is the
 * app saying the user tapped a recipe, so the row is known and the answer is free
 * and instant. That is where the saving on these intents actually was.
 */
const EXPLICIT_ONLY_INTENT_KEYS: ReadonlySet<string> = new Set([
  // Reading a recipe we already hold.
  'open_recipe',
  'show_steps',
  'show_ingredients',
  'show_nutrition',
  'RECIPE_OPEN',

  // Matching the recipe library against the fridge.
  'suggest_from_inventory',
  'suggest_expiring_recipes',
  'search_by_ingredients',
  'search_by_name',
  'RECIPE_SUGGEST_FROM_INVENTORY',
  'RECIPE_SEARCH_BY_INGREDIENTS',
  'RECIPE_SEARCH',
]);

/**
 * Deliberately NOT deterministic, even though the v1 pipeline has a key for them.
 *
 * `fallback` is what the router returns when it recognised nothing, so treating it
 * as a confident answer would send every unrecognised message to a canned "I'm
 * here to help" and take away the thing Premium is bought for. It has to reach the
 * model. Listed rather than merely omitted, because the temptation to add it is
 * exactly the mistake.
 */
const NEVER_DETERMINISTIC: ReadonlySet<string> = new Set(['fallback']);

/**
 * Whether this match should be answered from the database instead of a model.
 *
 * No confidence threshold of its own, deliberately. `routeIntent` already applies
 * one — 10 points, relaxed for expiry and shopping intents, relaxed again for a
 * clear winner — and returns `fallback` when nothing clears it. A second threshold
 * here would silently override tuning that lives next to the patterns, and would
 * produce the odd result of Free answering a message from the database while
 * Premium pays a model for the same words. `score > 0` is only a guard against a
 * key arriving with nothing behind it.
 *
 * What replaces a threshold is the question of who chose the intent. A tapped
 * quick reply is a fact; a keyword score is an opinion, and the intents in
 * `EXPLICIT_ONLY_INTENT_KEYS` are the ones where acting on a wrong opinion costs
 * the user the answer they came for.
 */
export function isDeterministicallyAnswerable(match: IntentMatch): boolean {
  if (NEVER_DETERMINISTIC.has(match.intentKey)) return false;
  if (match.score <= 0) return false;
  if (EXPLICIT_ONLY_INTENT_KEYS.has(match.intentKey)) return match.explicit === true;
  return DETERMINISTIC_INTENT_KEYS.has(match.intentKey);
}

export const __testables = {
  DETERMINISTIC_INTENT_KEYS,
  EXPLICIT_ONLY_INTENT_KEYS,
  NEVER_DETERMINISTIC,
};
