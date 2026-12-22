/**
 * Milestone video (14): plays once muted with captions on, completes the node
 * once, pays its 5 XP only when watched (95% or the end), once, a replay
 * included, and falls back to the poster or Holo when the file, the poster or
 * the native module is missing. Reduce Motion creates no player until Play.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({ isReady: () => false }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en', exists: () => false } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', warning: '#F5C156', card: '#111', cardBorder: '#222', divider: '#333' } }),
}));
let mockReduceMotion = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: (p: { testID?: string; onError?: () => void }) => <View testID={p.testID ?? 'image'} onError={p.onError} /> };
});
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
jest.mock('@/config/sentry', () => ({ captureException: jest.fn() }));
const mockTweens: { to: unknown; duration?: number }[] = [];
jest.mock('react-native-reanimated', () => {
  const R = require('react');
  const { Text, View } = require('react-native');
  return {
    __esModule: true,
    default: { Text, View },
    useSharedValue: (v: unknown) => R.useRef({ value: v }).current,
    // Read when the test reads the style, so it shows the value the last effect set.
    useAnimatedStyle: (f: () => object) => ({ get opacity() { return (f() as { opacity: number }).opacity; } }),
    withTiming: (to: unknown, cfg?: { duration?: number }) => (mockTweens.push({ to, duration: cfg?.duration }), to),
    Easing: { out: (f: unknown) => f, quad: (x: number) => x },
  };
});

type Listener = (p: unknown) => void;
const mockPlayers: any[] = [];
jest.mock('expo', () => {
  const R = require('react');
  return {
    ...jest.requireActual('expo'),
    useEvent: (player: any, name: string, init: unknown) => {
      const [v, setV] = R.useState(init);
      R.useEffect(() => player.addListener(name, setV).remove, [player, name]);
      return v;
    },
  };
});
jest.mock('expo-video', () => {
  const { View } = require('react-native');
  const R = require('react');
  const make = (source: unknown) => {
    const listeners: Record<string, Listener[]> = {};
    const p: any = {
      source,
      status: 'loading',
      playing: false,
      duration: 8,
      currentTime: 0,
      muted: false,
      play: jest.fn(() => p.emit('playingChange', { isPlaying: (p.playing = true) })),
      pause: jest.fn(() => p.emit('playingChange', { isPlaying: (p.playing = false) })),
      addListener: (n: string, f: Listener) => {
        (listeners[n] ??= []).push(f);
        return { remove: () => (listeners[n] = listeners[n].filter((x) => x !== f)) };
      },
      emit: (n: string, payload?: unknown) => (listeners[n] ?? []).slice().forEach((f) => f(payload)),
    };
    mockPlayers.push(p);
    return p;
  };
  return {
    useVideoPlayer: (source: unknown, setup: (p: unknown) => void) => {
      const [p] = R.useState(() => {
        const x = make(source);
        setup(x);
        return x;
      });
      return p;
    },
    VideoView: (props: { onFirstFrameRender?: () => void }) => <View testID="video-view" onFirstFrameRender={props.onFirstFrameRender} />,
  };
});
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  postComplete: jest.fn(async () => ({ ok: true, data: { xp: 5, total_xp: 5, streak: 1, already_done: false } })),
}));

const mockTrack = jest.fn();
jest.mock('@/academy/analytics', () => ({ trackAcademy: (...a: unknown[]) => mockTrack(...a), trackOpened: jest.fn() }));

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';

import { useAcademyStore } from '@/academy/useAcademyStore';
import { clockShort, milestoneMedia } from '@/academy/media';
import { openNode } from '@/academy/navigate';
import { nodeById } from '@/academy/path';

let tree: TestRenderer.ReactTestRenderer;
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const find = (id: string) => tree.root.findAll((n) => n.props.testID === id)[0];
const hostStyle = (id: string) => {
  const host = tree.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
  return Object.assign({}, ...[host[host.length - 1].props.style].flat(3).filter((x) => x && typeof x === 'object'));
};
const opacity = (id: string) => hostStyle(id).opacity ?? 1;
const complete = jest.fn(async () => null);

const trees: TestRenderer.ReactTestRenderer[] = [];
async function render() {
  const { AcademyVideoScreen } = require('../AcademyVideoScreen');
  await act(async () => {
    tree = TestRenderer.create(<AcademyVideoScreen />);
  });
  trees.push(tree);
}
afterEach(() => {
  for (const r of trees.splice(0)) {
    try {
      act(() => r.unmount());
    } catch {
      // already unmounted by the test
    }
  }
});

beforeEach(() => {
  mockPlayers.length = 0;
  mockTweens.length = 0;
  mockReduceMotion = false;
  mockParams = { nodeId: 'u2.d11.video' };
  mockNav.goBack.mockClear();
  mockNav.replace.mockClear();
  complete.mockClear();
  mockTrack.mockClear();
  useAcademyStore.setState({ state: { completions: [] } as any, pending: [], complete } as any);
});

describe('milestone media', () => {
  it('builds public bucket URLs for the four milestones only', () => {
    expect(milestoneMedia('d11', 'https://x.supabase.co/')).toEqual({
      video: 'https://x.supabase.co/storage/v1/object/public/academy-media/milestones/v2/d11.mp4',
      poster: 'https://x.supabase.co/storage/v1/object/public/academy-media/milestones/v2/d11.jpg',
    });
    expect(milestoneMedia('../d11', 'https://x.supabase.co')).toBeNull();
    expect(milestoneMedia('d11', '')).toBeNull();
    expect(milestoneMedia(undefined, 'https://x.supabase.co')).toBeNull();
  });

  it('formats the time left', () => {
    expect([clockShort(7.2), clockShort(-1), clockShort(65), clockShort(NaN)]).toEqual(['0:08', '0:00', '1:05', '0:00']);
  });

  it('opens video nodes from the path, done ones too (replay)', () => {
    const nav = { navigate: jest.fn() };
    expect(openNode(nav, nodeById('u2.d11.video')!, 'done')).toBe(true);
    expect(nav.navigate).toHaveBeenCalledWith('AcademyVideo', { nodeId: 'u2.d11.video' });
  });
});

describe('AcademyVideoScreen', () => {
  it('draws the captions over the film: title at 0.5 s, line at 3.5 s, in Inter Bold, white on a bottom gradient', async () => {
    await render();
    const p = mockPlayers[0];
    expect(find('academy-video-line').props.children).toBe('academy.video.d11.line');
    expect(opacity('academy-video-caption')).toBe(0);
    await act(async () => p.emit('statusChange', { status: 'readyToPlay' }));
    await act(async () => p.emit('timeUpdate', { currentTime: 0.4 }));
    expect([opacity('academy-video-caption'), opacity('academy-video-line')]).toEqual([0, 0]);
    await act(async () => p.emit('timeUpdate', { currentTime: 0.6 }));
    expect([opacity('academy-video-caption'), opacity('academy-video-line')]).toEqual([1, 0]);
    await act(async () => p.emit('timeUpdate', { currentTime: 3.6 }));
    expect([opacity('academy-video-caption'), opacity('academy-video-line')]).toEqual([1, 1]);
    expect(mockTweens).toEqual([{ to: 1, duration: 400 }, { to: 1, duration: 400 }]);
    expect(hostStyle('academy-video-caption')).toMatchObject({ fontFamily: 'Inter-Bold', color: '#FFFFFF' });
    expect(hostStyle('academy-video-line')).toMatchObject({ fontFamily: 'Inter-Bold', color: 'rgba(255, 255, 255, 0.88)' });
  });

  it('offline (the player never gets ready): poster and captions after a short wait, and Keep going still finishes', async () => {
    jest.useFakeTimers();
    try {
      await render();
      expect(opacity('academy-video-caption')).toBe(0);
      await act(async () => {
        jest.advanceTimersByTime(1600);
      });
      await act(async () => {});
      expect([opacity('academy-video-caption'), opacity('academy-video-line')]).toEqual([1, 1]);
      expect(has('academy-video-poster')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('with Reduce Motion the captions are there at once, with no fade, Play included', async () => {
    mockReduceMotion = true;
    await render();
    await act(async () => {});
    expect([opacity('academy-video-caption'), opacity('academy-video-line')]).toEqual([1, 1]);
    await act(async () => find('academy-video-play').props.onPress());
    await act(async () => mockPlayers[0].emit('statusChange', { status: 'readyToPlay' }));
    await act(async () => mockPlayers[0].emit('timeUpdate', { currentTime: 0.1 }));
    expect([opacity('academy-video-caption'), opacity('academy-video-line')]).toEqual([1, 1]);
    expect(mockTweens).toEqual([]);
  });

  it('autoplays once muted, shows captions and the gift pill, and completes at the end', async () => {
    await render();
    expect(find('academy-video-caption').props.children).toBe('academy.video.d11.title');
    expect(has('academy-video-gift')).toBe(true);
    const p = mockPlayers[0];
    expect(p.source).toEqual({ uri: 'https://example.supabase.co/storage/v1/object/public/academy-media/milestones/v2/d11.mp4', useCaching: true });
    expect(p.muted).toBe(true);
    expect(has('academy-video-poster')).toBe(true);
    await act(async () => p.emit('statusChange', { status: 'readyToPlay' }));
    expect(p.play).toHaveBeenCalledTimes(1);
    await act(async () => p.emit('statusChange', { status: 'readyToPlay' }));
    expect(p.play).toHaveBeenCalledTimes(1);
    await act(async () => find('academy-video-sound').props.onPress());
    expect(p.muted).toBe(false);
    await act(async () => p.emit('playToEnd'));
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith({ id: 'u2.d11.video', day: 11, kind: 'video' }, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), undefined, { watched: true });
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('falls back to the poster on a player error, then to Holo when the poster is missing', async () => {
    await render();
    await act(async () => mockPlayers[0].emit('statusChange', { status: 'error' }));
    expect(has('video-view')).toBe(false);
    expect(has('academy-video-play')).toBe(false);
    await act(async () => find('academy-video-poster').props.onError());
    expect(has('academy-video-placeholder')).toBe(true);
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('before academy-media is uploaded: a player stuck loading and a missing poster still show the caption and let Keep going finish', async () => {
    await render();
    expect(mockPlayers[0].status).toBe('loading');
    expect(has('academy-video-poster')).toBe(true);
    await act(async () => find('academy-video-poster').props.onError());
    expect(has('academy-video-placeholder')).toBe(true);
    expect(find('academy-video-caption').props.children).toBe('academy.video.d11.title');
    expect(mockPlayers[0].play).not.toHaveBeenCalled();
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith({ id: 'u2.d11.video', day: 11, kind: 'video' }, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), undefined, undefined);
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('with Reduce Motion shows the poster and creates no player until Play', async () => {
    mockReduceMotion = true;
    await render();
    expect(mockPlayers).toHaveLength(0);
    expect(has('academy-video-poster')).toBe(true);
    await act(async () => find('academy-video-play').props.onPress());
    expect(mockPlayers).toHaveLength(1);
    await act(async () => mockPlayers[0].emit('statusChange', { status: 'readyToPlay' }));
    expect(mockPlayers[0].play).toHaveBeenCalledTimes(1);
  });

  it('tracks a video watched to the end once, as completed', async () => {
    await render();
    const p = mockPlayers[0];
    await act(async () => p.emit('statusChange', { status: 'readyToPlay' }));
    await act(async () => p.emit('playToEnd'));
    await act(async () => p.emit('playToEnd'));
    act(() => tree.unmount());
    expect(mockTrack.mock.calls).toEqual([['academy_video_played', { day: 11, completed: true }]]);
  });

  it('tracks a video left before its end as not completed, and one never started not at all', async () => {
    await render();
    await act(async () => mockPlayers[0].emit('statusChange', { status: 'readyToPlay' }));
    act(() => tree.unmount());
    expect(mockTrack.mock.calls).toEqual([['academy_video_played', { day: 11, completed: false }]]);

    mockTrack.mockClear();
    mockReduceMotion = true;
    await render();
    act(() => tree.unmount());
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('does not complete a replay of a video that has paid its XP', async () => {
    useAcademyStore.setState({ state: { completions: [{ node_id: 'u2.d11.video', xp: 5 }] } as any });
    await render();
    await act(async () => mockPlayers[0].emit('playToEnd'));
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).not.toHaveBeenCalled();
  });

  it('pays 5 once on the replay of a video finished unwatched, under its own key', async () => {
    useAcademyStore.setState({ state: { completions: [{ node_id: 'u2.d11.video', xp: 0 }] } as any });
    await render();
    await act(async () => mockPlayers[0].emit('playToEnd'));
    await act(async () => mockPlayers[0].emit('playToEnd'));
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ id: 'u2.d11.video' }), expect.any(String), undefined, { watched: true, key: 'academy:u2.d11.video:watched' });
  });

  it('the day 21 row holds the path bonus too: 55 has paid, 50 has not', async () => {
    mockParams = { nodeId: 'u3.d21.video' };
    useAcademyStore.setState({ state: { completions: [{ node_id: 'u3.d21.video', xp: 55 }] } as any });
    await render();
    await act(async () => mockPlayers[0].emit('playToEnd'));
    expect(complete).not.toHaveBeenCalled();
    useAcademyStore.setState({ state: { completions: [{ node_id: 'u3.d21.video', xp: 50 }] } as any });
    await render();
    await act(async () => mockPlayers[1].emit('playToEnd'));
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('counts 95% as watched, once, and Keep going after it adds nothing', async () => {
    await render();
    const p = mockPlayers[0];
    await act(async () => p.emit('statusChange', { status: 'readyToPlay' }));
    await act(async () => p.emit('timeUpdate', { currentTime: 7.5 }));
    expect(complete).not.toHaveBeenCalled();
    await act(async () => p.emit('timeUpdate', { currentTime: 7.7 }));
    await act(async () => p.emit('playToEnd'));
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][3]).toEqual({ watched: true });
  });

  it('Keep going before the end finishes the node unwatched, for 0 XP', async () => {
    await render();
    const p = mockPlayers[0];
    await act(async () => p.emit('statusChange', { status: 'readyToPlay' }));
    await act(async () => p.emit('timeUpdate', { currentTime: 3 }));
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][3]).toBeUndefined();
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('after the day 21 video opens the Chef\'s gift when it is offered, else goes back', async () => {
    mockParams = { nodeId: 'u3.d21.video' };
    useAcademyStore.setState({ access: { academy: true, gift: true }, state: { completions: [], gift: null, gift_available: true } as any });
    await render();
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyGift');
    useAcademyStore.setState({ access: { academy: true, gift: false } });
    await render();
    await act(async () => find('button-academy.video.keep_going').props.onPress());
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
  });
});
