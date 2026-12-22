/**
 * Chat v2 (mockups docs/mockups/chat): a user line is a turquoise bubble on
 * the right, Holo answers sit beside the disc on the left and show the typing
 * dots while pending; the composer only draws camera / mic when given a
 * handler; the expiring and shopping cards act through the quick-action
 * runner and never mutate anything themselves; "Your chats" buckets by date.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo, goBack: jest.fn() }),
  useIsFocused: () => true,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
  // The answer cards resolve their product icons through the catalog, which
  // reads every locale from the real i18n module at import time.
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', mintTeal: '#7FE0D6', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return { HoloHologram: () => <View testID="hologram" /> };
});
jest.mock('@/components/ui/KeyboardBar', () => ({ useHideKeyboardBar: () => undefined }));
jest.mock('@/features/tour', () => ({ TourAnchor: () => null }));
jest.mock('@/services/api', () => ({ apiClient: {}, resolveImageUrl: (u: string | null | undefined) => u ?? null }));
const mockReport = jest.fn();
jest.mock('@/utils/reportAiContent', () => ({ presentReportAiDialog: (...a: unknown[]) => mockReport(...a) }));
jest.mock('@/store/useRecipeStore', () => ({ useRecipeStore: (sel: (s: unknown) => unknown) => sel({ setCurrentRecipe: jest.fn() }) }));
jest.mock('@/hooks/useMeasurementSystem', () => ({
  useMeasurementSystem: () => ({ formatWithUnit: (q: number, u: string) => `${q} ${u}`, translateUnit: (u: string) => `unit:${u}` }),
}));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [{ id: 'a' }, { id: 'b' }] }) }));
jest.mock('@/utils/productDetection', () => ({ enrichForRecipeSearch: (names: string[]) => names.map((name) => ({ name })) }));
jest.mock('@/components/holo/RecipeMessageCard', () => {
  const { Text } = require('react-native');
  return { RecipeMessageCard: ({ content }: { content: string }) => <Text testID="recipe-reader">{content}</Text> };
});

import { MessageBubbleV2 } from '@/components/holo/chatV2/MessageBubbleV2';
import { ChatComposerV2 } from '@/components/holo/chatV2/ChatComposerV2';
import { ExpiringAnswerCard, expiryLabel } from '@/components/holo/chatV2/ExpiringAnswerCard';
import { ShoppingAnswerCard } from '@/components/holo/chatV2/ShoppingAnswerCard';
import { ChatPanelNavigationProvider } from '@/components/holo/chatV2/ChatPanelContext';
import { groupConversationsByDate, shortConversationTime } from '@/components/holo/chatV2/historyDates';

let renderer: TestRenderer.ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  mockNavigate.mockClear();
  mockPopTo.mockClear();
  mockReport.mockClear();
});

// Host nodes only: a testID is copied down through Touchable → Animated → View.
const byId = (id: string) => renderer!.root.findAll((n) => typeof n.type === 'string' && n.props?.testID === id);
const press = (id: string) => {
  const node = renderer!.root.findAll((n) => n.props?.testID === id && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${id}`);
  act(() => node.props.onPress());
};
const leaves = (): string => {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (node == null) return;
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (typeof node === 'object' && 'children' in (node as object)) walk((node as { children: unknown }).children);
  };
  walk(renderer!.toJSON());
  return out.join(' | ');
};

describe('MessageBubbleV2', () => {
  it('user line: own bubble, no Holo disc; Holo line: disc beside the text', () => {
    act(() => {
      renderer = TestRenderer.create(
        <>
          <MessageBubbleV2 message={{ id: 'u1', role: 'user', content: 'What can I cook?' }} />
          <MessageBubbleV2 message={{ id: 'a1', role: 'assistant', content: 'Use the **milk** first.' }} />
        </>
      );
    });
    expect(byId('bubble-user-u1')).toHaveLength(1);
    expect(byId('bubble-holo-a1')).toHaveLength(1);
    const { Image } = require('react-native');
    expect(byId('bubble-user-u1')[0].findAllByType(Image)).toHaveLength(0);
    expect(byId('bubble-holo-a1')[0].findAllByType(Image)).toHaveLength(1);
    expect(leaves()).toContain('milk');
  });

  it('pending answer shows the typing dots and no text; long-press reports an answer', () => {
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'a2', role: 'assistant', content: '', pending: true }} testID="pending" />);
    });
    expect(byId('pending-typing')).toHaveLength(1);
    act(() => renderer!.unmount());

    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'a3', role: 'assistant', content: 'Done.' }} />);
    });
    const pressable = renderer!.root.findAll((n) => typeof n.props.onLongPress === 'function')[0];
    act(() => pressable.props.onLongPress());
    expect(mockReport).toHaveBeenCalledWith(expect.objectContaining({ feature: 'holo', messageId: 'a3' }));
  });

  it('an answer worded from data, not by a model, has no "report AI content" long-press', () => {
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'a5', role: 'assistant', content: '4 products at home.', deterministic: true }} />);
    });
    expect(renderer!.root.findAll((n) => typeof n.props.onLongPress === 'function')).toHaveLength(0);
  });

  it('unknown card types fall through to the legacy renderer', () => {
    const legacy = jest.fn(() => null);
    act(() => {
      renderer = TestRenderer.create(
        <MessageBubbleV2
          message={{ id: 'a4', role: 'assistant', content: 'Keep it in the door.', metadata: { type: 'storage', data: { tips: [] } } }}
          renderLegacyCard={legacy}
        />
      );
    });
    expect(legacy).toHaveBeenCalledTimes(1);
  });
});

describe('ChatComposerV2', () => {
  const base = { value: '', onChangeText: jest.fn(), onSend: jest.fn(), placeholder: 'Ask', isSending: false, sendDisabled: true, testID: 'c' };

  it('draws camera and mic only when a handler is given; send is always there', () => {
    act(() => {
      renderer = TestRenderer.create(<ChatComposerV2 {...base} />);
    });
    expect(byId('c-camera')).toHaveLength(0);
    expect(byId('c-mic')).toHaveLength(0);
    expect(byId('c-send')).toHaveLength(1);
    expect(renderer!.root.findAll((n) => n.props?.testID === 'c-send' && typeof n.props.onPress === 'function')[0].props.disabled).toBe(true);
    act(() => renderer!.unmount());

    const onCameraPress = jest.fn();
    act(() => {
      renderer = TestRenderer.create(<ChatComposerV2 {...base} value="hi" sendDisabled={false} onCameraPress={onCameraPress} onVoicePress={jest.fn()} isRecording recordingDuration={65} />);
    });
    expect(byId('c-mic')).toHaveLength(1);
    press('c-camera');
    expect(onCameraPress).toHaveBeenCalled();
    expect(leaves().replace(/ \| /g, '')).toContain('1:05');
    press('c-send');
    expect(base.onSend).toHaveBeenCalled();
  });

  it('an attached photo takes the camera slot; tapping it removes the photo', () => {
    const onCameraPress = jest.fn();
    const onRemove = jest.fn();
    act(() => {
      renderer = TestRenderer.create(<ChatComposerV2 {...base} onCameraPress={onCameraPress} attachment={{ uri: 'file://plate.jpg', onRemove }} />);
    });
    expect(byId('c-camera')).toHaveLength(0);
    expect(byId('c-attachment')).toHaveLength(1);
    press('c-attachment');
    expect(onRemove).toHaveBeenCalled();
    expect(onCameraPress).not.toHaveBeenCalled();
  });
});

describe('photo in chat', () => {
  const card = {
    type: 'photo_meal',
    preview_id: 'pv-1',
    photo_path: 'u/p.jpg',
    items: [
      { idx: 0, name: 'chicken breast', name_en: 'chicken breast', grams: 120, confidence: 'high', db_source: 'fatsecret', db_ref: 'x', food_name: 'Chicken Breast', inventory_item_id: null, kcal: 198, protein_g: 37, carbs_g: 0, fat_g: 4, presets: [90, 120, 150] },
      { idx: 1, name: 'dressing', name_en: 'dressing', grams: 20, confidence: 'low', db_source: 'unmatched', db_ref: null, food_name: null, inventory_item_id: null, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, presets: [15, 20, 25] },
    ],
    totals: { kcal: 198, protein_g: 37, carbs_g: 0, fat_g: 4 },
    kcal_low: 198,
    kcal_high: 198,
    is_estimate: true,
    expires_in: 900,
  };

  it('the user bubble shows the sent picture, with or without text', () => {
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'u1', role: 'user', content: '', metadata: { image_uri: 'file://plate.jpg' } }} />);
    });
    expect(byId('bubble-user-u1-photo')).toHaveLength(1);
    expect(renderer!.root.findAll((n) => n.type === 'Text')).toHaveLength(0);
  });

  it('the photo_meal card lists the server numbers, marks unmatched rows, and only opens the result screen', () => {
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'h1', role: 'assistant', content: 'I see chicken.', metadata: { type: 'photo_meal', data: { photoMeal: card }, image_uri: 'file://plate.jpg' } }} />);
    });
    const text = leaves();
    expect(text).toContain('chicken breast · photo.pin_grams:{"count":120}');
    expect(text).toContain('holoChatV2.photo.kcal:{"count":198}');
    expect(text).toContain('photo.unmatched');
    press('photo-meal-answer-log');
    expect(mockNavigate).toHaveBeenCalledWith('PhotoMeal', expect.objectContaining({ photoUri: 'file://plate.jpg', preview: expect.objectContaining({ preview_id: 'pv-1', items: card.items }) }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('says where the amounts came from: the photo, or what the user typed', () => {
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'h4', role: 'assistant', content: '', metadata: { type: 'photo_meal', data: { photoMeal: card } } }} />);
    });
    expect(leaves()).toContain('holoChatV2.photo.note');
    expect(leaves()).not.toContain('holoChatV2.photo.note_typed');
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'h5', role: 'assistant', content: '', metadata: { type: 'photo_meal', data: { photoMeal: { ...card, photo_path: null } } } }} />);
    });
    expect(leaves()).toContain('holoChatV2.photo.note_typed');
  });

  it('a row counted as the closest everyday food shows its number as an estimate', () => {
    const estimateCard = {
      ...card,
      items: [{ idx: 0, name: 'pink pickled turnip', name_en: 'pink pickled turnip', grams: 60, confidence: 'low', db_source: 'fatsecret', db_ref: 'fs-p', food_name: 'Pickled Vegetables', inventory_item_id: null, kcal: 18, protein_g: 1, carbs_g: 4, fat_g: 0, presets: [45, 60, 75], estimate: true }],
    };
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'h3', role: 'assistant', content: '', metadata: { type: 'photo_meal', data: { photoMeal: estimateCard } } }} />);
    });
    const text = leaves();
    expect(text).toContain('photo.estimate_kcal:{"count":18}');
    expect(text).not.toContain('photo.unmatched');
  });

  it('shows the likely range and recommended figure under the rows, and the least certain row with its likely grams', () => {
    const estimated = {
      ...card,
      items: [
        { ...card.items[0], grams_min: 100, grams_max: 140, grams_recommended: 121, confidence: 'med' },
        { idx: 1, name: 'feta', name_en: 'feta', grams: 20, confidence: 'low', db_source: 'fatsecret', db_ref: 'fs-f', food_name: 'Feta', inventory_item_id: null, kcal: 53, protein_g: 2.8, carbs_g: 0.8, fat_g: 4.3, presets: [15, 20, 25], grams_min: 10, grams_max: 35, grams_recommended: 22 },
      ],
      totals: { kcal: 251, protein_g: 39.8, carbs_g: 0.8, fat_g: 8.3 },
      range: { kcal_min: 191, kcal_max: 323 },
      recommended: { kcal: 257, protein_g: 40.4, carbs_g: 0.9, fat_g: 8.7 },
    };
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'h6', role: 'assistant', content: '', metadata: { type: 'photo_meal', data: { photoMeal: estimated }, image_uri: 'file://plate.jpg' } }} />);
    });
    const text = leaves();
    expect(text).toContain('holoChatV2.photo.total:{"kcal":251}');
    expect(text).toContain('holoChatV2.photo.likely:{"low":191,"high":323}');
    expect(text).toContain('holoChatV2.photo.recommended:{"kcal":257,"protein":40.4,"carbs":0.9,"fat":8.7}');
    expect(text).toContain('holoChatV2.photo.grams_likely:{"low":10,"high":35}');
    press('photo-meal-answer-log');
    expect(mockNavigate).toHaveBeenCalledWith('PhotoMeal', expect.objectContaining({ preview: expect.objectContaining({ range: estimated.range, recommended: estimated.recommended }) }));
    mockNavigate.mockReset();
    mockPopTo.mockReset();
  });

  it('has no estimate block for a card without a range', () => {
    act(() => {
      renderer = TestRenderer.create(<MessageBubbleV2 message={{ id: 'h7', role: 'assistant', content: '', metadata: { type: 'photo_meal', data: { photoMeal: card } } }} />);
    });
    expect(byId('photo-meal-answer-estimate')).toHaveLength(0);
  });

  it('inside a modal panel the card closes the panel before it opens the result screen', () => {
    const order: string[] = [];
    mockNavigate.mockImplementation(() => order.push('navigate'));
    act(() => {
      renderer = TestRenderer.create(
        <ChatPanelNavigationProvider value={{ beforeNavigate: () => order.push('close') }}>
          <MessageBubbleV2 message={{ id: 'h2', role: 'assistant', content: '', metadata: { type: 'photo_meal', data: { photoMeal: card } } }} />
        </ChatPanelNavigationProvider>
      );
    });
    press('photo-meal-answer-log');
    expect(order).toEqual(['close', 'navigate']);
    mockNavigate.mockReset();
    mockPopTo.mockReset();
  });
});

describe('expiring and shopping answer cards', () => {
  it('expiring: today / tomorrow / days / expired labels', () => {
    const t = (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
    expect(expiryLabel(0, t as never)).toBe('holoCards.expiring.expiresToday');
    expect(expiryLabel(1, t as never)).toBe('holoCards.expiring.expiresTomorrow');
    expect(expiryLabel(3, t as never)).toBe('holoCards.expiring.daysLeft:{"count":3}');
    expect(expiryLabel(-1, t as never)).toBe('home.expiredYesterday');
    expect(expiryLabel(-4, t as never)).toBe('holoCards.expiring.expiredDaysAgo:{"count":4}');
  });

  it('expiring: "Use" opens recipes with that item; "Not now" only hides the card', () => {
    const items = [
      { id: '1', name: 'Milk', days_until_expiry: 0, quantity: 1, unit: 'l' },
      { id: '2', name: 'Spinach', days_until_expiry: 2 },
    ];
    act(() => {
      renderer = TestRenderer.create(<ExpiringAnswerCard items={items} />);
    });
    expect(byId('expiring-answer-row-0')).toHaveLength(1);
    press('expiring-answer-use-1');
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: expect.objectContaining({ selectedItems: expect.any(Array) }) });
    expect(JSON.stringify(mockPopTo.mock.calls[0][1])).toContain('Spinach');

    // "Not now" folds the action row away; the items stay readable.
    press('expiring-answer-not-now');
    expect(byId('expiring-answer-dinner')).toHaveLength(0);
    expect(byId('expiring-answer-row-0')).toHaveLength(1);
    expect(mockPopTo).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shopping: the primary action hands "Name (qty)" lines to the quick-action runner', () => {
    const onQuickAction = jest.fn();
    const shoppingList = {
      groups: [
        { group: 'Dairy', items: [{ name: 'Eggs', qty: '12' }, { name: 'Oat milk', qty: '1 l' }] },
        { group: 'Veg', items: [{ name: 'Spinach' }] },
      ],
    };
    act(() => {
      renderer = TestRenderer.create(<ShoppingAnswerCard shoppingList={shoppingList} onQuickAction={onQuickAction} />);
    });
    press('shopping-answer-add');
    expect(onQuickAction).toHaveBeenCalledWith(
      expect.objectContaining({ run: { kind: 'add_to_shopping', items: ['Eggs (12)', 'Oat milk (1 l)', 'Spinach'] } })
    );
    press('shopping-answer-review');
    expect(onQuickAction).toHaveBeenLastCalledWith(expect.objectContaining({ run: { kind: 'navigate', target: 'shopping' } }));
  });

  it('shopping: amounts read in the app language; one it cannot read is shown as sent', () => {
    const shoppingList = {
      groups: [{ group: '', items: [{ name: 'Eggplant', qty: '300 g' }, { name: 'Eggs', qty: '2 pcs' }, { name: 'Butter', qty: '1 пачка' }] }],
    };
    act(() => {
      renderer = TestRenderer.create(<ShoppingAnswerCard shoppingList={shoppingList} onQuickAction={jest.fn()} />);
    });
    const shown = JSON.stringify(renderer.toJSON());
    expect(shown).toContain('Eggplant · 300 g');
    expect(shown).toContain('Eggs · 2 unit:pcs');
    expect(shown).toContain('Butter · 1 пачка');
  });

  it('shopping: a cached answer without groups renders nothing instead of crashing', () => {
    const cached = { count: 2, items: [{ name: 'Milk' }] } as any;
    act(() => {
      renderer = TestRenderer.create(<ShoppingAnswerCard shoppingList={cached} onQuickAction={jest.fn()} />);
    });
    expect(renderer.toJSON()).toBeNull();
  });
});

describe('Your chats: date buckets', () => {
  const now = new Date(2026, 9, 9, 18, 0, 0); // Fri 9 Oct 2026
  const at = (d: Date) => d.toISOString();

  it('today / this week / earlier, in that order, empty buckets left out', () => {
    const today = { id: 't', lastMessageAt: at(new Date(2026, 9, 9, 8, 5)) };
    const wed = { id: 'w', lastMessageAt: at(new Date(2026, 9, 7, 12, 0)) };
    const old = { id: 'o', lastMessageAt: at(new Date(2026, 8, 20, 12, 0)) };
    expect(groupConversationsByDate([old, today, wed], now).map((s) => [s.key, s.conversations.map((c) => c.id)])).toEqual([
      ['today', ['t']],
      ['week', ['w']],
      ['earlier', ['o']],
    ]);
    expect(groupConversationsByDate([wed], now).map((s) => s.key)).toEqual(['week']);
  });

  it('row time: clock today, weekday this week, date before that', () => {
    expect(shortConversationTime(at(new Date(2026, 9, 9, 8, 5)), 'en-GB', now)).toMatch(/^0?8:05/);
    expect(shortConversationTime(at(new Date(2026, 9, 7, 12, 0)), 'en-GB', now)).toBe('Wed');
    expect(shortConversationTime(at(new Date(2026, 8, 20, 12, 0)), 'en-GB', now)).toBe('20 Sept');
    expect(shortConversationTime('garbage', 'en-GB', now)).toBe('');
  });
});
