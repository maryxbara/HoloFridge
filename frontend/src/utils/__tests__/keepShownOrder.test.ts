import { keepShownOrder } from '../keepShownOrder';

const r = (id: string) => ({ id });
const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe('keepShownOrder', () => {
  it('without shown ids it is the first `count` unique items', () => {
    expect(ids(keepShownOrder([r('a'), r('b'), r('a'), r('c')], [], 2))).toEqual(['a', 'b']);
  });

  it('keeps shown recipes first even when new ones rank above them', () => {
    const ranked = [r('new1'), r('b'), r('new2'), r('a')];
    expect(ids(keepShownOrder(ranked, ['a', 'b'], 4))).toEqual(['a', 'b', 'new1', 'new2']);
  });

  it('drops shown ids that are no longer in the list', () => {
    expect(ids(keepShownOrder([r('b'), r('c')], ['a', 'b'], 3))).toEqual(['b', 'c']);
  });

  it('never returns more than `count`', () => {
    expect(ids(keepShownOrder([r('a'), r('b'), r('c')], ['c', 'b', 'a'], 2))).toEqual(['c', 'b']);
  });
});
