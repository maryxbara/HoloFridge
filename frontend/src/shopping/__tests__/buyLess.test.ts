jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
import { buyLessLine, lessSize } from '../buyLess';
import { wasteCounts } from '../challenges';

describe('lessSize', () => {
  it('about a third less, in amounts a shop sells', () => {
    expect(lessSize({ quantity: 6, unit: 'pcs' })).toEqual({ quantity: 4, unit: 'pcs' });
    expect(lessSize({ quantity: 2, unit: 'pieces' })).toEqual({ quantity: 1, unit: 'pieces' });
    expect(lessSize({ quantity: 500, unit: 'g' })).toEqual({ quantity: 350, unit: 'g' });
    expect(lessSize({ quantity: 1, unit: 'l' })).toEqual({ quantity: 0.75, unit: 'l' });
  });
  it('nothing smaller to suggest', () => {
    expect(lessSize({ quantity: 1, unit: 'pcs' })).toBeNull();
    expect(lessSize({ quantity: 80, unit: 'g' })).toBeNull();
    expect(lessSize(null)).toBeNull();
  });
});

describe('buyLessLine', () => {
  const six = { quantity: 6, unit: 'pcs' };
  it('from two times thrown away', () => {
    expect(buyLessLine(1, six, null, undefined)).toBeNull();
    expect(buyLessLine(2, six, null, undefined)).toEqual({ quantity: 4, unit: 'pcs' });
  });
  it('not once a smaller amount is set, and "Keep as is" holds until it is thrown away again', () => {
    expect(buyLessLine(3, six, { quantity: 4, unit: 'pcs' }, undefined)).toBeNull();
    expect(buyLessLine(3, six, null, 3)).toBeNull();
    expect(buyLessLine(4, six, null, 3)).toEqual({ quantity: 4, unit: 'pcs' });
  });
});

describe('wasteCounts', () => {
  const now = new Date(2026, 11, 14, 12);
  it('counts the last 30 days by name key', () => {
    const ev = (name: string, daysAgo: number, type = 'item_discarded') => ({ event_type: type, occurred_at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(), product_name: name, amount_base: null }) as any;
    expect(wasteCounts([ev('Bananas', 2), ev(' bananas ', 9, 'item_expired_removed'), ev('Bananas', 40), ev('Milk', 1, 'purchase_added')], now)).toEqual({ bananas: 2 });
  });
});
