/**
 * Academy v2 widget cards (Preview v2) and Home's Coach block without
 * coach_space: the certificate card opens the path, exam and wall; the rank
 * card shows the streak; the trainer card needs a link and is asked once per
 * focus window, only with academy_v2 on.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', deepTurquoise: '#32C0B5', luxuryBlack: '#000', card: '#111', cardBorder: '#222', surface: '#121212' } }),
}));
let mockFocused = true;
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => mockFocused }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/shopping/BudgetRing', () => ({ BudgetRing: () => null }));
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ session: { access_token: 't' } }) }));
let mockV2 = true;
jest.mock('@/academy/v2', () => ({ useAcademyV2: () => mockV2 }));
let mockThread: unknown = null;
const mockFetchThread = jest.fn(async () => mockThread);
jest.mock('@/services/trainerApi', () => ({ fetchTrainerThread: () => mockFetchThread() }));
let mockCoachSpace = false;
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => (k === 'coach_space' ? mockCoachSpace : false) }));

import { PATH } from '@/academy/path';
import { certificateWidget, rankWidget, type CertificateWidget } from '@/academy/homeWidgets';
import type { AcademyState } from '@/academy/lesson';
import { CertificateWidgetCard, RankWidgetCard, TrainerWidgetCard, useTrainerWidget } from '../AcademyHomeWidgets';

const u2 = PATH.units.find((u) => u.id === 'u2')!.nodes.filter((n) => n.kind !== 'test').map((n) => n.id);
const state = (day: number, done: string[], certs: { subject: string; level: string }[] = []) =>
  ({ xp: 930, today: { current_day: day }, completions: done.map((node_id) => ({ node_id })), v2: { certificates: certs, exams: [] } }) as unknown as AcademyState;

let tree: TestRenderer.ReactTestRenderer;
const mount = async (node: React.ReactElement) => {
  await act(async () => {
    tree = TestRenderer.create(node);
  });
};
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const press = async (id: string) => {
  await act(async () => tree.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
};

const opened = jest.fn();
const Trainer = () => {
  const w = useTrainerWidget();
  return w ? <TrainerWidgetCard w={w} onOpen={opened} /> : null;
};

let clock = 1_000_000;
beforeEach(() => {
  jest.clearAllMocks();
  clock += 10 * 60 * 1000;
  jest.spyOn(Date, 'now').mockReturnValue(clock);
  mockV2 = true;
  mockCoachSpace = false;
  mockFocused = true;
  mockThread = null;
});
afterEach(() => jest.restoreAllMocks());

it('certificate progress, exam and earned states each open on press', async () => {
  const onPress = jest.fn();
  await mount(<CertificateWidgetCard w={certificateWidget(state(9, [u2[0]])) as CertificateWidget} onPress={onPress} />);
  expect(has('home-academy-cert-progress')).toBe(true);
  await press('home-academy-cert-progress');
  await mount(<CertificateWidgetCard w={certificateWidget(state(14, u2)) as CertificateWidget} onPress={onPress} />);
  await press('home-academy-cert-exam');
  await mount(<CertificateWidgetCard w={certificateWidget(state(14, u2, [{ subject: 'cooking', level: 'foundations' }])) as CertificateWidget} onPress={onPress} />);
  await press('home-academy-cert-earned');
  expect(onPress).toHaveBeenCalledTimes(3);
});

it('the rank card shows the streak only when there is one', async () => {
  const onPress = jest.fn();
  await mount(<RankWidgetCard w={rankWidget(930, 12)} onPress={onPress} />);
  expect(has('home-academy-rank-streak')).toBe(true);
  await press('home-academy-rank');
  expect(onPress).toHaveBeenCalledTimes(1);
  await mount(<RankWidgetCard w={rankWidget(930, null)} onPress={onPress} />);
  expect(has('home-academy-rank-streak')).toBe(false);
});

it('a connected trainer shows the newest line as a one-line quote and a small Open pill to the thread', async () => {
  mockThread = { link: { trainerName: 'Anna' }, unreadCount: 1, messages: [{ sender: 'trainer', kind: 'card', body: { title: 'A new meal plan' }, clientAction: null }] };
  await mount(<Trainer />);
  const line = tree.root.findAll((n) => n.props.testID === 'home-academy-trainer-line' && typeof n.props.children === 'string')[0];
  expect(line.props.children).toBe('A new meal plan');
  expect(line.props.numberOfLines).toBe(1);
  expect(has('home-academy-trainer-action')).toBe(false);
  const open = tree.root.findAll((n) => n.props.testID === 'home-academy-trainer-open' && typeof n.type !== 'string')[0];
  expect(Object.assign({}, ...[open.props.style].flat())).toMatchObject({ height: 34, paddingHorizontal: 14, borderWidth: 1 });
  await press('home-academy-trainer-open');
  expect(opened).toHaveBeenCalledTimes(1);
});

it('says there are no new messages when the thread has none', async () => {
  mockThread = { link: { trainerName: 'Anna' }, unreadCount: 0, messages: [] };
  await mount(<Trainer />);
  expect(tree.root.findAll((n) => n.props.testID === 'home-academy-trainer-empty' && typeof n.props.children === 'string')[0].props.children).toBe('home.coach.empty');
  expect(has('home-academy-trainer-line')).toBe(false);
});

it('no trainer card without a link', async () => {
  mockThread = { link: null, unreadCount: 0, messages: [] };
  await mount(<Trainer />);
  expect(mockFetchThread).toHaveBeenCalledTimes(1);
  expect(tree.toJSON()).toBeNull();
});

it('nothing is fetched with academy_v2 off, with coach_space on (Coach space owns the block), or without focus', async () => {
  mockV2 = false;
  await mount(<Trainer />);
  mockV2 = true;
  mockCoachSpace = true;
  await mount(<Trainer />);
  mockCoachSpace = false;
  mockFocused = false;
  await mount(<Trainer />);
  expect(mockFetchThread).not.toHaveBeenCalled();
  expect(tree.toJSON()).toBeNull();
});
