import { RANK_HOLO } from '@/achievements/rankArt';
import { OCCASION_HOLO, headerHoloArt, holoOccasion } from '../holoArt';

const at = (iso: string) => new Date(`${iso}T12:00:00`);

describe('holoOccasion', () => {
  it('is the rank picture outside the seasons', () => {
    expect(holoOccasion(at('2026-11-06'))).toBeNull();
    expect(holoOccasion(at('2026-03-01'))).toBeNull();
    expect(holoOccasion(at('2026-11-30'))).toBeNull();
  });

  it('wears the scarf from 1 December to the end of February', () => {
    expect(holoOccasion(at('2026-12-01'))).toBe('winter');
    expect(holoOccasion(at('2026-12-23'))).toBe('winter');
    expect(holoOccasion(at('2027-01-07'))).toBe('winter');
    expect(holoOccasion(at('2027-02-28'))).toBe('winter');
    expect(holoOccasion(at('2028-02-29'))).toBe('winter');
  });

  it('New Year from 24 December to 6 January wins over the scarf', () => {
    expect(holoOccasion(at('2026-12-24'))).toBe('new_year');
    expect(holoOccasion(at('2026-12-31'))).toBe('new_year');
    expect(holoOccasion(at('2027-01-06'))).toBe('new_year');
  });

  it('the birthday wins over the seasons, only on that day and only when known', () => {
    expect(holoOccasion(at('2026-12-31'), { birthday: { month: 12, day: 31 } })).toBe('birthday');
    expect(holoOccasion(at('2026-07-14'), { birthday: { month: 7, day: 14 } })).toBe('birthday');
    expect(holoOccasion(at('2026-07-15'), { birthday: { month: 7, day: 14 } })).toBeNull();
    expect(holoOccasion(at('2026-07-14'), { birthday: null })).toBeNull();
  });

  it('asleep wins over everything', () => {
    expect(holoOccasion(at('2026-12-31'), { asleep: true, birthday: { month: 12, day: 31 } })).toBe('sleeping');
    expect(holoOccasion(at('2026-06-01'), { asleep: true })).toBe('sleeping');
  });
});

describe('headerHoloArt', () => {
  it('falls back to Holo at his rank', () => {
    expect(headerHoloArt(1, at('2026-11-06'))).toBe(RANK_HOLO.apprentice);
    expect(headerHoloArt(1, at('2026-12-31'))).toBe(OCCASION_HOLO.new_year);
    expect(headerHoloArt(1, at('2026-11-06'), { asleep: true })).toBe(OCCASION_HOLO.sleeping);
  });
});
