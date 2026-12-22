/**
 * What happens when the client taps, and what the daily job is allowed to send.
 *
 * Two properties are worth a test each:
 *
 *   Accepting queues the answer. The trainer learns what the client decided
 *   through `bridge_outbox` and nowhere else, so an accept that materialises the
 *   plan but queues nothing is a plan the trainer never hears about.
 *
 *   A scope that was not granted produces no summary — and, more than that, the
 *   summary is never built. Checking the grant before the builder runs is what
 *   makes the refusal structural: there is no populated object in memory for a
 *   later filter to get wrong.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

jest.mock('../../src/services/notificationService', () => ({
  sendNotification: jest.fn().mockResolvedValue(undefined),
}));

import { supabase } from '../../src/config/supabase';
import { acceptPlan, declinePlan } from '../../src/bridge/materialise';
import {
  SUMMARY_BUILDERS,
  collectSummaries,
  runDailySummaries,
  type SummaryBuilder,
  type SummaryKind,
} from '../../src/bridge/summaries';
import { checkScopes } from '../../src/bridge/links';
import type { TrainerLink } from '../../src/bridge/links';
import { HoloEventPayload, LinkResponse } from '../../src/bridge/contract';

const mockFrom = supabase.from as jest.Mock;

interface Call {
  table: string;
  method: string;
  args: unknown[];
}

interface TableStub {
  /** What a bare await, or a `.select()` that is awaited, resolves to. */
  list?: { data: unknown; error?: unknown };
  /** What `.single()` / `.maybeSingle()` resolves to. */
  row?: { data: unknown; error?: unknown };
}

let calls: Call[] = [];
let stubs: Record<string, TableStub> = {};

/**
 * A chainable, thenable Supabase stub.
 *
 * Every builder method returns the chain, the chain resolves to `list`, and
 * `single`/`maybeSingle` resolve to `row`. That covers all four shapes this code
 * uses: a bare insert, `insert().select().single()`, `upsert().select()` awaited,
 * and `update().eq().eq().select().maybeSingle()`.
 */
function makeChain(table: string) {
  const stub = stubs[table] ?? {};
  const listResult = stub.list ?? { data: [], error: null };
  const rowResult = stub.row ?? { data: null, error: null };

  const chain: Record<string, unknown> = {};
  const methods = [
    'select', 'eq', 'is', 'in', 'not', 'order', 'limit', 'gte', 'lt',
    'insert', 'update', 'upsert', 'delete',
  ];
  for (const method of methods) {
    chain[method] = jest.fn((...args: unknown[]) => {
      calls.push({ table, method, args });
      return chain;
    });
  }
  for (const method of ['single', 'maybeSingle']) {
    chain[method] = jest.fn((...args: unknown[]) => {
      calls.push({ table, method, args });
      return Promise.resolve(rowResult);
    });
  }
  chain.then = (onFulfilled: (value: unknown) => unknown) =>
    Promise.resolve(listResult).then(onFulfilled);

  return chain;
}

const callsTo = (table: string, method: string) =>
  calls.filter((c) => c.table === table && c.method === method);

const LINK: TrainerLink = {
  id: 'link-row-1',
  user_id: 'user-1',
  trainer_code: 'ABCD1234',
  trainer_name: null,
  bt_link_id: '4b2f1a8c-9d7e-4c31-b5a6-0e8f7d6c5b4a',
  bt_client_id: '9f3c2a10-8b4d-4e6f-a1b2-c3d4e5f60718',
  holo_user_ref: 'holo_u_8Qk2mZ',
  consent_version: '2026-09',
  scopes_granted: ['meal_plan.write', 'training_plan.write'],
  scopes_denied: [],
  linked_at: '2026-09-01T11:20:00+00:00',
  revoked_at: null,
};

const MEAL_ENVELOPE = {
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
};

const TRAINING_ENVELOPE = {
  schema_version: '1.0',
  plan_id: 'b7c1e6d0-3f5a-4f2b-9c8e-1d2a3b4c5d6e',
  client_id: '9f3c2a10-8b4d-4e6f-a1b2-c3d4e5f60718',
  type: 'training',
  title: 'Lower body B · weeks 9–12',
  targets: null,
  days: [
    {
      id: 'd1',
      title: 'Day 1 · Lower B',
      items: [
        {
          id: 'it_7k2m',
          kind: 'exercise',
          ref_id: 'ex_004',
          block: 'straight',
          snapshot: { title: 'Box squat to parallel', instructions: 'Sit to the box.', equipment: 'box', video_url: null },
          prescription: { sets: 4, reps: 6, seconds: null, load_kg: 72.5, rest_sec: 150, tempo: '3-1-1' },
          nutrition: { meal: null, grams: null, kcal: null, protein: null, fat: null, carbs: null },
        },
      ],
    },
    {
      id: 'd2',
      title: 'Day 2 · Upper',
      items: [],
    },
  ],
};

const pendingPlan = (envelope: unknown) => ({
  id: 'pending-1',
  user_id: 'user-1',
  trainer_link_id: 'link-row-1',
  bt_plan_version_id: '5e1a9c34-7b2d-48f6-a0c9-3e2d1c0b9a87',
  bt_plan_id: 'c8d2f7e1-4a6b-4c3d-8e9f-2a3b4c5d6e7f',
  bt_plan_version: 3,
  envelope,
  content_hash: 'ff04d776e0743414222c79a3251d182d5f3432a08c5927012cf31e39196cd7f2',
  status: 'accepted',
  received_at: '2026-09-12T09:41:06+00:00',
  decided_at: '2026-09-12T18:02:41+00:00',
  decline_reason: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  calls = [];
  stubs = {};
  mockFrom.mockImplementation((table: string) => makeChain(table));
});

describe('accepting a plan', () => {
  it('queues plan.accepted, with the hash of what was accepted', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    stubs.pending_plans = { row: { data: pendingPlan(MEAL_ENVELOPE), error: null } };
    stubs.shopping_lists = { row: { data: { id: 'list-1' }, error: null } };

    const result = await acceptPlan('user-1', 'pending-1');
    expect(result.ok).toBe(true);

    const queued = callsTo('bridge_outbox', 'insert');
    expect(queued).toHaveLength(1);

    const row = queued[0].args[0] as Record<string, any>;
    expect(row.event_type).toBe('plan.accepted');
    // The aggregate is what the event is about; the payload carries what only it
    // knows. Both have to be right or the trainer's side cannot match the answer
    // to the version it answered.
    expect(row.aggregate_type).toBe('plan');
    expect(row.aggregate_id).toBe('c8d2f7e1-4a6b-4c3d-8e9f-2a3b4c5d6e7f');
    expect(row.aggregate_version).toBe(3);
    expect(row.link_id).toBe(LINK.bt_link_id);
    expect(row.scopes).toEqual(['meal_plan.write']);
    expect(row.payload).toMatchObject({
      plan_version_id: '5e1a9c34-7b2d-48f6-a0c9-3e2d1c0b9a87',
      content_hash: 'ff04d776e0743414222c79a3251d182d5f3432a08c5927012cf31e39196cd7f2',
      holo_user_ref: 'holo_u_8Qk2mZ',
      accepted_at: '2026-09-12T18:02:41+00:00',
    });
    // A ULID, which is the idempotency key the other side dedupes on.
    expect(row.event_id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  });

  it('claims the transition only while the plan is still pending', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    stubs.pending_plans = { row: { data: pendingPlan(MEAL_ENVELOPE), error: null } };
    stubs.shopping_lists = { row: { data: { id: 'list-1' }, error: null } };

    await acceptPlan('user-1', 'pending-1');

    // Double-tapping the button must decide once, and the guard is the status
    // predicate on the update rather than a read-then-write.
    const filters = calls
      .filter((c) => c.table === 'pending_plans' && c.method === 'eq')
      .map((c) => c.args);
    expect(filters).toEqual(
      expect.arrayContaining([['status', 'pending']]),
    );
  });

  it('answers 409 when the plan was already decided', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    // The conditional update matched nothing.
    stubs.pending_plans = { row: { data: null, error: null } };

    const result = await acceptPlan('user-1', 'pending-1');
    expect(result).toMatchObject({ ok: false, status: 409, code: 'conflict' });
    expect(callsTo('bridge_outbox', 'insert')).toHaveLength(0);
  });

  it('refuses when there is no linked trainer, and writes nothing', async () => {
    stubs.trainer_links = { row: { data: null, error: null } };

    const result = await acceptPlan('user-1', 'pending-1');
    expect(result).toMatchObject({ ok: false, status: 403, code: 'not_linked' });
    expect(callsTo('pending_plans', 'update')).toHaveLength(0);
    expect(callsTo('bridge_outbox', 'insert')).toHaveLength(0);
  });

  it('writes a meal plan and its shopping items', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    stubs.pending_plans = { row: { data: pendingPlan(MEAL_ENVELOPE), error: null } };
    stubs.shopping_lists = { row: { data: { id: 'list-1' }, error: null } };

    await acceptPlan('user-1', 'pending-1');

    const plan = callsTo('meal_plans', 'insert')[0].args[0] as Record<string, any>;
    expect(plan.plan_type).toBe('weekly');
    expect(plan.meals).toHaveLength(1);
    expect(plan.meals[0]).toMatchObject({
      mealType: 'breakfast',
      recipeTitle: 'Greek yogurt 2 %',
      // The trainer's own figure for the portion, never recomputed.
      calories: 183,
    });
    // No recipe id: the envelope's ref_id names Best Trainer's library and Holo
    // must not resolve it.
    expect(plan.meals[0].recipeId).toBeUndefined();

    const items = callsTo('shopping_list_items', 'insert')[0].args[0] as Array<Record<string, any>>;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Greek yogurt 2 %', quantity: 250, unit: 'g' });

    // A training plan's table is not touched by a meal plan.
    expect(callsTo('training_plan_days', 'upsert')).toHaveLength(0);
  });

  it('writes one training day per envelope day, in order, with no date', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    stubs.pending_plans = { row: { data: pendingPlan(TRAINING_ENVELOPE), error: null } };

    await acceptPlan('user-1', 'pending-1');

    const days = callsTo('training_plan_days', 'upsert')[0].args[0] as Array<Record<string, any>>;
    expect(days).toHaveLength(2);
    expect(days.map((d) => d.day_index)).toEqual([0, 1]);
    expect(days[0]).toMatchObject({
      user_id: 'user-1',
      pending_plan_id: 'pending-1',
      title: 'Day 1 · Lower B',
      // The client chooses which calendar day a training day falls on.
      date: null,
      status: 'planned',
    });

    // A training plan puts nothing in the fridge or on the shopping list.
    expect(callsTo('meal_plans', 'insert')).toHaveLength(0);
    expect(callsTo('shopping_list_items', 'insert')).toHaveLength(0);

    const queued = callsTo('bridge_outbox', 'insert')[0].args[0] as Record<string, any>;
    expect(queued.scopes).toEqual(['training_plan.write']);
  });
});

describe('declining a plan', () => {
  it('queues plan.declined with the client\'s own words, and writes nothing else', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    stubs.pending_plans = {
      row: {
        data: {
          ...pendingPlan(MEAL_ENVELOPE),
          status: 'declined',
          decline_reason: 'Travelling next week, can we start on the 21st',
        },
        error: null,
      },
    };

    const result = await declinePlan(
      'user-1',
      'pending-1',
      'Travelling next week, can we start on the 21st',
    );
    expect(result.ok).toBe(true);

    const row = callsTo('bridge_outbox', 'insert')[0].args[0] as Record<string, any>;
    expect(row.event_type).toBe('plan.declined');
    expect(row.payload.reason).toBe('Travelling next week, can we start on the 21st');

    // Declining is the whole point of an offer: nothing lands anywhere.
    expect(callsTo('meal_plans', 'insert')).toHaveLength(0);
    expect(callsTo('shopping_list_items', 'insert')).toHaveLength(0);
    expect(callsTo('training_plan_days', 'upsert')).toHaveLength(0);
  });

  it('sends null rather than an invented reason when the client gave none', async () => {
    stubs.trainer_links = { row: { data: LINK, error: null } };
    stubs.pending_plans = { row: { data: { ...pendingPlan(MEAL_ENVELOPE), status: 'declined' }, error: null } };

    await declinePlan('user-1', 'pending-1', '   ');

    const row = callsTo('bridge_outbox', 'insert')[0].args[0] as Record<string, any>;
    expect(row.payload.reason).toBeNull();
  });
});

describe('daily summaries and the scope gate', () => {
  const linkWith = (scopes: string[]): TrainerLink => ({ ...LINK, scopes_granted: scopes });

  /** A builder that would happily produce a summary, so the gate is what stops it. */
  const willing = (summary: Record<string, number>): SummaryBuilder =>
    jest.fn().mockResolvedValue(summary) as unknown as SummaryBuilder;

  function buildersFor(): { builders: Record<SummaryKind, SummaryBuilder>; spies: Record<SummaryKind, jest.Mock> } {
    const builders = {
      activity: willing({ active_minutes: 74, kcal: 612, workouts: 1 }),
      nutrition: willing({ kcal: 1830, protein: 120, fat: 50, carbs: 190, meals_logged: 3 }),
      sleep: willing({ hours: 7.5, awakenings: 1 }),
      weight: willing({ weight_kg: 71.4 }),
    } as Record<SummaryKind, SummaryBuilder>;
    return { builders, spies: builders as unknown as Record<SummaryKind, jest.Mock> };
  }

  it('emits only the kinds whose scope was granted', async () => {
    const { builders } = buildersFor();
    const link = linkWith(['activity.daily_summary', 'meal_plan.write']);

    const out = await collectSummaries(link, '2026-09-13', builders);

    expect(out.map((s) => s.kind)).toEqual(['activity']);
    expect(out[0].scope).toBe('activity.daily_summary');
    expect(out[0].payload).toEqual({
      kind: 'activity',
      date: '2026-09-13',
      summary: { active_minutes: 74, kcal: 612, workouts: 1 },
    });
  });

  it('never even builds a summary for a scope that was not granted', async () => {
    const { builders, spies } = buildersFor();
    const link = linkWith(['activity.daily_summary']);

    await collectSummaries(link, '2026-09-13', builders);

    // The privacy property: the grant is checked before the data is read, so an
    // ungranted summary does not exist in memory at any point.
    expect(spies.activity).toHaveBeenCalledTimes(1);
    expect(spies.nutrition).not.toHaveBeenCalled();
    expect(spies.weight).not.toHaveBeenCalled();
    expect(spies.sleep).not.toHaveBeenCalled();
  });

  it('keeps sleep off unless it was granted, like every other kind', async () => {
    const { builders, spies } = buildersFor();

    const withoutSleep = await collectSummaries(linkWith(['weight.daily']), '2026-09-13', builders);
    expect(withoutSleep.map((s) => s.kind)).toEqual(['weight']);
    expect(spies.sleep).not.toHaveBeenCalled();

    const withSleep = await collectSummaries(
      linkWith(['sleep.daily_summary']),
      '2026-09-13',
      builders,
    );
    expect(withSleep.map((s) => s.kind)).toEqual(['sleep']);
  });

  it('emits nothing at all for a link that granted no outbound scope', async () => {
    const { builders } = buildersFor();
    const out = await collectSummaries(linkWith(['meal_plan.write']), '2026-09-13', builders);
    expect(out).toEqual([]);
  });

  it('sends the day kcal and nulls for the four figures Holo does not have', async () => {
    // Contract 1.1: `kcal` required, the macros and the meal count nullable. A
    // null is not a zero, and inventing zeros here would read as a day of eating
    // nothing but calories.
    stubs.daily_user_rollups = { row: { data: { kcal: 1834.6 }, error: null } };

    const summary = await SUMMARY_BUILDERS.nutrition('user-1', '2026-09-13');

    expect(summary).toEqual({
      kcal: 1835,
      protein: null,
      fat: null,
      carbs: null,
      meals_logged: null,
    });
    // And it is a payload the contract accepts, not just a shape we like.
    expect(
      HoloEventPayload.safeParse({ kind: 'nutrition', date: '2026-09-13', summary }).success,
    ).toBe(true);
  });

  it('sends nothing for a day the client logged no food', async () => {
    // No row is how this contract says "no data" (§2.5). A zero would be a claim
    // about the client's eating rather than about the rollup.
    stubs.daily_user_rollups = { row: { data: null, error: null } };
    expect(await SUMMARY_BUILDERS.nutrition('user-1', '2026-09-13')).toBeNull();

    stubs.daily_user_rollups = { row: { data: { kcal: 0 }, error: null } };
    expect(await SUMMARY_BUILDERS.nutrition('user-1', '2026-09-13')).toBeNull();
  });

  it('reads the rollup and the journal totals, nothing else', async () => {
    // §3.1: `user_events` is the meal diary and is refused, and inventory never
    // crosses the bridge under any scope. The journal (`meals`) is read for the
    // day's totals only; the two tables are the whole of what it may see.
    stubs.daily_user_rollups = { row: { data: { kcal: 1200 }, error: null } };

    await SUMMARY_BUILDERS.nutrition('user-1', '2026-09-13');

    expect([...new Set(calls.map((c) => c.table))]).toEqual(['daily_user_rollups', 'meals']);
  });

  it('adds the day macro totals from the journal, and only totals', async () => {
    stubs.daily_user_rollups = { row: { data: { kcal: 1840 }, error: null } };
    stubs.meals = { list: { data: [
      { kcal: 600, protein_g: 48.4, fat_g: 20, carbs_g: 55 },
      { kcal: 640, protein_g: 52, fat_g: 18.6, carbs_g: 70 },
      { kcal: 600, protein_g: 38, fat_g: 19, carbs_g: 70.4 },
    ], error: null } };

    const summary = await SUMMARY_BUILDERS.nutrition('user-1', '2026-09-13');

    expect(summary).toEqual({ kcal: 1840, protein: 138, fat: 58, carbs: 195, meals_logged: 3 });
    expect(HoloEventPayload.safeParse({ kind: 'nutrition', date: '2026-09-13', summary }).success).toBe(true);
  });

  it('queues the nutrition summary and still has nothing else to send', async () => {
    stubs.daily_user_rollups = { row: { data: { kcal: 2010 }, error: null } };

    // Granting all four kinds produces one event: the other three builders have
    // no data at all behind them. See the header of src/bridge/summaries.ts.
    const out = await collectSummaries(
      linkWith(['activity.daily_summary', 'nutrition.daily_summary', 'sleep.daily_summary', 'weight.daily']),
      '2026-09-13',
      SUMMARY_BUILDERS,
    );
    expect(out.map((s) => s.kind)).toEqual(['nutrition']);

    stubs.trainer_links = { list: { data: [linkWith(['nutrition.daily_summary'])], error: null } };
    const counts = await runDailySummaries('2026-09-13');
    expect(counts.queued).toBe(1);

    const rows = callsTo('bridge_outbox', 'insert');
    expect(rows).toHaveLength(1);
    const row = rows[0].args[0] as Record<string, any>;
    expect(row.scopes).toEqual(['nutrition.daily_summary']);
    expect(row.payload.summary.kcal).toBe(2010);
    expect(row.payload.summary.protein).toBeNull();
  });

  it('queues nothing for a link that granted only the kinds Holo cannot fill', async () => {
    stubs.trainer_links = {
      list: { data: [linkWith(['activity.daily_summary', 'sleep.daily_summary', 'weight.daily'])], error: null },
    };

    const counts = await runDailySummaries('2026-09-13');

    expect(counts.queued).toBe(0);
    expect(callsTo('bridge_outbox', 'insert')).toHaveLength(0);
  });

  it('refuses to grant a scope Holo has no data behind, and grants nutrition', () => {
    // The Trainer screen shows the first three disabled; the server refuses them
    // too, so a crafted request cannot collect a consent that would never be
    // honoured. Nutrition became grantable with 1.1, together with the data.
    expect(checkScopes(['activity.daily_summary'])).toMatchObject({
      ok: false,
      reason: 'not_grantable',
    });
    expect(checkScopes(['sleep.daily_summary'])).toMatchObject({ ok: false, reason: 'not_grantable' });
    expect(checkScopes(['weight.daily'])).toMatchObject({ ok: false, reason: 'not_grantable' });
    expect(checkScopes(['nutrition.daily_summary'])).toEqual({
      ok: true,
      scopes: ['nutrition.daily_summary'],
    });
  });

  it('fails a whole grant that names something outside the contract', () => {
    // Contract §2.3: a grant naming a denied scope is rejected whole, not filtered
    // down to the parts that are allowed.
    expect(checkScopes(['training_plan.write', 'fridge.inventory'])).toMatchObject({
      ok: false,
      reason: 'unknown_scope',
    });
    expect(checkScopes([])).toMatchObject({ ok: false, reason: 'empty' });
    expect(checkScopes(['meal_plan.write', 'recipe.write'])).toMatchObject({
      ok: true,
      scopes: ['meal_plan.write', 'recipe.write'],
    });
  });
});

describe('the trainer name in the link response', () => {
  it('reads it from professional.display_name', () => {
    // Where contract 1.1 puts it. `trainer_name` is stored from this and nowhere
    // else, and the card reads "New plan from <name>" when it is set.
    const parsed = LinkResponse.parse({
      client_id: '9f3c2a10-8b4d-4e6f-a1b2-c3d4e5f60718',
      link_id: '4b2f1a8c-9d7e-4c31-b5a6-0e8f7d6c5b4a',
      professional: { display_name: 'Marta K.' },
    });

    expect(parsed.professional?.display_name).toBe('Marta K.');
  });

  it('links without a name against a Best Trainer that predates 1.1', () => {
    // The client is halfway through consenting when this call is made, so an
    // older answer must link and fall back to "your trainer", not fail.
    const parsed = LinkResponse.safeParse({
      client_id: '9f3c2a10-8b4d-4e6f-a1b2-c3d4e5f60718',
      link_id: '4b2f1a8c-9d7e-4c31-b5a6-0e8f7d6c5b4a',
    });

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.professional).toBeUndefined();
  });
});
