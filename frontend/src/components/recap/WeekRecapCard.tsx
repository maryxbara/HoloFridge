/**
 * The Sunday recap on Home (design A, 23 Nov 2026, Mariia): a glass card with
 * a turquoise hairline along the top edge and a soft glow behind Holo, the
 * eyebrow "Your week" with the date range under it, the week's home dinners
 * on a ring, rescued / thrown away / kept in quiet tiles, Holo's line with a
 * turquoise accent bar, one wide button and a round ×. A quiet week (nothing
 * to show) is design C: Holo says the one line in a speech card. Takes the
 * Today with Holo card's place while it shows.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import i18n from '@/i18n';
import { intlLocale } from '@/i18n/intlLocale';
import { FitText } from '@/components/ui/FitText';
import { Button } from '@/components/ui/Button';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { LineIcon } from '@/components/lux/LineIcon';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { KcalRing } from '@/widgets/KcalRing';
import { parseDay } from '@/checkin/checkin';
import { formatPrice } from '@/utils/currencyConversion';
import { translateProductName } from '@/utils/productNameTranslation';
import { WEEK_DAYS, type WeekRecap } from '@/recap/recap';

const TEAL = '#2EC4B6';

export interface WeekRecapCardProps {
  recap: WeekRecap;
  currency: string;
  onOpenJar: () => void;
  onClose: () => void;
  testID?: string;
}

function weekRange(start: string, end: string): string {
  const locale = intlLocale(i18n.language);
  const day = (d: string) => parseDay(d).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  return `${day(start)} – ${day(end)}`;
}

export const WeekRecapCard: React.FC<WeekRecapCardProps> = ({ recap, currency, onOpenJar, onClose, testID = 'home-recap' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const line = t(recap.line.key, recap.line.item ? { item: translateProductName(recap.line.item) } : undefined);
  const stats = recap.stats;
  const range = weekRange(recap.week.start, recap.week.end);

  const ink = light ? '#141615' : '#F2F1EC';
  const muted = light ? '#6F7572' : '#8A918E';
  const faint = light ? '#7A7F7B' : '#6F7773';
  const tileBg = light ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.035)';
  const tileBorder = light ? '#E6E2D9' : 'rgba(255,255,255,0.06)';
  const cardBorder = light ? '#E6E2D9' : 'rgba(255,255,255,0.10)';
  const gradient = light ? (['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.80)', 'rgba(46,196,182,0.06)'] as const) : (['rgba(255,255,255,0.075)', 'rgba(255,255,255,0.025)', 'rgba(46,196,182,0.05)'] as const);

  const closeRound = (
    <Pressable
      onPress={onClose}
      style={[styles.round, { borderColor: light ? '#E1DDD3' : 'rgba(255,255,255,0.14)', backgroundColor: light ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.04)' }]}
      accessibilityRole="button"
      accessibilityLabel={t('common.close')}
      hitSlop={6}
      testID={`${testID}-close`}
    >
      <LineIcon name="close" size={16} color={light ? '#4A4F4C' : '#CFD3D1'} />
    </Pressable>
  );

  return (
    <View style={[styles.card, { borderColor: cardBorder }, light ? styles.cardLight : styles.cardDark]} testID={testID}>
      <LinearGradient colors={[...gradient]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {/* The turquoise hairline along the top edge. */}
      <LinearGradient colors={['rgba(46,196,182,0)', TEAL, 'rgba(46,196,182,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.hairline} pointerEvents="none" />
      {/* The glow behind Holo, top right. */}
      <View style={[styles.glow, { opacity: light ? 0.55 : 0.8 }]} pointerEvents="none" />

      <View style={styles.header}>
        <View style={styles.headerText}>
          <FitText style={[styles.eyebrow, { color: TEAL }]} numberOfLines={1} testID={`${testID}-eyebrow`}>
            {t('home.recap.eyebrow_short')}
          </FitText>
          <Text style={[styles.range, { color: muted }]} numberOfLines={1} testID={`${testID}-range`}>
            {range}
          </Text>
        </View>
        {recap.quiet ? null : (
          <View style={styles.holoRing}>
            <HoloDisc size={40} />
          </View>
        )}
      </View>

      {recap.quiet ? (
        <View style={[styles.speech, { backgroundColor: light ? 'rgba(46,196,182,0.08)' : 'rgba(46,196,182,0.07)', borderColor: light ? 'rgba(46,196,182,0.28)' : 'rgba(46,196,182,0.18)' }]} testID={`${testID}-speech`}>
          <HoloDisc size={34} />
          <Text style={[styles.speechLine, { color: ink }]} testID={`${testID}-line`}>
            {line}
          </Text>
        </View>
      ) : null}

      {recap.dinners !== null ? (
        <View style={styles.dinners} accessible accessibilityLabel={t('home.recap.ring_label', { count: recap.dinners })} testID={`${testID}-dinners`}>
          <View style={styles.ringWrap}>
            <KcalRing eaten={recap.dinners} target={WEEK_DAYS} size={88} strokeWidth={6} />
          </View>
          <View style={styles.dinnersText}>
            <Text style={[styles.dinnersTitle, { color: ink }]} numberOfLines={1}>
              {t('home.recap.dinners')}
            </Text>
            <Text style={[styles.dinnersSub, { color: muted }]}>{t('home.recap.from_checkins')}</Text>
          </View>
        </View>
      ) : null}

      {stats ? (
        <View style={styles.stats} testID={`${testID}-stats`}>
          <View style={[styles.stat, { backgroundColor: tileBg, borderColor: tileBorder }]} testID={`${testID}-rescued`}>
            <Text style={[styles.statValue, { color: TEAL }]}>{stats.rescued}</Text>
            <FitText style={[styles.statLabel, { color: faint }]} numberOfLines={1}>
              {t('home.recap.rescued')}
            </FitText>
          </View>
          <View style={[styles.stat, { backgroundColor: tileBg, borderColor: tileBorder }]} testID={`${testID}-thrown`}>
            <Text style={[styles.statValue, { color: ink }]}>{stats.thrown}</Text>
            <FitText style={[styles.statLabel, { color: faint }]} numberOfLines={1}>
              {t('home.recap.thrown')}
            </FitText>
          </View>
          {stats.kept !== null ? (
            <View style={[styles.stat, { backgroundColor: tileBg, borderColor: tileBorder }]} testID={`${testID}-kept`}>
              <FitText style={[styles.statValue, { color: ink }]} numberOfLines={1}>
                {formatPrice(stats.kept, currency)}
              </FitText>
              <FitText style={[styles.statLabel, { color: faint }]} numberOfLines={1}>
                {t('home.recap.kept')}
              </FitText>
            </View>
          ) : null}
        </View>
      ) : null}

      {recap.quiet ? null : (
        <View style={styles.lineRow}>
          <LinearGradient colors={[TEAL, 'rgba(46,196,182,0.15)']} style={styles.bar} pointerEvents="none" />
          <Text style={[styles.line, { color: ink }]} testID={`${testID}-line`}>
            {line}
          </Text>
        </View>
      )}

      <View style={styles.actions}>
        {!recap.quiet ? (
          <View style={styles.primary}>
            <Button title={t('home.recap.open_jar')} onPress={onOpenJar} />
          </View>
        ) : (
          <View style={styles.primary} />
        )}
        {closeRound}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 28, borderWidth: 1, padding: 22, paddingBottom: 20, marginBottom: spacing.md, overflow: 'hidden' },
  cardDark: { backgroundColor: 'rgba(18,22,21,0.9)' },
  cardLight: { backgroundColor: '#FBFAF7' },
  hairline: { position: 'absolute', top: 0, left: 22, right: 22, height: 1 },
  glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, right: -110, top: -120, backgroundColor: 'rgba(46,196,182,0.14)' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerText: { flex: 1, marginRight: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2.6, textTransform: 'uppercase' },
  range: { fontSize: 12, marginTop: 4, letterSpacing: 0.2 },
  holoRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(46,196,182,0.35)', backgroundColor: 'rgba(46,196,182,0.08)', alignItems: 'center', justifyContent: 'center', shadowColor: TEAL, shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  speech: { marginTop: 18, padding: 16, paddingHorizontal: 18, borderRadius: 20, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  speechLine: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '500', letterSpacing: -0.15 },
  dinners: { flexDirection: 'row', alignItems: 'center', marginTop: 22 },
  ringWrap: { width: 88, height: 88, alignItems: 'center', justifyContent: 'center' },
  dinnersText: { flex: 1, marginLeft: 18 },
  dinnersTitle: { fontSize: 24, fontWeight: '600', letterSpacing: -0.5, lineHeight: 28 },
  dinnersSub: { fontSize: 13.5, marginTop: 5, lineHeight: 18 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stat: { flex: 1, borderRadius: 18, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 16 },
  statValue: { fontSize: 26, fontWeight: '600', letterSpacing: -0.8, lineHeight: 30 },
  statLabel: { fontSize: 10.5, letterSpacing: 1.6, textTransform: 'uppercase', fontWeight: '600', marginTop: 8 },
  lineRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12, marginTop: 20 },
  bar: { width: 2, borderRadius: 2, marginTop: 2 },
  line: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '500', letterSpacing: -0.15 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22 },
  primary: { flex: 1 },
  round: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
