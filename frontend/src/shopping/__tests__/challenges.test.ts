import { computeChallenges, wasteTip, weekStart, type ChallengeEvent } from '../challenges';

// Wednesday 18 Nov 2026, noon local.
const NOW = new Date(2026, 10, 18, 12, 0, 0);
const at = (weeksBack: number, day = 1) => {
  const d = weekStart(NOW, weeksBack);
  d.setDate(d.getDate() + day);
  d.setHours(10);
  return d.toISOString();
};
const ev = (event_type: string, occurred_at: string, extra: Partial<ChallengeEvent> = {}): ChallengeEvent => ({ event_type, occurred_at, ...extra });

describe('shopping challenges', () => {
  it('weeks start on Monday', () => {
    expect(weekStart(NOW).getDay()).toBe(1);
    expect(weekStart(NOW).getDate()).toBe(16);
  });

  it('a new user gets starter challenges and no streak', () => {
    const s = computeChallenges([], NOW);
    expect(s.historyWeeks).toBe(0);
    expect(s.challenges.map((c) => c.key)).toEqual(['starter_waste', 'starter_cook']);
    expect(s.challenges.every((c) => c.basis === null)).toBe(true);
    expect(s.streak).toBe(0);
    expect(s.tip).toBeNull();
  });

  it('targets come from the weekly averages and say how many weeks they used', () => {
    const events: ChallengeEvent[] = [];
    for (let w = 1; w <= 4; w++) {
      for (let i = 0; i < 4; i++) events.push(ev('item_discarded', at(w, i), { product_name: 'Yogurt' }));
      events.push(ev('purchase_added', at(w), { amount_base: 50 }));
      events.push(ev('recipe_cooked', at(w)));
    }
    events.push(ev('item_discarded', at(0, 0), { product_name: 'Yogurt' }));
    events.push(ev('purchase_added', at(0, 0), { amount_base: 20 }));
    const s = computeChallenges(events, NOW);
    const waste = s.challenges.find((c) => c.key === 'waste')!;
    expect(waste.target).toBe(2); // floor(4 * 0.7)
    expect(waste.current).toBe(1);
    expect(waste.basis).toEqual({ average: 4, weeks: 4 });
    const spend = s.challenges.find((c) => c.key === 'spend')!;
    expect(spend.target).toBe(45); // 50 * 0.9, to 5
    expect(spend.current).toBe(20);
    expect(spend.failed).toBe(false);
    const cook = s.challenges.find((c) => c.key === 'cook')!;
    expect(cook.target).toBe(2);
    expect(cook.done).toBe(false);
    // No past week met today's goals (4 thrown away > 2; 50 spent ≥ 45; 1 cooked < 2).
    expect(s.streak).toBe(0);
  });

  it('spend is only offered with three priced weeks', () => {
    const events: ChallengeEvent[] = [];
    for (let w = 1; w <= 3; w++) events.push(ev('item_discarded', at(w)));
    events.push(ev('purchase_added', at(1), { amount_base: 40 }));
    const s = computeChallenges(events, NOW);
    expect(s.challenges.some((c) => c.key === 'spend')).toBe(false);
  });

  it('the tip names the product thrown away most in 30 days, only from two times', () => {
    const one = [ev('item_expired_removed', at(0, 0), { product_name: 'Milk' })];
    expect(wasteTip(one, NOW)).toBeNull();
    const two = [...one, ev('item_discarded', at(1), { product_name: 'milk ' }), ev('item_discarded', at(1), { product_name: 'Bread' })];
    expect(wasteTip(two, NOW)).toEqual({ kind: 'waste_often', product: 'Milk', count: 2, days: 30 });
  });
});
