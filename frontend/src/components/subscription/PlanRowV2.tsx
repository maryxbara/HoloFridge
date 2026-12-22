/**
 * Plans v2 (1 Dec 2026, Mariia: "plans v2 lux, light and dark"): one monthly plan as a
 * quiet selectable card; the chosen one opens its list of what is inside.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LineIcon } from '@/components/lux/LineIcon';
import { useLux } from '@/components/lux/kit';
import type { BillingInterval, PlanDisplayInfo, PlanId } from '@/features/subscription/plans';
import type { StorePrice } from '@/services/purchaseService';

export const PlanRowV2: React.FC<{
  plan: PlanDisplayInfo;
  billingInterval: BillingInterval;
  selected: boolean;
  onSelect: (id: PlanId) => void;
  storePrice?: StorePrice;
  priceUnavailable?: boolean;
  onRetryPrice?: () => void;
}> = ({ plan, selected: on, onSelect, storePrice: price, priceUnavailable, onRetryPrice }) => {
  const { t } = useTranslation();
  const lux = useLux();
  const isPremium = plan.id === 'premium';
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onSelect(plan.id)}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      testID={`plan-card-${plan.id}`}
      style={[
        styles.v2Card,
        {
          backgroundColor: on ? (lux.dark ? 'rgba(217,192,138,0.10)' : 'rgba(168,136,74,0.07)') : lux.dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.75)',
          borderColor: on ? 'rgba(217,192,138,0.65)' : lux.cardBorder,
        },
      ]}
    >
      <View style={styles.v2Head}>
        <View style={{ flex: 1 }}>
          <View style={styles.v2NameRow}>
            <Text style={[styles.v2Name, { color: lux.ink }]}>{t(plan.nameKey)}</Text>
            {isPremium ? (
              <View style={styles.v2Tag}>
                <Text style={styles.v2TagText}>{t('pricing.v2.best')}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.v2Desc, { color: lux.muted }]}>{t(plan.subtitleKey)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {price ? (
            <Text style={[styles.v2Price, { color: lux.ink }]} testID={`plan-card-${plan.id}-price`}>{price.display}</Text>
          ) : priceUnavailable ? (
            <TouchableOpacity onPress={onRetryPrice} testID={`plan-card-${plan.id}-price-retry`}>
              <Text style={[styles.v2Per, { color: lux.teal }]}>{t('common.retry')}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={[styles.v2Price, { color: lux.muted }]}>—</Text>
          )}
          <Text style={[styles.v2Per, { color: lux.muted }]}>{t('pricing.v2.perMonth')}</Text>
        </View>
      </View>
      {on ? (
        <View style={[styles.v2List, { borderTopColor: lux.line }]}>
          {plan.bulletKeys.map((k) => (
            <View key={k} style={styles.v2Li}>
              <LineIcon name="check" size={14} color={isPremium ? lux.gold : lux.teal} />
              <Text style={[styles.v2LiText, { color: lux.ink }]}>{t(k)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  v2Card: { borderRadius: 24, borderWidth: 1, padding: 18, marginTop: 12 },
  v2Head: { flexDirection: 'row', gap: 12 },
  v2NameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  v2Name: { fontSize: 18, fontWeight: '600' },
  v2Tag: { backgroundColor: '#D4B677', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3 },
  v2TagText: { fontSize: 9.5, letterSpacing: 2, fontWeight: '700', color: '#16140F' },
  v2Desc: { fontSize: 13, lineHeight: 19, marginTop: 5 },
  v2Price: { fontSize: 21, fontWeight: '600' },
  v2Per: { fontSize: 11.5, marginTop: 2 },
  v2List: { marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, gap: 9 },
  v2Li: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  v2LiText: { fontSize: 13.5, lineHeight: 19, flex: 1 },
});
