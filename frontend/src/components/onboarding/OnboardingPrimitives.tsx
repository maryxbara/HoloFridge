/**
 * Small pieces the first-run screens share: kicker + title + subtitle header,
 * the turquoise icon tile, a pill chip, a radio option card, a goal tile and
 * the Holo note bubble.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { spacing } from '@/theme';
import { ONB_ON_TURQUOISE, ONB_ORB_FILL, ONB_TURQUOISE, onbType, useOnboardingPalette } from './palette';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

/* ------------------------------------------------------------------ header */

interface HeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  align?: 'center' | 'left';
  titleStyle?: TextStyle;
  style?: StyleProp<ViewStyle>;
}

export const OnboardingHeader: React.FC<HeaderProps> = ({ kicker, title, subtitle, align = 'center', titleStyle, style }) => {
  const p = useOnboardingPalette();
  const textAlign = align;
  return (
    <View style={[styles.header, align === 'left' && styles.headerLeft, style]}>
      {kicker ? (
        <Text style={[onbType.kicker, styles.kicker, { color: p.kicker, textAlign }]} testID="onb-kicker">
          {kicker.toUpperCase()}
        </Text>
      ) : null}
      <Text style={[onbType.introTitle, { color: p.text, textAlign }, titleStyle]} testID="onb-title">
        {title}
      </Text>
      {subtitle ? (
        <Text style={[onbType.subtitle, styles.subtitle, { color: p.muted, textAlign }]} testID="onb-subtitle">
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
};

/* --------------------------------------------------------------- icon tile */

interface IconTileProps {
  icon: IoniconName;
  size?: number;
}

export const IconTile: React.FC<IconTileProps> = ({ icon, size = 38 }) => {
  const p = useOnboardingPalette();
  return (
    <View
      style={[
        styles.iconTile,
        { width: size, height: size, borderRadius: Math.round(size * 0.28), backgroundColor: p.iconTile, borderColor: p.iconTileBorder },
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.47)} color={p.iconTint} />
    </View>
  );
};

/* -------------------------------------------------------------------- chip */

interface ChipProps {
  label: string;
  selected?: boolean;
  /** Smaller read-only chip, as in the "Your kitchen is ready" summary. */
  compact?: boolean;
  onPress?: () => void;
  testID?: string;
}

export const OnboardingChip: React.FC<ChipProps> = ({ label, selected = false, compact = false, onPress, testID }) => {
  const p = useOnboardingPalette();
  const body = (
    <View
      style={[
        styles.chip,
        compact && styles.chipCompact,
        { backgroundColor: selected ? p.chipSelected : p.chip, borderColor: selected ? p.chipSelectedBorder : 'transparent' },
      ]}
    >
      <Text style={[onbType.chip, compact && styles.chipCompactText, { color: selected ? p.chipSelectedText : p.chipText }]}>{label}</Text>
    </View>
  );
  if (!onPress) return <View testID={testID}>{body}</View>;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={testID}
    >
      {body}
    </TouchableOpacity>
  );
};

/* -------------------------------------------------------------- option card */

interface OptionCardProps {
  icon: IoniconName;
  title: string;
  subtitle: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

/** Radio-style row card (household step). */
export const OptionCard: React.FC<OptionCardProps> = ({ icon, title, subtitle, selected, onPress, testID }) => {
  const p = useOnboardingPalette();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      testID={testID}
      style={[
        styles.optionCard,
        { backgroundColor: selected ? p.selectedCard : p.card, borderColor: selected ? p.selectedBorder : p.cardBorder },
      ]}
    >
      <Ionicons name={icon} size={22} color={p.muted} style={styles.optionIcon} />
      <View style={styles.optionCopy}>
        <Text style={[onbType.rowTitle, { color: p.text }]}>{title}</Text>
        <Text style={[onbType.rowSubtitle, { color: p.muted }]}>{subtitle}</Text>
      </View>
      <View style={[styles.radio, selected ? styles.radioOn : { borderColor: p.radioBorder }]}>
        {selected ? <Ionicons name="checkmark" size={16} color={ONB_ON_TURQUOISE} /> : null}
      </View>
    </TouchableOpacity>
  );
};

/* ---------------------------------------------------------------- goal tile */

interface GoalTileProps {
  icon: IoniconName;
  title: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

export const GoalTile: React.FC<GoalTileProps> = ({ icon, title, selected, onPress, testID }) => {
  const p = useOnboardingPalette();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      testID={testID}
      style={[
        styles.goalTile,
        { backgroundColor: selected ? p.selectedCard : p.card, borderColor: selected ? p.selectedBorder : p.cardBorder },
      ]}
    >
      <Ionicons name={icon} size={22} color={selected ? p.iconTint : p.muted} />
      <Text style={[onbType.rowTitle, styles.goalTitle, { color: p.text }]}>{title}</Text>
    </TouchableOpacity>
  );
};

/* ------------------------------------------------------------ list row card */

interface ActionRowProps {
  icon: IoniconName;
  title: string;
  subtitle: string;
  highlighted?: boolean;
  onPress: () => void;
  testID?: string;
}

/** "Scan a receipt" style row with a chevron (ready screen). */
export const ActionRow: React.FC<ActionRowProps> = ({ icon, title, subtitle, highlighted, onPress, testID }) => {
  const p = useOnboardingPalette();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      testID={testID}
      style={[
        styles.actionRow,
        { backgroundColor: highlighted ? p.selectedCard : p.card, borderColor: highlighted ? p.selectedBorder : p.cardBorder },
      ]}
    >
      <Ionicons name={icon} size={20} color={highlighted ? p.iconTint : p.muted} style={styles.optionIcon} />
      <View style={styles.optionCopy}>
        <Text style={[onbType.rowTitle, { color: p.text }]}>{title}</Text>
        <Text style={[onbType.rowSubtitle, { color: p.muted }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={p.faint} />
    </TouchableOpacity>
  );
};

/* ----------------------------------------------------------- section label */

export const SectionLabel: React.FC<{ children: string; style?: StyleProp<TextStyle> }> = ({ children, style }) => {
  const p = useOnboardingPalette();
  return <Text style={[onbType.sectionLabel, styles.sectionLabel, { color: p.muted }, style]}>{children.toUpperCase()}</Text>;
};

/* ---------------------------------------------------------------- holo note */

export const HoloNote: React.FC<{ text: string; testID?: string }> = ({ text, testID }) => {
  const p = useOnboardingPalette();
  return (
    <View style={[styles.note, { backgroundColor: p.selectedCard, borderColor: 'rgba(46, 197, 182, 0.45)' }]} testID={testID}>
      <View style={styles.noteAvatar}>
        <HoloHologram size={18} interactive={false} intensity={0.5} />
      </View>
      <Text style={[onbType.rowSubtitle, styles.noteText, { color: p.text }]}>{text}</Text>
    </View>
  );
};

/* ------------------------------------------------------------------ styles */

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  headerLeft: {
    alignItems: 'flex-start',
  },
  kicker: {
    marginBottom: spacing.sm,
  },
  subtitle: {
    marginTop: spacing.md,
  },
  iconTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  chip: {
    height: 40,
    paddingHorizontal: 15,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCompact: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
  },
  chipCompactText: {
    fontSize: 14,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: spacing.base,
    marginBottom: spacing.md,
  },
  optionIcon: {
    marginRight: spacing.md,
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.md,
  },
  radioOn: {
    backgroundColor: ONB_TURQUOISE,
    borderColor: ONB_TURQUOISE,
  },
  goalTile: {
    width: '48%',
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 18,
    paddingHorizontal: spacing.base,
    minHeight: 92,
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  goalTitle: {
    marginTop: spacing.base,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: spacing.base,
    marginBottom: spacing.md,
  },
  sectionLabel: {
    marginBottom: spacing.md,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    marginTop: spacing.lg,
  },
  noteAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ONB_ORB_FILL,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  noteText: {
    flex: 1,
  },
});
