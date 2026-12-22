/**
 * The Brief's time picker, on Android.
 *
 * Android reports the picker once, from a dialog that has already gone: the
 * screen has to take the picker down on that single event, and a dialog the user
 * dismissed has to leave the stored time alone. Getting the second one wrong
 * writes the time the picker happened to be showing every time someone opens it
 * and changes their mind — which is why the dismissed case is here.
 */

import { Platform } from 'react-native';
import { resolveBriefTimeChange } from '../briefTimePicker';

const at = (hour: number, minute: number): Date => {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date;
};

it('runs these cases against the android platform', () => {
  expect(Platform.OS).toBe('android');
});

describe('a set time', () => {
  it('closes the dialog and hands back the new time', () => {
    const { closePicker, nextTime } = resolveBriefTimeChange({ type: 'set' }, at(19, 5), '17:30');
    expect(closePicker).toBe(true);
    expect(nextTime).toBe('19:05');
  });

  it('closes the dialog without a write when the time did not change', () => {
    const { closePicker, nextTime } = resolveBriefTimeChange({ type: 'set' }, at(17, 30), '17:30');
    expect(closePicker).toBe(true);
    expect(nextTime).toBeNull();
  });
});

describe('a dismissed dialog', () => {
  it('closes the picker and leaves the stored time alone', () => {
    // Android still sends the time the dialog was showing, so the event type is
    // the only thing separating this from a deliberate change.
    const { closePicker, nextTime } = resolveBriefTimeChange(
      { type: 'dismissed' },
      at(21, 0),
      '17:30',
    );
    expect(closePicker).toBe(true);
    expect(nextTime).toBeNull();
  });

  it('closes the picker when no time comes back at all', () => {
    const { closePicker, nextTime } = resolveBriefTimeChange({}, undefined, '17:30');
    expect(closePicker).toBe(true);
    expect(nextTime).toBeNull();
  });
});
