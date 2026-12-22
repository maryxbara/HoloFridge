/**
 * Photo meal result v2 (S16, Part C4 — reference `photo-meal-result.jpg`):
 * the photo with "Estimate" and "Retake" chips, the summary card (kcal, title,
 * serving ▾ · slot ▾ · N items, "Today after this" bar, macros, optional Holo
 * grade), the
 * recognised items with a grams picker and a "check" badge on low-confidence
 * rows, the fridge toggle (S6a preview), then "Log meal · N kcal",
 * "Edit manually" and "Save as meal".
 *
 * Every kcal / macro is a server value or a sum of them scaled by the grams
 * the user picked (the S6b rule); nothing is computed from food data here.
 * The word "estimate" stays on screen (EU AI Act Art. 50).
 */

import React, { useMemo, useRef, useState } from 'react';
import { Image, PanResponder, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View, type AccessibilityActionEvent, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { PORTIONS, SLOTS, parseGrams, portionLabel } from '@/kcal/helpers';
import { macroShare, previewMacros, previewTitle, todayAfter } from '@/kcal/journal';
import type { PhotoPreview, PreviewItem } from '@/kcal/photoApi';
import { gramsForKcal, leastCertainItem, previewEstimate } from '@/kcal/photoEstimate';
import type { MealSlot, Portion } from '@/kcal/types';
import { HoloGradeScale, MealMacros, useMealGrade } from './MealNutrition';
import { ingredientList } from '@/utils/ingredientList';

export interface PhotoMealResultProps {
  preview: PhotoPreview;
  photoUri: string;
  slot: MealSlot;
  onSlot: (s: MealSlot) => void;
  portion: Portion;
  onPortion: (p: Portion) => void;
  grams: Record<number, number>;
  onGrams: (idx: number, g: number) => void;
  picks: Record<number, { name: string; kcal_100g: number | null }>;
  removed: Record<number, boolean>;
  onToggleRemoved: (idx: number) => void;
  onPick: (idx: number) => void;
  /** kcal totals already scaled by chips (from `previewTotals`). */
  totals: { kcal: number; low: number | null; high: number | null } | null;
  todayKcal: number;
  target: number | null;
  fridgeToggle: { visible: boolean; on: boolean; onChange: (v: boolean) => void; names: string[] };
  unmatchedLeft: boolean;
  anyLeft: boolean;
  saving: boolean;
  onLog: () => void;
  onRetake: () => void;
  /** `null` hides "Save as meal" (table not available yet). */
  onSaveAsMeal: ((name: string) => Promise<boolean>) | null;
}

export const PhotoMealResult: React.FC<PhotoMealResultProps> = (p) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const chipOff = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [custom, setCustom] = useState<Record<number, string>>({});
  const [naming, setNaming] = useState(false);
  /** "Edit manually": every row turns yellow with a pencil so any product can be replaced in place. */
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [showLeast, setShowLeast] = useState(false);
  /** Rows the kcal line (drag or typed kcal) set; a row the user sets by hand drops out. */
  const [slid, setSlid] = useState<Record<number, boolean>>({});
  const [kcalText, setKcalText] = useState('');
  const [kcalFocus, setKcalFocus] = useState(false);
  const [dragging, setDragging] = useState(false);
  const track = useRef({ width: 0, pageX: 0, last: -1 });
  const glass = (a: number) => (isLight ? `rgba(0, 0, 0, ${a})` : `rgba(255, 255, 255, ${a})`);

  const live = p.preview.items.filter((i) => !p.removed[i.idx]);
  const kcal = Math.round((p.totals?.kcal ?? 0) * p.portion);
  const macros = useMemo(() => previewMacros(p.preview.items, p.grams, p.removed, p.portion), [p.preview.items, p.grams, p.removed, p.portion]);
  const liveGrams = live.reduce((sum, i) => sum + (p.grams[i.idx] ?? i.grams), 0) * p.portion;
  const grade = useMealGrade({ kcal, ...macros, grams: liveGrams });
  const after = todayAfter(p.todayKcal, kcal);
  const afterShare = macroShare(after, p.target);
  const title = previewTitle(live);
  const kcalPer100 = useMemo(() => Object.fromEntries(Object.entries(p.picks).map(([idx, pick]) => [idx, pick.kcal_100g])), [p.picks]);
  const estimate = useMemo(
    () => previewEstimate(p.preview, p.grams, { removed: p.removed, kcalPer100, portion: p.portion, slid }),
    [p.preview, p.grams, p.removed, kcalPer100, p.portion, slid],
  );
  const unsure = useMemo(() => leastCertainItem(p.preview.items, p.removed), [p.preview.items, p.removed]);
  const at = (v: number) => (estimate?.range ? Math.min(1, Math.max(0, (v - estimate.range.low) / (estimate.range.high - estimate.range.low))) : 0);

  /** "Use recommended" sets every row to its recommended grams; "Back to estimate" to the photo's estimate. */
  const toggleRecommended = () => {
    const back = estimate?.usingRecommended ?? false;
    setCustom({});
    setSlid({});
    setKcalText('');
    for (const i of live) p.onGrams(i.idx, back ? i.grams : i.grams_recommended ?? i.grams);
  };

  /** A kcal figure picked on the line or typed: the rows' grams follow, so macros, grade and the log total follow too. */
  const applyKcal = (target: number) => {
    const next = gramsForKcal(p.preview, p.grams, target, { removed: p.removed, kcalPer100, portion: p.portion, slid });
    if (!next) return;
    const idxs = Object.keys(next).map(Number);
    setSlid((s) => ({ ...s, ...Object.fromEntries(idxs.map((i) => [i, true])) }));
    setCustom((c) => ({ ...c, ...Object.fromEntries(idxs.map((i) => [i, ''])) }));
    for (const i of idxs) p.onGrams(i, next[i]);
  };
  const applyRef = useRef(applyKcal);
  applyRef.current = applyKcal;
  const rangeRef = useRef(estimate?.range ?? null);
  rangeRef.current = estimate?.range ?? null;

  const slideTo = (pageX: number) => {
    const r = rangeRef.current;
    const { width, pageX: left } = track.current;
    if (!r || width <= 0) return;
    const share = Math.min(1, Math.max(0, (pageX - left) / width));
    const target = Math.round(r.low + share * (r.high - r.low));
    if (target === track.current.last) return;
    track.current.last = target;
    applyRef.current(target);
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e: GestureResponderEvent) => {
        track.current.pageX = e.nativeEvent.pageX - e.nativeEvent.locationX;
        track.current.last = -1;
        setKcalText('');
        setDragging(true);
        slideTo(e.nativeEvent.pageX);
      },
      onPanResponderMove: (_e, g) => slideTo(g.moveX),
      onPanResponderRelease: () => setDragging(false),
      onPanResponderTerminate: () => setDragging(false),
    }),
  ).current;
  const onTrackLayout = (e: LayoutChangeEvent) => {
    track.current.width = e.nativeEvent.layout.width;
  };
  const kcalStep = estimate?.range ? Math.max(1, Math.round((estimate.range.high - estimate.range.low) / 20)) : 1;
  const onTrackA11y = (e: AccessibilityActionEvent) => {
    if (!estimate?.range) return;
    const dir = e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0;
    if (dir) applyKcal(Math.min(estimate.range.high, Math.max(estimate.range.low, kcal + dir * kcalStep)));
  };
  const onKcalText = (txt: string) => {
    setKcalText(txt);
    const n = Math.round(Number(txt.replace(',', '.').trim()));
    if (Number.isFinite(n) && n > 0 && n <= 10000) applyKcal(n);
  };
  const byHand = (idx: number) => {
    setSlid((s) => ({ ...s, [idx]: false }));
    setKcalText('');
  };

  const cyclePortion = () => p.onPortion(PORTIONS[(PORTIONS.indexOf(p.portion) + 1) % PORTIONS.length]);
  const cycleSlot = () => p.onSlot(SLOTS[(SLOTS.indexOf(p.slot) + 1) % SLOTS.length]);

  const saveAs = async () => {
    if (!p.onSaveAsMeal) return;
    if (!naming) {
      setName(title);
      setNaming(true);
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) return;
    setSavingName(true);
    const ok = await p.onSaveAsMeal(trimmed);
    setSavingName(false);
    if (ok) setNaming(false);
  };

  return (
    <View testID="photo-result">
      {/* A meal typed out in chat arrives with no picture: nothing to show, nothing to retake. */}
      {p.photoUri ? (
        <View style={styles.hero}>
          <Image source={{ uri: p.photoUri }} style={styles.heroImage} accessibilityIgnoresInvertColors />
          <View style={[styles.heroChip, styles.heroChipLeft]}>
            <Text style={styles.heroChipText}>{t('kcal.estimate')}</Text>
          </View>
          <TouchableOpacity onPress={p.onRetake} disabled={p.saving} style={[styles.heroChip, styles.heroChipRight]} accessibilityRole="button" testID="photo-retake">
            <Text style={styles.heroChipText}>{t('photo.retake')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Card style={styles.summary}>
        <View style={styles.kcalRow} testID="photo-summary">
          <Text style={[styles.kcal, { color: colors.text }]}>
            {p.totals && p.totals.low != null && p.totals.high != null ? <Text style={[styles.kcalTilde, { color: colors.textTertiary }]}>~</Text> : null}
            {kcal}
            <Text style={[styles.kcalUnit, { color: colors.text }]}>{` ${t('profile.insights.kcalUnit', { defaultValue: 'kcal' })}`}</Text>
          </Text>
          <Text style={[styles.title, { color: colors.textTertiary }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {estimate ? (
          <View style={styles.estimateBlock} testID="photo-estimate">
            {estimate.range ? (
              <>
                <View style={styles.likelyRow}>
                  <Text style={[styles.likely, styles.likelyText, { color: colors.textTertiary }]} numberOfLines={1} testID="photo-range">
                    {`${t('photo.likely_label').toUpperCase()}  `}
                    <Text style={[styles.likelyRange, { color: colors.textSecondary }]}>{`${estimate.range.low}–${estimate.range.high}`}</Text>
                  </Text>
                  <View style={[styles.kcalField, { backgroundColor: glass(0.06), borderColor: kcalFocus ? colors.deepTurquoise : glass(0.1) }]}>
                    <TextInput
                      value={kcalText}
                      onChangeText={onKcalText}
                      onFocus={() => setKcalFocus(true)}
                      onBlur={() => setKcalFocus(false)}
                      editable={!p.saving}
                      keyboardType="numeric"
                      placeholder={t('photo.custom_kcal_placeholder')}
                      placeholderTextColor={colors.textTertiary}
                      selectionColor={colors.deepTurquoise}
                      style={[styles.kcalFieldInput, { color: colors.text }]}
                      maxLength={5}
                      accessibilityLabel={t('photo.custom_kcal')}
                      testID="photo-kcal-input"
                    />
                    <Text style={[styles.kcalFieldUnit, { color: colors.textTertiary }]}>{t('profile.insights.kcalUnit', { defaultValue: 'kcal' })}</Text>
                  </View>
                </View>
                <View
                  style={styles.slider}
                  onLayout={onTrackLayout}
                  {...(p.saving ? {} : pan.panHandlers)}
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel={t('photo.range_a11y', { low: estimate.range.low, high: estimate.range.high, estimate: kcal, recommended: estimate.recommended })}
                  accessibilityHint={t('photo.range_hint')}
                  accessibilityValue={{ min: estimate.range.low, max: estimate.range.high, now: kcal }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={onTrackA11y}
                  testID="photo-range-track"
                >
                  <View pointerEvents="none" style={[styles.rail, { backgroundColor: glass(0.09) }]} />
                  <View pointerEvents="none" style={[styles.railFill, { width: `${at(kcal) * 100}%`, backgroundColor: glass(0.4) }]} />
                  <View pointerEvents="none" style={styles.ticks}>
                    {Array.from({ length: 11 }, (_, n) => (
                      <View key={n} style={[styles.tickMark, { backgroundColor: glass(0.14) }]} />
                    ))}
                  </View>
                  <View pointerEvents="none" style={[styles.recRing, { left: `${at(estimate.recommended) * 100}%`, borderColor: colors.deepTurquoise, backgroundColor: isLight ? '#FFFFFF' : '#121212' }]} />
                  <View pointerEvents="none" style={[styles.thumb, { left: `${at(kcal) * 100}%`, backgroundColor: isLight ? colors.text : '#FFFFFF' }]} />
                  {dragging || (kcalFocus && kcalText) ? (
                    <View pointerEvents="none" style={[styles.bubble, { left: `${at(kcal) * 100}%`, backgroundColor: isLight ? colors.text : '#FFFFFF' }]} testID="photo-range-bubble">
                      <Text style={[styles.bubbleText, { color: isLight ? '#FFFFFF' : '#0A0A0A' }]}>{kcal}</Text>
                      <View style={[styles.bubbleTip, { borderTopColor: isLight ? colors.text : '#FFFFFF' }]} />
                    </View>
                  ) : null}
                </View>
                <View style={styles.rangeEnds}>
                  <Text style={[styles.rangeEnd, { color: colors.textTertiary }]}>{estimate.range.low}</Text>
                  <Text style={[styles.rangeEnd, { color: colors.textTertiary }]}>{estimate.range.high}</Text>
                </View>
              </>
            ) : null}
            {estimate.range && (estimate.canRecommend || unsure) ? <View style={[styles.panelDivider, { backgroundColor: glass(0.06) }]} /> : null}
            {estimate.canRecommend || unsure ? (
              <View style={styles.recHead}>
                <Text style={[styles.recLabel, styles.recText, { color: colors.textTertiary }]} numberOfLines={1}>
                  {t(estimate.canRecommend ? 'photo.recommended_short' : 'photo.least_certain_title')}
                </Text>
                {/* The amount is the action: tap to log the recommended figure, tap again for the photo's estimate. */}
                {estimate.canRecommend ? (
                  <TouchableOpacity
                    onPress={toggleRecommended}
                    disabled={p.saving}
                    style={[
                      styles.recPill,
                      estimate.usingRecommended
                        ? { borderColor: colors.deepTurquoise, backgroundColor: 'rgba(50, 192, 181, 0.08)' }
                        : { borderColor: glass(0.1), backgroundColor: glass(0.08) },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('holoChatV2.photo.kcal', { count: estimate.recommended })}, ${t(estimate.usingRecommended ? 'photo.back_to_estimate' : 'photo.use_recommended')}`}
                    accessibilityState={{ selected: estimate.usingRecommended }}
                    testID="photo-use-recommended"
                  >
                    <Text style={[styles.recPillText, { color: estimate.usingRecommended ? colors.deepTurquoise : colors.text }]} numberOfLines={1} testID="photo-recommended">
                      {t('holoChatV2.photo.kcal', { count: estimate.recommended })}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {unsure ? (
                  <TouchableOpacity
                    onPress={() => setShowLeast((v) => !v)}
                    style={styles.leastToggle}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showLeast }}
                    testID="photo-least-toggle"
                  >
                    <Text style={[styles.recLabel, { color: colors.textTertiary }]}>{showLeast ? t('kcal.grade_hide') : t('kcal.grade_show')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            {unsure && showLeast ? (
              <Text style={[styles.least, { color: colors.textTertiary }]} testID="photo-least-certain">
                {`${t('photo.least_certain')} `}
                <Text style={[styles.leastName, { color: colors.warning }]}>{p.picks[unsure.idx]?.name ?? unsure.name}</Text>
                {` · ${t('photo.grams_range', { low: unsure.grams_min, high: unsure.grams_max })}`}
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.chipRow}>
          <TouchableOpacity onPress={cyclePortion} style={[styles.chip, { backgroundColor: chipOff }]} accessibilityRole="button" testID="photo-portion">
            <Text style={[styles.chipText, { color: colors.text }]}>{t('photo.serving', { label: portionLabel(p.portion) })} ▾</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={cycleSlot} style={[styles.chip, { backgroundColor: chipOff }]} accessibilityRole="button" testID="photo-slot">
            <Text style={[styles.chipText, { color: colors.text }]}>{t(`kcal.slot.${p.slot}`)} ▾</Text>
          </TouchableOpacity>
          <View style={[styles.chip, styles.chipOutline, { borderColor: colors.deepTurquoise }]}>
            <Text style={[styles.chipText, { color: colors.deepTurquoise }]}>{t('photo.items', { count: live.length })}</Text>
          </View>
        </View>

        <View style={styles.afterRow}>
          <Text style={[styles.afterLabel, { color: colors.textSecondary }]}>{t('photo.today_after')}</Text>
          <Text style={[styles.afterValue, { color: colors.textSecondary }]} testID="photo-today-after">
            {p.target != null ? `${after} / ${p.target}` : `${after} kcal`}
          </Text>
        </View>
        <View style={[styles.afterTrack, { backgroundColor: colors.cardBorder }]}>
          <View style={[styles.afterFill, { width: `${Math.round((afterShare ?? 0) * 100)}%`, backgroundColor: p.target != null && after > p.target ? colors.critical : colors.deepTurquoise }]} />
        </View>

        <MealMacros protein_g={macros.protein_g} carbs_g={macros.carbs_g} fat_g={macros.fat_g} style={{ marginTop: spacing.base }} />
        <HoloGradeScale grade={grade} input={{ kcal, ...macros, grams: liveGrams }} />
      </Card>

      <Text style={[styles.sectionTitle, { color: colors.textTertiary }]}>{t('photo.recognised').toUpperCase()}</Text>
      <Card style={styles.listCard} padding={0}>
        {p.preview.items.map((item, index) => (
          <ResultRow
            key={item.idx}
            item={item}
            last={index === p.preview.items.length - 1}
            grams={p.grams[item.idx] ?? item.grams}
            pick={p.picks[item.idx]}
            removed={!!p.removed[item.idx]}
            editing={editing}
            open={openRow === item.idx}
            custom={custom[item.idx] ?? ''}
            chipOff={chipOff}
            onToggleOpen={() => setOpenRow((cur) => (cur === item.idx ? null : item.idx))}
            onGrams={(g) => {
              setCustom((c) => ({ ...c, [item.idx]: '' }));
              byHand(item.idx);
              p.onGrams(item.idx, g);
            }}
            onCustom={(txt) => {
              setCustom((c) => ({ ...c, [item.idx]: txt }));
              byHand(item.idx);
              const g = parseGrams(txt);
              if (g) p.onGrams(item.idx, g);
            }}
            onPick={() => p.onPick(item.idx)}
            onToggleRemoved={() => p.onToggleRemoved(item.idx)}
          />
        ))}
      </Card>

      {p.fridgeToggle.visible ? (
        <Card style={styles.fridgeCard}>
          <View style={styles.fridgeText} testID="photo-fridge-toggle">
            <Text style={[styles.fridgeTitle, { color: colors.text }]}>{t('photo.fridge_toggle')}</Text>
            <Text style={[styles.fridgeSub, { color: colors.textTertiary }]} numberOfLines={1}>
              {ingredientList(p.fridgeToggle.names, { separator: ' · ' })}
            </Text>
          </View>
          <Switch value={p.fridgeToggle.on} onValueChange={p.fridgeToggle.onChange} trackColor={{ true: colors.deepTurquoise }} accessibilityLabel={t('photo.fridge_toggle')} />
        </Card>
      ) : null}

      {p.unmatchedLeft ? <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('photo.unmatched_left_out')}</Text> : null}

      <View testID="photo-log">
        <Button title={t('photo.log_with_kcal', { count: kcal })} onPress={p.onLog} loading={p.saving} disabled={p.saving || !p.anyLeft} style={styles.primary} />
      </View>
      <View style={styles.secondaryRow}>
        <View style={styles.secondary} testID="photo-edit-manually">
          <Button title={editing ? t('common.done') : t('photo.edit_manually')} variant="secondary" onPress={() => setEditing((v) => !v)} disabled={p.saving} />
        </View>
        {p.onSaveAsMeal ? (
          <View style={[styles.secondary, styles.secondaryGap]} testID="photo-save-as">
            <Button title={naming ? t('common.save') : t('photo.save_as_meal')} variant="secondary" onPress={() => void saveAs()} loading={savingName} disabled={p.saving || !p.anyLeft || (naming && !name.trim())} />
          </View>
        ) : null}
      </View>
      {naming ? (
        <TextInput value={name} onChangeText={setName} placeholder={t('photo.saved_name')} placeholderTextColor={colors.textTertiary} style={[styles.nameInput, { color: colors.text, backgroundColor: chipOff }]} maxLength={80} autoFocus accessibilityLabel={t('photo.saved_name')} testID="photo-save-name" />
      ) : null}
    </View>
  );
};

const ResultRow: React.FC<{
  item: PreviewItem;
  last: boolean;
  grams: number;
  pick?: { name: string; kcal_100g: number | null };
  removed: boolean;
  editing: boolean;
  open: boolean;
  custom: string;
  chipOff: string;
  onToggleOpen: () => void;
  onGrams: (g: number) => void;
  onCustom: (txt: string) => void;
  onPick: () => void;
  onToggleRemoved: () => void;
}> = ({ item, last, grams, pick, removed, editing, open, custom, chipOff, onToggleOpen, onGrams, onCustom, onPick, onToggleRemoved }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const unmatched = item.db_source === 'unmatched' && !pick;
  // Edit mode: every row gets a pencil (replace) and a trash icon (remove); the text keeps its colour.
  const editable = !removed && (editing || unmatched || item.confidence === 'low');
  const estimate = !!item.estimate && !pick;
  const kcal = pick && pick.kcal_100g != null ? Math.round((pick.kcal_100g * grams) / 100) : item.grams > 0 ? Math.round((item.kcal * grams) / item.grams) : 0;
  const recommended = item.grams_recommended != null && item.grams_recommended !== item.presets[1] ? item.grams_recommended : null;
  const presets: { label: string; grams: number }[] = [
    { label: '−25 %', grams: item.presets[0] },
    { label: t('photo.estimate_chip'), grams: item.presets[1] },
    ...(recommended != null ? [{ label: t('photo.recommended_chip'), grams: recommended }] : []),
    { label: '+25 %', grams: item.presets[2] },
  ];
  const likely = item.grams_min != null && item.grams_max != null && item.grams_max > item.grams_min ? t('photo.likely_grams', { low: item.grams_min, high: item.grams_max }) : null;
  return (
    <View style={[styles.row, !last && styles.rowDivider, removed && styles.rowRemoved]} testID={`photo-row-${item.idx}`}>
      <View style={styles.rowHead}>
        <View style={[styles.dot, { borderColor: item.confidence === 'low' ? colors.warning : colors.deepTurquoise, backgroundColor: item.confidence === 'low' ? 'transparent' : colors.deepTurquoise }]} accessibilityLabel={t(`photo.confidence.${item.confidence}`)} />
        <TouchableOpacity onPress={onToggleRemoved} style={styles.rowText} accessibilityRole="button" accessibilityLabel={removed ? t('common.undo') : t('common.delete')} testID={`photo-remove-${item.idx}`}>
          <View style={styles.nameLine}>
            <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
              {pick?.name ?? item.name}
              {item.confidence === 'low' && !removed ? <Text style={[styles.check, { color: colors.warning }]}>{`  ${t('photo.check')}`}</Text> : null}
            </Text>
            {/* A doubtful row, or any row in edit mode: the pencil opens the food search to replace it (database, barcode or the user's own product). */}
            {editable ? (
              <TouchableOpacity onPress={onPick} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={t('common.edit')} style={styles.editIcon} testID={`photo-edit-${item.idx}`}>
                <Ionicons name="pencil" size={14} color={editing ? colors.warning : colors.textTertiary} />
              </TouchableOpacity>
            ) : null}
            {/* Edit mode: a trash icon removes the product; on a removed row it turns into undo. */}
            {editing ? (
              <TouchableOpacity onPress={onToggleRemoved} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={removed ? t('common.undo') : t('common.delete')} style={styles.editIcon} testID={`photo-trash-${item.idx}`}>
                <Ionicons name={removed ? 'arrow-undo-outline' : 'trash-outline'} size={14} color={colors.warning} />
              </TouchableOpacity>
            ) : null}
          </View>
          {unmatched ? (
            <FitText style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
              {t('photo.unmatched')}
            </FitText>
          ) : estimate && !removed ? (
            <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1} onPress={onPick} accessibilityRole="button" accessibilityHint={t('meal.pick_match')} testID={`photo-estimate-${item.idx}`}>
              {item.db_source === 'ai' ? t('photo.estimate_ai') : t('photo.estimate_as', { food: item.food_name ?? '' })}
            </Text>
          ) : null}
        </TouchableOpacity>
        {!removed && !unmatched ? (
          <TouchableOpacity onPress={onToggleOpen} style={[styles.gramsChip, { backgroundColor: chipOff }]} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`photo-grams-${item.idx}`}>
            <Text style={[styles.gramsText, { color: colors.text }]}>{`${Math.round(grams)} g ▾`}</Text>
          </TouchableOpacity>
        ) : null}
        {!removed && !unmatched ? <Text style={[styles.rowKcal, { color: colors.text }]}>{estimate ? `~${kcal}` : kcal}</Text> : null}
      </View>
      {!removed && !unmatched && open && likely ? (
        <Text style={[styles.rowLikely, { color: colors.textTertiary }]} testID={`photo-likely-${item.idx}`}>
          {likely}
        </Text>
      ) : null}
      {!removed && !unmatched && open ? (
        <View style={styles.presetRow}>
          {presets.map((c) => {
            const on = grams === c.grams && !custom;
            return (
              <TouchableOpacity key={c.label} onPress={() => onGrams(c.grams)} style={[styles.chip, { backgroundColor: on ? colors.deepTurquoise : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{`${c.label} · ${c.grams} g`}</Text>
              </TouchableOpacity>
            );
          })}
          <View style={[styles.customChip, { backgroundColor: custom ? colors.deepTurquoise : chipOff }]}>
            <TextInput value={custom} onChangeText={onCustom} keyboardType="numeric" placeholder={t('food.custom_grams')} placeholderTextColor={colors.textTertiary} style={[styles.customInput, { color: custom ? '#FFFFFF' : colors.text }]} accessibilityLabel={t('food.custom_grams')} />
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  hero: { width: '100%', aspectRatio: 3 / 2, borderRadius: borderRadius.large, overflow: 'hidden', marginBottom: spacing.md },
  heroImage: { ...StyleSheet.absoluteFill },
  heroChip: { position: 'absolute', bottom: spacing.md, backgroundColor: 'rgba(0, 0, 0, 0.55)', borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  heroChipLeft: { left: spacing.md },
  heroChipRight: { right: spacing.md },
  heroChipText: { ...textStyles.caption, color: '#FFFFFF', fontWeight: '600' },
  summary: { borderRadius: borderRadius.extraLarge },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline' },
  kcal: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  kcalTilde: { fontWeight: '500' },
  kcalUnit: { fontSize: 20, fontWeight: '700', letterSpacing: 0 },
  title: { ...textStyles.caption, marginLeft: spacing.sm, flex: 1, textAlign: 'right' },
  estimateBlock: { marginTop: spacing.base },
  likely: { ...textStyles.micro, fontWeight: '600', letterSpacing: 0.9 },
  likelyRange: { ...textStyles.caption, fontWeight: '600', letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
  likelyRow: { flexDirection: 'row', alignItems: 'center' },
  likelyText: { flex: 1, minWidth: 0, marginRight: spacing.sm },
  kcalField: { flexDirection: 'row', alignItems: 'center', height: 32, paddingHorizontal: spacing.md, borderRadius: 10, borderWidth: 1 },
  // lineHeight dropped: inside a TextInput it seats the digits below the field's centre on iOS.
  kcalFieldInput: { fontSize: 15, fontWeight: '600', minWidth: 34, textAlign: 'right', paddingVertical: 0, includeFontPadding: false, marginRight: spacing.xs, fontVariant: ['tabular-nums'] },
  kcalFieldUnit: { fontSize: 12 },
  slider: { height: 40, marginTop: 18 },
  rail: { position: 'absolute', left: 0, right: 0, top: 20, height: 4, borderRadius: borderRadius.round },
  railFill: { position: 'absolute', left: 0, top: 20, height: 4, borderRadius: borderRadius.round },
  ticks: { position: 'absolute', left: 0, right: 0, top: 30, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 1 },
  tickMark: { width: 1, height: 4 },
  recRing: { position: 'absolute', top: 16, width: 12, height: 12, marginLeft: -6, borderRadius: borderRadius.round, borderWidth: 2 },
  thumb: { position: 'absolute', top: 11, width: 22, height: 22, marginLeft: -11, borderRadius: borderRadius.round, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  bubble: { position: 'absolute', top: -16, width: 52, marginLeft: -26, paddingVertical: 3, borderRadius: 8, alignItems: 'center' },
  bubbleText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bubbleTip: { position: 'absolute', bottom: -4, width: 0, height: 0, borderLeftWidth: 4, borderRightWidth: 4, borderTopWidth: 4, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  rangeEnds: { flexDirection: 'row', justifyContent: 'space-between' },
  rangeEnd: { ...textStyles.micro, fontVariant: ['tabular-nums'] },
  panelDivider: { height: 1, marginTop: spacing.md, marginBottom: 10 },
  recHead: { flexDirection: 'row', alignItems: 'center' },
  leastToggle: { marginLeft: spacing.sm },
  recText: { flex: 1, minWidth: 0, marginRight: spacing.sm },
  recLabel: { ...textStyles.caption },
  recPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: borderRadius.round, borderWidth: 1, minHeight: 30, justifyContent: 'center' },
  recPillText: { ...textStyles.caption, fontWeight: '600', fontVariant: ['tabular-nums'] },
  least: { ...textStyles.caption, marginTop: spacing.sm },
  leastName: { ...textStyles.caption, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.round, minHeight: 30, justifyContent: 'center', marginRight: spacing.sm, marginBottom: spacing.xs },
  chipOutline: { borderWidth: 1 },
  chipText: { ...textStyles.caption, fontWeight: '600' },
  afterRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md },
  afterLabel: { ...textStyles.caption },
  afterValue: { ...textStyles.caption },
  afterTrack: { height: 6, borderRadius: borderRadius.round, marginTop: spacing.xs, overflow: 'hidden' },
  afterFill: { height: 6, borderRadius: borderRadius.round },
  sectionTitle: { ...textStyles.micro, letterSpacing: 1, marginTop: spacing.lg, marginBottom: spacing.sm },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  row: { paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  rowRemoved: { opacity: 0.4 },
  rowHead: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: borderRadius.round, borderWidth: 2, marginRight: spacing.md },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center' },
  rowName: { ...textStyles.body, fontWeight: '600', flexShrink: 1 },
  editIcon: { marginLeft: spacing.sm },
  check: { ...textStyles.caption, fontWeight: '600' },
  rowMeta: { ...textStyles.caption, marginTop: 2 },
  gramsChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.small, marginLeft: spacing.sm },
  gramsText: { ...textStyles.caption, fontWeight: '600' },
  rowKcal: { ...textStyles.body, fontWeight: '600', minWidth: 40, textAlign: 'right', marginLeft: spacing.sm },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
  rowLikely: { ...textStyles.caption, marginTop: spacing.md },
  customChip: { paddingHorizontal: spacing.base, borderRadius: borderRadius.round, minHeight: 30, justifyContent: 'center', minWidth: 96, marginBottom: spacing.xs },
  // lineHeight dropped: inside a TextInput it seats the typed grams below the chip's centre on iOS.
  customInput: { ...textStyles.caption, lineHeight: undefined, includeFontPadding: false, textAlignVertical: 'center', fontWeight: '600', paddingVertical: 0 },
  fridgeCard: { borderRadius: borderRadius.extraLarge, marginTop: spacing.base, flexDirection: 'row', alignItems: 'center' },
  fridgeText: { flex: 1, marginRight: spacing.md },
  fridgeTitle: { ...textStyles.body, fontWeight: '600' },
  fridgeSub: { ...textStyles.caption, marginTop: 2 },
  hint: { ...textStyles.caption, marginTop: spacing.sm, textAlign: 'center' },
  primary: { marginTop: spacing.base },
  secondaryRow: { flexDirection: 'row', marginTop: spacing.sm },
  secondary: { flex: 1 },
  secondaryGap: { marginLeft: spacing.sm },
  nameInput: { ...textStyles.body, borderRadius: borderRadius.medium, paddingHorizontal: spacing.base, paddingVertical: spacing.md, marginTop: spacing.sm },
});
