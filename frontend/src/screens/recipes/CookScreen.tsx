/**
 * Cooking, step by step (17 Nov 2026, polish mockup D2), for every recipe.
 *
 * One step fills the screen: the progress segments, the step's photo (from
 * `recipe_step_photos` once it has one, the recipe's photo until then), the
 * step in large type and, when the step names a time, a timer that runs here.
 * The screen stays awake while you cook; the timer ends with a soft haptic.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { LineIcon } from '@/components/lux/LineIcon';
import { LUX } from '@/components/lux/tokens';
import { useLux } from '@/components/lux/kit';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { clock, stepSeconds } from '@/recipes/stepTimer';
import { fetchStepPhotos } from '@/recipes/stepPhotos';
import { getTimerSound, playTimerChime, releaseTimerChime, setTimerSound } from '@/recipes/timerChime';

const HOLO_CHEF = require('@/assets/holo/holo_chef.png');
const HOLO_PROUD = require('@/assets/holo/poses/holo_proud.png');

export interface CookParams {
  title: string;
  steps: string[];
  /** The recipe's own photo: a URL or a bundled image. */
  cover?: string | number | null;
  recipeId?: string | null;
  /** 'christmas' or 'collection:<key>': finishing pays collection XP (24 Nov 2026). */
  collection?: string | null;
  /** One photo per step, when the caller has them (the Chef's Table parts). */
  photos?: (string | number | null)[];
}

function GlassRound({ icon, onPress, label, testID }: { icon: 'close' | 'back' | 'bell' | 'bellOff'; onPress: () => void; label: string; testID?: string }) {
  const p = useLux();
  return (
    <Pressable onPress={onPress} style={[styles.round, !p.dark && { borderColor: p.ring, backgroundColor: p.glass }]} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} testID={testID}>
      <LineIcon name={icon} size={18} color={p.ink} />
    </Pressable>
  );
}

export const CookScreen: React.FC = () => {
  useKeepAwake();
  const { t } = useTranslation();
  const p = useLux();
  // 19 Nov 2026 (Mariia): light theme as lux as dark. Dark keeps the stylesheet's
  // values untouched; light swaps only the colours, from the kit's ivory palette.
  const lt = p.dark
    ? null
    : {
        eyebrow: { color: p.tealSoft },
        ink: { color: p.ink },
        muted: { color: p.muted },
        segment: { backgroundColor: p.ring },
        segmentOn: { backgroundColor: p.teal },
        photo: { backgroundColor: p.line },
        timer: { borderColor: p.cardBorder, backgroundColor: p.card },
        back: { borderColor: p.glassBorder, backgroundColor: p.glass },
      };
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const params = (useRoute<any>().params ?? {}) as CookParams;
  const steps = useMemo(
    () =>
      (params.steps ?? [])
        .map((s) =>
          String(s)
            .replace(/^\d+[.)\-:]\s*/, '')
            .trim(),
        )
        .filter(Boolean),
    [params.steps],
  );
  const [i, setI] = useState(0);
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const total = Math.max(steps.length, 1);
  const step = steps[i] ?? '';
  const seconds = useMemo(() => stepSeconds(step), [step]);
  const [left, setLeft] = useState<number | null>(seconds);
  const [running, setRunning] = useState(false);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  // 4 Dec 2026 (Mariia): the timer ends with a soft chime too; the bell mutes it.
  const [sound, setSound] = useState(true);
  useEffect(() => {
    let live = true;
    void getTimerSound().then((v) => live && setSound(v));
    return () => {
      live = false;
      releaseTimerChime();
    };
  }, []);
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    void setTimerSound(next);
  };

  useEffect(() => {
    if (!params.recipeId) return;
    let live = true;
    void fetchStepPhotos(params.recipeId).then((p) => live && setPhotos(p));
    return () => {
      live = false;
    };
  }, [params.recipeId]);

  // A new step: its own timer, stopped.
  useEffect(() => {
    setLeft(seconds);
    setRunning(false);
  }, [seconds, i]);

  useEffect(() => {
    if (!running) {
      if (tick.current) clearInterval(tick.current);
      tick.current = null;
      return;
    }
    tick.current = setInterval(() => {
      setLeft((v) => {
        if (v == null) return v;
        if (v <= 1) {
          setRunning(false);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          void playTimerChime();
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => {
      if (tick.current) clearInterval(tick.current);
    };
  }, [running]);

  // 18 Nov 2026 (Mariia): a step shows its own photo. Until a step has one, only
  // the first step carries the recipe's cover; later steps stay text-only rather
  // than repeat the finished dish on every step.
  const photo = photos[i] ?? params.photos?.[i] ?? (i === 0 ? params.cover : null) ?? null;
  const source = typeof photo === 'number' ? photo : photo ? { uri: photo } : null;
  const last = i >= total - 1;
  // 24 Nov 2026 (Mariia): Finish ends on Holo, proud of the cook, not on a silent close.
  const [finished, setFinished] = useState(false);
  // 24 Nov 2026: a collection recipe cooked to the end pays XP once, by its level.
  const [xp, setXp] = useState<{ xp: number; already: boolean } | null>(null);
  const payCollectionXp = () => {
    if (!params.collection || !params.recipeId) return;
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    try {
      const { postCollectionCooked } = require('@/recipes/collections') as typeof import('@/recipes/collections');
      void postCollectionCooked({ recipeId: params.recipeId, date }, `rc-${params.recipeId}-${date}`)
        .then((r) => r.ok && setXp({ xp: r.data.xp, already: r.data.already }))
        .catch(() => undefined);
    } catch {
      /* offline or not signed in: the congratulations still show */
    }
  };
  const next = () => {
    if (!last) {
      setI((v) => Math.min(total - 1, v + 1));
      return;
    }
    void Promise.resolve(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => undefined);
    setFinished(true);
    payCollectionXp();
    // 26 Nov 2026: a dish cooked here also completes the Academy's open cook day.
    try {
      const { completeCookedDish } = require('@/academy/cookedAnywhere') as typeof import('@/academy/cookedAnywhere');
      void completeCookedDish().catch(() => undefined);
    } catch {
      /* the path catches up on its next refresh */
    }
  };

  if (finished) {
    return (
      <ScreenBackground>
        <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
          <GlassRound icon="close" onPress={() => navigation.goBack()} label={t('common.close')} testID="cook-close" />
          <View style={styles.topMid} />
          <View style={styles.roundSpacer} />
        </View>
        <View style={styles.doneBody} testID="cook-congrats">
          <View style={[styles.doneGlow, { backgroundColor: p.dark ? 'rgba(46,196,182,0.14)' : 'rgba(46,196,182,0.18)' }]} />
          <Image source={HOLO_PROUD} style={styles.doneHolo} contentFit="contain" transition={200} accessibilityIgnoresInvertColors />
          <Text style={[styles.eyebrow, lt?.eyebrow, styles.doneEyebrow]}>{t('cook.congrats.eyebrow').toUpperCase()}</Text>
          <Text style={[styles.doneTitle, lt?.ink]} accessibilityRole="header">
            {t('cook.congrats.title')}
          </Text>
          <Text style={[styles.doneLine, lt?.muted]}>{t('cook.congrats.line', { dish: params.title })}</Text>
          {xp && xp.xp > 0 ? (
            <View style={[styles.xpPill, { borderColor: p.dark ? 'rgba(217,192,138,0.5)' : 'rgba(46,196,182,0.45)' }]} testID="cook-xp">
              <Text style={[styles.xpText, { color: p.dark ? '#EBD9B0' : '#1F9E93' }]}>{xp.already ? t('cook.congrats.xp_already', { xp: xp.xp }) : t('cook.congrats.xp', { xp: xp.xp })}</Text>
            </View>
          ) : null}
        </View>
        <View style={[styles.actions, { paddingBottom: insets.bottom + 24 }]}>
          <Pressable onPress={() => navigation.goBack()} style={styles.next} accessibilityRole="button" testID="cook-congrats-close">
            <Text style={styles.nextText}>{t('cook.congrats.close')}</Text>
          </Pressable>
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <GlassRound icon="close" onPress={() => navigation.goBack()} label={t('common.close')} testID="cook-close" />
        <View style={styles.topMid}>
          <Text style={[styles.eyebrow, lt?.eyebrow]}>{t('cook.step_of', { n: i + 1, total }).toUpperCase()}</Text>
          <Text style={[styles.title, lt?.ink]} numberOfLines={1}>
            {params.title}
          </Text>
        </View>
        {left != null ? (
          <GlassRound icon={sound ? 'bell' : 'bellOff'} onPress={toggleSound} label={t(sound ? 'cook.sound_off' : 'cook.sound_on')} testID="cook-sound" />
        ) : (
          <View style={styles.roundSpacer} />
        )}
      </View>
      <View style={styles.segments} accessibilityRole="progressbar" accessibilityValue={{ now: i + 1, min: 1, max: total }}>
        {Array.from({ length: total }, (_, k) => (
          <View key={k} style={[styles.segment, lt?.segment, k <= i && styles.segmentOn, k <= i && lt?.segmentOn]} />
        ))}
      </View>

      <View style={styles.body}>
        {source ? (
          <Image source={source} style={[styles.photo, lt?.photo]} contentFit="cover" transition={200} accessibilityIgnoresInvertColors testID="cook-photo" />
        ) : (
          // 23 Nov 2026 (Mariia): a step still waiting for its photo shows Holo the chef beside it, never an empty gap.
          <View style={styles.chefWrap} accessible={false} testID="cook-chef">
            <Image source={HOLO_CHEF} style={styles.chef} contentFit="contain" transition={200} accessibilityIgnoresInvertColors />
          </View>
        )}
        <Text style={[styles.step, lt?.ink]} testID="cook-step">
          {step}
        </Text>
        {left != null ? (
          <Pressable
            onPress={() => (left === 0 ? setLeft(seconds) : setRunning((r) => !r))}
            style={[styles.timer, lt?.timer]}
            accessibilityRole="button"
            accessibilityLabel={t(running ? 'cook.pause' : 'cook.start_timer')}
            testID="cook-timer"
          >
            <View style={styles.timerIcon}>
              <LineIcon name="timer" size={20} color={p.dark ? LUX.tealSoft : p.tealSoft} />
            </View>
            <View style={styles.timerText}>
              <Text style={[styles.timerClock, lt?.ink]}>{clock(left)}</Text>
              <Text style={[styles.timerLine, lt?.muted]}>{left === 0 ? t('cook.done') : running ? t('cook.running') : t('cook.tap_to_start')}</Text>
            </View>
            <View style={styles.timerBtn}>
              <LineIcon name={left === 0 ? 'restore' : running ? 'pause' : 'play'} size={18} strokeWidth={2} color={p.ink} />
            </View>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.actions, { paddingBottom: insets.bottom + 24 }]}>
        <Pressable onPress={() => setI((v) => Math.max(0, v - 1))} disabled={i === 0} style={[styles.back, lt?.back, i === 0 && styles.disabled]} accessibilityRole="button" testID="cook-back">
          <Text style={[styles.backText, lt?.ink]}>{t('cook.back')}</Text>
        </Pressable>
        <Pressable onPress={next} style={styles.next} accessibilityRole="button" testID="cook-next">
          <Text style={styles.nextText}>{last ? t('cook.finish') : t('cook.next')}</Text>
        </Pressable>
      </View>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  topMid: { flex: 1, alignItems: 'center', paddingHorizontal: 10 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', color: LUX.tealSoft },
  title: { fontSize: 17, fontWeight: '600', color: LUX.ink, marginTop: 3 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: LUX.ring, backgroundColor: 'rgba(255,255,255,0.03)', alignItems: 'center', justifyContent: 'center' },
  roundSpacer: { width: 44 },
  segments: { flexDirection: 'row', gap: 4, paddingHorizontal: 16, marginTop: 14 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#2A2C2B' },
  segmentOn: { backgroundColor: LUX.teal },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  photo: { width: '100%', aspectRatio: 358 / 230, borderRadius: 24, backgroundColor: '#121616' },
  chefWrap: { width: '100%', height: 150, alignItems: 'center', justifyContent: 'flex-end' },
  chef: { width: 132, height: 132 },
  step: { fontSize: 24, lineHeight: 32, fontWeight: '600', letterSpacing: -0.3, color: LUX.ink, marginTop: 22, paddingHorizontal: 8 },
  timer: { marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 24, borderWidth: 1, borderColor: LUX.cardBorder, backgroundColor: LUX.card, padding: 16 },
  timerIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(46,196,182,0.10)', alignItems: 'center', justifyContent: 'center' },
  timerText: { flex: 1 },
  timerClock: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5, color: LUX.ink, fontVariant: ['tabular-nums'] },
  timerLine: { fontSize: 12, color: LUX.muted },
  timerBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(46,196,182,0.5)', backgroundColor: 'rgba(46,196,182,0.14)', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  doneBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  doneGlow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: '18%' },
  doneHolo: { width: 190, height: 190 },
  doneEyebrow: { marginTop: 22 },
  doneTitle: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5, color: LUX.ink, textAlign: 'center', marginTop: 8 },
  doneLine: { fontSize: 16, lineHeight: 23, color: LUX.muted, textAlign: 'center', marginTop: 12, maxWidth: 320 },
  back: { width: 110, height: 52, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 16, fontWeight: '500', color: LUX.ink },
  disabled: { opacity: 0.4 },
  next: { flex: 1, height: 52, borderRadius: 999, backgroundColor: LUX.teal, alignItems: 'center', justifyContent: 'center' },
  nextText: { fontSize: 16, fontWeight: '600', color: LUX.tealInk },
  xpPill: { alignSelf: 'center', marginTop: 18, height: 36, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  xpText: { fontSize: 14, fontWeight: '600' },
});
