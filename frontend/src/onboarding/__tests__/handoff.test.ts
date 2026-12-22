/**
 * The first Home mount after first-run: answers go to the user settings and
 * to the server once, the ready screen's tap opens its own route (not AddItem),
 * and a plan picked before sign-in reopens the plan page on the account.
 */
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

const mockUpdateSettings = jest.fn();
// saveSettings keeps the change unsent until the server has it — see settingsPersistence.test.ts.
const mockSaveSettings = jest.fn();
jest.mock('@/store/useUserStore', () => ({
  useUserStore: { getState: () => ({ updateSettings: mockUpdateSettings, saveSettings: mockSaveSettings }) },
}));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));

import { fillActionRoute, syncOnboardingAnswers } from '../useOnboardingHandoff';
import { useOnboardingStore } from '../useOnboardingStore';
import { toServerSettings } from '../setup';

beforeEach(() => {
  jest.clearAllMocks();
  useOnboardingStore.setState({
    household: 'two', diet: 'vegetarian', avoid: ['dairy', 'nuts'], goals: ['waste_less'],
    completedAt: null, syncedAt: null, pendingFillAction: null, pendingPlan: null,
  });
});

describe('first-run handoff', () => {
  it('fill actions open the scan and voice routes directly; receipt and barcode run in AddItem, where the review list and live scanner are', () => {
    expect(fillActionRoute('receipt')).toEqual(['AddItem', { mode: 'receipt' }]);
    expect(fillActionRoute('barcode')).toEqual(['AddItem', { mode: 'barcode' }]);
    expect(fillActionRoute('voice')).toEqual(['HoloVoice', undefined]);
  });

  it('server body uses the settings column names and clears with null / []', () => {
    expect(toServerSettings({ household: 'two', diet: 'vegetarian', avoid: ['dairy', 'nuts'], goals: [] }))
      .toEqual({ diet_type: 'vegetarian', allergies: ['dairy', 'peanuts', 'treeNuts'] });
    expect(toServerSettings({ household: 'one', diet: 'everything', avoid: [], goals: [] }))
      .toEqual({ diet_type: null, allergies: [] });
    expect(toServerSettings({ household: 'one', diet: 'low_carb', avoid: [], goals: [] }).diet_type).toBe('low_carb');
  });

  it('does nothing before the flow is completed', async () => {
    await syncOnboardingAnswers('token');
    expect(mockUpdateSettings).not.toHaveBeenCalled();
    expect(mockSaveSettings).not.toHaveBeenCalled();
  });

  it('applies locally, saves once with a session, and does not repeat', async () => {
    useOnboardingStore.getState().complete('receipt');
    await syncOnboardingAnswers('token');
    expect(mockUpdateSettings).toHaveBeenCalledWith({ defaultServings: 2, dietType: 'vegetarian', allergies: ['dairy', 'peanuts', 'treeNuts'] });
    expect(mockSaveSettings).toHaveBeenCalledWith({ dietType: 'vegetarian', allergies: ['dairy', 'peanuts', 'treeNuts'] });
    expect(useOnboardingStore.getState().syncedAt).not.toBeNull();
    await syncOnboardingAnswers('token');
    expect(mockSaveSettings).toHaveBeenCalledTimes(1);
  });

  it('"Everything" with nothing to avoid is saved as cleared, not skipped', async () => {
    useOnboardingStore.setState({ diet: 'everything', avoid: [] });
    useOnboardingStore.getState().complete(null);
    await syncOnboardingAnswers('token');
    expect(mockSaveSettings).toHaveBeenCalledWith({ dietType: undefined, allergies: [] });
  });

  it('waits for a session before handing the answers over', async () => {
    useOnboardingStore.getState().complete(null);
    await syncOnboardingAnswers(undefined);
    expect(mockUpdateSettings).toHaveBeenCalledTimes(1);
    expect(mockSaveSettings).not.toHaveBeenCalled();
    expect(useOnboardingStore.getState().syncedAt).toBeNull();
    await syncOnboardingAnswers('token');
    expect(mockSaveSettings).toHaveBeenCalledTimes(1);
    expect(useOnboardingStore.getState().syncedAt).not.toBeNull();
  });

  it('pending plan and action fire once; "Continue with Free" drops both', () => {
    const s = useOnboardingStore.getState();
    s.complete('barcode');
    s.setPendingPlan('premium');
    expect(s.takePendingPlan()).toBe('premium');
    expect(s.takePendingPlan()).toBeNull();
    expect(s.takePendingFillAction()).toBe('barcode');
    s.complete('voice');
    s.setPendingPlan('standard');
    s.clearPending();
    expect(useOnboardingStore.getState().pendingFillAction).toBeNull();
    expect(useOnboardingStore.getState().pendingPlan).toBeNull();
  });
});
