/**
 * PlanModeChoiceCard — the choice offered before a meal plan is built.
 *
 * Two things here are easy to get wrong and expensive when wrong. The card is
 * single-use, so a tap the chat could not act on has to give the choice back
 * rather than leave two dead cards and an unanswerable request. And on a plan
 * without AI, `generated` is an advert: tapping it must open the paywall and
 * spend nothing, because a user who declines to buy still has a plan to build.
 *
 * Exactly one card wears the accent in either case — two teal frames would be
 * two heroes, which is none.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { PlanModeChoiceCard } from '../PlanModeChoiceCard';
import type { PlanBuildMode } from '@/services/chatService';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: {
      text: '#fff',
      textTertiary: '#888',
      deepTurquoise: '#23827A',
      glowTurquoise: '#32C0B5',
    },
  }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const MODES: PlanBuildMode[] = ['from_base', 'generated'];

type Props = React.ComponentProps<typeof PlanModeChoiceCard>;

/**
 * The live renderer, not a serialized snapshot: taps change the tree, and the
 * handlers only exist on the instances.
 */
function render(props: Partial<Props> = {}) {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <PlanModeChoiceCard modes={MODES} isLight={false} {...props} />
    );
  });

  /** Every tappable card, freshly queried, in render order. */
  const cards = () =>
    tree.root.findAll(
      (node) =>
        node.props?.accessibilityRole === 'button' && typeof node.props.onPress === 'function',
      { deep: false }
    );

  const cardFor = (mode: PlanBuildMode) =>
    cards().find((card) => card.props.accessibilityLabel === `holo.planMode.${mode}`)!;

  const tap = async (card: { props: Record<string, any> }) => {
    await act(async () => {
      card.props.onPress();
    });
  };

  return { tree, cards, cardFor, tap, text: () => JSON.stringify(tree.toJSON()) };
}

const flatStyle = (card: { props: Record<string, any> }) =>
  [card.props.style].flat(3).filter(Boolean) as Record<string, any>[];

/** A card is the hero when it carries the accent glow. */
const isHero = (card: { props: Record<string, any> }) =>
  flatStyle(card).some((style) => style.shadowRadius === 12);

const opacityOf = (card: { props: Record<string, any> }) =>
  flatStyle(card).reduce((found, style) => style.opacity ?? found, 1);

describe('which card leads', () => {
  it('leads with the recipe base when the model is available', () => {
    const { cards } = render();
    const [first, second] = cards();

    expect(first.props.accessibilityLabel).toBe('holo.planMode.from_base');
    expect(isHero(first)).toBe(true);
    expect(isHero(second)).toBe(false);
  });

  it('leads with the locked mode when it is the thing being sold', () => {
    const { cards } = render({ premiumLocked: true });
    const [first, second] = cards();

    expect(first.props.accessibilityLabel).toBe('holo.planMode.generated');
    expect(isHero(first)).toBe(true);
    expect(isHero(second)).toBe(false);
  });

  it('never shows two heroes', () => {
    for (const premiumLocked of [false, true]) {
      expect(render({ premiumLocked }).cards().filter(isHero)).toHaveLength(1);
    }
  });
});

describe('the locked mode', () => {
  it('says Premium on the card, so the tap is not a surprise', () => {
    expect(render({ premiumLocked: true }).text()).toContain('subscription.planName.premium');
  });

  it('opens the paywall and builds nothing', async () => {
    const onSelect = jest.fn(() => true);
    const onUpgrade = jest.fn();
    const { cardFor, tap } = render({ premiumLocked: true, onSelect, onUpgrade });

    await tap(cardFor('generated'));

    expect(onUpgrade).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('leaves the choice open after the paywall, so the plan is still buildable', async () => {
    const onSelect = jest.fn(() => true);
    const { cardFor, tap } = render({
      premiumLocked: true,
      onSelect,
      onUpgrade: jest.fn(),
    });

    await tap(cardFor('generated'));

    expect(cardFor('from_base').props.accessibilityState.disabled).toBe(false);

    await tap(cardFor('from_base'));
    expect(onSelect).toHaveBeenCalledWith('from_base');
  });

  it('keeps the unlocked mode fully live — the recipe base is not an AI feature', () => {
    const { cardFor } = render({
      premiumLocked: true,
      onSelect: jest.fn(() => true),
      onUpgrade: jest.fn(),
    });

    expect(cardFor('from_base').props.accessibilityState.disabled).toBe(false);
  });
});

describe('single use', () => {
  it('spends the choice on the first tap', async () => {
    const onSelect = jest.fn(() => true);
    const { cards, tap } = render({ onSelect });

    await tap(cards()[0]);

    for (const card of cards()) {
      expect(card.props.accessibilityState.disabled).toBe(true);
    }
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('ignores a second tap while the first is still in flight', async () => {
    const onSelect = jest.fn(() => true);
    const { cards, tap } = render({ onSelect });

    // Both in one tick, before any re-render can disable them. One finger on
    // each card is enough to reach this.
    const [first, second] = cards();
    await act(async () => {
      first.props.onPress();
      second.props.onPress();
    });

    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('gives the choice back when the chat could not act on the tap', async () => {
    const onSelect = jest.fn(() => false);
    const { cards, tap } = render({ onSelect });

    await tap(cards()[0]);

    // Otherwise the request is stranded: two dead cards and no plan.
    for (const card of cards()) {
      expect(card.props.accessibilityState.disabled).toBe(false);
    }
  });

  it('keeps the taken card readable and recedes only the one that lost', async () => {
    const onSelect = jest.fn(() => true);
    const { cards, tap } = render({ onSelect });

    await tap(cards()[0]);

    const [taken, passed] = cards();
    expect(taken.props.accessibilityState.selected).toBe(true);
    expect(opacityOf(taken)).toBe(1);
    expect(opacityOf(passed)).toBeLessThan(1);
  });
});
