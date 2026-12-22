/**
 * The month behind Home's savings ring (H4): the total, then every item
 * rescued this month, latest first, each with its value. Estimated values
 * carry "≈" and the footnote says how they are estimated. Read-only.
 */

import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { FitText } from '@/components/ui/FitText';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import { intlLocale } from '@/i18n/intlLocale';
import { translateProductName } from '@/utils/productNameTranslation';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { formatMoney } from '@/savings/savings';
import { useSavingsStore } from '@/savings/useSavingsStore';

export const SavingsMonthScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const focused = useSafeIsFocused();
  const currency = useUserCurrency();
  const month = useSavingsStore((s) => s.month);
  const status = useSavingsStore((s) => s.status);
  const load = useSavingsStore((s) => s.load);

  useEffect(() => {
    if (focused) void load(currency);
  }, [focused, currency, load]);

  const locale = intlLocale(i18n.language);
  const monthName = new Date().toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const money = (v: number, estimated: boolean) => (estimated ? t('common.approx', { amount: formatMoney(v, currency, { whole: false }) }) : formatMoney(v, currency, { whole: false }));
  const name = (raw: string) => {
    try {
      return translateProductName(raw);
    } catch {
      return raw;
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={12} testID="savings-month-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1}>
              {monthName.toUpperCase()}
            </Text>
            <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {t('home.savings.month_title')}
            </FitText>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="savings-month">
          {status === 'error' && !month ? (
            <Text style={[styles.quiet, { color: colors.textSecondary }]}>{t('home.savings.error')}</Text>
          ) : month ? (
            <>
              <FitText style={[styles.total, { color: colors.text }]} numberOfLines={1} testID="savings-month-total">
                {month.estimated ? t('common.approx', { amount: formatMoney(month.total, currency, { whole: false }) }) : formatMoney(month.total, currency, { whole: false })}
              </FitText>
              <Text style={[styles.lead, { color: colors.textSecondary }]}>{t('home.savings.rescued', { count: month.count })}</Text>
              {/* 14 Dec 2026: what went in the bin sits under what was kept, so both are seen together. */}
              {month.thrown > 0 ? (
                <View style={[styles.thrown, { borderColor: colors.cardBorder, backgroundColor: colors.card }]} testID="savings-month-thrown">
                  <Text style={[styles.thrownLabel, { color: colors.textSecondary }]}>{t('home.savings.thrown', { count: month.thrown })}</Text>
                  <Text style={[styles.thrownAmount, { color: colors.text }]}>{money(month.thrownValue, month.thrownEstimated)}</Text>
                </View>
              ) : null}

              {month.items.length > 0 ? (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                  {month.items.map((it, i) => (
                    <View key={it.key} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]}>
                      <View style={styles.rowText}>
                        <Text style={[styles.rowLabel, { color: colors.text }]} numberOfLines={1}>
                          {name(it.name)}
                        </Text>
                        <Text style={[styles.rowSub, { color: colors.textTertiary }]}>{new Date(it.at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</Text>
                      </View>
                      <Text style={[styles.rowAmount, { color: it.estimated ? colors.textSecondary : colors.deepTurquoise }]}>{money(it.value, it.estimated)}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <>
                  <Text style={[styles.quiet, { color: colors.textSecondary }]}>{t('home.savings.empty')}</Text>
                  <View style={styles.action}>
                    <Button title={t('rescue.home.action')} onPress={() => navigation.navigate('RescueMission')} />
                  </View>
                </>
              )}

              {month.estimated || month.thrownEstimated ? <Text style={[styles.footnote, { color: colors.textTertiary }]}>{t('home.savings.info_line')}</Text> : null}
              <Text style={[styles.footnote, { color: colors.textTertiary }]}>{t('home.savings.info_rule')}</Text>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm, marginRight: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.xl, paddingBottom: 140 },
  total: { ...textStyles.display, letterSpacing: -0.6 },
  lead: { ...textStyles.body, marginTop: spacing.xs },
  thrown: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: borderRadius.large, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, marginTop: spacing.lg },
  thrownLabel: { ...textStyles.body, flex: 1, marginRight: spacing.md },
  thrownAmount: { ...textStyles.body, fontWeight: '600' },
  quiet: { ...textStyles.body, marginTop: spacing.xl },
  action: { marginTop: spacing.lg },
  card: { borderRadius: borderRadius.large, borderWidth: 1, marginTop: spacing.xl, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 56 },
  rowText: { flex: 1, marginRight: spacing.md },
  rowLabel: { ...textStyles.bodyLarge },
  rowSub: { ...textStyles.caption, marginTop: 2 },
  rowAmount: { ...textStyles.body, fontWeight: '600' },
  footnote: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.lg },
});
