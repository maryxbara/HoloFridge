import { findReason, inSentence, pickFind, tipText, type FridgeLine, type HoloTip } from '../find';

const stem = (key: string) => key.replace(/oes$/, 'o').replace(/s$/, '');
const keyOf = (name: string) => stem(name.toLowerCase());
const tip = (n: number, productKeys: string[], category: string | null = null): HoloTip => ({ id: `t${n}`, n, productKeys, category, text: { en: `Tip ${n}`, ua: `Порада ${n}` } });
const line = (name: string, category = 'vegetables_fruits', quantity = 1): FridgeLine => ({ name, category, quantity });

const TIPS = [tip(1, ['cucumber', 'apple']), tip(2, ['tomato']), tip(3, [], 'dairy_eggs'), tip(4, []), tip(5, [])];

describe("Holo's find", () => {
  it('both products at home: the two-product tip, "both" as the reason', () => {
    const find = pickFind(TIPS, [line('Cucumbers'), line('Apples'), line('Tomatoes')], 'u1', '2026-11-06', keyOf, stem);
    expect(find).toEqual({ tip: TIPS[0], reason: { kind: 'both' } });
  });

  it('one product: the item as it is called in the fridge', () => {
    const find = pickFind(TIPS, [line('Cucumbers'), line('Tomatoes')], 'u1', '2026-11-06', keyOf, stem);
    expect(find).toEqual({ tip: TIPS[1], reason: { kind: 'item', item: 'Tomatoes' } });
  });

  it('a category, then a general tip with no reason line', () => {
    expect(pickFind(TIPS, [line('Milk', 'dairy_eggs')], 'u1', '2026-11-06', keyOf, stem)).toEqual({ tip: TIPS[2], reason: { kind: 'item', item: 'Milk' } });
    const general = pickFind(TIPS, [], 'u1', '2026-11-06', keyOf, stem);
    expect(general?.reason).toBeNull();
    expect(['t4', 't5']).toContain(general?.tip.id);
  });

  it('the same user and day keep the same find; empty rows do not count as at home', () => {
    const a = pickFind(TIPS, [], 'u1', '2026-11-06', keyOf, stem);
    expect(pickFind(TIPS, [], 'u1', '2026-11-06', keyOf, stem)).toEqual(a);
    expect(findReason(TIPS[1], [line('Tomatoes', 'vegetables_fruits', 0)], keyOf, stem)).toBeNull();
  });

  it('no tips, or nothing fits and no general tip: no find', () => {
    expect(pickFind([], [line('Tomatoes')], 'u1', '2026-11-06', keyOf, stem)).toBeNull();
    expect(pickFind([TIPS[0], TIPS[1]], [line('Bread', 'grains_bakery')], 'u1', '2026-11-06', keyOf, stem)).toBeNull();
  });

  it('text in the app language, English otherwise', () => {
    expect(tipText(TIPS[0], 'ua')).toBe('Порада 1');
    expect(tipText(TIPS[0], 'fi')).toBe('Tip 1');
  });

  it('a name inside a sentence: lowered, except German nouns and acronyms or brand words', () => {
    expect(inSentence('Cherry Tomatoes', 'en')).toBe('cherry tomatoes');
    expect(inSentence('Помідори', 'ua')).toBe('помідори');
    expect(inSentence('Kirschtomaten', 'de')).toBe('Kirschtomaten');
    expect(inSentence('UHT Milk', 'en')).toBe('UHT milk');
    expect(inSentence('McCain Fries', 'en')).toBe('McCain fries');
  });
});
