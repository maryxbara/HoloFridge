/**
 * A `Text` whose copy is always shown in full: no ellipsis, no word cut in the
 * middle (Mariia, 13 Oct: Ukrainian topic cards read "Холодил / ьник і ї…",
 * "План харчув…" and "Активніс / ть").
 *
 * How it fits:
 * 1. Long words in the locale files carry soft hyphens (U+00AD) where they may
 *    break ("Холодиль\u00ADник"). When the platform splits a word, the split is
 *    moved to the nearest soft hyphen and drawn as "Холодиль-" / "ник", the way
 *    Mariia asked ("use - when the text continues on the next line").
 * 2. A word with no soft hyphen that still gets cut, or a string that needs
 *    more lines than `numberOfLines`, steps the font down 8% and lays out again,
 *    down to `minScale`.
 *
 * Lines are measured with no line limit (on iOS the lines `onTextLayout` reports
 * for a truncated `Text` still contain the whole string, so a cut is invisible);
 * `numberOfLines` is applied once the fit has settled. At full size with no
 * break to draw this renders exactly like `Text`: nothing changes for strings
 * that already fit.
 *
 * Use it for labels, titles, chips, pills and buttons that carry i18n copy.
 * Long user content in a one-line row (a product or recipe name) can keep the
 * ellipsis of a plain `Text`.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, type LayoutChangeEvent, type TextLayoutEvent, type TextProps, type TextStyle } from 'react-native';

/** One laid-out line as `onTextLayout` reports it (react-native does not export the type). */
export type TextLayoutLine = TextLayoutEvent['nativeEvent']['lines'][number];

export interface FitTextProps extends TextProps {
  /** Smallest font scale this will go to before it gives up (default 0.75: still readable). */
  minScale?: number;
}

export const SOFT_HYPHEN = '\u00AD';
const HYPHEN_BREAK = '-\n';
const STEP = 0.92;
const DEFAULT_FONT_SIZE = 14;
/** Hard stop for the measure → adjust loop; a settled fit normally takes 1–6 passes. */
const MAX_PASSES = 24;
/**
 * Line limit used while measuring. A `Text` with no limit at all is laid out by
 * iOS Fabric with NSLineBreakByClipping (react-native 0.86, issue #57501): when
 * the natural wrap would leave one short word on the last line, TextKit keeps it
 * on the previous line and clips it at the right edge ("Nutritional Information
 * (per se"). Any positive limit uses normal word wrapping, so measuring with a
 * limit no real string reaches sees the lines the platform would actually draw.
 * A FitText with no `numberOfLines` of its own keeps this limit after settling
 * for the same reason: unlimited would hand the drawing back to clipping mode.
 */
const MEASURE_LINE_LIMIT = 100;

/** Characters a line may legitimately end or start on without a word being split. */
const BOUNDARY = /[\s\u00A0\u00AD\-\u2010\u2011\u2012\u2013\u2014/\\.,;:!?()[\]{}"'«»„“”‘’…·•|+=&%*#@]/;

const textOf = (children: React.ReactNode): string | null => {
  if (typeof children === 'string') return children;
  if (typeof children === 'number') return String(children);
  if (Array.isArray(children)) {
    const parts = children.map(textOf);
    return parts.every((p): p is string => p !== null) ? parts.join('') : null;
  }
  return children === null || children === undefined || typeof children === 'boolean' ? '' : null;
};

/**
 * The platform reports lines after `textTransform` ("ПОКУПКИ" for children
 * "Покупки"), so everything is compared case-folded. Folded per character so
 * indexes still point into the original string ("ß" would otherwise become "SS").
 */
const fold = (s: string) =>
  s.replace(/./gsu, (ch) => {
    const up = ch.toLocaleUpperCase();
    return up.length === ch.length ? up : ch;
  });

/** The string actually handed to `Text`: chosen soft hyphens become "-" + line break. */
export const displayText = (text: string, breaks: readonly number[]): { display: string; origin: number[] } => {
  let display = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === SOFT_HYPHEN && breaks.includes(i)) {
      display += HYPHEN_BREAK;
      origin.push(i, i);
    } else {
      display += ch;
      origin.push(i);
    }
  }
  return { display, origin };
};

export type FitAction =
  | { kind: 'ok' }
  | { kind: 'shrink' }
  /** Draw a hyphen break at this index of the measured string (a soft hyphen). */
  | { kind: 'break'; at: number };

/**
 * Exported for tests. Reads the lines the platform laid out for `display`
 * (measured with no line limit) and says what to do next.
 */
export const planFit = (display: string | null, lines: readonly TextLayoutLine[], maxLines?: number): FitAction => {
  if (lines.length === 0) return { kind: 'ok' };
  if (maxLines !== undefined && lines.length > maxLines) return { kind: 'shrink' };
  const full = fold(display ?? lines.map((l) => l.text).join(''));
  let cursor = 0;
  for (let i = 0; i < lines.length - 1; i += 1) {
    const line = fold(lines[i].text.trim());
    if (!line) continue;
    const at = full.indexOf(line, cursor);
    if (at < 0) return { kind: 'ok' }; // Cannot relate the line to the string; leave it alone.
    cursor = at + line.length;
    const last = line[line.length - 1];
    const next = full[cursor];
    if (next === undefined) break;
    if (display === null) {
      if (!BOUNDARY.test(last) && !BOUNDARY.test(next)) return { kind: 'shrink' };
      continue;
    }
    // The line ends right at a soft hyphen: draw it.
    if (last === SOFT_HYPHEN) return { kind: 'break', at: cursor - 1 };
    if (next === SOFT_HYPHEN) return { kind: 'break', at: cursor };
    if (BOUNDARY.test(last) || BOUNDARY.test(next)) continue;
    // Split inside a word: move the split back to the word's last soft hyphen, if it has one.
    for (let j = cursor - 1; j >= 0; j -= 1) {
      const ch = full[j];
      if (ch === SOFT_HYPHEN) return { kind: 'break', at: j };
      if (BOUNDARY.test(ch)) break;
    }
    return { kind: 'shrink' };
  }
  return { kind: 'ok' };
};

interface Fit {
  scale: number;
  /** Indexes of soft hyphens in the source string that are drawn as "-" + line break. */
  breaks: number[];
  settled: boolean;
  /**
   * Bumped on every restart and used as the `Text` key. The new architecture
   * drops an `onTextLayout` whose lines equal the last one it sent, so a restart
   * that lands on an already-reported layout would never be measured and would
   * stay unsettled with no line limit; a fresh `Text` always reports.
   */
  gen: number;
}

const restart = (f: Fit): Fit => ({ scale: 1, breaks: [], settled: false, gen: f.gen + 1 });

export const FitText: React.FC<FitTextProps> = ({ minScale = 0.75, style, numberOfLines, onTextLayout, onLayout, children, ...rest }) => {
  const [fit, setFit] = useState<Fit>({ scale: 1, breaks: [], settled: false, gen: 0 });
  const text = textOf(children);
  const widthRef = useRef(0);
  const passesRef = useRef(0);
  const textRef = useRef(text);

  // A new string, or more room than before, starts again from full size. Not on
  // mount: the first measure may already have stepped the font down by then.
  useEffect(() => {
    if (textRef.current === text) return;
    textRef.current = text;
    passesRef.current = 0;
    setFit(restart);
  }, [text]);

  const flat = useMemo(() => (StyleSheet.flatten(style) || {}) as TextStyle, [style]);
  const scaled = useMemo<TextStyle | undefined>(() => {
    if (fit.scale === 1) return undefined;
    const fontSize = (flat.fontSize ?? DEFAULT_FONT_SIZE) * fit.scale;
    return {
      fontSize,
      ...(flat.lineHeight ? { lineHeight: flat.lineHeight * fit.scale } : null),
      ...(flat.letterSpacing ? { letterSpacing: flat.letterSpacing * fit.scale } : null),
    };
  }, [flat, fit.scale]);

  const shown = useMemo(() => (text === null ? null : displayText(text, fit.breaks)), [text, fit.breaks]);

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      onLayout?.(e);
      const width = e.nativeEvent.layout.width;
      if (width > widthRef.current + 1 && widthRef.current > 0) {
        passesRef.current = 0;
        setFit(restart);
      }
      widthRef.current = width;
    },
    [onLayout],
  );

  const handleTextLayout = useCallback(
    (e: TextLayoutEvent) => {
      onTextLayout?.(e);
      if (fit.settled) return;
      if (passesRef.current >= MAX_PASSES) {
        setFit((f) => ({ ...f, settled: true }));
        return;
      }
      passesRef.current += 1;
      const action = planFit(shown ? shown.display : null, e.nativeEvent.lines, numberOfLines);
      if (action.kind === 'ok') {
        setFit((f) => ({ ...f, settled: true }));
      } else if (action.kind === 'break' && shown) {
        const at = shown.origin[action.at];
        setFit((f) => (f.breaks.includes(at) ? { ...f, settled: true } : { ...f, breaks: [...f.breaks, at] }));
      } else if (fit.scale <= minScale) {
        setFit((f) => ({ ...f, settled: true }));
      } else {
        setFit((f) => ({ ...f, scale: Math.max(minScale, f.scale * STEP), breaks: [], settled: false }));
      }
    },
    [fit.scale, fit.settled, minScale, numberOfLines, onTextLayout, shown],
  );

  return (
    // No `adjustsFontSizeToFit` of its own: iOS shrinks letter-spaced labels
    // that already fit (the widget headers went small, 13 Oct). Only a measured
    // cut shrinks anything here; a caller's explicit flag is passed through.
    //
    // The line limit is applied once the fit has settled. While measuring, the
    // element lays out with a limit nothing reaches (see MEASURE_LINE_LIMIT),
    // because on iOS the lines reported for a truncated `Text` still contain the
    // whole string and the cut is invisible to `onTextLayout`. A string that
    // fits (the common case) never moves.
    <Text
      {...rest}
      key={fit.gen}
      style={scaled ? [style, scaled] : style}
      numberOfLines={fit.settled ? (numberOfLines ?? MEASURE_LINE_LIMIT) : MEASURE_LINE_LIMIT}
      onLayout={handleLayout}
      onTextLayout={handleTextLayout}
    >
      {shown ? shown.display : children}
    </Text>
  );
};

export default FitText;
