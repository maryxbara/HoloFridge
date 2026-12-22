/**
 * Media fallback: covers and videos that fail to load are hidden, not shown
 * as broken boxes. A breadcrumb is logged to Sentry once per URI.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import * as Sentry from '@sentry/react-native';
import { useCoverFallback, useVideoFallback } from '../mediaFallback';

jest.mock('@sentry/react-native', () => ({
  addBreadcrumb: jest.fn(),
}));

function CoverTest({ uri }: { uri: string | null }) {
  const [show, onError] = useCoverFallback(uri);
  return (
    <>
      {show ? <div data-testid="cover" /> : null}
      <button data-testid="fire" onClick={onError} />
    </>
  );
}

function VideoTest({ uri }: { uri: string | null }) {
  const [show, onError] = useVideoFallback(uri);
  return (
    <>
      {show ? <div data-testid="video" /> : null}
      <button data-testid="fire" onClick={onError} />
    </>
  );
}

describe('useCoverFallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the cover initially, hides it on error, and logs a breadcrumb once', () => {
    let tree: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<CoverTest uri="https://cdn/cover_fh3-1-1.jpg" />);
    });
    expect(tree!.root.findAllByProps({ 'data-testid': 'cover' }).length).toBe(1);

    act(() => {
      tree!.root.findByProps({ 'data-testid': 'fire' }).props.onClick();
    });
    expect(tree!.root.findAllByProps({ 'data-testid': 'cover' }).length).toBe(0);
    expect(Sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
    expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: 'academy',
      message: 'v3_media_missing_cover',
      level: 'warning',
      data: { uri: 'https://cdn/cover_fh3-1-1.jpg' },
    });

    // Second call with same URI does not log again
    act(() => {
      tree!.root.findByProps({ 'data-testid': 'fire' }).props.onClick();
    });
    expect(Sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('returns false when uri is null', () => {
    let tree: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<CoverTest uri={null} />);
    });
    expect(tree!.root.findAllByProps({ 'data-testid': 'cover' }).length).toBe(0);
  });
});

describe('useVideoFallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the video initially, hides it on error, and logs a breadcrumb once', () => {
    let tree: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<VideoTest uri="https://cdn/video_fh3-1-1.mp4" />);
    });
    expect(tree!.root.findAllByProps({ 'data-testid': 'video' }).length).toBe(1);

    act(() => {
      tree!.root.findByProps({ 'data-testid': 'fire' }).props.onClick();
    });
    expect(tree!.root.findAllByProps({ 'data-testid': 'video' }).length).toBe(0);
    expect(Sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
    expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: 'academy',
      message: 'v3_media_missing_video',
      level: 'warning',
      data: { uri: 'https://cdn/video_fh3-1-1.mp4' },
    });
  });

  it('returns false when uri is null', () => {
    let tree: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<VideoTest uri={null} />);
    });
    expect(tree!.root.findAllByProps({ 'data-testid': 'video' }).length).toBe(0);
  });
});
