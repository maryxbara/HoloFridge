/**
 * "Leftovers" on the recipe page (knowledge layer, 23 Nov 2026): how long the
 * cooked dish keeps in the fridge and the freezer (USDA FSIS: 3–4 days at
 * 4 °C, about 3 months frozen for quality) and, with academy_articles_v1 on,
 * a link into the Second Life cards. No per-recipe data: these are the rules
 * for cooked food; a dish with fish or rice is shown the shorter line.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';
import { isFeatureEnabled } from '@/services/featureFlags';

const SHORT = /\b(fish|salmon|tuna|cod|shrimp|prawn|seafood|rice|риб|лосос|тунец|тунц|креветк|рис)\b/i;

export const LeftoversBlock: React.FC<{ title: string; ingredients?: string[]; testID?: string }> = ({ title, ingredients = [], testID = 'recipe-leftovers' }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const short = SHORT.test([title, ...ingredients].join(' '));
  const knowledge = isFeatureEnabled('academy_articles_v1');
  const pill = (text: string, accent = false, onPress?: () => void, id?: string) => (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.pill, { borderColor: accent ? 'rgba(46,196,182,0.35)' : colors.cardBorder, backgroundColor: accent ? 'rgba(46,196,182,0.10)' : colors.card }]}
      accessibilityRole={onPress ? 'button' : undefined}
      testID={id}
    >
      <Text style={[styles.pillText, { color: accent ? colors.deepTurquoise : colors.text }]}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={[styles.eyebrow, { color: colors.text }]}>{t('recipeDetailScreen.leftovers.title')}</Text>
      <View style={styles.row}>
        {pill(t(short ? 'recipeDetailScreen.leftovers.fridge_short' : 'recipeDetailScreen.leftovers.fridge'))}
        {pill(t('recipeDetailScreen.leftovers.freezer'))}
        {knowledge ? pill(t('recipeDetailScreen.leftovers.second_life'), true, () => navigation.navigate('AcademyArticles', { sectionKey: 'second_life', title: t('recipeDetailScreen.leftovers.second_life_title') }), `${testID}-second-life`) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 20, marginBottom: spacing['2xl'] },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, textTransform: 'uppercase', opacity: 0.62, marginBottom: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderRadius: 999, borderWidth: 1, paddingVertical: 9, paddingHorizontal: 14 },
  pillText: { fontSize: 13, fontWeight: '500' },
});
