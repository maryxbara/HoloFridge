/**
 * Fridge widget (A4, S15 Part C2 — reference `home-widgets.jpg`): the big
 * product count, then three stats: expiring soon, past date, and the freezer
 * count. Nothing else goes in this widget — the Family chip was removed
 * (Mariia, 9 Oct); whether a shared fridge is on is shown on the Inventory page. Reads the inventory store
 * the Home / Inventory screen fills; no network of its own. Opens the
 * Inventory page. What is about to expire is said by the widget's Holo
 * (`guide/expiringSoon.ts`), not by a chip (Mariia, 8 Oct).
 *
 * "Saved this month" (Home H3, Dec 2026) is the SavingsRing on top: rescued
 * items this month, valued at the user's own prices or, labelled with "≈",
 * at typical prices (savings/savings.ts).
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { spacing, textStyles } from '@/theme';
import { WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';

export const EXPIRING_WINDOW_DAYS = 3;

export function expiringWithin(items: readonly InventoryItem[], days: number, now: Date = new Date()): InventoryItem[] {
  const limit = now.getTime() + days * 86_400_000;
  return items
    .filter((i) => i.expiration_date && !Number.isNaN(Date.parse(i.expiration_date)) && Date.parse(i.expiration_date) <= limit && Date.parse(i.expiration_date) >= startOfDay(now))
    .sort((a, b) => Date.parse(a.expiration_date!) - Date.parse(b.expiration_date!));
}

export function pastDate(items: readonly InventoryItem[], now: Date = new Date()): InventoryItem[] {
  const start = startOfDay(now);
  return items.filter((i) => i.expiration_date && !Number.isNaN(Date.parse(i.expiration_date)) && Date.parse(i.expiration_date) < start);
}

function startOfDay(now: Date): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export interface FridgeWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
}

/** The savings ring, required lazily: it reads the account's rows (Supabase), which this widget's own tests run without. */
const SavingsRingSlot: React.FC = () => {
  let Ring: React.FC | null = null;
  try {
    Ring = (require('@/components/savings/SavingsRing') as typeof import('@/components/savings/SavingsRing')).SavingsRing;
  } catch {
    Ring = null;
  }
  return Ring ? <Ring /> : null;
};

export const FridgeWidget: React.FC<FridgeWidgetProps> = ({ size, locked, onSeePlans, holo }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const items = useInventoryStore((s) => s.items);
  const isLoading = useInventoryStore((s) => s.isLoading);
  const error = useInventoryStore((s) => s.error);

  const expiring = useMemo(() => expiringWithin(items, EXPIRING_WINDOW_DAYS), [items]);
  const past = useMemo(() => pastDate(items), [items]);
  const frozen = useMemo(() => items.filter((i) => i.location === 'freezer').length, [items]);

  let status: WidgetStatus = 'data';
  if (locked) status = 'locked';
  else if (isLoading && items.length === 0) status = 'loading';
  else if (error && items.length > 0) status = 'error';
  else if (items.length === 0) status = 'empty';

  return (
    <WidgetFrame
      widgetKey="fridge"
      size={size}
      status={status}
      empty={{ title: t('widgets.fridge.empty_title'), text: t('widgets.fridge.empty_line'), actionLabel: t('widgets.fridge.add'), onAction: () => navigation.navigate('AddItem') }}
      locked={{ requiredPlan: 'free', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={() => WIDGET_LINKS.fridge(navigation)}
      holo={holo}
      testID="widget-fridge"
    >
      {/* Home H3: this month's savings lead the Fridge card, so Edit Home moves them together. */}
      {size === 'large' && status === 'data' ? <SavingsRingSlot /> : null}
      <View style={styles.countRow}>
        <Text style={[styles.count, { color: colors.text }]} testID="widget-fridge-count">
          {t('widgets.fridge.products', { count: items.length })}
        </Text>
        {size === 'large' ? <Text style={[styles.overview, { color: colors.textTertiary }]}>{t('widgets.fridge.overview')}</Text> : null}
      </View>

      {size === 'large' ? (
        <View style={styles.stats}>
          <Stat value={expiring.length} label={t('widgets.fridge.stat_expiring')} colors={colors} />
          <Stat value={past.length} label={t('widgets.fridge.stat_past')} colors={colors} />
          <Stat value={frozen} label={t('widgets.fridge.stat_frozen')} colors={colors} />
        </View>
      ) : null}
    </WidgetFrame>
  );
};

// One word per line and the font shrinks before a word would break ("ПРОСРОЧЕ / НО", 8 Oct).
const Stat: React.FC<{ value: number; label: string; colors: { text: string; textTertiary: string } }> = ({ value, label, colors }) => {
  const words = label.trim().toUpperCase().split(/\s+/);
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.textTertiary }]} numberOfLines={words.length} adjustsFontSizeToFit minimumFontScale={0.7}>
        {words.join('\n')}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  countRow: { flexDirection: 'row', alignItems: 'baseline' },
  count: { ...textStyles.h2, fontWeight: '700' },
  overview: { ...textStyles.caption, marginLeft: spacing.sm },
  // sm was the (now removed) chip row's top margin; stats sit where they did without a chip.
  stats: { flexDirection: 'row', marginTop: spacing.sm + spacing.md },
  // Columns size to their label (reference: EXPIRING SOON · PAST DATE · …), nothing truncates;
  // long labels (ru "СКОРО ИСТЕКАЮТ") wrap to a second line instead of an ellipsis (8 Oct).
  stat: { flex: 1, marginRight: spacing.lg },
  statValue: { ...textStyles.h3, fontWeight: '600' },
  statLabel: { ...textStyles.micro, letterSpacing: 1, marginTop: 2 },
});
