/**
 * Free Holo chat, the deterministic half: typed text → topic on the device,
 * plan-aware answers from the fridge / list / library / storage guide, and the
 * EN + UA copy those answers are worded with.
 */
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));

import i18next from 'i18next';
import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';
import da from '@/i18n/locales/da.json';
import de from '@/i18n/locales/de.json';
import es from '@/i18n/locales/es.json';
import fi from '@/i18n/locales/fi.json';
import fr from '@/i18n/locales/fr.json';
import it_ from '@/i18n/locales/it.json';
import lt from '@/i18n/locales/lt.json';
import nl from '@/i18n/locales/nl.json';
import pl from '@/i18n/locales/pl.json';
import pt from '@/i18n/locales/pt.json';
import ro from '@/i18n/locales/ro.json';
import ru from '@/i18n/locales/ru.json';
import sv from '@/i18n/locales/sv.json';
import { flatten, lintCopy } from '@/i18n/lint';
import { PLAN_ENTITLEMENTS } from '@/features/subscription/plans';
import { shelfLifeDays } from '@/utils/productDetection';
import type { Recipe } from '@/store/useRecipeStore';
import { resolveFreeIntent } from '../intents';
import {
  ANSWER_RECIPE_CAP,
  answerHasUpgrade,
  answerSentence,
  buildFreeAnswer,
  openingFact,
  upgradeTargetFor,
  type FreeChatSession,
  type FreeChatSnapshot,
} from '../answers';
import { STORAGE_GUIDE, shelfLifeDuration, storageTipForKey } from '../storageGuide';

const enT = i18next.createInstance();
void enT.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false }, initImmediate: false });
const uaT = i18next.createInstance();
void uaT.init({ lng: 'uk', resources: { uk: { translation: ua } }, interpolation: { escapeValue: false }, initImmediate: false });
const tEn = (k: string, o?: Record<string, unknown>) => enT.t(k, o as never) as unknown as string;
const tUa = (k: string, o?: Record<string, unknown>) => uaT.t(k, o as never) as unknown as string;

const NOW = new Date(2026, 9, 10, 19, 0, 0);
const iso = (daysFromToday: number) => {
  const d = new Date(2026, 9, 10 + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const ITEMS = [
  { id: 'a', name: 'Beef', location: 'fridge', expiration_date: iso(2), quantity: 500, unit: 'g' },
  { id: 'b', name: 'Garlic', location: 'pantry', expiration_date: iso(-1) },
  { id: 'c', name: 'Peas', location: 'freezer', expiration_date: iso(40) },
  { id: 'd', name: 'Rice', location: 'longTerm', expiration_date: null },
];

const recipe = (id: string, ingredients: string[]): Recipe => ({ id, title: id, ingredients: ingredients.map((name) => ({ name })) }) as unknown as Recipe;

const snap = (over: Partial<FreeChatSnapshot> = {}): FreeChatSnapshot => ({
  planId: 'free',
  items: ITEMS,
  listItems: [],
  recipes: [],
  now: NOW,
  ...over,
});
const fresh = (): FreeChatSession => ({ upgradeShown: false });

describe('typed text → topic, on the device', () => {
  const r = (text: string, allowWeek = false) => resolveFreeIntent(text, { allowWeek });

  it('topic keywords, EN and UA', () => {
    expect(r("What's in my fridge")).toEqual({ kind: 'topic', topic: 'fridge' });
    expect(r('що в мене в холодильнику')).toEqual({ kind: 'topic', topic: 'fridge' });
    expect(r('what should I use first')).toEqual({ kind: 'topic', topic: 'use_first' });
    expect(r('що використати спочатку')).toEqual({ kind: 'topic', topic: 'use_first' });
    // "can" is a product to the engine; the cook keyword wins.
    expect(r('what can I cook')).toEqual({ kind: 'topic', topic: 'cook' });
    expect(r('що приготувати на вечерю')).toEqual({ kind: 'topic', topic: 'cook' });
    expect(r('my shopping list')).toEqual({ kind: 'topic', topic: 'list' });
    expect(r('мій список покупок')).toEqual({ kind: 'topic', topic: 'list' });
  });

  it('a product name is a storage question', () => {
    expect(r('garlic')).toEqual({ kind: 'storage', productKey: 'garlic' });
    expect(r('часник')).toEqual({ kind: 'storage', productKey: 'garlic' });
    expect(r('how do I store bread')).toEqual({ kind: 'storage', productKey: 'bread' });
    expect(r('how to store')).toEqual({ kind: 'storage', productKey: null, unknown: false });
    expect(r('how to store kombucha')).toEqual({ kind: 'storage', productKey: null, unknown: true });
  });

  it('the week is a topic on Standard only', () => {
    expect(r('meal plan for the week', true)).toEqual({ kind: 'topic', topic: 'week' });
    expect(r('meal plan for the week', false).kind).toBe('open');
  });

  // [fridge, use_first, cook, list, week, storage question about garlic]
  const TYPED: Record<string, [string, string, string, string, string, string]> = {
    da: ['Hvad har jeg i køleskabet', 'Hvad udløber snart', 'Hvad kan jeg lave til aftensmad', 'Min indkøbsliste', 'Madplan for ugen', 'Hvordan opbevarer jeg hvidløg'],
    de: ['Was ist in meinem Kühlschrank', 'Was läuft bald ab', 'Was kann ich kochen', 'Meine Einkaufsliste', 'Essensplan für die Woche', 'Wie lagere ich Knoblauch'],
    es: ['¿Qué hay en mi nevera?', '¿Qué caduca pronto?', '¿Qué puedo cocinar?', 'Mi lista de la compra', 'Plan de comidas para la semana', '¿Cómo guardo el ajo?'],
    fi: ['Mitä jääkaapissa on', 'Mikä vanhenee pian', 'Mitä voin kokata', 'Ostoslista', 'Viikon ruokalista', 'Kuinka kauan valkosipuli säilyy'],
    fr: ["Qu'y a-t-il dans mon frigo", "Qu'est-ce qui périme bientôt", 'Que puis-je cuisiner', 'Ma liste de courses', 'Menu de la semaine', "Comment conserver l'ail"],
    it: ["Cosa c'è nel frigo", 'Cosa scade presto', 'Cosa posso cucinare', 'La mia lista della spesa', 'Piano pasti della settimana', "Come conservare l'aglio"],
    lt: ['Kas yra mano šaldytuve', 'Kas greitai genda', 'Ką galiu pagaminti', 'Mano pirkinių sąrašas', 'Savaitės valgiaraštis', 'Kaip laikyti česnaką'],
    nl: ['Wat zit er in mijn koelkast', 'Wat verloopt binnenkort', 'Wat kan ik koken', 'Mijn boodschappenlijst', 'Weekmenu', 'Hoe bewaar ik knoflook'],
    pl: ['Co mam w lodówce', 'Co się wkrótce przeterminuje', 'Co mogę ugotować', 'Moja lista zakupów', 'Jadłospis na tydzień', 'Jak przechowywać czosnek'],
    pt: ['O que tenho no frigorífico', 'O que expira em breve', 'O que posso cozinhar', 'A minha lista de compras', 'Plano de refeições da semana', 'Como guardar o alho'],
    ro: ['Ce am în frigider', 'Ce expiră curând', 'Ce pot găti', 'Lista de cumpărături', 'Planul mesei pe săptămână', 'Cum se păstrează usturoi'],
    ru: ['Что у меня в холодильнике', 'Что скоро испортится', 'Что приготовить на ужин', 'Мой список покупок', 'План питания на неделю', 'Как хранить чеснок'],
    sv: ['Vad har jag i kylskåpet', 'Vad går ut snart', 'Vad kan jag laga till middag', 'Min inköpslista', 'Matsedel för veckan', 'Hur förvarar jag vitlök'],
  };

  it.each(Object.entries(TYPED))('topics typed in %s', (_lang, [fridge, useFirst, cook, list, week, storage]) => {
    expect({ text: fridge, intent: r(fridge) }).toEqual({ text: fridge, intent: { kind: 'topic', topic: 'fridge' } });
    expect({ text: useFirst, intent: r(useFirst) }).toEqual({ text: useFirst, intent: { kind: 'topic', topic: 'use_first' } });
    expect({ text: cook, intent: r(cook) }).toEqual({ text: cook, intent: { kind: 'topic', topic: 'cook' } });
    expect({ text: list, intent: r(list) }).toEqual({ text: list, intent: { kind: 'topic', topic: 'list' } });
    expect({ text: week, intent: r(week, true) }).toEqual({ text: week, intent: { kind: 'topic', topic: 'week' } });
    expect({ text: storage, intent: r(storage) }).toEqual({ text: storage, intent: { kind: 'storage', productKey: 'garlic' } });
  });

  it('a product in another grammatical case is still found in a storage question', () => {
    expect(r('Kaip laikyti svogūną')).toEqual({ kind: 'storage', productKey: 'onion' });
    expect(r('Як зберігати цибулю')).toEqual({ kind: 'storage', productKey: 'onions' });
    expect(r('how to store kombucha')).toEqual({ kind: 'storage', productKey: null, unknown: true });
  });

  it('a freezer noun is the fridge topic, not a freeze-it storage question', () => {
    for (const text of ['Mitä pakastimessa on', 'Ce am în congelator', 'Co mam w zamrażarce', 'Was ist im Gefrierschrank']) {
      expect({ text, intent: r(text) }).toEqual({ text, intent: { kind: 'topic', topic: 'fridge' } });
    }
    // "есть" is both "to eat" and "there is"; it is not a cook keyword.
    expect(r('Что есть в холодильнике')).toEqual({ kind: 'topic', topic: 'fridge' });
  });

  it('anything else is an open question, with the product it names', () => {
    expect(r('why does my bread go stale so fast')).toEqual({ kind: 'open', productKey: 'bread' });
    expect(r('tell me a joke')).toEqual({ kind: 'open', productKey: null });
    expect(r('   ')).toBeNull();
  });
});

describe('Free: basic expiry dates are on the plan', () => {
  it('every plan has basic expiry, capped at its fridge size; the AI scans stay Premium, barcode is on every plan', () => {
    for (const plan of ['free', 'standard', 'premium'] as const) {
      const expiry = PLAN_ENTITLEMENTS[plan]['inventory.expiry_dates'];
      expect(expiry?.allowed).toBe(true);
      expect(expiry?.limits?.total).toBe(PLAN_ENTITLEMENTS[plan]['inventory.manual_add']?.limits?.total);
    }
    // Barcode is free on every plan (14 Dec 2026): no model behind it.
    for (const plan of ['free', 'standard', 'premium'] as const) expect(PLAN_ENTITLEMENTS[plan]['scan.barcode']?.allowed).toBe(true);
    for (const scan of ['scan.multi_scan', 'scan.photo', 'scan.receipt'] as const) {
      expect(PLAN_ENTITLEMENTS.free[scan]?.allowed).toBe(false);
      expect(PLAN_ENTITLEMENTS.standard[scan]?.allowed).toBe(false);
      expect(PLAN_ENTITLEMENTS.premium[scan]?.allowed).toBe(true);
    }
  });

  it('the opening line names the first product that needs attention', () => {
    const line = openingFact(snap(), tEn);
    expect(tEn(line.key, line.params)).toBe('4 products at home, Garlic needs you soon.');
  });

  it('In my fridge: counts per place and the past-date and soon items, nearest first', () => {
    const answer = buildFreeAnswer({ kind: 'topic', topic: 'fridge' }, snap(), fresh());
    expect(answer).toMatchObject({ kind: 'fridge', total: 4, counts: { fridge: 1, freezer: 1, pantry: 2 }, attentionCount: 2, showDates: true });
    if (answer.kind !== 'fridge') throw new Error(answer.kind);
    expect(answer.attention.map((r) => [r.name, r.daysUntil])).toEqual([['Garlic', -1], ['Beef', 2]]);
  });

  it('Use first is sorted by date, with no upgrade card; an open question still gets the one upgrade card', () => {
    const session = fresh();
    const first = buildFreeAnswer({ kind: 'topic', topic: 'use_first' }, snap(), session);
    if (first.kind !== 'use_first') throw new Error(first.kind);
    expect(first.rows.map((r) => r.name)).toEqual(['Garlic', 'Beef', 'Peas']);
    expect(answerHasUpgrade(first)).toBe(false);
    const open = buildFreeAnswer({ kind: 'open', productKey: 'bread' }, snap(), session);
    expect(open).toEqual({ kind: 'open', productKey: 'bread', showUpgrade: true, target: 'plans' });
  });
});

describe('Standard: dates follow the plan', () => {
  const std = (over: Partial<FreeChatSnapshot> = {}) => snap({ planId: 'standard', ...over });

  it('opening line names the first product that needs attention', () => {
    const line = openingFact(std(), tEn);
    expect(tEn(line.key, line.params)).toBe('4 products at home, Garlic needs you soon.');
  });

  it('In my fridge lists past-date and soon items, nearest first', () => {
    const answer = buildFreeAnswer({ kind: 'topic', topic: 'fridge' }, std(), fresh());
    if (answer.kind !== 'fridge') throw new Error(answer.kind);
    expect(answer.attention.map((r) => [r.name, r.daysUntil])).toEqual([['Garlic', -1], ['Beef', 2]]);
    expect(answerSentence(answer, tEn)).toBe('4 products at home, 2 need you soon.');
  });

  it('Use first is sorted by date; without dates it says so and invents nothing', () => {
    const sorted = buildFreeAnswer({ kind: 'topic', topic: 'use_first' }, std(), fresh());
    if (sorted.kind !== 'use_first') throw new Error(sorted.kind);
    expect(sorted.rows.map((r) => r.name)).toEqual(['Garlic', 'Beef', 'Peas']);
    const none = buildFreeAnswer({ kind: 'topic', topic: 'use_first' }, std({ items: ITEMS.map((i) => ({ ...i, expiration_date: null })) }), fresh());
    expect(none).toEqual({ kind: 'use_first_no_dates', total: 4 });
    expect(answerSentence(none, tEn)).toBe('Add dates to see what to use first.');
  });

  it("an open question's upgrade card points at Premium", () => {
    expect(upgradeTargetFor('standard')).toBe('premium');
    expect(buildFreeAnswer({ kind: 'open', productKey: null }, std(), fresh())).toMatchObject({ showUpgrade: true, target: 'premium' });
  });
});

describe('What to cook', () => {
  it('the cap is the plan matrix\'s, three', () => {
    expect(ANSWER_RECIPE_CAP).toBe(PLAN_ENTITLEMENTS.free['recipes.base_match_from_products']?.limits?.daily);
    expect(ANSWER_RECIPE_CAP).toBe(3);
  });

  it('only recipes that use a product, most used first, at most three; samples dropped when the library is there', () => {
    const recipes = [
      recipe('one', ['beef', 'salt']),
      recipe('none', ['tofu', 'kale']),
      recipe('three', ['beef', 'garlic', 'rice', 'lime']),
      recipe('two', ['garlic', 'rice']),
      recipe('two-b', ['peas', 'rice', 'mint']),
      recipe('example-1', ['beef', 'garlic', 'rice']),
    ];
    const answer = buildFreeAnswer({ kind: 'topic', topic: 'cook' }, snap({ recipes }), fresh());
    if (answer.kind !== 'cook') throw new Error(answer.kind);
    expect(answer.matches.map((m) => [m.recipe.id, m.matched])).toEqual([['three', 3], ['two', 2], ['two-b', 2]]);
    expect(answer.samples).toBe(false);
    expect(answerSentence(answer, tEn)).toBe('I found 3 recipes for what you have, the first uses 3 of your products.');
  });

  it('an empty fridge gets no recipes and an honest line', () => {
    const answer = buildFreeAnswer({ kind: 'topic', topic: 'cook' }, snap({ items: [], recipes: [recipe('x', ['beef'])] }), fresh());
    expect(answer).toEqual({ kind: 'cook_none', hasProducts: false });
  });
});

describe('My list', () => {
  it('counts what is still to buy and shows the first three', () => {
    const listItems = ['Milk', 'Eggs', 'Bread', 'Tea'].map((name) => ({ name, is_checked: false })).concat({ name: 'Done', is_checked: true });
    const answer = buildFreeAnswer({ kind: 'topic', topic: 'list' }, snap({ listItems }), fresh());
    expect(answer).toMatchObject({ kind: 'list', total: 4, rows: [{ name: 'Milk' }, { name: 'Eggs' }, { name: 'Bread' }] });
    expect(answerSentence(answer, tEn)).toBe('4 items are on your list.');
  });
});

describe('Storage guide', () => {
  it('garlic: pantry, the table\'s 120 days, EN and UA', () => {
    const tip = storageTipForKey('garlic');
    expect(tip).toMatchObject({ place: 'pantry', condition: 'dark_airy', lastsAt: 'pantry', days: 120, fromGuide: true });
    const answer = buildFreeAnswer({ kind: 'storage', productKey: 'garlic' }, snap(), fresh());
    expect(answerSentence(answer, tEn)).toBe('Keep garlic dry and dark, not in the fridge, it lasts up to 4 months.');
    expect(answerSentence(answer, tUa)).toBe('Тримайте часник у сухому темному місці, не в холодильнику, так продукт зберігається до 4 місяців.');
  });

  it('"lasts up to" quotes the place the tip recommends, never another place', () => {
    const PANTRY = ['garlic', 'onions', 'potatoes', 'tomatoes', 'bananas', 'bread', 'honey', 'oliveoil', 'coffee', 'flour', 'rice', 'pasta'];
    for (const [key, entry] of Object.entries(STORAGE_GUIDE)) {
      expect({ key, lastsAt: entry.lastsAt }).toEqual({ key, lastsAt: PANTRY.includes(key) ? 'pantry' : 'fridge' });
      expect({ key, days: storageTipForKey(key).days }).toEqual({ key, days: shelfLifeDays(key, entry.lastsAt) });
    }
    // Ripe avocado goes to the fridge, so the fridge figure (5), not the counter's (4).
    expect(storageTipForKey('avocado')).toMatchObject({ place: 'counter', lastsAt: 'fridge', days: 5 });
    // Tomatoes on the counter: the pantry figure (5), not the fridge's (7).
    expect(storageTipForKey('tomatoes')).toMatchObject({ lastsAt: 'pantry', days: 5 });
    // No figure at that place means no duration at all, rather than another place's.
    expect(shelfLifeDays('garlic', 'fridge')).toBeNull();
    expect(shelfLifeDays('garlic', 'pantry')).toBe(120);
  });

  it('the generic tips read the figure of their own place', () => {
    expect(storageTipForKey('yogurt')).toMatchObject({ tipKey: 'holoFreeChat.v2.storage.tips.generic_fridge', lastsAt: 'fridge' });
    expect(storageTipForKey('icecream')).toMatchObject({
      place: 'freezer',
      tipKey: 'holoFreeChat.v2.storage.tips.generic_freezer',
      lastsAt: 'freezer',
      days: shelfLifeDays('icecream', 'freezer'),
    });
  });

  it('a product outside the guide is answered from its storage spot, days from the product table only', () => {
    const tip = storageTipForKey('yogurt');
    expect(tip).toMatchObject({ place: 'fridge', tipKey: 'holoFreeChat.v2.storage.tips.generic_fridge', days: 14, fromGuide: false });
    expect(answerSentence({ kind: 'storage', tip }, tEn)).toBe('Keep it in the fridge in a closed container, it lasts up to 2 weeks.');
  });

  it('durations never overstate the figure', () => {
    expect(shelfLifeDuration(5)).toEqual({ unit: 'days', count: 5 });
    expect(shelfLifeDuration(40)).toEqual({ unit: 'weeks', count: 5 });
    expect(shelfLifeDuration(120)).toEqual({ unit: 'months', count: 4 });
    expect(shelfLifeDuration(730)).toEqual({ unit: 'years', count: 2 });
  });

  it('every entry has its tip, place and condition in EN and UA, and a figure from PRODUCT_SHELF_LIFE at that place', () => {
    const enFlat = flatten(en as never);
    const uaFlat = flatten(ua as never);
    for (const [key, entry] of Object.entries(STORAGE_GUIDE)) {
      for (const leaf of [`tips.${entry.tip}`, `place.${entry.place}`, `condition.${entry.condition}`]) {
        expect({ key, leaf, en: `holoFreeChat.v2.storage.${leaf}` in enFlat, ua: `holoFreeChat.v2.storage.${leaf}` in uaFlat }).toEqual({ key, leaf, en: true, ua: true });
      }
      expect({ key, days: shelfLifeDays(key, entry.lastsAt) }).not.toEqual({ key, days: null });
    }
  });
});

describe('Holo voice', () => {
  it('every new EN and UA string: no "!", one sentence, no medical words', () => {
    for (const json of [en, ua]) {
      const flat = flatten({ holoFreeChat: { v2: (json as any).holoFreeChat.v2 } });
      expect(lintCopy(flat, Object.keys(flat))).toEqual([]);
    }
  });

  const LOCALES: Record<string, { json: unknown; cldr: string }> = {
    da: { json: da, cldr: 'da' }, de: { json: de, cldr: 'de' }, es: { json: es, cldr: 'es' }, fi: { json: fi, cldr: 'fi' },
    fr: { json: fr, cldr: 'fr' }, it: { json: it_, cldr: 'it' }, lt: { json: lt, cldr: 'lt' }, nl: { json: nl, cldr: 'nl' },
    pl: { json: pl, cldr: 'pl' }, pt: { json: pt, cldr: 'pt-PT' }, ro: { json: ro, cldr: 'ro' }, ru: { json: ru, cldr: 'ru' },
    sv: { json: sv, cldr: 'sv' }, ua: { json: ua, cldr: 'uk' },
  };
  const SHARED = ['holoChatV2.greeting', 'holoChatV2.recipe.minutes', 'holoChatV2.recipe.uses_yours'];
  const PLURAL = /_(zero|one|two|few|many|other)$/;
  const placeholders = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((p) => p.replace(/\s/g, '')).sort();
  const pick = (flat: Record<string, string>) =>
    Object.fromEntries(Object.entries(flat).filter(([k]) => k.startsWith('holoFreeChat.v2.') || SHARED.some((s) => k.startsWith(s))));

  it.each(Object.keys(LOCALES))('%s: every free chat string, its plural forms and placeholders', (lang) => {
    const { json, cldr } = LOCALES[lang];
    const flat = pick(flatten(json as never) as Record<string, string>);
    const enFlat = pick(flatten(en as never) as Record<string, string>);
    const rules = new Intl.PluralRules(cldr);
    const categories = new Set<string>(['other']);
    for (let n = 0; n <= 200; n++) categories.add(rules.select(n));
    // Numbers other than 1 that read as "one" here (21, 31… in Slavic and Baltic).
    const oneIsNotOnlyOne = Array.from({ length: 200 }, (_, n) => n + 2).some((n) => rules.select(n) === 'one');

    const bases = new Set(Object.keys(enFlat).map((k) => k.replace(PLURAL, '')));
    for (const base of bases) {
      const enOther = enFlat[`${base}_other`];
      if (enOther === undefined) {
        expect({ key: base, present: typeof flat[base] === 'string' && flat[base].length > 0 }).toEqual({ key: base, present: true });
        expect({ key: base, ph: placeholders(flat[base] ?? '') }).toEqual({ key: base, ph: placeholders(enFlat[base]) });
        continue;
      }
      for (const cat of categories) {
        const value = flat[`${base}_${cat}`];
        expect({ key: `${base}_${cat}`, present: typeof value === 'string' && value.length > 0 }).toEqual({ key: `${base}_${cat}`, present: true });
        const required = cat === 'one' && !oneIsNotOnlyOne ? placeholders(enFlat[`${base}_one`] ?? enOther) : placeholders(enOther);
        for (const ph of required) {
          expect({ key: `${base}_${cat}`, ph, kept: (value ?? '').includes(ph) }).toEqual({ key: `${base}_${cat}`, ph, kept: true });
        }
      }
    }
    expect(lintCopy(flat, Object.keys(flat))).toEqual([]);
    const flagged = ((json as any)._needs_translation?.keys ?? []) as string[];
    expect(flagged.filter((k) => k.startsWith('holoFreeChat.v2.') || SHARED.some((s) => k.startsWith(s)))).toEqual([]);
  });

  it('the open-question card says what Premium does, once', () => {
    expect(tEn('holoFreeChat.v2.upgrade.open')).toBe('I answer open questions with Premium, here I can help with your fridge, recipes and list.');
  });
});
