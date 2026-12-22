/**
 * Preview v2 list: every task type (watch included), the seven art tasks,
 * one row per in-lesson state, then results and certificates.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', card: '#111', cardBorder: '#222' } }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en', exists: () => false } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => ({}) }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/academy/home/AcademyHomeWidgets', () => ({ CertificateWidgetCard: () => null, RankWidgetCard: () => null, TrainerWidgetCard: () => null }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { email: 'a@b.c' } }) }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: unknown) => unknown) => sel({ profile: { fullName: 'Alex Taylor' } }) }));
jest.mock('@/components/profile/ProfileGroup', () => {
  const { Text, TouchableOpacity, View } = require('react-native');
  return {
    GroupCard: ({ children, testID }: { children: React.ReactNode; testID?: string }) => <View testID={testID}>{children}</View>,
    GroupRow: ({ label, subtitle, onPress, testID }: { label: string; subtitle?: string; onPress?: () => void; testID?: string }) => (
      <TouchableOpacity onPress={onPress} disabled={!onPress} testID={testID}>
        <Text>{label}</Text>
        {subtitle ? <Text>{subtitle}</Text> : null}
      </TouchableOpacity>
    ),
  };
});

import { AcademyV2PreviewScreen } from '../AcademyV2PreviewScreen';

let tree: TestRenderer.ReactTestRenderer;
const row = (id: string) => tree.root.findAll((n) => n.type === (TouchableOpacity as unknown) && n.props.testID === `academy-v2-preview-${id}`)[0];
const rowsIn = (section: string) =>
  tree.root
    .findAll((n) => n.props.testID === `academy-v2-preview-section-${section}`)[0]
    .findAll((n) => n.type === (TouchableOpacity as unknown) && typeof n.props.testID === 'string' && n.props.testID.startsWith('academy-v2-preview-'))
    .map((n) => (n.props.testID as string).replace('academy-v2-preview-', ''));

beforeEach(async () => {
  mockNav.navigate.mockClear();
  await act(async () => {
    tree = TestRenderer.create(<AcademyV2PreviewScreen />);
  });
});

it('lists every task type with watch, the seven art tasks, every state, then the results', () => {
  expect(rowsIn('lessons')).toEqual(['photo', 'spot', 'match', 'build', 'mission', 'watch', 'exam', 'exam_u2', 'exam_u3']);
  expect(rowsIn('art')).toEqual(['task_pan_handle', 'task_protein_plate', 'task_fifo_shelf', 'task_plan_plate', 'task_raw_top', 'task_plate_photo', 'task_veg_plate']);
  expect(rowsIn('states')).toEqual(['state_right', 'state_wrong', 'state_spot_miss', 'state_retry', 'state_combo', 'state_surprised', 'state_lesson_offline', 'state_exam_offline']);
  expect(rowsIn('results')).toEqual(['passed', 'not_yet', 'cert_name', 'cert_no_name', 'cert_cooking', 'cert_fridge_applied', 'wall']);
});

it('each art task row opens its task, now that its pictures are bundled', async () => {
  for (const id of ['pan_handle', 'protein_plate', 'fifo_shelf', 'plan_plate', 'raw_top', 'plate_photo', 'veg_plate']) {
    const r = row(`task_${id}`);
    expect(r.findAll((n) => n.props.children === 'academy.preview.waits_art')).toHaveLength(0);
    await act(async () => r.props.onPress());
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AcademyLesson', expect.objectContaining({ preview: 'photo', previewTask: id }));
  }
});

it('the watch row and each state row open the lesson that shows it', async () => {
  await act(async () => row('watch').props.onPress());
  expect(mockNav.navigate).toHaveBeenLastCalledWith('AcademyLesson', { nodeId: 'u1.d2.sort', preview: 'watch' });
  await act(async () => row('state_wrong').props.onPress());
  expect(mockNav.navigate).toHaveBeenLastCalledWith('AcademyLesson', { nodeId: 'u2.d8.oil', preview: 'photo', previewState: 'wrong' });
  await act(async () => row('state_exam_offline').props.onPress());
  expect(mockNav.navigate).toHaveBeenLastCalledWith('AcademyLesson', { nodeId: 'u1.test', preview: 'exam', previewState: 'exam_offline' });
});
