/**
 * The AI consent sheet (AIConsentScreen), opened when someone who chose
 * "Continue without AI" taps an AI feature: "Not now" opens the fridge tap
 * grid, never Pricing; in the first run it still leads to the grid in front of
 * the plan page; from Privacy & data it only closes. "Allow" returns the user
 * to what they were doing.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() };
let mockParams: Record<string, unknown> | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  CommonActions: { reset: (state: unknown) => ({ type: 'RESET', payload: state }) },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/utils/storage', () => ({
  zustandStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', mintTeal: '#40E0D0' } }),
}));
jest.mock('@/store/useHoloStore', () => ({ useHoloStore: () => ({ animationState: 'idle' }) }));
jest.mock('@/hooks/useScrollArrows', () => ({
  useScrollArrows: () => ({ scrollRef: { current: null }, scrollProps: {}, arrowProps: {} }),
}));
jest.mock('@/components/ui/ScrollArrows', () => ({ ScrollArrows: () => null }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <TouchableOpacity testID={title} onPress={onPress}><Text>{title}</Text></TouchableOpacity>
    ),
  };
});
const mockSetAiConsent = jest.fn(async (_accepted: boolean) => true);
jest.mock('@/services/aiConsentGate', () => ({ setAiConsent: (accepted: boolean) => mockSetAiConsent(accepted) }));
jest.mock('@/services/consentApi', () => ({ AI_CONSENT_VERSION: '2026-10' }));

import { AIConsentScreen } from '../AIConsentScreen';
import { useOnboardingStore } from '@/onboarding/useOnboardingStore';

async function tap(label: 'aiConsent.allow' | 'aiConsent.notNow') {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<AIConsentScreen />); });
  const button = r.root.findAll((n) => n.props.testID === label && typeof n.props.onPress === 'function')[0];
  await act(async () => { await button.props.onPress(); });
}

const pricingOpened = () =>
  [...mockNav.navigate.mock.calls, ...mockNav.replace.mock.calls].some(([route]) => route === 'Pricing');

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = undefined;
  useOnboardingStore.setState({ wowStage: null });
});

describe('the AI consent sheet', () => {
  it('"Not now" after an AI feature tap opens the fridge tap grid, never Pricing', async () => {
    await tap('aiConsent.notNow');

    expect(mockSetAiConsent).toHaveBeenCalledWith(false);
    expect(mockNav.replace).toHaveBeenCalledWith('QuickFridge');
    expect(mockNav.goBack).not.toHaveBeenCalled();
    expect(pricingOpened()).toBe(false);
    expect(useOnboardingStore.getState().wowStage).toBeNull();
  });

  it('"Not now" in the first run still opens the tap grid, not Pricing', async () => {
    mockParams = { then: 'wow' };
    useOnboardingStore.getState().setWow('consent', true);

    await tap('aiConsent.notNow');

    expect(mockNav.replace).toHaveBeenCalledWith('QuickFridge', { then: 'post_wow' });
    expect(pricingOpened()).toBe(false);
  });

  it('"Not now" from Privacy & data only closes the sheet', async () => {
    mockParams = { then: 'back' };

    await tap('aiConsent.notNow');

    expect(mockSetAiConsent).toHaveBeenCalledWith(false);
    expect(mockNav.goBack).toHaveBeenCalled();
    expect(mockNav.replace).not.toHaveBeenCalled();
  });

  it('"Allow" records the yes and returns to the feature', async () => {
    await tap('aiConsent.allow');

    expect(mockSetAiConsent).toHaveBeenCalledWith(true);
    expect(mockNav.goBack).toHaveBeenCalled();
    expect(mockNav.replace).not.toHaveBeenCalled();
  });
});
