import { DEFAULT_CHECKIN_TIME, formatLocalTime, LAST_BEFORE_QUIET, notificationsRowValueKey, QUIET_FROM, QUIET_UNTIL, rhythmOf } from '../holoRhythm';

describe("Holo's rhythm", () => {
  it('reads a stored rhythm, and anything else as Balanced', () => {
    expect(rhythmOf({ rhythm: 'quiet' })).toBe('quiet');
    expect(rhythmOf({ rhythm: 'close' })).toBe('close');
    expect(rhythmOf({ rhythm: 'loud' })).toBe('balanced');
    expect(rhythmOf({})).toBe('balanced');
    expect(rhythmOf(null)).toBe('balanced');
  });

  it('the Notifications row shows the rhythm, or nothing (Off) with the master switch off', () => {
    expect(notificationsRowValueKey(true, {})).toBe('profile.rhythm.options.balanced.title');
    expect(notificationsRowValueKey(true, { rhythm: 'quiet' })).toBe('profile.rhythm.options.quiet.title');
    expect(notificationsRowValueKey(false, { rhythm: 'close' })).toBeNull();
  });

  it('quiet hours are 21:30 to 08:00, the check-in 19:30 by default', () => {
    expect(formatLocalTime(QUIET_FROM)).toBe('21:30');
    expect(formatLocalTime(QUIET_UNTIL)).toBe('08:00');
    expect(formatLocalTime(LAST_BEFORE_QUIET)).toBe('21:29');
    expect(DEFAULT_CHECKIN_TIME).toBe('19:30');
  });
});
