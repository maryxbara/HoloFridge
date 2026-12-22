/**
 * npm run build:lessons -- <delivered.json> [...]
 * Writes the shipped V3 files, content/v3/tracks/<track>/<level>.json, from the
 * delivered batches (handoff/academy-content/*.json). Every lesson is copied as
 * written; each track file keeps the sources its lessons use and the versions
 * of the batches they came from. Run it with every delivered file each time.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { levelName, type V3Lesson, type V3TrackFile } from '../academy/content/v3/schema.js';
import { validateV3 } from '../academy/content/v3/validate.js';

const paths = process.argv.slice(2);
if (!paths.length) {
  console.log('Give the delivered files.');
  process.exit(1);
}
const delivered = paths.map((p) => JSON.parse(readFileSync(p, 'utf8')) as V3TrackFile);
const errors = validateV3(delivered);
if (errors.length) {
  for (const e of errors) console.log(e);
  console.log(`${errors.length} problems. Nothing written.`);
  process.exit(1);
}

const out = new Map<string, { lessons: V3Lesson[]; sources: V3TrackFile['sources']; versions: Set<string>; languages: string[] }>();
for (const file of delivered) {
  for (const lesson of file.lessons) {
    const key = `${lesson.track}/${levelName(lesson.level)}`;
    const into = out.get(key) ?? { lessons: [], sources: {}, versions: new Set(), languages: file.languages };
    into.lessons.push(lesson);
    into.versions.add(file.version);
    for (const q of lesson.questions) if (q.type !== 'bridge') into.sources[q.source] = file.sources[q.source];
    out.set(key, into);
  }
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../academy/content/v3/tracks');
for (const [key, f] of out) {
  const lessons = [...f.lessons].sort((a, b) => a.unit - b.unit || a.n - b.n);
  const sources = Object.fromEntries(Object.keys(f.sources).sort().map((k) => [k, f.sources[k]]));
  const file: V3TrackFile = { version: [...f.versions].join('+'), languages: f.languages, sources, lessons };
  mkdirSync(path.join(dir, path.dirname(key)), { recursive: true });
  writeFileSync(path.join(dir, `${key}.json`), `${JSON.stringify(file, null, 2)}\n`);
  console.log(`${key}: ${lessons.length} lessons`);
}
