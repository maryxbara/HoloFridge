/**
 * Full-screen Holo film (4 Dec 2026, Mariia: "first of all in full screen opening video to
 * unblock smth"). One player for every film gate: a Free lesson, the extra Standard lessons,
 * and a capped or locked non-AI feature on Free. It opens full screen, plays at once with its
 * sound (past the iPhone silent switch), and keeps moving: without a video file the poster
 * drifts in a slow zoom instead of standing still. The button below opens only when the
 * seconds have run out.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Easing, Modal, Pressable, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FilmLayerPortal, announceFilmOpen, useFilmLayer } from '@/components/films/filmLayer';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { v3MediaUrl } from '@/academy/v3/media';

type ExpoVideo = typeof import('expo-video');
/** expo-video when the build has it (not in tests or web); the gate then shows the moving poster. */
const loadVideo = (): ExpoVideo | null => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod: ExpoVideo = require('expo-video');
    return typeof mod?.useVideoPlayer === 'function' && mod.VideoView ? mod : null;
  } catch {
    return null;
  }
};

/** Films play even with the iPhone silent switch on; recording stays off. */
function allowSoundInSilentMode() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Audio } = require('@/services/voiceAudio') as typeof import('@/services/voiceAudio');
    Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => undefined);
  } catch {
    /* no audio module (tests, web): the film just plays */
  }
}

function Player({ video, uri, muted, onError }: { video: ExpoVideo; uri: string; muted: boolean; onError: () => void }) {
  const player = video.useVideoPlayer({ uri, useCaching: true }, (p) => {
    p.loop = true;
    p.muted = false;
    p.showNowPlayingNotification = false;
    p.staysActiveInBackground = false;
    allowSoundInSilentMode();
    p.play();
  });
  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);
  useEffect(() => {
    const sub = player.addListener('statusChange', (e: { status: string }) => {
      if (e.status === 'error') onError();
    });
    const app = AppState.addEventListener('change', (s) => (s === 'active' ? player.play() : player.pause()));
    return () => {
      sub.remove();
      app.remove();
    };
  }, [player, onError]);
  return <video.VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} accessible={false} />;
}

// Guarded: some test mocks of react-native ship without Easing.
const EASE = (Easing as Partial<typeof Easing> | undefined)?.inOut ? Easing.inOut(Easing.quad) : undefined;

/** The poster in slow motion: a gentle zoom and drift, so the gate never looks frozen. */
function MovingPoster({ uri, testID }: { uri: string; testID?: string }) {
  const k = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(k, { toValue: 1, duration: 9000, easing: EASE, useNativeDriver: true }),
        Animated.timing(k, { toValue: 0, duration: 9000, easing: EASE, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [k]);
  const scale = k.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.16] });
  const translateY = k.interpolate({ inputRange: [0, 1], outputRange: [0, -18] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale }, { translateY }] }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors testID={testID} />
    </Animated.View>
  );
}

export interface FullScreenFilmProps {
  visible: boolean;
  /** Storage path of the film (bucket/…); null shows the moving poster. */
  video: string | null;
  /** Storage path of the poster, if any. */
  poster?: string | null;
  seconds: number;
  title?: string;
  /** The line under the title while the seconds run; receives the seconds left. */
  waitText?: (n: number) => string;
  doneLabel: string;
  busy?: boolean;
  onDone: () => void;
  /** A quiet way out (back, or to the plans); hidden when not given. */
  onClose?: () => void;
  closeLabel?: string;
  testID?: string;
}

export function FullScreenFilm({ visible, video, poster, seconds, title, waitText, doneLabel, busy, onDone, onClose, closeLabel, testID }: FullScreenFilmProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const expo = loadVideo();
  const uri = video ? v3MediaUrl(video) : null;
  const posterUri = poster ? v3MediaUrl(poster) : null;
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [left, setLeft] = useState(seconds);
  // 14 Dec 2026 (Mariia: "music starting but user couldn't watch video"): iOS cannot present
  // the window while a screen transition runs, yet the player started anyway, so the film was
  // heard and never seen. Nothing plays, and the seconds do not run, until the window is shown.
  const [shown, setShown] = useState(false);
  // The app's film layer, when mounted, draws the film; otherwise the old Modal.
  const layered = useFilmLayer((s) => s.hosted > 0);
  useEffect(() => {
    if (visible) announceFilmOpen();
  }, [visible]);
  useEffect(() => {
    if (!visible) {
      setShown(false);
      return;
    }
    if (!layered) return;
    // The layer has no "shown" event: it is on screen at the next frame.
    const id = setTimeout(() => setShown(true), 60);
    return () => clearTimeout(id);
  }, [visible, layered]);
  useEffect(() => {
    if (!visible || !layered) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose?.();
      return true;
    });
    return () => sub.remove();
  }, [visible, layered, onClose]);
  useEffect(() => {
    if (visible) setLeft(seconds);
  }, [visible, seconds]);
  useEffect(() => {
    if (!visible || !shown || left <= 0) return;
    const timer = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [visible, shown, left]);
  const playing = Boolean(shown && expo && uri && !failed);
  const ready = left <= 0;
  // 14 Dec 2026 (Mariia: "some opening good, some no"): the title and a faded button sat on
  // top of the film's own captions while it played. Now the film plays clean with one thin
  // line of progress; the title and the button rise in over a soft fade only when it's ready.
  const reveal = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) {
      reveal.setValue(0);
      progress.setValue(0);
    }
  }, [visible, reveal, progress]);
  useEffect(() => {
    Animated.timing(reveal, { toValue: ready ? 1 : 0, duration: ready ? 520 : 0, easing: EASE, useNativeDriver: true }).start();
  }, [ready, reveal]);
  useEffect(() => {
    if (!visible || !shown || seconds <= 0) return;
    const done = Math.min(1, Math.max(0, (seconds - left + 1) / seconds));
    Animated.timing(progress, { toValue: done, duration: left > 0 ? 1000 : 200, easing: Easing.linear, useNativeDriver: false }).start();
  }, [visible, shown, left, seconds, progress]);
  const rise = reveal.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  const content = (
      <View style={styles.wrap} testID={testID ?? 'film-fullscreen'}>
        {posterUri && !playing ? <MovingPoster uri={posterUri} testID="academy-v3-film-poster" /> : null}
        {playing ? <Player video={expo!} uri={uri!} muted={muted} onError={() => setFailed(true)} /> : null}
        <View style={styles.shade} pointerEvents="none" />
        <View style={[styles.top, { top: insets.top + 12 }]}>
          {onClose ? (
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel ?? t('common.close', 'Close')} style={styles.round} testID="film-fullscreen-close">
              {closeLabel ? <Text style={styles.closeText}>{closeLabel}</Text> : <Ionicons name="close" size={18} color="#FFFFFF" />}
            </TouchableOpacity>
          ) : (
            <View />
          )}
          <View style={styles.row}>
            <View style={styles.badge}>
              <Text style={styles.badgeText} testID="film-fullscreen-left">
                {ready ? t('films.ready') : t('films.left', { n: left })}
              </Text>
            </View>
            {playing ? (
              <Pressable onPress={() => setMuted((m) => !m)} accessibilityRole="button" accessibilityLabel={t(muted ? 'academy.video.sound_on' : 'academy.video.sound_off')} style={[styles.round, { marginLeft: 8 }]} testID="film-fullscreen-sound">
                <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={17} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        </View>
        <Animated.View pointerEvents="none" style={[styles.scrim, { opacity: reveal }]}>
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.9)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
        </Animated.View>
        {!ready ? (
          <View style={[styles.track, { bottom: insets.bottom + 18 }]} testID="film-fullscreen-progress">
            <Animated.View style={[styles.fill, { width: barWidth }]} />
          </View>
        ) : null}
        <Animated.View
          pointerEvents={ready ? 'auto' : 'none'}
          style={[styles.bottom, { bottom: insets.bottom + 24, opacity: reveal, transform: [{ translateY: rise }] }]}
        >
          {title ? (
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          <TouchableOpacity
            disabled={!ready || busy}
            onPress={onDone}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready || !!busy }}
            style={[styles.done, { opacity: busy ? 0.5 : 1 }]}
            testID={`button-${doneLabel}`}
          >
            <Text style={styles.doneText}>{doneLabel}</Text>
          </TouchableOpacity>
        </Animated.View>
        {!ready && waitText ? (
          <Text style={styles.srOnly} testID="academy-v3-film-wait" accessibilityLiveRegion="polite">
            {waitText(left)}
          </Text>
        ) : null}
      </View>
  );
  if (layered) {
    if (!visible) return null;
    return (
      <FilmLayerPortal>
        <StatusBar barStyle="light-content" />
        {content}
      </FilmLayerPortal>
    );
  }
  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onShow={() => setShown(true)} onRequestClose={() => onClose?.()}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.12)' },
  top: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  badge: { backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  round: { minWidth: 36, height: 36, borderRadius: 18, paddingHorizontal: 10, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  bottom: { position: 'absolute', left: 24, right: 24 },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '42%' },
  track: { position: 'absolute', left: 32, right: 32, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  fill: { height: 2, borderRadius: 1, backgroundColor: '#2EC4B6' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  title: { color: '#FFFFFF', fontSize: 24, fontWeight: '700', letterSpacing: -0.4, lineHeight: 30, textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 },
  wait: { color: 'rgba(255,255,255,0.85)', fontSize: 15, marginTop: 6, textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 8 },
  done: { height: 54, borderRadius: 27, backgroundColor: '#2EC4B6', alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  doneText: { color: '#06110F', fontSize: 16, fontWeight: '600' },
});
