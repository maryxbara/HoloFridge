import { amountLine, buildFridgeView, dayDiff, dueWords } from '../fridgeView';

const now = new Date(2026, 10, 17, 12);
const day = (n: number) => {
  const d = new Date(2026, 10, 17 + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (id: string, name: string, over: Partial<any> = {}) => ({ id, user_id: 'u', name, category: 'dairy_eggs', location: 'fridge', quantity: 1, unit: 'pcs', is_open: false, expiration_date: null, price_per_unit: null, use_first_score: 0, created_at: '', updated_at: '', ...over }) as any;
const t = (k: string, o?: any) => (o?.count !== undefined ? `${k}:${o.count}` : k);

describe('fridgeView', () => {
  const items = [
    item('a', 'Spinach', { category: 'vegetables_fruits', expiration_date: day(1) }),
    item('b', 'Eggs', { expiration_date: day(12) }),
    item('c', 'Old milk', { expiration_date: day(-3) }),
    item('d', 'Peas', { location: 'freezer', category: 'frozen_veg' }),
    item('e', 'Rice', { location: 'pantry', category: 'grains_pasta' }),
    item('f', 'Beans', { location: 'longTerm', category: 'bulk_storage' }),
    item('g', 'Yogurt', { category: 'just_used' }),
  ];

  it('counts each place, leaves Just used out of the totals, finds past dates', () => {
    const v = buildFridgeView(items, 'fridge', now);
    expect(v.counts).toEqual({ fridge: 3, freezer: 1, pantry: 2 });
    expect(v.total).toBe(6);
    expect(v.pastDate.map((i) => i.id)).toEqual(['c']);
  });

  it('puts Ends soon first, then shelves in the app order, Just used last', () => {
    const v = buildFridgeView(items, 'fridge', now);
    expect(v.sections.map((s) => s.key)).toEqual(['soon', 'dairy_eggs', 'just_used']);
    expect(v.sections[0].items.map((i) => i.id)).toEqual(['a']);
  });

  it('search looks in every place', () => {
    const v = buildFridgeView(items, 'fridge', now, 'pe');
    expect(v.sections.flatMap((s) => s.items.map((i) => i.id))).toEqual(['d']);
  });

  it('says the day in words', () => {
    expect(dueWords(dayDiff(day(1), now), t)).toEqual({ text: 'fridgeV2.due.tomorrow', tone: 'gold' });
    expect(dueWords(dayDiff(day(-1), now), t).tone).toBe('danger');
    expect(dueWords(dayDiff(day(21), now), t).text).toBe('fridgeV2.due.weeks:3');
    expect(dueWords(null, t).text).toBe('');
  });

  it('writes the amount and marks an opened pack', () => {
    expect(amountLine({ quantity: 1, unit: 'l', is_open: true }, (k) => (k === 'inventory.units.l' ? 'l' : k))).toBe('1 l · fridgeV2.opened');
  });
});
