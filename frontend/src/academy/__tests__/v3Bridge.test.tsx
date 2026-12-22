/**
 * Academy V3 question 5: each of the 12 allowed keys opens its page through
 * the screens the app has, a key off the list opens nothing, and the bridge
 * card shows the cover, the action, one Holo line, Open and Done.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), popTo: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222' } }) }));
jest.mock('expo-image', () => ({ Image: (p: { testID?: string }) => require('react').createElement('Image', p) }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <TouchableOpacity onPress={onPress}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));
let mockHomeV2 = true;
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'home_v2' && mockHomeV2 }));
let mockWorkout: { id: string } | null = null;
jest.mock('@/coach/useCoachStore', () => ({ useCoachStore: { getState: () => ({ today: mockWorkout ? { workout: mockWorkout } : null }) } }));

import { BRIDGE_PAGE, openBridge, useBridgeGuide } from '../v3/bridge';
import { BRIDGE_ROUTES } from '../v3/bridgeRoutes';
import { v3CoverUrl, v3MediaUrl } from '../v3/media';
import { BridgeTask } from '@/components/academy/lesson/BridgeTask';

const en = require('@/i18n/locales/en.json');
const ua = require('@/i18n/locales/ua.json');

beforeEach(() => {
  mockNav.navigate.mockClear();
  mockNav.popTo.mockClear();
  mockHomeV2 = true;
  mockWorkout = null;
});

const opened = (route: string) => {
  expect(openBridge(mockNav as never, route)).toBe(true);
  return [...mockNav.navigate.mock.calls, ...mockNav.popTo.mock.calls];
};

describe('V3 bridge routes', () => {
  it('allows exactly the 12 keys', () => {
    expect(BRIDGE_ROUTES).toEqual([
      'home.inventory',
      'home.inventory.add',
      'home.inventory.sortExpiry',
      'recipes.today',
      'recipes.mealPlan',
      'shopping.list',
      'shopping.add',
      'scan',
      'coach.workout',
      'coach.space',
      'coach.progress',
      'messages',
    ]);
    expect(Object.keys(BRIDGE_PAGE).sort()).toEqual([...BRIDGE_ROUTES].sort());
  });

  it.each([
    ['home.inventory', [['Inventory', undefined]]],
    ['home.inventory.add', [['AddItem']]],
    ['home.inventory.sortExpiry', [['Inventory', { openExpiring: true }]]],
    ['recipes.today', [['Main', { screen: 'Recipes' }]]],
    ['recipes.mealPlan', [['Main', { screen: 'Recipes', params: { tab: 'mealPlan' } }]]],
    ['shopping.list', [['Main', { screen: 'ShoppingList' }]]],
    ['shopping.add', [['Main', { screen: 'ShoppingList' }]]],
    ['scan', [['Scan', {}]]],
    ['coach.workout', [['CoachSpace', { tab: 'today' }]]],
    ['coach.space', [['CoachSpace', { tab: 'today' }]]],
    ['coach.progress', [['CoachSpace', { tab: 'progress' }]]],
    ['messages', [['TrainerThread']]],
  ])('%s opens its page', (route, calls) => {
    expect(opened(route)).toEqual(calls);
  });

  it("opens today's workout when the trainer set one", () => {
    mockWorkout = { id: 'day-7' };
    expect(opened('coach.workout')).toEqual([['CoachWorkout', { dayId: 'day-7' }]]);
  });

  it('opens the Home tab fridge while Home v2 is off', () => {
    mockHomeV2 = false;
    expect(opened('home.inventory.sortExpiry')).toEqual([['Main', { screen: 'Home', params: { openExpiring: true } }]]);
  });

  it('has a handler for every route a lesson file uses, shipped or delivered', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const root = path.join(__dirname, '../../../..');
    const tracks = path.join(root, 'backend/src/academy/content/v3/tracks');
    const handoff = path.join(root, 'handoff/academy-content');
    const files = [
      ...fs.readdirSync(tracks).filter((t) => !t.startsWith('.')).flatMap((t) => fs.readdirSync(path.join(tracks, t)).filter((f) => !f.startsWith('.')).map((f) => path.join(tracks, t, f))),
      ...(fs.existsSync(handoff) ? fs.readdirSync(handoff).filter((f) => /^(pilot|batch)\w*\.json$/.test(f)).map((f) => path.join(handoff, f)) : []),
    ];
    const used = new Map<string, string>();
    for (const file of files) {
      for (const l of JSON.parse(fs.readFileSync(file, 'utf8')).lessons) {
        for (const q of l.questions) if (q.type === 'bridge' && !used.has(q.route)) used.set(q.route, l.id);
      }
    }
    expect(used.size).toBeGreaterThan(0);
    for (const [route, lesson] of used) {
      mockNav.navigate.mockClear();
      mockNav.popTo.mockClear();
      expect([lesson, route, openBridge(mockNav as never, route)]).toEqual([lesson, route, true]);
      expect(mockNav.navigate.mock.calls.length + mockNav.popTo.mock.calls.length).toBe(1);
    }
  });

  it('opens nothing for a key off the list', () => {
    for (const route of ['shopping.missing', 'home', 'Inventory', '']) expect(openBridge(mockNav as never, route)).toBe(false);
    expect(mockNav.navigate).not.toHaveBeenCalled();
    expect(mockNav.popTo).not.toHaveBeenCalled();
  });
});

describe('BridgeTask', () => {
  const render = (props: Partial<React.ComponentProps<typeof BridgeTask>> = {}) => {
    const onDone = jest.fn();
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<BridgeTask route="home.inventory.sortExpiry" action="Open Home and sort by expiry date." cover="https://x/cover.jpg" answered={false} onDone={onDone} {...props} />);
    });
    const byId = (id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
    const press = (id: string) => act(() => byId(id)[0].findAll((n) => typeof n.props.onPress === 'function')[0].props.onPress());
    return { r, onDone, byId, press };
  };
  const text = (r: TestRenderer.ReactTestRenderer) => JSON.stringify(r.toJSON());

  it('shows the cover, the action, the Holo line, Open and Done', () => {
    const { r, byId } = render();
    expect(byId('academy-bridge-cover')).toHaveLength(1);
    expect(text(r)).toContain('Open Home and sort by expiry date.');
    expect(text(r)).toContain('academy.v3.bridge.holo');
    expect(text(r)).toContain('academy.v3.bridge.open.home');
    expect(byId('academy-bridge-done')).toHaveLength(1);
  });

  it('Open opens the page and Done completes the lesson', () => {
    const { press, onDone } = render({ route: 'recipes.mealPlan', lessonId: 'fh1-2-3' });
    press('academy-bridge-open');
    expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } });
    expect(useBridgeGuide.getState().guide).toEqual({ route: 'recipes.mealPlan', action: 'Open Home and sort by expiry date.', lessonId: 'fh1-2-3', who: 'holo', preview: false, done: false });
    expect(onDone).not.toHaveBeenCalled();
    press('academy-bridge-done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('shows no cover without one, no Open for a key off the list, no buttons once answered', () => {
    expect(render({ cover: null }).byId('academy-bridge-cover')).toHaveLength(0);
    const off = render({ route: 'shopping.missing' });
    expect(off.byId('academy-bridge-open')).toHaveLength(0);
    expect(off.byId('academy-bridge-done')).toHaveLength(1);
    const done = render({ answered: true });
    expect(done.byId('academy-bridge-open')).toHaveLength(0);
    expect(done.byId('academy-bridge-done')).toHaveLength(0);
  });
});

describe('V3 bridge copy and media', () => {
  it('has EN and UA for every page, with periods only', () => {
    const pages = [...new Set(Object.values(BRIDGE_PAGE))];
    for (const locale of [en, ua]) {
      const b = locale.academy.v3.bridge;
      for (const p of pages) expect(b.open[p]).toEqual(expect.any(String));
      expect(JSON.stringify(b)).not.toMatch(/!|unlimited|безлім/i);
    }
  });

  it('builds public bucket URLs, and none without a Supabase URL', () => {
    expect(v3CoverUrl('cover_fh1-1-1.jpg', 'https://p.supabase.co/')).toBe('https://p.supabase.co/storage/v1/object/public/academy-media/lessons/cover_fh1-1-1.jpg');
    expect(v3MediaUrl('academy-media/lessons/video_nu1-1-1.mp4', 'https://p.supabase.co')).toBe('https://p.supabase.co/storage/v1/object/public/academy-media/lessons/video_nu1-1-1.mp4?v=20261120');
    expect(v3CoverUrl('cover_fh1-1-1.jpg', '')).toBeNull();
  });
});
