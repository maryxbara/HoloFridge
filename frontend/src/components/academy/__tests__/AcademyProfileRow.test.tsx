import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${JSON.stringify(p)}` : k) }),
}));
let mockAcademy: any = { access: null, state: null };
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: (sel: (s: any) => unknown) => sel(mockAcademy) }));
let mockV2 = false;
jest.mock('@/academy/v2', () => ({ useAcademyV2: () => mockV2 }));
let mockPreview = false;
jest.mock('@/academy/preview', () => ({ useAcademyV2Preview: () => mockPreview }));
jest.mock('@/achievements/useAchievementsV2', () => ({ useAchievementsV2: (sel: (s: any) => unknown) => sel({ data: { summary: { totalXp: 0 } } }) }));
jest.mock('@/components/profile/ProfileGroup', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    GroupRow: ({ label, value, onPress, testID }: any) => (
      <TouchableOpacity testID={testID} onPress={onPress}>
        <Text>{label}</Text>
        <Text testID={`${testID}-value`}>{value}</Text>
      </TouchableOpacity>
    ),
  };
});

import { AcademyProfileRow } from '../AcademyProfileRow';
import { levelProgress } from '@/achievements/catalog';

const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

beforeEach(() => {
  mockNavigate.mockClear();
  mockV2 = false;
  mockPreview = false;
});

describe('AcademyProfileRow', () => {
  it('renders nothing while Academy access is off', () => {
    mockAcademy = { access: { academy: false }, state: null };
    expect(render(<AcademyProfileRow />).toJSON()).toBeNull();
    mockAcademy = { access: null, state: null };
    expect(render(<AcademyProfileRow />).toJSON()).toBeNull();
  });

  it('shows the rank and Chef score and opens Skills', () => {
    mockAcademy = { access: { academy: true }, state: { completions: [] } };
    const r = render(<AcademyProfileRow />);
    const texts = r.root.findAll((n) => typeof n.type === 'string' && n.type === 'Text').map((n) => n.props.children);
    const rank = `achievementsV2.ranks.${levelProgress(0).rank.key}.name`;
    expect(texts).toEqual(['academy.profile.row', `academy.profile.value|${JSON.stringify({ rank, score: 0 })}`]);
    act(() => r.root.findByProps({ testID: 'profile-academy' }).props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('AcademySkills');
  });

  it('with academy_v2 on, adds "Certificates: n of 20" (the wall, V3) and opens the wall', () => {
    mockV2 = true;
    mockAcademy = { access: { academy: true, v2: true }, state: { completions: [], v2: { certificates: [{ subject: 'fridge', level: 'foundations' }], exams: [] } } };
    const r = render(<AcademyProfileRow />);
    expect(r.root.findByProps({ testID: 'profile-academy-wall-value' })).toBeTruthy();
    const texts = r.root.findAll((n) => typeof n.type === 'string' && n.type === 'Text').map((n) => n.props.children);
    expect(texts).toContain('academy.v3.profile_wall|{"n":1,"total":20}');
    act(() => r.root.findByProps({ testID: 'profile-academy-wall' }).props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('AcademyWall');
  });

  it('with academy_v2 off, the certificates row is not there', () => {
    mockAcademy = { access: { academy: true }, state: { completions: [] } };
    const r = render(<AcademyProfileRow />);
    expect(r.root.findAll((n) => n.props.testID === 'profile-academy-wall')).toHaveLength(0);
  });

  it('"Preview v2" shows only in preview mode and opens the preview list', () => {
    mockV2 = true;
    mockAcademy = { access: { academy: true, v2: true }, state: { completions: [] } };
    expect(render(<AcademyProfileRow />).root.findAll((n) => n.props.testID === 'profile-academy-preview')).toHaveLength(0);
    mockPreview = true;
    const r = render(<AcademyProfileRow />);
    act(() => r.root.findByProps({ testID: 'profile-academy-preview' }).props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('AcademyV2Preview');
  });
});
