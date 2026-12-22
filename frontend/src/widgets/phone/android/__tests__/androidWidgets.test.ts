/**
 * Android Home Screen widgets: light and dark of every kind, signed-out vs
 * the person's own snapshot, medium vs small.
 */

import { extraFor } from '../../copy';
import { signedOutSnapshots } from '../../build';
import { isMedium, palette } from '../theme';
import { renderAndroidWidget, type WidgetBundle } from '../render';

jest.mock('react-native-android-widget', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  const Box = ({ children }: { children?: React.ReactNode }) => React.createElement(View, null, children);
  const Line = ({ text }: { text: string }) => React.createElement(Text, null, text);
  return {
    FlexWidget: Box,
    OverlapWidget: Box,
    SvgWidget: () => null,
    ImageWidget: () => null,
    TextWidget: Line,
    requestWidgetUpdate: jest.fn(),
  };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
}));

const NOW = new Date(2026, 9, 13, 16, 0, 0);
const info = (name: string, width: number) => ({
  widgetName: name,
  widgetId: 1,
  width,
  height: 160,
  screenInfo: { screenHeightDp: 800, screenWidthDp: 360, density: 2, densityDpi: 320 },
});

const signedIn: WidgetBundle = {
  fridge: {
    v: 2, updatedAt: NOW.toISOString(), locale: 'en', expiring3d: 4, total: 46,
    top: [{ name: 'Feta', daysLeft: 0, emoji: '🧀' }, { name: 'Milk', daysLeft: 1, emoji: '🥛' }],
    showDetails: true, signedOut: false,
  },
  shopping: {
    v: 2, updatedAt: NOW.toISOString(), locale: 'en', itemsLeft: 3, listId: 'l1',
    first: [{ id: '1', name: 'Salmon', checked: false }, { id: '2', name: 'Spinach', checked: false }, { id: '3', name: 'Lemons', checked: true }],
    showDetails: true, signedOut: false,
  },
  kcal: {
    v: 2, updatedAt: NOW.toISOString(), locale: 'en', eaten: 500, target: 1400, remaining: 900,
    protein: 13, carbs: 93, fat: 9, tier: 'standard', signedOut: false,
  },
  meals: {
    v: 2, updatedAt: NOW.toISOString(), locale: 'en', tier: 'premium', signedOut: false,
    slots: [
      { slot: 'breakfast', title: 'Spinach eggs', kcal: 449, photo: null, active: false },
      { slot: 'lunch', title: 'Warm potato salad', kcal: 244, photo: null, active: false },
      { slot: 'dinner', title: 'Chinese cabbage stir-fry', kcal: 400, photo: null, active: true },
    ],
  },
  week: { v: 2, updatedAt: NOW.toISOString(), locale: 'en', usedPct: 82, bars: [3, 5, 2, 6, 4, 7, 3], signedOut: false },
  profile: { v: 2, updatedAt: NOW.toISOString(), locale: 'en', firstName: 'Mariia', tier: 'premium', signedOut: false },
};

const NAMES = ['HoloFridge', 'HoloKcal', 'HoloMeals', 'HoloShopping', 'HoloWeek', 'HoloQuickAdd', 'HoloToday', 'HoloTonight'] as const;

function cardProps(node: unknown): Record<string, unknown> {
  return (node as { props: Record<string, unknown> }).props;
}

describe('android widgets', () => {
  it('medium starts at 250 dp', () => {
    expect(isMedium(249)).toBe(false);
    expect(isMedium(250)).toBe(true);
  });

  it('light and dark palettes match the approved mockups', () => {
    expect(palette('light')).toMatchObject({ bg: '#FFFFFF', ink: '#1A1F1E', accent: '#40E0D0' });
    expect(palette('dark')).toMatchObject({ bg: '#171B1B', ink: '#F2F4F3', accent: '#40E0D0' });
  });

  it('every kind returns a light and a dark tree', () => {
    for (const name of NAMES) {
      const tree = renderAndroidWidget(name, info(name, 360), signedIn);
      expect(tree).toEqual(expect.objectContaining({ light: expect.anything(), dark: expect.anything() }));
    }
  });

  it('signed-out fridge is handed the empty snapshot, not another user\'s items', () => {
    const empty = signedOutSnapshots(NOW, 'en');
    const tree = renderAndroidWidget('HoloFridge', info('HoloFridge', 180), { ...empty });
    const snap = cardProps((tree as { light: unknown }).light).snap as { signedOut: boolean; expiring3d: number };
    expect(snap).toMatchObject({ signedOut: true, expiring3d: 0 });
  });

  it('signed-in fridge is handed this user\'s count and names', () => {
    const tree = renderAndroidWidget('HoloFridge', info('HoloFridge', 180), signedIn);
    const snap = cardProps((tree as { light: unknown }).light).snap as { expiring3d: number; total: number; top: { name: string }[] };
    expect(snap).toMatchObject({ expiring3d: 4, total: 46 });
    expect(snap.top.map((t) => t.name)).toEqual(['Feta', 'Milk']);
    expect(extraFor('en').title_use_soon).toBe('Use soon');
  });

  it('today card is handed this person\'s name, remaining kcal and dinner', () => {
    const tree = renderAndroidWidget('HoloToday', info('HoloToday', 360), signedIn);
    const props = cardProps((tree as { light: unknown }).light);
    expect((props.profile as { firstName: string }).firstName).toBe('Mariia');
    expect((props.kcal as { remaining: number }).remaining).toBe(900);
    expect((props.meals as { slots: { title: string }[] }).slots[2].title).toBe('Chinese cabbage stir-fry');
  });
});

describe('android widgets follow the app Appearance', () => {
  const bg = (tree: unknown, side: 'light' | 'dark') =>
    (cardProps((tree as Record<string, unknown>)[side]).p as { bg: string }).bg;
  const withAppearance = (appearance: 'light' | 'dark' | 'system'): WidgetBundle => ({
    ...signedIn,
    appearance: { v: 2, updatedAt: NOW.toISOString(), appearance, signedOut: false },
  });

  it('Dark is dark whatever the phone is set to', () => {
    for (const name of NAMES) {
      const tree = renderAndroidWidget(name, info(name, 360), withAppearance('dark'));
      expect([bg(tree, 'light'), bg(tree, 'dark')]).toEqual(['#171B1B', '#171B1B']);
    }
  });

  it('Light is light whatever the phone is set to', () => {
    for (const name of NAMES) {
      const tree = renderAndroidWidget(name, info(name, 360), withAppearance('light'));
      expect([bg(tree, 'light'), bg(tree, 'dark')]).toEqual(['#FFFFFF', '#FFFFFF']);
    }
  });

  it('System, or no setting written yet, follows the phone', () => {
    for (const bundle of [withAppearance('system'), signedIn]) {
      const tree = renderAndroidWidget('HoloFridge', info('HoloFridge', 180), bundle);
      expect([bg(tree, 'light'), bg(tree, 'dark')]).toEqual(['#FFFFFF', '#171B1B']);
    }
  });

  it('an app-side snapshot write re-renders the widgets with the stored snapshots', async () => {
    const { Platform } = require('react-native');
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    const { requestWidgetUpdate } = require('react-native-android-widget');
    const { buildAppearanceSnapshot } = require('../../build');
    const { setSnapshotSinkForTests, write } = require('../../snapshot');
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      setSnapshotSinkForTests(null);
      await AsyncStorage.setItem('holo.widget.fridge', JSON.stringify(signedIn.fridge));
      await write({ appearance: buildAppearanceSnapshot('dark', NOW) });
      const calls = (requestWidgetUpdate as jest.Mock).mock.calls;
      expect(calls.map((c) => c[0].widgetName).sort()).toEqual([...NAMES].sort());
      const fridgeCall = calls.find((c) => c[0].widgetName === 'HoloFridge')![0];
      const tree = await fridgeCall.renderWidget(info('HoloFridge', 180));
      expect([bg(tree, 'light'), bg(tree, 'dark')]).toEqual(['#171B1B', '#171B1B']);
      expect((cardProps(tree.dark).snap as { total: number }).total).toBe(46);
    } finally {
      Platform.OS = os;
      setSnapshotSinkForTests(null);
    }
  });

  it('the iOS-only mood / rituals / check-in snapshot is neither stored nor reloaded on Android', async () => {
    const { Platform } = require('react-native');
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    const { requestWidgetUpdate } = require('react-native-android-widget');
    const { setSnapshotSinkForTests, write } = require('../../snapshot');
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      setSnapshotSinkForTests(null);
      (requestWidgetUpdate as jest.Mock).mockClear();
      await write({ rhythm: { ...signedOutSnapshots(NOW, 'en').rhythm, signedOut: false } });
      expect(await AsyncStorage.getItem('holo.widget.rhythm')).toBeNull();
      expect(requestWidgetUpdate).not.toHaveBeenCalled();
    } finally {
      Platform.OS = os;
      setSnapshotSinkForTests(null);
    }
  });
});
