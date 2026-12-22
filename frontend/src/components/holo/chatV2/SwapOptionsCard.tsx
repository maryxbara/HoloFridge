/**
 * "What can I use instead of olive oil?" (mockup `ctx-02-recipe-swap`, 9 Oct):
 * the options Holo offers as selectable rows — product, amount, an "at home"
 * pill when the fridge has it, a short note — and, when the recipe's swap plan
 * covers the selected option, the two buttons that apply it: "Update this
 * recipe" (the adapted recipe, Premium) and "Just for today" (this cooking
 * only). Without a plan match the card is informational.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import type { ScopedSwapOption } from '@/components/holo/ScopedAnswerCard';
import { borderRadius, spacing } from '@/theme';
import { AnswerActions, AnswerNote, useChatV2Palette } from './AnswerPrimitives';

export interface SwapOptionsCardProps {
  options: ScopedSwapOption[];
  /** Which options the fridge holds (by index). */
  atHome: ReadonlySet<number>;
  /** Which options the recipe's swap plan can apply (by index). */
  applicable: ReadonlySet<number>;
  onApply?: (index: number, mode: 'save' | 'today') => void;
  /** After "Just for today" or "Update this recipe" ran. */
  appliedIndex?: number | null;
  busy?: boolean;
  testID?: string;
}

export const SwapOptionsCard: React.FC<SwapOptionsCardProps> = ({ options, atHome, applicable, onApply, appliedIndex = null, busy = false, testID = 'swap-options' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const firstApplicable = options.findIndex((_, i) => applicable.has(i));
  const [selected, setSelected] = React.useState(firstApplicable >= 0 ? firstApplicable : 0);
  const canApply = !!onApply && applicable.has(selected) && appliedIndex == null;

  return (
    <View testID={testID}>
      <View style={styles.options}>
        {options.map((option, index) => {
          const isSelected = index === selected;
          const title = option.amount ? `${option.name} · ${option.amount}` : option.name;
          return (
            <TouchableOpacity
              key={`${option.name}-${index}`}
              onPress={() => setSelected(index)}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              style={[styles.option, { backgroundColor: p.rowSurface, borderColor: isSelected ? p.primary : 'transparent' }]}
              testID={`${testID}-option-${index}`}
            >
              <View style={[styles.box, { backgroundColor: p.rowSurfaceStrong }]}>
                <HoloEmoji name={option.name} size={22} />
              </View>
              <View style={styles.text}>
                <View style={styles.titleRow}>
                  <Text style={[styles.title, { color: p.text }]} numberOfLines={1}>
                    {title}
                  </Text>
                  {atHome.has(index) ? (
                    <View style={[styles.pill, { backgroundColor: p.disc }]} testID={`${testID}-at-home-${index}`}>
                      <Text style={[styles.pillText, { color: p.primary }]}>{t('holoChatV2.scoped.at_home')}</Text>
                    </View>
                  ) : null}
                </View>
                {option.note ? (
                  <Text style={[styles.note, { color: p.muted }]} numberOfLines={2}>
                    {option.note}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      {canApply ? (
        <>
          <AnswerActions
            primary={{ label: t('holoChatV2.scoped.update_recipe'), onPress: () => onApply?.(selected, 'save'), disabled: busy, testID: `${testID}-save` }}
            secondary={{ label: t('holoChatV2.scoped.just_today'), onPress: () => onApply?.(selected, 'today'), disabled: busy, testID: `${testID}-today` }}
          />
          <AnswerNote text={t('holoChatV2.scoped.swap_note')} />
        </>
      ) : appliedIndex != null ? (
        <AnswerNote text={t('holoChatV2.scoped.swap_applied', { name: options[appliedIndex]?.name ?? '' })} testID={`${testID}-applied`} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  options: { gap: spacing.sm, marginTop: spacing.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: borderRadius.medium, borderWidth: 1.5 },
  box: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flexShrink: 1, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: borderRadius.round },
  pillText: { fontSize: 12, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 18, marginTop: 1 },
});
