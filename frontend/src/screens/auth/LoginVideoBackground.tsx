/**
 * Login screen background: poster → looping video → readability gradient.
 *
 * The only screen allowed to cover the ScreenBackground orbs (documented
 * exception in .cursor/rules/ui-styling-requires-approval.mdc). The orbs stay
 * mounted underneath as the fallback if neither poster nor video renders.
 *
 * - Bundled assets only, no streaming.
 * - Muted, looping, autoplay, no controls, hidden from accessibility.
 * - Poster stays on top of the player until the first frame is on screen.
 * - Pauses when the screen loses focus or the app leaves the foreground.
 * - Reduce Motion on → poster only; the player is never created.
 */

import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEvent } from 'expo';
import { useIsFocused } from '@react-navigation/native';

const LOOP_SOURCE = require('../../../assets/login/HOLO_login_loop_1080x1920.mp4');
const POSTER_SOURCE = require('../../../assets/login/HOLO_login_poster.jpg');

// expo-video is a native module. A binary built before it was added (or Expo
// Go) throws "Cannot find native module 'ExpoVideo'" the moment the package is
// evaluated, which took the whole app down as a global fatal. Same shape as the
// Google Sign-In guard in LoginScreen: resolve the module once, and when it is
// not in the running binary the screen shows the poster instead of crashing.
type ExpoVideoModule = typeof import('expo-video');
let expoVideo: ExpoVideoModule | null | undefined;
const getExpoVideo = (): ExpoVideoModule | null => {
  if (expoVideo !== undefined) return expoVideo;
  try {
    const mod: ExpoVideoModule | undefined = require('expo-video');
    expoVideo = typeof mod?.useVideoPlayer === 'function' && mod.VideoView ? mod : null;
  } catch (_) {
    expoVideo = null;
  }
  if (expoVideo === null && __DEV__) {
    console.warn('[LoginVideoBackground] expo-video native module missing; showing poster only. Rebuild the dev client.');
  }
  return expoVideo;
};

// Transparent over the top 35 % so the kitchen reads as a photo; near-black at
// the bottom so the title and buttons sit on a solid surface.
const OVERLAY_COLORS = [
  'rgba(10, 10, 10, 0)',
  'rgba(10, 10, 10, 0)',
  'rgba(10, 10, 10, 0.75)',
  'rgba(10, 10, 10, 0.96)',
] as const;
const OVERLAY_LOCATIONS = [0, 0.35, 0.7, 1] as const;

// Hidden from the accessibility tree on both platforms and never a touch
// target: the content above is the only thing a reader or a finger should hit.
const hiddenLayerProps = {
  pointerEvents: 'none' as const,
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
};

const useReduceMotion = (): boolean | null => {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (!cancelled) setReduceMotion(enabled); })
      .catch(() => { if (!cancelled) setReduceMotion(false); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);
  return reduceMotion;
};

// 'inactive' counts as away too: it is what iOS reports while the Apple
// sign-in sheet or Notification Centre is over the app. 'unknown' (the value
// before the first AppState read on a cold start) counts as foreground so the
// loop is not held back on launch.
const isForeground = (state: AppStateStatus | null | undefined): boolean =>
  state !== 'background' && state !== 'inactive';

const useAppIsActive = (): boolean => {
  const [active, setActive] = useState(() => isForeground(AppState.currentState));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(isForeground(state)));
    return () => sub.remove();
  }, []);
  return active;
};

// Separate component so useVideoPlayer is only ever called when the loop is
// wanted: with Reduce Motion on this never mounts and no player exists.
const LoopLayer: React.FC<{ video: ExpoVideoModule }> = ({ video }) => {
  const { useVideoPlayer, VideoView } = video;
  const isFocused = useIsFocused();
  const appIsActive = useAppIsActive();
  const [firstFrameShown, setFirstFrameShown] = useState(false);

  const player = useVideoPlayer(LOOP_SOURCE, (p) => {
    p.loop = true;
    p.muted = true;
    // Muted ambience must never take the audio session from another app.
    p.audioMixingMode = 'mixWithOthers';
    p.showNowPlayingNotification = false;
    p.staysActiveInBackground = false;
  });

  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    if (isFocused && appIsActive) {
      player.play();
    } else {
      player.pause();
    }
  }, [isFocused, appIsActive, player]);

  // The poster covers the player until a frame is actually on screen, and
  // comes back if the player drops into an error state.
  const showPoster = !firstFrameShown || status === 'error';

  return (
    <>
      <VideoView
        {...hiddenLayerProps}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        allowsPictureInPicture={false}
        onFirstFrameRender={() => setFirstFrameShown(true)}
      />
      {showPoster && <PosterLayer />}
    </>
  );
};

const PosterLayer: React.FC = () => (
  <Image
    {...hiddenLayerProps}
    source={POSTER_SOURCE}
    style={StyleSheet.absoluteFill}
    contentFit="cover"
    cachePolicy="memory"
    transition={0}
  />
);

export const LoginVideoBackground: React.FC = () => {
  const reduceMotion = useReduceMotion();
  // Resolved on first render only (module-level cache), never during render
  // of a child, so a missing module cannot throw from inside the tree.
  const video = reduceMotion === false ? getExpoVideo() : null;

  return (
    <View {...hiddenLayerProps} style={StyleSheet.absoluteFill}>
      {/* Poster first while the Reduce Motion lookup is pending, so the
          player is never created and then thrown away. Poster also when the
          native module is not in this binary. */}
      {video ? <LoopLayer video={video} /> : <PosterLayer />}
      <LinearGradient
        {...hiddenLayerProps}
        colors={[...OVERLAY_COLORS]}
        locations={[...OVERLAY_LOCATIONS]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
};
