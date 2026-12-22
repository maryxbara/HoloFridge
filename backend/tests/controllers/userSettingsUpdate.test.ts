/**
 * PUT /api/users/settings stores what the app sends.
 *
 * `amount_display_style` was sent by the app and dropped here, so the column
 * kept its 'simple' default and an "exact" choice came back as "simple" on
 * every launch. Appearance is stored as the choice itself, 'system' included.
 *
 * Each setting keeps the time of its last change (settings_changed_at), and
 * an older change sent later — offline on one phone while another phone
 * changed it — is left out.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => {
  const updates: Record<string, unknown>[] = [];
  const db: { row: Record<string, unknown> | null; missingColumn: boolean } = { row: null, missingColumn: false };
  return {
    __updates: updates,
    __db: db,
    supabase: {
      from: jest.fn(() => {
        let columns = '';
        let written: Record<string, unknown> | null = null;
        const chain: any = {};
        chain.select = jest.fn((cols?: string) => {
          if (cols) columns = cols;
          return chain;
        });
        chain.eq = jest.fn(() => chain);
        chain.update = jest.fn((values: Record<string, unknown>) => {
          updates.push(values);
          written = values;
          return chain;
        });
        chain.single = jest.fn(async () => {
          if (written) {
            db.row = { ...db.row, ...written };
            return { data: db.row, error: null };
          }
          if (db.missingColumn && columns.includes('settings_changed_at')) {
            return { data: null, error: { code: '42703', message: 'column user_settings.settings_changed_at does not exist' } };
          }
          return db.row ? { data: db.row, error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
        });
        return chain;
      }),
    },
  };
});

import { userController } from '../../src/controllers/userController';
import { resolveSettingsWrite } from '../../src/services/settingsChangedAt';

const { __updates: updates, __db: db } = jest.requireMock('../../src/config/supabase') as {
  __updates: Record<string, unknown>[];
  __db: { row: Record<string, unknown> | null; missingColumn: boolean };
};

async function put(body: Record<string, unknown>) {
  const res: any = { status: jest.fn(() => res), json: jest.fn(() => res) };
  await userController.updateSettings({ user: { id: 'user-1' }, body } as any, res);
  return res;
}

beforeEach(() => {
  updates.length = 0;
  db.row = { id: 'row-1', appearance: 'dark', settings_changed_at: {} };
  db.missingColumn = false;
});

describe('updateSettings', () => {
  it('stores the amount display style', async () => {
    const res = await put({ amount_display_style: 'exact' });
    expect(res.status).not.toHaveBeenCalled();
    expect(updates[0]).toMatchObject({ amount_display_style: 'exact' });
  });

  it('ignores an amount display style the column does not allow', async () => {
    await put({ amount_display_style: 'huge', units: 'metric' });
    expect(updates[0]).not.toHaveProperty('amount_display_style');
    expect(updates[0]).toMatchObject({ units: 'metric' });
  });

  it.each(['light', 'dark', 'system'])('stores appearance %s as chosen', async (appearance) => {
    await put({ appearance });
    expect(updates[0]).toMatchObject({ appearance });
  });

  it('clears the voice and diet with an explicit null', async () => {
    await put({ holo_voice: null, diet_type: null });
    expect(updates[0]).toMatchObject({ holo_voice: null, diet_type: null });
  });

  it("stores Holo's jar goal with its currency, and clears both together", async () => {
    await put({ jar_goal: 40.5, jar_goal_currency: 'EUR' });
    expect(updates[0]).toMatchObject({ jar_goal: 40.5, jar_goal_currency: 'EUR' });
    await put({ jar_goal: null, jar_goal_currency: null });
    expect(updates[1]).toMatchObject({ jar_goal: null, jar_goal_currency: null });
  });

  it.each([
    [{ jar_goal: 50 }],
    [{ jar_goal: 50, jar_goal_currency: null }],
    [{ jar_goal: 0, jar_goal_currency: 'EUR' }],
    [{ jar_goal: -5, jar_goal_currency: 'EUR' }],
    [{ jar_goal: '50', jar_goal_currency: 'EUR' }],
    [{ jar_goal: 50, jar_goal_currency: 'eur' }],
    [{ jar_goal: 1e9, jar_goal_currency: 'EUR' }],
  ])('leaves out a jar goal the columns would refuse: %p', async (body) => {
    await put({ ...body, units: 'metric' });
    expect(updates[0]).not.toHaveProperty('jar_goal');
    expect(updates[0]).not.toHaveProperty('jar_goal_currency');
    expect(updates[0]).toMatchObject({ units: 'metric' });
  });
});

describe('newest change wins across phones', () => {
  it('stores a change with the time the user made it', async () => {
    const res = await put({ appearance: 'light', changed_at: { appearance: 1_000 } });
    expect(updates[0]).toMatchObject({ appearance: 'light', settings_changed_at: { appearance: 1_000 } });
    expect(res.json.mock.calls[0][0].data.settings_changed_at).toEqual({ appearance: 1_000 });
  });

  it('leaves out an older change sent after a newer one from another phone', async () => {
    db.row = { id: 'row-1', appearance: 'system', units: 'metric', settings_changed_at: { appearance: 2_000 } };
    const res = await put({ appearance: 'light', units: 'imperial', changed_at: { appearance: 1_000, units: 1_000 } });
    expect(updates[0]).not.toHaveProperty('appearance');
    expect(updates[0]).toMatchObject({ units: 'imperial', settings_changed_at: { appearance: 2_000, units: 1_000 } });
    expect(res.json.mock.calls[0][0].data).toMatchObject({ appearance: 'system', units: 'imperial' });
  });

  it('a resend of the same change is kept', async () => {
    db.row = { id: 'row-1', appearance: 'light', settings_changed_at: { appearance: 1_000 } };
    await put({ appearance: 'light', changed_at: { appearance: 1_000 } });
    expect(updates[0]).toMatchObject({ appearance: 'light' });
  });

  it('a change from an older app version (no time) counts as made now', async () => {
    db.row = { id: 'row-1', settings_changed_at: { appearance: 1_000 } };
    const before = Date.now();
    await put({ appearance: 'light' });
    const at = (updates[0].settings_changed_at as Record<string, number>).appearance;
    expect(updates[0]).toMatchObject({ appearance: 'light' });
    expect(at).toBeGreaterThanOrEqual(before);
  });

  it('a time from the future is stored as now, so a fast clock cannot lock a setting', async () => {
    await put({ appearance: 'light', changed_at: { appearance: Date.now() + 86_400_000 } });
    expect((updates[0].settings_changed_at as Record<string, number>).appearance).toBeLessThanOrEqual(Date.now());
  });

  it('before the migration has run, writes behave as before', async () => {
    db.missingColumn = true;
    const res = await put({ appearance: 'light', changed_at: { appearance: 1_000 } });
    expect(res.status).not.toHaveBeenCalled();
    expect(updates[0]).toMatchObject({ appearance: 'light' });
    expect(updates[0]).not.toHaveProperty('settings_changed_at');
  });

  it('consent and bookkeeping columns are never held back', () => {
    const write = resolveSettingsWrite(
      { ai_consent_accepted: true, ai_consent_at: 'x', updated_at: 'y', appearance: 'light' },
      { appearance: 1 },
      { ai_consent_accepted: 9_999, appearance: 9_999 },
      10_000,
    );
    expect(write.apply).toEqual({ ai_consent_accepted: true, ai_consent_at: 'x', updated_at: 'y' });
    expect(write.stale).toEqual(['appearance']);
  });
});
