/**
 * Home's fridge check (14 Dec 2026): on Sunday and Monday, and on any day once
 * a week has passed since the last check, one quiet card — "30 seconds. Your fridge, true again." — opening
 * the FridgeCheck screen. Hidden for the week by its ×, gone once done.
 * Renders nothing on other days or with fewer than three products to check.
 */

import { HOME_GAP } from '@/theme/spacing';
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { useInventoryStore } from '@/store/useInventoryStore';
import { spacing, textStyles } from '@/theme';
import { cardVisible, checkItems } from '@/fridgecheck/check';
import { useFridgeCheckStore } from '@/fridgecheck/useFridgeCheckStore';

/** The Academy's turquoise tint and border, kept local so Home does not load the lesson kit. */
const TURQUOISE_TINT = 'rgba(50, 192, 181, 0.10)';
const TURQUOISE_BORDER = 'rgba(50, 192, 181, 0.55)';

export const FridgeCheckCard: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const items = useInventoryStore((s) => s.items);
  const doneWeek = useFridgeCheckStore((s) => s.doneWeek);
  const hiddenWeek = useFridgeCheckStore((s) => s.hiddenWeek);
  const lastDoneAt = useFridgeCheckStore((s) => s.lastDoneAt);
  const hiddenUntil = useFridgeCheckStore((s) => s.hiddenUntil);
  const hide = useFridgeCheckStore((s) => s.hide);

  const count = useMemo(() => checkItems(items ?? []).length, [items]);
  if (!cardVisible({ doneWeek, hiddenWeek, lastDoneAt, hiddenUntil }, count)) return null;
  const sunday = new Date().getDay() === 0 || new Date().getDay() === 1;

  const open = () => navigation.navigate('FridgeCheck');

  return (
    <TouchableOpacity onPress={open} activeOpacity={0.85} accessibilityRole="button" testID="home-fridge-check" style={styles.wrap}>
      <Card padding={spacing.base}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: TURQUOISE_TINT, borderColor: TURQUOISE_BORDER }]}>
            <Ionicons name="swap-horizontal-outline" size={20} color={colors.deepTurquoise} />
          </View>
          <View style={styles.copy}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t(sunday ? 'fridgeCheck.eyebrow' : 'fridgeCheck.eyebrow_week')}</Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{t('fridgeCheck.card_title')}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{t('fridgeCheck.card_body', { count })}</Text>
          </View>
          <TouchableOpacity
            onPress={() => hide()}
            accessibilityRole="button"
            accessibilityLabel={t(sunday ? 'fridgeCheck.card_hide' : 'fridgeCheck.card_hide_today')}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            testID="home-fridge-check-hide"
          >
            <Ionicons name="close" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </Card>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: HOME_GAP },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  copy: { flex: 1, gap: 2, marginRight: spacing.sm },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 1.6, textTransform: 'uppercase' },
  title: { ...textStyles.cardTitle },
  body: { ...textStyles.caption },
});
