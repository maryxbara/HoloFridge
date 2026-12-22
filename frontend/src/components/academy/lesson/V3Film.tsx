/**
 * V3 films (LESSONS_SPEC.md screen 02, V3_SPEC.md 3): a lesson's own film on
 * its intro, and the in-house film a Standard user watches before lesson 2 or
 * 3. The poster shows until the film plays; the film starts with its sound
 * (music + the spoken line, also past the iPhone silent switch) and a tap
 * mutes it. Without expo-video or a film, the poster stays.
 * A lesson film speaks its line in English; from `captionAt` the line shows
 * on the film in the user's language.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { v3MediaUrl } from '@/academy/v3/media';
import { useVideoFallback } from '@/academy/v3/mediaFallback';
import { loadVideo } from './TaskQuestions';
import { FullScreenFilm } from '@/components/films/FullScreenFilm';
/** Lesson films play even with the iPhone silent switch on; recording stays off. */
function allowSoundInSilentMode() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Audio } = require('@/services/voiceAudio') as typeof import('@/services/voiceAudio');
    Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => undefined);
  } catch {
    /* no audio module (tests, web): the film just plays */
  }
}

type ExpoVideo = NonNullable<ReturnType<typeof loadVideo>>;

/** The spoken line over the film: white, centred low, fading in once playback reaches `at`. */
function Caption({ text, shown }: { text: string; shown: boolean }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: shown ? 1 : 0, duration: 300, useNativeDriver: true }).start();
  }, [shown, opacity]);
  return (
    <Animated.Text style={[styles.caption, { opacity }]} pointerEvents="none" numberOfLines={2} testID="academy-v3-film-caption">
      {text}
    </Animated.Text>
  );
}

function Playing({ video, uri, onPlaying, onError, caption, captionAt }: { video: ExpoVideo; uri: string; onPlaying: (on: boolean) => void; onError: () => void; caption?: string | null; captionAt?: number }) {
  const { t } = useTranslation();
  const isFocused = useIsFocused();
  const [muted, setMuted] = useState(false);
  const player = video.useVideoPlayer({ uri, useCaching: true }, (p) => {
    p.loop = false;
    p.muted = false;
    p.showNowPlayingNotification = false;
    p.staysActiveInBackground = false;
    p.timeUpdateEventInterval = 0.1;
  });
  const [current, setCurrent] = useState(0);
  const timed = Boolean(caption) && typeof captionAt === 'number';
  useEffect(() => {
    if (!timed) return;
    const sub = player.addListener('timeUpdate', (e: { currentTime: number }) => setCurrent(e.currentTime));
    return () => sub.remove();
  }, [player, timed]);
  useEffect(() => {
    const sub = player.addListener('playingChange', (e: { isPlaying: boolean }) => onPlaying(e.isPlaying));
    return () => sub.remove();
  }, [player, onPlaying]);
  useEffect(() => {
    const sub = player.addListener('statusChange', (e: { status: string; error?: unknown }) => {
      if (e.status === 'error') onError();
    });
    return () => sub.remove();
  }, [player, onError]);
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
  const toggleSound = () => {
    player.muted = !muted;
    setMuted(!muted);
  };
  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={toggleSound} accessibilityRole="button" accessibilityLabel={t(muted ? 'academy.video.sound_on' : 'academy.video.sound_off')} testID="academy-v3-film-sound">
      <video.VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} accessible={false} />
      {timed ? <Caption text={caption!} shown={current >= captionAt!} /> : null}
      <View style={styles.sound} pointerEvents="none">
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={18} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

/** A 16:9 film with its poster underneath; hidden entirely when the video fails. */
export function V3Film({ video, poster, caption, captionAt, testID }: { video: string | null; poster: string | null; caption?: string | null; captionAt?: number; testID?: string }) {
  const { colors } = useTheme();
  const [playing, setPlaying] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const expo = loadVideo();
  const uri = video ? v3MediaUrl(video) : null;
  const [, onVideoError] = useVideoFallback(uri);
  const posterUri = poster ? v3MediaUrl(poster) : null;
  const handleError = useCallback(() => {
    onVideoError();
    setVideoFailed(true);
  }, [onVideoError]);
  // Video failed: hide the whole block so the lesson continues without it.
  // But if video was null to begin with (poster-only), we still show the poster.
  if (video && videoFailed) return null;
  return (
    <View style={[styles.frame, { backgroundColor: colors.card }]} testID={testID}>
      {posterUri && !playing ? <Image source={{ uri: posterUri }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors testID="academy-v3-film-poster" /> : null}
      {expo && uri && !videoFailed ? <Playing video={expo} uri={uri} onPlaying={setPlaying} onError={handleError} caption={caption} captionAt={captionAt} /> : null}
    </View>
  );
}

/**
 * The film before a lesson (Free: each lesson; Standard: the extra ones). 4 Dec 2026 (Mariia):
 * it opens full screen and plays at once, in motion — the poster drifts when there is no
 * video — and the lesson opens when the seconds have run out.
 */
export function V3FilmGate({ film, busy, onOpen, onClose }: { film: { video: string | null; poster: string; seconds: number }; busy: boolean; onOpen: () => void; onClose?: () => void }) {
  const { t } = useTranslation();
  const isFocused = useIsFocused();
  return (
    <View testID="academy-v3-film-gate">
      <FullScreenFilm
        visible={isFocused}
        video={film.video}
        poster={film.poster}
        seconds={film.seconds}
        title={t('academy.v3.today.film_title')}
        waitText={(n) => t('academy.v3.today.film_wait', { n })}
        doneLabel={t('academy.v3.today.film_open')}
        busy={busy}
        onDone={onOpen}
        onClose={onClose}
        testID="academy-v3-film-fullscreen"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 16 / 9, borderRadius: borderRadius.large, overflow: 'hidden', marginBottom: spacing.lg },
  caption: {
    position: 'absolute',
    left: 48,
    right: 48,
    bottom: '10%',
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  sound: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  title: { ...textStyles.h2, fontWeight: '700' },
  sub: { ...textStyles.body, marginTop: spacing.xs },
  button: { marginTop: spacing.lg },
});
