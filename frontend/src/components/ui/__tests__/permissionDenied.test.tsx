/**
 * PermissionDenied — the dead end, and nothing before it.
 *
 * The rejected card in build 104 offered a way onward that skipped the system
 * prompt. So what is asserted here is mostly an absence: no Allow, no Continue,
 * no Cancel, and no second route into the feature. The only two exits are
 * Settings, where the answer can actually change, and out.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Linking } from 'react-native';

import { PermissionDenied, type PermissionKind } from '../PermissionDenied';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', deepTurquoise: '#23827A', whiteGlacier: '#F7FAFA', gold: '#FFD700' },
    shadows: { level1: {}, glowTurquoise: {} },
  }),
}));

jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));

// The real icon set loads its font asynchronously and re-renders outside act().
// A stub keeps the glyph name assertable and the run quiet.
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => {
    const { Text } = require('react-native');
    return <Text testID="icon">{name}</Text>;
  },
}));

const KINDS: PermissionKind[] = ['camera', 'microphone', 'photos', 'notifications'];

/** Every language the app ships (see i18n/index.ts). */
const LOCALES = [
  'en', 'ua', 'ro', 'pl', 'de', 'es', 'it', 'fr', 'ru', 'lt', 'nl', 'sv', 'da', 'fi', 'pt',
];

/** The reviewed copy. The rest were translated in-house and carry a `_todo`. */
const REVIEWED = new Set(['en', 'ua']);

function render(kind: PermissionKind = 'camera', onClose = jest.fn()) {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(<PermissionDenied kind={kind} onClose={onClose} />);
  });

  /** Every button, by the title it renders. */
  const buttons = () =>
    tree.root.findAll((node) => typeof node.props?.title === 'string' && typeof node.props?.onPress === 'function');

  const button = (title: string) => buttons().find((b) => b.props.title === title);

  const tap = (title: string) =>
    act(() => {
      button(title)!.props.onPress();
    });

  const icon = () => tree.root.findByProps({ testID: 'icon' }).props.children as string;

  return { tree, onClose, buttons, button, tap, icon, text: () => JSON.stringify(tree.toJSON()) };
}

describe('the two exits', () => {
  it('offers Settings, the only place the answer can still change', () => {
    expect(render().button('permissions.openSettings')).toBeTruthy();
  });

  it('hands off to Settings and not to a second permission request', () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const { tap } = render();

    tap('permissions.openSettings');

    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('stays quiet when the hand-off to Settings fails', async () => {
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockRejectedValue(new Error('no settings activity'));
    const { tap, text } = render();

    await act(async () => {
      tap('permissions.openSettings');
    });

    // The sentence on screen is already the whole explanation; an error on top
    // of it would be noise about a decision the user made on purpose.
    expect(text()).toContain('permissions.camera');
    openSettings.mockRestore();
  });

  it('leaves the feature on Not now, and reaches nothing else', () => {
    const { tap, onClose } = render();

    tap('permissions.notNow');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('offers no third way, so there is no path into the feature without the permission', () => {
    expect(render().buttons()).toHaveLength(2);
  });
});

describe('what it must never offer', () => {
  it('has no button that asks for the permission again — asking is a no-op here', () => {
    const titles = render().buttons().map((b) => b.props.title);

    for (const forbidden of ['common.cancel', 'common.allow', 'common.continue', 'scan.requestPermission']) {
      expect(titles).not.toContain(forbidden);
    }
  });

  it('never renders a Cancel, which is the control Apple named', () => {
    for (const kind of KINDS) {
      expect(render(kind).text()).not.toContain('common.cancel');
    }
  });
});

describe('the sentence', () => {
  it('names the permission it is about, one kind at a time', () => {
    for (const kind of KINDS) {
      const { text } = render(kind);

      expect(text()).toContain(`permissions.${kind}`);
      for (const other of KINDS.filter((k) => k !== kind)) {
        expect(text()).not.toContain(`permissions.${other}`);
      }
    }
  });

  it('shows the permission it is about, so the sentence is not the only cue', () => {
    const icons = KINDS.map((kind) => render(kind).icon());

    expect(new Set(icons).size).toBe(KINDS.length);
  });

  it('says its piece in all 15 languages, and stays calm in every one', () => {
    for (const locale of LOCALES) {
      const strings = require(`@/i18n/locales/${locale}.json`).permissions;

      expect(strings).toBeTruthy();
      for (const key of [...KINDS, 'openSettings', 'notNow']) {
        expect(typeof strings[key]).toBe('string');
        expect(strings[key].length).toBeGreaterThan(0);
        // A permission the user turned off is a decision to respect, not a
        // problem to react to.
        expect(strings[key]).not.toContain('!');
      }
    }
  });

  it('marks every locale but the two reviewed ones for a native-speaker pass', () => {
    for (const locale of LOCALES) {
      const { _todo } = require(`@/i18n/locales/${locale}.json`).permissions;

      expect(Boolean(_todo)).toBe(!REVIEWED.has(locale));
    }
  });
});
