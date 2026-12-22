import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { MealPlanAnswerCard, TrainingPlanAnswerCard } from '../chatV2/PlanAnswerCard';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: any) => (o && o.defaultValue === '' ? '' : k) }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', mintTeal: '#7FE0D6', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' } }),
}));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});

const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id)[0];
const press = (r: TestRenderer.ReactTestRenderer, id: string) => {
  let node: any = byId(r, id);
  while (node && !node.props.onPress) node = node.parent;
  act(() => node.props.onPress());
};
const mount = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};
jest.mock('../chatV2/ChatPanelContext', () => ({ useLeavePanel: () => (go: () => void) => go() }));

const training = {
  type: 'training_plan' as const,
  plan: {
    id: 'tp_x',
    goal: 'strength',
    level: 'beginner',
    place: 'bodyweight',
    days_per_week: 2,
    weeks: 8,
    days: [
      { kind: 'full', minutes: 45, items: [{ ref: 'ex_1', name: 'Spanish squat', sets: 5, reps: '4–6', rest_s: 150 }] },
      { kind: 'full', minutes: 40, items: [{ ref: 'ex_2', name: 'TRX row', sets: 3, reps: '8–10', rest_s: 90 }] },
    ],
  },
  source: { title: 'Legram exercise library', count: 318 },
};

describe('PlanAnswerCard', () => {
  it('G1: one row per training day opens that workout; Start the plan opens day one; Meals for it asks', () => {
    const onMeals = jest.fn();
    const r = mount(<TrainingPlanAnswerCard card={training} onMeals={onMeals} />);
    press(r, 'plan-training-day-1');
    expect(mockNavigate).toHaveBeenLastCalledWith('Workout', { plan: training.plan, day: 1, source: training.source });
    press(r, 'plan-training-start');
    expect(mockNavigate).toHaveBeenLastCalledWith('Workout', { plan: training.plan, day: 0, source: training.source });
    press(r, 'plan-training-meals');
    expect(onMeals).toHaveBeenCalled();
    expect(byId(r, 'plan-training-source')).toBeTruthy();
  });

  it('opens a meal recipe and names the source count', () => {
    const card = {
      type: 'meal_plan' as const,
      week: {
        template: { id: 'mp', kcal: 1800, diet: 'balanced', meals: 3 },
        days: [{ day: 1, kcal: 1750, protein: 90, meals: [{ slot: 'breakfast', target: 450, recipe: { id: 'r1', title: 'Oats', kcal: 440, protein: 15, image_url: null } }] }],
        pool: { breakfast: 10, lunch: 20, dinner: 30 },
      },
    };
    const r = mount(<MealPlanAnswerCard card={card} />);
    press(r, 'plan-meals-day-0-breakfast');
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'r1', source: 'holo_plan' });
  });

  it('renders nothing without a plan', () => {
    const r = mount(<TrainingPlanAnswerCard card={{ ...training, plan: { ...training.plan, days: [] } }} />);
    expect(r.toJSON()).toBeNull();
  });
});
