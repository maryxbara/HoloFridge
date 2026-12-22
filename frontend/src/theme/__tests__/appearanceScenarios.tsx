/**
 * The appearance matrix, shared by the iOS and Android runs
 * (appearance.test.ts / appearance.android.test.ts): Light and Dark ignore the
 * phone, System follows it — including when the phone switches while the app
 * is open — and the native override is pinned or released to match.
 */

import React from 'react';
import { Appearance } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

type Scheme = 'light' | 'dark';

let mockPhoneScheme: Scheme = 'dark';
const mockPhoneListeners = new Set<() => void>();
const setPhoneScheme = (next: Scheme) => {
  mockPhoneScheme = next;
  mockPhoneListeners.forEach((listener) => listener());
};

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => {
  const { useSyncExternalStore } = require('react');
  return {
    __esModule: true,
    default: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          mockPhoneListeners.add(listener);
          return () => mockPhoneListeners.delete(listener);
        },
        () => mockPhoneScheme,
      ),
  };
});

jest.mock('@/store/useUserStore', () => {
  const { create: createStore } = require('zustand');
  return { useUserStore: createStore(() => ({ settings: { appearance: 'dark' } })) };
});

import { resolveColorScheme, useTheme } from '@/hooks/useTheme';
import { installAppearanceSync, nativeSchemeFor } from '@/theme/appearanceSync';
import { useUserStore } from '@/store/useUserStore';

const choose = (appearance: 'light' | 'dark' | 'system') =>
  act(() => {
    (useUserStore as any).setState({ settings: { appearance } });
  });

let shown: Scheme | null = null;
const Probe = () => {
  shown = useTheme().colors.scheme as Scheme;
  return null;
};

let renderer: ReactTestRenderer | null = null;
const mount = () =>
  act(() => {
    renderer = create(<Probe />);
  });

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  shown = null;
  mockPhoneScheme = 'dark';
});

describe('appearance choice → theme on screen', () => {
  it.each([
    ['light', 'dark', 'light'],
    ['light', 'light', 'light'],
    ['dark', 'light', 'dark'],
    ['dark', 'dark', 'dark'],
    ['system', 'dark', 'dark'],
    ['system', 'light', 'light'],
  ] as const)('%s with the phone in %s shows %s', (choice, phone, expected) => {
    expect(resolveColorScheme(choice, phone)).toBe(expected);
  });

  it('falls back to Dark with no choice yet or no answer from the phone', () => {
    expect(resolveColorScheme(undefined, 'light')).toBe('dark');
    expect(resolveColorScheme('system', null)).toBe('dark');
  });

  it('System follows the phone switching to Light and back while the app is open', () => {
    choose('system');
    mount();
    expect(shown).toBe('dark');
    act(() => setPhoneScheme('light'));
    expect(shown).toBe('light');
    act(() => setPhoneScheme('dark'));
    expect(shown).toBe('dark');
  });

  it('Dark stays Dark when the phone switches to Light', () => {
    choose('dark');
    mount();
    act(() => setPhoneScheme('light'));
    expect(shown).toBe('dark');
  });

  it('Light stays Light when the phone switches to Dark', () => {
    setPhoneScheme('light');
    choose('light');
    mount();
    act(() => setPhoneScheme('dark'));
    expect(shown).toBe('light');
  });

  it('picking a mode applies at once', () => {
    choose('dark');
    mount();
    choose('light');
    expect(shown).toBe('light');
    act(() => setPhoneScheme('light'));
    choose('system');
    expect(shown).toBe('light');
  });
});

describe('native appearance override', () => {
  it('pins Light and Dark and hands System back to the phone', () => {
    expect(nativeSchemeFor('light')).toBe('light');
    expect(nativeSchemeFor('dark')).toBe('dark');
    expect(nativeSchemeFor('system')).toBe('unspecified');
    expect(nativeSchemeFor(undefined)).toBe('dark');
  });

  it('follows each change of choice once, from install until removed', () => {
    const setColorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
    choose('dark');
    const uninstall = installAppearanceSync();
    expect(setColorScheme).toHaveBeenLastCalledWith('dark');

    choose('system');
    expect(setColorScheme).toHaveBeenLastCalledWith('unspecified');
    choose('system');
    choose('light');
    expect(setColorScheme).toHaveBeenLastCalledWith('light');
    expect(setColorScheme).toHaveBeenCalledTimes(3);

    uninstall();
    choose('dark');
    expect(setColorScheme).toHaveBeenCalledTimes(3);
    setColorScheme.mockRestore();
  });
});
