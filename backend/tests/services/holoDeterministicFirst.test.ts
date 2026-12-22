/**
 * Which questions Holo answers without a model.
 *
 * Two failure modes, pulling in opposite directions, and both matter:
 *
 *   - too narrow, and Premium pays GPT to read a row out of Postgres
 *   - too wide, and a question that needed reasoning gets a canned answer, which
 *     is the thing Premium is actually bought for
 *
 * The second is the worse one, so the boundary is asserted from both sides rather
 * than only checking that the obvious cases are caught.
 */

import { isDeterministicallyAnswerable, __testables } from '../../src/services/holoDeterministicFirst';
import type { IntentMatch } from '../../src/services/holoChatIntentRouter';

const match = (intentKey: string, score = 40): IntentMatch => ({ intentKey, score, slots: {} });
const tapped = (intentKey: string): IntentMatch => ({ intentKey, score: 100, slots: {}, explicit: true });

describe('what the database answers', () => {
  const databaseAnswerable = [
    // Counts and state — the model does not know these and has to be told.
    'show_inventory',
    'INVENTORY_SUMMARY',
    'show_expiring',
    'show_expired',
    'show_low_stock',
    // Edits, where the action is the answer.
    'pantry_add',
    'shopping_add',
    'INVENTORY_MOVE',
    'SHOPPING_LIST_TOGGLE',
    'add_missing_to_shopping',
    // Fixed copy.
    'greeting',
    'help',
  ];

  it.each(databaseAnswerable)('answers %s without a model', (intentKey) => {
    expect(isDeterministicallyAnswerable(match(intentKey))).toBe(true);
  });
});

describe('what the database answers only when the app asked for it', () => {
  const explicitOnly = [
    // Reading back a recipe we already store: there is no recipe to read until
    // one has been opened, and tapping is how it gets opened.
    'open_recipe',
    'show_steps',
    'show_nutrition',
    // A scored join against the recipe library, which the model cannot see —
    // worth skipping the model for, but only when it is what was asked for.
    'suggest_from_inventory',
    'search_by_ingredients',
    'RECIPE_SUGGEST_FROM_INVENTORY',
  ];

  it.each(explicitOnly)('answers a tapped %s without a model', (intentKey) => {
    expect(isDeterministicallyAnswerable(tapped(intentKey))).toBe(true);
  });

  it.each(explicitOnly)('sends a typed %s to the model', (intentKey) => {
    // However well it scored. "How many calories should I eat per day?" scores
    // `show_nutrition` on one word and would otherwise be answered with the
    // macros of whatever recipe happened to be open last.
    expect(isDeterministicallyAnswerable(match(intentKey, 100))).toBe(false);
  });
});

describe('what still needs a model', () => {
  it('never treats `fallback` as an answer', () => {
    // `fallback` is what the router returns when it recognised nothing. Reading it
    // as confidence would answer every unrecognised message with a canned "I'm here
    // to help" and take away the reason someone paid for Premium.
    expect(isDeterministicallyAnswerable(match('fallback', 100))).toBe(false);
  });

  it('needs a model for an intent it has never heard of', () => {
    // A new intent is not deterministic until someone has decided it is. Defaulting
    // the other way would silently downgrade the next feature somebody adds.
    expect(isDeterministicallyAnswerable(match('nutrition_advice_personalised'))).toBe(false);
    expect(isDeterministicallyAnswerable(match('MEAL_PLAN_WEEK'))).toBe(false);
  });

  it('needs a model when the router matched nothing', () => {
    // Score 0 means no pattern hit; the key came from the priority bonus alone.
    expect(isDeterministicallyAnswerable(match('show_inventory', 0))).toBe(false);
  });

  it('holds no threshold of its own beyond that', () => {
    // `routeIntent` already applies one, relaxed for expiry and shopping intents
    // and again for a clear winner. A second threshold here would override tuning
    // that lives next to the patterns, and would have Free answering a question
    // from the database while Premium pays a model for the same words.
    expect(isDeterministicallyAnswerable(match('show_expiring', 1))).toBe(true);
  });
});

describe('the lists themselves', () => {
  it('keeps the never-deterministic keys out of the answerable set', () => {
    // Belt and braces: `fallback` appearing in both would make the order of the two
    // checks load-bearing, which is not a thing to leave to chance.
    for (const key of __testables.NEVER_DETERMINISTIC) {
      expect(__testables.DETERMINISTIC_INTENT_KEYS.has(key)).toBe(false);
      expect(__testables.EXPLICIT_ONLY_INTENT_KEYS.has(key)).toBe(false);
    }
  });

  it('gives every key exactly one rule', () => {
    // A key in both sets would be answered or not depending on which check ran
    // first, which is the kind of thing that is only noticed in production.
    for (const key of __testables.EXPLICIT_ONLY_INTENT_KEYS) {
      expect(__testables.DETERMINISTIC_INTENT_KEYS.has(key)).toBe(false);
    }
  });
});
