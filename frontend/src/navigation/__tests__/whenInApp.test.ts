/**
 * A notification tap waits until the navigator is mounted and the tabs are in
 * the stack: not lost to the splash, and never past consent, onboarding or
 * sign-in. Only the latest tap is kept.
 */

import { navigationRef, whenInApp, flushWhenInApp } from '@/navigation/navigationRef';

let ready = false;
let routes: { name: string }[] = [];

beforeEach(() => {
  ready = false;
  routes = [];
  jest.spyOn(navigationRef, 'isReady').mockImplementation(() => ready);
  jest.spyOn(navigationRef, 'getRootState').mockImplementation(() => ({ routes }) as never);
});

afterEach(() => jest.restoreAllMocks());

it('holds the tap until the navigator is ready, then delivers it once', () => {
  const go = jest.fn();
  whenInApp(go);
  expect(go).not.toHaveBeenCalled();

  ready = true;
  routes = [{ name: 'Main' }];
  flushWhenInApp();
  flushWhenInApp();
  expect(go).toHaveBeenCalledTimes(1);
});

it('waits on Login and onboarding, and delivers once the tabs are in the stack', () => {
  const go = jest.fn();
  ready = true;
  routes = [{ name: 'Login' }];
  whenInApp(go);
  flushWhenInApp();
  expect(go).not.toHaveBeenCalled();

  routes = [{ name: 'Main' }];
  flushWhenInApp();
  expect(go).toHaveBeenCalledTimes(1);
});

it('runs straight away when the app is already open', () => {
  ready = true;
  routes = [{ name: 'Main' }, { name: 'RecipeDetail' }];
  const go = jest.fn();
  whenInApp(go);
  expect(go).toHaveBeenCalledTimes(1);
});

it('keeps only the latest tap', () => {
  const first = jest.fn();
  const second = jest.fn();
  whenInApp(first);
  whenInApp(second);
  ready = true;
  routes = [{ name: 'Main' }];
  flushWhenInApp();
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
});
