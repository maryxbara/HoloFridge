/**
 * The two row primitives every Profile surface is built from. Moved verbatim
 * out of `ProfileScreen.tsx` in S11 so the Privacy & data and About subroutes
 * render identically to the rows they came from; no value changed.
 */

import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { GroupCard, GroupEyebrow, GroupRow } from '@/components/profile/ProfileGroup';
import { RowFirstContext, SettingsV2Context } from '@/components/profile/SettingsSheet';

interface SectionCardProps {
  title: string;
  children: React.ReactNode;
  onPress?: () => void;
}

export const SectionCard: React.FC<SectionCardProps> = ({ title, children, onPress }) => {
  const theme = useTheme();
  const shadowStyles = theme.shadows;
  const v2 = React.useContext(SettingsV2Context);

  if (v2) {
    // Profile v2 (9 Oct): eyebrow above a group card; the first row has no hairline.
    const rows = React.Children.toArray(children);
    return (
      <View>
        <GroupEyebrow label={title} />
        <GroupCard>
          {rows.map((child, i) => (
            <RowFirstContext.Provider key={i} value={i === 0}>
              {child}
            </RowFirstContext.Provider>
          ))}
        </GroupCard>
      </View>
    );
  }

  return (
    <Card style={[styles.sectionCard, shadowStyles.level1]} padding={spacing.lg}>
      {onPress ? (
        <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text, marginBottom: 0 }]}>{title}</Text>
          <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      ) : (
        <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>{title}</Text>
      )}
      {children}
    </Card>
  );
};

export interface SettingRowProps {
  label: string;
  /** Optional second line under the label (S20 "Included in" rows). */
  subtitle?: string;
  value?: string;
  valueColor?: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Replaces the Ionicons glyph inside the bubble (e.g. the Holo hologram). */
  iconNode?: React.ReactNode;
  badge?: string;
  info?: React.ReactNode;
  /** v2 only: the row opens something, so it ends in a chevron. Legacy rows ignore it. */
  chevron?: boolean;
  testID?: string;
}

export const SettingRow: React.FC<SettingRowProps> = ({ label, subtitle, value, valueColor, icon, iconNode, badge, info, chevron, testID }) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const iconSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const v2 = React.useContext(SettingsV2Context);
  const first = React.useContext(RowFirstContext);

  if (v2) {
    return (
      <GroupRow
        label={badge ? `${label} ${badge}` : label}
        subtitle={subtitle}
        value={value}
        valueColor={valueColor}
        icon={icon}
        iconNode={iconNode}
        control={info ?? (chevron ? 'chevron' : 'none')}
        first={first}
        testID={testID}
      />
    );
  }

  return (
    <View style={styles.settingRow} testID={testID}>
      <View style={[styles.settingIcon, { backgroundColor: iconSurface }]}>
        {iconNode ?? <Ionicons name={icon} size={18} color={colors.deepTurquoise} />}
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <FitText style={[styles.rowLabel, { color: colors.text, flexShrink: 1 }]} numberOfLines={2}>
            {label}
          </FitText>
          {badge && <Text style={styles.badge}>{badge}</Text>}
        </View>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value && (
        <Text
          style={[styles.rowValue, { color: valueColor || colors.textSecondary }]}
          numberOfLines={1}
        >
          {value}
        </Text>
      )}
      {info && <View style={{ marginLeft: spacing.sm }}>{info}</View>}
    </View>
  );
};

const styles = StyleSheet.create({
  sectionCard: {
    borderRadius: 24,
    marginBottom: spacing['2xl'],
    overflow: 'hidden',
  },
  sectionTitle: {
    ...textStyles.h2,
    fontSize: 22,
    marginBottom: spacing.xl,
    fontWeight: '600',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingVertical: spacing.xs,
  },
  settingIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.base,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: 'rgba(50, 192, 181, 0.1)',
  },
  rowLabel: {
    ...textStyles.bodyLarge,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  rowSubtitle: {
    ...textStyles.caption,
    marginTop: 2,
  },
  rowValue: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
    marginLeft: spacing.sm,
    maxWidth: 150,
  },
  badge: {
    fontSize: 14,
    marginLeft: spacing.xs,
  },
});
