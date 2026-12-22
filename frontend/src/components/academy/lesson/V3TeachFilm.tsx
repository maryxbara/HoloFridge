/**
 * Academy N3 (7 Dec 2026): a lesson with its own film teaches with it. The
 * film plays full screen on a dark radial ground; a thin segmented bar at the
 * top counts the teach cards, and each card's text shows as the subtitle for
 * its share of the clip, in the user's language. "Replay" plays it again;
 * "N questions" opens the questions, at any time. Without expo-video, or when
 * the film fails, the screen keeps the teach cards (onFallback).
 *
 * A film is added to a lesson without an app build: put
 * lessons/video_<id>.mp4 and lessons/video_<id>_poster.jpg in the
 * academy-media bucket and media.video (and poster) in the lesson's track file.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { LUX } from '@/components/lux/tokens';
import { LineIcon } from '@/components/lux/LineIcon';
import { Pill } from '@/components/lux/kit';
import { v3MediaUrl } from '@/academy/v3/media';
import { useVideoFallback } from '@/academy/v3/mediaFallback';
import type { V3TeachCard } from '@/academy/v3/types';
import { loadVideo } from './TaskQuestions';

type ExpoVideo = NonNullable<ReturnType<typeof loadVideo>>;

/** One subtitle per teach card: a fact's text, a reveal's question and answer. */
export const subtitleOf = (card: V3TeachCard): string => (card.kind === 'fact' ? card.text : `${card.q} ${card.a}`);

/** Which card's subtitle shows at `t` seconds of a `duration`-second clip: equal shares, the last holds to the end. */
export function subtitleAt(t: number, duration: number, count: number): number {
  if (count <= 0) return -1;
  if (!(duration > 0)) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor((t / duration) * count)));
}

/** How full segment `i` is (0–1) at `t` seconds. */
export function segmentFill(i: number, t: number, duration: number, count: number): number {
  if (!(duration > 0) || count <= 0) return 0;
  const share = duration / count;
  return Math.min(1, Math.max(0, (t - i * share) / share));
}

function allowSoundInSilentMode() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Audio } = require('@/services/voiceAudio') as typeof import('@/services/voiceAudio');
    Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => undefined);
  } catch {
    /* no audio module (tests, web) */
  }
}

/** The dark radial ground: graphite with a quiet turquoise light from the centre. */
function RadialGround() {
  const { width, height } = useWindowDimensions();
  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="teachFilmGround" cx="50%" cy="45%" r="75%">
          <Stop offset="0" stopColor="#123432" stopOpacity={1} />
          <Stop offset="0.55" stopColor="#0B1414" stopOpacity={1} />
          <Stop offset="1" stopColor="#050606" stopOpacity={1} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#teachFilmGround)" />
    </Svg>
  );
}

function Subtitle({ text, source }: { text: string; source?: string | null }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
  }, [text, opacity]);
  return (
    <Animated.View style={[styles.subWrap, { opacity }]} accessibilityLiveRegion="polite" testID="academy-v3-teach-film-subtitle">
      <Text style={styles.sub}>{text}</Text>
      {source ? <Text style={styles.subSource}>{source}</Text> : null}
    </Animated.View>
  );
}

function Player({ video, uri, onTime, onEnd, onError, restart, muted }: { video: ExpoVideo; uri: string; onTime: (t: number, d: number) => void; onEnd: () => void; onError: () => void; restart: number; muted: boolean }) {
  const isFocused = useIsFocused();
  const player = video.useVideoPlayer({ uri, useCaching: true }, (p) => {
    p.loop = false;
    p.muted = false;
    p.showNowPlayingNotification = false;
    p.staysActiveInBackground = false;
    p.timeUpdateEventInterval = 0.1;
  });
  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);
  useEffect(() => {
    const a = player.addListener('timeUpdate', (e: { currentTime: number }) => onTime(e.currentTime, player.duration || 0));
    const b = player.addListener('playToEnd', () => onEnd());
    const c = player.addListener('statusChange', (e: { status: string }) => {
      if (e.status === 'error') onError();
    });
    return () => {
      a.remove();
      b.remove();
      c.remove();
    };
  }, [player, onTime, onEnd, onError]);
  useEffect(() => {
    if (restart > 0) {
      player.currentTime = 0;
      player.play();
    }
  }, [restart, player]);
  useEffect(() => {
    if (isFocused) {
      allowSoundInSilentMode();
      player.play();
    } else player.pause();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') player.pause();
    });
    return () => sub.remove();
  }, [isFocused, player]);
  return <video.VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} accessible={false} />;
}

export function V3TeachFilm({ video, poster, cards, questions, onDone, onClose, onFallback }: {
  video: string;
  poster: string | null;
  cards: V3TeachCard[];
  /** Questions before the bridge, for the "N questions" button. */
  questions: number;
  onDone: () => void;
  onClose: () => void;
  /** The film cannot play: the screen shows the teach cards instead. */
  onFallback: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const expo = loadVideo();
  const uri = v3MediaUrl(video);
  const posterUri = poster ? v3MediaUrl(poster) : null;
  const [, logVideoError] = useVideoFallback(uri);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [restart, setRestart] = useState(0);
  const [muted, setMuted] = useState(false);
  const failed = useRef(false);

  useEffect(() => {
    if (!expo || !uri) onFallback();
  }, [expo, uri, onFallback]);

  const onTime = useCallback((ct: number, d: number) => {
    setTime(ct);
    if (d > 0) setDuration(d);
  }, []);
  const onEnd = useCallback(() => {
    setEnded(true);
    setTime((x) => Math.max(x, duration));
  }, [duration]);
  const onError = useCallback(() => {
    if (failed.current) return;
    failed.current = true;
    logVideoError();
    onFallback();
  }, [logVideoError, onFallback]);
  const replay = () => {
    setEnded(false);
    setTime(0);
    setRestart((n) => n + 1);
  };

  const at = ended ? cards.length - 1 : subtitleAt(time, duration, cards.length);
  const card = at >= 0 ? cards[at] : null;
  const segments = useMemo(() => cards.map((_, i) => i), [cards]);

  if (!expo || !uri) return null;
  return (
    <View style={StyleSheet.absoluteFill} testID="academy-v3-teach-film" accessibilityLabel={t('academy.v3.teach.film')}>
      <RadialGround />
      {posterUri && time === 0 ? <Image source={{ uri: posterUri }} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors /> : null}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setMuted((m) => !m)} accessibilityRole="button" accessibilityLabel={t(muted ? 'academy.video.sound_on' : 'academy.video.sound_off')} testID="academy-v3-teach-film-sound">
        <Player video={expo} uri={uri} onTime={onTime} onEnd={onEnd} onError={onError} restart={restart} muted={muted} />
      </Pressable>

      <View style={[styles.top, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
        <View style={styles.bar} accessible={false}>
          {segments.map((i) => (
            <View key={i} style={styles.seg}>
              <View style={[styles.segFill, { width: `${Math.round((ended ? 1 : segmentFill(i, time, duration, cards.length)) * 100)}%` }]} />
            </View>
          ))}
        </View>
        <View style={styles.topRow} pointerEvents="box-none">
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.round} testID="academy-v3-teach-film-close">
            <LineIcon name="close" size={16} color={LUX.ink} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]} pointerEvents="box-none">
        {card ? <Subtitle text={subtitleOf(card)} source={card.source ? t('academy.v3.lesson.source', { title: card.source.title }) : null} /> : null}
        <View style={styles.actions}>
          <Pill label={t('academy.v3.teach.replay')} kind="ghost" icon="restore" onPress={replay} style={styles.action} testID="academy-v3-teach-film-replay" />
          <Pill label={t('academy.task.goal_questions', { count: questions })} kind={ended ? 'primary' : 'ghost'} icon="arrow" onPress={onDone} style={styles.action} testID="academy-v3-teach-film-questions" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, gap: 14 },
  bar: { flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(244,242,236,0.18)', overflow: 'hidden' },
  segFill: { height: '100%', borderRadius: 2, backgroundColor: '#3FC9BA' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, gap: 22 },
  subWrap: { alignItems: 'center', gap: 6, minHeight: 70, justifyContent: 'flex-end' },
  sub: {
    color: '#FFFDF8',
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  subSource: { color: 'rgba(244,242,236,0.55)', fontSize: 12, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 12 },
  action: { flex: 1 },
});
