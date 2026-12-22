/**
 * Spec 20 over the Academy source: every tap target speaks to VoiceOver,
 * every animation has a Reduce Motion path and nothing loops, and text
 * scales with Dynamic Type (only the emoji disc is sized to its circle).
 */

import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '..', '..', '..');
const DIRS = ['screens/academy', 'components/academy', 'components/academy/lesson'].map((d) => path.join(SRC, d));
const FILES = DIRS.flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.tsx')).map((f) => path.join(d, f)));
const read = (f: string) => fs.readFileSync(f, 'utf8');
const rel = (f: string) => path.relative(SRC, f);

/** The opening tag starting at `from`, up to its `>` outside braces and strings. */
function openingTag(s: string, from: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
    } else if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return s.slice(from, i + 1);
  }
  return s.slice(from);
}

const touchables = FILES.flatMap((f) => {
  const s = read(f);
  return [...s.matchAll(/<(TouchableOpacity|Pressable)\b/g)].map((m) => {
    const tag = openingTag(s, m.index!);
    const end = tag.endsWith('/>') ? m.index! + tag.length : s.indexOf(`</${m[1]}>`, m.index!);
    return { at: `${rel(f)}:${s.slice(0, m.index).split('\n').length}`, tag, body: s.slice(m.index! + tag.length, end) };
  });
});

it('finds the Academy tap targets', () => {
  expect(FILES.length).toBeGreaterThanOrEqual(12);
  expect(touchables.length).toBeGreaterThanOrEqual(20);
});

it('every tap target has a role, and a label or its own text', () => {
  const hidden = (tag: string) => /accessibilityElementsHidden|importantForAccessibility="no"/.test(tag);
  const missing = touchables
    .filter((x) => !hidden(x.tag))
    .filter((x) => !/accessibilityRole=/.test(x.tag) || !(/accessibilityLabel=/.test(x.tag) || /<Text\b/.test(x.body)))
    .map((x) => x.at);
  expect(missing).toEqual([]);
});

it('a control hidden from VoiceOver has a spoken twin (the order arrows)', () => {
  const hidden = touchables.filter((x) => /accessibilityElementsHidden/.test(x.tag)).map((x) => x.at);
  const twins = ['components/academy/lesson/Questions.tsx', 'components/academy/lesson/V3Questions.tsx'];
  expect(hidden.every((at) => twins.some((f) => at.startsWith(f)))).toBe(true);
  for (const f of twins) expect(read(path.join(SRC, f))).toMatch(/accessibilityActions/);
});

it('every animation sits behind Reduce Motion, and only the ring glow pulses', () => {
  const animated = FILES.filter((f) => /withTiming|withSpring|entering=|FadeIn|LayoutAnimation/.test(read(f)));
  expect(animated.length).toBeGreaterThan(0);
  expect(animated.filter((f) => !/reduceMotion|useReduceMotion/.test(read(f))).map(rel)).toEqual([]);
  // The ring glow's slow breath is the one allowed loop, and it stops under Reduce Motion.
  expect(FILES.filter((f) => /withRepeat|Animated\.loop|withSequence/.test(read(f))).map(rel)).toEqual(['components/academy/RingGlow.tsx']);
  expect(read(path.join(SRC, 'components/academy/RingGlow.tsx'))).toMatch(/if \(reduceMotion\) \{\s*cancelAnimation/);
});

it('amber appears only where something ends soon, on gifts and on money', () => {
  // Each line that paints amber, by file, with what it marks. A new amber line fails here until it is reviewed.
  const ALLOWED: Record<string, { count: number; marks: string }> = {
    'screens/academy/AcademyCookScreen.tsx': { count: 6, marks: 'ends-soon rows and the rescue pill for ending products' },
    'components/academy/PathParts.tsx': { count: 1, marks: 'the Day 21 gift on the Pearl path, its chapter and its ring (useGold, the one gold source)' },
    'screens/academy/AcademyDoneScreen.tsx': { count: 2, marks: 'saved money tile' },
    'screens/academy/AcademyVideoScreen.tsx': { count: 3, marks: 'gift pill' },
    'screens/academy/AcademyGiftScreen.tsx': { count: 2, marks: 'gift disc and eyebrow' },
    'screens/academy/AcademyProductScreen.tsx': { count: 3, marks: 'at-home pill when it ends soon' },
    'screens/academy/AcademySkillsScreen.tsx': { count: 2, marks: 'saved money tile' },
    'screens/academy/AcademyWallScreen.tsx': { count: 3, marks: 'Holo Chef diploma, gold on v2 board 1 (screen 04)' },
  };
  const amber = /colors\.warning|AMBER_TINT|AMBER_BORDER|F5C156/;
  const found: Record<string, number> = {};
  for (const f of FILES) {
    const n = read(f).split('\n').filter((l) => amber.test(l) && !/^\s*(import|export)\b/.test(l)).length;
    if (n) found[rel(f)] = n;
  }
  expect(found).toEqual(Object.fromEntries(Object.entries(ALLOWED).map(([f, v]) => [f, v.count])));
});

it('text scales with Dynamic Type; only the emoji disc keeps its size', () => {
  const fixed = FILES.flatMap((f) => [...read(f).matchAll(/allowFontScaling=\{false\}|maxFontSizeMultiplier=/g)].map(() => rel(f)));
  // 24 Nov 2026: the product disc is a Holo image now (HoloEmoji), so no text keeps a fixed size.
  expect(fixed).toEqual([]);
  expect(read(path.join(SRC, 'components/academy/lesson/LessonParts.tsx'))).toMatch(/<HoloEmoji emoji=\{getProductIcon\(name\)\}/);
});
