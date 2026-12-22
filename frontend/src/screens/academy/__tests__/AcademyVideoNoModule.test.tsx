/**
 * Milestone video (14) in a binary without the expo-video native module:
 * the poster or Holo shows, there are no controls, and Keep going still
 * completes the node.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({ isReady: () => false }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en', exists: () => false } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', warning: '#F5C156', card: '#111', cardBorder: '#222', divider: '#333' } }),
}));
let mockReduceMotion = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: (p: { testID?: string; onError?: () => void }) => <View testID={p.testID ?? 'image'} onError={p.onError} /> };
});
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
jest.mock('@/config/sentry', () => ({ captureException: jest.fn() }));

jest.mock('expo-video', () => {
  throw new Error("Cannot find native module 'ExpoVideo'");
});
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';

import { useAcademyStore } from '@/academy/useAcademyStore';
import { AcademyVideoScreen } from '../AcademyVideoScreen';

it('shows the poster with no player or controls, and never crashes', async () => {
  const complete = jest.fn(async () => null);
  useAcademyStore.setState({ state: { completions: [] } as any, pending: [], complete } as any);
  mockParams = { nodeId: 'u1.d7.video' };
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<AcademyVideoScreen />);
  });
  const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
  expect(has('video-view')).toBe(false);
  expect(has('academy-video-play')).toBe(false);
  expect(has('academy-video-gift')).toBe(false);
  expect(has('academy-video-poster')).toBe(true);
  await act(async () => tree.root.findAll((n) => n.props.testID === 'button-academy.video.keep_going')[0].props.onPress());
  expect(complete).toHaveBeenCalledWith({ id: 'u1.d7.video', day: 7, kind: 'video' }, expect.any(String), undefined, undefined);
});
