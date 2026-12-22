/**
 * The Profile redesign's building blocks (references
 * `docs/mockups/profile/profile-tabs-*.jpg`): a small letter-spaced eyebrow
 * above a card ("YOUR KITCHEN", "INCLUDED IN PREMIUM", "APPEARANCE", "APP"),
 * optionally with a turquoise link on the right ("See all ›"); the card holds
 * rows separated by hairlines, each with a rounded-square turquoise icon
 * bubble, a label, a value and a chevron, switch or custom control.
 */

import React from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { spacing, textStyles } from '@/theme';

export interface GroupEyebrowProps {
  label: string;
  /** Right-aligned link; renders "label ›". */
  link?: string;
  onLink?: () => void;
  /** Turquoise eyebrow (plan card) instead of grey. */
  accent?: boolean;
  testID?: string;
}

export const GroupEyebrow: React.FC<GroupEyebrowProps> = ({ label, link, onLink, accent = false, testID }) => {
  const colors = useTheme().colors;
  return (
    <View style={styles.eyebrowRow} testID={testID}>
      <FitText style={[styles.eyebrow, { color: accent ? (colors.scheme === 'light' ? colors.deepTurquoise : '#D9C08A') : colors.scheme === 'light' ? colors.textTertiary : '#8E8B83' }]} numberOfLines={1}>
        {label}
      </FitText>
      {link ? (
        <TouchableOpacity onPress={onLink} disabled={!onLink} accessibilityRole="link" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} testID={testID ? `${testID}-link` : undefined}>
          <Text style={[styles.link, { color: colors.deepTurquoise }]}>{link} ›</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export interface GroupCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Border colour; the card border by default. */
  borderColor?: string;
  testID?: string;
}

export const GroupCard: React.FC<GroupCardProps> = ({ children, style, borderColor, testID }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  return (
    <View
      // Polish pass (17 Nov): the boards' glass card and hairline in dark.
      style={[styles.card, { backgroundColor: light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.035)', borderColor: borderColor ?? (light ? 'rgba(0, 0, 0, 0.06)' : '#1F2322') }, style]}
      testID={testID}
    >
      {children}
    </View>
  );
};

export interface GroupRowProps {
  label: string;
  subtitle?: string;
  value?: string;
  valueColor?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconNode?: React.ReactNode;
  /** `chevron` (default when `onPress`), `switch`, `none`, or any element. */
  control?: 'chevron' | 'none' | React.ReactNode;
  switchValue?: boolean;
  onSwitch?: (next: boolean) => void;
  onPress?: () => void;
  /** No hairline above (first row). */
  first?: boolean;
  testID?: string;
  /** Guided-tour target id; renders a TourAnchor over the row. */
  tourAnchorId?: string;
}

export const GroupRow: React.FC<GroupRowProps> = ({ label, subtitle, value, valueColor, icon, iconNode, control, switchValue, onSwitch, onPress, first = false, testID, tourAnchorId }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const right =
    onSwitch !== undefined ? (
      <Switch
        value={!!switchValue}
        onValueChange={onSwitch}
        thumbColor={switchValue ? colors.deepTurquoise : light ? '#f4f3f4' : '#666'}
        trackColor={{ false: light ? colors.divider : 'rgba(255, 255, 255, 0.1)', true: light ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' }}
        ios_backgroundColor={light ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
        testID={testID ? `${testID}-switch` : undefined}
      />
    ) : control === 'none' ? null : control === 'chevron' || (control === undefined && onPress) ? (
      <Ionicons name="chevron-forward" size={16} color={light ? colors.textTertiary : '#6F6D66'} />
    ) : control === undefined ? null : (
      control
    );
  const body = (
    <View style={[styles.row, first ? null : { borderTopWidth: 1, borderTopColor: light ? colors.divider : '#1C1F1E' }]} testID={onPress ? undefined : testID}>
      {icon || iconNode ? (
        <View style={[styles.iconBox, light ? { borderWidth: 1, borderColor: 'rgba(50, 192, 181, 0.35)', backgroundColor: 'rgba(50, 192, 181, 0.08)' } : { backgroundColor: '#16302D' }]}>
          {iconNode ?? <Ionicons name={icon!} size={16} color={light ? colors.deepTurquoise : '#5ED6CB'} />}
        </View>
      ) : null}
      <View style={styles.text}>
        <FitText style={[styles.label, { color: colors.text }]} numberOfLines={1}>
          {label}
        </FitText>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textTertiary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.value, { color: valueColor ?? (light ? colors.textTertiary : '#8E8B83') }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right ? <View style={styles.control}>{right}</View> : null}
      {!onPress && tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={[label, value].filter(Boolean).join(', ')} testID={testID}>
      {body}
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, textTransform: 'uppercase', flexShrink: 1 },
  link: { ...textStyles.caption, fontWeight: '600' },
  card: { borderRadius: 24, borderWidth: 1, paddingHorizontal: spacing.base, marginBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingVertical: spacing.md },
  iconBox: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  text: { flex: 1, minWidth: 0 },
  label: { fontSize: 15, fontWeight: '500' },
  subtitle: { ...textStyles.caption, marginTop: 2 },
  value: { ...textStyles.caption, fontWeight: '500', marginLeft: spacing.sm, maxWidth: 150 },
  control: { marginLeft: spacing.sm },
});
