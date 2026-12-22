/**
 * Tab enter motion: a remount that is already the active route must stay
 * visible. Starting at opacity 0 after Back left a blank page until the user
 * switched tabs.
 */
import { initialTabProgress, shouldPlayTabEnter } from '../AnimatedTabScreen';

describe('AnimatedTabScreen enter', () => {
  it('starts visible when this instance is already the active tab (stack remount)', () => {
    expect(initialTabProgress(true)).toBe(1);
    expect(shouldPlayTabEnter(true, true)).toBe(false);
  });

  it('starts hidden only when this instance is not the active tab yet', () => {
    expect(initialTabProgress(false)).toBe(0);
  });

  it('plays the fade only when switching inactive → active', () => {
    expect(shouldPlayTabEnter(false, true)).toBe(true);
    expect(shouldPlayTabEnter(true, false)).toBe(false);
    expect(shouldPlayTabEnter(false, false)).toBe(false);
  });
});
