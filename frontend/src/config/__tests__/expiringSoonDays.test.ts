/**
 * EXPIRING_SOON_DAYS is duplicated in backend/src/config/constants.ts because the
 * two packages share no code. This test pins the frontend value; the backend has
 * the mirror test. If you change one, both fail until you change the other.
 */

import { EXPIRING_SOON_DAYS } from '../constants';

describe('EXPIRING_SOON_DAYS', () => {
  it('is 3 — must equal EXPIRING_SOON_DAYS in backend/src/config/constants.ts', () => {
    expect(EXPIRING_SOON_DAYS).toBe(3);
  });

  it('describes an inclusive window that starts today and excludes expired items', () => {
    const isExpiringSoon = (daysLeft: number) => daysLeft >= 0 && daysLeft <= EXPIRING_SOON_DAYS;

    expect(isExpiringSoon(0)).toBe(true); // expires today
    expect(isExpiringSoon(EXPIRING_SOON_DAYS)).toBe(true); // last day in the window
    expect(isExpiringSoon(EXPIRING_SOON_DAYS + 1)).toBe(false);
    expect(isExpiringSoon(-1)).toBe(false); // already expired: a separate category
  });
});
