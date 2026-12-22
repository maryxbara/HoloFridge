/**
 * The pieces every chat v2 answer is built from (mockups `docs/mockups/chat`):
 * a row with an emoji box, a title and a detail line; the two-button action
 * row (turquoise primary, quiet secondary); a turquoise text link; the small
 * ⓘ footnote that says where a number came from; and the typing dots.
 *
 * Presentational only. Whatever a button does belongs to the card using it.
 */
import React from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { borderRadius, spacing } from '@/theme';
import { chatV2Palette, type ChatV2Palette } from './palette';

export function useChatV2Palette(): ChatV2Palette {
  const { colors } = useTheme();
  return React.useMemo(() => chatV2Palette(colors), [colors]);
}

/* ------------------------------------------------------------------ rows */

interface AnswerRowProps {
  /** An emoji, or an Ionicons name when `iconName` is set. */
  emoji?: string | null;
  iconName?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  /** A 36 pt picture instead of the emoji box. */
  thumbnail?: React.ReactNode;
  title: string;
  detail?: string | null;
  /** Colours the detail line (amber for an expiry, turquoise for a match). */
  detailColor?: string;
  /** Small uppercase label above the title (BREAKFAST, LUNCH…). */
  eyebrow?: string | null;
  /** The slot on the right: a price, a "Use" button, a check. */
  right?: React.ReactNode;
  divider?: boolean;
  onPress?: () => void;
  testID?: string;
}

export const AnswerRow: React.FC<AnswerRowProps> = ({ emoji, iconName, iconColor, thumbnail, title, detail, detailColor, eyebrow, right, divider = true, onPress, testID }) => {
  const p = useChatV2Palette();
  const body = (
    <View style={[styles.row, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.hairline }]} testID={testID}>
      {thumbnail ?? (
        <View style={[styles.rowBox, { backgroundColor: p.rowSurface }]}>
          {iconName ? <Ionicons name={iconName} size={18} color={iconColor ?? p.primary} /> : <HoloEmoji emoji={emoji || '📦'} size={22} />}
        </View>
      )}
      <View style={styles.rowText}>
        {eyebrow ? <Text style={[styles.rowEyebrow, { color: p.muted }]}>{eyebrow}</Text> : null}
        <FitText style={[styles.rowTitle, { color: p.text }]} numberOfLines={2}>
          {title}
        </FitText>
        {detail ? (
          <Text style={[styles.rowDetail, { color: detailColor ?? p.muted }]} numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.rowRight}>{right}</View> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.75} accessibilityRole="button">
      {body}
    </TouchableOpacity>
  );
};

/** The small quiet pill on a row's right ("Use", "Review", a price). */
export const RowPill: React.FC<{ label: string; onPress?: () => void; testID?: string }> = ({ label, onPress, testID }) => {
  const p = useChatV2Palette();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      style={[styles.rowPill, { backgroundColor: p.rowSurfaceStrong }]}
      testID={testID}
    >
      <FitText style={[styles.rowPillText, { color: p.text }]} numberOfLines={1}>
        {label}
      </FitText>
    </TouchableOpacity>
  );
};

/* --------------------------------------------------------------- actions */

export interface AnswerAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

interface AnswerActionsProps {
  primary?: AnswerAction | null;
  secondary?: AnswerAction | null;
  /** Stack the two buttons (photo result) instead of side by side. */
  stacked?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const AnswerActions: React.FC<AnswerActionsProps> = ({ primary, secondary, stacked = false, style }) => {
  const p = useChatV2Palette();
  if (!primary && !secondary) return null;
  return (
    <View style={[stacked ? styles.actionsStacked : styles.actions, style]}>
      {primary ? (
        <TouchableOpacity
          onPress={primary.onPress}
          disabled={primary.disabled}
          activeOpacity={0.85}
          accessibilityRole="button"
          style={[styles.button, styles.buttonPrimary, { backgroundColor: p.primary, opacity: primary.disabled ? 0.5 : 1 }]}
          testID={primary.testID}
        >
          <Text style={[styles.buttonText, { color: p.onPrimary }]} numberOfLines={1}>
            {primary.label}
          </Text>
        </TouchableOpacity>
      ) : null}
      {secondary ? (
        <TouchableOpacity
          onPress={secondary.onPress}
          disabled={secondary.disabled}
          activeOpacity={0.85}
          accessibilityRole="button"
          style={[styles.button, !stacked && styles.buttonSecondary, { backgroundColor: p.rowSurfaceStrong, opacity: secondary.disabled ? 0.5 : 1 }]}
          testID={secondary.testID}
        >
          <Text style={[styles.buttonText, { color: p.text }]} numberOfLines={1}>
            {secondary.label}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

/** A turquoise text link under the buttons ("Edit amounts", "Undo"). */
export const AnswerLink: React.FC<{ label: string; onPress: () => void; testID?: string }> = ({ label, onPress, testID }) => {
  const p = useChatV2Palette();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" style={styles.link} testID={testID}>
      <Text style={[styles.linkText, { color: p.primary }]}>{label}</Text>
    </TouchableOpacity>
  );
};

/** "ⓘ From your fridge · 28 items checked" */
export const AnswerNote: React.FC<{ text: string; testID?: string }> = ({ text, testID }) => {
  const p = useChatV2Palette();
  return (
    <View style={styles.note} testID={testID}>
      <Ionicons name="information-circle-outline" size={13} color={p.faint} />
      <Text style={[styles.noteText, { color: p.faint }]}>{text}</Text>
    </View>
  );
};

/** The hairline between the sentence and the card inside one Holo bubble. */
export const AnswerDivider: React.FC = () => {
  const p = useChatV2Palette();
  return <View style={[styles.divider, { backgroundColor: p.hairline }]} />;
};

/* ------------------------------------------------------------ typing dots */

export const TypingDots: React.FC<{ testID?: string }> = ({ testID }) => {
  const p = useChatV2Palette();
  const anims = React.useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const isFocused = useIsFocused();
  const reduceMotion = useReduceMotion();

  // Under Reduce Motion the three dots rest, still.
  React.useEffect(() => {
    if (!isFocused || reduceMotion) return;
    const loops = anims.map((anim, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(idx * 140),
          Animated.timing(anim, { toValue: 1, duration: 360, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0, duration: 360, useNativeDriver: true }),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [anims, isFocused, reduceMotion]);

  React.useEffect(() => {
    if (reduceMotion) anims.forEach((a) => a.setValue(0));
  }, [anims, reduceMotion]);

  return (
    <View style={styles.dots} testID={testID}>
      {anims.map((anim, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.dot,
            {
              backgroundColor: idx === 0 ? p.primary : p.faint,
              opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }],
            },
          ]}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  rowBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  rowEyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 2 },
  rowTitle: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  rowDetail: { fontSize: 13, lineHeight: 18, marginTop: 1 },
  rowRight: { marginLeft: spacing.xs, flexShrink: 0, alignItems: 'flex-end' },
  rowPill: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: borderRadius.round },
  rowPillText: { fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.base },
  actionsStacked: { gap: spacing.sm, marginTop: spacing.base },
  button: { minHeight: 44, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  buttonPrimary: { flex: 1 },
  buttonSecondary: { flexShrink: 0 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  link: { alignSelf: 'center', paddingVertical: spacing.sm },
  linkText: { fontSize: 14, fontWeight: '600' },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: spacing.md },
  noteText: { flex: 1, fontSize: 12, lineHeight: 16 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: spacing.md },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
