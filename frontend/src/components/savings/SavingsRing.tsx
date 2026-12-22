/**
 * The savings ring at the top of the Fridge card (Home H3): "≈ 38€ saved ·
 * December", "12 items rescued · 2 expire tomorrow". The ring's arc is the
 * share of this month's ending items that were rescued rather than thrown
 * away; its centre is the rescued count. Tapping opens the month (SavingsMonth).
 * "≈" and the small (i) appear whenever part of the figure is estimated from
 * typical prices; the (i) explains it in a calm sheet.
 *
 * It sits inside the Fridge widget, so Edit Home moves it with the Fridge card.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { daysLeft } from '@/rescue/mission';
import { isSharedProductId } from '@/utils/productPermissions';
import { intlLocale } from '@/i18n/intlLocale';
import { borderRadius, spacing, textStyles } from '@/theme';
import { formatMoney, ringShare } from '@/savings/savings';
import { useSavingsStore } from '@/savings/useSavingsStore';

const SIZE = 56;
const STROKE = 5;

/** Own fridge items with a date `days` from today (1 = tomorrow). */
export function endingIn(items: readonly InventoryItem[], days: number, now: Date = new Date()): number {
  return items.filter((i) => i.location !== 'freezer' && !isSharedProductId(i.id) && Number(i.quantity) > 0 && daysLeft(i.expiration_date, now) === days).length;
}

export const SavingsRing: React.FC<{ testID?: string }> = ({ testID = 'savings-ring' }) => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors, shadows } = useTheme();
  const light = colors.scheme === 'light';
  const focused = useSafeIsFocused();
  const currency = useUserCurrency();
  const items = useInventoryStore((s) => s.items);
  const month = useSavingsStore((s) => s.month);
  const status = useSavingsStore((s) => s.status);
  const load = useSavingsStore((s) => s.load);
  const [info, setInfo] = useState(false);

  useEffect(() => {
    if (focused) void load(currency);
  }, [focused, currency, load]);

  const tomorrow = useMemo(() => endingIn(items, 1), [items]);
  const today = useMemo(() => endingIn(items, 0), [items]);
  if (status === 'error' || !month) return null;

  const monthName = new Date().toLocaleDateString(intlLocale(i18n.language), { month: 'long' });
  const amount = formatMoney(month.total, currency);
  // Items first, money second (7 Dec 2026): the count is a fact; the amount is
  // an estimate whenever typical prices fill in, and is labelled "≈" with ⓘ.
  const rescued = t('home.savings.rescued', { count: month.count });
  const headline = `${rescued} · ${monthName.charAt(0).toUpperCase() + monthName.slice(1)}`;
  const money = month.total > 0 ? t('home.savings.saved_short', { amount: month.estimated ? t('common.approx', { amount }) : amount }) : null;
  const soon = tomorrow > 0 ? t('home.savings.expire_tomorrow', { count: tomorrow }) : today > 0 ? t('home.savings.expire_today', { count: today }) : null;
  const sub = [money, soon].filter(Boolean).join(' · ') || rescued;
  const r = (SIZE - STROKE) / 2;
  const c = 2 * Math.PI * r;
  const share = ringShare(month);

  return (
    <>
      <TouchableOpacity
        onPress={() => navigation.navigate('SavingsMonth')}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={`${headline}. ${sub}`}
        style={[styles.row, { borderBottomColor: colors.divider }]}
        testID={testID}
      >
        <View style={{ width: SIZE, height: SIZE }}>
          <Svg width={SIZE} height={SIZE}>
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={colors.cardBorder} strokeWidth={STROKE} fill="none" />
            {share > 0 ? (
              <Circle
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={r}
                stroke={colors.deepTurquoise}
                strokeWidth={STROKE}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${c} ${c}`}
                strokeDashoffset={c * (1 - share)}
                rotation={-90}
                origin={`${SIZE / 2}, ${SIZE / 2}`}
              />
            ) : null}
          </Svg>
          <View style={styles.center} pointerEvents="none">
            <Text style={[styles.count, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {month.count}
            </Text>
          </View>
        </View>
        <View style={styles.text}>
          <View style={styles.headRow}>
            <Text style={[styles.headline, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} testID={`${testID}-amount`}>
              {headline}
            </Text>
            {month.estimated ? (
              <TouchableOpacity onPress={() => setInfo(true)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('home.savings.info_title')} testID={`${testID}-info`}>
                <Ionicons name="information-circle-outline" size={16} color={colors.textTertiary} style={styles.info} />
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={[styles.sub, { color: colors.textTertiary }]} numberOfLines={2} testID={`${testID}-sub`}>
            {sub}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={14} color={colors.textTertiary} />
      </TouchableOpacity>

      <Modal visible={info} transparent animationType="fade" onRequestClose={() => setInfo(false)} statusBarTranslucent={Platform.OS === 'android'}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setInfo(false)} testID={`${testID}-info-overlay`}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[styles.sheet, { backgroundColor: colors.surface, borderWidth: 1, borderColor: light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.1)', ...shadows.level2 }]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>{t('home.savings.info_title')}</Text>
              <TouchableOpacity onPress={() => setInfo(false)} accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={12}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.sheetLine, { color: colors.textSecondary }]}>{t('home.savings.info_line')}</Text>
            <Text style={[styles.sheetLine, { color: colors.textSecondary }]}>{t('home.savings.info_rule')}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingBottom: spacing.md, marginBottom: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  count: { ...textStyles.body, fontWeight: '600' },
  text: { flex: 1, marginLeft: spacing.md, marginRight: spacing.sm },
  headRow: { flexDirection: 'row', alignItems: 'center' },
  headline: { ...textStyles.bodyLarge, fontWeight: '600', letterSpacing: -0.2, flexShrink: 1 },
  info: { marginLeft: spacing.xs },
  sub: { ...textStyles.caption, marginTop: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'center', alignItems: 'center', padding: spacing['2xl'] },
  sheetLine: { ...textStyles.body, marginBottom: spacing.md },
  // The settings sheets' card (SettingsSheet sheetV2), without pulling in the settings screen.
  sheet: { width: '100%', maxWidth: 400, borderRadius: borderRadius.large, padding: spacing.xl },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  sheetTitle: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2, flex: 1, marginRight: spacing.md },
});
