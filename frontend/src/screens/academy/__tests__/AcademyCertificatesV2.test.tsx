/**
 * Exam result, certificate and wall (Academy v2, board 1, screens 02–04):
 * passed and not yet, the certificate with the profile name (left out
 * without one), its share picture deleted after the sheet, and the wall of
 * 20 (V3: Easy, Middle, Hard, Pro) with what is earned lit.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length && !('defaultValue' in o) ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333' } }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
const mockAcademy: { state: unknown } = { state: null };
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: (sel: (s: unknown) => unknown) => sel(mockAcademy) }));
const mockUser: { profile: { fullName: string } | null } = { profile: null };
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: unknown) => unknown) => sel(mockUser) }));
const mockAuth: { user: { email?: string } | null } = { user: null };
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel(mockAuth) }));
jest.mock('@/academy/api', () => ({ fetchCertificates: jest.fn(async () => ({ ok: true, data: { certificates: [] } })) }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///tmp/holo-academy-certificate.png') }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(async () => undefined) }));

import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { captureRef } from 'react-native-view-shot';
import { fetchCertificates } from '@/academy/api';
import { intlLocale } from '@/i18n/intlLocale';
import { AcademyExamResultScreen } from '../AcademyExamResultScreen';
import { AcademyCertificateScreen, certificateName } from '../AcademyCertificateScreen';
import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';
import { AcademyWallScreen } from '../AcademyWallScreen';

const CERT = { subject: 'fridge', level: 'foundations', score: 9, issued_at: '2026-11-14T10:00:00Z', number: 'HA-FR-F-000123' };

let tree: TestRenderer.ReactTestRenderer;
const render = async (el: React.ReactElement, params: Record<string, unknown> = {}) => {
  mockParams = params;
  await act(async () => {
    tree = TestRenderer.create(el);
  });
};
const all = (id: string) => tree.root.findAll((n) => n.props.testID === id);
const has = (id: string) => all(id).length > 0;
const textOf = (id: string) => all(id).find((n) => typeof n.props.children === 'string')?.props.children;
const texts = () => tree.root.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = async (id: string) => {
  await act(async () => {
    await all(id).find((n) => n.props.onPress)!.props.onPress();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAcademy.state = null;
  mockUser.profile = null;
  mockAuth.user = null;
});

describe('exam result', () => {
  it('passed: proud Holo, the score, the XP once, and the certificate', async () => {
    await render(<AcademyExamResultScreen />, { nodeId: 'u1.test', xp: 30, correct: 9, total: 10, pass: 8, passed: true, certificate: CERT });
    expect(texts()).toContain('academy.exam.eyebrow_passed');
    expect(textOf('academy-exam-result-title')).toBe('academy.exam.title_passed{"score":9}');
    expect(texts()).toContain('academy.exam.earned');
    expect(textOf('academy-exam-result-xp')).toBe('academy.answer.xp{"n":30}');
    expect(has('academy-pose-holo-proud')).toBe(true);
    await press('button-academy.exam.see_certificate');
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyCertificate', { subject: 'fridge', level: 'foundations', certificate: CERT });
  });

  it('not yet: 8 passes, tomorrow has new questions, Holo encouraging, and no XP on a later try', async () => {
    await render(<AcademyExamResultScreen />, { nodeId: 'u1.test', xp: 0, correct: 6, total: 10, pass: 8, passed: false });
    expect(texts()).toEqual(expect.arrayContaining(['academy.exam.eyebrow_failed', 'academy.exam.title_failed{"score":6}', 'academy.exam.sub_failed', 'academy.exam.holo_failed']));
    expect(has('academy-exam-result-xp')).toBe(false);
    expect(all('academy-pose-holo-encouraging').length).toBeGreaterThanOrEqual(2);
    expect(has('academy-holo-coach')).toBe(true);
    expect(has('button-academy.exam.see_certificate')).toBe(false);
    await press('button-academy.lesson.continue');
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('a pass seen again finds its certificate in the state', async () => {
    mockAcademy.state = { v2: { certificates: [CERT], exams: [] } };
    await render(<AcademyExamResultScreen />, { nodeId: 'u1.test', xp: 0, correct: 9, total: 10, pass: 8, passed: true });
    expect(has('button-academy.exam.see_certificate')).toBe(true);
  });
});

describe('certificate', () => {
  it('the title, profile name, score, date and number, with no request when it was handed over', async () => {
    mockUser.profile = { fullName: 'Mariia Baranauskas' };
    mockAuth.user = { email: 'mariia@example.com' };
    await render(<AcademyCertificateScreen />, { subject: 'fridge', level: 'foundations', certificate: CERT });
    expect(textOf('academy-certificate-title')).toBe('academy.cert.title.fridge_foundations');
    expect(texts()).toEqual(expect.arrayContaining(['academy.cert.eyebrow', 'academy.cert.awarded_to', 'academy.cert.holo']));
    expect(texts()).not.toContain('academy.cert.level.foundations');
    expect(texts()).not.toContain('academy.subject.fridge_title');
    expect(textOf('academy-certificate-name')).toBe('Mariia Baranauskas');
    expect(textOf('academy-certificate-meta')).toBe(`academy.cert.meta{"score":9,"date":"${new Intl.DateTimeFormat(intlLocale('en'), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(CERT.issued_at))}"}`);
    expect(textOf('academy-certificate-number')).toBe('academy.cert.number{"number":"HA-FR-F-000123"}');
    expect(fetchCertificates).not.toHaveBeenCalled();
  });

  it('reads "Fridge Foundations" and «Холодильник. Основи»', () => {
    expect(en.academy.cert.title.fridge_foundations).toBe('Fridge Foundations');
    expect(ua.academy.cert.title.fridge_foundations).toBe('Холодильник. Основи');
  });

  it.each([[null], [{ fullName: '' }], [{ fullName: 'User' }], [{ fullName: 'mariia.b' }], [{ fullName: 'Mariia.B' }], [{ fullName: 'mariia.b@example.com' }]])(
    'leaves "Awarded to" out without a real profile name, so the share picture has none either (%j)',
    async (profile) => {
      mockUser.profile = profile;
      mockAuth.user = { email: 'mariia.b@example.com' };
      await render(<AcademyCertificateScreen />, { subject: 'fridge', level: 'foundations', certificate: CERT });
      expect(has('academy-certificate-awarded')).toBe(false);
      expect(has('academy-certificate-name')).toBe(false);
      expect(texts()).not.toContain('academy.cert.awarded_to');
      expect(texts().some((x) => /mariia\.b/i.test(x))).toBe(false);
      await press('button-academy.cert.share');
      expect(captureRef).toHaveBeenCalledTimes(1);
    },
  );

  it('an email prefix never counts as a name', () => {
    expect(certificateName('mariia.b', 'mariia.b@example.com')).toBeNull();
    expect(certificateName(' MARIIA.B ', 'mariia.b@example.com')).toBeNull();
    expect(certificateName('someone@example.com', null)).toBeNull();
    expect(certificateName('User', null)).toBeNull();
    expect(certificateName('Mariia Baranauskas', 'mariia.b@example.com')).toBe('Mariia Baranauskas');
  });

  it('Share sends a picture of the card to the share sheet and deletes the file after', async () => {
    await render(<AcademyCertificateScreen />, { subject: 'fridge', level: 'foundations', certificate: CERT });
    await press('button-academy.cert.share');
    expect(captureRef).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ format: 'png', result: 'tmpfile' }));
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///tmp/holo-academy-certificate.png', expect.objectContaining({ mimeType: 'image/png', dialogTitle: 'academy.cert.share_title' }));
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///tmp/holo-academy-certificate.png', { idempotent: true });
  });

  it('opened without one, it reads the certificates once, and the wall is one tap away', async () => {
    (fetchCertificates as jest.Mock).mockResolvedValueOnce({ ok: true, data: { certificates: [CERT] } });
    await render(<AcademyCertificateScreen />, { subject: 'fridge', level: 'foundations' });
    expect(fetchCertificates).toHaveBeenCalledTimes(1);
    expect(textOf('academy-certificate-number')).toBe('academy.cert.number{"number":"HA-FR-F-000123"}');
    await press('button-academy.cert.open_wall');
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyWall');
  });
});

describe('wall', () => {
  it('20 places: one earned and lit, 19 locked, the count, and the diploma', async () => {
    mockAcademy.state = { v2: { certificates: [CERT], exams: [] } };
    (fetchCertificates as jest.Mock).mockResolvedValueOnce({ ok: true, data: { certificates: [CERT] } });
    await render(<AcademyWallScreen />);
    const earned = tree.root.findAll((n) => typeof n.type === 'string' && typeof n.props.testID === 'string' && n.props.testID.endsWith('-earned'));
    const locked = tree.root.findAll((n) => typeof n.type === 'string' && typeof n.props.testID === 'string' && n.props.testID.endsWith('-locked'));
    expect(earned).toHaveLength(1);
    expect(locked).toHaveLength(19);
    expect(earned[0].props.accessibilityLabel).toBe('academy.wall.earned{"subject":"academy.subject.fridge","level":"academy.v3.level.easy"}');
    expect(textOf('academy-wall-count')).toBe('academy.v3.wall.count{"n":1,"total":20}');
    expect(texts()).toEqual(expect.arrayContaining(['academy.wall.title', 'academy.wall.diploma_eyebrow', 'academy.v3.wall.diploma{"total":20}']));
    expect(tree.root.findAll((n) => n.props.testID === 'academy-wall-movement-pro-locked').length).toBeGreaterThan(0);
    await press('academy-wall-fridge-foundations-earned');
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyCertificate', { subject: 'fridge', level: 'foundations', certificate: CERT });
  });

  it('with none yet, all 20 are locked and it says 0 of 20', async () => {
    await render(<AcademyWallScreen />);
    const locked = tree.root.findAll((n) => typeof n.type === 'string' && typeof n.props.testID === 'string' && n.props.testID.endsWith('-locked'));
    expect(locked).toHaveLength(20);
    expect(textOf('academy-wall-count')).toBe('academy.v3.wall.count{"n":0,"total":20}');
  });
});
