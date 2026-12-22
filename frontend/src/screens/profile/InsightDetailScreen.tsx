/**
 * Insight Detail Screen
 * Drill-down view for each insight metric with day/month toggle and chart.
 * Premium Apple 2026 glassmorphism aesthetic: minimal, clear numbers, soft charts.
 */

import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import React, { useState, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  ScrollView as RNScrollView,
  TouchableOpacity as RNTouchableOpacity,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import { recipeTitle } from '@/utils/recipeTitle';

const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;

import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useInsightsStore, type DailyRollup, type CalorieLogEntry } from '@/store/useInsightsStore';
import { useUserStore } from '@/store/useUserStore';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { convertPrice, formatPrice } from '@/utils/currencyConversion';
import { useRecipeStore, normalizeRecipe } from '@/store/useRecipeStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { useCookingPlanStore } from '@/store/useCookingPlanStore';
import { useAuthStore } from '@/store/useAuthStore';
import { getRecipeLibraryById } from '@/services/recipeLibraryApi';
import { spacing, textStyles } from '@/theme';
import type { InsightDetailType, RootStackParamList } from '@/navigation/types';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';

const CHART_HEIGHT = 140;

type Period = 'day' | 'month';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isLibraryRecipe = (id?: string) => !!id && UUID_RE.test(id);

export const InsightDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  // Profile v2 look (9 Oct): header, group-card surface, eyebrow titles. Charts untouched.
  const v2 = useProfileV2();

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<any>();

  const type: InsightDetailType = route.params?.type || 'moneySaved';
  const [period, setPeriod] = useState<Period>('month');

  const { summary: insights, rollups, deleteCalorieEvent } = useInsightsStore();
  const { settings } = useUserStore();
  const currencyCode = useUserCurrency();

  // Weekly total from the cooking plan (per-serving nutrition + cost).
  // Recipe macros (calories/protein/carbs/fats) are already stored per serving —
  // every write path divides by servings before storing — so they are summed
  // as they are. Dividing again reported a fraction of a portion. Cost is
  // likewise already per serving.
  const plannedRecipes = useCookingPlanStore((s) => s.plannedRecipes);
  const weeklyPlan = useMemo(() => {
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fats = 0;
    let cost = 0;
    let hasCost = false;
    for (const p of plannedRecipes) {
      const r = p.recipe;
      if (!r) continue;
      calories += Math.max(r.calories || 0, 0);
      protein += Math.max(r.protein || 0, 0);
      carbs += Math.max(r.carbs || 0, 0);
      fats += Math.max(r.fats || 0, 0);
      const perServing = r.costPerServing ?? r.cost_per_serving;
      if (typeof perServing === 'number' && perServing > 0) {
        cost += perServing;
        hasCost = true;
      }
    }
    return {
      calories,
      protein,
      carbs,
      fats,
      cost,
      hasCost,
      count: plannedRecipes.length,
    };
  }, [plannedRecipes]);

  const productNames = useMemo(
    () => insights.topProducts.map(p => p.product_name),
    [insights.topProducts],
  );
  const { getTranslatedName } = useProductTranslation(productNames);

  const recipeIds = useMemo(
    () => [
      ...insights.topRecipes.map(r => r.recipe_id),
      ...insights.recentCalorieLog.filter(e => e.recipeId).map(e => e.recipeId!),
    ],
    [insights.topRecipes, insights.recentCalorieLog],
  );

  const recipeFallbackNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of insights.topRecipes) {
      if (r.recipe_id && r.recipe_name) map.set(r.recipe_id, r.recipe_name);
    }
    // Recent activity: translate every cooked recipe name. Entries without a
    // recipe id (e.g. Holo-generated meals) are keyed by their name so they get
    // localized by name instead of staying in the language they were logged in.
    for (const e of insights.recentCalorieLog) {
      if (e.eventType !== 'recipe_cooked' || !e.name) continue;
      map.set(e.recipeId || e.name, e.name);
    }
    return map;
  }, [insights.topRecipes, insights.recentCalorieLog]);

  const { getTranslatedRecipeName } = useRecipeNameTranslation(recipeIds, recipeFallbackNames);

  const { addItem: addShoppingItem, currentListId, createList } = useShoppingListStore();
  const handleShoppingLimit = useShoppingLimitGate();

  const handleAddProductToShopping = useCallback((productName: string) => {
    const translatedName = getTranslatedName(productName);
    holoAlert(
      t('profile.insights.addToShoppingTitle'),
      translatedName,
      [
        { text: t('profile.insights.addToShoppingNo'), style: 'cancel' },
        {
          text: t('profile.insights.addToShoppingYes'),
          onPress: async () => {
            try {
              const { user } = useAuthStore.getState();
              let listId = currentListId;
              if (!listId) {
                const userId = user?.id;
                listId = await createList('Shopping List', userId);
              }
              await addShoppingItem(listId, {
                name: productName,
                quantity: 1,
                unit: 'kg',
                aisle_category: 'other',
                is_checked: false,
                source: 'manual',
              });
            } catch (error) {
              if (handleShoppingLimit(error)) return;
              holoAlert('Error');
            }
          },
        },
      ],
    );
  }, [currentListId, createList, addShoppingItem, t, getTranslatedName, handleShoppingLimit]);

  const fetchingRef = useRef<Set<string>>(new Set());

  const handleOpenRecipe = useCallback(async (recipeId: string) => {
    if (!recipeId || fetchingRef.current.has(recipeId)) return;

    const storeState = useRecipeStore.getState();
    const existing = storeState.currentRecipe?.id === recipeId
      ? storeState.currentRecipe
      : storeState.recipes.find(r => r.id === recipeId)
        || storeState.searchResults.find(r => r.id === recipeId)
        || null;

    if (existing) {
      storeState.setCurrentRecipe(existing);
      navigation.navigate('RecipeDetail', { recipeId });
      return;
    }

    fetchingRef.current.add(recipeId);
    try {
      const lang = useLanguageStore.getState().language || 'en';
      const fetched = await getRecipeLibraryById(recipeId, undefined, lang);
      if (fetched) {
        const normalized = normalizeRecipe(fetched);
        useRecipeStore.getState().setCurrentRecipe(normalized);
        navigation.navigate('RecipeDetail', { recipeId });
      }
    } catch {
      // silent
    } finally {
      fetchingRef.current.delete(recipeId);
    }
  }, [navigation]);

  const onRecipePress = useCallback((recipeId: string) => {
    void handleOpenRecipe(recipeId);
  }, [handleOpenRecipe]);

  const handleDeleteMeal = useCallback((entry: CalorieLogEntry) => {
    holoAlert(
      t('profile.insights.deleteMealTitle'),
      `${entry.name} — ${entry.kcal} ${t('profile.insights.kcalUnit')}`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => deleteCalorieEvent(entry.id),
        },
      ],
    );
  }, [t, deleteCalorieEvent]);

  // Compute chart data based on period and type
  const chartData = useMemo(() => {
    if (rollups.length === 0) return [];

    const sorted = [...rollups].sort((a, b) => a.date.localeCompare(b.date));

    if (period === 'day') {
      const last14 = sorted.slice(-14);
      return last14.map(r => ({
        label: new Date(r.date).getDate().toString(),
        value: getValueForType(r, type, currencyCode),
      }));
    } else {
      const monthMap = new Map<string, { total: number; days: number }>();
      for (const r of sorted) {
        const monthKey = r.date.substring(0, 7);
        const entry = monthMap.get(monthKey) || { total: 0, days: 0 };
        entry.total += getValueForType(r, type, currencyCode);
        entry.days += 1;
        monthMap.set(monthKey, entry);
      }
      const useAvg = type === 'calories';
      return Array.from(monthMap.entries())
        .slice(-6)
        .map(([key, { total, days }]) => ({
          label: key.substring(5),
          value: useAvg && days > 0 ? Math.round(total / days) : total,
        }));
    }
  }, [rollups, period, type, currencyCode]);

  const maxValue = Math.max(...chartData.map(d => d.value), 1);

  // Title based on type
  const titles: Record<InsightDetailType, string> = {
    moneySaved: t('profile.insights.moneySaved'),
    wasteAvoided: t('profile.insights.wasteAvoided'),
    calories: t('profile.insights.calories'),
    topItems: t('profile.insights.topItems'),
  };

  // Hero labels per type
  const heroLabels: Record<InsightDetailType, string> = {
    moneySaved: t('profile.insights.moneySaved'),
    wasteAvoided: t('profile.insights.wasteAvoided'),
    calories: t('profile.insights.kcalToday'),
    topItems: t('profile.insights.topItems'),
  };

  const icons: Record<InsightDetailType, { name: string; color: string; bgLight: string; bgDark: string }> = {
    moneySaved: {
      name: 'wallet-outline',
      color: colors.deepTurquoise,
      bgLight: 'rgba(50, 192, 181, 0.08)',
      bgDark: 'rgba(50, 192, 181, 0.16)',
    },
    wasteAvoided: {
      name: 'leaf-outline',
      color: '#4CAF50',
      bgLight: 'rgba(76, 175, 80, 0.08)',
      bgDark: 'rgba(76, 175, 80, 0.16)',
    },
    calories: {
      name: 'flame-outline',
      color: '#FF9800',
      bgLight: 'rgba(255, 152, 0, 0.08)',
      bgDark: 'rgba(255, 152, 0, 0.16)',
    },
    topItems: {
      name: 'star-outline',
      color: '#673AB7',
      bgLight: 'rgba(103, 58, 183, 0.08)',
      bgDark: 'rgba(103, 58, 183, 0.16)',
    },
  };

  const iconInfo = icons[type];

  // Glassmorphism card style (v2: the Profile group card — same radius, flat border, no shadow)
  const glassCard = v2 ? {
    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.1)',
    borderRadius: 24,
  } : {
    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.06)',
    borderWidth: isLight ? 1 : 0.5,
    borderColor: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.10)',
    borderRadius: 24,
    ...(Platform.OS === 'ios' ? {
      shadowColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.3)',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 1,
      shadowRadius: 24,
    } : {}),
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        {v2 ? (
          <View style={styles.headerV2}>
            <SettingsPageHeader eyebrow={t('profile.insights.title')} title={titles[type]} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="insight-detail" />
          </View>
        ) : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {titles[type]}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        )}

        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          {...scrollProps}
        >
          {/* Hero Card */}
          <View style={[styles.heroCard, glassCard]}>
            <View style={[styles.heroIconCircle, { backgroundColor: isLight ? iconInfo.bgLight : iconInfo.bgDark }]}>
              <Ionicons name={iconInfo.name as any} size={26} color={iconInfo.color} />
            </View>
            <Text style={[styles.heroValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {getHeroValue(insights, type, currencyCode, t, getTranslatedName)}
            </Text>
            <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>
              {heroLabels[type]}
            </Text>
            {(
              (type === 'moneySaved' && insights.moneySavedConfidence < 80) ||
              (type === 'wasteAvoided' && insights.wasteConfidence < 80)
            ) && (
              <View style={[styles.heroEstimateBadge, { backgroundColor: `${iconInfo.color}18` }]}>
                <Text style={[styles.heroEstimateText, { color: iconInfo.color }]}>
                  {t('profile.insights.estimated')}
                </Text>
              </View>
            )}
          </View>

          {/* Period Toggle */}
          {type !== 'topItems' && (
            <View style={[
              styles.periodToggle,
              {
                backgroundColor: isLight ? 'rgba(120, 120, 128, 0.08)' : 'rgba(255, 255, 255, 0.06)',
              },
            ]}>
              {(['day', 'month'] as const).map(p => (
                <TouchableOpacity
                  key={p}
                  style={[
                    styles.periodButton,
                    period === p && {
                      backgroundColor: isLight ? '#FFFFFF' : 'rgba(255, 255, 255, 0.14)',
                      ...(Platform.OS === 'ios' && period === p ? {
                        shadowColor: 'rgba(0,0,0,0.08)',
                        shadowOffset: { width: 0, height: 1 },
                        shadowOpacity: 1,
                        shadowRadius: 4,
                      } : {}),
                    },
                  ]}
                  onPress={() => setPeriod(p)}
                >
                  <Text style={[
                    styles.periodText,
                    { color: period === p ? colors.text : colors.textSecondary },
                  ]}>
                    {p === 'day' ? t('common.day') : t('common.month')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Simple Bar Chart */}
          {chartData.length > 0 && type !== 'topItems' && (
            <View style={[styles.chartCard, glassCard, { padding: spacing.lg }]}>
              <View style={styles.chartContainer}>
                {chartData.map((d, i) => {
                  const barHeight = maxValue > 0 ? (d.value / maxValue) * CHART_HEIGHT : 0;
                  return (
                    <View key={i} style={styles.barColumn}>
                      <View style={styles.barWrapper}>
                        <View
                          style={[
                            styles.bar,
                            {
                              height: Math.max(barHeight, 3),
                              backgroundColor: iconInfo.color,
                              opacity: 0.7,
                            },
                          ]}
                        />
                      </View>
                      <Text style={[styles.barLabel, { color: colors.textSecondary }]}>
                        {d.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Empty state for chart types with no data */}
          {chartData.length === 0 && type !== 'topItems' && (
            <View style={[styles.emptyChartCard, glassCard, { padding: spacing.xl }]}>
              <Ionicons name="bar-chart-outline" size={32} color={colors.textSecondary} style={{ opacity: 0.3 }} />
              <Text style={[styles.emptyChartText, { color: colors.textSecondary }]}>
                {t('profile.insights.noDataYet')}
              </Text>
            </View>
          )}

          {/* Breakdown List - Top Items */}
          {type === 'topItems' && (
            <View style={[styles.listCard, glassCard, { padding: spacing.lg }]}>
              <Text style={v2 ? [styles.listTitleV2, { color: colors.textTertiary }] : [styles.listTitle, { color: colors.text }]}>
                {t('profile.insights.topItems')}
              </Text>
              {insights.topProducts.length > 0 ? (
                insights.topProducts.map((p, i) => (
                  <View key={`prod-${i}`} style={[
                    styles.listItem,
                    i < insights.topProducts.length - 1 && {
                      borderBottomWidth: 0.5,
                      borderBottomColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)',
                    },
                  ]}>
                    <View style={[styles.listRankBadge, { backgroundColor: `${colors.deepTurquoise}14` }]}>
                      <Text style={[styles.listRank, { color: colors.deepTurquoise }]}>{i + 1}</Text>
                    </View>
                    <Text style={[styles.listName, { color: colors.text }]} numberOfLines={1}>
                      {getTranslatedName(p.product_name)}
                    </Text>
                    <Text style={[styles.listMeta, { color: colors.textSecondary }]}>
                      {Math.round(p.total_g / 1000 * 10) / 10} {t('common.kg')}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleAddProductToShopping(p.product_name)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={styles.addToShoppingBtn}
                    >
                      <Ionicons name="add-circle-outline" size={22} color={colors.deepTurquoise} />
                    </TouchableOpacity>
                  </View>
                ))
              ) : (
                <View style={styles.emptyListContainer}>
                  <Ionicons name="leaf-outline" size={28} color={colors.textSecondary} style={{ opacity: 0.3 }} />
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {t('profile.insights.noDataYet')}
                  </Text>
                </View>
              )}

              {insights.topRecipes.length > 0 && (
                <>
                  <View style={[styles.listSeparator, { backgroundColor: colors.divider }]} />
                  <Text style={[styles.listSubtitle, { color: colors.textSecondary }]}>
                    {t('common.topRecipes')}
                  </Text>
                  {insights.topRecipes.map((r, i) => (
                    <TouchableOpacity
                      key={`rec-${i}`}
                      activeOpacity={0.6}
                      onPress={() => r.recipe_id && onRecipePress(r.recipe_id)}
                      style={[
                        styles.listItem,
                        i < insights.topRecipes.length - 1 && {
                          borderBottomWidth: 0.5,
                          borderBottomColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)',
                        },
                      ]}
                    >
                      <View style={[styles.listRankBadge, { backgroundColor: 'rgba(103, 58, 183, 0.08)' }]}>
                        <Text style={[styles.listRank, { color: '#673AB7' }]}>{i + 1}</Text>
                      </View>
                      <Text style={[styles.listName, { color: colors.text }]} numberOfLines={1}>{recipeTitle(getTranslatedRecipeName(r.recipe_id, r.recipe_name))}</Text>
                      <View style={styles.listMetaRow}>
                        <Text style={[styles.listMeta, { color: colors.textSecondary }]}>
                          {r.count}x
                        </Text>
                        <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} style={{ opacity: 0.4, marginLeft: 6 }} />
                      </View>
                    </TouchableOpacity>
                  ))}
                </>
              )}
            </View>
          )}

          {/* Weekly Total from the cooking plan */}
          {type === 'calories' && weeklyPlan.count > 0 && (
            <View style={[styles.weeklyCard, glassCard, { padding: spacing.lg }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 18 }}>
                <View style={{ width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 10, backgroundColor: 'rgba(255, 152, 0, 0.10)' }}>
                  <Ionicons name="calendar-outline" size={16} color="#FF9800" />
                </View>
                <Text style={[styles.weeklyTitle, { color: colors.text }]}>
                  {t('recipesScreen.mealPlan.weeklyTotalTitle', 'Weekly total')}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                {[
                  { key: 'calories', value: `${Math.round(weeklyPlan.calories)}`, label: t('recipeDetailScreen.nutritionLabels.kcal'), icon: 'flame', color: '#FF9800' },
                  { key: 'protein', value: `${Math.round(weeklyPlan.protein)}${t('recipeDetailScreen.units.gShort')}`, label: t('recipeDetailScreen.nutritionLabels.protein'), icon: 'barbell', color: colors.mintTeal },
                  { key: 'carbs', value: `${Math.round(weeklyPlan.carbs)}${t('recipeDetailScreen.units.gShort')}`, label: t('recipeDetailScreen.nutritionLabels.carbs'), icon: 'leaf', color: colors.deepTurquoise },
                  { key: 'fats', value: `${Math.round(weeklyPlan.fats)}${t('recipeDetailScreen.units.gShort')}`, label: t('recipeDetailScreen.nutritionLabels.fats'), icon: 'water', color: colors.fresh },
                ].map((m) => (
                  <View key={m.key} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 2 }}>
                    <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 6, backgroundColor: `${m.color}22` }}>
                      <Ionicons name={m.icon as any} size={14} color={m.color} />
                    </View>
                    <Text style={[styles.weeklyValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      {m.value}
                    </Text>
                    <Text style={[styles.weeklyLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                      {m.label}
                    </Text>
                  </View>
                ))}
              </View>
              {weeklyPlan.hasCost && (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, paddingTop: 16, borderTopWidth: 0.5, borderTopColor: colors.divider }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 10, backgroundColor: `${colors.gold}22` }}>
                      <Ionicons name="cash-outline" size={14} color={colors.gold} />
                    </View>
                    <Text style={[styles.weeklyCostLabel, { color: colors.textSecondary }]}>
                      {t('recipesScreen.mealPlan.estimatedCost', 'Est. cost')}
                    </Text>
                  </View>
                  <Text style={[styles.weeklyCostValue, { color: colors.gold }]}>
                    {formatPrice(convertPrice(weeklyPlan.cost, currencyCode), currencyCode)}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Calorie Details */}
          {type === 'calories' && (
            <View style={[styles.calorieCard, glassCard, { padding: spacing.lg }]}>
              <View style={styles.calorieDetailRow}>
                <View style={styles.calorieDetailItem}>
                  <View style={[styles.calorieDetailIcon, { backgroundColor: 'rgba(255, 152, 0, 0.08)' }]}>
                    <Ionicons name="flame-outline" size={20} color="#FF9800" />
                  </View>
                  <Text style={[styles.calorieDetailValue, { color: colors.text }]}>
                    {Math.round(insights.kcalToday).toLocaleString()}
                  </Text>
                  <Text style={[styles.calorieDetailLabel, { color: colors.textSecondary }]}>
                    {t('profile.insights.kcalToday')}
                  </Text>
                  <Text style={[styles.calorieDetailSub, { color: colors.textSecondary }]}>
                    {t('profile.insights.kcalUnit')}
                  </Text>
                </View>
                <View style={[styles.calorieDetailDivider, { backgroundColor: colors.divider }]} />
                <View style={styles.calorieDetailItem}>
                  <View style={[styles.calorieDetailIcon, { backgroundColor: 'rgba(255, 152, 0, 0.06)' }]}>
                    <Ionicons name="calendar-outline" size={20} color="#FF9800" />
                  </View>
                  <Text style={[styles.calorieDetailValue, { color: colors.text }]}>
                    {Math.round(insights.kcalMonthlyAvg).toLocaleString()}
                  </Text>
                  <Text style={[styles.calorieDetailLabel, { color: colors.textSecondary }]}>
                    {t('profile.insights.kcalAvgDay')}
                  </Text>
                  <Text style={[styles.calorieDetailSub, { color: colors.textSecondary }]}>
                    {t('profile.insights.kcalUnit')}
                  </Text>
                </View>
                <View style={[styles.calorieDetailDivider, { backgroundColor: colors.divider }]} />
                <View style={styles.calorieDetailItem}>
                  <View style={[styles.calorieDetailIcon, { backgroundColor: 'rgba(255, 152, 0, 0.06)' }]}>
                    <Ionicons name="trending-up-outline" size={20} color="#FF9800" />
                  </View>
                  <Text style={[styles.calorieDetailValue, { color: colors.text }]}>
                    {Math.round(insights.kcalThisMonth).toLocaleString()}
                  </Text>
                  <Text style={[styles.calorieDetailLabel, { color: colors.textSecondary }]}>
                    {t('profile.insights.kcalThisMonth')}
                  </Text>
                  <Text style={[styles.calorieDetailSub, { color: colors.textSecondary }]}>
                    {t('profile.insights.kcalUnit')}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* Recent Activity Feed */}
          {type === 'calories' && (
            <View style={[styles.activityCard, glassCard, { padding: spacing.lg }]}>
              <View style={styles.activityHeader}>
                <Text style={[styles.activityTitle, { color: colors.text }]}>
                  {t('profile.insights.recentActivity')}
                </Text>
                {insights.recentCalorieLog.length > 0 && (
                  <Text style={[styles.activityHint, { color: colors.textSecondary }]}>
                    {t('profile.insights.longPressToDelete')}
                  </Text>
                )}
              </View>
              {insights.recentCalorieLog.length > 0 ? (
                insights.recentCalorieLog.slice(0, 5).map((entry, i) => (
                  <TouchableOpacity
                    key={`cal-${entry.id}`}
                    activeOpacity={isLibraryRecipe(entry.recipeId) ? 0.6 : 1}
                    onPress={() => { if (isLibraryRecipe(entry.recipeId)) onRecipePress(entry.recipeId!); }}
                    onLongPress={() => handleDeleteMeal(entry)}
                    delayLongPress={400}
                    style={[
                      styles.activityItem,
                      i < Math.min(insights.recentCalorieLog.length, 5) - 1 && {
                        borderBottomWidth: 0.5,
                        borderBottomColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)',
                      },
                    ]}
                  >
                    <View style={[
                      styles.activityIcon,
                      {
                        backgroundColor: entry.eventType === 'recipe_cooked'
                          ? 'rgba(255, 152, 0, 0.08)'
                          : 'rgba(76, 175, 80, 0.08)',
                      },
                    ]}>
                      <Ionicons
                        name={entry.eventType === 'recipe_cooked' ? 'restaurant-outline' : 'nutrition-outline'}
                        size={14}
                        color={entry.eventType === 'recipe_cooked' ? '#FF9800' : '#4CAF50'}
                      />
                    </View>
                    <View style={styles.activityContent}>
                      <Text style={[styles.activityName, { color: colors.text }]} numberOfLines={1}>
                        {entry.eventType === 'recipe_cooked'
                          ? recipeTitle(getTranslatedRecipeName(entry.recipeId || entry.name, entry.name))
                          : entry.name}
                      </Text>
                      <Text style={[styles.activityTime, { color: colors.textSecondary }]}>
                        {formatRelativeTime(entry.occurredAt, t)}
                      </Text>
                    </View>
                    <Text style={[styles.activityKcal, { color: colors.text }]}>
                      {entry.kcal.toLocaleString()}
                    </Text>
                    <Text style={[styles.activityKcalUnit, { color: colors.textSecondary }]}>
                      {t('profile.insights.kcalUnit')}
                    </Text>
                    {isLibraryRecipe(entry.recipeId) && (
                      <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} style={{ opacity: 0.4, marginLeft: 4 }} />
                    )}
                  </TouchableOpacity>
                ))
              ) : (
                <View style={styles.emptyListContainer}>
                  <Ionicons name="flame-outline" size={28} color={colors.textSecondary} style={{ opacity: 0.3 }} />
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {t('profile.insights.noMealsYet')}
                  </Text>
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {!v2 && <ScrollArrows {...arrowProps} />}
      </SafeAreaView>
    </ScreenBackground>
  );
};

// ---------- Helpers ----------

function formatRelativeTime(isoDate: string, t: (key: string, opts?: any) => string): string {
  if (!isoDate) return '';
  const now = Date.now();
  const then = new Date(isoDate).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return t('common.relativeShort.now');
  if (diffMin < 60) return t('common.relativeShort.minutes', { n: diffMin });
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return t('common.relativeShort.hours', { n: diffHours });
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return t('common.relativeShort.days', { n: diffDays });
  const diffWeeks = Math.floor(diffDays / 7);
  return t('common.relativeShort.weeks', { n: diffWeeks });
}

function getValueForType(r: DailyRollup, type: InsightDetailType, currencyCode: string): number {
  switch (type) {
    case 'moneySaved':
      return convertPrice(r.saved_cooking_base + r.saved_waste_base, currencyCode);
    case 'wasteAvoided':
      return r.rescued_g / 1000;
    case 'calories':
      return r.kcal;
    default:
      return 0;
  }
}

function getHeroValue(
  insights: ReturnType<typeof useInsightsStore.getState>['summary'],
  type: InsightDetailType,
  currencyCode: string,
  t: (key: string, opts?: any) => string,
  translateName?: (name: string) => string,
): string {
  switch (type) {
    case 'moneySaved': {
      const amount = formatPrice(convertPrice(insights.moneySavedMonth, currencyCode), currencyCode);
      return insights.moneySavedMonth > 0 ? t('common.approx', { amount }) : amount;
    }
    case 'wasteAvoided': {
      const val = Math.round(insights.rescuedKgMonth * 10) / 10;
      return `${val} ${t('common.kg')}`;
    }
    case 'calories': {
      const val = Math.round(insights.kcalToday);
      return `${val.toLocaleString()} ${t('profile.insights.kcalUnit')}`;
    }
    case 'topItems': {
      if (insights.topProducts.length === 0) return '—';
      const name = insights.topProducts[0].product_name;
      return translateName ? translateName(name) : name;
    }
    default:
      return '—';
  }
}

// ---------- Styles ----------

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Profile v2 (9 Oct)
  headerV2: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  listTitleV2: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', marginBottom: 12 },
  headerTitle: {
    ...textStyles.h3,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
    flex: 1,
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  headerSpacer: {
    width: 36,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing['4xl'] + 50,
    gap: 16,
  },
  heroCard: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: spacing.lg,
  },
  heroIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  heroValue: {
    ...textStyles.h2,
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -1.2,
    marginBottom: 6,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  heroLabel: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '400',
    opacity: 0.6,
    letterSpacing: 0.1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  heroEstimateBadge: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  heroEstimateText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  periodToggle: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    alignSelf: 'center',
  },
  periodButton: {
    paddingHorizontal: 24,
    paddingVertical: 7,
    borderRadius: 8,
  },
  periodText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  chartCard: {
    overflow: 'hidden',
  },
  chartContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: CHART_HEIGHT + 24,
    gap: 3,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
  },
  barWrapper: {
    height: CHART_HEIGHT,
    justifyContent: 'flex-end',
    width: '100%',
    alignItems: 'center',
  },
  bar: {
    width: '55%',
    borderRadius: 5,
    minWidth: 4,
  },
  barLabel: {
    fontSize: 9,
    marginTop: 6,
    fontWeight: '500',
    opacity: 0.6,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  emptyChartCard: {
    alignItems: 'center',
    gap: 10,
  },
  emptyChartText: {
    fontSize: 13,
    fontWeight: '500',
    opacity: 0.5,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  listCard: {
    overflow: 'hidden',
  },
  listTitle: {
    ...textStyles.h3,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 12,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  listSubtitle: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
    marginBottom: spacing.sm,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  listRankBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  listRank: {
    fontSize: 12,
    fontWeight: '700',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  listName: {
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
    letterSpacing: -0.1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  listMeta: {
    fontSize: 12,
    fontWeight: '500',
    opacity: 0.55,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  addToShoppingBtn: {
    marginLeft: 8,
    padding: 2,
  },
  listMetaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  listSeparator: {
    height: 0.5,
    marginVertical: 14,
    opacity: 0.2,
  },
  emptyListContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    opacity: 0.5,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  weeklyCard: {
    overflow: 'hidden',
  },
  weeklyTitle: {
    ...textStyles.h3,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  weeklyValue: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  weeklyLabel: {
    ...textStyles.caption,
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    opacity: 0.7,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  weeklyCostLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  weeklyCostValue: {
    ...textStyles.h2,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  calorieCard: {
    overflow: 'hidden',
  },
  calorieDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  calorieDetailItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  calorieDetailIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  calorieDetailDivider: {
    width: 0.5,
    height: 80,
    opacity: 0.2,
    marginHorizontal: 4,
  },
  calorieDetailValue: {
    ...textStyles.h2,
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.8,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  calorieDetailLabel: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
    marginTop: 3,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  calorieDetailSub: {
    ...textStyles.caption,
    fontSize: 10,
    marginTop: 2,
    opacity: 0.4,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  activityCard: {
    overflow: 'hidden',
  },
  activityHeader: {
    flexDirection: 'row' as const,
    alignItems: 'baseline' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 12,
  },
  activityTitle: {
    ...textStyles.h3,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  activityHint: {
    fontSize: 10,
    fontWeight: '400',
    opacity: 0.4,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  activityIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  activityContent: {
    flex: 1,
    marginRight: 8,
  },
  activityName: {
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  activityTime: {
    fontSize: 11,
    fontWeight: '400',
    opacity: 0.5,
    marginTop: 1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  activityKcal: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.3,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  activityKcalUnit: {
    fontSize: 10,
    fontWeight: '500',
    opacity: 0.45,
    marginLeft: 2,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
});
