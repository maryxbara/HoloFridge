/**
 * Knowledge games: a card's three questions (pick, fact or myth, sort), then
 * Holo with the XP the server paid.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { goBack: jest.fn(), navigate: jest.fn() };
jest.mock('@/components/academy/LessonReward', () => {
  const { View, Text, TouchableOpacity } = require('react-native');
  return {
    LessonReward: (p: any) => (
      <View testID={p.testID}>
        <Text>{p.title}</Text>
        {p.xp ? <Text testID={p.xpTestID}>{p.xpText ?? String(p.xp)}</Text> : null}
        {p.extra}
        <TouchableOpacity testID={p.ctaTestID ?? `button-${p.cta}`} onPress={p.onCta}><Text>{p.cta}</Text></TouchableOpacity>
        {p.secondary ? <TouchableOpacity testID={`button-${p.secondary.label}`} onPress={p.secondary.onPress}><Text>{p.secondary.label}</Text></TouchableOpacity> : null}
      </View>
    ),
  };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: { sectionKey: 'second_life', title: 'Second life', slug: 'sl-stale-bread' } }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(() => Promise.resolve()), notificationAsync: jest.fn(() => Promise.resolve()), NotificationFeedbackType: { Success: 's', Warning: 'w' } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/screens/academy/AcademyTracksScreen', () => ({ V3LoadFailed: () => null }));
jest.mock('@/academy/articles/covers', () => ({ coverFor: () => null }));
jest.mock('@/academy/outbox', () => ({ newKey: () => 'k1' }));
jest.mock('@/academy/lesson', () => ({ localDate: () => '2026-11-24' }));
const L = (en: string) => ({ en });
const mockCard = {
  id: '1', section_key: 'second_life', slug: 'sl-stale-bread', order: 1, title: L('Stale bread'), body: { lead: L(''), point: [], apply: [], important: null }, action: { kind: 'route', label: L('') }, sources: [], cover_url: null, hide_when_kcal_off: false,
  game: {
    xp: { base: 10, perCorrect: 2 },
    questions: [
      { type: 'pick', q: L('Dry bread is perfect for…'), options: [L('Croutons'), L('A sandwich'), L('The bin')], answer: 0, why: L('Croutons.') },
      { type: 'tf', q: L('Cut off the mould.'), answer: false, why: L('Whole loaf goes.') },
      { type: 'split', bins: [L('Use'), L('Bin')], items: [{ label: L('Dry crust'), bin: 0 }, { label: L('Hard slices'), bin: 0 }, { label: L('Green fuzz'), bin: 1 }, { label: L('White fuzz'), bin: 1 }] },
    ],
  },
};
const mockPost = jest.fn();
jest.mock('@/academy/articles/api', () => ({
  pick: (l: { en: string } | null) => (l ? l.en : ''),
  gameXp: () => 10,
  fetchArticles: jest.fn(async () => [mockCard]),
  postKnowledgeComplete: (...a: unknown[]) => mockPost(...a),
}));

import { KnowledgeGameScreen } from '../KnowledgeGameScreen';

let tree: TestRenderer.ReactTestRenderer;
const all = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function');
const press = async (id: string) => act(async () => all(id)[0].props.onPress());
afterEach(() => act(() => tree?.unmount()));

it('plays the three questions and shows the XP the server paid', async () => {
  mockPost.mockResolvedValue({ ok: true, data: { slug: 'sl-stale-bread', xp: 16, already: false } });
  await act(async () => {
    tree = TestRenderer.create(<KnowledgeGameScreen />);
  });
  await press('knowledge-game-option-0');
  await press('knowledge-game-next');
  await press('knowledge-game-myth');
  await press('knowledge-game-next');
  for (let k = 0; k < 4; k++) {
    const label = tree.root.findAll((n) => n.props.testID === 'knowledge-game-item')[0].findAll((n) => typeof n.props.children === 'string')[0].props.children as string;
    await press(label.includes('fuzz') ? 'knowledge-game-bin-1' : 'knowledge-game-bin-0');
  }
  await press('knowledge-game-next');
  expect(mockPost).toHaveBeenCalledWith({ slug: 'sl-stale-bread', correct: 3, date: expect.any(String) }, 'k1');
  const xp = tree.root.findAll((n) => n.props.testID === 'knowledge-game-xp')[0];
  expect(xp.props.children).toBe('academy.game.xp{"xp":16}');
});
