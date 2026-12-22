/**
 * The three welcome Holo messages in the free chat (backend
 * utils/welcomeAllowance.ts): a quiet card with the messages left, typed text
 * sent to the premium chat after AI consent, Premium offered after the third
 * answer through the trial offer sheet, and the deterministic chat exactly as
 * before once they are refused, spent or not there.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockRequests: string[] = [];
let mockWelcome: { tier: string; chat?: number } = { tier: 'free', chat: 3 };
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/services/api', () => ({
  apiClient: {
    get: (url: string) => {
      mockRequests.push(`GET ${url}`);
      return Promise.resolve({
        success: true,
        data: { tier: mockWelcome.tier, consent: { ai: { accepted: true } }, welcome: { scan: false, recipe: false, chat: mockWelcome.chat } },
      });
    },
    post: (url: string) => {
      mockRequests.push(`POST ${url}`);
      return Promise.reject(new Error('offline in tests'));
    },
  },
  resolveImageUrl: (u: string | null | undefined) => u ?? null,
  getCoverThumbnailImageUrl: (u: string, size: number) => `${u}?w=${size}`,
}));

const mockWelcomeSend = jest.fn();
const mockSend = jest.fn();
jest.mock('@/services/chatService', () => ({
  chatService: {
    sendWelcomeChatMessage: (...args: unknown[]) => mockWelcomeSend(...args),
    sendMessage: (...args: unknown[]) => mockSend(...args),
  },
}));

let mockConsent = true;
jest.mock('@/services/aiConsentGate', () => ({ hasAiConsent: () => Promise.resolve(mockConsent) }));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  useScrollToTop: jest.fn(),
}));
jest.mock('react-i18next', () => {
  const i18next = require('i18next');
  const instance = i18next.createInstance();
  instance.init({ lng: 'en', resources: { en: { translation: require('@/i18n/locales/en.json') } }, interpolation: { escapeValue: false }, initImmediate: false });
  const t = instance.t.bind(instance);
  return { useTranslation: () => ({ t, i18n: instance }), initReactI18next: { type: '3rdParty', init: () => undefined } };
});
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', mintTeal: '#40E0D0', deepTurquoise: '#32C0B5', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/animations/AnimatedTabScreen', () => {
  const { View } = require('react-native');
  return { AnimatedTabScreen: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/KeyboardAwareScrollView', () => {
  const R = require('react');
  const { ScrollView } = require('react-native');
  return { KeyboardAwareScrollView: R.forwardRef((props: Record<string, unknown>, ref: unknown) => <ScrollView ref={ref} {...props} />) };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  const Icon = ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text>;
  return { Ionicons: Icon, MaterialCommunityIcons: Icon };
});
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return { HoloHologram: () => <View /> };
});
jest.mock('@/components/ui/HoloEmoji', () => {
  const { Text } = require('react-native');
  return { HoloEmoji: ({ emoji }: { emoji?: string }) => <Text>{emoji ?? ''}</Text> };
});
jest.mock('@/components/ui/KeyboardBar', () => ({ useHideKeyboardBar: () => undefined }));
jest.mock('@/features/tour', () => ({ TourAnchor: () => null }));
const mockReport = jest.fn();
jest.mock('@/utils/reportAiContent', () => ({ presentReportAiDialog: (...args: unknown[]) => mockReport(...args) }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/exampleRecipes', () => ({ isExampleRecipe: () => false }));

let mockPlanId = 'free';
function mockStore<S>(state: () => S) {
  return Object.assign((sel?: (s: S) => unknown) => (sel ? sel(state()) : state()), { getState: state });
}
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: mockStore(() => ({ planId: mockPlanId })) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: mockStore(() => ({ user: { id: 'u1' }, session: { access_token: 't' } })) }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: mockStore(() => ({ profile: { fullName: 'Mariia B' }, settings: {} })) }));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: mockStore(() => ({ items: [{ id: 'i1', user_id: 'u1', name: 'Garlic', location: 'pantry', expiration_date: null }], fetchItems: jest.fn() })),
  getProductMergeKey: (name: string) => name.trim().toLowerCase(),
}));
jest.mock('@/store/useShoppingListStore', () => ({
  useShoppingListStore: mockStore(() => ({ currentListId: 'l1', lists: [{ id: 'l1', items: [] }] })),
}));
jest.mock('@/store/useRecipeStore', () => ({
  useRecipeStore: mockStore(() => ({ recipes: [{ id: 'r1', title: 'Garlic rice', cooking_time: 15, ingredients: [{ name: 'garlic' }] }], fetchRecipes: jest.fn(), setCurrentRecipe: jest.fn() })),
}));

import { HoloFreeChatScreen } from '../HoloFreeChatScreen';
import { FREE_TRIAL, isTrialOfferSource } from '@/features/subscription/trialOffer';

// The free trial is off in the app (17 Nov 2026); these cases cover the trial path for when it returns.
beforeAll(() => { FREE_TRIAL.enabled = true; });
afterAll(() => { FREE_TRIAL.enabled = false; });

function allText(r: TestRenderer.ReactTestRenderer): string {
  const out: string[] = [];
  const inline = (node: unknown): string =>
    typeof node === 'string' ? node : ((node as { children?: unknown[] })?.children ?? []).map(inline).join('');
  const walk = (node: unknown) => {
    if (!node || typeof node === 'string') return;
    const n = node as { type: string; children?: unknown[] };
    if (n.type === 'Text') out.push(inline(n));
    else (n.children ?? []).forEach(walk);
  };
  const json = r.toJSON();
  (Array.isArray(json) ? json : [json]).forEach(walk);
  return out.join(' | ');
}

const exists = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID).length > 0;

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function press(r: TestRenderer.ReactTestRenderer, testID: string) {
  const node = r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${testID}`);
  await act(async () => {
    await node.props.onPress();
  });
  await flush();
}

function composer(r: TestRenderer.ReactTestRenderer) {
  return r.root.findAll((n) => n.props.testID === 'free-composer-input' && typeof n.props.onChangeText === 'function')[0];
}

async function type(r: TestRenderer.ReactTestRenderer, text: string) {
  await act(async () => composer(r).props.onChangeText(text));
  await press(r, 'free-composer-send');
}

async function render() {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<HoloFreeChatScreen />);
  });
  await flush();
  return r;
}

const answer = (content: string, welcomeChatLeft?: number) => ({
  message: { id: 'u', role: 'user', content: '' },
  assistantMessage: { id: 'a', role: 'assistant', content, metadata: {} },
  ...(welcomeChatLeft === undefined ? {} : { welcomeChatLeft }),
});

beforeEach(() => {
  mockRequests.length = 0;
  mockWelcome = { tier: 'free', chat: 3 };
  mockPlanId = 'free';
  mockConsent = true;
  mockWelcomeSend.mockReset();
  mockSend.mockReset();
  mockNavigate.mockReset();
  mockReport.mockReset();
});

describe('the welcome messages on Free', () => {
  it('shows the quiet card with the messages left, and sends nothing but the read', async () => {
    const r = await render();
    expect(allText(r)).toContain('Ask Holo anything — 3 messages on us');
    expect(mockRequests).toEqual(['GET /api/me/entitlements']);
    expect(mockWelcomeSend).not.toHaveBeenCalled();
  });

  it('three answers from the premium chat, then "Holo can keep going with Premium" opens the trial offer sheet', async () => {
    mockWelcomeSend
      .mockResolvedValueOnce(answer('Soak them overnight.', 2))
      .mockResolvedValueOnce(answer('Add salt at the end.', 1))
      .mockResolvedValueOnce(answer('A pressure cooker helps.', 0));
    const r = await render();

    await type(r, 'Why do my beans stay hard?');
    expect(mockWelcomeSend).toHaveBeenLastCalledWith('Why do my beans stay hard?');
    expect(allText(r)).toContain('Soak them overnight.');
    expect(allText(r)).toContain('Ask Holo anything — 2 messages on us');

    // A model wrote it, so it can be reported.
    const bubble = r.root.findAll((n) => typeof n.props.onLongPress === 'function')[0];
    act(() => bubble.props.onLongPress());
    expect(mockReport).toHaveBeenCalledWith(expect.objectContaining({ feature: 'holo', contentExcerpt: 'Soak them overnight.' }));

    await type(r, 'When should I salt them?');
    expect(allText(r)).toContain('Ask Holo anything — 1 message on us');
    expect(mockNavigate).not.toHaveBeenCalledWith('Pricing', expect.anything());

    await type(r, 'Anything faster?');
    expect(allText(r)).toContain('A pressure cooker helps.');
    expect(exists(r, 'free-welcome')).toBe(false);
    expect(allText(r)).toContain('Holo can keep going with Premium');

    await press(r, 'free-welcome-premium');
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', { source: 'chat_welcome' });
    expect(isTrialOfferSource('chat_welcome')).toBe(true);

    // Spent: the deterministic chat answers again, on the device.
    await type(r, 'tell me a joke');
    expect(mockWelcomeSend).toHaveBeenCalledTimes(3);
    expect(allText(r)).toContain('I answer open questions with Premium, here I can help with your fridge, recipes and list.');
  });

  it('without AI consent opens the consent sheet first and keeps the text; asked once, the device answers after that', async () => {
    mockConsent = false;
    const r = await render();

    await type(r, 'Why do my beans stay hard?');
    expect(mockNavigate).toHaveBeenCalledWith('AIConsent');
    expect(mockWelcomeSend).not.toHaveBeenCalled();
    expect(composer(r).props.value).toBe('Why do my beans stay hard?');

    mockNavigate.mockClear();
    await type(r, 'tell me a joke');
    expect(mockNavigate).not.toHaveBeenCalledWith('AIConsent');
    expect(mockWelcomeSend).not.toHaveBeenCalled();
    expect(allText(r)).toContain('I answer open questions with Premium');

    // The card itself still asks: that is a tap on it.
    await press(r, 'free-welcome');
    expect(mockNavigate).toHaveBeenCalledWith('AIConsent');
  });

  it('a refused message is answered on the device and the card goes, with no Premium line', async () => {
    mockWelcomeSend.mockRejectedValue(Object.assign(new Error('This feature requires the premium plan.'), { status: 403 }));
    const r = await render();

    await type(r, 'tell me a joke');
    expect(allText(r)).toContain('I answer open questions with Premium');
    expect(exists(r, 'free-welcome')).toBe(false);
    expect(exists(r, 'free-welcome-premium')).toBe(false);
  });

  it('an answer the server did not count is replaced by the device answer and costs nothing', async () => {
    mockWelcomeSend.mockResolvedValue(answer('Your Holo limit renews soon.'));
    const r = await render();

    await type(r, 'tell me a joke');
    expect(allText(r)).not.toContain('Your Holo limit renews soon.');
    expect(allText(r)).toContain('I answer open questions with Premium');
    expect(allText(r)).toContain('Ask Holo anything — 3 messages on us');
  });
});

describe('without welcome messages the chat is as before', () => {
  it('spent or not given: no card and nothing typed is sent', async () => {
    mockWelcome = { tier: 'free', chat: 0 };
    const r = await render();
    expect(exists(r, 'free-welcome')).toBe(false);
    await type(r, 'tell me a joke');
    expect(mockWelcomeSend).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('Standard never reads or offers them', async () => {
    mockPlanId = 'standard';
    mockWelcome = { tier: 'standard', chat: 3 };
    const r = await render();
    expect(mockRequests).toEqual([]);
    expect(exists(r, 'free-welcome')).toBe(false);
  });
});
