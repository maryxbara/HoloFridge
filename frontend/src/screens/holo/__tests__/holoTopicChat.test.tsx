/**
 * S19 smoke: the grid opens a topic; opening a topic chat sends nothing; the
 * Activity chat answers the two questions about today on the phone and never
 * sends activity.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockTopic = 'activity';
let mockConversationId: string | undefined;
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: { topic: mockTopic, conversationId: mockConversationId } }),
  useIsFocused: () => true,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key),
  }),
  // The answer cards resolve their product icons through the catalog, which
  // reads every locale from the real i18n module at import time.
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/holo/HoloTrigger', () => {
  const { TouchableOpacity } = require('react-native');
  return {
    HoloTrigger: ({ onPress, testID, imageSource }: { onPress: () => void; testID?: string; imageSource?: unknown }) => (
      <TouchableOpacity onPress={onPress} testID={testID} imageSource={imageSource} />
    ),
  };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/recipes/diets', () => ({ goalFromDietType: (d: string | null | undefined) => d ?? null }));
jest.mock('@/kcal/helpers', () => ({ localDate: () => '2026-10-07' }));
const mockSend = jest.fn(async () => ({ message: { content: 'q' }, assistantMessage: { content: 'Holo says' }, conversationId: 'c1' }));
const mockFetchConversation = jest.fn(async (id: string) => [
  { id: `${id}-u`, role: 'user', content: 'What should I use first?' },
  { id: `${id}-a`, role: 'assistant', content: 'Use the milk first.', metadata: {} },
]);
jest.mock('@/services/chatService', () => ({
  chatService: {
    sendMessage: (...a: unknown[]) => mockSend(...a),
    fetchConversation: (id: string) => mockFetchConversation(id),
  },
}));
// The real list needs gesture-handler and reanimated; the props it was given are what matter here.
let mockHistoryProps: Record<string, any> | null = null;
jest.mock('@/components/holo/ChatHistoryPanel', () => {
  const { View } = require('react-native');
  return {
    ChatHistoryPanel: (props: Record<string, any>) => {
      mockHistoryProps = props;
      return <View testID="topic-history-panel" />;
    },
  };
});
const mockAlert = jest.fn();
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: (...a: unknown[]) => mockAlert(...a) }));
// The composer's photo attachment pulls in the upload client and the language
// store; this screen's tests are about the transcript, so it holds no photo.
jest.mock('@/features/holoChatPhoto/useChatPhotoAttachment', () => ({
  useChatPhotoAttachment: () => ({ attachment: null, pick: jest.fn(), clear: jest.fn(), upload: jest.fn(async () => null) }),
}));
jest.mock('@/assets/holo/holo_topic_fridge.png', () => 'holo_topic_fridge', { virtual: true });
jest.mock('@/assets/holo/holo_topic_dieting.png', () => 'holo_topic_dieting', { virtual: true });
jest.mock('@/assets/holo/holo_topic_meal_plan.png', () => 'holo_topic_meal_plan', { virtual: true });
jest.mock('@/assets/holo/holo_topic_activity.png', () => 'holo_topic_activity', { virtual: true });
jest.mock('@/assets/holo/holo_topic_shopping.png', () => 'holo_topic_shopping', { virtual: true });
jest.mock('@/assets/holo/holo_topic_budget.png', () => 'holo_topic_budget', { virtual: true });
jest.mock('@/assets/holo/holo_topic_family.png', () => 'holo_topic_family', { virtual: true });
let mockHologramImage: unknown = 'unset';
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return {
    HoloHologram: ({ imageSource }: { imageSource?: unknown }) => {
      mockHologramImage = imageSource;
      return <View testID="topic-hologram" />;
    },
  };
});
jest.mock('@/kcal/useKcalStore', () => ({ useKcalStore: (sel: (s: unknown) => unknown) => sel({ today: { target: 2100, remaining: 640 }, goal: { kcal_target: 2100 } }) }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: unknown) => unknown) => sel({ settings: { dietType: 'balanced', weeklyBudget: 60, currency: { code: 'EUR' } } }) }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [{ id: 'i1', name: 'Eggs', expiration_date: null }] }) }));
jest.mock('@/store/useMealPlanStore', () => ({ useMealPlanStore: (sel: (s: unknown) => unknown) => sel({ currentPlan: null }) }));
const NO_LISTS = { lists: [] as unknown[], currentListId: null as string | null };
let mockShopping = NO_LISTS;
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: (sel: (s: unknown) => unknown) => sel(mockShopping) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: Object.assign((sel: (s: unknown) => unknown) => sel({ user: null }), { getState: () => ({ user: null }) }) }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: unknown) => unknown) => sel({ planId: 'premium' }) }));
// Raw on-device values: 6374 steps, 333 kcal. Neither raw number may ever be sent.
jest.mock('@/health', () => ({ useActivityCache: (sel: (s: unknown) => unknown) => sel({ today: { steps: 6374, activeKcal: 333, workouts: null, source: 'healthkit', readAt: Date.now(), partial: false } }) }));
jest.mock('@/widgets/widgets/FridgeWidget', () => ({ expiringWithin: () => [] }));
jest.mock('@/store/useFamilyStore', () => ({ useFamilyStore: (sel: (s: unknown) => unknown) => sel({ myGroups: [], members: [] }) }));
// Legacy answer cards live in the main chat screen, which drags in native-only
// modules (keyboard controller, reanimated cards); the transcript text is all
// this smoke test reads.
jest.mock('@/screens/holo/HoloScreen', () => ({ renderLegacyChatCard: () => null }));
jest.mock('@/components/ui/KeyboardBar', () => ({ useHideKeyboardBar: () => undefined }));
jest.mock('@/features/tour', () => ({ TourAnchor: () => null }));
// The recipe tile and the long-press report reach the API client, which boots i18n.
jest.mock('@/services/api', () => ({ apiClient: {}, resolveImageUrl: (u: string | null | undefined) => u ?? null }));
jest.mock('@/utils/reportAiContent', () => ({ presentReportAiDialog: jest.fn() }));
jest.mock('@/store/useRecipeStore', () => ({ useRecipeStore: (sel: (s: unknown) => unknown) => sel({ setCurrentRecipe: jest.fn() }) }));
jest.mock('@/components/holo/HoloQuickActions', () => ({ useHoloQuickActionRunner: () => jest.fn(), deriveQuickActions: () => [] }));

import { TopicGrid } from '@/components/holo/TopicGrid';
import { HoloTopicChatScreen } from '../HoloTopicChatScreen';

/** All string leaves under the node with this testID. */
function textOf(r: TestRenderer.ReactTestRenderer, testID: string): string {
  const { Text } = require('react-native');
  const root = r.root.findAll((n) => n.props.testID === testID)[0];
  if (!root) throw new Error(`no node ${testID}`);
  const texts = root.type === Text ? [root] : root.findAllByType(Text);
  return texts.map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? ''))).join(' | ');
}

function press(r: TestRenderer.ReactTestRenderer, testID: string) {
  const node = r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${testID}`);
  act(() => node.props.onPress());
}

async function pressAsync(r: TestRenderer.ReactTestRenderer, testID: string) {
  const node = r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${testID}`);
  await act(async () => {
    await node.props.onPress();
  });
}

let renderer: TestRenderer.ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  mockSend.mockClear();
  mockNavigate.mockClear();
  mockFetchConversation.mockClear();
  mockAlert.mockClear();
  mockHistoryProps = null;
  mockConversationId = undefined;
  mockShopping = NO_LISTS;
});

describe('S19 topic cards + chats', () => {
  it('grid: a card and a chip both open the topic chat', () => {
    act(() => {
      renderer = TestRenderer.create(<TopicGrid onOpen={(topic) => mockNavigate('HoloTopicChat', { topic })} />);
    });
    press(renderer!, 'topic-card-fridge');
    press(renderer!, 'topic-card-dieting');
    press(renderer!, 'topic-chip-budget');
    expect(mockNavigate.mock.calls.map((c) => c[1])).toEqual([{ topic: 'fridge' }, { topic: 'dieting' }, { topic: 'budget' }]);
  });

  it('grid (F1): cards carry title, line and pill, no Holo picture or icon; Trainings is a chip', () => {
    const onTrainings = jest.fn();
    act(() => {
      renderer = TestRenderer.create(<TopicGrid onOpen={() => undefined} onTrainings={onTrainings} />);
    });
    expect(renderer!.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('topic-holo-img-'))).toHaveLength(0);
    expect(textOf(renderer!, 'topic-card-fridge')).not.toContain('snow-outline');
    expect(renderer!.root.findAll((n) => n.props.testID === 'topic-hologram')).toHaveLength(0);
    press(renderer!, 'topic-chip-trainings');
    expect(onTrainings).toHaveBeenCalled();
  });

  it('opening a topic makes no AI call and shows a deterministic context line', () => {
    mockTopic = 'dieting';
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });
    expect(mockSend).not.toHaveBeenCalled();
    const status = textOf(renderer!, 'topic-chat-status');
    expect(status).toContain('holoTopics.status.dieting');
    expect(status).toContain('"kcal":2100');
    const opening = textOf(renderer!, 'topic-chat-context');
    expect(opening).toContain('holoTopics.opening.dieting.title:{"remaining":640}');
    expect(opening).toContain('holoTopics.opening.dieting.goal:{"kcal":2100}');
    const ids = new Set(renderer!.root.findAll((n) => n.props.testID?.startsWith('topic-question-')).map((n) => n.props.testID));
    expect([...ids].sort()).toEqual(['topic-question-fits', 'topic-question-left', 'topic-question-lighter', 'topic-question-protein']);
  });

  it('Activity: the two questions about today are answered on the phone; no request ever carries activity', async () => {
    mockTopic = 'activity';
    const HEALTH = /"activity":|steps|active_kcal|activeKcal|readAt|healthkit|6374|6500|\b333\b|\b350\b/;
    const mount = () => {
      if (renderer) act(() => renderer!.unmount());
      act(() => {
        renderer = TestRenderer.create(<HoloTopicChatScreen />);
      });
    };
    mount();
    expect(mockSend).not.toHaveBeenCalled();
    // Opening card before the first turn, header status line afterwards.
    const ctx = () => textOf(renderer!, 'topic-chat-context');
    const status = () => textOf(renderer!, 'topic-chat-status');
    const transcript = () => renderer!.root.findAll((n) => typeof n.props.message?.content === 'string').map((n) => n.props.message.content as string);
    expect(ctx()).not.toContain('6374');
    expect(ctx()).not.toContain('6500');
    expect(status()).not.toContain('6374');
    expect(status()).not.toContain('6500');

    // "Did I move enough today?": answered here from the cache, nothing sent.
    await pressAsync(renderer!, 'topic-question-moved');
    expect(mockSend).not.toHaveBeenCalled();
    expect(transcript()).toContain('holoTopics.onDevice.moved_both:{"steps":6500,"kcal":350}');
    expect(status()).toContain('holoTopics.context.activity_shared');
    expect(status()).toContain('6500');
    expect(status()).not.toContain('6374');

    // "Should I eat more?": the same, from active kcal.
    mount();
    await pressAsync(renderer!, 'topic-question-eat_more');
    expect(mockSend).not.toHaveBeenCalled();
    expect(transcript()).toContain('holoTopics.onDevice.eat_more_high:{"kcal":350}');

    // A question the model answers: the body has the topic and no health field.
    mount();
    await pressAsync(renderer!, 'topic-question-walk');
    expect(mockSend).toHaveBeenCalledTimes(1);
    const sent = mockSend.mock.calls[0][0] as Record<string, unknown>;
    expect(sent.topic).toBe('activity');
    expect(sent).not.toHaveProperty('activity');
    for (const [body] of mockSend.mock.calls as unknown as [unknown][]) expect(JSON.stringify(body)).not.toMatch(HEALTH);
  });

  const questionIds = () => new Set(renderer!.root.findAll((n) => n.props.testID?.startsWith('topic-question-')).map((n) => n.props.testID));
  const line = (id: string, name: string) => ({ id, name, quantity: 1, unit: 'pcs', is_checked: false, created_at: '2026-10-06T10:00:00Z' });

  it('Shopping, 3 items: "Group my list by store section" sends its key and the open list id', async () => {
    mockTopic = 'shopping';
    mockShopping = {
      currentListId: 'l2',
      lists: [
        { id: 'l1', name: 'Old', items: [] },
        { id: 'l2', name: 'This week', items: [line('a', 'Milk'), line('b', 'Bread'), line('c', 'Apples')] },
      ],
    };
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });
    expect(questionIds()).toContain('topic-question-sections');
    // No ticked-off history yet: "What do I usually buy?" would only say so.
    expect(questionIds()).not.toContain('topic-question-usual');

    await pressAsync(renderer!, 'topic-question-sections');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toMatchObject({
      topic: 'shopping',
      message: 'holoTopics.questions.shopping.sections',
      suggestion: 'shopping.sections',
      shoppingListId: 'l2',
    });
  });

  it('Shopping, empty list: the grouping question is not offered', () => {
    mockTopic = 'shopping';
    mockShopping = { currentListId: 'l1', lists: [{ id: 'l1', name: 'Empty', items: [] }] };
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });
    expect(questionIds()).not.toContain('topic-question-sections');
    expect(questionIds().size).toBeGreaterThan(0);
  });

  it('a typed question carries no suggestion key', async () => {
    mockTopic = 'shopping';
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });
    const { TextInput } = require('react-native');
    const input = renderer!.root.findAllByType(TextInput)[0];
    act(() => input.props.onChangeText('what is on my list'));
    await pressAsync(renderer!, 'topic-chat-send');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect((mockSend.mock.calls[0][0] as Record<string, unknown>).suggestion).toBeUndefined();
  });
});

describe('topic chat hero', () => {
  const open = (topic: string) => {
    mockTopic = topic;
    mockHologramImage = 'unset';
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });
  };

  it('greets with that topic’s own Holo', () => {
    open('budget');
    expect(mockHologramImage).toBe('holo_topic_budget');
    act(() => renderer!.unmount());

    open('meal_plan');
    expect(mockHologramImage).toBe('holo_topic_meal_plan');
    act(() => renderer!.unmount());

    open('fridge');
    expect(mockHologramImage).toBe('holo_topic_fridge');
    expect(renderer!.root.findAll((n) => n.props.testID === 'topic-hologram').length).toBeGreaterThan(0);
  });

  it('titles a chip topic with its chip label, not a missing card key', () => {
    open('activity');
    expect(textOf(renderer!, 'topic-chat-title')).toBe('holoTopics.chips.activity');
    act(() => renderer!.unmount());

    open('dieting');
    expect(textOf(renderer!, 'topic-chat-title')).toBe('holoTopics.cards.dieting.title');
  });
});

describe('topic chat history', () => {
  // Every string leaf in the rendered tree: the answer text renders as nested
  // Text nodes with fragments, so props.children is not enough.
  const allText = () => {
    const leaves: string[] = [];
    const walk = (node: unknown) => {
      if (node == null) return;
      if (typeof node === 'string') leaves.push(node);
      else if (Array.isArray(node)) node.forEach(walk);
      else if (typeof node === 'object' && 'children' in (node as object)) walk((node as { children: unknown }).children);
    };
    walk(renderer!.toJSON());
    return leaves.join(' | ');
  };

  it('the clock lists this topic only, and a picked chat continues in place', async () => {
    mockTopic = 'fridge';
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });

    press(renderer!, 'topic-chat-history');
    expect(mockHistoryProps).toMatchObject({ scope: 'topic', scopeId: 'fridge' });
    expect(mockHistoryProps!.groupByTopic).toBeUndefined();

    let opened = false;
    await act(async () => {
      opened = await mockHistoryProps!.onOpen('conv-9');
    });
    expect(opened).toBe(true);
    expect(mockFetchConversation).toHaveBeenCalledWith('conv-9');
    expect(renderer!.root.findAll((n) => n.props.testID === 'topic-history-panel')).toHaveLength(0);
    expect(allText()).toContain('Use the milk first.');

    // The next question goes into the reopened conversation, not a new one.
    const input = renderer!.root.findAll((n) => n.props.testID === 'topic-chat-input')[0];
    act(() => input.props.onChangeText('and then?'));
    await pressAsync(renderer!, 'topic-chat-send');
    expect(mockSend.mock.calls[0][0]).toMatchObject({ conversationId: 'conv-9', topic: 'fridge' });
  });

  it('new chat from the history list starts empty again', async () => {
    mockTopic = 'fridge';
    act(() => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });
    press(renderer!, 'topic-chat-history');
    await act(async () => {
      await mockHistoryProps!.onOpen('conv-9');
    });

    press(renderer!, 'topic-chat-history');
    act(() => mockHistoryProps!.onNewChat());

    expect(allText()).not.toContain('Use the milk first.');
    expect(renderer!.root.findAll((n) => n.props.testID?.startsWith('topic-question-')).length).toBeGreaterThan(0);
  });

  it('reopens the conversation the main history sent it', async () => {
    mockTopic = 'dieting';
    mockConversationId = 'conv-3';
    await act(async () => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });

    expect(mockFetchConversation).toHaveBeenCalledWith('conv-3');
    expect(allText()).toContain('Use the milk first.');
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('says so when that conversation cannot be opened', async () => {
    mockTopic = 'dieting';
    mockConversationId = 'gone';
    mockFetchConversation.mockResolvedValueOnce(null as never);
    await act(async () => {
      renderer = TestRenderer.create(<HoloTopicChatScreen />);
    });

    expect(mockAlert).toHaveBeenCalledWith('holo.history.openFailedTitle', 'holo.history.openFailedMessage');
    expect(renderer!.root.findAll((n) => n.props.testID?.startsWith('topic-question-')).length).toBeGreaterThan(0);
  });
});
