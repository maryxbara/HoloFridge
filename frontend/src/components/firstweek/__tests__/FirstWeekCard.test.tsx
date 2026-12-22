import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockHide = jest.fn();
let mockState = { createdAt: '' as string | null, ready: true, seen: [] as string[], day: 3 as number | null };

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#999', card: '#111', cardBorder: '#222', critical: '#f00', background: '#000' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/firstweek/progress', () => ({
  useFirstWeek: () => mockState,
  useFirstWeekRefresh: () => null,
  hideFirstWeekCard: () => mockHide(),
}));
let mockAccess: { academy: boolean; gift: boolean } | null = null;
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: (sel: (s: unknown) => unknown) => sel({ access: mockAccess }) }));

import { FirstWeekCard } from '../FirstWeekCard';

const mounted: TestRenderer.ReactTestRenderer[] = [];
function mount(): TestRenderer.ReactTestRenderer {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<FirstWeekCard />);
  });
  mounted.push(r);
  return r;
}
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAll((n) => n.type === 'Text' && typeof n.props.children === 'string').map((n) => n.props.children as string);
const byTestId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function');

beforeEach(() => {
  mockNavigate.mockClear();
  mockHide.mockClear();
  mockAccess = null;
  mockState = { createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), ready: true, seen: ['firstweek.day1', 'firstweek.day2'], day: 3 };
});
afterEach(() => act(() => mounted.splice(0).forEach((r) => r.unmount())));

describe('FirstWeekCard', () => {
  it('says the day and the next step, and opens the First week page', () => {
    const r = mount();
    expect(texts(r)).toEqual(['firstweek.title:{"day":3,"total":7}', 'firstweek.card.next:{"task":"firstweek.days.rescue.title"}']);
    act(() => byTestId(r, 'home-first-week')[0].props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('FirstWeek');
  });

  it('hides for good when the user closes it', () => {
    const r = mount();
    act(() => byTestId(r, 'home-first-week-hide')[0].props.onPress());
    expect(mockHide).toHaveBeenCalled();
  });

  it('stays away before progress loads, after the first week, and once hidden', () => {
    mockState = { ...mockState, ready: false };
    expect(mount().toJSON()).toBeNull();
    mockState = { ...mockState, ready: true, createdAt: new Date(Date.now() - 8 * 86_400_000).toISOString() };
    expect(mount().toJSON()).toBeNull();
    mockState = { ...mockState, createdAt: new Date().toISOString(), seen: ['firstweek.dismissed'] };
    expect(mount().toJSON()).toBeNull();
  });

  it('retires while the Academy is open, and stays as it was while it is closed', () => {
    mockAccess = { academy: true, gift: false };
    expect(mount().toJSON()).toBeNull();
    mockAccess = { academy: false, gift: false };
    expect(texts(mount())).toEqual(['firstweek.title:{"day":3,"total":7}', 'firstweek.card.next:{"task":"firstweek.days.rescue.title"}']);
  });
});
