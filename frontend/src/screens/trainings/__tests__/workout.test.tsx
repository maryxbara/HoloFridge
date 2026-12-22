import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack }),
  useRoute: () => ({ params: { plan: mockPlan, day: 0 } }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: any) => (o ? `${k}:${JSON.stringify(o)}` : k), i18n: { language: 'ua' } }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark' } }) }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: any) => children }));
jest.mock('expo-haptics', () => ({ selectionAsync: () => Promise.resolve(), notificationAsync: () => Promise.resolve(), NotificationFeedbackType: {} }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => undefined }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/kcal/useKcalStore', () => ({ useKcalStore: (sel: any) => sel({ goal: null }) }));
const mockAdd = jest.fn();
jest.mock('@/health/workouts', () => ({ bodyFromGoal: () => null, workoutKcal: () => null, useWorkoutLog: (sel: any) => sel({ add: mockAdd }) }));
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  const C = (p: any) => <View {...p} />;
  return { __esModule: true, default: C, Svg: C, Path: C, Circle: C, Rect: C, Line: C, Polyline: C, Defs: C, RadialGradient: C, Stop: C };
});

const mockPlan = {
  id: 'tp',
  goal: 'strength',
  level: 'beginner',
  place: 'bodyweight',
  days_per_week: 3,
  weeks: 8,
  days: [{ kind: 'full', minutes: 30, items: [{ ref: 'ex_147', name: 'Spanish squat', sets: 3, reps: '8', rest_s: 60 }, { ref: 'ex_011', name: 'Glute bridge', sets: 3, reps: '10', rest_s: 60 }] }],
};

import WorkoutScreen from '../WorkoutScreen';

const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = (r: TestRenderer.ReactTestRenderer, id: string) => {
  let n: any = r.root.findAll((x) => x.props.testID === id)[0];
  while (n && !n.props.onPress) n = n.parent;
  act(() => n.props.onPress());
};

jest.useFakeTimers();

describe('WorkoutScreen (G2)', () => {
  it('names exercises in the app language, ticks them with Next, Finish goes back', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<WorkoutScreen />);
    });
    expect(texts(r)).toContain('Сідничний міст');
    press(r, 'workout-next');
    press(r, 'workout-next');
    expect(texts(r).some((s) => s.startsWith('trainings.of:{"done":2'))).toBe(true);
    press(r, 'workout-next');
    expect(mockGoBack).toHaveBeenCalled();
    act(() => r.unmount());
  });
});
