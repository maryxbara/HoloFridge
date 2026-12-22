/**
 * Academy v2 task types (board 2): photo, spot it, match, build, mission and
 * watch. Like Questions.tsx, each shows the task and, once answered, the
 * marks; the lesson screen owns feedback, Check, Next and the store.
 *
 * Every tap target is a button with a label, so each task works with
 * VoiceOver and TalkBack. The mission photo stays in this component's memory:
 * it is never uploaded, and its file is deleted when the task closes.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { Choice, TaskQuestion } from '@/academy/lesson';
import { taskImage } from '@/academy/taskImages';
import { taskVideoMedia } from '@/academy/media';
import { OptionRow, TURQUOISE_BORDER, TURQUOISE_TINT, type OptionState } from './LessonParts';
import type { Result } from './Questions';

type T<K extends TaskQuestion['template']> = Extract<TaskQuestion, { template: K }>;

interface Props<K extends TaskQuestion['template']> {
  q: T<K>;
  result: Result | null;
  onChoose: (choice: Choice) => void;
}

/** A pending choice the lesson's Check sends; null until there is one. */
interface DraftProps<K extends TaskQuestion['template']> extends Props<K> {
  setDraft: (choice: Choice | null) => void;
}

function stateOf(option: string, answer: string, result: Result | null): OptionState {
  if (!result) return 'idle';
  if (option === result.choice) return result.correct ? 'right' : 'chosen_wrong';
  if (option === answer) return 'answer';
  return 'idle';
}

// ── Photo · pick the right picture ──────────────────────────────────────────

export function PhotoTask({ q, result, onChoose }: Props<'photo'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.block, styles.photoRow]}>
      {q.options.map((o) => {
        const state = stateOf(o.id, q.answer, result);
        const lit = state === 'right' || state === 'answer';
        const hint = state === 'right' || state === 'chosen_wrong' ? t('academy.lesson.chosen') : state === 'answer' ? t('academy.lesson.correct_answer') : null;
        const label = t(o.label_key);
        return (
          <TouchableOpacity
            key={o.id}
            onPress={() => onChoose(o.id)}
            disabled={Boolean(result)}
            activeOpacity={0.85}
            style={[styles.photoTile, { borderColor: lit ? TURQUOISE_BORDER : colors.cardBorder }, state === 'chosen_wrong' ? styles.dim : null]}
            accessibilityRole="button"
            accessibilityLabel={hint ? `${label}, ${hint}` : label}
            accessibilityState={{ disabled: Boolean(result), selected: state !== 'idle' }}
            testID={`academy-photo-${o.id}`}
          >
            {taskImage(o.image) ? <Image source={taskImage(o.image)!} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── Spot it · tap what is in the wrong place ────────────────────────────────

/** `missed`: the first miss, shown while the one retry in place is open. */
export function SpotTask({ q, result, onChoose, missed }: Props<'spot'> & { missed: string | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const src = taskImage(q.image);
  const answer = q.areas.find((a) => a.id === q.answer);
  const done = Boolean(result);
  const box = (b: [number, number, number, number]) => ({ left: `${b[0] * 100}%` as const, top: `${b[1] * 100}%` as const, width: `${(b[2] - b[0]) * 100}%` as const, height: `${(b[3] - b[1]) * 100}%` as const });
  return (
    <View style={[styles.block, styles.spotFrame, { borderColor: colors.cardBorder }]}>
      {src ? <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => onChoose('none')}
        disabled={done}
        accessible={false}
        importantForAccessibility="no"
        testID="academy-spot-background"
      />
      {/* An area may cover one thing with several boxes (`more`): a tap in any of them chooses it; screen readers get one button. */}
      {q.areas.map((a) =>
        [a.box, ...(a.more ?? [])].map((b, i) => (
          <TouchableOpacity
            key={`${a.id}-${i}`}
            onPress={() => onChoose(a.id)}
            disabled={done}
            style={[styles.spotArea, box(b)]}
            accessible={i === 0}
            importantForAccessibility={i === 0 ? 'auto' : 'no-hide-descendants'}
            accessibilityRole="button"
            accessibilityLabel={missed === a.id ? `${t(a.label_key)}, ${t('academy.lesson.chosen')}` : t(a.label_key)}
            accessibilityState={{ disabled: done }}
            testID={i === 0 ? `academy-spot-${a.id}` : `academy-spot-${a.id}-${i}`}
          />
        )),
      )}
      {done && answer
        ? [answer.box, ...(answer.more ?? [])].map((b, i) => (
            <View key={i} pointerEvents="none" style={[styles.spotRing, box(b), { borderColor: colors.deepTurquoise, shadowColor: colors.glowTurquoise }]} testID={i === 0 ? 'academy-spot-ring' : `academy-spot-ring-${i}`} />
          ))
        : null}
    </View>
  );
}

// ── Match · each one to its place ───────────────────────────────────────────

/**
 * Tap a product, then its place: the place moves into the product's row, so
 * a pair always reads across. The draft is ready once every row is paired.
 */
export function MatchTask({ q, result, setDraft }: Omit<DraftProps<'match'>, 'onChoose'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [order, setOrder] = useState<string[]>(q.places);
  const [paired, setPaired] = useState<boolean[]>(() => q.items.map(() => false));
  const [picked, setPicked] = useState<number | null>(null);
  const item = (k: string) => t(`academy.task.match.${k}`);

  useEffect(() => {
    setDraft(paired.every(Boolean) ? order : null);
  }, [order, paired, setDraft]);

  const place = (row: number) => {
    if (result || picked === null) return;
    const next = [...order];
    [next[picked], next[row]] = [next[row], next[picked]];
    setOrder(next);
    setPaired((p) => p.map((v, i) => (i === picked ? true : i === row && row !== picked ? false : v)));
    setPicked(null);
  };

  const shown = result && !result.correct ? q.answer : order;
  const rightRow = (i: number) => Boolean(result) && (result!.choice as string[])[i] === q.answer[i];

  return (
    <View style={[styles.block, styles.matchGrid]}>
      {q.items.map((it, i) => {
        const lit = result ? rightRow(i) : paired[i] || picked === i;
        const placeLit = result ? rightRow(i) : paired[i];
        return (
          <View key={it} style={styles.matchRow}>
            <TouchableOpacity
              onPress={() => !result && setPicked(picked === i ? null : i)}
              disabled={Boolean(result)}
              activeOpacity={0.85}
              style={[styles.matchCell, { backgroundColor: lit ? TURQUOISE_TINT : colors.card, borderColor: picked === i ? colors.text : lit ? TURQUOISE_BORDER : colors.cardBorder }]}
              accessibilityRole="button"
              accessibilityLabel={[item(it), picked === i ? t('academy.order.selected') : null, paired[i] && !result ? t('academy.task.match.paired', { item: item(it), place: item(shown[i]) }) : null].filter(Boolean).join(', ')}
              accessibilityState={{ selected: picked === i, disabled: Boolean(result) }}
              testID={`academy-match-item-${it}`}
            >
              <Text style={[styles.matchText, { color: lit ? colors.deepTurquoise : colors.text }]}>{item(it)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => place(i)}
              disabled={Boolean(result) || picked === null}
              activeOpacity={0.85}
              style={[styles.matchCell, { backgroundColor: placeLit ? TURQUOISE_TINT : colors.card, borderColor: placeLit ? TURQUOISE_BORDER : colors.cardBorder }]}
              accessibilityRole="button"
              accessibilityLabel={item(shown[i])}
              accessibilityState={{ disabled: Boolean(result) || picked === null }}
              testID={`academy-match-place-${i}`}
            >
              <Text style={[styles.matchText, { color: placeLit ? colors.deepTurquoise : colors.text }]}>{item(shown[i])}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

// ── Build · fill the plate ──────────────────────────────────────────────────

/** Plate slices from board 2 ("Build a balanced plate"). */
const BOARD_PLATE = {
  vegetables: '#4E7A3A',
  grains: '#A6813A',
  more_rice: '#A6813A',
  salmon: '#D9826A',
};
/** No new colours: every other food takes its group's slice colour from the board. */
const PLATE: Readonly<Record<string, string>> = {
  ...BOARD_PLATE,
  protein: BOARD_PLATE.salmon,
  beans: BOARD_PLATE.salmon,
  bacon: BOARD_PLATE.salmon,
  brown_rice: BOARD_PLATE.grains,
  white_bread: BOARD_PLATE.grains,
  potatoes: BOARD_PLATE.grains,
};
const PLATE_SIZE = 220;

function slice(from: number, to: number, r: number): string {
  const c = r;
  const at = (f: number) => {
    const a = f * 2 * Math.PI - Math.PI / 2;
    return `${c + r * Math.cos(a)} ${c + r * Math.sin(a)}`;
  };
  const large = to - from > 0.5 ? 1 : 0;
  return `M ${c} ${c} L ${at(from)} A ${r} ${r} 0 ${large} 1 ${at(to)} Z`;
}

export function BuildTask({ q, result, setDraft }: Omit<DraftProps<'build'>, 'onChoose'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setDraft(chosen), [chosen, setDraft]);
  const label = (k: string) => t(`academy.task.build.${k}`);

  if (result) {
    const cover = taskImage(q.cover);
    return (
      <View style={[styles.block, styles.center]}>
        {cover ? <Image source={cover} style={[styles.cover, { borderColor: colors.cardBorder }]} contentFit="cover" accessibilityLabel={t('academy.task.build.result_alt')} testID="academy-build-cover" /> : null}
      </View>
    );
  }

  // Clockwise from six o'clock, as on the board: the fixed shares, then the one left to fill.
  const r = PLATE_SIZE / 2;
  let at = 0.5;
  const slices = q.fixed.map((f) => {
    const s = { id: f.id, d: slice(at, at + f.share, r - 2) };
    at += f.share;
    return s;
  });
  const rest = slice(at, 1.5, r - 2);
  const empty = 1.5 - at > 0.375 ? t('academy.task.build.empty_half') : t('academy.task.build.empty');
  return (
    <View style={styles.block}>
      <View style={styles.center} accessible accessibilityLabel={[...q.fixed.map((f) => label(f.id)), chosen ? label(chosen) : empty].join(', ')} testID="academy-build-plate">
        <Svg width={PLATE_SIZE} height={PLATE_SIZE}>
          {slices.map((s) => (
            <Path key={s.id} d={s.d} fill={PLATE[s.id] ?? colors.surface} stroke={colors.cardBorder} strokeWidth={2} />
          ))}
          <Path d={rest} fill={chosen ? PLATE[chosen] ?? colors.surface : colors.surface} stroke={colors.textTertiary} strokeWidth={2} strokeDasharray={chosen ? undefined : '6 5'} />
        </Svg>
      </View>
      <View style={styles.chips}>
        {q.fixed.map((f) => (
          <View key={f.id} style={[styles.chip, { backgroundColor: colors.card }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={[styles.chipText, { color: colors.textTertiary }]}>{label(f.id)}</Text>
          </View>
        ))}
        {q.options.map((o) => {
          const on = chosen === o;
          return (
            <TouchableOpacity
              key={o}
              onPress={() => setChosen(on ? null : o)}
              style={[styles.chip, { backgroundColor: on ? TURQUOISE_TINT : colors.card, borderColor: on ? TURQUOISE_BORDER : colors.cardBorder, borderWidth: 1 }]}
              accessibilityRole="button"
              accessibilityLabel={label(o)}
              accessibilityState={{ selected: on }}
              testID={`academy-build-${o}`}
            >
              <Text style={[styles.chipText, { color: on ? colors.deepTurquoise : colors.text }]}>{label(o)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ── Mission · one real action ───────────────────────────────────────────────

type Picker = typeof import('expo-image-picker');
type Files = typeof import('expo-file-system/legacy');

const forget = (uri: string | null) => {
  if (!uri || Platform.OS === 'web') return;
  try {
    const fs: Files = require('expo-file-system/legacy');
    void fs.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  } catch {
    // Nothing to delete without the module.
  }
};

export function MissionTask({ q, result, onChoose }: Props<'mission'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [photo, setPhoto] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const last = useRef<string | null>(null);

  useEffect(() => () => forget(last.current), []);

  const keep = (uri: string | null) => {
    forget(last.current);
    last.current = uri;
    setPhoto(uri);
  };

  const camera = async () => {
    try {
      const picker: Picker = require('expo-image-picker');
      const perm = await picker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setDenied(true);
        return;
      }
      const shot = await picker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.4, exif: false, base64: false, allowsEditing: false });
      if (!shot.canceled && shot.assets?.[0]?.uri) keep(shot.assets[0].uri);
    } catch {
      setDenied(true);
    }
  };

  const finish = (choice: 'done' | 'done_no_photo') => {
    keep(null);
    onChoose(choice);
  };

  return (
    <View style={styles.block}>
      <View style={[styles.missionCard, { borderColor: TURQUOISE_BORDER }]} testID="academy-mission-card">
        {photo ? (
          <Image source={{ uri: photo }} style={styles.missionPhoto} contentFit="cover" accessibilityLabel={t('academy.task.mission.preview')} testID="academy-mission-photo" />
        ) : (
          <>
            <View style={[styles.missionIcon, { backgroundColor: colors.deepTurquoise, shadowColor: colors.glowTurquoise }]}>
              <Ionicons name="camera-outline" size={26} color={colors.luxuryBlack} />
            </View>
            <Text style={[styles.missionTitle, { color: colors.text }]}>{t('academy.task.mission.photo_title')}</Text>
            <Text style={[styles.missionNote, { color: colors.textTertiary }]}>{t(denied ? 'academy.task.mission.no_camera' : 'academy.task.mission.photo_note')}</Text>
          </>
        )}
      </View>
      {result ? null : (
        <View style={styles.missionButtons}>
          {photo ? (
            <>
              <Button title={t('academy.task.mission.done')} onPress={() => finish('done')} />
              <Button title={t('academy.task.mission.retake')} variant="ghost" onPress={camera} style={[styles.outline, { borderColor: colors.cardBorder }]} textStyle={{ color: colors.text }} />
            </>
          ) : (
            <>
              {denied ? null : <Button title={t('academy.task.mission.open_camera')} onPress={camera} />}
              <Button title={t('academy.task.mission.done_without')} variant="ghost" onPress={() => finish('done_no_photo')} style={[styles.outline, { borderColor: colors.cardBorder }]} textStyle={{ color: colors.text }} />
            </>
          )}
        </View>
      )}
    </View>
  );
}

// ── Watch · a short clip, then one question ─────────────────────────────────

type ExpoVideo = typeof import('expo-video');
export const loadVideo = (): ExpoVideo | null => {
  try {
    const mod: ExpoVideo = require('expo-video');
    return typeof mod?.useVideoPlayer === 'function' && mod.VideoView ? mod : null;
  } catch {
    return null;
  }
};

export function Clip({ video, uri }: { video: ExpoVideo; uri: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isFocused = useIsFocused();
  const [playing, setPlaying] = useState(false);
  const player = video.useVideoPlayer({ uri, useCaching: true }, (p) => {
    p.loop = false;
    p.muted = false;
    p.showNowPlayingNotification = false;
    p.staysActiveInBackground = false;
  });
  useEffect(() => {
    const sub = player.addListener('playingChange', (e: { isPlaying: boolean }) => setPlaying(e.isPlaying));
    return () => sub.remove();
  }, [player]);
  useEffect(() => {
    if (!isFocused) player.pause();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') player.pause();
    });
    return () => sub.remove();
  }, [isFocused, player]);
  const toggle = () => {
    if (player.playing) player.pause();
    else {
      if (player.duration > 0 && player.currentTime >= player.duration - 0.05) player.currentTime = 0;
      player.play();
    }
  };
  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={toggle} accessibilityRole="button" accessibilityLabel={t(playing ? 'academy.task.watch.pause' : 'academy.task.watch.play')} testID="academy-watch-toggle">
      <video.VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} accessible={false} />
      {playing ? null : (
        <View style={styles.playWrap} pointerEvents="none">
          <View style={[styles.play, { borderColor: 'rgba(255, 255, 255, 0.6)' }]}>
            <Ionicons name="play" size={26} color={colors.text} />
          </View>
        </View>
      )}
    </Pressable>
  );
}

export function WatchTask({ q, result, setDraft }: Omit<DraftProps<'watch'>, 'onChoose'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setDraft(chosen), [chosen, setDraft]);
  const media = taskVideoMedia(q.video);
  const video = loadVideo();
  return (
    <View style={styles.block}>
      <View style={[styles.watchFrame, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-watch-frame">
        {media && video ? (
          <Clip video={video} uri={media.video} />
        ) : (
          <View style={styles.playWrap}>
            <Text style={[styles.missionNote, { color: colors.textTertiary }]}>{t('academy.task.watch.offline')}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.watchQuestion, { color: colors.text }]} accessibilityRole="header">
        {t(q.question_key)}
      </Text>
      <View style={styles.options}>
        {q.options.map((o) => (
          <OptionRow
            key={o.id}
            label={t(o.label_key)}
            state={result ? stateOf(o.id, q.answer, result) : chosen === o.id ? 'right' : 'idle'}
            disabled={Boolean(result)}
            onPress={() => setChosen(o.id)}
            testID={`academy-watch-${o.id}`}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: spacing.lg },
  center: { alignItems: 'center' },
  dim: { opacity: 0.5 },
  outline: { borderWidth: 1 },
  options: { gap: spacing.md, marginTop: spacing.md },
  photoRow: { flexDirection: 'row', gap: spacing.md },
  photoTile: { flex: 1, aspectRatio: 1, borderRadius: borderRadius.large, borderWidth: 2, overflow: 'hidden' },
  spotFrame: { width: '100%', aspectRatio: 1, borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden' },
  spotArea: { position: 'absolute' },
  spotRing: { position: 'absolute', borderWidth: 3, borderRadius: borderRadius.round, shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  matchGrid: { gap: spacing.md },
  matchRow: { flexDirection: 'row', gap: spacing.md },
  matchCell: { flex: 1, minHeight: 56, borderWidth: 1, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  matchText: { ...textStyles.bodyLarge, textAlign: 'center' },
  cover: { width: PLATE_SIZE + 60, height: PLATE_SIZE + 60, borderRadius: borderRadius.large, borderWidth: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.lg },
  chip: { borderRadius: borderRadius.round, paddingHorizontal: spacing.base, paddingVertical: spacing.sm },
  chipText: { ...textStyles.body, fontWeight: '600' },
  missionCard: { minHeight: 260, borderWidth: 1, borderStyle: 'dashed', borderRadius: borderRadius.large, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, overflow: 'hidden' },
  missionPhoto: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  missionIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 0 } },
  missionTitle: { ...textStyles.bodyLarge, fontWeight: '700', marginTop: spacing.lg, textAlign: 'center' },
  missionNote: { ...textStyles.body, marginTop: spacing.sm, textAlign: 'center' },
  missionButtons: { gap: spacing.md, marginTop: spacing.lg },
  watchFrame: { width: '100%', aspectRatio: 16 / 10, borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden' },
  playWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  play: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  watchQuestion: { ...textStyles.h2, fontWeight: '700', marginTop: spacing.lg },
});
