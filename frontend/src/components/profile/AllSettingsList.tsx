/**
 * "All settings" (docs/mockups/profile/profile-v3-04-all-settings): opens in
 * place of the Profile page, inside the tab — back chevron + "All settings",
 * a "Search settings" field, then every setting grouped in the Profile's
 * eyebrow + card + row style. Rows are data; the Profile screen keeps the
 * handlers (its modals stay mounted, so a row opens the same editor as before).
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { GroupCard, GroupEyebrow, GroupRow } from './ProfileGroup';

export interface SettingsRowSpec {
  id: string;
  label: string;
  value?: string;
  valueColor?: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  switchValue?: boolean;
  onSwitch?: (next: boolean) => void;
  /** Keywords the search also matches (e.g. the legacy label). */
  keywords?: readonly string[];
}

export interface SettingsGroupSpec {
  key: string;
  label: string;
  rows: readonly SettingsRowSpec[];
}

/** Groups with only the rows whose label, value or keywords contain the query; empty groups drop out. */
export function filterGroups(groups: readonly SettingsGroupSpec[], query: string): SettingsGroupSpec[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...groups];
  const hit = (r: SettingsRowSpec) => [r.label, r.value ?? '', ...(r.keywords ?? [])].some((s) => s.toLowerCase().includes(q));
  return groups.map((g) => ({ ...g, rows: g.rows.filter(hit) })).filter((g) => g.rows.length > 0);
}

export interface AllSettingsListProps {
  groups: readonly SettingsGroupSpec[];
  query: string;
  onQuery: (q: string) => void;
  onBack: () => void;
  /** Rendered under the groups (the log-out button). */
  footer?: React.ReactNode;
  /** The Profile tab's scroll ref, so tapping the active Profile tab again scrolls this list to top too. */
  scrollRef?: React.Ref<ScrollView>;
}

export const AllSettingsList: React.FC<AllSettingsListProps> = ({ groups, query, onQuery, onBack, footer, scrollRef }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const visible = filterGroups(groups, query);
  return (
    <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" testID="all-settings">
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="all-settings-back">
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} testID="all-settings-title">
          {t('profileV2.allSettings.title')}
        </Text>
      </View>

      <View style={[styles.search, { backgroundColor: light ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)', borderColor: colors.cardBorder }]}>
        <Ionicons name="search" size={16} color={colors.textTertiary} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder={t('profileV2.allSettings.search')}
          placeholderTextColor={colors.textTertiary}
          style={[styles.searchInput, { color: colors.text }]}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel={t('profileV2.allSettings.search')}
          testID="all-settings-search"
        />
      </View>

      {visible.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textTertiary }]} testID="all-settings-empty">
          {t('profileV2.allSettings.empty', { query: query.trim() })}
        </Text>
      ) : (
        visible.map((g) => (
          <View key={g.key} testID={`all-settings-group-${g.key}`}>
            <GroupEyebrow label={g.label} />
            <GroupCard>
              {g.rows.map((r, i) => (
                <GroupRow
                  key={r.id}
                  label={r.label}
                  value={r.value}
                  valueColor={r.valueColor}
                  icon={r.icon}
                  first={i === 0}
                  onPress={r.onPress}
                  switchValue={r.switchValue}
                  onSwitch={r.onSwitch}
                  testID={`all-settings-row-${r.id}`}
                  tourAnchorId={r.id === 'product_rules' ? 'profile.productSizesRow' : undefined}
                />
              ))}
            </GroupCard>
          </View>
        ))
      )}
      {query.trim() ? null : footer}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm, paddingBottom: 120 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
  title: { ...textStyles.h1, fontSize: 28, fontWeight: '700', letterSpacing: -0.4, marginLeft: spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.large, paddingHorizontal: spacing.md, height: 46, marginBottom: spacing.xl },
  searchInput: { ...textStyles.body, flex: 1, marginLeft: spacing.sm, paddingVertical: 0 },
  empty: { ...textStyles.caption, textAlign: 'center', marginTop: spacing['2xl'] },
});
