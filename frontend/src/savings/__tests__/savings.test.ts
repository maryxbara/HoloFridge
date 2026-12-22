jest.mock('@/utils/productDetection', () => ({ getProductCategory: (name: string) => ({ category: /milk/i.test(name) ? 'dairy_eggs' : 'other', location: 'fridge' }) }));

import { estimateFor, formatMoney, ringShare, summarize, weekStart } from '../savings';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const from = new Date(2026, 11, 1);
const until = new Date(2027, 0, 1);

describe('savings', () => {
  it('counts a priced mission rescue at its own price and an unpriced use as an estimate, once per item', () => {
    const s = summarize(
      [
        { inventory_item_id: 'a', item_name_snapshot: 'Salmon', outcome: 'rescued_cooked', value: 6.5, currency: 'EUR', expiration_date: '2026-12-05', created_at: at(2026, 12, 4) },
        { inventory_item_id: 'b', item_name_snapshot: 'Bread', outcome: 'wasted', value: 2, currency: 'EUR', expiration_date: '2026-12-03', created_at: at(2026, 12, 4) },
      ],
      [
        // The mission also logs the use: the same rescue, not a second one.
        { product_id: 'a', product_name: 'Salmon', occurred_at: at(2026, 12, 4), currency: 'EUR', metadata: { exp: '2026-12-05', price: 6.5, qty: 1 } },
        { product_id: 'c', product_name: 'Milk', occurred_at: at(2026, 12, 6), currency: 'EUR', metadata: { exp: '2026-12-07', qty: 1, category: 'dairy_eggs' } },
        // Ten days before its date: an ordinary use, not a rescue.
        { product_id: 'd', product_name: 'Rice', occurred_at: at(2026, 12, 6), currency: 'EUR', metadata: { exp: '2026-12-16', qty: 1 } },
        // Past its date: not rescued.
        { product_id: 'e', product_name: 'Yogurt', occurred_at: at(2026, 12, 6), currency: 'EUR', metadata: { exp: '2026-12-05', qty: 1 } },
        // No date recorded (an older event): left out.
        { product_id: 'f', product_name: 'Cheese', occurred_at: at(2026, 12, 6), currency: 'EUR', metadata: { qty: 1 } },
      ],
      'EUR',
      from,
      until,
    );
    expect(s.count).toBe(2);
    expect(s.thrown).toBe(1);
    expect(s.estimated).toBe(true);
    expect(s.total).toBe(6.5 + 1.8);
    expect(s.items.map((i) => i.name)).toEqual(['Milk', 'Salmon']);
    expect(ringShare(s)).toBeCloseTo(2 / 3);
  });

  it('reads money the app way: whole from 10, cents below', () => {
    expect(formatMoney(38.2, 'EUR')).toBe('38€');
    expect(formatMoney(9.4, 'EUR')).toBe('9.40€');
    expect(formatMoney(9.4, 'GBP')).toBe('£9.40');
  });

  it('estimates in the user currency and starts the week on Monday', () => {
    expect(estimateFor('Milk', null, 'EUR')).toBe(1.8);
    expect(estimateFor('Milk', null, 'UAH')).toBeGreaterThan(1.8);
    expect(weekStart(new Date(2026, 11, 13, 19)).getDate()).toBe(7);
  });
});
