/**
 * HoloScreen asks for the microphone when the mic is pressed, and at no other
 * time — including on mount, which is what App Review 5.1.1 objected to.
 *
 * This reads the source rather than rendering, and that is a deliberate trade.
 * HoloScreen is three thousand lines over a dozen native modules, and a render
 * test for it would need so much mocking that the mount effect under test would
 * be one of the few things left real. The invariants below are narrow enough to
 * mean something and are the two ways this regression can come back:
 *
 *   - a permission call added to the mount effect, or anywhere but the handler
 *   - `allowsRecordingIOS: true` on mount, which asks by another name: it puts
 *     the iOS session into play-and-record, and iOS prompts when that activates
 *
 * The screen still needs an audio mode on mount, because Holo's spoken replies
 * have to be audible with the ringer off and the playback path sets nothing
 * itself — so the mount call stays, with recording switched off.
 */

import * as fs from 'fs';
import * as path from 'path';

const source = fs.readFileSync(path.join(__dirname, '..', 'HoloScreen.tsx'), 'utf8');

/** Occurrences of a fixed string, ignoring how the file happens to be wrapped. */
const count = (needle: string) => source.split(needle).length - 1;

describe('asking for the microphone', () => {
  it('happens in exactly one place in the screen', () => {
    expect(count('requestPermissionsAsync')).toBe(1);
  });

  it('happens in the mic press handler, next to the recording it is for', () => {
    const ask = source.indexOf('Audio.requestPermissionsAsync');
    // The open paren picks the call, not the availability guard above it.
    const record = source.indexOf('Audio.Recording.createAsync(');

    expect(ask).toBeGreaterThan(-1);
    expect(record).toBeGreaterThan(ask);

    // Nothing but the permission branch between the two.
    expect(source.slice(ask, record)).toContain("status !== 'granted'");
  });
});

describe('the audio mode set on mount', () => {
  it('leaves recording off, so mounting the screen does not prompt', () => {
    expect(count('allowsRecordingIOS: false')).toBe(1);
  });

  it('turns recording on once only, for the recording itself', () => {
    expect(count('allowsRecordingIOS: true')).toBe(1);
  });

  it('comes before the permission call, which the recording path owns', () => {
    expect(source.indexOf('allowsRecordingIOS: false')).toBeLessThan(
      source.indexOf('Audio.requestPermissionsAsync'),
    );
  });

  it('still keeps playback audible with the ringer off', () => {
    expect(source).toContain('playsInSilentModeIOS: true');
  });
});
