/**
 * Cancellation survey: asked once, answer stored with the right source, a skip
 * counts as asked, Manage subscription ends on the store's page, and nothing
 * here touches the plan.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockFetchSurveySubscription = jest.fn();
const mockSubmit = jest.fn();
const mockOpenStore = jest.fn();
const mockToastSuccess = jest.fn();
const mockSetPlan = jest.fn();
const mockSubscriptionState: { planId: string; setPlan: jest.Mock } = { planId: 'premium', setPlan: mockSetPlan };
const mockFeedbackState: { surveyVisible: boolean; activeType: string | null } = { surveyVisible: false, activeType: null };
const mockTourState: { active: object | null } = { active: null };
const mockAuthState: { session: { access_token: string } | null } = { session: { access_token: 'token' } };

jest.mock('@/services/cancellationSurveyService', () => ({
  CANCELLATION_REASONS: ['too_expensive', 'not_used_enough', 'adding_takes_time', 'missing_feature', 'something_broke', 'only_trying', 'other'],
  fetchSurveySubscription: (...args: unknown[]) => mockFetchSurveySubscription(...args),
  submitCancellationFeedback: (...args: unknown[]) => mockSubmit(...args),
}));
jest.mock('@/services/purchaseService', () => ({
  openStoreSubscriptions: (...args: unknown[]) => mockOpenStore(...args),
}));
jest.mock('@/store/useSubscriptionStore', () => ({
  useSubscriptionStore: { getState: () => mockSubscriptionState },
}));
jest.mock('@/store/useFeedbackStore', () => ({
  useFeedbackStore: { getState: () => mockFeedbackState },
}));
jest.mock('@/features/tour/useTourStore', () => ({
  useTourStore: { getState: () => mockTourState },
}));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: (selector: (s: typeof mockAuthState) => unknown) => selector(mockAuthState),
}));
jest.mock('@/navigation/navigationRef', () => ({ navigationRef: { isReady: () => false, navigate: jest.fn() } }));
jest.mock('@/store/useHoloToastStore', () => ({
  holoToast: { success: (...args: unknown[]) => mockToastSuccess(...args) },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', deepTurquoise: '#32C0B5' } }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('@/components/ui/Modal', () => ({
  Modal: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/components/ui/KeyboardAvoidingView', () => {
  const { View } = require('react-native');
  return { KeyboardAvoidingView: View };
});
jest.mock('@/components/ui/TextInput', () => {
  const { TextInput } = require('react-native');
  return { TextInput };
});
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/components/ui/HoloEmoji', () => ({ HoloEmoji: () => null }));

import { CancellationSurvey, OPEN_CHECK_DELAY_MS } from '../CancellationSurvey';
import { useCancellationSurveyStore } from '@/store/useCancellationSurveyStore';

const RENEWAL_OFF = { active: true, autoRenew: false, productId: 'com.holofridge.app.premium.monthly', currentPeriodEnd: '2026-11-20T00:00:00.000Z', feedbackThisPeriod: false };

let renderer: TestRenderer.ReactTestRenderer | null = null;

function render() {
  act(() => {
    renderer = TestRenderer.create(<CancellationSurvey />);
  });
  return renderer!;
}

const sheet = () => renderer!.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'cancellation-survey');
const press = (testID: string) => act(() => {
  renderer!.root.find((n) => n.props.testID === testID && typeof n.props.onPress === 'function').props.onPress();
});
const button = (testID: string) => renderer!.root.find((n) => n.props.testID === testID && typeof n.props.onPress === 'function');
const finishAnimation = () => act(() => {
  jest.advanceTimersByTime(1000);
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSubscriptionState.planId = 'premium';
  mockFeedbackState.surveyVisible = false;
  mockFeedbackState.activeType = null;
  mockTourState.active = null;
  mockAuthState.session = { access_token: 'token' };
  mockFetchSurveySubscription.mockResolvedValue(RENEWAL_OFF);
  mockSubmit.mockResolvedValue(true);
  mockOpenStore.mockResolvedValue(undefined);
  useCancellationSurveyStore.getState().reset();
});

afterEach(() => {
  if (renderer) act(() => renderer!.unmount());
  renderer = null;
  jest.useRealTimers();
});

describe('on app open (renewal turned off in the store settings)', () => {
  it('shows the sheet with the store-settings title after the open delay', async () => {
    render();
    expect(sheet()).toHaveLength(0);

    await act(async () => {
      jest.advanceTimersByTime(OPEN_CHECK_DELAY_MS);
    });

    expect(sheet()).toHaveLength(1);
    expect(useCancellationSurveyStore.getState().source).toBe('store_settings');
    expect(JSON.stringify(renderer!.toJSON())).toContain('You turned off renewal — what could Holo Fridge do better?');
  });

  it('is shown once: a second app open in the same session does not ask again', async () => {
    const store = useCancellationSurveyStore.getState();
    await act(async () => { await store.checkOnOpen(); });
    act(() => useCancellationSurveyStore.getState().close());
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });

    expect(useCancellationSurveyStore.getState().visible).toBe(false);
  });

  it.each([
    ['renewal still on', { ...RENEWAL_OFF, autoRenew: true }],
    ['renewal not reported yet', { ...RENEWAL_OFF, autoRenew: null }],
    ['no current subscription', { ...RENEWAL_OFF, active: false }],
    ['already answered or skipped this period', { ...RENEWAL_OFF, feedbackThisPeriod: true }],
  ])('is not shown when %s', async (_label, subscription) => {
    mockFetchSurveySubscription.mockResolvedValue(subscription);
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(useCancellationSurveyStore.getState().visible).toBe(false);
  });

  it('is not asked on a free plan, and the server is not even called', async () => {
    mockSubscriptionState.planId = 'free';
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(mockFetchSurveySubscription).not.toHaveBeenCalled();
    expect(useCancellationSurveyStore.getState().visible).toBe(false);
  });

  it('waits while the monthly survey or the tour is on screen', async () => {
    mockTourState.active = { chapter: 'home' };
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(useCancellationSurveyStore.getState().visible).toBe(false);

    mockTourState.active = null;
    mockFeedbackState.surveyVisible = true;
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(useCancellationSurveyStore.getState().visible).toBe(false);

    mockFeedbackState.surveyVisible = false;
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(useCancellationSurveyStore.getState().visible).toBe(true);
  });

  it('is not scheduled while signed out', async () => {
    mockAuthState.session = null;
    render();
    await act(async () => {
      jest.advanceTimersByTime(OPEN_CHECK_DELAY_MS * 2);
    });
    expect(mockFetchSurveySubscription).not.toHaveBeenCalled();
  });
});

describe('answers', () => {
  it("stores the answer with source 'store_settings' and does not open the store", async () => {
    render();
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });

    press('cancellation-survey-too_expensive');
    press('cancellation-survey-send');
    finishAnimation();

    expect(mockSubmit).toHaveBeenCalledTimes(1);
    expect(mockSubmit).toHaveBeenCalledWith({ reason: 'too_expensive', source: 'store_settings', comment: undefined });
    expect(mockToastSuccess).toHaveBeenCalledTimes(1);
    expect(mockOpenStore).not.toHaveBeenCalled();
    expect(useCancellationSurveyStore.getState().visible).toBe(false);
  });

  it('Other needs a few words before Send is enabled, and sends them', async () => {
    render();
    act(() => useCancellationSurveyStore.getState().open('in_app'));

    press('cancellation-survey-other');
    expect(button('cancellation-survey-send').props.disabled).toBe(true);

    act(() => {
      renderer!.root.find((n) => n.props.testID === 'cancellation-survey-comment' && typeof n.props.onChangeText === 'function').props.onChangeText('Need meal plans for two');
    });
    expect(button('cancellation-survey-send').props.disabled).toBe(false);
    press('cancellation-survey-send');
    finishAnimation();

    expect(mockSubmit).toHaveBeenCalledWith({ reason: 'other', source: 'in_app', comment: 'Need meal plans for two' });
  });

  it('Send is disabled until a reason is picked', () => {
    render();
    act(() => useCancellationSurveyStore.getState().open('store_settings'));
    expect(button('cancellation-survey-send').props.disabled).toBe(true);
  });
});

describe('skip', () => {
  it('stores a skip, and a skipped sheet is not shown again — not this session, not on the next app start', async () => {
    render();
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });

    press('cancellation-survey-skip');
    finishAnimation();

    expect(mockSubmit).toHaveBeenCalledWith({ reason: 'skipped', source: 'store_settings' });
    expect(useCancellationSurveyStore.getState().visible).toBe(false);

    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(useCancellationSurveyStore.getState().visible).toBe(false);

    // Next app start: the session flag is gone, the server now reports the skip.
    useCancellationSurveyStore.getState().reset();
    mockFetchSurveySubscription.mockResolvedValue({ ...RENEWAL_OFF, feedbackThisPeriod: true });
    await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
    expect(useCancellationSurveyStore.getState().visible).toBe(false);
  });
});

describe('Settings → Manage subscription', () => {
  it("opens the survey first with source 'in_app', then the store's subscription page", async () => {
    mockFetchSurveySubscription.mockResolvedValue({ ...RENEWAL_OFF, autoRenew: true });
    render();
    await act(async () => { await useCancellationSurveyStore.getState().startManageSubscription(); });

    expect(useCancellationSurveyStore.getState().source).toBe('in_app');
    expect(JSON.stringify(renderer!.toJSON())).toContain('What could Holo Fridge do better?');
    expect(mockOpenStore).not.toHaveBeenCalled();

    press('cancellation-survey-adding_takes_time');
    press('cancellation-survey-send');
    finishAnimation();

    expect(mockSubmit).toHaveBeenCalledWith({ reason: 'adding_takes_time', source: 'in_app', comment: undefined });
    // One offer that fits the reason comes before the store's page.
    expect(mockOpenStore).not.toHaveBeenCalled();
    expect(JSON.stringify(renderer!.toJSON())).toContain('Adding can take seconds');

    press('cancellation-offer-continue');
    finishAnimation();
    expect(mockOpenStore).toHaveBeenCalledTimes(1);
  });

  it('in-app has no skip: a reason is required, and Keep my plan closes without the store', async () => {
    mockFetchSurveySubscription.mockResolvedValue({ ...RENEWAL_OFF, autoRenew: true });
    render();
    await act(async () => { await useCancellationSurveyStore.getState().startManageSubscription(); });

    expect(() => press('cancellation-survey-skip')).toThrow();
    press('cancellation-survey-keep');
    finishAnimation();

    expect(mockSubmit).not.toHaveBeenCalled();
    expect(mockOpenStore).not.toHaveBeenCalled();
    expect(useCancellationSurveyStore.getState().visible).toBe(false);
  });

  it('too expensive on Premium offers Standard', async () => {
    mockFetchSurveySubscription.mockResolvedValue({ ...RENEWAL_OFF, autoRenew: true });
    render();
    await act(async () => { await useCancellationSurveyStore.getState().startManageSubscription(); });

    press('cancellation-survey-too_expensive');
    press('cancellation-survey-send');

    expect(JSON.stringify(renderer!.toJSON())).toContain('cancellation-offer-standard');
    expect(mockOpenStore).not.toHaveBeenCalled();
  });

  it('goes straight to the store when this period is already answered or skipped', async () => {
    mockFetchSurveySubscription.mockResolvedValue({ ...RENEWAL_OFF, feedbackThisPeriod: true });
    await act(async () => { await useCancellationSurveyStore.getState().startManageSubscription(); });

    expect(useCancellationSurveyStore.getState().visible).toBe(false);
    expect(mockOpenStore).toHaveBeenCalledTimes(1);
  });

  it('goes straight to the store when the subscription cannot be read', async () => {
    mockFetchSurveySubscription.mockResolvedValue(null);
    await act(async () => { await useCancellationSurveyStore.getState().startManageSubscription(); });

    expect(useCancellationSurveyStore.getState().visible).toBe(false);
    expect(mockOpenStore).toHaveBeenCalledTimes(1);
  });
});

it('Premium access is untouched by every path: the plan is never set', async () => {
  render();
  await act(async () => { await useCancellationSurveyStore.getState().checkOnOpen(); });
  press('cancellation-survey-skip');
  finishAnimation();
  await act(async () => { await useCancellationSurveyStore.getState().startManageSubscription(); });

  expect(mockSetPlan).not.toHaveBeenCalled();
  expect(mockSubscriptionState.planId).toBe('premium');
});
