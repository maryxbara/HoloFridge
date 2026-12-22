jest.mock('@/services/supabase', () => ({ supabase: {} }));
import { christmasPhase } from '../christmas';

describe('christmasPhase', () => {
  it('counts down in November, opens 1 Dec to 6 Jan, is off otherwise', () => {
    const p = christmasPhase(new Date(2026, 10, 17, 12, 30));
    expect(p).toMatchObject({ kind: 'soon', days: 13, hours: 11, minutes: 30 });
    expect(christmasPhase(new Date(2026, 11, 1, 0, 0)).kind).toBe('open');
    expect(christmasPhase(new Date(2027, 0, 6, 23, 0)).kind).toBe('open');
    expect(christmasPhase(new Date(2027, 0, 7, 9, 0)).kind).toBe('off');
    expect(christmasPhase(new Date(2026, 9, 31)).kind).toBe('off');
  });
});
