import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useHiddenByScroll, useHideOnScroll, type HideOnScroll } from '../useHideOnScroll';
import { resetScrollActivity, scrollBegan, scrollEnded } from '../scrollActivity';

let api!: HideOnScroll;
let hidden = false;

const Reader: React.FC<{ controller: HideOnScroll['controller'] }> = ({ controller }) => {
  hidden = useHiddenByScroll(controller);
  return null;
};

const Harness: React.FC<{ focused: boolean }> = ({ focused }) => {
  api = useHideOnScroll(focused);
  return <Reader controller={api.controller} />;
};

const scrollTo = (y: number, content = 3000, layout = 800) =>
  act(() => api.onScroll({ nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 400, height: content }, layoutMeasurement: { width: 400, height: layout } } } as any));

const mount = (focused = true) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<Harness focused={focused} />);
  });
  return r;
};

beforeEach(() => {
  resetScrollActivity();
  hidden = false;
});

describe('useHideOnScroll', () => {
  it('hides after a real move down, not on a jitter, and comes back on a move up', () => {
    mount();
    scrollTo(100);
    expect(hidden).toBe(true);
    scrollTo(94);
    expect(hidden).toBe(true);
    scrollTo(80);
    expect(hidden).toBe(false);
    scrollTo(86);
    expect(hidden).toBe(false);
    scrollTo(100);
    expect(hidden).toBe(true);
  });

  it('shows at the top and at the end of the page', () => {
    mount();
    scrollTo(200);
    scrollTo(400);
    expect(hidden).toBe(true);
    scrollTo(2200);
    expect(hidden).toBe(false);
    scrollTo(1000);
    scrollTo(1100);
    expect(hidden).toBe(true);
    scrollTo(0);
    expect(hidden).toBe(false);
  });

  it('comes back when the page comes to rest', () => {
    mount();
    act(() => scrollBegan('drag'));
    scrollTo(200);
    scrollTo(400);
    expect(hidden).toBe(true);
    act(() => scrollEnded());
    expect(hidden).toBe(false);
  });

  it('ignores scrolling while unfocused and starts visible on focus', () => {
    const r = mount();
    scrollTo(200);
    scrollTo(400);
    expect(hidden).toBe(true);
    act(() => r.update(<Harness focused={false} />));
    expect(hidden).toBe(false);
    scrollTo(800);
    expect(hidden).toBe(false);
    act(() => r.update(<Harness focused />));
    expect(hidden).toBe(false);
  });
});
