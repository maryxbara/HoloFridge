import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockRoute = { name: 'Profile' };
jest.mock('@/navigation/navigationRef', () => ({
  navigationRef: { isReady: () => true, getCurrentRoute: () => mockRoute },
}));
const mockMaybeStart = jest.fn();
jest.mock('../useTourStore', () => ({ useTourStore: { getState: () => ({ maybeStartChapter: mockMaybeStart }) } }));

import { useTourRecheck } from '../useTourRecheck';

function Probe({ k }: { k: string }) {
  useTourRecheck('profile', k);
  return null;
}

function mount(k: string) {
  let r: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<Probe k={k} />);
  });
  return { rerender: (next: string) => act(() => r.update(<Probe k={next} />)) };
}

describe('useTourRecheck', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockMaybeStart.mockClear();
    mockRoute.name = 'Profile';
  });
  afterEach(() => jest.useRealTimers());

  it('does nothing on mount, offers the page again after the key changes', () => {
    const { rerender } = mount('progress');
    jest.advanceTimersByTime(2000);
    expect(mockMaybeStart).not.toHaveBeenCalled();

    rerender('settings');
    jest.advanceTimersByTime(649);
    expect(mockMaybeStart).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(mockMaybeStart).toHaveBeenCalledWith('profile');
  });

  it('stays quiet when another screen is on top', () => {
    const { rerender } = mount('progress');
    mockRoute.name = 'Achievements';
    rerender('settings');
    jest.advanceTimersByTime(1000);
    expect(mockMaybeStart).not.toHaveBeenCalled();
  });
});
