/**
 * Sheet for the user's rule about one product: how much one pack (or one piece)
 * of it is, and its nutrition per 100 g. Both halves are optional.
 *
 * Shown from Item Detail, where the app's guess is already on screen, and from
 * the Product rules list in Profile. Saving writes a per-product rule that
 * applies everywhere the app converts between pieces and weight, and everywhere
 * it shows or totals that product's nutrition.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
// The app-wide KeyboardAwareScrollView is deliberately not used here. It locks
// `minHeight` to its own measured height on every layout so that scroll-into-view
// keeps working on `flexGrow: 1` forms, and that floor is a floor this sheet
// cannot afford: it rises with the keyboard and then holds the sheet at the
// height the keyboard gave it. This sheet takes its height from its rows, so it
// needs the scroll view without the floor.
import {
  KeyboardStickyView,
  KeyboardAwareScrollView,
} from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { Modal } from '@/components/ui/Modal';
import {
  KEYBOARD_BAR_HEIGHT,
  KeyboardDoneRow,
  useHideKeyboardBar,
} from '@/components/ui/KeyboardBar';
import { TextInput } from '@/components/ui/TextInput';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useTheme } from '@/hooks/useTheme';
import { useProductSizes } from '@/hooks/useProductSizes';
import { useSheetTransition } from '@/hooks/useSheetTransition';
import { lookupNutritionByName } from '@/services/productSearchService';
import { spacing, textStyles, borderRadius } from '@/theme';
import { SHEET_SPRING } from '@/theme/motion';
import {
  clampProductSize,
  customProductKey,
  getNutritionLimits,
  getProductSizeLimits,
  PRODUCT_NUTRITION_FIELDS,
  type ProductNutritionField,
  type ProductNutritionOverride,
} from '@/utils/productSizeOverrides';
import {
  CUSTOM_SIZE_UNITS,
  type ProductSizeKind,
  type ProductSizeTarget,
} from '@/utils/productSizeInfo';
import { FitText } from '@/components/ui/FitText';

type NutritionDraft = Record<ProductNutritionField, string>;

const EMPTY_NUTRITION_DRAFT: NutritionDraft = { kcal: '', protein: '', carbs: '', fat: '' };

/** Clearance the focused row keeps above the ✓ row, so the caret is never tight against it. */
const FOCUS_CLEARANCE = KEYBOARD_BAR_HEIGHT + spacing.base;

/** How far down the handle has to travel before letting go closes the sheet. */
const DISMISS_DISTANCE = 120;
/** A flick closes it regardless of distance, in points per second. */
const DISMISS_VELOCITY = 800;

/** One decimal is plenty for a per-100 g value, and matches how they are shown. */
function nutritionDraftValue(value: number | null | undefined): string {
  if (value == null) return '';
  return String(Math.round(Number(value) * 10) / 10);
}

/**
 * Keep the field to a number: decimal-pad is only a hint, and a hardware or
 * third-party keyboard can still put letters and a second separator in here.
 */
function sanitizeAmount(raw: string): string {
  const digitsAndSeparators = raw.replace(/[^0-9.,]/g, '');
  const separator = digitsAndSeparators.search(/[.,]/);
  if (separator < 0) return digitsAndSeparators;
  const decimals = digitsAndSeparators
    .slice(separator + 1)
    .replace(/[.,]/g, '')
    .slice(0, 2);
  return digitsAndSeparators.slice(0, separator + 1) + decimals;
}

interface ProductSizeEditorProps {
  /** Product being edited; null keeps the sheet closed. */
  target: ProductSizeTarget | null;
  onClose: () => void;
  /** Called after a successful save or reset, so callers can refresh. */
  onSaved?: () => void;
  /**
   * Opens the sheet with "Always at home" already on, for a product the user
   * has not marked yet — Holo's chat suggestion lands here. The stored value
   * on `target` stays what it is until Save.
   */
  presetAlwaysHave?: boolean;
}

export const ProductSizeEditor: React.FC<ProductSizeEditorProps> = ({ target, onClose, onSaved, presetAlwaysHave }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { setProductRule, resetProductSize } = useProductSizes();
  // The sheet's own arrival and departure, keyboard included. `close` runs the
  // exit and only then hands back, so the callers' `{editing && …}` can go false
  // once there is nothing left on screen to animate.
  const { dimStyle, sheetStyle, close } = useSheetTransition();

  // Exactly one ✓ while this sheet is open, and it is the sheet's own: the
  // floating bar needs a strip reserved for it above the keyboard, and that
  // reserved strip is the gap.
  useHideKeyboardBar(target != null);

  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [unit, setUnit] = useState<ProductSizeTarget['unit']>('g');
  const [kind, setKind] = useState<ProductSizeKind>('pack');
  const [alwaysHave, setAlwaysHave] = useState(false);
  const [amountFocused, setAmountFocused] = useState(false);
  const [nutrition, setNutrition] = useState<NutritionDraft>(EMPTY_NUTRITION_DRAFT);
  const [focusedNutrition, setFocusedNutrition] = useState<ProductNutritionField | null>(null);
  const [baseNutrition, setBaseNutrition] = useState<ProductNutritionOverride | null>(null);
  const [loadingBaseNutrition, setLoadingBaseNutrition] = useState(false);

  // Same turquoise wash the Profile setting rows use for their icon circles.
  const emojiSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  // Mirrored from ItemDetailScreen's inputs — keep in sync.
  const fieldSurface = isLight ? '#FFFFFF' : colors.charcoal;
  // The ✓ row sits on this too, so it reads as part of the sheet.
  const sheetSurface = isLight ? '#FFFFFF' : colors.charcoal;

  // Reopening for a different product must not inherit the previous draft.
  useEffect(() => {
    if (!target) return;
    const prefill = target.userAmount ?? target.catalogAmount;
    setText(prefill != null ? String(prefill) : '');
    setCustomName(target.name);
    setUnit(target.unit);
    setKind(target.kind);
    setAlwaysHave(target.alwaysHave || presetAlwaysHave === true);
    setNutrition({
      kcal: nutritionDraftValue(target.userNutrition?.kcal),
      protein: nutritionDraftValue(target.userNutrition?.protein),
      carbs: nutritionDraftValue(target.userNutrition?.carbs),
      fat: nutritionDraftValue(target.userNutrition?.fat),
    });
    setError(null);
  }, [target?.key, target?.userAmount, target?.catalogAmount, target?.userNutrition, target?.alwaysHave, presetAlwaysHave]);

  /**
   * What we normally count for this product, from the products database — the
   * curated catalog carries no nutrition of its own, so this is a lookup. It is
   * the nutrition equivalent of the catalog pack size shown above.
   */
  useEffect(() => {
    setBaseNutrition(null);
    // A product the user invented is not in the database; never guess for it.
    if (!target || target.isCustom || !target.name) return;

    let cancelled = false;
    setLoadingBaseNutrition(true);
    lookupNutritionByName(target.name)
      .then((found) => {
        if (cancelled || !found) return;
        setBaseNutrition({
          kcal: found.kcal,
          protein: found.protein,
          carbs: found.carbs,
          fat: found.fat,
        });
      })
      .catch(() => {
        // Offline or no match: the sheet still opens, just without defaults.
      })
      .finally(() => {
        if (!cancelled) setLoadingBaseNutrition(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target?.key, target?.isCustom, target?.name]);

  // The lookup lands after the sheet is already open, so it fills only the rows
  // the user has neither overridden nor started typing into.
  useEffect(() => {
    if (!baseNutrition) return;
    setNutrition((current) => ({
      kcal: current.kcal || nutritionDraftValue(baseNutrition.kcal),
      protein: current.protein || nutritionDraftValue(baseNutrition.protein),
      carbs: current.carbs || nutritionDraftValue(baseNutrition.carbs),
      fat: current.fat || nutritionDraftValue(baseNutrition.fat),
    }));
  }, [baseNutrition]);

  const productName = useMemo(
    () => (target ? (target.nameKey ? t(target.nameKey, { defaultValue: target.name }) : target.name) : ''),
    [target, t],
  );

  // Same split as the item's nutrition card: a plain title plus the "100 g"
  // scope as a badge, so no row has to repeat the unit.
  const [nutritionTitle, nutritionScope] = useMemo(() => {
    const [title, scope = ''] = t('inventory.nutritionPer100g').split('·');
    return [title.trim(), scope.trim()];
  }, [t]);

  /** Leaving without saving: the back gesture, and a tap outside the sheet. */
  const handleDismiss = useCallback(() => close(onClose), [close, onClose]);

  // Drag-down to dismiss, from the handle. The sheet stands at a fixed 90% of
  // the screen whether or not its content fills it, so once the keyboard goes
  // the lower half is sheet-coloured dead space — and the backdrop that
  // dismisses on a tap is behind the sheet, not under that space, leaving only
  // the strip above the handle to aim at. The handle is what a sheet this tall
  // reads as draggable anyway.
  //
  // This is additive: the backdrop tap, the Android back gesture and Save all
  // still close the sheet exactly as before.
  const dragY = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const dragToDismiss = useMemo(
    () =>
      Gesture.Pan()
        // Downwards only: an upward pull on a sheet already at its full height
        // has nowhere to go.
        .onUpdate((event) => {
          dragY.value = Math.max(0, event.translationY);
        })
        .onEnd((event) => {
          const thrown = event.velocityY > DISMISS_VELOCITY;
          if (thrown || event.translationY > DISMISS_DISTANCE) {
            runOnJS(handleDismiss)();
          } else {
            dragY.value = withSpring(0, SHEET_SPRING);
          }
        }),
    [dragY, handleDismiss],
  );

  if (!target) return null;

  // A custom product has no catalog entry, so the user names it and picks the
  // unit and the pack/piece wording themselves; for catalog products all three
  // are already known.
  const isNaming = target.isCustom;
  const unitLabel = t(`inventory.units.${unit}`, { defaultValue: unit });
  const limits = getProductSizeLimits(unit);
  const rangeMessage = (forUnit: ProductSizeTarget['unit']) => {
    const { min, max } = getProductSizeLimits(forUnit);
    const label = t(`inventory.units.${forUnit}`, { defaultValue: forUnit });
    return t('productSizes.amountRange', {
      min,
      max,
      unit: label,
      defaultValue: `Enter between ${min} and ${max} ${label}`,
    });
  };

  /**
   * Too-big is flagged as it is typed, and again when the unit changes, since
   * 500 g is fine where 500 kg is not. Too-small waits for save: "0" is a
   * normal step on the way to "0.5".
   */
  const tooBigError = (value: string, forUnit: ProductSizeTarget['unit']) => {
    const parsed = parseFloat(value.replace(',', '.'));
    return isFinite(parsed) && parsed > getProductSizeLimits(forUnit).max
      ? rangeMessage(forUnit)
      : null;
  };
  const effectiveKind = isNaming ? kind : target.kind;
  const kindLabel = (value: ProductSizeKind) =>
    value === 'piece'
      ? t('productSizes.onePiece', { defaultValue: 'One piece' })
      : t('productSizes.onePack', { defaultValue: 'One pack' });

  // Nutrition rows: the field's own unit, since only the calories are in kcal.
  // Both units are translated — "kcal" is written "ккал" in Ukrainian and
  // Russian, and the app already has that string for the insights screens.
  const nutritionFieldUnit = (field: ProductNutritionField) =>
    field === 'kcal'
      ? t('profile.insights.kcalUnit', { defaultValue: 'kcal' })
      : t('inventory.units.g', { defaultValue: 'g' });

  const nutritionRangeMessage = (field: ProductNutritionField) => {
    const { min, max } = getNutritionLimits(field);
    const label = nutritionFieldUnit(field);
    return t('productSizes.nutritionRange', {
      min,
      max,
      unit: label,
      defaultValue: `Enter between ${min} and ${max} ${label}`,
    });
  };

  /**
   * Every field is optional; a filled one has to be a plausible per-100 g
   * value. Out-of-range is refused rather than clamped, for the same reason as
   * the size above.
   */
  const readNutrition = (): { value: ProductNutritionOverride | null; error: string | null } => {
    const value: ProductNutritionOverride = {};
    let hasAny = false;
    for (const field of PRODUCT_NUTRITION_FIELDS) {
      const raw = nutrition[field].trim();
      if (!raw) continue;
      const parsed = parseFloat(raw.replace(',', '.'));
      const { min, max } = getNutritionLimits(field);
      if (!isFinite(parsed) || parsed < min || parsed > max) {
        return { value: null, error: nutritionRangeMessage(field) };
      }
      value[field] = parsed;
      hasAny = true;
    }
    return { value: hasAny ? value : null, error: null };
  };

  const handleSave = () => {
    const trimmedName = customName.trim();
    if (isNaming && !trimmedName) {
      setError(t('productSizes.nameRequired', { defaultValue: 'Give the product a name' }));
      return;
    }

    const parsedNutrition = readNutrition();
    if (parsedNutrition.error) {
      setError(parsedNutrition.error);
      return;
    }

    // An empty box leaves the stored size alone rather than storing nothing.
    const raw = text.trim();
    let amount: number | undefined;
    if (raw) {
      const parsed = parseFloat(raw.replace(',', '.'));
      if (!isFinite(parsed) || parsed <= 0) {
        setError(t('productSizes.invalidAmount', { defaultValue: 'Enter an amount above zero' }));
        return;
      }
      // Refuse out-of-range rather than clamping, so the user is never told a
      // different number than the one they saved.
      if (parsed < limits.min || parsed > limits.max) {
        setError(rangeMessage(unit));
        return;
      }
      const clamped = clampProductSize(parsed, unit);
      if (clamped == null) {
        setError(t('productSizes.invalidAmount', { defaultValue: 'Enter an amount above zero' }));
        return;
      }
      amount = clamped;
    }

    // Nothing entered, nothing to clear and the switch where it was: that is a cancel.
    const alwaysHaveChanged = alwaysHave !== target.alwaysHave;
    if (amount === undefined && parsedNutrition.value == null && target.userNutrition == null && !alwaysHaveChanged) {
      handleDismiss();
      return;
    }

    if (isNaming) {
      setProductRule(
        customProductKey(trimmedName),
        { amount, unit, nutrition: parsedNutrition.value, alwaysHave },
        { name: trimmedName, kind, replaceKey: target.key },
      );
    } else {
      setProductRule(target.key, { amount, unit, nutrition: parsedNutrition.value, alwaysHave });
    }
    // The rule is already stored; `onSaved` only asks the screen underneath to
    // re-read it, so it waits until the sheet is gone rather than re-resolving
    // this product's target — and resetting these fields — mid-exit.
    close(() => {
      onSaved?.();
      onClose();
    });
  };

  // Losing a rule is not recoverable from the sheet, so it is asked first —
  // the same confirm dialog every other destructive action in the app uses.
  const handleReset = () => {
    holoAlert(
      t('productSizes.resetConfirm', {
        defaultValue: 'Return this product to default values?',
      }),
      undefined,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('productSizes.resetToDefault', { defaultValue: 'Reset to default' }),
          style: 'destructive',
          onPress: () => {
            resetProductSize(target.key);
            close(() => {
              onSaved?.();
              onClose();
            });
          },
        },
      ],
    );
  };

  return (
    // animationType is "none" because the sheet animates itself: the native slide
    // moves the dimmed backdrop with the card, so the dim wiped up from the
    // bottom instead of settling, and it cannot be reversed on the way out at all
    // while the callers mount this sheet conditionally.
    <Modal visible transparent animationType="none" onRequestClose={handleDismiss}>
      <Animated.View style={[styles.dim, dimStyle]} pointerEvents="none" />
      <View style={styles.backdrop}>
        {/* Behind the sheet, so a tap on the sheet lands on the sheet. */}
        <Pressable style={styles.outsideTap} onPress={handleDismiss} accessible={false} />
        {/* The drag lives on a layer of its own because the entrance and the
            exit already own the sheet's transform, and a second animated style
            on the same node would replace it rather than add to it. Nested,
            the two translations compose. */}
        <Animated.View style={[styles.sheetDrag, dragStyle]}>
        <Animated.View
          style={[
            styles.sheet,
            { backgroundColor: sheetSurface },
            sheetStyle,
          ]}
        >
          <GestureDetector gesture={dragToDismiss}>
            {/* The bar itself is 4pt tall, so the grab area is the padded row
                around it rather than the bar. */}
            <View style={styles.handleGrab}>
              <View style={styles.handle} />
            </View>
          </GestureDetector>

          {/* The sheet reaches the bottom of the screen and passes behind the
              keyboard, so this scrolls its own content clear of it rather than
              the sheet being lifted above it — which is what used to leave a band
              of backdrop between the two. It must not be wrapped in a
              KeyboardAvoidingView as well, or the content would lift twice. */}
          <KeyboardAwareScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            bottomOffset={FOCUS_CLEARANCE}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
          <View style={styles.header}>
            <View style={[styles.emojiCircle, { backgroundColor: emojiSurface }]}>
              <HoloEmoji emoji={target.emoji} name={isNaming ? customName : target.name} size={28} />
            </View>
            {isNaming ? (
              <TextInput
                style={[styles.nameInput, { color: colors.text }]}
                value={customName}
                onChangeText={(next) => {
                  setCustomName(next);
                  if (error) setError(null);
                }}
                placeholder={t('productSizes.namePlaceholder', { defaultValue: 'Product name' })}
                placeholderTextColor={colors.textTertiary}
                selectionColor={colors.deepTurquoise}
                autoFocus={!target.key}
                maxLength={40}
              />
            ) : (
              <Text style={[styles.productName, { color: colors.text }]} numberOfLines={1}>
                {productName}
              </Text>
            )}
          </View>

          {/* Custom products are sold both ways, so the user says which one
              their number describes; a catalog product already tells us. */}
          {isNaming ? (
            <View style={styles.kindPicker}>
              {(['pack', 'piece'] as ProductSizeKind[]).map((option) => (
                <TouchableOpacity
                  key={option}
                  onPress={() => setKind(option)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                >
                  <Text
                    style={[
                      styles.fieldLabel,
                      styles.kindOption,
                      { color: option === kind ? colors.deepTurquoise : colors.textTertiary },
                    ]}
                  >
                    {kindLabel(option)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <Text style={[styles.fieldLabel, styles.fieldTop, { color: colors.text }]}>
              {kindLabel(effectiveKind)}
            </Text>
          )}

          <View style={styles.packageSizeRow}>
            <TextInput
              style={[
                styles.input,
                styles.sizeInput,
                {
                  color: colors.text,
                  backgroundColor: fieldSurface,
                  borderColor: error
                    ? colors.critical
                    : amountFocused
                      ? colors.deepTurquoise
                      : colors.divider,
                },
              ]}
              value={text}
              onChangeText={(next) => {
                const cleaned = sanitizeAmount(next);
                setText(cleaned);
                setError(tooBigError(cleaned, unit));
              }}
              onFocus={() => setAmountFocused(true)}
              onBlur={() => setAmountFocused(false)}
              maxLength={8}
              keyboardType="decimal-pad"
              autoFocus={!isNaming || !!target.key}
              selectTextOnFocus
              placeholder={target.catalogAmount != null ? String(target.catalogAmount) : ''}
              placeholderTextColor={colors.textTertiary}
              selectionColor={colors.deepTurquoise}
            />
            <Text style={[styles.packageSizeUnit, { color: colors.textSecondary }]}>{unitLabel}</Text>
          </View>

          {isNaming && (
            <View style={styles.unitPicker}>
              {CUSTOM_SIZE_UNITS.map((option) => {
                const selected = option === unit;
                return (
                  <TouchableOpacity
                    key={option}
                    style={[
                      styles.unitOption,
                      {
                        backgroundColor: selected
                          ? colors.deepTurquoise
                          : colors.deepTurquoise + '12',
                        borderColor: selected ? colors.deepTurquoise : colors.cardBorder,
                        ...(selected ? theme.shadows.glowTurquoise : {}),
                      },
                    ]}
                    onPress={() => {
                      setUnit(option);
                      setError(tooBigError(text, option));
                    }}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.unitOptionText,
                        { color: selected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {t(`inventory.units.${option}`, { defaultValue: option })}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {error ? (
            <Text style={[styles.helper, { color: colors.critical }]}>{error}</Text>
          ) : target.catalogAmount != null ? (
            <Text style={[styles.helper, { color: colors.textTertiary }]}>
              {t('productSizes.weNormallyUse', {
                amount: `${target.catalogAmount} ${unitLabel}`,
                defaultValue: `We normally use ${target.catalogAmount} ${unitLabel}`,
              })}
            </Text>
          ) : isNaming ? (
            <Text style={[styles.helper, { color: colors.textTertiary }]}>
              {kind === 'piece'
                ? t('productSizes.customHintPiece', {
                    defaultValue: 'How much one piece of it is',
                  })
                : t('productSizes.customHint', {
                    defaultValue: 'How much is in one pack you buy',
                  })}
            </Text>
          ) : (
            <Text style={[styles.helper, { color: colors.textTertiary }]}>
              {t('productSizes.noDefault', { defaultValue: 'We have no guess for this one yet' })}
            </Text>
          )}

          {/* Always at home (13 Oct): water, salt, oil — things nobody keeps in
              the fridge list but everybody has. Recipes count the product as in
              the kitchen and never put it on the shopping list. Same switch as
              the Profile setting rows. */}
          <View style={[styles.alwaysHaveRow, { borderTopColor: colors.divider }]} testID="product-rule-always-have">
            <View style={styles.alwaysHaveText}>
              <Text style={[styles.fieldLabel, styles.alwaysHaveLabel, { color: colors.text }]}>
                {t('productSizes.alwaysHave', { defaultValue: 'Always at home' })}
              </Text>
              <Text style={[styles.helper, styles.alwaysHaveHint, { color: colors.textTertiary }]}>
                {t('productSizes.alwaysHaveHint', { defaultValue: 'Recipes count it as yours and never ask you to buy it' })}
              </Text>
            </View>
            <Switch
              value={alwaysHave}
              onValueChange={setAlwaysHave}
              thumbColor={alwaysHave ? colors.deepTurquoise : isLight ? '#f4f3f4' : '#666'}
              trackColor={{
                false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
              }}
              ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
              accessibilityLabel={t('productSizes.alwaysHave', { defaultValue: 'Always at home' })}
              testID="product-rule-always-have-switch"
            />
          </View>

          {/* Nutrition per 100 g — the same card as the item's nutrition card. */}
          <Card style={styles.nutritionCard} padding={spacing.xl}>
          <View style={styles.nutritionHeader}>
            <Text style={[styles.fieldLabel, { color: colors.text, marginBottom: 0 }]}>
              {nutritionTitle}
            </Text>
            {!!nutritionScope && (
              <View
                style={[
                  styles.nutritionScopePill,
                  {
                    backgroundColor: isLight
                      ? 'rgba(50, 192, 181, 0.1)'
                      : 'rgba(50, 192, 181, 0.16)',
                  },
                ]}
              >
                <Text style={[styles.nutritionScopeText, { color: colors.deepTurquoise }]}>
                  {nutritionScope}
                </Text>
              </View>
            )}
          </View>

          {PRODUCT_NUTRITION_FIELDS.map((field) => (
            <View key={field} style={styles.nutritionRow}>
              <FitText
                style={[styles.nutritionLabel, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {field === 'kcal'
                  ? t('scan.nutrition.calories', { defaultValue: 'Calories' })
                  : t(`scan.nutrition.${field}`, { defaultValue: field })}
              </FitText>
              <TextInput
                style={[
                  styles.nutritionInput,
                  {
                    color: colors.text,
                    // Reads as a plain number until it is being edited.
                    borderBottomColor:
                      focusedNutrition === field ? colors.deepTurquoise : 'transparent',
                  },
                ]}
                value={nutrition[field]}
                onChangeText={(next) => {
                  setNutrition((current) => ({ ...current, [field]: sanitizeAmount(next) }));
                  if (error) setError(null);
                }}
                onFocus={() => setFocusedNutrition(field)}
                onBlur={() => setFocusedNutrition((current) => (current === field ? null : current))}
                placeholder="—"
                placeholderTextColor={colors.textTertiary}
                selectionColor={colors.deepTurquoise}
                keyboardType="decimal-pad"
                maxLength={6}
                selectTextOnFocus
                underlineColorAndroid="transparent"
              />
              <Text style={[styles.nutritionUnit, { color: colors.textTertiary }]}>
                {nutritionFieldUnit(field)}
              </Text>
            </View>
          ))}
          </Card>

          {!loadingBaseNutrition && baseNutrition != null && (
            <Text style={[styles.helper, { color: colors.textTertiary }]}>
              {t('productSizes.nutritionHelper', {
                defaultValue: 'This is what we usually count per 100 g',
              })}
            </Text>
          )}

          <Button
            title={t('productSizes.saveRule', { defaultValue: 'Save rule' })}
            onPress={handleSave}
            variant="primary"
            size="medium"
            style={styles.saveButton}
          />

          {(target.userAmount != null || target.userNutrition != null || target.alwaysHave) && (
            <TouchableOpacity style={styles.resetButton} onPress={handleReset} activeOpacity={0.7}>
              <Text style={[styles.resetButtonText, { color: colors.textSecondary }]}>
                {t('productSizes.resetToDefault', { defaultValue: 'Reset to default' })}
              </Text>
            </TouchableOpacity>
          )}
          </KeyboardAwareScrollView>
        </Animated.View>
        </Animated.View>

        {/* The ✓ rides the keyboard's top edge on the sheet's own surface, so it
            reads as the sheet's last row rather than as something floating in
            between. Absolute, so it costs no layout; opaque, so the rows
            scrolling past cannot show through it. At rest it is translated its
            own height downwards, off the bottom of the screen.
            It hangs off the backdrop rather than off the sheet because the sheet
            is sized by its rows and therefore grows and shrinks with the
            keyboard. A KeyboardStickyView measures its resting place from its
            parent, and a parent that moves while the keyboard opens leaves it at
            the resting offset it started from — which put the ✓ a bar's height
            too low, half under the keyboard. The backdrop is the full screen and
            never moves, so the ✓ lands on the keyboard's edge every time. */}
        <KeyboardStickyView
          offset={{ closed: KEYBOARD_BAR_HEIGHT, opened: 0 }}
          style={[styles.doneBar, { backgroundColor: sheetSurface }]}
        >
          <KeyboardDoneRow />
        </KeyboardStickyView>
      </View>
      {/* Prompt host nested inside this modal: on iOS the root host cannot
          present a dialog above an open modal, so the reset confirmation fired
          from here would never appear and the button would look dead. */}
      <HoloPrompt nested />
    </Modal>
  );
};

const styles = StyleSheet.create({
  // The dim is a layer of its own rather than the backdrop's own colour, so it
  // can fade in place.
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  outsideTap: {
    ...StyleSheet.absoluteFill,
  },
  // Handle and padding follow the app's other slide-up sheets (AddToPlanModal,
  // the shopping budget sheet). The corners are the widest radius in the app, so
  // the sheet stays the roundest surface and everything nested in it steps down:
  // sheet 32 → card 24 → field 16.
  // As tall as its rows, and never taller than this. A short product's rules do
  // not fill nine tenths of the screen, and a fixed height left the sheet
  // standing well below its own last row with nothing under it.
  // Sizing from content failed before only because the scroll view carried a
  // `minHeight` floor that rose with the keyboard and never came back down (see
  // the import): the spacer grew the sheet to the cap, the floor followed it up,
  // and the floor then held the sheet there once the spacer collapsed. Without
  // the floor the same spacer grows the sheet and lets it straight back down.
  // The cap lives out here so the sheet below can keep the transform the
  // entrance and exit animate, while the drag animates this one.
  sheetDrag: {
    maxHeight: '90%',
  },
  sheet: {
    borderTopLeftRadius: borderRadius.extraLarge,
    borderTopRightRadius: borderRadius.extraLarge,
    paddingTop: spacing.md,
    // No flex: the sheet takes its height from its rows, and `sheetDrag` caps it.
  },
  // Something to catch, without moving anything. The 4pt bar is too small a
  // target on its own, so the grab area is this row — but it takes the gap the
  // handle already had below it rather than adding any, so the sheet lays out
  // to the pixel it did before the gesture existed.
  handleGrab: {
    paddingBottom: spacing.md,
  },
  // Anchored to the sheet's own bottom edge, which is the bottom of the screen —
  // hence no bottom padding on the sheet itself, since Yoga insets an absolute
  // child by its parent's padding and the ✓ would then stand off the keyboard by
  // that much. The resting inset lives on the scroll content instead.
  doneBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  // flexShrink, not flex. The scroll view is as tall as its rows until the cap on
  // `sheetDrag` runs out, and only then does it shrink and start scrolling. With
  // `flex: 1` it stretches to fill whatever height it is given instead, which is
  // what kept a half-empty sheet standing at full height.
  sheetScroll: {
    flexShrink: 1,
  },
  // The side inset lives here rather than on the sheet on purpose. A scroll view
  // clips to its own frame on both platforms, so with the padding on the sheet
  // the frame ended exactly at the card's edges and cut the card's shadow off
  // flat down both sides. Padding the content instead keeps the frame the full
  // width of the sheet, leaving 24 of room for the shadow to fall off in.
  sheetScrollContent: {
    paddingHorizontal: spacing.xl,
    // Room below the last row while the keyboard is down, for the home indicator.
    // On the content rather than on the sheet — see `doneBar`.
    paddingBottom: Platform.OS === 'ios' ? spacing['3xl'] : spacing.xl,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128, 128, 128, 0.4)',
    // The gap below moved to `handleGrab`, unchanged in size, so it counts as
    // part of the drag target instead of as dead space beneath it.
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emojiCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productName: {
    ...textStyles.h3,
    flex: 1,
    fontWeight: '600',
  },
  // lineHeight dropped for the same reason as the amount field: it would seat
  // the name below the emoji circle it sits next to.
  nameInput: {
    ...textStyles.h3,
    lineHeight: undefined,
    includeFontPadding: false,
    flex: 1,
    fontWeight: '600',
    paddingVertical: 0,
  },
  unitPicker: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  unitOption: {
    flex: 1,
    height: 32,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitOptionText: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  // Mirrored from ItemDetailScreen — keep in sync. `field`, `fieldLabel`,
  // `packageSizeRow` and `helper` carry the same values as `field`/`label`/
  // `packageSizeRow`/`subLabel` there, so a rule is edited in the same visual
  // language as the product itself. The amount field and its unit are one step
  // tighter than there, so they sit at the density of the nutrition card below
  // instead of towering over it. Cards are omitted on purpose: the sheet is
  // already a surface, and a card inside it would be invisible in light mode.
  fieldLabel: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  // Section rhythm: the sheet stacks fields directly instead of putting each in
  // its own card, so the spacing lives on the first row of each section.
  fieldTop: {
    marginTop: spacing.lg,
  },
  kindPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  kindOption: {
    marginBottom: 0,
  },
  packageSizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: borderRadius.medium,
    padding: spacing.md,
    fontSize: 16,
    fontWeight: '600',
    minHeight: 44,
  },
  // Full width, so the field lines up with the card below it instead of
  // stopping short and leaving the unit hanging off the sheet's edge.
  sizeInput: {
    flex: 1,
    paddingRight: spacing['2xl'],
  },
  packageSizeUnit: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    position: 'absolute',
    right: spacing.md,
  },
  helper: {
    ...textStyles.caption,
    marginTop: spacing.xs,
  },
  // The always-at-home switch: a settings row in the sheet's own rhythm, the
  // hairline above it the same as the nutrition rows' dividers below.
  alwaysHaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  alwaysHaveText: { flex: 1 },
  alwaysHaveLabel: { marginBottom: 0 },
  alwaysHaveHint: { marginTop: 2 },
  // Mirrored from Item Edit nutrition card — keep in sync. Card wrapper
  // (`sectionCard` + `padding={spacing.xl}`), header row, "100 g" badge and the
  // inset row dividers carry the same values as there. The two exceptions are
  // deliberate: the label/value/unit sizes are one step smaller, because the
  // sheet is a denser surface than the screen, and the inputs take a focus
  // underline (Item Edit's are plain text in this spot).
  nutritionCard: {
    borderRadius: borderRadius.large,
    marginTop: spacing.lg,
    // The card's shadow needs air, otherwise its edge bleeds into the helper
    // line below and the card reads as cut off.
    marginBottom: spacing.md,
  },
  nutritionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  nutritionScopePill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: borderRadius.small,
  },
  nutritionScopeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  nutritionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  nutritionLabel: {
    ...textStyles.body,
    fontSize: 14,
    flex: 1,
    marginRight: spacing.md,
  },
  nutritionInput: {
    ...textStyles.body,
    fontSize: 16,
    lineHeight: undefined,
    includeFontPadding: false,
    fontWeight: '600',
    flex: 1,
    minWidth: 64,
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    textAlign: 'right',
    // Space is reserved at rest so focusing a field cannot nudge the row.
    borderBottomWidth: 1,
  },
  nutritionUnit: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
    width: 38,
    marginLeft: spacing.sm,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  saveButton: {
    marginTop: spacing.lg,
  },
  resetButton: {
    marginTop: spacing.md,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
});

export default ProductSizeEditor;
