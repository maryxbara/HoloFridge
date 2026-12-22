/**
 * Profile v2 look for everything Profile opens (9 Oct): the sheets inside
 * `ProfileScreen` and the Settings pages (Privacy & data, Trainer, Product
 * rules, About, …). Nothing here is a new design token — radius, card, row and
 * eyebrow values are the ones `ProfileGroup` and the All settings page use.
 *
 * Behind the Profile v2 gate (`useProfileV2`). The sheets keep their JSX and
 * swap the StyleSheet (`{ ...styles, ...sheetV2 }`) plus the three inline
 * frames from `useSheetFrames`; flag off = the legacy values, untouched.
 */

import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { Button } from '@/components/ui/Button';
import { borderRadius, spacing, textStyles } from '@/theme';

/** Set by a Settings page so `SectionCard` / `SettingRow` render in the v2 look. */
export const SettingsV2Context = React.createContext(false);
/** True for the first row of a v2 card (no hairline above). */
export const RowFirstContext = React.createContext(false);

// ---------------------------------------------------------------------------
// Page header: back chevron, small eyebrow, title (the All settings title).
// ---------------------------------------------------------------------------

export interface SettingsPageHeaderProps {
  title: string;
  eyebrow?: string;
  onBack: () => void;
  backLabel: string;
  /** Optional action on the right (e.g. "+" on Product rules). */
  right?: React.ReactNode;
  testID?: string;
}

export const SettingsPageHeader: React.FC<SettingsPageHeaderProps> = ({ title, eyebrow, onBack, backLabel, right, testID = 'settings-page' }) => {
  const colors = useTheme().colors;
  return (
    <View style={styles.header} testID={`${testID}-header`}>
      <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID={`${testID}-back`}>
        <Ionicons name="chevron-back" size={24} color={colors.text} />
      </TouchableOpacity>
      <View style={styles.headerText}>
        {eyebrow ? (
          <FitText style={[styles.eyebrow, { color: colors.textTertiary }]} numberOfLines={1}>
            {eyebrow}
          </FitText>
        ) : null}
        <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} testID={`${testID}-title`}>
          {title}
        </FitText>
      </View>
      {right ?? null}
    </View>
  );
};

// ---------------------------------------------------------------------------
// Soft turquoise note card ("Your trainer never sees …").
// ---------------------------------------------------------------------------

export const NoteCard: React.FC<{ text: string; icon?: keyof typeof Ionicons.glyphMap; style?: StyleProp<ViewStyle>; testID?: string }> = ({ text, icon = 'information-circle-outline', style, testID }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  return (
    <View
      style={[styles.note, { backgroundColor: light ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)', borderColor: light ? 'rgba(50, 192, 181, 0.28)' : 'rgba(50, 192, 181, 0.32)' }, style]}
      testID={testID}
    >
      <Ionicons name={icon} size={16} color={colors.deepTurquoise} />
      <Text style={[styles.noteText, { color: colors.text }]}>{text}</Text>
    </View>
  );
};

// ---------------------------------------------------------------------------
// Danger action: the Profile "Log out" button (soft red outline).
// ---------------------------------------------------------------------------

export const DangerButton: React.FC<{ title: string; onPress: () => void; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle> }> = ({ title, onPress, disabled, loading, style }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  return (
    <View style={style}>
      <Button
        title={title}
        onPress={onPress}
        variant="ghost"
        size="medium"
        disabled={disabled}
        loading={loading}
        style={{ width: '100%', borderWidth: 1, borderColor: light ? 'rgba(255, 107, 107, 0.5)' : 'rgba(255, 107, 107, 0.4)' }}
        textStyle={{ color: colors.critical }}
      />
    </View>
  );
};

// ---------------------------------------------------------------------------
// "Pick one of N": the right control of an option row.
// Legacy = the turquoise checkmark on the selected row only (unchanged).
// v2 = 24pt circle: selected filled turquoise with a check, idle 1.5pt outline.
// ---------------------------------------------------------------------------

export const OptionCheck: React.FC<{ selected: boolean; v2: boolean; size?: number; testID?: string }> = ({ selected, v2, size = 20, testID }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  if (!v2) {
    return selected ? <Ionicons name="checkmark" size={size} color={colors.deepTurquoise} testID={testID} /> : null;
  }
  return (
    <View
      style={[
        styles.check,
        selected
          ? { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }
          : { borderColor: light ? 'rgba(0, 0, 0, 0.18)' : 'rgba(255, 255, 255, 0.28)' },
      ]}
      accessibilityState={{ selected }}
      testID={testID}
    >
      {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
    </View>
  );
};

// ---------------------------------------------------------------------------
// Inline frames the sheets need per colour scheme.
// ---------------------------------------------------------------------------

export function useSheetFrames(v2: boolean) {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  return React.useMemo(() => {
    const cardBorder = light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.1)';
    const cardBg = light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.06)';
    // Legacy option colours, verbatim from ProfileScreen (`accentSurface`).
    const accentSurface = light ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
    const tint = light ? 'rgba(50, 192, 181, 0.07)' : 'rgba(50, 192, 181, 0.12)';
    return {
      /** Extra frame on the sheet itself (card border). */
      sheetFrame: v2 ? { borderWidth: 1, borderColor: cardBorder } : null,
      /** The option list as a group card. */
      listFrame: v2 ? { borderColor: cardBorder, backgroundColor: cardBg } : null,
      /** One option row: soft tint when selected, hairline below. */
      optionFrame: (selected: boolean): ViewStyle =>
        v2
          ? { backgroundColor: selected ? tint : 'transparent', borderColor: 'transparent', borderBottomColor: colors.divider }
          : { backgroundColor: selected ? accentSurface : 'transparent', borderColor: selected ? colors.deepTurquoise : colors.divider },
      /** The Profile input field (All settings search). */
      inputFrame: v2 ? { backgroundColor: light ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)', borderColor: cardBorder } : null,
    };
  }, [v2, light, colors.divider, colors.deepTurquoise]);
}

// ---------------------------------------------------------------------------
// StyleSheet overrides for the ProfileScreen sheets. Keys mirror the legacy
// `styles` so `{ ...styles, ...sheetV2 }` is a drop-in.
// ---------------------------------------------------------------------------

const ROW: ViewStyle = {
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  minHeight: 56,
  paddingVertical: spacing.md,
  paddingHorizontal: spacing.base,
  borderRadius: 0,
  borderWidth: 0,
  borderBottomWidth: StyleSheet.hairlineWidth,
};

const LIST: ViewStyle = { borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden' };

const EYEBROW: TextStyle = { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' };

export const sheetV2 = StyleSheet.create({
  modalContent: { width: '100%', maxWidth: 400, borderRadius: borderRadius.large, padding: spacing.xl },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  modalTitle: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2, ...(Platform.OS === 'android' && { includeFontPadding: false }) },
  dietTypeList: LIST,
  dietTypeOption: ROW,
  dietTypeOptionText: { ...textStyles.cardTitle, flex: 1 },
  languageScrollList: { ...LIST, maxHeight: 350 },
  languageScrollContent: { gap: 0, paddingBottom: 0 },
  languageOption: ROW,
  languageOptionText: { ...textStyles.cardTitle },
  voiceOptionList: LIST,
  voiceOption: ROW,
  allergiesList: { ...LIST, maxHeight: 400, marginBottom: spacing.md },
  allergyOption: { ...ROW, justifyContent: 'flex-start', marginBottom: 0 },
  sheetGroupLabel: { ...EYEBROW, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  rowLabel: { ...textStyles.cardTitle },
  rowWithSwitch: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 56, paddingVertical: spacing.md, marginBottom: spacing.sm },
  budgetInputWrapper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: borderRadius.large, borderWidth: 1, paddingHorizontal: spacing.md, height: 46, marginBottom: spacing.sm },
  currencySymbolWrapper: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xs },
  countryFlag: { fontSize: 20, width: 34, height: 34, lineHeight: 34, textAlign: 'center', marginRight: spacing.md },
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
  headerText: { flex: 1, marginLeft: spacing.xs },
  eyebrow: { ...EYEBROW, marginBottom: 2 },
  title: { ...textStyles.h1, fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.base, borderRadius: borderRadius.large, borderWidth: 1, marginBottom: spacing.xl },
  noteText: { ...textStyles.caption, lineHeight: 18, flex: 1 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
