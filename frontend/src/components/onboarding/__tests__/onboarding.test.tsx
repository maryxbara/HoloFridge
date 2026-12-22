/**
 * First-run flow (docs/mockups/introduction): the intro slides' progress and
 * Skip, the setup steps' gating and answers, the ready screen's summary chips
 * and fill actions, the privacy checkbox gate and the language wheel.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock('react-i18next', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    useTranslation: () => ({
      t: (key: string, opts?: Record<string, unknown>) =>
        opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key,
      i18n: { language: 'en' },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement(Text, null, i18nKey),
  };
});
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', divider: '#333' },
    shadows: { level1: {} },
  }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
jest.mock('@/components/ui/HoloEmoji', () => {
  const { View } = require('react-native');
  return { HoloEmoji: () => <View /> };
});
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return { HoloHologram: () => <View testID="holo-hologram" /> };
});
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
const mockSetItem = jest.fn(async (_key: string, _value: string) => {});
const mockRemoveItem = jest.fn(async (_key: string) => {});
jest.mock('@/utils/storage', () => ({
  getStorage: () => ({ setItem: mockSetItem, getItem: async () => null, removeItem: mockRemoveItem }),
  zustandStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
const mockUpdateSettings = jest.fn();
jest.mock('@/store/useUserStore', () => ({
  useUserStore: { getState: () => ({ updateSettings: mockUpdateSettings }) },
}));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: null, session: null }) } }));
jest.mock('@/services/consentApi', () => ({ AI_CONSENT_VERSION: '2026-10' }));
const mockSetLanguage = jest.fn();
jest.mock('@/store/useLanguageStore', () => ({
  useLanguageStore: () => ({ language: 'en', setLanguage: mockSetLanguage }),
}));

import { OnboardingScreen } from '@/screens/onboarding/OnboardingScreen';
import { PrivacyConsentScreen } from '@/screens/auth/PrivacyConsentScreen';
import { LanguageSelectionScreen, WHEEL_LANGUAGES, indexForOffset, ITEM_HEIGHT } from '@/screens/auth/LanguageSelectionScreen';
import { useOnboardingStore } from '@/onboarding/useOnboardingStore';
import { STORAGE_KEYS } from '@/config/constants';

function find(r: TestRenderer.ReactTestRenderer, testID: string) {
  return r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
}
function press(r: TestRenderer.ReactTestRenderer, testID: string) {
  const node = find(r, testID);
  if (!node) throw new Error(`no pressable ${testID}`);
  act(() => node.props.onPress());
}
function has(r: TestRenderer.ReactTestRenderer, testID: string) {
  return r.root.findAll((n) => n.props.testID === testID).length > 0;
}
function text(r: TestRenderer.ReactTestRenderer, testID: string): string {
  const { Text } = require('react-native');
  const root = r.root.findAll((n) => n.props.testID === testID)[0];
  if (!root) throw new Error(`no node ${testID}`);
  const texts = root.type === Text ? [root] : root.findAllByType(Text);
  return texts.map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? ''))).join(' | ');
}
// Host nodes only: a composite and its host View share the testID.
const count = (r: TestRenderer.ReactTestRenderer, testID: string) =>
  r.root.findAll((n) => n.props.testID === testID && typeof n.type === 'string').length;

let renderer: TestRenderer.ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  jest.clearAllMocks();
  useOnboardingStore.setState({ household: null, diet: null, avoid: [], goals: [], completedAt: null, syncedAt: null, pendingFillAction: null, pendingPlan: null, kitchen: [] });
});

describe('OnboardingScreen — intro', () => {
  it('walks three slides with a 1–3 bar and Skip, then lands on setup', () => {
    act(() => { renderer = TestRenderer.create(<OnboardingScreen />); });
    const r = renderer!;
    expect(has(r, 'onb-step-meet')).toBe(true);
    expect(count(r, 'onb-segment-on')).toBe(1);
    expect(text(r, 'onb-title')).toBe('onboarding.intro.meet.title');
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-kitchen')).toBe(true);
    expect(count(r, 'onb-segment-on')).toBe(2);
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-does')).toBe(true);
    expect(count(r, 'onb-segment-on')).toBe(3);
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-household')).toBe(true);
    // Setup has its own bar: step 1 of 3, back chevron, no Skip.
    expect(count(r, 'onb-segment-on')).toBe(1);
    expect(has(r, 'onb-back')).toBe(true);
    expect(has(r, 'onb-skip')).toBe(false);
  });

  it('Skip jumps to setup, not past it', () => {
    act(() => { renderer = TestRenderer.create(<OnboardingScreen />); });
    press(renderer!, 'onb-skip');
    expect(has(renderer!, 'onb-step-household')).toBe(true);
    expect(mockSetItem).not.toHaveBeenCalled();
  });
});

describe('OnboardingScreen — setup', () => {
  const toSetup = () => {
    act(() => { renderer = TestRenderer.create(<OnboardingScreen />); });
    press(renderer!, 'onb-skip');
    return renderer!;
  };

  it('household and diet gate Continue; goals do not', () => {
    const r = toSetup();
    expect(find(r, 'onb-continue').props.disabled).toBe(true);
    press(r, 'onb-household-two');
    expect(find(r, 'onb-continue').props.disabled).toBe(false);
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-diet')).toBe(true);
    expect(text(r, 'onb-step-kicker')).toBe('ONBOARDING.SETUP.STEP:{"CURRENT":2,"TOTAL":4}');
    expect(find(r, 'onb-continue').props.disabled).toBe(true);
    press(r, 'onb-diet-vegetarian');
    expect(find(r, 'onb-continue').props.disabled).toBe(false);
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-goals')).toBe(true);
    expect(find(r, 'onb-continue').props.disabled).toBe(false);
  });

  it('"What\'s in your kitchen?" comes after goals: taps are kept for after sign-in, and it can be skipped', () => {
    const r = toSetup();
    press(r, 'onb-household-one');
    press(r, 'onb-continue');
    press(r, 'onb-diet-everything');
    press(r, 'onb-continue');
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-kitchen')).toBe(true);
    expect(text(r, 'onb-step-kicker')).toBe('ONBOARDING.SETUP.STEP:{"CURRENT":4,"TOTAL":4}');
    expect(find(r, 'onb-continue').props.disabled).toBe(false);
    press(r, 'onb-kitchen-eggs');
    press(r, 'onb-kitchen-milk');
    press(r, 'onb-kitchen-eggs');
    expect(useOnboardingStore.getState().kitchen).toEqual(['milk']);
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-ready')).toBe(true);
  });

  it('the Holo note appears once something is avoided, and back walks the steps', () => {
    const r = toSetup();
    press(r, 'onb-household-one');
    press(r, 'onb-continue');
    expect(has(r, 'onb-avoid-note')).toBe(false);
    press(r, 'onb-avoid-dairy');
    expect(has(r, 'onb-avoid-note')).toBe(true);
    press(r, 'onb-avoid-dairy');
    expect(has(r, 'onb-avoid-note')).toBe(false);
    press(r, 'onb-back');
    expect(has(r, 'onb-step-household')).toBe(true);
    // From the first setup step the chevron returns to the last intro slide.
    press(r, 'onb-back');
    expect(has(r, 'onb-step-does')).toBe(true);
  });

  it('ready screen shows the summary chips in mockup order and Open Holo finishes the flow', async () => {
    const r = toSetup();
    press(r, 'onb-household-two');
    press(r, 'onb-continue');
    press(r, 'onb-diet-vegetarian');
    press(r, 'onb-avoid-dairy');
    press(r, 'onb-continue');
    press(r, 'onb-goal-waste_less');
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-kitchen')).toBe(true);
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-ready')).toBe(true);
    expect(has(r, 'onb-continue')).toBe(false);
    expect(text(r, 'onb-summary')).toBe(
      'onboarding.setup.household.two.title | onboarding.setup.diet.options.vegetarian | onboarding.setup.diet.avoidNo.dairy | onboarding.setup.goals.options.waste_less',
    );
    expect(text(r, 'onb-ready-line')).toBe('onboarding.setup.ready.addLater');
    await act(async () => { find(r, 'onb-open').props.onPress(); });
    expect(useOnboardingStore.getState().pendingFillAction).toBeNull();
    expect(useOnboardingStore.getState().completedAt).not.toBeNull();
    expect(mockUpdateSettings).toHaveBeenCalledWith({ defaultServings: 2, dietType: 'vegetarian', allergies: ['dairy'] });
    expect(mockSetItem).toHaveBeenCalledWith(STORAGE_KEYS.ONBOARDING_COMPLETE, 'true');
    expect(mockNavigate).toHaveBeenCalledWith('Login');
  });

  it('the kitchen was filled a step earlier: no scan rows on the ready page, one line and Open Holo', () => {
    const r = toSetup();
    press(r, 'onb-household-one');
    press(r, 'onb-continue');
    press(r, 'onb-diet-everything');
    press(r, 'onb-continue');
    press(r, 'onb-continue');
    expect(has(r, 'onb-step-kitchen')).toBe(true);
    const chip = r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('onb-kitchen-') && typeof n.props.onPress === 'function')[0];
    act(() => { chip.props.onPress(); });
    press(r, 'onb-continue');
    expect(r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('onb-fill-')).length).toBe(0);
    expect(text(r, 'onb-ready-line')).toBe('onboarding.setup.ready.known');
    expect(has(r, 'onb-open')).toBe(true);
  });
});

describe('PrivacyConsentScreen', () => {
  it('first section open, the rest fold out, and the button waits for the checkbox', async () => {
    act(() => { renderer = TestRenderer.create(<PrivacyConsentScreen />); });
    const r = renderer!;
    expect(has(r, 'privacy-body-stores')).toBe(true);
    expect(has(r, 'privacy-body-ai')).toBe(false);
    press(r, 'privacy-section-ai');
    expect(has(r, 'privacy-body-ai')).toBe(true);
    expect(has(r, 'privacy-body-stores')).toBe(false);
    expect(find(r, 'privacy-continue').props.disabled).toBe(true);
    await act(async () => { find(r, 'privacy-continue').props.onPress(); });
    expect(mockSetItem).not.toHaveBeenCalled();
    press(r, 'privacy-agree-toggle');
    expect(find(r, 'privacy-continue').props.disabled).toBe(false);
    await act(async () => { find(r, 'privacy-continue').props.onPress(); });
    expect(mockSetItem).toHaveBeenCalledWith(STORAGE_KEYS.PRIVACY_CONSENT, 'true');
    expect(mockNavigate).toHaveBeenCalledWith('Onboarding');
  });

  it('shows the Holo AI block; "Agree and continue" keeps a yes to AI, "Continue without AI" keeps none', async () => {
    act(() => { renderer = TestRenderer.create(<PrivacyConsentScreen />); });
    const r = renderer!;
    expect(text(r, 'privacy-ai-block')).toBe(
      'PRIVACY.AIBLOCK.KICKER | aiConsent.point1 | aiConsent.point2 | aiConsent.point3 | consent.processors_line',
    );
    expect(find(r, 'privacy-continue-without-ai').props.disabled).toBe(true);
    await act(async () => { find(r, 'privacy-continue-without-ai').props.onPress(); });
    expect(mockSetItem).not.toHaveBeenCalled();
    press(r, 'privacy-agree-toggle');

    await act(async () => { find(r, 'privacy-continue').props.onPress(); });
    expect(mockSetItem).toHaveBeenCalledWith(STORAGE_KEYS.PRIVACY_CONSENT, 'true');
    const kept = mockSetItem.mock.calls.find(([key]) => key === STORAGE_KEYS.PENDING_AI_CONSENT);
    expect(JSON.parse(kept![1])).toEqual({ accepted: true, at: expect.any(String), version: '2026-10' });

    mockSetItem.mockClear();
    mockNavigate.mockClear();
    await act(async () => { find(r, 'privacy-continue-without-ai').props.onPress(); });
    expect(mockSetItem).toHaveBeenCalledWith(STORAGE_KEYS.PRIVACY_CONSENT, 'true');
    expect(mockSetItem).not.toHaveBeenCalledWith(STORAGE_KEYS.PENDING_AI_CONSENT, expect.anything());
    expect(mockRemoveItem).toHaveBeenCalledWith(STORAGE_KEYS.PENDING_AI_CONSENT);
    expect(mockNavigate).toHaveBeenCalledWith('Onboarding');
  });
});

describe('LanguageSelectionScreen', () => {
  it('lists every supported language once and maps offsets to rows', () => {
    // English is three rows (26 Nov 2026): British, American, Australian.
    expect(new Set(WHEEL_LANGUAGES).size).toBe(17);
    expect(WHEEL_LANGUAGES.slice(0, 7)).toEqual(['lt', 'ua', 'en-GB', 'en-US', 'en-AU', 'pl', 'de']);
    expect(indexForOffset(0, 15)).toBe(0);
    expect(indexForOffset(ITEM_HEIGHT * 2.4, 15)).toBe(2);
    expect(indexForOffset(ITEM_HEIGHT * 99, 15)).toBe(14);
  });

  it('tapping a row applies that language; Continue moves to privacy', () => {
    act(() => { renderer = TestRenderer.create(<LanguageSelectionScreen />); });
    const r = renderer!;
    expect(text(r, 'lang-hint')).toBe('languageSelection.hint:{"count":15}');
    press(r, 'lang-row-pl');
    expect(mockSetLanguage).toHaveBeenCalledWith('pl');
    press(r, 'lang-continue');
    expect(mockNavigate).toHaveBeenCalledWith('PrivacyConsent');
  });
});
