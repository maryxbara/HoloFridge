/**
 * "Make it for 4." (mockup `ctx-03-recipe-servings`, 9 Oct): the recipe's
 * amounts scaled, old struck through and new in turquoise, four rows then
 * "+N more", "Use 4 servings" and "Add quinoa" for the one thing the fridge
 * cannot cover, and the footnote that the calories per serving stay the same.
 *
 * All numbers come from the recipe's own lines (`scaleIngredients`); the
 * calories footnote repeats the recipe's figure and never computes one.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { spacing } from '@/theme';
import { AnswerActions, AnswerNote, useChatV2Palette } from './AnswerPrimitives';
import type { ServingsScale, Shortfall } from './servingsScale';

const VISIBLE_ROWS = 4;

export interface ServingsScaleCardProps {
  scale: ServingsScale;
  shortfall: Shortfall | null;
  /** Calories per serving as the recipe states them, if it does. */
  caloriesPerServing?: number | null;
  onUse?: (servings: number) => void;
  onAddShortfall?: (shortfall: Shortfall) => void;
  /** Set once "Use N servings" ran. */
  used?: boolean;
  testID?: string;
}

export const ServingsScaleCard: React.FC<ServingsScaleCardProps> = ({ scale, shortfall, caloriesPerServing, onUse, onAddShortfall, used = false, testID = 'servings-scale' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const [showAll, setShowAll] = React.useState(false);
  const rows = showAll ? scale.rows : scale.rows.slice(0, VISIBLE_ROWS);
  const hidden = scale.rows.length - rows.length;

  return (
    <View testID={testID}>
      <View style={styles.rows}>
        {rows.map((row, index) => (
          <View key={`${row.name}-${index}`} style={[styles.row, index < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.hairline }]} testID={`${testID}-row-${index}`}>
            <Text style={[styles.name, { color: p.text }]} numberOfLines={1}>
              {row.name}
            </Text>
            <Text style={[styles.from, { color: p.faint }]}>{row.from}</Text>
            <Text style={[styles.to, { color: p.primary }]}>{row.to}</Text>
          </View>
        ))}
      </View>
      {hidden > 0 ? (
        <TouchableOpacity onPress={() => setShowAll(true)} activeOpacity={0.7} accessibilityRole="button" style={styles.more} testID={`${testID}-more`}>
          <Text style={[styles.moreText, { color: p.primary }]}>{t('holoChatV2.scoped.more_rows', { count: hidden })}</Text>
        </TouchableOpacity>
      ) : null}
      <AnswerActions
        primary={
          onUse
            ? {
                label: used ? t('holoChatV2.scoped.using_servings', { count: scale.to }) : t('holoChatV2.scoped.use_servings', { count: scale.to }),
                onPress: () => onUse(scale.to),
                disabled: used,
                testID: `${testID}-use`,
              }
            : null
        }
        secondary={shortfall && onAddShortfall ? { label: t('holoChatV2.scoped.add_item', { name: shortfall.name }), onPress: () => onAddShortfall(shortfall), testID: `${testID}-add` } : null}
      />
      {caloriesPerServing != null && caloriesPerServing > 0 ? <AnswerNote text={t('holoChatV2.scoped.kcal_stay', { kcal: Math.round(caloriesPerServing) })} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  rows: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  name: { flex: 1, fontSize: 15, lineHeight: 20 },
  from: { fontSize: 15, textDecorationLine: 'line-through' },
  to: { fontSize: 15, fontWeight: '700', minWidth: 52, textAlign: 'right' },
  more: { paddingVertical: spacing.sm },
  moreText: { fontSize: 14, fontWeight: '600' },
});
