/**
 * Free Holo chat: every answer is built on the device, so on Free nothing is
 * sent anywhere — no chat request, no fetch, and so no OpenRouter / OpenAI /
 * Gemini request. The one API call is Free's read of how many welcome messages
 * are left, which these accounts do not have. Standard's week is the one
 * server call, and it asks for the recipe base (`planMode: 'from_base'`), not a model.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

// Every way the app reaches a server, recorded.
const mockRequests: string[] = [];
function mockRecord(what: string) {
  return (...args: unknown[]) => {
    mockRequests.push(`${what} ${JSON.stringify(args[0] ?? '')}`);
    return Promise.reject(new Error('offline in tests'));
  };
}
const mockSend = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/services/chatService', () => ({
  chatService: new Proxy(
    {},
    {
      get: (_target, method: string) => (...args: unknown[]) => {
        mockRequests.push(`chatService.${method} ${JSON.stringify(args[0] ?? '')}`);
        return mockSend(method, ...args);
      },
    }
  ),
}));
jest.mock('@/services/api', () => ({
  apiClient: { get: mockRecord('GET'), post: mockRecord('POST'), put: mockRecord('PUT'), patch: mockRecord('PATCH'), delete: mockRecord('DELETE') },
  resolveImageUrl: (u: string | null | undefined) => u ?? null,
  getCoverThumbnailImageUrl: (u: string, size: number) => `${u}?w=${size}`,
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  useScrollToTop: jest.fn(),
}));
// The real English copy, so the assertions read like the screen.
jest.mock('react-i18next', () => {
  const i18next = require('i18next');
  const instance = i18next.createInstance();
  instance.init({ lng: 'en', resources: { en: { translation: require('@/i18n/locales/en.json') } }, interpolation: { escapeValue: false }, initImmediate: false });
  const t = instance.t.bind(instance);
  return {
    useTranslation: () => ({ t, i18n: instance }),
    // The answer cards resolve their product icons through the catalog, which
    // reads every locale from the real i18n module at import time.
    initReactI18next: { type: '3rdParty', init: () => undefined },
  };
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
jest.mock('@/utils/reportAiContent', () => ({ presentReportAiDialog: jest.fn() }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/exampleRecipes', () => ({ isExampleRecipe: (id?: string | null) => typeof id === 'string' && id.startsWith('example-') }));

const iso = (daysFromToday: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let mockPlanId = 'free';
const mockItems = [
  { id: 'i1', user_id: 'u1', name: 'Beef', location: 'fridge', expiration_date: iso(1), quantity: 500, unit: 'g' },
  { id: 'i2', user_id: 'u1', name: 'Garlic', location: 'pantry', expiration_date: iso(-2) },
  { id: 'i3', user_id: 'u1', name: 'Rice', location: 'pantry', expiration_date: null },
  { id: 'i4', user_id: 'u1', name: 'Peas', location: 'freezer', expiration_date: iso(30) },
];
let mockRecipes: unknown[] = [];
const mockFetchRecipes = jest.fn(async () => undefined);
const mockFetchItems = jest.fn(async () => undefined);
// A declaration, so the hoisted store mocks can use it.
function mockStore<S>(state: () => S) {
  return Object.assign((sel?: (s: S) => unknown) => (sel ? sel(state()) : state()), { getState: state });
}

jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: mockStore(() => ({ planId: mockPlanId })) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: mockStore(() => ({ user: { id: 'u1' }, session: { access_token: 't' } })) }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: mockStore(() => ({ profile: { fullName: 'Mariia B' }, settings: {} })) }));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: mockStore(() => ({ items: mockItems, fetchItems: mockFetchItems })),
  getProductMergeKey: (name: string) => name.trim().toLowerCase(),
}));
jest.mock('@/store/useShoppingListStore', () => ({
  useShoppingListStore: mockStore(() => ({
    currentListId: 'l1',
    lists: [{ id: 'l1', items: [{ name: 'Milk', is_checked: false }, { name: 'Eggs', is_checked: false }, { name: 'Tea', is_checked: true }] }],
  })),
}));
const mockSetCurrentRecipe = jest.fn();
jest.mock('@/store/useRecipeStore', () => ({
  useRecipeStore: mockStore(() => ({ recipes: mockRecipes, fetchRecipes: mockFetchRecipes, setCurrentRecipe: mockSetCurrentRecipe })),
}));

import { Image, Text, TextInput } from 'react-native';
import { AnswerDivider } from '@/components/holo/chatV2/AnswerPrimitives';
import { HoloFreeChatScreen, WEEK_PLAN_PROMPT } from '../HoloFreeChatScreen';

const LIBRARY = [
  { id: 'r1', title: 'Beef and rice bowl', cooking_time: 25, ingredients: [{ name: 'beef' }, { name: 'rice' }, { name: 'onion' }] },
  { id: 'r2', title: 'Garlic rice', cooking_time: 15, ingredients: [{ name: 'garlic' }, { name: 'rice' }] },
  { id: 'r3', title: 'Pea soup', cooking_time: 30, ingredients: [{ name: 'peas' }, { name: 'stock' }] },
  { id: 'r4', title: 'Beef stew', cooking_time: 90, ingredients: [{ name: 'beef' }, { name: 'carrot' }] },
  { id: 'r5', title: 'Tofu salad', cooking_time: 10, ingredients: [{ name: 'tofu' }] },
];

/** Every rendered string, with nested Text joined into its sentence. */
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

function exists(r: TestRenderer.ReactTestRenderer, testID: string) {
  return r.root.findAll((n) => n.props.testID === testID).length > 0;
}

/** Elements carrying this testID, each counted once (not again for its host node). */
function count(r: TestRenderer.ReactTestRenderer, testID: string | RegExp): number {
  const matches = (id: unknown) => typeof id === 'string' && (typeof testID === 'string' ? id === testID : testID.test(id));
  return r.root.findAll((n) => {
    if (!matches(n.props.testID)) return false;
    for (let up = n.parent; up; up = up.parent) if (up.props.testID === n.props.testID) return false;
    return true;
  }).length;
}

async function press(r: TestRenderer.ReactTestRenderer, testID: string) {
  const node = r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${testID}`);
  await act(async () => {
    await node.props.onPress();
  });
}

async function type(r: TestRenderer.ReactTestRenderer, text: string) {
  const input = r.root.findAll((n) => n.props.testID === 'free-composer-input' && typeof n.props.onChangeText === 'function')[0];
  await act(async () => input.props.onChangeText(text));
  await press(r, 'free-composer-send');
}

async function render() {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<HoloFreeChatScreen />);
  });
  return r;
}

const MODEL_HOSTS = /openrouter|openai|gemini|generativelanguage|anthropic|groq|\/api\/chat|\/api\/holo-chat|\/api\/recipes\/generate/i;
/** Free reads its welcome messages once; everything else must stay on the device. */
const WELCOME_READ = 'GET "/api/me/entitlements"';
const beyondWelcomeRead = () => {
  expect(mockRequests.filter((req) => req === WELCOME_READ).length).toBeLessThanOrEqual(1);
  return mockRequests.filter((req) => req !== WELCOME_READ);
};
let fetchSpy: jest.Mock;
beforeEach(() => {
  mockRequests.length = 0;
  mockSend.mockReset();
  mockNavigate.mockReset();
  mockSetCurrentRecipe.mockReset();
  mockFetchRecipes.mockClear();
  mockRecipes = LIBRARY;
  fetchSpy = jest.fn((url: unknown) => {
    mockRequests.push(`fetch ${String(url)}`);
    return Promise.reject(new Error('offline in tests'));
  });
  Object.defineProperty(global, 'fetch', { value: fetchSpy, configurable: true, writable: true });
  // Expo installs fetch behind a getter; the spy must really be what code reaches.
  expect(global.fetch).toBe(fetchSpy);
});

describe('Free Holo chat: nothing leaves the device', () => {
  beforeEach(() => {
    mockPlanId = 'free';
  });

  it('opens with a greeting, a fact that names what needs attention, four tiles and the storage row; no week, no history', async () => {
    const r = await render();
    const text = allText(r);
    expect(text).toContain('Mariia');
    expect(text).toContain('4 products at home, Garlic needs you soon.');
    for (const tile of ['fridge', 'use_first', 'cook', 'list', 'storage']) expect(exists(r, `free-tile-${tile}`)).toBe(true);
    expect(exists(r, 'free-tile-week')).toBe(false);
    // Each tile carries its Holo picture, matched to the topic as on the Home widgets (15 Oct), not a line icon.
    const { FREE_TILE_HOLO } = require('@/components/holo/freeChat/FreeChatCards');
    const { topicHoloImage } = require('@/holo/topics');
    for (const tile of ['fridge', 'use_first', 'cook', 'list', 'storage']) {
      const holo = r.root.findAll((n) => n.props.testID === `free-tile-${tile}-holo` && n.type === Image)[0];
      expect(holo.props.source).toBe(FREE_TILE_HOLO[tile]);
    }
    expect(FREE_TILE_HOLO.fridge).toBe(topicHoloImage('fridge'));
    expect(FREE_TILE_HOLO.list).toBe(topicHoloImage('shopping'));
    expect(FREE_TILE_HOLO.week).toBe(topicHoloImage('meal_plan'));
    expect(text).not.toMatch(/history/i);
    expect(exists(r, 'free-composer-camera') || exists(r, 'free-composer-mic')).toBe(false);
  });

  it('every tile, chip, typed product and open question is answered with zero requests and no model call', async () => {
    const r = await render();

    await press(r, 'free-tile-fridge');
    expect(exists(r, 'free-answer-fridge')).toBe(true);
    expect(exists(r, 'free-chips')).toBe(true);

    await press(r, 'free-chips-use_first');
    expect(exists(r, 'free-answer-use-first')).toBe(true);
    expect(exists(r, 'free-upgrade-use_first_locked')).toBe(false);

    await press(r, 'free-chips-cook');
    expect(exists(r, 'free-answer-cook')).toBe(true);
    // Free plan matches up to recipes.base_match_from_products.daily (15 since 5bef6448): all four that fit the fridge.
    expect(count(r, /^free-recipe-r\d$/)).toBe(4);

    await press(r, 'free-chips-list');
    expect(allText(r)).toContain('2 items are on your list.');

    await press(r, 'free-chips-storage');
    await type(r, 'garlic');
    expect(allText(r)).toContain('Keep garlic dry and dark, not in the fridge, it lasts up to 4 months.');
    await type(r, 'how to store kombucha');
    await type(r, 'what can I cook');
    await type(r, 'meal plan for the week');
    await type(r, 'why does my bread go stale so fast');
    await type(r, 'tell me a joke');

    const text = allText(r);
    expect(text).not.toMatch(/Back to Menu|Want more/i);
    expect(text).not.toContain('!');
    // Nothing here was written by a model, so there is nothing to report as AI content.
    expect(r.root.findAll((n) => typeof n.props.onLongPress === 'function')).toHaveLength(0);

    expect(beyondWelcomeRead()).toEqual([]);
    expect(mockSend).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a one-sentence answer is a plain bubble, with no empty card under it', async () => {
    const r = await render();
    const dividers = r.root.findAllByType(AnswerDivider).length;
    await press(r, 'free-tile-storage');
    expect(allText(r)).toContain("Type a product and I'll tell you how to keep it.");
    expect(r.root.findAllByType(AnswerDivider)).toHaveLength(dividers);
  });

  it('typed text is the premium chat composer\'s size', async () => {
    const r = await render();
    const input = r.root.findAllByType(TextInput)[0];
    const style = Object.assign({}, ...[input.props.style].flat(Infinity).filter(Boolean));
    expect(style.fontSize).toBe(15);
  });

  it('shows one Premium card per session, with a free action next to it', async () => {
    const r = await render();
    await type(r, 'tell me a joke');
    expect(allText(r)).toContain('I answer open questions with Premium, here I can help with your fridge, recipes and list.');
    expect(count(r, 'free-upgrade-cta')).toBe(1);
    expect(exists(r, 'free-upgrade-related')).toBe(true);
    // Holo on the card, and the upgrade in the chat's turquoise rather than gold.
    expect(exists(r, 'free-upgrade-holo')).toBe(true);
    expect(allText(r)).not.toContain('icon:sparkles-outline');
    const ctaText = r.root.findAll((n) => n.props.testID === 'free-upgrade-cta')[0].findAllByType(Text)[0];
    expect(Object.assign({}, ...[ctaText.props.style].flat(Infinity).filter(Boolean)).color).toBe('#32C0B5');

    await press(r, 'free-chips-use_first');
    await type(r, 'what is the meaning of life');
    expect(count(r, 'free-upgrade-cta')).toBe(1);

    await press(r, 'free-upgrade-cta');
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ source: 'locked_feature', sourceFeature: 'chat.premium_holo' }));
    expect(beyondWelcomeRead()).toEqual([]);
  });

  it('an empty recipe store reads the library once, which is a database list and not a model', async () => {
    mockRecipes = [];
    const r = await render();
    await press(r, 'free-tile-cook');
    await press(r, 'free-chips-cook');
    expect(mockFetchRecipes).toHaveBeenCalledTimes(1);
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockRequests.filter((req) => MODEL_HOSTS.test(req))).toEqual([]);
  });
});

describe('Standard Holo chat', () => {
  beforeEach(() => {
    mockPlanId = 'standard';
  });

  it('shows dates, a fifth "This week\'s meals" tile, and asks the server for the recipe base only', async () => {
    mockSend.mockResolvedValue({
      structuredData: {
        type: 'week_plan',
        data: {
          weekPlan: {
            meals: [
              { day: 'tue', slot: 'lunch', title: 'Pea soup', recipe_id: null, image_url: null },
              {
                day: 'mon',
                slot: 'dinner',
                title: 'Beef and rice bowl',
                recipe_id: '0b7c3d2e-1f4a-4b5c-8d9e-0a1b2c3d4e5f',
                image_url: 'https://img.example/beef.jpg',
                time_min: 25,
                servings: 2,
                ingredients_have: ['Beef'],
                ingredients_need_to_buy: ['Rice', 'beef'],
                steps_short: ['Brown the beef.'],
              },
            ],
          },
        },
      },
    });
    const r = await render();
    expect(allText(r)).toContain('4 products at home, Garlic needs you soon.');

    await press(r, 'free-tile-week');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend).toHaveBeenCalledWith('sendMessage', { message: WEEK_PLAN_PROMPT, screenContext: { screen: 'holo' }, planMode: 'from_base' });
    expect(exists(r, 'free-answer-week')).toBe(true);
    // Monday first, each meal with its own photo in place of an icon.
    const week = r.root.findAll((n) => n.props.testID === 'free-answer-week')[0];
    expect(allText(r)).toMatch(/Monday · Dinner \| Beef and rice bowl \| Tuesday · Lunch \| Pea soup/);
    expect(week.findAllByType(Image)).toHaveLength(2);
    expect(week.findAllByType(Image)[0].props.source).toEqual({ uri: expect.stringContaining('img.example/beef.jpg') });

    await press(r, 'free-week-row-mon-0');
    expect(mockSetCurrentRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '0b7c3d2e-1f4a-4b5c-8d9e-0a1b2c3d4e5f',
        title: 'Beef and rice bowl',
        ingredients: [expect.objectContaining({ name: 'Beef' }), expect.objectContaining({ name: 'Rice' })],
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: '0b7c3d2e-1f4a-4b5c-8d9e-0a1b2c3d4e5f', source: 'chat' });
    // A meal with no library recipe behind it has nothing to open.
    expect(r.root.findAll((n) => n.props.testID === 'free-week-row-tue-1' && typeof n.props.onPress === 'function')).toHaveLength(0);

    await press(r, 'free-chips-use_first');
    expect(exists(r, 'free-answer-use-first')).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mockRequests.filter((req) => !req.startsWith('chatService.sendMessage'))).toEqual([]);
  });

  it("its Premium card points at Premium", async () => {
    const r = await render();
    await type(r, 'tell me a joke');
    expect(allText(r)).toContain('See Premium');
    await press(r, 'free-upgrade-cta');
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'premium' }));
  });
});
