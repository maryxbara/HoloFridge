/**
 * Holo's rhythm in Profile → Notifications (mockup 5). ProfileScreen is too
 * large to render here, so like the other Profile checks this reads the source:
 * the three options, the Always rows, the check-in time picker and the row
 * value. The copy is checked against the mockup verbatim.
 */
import fs from 'fs';
import path from 'path';

const src = fs.readFileSync(path.join(__dirname, '../ProfileScreen.tsx'), 'utf8');
const locales = path.join(__dirname, '../../../i18n/locales');
const en = JSON.parse(fs.readFileSync(path.join(locales, 'en.json'), 'utf8'));

describe("Holo's rhythm sheet", () => {
  it('offers the three rhythms as options and saves the one tapped', () => {
    expect(src).toMatch(/HOLO_RHYTHMS\.map\(\(rhythm\) =>/);
    expect(src).toMatch(/onPress=\{\(\) => handleRhythmSelect\(rhythm\)\}/);
    expect(src).toMatch(/saveSettings\(\{ notificationPrefs: \{ \.\.\.notificationPrefs, rhythm \} \}\);\s*syncLocalNotifications\(\);/);
  });

  it('shows the Always rows, and the check-in time opens the time picker', () => {
    for (const key of ['profile.rhythm.always', 'profile.rhythm.onePerDay', 'profile.rhythm.quietHours', 'profile.rhythm.checkinTime', 'profile.rhythm.types']) {
      expect(src).toContain(`t('${key}')`);
    }
    expect(src).toMatch(/setOpenTimePicker\(\(open\) => \(open === 'checkin' \? null : 'checkin'\)\)/);
    expect(src).toMatch(/handleNotificationTimeChange\('checkin', event, date\)/);
    expect(src).toMatch(/checkinTime: value \} \}\)/);
  });

  it('the Notifications row shows the rhythm, or Off', () => {
    expect(src).toMatch(/notificationsRowValueKey\(notificationsEnabled, notificationPrefs\);\s*return key \? t\(key\) : offLabel;/);
  });

  it('copy matches the mockup', () => {
    const r = en.profile.rhythm;
    expect(r.title).toBe("Holo's rhythm");
    expect(r.subtitle).toBe('How often Holo speaks up.');
    expect(r.options.quiet).toEqual({ title: 'Quiet', body: 'Home cards and Sunday recap. No notifications.' });
    expect(r.options.balanced).toEqual({ title: 'Balanced', body: 'Every notification you switched on, one a day.' });
    expect(r.options.close).toEqual({ title: 'Close', body: 'Balanced, plus a morning note when an item ends today.' });
    expect([r.always, r.onePerDay, r.quietHours, r.checkinTime]).toEqual(['Always', 'One notification a day', 'Quiet', 'Check-in time']);
  });

  it('every language names the chosen check-in time, not a fixed 19:30', () => {
    for (const file of fs.readdirSync(locales).filter((f) => f.endsWith('.json'))) {
      const checkin = JSON.parse(fs.readFileSync(path.join(locales, file), 'utf8')).profile['notifications.subtitle'].checkin;
      expect([file, checkin.includes('{{time}}') && !checkin.includes('19:30')]).toEqual([file, true]);
    }
  });
});
