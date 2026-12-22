/**
 * FitText — copy is always shown in full: a word split by the platform is moved
 * to its soft hyphen and drawn with "-", anything else that is cut steps the
 * font down until the whole text shows (Mariia, 13 Oct: "Холодил / ьник і ї…"
 * and "План харчув…" on the Holo topic cards).
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

import { FitText, displayText, planFit, type TextLayoutLine } from '../FitText';

const line = (text: string): TextLayoutLine => ({ text, x: 0, y: 0, width: 100, height: 20, ascender: 15, descender: 5, capHeight: 10, xHeight: 8 });
const SH = '\u00AD';

describe('planFit', () => {
  it('is content with lines that end on a space, a hyphen or the end of the string', () => {
    expect(planFit('Холодильник і їжа', [line('Холодильник '), line('і їжа')])).toEqual({ kind: 'ok' });
    expect(planFit('Холодильник і їжа', [line('Холодильник'), line('і їжа')])).toEqual({ kind: 'ok' });
    expect(planFit('well-known dish', [line('well-'), line('known dish')])).toEqual({ kind: 'ok' });
    expect(planFit('Активність', [line('Активність')])).toEqual({ kind: 'ok' });
  });

  it('draws a hyphen where the platform broke at a soft hyphen, whether or not it reports the hyphen', () => {
    const full = `Холодиль${SH}ник і їжа`;
    expect(planFit(full, [line(`Холодиль${SH}`), line('ник і їжа')])).toEqual({ kind: 'break', at: 8 });
    expect(planFit(full, [line('Холодиль'), line('ник і їжа')])).toEqual({ kind: 'break', at: 8 });
  });

  it('moves a split inside a word back to the last soft hyphen of that word', () => {
    expect(planFit(`Холодиль${SH}ник і їжа`, [line(`Холодиль${SH}ни`), line('к і їжа')])).toEqual({ kind: 'break', at: 8 });
    expect(planFit(`План хар${SH}чу${SH}вання`, [line(`План хар${SH}чу${SH}ван`), line('ня')])).toEqual({ kind: 'break', at: 11 });
    // A word with no soft hyphen can only shrink.
    expect(planFit(`Холодиль${SH}ник і їжа`, [line(`Холодиль${SH}ник і їж`), line('а')])).toEqual({ kind: 'shrink' });
  });

  it('leaves a hyphen break it already drew alone', () => {
    const { display } = displayText(`Холодиль${SH}ник і їжа`, [8]);
    expect(display).toBe('Холодиль-\nник і їжа');
    expect(planFit(display, [line('Холодиль-\n'), line('ник і їжа')])).toEqual({ kind: 'ok' });
    expect(planFit(display, [line('Холодиль-'), line('ник і їжа')])).toEqual({ kind: 'ok' });
  });

  it('asks for a smaller font when a word with no soft hyphen is split across lines', () => {
    expect(planFit('Холодильник і їжа', [line('Холодил'), line('ьник і їжа')])).toEqual({ kind: 'shrink' });
    expect(planFit('Активність', [line('Активніс'), line('ть')])).toEqual({ kind: 'shrink' });
  });

  it('asks for a smaller font when the string needs more lines than allowed', () => {
    expect(planFit('4 закінчуються сьогодні', [line('4 закінчуються '), line('сьогодні')], 1)).toEqual({ kind: 'shrink' });
    expect(planFit('План харчування', [line('План '), line('харчування')], 2)).toEqual({ kind: 'ok' });
  });

  it('does not mistake textTransform for a cut: the platform reports "ПОКУПКИ" for "Покупки"', () => {
    expect(planFit('Покупки', [line('ПОКУПКИ')], 1)).toEqual({ kind: 'ok' });
    expect(planFit('План харчування', [line('ПЛАН '), line('ХАРЧУВАННЯ')], 2)).toEqual({ kind: 'ok' });
    expect(planFit('План харчування', [line('ПЛАН ХАРЧУ'), line('ВАННЯ')], 2)).toEqual({ kind: 'shrink' });
    // "ß" uppercases to "SS"; indexes must still point into the original string.
    expect(planFit(`Süß${SH}speise heute`, [line('Süß'), line('speise heute')], 2)).toEqual({ kind: 'break', at: 3 });
    // A line that cannot be related to the string is left alone rather than guessed at.
    expect(planFit(`Süß${SH}speise heute`, [line('SÜSS'), line('SPEISE HEUTE')], 2)).toEqual({ kind: 'ok' });
  });
});

describe('FitText', () => {
  const layout = (lines: TextLayoutLine[]) => ({ nativeEvent: { lines, target: 1 } }) as never;
  const mount = (el: React.ReactElement) => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(el);
    });
    return r;
  };
  const text = (r: TestRenderer.ReactTestRenderer) => r.root.findByType(Text);
  const fontSize = (r: TestRenderer.ReactTestRenderer) => (text(r).props.style as [unknown, { fontSize: number }])[1].fontSize;

  // While measuring, the limit is one no string reaches rather than none at
  // all: iOS Fabric lays out an unlimited Text with NSLineBreakByClipping and
  // can cram a short last word onto the previous line and clip it (RN #57501).
  it('is a single Text that measures with an unreachable line limit, then applies the limit once the fit settles', () => {
    const r = mount(
      <FitText style={{ fontSize: 20 }} numberOfLines={2}>
        Активність
      </FitText>,
    );
    expect(r.root.findAllByType(Text)).toHaveLength(1);
    expect(text(r).props.numberOfLines).toBe(100);
    act(() => text(r).props.onTextLayout(layout([line('Активність')])));
    expect(text(r).props.numberOfLines).toBe(2);
    expect(text(r).props.style).toEqual({ fontSize: 20 });
  });

  it('keeps the unreachable limit after settling when it has no numberOfLines of its own (never hands drawing back to clipping mode)', () => {
    const r = mount(<FitText style={{ fontSize: 22 }}>Nutritional Information (per serving, 250 g)</FitText>);
    expect(text(r).props.numberOfLines).toBe(100);
    act(() => text(r).props.onTextLayout(layout([line('Nutritional Information (per '), line('serving, 250 g)')])));
    expect(text(r).props.numberOfLines).toBe(100);
    expect(text(r).props.style).toEqual({ fontSize: 22 });
  });

  it('steps the font down after a layout that cut a word, and holds once it fits', () => {
    const r = mount(
      <FitText style={{ fontSize: 20, lineHeight: 26 }} numberOfLines={2}>
        Активність
      </FitText>,
    );
    act(() => text(r).props.onTextLayout(layout([line('Активніс'), line('ть')])));
    const [, scaled] = text(r).props.style as [unknown, { fontSize: number; lineHeight: number }];
    expect(scaled.fontSize).toBeCloseTo(18.4);
    expect(scaled.lineHeight).toBeCloseTo(23.92);

    act(() => text(r).props.onTextLayout(layout([line('Активність')])));
    expect(fontSize(r)).toBeCloseTo(18.4);
    expect(text(r).props.numberOfLines).toBe(2);
  });

  it('shrinks when the string needs more lines than the limit (iOS reports the whole string even when ellipsised)', () => {
    const r = mount(
      <FitText style={{ fontSize: 15 }} numberOfLines={1}>
        4 закінчуються сьогодні
      </FitText>,
    );
    act(() => text(r).props.onTextLayout(layout([line('4 закінчуються '), line('сьогодні')])));
    expect(fontSize(r)).toBeCloseTo(13.8);
    expect(text(r).props.numberOfLines).toBe(100);
  });

  it('draws "-" and a line break at the soft hyphen where the word was split, at full size', () => {
    const r = mount(
      <FitText style={{ fontSize: 19 }} numberOfLines={2}>
        {`Холодиль${SH}ник і їжа`}
      </FitText>,
    );
    act(() => text(r).props.onTextLayout(layout([line('Холодиль'), line('ник і їжа')])));
    expect(text(r).props.children).toBe('Холодиль-\nник і їжа');
    expect(text(r).props.style).toEqual({ fontSize: 19 });
    act(() => text(r).props.onTextLayout(layout([line('Холодиль-\n'), line('ник і їжа')])));
    expect(text(r).props.children).toBe('Холодиль-\nник і їжа');
    expect(text(r).props.numberOfLines).toBe(2);
  });

  it('shrinks and starts the breaks over when the hyphenated line no longer fits', () => {
    const r = mount(
      <FitText style={{ fontSize: 19 }} numberOfLines={2}>
        {`План хар${SH}чу${SH}вання`}
      </FitText>,
    );
    act(() => text(r).props.onTextLayout(layout([line(`План хар${SH}чу${SH}ван`), line('ня')])));
    expect(text(r).props.children).toBe(`План хар${SH}чу-\nвання`);
    // With the hyphen the first line overflows and the platform now needs three lines.
    act(() => text(r).props.onTextLayout(layout([line('План '), line(`хар${SH}чу-\n`), line('вання')])));
    expect(text(r).props.children).toBe(`План хар${SH}чу${SH}вання`);
    expect(fontSize(r)).toBeCloseTo(17.48);
  });

  it('never goes below minScale', () => {
    const r = mount(
      <FitText style={{ fontSize: 10 }} minScale={0.9}>
        Холодильник
      </FitText>,
    );
    for (let i = 0; i < 5; i += 1) act(() => text(r).props.onTextLayout(layout([line('Холодил'), line('ьник')])));
    expect(fontSize(r)).toBeCloseTo(9);
  });

  it('starts again from full size when the string changes', () => {
    const r = mount(<FitText style={{ fontSize: 16 }}>Холодильник</FitText>);
    act(() => text(r).props.onTextLayout(layout([line('Холодил'), line('ьник')])));
    expect(Array.isArray(text(r).props.style)).toBe(true);
    act(() => r.update(<FitText style={{ fontSize: 16 }}>Дієта</FitText>));
    expect(text(r).props.style).toEqual({ fontSize: 16 });
  });

  it('remounts the Text on a restart, because the new architecture does not repeat a layout it already reported', () => {
    const r = mount(<FitText style={{ fontSize: 16 }}>Холодильник</FitText>);
    const before = text(r);
    act(() => r.update(<FitText style={{ fontSize: 16 }}>Дієта</FitText>));
    expect(text(r)).not.toBe(before);
  });

  it('does not hand labels to the platform shrinker, which cuts letter-spaced headers that fit', () => {
    const r = mount(<FitText numberOfLines={1}>Покупки</FitText>);
    expect(text(r).props.adjustsFontSizeToFit).toBeUndefined();
    act(() => text(r).props.onTextLayout(layout([line('ПОКУПКИ')])));
    expect(text(r).props.numberOfLines).toBe(1);
    expect(text(r).props.style).toBeUndefined();
    expect(text(r).props.children).toBe('Покупки');
  });

  it('stops at 75% by default so nothing becomes unreadable', () => {
    const r = mount(<FitText style={{ fontSize: 20 }}>Холодильник</FitText>);
    for (let i = 0; i < 10; i += 1) act(() => text(r).props.onTextLayout(layout([line('Холодил'), line('ьник')])));
    expect(fontSize(r)).toBeCloseTo(15);
  });
});
