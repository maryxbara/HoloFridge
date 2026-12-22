jest.mock('@/utils/storage', () => ({
  zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
}));
jest.mock('../tourPersistence', () => ({
  fetchServerSeenSteps: jest.fn(async () => []),
  pushServerSeenSteps: jest.fn(async () => undefined),
}));
let mockPresent: (id: string) => boolean = () => true;
jest.mock('../anchorRegistry', () => ({ hasAnchor: (id: string) => mockPresent(id) }));
jest.mock('@/store/useSubscriptionStore', () => ({
  useSubscriptionStore: { getState: () => ({ planId: 'premium' }) },
}));

import type { TourStep } from '../types';
import { HOME_LEAD_STEP_IDS, TOUR_STEPS } from '../steps';
import { batchForVisit, STEPS_PER_VISIT, unseenStepsForPage } from '../logic';
import { useTourStore } from '../useTourStore';

const fixture = (ids: string[]): TourStep[] =>
  ids.map((id, order) => ({ id, pageId: 'home', targetElementId: `t.${id}`, order, availableInPlans: ['free', 'standard', 'premium'] }));

describe('batchForVisit', () => {
  const steps = fixture(['a', 'b', 'c', 'd', 'e']);

  it('takes the first three on-screen steps in order', () => {
    expect(batchForVisit(steps, () => true).map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(batchForVisit(steps, (s) => s.id !== 'b').map((s) => s.id)).toEqual(['a', 'c', 'd']);
    expect(STEPS_PER_VISIT).toBe(3);
  });

  it('shows only the lead steps while any of them is unseen', () => {
    expect(batchForVisit(steps, () => true, ['d', 'e']).map((s) => s.id)).toEqual(['d', 'e']);
    expect(batchForVisit(steps, (s) => s.id !== 'd', ['d']).map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('is empty when nothing is on screen', () => {
    expect(batchForVisit(steps, () => false)).toEqual([]);
  });
});

/** Walk the active chapter to its end with Next; returns the ids shown. */
function finishChapter(): string[] {
  const shown: string[] = [];
  for (let guard = 0; guard < 20 && useTourStore.getState().active; guard += 1) {
    const a = useTourStore.getState().active!;
    shown.push(a.stepIds[a.index]);
    useTourStore.getState().advance();
  }
  return shown;
}

/** A cold start: the persisted seen set survives, the session list does not. */
function relaunch() {
  useTourStore.setState({ pagesShownThisSession: [], active: null });
}

describe('guide pacing (store)', () => {
  const homeIds = unseenStepsForPage(TOUR_STEPS, 'premium', 'home', new Set()).map((s) => s.id);

  beforeEach(() => {
    mockPresent = () => true;
    useTourStore.getState().reset();
    useTourStore.setState({ initialized: true, userKey: 'u1', lastPlanId: 'premium' });
  });

  it('Home has 16 unseen steps on a new Premium account', () => {
    expect(homeIds).toHaveLength(16);
  });

  it('shows the Academy three first, nothing more this launch, then the fridge three, then the next three', () => {
    useTourStore.getState().maybeStartChapter('home');
    expect(finishChapter()).toEqual(HOME_LEAD_STEP_IDS.slice(0, 3));
    expect(HOME_LEAD_STEP_IDS.slice(0, 3)).toEqual(['home.academy', 'home.academyLesson', 'home.academyCertificates']);

    useTourStore.getState().maybeStartChapter('home');
    expect(useTourStore.getState().active).toBeNull();

    relaunch();
    useTourStore.getState().maybeStartChapter('home');
    expect(finishChapter()).toEqual(['home.fridgeOverview', 'home.holo', 'home.quickActions']);

    relaunch();
    useTourStore.getState().maybeStartChapter('home');
    expect(finishChapter()).toEqual(homeIds.slice(6, 9));
  });

  it('counts a page as shown only once a chapter actually starts', () => {
    mockPresent = () => false;
    useTourStore.getState().maybeStartChapter('home');
    expect(useTourStore.getState().active).toBeNull();
    mockPresent = () => true;
    useTourStore.getState().maybeStartChapter('home');
    expect(useTourStore.getState().active?.stepIds).toEqual(HOME_LEAD_STEP_IDS.slice(0, 3));
  });

  it('leaving mid-chapter keeps the rest for a later launch', () => {
    useTourStore.getState().maybeStartChapter('home');
    useTourStore.getState().advance();
    useTourStore.getState().endChapter();
    useTourStore.getState().maybeStartChapter('home');
    expect(useTourStore.getState().active).toBeNull();
    relaunch();
    useTourStore.getState().maybeStartChapter('home');
    expect(finishChapter()).toEqual(HOME_LEAD_STEP_IDS.slice(1, 4));
  });

  it('Restart guide replays from the start right away, with the same pacing', () => {
    useTourStore.getState().maybeStartChapter('home');
    finishChapter();
    relaunch();
    useTourStore.getState().maybeStartChapter('home');
    finishChapter();

    useTourStore.getState().restartCurrentPlan();
    useTourStore.getState().maybeStartChapter('home');
    expect(finishChapter()).toEqual(HOME_LEAD_STEP_IDS.slice(0, 3));
    useTourStore.getState().maybeStartChapter('home');
    expect(useTourStore.getState().active).toBeNull();
  });

  it('Skip tour still ends everything', () => {
    useTourStore.getState().maybeStartChapter('home');
    useTourStore.getState().skipTour();
    relaunch();
    useTourStore.getState().maybeStartChapter('home');
    expect(useTourStore.getState().active).toBeNull();
  });
});
