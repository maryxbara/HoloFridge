/**
 * One list line: checkbox, product tile, name, one reason line, quantity
 * stepper. Swipe left (or edit mode) offers the same Remove as the old ✕. The
 * screen owns every action; this row only reports taps.
 *
 * Look: the pre-redesign row (Mariia, 9 Oct: "back our glass card style of
 * these cards") inside the glass aisle card — 38 pt neutral emoji square,
 * 15/600 name, 10 pt source line / recipe chip, amber "already have" tooltip.
 * The stepper from reference `shopping/01` stays.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';

const REMOVE_ACTION_WIDTH = 88;

export type ReasonTone = 'recipe' | 'warning' | 'family' | 'muted';

export interface RowReason {
  text: string;
  /** Small icon before the text, in the reason colour. An icon, not a system emoji: the app never draws system emoji glyphs. */
  icon: keyof typeof Ionicons.glyphMap | null;
  tone: ReasonTone;
  onPress?: () => void;
}

export interface ShoppingItemRowProps {
  id: string;
  name: string;
  emoji: string;
  checked: boolean;
  reason: RowReason | null;
  quantityLabel: string;
  canStep: boolean;
  canDecrement: boolean;
  onDecrement: () => void;
  onIncrement: () => void;
  onQuantityPress: () => void;
  /** Replaces the quantity label while the number is being typed. */
  quantityEditor?: React.ReactNode;
  /** The "already in your fridge" mark and its tooltip. */
  duplicate?: { open: boolean; text: string; onToggle: () => void } | null;
  onPress: () => void;
  onLongPress: () => void;
  editMode: boolean;
  canDelete: boolean;
  onRemove: () => void;
  showDivider: boolean;
  /** Guided-tour anchor id, set by the screen on its first row only. */
  tourAnchorId?: string;
}

const RemoveAction: React.FC<{ translation: SharedValue<number>; onPress: () => void; label: string }> = ({ translation, onPress, label }) => {
  const colors = useTheme().colors;
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translation.value + REMOVE_ACTION_WIDTH }] }));
  return (
    <Reanimated.View style={[styles.removeAction, animatedStyle]}>
      <TouchableOpacity style={[styles.removeButton, { backgroundColor: colors.critical }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
        <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
        <Text style={styles.removeText} numberOfLines={1}>
          {label}
        </Text>
      </TouchableOpacity>
    </Reanimated.View>
  );
};

export const ShoppingItemRow: React.FC<ShoppingItemRowProps> = React.memo(function ShoppingItemRow({
  id,
  name,
  emoji,
  checked,
  reason,
  quantityLabel,
  canStep,
  canDecrement,
  onDecrement,
  onIncrement,
  onQuantityPress,
  quantityEditor,
  duplicate,
  onPress,
  onLongPress,
  editMode,
  canDelete,
  onRemove,
  showDivider,
  tourAnchorId,
}) {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const removeLabel = t('shoppingV3.swipe.remove');
  const toneColor: Record<ReasonTone, string> = {
    recipe: colors.mintTeal,
    warning: colors.warning,
    family: colors.mintTeal,
    muted: colors.textTertiary,
  };
  // The pre-redesign row look, back by request (Mariia, 9 Oct): neutral emoji
  // square, 15/600 name, small source line, amber "already have" tooltip box.
  const tileBg = isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)';
  // Polish board O (17 Nov): in dark the stepper sits bare, − muted and + turquoise.
  const stepBg = isLight ? 'rgba(0,0,0,0.04)' : 'transparent';
  const chipBg = isLight ? 'rgba(50, 192, 181, 0.10)' : 'rgba(50, 192, 181, 0.12)';
  const chipBorder = isLight ? 'rgba(50, 192, 181, 0.30)' : 'rgba(50, 192, 181, 0.25)';
  const warningSurface = isLight ? 'rgba(255, 193, 7, 0.12)' : 'rgba(255, 193, 7, 0.18)';
  const warningBorder = isLight ? 'rgba(255, 193, 7, 0.3)' : 'rgba(255, 193, 7, 0.4)';

  // A recipe reason is the old recipe chip; anything else is the old source line.
  const reasonBody = reason ? (
    reason.tone === 'recipe' && reason.onPress ? (
      <View style={[styles.recipeChip, { backgroundColor: chipBg, borderColor: chipBorder }]}>
        <Ionicons name="restaurant-outline" size={9} color={colors.deepTurquoise} />
        <Text style={[styles.recipeChipText, { color: colors.deepTurquoise }]} numberOfLines={1}>
          {reason.text}
        </Text>
        <Ionicons name="chevron-forward" size={9} color={colors.deepTurquoise} style={styles.recipeChipChevron} />
      </View>
    ) : (
      <View style={styles.reasonRow}>
        {reason.icon ? <Ionicons name={reason.icon} size={10} color={toneColor[reason.tone]} /> : null}
        <Text style={[styles.reason, { color: toneColor[reason.tone] }]} numberOfLines={1}>
          {reason.text}
        </Text>
      </View>
    )
  ) : null;

  const row = (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      activeOpacity={0.7}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={name}
      style={[styles.row, showDivider && [styles.divider, { borderColor: isLight ? colors.divider : '#1C1F1E' }]]}
      testID={`row-${id}`}
    >
      <View style={[styles.checkbox, { borderColor: checked ? (isLight ? colors.deepTurquoise : '#2EC4B6') : isLight ? colors.divider : '#3A3D3C', backgroundColor: checked ? (isLight ? colors.deepTurquoise : '#2EC4B6') : 'transparent' }]}>
        {checked ? <Ionicons name="checkmark" size={14} color={isLight ? '#FFFFFF' : '#062523'} /> : null}
      </View>
      <View style={[styles.tile, { backgroundColor: tileBg }]}>
        <HoloEmoji emoji={emoji} name={name} size={28} />
      </View>
      <View style={styles.main}>
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text
              style={[styles.name, { color: colors.text, textDecorationLine: checked ? 'line-through' : 'none', opacity: checked ? 0.5 : 1 }]}
              numberOfLines={1}
            >
              {name}
            </Text>
            {duplicate ? (
              <TouchableOpacity onPress={duplicate.onToggle} hitSlop={6} style={styles.dupButton} accessibilityRole="button" accessibilityHint={duplicate.text} testID={`row-${id}-duplicate`}>
                <View style={[styles.dupPill, { backgroundColor: chipBg, borderColor: chipBorder }]}>
                  <Text style={[styles.dupLabel, { color: colors.deepTurquoise }]} numberOfLines={1}>{t('shoppingV3.reason.atHome')}</Text>
                </View>
              </TouchableOpacity>
            ) : null}
          </View>
          {duplicate?.open ? (
            <TouchableOpacity onPress={duplicate.onToggle} activeOpacity={0.9} style={[styles.dupTooltip, { backgroundColor: warningSurface, borderColor: warningBorder }]}>
              <Text style={[styles.dupText, { color: colors.text }]} numberOfLines={2}>
                {duplicate.text}
              </Text>
            </TouchableOpacity>
          ) : null}
          {reasonBody ? (
            <View style={styles.metaRow}>
              {reason?.onPress ? (
                <TouchableOpacity onPress={reason.onPress} hitSlop={4} accessibilityRole="link" testID={`row-${id}-reason`}>
                  {reasonBody}
                </TouchableOpacity>
              ) : (
                reasonBody
              )}
            </View>
          ) : null}
        </View>
        {editMode ? (
          canDelete ? (
            <TouchableOpacity onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={removeLabel} testID={`row-${id}-remove`}>
              <Ionicons name="close-circle-outline" size={20} color={colors.textTertiary} />
            </TouchableOpacity>
          ) : null
        ) : (
          <View style={[styles.stepper, { backgroundColor: stepBg }]}>
            {canStep ? (
              <TouchableOpacity onPress={onDecrement} disabled={!canDecrement} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={t('shoppingV3.stepper.less')} testID={`row-${id}-minus`}>
                <Text style={[styles.stepGlyph, { color: colors.textSecondary, opacity: canDecrement ? 1 : 0.35 }]}>−</Text>
              </TouchableOpacity>
            ) : null}
            {quantityEditor ?? (
              <TouchableOpacity onPress={onQuantityPress} hitSlop={6} accessibilityRole="button" testID={`row-${id}-qty`}>
                <Text style={[styles.qty, { color: colors.text }]}>{quantityLabel}</Text>
              </TouchableOpacity>
            )}
            {canStep ? (
              <TouchableOpacity onPress={onIncrement} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={t('shoppingV3.stepper.more')} testID={`row-${id}-plus`}>
                <Text style={[styles.stepGlyph, { color: isLight ? colors.deepTurquoise : '#2EC4B6' }]}>+</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </View>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </TouchableOpacity>
  );

  if (!canDelete || editMode) return row;
  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={REMOVE_ACTION_WIDTH / 2}
      overshootRight={false}
      renderRightActions={(_p: SharedValue<number>, translation: SharedValue<number>) => <RemoveAction translation={translation} onPress={onRemove} label={removeLabel} />}
    >
      {row}
    </ReanimatedSwipeable>
  );
});

// Sizes measured on the 01/02 references (393 pt wide).
const styles = StyleSheet.create({
  // Row metrics are the pre-redesign `listRow` family from ShoppingListScreen.
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  checkbox: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
  tile: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  divider: { borderBottomWidth: 1 },
  info: { flex: 1, marginRight: spacing.sm },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: 15, fontWeight: '600', lineHeight: 20, flexShrink: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3, flexWrap: 'wrap', gap: 6 } as any,
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: 3 } as any,
  reason: { fontSize: 10, fontWeight: '500', flexShrink: 1 },
  recipeChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, borderWidth: 0.5, maxWidth: 140 } as any,
  recipeChipText: { fontSize: 10, fontWeight: '600', flexShrink: 1, letterSpacing: 0.1 },
  recipeChipChevron: { opacity: 0.6 },
  dupButton: { marginLeft: 5, flexShrink: 0 },
  dupPill: { height: 18, paddingHorizontal: 6, borderRadius: 9, borderWidth: 1, justifyContent: 'center' },
  dupLabel: { fontSize: 11, fontWeight: '600', lineHeight: 14 },
  dupTooltip: { marginTop: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, alignSelf: 'flex-start' },
  dupText: { fontSize: 11, fontWeight: '500', lineHeight: 15 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.round, paddingHorizontal: 10, height: 28 },
  stepBtn: { paddingHorizontal: 4 },
  stepGlyph: { fontSize: 15, fontWeight: '500', lineHeight: 18 },
  qty: { fontSize: 13, fontWeight: '500', marginHorizontal: 8, textAlign: 'center' },
  removeAction: { width: REMOVE_ACTION_WIDTH, justifyContent: 'center', alignItems: 'stretch' },
  removeButton: { flex: 1, marginVertical: spacing.sm, marginLeft: spacing.sm, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', marginTop: 2 },
});
