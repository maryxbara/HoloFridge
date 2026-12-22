/**
 * Shared pieces of the Activity page and its two sheets (13 Oct; mockup
 * `docs/screens/redesign/activity-page.png`). The sheet frame is the Meal plan
 * "Replace" sheet's; chips and fields are the kcal goal page's. Nothing here is
 * a new token.
 */

import React from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, type KeyboardTypeOptions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { TextInput } from '@/components/ui/TextInput';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { WorkoutType } from '@/health/workouts';

export const WORKOUT_ICONS: Record<WorkoutType, React.ComponentProps<typeof Ionicons>['name']> = {
  walk: 'walk-outline',
  run: 'footsteps-outline',
  cycling: 'bicycle-outline',
  strength: 'barbell-outline',
  swim: 'water-outline',
  yoga: 'body-outline',
  dance: 'musical-notes-outline',
  other: 'fitness-outline',
};

export function num(text: string): number | null {
  const n = Number(String(text).replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
}

/** "07:40" from a Date, device zone. */
export function clock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Accepts "7:40", "07:40", "7.40"; null otherwise. */
export function parseClock(text: string): string | null {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export const Chip: React.FC<{
  label: string;
  on: boolean;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  testID?: string;
}> = ({ label, on, onPress, icon, testID }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const off = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, { backgroundColor: on ? colors.deepTurquoise : off }]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={testID}>
      {icon ? <Ionicons name={icon} size={16} color={on ? '#FFFFFF' : colors.deepTurquoise} style={styles.chipIcon} /> : null}
      <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

/** −/+ around a number (v2 mockup, Add workout minutes); the buttons clamp to [min, max]. */
export const Stepper: React.FC<{
  value: number;
  onChange: (v: number) => void;
  step: number;
  min: number;
  max: number;
  unit: string;
  lessLabel: string;
  moreLabel: string;
  testID?: string;
  style?: object;
}> = ({ value, onChange, step, min, max, unit, lessLabel, moreLabel, testID, style }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const fieldBg = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)';
  const canLess = value - step >= min;
  const canMore = value + step <= max;
  return (
    <View style={[styles.fieldRow, styles.stepper, { backgroundColor: fieldBg, borderColor: colors.cardBorder }, style]} testID={testID}>
      <TouchableOpacity
        onPress={() => canLess && onChange(value - step)}
        disabled={!canLess}
        style={styles.stepButton}
        accessibilityRole="button"
        accessibilityLabel={lessLabel}
        accessibilityState={{ disabled: !canLess }}
        testID={testID ? `${testID}-less` : undefined}
      >
        <Ionicons name="remove" size={22} color={canLess ? colors.deepTurquoise : colors.textTertiary} />
      </TouchableOpacity>
      <Text style={[styles.stepValue, { color: colors.text }]} testID={testID ? `${testID}-value` : undefined}>
        {value} <Text style={[styles.unit, { color: colors.textSecondary }]}>{unit}</Text>
      </Text>
      <TouchableOpacity
        onPress={() => canMore && onChange(value + step)}
        disabled={!canMore}
        style={styles.stepButton}
        accessibilityRole="button"
        accessibilityLabel={moreLabel}
        accessibilityState={{ disabled: !canMore }}
        testID={testID ? `${testID}-more` : undefined}
      >
        <Ionicons name="add" size={22} color={canMore ? colors.deepTurquoise : colors.textTertiary} />
      </TouchableOpacity>
    </View>
  );
};

const REMOVE_WIDTH = 88;

const RemoveAction: React.FC<{
  translation: SharedValue<number>;
  onPress: () => void;
  label: string;
}> = ({ translation, onPress, label }) => {
  const colors = useTheme().colors;
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translation.value + REMOVE_WIDTH }],
  }));
  return (
    <Reanimated.View style={[styles.removeAction, animatedStyle]}>
      <TouchableOpacity style={[styles.removeButton, { backgroundColor: colors.critical }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
        <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
        <Text style={styles.removeText} numberOfLines={1}>
          {label}
        </Text>
      </TouchableOpacity>
    </Reanimated.View>
  );
};

/** Swipe left to reveal Remove — the shopping list's gesture, so it reads the same everywhere. */
export const SwipeToRemove: React.FC<{
  onRemove: () => void;
  label: string;
  children: React.ReactNode;
}> = ({ onRemove, label, children }) => (
  <ReanimatedSwipeable friction={2} rightThreshold={REMOVE_WIDTH / 2} overshootRight={false} renderRightActions={(_p: SharedValue<number>, translation: SharedValue<number>) => <RemoveAction translation={translation} onPress={onRemove} label={label} />}>
    {children}
  </ReanimatedSwipeable>
);

/** Small share ring, no numbers inside (v2 mockup: the estimate's share of the daily target). Turquoise is allowed on rings. */
export const MiniRing: React.FC<{
  share: number;
  size?: number;
  strokeWidth?: number;
  testID?: string;
}> = ({ share, size = 40, strokeWidth = 6, testID }) => {
  const colors = useTheme().colors;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const s = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0));
  return (
    <Svg width={size} height={size} testID={testID}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.cardBorder} strokeWidth={strokeWidth} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.deepTurquoise} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - s)} rotation={-90} origin={`${size / 2}, ${size / 2}`} />
    </Svg>
  );
};

/** Thin track from the start weight to the goal with the current weight as the marker (v2 mockup, weight-goal card). */
export const ProgressTrack: React.FC<{
  share: number;
  label: string;
  testID?: string;
}> = ({ share, label, testID }) => {
  const colors = useTheme().colors;
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 100);
  return (
    <View style={[styles.track, { backgroundColor: colors.cardBorder }]} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ now: pct, min: 0, max: 100 }} testID={testID}>
      <View style={[styles.trackFill, { width: `${pct}%`, backgroundColor: colors.deepTurquoise }]} />
      <View
        style={[
          styles.trackMarker,
          {
            left: `${pct}%`,
            borderColor: colors.deepTurquoise,
            backgroundColor: colors.card,
          },
        ]}
      />
    </View>
  );
};

export const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  keyboardType?: KeyboardTypeOptions;
  placeholder?: string;
  testID?: string;
  style?: object;
}> = ({ label, value, onChange, unit, keyboardType = 'decimal-pad', placeholder, testID, style }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const fieldBg = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)';
  return (
    <View style={[styles.field, style]}>
      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>
      <View style={[styles.fieldRow, { backgroundColor: fieldBg, borderColor: colors.cardBorder }]}>
        <TextInput style={[styles.fieldInput, { color: colors.text }]} value={value} onChangeText={onChange} keyboardType={keyboardType} placeholder={placeholder} placeholderTextColor={colors.textTertiary} testID={testID} />
        {unit ? <Text style={[styles.unit, { color: colors.textSecondary }]}>{unit}</Text> : null}
      </View>
    </View>
  );
};

export const Eyebrow: React.FC<{
  text: string;
  right?: React.ReactNode;
  testID?: string;
}> = ({ text, right, testID }) => {
  const colors = useTheme().colors;
  return (
    <View style={styles.eyebrowRow} testID={testID}>
      <Text style={[styles.eyebrow, { color: colors.textTertiary }]} numberOfLines={1}>
        {text}
      </Text>
      {right ? <View style={styles.eyebrowRight}>{right}</View> : null}
    </View>
  );
};

export const LinkText: React.FC<{
  label: string;
  onPress: () => void;
  testID?: string;
}> = ({ label, onPress, testID }) => {
  const colors = useTheme().colors;
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID={testID}>
      <Text style={[styles.link, { color: colors.deepTurquoise }]}>{label}</Text>
    </TouchableOpacity>
  );
};

/** Bottom sheet: overlay, handle, title, close. The sheet lifts above the keyboard so the focused field stays visible. */
export const Sheet: React.FC<{
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  testID?: string;
}> = ({ visible, title, onClose, children, testID }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {/* KeyboardAwareScrollView cannot lift a bottom-pinned sheet — the field is
          already at the top of the body, under a non-scrolling title, so the
          keyboard covers what the person is typing. Same lift as Profile / meal-plan sheets. */}
      <KeyboardAvoidingView style={styles.keyboardAvoid} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose} testID={testID ? `${testID}-overlay` : undefined}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { backgroundColor: colors.background }]} onPress={() => {}} testID={testID}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
              <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')} testID={testID ? `${testID}-close` : undefined}>
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
      {/* On iOS the root prompt host cannot present above this Modal, so a
          `holoAlert` fired by Save ("The weight goal was not saved") never
          appeared and the tap looked dead (13 Oct). A nested host presents
          it here; `enabled` hands prompts back to the root once we close. */}
      <HoloPrompt nested enabled={visible} />
    </Modal>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.round,
    minHeight: 36,
    justifyContent: 'center',
  },
  chipIcon: { marginRight: spacing.xs },
  chipText: { ...textStyles.action },
  stepper: { justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  stepButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { ...textStyles.body, fontWeight: '700', fontSize: 18 },
  // Remove action: the shopping list's metrics (ShoppingItemRow).
  removeAction: {
    width: REMOVE_WIDTH,
    justifyContent: 'center',
    alignItems: 'stretch',
  },
  removeButton: {
    flex: 1,
    marginVertical: spacing.sm,
    marginLeft: spacing.sm,
    borderRadius: borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  track: {
    height: 8,
    borderRadius: 4,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    overflow: 'visible',
  },
  trackFill: { height: 8, borderRadius: 4 },
  trackMarker: {
    position: 'absolute',
    top: -3,
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    borderWidth: 3,
  },
  field: { marginBottom: spacing.base },
  fieldLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  // The Profile input field's surface (SettingsSheet inputFrame): reads as a field on a white card too.
  fieldRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, paddingHorizontal: spacing.md, minHeight: 52 },
  fieldInput: { flex: 1, fontSize: 15, paddingVertical: spacing.sm },
  unit: { ...textStyles.body },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  eyebrow: {
    ...textStyles.micro,
    fontWeight: '600',
    letterSpacing: 2,
    textTransform: 'uppercase',
    flex: 1,
  },
  eyebrowRight: { marginLeft: spacing.md },
  link: { ...textStyles.action },
  keyboardAvoid: { flex: 1 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    maxHeight: '90%',
  },
  // Without a shrink the scroll view takes its content height and the sheet runs off the screen (AddToPlanModal's daysScroll).
  body: { flexGrow: 0, flexShrink: 1 },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.4)',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  close: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
