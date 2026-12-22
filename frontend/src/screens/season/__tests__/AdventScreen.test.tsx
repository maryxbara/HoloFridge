import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), popTo: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k) }) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(() => Promise.resolve()), notificationAsync: jest.fn(() => Promise.resolve()), ImpactFeedbackStyle: { Light: 'l' }, NotificationFeedbackType: { Warning: 'w' } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/season/SnowLayer', () => ({ SnowLayer: () => null }));

import { AdventScreen } from '../AdventScreen';
import { useAdventStore } from '@/season/advent';

describe('AdventScreen', () => {
  it('shows today and opens its task, marking the door', async () => {
    const now = new Date(2026, 11, 3, 10);
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<AdventScreen now={now} />);
    });
    // A future door stays shut and says when it opens.
    act(() => {
      r.root.findByProps({ testID: 'advent-door-4' }).props.onPress();
    });
    expect(JSON.stringify(r.root.findByProps({ testID: 'advent-locked' }).findAllByType('Text' as any).map((x) => x.props.children))).toContain('advent.locked');
    const task = r.root.findByProps({ testID: 'advent-task' });
    const copy = JSON.stringify(task.findAllByType('Text' as any).map((x) => x.props.children));
    expect(copy).toContain('advent.door_3_title');
    // 26 Nov 2026 (design B): the story sits under the card.
    expect(JSON.stringify(r.root.findByProps({ testID: 'advent-story' }).props.children)).toContain('advent.door_3_story');
    expect(copy).toContain('advent.door_3_task');
    act(() => {
      r.root.findByProps({ testID: 'advent-open' }).props.onPress();
    });
    // 2 Dec 2026: the button opens Holo's ritual guide first; its last button opens the place.
    expect(mockNav.navigate).not.toHaveBeenCalled();
    act(() => {
      r.root.findByProps({ testID: 'advent-guide-step-1' }).props.onPress();
    });
    act(() => {
      r.root.findByProps({ testID: 'advent-guide-go' }).props.onPress();
    });
    // 14 Dec 2026: the place opens once the guide sheet has closed (no black page under it).
    await act(async () => {
      await new Promise((done) => setTimeout(done, 750));
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('ChristmasRecipes', undefined); // day 3: orange & cinnamon ritual (1 Dec 2026)
    expect(useAdventStore.getState().done).toEqual([3]);
  });
});
