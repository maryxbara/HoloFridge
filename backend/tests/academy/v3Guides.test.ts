/**
 * Lesson rhythm (handoff/academy-guide): the shipped guides are the delivered
 * ones for the shipped lessons, unchanged; every teach item's source is in the
 * lesson's own file; the copy keeps Holo's rules; the lesson view gives the
 * guide in EN or UA with the teacher's lines, and null without a guide.
 */
import fs from 'node:fs';
import path from 'node:path';
import { V3_FILES, V3_GUIDES, V3_REACTIONS, v3Entry, v3GuideView } from '../../src/academy/content/v3/load';
import { EXCLAMATION, MEDICAL, UNLIMITED } from '../../src/academy/content/v3/validate';

const root = path.join(__dirname, '../../..');
const dir = path.join(root, 'handoff/academy-guide');
const shippedIds = Object.values(V3_FILES).flatMap((levels) => Object.values(levels ?? {}).flatMap((f) => f.lessons.map((l) => l.id)));

const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'source' || k === 'kind' || k === 'who' ? [] : strings(x))) : [];

// 19 Nov 2026: shipped copy carries 15 languages; the delivered files and these rules are EN and UA.
const enUa = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(enUa)
  : v && typeof v === 'object' ? ('en' in v && 'ua' in v ? { en: (v as any).en, ua: (v as any).ua } : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enUa(x)])))
  : v;

describe('shipped guides', () => {
  it('are version 2 and cover every shipped lesson, and nothing that is not shipped', () => {
    expect(V3_GUIDES.version).toBe(2);
    expect(new Set(Object.keys(V3_GUIDES.guides))).toEqual(new Set(shippedIds));
    expect(shippedIds).toHaveLength(1000);
  });

  it('are copied unchanged from the delivered guide files, and reactions.json too', () => {
    if (!fs.existsSync(dir)) return;
    const delivered = Object.assign({}, ...V3_GUIDES.batches.map((b) => JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith(`${b}_`))!), 'utf8')).guides));
    for (const [id, g] of Object.entries(V3_GUIDES.guides)) expect(enUa(g)).toEqual(enUa(delivered[id]));
    expect(enUa(V3_REACTIONS)).toEqual(enUa(JSON.parse(fs.readFileSync(path.join(dir, 'reactions.json'), 'utf8'))));
  });

  it('take every source from the lesson’s own file, with a known kind and a halfway beat inside the four questions', () => {
    for (const [id, g] of Object.entries(V3_GUIDES.guides)) {
      const { sources } = v3Entry(id)!;
      expect(['holo', 'legram']).toContain(g.who);
      expect(g.midBeatAfter).toBeGreaterThanOrEqual(1);
      expect(g.midBeatAfter).toBeLessThan(4);
      for (const it of g.teach) {
        expect([id, it.kind, it.source in sources]).toEqual([id, expect.stringMatching(/^(fact|reveal)$/), true]);
        expect([id, it.fromQ]).toEqual([id, expect.any(Number)]);
      }
    }
  });

  it('keep Holo’s copy rules in EN and UA: no "!", never "unlimited", no medical words', () => {
    const all = [...strings(enUa(V3_GUIDES.guides)), ...strings(enUa(V3_REACTIONS))];
    expect(all.length).toBeGreaterThan(1000);
    expect(all.filter((s) => EXCLAMATION.test(s) || UNLIMITED.test(s) || MEDICAL.test(s))).toEqual([]);
  });
});

describe('the guide view', () => {
  it('gives UA, the teacher’s intro and bridge line, and each item’s source title', () => {
    const id = 'fh1-10-1';
    const view = v3GuideView(id, 'uk', v3Entry(id)!.sources)!;
    const g = V3_GUIDES.guides[id];
    expect(view.who).toBe('holo');
    expect(view.intro).toBe(V3_REACTIONS.intro.holo.ua);
    expect(view.reactions.bridge).toBe(V3_REACTIONS.bridgeHolo.ua);
    expect(view.reactions.correct).toEqual(V3_REACTIONS.correct.map((l) => l.ua));
    expect(view.mid_beat_after).toBe(g.midBeatAfter);
    expect(view.teach[0]).toEqual({ kind: 'reveal', q: (g.teach[0] as { q: { ua: string } }).q.ua, a: (g.teach[0] as { a: { ua: string } }).a.ua, source: expect.objectContaining({ title: expect.any(String) }) });
    expect(view.teach[0].source.title).not.toContain(' — ');
  });

  it('Legram says his own bridge line; a lesson without a guide gets null', () => {
    const sport = Object.keys(V3_GUIDES.guides).find((id) => V3_GUIDES.guides[id].who === 'legram')!;
    expect(v3GuideView(sport, 'en', v3Entry(sport)!.sources)!.reactions.bridge).toBe(V3_REACTIONS.bridgeLegram.en);
    expect(v3GuideView('fh1-3-9', 'en', {})).toBeNull();
  });
});
