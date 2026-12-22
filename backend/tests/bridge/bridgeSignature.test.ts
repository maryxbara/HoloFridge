/**
 * The signed half of the bridge: the signature itself, the order it is verified
 * in, and the ack a batch gets back.
 *
 * The order is the point. Every step refuses something the next one could not, and
 * two of the orderings matter enough to be pinned here rather than left to a code
 * review:
 *
 *   HMAC before nonce — otherwise anyone who can reach the endpoint can fill the
 *   replay table, and the one table the scheme depends on becomes the way to break
 *   it. The test asserts that a bad signature claims no nonce at all.
 *
 *   nonce before any work — otherwise two concurrent copies of one captured
 *   request both pass. The claim is an insert, so the database decides.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

jest.mock('../../src/bridge/inbound', () => ({
  applyEvent: jest.fn(),
}));

import express from 'express';
import request from 'supertest';
import { supabase } from '../../src/config/supabase';
import { applyEvent } from '../../src/bridge/inbound';
import { bodySha256, signRequest, signatureBase } from '../../src/bridge/contract';
import { verifyBridgeSignature } from '../../src/bridge/auth';
import { bridgeSignedRoutes } from '../../src/routes/bridgeRoutes';

const mockRpc = supabase.rpc as jest.Mock;
const mockApplyEvent = applyEvent as jest.Mock;

const KEY_ID = 'holo-2026-09';
const SECRET = 'a-test-secret-of-at-least-32-characters';
const MOUNT = '/api/bridge/events';

/** Mounted exactly as server.ts does: raw body, then the signature, then the route. */
function makeApp() {
  const app = express();
  app.use(MOUNT, express.raw({ type: 'application/json', limit: '1mb' }), bridgeSignedRoutes);
  return app;
}

/** A bare middleware harness, for the cases that never reach a route. */
function makeGuardApp() {
  const app = express();
  app.use(MOUNT, express.raw({ type: 'application/json' }), verifyBridgeSignature, (_req, res) => {
    res.status(200).json({ reached: true });
  });
  return app;
}

const now = () => `${Math.floor(Date.now() / 1000)}`;

/** Sign a POST to the mount point the way Best Trainer's worker does. */
function signed(body: string, overrides: Partial<Record<string, string>> = {}) {
  const timestamp = overrides.timestamp ?? now();
  const nonce = overrides.nonce ?? 'kZ8nQ2rTvB6yLm4XkZ8nQ2rT';
  const signature =
    overrides.signature ??
    signRequest(overrides.secret ?? SECRET, { method: 'POST', path: MOUNT, timestamp, nonce, body });
  return {
    'X-Holo-Key-Id': overrides.keyId ?? KEY_ID,
    'X-Holo-Timestamp': timestamp,
    'X-Holo-Nonce': nonce,
    'X-Holo-Signature': signature,
  };
}

/** The doc's plan.published example, which the contract's own suite parses. */
const planPublished = (over: { eventId?: string; sequence?: number } = {}) => ({
  event_id: over.eventId ?? '01K5G7Q8ZJ4R2T6V8XB0CDEFGH',
  event_type: 'plan.published',
  occurred_at: '2026-09-12T09:41:06+00:00',
  aggregate: { type: 'plan', id: 'c8d2f7e1-4a6b-4c3d-8e9f-2a3b4c5d6e7f', version: 3 },
  link_id: '4b2f1a8c-9d7e-4c31-b5a6-0e8f7d6c5b4a',
  sequence: over.sequence ?? 4821,
  scopes: ['meal_plan.write'],
  payload: {
    schema_version: '1.0',
    plan_id: 'c8d2f7e1-4a6b-4c3d-8e9f-2a3b4c5d6e7f',
    plan_version_id: '5e1a9c34-7b2d-48f6-a0c9-3e2d1c0b9a87',
    version: 3,
    client_id: '9f3c2a10-8b4d-4e6f-a1b2-c3d4e5f60718',
    content_hash: 'ff04d776e0743414222c79a3251d182d5f3432a08c5927012cf31e39196cd7f2',
    envelope: {
      schema_version: '1.0',
      plan_id: 'c8d2f7e1-4a6b-4c3d-8e9f-2a3b4c5d6e7f',
      client_id: '9f3c2a10-8b4d-4e6f-a1b2-c3d4e5f60718',
      type: 'meal',
      title: 'Week 3 · 1 700 kcal, protein-forward',
      targets: { kcal: 1700, protein: 130, fat: 55, carbs: 170 },
      days: [
        {
          id: 'md1',
          title: 'Day A',
          items: [
            {
              id: 'it_2c5v',
              kind: 'food',
              ref_id: 'f_004',
              block: 'straight',
              snapshot: { title: 'Greek yogurt 2 %', instructions: null, equipment: null, video_url: null },
              prescription: { sets: null, reps: null, seconds: null, load_kg: null, rest_sec: null, tempo: null },
              nutrition: { meal: 'breakfast', grams: 250, kcal: 183, protein: 25, fat: 4.8, carbs: 9.8 },
            },
          ],
        },
      ],
    },
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  process.env.BRIDGE_KEYS = `${KEY_ID}:${SECRET}`;
  // The nonce is fresh unless a test says otherwise.
  mockRpc.mockResolvedValue({ data: true, error: null });
  mockApplyEvent.mockResolvedValue({ applied: true });
});

afterEach(() => {
  delete process.env.BRIDGE_KEYS;
});

describe('the published signature vector', () => {
  // Contract §4, recalculated by Best Trainer's suite on every run. If this fails,
  // the two sides no longer agree on what they are signing and nothing else in
  // this file matters.
  const vector = {
    secret: 'bridge-secret-for-the-doc-example',
    method: 'GET',
    path: '/api/bridge/events?since=4821&limit=100',
    timestamp: '1789200000',
    nonce: 'kZ8nQ2rTvB6yLm4X',
    body: '',
    body_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    base: 'GET\n/api/bridge/events?since=4821&limit=100\n1789200000\nkZ8nQ2rTvB6yLm4X\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    signature: 'dT65IieIXslBUYzVsbcUCWbSuYgceFVMVdLDUQ9PpLI=',
  };

  it('hashes an empty body to the documented digest', () => {
    expect(bodySha256(vector.body)).toBe(vector.body_sha256);
  });

  it('builds the five-line base with no trailing newline', () => {
    const base = signatureBase(vector);
    expect(base).toBe(vector.base);
    expect(base.split('\n')).toHaveLength(5);
    expect(base.endsWith('\n')).toBe(false);
  });

  it('produces the documented signature', () => {
    expect(signRequest(vector.secret, vector)).toBe(vector.signature);
  });
});

describe('verification order', () => {
  it('refuses a request with no headers, before looking up a key', async () => {
    const res = await request(makeGuardApp()).post(MOUNT).send({});
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('unauthorized');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('refuses an unknown key id without trying the keys it holds', async () => {
    const body = '{}';
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body, { keyId: 'someone-elses-key' }))
      .type('application/json')
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('unknown_key');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('refuses a stale timestamp before computing an HMAC', async () => {
    const body = '{}';
    // Six minutes old: outside the 300-second window each way.
    const stale = `${Math.floor(Date.now() / 1000) - 360}`;
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body, { timestamp: stale }))
      .type('application/json')
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('timestamp_out_of_window');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('refuses a timestamp from the future by the same margin', async () => {
    const body = '{}';
    const ahead = `${Math.floor(Date.now() / 1000) + 360}`;
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body, { timestamp: ahead }))
      .type('application/json')
      .send(body);

    expect(res.body.error).toBe('timestamp_out_of_window');
  });

  it('claims no nonce when the signature does not hold', async () => {
    const body = '{"events":[]}';
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body, { secret: 'a-different-secret-thats-32-chars-long' }))
      .type('application/json')
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('signature_invalid');
    // The whole reason the HMAC is checked first: an attacker who cannot sign
    // cannot write to the replay table either.
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('refuses a body that was changed after signing', async () => {
    const original = JSON.stringify({ events: [planPublished()] });
    const tampered = original.replace('Day A', 'Day B');
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(original))
      .type('application/json')
      .send(tampered);

    expect(res.body.error).toBe('signature_invalid');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('claims the nonce once the signature holds, and refuses a replay', async () => {
    const body = '{}';
    const headers = signed(body);

    mockRpc.mockResolvedValueOnce({ data: true, error: null });
    const first = await request(makeGuardApp())
      .post(MOUNT)
      .set(headers)
      .type('application/json')
      .send(body);
    expect(first.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith('bridge_claim_nonce', {
      p_key_id: KEY_ID,
      p_nonce: headers['X-Holo-Nonce'],
    });

    // The same captured request again: the insert finds the row and returns false.
    mockRpc.mockResolvedValueOnce({ data: false, error: null });
    const replay = await request(makeGuardApp())
      .post(MOUNT)
      .set(headers)
      .type('application/json')
      .send(body);
    expect(replay.status).toBe(401);
    expect(replay.body.error).toBe('nonce_replayed');
  });

  it('refuses rather than failing open when the replay table cannot be reached', async () => {
    const body = '{}';
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'connection refused' } });
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body))
      .type('application/json')
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('nonce_replayed');
  });

  it('answers 503 when no signing key is configured, not 401', async () => {
    delete process.env.BRIDGE_KEYS;
    const res = await request(makeGuardApp()).post(MOUNT).send({});
    expect(res.status).toBe(503);
  });

  it('verifies against the second key so a rotation needs no flag day', async () => {
    const newSecret = 'the-incoming-secret-32-characters-x';
    process.env.BRIDGE_KEYS = `new-key-2026-10:${newSecret},${KEY_ID}:${SECRET}`;

    const body = '{}';
    // Still signing with the old pair, which is step 2 of the rotation.
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body))
      .type('application/json')
      .send(body);

    expect(res.status).toBe(200);
  });

  it('ignores a third key pair rather than accepting it', async () => {
    const thirdSecret = 'a-third-secret-of-32-characters-ab';
    process.env.BRIDGE_KEYS =
      `first-key:${SECRET},second-key:${SECRET},third-key:${thirdSecret}`;

    const body = '{}';
    const res = await request(makeGuardApp())
      .post(MOUNT)
      .set(signed(body, { keyId: 'third-key', secret: thirdSecret }))
      .type('application/json')
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('unknown_key');
  });
});

describe('POST /events', () => {
  const post = (payload: unknown) => {
    const body = JSON.stringify(payload);
    return request(makeApp())
      .post(MOUNT)
      .set(signed(body))
      .type('application/json')
      .send(body);
  };

  it('acks every event in a batch that applied', async () => {
    const res = await post({
      events: [
        planPublished({ eventId: '01K5G7Q8ZJ4R2T6V8XB0CDEFGH', sequence: 4821 }),
        planPublished({ eventId: '01K5G7QB2M8N4P6R8T0V2W4X6Y', sequence: 4822 }),
      ],
    });

    expect(res.status).toBe(202);
    expect(res.body.acked).toEqual([
      '01K5G7Q8ZJ4R2T6V8XB0CDEFGH',
      '01K5G7QB2M8N4P6R8T0V2W4X6Y',
    ]);
    expect(res.body.rejected).toEqual([]);
  });

  it('returns a partial ack, with a reason on each rejection', async () => {
    mockApplyEvent
      .mockResolvedValueOnce({ applied: true })
      .mockResolvedValueOnce({ applied: false, reason: 'scope_not_granted: meal_plan.write' });

    const res = await post({
      events: [
        planPublished({ eventId: '01K5G7Q8ZJ4R2T6V8XB0CDEFGH', sequence: 4821 }),
        planPublished({ eventId: '01K5G7QB2M8N4P6R8T0V2W4X6Y', sequence: 4822 }),
      ],
    });

    expect(res.status).toBe(202);
    expect(res.body.acked).toEqual(['01K5G7Q8ZJ4R2T6V8XB0CDEFGH']);
    expect(res.body.rejected).toEqual([
      { event_id: '01K5G7QB2M8N4P6R8T0V2W4X6Y', reason: 'scope_not_granted: meal_plan.write' },
    ]);
  });

  it('applies a batch in sequence order, whatever order it arrived in', async () => {
    await post({
      events: [
        planPublished({ eventId: '01K5G7QB2M8N4P6R8T0V2W4X6Y', sequence: 4822 }),
        planPublished({ eventId: '01K5G7Q8ZJ4R2T6V8XB0CDEFGH', sequence: 4821 }),
      ],
    });

    const order = mockApplyEvent.mock.calls.map(([event]) => event.sequence);
    expect(order).toEqual([4821, 4822]);
  });

  it('accepts a single event on its own and acks it', async () => {
    const res = await post(planPublished());
    expect(res.status).toBe(202);
    expect(res.body.acked).toEqual(['01K5G7Q8ZJ4R2T6V8XB0CDEFGH']);
  });

  it('rejects an event carrying an unknown field, whole', async () => {
    const withExtra = planPublished() as Record<string, unknown>;
    withExtra.samples = [{ at: '2026-09-13T07:01:00+00:00', steps: 112 }];

    const res = await post(withExtra);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('schema_invalid');
    expect(mockApplyEvent).not.toHaveBeenCalled();
  });

  it('leaves an event that threw out of both lists, so it is delivered again', async () => {
    mockApplyEvent.mockRejectedValueOnce(new Error('supabase is having a moment'));

    const res = await post(planPublished());
    expect(res.status).toBe(202);
    expect(res.body.acked).toEqual([]);
    expect(res.body.rejected).toEqual([]);
  });
});
