/**
 * Savings badges once earned are recorded and never taken away; the old rule's
 * badges are recorded on the first read. The DB is a fake client.
 */

import { evaluateBadges } from '../../src/achievements/engine';
import { KEPT_MARKER, keptBefore, loadKeptSavings, recordKeptSavings, rowsToRecord } from '../../src/achievements/keptSavings';

function fakeClient(rows: { achievement_type: string; metadata: Record<string, unknown> | null }[], error: unknown = null) {
  const calls: { op: string; args: unknown[] }[] = [];
  const query = {
    select: (...args: unknown[]) => (calls.push({ op: 'select', args }), query),
    eq: (...args: unknown[]) => (calls.push({ op: 'eq', args }), query),
    in: (...args: unknown[]) => (calls.push({ op: 'in', args }), Promise.resolve({ data: error ? null : rows, error })),
    upsert: (...args: unknown[]) => (calls.push({ op: 'upsert', args }), Promise.resolve({ error: null })),
  };
  return { client: { from: (table: string) => (calls.push({ op: 'from', args: [table] }), query) } as any, calls };
}

describe('kept Savings badges', () => {
  it('the first read keeps what the old rule gave, records it and the marker once', async () => {
    const { client, calls } = fakeClient([]);
    const loaded = await loadKeptSavings(client, 'u1');
    expect(loaded).toEqual({ earned: new Map(), migrated: false });

    const kept = keptBefore(loaded, 120, 'UAH');
    expect([...kept.keys()]).toEqual(['saved_50', 'saved_100']);
    const badges = evaluateBadges({ saved_50: 120, saved_100: 120, saved_500: 120 }, 'premium', 41.5, { currency: 'UAH', earned: kept });
    const rows = rowsToRecord('u1', loaded!, badges, 'UAH');
    expect(rows.map((r) => [r.achievement_type, r.tier, r.metadata])).toEqual([
      ['v2_saved_50', 'bronze', { target: 50, currency: 'UAH' }],
      ['v2_saved_100', 'bronze', { target: 100, currency: 'UAH' }],
      [KEPT_MARKER, 'bronze', {}],
    ]);

    await recordKeptSavings(client, rows);
    const upsert = calls.find((c) => c.op === 'upsert')!;
    expect(upsert.args[1]).toEqual({ onConflict: 'user_id,achievement_type,tier', ignoreDuplicates: true });
  });

  it('after the marker, a recorded badge stays earned below the new threshold and the old rule no longer gives new ones', async () => {
    const { client } = fakeClient([
      { achievement_type: KEPT_MARKER, metadata: {} },
      { achievement_type: 'v2_saved_50', metadata: { target: 50, currency: 'UAH' } },
    ]);
    const loaded = await loadKeptSavings(client, 'u1');
    const kept = keptBefore(loaded, 120, 'UAH');
    expect([...kept.keys()]).toEqual(['saved_50']);
    const by = Object.fromEntries(evaluateBadges({ saved_50: 120, saved_100: 120, saved_500: 120 }, 'premium', 41.5, { currency: 'UAH', earned: kept }).map((b) => [b.key, b]));
    expect(by.saved_50).toMatchObject({ target: 50, earned: true });
    expect(by.saved_100).toMatchObject({ target: 5000, earned: false });
    expect(rowsToRecord('u1', loaded!, Object.values(by), 'UAH')).toEqual([]);
  });

  it('a badge earned at the new threshold is recorded at that target', async () => {
    const { client } = fakeClient([{ achievement_type: KEPT_MARKER, metadata: {} }]);
    const loaded = await loadKeptSavings(client, 'u1');
    const badges = evaluateBadges({ saved_50: 2100, saved_100: 2100, saved_500: 2100 }, 'premium', 41.5, { currency: 'UAH', earned: keptBefore(loaded, 2100, 'UAH') });
    expect(rowsToRecord('u1', loaded!, badges, 'UAH').map((r) => [r.achievement_type, r.metadata])).toEqual([['v2_saved_50', { target: 2000, currency: 'UAH' }]]);
  });

  it('when the record cannot be read, the old rule still counts and nothing is written', async () => {
    const { client } = fakeClient([], { message: 'down' });
    const loaded = await loadKeptSavings(client, 'u1');
    expect(loaded).toBeNull();
    expect([...keptBefore(loaded, 60, 'UAH').keys()]).toEqual(['saved_50']);
  });

  it('a record without a usable target stays earned and shows today’s threshold', async () => {
    const { client } = fakeClient([
      { achievement_type: KEPT_MARKER, metadata: {} },
      { achievement_type: 'v2_saved_50', metadata: null },
    ]);
    const loaded = await loadKeptSavings(client, 'u1');
    const by = Object.fromEntries(evaluateBadges({ saved_50: 10 }, 'premium', 41.5, { currency: 'UAH', earned: keptBefore(loaded, 10, 'UAH') }).map((b) => [b.key, b]));
    expect(by.saved_50).toMatchObject({ target: 2000, earned: true });
  });
});
