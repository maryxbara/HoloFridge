/**
 * A lesson from the coach (coach_lesson, off by default): the newest
 * "academy_lesson" card the trainer sent and the client has not acted on, shown
 * first on Home's Academy card as "From your coach" while that lesson can be
 * opened, and opening that exact lesson.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', deepTurquoise: '#32C0B5', luxuryBlack: '#000', cardBorder: '#222' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: false })) } }));
let mockFlags: Record<string, boolean> = {};
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => mockFlags, isFeatureEnabled: (k: string) => mockFlags[k] !== false }));

import type { ThreadMessage, ThreadState } from '@/services/trainerApi';
import type { V3LevelView } from '@/academy/v3/types';
import { assignedLesson, coachLessonCard, coachLessonOn } from '@/academy/v3/coachLesson';
import { AcademyHomeCardView, openAcademyCard } from '@/components/academy/AcademyHomeCard';

const en = require('@/i18n/locales/en.json');
const ua = require('@/i18n/locales/ua.json');

const msg = (m: Partial<ThreadMessage>): ThreadMessage =>
  ({ id: 'm', btMessageId: 'b', sender: 'trainer', kind: 'card', cardType: 'academy_lesson', body: { lesson_id: 'ks1-3-2' }, replyToBtId: null, clientAction: null, delivery: 'sent', createdAt: '', readAt: null, ...m }) as ThreadMessage;
const thread = (messages: ThreadMessage[], link: unknown = { trainerName: 'Anna' }) => ({ link, threadId: 't', btThreadId: 'bt', unreadCount: 0, messages }) as unknown as ThreadState;

beforeEach(() => {
  mockFlags = {};
});

describe('coach lesson', () => {
  it('is off unless the server flag is true', () => {
    expect(coachLessonOn()).toBe(false);
    mockFlags = { coach_lesson: false };
    expect(coachLessonOn()).toBe(false);
    mockFlags = { coach_lesson: true };
    expect(coachLessonOn()).toBe(true);
  });

  it('reads the newest lesson card from the trainer, not acted on, with a real lesson id', () => {
    expect(assignedLesson(thread([msg({})]))).toEqual({ lessonId: 'ks1-3-2', track: 'kitchen', level: 'easy' });
    expect(assignedLesson(thread([msg({}), msg({ body: { lesson_id: 'sp2-10-5' } })]))).toEqual({ lessonId: 'sp2-10-5', track: 'sport', level: 'middle' });
    expect(assignedLesson(thread([msg({ clientAction: 'dismissed' })]))).toBeNull();
    expect(assignedLesson(thread([msg({ sender: 'client' })]))).toBeNull();
    expect(assignedLesson(thread([msg({ cardType: 'recipe' })]))).toBeNull();
    for (const lesson_id of ['ks1-3-6', 'xx1-1-1', 'ks5-1-1', 1]) expect(assignedLesson(thread([msg({ body: { lesson_id } })]))).toBeNull();
    expect(assignedLesson(thread([msg({})], null))).toBeNull();
    expect(assignedLesson(null)).toBeNull();
  });

  it('shows the lesson only while it can be opened', () => {
    const view = (state: string) =>
      ({ units: [{ title: 'Heat', lessons: [{ id: 'ks1-3-1', state: 'done' }, { id: 'ks1-3-2', state }] }] }) as unknown as V3LevelView;
    expect(coachLessonCard(view('open'), 'ks1-3-2')).toEqual({ kind: 'lesson', lessonId: 'ks1-3-2', unit: 'Heat', n: 2, total: 2, started: false });
    for (const state of ['done', 'locked', 'premium']) expect(coachLessonCard(view(state), 'ks1-3-2')).toBeNull();
    expect(coachLessonCard(view('open'), 'ks1-4-1')).toBeNull();
    expect(coachLessonCard(null, 'ks1-3-2')).toBeNull();
  });

  it('reads "From your coach" on the card and opens that exact lesson', () => {
    const card = { kind: 'lesson' as const, lessonId: 'ks1-3-2', unit: 'Heat', n: 2, total: 2, started: false };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AcademyHomeCardView m={{ card, fromCoach: true, streak: null, xp: 0, day: 21 }} onPress={jest.fn()} />);
    });
    expect(JSON.stringify(tree.toJSON())).toContain('HOME.ACADEMY.FROM_COACH');
    act(() => {
      tree.update(<AcademyHomeCardView m={{ card, streak: null, xp: 0, day: 21 }} onPress={jest.fn()} />);
    });
    expect(JSON.stringify(tree.toJSON())).not.toContain('FROM_COACH');
    const navigation = { navigate: jest.fn() };
    openAcademyCard(navigation, card);
    expect(navigation.navigate).toHaveBeenCalledWith('AcademyV3Lesson', { lessonId: 'ks1-3-2' });
  });

  it('has EN and UA copy, periods only', () => {
    expect(en.home.academy.from_coach).toBe('From your coach');
    expect(ua.home.academy.from_coach).toEqual(expect.any(String));
    expect(`${en.home.academy.from_coach}${ua.home.academy.from_coach}`).not.toMatch(/!/);
  });
});
