/**
 * A message from the trainer, opened (board-holo-bubbles, board-holo-bubbles-more):
 * a full-height glass sheet with the trainer's ring, name, the glowing
 * "LEGRAM Coach" badge and the time, the message itself, and one main action
 * with Reply and Not now under it.
 *
 *   recipe          hero, title, time / protein / kcal, what the fridge has, Holo's hint
 *   meal_plan       the plan's days, ticked, to add
 *   shopping_items  the items, with what the fridge already has left unticked
 *   note / advice   the trainer's words in large type
 *
 * Nothing is added without a tap. After an action a calm toast confirms it and
 * the card in the thread carries "Added".
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import type { ThreadMessage } from '@/services/trainerApi';
import { markTrainerThreadRead, trainerCardAction } from '@/services/trainerApi';
import { getRecipeLibraryById } from '@/services/recipeLibraryApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { usePlanStore } from '@/plan/usePlanStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { holoToast } from '@/store/useHoloToastStore';
import { LEGRAM_MARK, TrainerOrb } from '../bubble/TrainerOrb';
import { productInFridge } from '../bubble/trainerBubbleRules';
import { cardDayLabel, formatClock, parseBody, weekDayOptions } from './trainerThreadFormat';

const HOLO = require('@/assets/holo/holo.png');

type Meal = 'breakfast' | 'lunch' | 'dinner';
type Action = 'added_to_plan' | 'added_to_list' | 'saved_recipe' | 'dismissed';
type Detail = { day?: string; meal?: Meal; itemName?: string; itemNames?: string[]; days?: string[] };

type Props = {
  visible: boolean;
  message: ThreadMessage | null;
  trainerName: string | null;
  onClose: () => void;
  onActionDone: () => void;
};

/** Next week, Monday first: a plan from the trainer is for the week ahead. */
const nextWeekDays = () => {
  const ref = new Date();
  ref.setDate(ref.getDate() + 7);
  return weekDayOptions(ref);
};

export const TrainerCardPreviewModal: React.FC<Props> = ({ visible, message, trainerName, onClose, onActionDone }) => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const inventory = useInventoryStore((s) => s.items);
  const fridgeNames = useMemo(() => inventory.map((i) => i.name), [inventory]);

  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'preview' | 'mealSlot'>('preview');
  const [pickedDay, setPickedDay] = useState(() => weekDayOptions()[3]?.iso ?? new Date().toISOString().slice(0, 10));
  const [pickedMeal, setPickedMeal] = useState<Meal>('dinner');
  const [ingredients, setIngredients] = useState<string[] | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());

  const body = message ? parseBody(message) : {};
  const cardType = message?.kind === 'text' ? 'text' : message?.cardType ?? 'recipe';
  const name = trainerName?.trim() || t('trainer.plan.yourTrainer');
  const items = useMemo(
    () => (body.items ?? []).map((i) => ({ ...i, name: i.name?.trim() ?? '' })).filter((i) => i.name.length > 0),
    [body.items],
  );
  const planDays = useMemo(() => nextWeekDays().slice(0, Math.min(7, Math.max(1, body.days ?? 7))), [body.days]);

  // What goes in by default: shopping items the fridge does not have, every plan day.
  useEffect(() => {
    if (!visible || !message) return;
    setStep('preview');
    setBusy(false);
    if (cardType === 'shopping_items') {
      setTicked(new Set(items.filter((i) => !productInFridge(i.name, fridgeNames)).map((i) => i.name)));
    } else if (cardType === 'meal_plan') {
      setTicked(new Set(planDays.map((d) => d.iso)));
    }
    if (message.sender === 'trainer' && !message.readAt) void markTrainerThreadRead([message.btMessageId]);
    // Only when a message is opened, not on every inventory change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, message?.btMessageId]);

  // A recipe from the library carries its ingredients, which is what the fridge is checked against.
  const recipeId = cardType === 'recipe' ? body.holo_recipe_id ?? null : null;
  useEffect(() => {
    setIngredients(null);
    if (!visible || !recipeId) return;
    let alive = true;
    const token = useAuthStore.getState().session?.access_token;
    getRecipeLibraryById(recipeId, token, i18n.language)
      .then((r) => { if (alive && r) setIngredients(r.ingredients.map((x) => x.name).filter(Boolean)); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [visible, recipeId, i18n.language]);

  if (!message) return null;

  const close = () => {
    setStep('preview');
    onClose();
  };

  const toggle = (key: string) => setTicked((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const runAction = async (action: Action, detail: Detail | undefined, confirm: { title: string } | null) => {
    setBusy(true);
    const res = await trainerCardAction(message.btMessageId, action, detail);
    setBusy(false);
    if (!res.ok) {
      holoAlert(res.message ?? t('trainer.plan.decideFailed'));
      return;
    }
    // The server wrote the list or the plan; the tabs only reload on their own every 30 s.
    const userId = useAuthStore.getState().user?.id;
    if (action === 'added_to_list' && userId) void useShoppingListStore.getState().fetchLists(userId);
    if (action === 'added_to_plan') void Promise.all([usePlanStore.getState().loadWeek(), usePlanStore.getState().loadToday()]);
    onActionDone();
    close();
    if (confirm) holoToast.success(t('trainer.preview.trainerSeesAdded', { name }), { title: confirm.title });
  };

  const notNow = () => {
    if (message.kind === 'card' && !message.clientAction) void runAction('dismissed', undefined, null);
    else close();
  };

  const reply = () => {
    close();
    navigation.navigate('TrainerThread', { replyTo: message.btMessageId });
  };

  const title = body.title?.trim() || '';
  const recipeDay = cardType === 'recipe' ? cardDayLabel(body.day, i18n.language) : null;
  const kicker = {
    recipe: recipeDay ? t('trainer.sheet.kickerRecipeForDay', { day: recipeDay }) : t('trainer.sheet.kickerRecipe'),
    meal_plan: t('trainer.sheet.kickerMealPlan'),
    shopping_items: t('trainer.sheet.kickerShopping'),
    workout_note: t('trainer.sheet.kickerWorkoutNote'),
    product_advice: t('trainer.sheet.kickerProductAdvice'),
  }[cardType] ?? t('trainer.sheet.kickerMessage');

  const glassText = { color: colors.textSecondary };
  const notePill = body.note && cardType !== 'workout_note' && cardType !== 'product_advice' ? (
    <View style={[styles.pill, { backgroundColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)' }]}>
      <Text style={[styles.pillText, glassText]}>{body.note}</Text>
    </View>
  ) : null;

  const holoHint = (text: string) => (
    <View style={styles.hintRow} testID="trainer-sheet-hint">
      <View style={[styles.hintAvatar, { borderColor: colors.mintTeal }]}>
        <Image source={HOLO} style={styles.hintHolo} resizeMode="contain" />
      </View>
      <View style={[styles.hintBubble, { backgroundColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)' }]}>
        <Text style={[styles.hintText, { color: colors.text }]}>{text}</Text>
      </View>
    </View>
  );

  const tiles = (cells: Array<{ value: string; label: string } | null>) => {
    const shown = cells.filter((c): c is { value: string; label: string } => c !== null);
    if (!shown.length) return null;
    return (
      <View style={styles.tiles}>
        {shown.map((c) => (
          <View key={c.label} style={[styles.tile, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)' }]}>
            <Text style={[styles.tileValue, { color: colors.text }]}>{c.value}</Text>
            <Text style={[styles.tileLabel, { color: colors.textTertiary }]}>{c.label}</Text>
          </View>
        ))}
      </View>
    );
  };

  const check = (on: boolean) => (
    <View style={[styles.check, on ? { backgroundColor: colors.mintTeal, borderColor: colors.mintTeal } : { borderColor: colors.textTertiary }]}>
      {on ? <Ionicons name="checkmark" size={13} color={colors.luxuryBlack} /> : null}
    </View>
  );

  const list = (rows: Array<{ key: string; label: string; right?: string | null }>, testID: string) => (
    <View style={[styles.list, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)', borderColor: colors.cardBorder }]} testID={testID}>
      {rows.map((r, i) => {
        const on = ticked.has(r.key);
        return (
          <TouchableOpacity
            key={r.key}
            onPress={() => toggle(r.key)}
            style={[styles.listRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.cardBorder }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={r.label}
            testID={`${testID}-${r.key}`}
          >
            {check(on)}
            <Text style={[styles.listLabel, { color: colors.text }]}>{r.label}</Text>
            {r.right ? <Text style={[styles.listRight, { color: colors.textTertiary }]}>{r.right}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );

  let content: React.ReactNode;
  let primary: { title: string; onPress: () => void; disabled?: boolean } | null = null;

  if (step === 'mealSlot') {
    const days = weekDayOptions();
    content = (
      <>
        <Text style={[styles.kicker, { color: colors.mintTeal }]}>{t('trainer.preview.addToMealPlan').toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }]}>{t('trainer.preview.whichDay')}</Text>
        <View style={styles.dayGrid}>
          {days.map((d) => {
            const on = d.iso === pickedDay;
            return (
              <TouchableOpacity
                key={d.key}
                onPress={() => setPickedDay(d.iso)}
                style={[styles.dayPill, { borderColor: on ? colors.mintTeal : colors.cardBorder, backgroundColor: on ? 'rgba(64, 224, 208, 0.12)' : 'transparent' }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={{ color: colors.text, fontWeight: on ? '600' : '400' }}>{t(`trainer.preview.${d.key}`)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={[styles.dayGrid, styles.mealPills]}>
          {(['breakfast', 'lunch', 'dinner'] as Meal[]).map((m) => {
            const on = m === pickedMeal;
            return (
              <TouchableOpacity
                key={m}
                onPress={() => setPickedMeal(m)}
                style={[styles.dayPill, { borderColor: on ? colors.mintTeal : colors.cardBorder, backgroundColor: on ? 'rgba(64, 224, 208, 0.12)' : 'transparent' }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={{ color: colors.text, fontWeight: on ? '600' : '400' }}>{t(`trainer.preview.${m}`)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </>
    );
    const dayKey = days.find((d) => d.iso === pickedDay)?.key;
    primary = {
      title: t('trainer.preview.addToMealPlan'),
      onPress: () => runAction('added_to_plan', { day: pickedDay, meal: pickedMeal }, {
        title: t('trainer.preview.addedToSlot', { day: dayKey ? t(`trainer.preview.${dayKey}`) : pickedDay, meal: t(`trainer.preview.${pickedMeal}`) }),
      }),
    };
  } else if (cardType === 'recipe') {
    const have = (ingredients ?? []).filter((n) => productInFridge(n, fridgeNames));
    const missing = (ingredients ?? []).filter((n) => !productInFridge(n, fridgeNames));
    content = (
      <>
        {body.image_url ? <Image source={{ uri: body.image_url }} style={styles.hero} resizeMode="cover" testID="trainer-sheet-hero" /> : null}
        <Text style={[styles.kicker, { color: colors.mintTeal }]}>{kicker.toUpperCase()}</Text>
        {title ? <Text style={[styles.title, { color: colors.text }]}>{title}</Text> : null}
        {notePill}
        {tiles([
          body.minutes != null ? { value: t('trainer.sheet.minutesValue', { value: body.minutes }), label: t('trainer.preview.time') } : null,
          body.protein_g != null ? { value: t('trainer.sheet.gramsValue', { value: body.protein_g }), label: t('trainer.preview.protein') } : null,
          body.kcal != null ? { value: String(body.kcal), label: t('trainer.preview.kcal') } : null,
        ])}
        {have.length > 0 ? (
          <View style={styles.fridge} testID="trainer-sheet-fridge">
            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>{t('trainer.preview.fromFridge')}</Text>
            {have.slice(0, 6).map((n) => (
              <View key={n} style={styles.fridgeRow}>
                <Ionicons name="checkmark-circle" size={16} color={colors.mintTeal} />
                <Text style={[styles.fridgeText, { color: colors.text }]}>{n}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {ingredients && ingredients.length > 0
          ? holoHint(missing.length === 0
            ? t('trainer.sheet.hintAllHere')
            : t('trainer.sheet.hintExcept', { items: missing.slice(0, 3).join(', ') }))
          : null}
      </>
    );
    primary = { title: t('trainer.preview.addToPlan'), onPress: () => setStep('mealSlot') };
  } else if (cardType === 'meal_plan') {
    content = (
      <>
        <Text style={[styles.kicker, { color: colors.mintTeal }]}>{kicker.toUpperCase()}</Text>
        {title ? <Text style={[styles.title, { color: colors.text }]}>{title}</Text> : null}
        {notePill}
        {body.kcal != null ? (
          <Text style={[styles.pillText, glassText]}>
            {t('trainer.card.planSubtitle', { kcal: body.kcal, count: body.fridge_meals ?? 0 })}
          </Text>
        ) : null}
        {list(planDays.map((d) => ({ key: d.iso, label: t(`trainer.preview.${d.key}`) })), 'trainer-sheet-days')}
      </>
    );
    const count = ticked.size;
    primary = {
      title: t('trainer.preview.addDays', { count }),
      disabled: count === 0,
      onPress: () => runAction('added_to_plan', { meal: 'dinner', days: planDays.filter((d) => ticked.has(d.iso)).map((d) => d.iso) }, {
        title: t('trainer.sheet.addedDays', { count }),
      }),
    };
  } else if (cardType === 'shopping_items') {
    const already = items.filter((i) => productInFridge(i.name, fridgeNames)).map((i) => i.name);
    content = (
      <>
        <Text style={[styles.kicker, { color: colors.mintTeal }]}>{kicker.toUpperCase()}</Text>
        {title ? <Text style={[styles.title, { color: colors.text }]}>{title}</Text> : null}
        {notePill}
        {list(items.map((i) => ({
          key: i.name,
          label: i.name,
          right: i.quantity != null ? `${i.quantity}${i.unit ? ` ${i.unit}` : ''}` : null,
        })), 'trainer-sheet-items')}
        {already.length > 0
          ? holoHint(t('trainer.sheet.hintAlreadyHave', { count: already.length, items: already.slice(0, 3).join(', ') }))
          : null}
      </>
    );
    const count = ticked.size;
    primary = {
      title: count > 0 ? t('trainer.sheet.addToList', { count }) : t('trainer.sheet.addToListNone'),
      disabled: count === 0,
      onPress: () => runAction('added_to_list', { itemNames: items.filter((i) => ticked.has(i.name)).map((i) => i.name) }, {
        title: t('trainer.sheet.addedItems', { count }),
      }),
    };
  } else {
    const words = body.note?.trim() || body.text?.trim() || '';
    content = (
      <>
        <Text style={[styles.kicker, { color: colors.mintTeal }]}>{kicker.toUpperCase()}</Text>
        {title ? <Text style={[styles.title, { color: colors.text }]}>{title}</Text> : null}
        {words ? <Text style={[styles.large, { color: colors.text }]} testID="trainer-sheet-large">{words}</Text> : null}
      </>
    );
    primary = { title: t('trainer.sheet.gotIt'), onPress: close };
  }

  if (message.clientAction) primary = null;

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={StyleSheet.absoluteFill}>
        {Platform.OS === 'ios' ? <BlurView intensity={40} tint={isLight ? 'light' : 'dark'} style={StyleSheet.absoluteFill} /> : null}
        <View
          style={[
            styles.sheet,
            {
              top: insets.top + spacing.sm,
              backgroundColor: isLight ? 'rgba(255,255,255,0.94)' : 'rgba(14,16,16,0.94)',
              borderColor: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.18)',
            },
          ]}
          testID="trainer-sheet"
        >
          <View style={styles.head}>
            <TrainerOrb name={trainerName} reduceMotion={reduceMotion} size={40} badge={false} testID="trainer-sheet-orb" />
            <View style={styles.headText}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{name}</Text>
              <View style={[styles.badge, { borderColor: colors.mintTeal, shadowColor: colors.mintTeal }]} testID="trainer-sheet-badge">
                <Image source={LEGRAM_MARK} style={styles.badgeMark} resizeMode="contain" />
                <Text style={[styles.badgeText, { color: colors.mintTeal }]}>{t('trainer.sheet.badge').toUpperCase()}</Text>
              </View>
            </View>
            <Text style={[styles.time, { color: colors.textTertiary }]}>{formatClock(message.createdAt)}</Text>
            <TouchableOpacity
              onPress={step === 'mealSlot' ? () => setStep('preview') : close}
              accessibilityRole="button"
              accessibilityLabel={t('trainer.preview.close')}
              hitSlop={12}
              style={[styles.closeBtn, { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' }]}
              testID="trainer-sheet-close"
            >
              <Ionicons name={step === 'mealSlot' ? 'chevron-back' : 'close'} size={18} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
            {primary ? (
              <Button
                title={primary.title}
                onPress={primary.onPress}
                variant="primary"
                size="large"
                loading={busy}
                disabled={busy || primary.disabled}
              />
            ) : null}
            {step === 'preview' ? (
              <View style={styles.row}>
                {/* Button puts `style` on its inner touchable; flex there collapses it to minHeight and clips the label. */}
                <View style={styles.flex}>
                  <Button title={t('trainer.sheet.reply')} onPress={reply} variant="secondary" size="medium" disabled={busy} />
                </View>
                <View style={styles.flex}>
                  <Button title={t('trainer.preview.notNow')} onPress={notNow} variant="secondary" size="medium" disabled={busy} />
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, paddingTop: spacing.base, paddingBottom: spacing.sm, gap: spacing.md },
  headText: { flex: 1 },
  name: { fontSize: typography.fontSize.body, fontWeight: typography.fontWeight.bold },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    backgroundColor: 'rgba(64, 224, 208, 0.10)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
  },
  badgeMark: { width: 12, height: 13, marginRight: 4 },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  time: { fontSize: typography.fontSize.caption },
  closeBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: spacing.base, paddingBottom: spacing.lg, gap: spacing.md },
  hero: { width: '100%', height: 180, borderRadius: borderRadius.large },
  kicker: { fontSize: typography.fontSize.micro, fontWeight: typography.fontWeight.semiBold, letterSpacing: 1.2, marginTop: spacing.xs },
  title: { fontSize: typography.fontSize.h2, fontWeight: typography.fontWeight.bold, marginTop: -spacing.xs },
  pill: { alignSelf: 'flex-start', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: borderRadius.round },
  pillText: { fontSize: typography.fontSize.caption },
  tiles: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  tileValue: { fontSize: 18, fontWeight: '700' },
  tileLabel: { fontSize: 11, marginTop: 1 },
  fridge: { gap: spacing.xs },
  sectionLabel: { fontSize: typography.fontSize.micro, fontWeight: typography.fontWeight.semiBold, letterSpacing: 1, textTransform: 'uppercase' },
  fridgeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fridgeText: { fontSize: typography.fontSize.body },
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  hintAvatar: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hintHolo: { width: 20, height: 20 },
  hintBubble: { flex: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  hintText: { fontSize: typography.fontSize.caption, lineHeight: 18 },
  list: { borderRadius: borderRadius.medium, borderWidth: StyleSheet.hairlineWidth },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: spacing.md },
  check: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  listLabel: { flex: 1, fontSize: typography.fontSize.body },
  listRight: { fontSize: typography.fontSize.caption },
  large: { fontSize: 22, lineHeight: 30, fontWeight: '500' },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dayPill: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: borderRadius.round, borderWidth: 1, minWidth: 52, alignItems: 'center' },
  mealPills: { marginVertical: spacing.md },
  footer: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
