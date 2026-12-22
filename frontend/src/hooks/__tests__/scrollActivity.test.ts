/**
 * The scroll-activity flag the Holo holograms rest on (13 Oct): set for a drag
 * and its momentum, cleared when the page is still, never left on for good.
 */

import {
  DRAG_SAFETY_MS,
  SCROLL_SAFETY_MS,
  SCROLL_SETTLE_MS,
  installScrollActivityGuard,
  isScrolling,
  resetScrollActivity,
  scrollActivityProps,
  subscribeScrollActivity,
  withScrollActivity,
} from '../scrollActivity';

beforeEach(() => {
  jest.useFakeTimers();
  resetScrollActivity();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('scrollActivity', () => {
  it('is on from drag start to momentum end, and tells subscribers once per change', () => {
    const seen: boolean[] = [];
    subscribeScrollActivity((s) => seen.push(s));

    scrollActivityProps.onScrollBeginDrag();
    expect(isScrolling()).toBe(true);
    scrollActivityProps.onScrollEndDrag();
    scrollActivityProps.onMomentumScrollBegin();
    jest.advanceTimersByTime(SCROLL_SETTLE_MS * 3);
    // Momentum began inside the settle window: still scrolling.
    expect(isScrolling()).toBe(true);
    scrollActivityProps.onMomentumScrollEnd();
    expect(isScrolling()).toBe(false);
    expect(seen).toEqual([true, false]);
  });

  it('clears after the settle window when a drag ends without momentum', () => {
    scrollActivityProps.onScrollBeginDrag();
    scrollActivityProps.onScrollEndDrag();
    jest.advanceTimersByTime(SCROLL_SETTLE_MS - 1);
    expect(isScrolling()).toBe(true);
    jest.advanceTimersByTime(1);
    expect(isScrolling()).toBe(false);
  });

  it('clears by itself when the momentum end never comes', () => {
    scrollActivityProps.onMomentumScrollBegin();
    jest.advanceTimersByTime(SCROLL_SAFETY_MS);
    expect(isScrolling()).toBe(false);
  });

  it('stays on through a long fling and a slow drag, then still clears on its own', () => {
    scrollActivityProps.onMomentumScrollBegin();
    jest.advanceTimersByTime(2500);
    expect(isScrolling()).toBe(true);
    scrollActivityProps.onMomentumScrollEnd();

    scrollActivityProps.onScrollBeginDrag();
    jest.advanceTimersByTime(SCROLL_SAFETY_MS + 1000);
    expect(isScrolling()).toBe(true);
    jest.advanceTimersByTime(DRAG_SAFETY_MS);
    expect(isScrolling()).toBe(false);
  });

  it('unsubscribes', () => {
    const l = jest.fn();
    const off = subscribeScrollActivity(l);
    off();
    scrollActivityProps.onScrollBeginDrag();
    expect(l).not.toHaveBeenCalled();
  });

  it('wraps a scroll view\'s own handlers: reports the phase, then forwards the event', () => {
    const own = jest.fn();
    const event = { nativeEvent: { contentOffset: { y: 12 } } };
    const props = withScrollActivity<typeof event>({
      onScrollBeginDrag: own,
      onScrollEndDrag: own,
      onMomentumScrollEnd: own,
    });

    props.onScrollBeginDrag(event);
    expect(isScrolling()).toBe(true);
    props.onScrollEndDrag(event);
    props.onMomentumScrollBegin(event); // no own handler: still safe
    jest.advanceTimersByTime(SCROLL_SETTLE_MS * 3);
    expect(isScrolling()).toBe(true);
    props.onMomentumScrollEnd(event);
    expect(isScrolling()).toBe(false);
    expect(own).toHaveBeenCalledTimes(3);
    expect(own).toHaveBeenLastCalledWith(event);
  });

  it('clears when the app leaves the foreground, so a mid-fling unmount cannot freeze the holograms', () => {
    const listeners: Array<(next: string) => void> = [];
    const AppState = {
      addEventListener: (_type: 'change', fn: (next: string) => void) => {
        listeners.push(fn);
        return { remove: () => {} };
      },
    };
    installScrollActivityGuard(AppState);
    scrollActivityProps.onScrollBeginDrag();
    expect(isScrolling()).toBe(true);
    listeners[0]('background');
    expect(isScrolling()).toBe(false);
  });
});
