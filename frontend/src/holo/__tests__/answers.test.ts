/**
 * Holo's data answers in the app language: the server sends what it read
 * (the list lines, what the plan still needs, today's calories), the sentence
 * is written here from the locale files.
 */
import i18next from 'i18next';
import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';

jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (name: string) => name }));

import { composeHoloAnswer, localizeAnswerActions, sectionFor } from '../answers';

const i18n = i18next.createInstance();
beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: en }, uk: { translation: ua } },
    interpolation: { escapeValue: false },
  });
});
const tEn = (key: string, options?: Record<string, unknown>) => i18n.getFixedT('en')(key, options) as string;
const tUk = (key: string, options?: Record<string, unknown>) => i18n.getFixedT('uk')(key, options) as string;

const threeItems = {
  kind: 'list_sections',
  status: 'ok',
  total: 3,
  items: [
    { name: 'Milk', quantity: 1, unit: 'l', section: 'dairy_eggs' },
    { name: 'Bread', quantity: 1, unit: 'pcs', section: 'grains_bakery' },
    { name: 'Apples', quantity: 6, unit: 'pcs', section: 'vegetables_fruits' },
  ],
};

describe('composeHoloAnswer', () => {
  it('Shopping, 3 items: groups the real list by store section with quantities, never asks to paste', () => {
    const text = composeHoloAnswer(threeItems, tEn, 'en')!;
    expect(text).toContain('Here are your 3 items by store section.');
    expect(text).toContain(`**${en.home.categories.vegetablesFruits}**\n- Apples · 6`);
    expect(text).toContain(`**${en.home.categories.dairyEggs}**\n- Milk · 1`);
    expect(text).toContain(`**${en.home.categories.grainsBakery}**\n- Bread · 1`);
    // The list screen's order: produce first.
    expect(text.indexOf('Apples')).toBeLessThan(text.indexOf('Milk'));
    expect(text).not.toMatch(/paste|don't see|do not see|inventory is empty/i);
  });

  it('amounts carry the unit the app writes in that language', () => {
    const text = composeHoloAnswer({ ...threeItems, items: [{ name: 'Milk', quantity: 1, unit: 'l', section: 'dairy_eggs' }, { name: 'Flour', quantity: 500, unit: 'g', section: 'baking' }] }, tUk, 'ua')!;
    expect(text).toContain(`- Milk · 1 ${ua.inventory.units.L}`);
    expect(text).toContain(`- Flour · 500 ${ua.inventory.units.g}`);
    expect(text).not.toMatch(/· \d+ (l|L|g)\b/);
  });

  it('a line with no stored section goes where the list screen would put it', () => {
    expect(sectionFor({ name: 'Milk' })).toBe('dairy_eggs');
    expect(sectionFor({ name: 'Milk', section: 'not_a_section' })).toBe('dairy_eggs');
    expect(sectionFor({ name: 'Milk', section: 'drinks' })).toBe('drinks');
  });

  it('tells an empty list, a ticked-off list and an unreadable list apart', () => {
    expect(composeHoloAnswer({ kind: 'list_sections', status: 'empty', bought: 0 }, tEn, 'en')).toBe(en.holoAnswers.list_sections.empty);
    expect(composeHoloAnswer({ kind: 'list_sections', status: 'empty', bought: 4 }, tEn, 'en')).toBe(en.holoAnswers.list_sections.all_bought);
    const failed = composeHoloAnswer({ kind: 'list_sections', status: 'unavailable' }, tEn, 'en')!;
    expect(failed).toBe(en.holoAnswers.common.list_unavailable);
    expect(failed).not.toMatch(/empty/i);
    expect(composeHoloAnswer({ kind: 'source', status: 'inventory_unavailable' }, tEn, 'en')).toBe(en.holoAnswers.common.fridge_unavailable);
  });

  it('writes the answer in the app language with that language’s plural', () => {
    const text = composeHoloAnswer(threeItems, tUk, 'ua')!;
    expect(text).toContain('Ось 3 продукти зі списку за відділами магазину.');
    expect(text).toContain(`**${ua.home.categories.dairyEggs}**`);
    expect(composeHoloAnswer({ ...threeItems, total: 5 }, tUk, 'ua')).toContain('Ось 5 продуктів');
  });

  it('what the week still needs: count, items already listed, no plan', () => {
    const ok = composeHoloAnswer({ kind: 'missing_week', status: 'ok', total: 2, on_list: 1, items: [{ name: 'Rice', quantity: 400, unit: 'g' }] }, tEn, 'en')!;
    expect(ok).toContain("You still need 2 items for this week's meals");
    expect(ok).toContain('1 more is already on your list.');
    expect(composeHoloAnswer({ kind: 'missing_week', status: 'no_plan' }, tEn, 'en')).toBe(en.holoAnswers.missing_week.no_plan);
    expect(composeHoloAnswer({ kind: 'missing_week', status: 'complete' }, tEn, 'en')).toBe(en.holoAnswers.missing_week.complete);
  });

  it('tonight: needs, covered, covered with some still to buy, no dinner planned', () => {
    expect(composeHoloAnswer({ kind: 'missing_tonight', status: 'ok', title: 'Pad thai', total: 1, items: [] }, tEn, 'en')).toContain('Pad thai still needs 1 item');
    expect(composeHoloAnswer({ kind: 'missing_tonight', status: 'complete', title: 'Pad thai', on_list: 0 }, tEn, 'en')).toBe('You already have everything for Pad thai.');
    expect(composeHoloAnswer({ kind: 'missing_tonight', status: 'complete', title: 'Pad thai', on_list: 2 }, tEn, 'en')).toBe(
      'Everything else for Pad thai is already on your list or in your fridge.'
    );
    expect(composeHoloAnswer({ kind: 'missing_tonight', status: 'no_dinner' }, tEn, 'en')).toBe(en.holoAnswers.missing_tonight.no_dinner);
  });

  it('calories left: the server’s numbers, protein only with a protein goal', () => {
    const nutrition = { target: 2100, eaten: 1460, remaining: 640, over: 0, protein_eaten: 70, protein_target: 120, meals: 2 };
    const text = composeHoloAnswer({ kind: 'kcal_left', status: 'ok', nutrition }, tEn, 'en')!;
    expect(text).toContain('You have 640 kcal left of your 2100 kcal goal today.');
    expect(text).toContain('Protein so far: 70 of 120 g.');
    expect(composeHoloAnswer({ kind: 'kcal_left', status: 'none_logged', nutrition: { ...nutrition, eaten: 0, remaining: 2100, protein_target: null } }, tEn, 'en')).toBe(
      'Nothing is logged yet today, so all 2100 kcal of your goal are left.'
    );
    expect(composeHoloAnswer({ kind: 'kcal_left', status: 'over', nutrition: { ...nutrition, over: 150, protein_target: null } }, tEn, 'en')).toBe(
      'You are 150 kcal over your 2100 kcal goal today.'
    );
    expect(composeHoloAnswer({ kind: 'kcal_left', status: 'no_goal' }, tEn, 'en')).toBe(en.holoAnswers.kcal_left.no_goal);
  });

  it('usual buys mark what is already on the list', () => {
    const text = composeHoloAnswer({ kind: 'usuals', status: 'ok', items: [{ name: 'Milk', quantity: 2, unit: 'l', on_list: true }, { name: 'Eggs', quantity: 10, unit: 'pcs' }] }, tEn, 'en')!;
    expect(text).toContain('- Milk · 2 L (on your list)');
    expect(text).toMatch(/- Eggs · 10/);
    expect(text).not.toMatch(/- Eggs.*on your list/);
    expect(composeHoloAnswer({ kind: 'usuals', status: 'too_little' }, tEn, 'en')).toBe(en.holoAnswers.usuals.too_little);
  });

  it('the week plan is listed by day with the app’s slot names', () => {
    const text = composeHoloAnswer(
      { kind: 'plan_week', status: 'ok', meals: [{ date: '2026-10-20', slot: 'dinner', title: 'Pad thai' }, { date: '2026-10-21', slot: 'lunch', title: 'Soup' }] },
      tEn,
      'en'
    )!;
    expect(text).toContain(`**Tuesday**\n- ${en.kcal.slot.dinner}: Pad thai`);
    expect(text).toContain(`**Wednesday**\n- ${en.kcal.slot.lunch}: Soup`);
  });

  it('an answer this build does not know falls back to the server sentence', () => {
    expect(composeHoloAnswer({ kind: 'future_kind', status: 'ok' }, tEn, 'en')).toBeNull();
    expect(composeHoloAnswer(null, tEn, 'en')).toBeNull();
  });
});

describe('localizeAnswerActions', () => {
  it('a follow-up question is the suggested question it repeats; a screen keeps the app’s name', () => {
    const actions = localizeAnswerActions(
      [
        { type: 'ask', label: 'Plan my meals for this week.', params: { suggestion: 'shopping.plan_week' } },
        { type: 'open_screen', label: 'Review list', params: { screen: 'shopping' } },
        { type: 'another_recipe', label: 'Another one' },
      ],
      tUk
    ) as Array<Record<string, unknown>>;
    expect(actions[0].label).toBe(ua.holoTopics.questions.shopping.plan_week);
    expect(actions[1].label).toBe('');
    expect(actions[2].label).toBe('Another one');
  });
});
