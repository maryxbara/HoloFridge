/**
 * Today with Holo comes back each time the app is opened again: hidden by its
 * cross or stepped aside after three of three, it is this visit only, never
 * saved, and cleared when the app returns from the background.
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { AppState, type AppStateStatus } from 'react-native';

const mockListeners: ((s: AppStateStatus) => void)[] = [];

beforeEach(() => {
  jest.resetModules();
  mockListeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, cb) => {
    mockListeners.push(cb as (s: AppStateStatus) => void);
    return { remove: () => mockListeners.splice(mockListeners.indexOf(cb as (s: AppStateStatus) => void), 1) } as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => jest.restoreAllMocks());

const load = () => {
  jest.doMock('@/navigation/navigationRef', () => ({ navigationRef: { isReady: () => false, addListener: () => () => {} } }));
  jest.doMock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: null }) } }));
  const { installRitualTracker } = require('../tracker') as typeof import('../tracker');
  const { useRitualsStore } = require('../useRitualsStore') as typeof import('../useRitualsStore');
  return { installRitualTracker, useRitualsStore };
};
const emit = (s: AppStateStatus) => mockListeners.forEach((cb) => cb(s));

it('back from the background: the hidden or stepped-aside card shows again', () => {
  const { installRitualTracker, useRitualsStore } = load();
  const uninstall = installRitualTracker();
  useRitualsStore.getState().hideForDay('2026-11-07');
  useRitualsStore.getState().stepAside('2026-11-07');
  emit('background');
  emit('active');
  expect(useRitualsStore.getState()).toMatchObject({ hiddenDay: null, asideDay: null });
  uninstall();
  expect(mockListeners).toHaveLength(0);
});

it('Control Center or a system sheet (inactive, then active) keeps it hidden', () => {
  const { installRitualTracker, useRitualsStore } = load();
  const uninstall = installRitualTracker();
  useRitualsStore.getState().hideForDay('2026-11-07');
  emit('inactive');
  emit('active');
  expect(useRitualsStore.getState().hiddenDay).toBe('2026-11-07');
  uninstall();
});

it('installed twice, one listener', () => {
  const { installRitualTracker } = load();
  const a = installRitualTracker();
  const b = installRitualTracker();
  expect(mockListeners).toHaveLength(1);
  b();
  a();
});

it('never saved: a fresh start shows the card, and a hidden day saved by 1.1 is dropped', async () => {
  const storage = require('@react-native-async-storage/async-storage');
  const s = storage.default ?? storage;
  await s.setItem('holo-rituals', JSON.stringify({ state: { lookedDay: '2026-11-07', glowDay: null, hiddenDay: '2026-11-07' }, version: 1 }));
  const { useRitualsStore } = load();
  await useRitualsStore.persist.rehydrate();
  expect(useRitualsStore.getState()).toMatchObject({ lookedDay: '2026-11-07', hiddenDay: null, asideDay: null });
  useRitualsStore.getState().hideForDay('2026-11-07');
  useRitualsStore.getState().stepAside('2026-11-07');
  await new Promise((r) => setImmediate(r));
  const saved = JSON.parse(await s.getItem('holo-rituals')).state;
  expect(saved).toEqual({ lookedDay: '2026-11-07', glowDay: null });
});
