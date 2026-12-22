/**
 * The Coach Line shared-item card: a label per type, one meta line, "View"
 * until added (the whole card opens the preview), then a non-pressable
 * "Added". Shopping counts are plural strings in both card styles. A lesson
 * card draws only with coach_lesson on.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';

let mockLesson = false;
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k),
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#ccc', textTertiary: '#888', deepTurquoise: '#32C0B5', cardBorder: '#222', glowTurquoise: '#40E0D0' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/academy/v3/coachLesson', () => ({ COACH_LESSON_CARD: 'academy_lesson', coachLessonOn: () => mockLesson }));

import { TrainerLineCard } from '../TrainerLineCard';
import { TrainerThreadCard } from '../TrainerThreadCard';
import type { ThreadMessage } from '@/services/trainerApi';

const card = (cardType: string, body: Record<string, unknown>, clientAction: string | null = null) =>
  ({
    id: 'm1', btMessageId: 'bt1', sender: 'trainer', kind: 'card', cardType, body,
    replyToBtId: null, clientAction, delivery: 'sent', createdAt: '2026-11-14T10:00:00Z', readAt: null,
  }) as unknown as ThreadMessage;

const mount = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(el); });
  return r;
};
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

beforeEach(() => { mockLesson = false; });

describe('TrainerLineCard', () => {
  it('shows a recipe with its label, title, meta and a View chip that opens the preview', () => {
    const onPreview = jest.fn();
    const r = mount(
      <TrainerLineCard message={card('recipe', { title: 'Salmon bowl', minutes: 20, protein_g: 35 })} onPreview={onPreview} />,
    );
    expect(texts(r)).toEqual(expect.arrayContaining([
      'TRAINER.CARD.LABEL.RECIPE',
      'Salmon bowl',
      'trainer.card.metaRecipe{"minutes":20,"protein":35}',
      'trainer.card.view',
    ]));
    act(() => r.root.findByType(TouchableOpacity).props.onPress());
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it('counts shopping items with the plural key', () => {
    const r = mount(
      <TrainerLineCard message={card('shopping_items', { items: [{ name: 'Oats' }, { name: 'Milk' }] })} onPreview={jest.fn()} />,
    );
    expect(texts(r)).toEqual(expect.arrayContaining(['TRAINER.CARD.LABEL.SHOPPING', 'Oats', 'trainer.card.items{"count":2}']));
  });

  it('shows "Added" once acted on, and is no longer pressable', () => {
    const r = mount(<TrainerLineCard message={card('recipe', { title: 'Bowl' }, 'added')} onPreview={jest.fn()} />);
    expect(r.root.findAllByProps({ testID: 'trainer-line-card-added' }).length).toBeGreaterThan(0);
    expect(r.root.findAllByType(TouchableOpacity)).toHaveLength(0);
    expect(texts(r)).not.toContain('trainer.card.view');
  });

  it('draws a lesson only with coach_lesson on', () => {
    const lesson = card('academy_lesson', { lesson_id: 'fh1-1-1', title: 'Cold chain' });
    expect(mount(<TrainerLineCard message={lesson} onPreview={jest.fn()} />).toJSON()).toBeNull();
    mockLesson = true;
    const r = mount(<TrainerLineCard message={lesson} onPreview={jest.fn()} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['TRAINER.CARD.LABEL.LESSON', 'Cold chain']));
  });

  it('has no "From your trainer" footer', () => {
    const r = mount(<TrainerLineCard message={card('recipe', { title: 'Bowl' })} onPreview={jest.fn()} />);
    expect(texts(r)).not.toContain('trainer.card.from');
  });
});

describe('TrainerThreadCard (coach_line off)', () => {
  it('counts shopping items with the plural key, not English text', () => {
    const r = mount(
      <TrainerThreadCard message={card('shopping_items', { items: [{ name: 'Oats' }, { name: 'Milk' }, { name: 'Eggs' }] })} onPreview={jest.fn()} />,
    );
    expect(texts(r)).toContain('trainer.card.items{"count":3}');
    expect(texts(r)).not.toContain('3 items');
  });
});
