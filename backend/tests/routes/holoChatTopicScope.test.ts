jest.mock('../../src/controllers/holoChatController', () => ({
  holoChatController: new Proxy({}, { get: () => jest.fn() }),
}));
jest.mock('../../src/middlewares/authMiddleware', () => ({ authMiddleware: jest.fn(), adminMiddleware: jest.fn(), optionalAuth: jest.fn(), optionalAuthMiddleware: jest.fn() }));
jest.mock('../../src/middlewares/entitlementMiddleware', () => ({ requireAiConsent: () => jest.fn(), requireFeature: () => jest.fn() }));
jest.mock('../../src/middlewares/featureFlagMiddleware', () => ({ requireFeatureFlag: () => jest.fn() }));
jest.mock('../../src/middlewares/moderationGuard', () => ({ moderationGuard: jest.fn() }));
jest.mock('../../src/middlewares/rateLimitMiddleware', () => ({ chatRateLimit: jest.fn() }));
jest.mock('../../src/middlewares/topicGuard', () => ({ topicScopeGuard: () => jest.fn() }));
jest.mock('../../src/config/costGuard', () => ({ PAID_CALL_LIMITS: {} }));

import { chatTopicScope } from '../../src/routes/holoChatRoutes';

function run(body: Record<string, unknown>) {
  const req = { body } as any;
  const next = jest.fn();
  chatTopicScope(req, {} as any, next);
  expect(next).toHaveBeenCalledTimes(1);
  return req.body as Record<string, unknown>;
}

describe('S19 chatTopicScope', () => {
  it('passes a known topic through untouched', () => {
    const body = run({ message: 'what is expiring', topic: 'fridge' });
    expect(body.topic).toBe('fridge');
    expect(body.activity).toBeUndefined();
  });

  it('drops an unknown topic so the request behaves like the main chat', () => {
    const body = run({ message: 'hi', topic: 'weather', activity: { steps_rounded: 6500 } });
    expect(body.topic).toBeUndefined();
    expect(body.activity).toBeUndefined();
  });

  it('strips every activity field, the Activity topic included', () => {
    for (const topic of ['activity', 'dieting', undefined]) {
      const body = run({
        message: 'did I move enough',
        topic,
        activity: { steps_rounded: 6500, active_kcal_rounded: 350 },
        steps_rounded: 6500,
        active_kcal_rounded: 350,
      });
      expect(body.activity).toBeUndefined();
      expect(body.steps_rounded).toBeUndefined();
      expect(body.active_kcal_rounded).toBeUndefined();
      expect(body.message).toBe('did I move enough');
      expect(body.topic).toBe(topic);
    }
  });

  it('strips raw health shapes too', () => {
    const body = run({ message: 'steps', topic: 'activity', activity: { steps: 6374, readAt: 1700000000, source: 'healthkit' } });
    expect(body.activity).toBeUndefined();
  });
});
