/**
 * The Academy migration, its rollback and the two copies of academy/types.ts
 * must agree: the type lists are the migration's check constraints, the
 * rollback undoes every table, event, flag and the bucket, and the frontend
 * copy is byte-identical to this one.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ACADEMY_EVENT_TYPES,
  ACADEMY_FLAGS,
  ACADEMY_GIFT_FEATURES,
  ACADEMY_MEDIA_BUCKET,
  ACADEMY_NODE_KINDS,
  PRODUCT_FACT_KEYS,
  PRODUCT_FACT_SOURCES,
} from '../../src/academy/types';

const root = path.join(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const MIGRATION = read('supabase/migrations/20261109140000_academy_v1.sql');
const ROLLBACK = read('supabase/migrations/rollback/20261109140000_academy_v1_rollback.sql');
const code = (sql: string) => sql.replace(/--.*$/gm, '');

/** The quoted values of `<column> ... check (<column> in (...))`, in order. */
function checkList(sql: string, column: string): string[] {
  const m = new RegExp(`check \\(${column} in \\(([^)]*)\\)`).exec(code(sql));
  if (!m) throw new Error(`no check list for ${column}`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

const createdTables = [...code(MIGRATION).matchAll(/create table public\.(\w+)/g)].map((m) => m[1]);
const BASE_EVENTS = checkList(ROLLBACK, 'event_type');

describe('academy_v1 migration', () => {
  it('creates the six Academy tables', () => {
    expect(createdTables.sort()).toEqual([
      'academy_answers',
      'academy_atlas',
      'academy_gifts',
      'academy_node_completions',
      'academy_progress',
      'product_facts',
    ]);
  });

  it('has no rhythm columns on academy_progress (decision 16)', () => {
    const progress = /create table public\.academy_progress \(([\s\S]*?)\n\);/.exec(MIGRATION)![1];
    for (const col of ['rhythm_days', 'rest_days_used_week', 'rest_week_start']) expect(progress).not.toContain(col);
    expect(progress).toContain('days_completed integer not null default 0 check (days_completed between 0 and 21)');
  });

  it('the Premium week migration adds premium.week to the gift list, the four single features kept', () => {
    const week = read('supabase/migrations/20261116170000_academy_gift_premium_week.sql');
    expect(checkList(week, 'feature_key')).toEqual([...ACADEMY_GIFT_FEATURES, 'premium.week']);
  });

  it('matches the type lists', () => {
    expect(checkList(MIGRATION, 'kind')).toEqual([...ACADEMY_NODE_KINDS]);
    expect(checkList(MIGRATION, 'feature_key')).toEqual([...ACADEMY_GIFT_FEATURES]);
    expect(checkList(MIGRATION, 'fact_key')).toEqual([...PRODUCT_FACT_KEYS]);
    expect(checkList(MIGRATION, 'source')).toEqual([...PRODUCT_FACT_SOURCES]);
  });

  it('widens user_events by exactly the Academy events, none of the dropped ones', () => {
    expect(checkList(MIGRATION, 'event_type')).toEqual([...BASE_EVENTS, ...ACADEMY_EVENT_TYPES]);
    expect(ACADEMY_EVENT_TYPES).not.toContain('academy_rest_day_used');
    expect(ACADEMY_EVENT_TYPES).not.toContain('academy_rhythm_reset');
  });

  it('seeds every Academy flag OFF', () => {
    for (const flag of ACADEMY_FLAGS) expect(MIGRATION).toMatch(new RegExp(`\\('${flag}', false,`));
  });

  it('turns on RLS for every table, with read-own policies and no client writes', () => {
    const sql = code(MIGRATION);
    for (const t of createdTables) {
      expect(sql).toContain(`alter table public.${t} enable row level security;`);
      expect(sql).toMatch(new RegExp(`on public\\.${t}\\s+for select to authenticated`));
      expect(sql).toMatch(new RegExp(`revoke insert, update, delete on[\\s\\S]*public\\.${t}[\\s\\S]*from anon, authenticated;`));
      if (t !== 'product_facts') {
        expect(sql).toMatch(new RegExp(`on public\\.${t}\\s+for select to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`));
      }
    }
  });

  it('gives every client-replayed write table a per-user idempotency key', () => {
    for (const t of ['academy_node_completions', 'academy_answers']) {
      expect(MIGRATION).toContain(`constraint ${t}_idempotency unique (user_id, idempotency_key)`);
    }
  });

  it('creates the media bucket for MP4 videos and JPG posters', () => {
    expect(MIGRATION).toContain(
      `values ('${ACADEMY_MEDIA_BUCKET}', '${ACADEMY_MEDIA_BUCKET}', true, 4194304, array['video/mp4', 'image/jpeg'])`,
    );
  });
});

describe('academy_v1 rollback', () => {
  it('drops every table the migration creates', () => {
    for (const t of createdTables) expect(ROLLBACK).toContain(`drop table if exists public.${t};`);
  });

  it('restores the pre-Academy event list after deleting Academy events', () => {
    expect(BASE_EVENTS).toEqual([
      'purchase_added',
      'inventory_added',
      'inventory_consumed',
      'recipe_cooked',
      'item_discarded',
      'item_expired_removed',
      'expiry_check',
      'recipe_opened',
    ]);
    expect(ROLLBACK.indexOf("delete from public.user_events where event_type like 'academy\\_%';")).toBeGreaterThan(-1);
    expect(ROLLBACK.indexOf('delete from public.user_events')).toBeLessThan(ROLLBACK.indexOf('add constraint user_events_event_type_check'));
  });

  it('deletes every Academy flag', () => {
    for (const flag of ACADEMY_FLAGS) expect(ROLLBACK).toContain(`'${flag}'`);
  });

  it('deletes the bucket only when empty, inside one transaction', () => {
    const sql = code(ROLLBACK);
    expect(sql.trim().startsWith('begin;')).toBe(true);
    expect(sql.trim().endsWith('commit;')).toBe(true);
    expect(sql).toContain("select set_config('storage.allow_delete_query', 'true', true);");
    expect(sql).toContain(`not exists (select 1 from storage.objects where bucket_id = '${ACADEMY_MEDIA_BUCKET}')`);
    expect(sql).not.toContain('delete from storage.objects');
  });
});

describe('academy types mirror', () => {
  it('frontend/src/academy/types.ts is byte-identical to backend/src/academy/types.ts', () => {
    expect(read('frontend/src/academy/types.ts')).toBe(read('backend/src/academy/types.ts'));
  });
});
