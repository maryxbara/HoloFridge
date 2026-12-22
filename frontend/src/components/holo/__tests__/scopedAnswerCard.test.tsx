/**
 * ScopedAnswerCard layout invariants.
 *
 * Guards the bug where the closing note painted on top of the last step: a
 * step's Text was the flex item of its row, so its height was measured against
 * a different width than it was painted at, came out one line short for text
 * that wrapped near the edge, and the overflowing line landed on the note.
 *
 * react-test-renderer computes no layout, so the assertions are on the
 * structure that made the miscalculation possible: wrapping text must never
 * carry the flex sizing itself, the note must be a normal-flow child of the
 * card, and nothing may pin a height or position that stops the card from
 * growing with its text.
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { ScopedAnswerCard, type ScopedAnswerData } from '../ScopedAnswerCard';

interface Node {
  type: string;
  props: Record<string, any>;
  children: (Node | string)[] | null;
}

const textOf = (node: Node | string): string =>
  typeof node === 'string' ? node : (node.children ?? []).map(textOf).join('');

const walk = (
  node: Node | string,
  visit: (node: Node, ancestors: Node[]) => void,
  ancestors: Node[] = []
): void => {
  if (typeof node === 'string') return;
  visit(node, ancestors);
  (node.children ?? []).forEach((child) => walk(child, visit, [...ancestors, node]));
};

/** `**bold**` markers are consumed by the renderer, so match on what it paints. */
const painted = (source: string) => source.replace(/\*\*/g, '');

/** The outermost Text whose whole content is `expected`, plus its ancestors. */
const findText = (root: Node, expected: string) => {
  const wanted = painted(expected);
  let hit: { node: Node; ancestors: Node[] } | null = null;
  walk(root, (node, ancestors) => {
    if (!hit && node.type === 'Text' && textOf(node) === wanted) hit = { node, ancestors };
  });
  return hit as { node: Node; ancestors: Node[] } | null;
};

const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, any>;

// Async so the icon font load settles inside act() instead of after the test.
const render = async (answer: ScopedAnswerData, content = ''): Promise<Node> => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      <ScopedAnswerCard
        content={content}
        answer={answer}
        iconName="restaurant-outline"
        isLight={false}
        textColor="#FFFFFF"
        secondaryColor="#AAAAAA"
        accentColor="#32C0B5"
        accentSurface="rgba(50, 192, 181, 0.15)"
      />
    );
  });
  return tree.toJSON() as unknown as Node;
};

/**
 * Asserts the invariants that keep the card free of overlapping text, for any
 * answer shape. `rowLines` are the strings rendered next to a leading glyph
 * (title, check rows, steps) — the ones that wrap.
 */
const expectNoOverlapRisk = (root: Node, rowLines: string[], note?: string) => {
  for (const line of rowLines) {
    const hit = findText(root, line);
    expect(hit).not.toBeNull();

    // The Text must not be the flex item: a Text is a Yoga leaf with a measure
    // function, and sizing it by flex is what let measured and painted widths
    // diverge. flexWrap is not even a valid Text style.
    const style = styleOf(hit!.node);
    expect(style.flex).toBeUndefined();
    expect(style.flexShrink).toBeUndefined();
    expect(style.flexWrap).toBeUndefined();

    // A plain View owns the flex sizing instead, so the width is resolved
    // before the text inside is measured.
    const parent = hit!.ancestors[hit!.ancestors.length - 1];
    expect(parent.type).toBe('View');
    expect(styleOf(parent).flex).toBe(1);
  }

  if (note !== undefined) {
    const hit = findText(root, note);
    expect(hit).not.toBeNull();
    // Inside the card, as a direct child of it...
    expect(hit!.ancestors).toHaveLength(1);
    expect(hit!.ancestors[0]).toBe(root);
    // ...and last, i.e. below the final step.
    const children = (root.children ?? []) as Node[];
    expect(textOf(children[children.length - 1])).toBe(painted(note));
    // ...in normal flow, so it reserves its own height.
    expect(styleOf(hit!.node).position).toBeUndefined();
  }

  // Card height comes from the content, never a pinned value.
  const cardStyle = styleOf(root);
  expect(cardStyle.height).toBeUndefined();
  expect(cardStyle.minHeight).toBeUndefined();
  expect(cardStyle.maxHeight).toBeUndefined();

  // Nothing is lifted out of flow or pulled back over its neighbour.
  walk(root, (node) => {
    const style = styleOf(node);
    expect(style.position).not.toBe('absolute');
    for (const key of ['margin', 'marginTop', 'marginBottom', 'marginVertical'] as const) {
      if (typeof style[key] === 'number') expect(style[key]).toBeGreaterThanOrEqual(0);
    }
  });
};

const FAREWELL_UK = 'Смачного!';

describe('ScopedAnswerCard', () => {
  it('keeps the closing note below a final step long enough to wrap', async () => {
    // The reported case: build 86, UK locale. The last step wraps, and the
    // farewell was painted over its overflowing line.
    const steps = [
      '**Перемішайте** помідори, огірок та оливки з оливковою олією, лимонним соком та сіллю.',
      '**Акуратно додайте** сардини.',
      '**Додайте** петрушку; **подавайте** охолодженим.',
    ];
    const answer: ScopedAnswerData = {
      title: 'Приготування іспанської сардини',
      intro: 'Ось як приготувати цю страву.',
      bullets: ['**Сардини** (250 г)', '**Помідори** (650 г), **огірок** (450 г), **оливки** (60 г)'],
      steps,
      note: FAREWELL_UK,
    };

    const root = await render(answer);

    expectNoOverlapRisk(root, [answer.title!, ...answer.bullets!, ...steps], FAREWELL_UK);
  });

  it('holds up for a single-step recipe', async () => {
    const answer: ScopedAnswerData = {
      title: 'Швидкий салат',
      steps: ['Змішайте все та подавайте.'],
      note: FAREWELL_UK,
    };

    const root = await render(answer);

    expectNoOverlapRisk(root, [answer.title!, ...answer.steps!], FAREWELL_UK);
  });

  it('holds up for a recipe with more steps than the backend caps', async () => {
    const steps = Array.from({ length: 8 }, (_, i) => `Крок ${i + 1}: перемішайте та зачекайте.`);
    const answer: ScopedAnswerData = { title: 'Довгий рецепт', steps, note: FAREWELL_UK };

    const root = await render(answer);

    expect(findText(root, steps[7])).not.toBeNull();
    expectNoOverlapRisk(root, [answer.title!, ...steps], FAREWELL_UK);
  });

  it('holds up for the longest locale strings', async () => {
    // German compounds are the worst case for wrapping in a narrow card.
    const steps = [
      'Vermengen Sie die Tomaten, die Salatgurke und die Oliven mit Olivenöl, Zitronensaft und Salz.',
      'Zum Schluss die Petersilie hinzufügen und gut gekühlt servieren; Guten Appetit.',
    ];
    const answer: ScopedAnswerData = {
      title: 'Zubereitung der spanischen Sardinen mit Gemüsebeilage',
      intro: 'So bereiten Sie dieses Gericht Schritt für Schritt zu.',
      bullets: ['**Zubereitungszeit**: 25 Minuten', '**Portionen**: 2'],
      steps,
      note: 'Guten Appetit!',
    };

    const root = await render(answer);

    expectNoOverlapRisk(root, [answer.title!, ...answer.bullets!, ...steps], 'Guten Appetit!');
  });

  it('applies the same invariants to the plain-text fallback', async () => {
    const content = ['Ось як приготувати цю страву.', '- Сардини (250 г)', FAREWELL_UK].join('\n');

    const root = await render({}, content);

    expectNoOverlapRisk(root, ['Сардини (250 г)']);
    expect(findText(root, FAREWELL_UK)).not.toBeNull();
  });
});
