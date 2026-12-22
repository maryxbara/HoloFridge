/**
 * The academy_v2 migration and its rollback: the check lists are the type
 * lists, both new tables are read-own with no client writes, a certificate is
 * once per subject and level with a unique number, one exam attempt a day, the
 * flag is seeded OFF, and the rollback undoes all of it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ACADEMY_CERT_LEVELS, ACADEMY_CERT_SUBJECTS, ACADEMY_V2_FLAG } from '../../src/academy/types';

const root = path.join(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const MIGRATION = read('supabase/migrations/20261111150000_academy_v2.sql');
const ROLLBACK = read('supabase/migrations/rollback/20261111150000_academy_v2_rollback.sql');
const code = (sql: string) => sql.replace(/--.*$/gm, '');
const checkList = (column: string) => [...new RegExp(`check \\(${column} in \\(([^)]*)\\)`).exec(code(MIGRATION))![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
const TABLES = ['academy_exam_attempts', 'academy_certificates'];

describe('academy_v2 migration', () => {
  it('creates exactly the two v2 tables and the answer day column', () => {
    expect([...code(MIGRATION).matchAll(/create table public\.(\w+)/g)].map((m) => m[1])).toEqual(TABLES);
    expect(MIGRATION).toContain('alter table public.academy_answers\n  add column local_date date;');
  });

  it('matches the subject and level lists (V3 adds pro)', () => {
    expect(checkList('subject')).toEqual([...ACADEMY_CERT_SUBJECTS]);
    expect(checkList('level')).toEqual(ACADEMY_CERT_LEVELS.filter((l) => l !== 'pro'));
    const v3 = code(read('supabase/migrations/20261113150000_academy_v3_pro_level.sql'));
    expect([.../check \(level in \(([^)]*)\)/.exec(v3)![1].matchAll(/'([^']+)'/g)].map((x) => x[1])).toEqual([...ACADEMY_CERT_LEVELS]);
    const back = code(read('supabase/migrations/rollback/20261113150000_academy_v3_pro_level_rollback.sql')).trim();
    expect(back.startsWith('begin;') && back.endsWith('commit;')).toBe(true);
    expect(back).toContain("delete from public.academy_certificates where level = 'pro';");
    expect([.../check \(level in \(([^)]*)\)/.exec(back)![1].matchAll(/'([^']+)'/g)].map((x) => x[1])).toEqual(ACADEMY_CERT_LEVELS.filter((l) => l !== 'pro'));
  });

  it('gives a certificate once per subject and level, with a unique HA-XX-X-000000 number', () => {
    expect(MIGRATION).toContain('constraint academy_certificates_once unique (user_id, subject, level)');
    expect(MIGRATION).toContain('constraint academy_certificates_number unique (number)');
    expect(MIGRATION).toContain("lpad(nextval('public.academy_certificate_number_seq')::text, 6, '0')");
    for (const [subject, code2] of [['fridge', 'FR'], ['cooking', 'CO'], ['shopping', 'SH'], ['nutrition', 'NU'], ['movement', 'MO']]) {
      expect(MIGRATION).toContain(`when '${subject}' then '${code2}'`);
    }
    expect(MIGRATION).toContain("set search_path = ''");
  });

  it('allows one exam attempt per day and replays by idempotency key', () => {
    expect(MIGRATION).toContain('constraint academy_exam_attempts_day unique (user_id, node_id, local_date)');
    expect(MIGRATION).toContain('constraint academy_exam_attempts_idempotency unique (user_id, idempotency_key)');
  });

  it('is read-own only, with no client writes', () => {
    const sql = code(MIGRATION);
    for (const t of TABLES) {
      expect(sql).toContain(`alter table public.${t} enable row level security;`);
      expect(sql).toMatch(new RegExp(`on public\\.${t}\\s+for select to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`));
      expect(sql).toMatch(new RegExp(`revoke insert, update, delete on[\\s\\S]*public\\.${t}[\\s\\S]*from anon, authenticated;`));
    }
    expect(sql).toContain('revoke all on sequence public.academy_certificate_number_seq from anon, authenticated;');
  });

  it('seeds the flag OFF', () => {
    expect(MIGRATION).toMatch(new RegExp(`\\('${ACADEMY_V2_FLAG}', false,`));
  });
});

describe('academy_v2 rollback', () => {
  it('undoes every table, the function, the sequence, the column and the flag, in one transaction', () => {
    const sql = code(ROLLBACK).trim();
    expect(sql.startsWith('begin;')).toBe(true);
    expect(sql.endsWith('commit;')).toBe(true);
    for (const t of TABLES) expect(sql).toContain(`drop table if exists public.${t};`);
    expect(sql).toContain('drop function if exists public.academy_certificate_number();');
    expect(sql).toContain('drop sequence if exists public.academy_certificate_number_seq;');
    expect(sql).toContain('alter table public.academy_answers drop column if exists local_date;');
    expect(sql).toContain(`delete from public.feature_flags where key = '${ACADEMY_V2_FLAG}';`);
  });
});
