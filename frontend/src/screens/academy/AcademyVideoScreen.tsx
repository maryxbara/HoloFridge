/**
 * Holo milestone video (screen 14, handoff/academy-1.3/videos). One master file
 * per milestone from academy-media/milestones/v2, muted by default with a sound
 * toggle, captions always on in Inter Bold over a soft bottom gradient: the title
 * fades in at 0.5 s, the line at 3.5 s. Plays once on open; Reduce Motion shows
 * the poster and captions with Play on request. A missing file, a missing native
 * module or a player error leaves the poster, or Holo himself when the poster is
 * missing too, and Keep going always finishes the node.
 *
 * XP: only a video played to 95% or its end pays 5, once. Keep going before that
 * completes the node for 0, and a later replay to the end still pays the 5.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEvent } from 'expo';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, colors as palette, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { nodeById } from '@/academy/path';
import { holoOutfitForDay } from '@/academy/outfit';
import { localDate } from '@/academy/lesson';
import { clockShort, milestoneMedia, videoPaid, WATCHED_AT } from '@/academy/media';
import { trackAcademy } from '@/academy/analytics';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { AMBER_BORDER, AMBER_TINT } from '@/components/academy/lesson/LessonParts';

type Route = RouteProp<RootStackParamList, 'AcademyVideo'>;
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
  return expoVideo;
};

type Playback = { playing: boolean; left: number; progress: number; current: number };

/** The film is dark in both themes, so its captions are fixed (README: white, line at 88%). */
const ON_VIDEO = palette.neutral.whiteGlacier;
const ON_VIDEO_SOFT = 'rgba(255, 255, 255, 0.88)';
const SCRIM: [string, string] = ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.78)'];
const TITLE_AT = 0.5;
const LINE_AT = 3.5;
const FADE_MS = 400;
const INTER_BOLD = 'Inter-Bold';
/** How long captions wait for autoplay before they show over the poster (offline, slow network). */
const START_WAIT_MS = 1500;

type CaptionMode = 'timed' | 'waiting' | 'shown';

/** `timed` fades in once playback passes `at`; `shown` is there at once (poster, Reduce Motion). */
function useCaptionFade(at: number, mode: CaptionMode, current: number) {
  const visible = mode === 'shown' || (mode === 'timed' && current >= at);
  const opacity = useSharedValue(mode === 'shown' ? 1 : 0);
  useEffect(() => {
    if (mode === 'shown') opacity.value = 1;
    else if (visible) opacity.value = withTiming(1, { duration: FADE_MS, easing: Easing.out(Easing.quad) });
    else opacity.value = 0;
  }, [mode, visible, opacity]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

const Poster: React.FC<{ uri: string | null; day: number }> = ({ uri, day }) => {
  const [failed, setFailed] = useState(!uri);
  if (failed || !uri) {
    return (
      <View style={styles.placeholder} testID="academy-video-placeholder">
        <Image source={holoOutfitForDay(day)} style={styles.chef} contentFit="contain" accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      cachePolicy="disk"
      transition={0}
      onError={() => setFailed(true)}
      testID="academy-video-poster"
    />
  );
};

const Player: React.FC<{
  video: ExpoVideoModule;
  uri: string;
  poster: string | null;
  day: number;
  autoplay: boolean;
  muted: boolean;
  toggle: number;
  onState: (p: Playback) => void;
  onEnd: () => void;
  onFail: () => void;
}> = ({ video, uri, poster, day, autoplay, muted, toggle, onState, onEnd, onFail }) => {
  const { useVideoPlayer, VideoView } = video;
  const isFocused = useIsFocused();
  const [frame, setFrame] = useState(false);
  const started = useRef(false);

  const player = useVideoPlayer({ uri, useCaching: true }, (p) => {
    p.loop = false;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    p.showNowPlayingNotification = false;
    p.staysActiveInBackground = false;
    p.timeUpdateEventInterval = 0.25;
  });

  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });

  useEffect(() => {
    if (status === 'error') onFail();
    if (status === 'readyToPlay' && autoplay && !started.current && isFocused) {
      started.current = true;
      player.play();
    }
  }, [status, autoplay, isFocused, player, onFail]);

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (!toggle) return;
    if (player.playing) {
      player.pause();
    } else {
      if (player.duration > 0 && player.currentTime >= player.duration - 0.05) player.currentTime = 0;
      player.play();
    }
  }, [toggle, player]);

  useEffect(() => {
    if (!isFocused) player.pause();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') player.pause();
    });
    return () => sub.remove();
  }, [isFocused, player]);

  useEffect(() => {
    const sub = player.addListener('playToEnd', onEnd);
    return () => sub.remove();
  }, [player, onEnd]);

  const duration = player.duration > 0 ? player.duration : 0;
  const current = time?.currentTime ?? 0;
  useEffect(() => {
    onState({ playing: isPlaying, left: duration - current, progress: duration ? Math.min(1, current / duration) : 0, current });
  }, [isPlaying, duration, current, onState]);

  return (
    <>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        allowsPictureInPicture={false}
        onFirstFrameRender={() => setFrame(true)}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
      {frame ? null : <Poster uri={poster} day={day} />}
    </>
  );
};

export const AcademyVideoScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const reduceMotion = useReduceMotion();
  const completions = useAcademyStore((s) => s.state?.completions);
  const pending = useAcademyStore((s) => s.pending);
  const giftOffer = useAcademyStore((s) => Boolean(s.access?.gift && (s.state?.gift_available || s.state?.gift)));
  const planId = useSubscriptionStore((s) => s.planId);

  const node = nodeById(params.nodeId);
  const media = milestoneMedia(node?.video);
  const video = media ? getExpoVideo() : null;
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(false);
  const wanted = asked || !reduceMotion;
  const [muted, setMuted] = useState(true);
  const [toggle, setToggle] = useState(0);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [started, setStarted] = useState(false);
  const [waited, setWaited] = useState(false);
  const completed = useRef(false);
  const watched = useRef(false);
  const played = useRef<'started' | 'ended' | null>(null);
  const [interLoaded] = useFonts({ [INTER_BOLD]: require('../../../assets/fonts/Inter-Bold.ttf') });
  const font = interLoaded ? { fontFamily: INTER_BOLD, fontWeight: 'normal' as const } : { fontWeight: '700' as const };

  const row = completions?.find((c) => c.node_id === params.nodeId);
  const alreadyDone = Boolean(row) || pending.some((c) => c.node_id === params.nodeId);

  const send = React.useCallback(
    (opts?: { watched: true; key?: string }) => {
      if (!node) return;
      void useAcademyStore
        .getState()
        .complete({ id: node.id, day: node.day, kind: node.kind }, params.date ?? localDate(), undefined, opts)
        .catch(() => null);
    },
    [node, params.date],
  );

  /** Keep going: finishes a node not finished yet; a video not watched pays nothing. */
  const complete = React.useCallback(() => {
    if (!node || completed.current || alreadyDone) return;
    completed.current = true;
    send();
  }, [node, alreadyDone, send]);

  /** Watched to the end: pays the 5 once, on a first view or on the replay of a node finished unwatched. */
  const onWatched = React.useCallback(() => {
    if (!node || watched.current) return;
    watched.current = true;
    if (row && videoPaid(row.xp)) return;
    if (!alreadyDone && !completed.current) {
      completed.current = true;
      send({ watched: true });
    } else {
      send({ watched: true, key: `academy:${node.id}:watched` });
    }
  }, [node, row, alreadyDone, send]);

  const onEnd = React.useCallback(() => {
    if (node && played.current !== 'ended') trackAcademy('academy_video_played', { day: node.day, completed: true });
    played.current = 'ended';
    onWatched();
  }, [node, onWatched]);

  const onState = React.useCallback(
    (p: Playback | null) => {
      if (p?.playing && played.current === null) played.current = 'started';
      if (p?.playing) setStarted(true);
      if (p && p.progress >= WATCHED_AT) onWatched();
      setPlayback(p);
    },
    [onWatched],
  );

  // A video left before its end counts once, as not completed.
  React.useEffect(
    () => () => {
      if (node && played.current === 'started') trackAcademy('academy_video_played', { day: node.day, completed: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onFail = React.useCallback(() => {
    setFailed(true);
    setPlayback(null);
  }, []);

  const canPlay = !!(node?.kind === 'video' && media && video && !failed);
  const autoStarting = canPlay && wanted && !started && !waited;
  useEffect(() => {
    if (!autoStarting) return;
    const id = setTimeout(() => setWaited(true), START_WAIT_MS);
    return () => clearTimeout(id);
  }, [autoStarting]);
  const mode: CaptionMode = started && canPlay && !reduceMotion ? 'timed' : autoStarting ? 'waiting' : 'shown';
  const titleFade = useCaptionFade(TITLE_AT, mode, playback?.current ?? 0);
  const lineFade = useCaptionFade(LINE_AT, mode, playback?.current ?? 0);

  if (!node || node.kind !== 'video') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safe}>
          <View style={styles.footer}>
            <Button title={t('academy.video.keep_going')} onPress={() => navigation.goBack()} />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const playing = playback?.playing ?? false;
  const onPlayPress = () => {
    if (!wanted) setAsked(true);
    else setToggle((n) => n + 1);
  };

  const keepGoing = () => {
    complete();
    if (node.video === 'd21' && (giftOffer || planId === 'premium')) navigation.replace('AcademyGift');
    else navigation.goBack();
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <View style={[styles.dayPill, { borderColor: colors.cardBorder }]}>
            <Text style={[styles.dayText, { color: colors.textSecondary }]}>{t('academy.path.day', { n: node.day }).toUpperCase()}</Text>
          </View>
          <TouchableOpacity
            style={[styles.close, { borderColor: colors.cardBorder }]}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            hitSlop={8}
            testID="academy-video-close"
          >
            <Ionicons name="close" size={20} color={colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.stage}>
          <View style={styles.frame} testID="academy-video-frame">
            {canPlay && wanted ? (
              <ErrorBoundary name="AcademyVideoPlayer" renderFallback={() => <Poster uri={media!.poster} day={node.day} />}>
                <Player
                  video={video!}
                  uri={media!.video}
                  poster={media!.poster}
                  day={node.day}
                  autoplay
                  muted={muted}
                  toggle={toggle}
                  onState={onState}
                  onEnd={onEnd}
                  onFail={onFail}
                />
              </ErrorBoundary>
            ) : (
              <Poster uri={media?.poster ?? null} day={node.day} />
            )}
            <LinearGradient colors={SCRIM} style={styles.scrim} pointerEvents="none" />
            <View style={styles.captions} pointerEvents="none" testID="academy-video-captions">
              <Animated.Text style={[styles.title, font, titleFade]} accessibilityRole="header" testID="academy-video-caption">
                {t(`academy.video.${node.video}.title`)}
              </Animated.Text>
              <Animated.Text style={[styles.sub, font, lineFade]} testID="academy-video-line">
                {t(`academy.video.${node.video}.line`)}
              </Animated.Text>
            </View>
          </View>
        </View>

        <View style={styles.below}>
          {node.video === 'd11' ? (
            <View style={[styles.gift, { backgroundColor: AMBER_TINT, borderColor: AMBER_BORDER }]} testID="academy-video-gift">
              <Ionicons name="gift-outline" size={14} color={colors.warning} />
              <Text style={[styles.giftText, { color: colors.warning }]}>{t('academy.video.gift_pill')}</Text>
            </View>
          ) : null}
        </View>

        {canPlay ? (
          <View style={styles.controls}>
            <TouchableOpacity
              style={[styles.play, { backgroundColor: colors.card }]}
              onPress={onPlayPress}
              accessibilityRole="button"
              accessibilityLabel={t(playing ? 'academy.video.pause' : 'academy.video.play')}
              testID="academy-video-play"
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={20} color={colors.text} />
            </TouchableOpacity>
            <View style={[styles.track, { backgroundColor: colors.divider }]}>
              <View style={[styles.fill, { width: `${Math.round((playback?.progress ?? 0) * 100)}%`, backgroundColor: colors.text }]} />
            </View>
            <Text style={[styles.time, { color: colors.textSecondary }]}>{clockShort(playback?.left ?? 0)}</Text>
            <TouchableOpacity
              onPress={() => setMuted((m) => !m)}
              accessibilityRole="button"
              accessibilityLabel={t(muted ? 'academy.video.sound_on' : 'academy.video.sound_off')}
              hitSlop={8}
              testID="academy-video-sound"
            >
              <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.footer}>
          <Button title={t('academy.video.keep_going')} onPress={keepGoing} />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm },
  dayPill: { borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  dayText: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  close: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stage: { flex: 1, marginVertical: spacing.base, alignItems: 'center' },
  frame: { height: '100%', maxWidth: '100%', aspectRatio: 9 / 16, overflow: 'hidden' },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '38%' },
  placeholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  chef: { width: '62%', height: '80%' },
  captions: { position: 'absolute', left: 0, right: 0, bottom: '9%', alignItems: 'center', paddingHorizontal: spacing.base },
  title: { ...textStyles.h2, color: ON_VIDEO, textAlign: 'center' },
  sub: { ...textStyles.body, color: ON_VIDEO_SOFT, textAlign: 'center', marginTop: spacing.xs },
  below: { alignItems: 'center', paddingHorizontal: layout.screenPadding },
  gift: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginTop: spacing.base },
  giftText: { ...textStyles.caption, fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: layout.screenPadding, marginTop: spacing.lg },
  play: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
  time: { ...textStyles.caption, minWidth: 32, textAlign: 'right' },
  footer: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, paddingBottom: spacing.base },
});
