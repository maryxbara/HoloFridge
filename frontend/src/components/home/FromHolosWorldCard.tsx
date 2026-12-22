/**
 * From Holo's world (Dec 2026): the one promo place on a Free Home, and the
 * pattern for any future Free-plan ad or promo slot. It shows only Holo's own
 * content, never a brand or an ad network: one Premium feature a day (a
 * calm card that opens Plans). Holo's short films are the other own content
 * and already fill the Free "watch to open more" places (features/films).
 * No ad SDK is used anywhere.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { LinearGradient } from 'expo-linear-gradient';
import { EYEBROW, LUX } from '@/components/lux/tokens';

/** Premium features of Holo Fridge, one a day. Each key has a title and a line in home.holo_world. */
export const HOLO_WORLD_FEATURES = [
  { key: 'chat', icon: 'chatbubble-ellipses-outline' },
  { key: 'academy', icon: 'school-outline' },
  { key: 'photo_kcal', icon: 'camera-outline' },
] as const;

export function featureOfDay(now: Date = new Date()): (typeof HOLO_WORLD_FEATURES)[number] {
  const day = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86_400_000);
  return HOLO_WORLD_FEATURES[((day % HOLO_WORLD_FEATURES.length) + HOLO_WORLD_FEATURES.length) % HOLO_WORLD_FEATURES.length];
}

export const FromHolosWorldCard: React.FC<{ testID?: string }> = ({ testID = 'home-holo-world' }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const f = featureOfDay();
  const title = t(`home.holo_world.${f.key}.title`);
  // 14 Dec 2026 lux pass (Mariia: "make it"): a gold hairline, the feature in serif italics,
  // a small PREMIUM mark and a quiet arrow — an invitation, not an ad.
  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('Pricing', { source: 'home_more', sourceFeature: `holo_world_${f.key}`, requiredPlan: 'premium' })}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${t('home.holo_world.eyebrow')}. ${title}`}
      style={[styles.card, { backgroundColor: colors.card }]}
      testID={testID}
    >
      <LinearGradient
        colors={['rgba(217,192,138,0.12)', 'rgba(217,192,138,0.03)', 'rgba(255,255,255,0)']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.text}>
        <Text style={styles.eyebrow} numberOfLines={1}>
          {t('home.holo_world.eyebrow').toUpperCase()}
        </Text>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.line, { color: colors.textTertiary }]} numberOfLines={2}>
          {t(`home.holo_world.${f.key}.line`)}
        </Text>
      </View>
      <View style={styles.side} accessible={false}>
        <View style={styles.tag}>
          <Text style={styles.tagText} numberOfLines={1}>
            {t('pricing.plans.premium.name').toUpperCase()}
          </Text>
        </View>
        <Ionicons name="arrow-forward" size={18} color={LUX.gold} style={styles.arrow} />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(217,192,138,0.32)', borderRadius: 22, paddingVertical: 18, paddingLeft: 20, paddingRight: 16, overflow: 'hidden' },
  text: { flex: 1, marginRight: spacing.md },
  eyebrow: { ...EYEBROW, fontSize: 10, letterSpacing: 2.2, color: LUX.gold },
  title: { ...textStyles.bodyLarge, fontWeight: '600', marginTop: 5 },
  line: { ...textStyles.caption, marginTop: 3 },
  side: { alignItems: 'center' },
  tag: { borderWidth: 1, borderColor: 'rgba(217,192,138,0.45)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  tagText: { color: LUX.gold, fontSize: 9.5, letterSpacing: 1.6, fontWeight: '600' },
  arrow: { marginTop: 8 },
});
