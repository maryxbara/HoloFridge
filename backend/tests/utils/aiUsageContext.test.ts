/**
 * The per-request billing context.
 *
 * This is the mechanism that lets a model call deep inside a helper know whose
 * budget it is spending, without that helper taking a user id. It is only sound
 * if it survives every await between the route and the model call, and if two
 * requests in flight at the same time cannot see each other's user — a server
 * handles both constantly, and cross-billing would be worse than not billing at
 * all.
 */

import {
  runWithAiUsageContext,
  getAiUsageContext,
  setAiUsageUser,
  setAiUsageFeature,
  withAiUsageFeature,
} from '../../src/utils/aiUsageContext';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('context propagation', () => {
  it('survives awaits and nested calls', async () => {
    const seen = await runWithAiUsageContext({ userId: 'u1', featureKey: 'f' }, async () => {
      await tick(1);
      const deep = async () => {
        await tick(1);
        return getAiUsageContext()?.userId;
      };
      return deep();
    });

    expect(seen).toBe('u1');
  });

  it('is absent outside a request, rather than wrong', async () => {
    expect(getAiUsageContext()).toBeUndefined();
  });

  it('does not leak out of the request that opened it', async () => {
    await runWithAiUsageContext({ userId: 'u1', featureKey: 'f' }, async () => {
      expect(getAiUsageContext()?.userId).toBe('u1');
    });

    expect(getAiUsageContext()).toBeUndefined();
  });

  it('keeps concurrent requests apart', async () => {
    // The one that must never break: interleaved requests, each billing itself.
    const request = async (userId: string, delay: number) =>
      runWithAiUsageContext({ userId, featureKey: 'f' }, async () => {
        await tick(delay);
        return getAiUsageContext()?.userId;
      });

    const [a, b, c] = await Promise.all([
      request('user-a', 12),
      request('user-b', 2),
      request('user-c', 7),
    ]);

    expect([a, b, c]).toEqual(['user-a', 'user-b', 'user-c']);
  });

  it('keeps a late-attached user inside its own request', async () => {
    // Auth runs after the context opens, so setAiUsageUser mutates a live
    // store. Two requests doing that at once must not overwrite each other.
    const request = async (userId: string, delay: number) =>
      runWithAiUsageContext({ featureKey: 'f' }, async () => {
        await tick(delay);
        setAiUsageUser(userId);
        await tick(delay);
        return getAiUsageContext()?.userId;
      });

    const [a, b] = await Promise.all([request('user-a', 10), request('user-b', 3)]);

    expect(a).toBe('user-a');
    expect(b).toBe('user-b');
  });
});

describe('feature attribution', () => {
  it('records the feature the spend belongs to', async () => {
    await runWithAiUsageContext({ userId: 'u1', featureKey: 'chat' }, async () => {
      setAiUsageFeature('recipes.ai_generate_from_products');
      expect(getAiUsageContext()?.featureKey).toBe('recipes.ai_generate_from_products');
    });
  });

  it('restores the previous feature after a scoped block', async () => {
    await runWithAiUsageContext({ userId: 'u1', featureKey: 'chat' }, async () => {
      await withAiUsageFeature('scan.photo', async () => {
        expect(getAiUsageContext()?.featureKey).toBe('scan.photo');
      });
      expect(getAiUsageContext()?.featureKey).toBe('chat');
    });
  });

  it('restores it even when the scoped block throws', async () => {
    await runWithAiUsageContext({ userId: 'u1', featureKey: 'chat' }, async () => {
      await expect(
        withAiUsageFeature('scan.photo', async () => {
          throw new Error('model failed');
        }),
      ).rejects.toThrow('model failed');

      expect(getAiUsageContext()?.featureKey).toBe('chat');
    });
  });
});

describe('setters outside a request', () => {
  it('are harmless no-ops, so background code need not check', async () => {
    expect(() => setAiUsageUser('u1')).not.toThrow();
    expect(() => setAiUsageFeature('f')).not.toThrow();
    await expect(withAiUsageFeature('f', async () => 'ok')).resolves.toBe('ok');
  });
});
