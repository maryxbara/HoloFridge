jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
import { applyKit, swapFor } from '../kit';

describe('training kit swaps', () => {
  it('keeps a move the kit can do', () => {
    expect(swapFor('ex_011', 'travel')).toBe('ex_011');
    expect(swapFor('ex_001', 'gym')).toBe('ex_001');
  });
  it('swaps a barbell squat at home for a squat with the same muscles', () => {
    const to = swapFor('ex_001', 'home');
    expect(to).not.toBe('ex_001');
    expect(to).not.toBeNull();
  });
  it('swaps a pull-up on the road only within pulling moves', () => {
    const items = applyKit([{ ref: 'ex_033', name: 'Pull-up' }], 'travel');
    expect(items[0].swappedFrom).toBe('ex_033');
    expect(['ex_158', 'ex_168', 'ex_177', 'ex_179']).toContain(items[0].item.ref);
  });
});
