/**
 * Add To Plan Modal
 * Lets the user pick which day(s) of the week to cook a recipe, and on each
 * planned day which meal it is for (pre-selected from the recipe's own type).
 * Premium / Family feature.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Platform,
  ScrollView,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import {
  useCookingPlanStore,
  PLAN_DAYS,
  MEAL_SLOTS,
  defaultMealSlot,
  type PlanDay,
} from '@/store/useCookingPlanStore';
import type { Recipe } from '@/store/useRecipeStore';
import { getHoloChefImage, getHoloChefContentPosition } from '@/utils/holoChefImages';
import { getCoverThumbnailImageUrl } from '@/services/api';
import { surfaceLimitError } from '@/services/limitErrorToast';
import { recipeTitle } from '@/utils/recipeTitle';

interface AddToPlanModalProps {
  visible: boolean;
  recipe: Recipe | null;
  onClose: () => void;
}

// JS getDay(): 0=Sun..6=Sat → PlanDay
const todayPlanDay = (): PlanDay => {
  const map: PlanDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[new Date().getDay()];
};

export function AddToPlanModal({ visible, recipe, onClose }: AddToPlanModalProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;

  const plannedRecipes = useCookingPlanStore((s) => s.plannedRecipes);
  const toggleRecipeForDay = useCookingPlanStore((s) => s.toggleRecipeForDay);
  const setEntrySlot = useCookingPlanStore((s) => s.setEntrySlot);

  const [expandedDays, setExpandedDays] = React.useState<Set<PlanDay>>(new Set());

  const toggleExpanded = (day: PlanDay) => {
    setExpandedDays((prev) => {
      const next = new Set(prev);
      next.has(day) ? next.delete(day) : next.add(day);
      return next;
    });
  };

  const today = todayPlanDay();

  // Titles of everything already planned for each day (so the user can see
  // what's already on the plan before adding more).
  const titlesByDay = React.useMemo(() => {
    const map = new Map<PlanDay, string[]>();
    [...plannedRecipes]
      .sort((a, b) => a.addedAt - b.addedAt)
      .forEach((p) => {
        const arr = map.get(p.day) ?? [];
        arr.push(p.recipe.title);
        map.set(p.day, arr);
      });
    return map;
  }, [plannedRecipes]);

  if (!recipe) return null;

  const entryByDay = new Map(
    plannedRecipes.filter((p) => p.recipeId === recipe.id).map((p) => [p.day, p])
  );
  const plannedDays = new Set(entryByDay.keys());

  /**
   * The plan can be full, in which case the tap did nothing. Say so through the
   * shared limit toast rather than leaving the row unchanged with no
   * explanation; that path also decides whether an upgrade is worth offering.
   */
  const handleToggleDay = (day: PlanDay) => {
    const planned = toggleRecipeForDay(recipe, day, defaultMealSlot(recipe));
    if (planned) return;
    surfaceLimitError(
      { code: 'usage_limit_reached', featureKey: 'recipes.meal_plan', period: 'total' },
      { userAction: true },
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={[styles.sheet, { backgroundColor: colors.background }]}
          onPress={() => {}}
        >
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: colors.text }]}>
                {t('recipesScreen.mealPlan.chooseDayTitle')}
              </Text>
              <FitText
                style={[styles.subtitle, { color: colors.textSecondary }]}
                numberOfLines={2}
              >
                {t('recipesScreen.mealPlan.chooseDaySubtitle', { title: recipe.title })}
              </FitText>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.recipePreview}>
            {recipe.image_url ? (
              <Image
                source={{ uri: getCoverThumbnailImageUrl(recipe.image_url, 48) }}
                style={styles.previewImage}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={`${recipe.id}-${recipe.image_url}`}
              />
            ) : (
              <Image
                source={getHoloChefImage(recipe.id)}
                style={styles.previewImage}
                contentFit="cover"
                contentPosition={getHoloChefContentPosition(recipe.id, 1)}
                cachePolicy="memory-disk"
                recyclingKey={recipe.id}
              />
            )}
            <FitText style={[styles.previewTitle, { color: colors.text }]} numberOfLines={2}>
              {recipeTitle(recipe.title)}
            </FitText>
          </View>

          <ScrollView
            style={styles.daysScroll}
            contentContainerStyle={styles.daysList}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {PLAN_DAYS.map((day) => {
              const isPlanned = plannedDays.has(day);
              const isToday = day === today;
              const dayTitles = titlesByDay.get(day) ?? [];
              const hasPlanned = dayTitles.length > 0;
              const isExpanded = expandedDays.has(day);
              return (
                <TouchableOpacity
                  key={day}
                  activeOpacity={0.7}
                  onPress={() => handleToggleDay(day)}
                  testID={`plan-day-${day}`}
                  style={[
                    styles.dayRow,
                    {
                      backgroundColor: isPlanned ? colors.deepTurquoise + '15' : 'transparent',
                      borderColor: isPlanned ? colors.deepTurquoise : colors.cardBorder,
                    },
                  ]}
                >
                  <View style={styles.dayInfo}>
                    <View style={styles.dayLabelWrap}>
                      <Text style={[styles.dayLabel, { color: colors.text }]}>
                        {t(`recipesScreen.mealPlan.days.${day}`)}
                      </Text>
                      {isToday && (
                        <View style={[styles.todayBadge, { backgroundColor: colors.deepTurquoise }]}>
                          <Text style={styles.todayBadgeText}>
                            {t('recipesScreen.mealPlan.today')}
                          </Text>
                        </View>
                      )}
                      {hasPlanned && (
                        <TouchableOpacity
                          onPress={() => toggleExpanded(day)}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          style={[styles.peekButton, { backgroundColor: colors.deepTurquoise + '20' }]}
                        >
                          <Text style={[styles.peekCount, { color: colors.deepTurquoise }]}>
                            {dayTitles.length}
                          </Text>
                          <Ionicons
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={14}
                            color={colors.deepTurquoise}
                          />
                        </TouchableOpacity>
                      )}
                    </View>
                    {hasPlanned && isExpanded && (
                      <View style={[styles.plannedList, { backgroundColor: colors.deepTurquoise + '10' }]}>
                        {dayTitles.map((title, i) => (
                          <View key={`${day}-${i}`} style={styles.plannedRow}>
                            <View style={[styles.plannedDot, { backgroundColor: colors.deepTurquoise }]} />
                            <Text style={[styles.plannedItem, { color: colors.text }]}>
                              {title}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                    {isPlanned && (() => {
                      const entry = entryByDay.get(day);
                      return (
                        <View style={styles.mealPicker} testID={`plan-meal-picker-${day}`}>
                          <Text style={[styles.mealPickerLabel, { color: colors.textTertiary }]}>
                            {t('recipesScreen.mealPlan.whichMeal')}
                          </Text>
                          <View style={styles.mealChips}>
                            {MEAL_SLOTS.map((slot) => {
                              const chosen = entry?.mealSlot === slot;
                              return (
                                <TouchableOpacity
                                  key={slot}
                                  onPress={() => entry && setEntrySlot(entry.entryId, slot)}
                                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                                  style={[
                                    styles.mealChip,
                                    {
                                      borderColor: chosen ? colors.deepTurquoise : colors.cardBorder,
                                      backgroundColor: chosen ? colors.deepTurquoise + '26' : 'transparent',
                                    },
                                  ]}
                                  accessibilityRole="radio"
                                  accessibilityState={{ selected: chosen }}
                                  testID={`plan-meal-${day}-${slot}${chosen ? '-chosen' : ''}`}
                                >
                                  <Text
                                    style={[
                                      styles.mealChipText,
                                      { color: chosen ? colors.deepTurquoise : colors.textSecondary },
                                      chosen && styles.mealChipTextChosen,
                                    ]}
                                  >
                                    {t(`kcal.slot.${slot}`)}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })()}
                  </View>
                  <Ionicons
                    name={isPlanned ? 'checkmark-circle' : 'add-circle-outline'}
                    size={26}
                    color={isPlanned ? colors.deepTurquoise : colors.textSecondary}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            style={[styles.doneButton, { backgroundColor: colors.deepTurquoise }]}
            onPress={onClose}
            activeOpacity={0.85}
          >
            <Text style={styles.doneButtonText}>{t('recipesScreen.mealPlan.done')}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    maxHeight: '90%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.4)',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 19,
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  previewImage: {
    width: 48,
    height: 48,
    borderRadius: 12,
  },
  previewPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  daysScroll: {
    flexGrow: 0,
    flexShrink: 1,
    marginBottom: 16,
  },
  daysList: {
    gap: 8,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  dayInfo: {
    flex: 1,
    paddingRight: 12,
    gap: 4,
  },
  dayLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  peekButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  peekCount: {
    fontSize: 12,
    fontWeight: '700',
  },
  plannedList: {
    gap: 6,
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  plannedRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  plannedDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 6,
  },
  plannedItem: {
    flex: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
  },
  dayLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  mealPicker: {
    marginTop: 8,
    gap: 8,
  },
  mealPickerLabel: {
    fontSize: 12,
  },
  mealChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mealChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
  },
  mealChipText: {
    fontSize: 13,
  },
  mealChipTextChosen: {
    fontWeight: '600',
  },
  todayBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  todayBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  doneButton: {
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  doneButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
