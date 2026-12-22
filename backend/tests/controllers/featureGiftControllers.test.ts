/**
 * The Day 21 gift in the controllers that read the plan themselves.
 *
 * - holoChatController.respond: Talk with Holo takes the Premium branch for an
 *   active chat gift only (and then asks for AI consent like Premium does).
 * - holoChatController.planSwap: open for Premium or an active meal plan gift.
 * - mealPlanController: the Premium checks count an active meal plan gift.
 * - chatController (/api/chat, which the app does not call): unchanged, so a
 *   gifted user is charged and answered exactly as their own plan.
 *
 * Every case runs without a gift (Free, Standard, Premium as before), with an
 * active gift for that feature, with a gift for another feature, and with an
 * expired gift.
 */

jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

const mockGift: { row: Record<string, unknown> | null } = { row: null };
jest.mock('../../src/config/supabase', () => {
  const builder = (table: string) => {
    const b: any = { select: () => b, eq: () => b, order: () => b, limit: () => b };
    b.maybeSingle = async () => ({ data: table === 'academy_gifts' ? mockGift.row : null, error: null });
    b.single = async () => ({ data: null, error: null });
    return b;
  };
  return { supabase: { from: (t: string) => builder(t) } };
});
jest.mock('../../src/utils/aiConsent', () => ({ hasAiConsent: jest.fn(() => Promise.resolve(true)) }));
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: jest.fn(),
  getUserTier: jest.fn(),
  isPremiumUser: jest.fn(),
  canUseFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
  incrementUsageServerBy: jest.fn(() => Promise.resolve(1)),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
  featureLimitPeriods: jest.fn(() => ['monthly', 'daily']),
  spendFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
}));
jest.mock('../../src/services/holoMainChatService', () => ({ respondToMainChat: jest.fn(() => Promise.resolve({ data: { message: 'answer' }, meta: {} })) }));
jest.mock('../../src/controllers/scanLang', () => ({ resolveLanguage: jest.fn(() => Promise.resolve('en')) }));
jest.mock('../../src/services/holoChatContextService', () => ({ buildContextSnapshot: jest.fn() }));
jest.mock('../../src/services/holoChatIntentRouter', () => ({ routeIntent: jest.fn(), clearCache: jest.fn() }));
jest.mock('../../src/services/holoChatActionExecutor', () => ({ executeAction: jest.fn() }));
jest.mock('../../src/services/holoIntentRouter', () => ({ routeIntent: jest.fn() }));
jest.mock('../../src/services/holoResponseGenerator', () => ({ generateHoloResponse: jest.fn() }));
jest.mock('../../src/services/fridgeSnapshotService', () => ({ buildFridgeSnapshot: jest.fn(), getUserProfile: jest.fn() }));
jest.mock('../../src/services/holoPremiumRecipeMatcher', () => ({ matchRecipesFromDB: jest.fn(), getFallbackRecipesFromDB: jest.fn(), hasEnforceableFocus: jest.fn(() => false) }));
jest.mock('../../src/services/openaiResponseClient', () => ({ callResponsesAPI: jest.fn() }));
jest.mock('../../src/services/holoBasicChatService', () => ({ clearCache: jest.fn() }));
jest.mock('../../src/services/holoChatRecipeEngine', () => ({ searchRecipes: jest.fn(() => Promise.resolve([])) }));
jest.mock('../../src/services/mealPlanService', () => ({ mealPlanService: { generateShoppingListFromMealPlan: jest.fn(() => Promise.resolve({ items: [] })) } }));
jest.mock('../../src/services/budgetAIService', () => ({ budgetAIService: {} }));
jest.mock('../../src/services/inventoryDeductionService', () => ({ deductIngredients: jest.fn() }));
jest.mock('../../src/services/chatService', () => ({ chatService: {}, getModelInfo: jest.fn() }));
jest.mock('../../src/services/actionService', () => ({ detectActionIntent: jest.fn(), executeAction: jest.fn() }));
jest.mock('../../src/services/chefModeService', () => ({ getChefModeDebugInfo: jest.fn() }));
jest.mock('../../src/services/cookWithWhatYouHaveService', () => ({ getCookWithWhatYouHaveDebugInfo: jest.fn(), cookWithWhatYouHave: jest.fn() }));
jest.mock('../../src/utils/premiumChatAllowance', () => ({
  PREMIUM_CHAT_FEATURE_KEY: 'chat.premium_holo',
  spendPremiumChatMessage: jest.fn(async () => ({ success: false, error: 'stop', code: 'usage_limit_reached', feature: 'chat.premium_holo' })),
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import { chatController } from '../../src/controllers/chatController';
import { generateShoppingList } from '../../src/controllers/mealPlanController';
import { canUseFeatureServer, getUserPlan, getUserTier, isPremiumUser } from '../../src/utils/userTier';
import { hasAiConsent } from '../../src/utils/aiConsent';
import { spendPremiumChatMessage } from '../../src/utils/premiumChatAllowance';
import { resetGiftCache } from '../../src/utils/featureGift';

const plan = (p: string) => {
  (getUserPlan as jest.Mock).mockResolvedValue(p);
  (getUserTier as jest.Mock).mockResolvedValue(p);
  (isPremiumUser as jest.Mock).mockResolvedValue(p === 'premium');
};
const NOW = Date.now();
const gift = (feature: string, days = 3) => {
  mockGift.row = { feature_key: feature, expires_at: new Date(NOW + days * 86_400_000).toISOString() };
};

function res() {
  const r: any = { statusCode: 200, payload: undefined };
  r.status = jest.fn((c: number) => ((r.statusCode = c), r));
  r.json = jest.fn((p: unknown) => ((r.payload = p), r));
  r.setHeader = jest.fn();
  return r;
}
const chatReq = () => ({ user: { id: 'user-1' }, headers: {}, body: { message: "what's in my fridge?" } }) as any;

/** respond took the Premium (model) branch: it spent the premium allowance. */
async function premiumBranch(): Promise<boolean> {
  const spend = spendPremiumChatMessage as jest.Mock;
  spend.mockClear();
  await holoChatController.respond(chatReq(), res());
  return spend.mock.calls.some(([, p]) => p === 'premium');
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGift.row = null;
  resetGiftCache();
  (hasAiConsent as jest.Mock).mockResolvedValue(true);
  (canUseFeatureServer as jest.Mock).mockResolvedValue({ allowed: true });
});

describe('holoChatController.respond (Talk with Holo)', () => {
  it.each([
    ['free', false],
    ['standard', false],
    ['premium', true],
  ])('without a gift, %s takes the same branch as before', async (p, premium) => {
    plan(p as string);
    expect(await premiumBranch()).toBe(premium);
  });

  it.each(['free', 'standard'])('an active chat gift gives %s the Premium branch', async (p) => {
    plan(p);
    gift('chat.premium_holo');
    expect(await premiumBranch()).toBe(true);
  });

  it('a gift for another feature leaves chat on the free branch', async () => {
    plan('free');
    gift('scan.barcode');
    expect(await premiumBranch()).toBe(false);
  });

  it('an expired chat gift closes the Premium branch', async () => {
    plan('free');
    gift('chat.premium_holo', -1);
    expect(await premiumBranch()).toBe(false);
  });

  it('a gifted chat still needs AI consent, like Premium', async () => {
    plan('free');
    gift('chat.premium_holo');
    (hasAiConsent as jest.Mock).mockResolvedValue(false);
    const r = res();
    await holoChatController.respond(chatReq(), r);
    expect(r.statusCode).toBe(403);
    expect(r.payload).toMatchObject({ code: 'AI_CONSENT_REQUIRED' });
  });
});

describe('holoChatController.planSwap (meal plan)', () => {
  const swap = async () => {
    const r = res();
    await holoChatController.planSwap({ user: { id: 'user-1' }, body: { day: 'nope', slot: 'nope' } } as any, r);
    return r.payload?.error === 'Premium required' ? 'locked' : 'open';
  };

  it.each([
    ['free', 'locked'],
    ['standard', 'locked'],
    ['premium', 'open'],
  ])('without a gift, %s is %s as before', async (p, expected) => {
    plan(p as string);
    expect(await swap()).toBe(expected);
  });

  it('opens for an active meal plan gift, not for another gift, and closes when it ends', async () => {
    plan('standard');
    gift('mealplan.personal_request');
    expect(await swap()).toBe('open');
    resetGiftCache();
    gift('chat.premium_holo');
    expect(await swap()).toBe('locked');
    resetGiftCache();
    gift('mealplan.personal_request', -1);
    expect(await swap()).toBe('locked');
  });
});

describe('mealPlanController (meal plan routes)', () => {
  const list = async () => {
    const r = res();
    await generateShoppingList({ user: { id: 'user-1' }, params: { id: 'plan-1' } } as any, r);
    return r.statusCode;
  };

  it.each([
    ['free', 403],
    ['standard', 403],
    ['premium', 200],
  ])('without a gift, %s answers %s as before', async (p, status) => {
    plan(p as string);
    expect(await list()).toBe(status);
  });

  it('opens for an active meal plan gift, not for another gift, and closes when it ends', async () => {
    plan('free');
    gift('mealplan.personal_request');
    expect(await list()).toBe(200);
    resetGiftCache();
    gift('recipes.ai_generate_from_products');
    expect(await list()).toBe(403);
    resetGiftCache();
    gift('mealplan.personal_request', -1);
    expect(await list()).toBe(403);
  });
});

describe('chatController (/api/chat) is unchanged', () => {
  const spentAs = async () => {
    const spend = spendPremiumChatMessage as jest.Mock;
    spend.mockClear();
    await chatController.sendMessage({ user: { id: 'user-1' }, headers: {}, body: { message: 'hello' } } as any, res());
    return spend.mock.calls[0]?.[1];
  };

  it.each(['free', 'standard', 'premium'])('charges %s as its own plan without a gift', async (p) => {
    plan(p);
    expect(await spentAs()).toBe(p);
  });

  it('charges a gifted user as their own plan, since this endpoint has no Premium answer for them', async () => {
    plan('free');
    gift('chat.premium_holo');
    expect(await spentAs()).toBe('free');
  });
});
