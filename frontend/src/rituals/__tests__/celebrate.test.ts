import { glowLine, newlyDone, userDone } from '../celebrate';
import type { Rituals } from '../rituals';

const r = (over: Partial<Rituals> = {}): Rituals => ({ look: false, rescue: null, checkin: false, checkinAt: '19:00', done: 0, endsToday: null, ...over }) as Rituals;

describe('celebrate', () => {
  it('only what the user did counts: Rescue with nothing to rescue stays silent', () => {
    expect(userDone(r({ look: true, rescue: 'nothing', checkin: true }))).toEqual(['look', 'checkin']);
    expect(userDone(r({ rescue: 'rescued' }))).toEqual(['rescue']);
  });

  it('the first look only notes what is done; later looks return what turned done since', () => {
    const first = newlyDone(null, r({ look: true }), '2026-11-06');
    expect(first.fresh).toEqual([]);
    const next = newlyDone(first.seen, r({ look: true, rescue: 'rescued' }), '2026-11-06');
    expect(next.fresh).toEqual(['rescue']);
    expect(newlyDone(next.seen, r({ look: true, rescue: 'rescued' }), '2026-11-06').fresh).toEqual([]);
  });

  it('a new day starts quietly', () => {
    const seen = { day: '2026-11-05', keys: [] as const };
    expect(newlyDone(seen, r({ look: true }), '2026-11-06')).toEqual({ seen: { day: '2026-11-06', keys: ['look'] }, fresh: [] });
  });
});

describe('glowLine', () => {
  const milk = { id: 'm', name: 'Milk' } as unknown as NonNullable<Rituals['endsToday']>;
  it('what still ends today first, then a rescue done, then the calm fridge', () => {
    expect(glowLine(r({ endsToday: milk, rescue: 'rescued' }))).toEqual({ key: 'home.rituals.glow.line.watch', params: { item: 'Milk' } });
    expect(glowLine(r({ rescue: 'rescued' }))).toEqual({ key: 'home.rituals.glow.line.rescued' });
    expect(glowLine(r({ rescue: 'nothing' }))).toEqual({ key: 'home.rituals.glow.line.calm' });
  });
});
