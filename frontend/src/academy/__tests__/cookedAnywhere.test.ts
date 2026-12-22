jest.mock('../useAcademyStore', () => ({ useAcademyStore: { getState: jest.fn() } }));
import { cookNodeForDish } from '../cookedAnywhere';

const today = (unlocked: number) => ({ current_day: unlocked, unlocked_day: unlocked, done_today: false } as any);
const state = (ids: string[], unlocked: number) => ({ today: today(unlocked), completions: ids.map((node_id) => ({ node_id })) } as any);

describe('cookNodeForDish (26 Nov 2026)', () => {
  it('a finished dish completes Day 3 when it is the open node', () => {
    expect(cookNodeForDish(state(['u1.d1.fill', 'u1.d2.meet', 'u1.d2.sort'], 3), [])?.id).toBe('u1.d3.cook');
  });
  it('not a lesson day, not Fill, not when nothing is loaded', () => {
    expect(cookNodeForDish(state(['u1.d1.fill', 'u1.d2.meet'], 2), [])).toBeNull();
    expect(cookNodeForDish(state([], 1), [])).toBeNull();
    expect(cookNodeForDish(null, [])).toBeNull();
  });
});
