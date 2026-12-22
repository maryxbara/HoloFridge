/**
 * npm run check:lessons -- <file.json> [...] [--complete]
 * Checks delivered V3 lesson files (any mix of tracks and levels), or the
 * shipped tracks/ files when none are given. --complete also asks for all 50
 * lessons of each level.
 */

import { readFileSync } from 'node:fs';
import { V3_FILES } from '../academy/content/v3/load.js';
import { validateV3 } from '../academy/content/v3/validate.js';

const args = process.argv.slice(2);
const complete = args.includes('--complete');
const paths = args.filter((a) => a !== '--complete');
const files: unknown[] = paths.length
  ? paths.map((p) => JSON.parse(readFileSync(p, 'utf8')) as unknown)
  : Object.values(V3_FILES).flatMap((levels) => Object.values(levels ?? {}));

const errors = validateV3(files, { complete });
const lessons = files.reduce<number>((n, f) => n + (Array.isArray((f as { lessons?: unknown[] })?.lessons) ? (f as { lessons: unknown[] }).lessons.length : 0), 0);
for (const e of errors) console.log(e);
console.log(errors.length ? `${errors.length} problems in ${lessons} lessons.` : `${lessons} lessons pass.`);
process.exit(errors.length ? 1 : 0);
