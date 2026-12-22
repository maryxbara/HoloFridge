/**
 * Use soon (Home v3, off by default): the products that end within the Fridge
 * widget's window, soonest first, at most three. Reads the inventory store
 * like the Fridge widget; no network of its own. Opens the Inventory page on
 * its expiring list.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { Card } from '@/components/ui/Card';
import { lineStyles } from '@/components/academy/home/lineCardStyles';
import { isFeatureEnabled } from '@/services/featureFlags';
import { getChatBubbleStyle } from '@/utils/glassmorphism';
import { useInventoryStore } from '@/store/useInventoryStore';
import { translateProductName } from '@/utils/productNameTranslation';
import { daysUntil } from '@/guide/expiringSoon';
import { borderRadius, spacing, textStyles } from '@/theme';
import { WidgetFrame, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';
import { EXPIRING_WINDOW_DAYS, expiringWithin } from './FridgeWidget';

const SHOWN = 3;
const RING = 38;

/** Days left as a ring that empties over a week: gold, red on the last day. */
const DaysRing: React.FC<{ days: number }> = ({ days }) => {
  const r = (RING - 4) / 2;
  const c = 2 * Math.PI * r;
  const left = Math.min(1, days / 7);
  const tone = days <= 1 ? '#E07A70' : '#D9C08A';
  return (
    <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }} testID="widget-use-soon-ring">
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke="rgba(150,150,150,0.18)" strokeWidth={2.5} fill="none" />
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={tone} strokeWidth={2.5} fill="none" strokeDasharray={`${c * Math.max(0.06, left)} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
      </Svg>
      <Text style={{ fontSize: 11, fontWeight: '600', color: tone }}>{days}d</Text>
    </View>
  );
};

export const UseSoonWidget: React.FC<{ size: WidgetSize; locked?: boolean; onSeePlans?: () => void }> = ({ size, locked, onSeePlans }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const items = useInventoryStore((s) => s.items);
  const isLoading = useInventoryStore((s) => s.isLoading);
  const soon = useMemo(() => expiringWithin(items, EXPIRING_WINDOW_DAYS), [items]);

  let status: WidgetStatus = 'data';
  if (locked) status = 'locked';
  else if (isLoading && items.length === 0) status = 'loading';
  else if (soon.length === 0) status = 'empty';

  const when = (expiry: string) => {
    const days = daysUntil(expiry);
    if (days === 0) return t('holoCards.expiring.expiresToday');
    if (days === 1) return t('holoCards.expiring.expiresTomorrow');
    return t('holoCards.expiring.daysLeft', { count: days });
  };

  if (isFeatureEnabled('coach_line') && (status === 'data' || status === 'empty')) {
    const eyebrow = t('widgets.names.use_soon');
    const title = soon.length ? t('widgets.use_soon.count', { count: soon.length }) : t('widgets.use_soon.clear');
    const meta = soon.length
      ? soon.slice(0, SHOWN).map((item) => translateProductName(item.name)).join(', ')
      : t('widgets.use_soon.empty');
    return (
      <TouchableOpacity
        onPress={() => WIDGET_LINKS.use_soon(navigation)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={[eyebrow, title, meta].join(', ')}
        testID="widget-use-soon"
      >
        <Card padding={spacing.base}>
          <View style={styles.lineRow}>
            <View style={[styles.tile, getChatBubbleStyle(colors.scheme === 'light'), { borderColor: colors.cardBorder }]}>
              <Ionicons name="time-outline" size={24} color={colors.textSecondary} />
            </View>
            <View style={lineStyles.body}>
              <Text style={[lineStyles.eyebrow, { color: colors.textSecondary }]} numberOfLines={1}>
                {eyebrow.toUpperCase()}
              </Text>
              <Text style={[lineStyles.title, { color: colors.text }]} numberOfLines={1} testID="widget-use-soon-title">
                {title}
              </Text>
              <Text style={[lineStyles.meta, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail" testID="widget-use-soon-meta">
                {meta}
              </Text>
            </View>
            {soon.length ? (
              <View style={[styles.open, { borderColor: colors.cardBorder }]} testID="widget-use-soon-open">
                <Text style={[styles.openText, { color: colors.text }]} numberOfLines={1}>
                  {t('home.academy.cta.open')}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>
      </TouchableOpacity>
    );
  }

  return (
    <WidgetFrame
      widgetKey="use_soon"
      size={size}
      status={status}
      empty={{ text: t('widgets.use_soon.empty') }}
      locked={{ requiredPlan: 'free', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={() => WIDGET_LINKS.use_soon(navigation)}
      testID="widget-use-soon"
    >
      {soon.slice(0, SHOWN).map((item, i) => {
        const days = Math.max(0, daysUntil(item.expiration_date!));
        return (
          // Board W (18 Nov 2026): Holo emoji on a glass tile and a ring that runs down with the days.
          <View key={item.id} style={[styles.row, i > 0 && { borderTopColor: colors.divider, borderTopWidth: StyleSheet.hairlineWidth }]} testID="widget-use-soon-row">
            <View style={[styles.emo, { borderColor: colors.cardBorder }]}>
              <HoloEmoji name={item.name} size={26} />
            </View>
            <View style={{ flex: 1, minWidth: 0, marginRight: spacing.sm }}>
              <Text style={[styles.name, { color: colors.text, marginRight: 0 }]} numberOfLines={1}>
                {translateProductName(item.name)}
              </Text>
              <Text style={[styles.when, { color: colors.textTertiary }]} numberOfLines={1}>
                {when(item.expiration_date!)}
              </Text>
            </View>
            <DaysRing days={days} />
          </View>
        );
      })}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: spacing.md },
  emo: { width: 40, height: 40, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.04)' },
  name: { ...textStyles.body, fontWeight: '600', flex: 1, marginRight: spacing.sm },
  when: { ...textStyles.caption },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: 56, height: 56, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center' },
  open: { height: 34, borderRadius: 17, paddingHorizontal: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  openText: { ...textStyles.action },
});
