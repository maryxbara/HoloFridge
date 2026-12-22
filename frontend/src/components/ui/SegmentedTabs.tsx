/**
 * Segmented control (references `docs/mockups/profile/profile-tabs-*.jpg`,
 * "Progress · Plan · Settings", and `docs/mockups/files/ach-05-season.jpg`,
 * "Badges · Ranks · Season"): a dark pill; the chosen segment is a tinted
 * turquoise pill with a turquoise border and label, the others plain text.
 *
 * `compact` (Analytics widget, `docs/screens/redesign/analytics/widget idea/wi-*.jpg`):
 * a lower pill. With icons, the other segments show only their icon and the
 * chosen one widens to show icon + name, so no name is ever cut off.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { FitText } from '@/components/ui/FitText';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { borderRadius, spacing, textStyles } from '@/theme';

export interface SegmentedTabsProps<K extends string> {
  tabs: readonly { key: K; label: string; icon?: React.ComponentProps<typeof Ionicons>['name'] }[];
  value: K;
  onChange: (key: K) => void;
  compact?: boolean;
  testID?: string;
  tourAnchorId?: string;
}

export function SegmentedTabs<K extends string>({ tabs, value, onChange, compact = false, testID, tourAnchorId }: SegmentedTabsProps<K>) {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  // Text-only labels share one font size: when the longest label ("Налаштування")
  // does not fit its segment, every label steps down together.
  const textOnly = !tabs.some((tab) => tab.icon);
  const labelStyle = compact ? styles.labelCompact : styles.label;
  const [natural, setNatural] = useState<Record<string, number>>({});
  const [room, setRoom] = useState(0);
  const widest = Math.max(0, ...tabs.map((tab) => natural[tab.label] ?? 0));
  const fontScale = textOnly && room > 0 && widest > room ? Math.max(MIN_FONT_SCALE, room / widest) : 1;
  const sharedSize = fontScale < 1 ? { fontSize: (StyleSheet.flatten(labelStyle).fontSize ?? 14) * fontScale } : null;
  const onSegmentLayout = (e: LayoutChangeEvent) => {
    const inner = e.nativeEvent.layout.width - 2 * (compact ? spacing.xs : spacing.sm) - 2 - FIT_SLACK;
    if (Math.abs(inner - room) > 0.5) setRoom(inner);
  };
  const onMeasure = (label: string) => (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    setNatural((n) => (Math.abs((n[label] ?? 0) - width) > 0.5 ? { ...n, [label]: width } : n));
  };
  return (
    <View style={[styles.track, { backgroundColor: light ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)', borderColor: colors.cardBorder }]} testID={testID} accessibilityRole="tablist">
      {textOnly ? (
        <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {tabs.map((tab) => (
            <Text key={tab.key} style={labelStyle} numberOfLines={1} onLayout={onMeasure(tab.label)}>
              {tab.label}
            </Text>
          ))}
        </View>
      ) : null}
      {tabs.map((tab, index) => {
        const on = tab.key === value;
        const color = on ? colors.deepTurquoise : colors.textTertiary;
        const iconOnly = compact && !!tab.icon && !on;
        return (
          <TouchableOpacity
            key={tab.key}
            onPress={() => onChange(tab.key)}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tab.label}
            style={[styles.segment, compact && styles.segmentCompact, compact && tab.icon && on && styles.segmentWide, on ? { backgroundColor: light ? 'rgba(50, 192, 181, 0.14)' : 'rgba(50, 192, 181, 0.16)', borderColor: colors.deepTurquoise } : styles.segmentOff]}
            testID={testID ? `${testID}-${tab.key}` : undefined}
            onLayout={textOnly && index === 0 ? onSegmentLayout : undefined}
          >
            {iconOnly ? (
              <Ionicons name={tab.icon!} size={16} color={color} />
            ) : tab.icon ? (
              <View style={styles.iconRow}>
                <Ionicons name={tab.icon} size={compact ? 14 : 16} color={color} />
                <FitText style={[compact ? styles.labelCompact : styles.label, styles.iconLabel, { color }]} numberOfLines={1} minScale={MIN_FONT_SCALE}>
                  {tab.label}
                </FitText>
              </View>
            ) : (
              <Text style={[labelStyle, sharedSize, { color }]} numberOfLines={1}>
                {tab.label}
              </Text>
            )}
          </TouchableOpacity>
        );
      })}
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
}

const MIN_FONT_SCALE = 0.7;
/** Text widths scale almost but not exactly with font size; keeps the widest label clear of the ellipsis. */
const FIT_SLACK = 2;

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: borderRadius.round, borderWidth: StyleSheet.hairlineWidth, padding: 4 },
  segment: { flex: 1, height: 40, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  segmentCompact: { height: 32, paddingHorizontal: spacing.xs },
  segmentWide: { flex: 2.4 },
  segmentOff: { borderColor: 'transparent' },
  label: { ...textStyles.action },
  labelCompact: { ...textStyles.caption, fontWeight: '600' },
  iconRow: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  iconLabel: { marginLeft: 4, flexShrink: 1 },
  /** Off-screen row that lays each label out at full size, unconstrained, to read its natural width. */
  measure: { position: 'absolute', top: 0, left: 0, width: 10000, height: 0, overflow: 'hidden', opacity: 0, flexDirection: 'row', alignItems: 'flex-start' },
});
