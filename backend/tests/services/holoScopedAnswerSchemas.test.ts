/**
 * Scoped-chat answer schemas.
 *
 * These schemas decide whether a scoped answer is shown or sent back for
 * repair, so the risk runs both ways. Accepting too little turns answers that
 * render perfectly well today into a billed retry; accepting too much lets the
 * old bug through, where an answer with none of the fields we asked for ended
 * up on screen as raw JSON.
 *
 * The fixtures below are the shapes the shopping suite already puts through the
 * controller plus the ones the recipe prompt documents, so "still accepted"
 * means the same thing here as it does in production.
 */

import {
  RecipeScopedAnswerSchema,
  ShoppingScopedAnswerSchema,
} from '../../src/types/holoChatSchemas';
import { parseScopedAnswer } from '../../src/services/holoScopedAnswer';

/** Shapes the recipe prompt asks for. */
const RECIPE_FIXTURES: Array<[string, Record<string, unknown>]> = [
  ['title only', { title: 'Ingredient swap' }],
  ['title and intro', { title: 'Servings', intro: 'It serves four as written.' }],
  ['bullets', { title: 'Substitutions', bullets: ['**Butter** for oil', 'Yogurt for cream'] }],
  ['steps', { title: 'Browning the turkey', steps: ['Pat it dry', 'Sear in a hot pan'] }],
  [
    'every field at once',
    {
      title: 'Storing leftovers',
      intro: 'Two days in the fridge.',
      bullets: ['Cool it first', 'Airtight container'],
      steps: ['Divide into portions', 'Refrigerate within two hours'],
      note: 'Reheat once only.',
    },
  ],
  ['off-topic refusal', { off_topic: true }],
];

/** Shapes the shopping controller suite already sends through the panel. */
const SHOPPING_FIXTURES: Array<[string, Record<string, unknown>]> = [
  ...RECIPE_FIXTURES,
  [
    'message only',
    { message: 'I left out bread and tomatoes because you already have them at home.' },
  ],
  ['short message only', { message: 'You already have bread.' }],
  [
    'card with a proposal',
    {
      title: 'Заміна курки',
      bullets: ['**Tofu**: відмінне джерело білка', 'Хліб не потрібен'],
      proposed_list: { summary: 'Заміна', items: [{ name: 'Tofu', quantity: 1 }] },
    },
  ],
  [
    'proposal only, no answer text',
    { proposed_list: { summary: 'Weekly basics', items: [{ name: 'Milk', quantity: 1 }] } },
  ],
];

describe('scoped answer schemas accept what already works', () => {
  it.each(RECIPE_FIXTURES)('recipe: %s', (_name, fixture) => {
    expect(RecipeScopedAnswerSchema.safeParse(fixture).success).toBe(true);
  });

  it.each(SHOPPING_FIXTURES)('shopping: %s', (_name, fixture) => {
    expect(ShoppingScopedAnswerSchema.safeParse(fixture).success).toBe(true);
  });

  /**
   * The schema is the gate and parseScopedAnswer is the narrowing behind it, so
   * anything the gate lets through has to survive the narrowing with something
   * to show. If this drifts, a "valid" answer renders as an empty card.
   */
  it('leaves every accepted card fixture with content after narrowing', () => {
    for (const [name, fixture] of SHOPPING_FIXTURES) {
      if (fixture.off_topic === true) continue;
      const hasOwnText = !!parseScopedAnswer(fixture).text || typeof fixture.message === 'string';
      const hasProposal = !!fixture.proposed_list;
      expect([name, hasOwnText || hasProposal]).toEqual([name, true]);
    }
  });
});

describe('scoped answer schemas reject what the user must never see', () => {
  const UNUSABLE: Array<[string, Record<string, unknown>]> = [
    ['nothing at all', {}],
    ['the wrong field name', { answer: 'You need 200 g of flour' }],
    ['a prose dump under an unknown key', { response: 'Use 200 g of flour, then rest the dough.' }],
    ['every field present but empty', { title: '', intro: '', bullets: [], steps: [], note: '' }],
    ['whitespace for a title', { title: '   ' }],
    ['blank list entries', { bullets: ['  ', ''] }],
    ['off_topic false and nothing else', { off_topic: false }],
  ];

  it.each(UNUSABLE)('recipe: %s', (_name, fixture) => {
    expect(RecipeScopedAnswerSchema.safeParse(fixture).success).toBe(false);
  });

  it.each(UNUSABLE)('shopping: %s', (_name, fixture) => {
    expect(ShoppingScopedAnswerSchema.safeParse(fixture).success).toBe(false);
  });

  it('rejects a shopping message that is only whitespace', () => {
    expect(ShoppingScopedAnswerSchema.safeParse({ message: '   ' }).success).toBe(false);
  });

  it('rejects a proposal with no usable items', () => {
    expect(ShoppingScopedAnswerSchema.safeParse({ proposed_list: { items: [] } }).success).toBe(
      false
    );
    expect(
      ShoppingScopedAnswerSchema.safeParse({ proposed_list: { items: [{ name: '  ' }] } }).success
    ).toBe(false);
  });
});

/**
 * The narrowing step already truncates and drops what it cannot use, so
 * restating its limits here would only convert silent fixes into billed
 * retries. These pin that the schemas stay out of that business.
 */
describe('scoped answer schemas do not second-guess the narrowing step', () => {
  it('accepts more list entries than the narrowing keeps', () => {
    const sevenBullets = { title: 'Tips', bullets: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] };
    expect(RecipeScopedAnswerSchema.safeParse(sevenBullets).success).toBe(true);
    expect(parseScopedAnswer(sevenBullets).answer?.bullets).toHaveLength(6);
  });

  it('puts no ceiling on the length of a string', () => {
    expect(RecipeScopedAnswerSchema.safeParse({ note: 'x'.repeat(5000) }).success).toBe(true);
  });

  it('ignores fields it was not told about', () => {
    expect(
      RecipeScopedAnswerSchema.safeParse({ title: 'Servings', confidence: 0.9 }).success
    ).toBe(true);
  });

  it('keeps an answer whose proposal is unreadable', () => {
    // The narrowing drops the proposal and the card still renders, so this must
    // not cost a repair call.
    expect(
      ShoppingScopedAnswerSchema.safeParse({ title: 'Tips', proposed_list: 'nonsense' }).success
    ).toBe(true);
    expect(
      ShoppingScopedAnswerSchema.safeParse({ title: 'Tips', proposed_list: { items: [] } }).success
    ).toBe(true);
  });
});
