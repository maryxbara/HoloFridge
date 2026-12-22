jest.mock('@/features/tour/useTourStore', () => ({ useTourStore: { getState: jest.fn(), setState: jest.fn() } }));
jest.mock('../progress', () => ({ useFirstWeek: jest.fn() }));

import { ACADEMY_TOUR_STEP_IDS, GUIDE_V2_STEP_IDS, HOME_TOUR_STEP_IDS, homeTourIdsToMark } from '../homeTour';
import { TOUR_STEPS } from '@/features/tour/steps';
import { unseenStepsForPage } from '@/features/tour/logic';

const now = new Date('2026-11-04T10:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();

describe('Home hand tour', () => {
  it('opens the Home chapter on every plan, before the older Home steps', () => {
    for (const plan of ['free', 'standard', 'premium'] as const) {
      expect(unseenStepsForPage(TOUR_STEPS, plan, 'home', new Set()).slice(0, 6).map((s) => s.id)).toEqual([...HOME_TOUR_STEP_IDS]);
      expect(HOME_TOUR_STEP_IDS.slice(0, 3)).toEqual([...ACADEMY_TOUR_STEP_IDS]);
    }
  });

  it('leaves new accounts alone and marks the steps seen once for older ones', () => {
    expect(homeTourIdsToMark(daysAgo(2), [], now)).toEqual([]);
    expect(homeTourIdsToMark(daysAgo(30), ['home.holo', ...ACADEMY_TOUR_STEP_IDS, 'firstweek.guide_v2_baseline', 'firstweek.academy_tour_baseline'], now)).toEqual(['home.fridgeOverview', 'home.quickActions', 'firstweek.home_tour_baseline']);
    expect(homeTourIdsToMark(daysAgo(30), ['firstweek.home_tour_baseline', 'firstweek.guide_v2_baseline', 'firstweek.academy_tour_baseline'], now)).toEqual([]);
  });

  it('an older account that saw the Home tour before the Academy steps gets them marked seen, never shown', () => {
    expect(homeTourIdsToMark(daysAgo(30), ['firstweek.home_tour_baseline', 'firstweek.guide_v2_baseline'], now)).toEqual([...ACADEMY_TOUR_STEP_IDS, 'firstweek.academy_tour_baseline']);
    expect(homeTourIdsToMark(daysAgo(3), ['firstweek.home_tour_baseline', 'firstweek.guide_v2_baseline'], now)).toEqual([]);
  });
});

describe('Full-app guide baseline', () => {
  it('names only real tour steps', () => {
    const ids = new Set(TOUR_STEPS.map((s) => s.id));
    expect(GUIDE_V2_STEP_IDS.filter((id) => !ids.has(id))).toEqual([]);
  });

  it('marks every new guide step seen for accounts past their first week, in one batch ending with the marker', () => {
    const ids = homeTourIdsToMark(daysAgo(30), ['firstweek.home_tour_baseline', 'firstweek.academy_tour_baseline'], now);
    expect(ids).toEqual([...GUIDE_V2_STEP_IDS, 'firstweek.guide_v2_baseline']);
    expect(homeTourIdsToMark(daysAgo(6), [], now)).toEqual([]);
  });

  it('marks both sets for an older account that has neither marker', () => {
    const ids = homeTourIdsToMark(daysAgo(30), [], now);
    expect(ids.slice(-3)).toEqual(['firstweek.home_tour_baseline', 'firstweek.guide_v2_baseline', 'firstweek.academy_tour_baseline']);
    expect(ids).toEqual(expect.arrayContaining([...HOME_TOUR_STEP_IDS, ...GUIDE_V2_STEP_IDS]));
  });
});
