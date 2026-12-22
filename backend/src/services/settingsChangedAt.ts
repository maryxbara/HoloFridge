/**
 * The newest change to a setting wins, whichever phone sends it last.
 *
 * The app sends, with each PUT /api/users/settings, the time the user made
 * each change (`changed_at`: { column: ms since epoch }), which for a change
 * made offline is well before the request. `user_settings.settings_changed_at`
 * keeps the time of the change each column holds, and a write older than that
 * is left out. Without it, an offline change sent late overwrote a newer one
 * made on another phone.
 *
 * A time from the future is taken as now, so a phone with its clock ahead
 * cannot lock a setting. A column sent without a time (an older app version)
 * counts as changed now, which is how every write behaved before.
 */

/** Written with the settings but not user choices that can conflict. */
const UNTIMED_COLUMNS: ReadonlySet<string> = new Set([
  'ai_consent_accepted',
  'ai_consent_at',
  'currency',
  'updated_at',
]);

type ChangedAt = Record<string, number>;

const asTimes = (value: unknown): ChangedAt =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as ChangedAt) : {};

export interface SettingsWrite {
  /** The columns to write. */
  apply: Record<string, unknown>;
  /** The new settings_changed_at for the row. */
  changedAt: ChangedAt;
  /** Columns left out because the row already holds a newer change. */
  stale: string[];
}

export function resolveSettingsWrite(
  updates: Record<string, unknown>,
  incoming: unknown,
  stored: unknown,
  now: number,
): SettingsWrite {
  const sent = asTimes(incoming);
  const held = asTimes(stored);
  const apply: Record<string, unknown> = {};
  const changedAt: ChangedAt = { ...held };
  const stale: string[] = [];

  for (const [column, value] of Object.entries(updates)) {
    if (UNTIMED_COLUMNS.has(column)) {
      apply[column] = value;
      continue;
    }
    const raw = Number(sent[column]);
    const at = Number.isFinite(raw) && raw > 0 ? Math.min(raw, now) : now;
    const previous = Number(held[column]);
    if (Number.isFinite(previous) && previous > at) {
      stale.push(column);
      continue;
    }
    apply[column] = value;
    changedAt[column] = at;
  }
  return { apply, changedAt, stale };
}

/** True when the database has no settings_changed_at column yet (migration not run). */
export function isMissingChangedAtColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  return /settings_changed_at/.test(error.message ?? '');
}
