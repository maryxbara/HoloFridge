/**
 * Profile → Privacy & data: the AI switch the privacy policy points to for
 * withdrawing consent. Turning it off records a no through the same
 * `setAiConsent` as the consent sheet; the processors row opens the sheet to
 * read, and closing it there returns to this screen.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: null, writeAsStringAsync: jest.fn() }));
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', deepTurquoise: '#32C0B5', divider: '#333' } }),
}));
jest.mock('@/hooks/useProfileV2', () => ({ useProfileV2: () => false }));
jest.mock('@/components/profile/SettingsSheet', () => {
  const React = require('react');
  return { SettingsV2Context: React.createContext(false), DangerButton: () => null, SettingsPageHeader: () => null };
});
jest.mock('../ProfileRows', () => {
  const { View, Text } = require('react-native');
  return {
    SectionCard: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    SettingRow: ({ label, info }: { label: string; info?: React.ReactNode }) => (
      <View><Text>{label}</Text>{info}</View>
    ),
  };
});
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ session: { access_token: 'tok' }, signOut: jest.fn() }),
}));
let mockAiAccepted: boolean | null = true;
jest.mock('@/store/useUserStore', () => ({
  useUserStore: (sel: (s: unknown) => unknown) => sel({ settings: { aiConsentAccepted: mockAiAccepted } }),
}));
jest.mock('@/store/useHealthConsentStore', () => ({
  useHealthConsentStore: () => ({ accepted: false, connected: false, revoke: jest.fn() }),
}));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), delete: jest.fn() } }));
jest.mock('@/services/consentApi', () => ({ AI_CONSENT_VERSION: '2026-10' }));
const mockSetAiConsent = jest.fn(async (_accepted: boolean) => true);
jest.mock('@/services/aiConsentGate', () => ({ setAiConsent: (accepted: boolean) => mockSetAiConsent(accepted) }));

import { Switch, TouchableOpacity } from 'react-native';
import { PrivacyDataScreen } from '../PrivacyDataScreen';

function render() {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<PrivacyDataScreen />); });
  return r;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAiAccepted = true;
});

describe('Privacy & data: AI consent', () => {
  it('the switch shows the yes and turning it off withdraws consent', () => {
    const r = render();
    const ai = r.root.findAllByType(Switch)[0];
    expect(ai.props.value).toBe(true);

    act(() => { ai.props.onValueChange(false); });

    expect(mockSetAiConsent).toHaveBeenCalledTimes(1);
    expect(mockSetAiConsent).toHaveBeenCalledWith(false);
  });

  it('the processors row opens the consent sheet to read, closing back to this screen', () => {
    const r = render();
    const row = r.root
      .findAllByType(TouchableOpacity)
      .find((n) => n.findAll((c) => c.props.children === 'profile.privacyData.aiProcessors').length > 0)!;

    act(() => { row.props.onPress(); });

    expect(mockNav.navigate).toHaveBeenCalledWith('AIConsent', { then: 'back' });
  });
});
