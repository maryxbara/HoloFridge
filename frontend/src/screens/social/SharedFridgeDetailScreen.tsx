/**
 * Shared Fridge Detail Screen
 * Full view of a shared fridge with all information and interactive items display
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { Button } from '@/components/ui/Button';
import { Shelf } from '@/components/ui/Shelf';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles } from '@/theme';
import { useSocialStore, SharedFridge } from '@/store/useSocialStore';
import { useAuthStore } from '@/store/useAuthStore';
import { apiClient } from '@/services/api';
import type { InventoryItem } from '@/store/useInventoryStore';
import { INVENTORY_CATEGORIES, INVENTORY_LOCATIONS } from '@/config/constants';

type StorageKey = InventoryItem['location'];

interface CategoryConfig {
  key: string;
  icon: string;
  nameKey?: string;
  label?: string;
}

const FRIDGE_CATEGORIES: CategoryConfig[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🥬', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, icon: '🥛', nameKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, icon: '🥩', nameKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, icon: '🍞', nameKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, icon: '🫒', nameKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, icon: '🍱', nameKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, icon: '🍫', nameKey: 'home.categories.sweetsSnacks' },
];

const PANTRY_CATEGORIES: CategoryConfig[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🍌', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, icon: '🍚', nameKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, icon: '🫘', nameKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, icon: '🧂', nameKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, icon: '🥐', nameKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, icon: '🥫', nameKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, icon: '🥤', nameKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, icon: '🫙', nameKey: 'home.pantryCategories.oilsVinegarSauces' },
];

const FREEZER_CATEGORIES: CategoryConfig[] = [
  { key: 'frozen_protein', icon: '🐟', nameKey: 'home.freezerCategories.frozenProtein' },
  { key: 'frozen_veg', icon: '🥦', nameKey: 'home.freezerCategories.frozenVeg' },
  { key: 'frozen_meals', icon: '🍲', nameKey: 'home.freezerCategories.frozenMeals' },
  { key: 'desserts', icon: '🍨', nameKey: 'home.freezerCategories.desserts' },
  { key: 'ice', icon: '🧊', nameKey: 'home.freezerCategories.ice' },
];

const LONG_TERM_CATEGORIES: CategoryConfig[] = [
  { key: 'bulk_storage', icon: '📦', nameKey: 'home.longTermCategories.bulkStorage' },
  { key: 'ferments', icon: '🥒', nameKey: 'home.longTermCategories.ferments' },
  { key: 'preserves', icon: '🍯', nameKey: 'home.longTermCategories.preserves' },
  { key: 'emergency', icon: '🧺', nameKey: 'home.longTermCategories.emergency' },
];

const STORAGE_SEGMENTS: { key: StorageKey; labelKey: string }[] = [
  { key: INVENTORY_LOCATIONS.FRIDGE, labelKey: 'inventory.locations.fridge' },
  { key: INVENTORY_LOCATIONS.FREEZER, labelKey: 'inventory.locations.freezer' },
  { key: INVENTORY_LOCATIONS.PANTRY, labelKey: 'inventory.locations.pantry' },
  { key: INVENTORY_LOCATIONS.LONG_TERM, labelKey: 'inventory.locations.longTerm' },
];

const STORAGE_CATEGORY_MAP: Record<StorageKey, CategoryConfig[]> = {
  fridge: FRIDGE_CATEGORIES,
  pantry: PANTRY_CATEGORIES,
  freezer: FREEZER_CATEGORIES,
  longTerm: LONG_TERM_CATEGORIES,
};

export const SharedFridgeDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const glassSurface = isLight ? 'rgba(255, 255, 255, 0.65)' : 'rgba(255, 255, 255, 0.08)';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.3)';

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const { fridgeId, fridge: passedFridge } = route.params || {};
  const { feed, favoriteFridge, unfavoriteFridge, awardFridge, removeAward, followUser, unfollowUser } = useSocialStore();
  const { user: currentUser, session } = useAuthStore();

  const [fridge, setFridge] = useState<SharedFridge | null>(passedFridge || null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(!passedFridge);
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  // holds a translation key, so the failure text follows the app language
  const [error, setError] = useState<string | null>(null);
  const [storageType, setStorageType] = useState<StorageKey>('fridge');

  useEffect(() => {
    loadFridge();
  }, [fridgeId, feed, passedFridge]);

  useEffect(() => {
    if (fridge && !fridge.id.startsWith('example-')) {
      loadItems();
    }
  }, [fridge]);

  const loadFridge = () => {
    // If fridge was passed directly, use it immediately
    if (passedFridge) {
      setFridge(passedFridge);
      setIsLoading(false);
      setError(null);
      return;
    }

    // Otherwise, try to find it in the feed
    if (fridgeId) {
      const foundFridge = feed.find((f) => f.id === fridgeId);
      if (foundFridge) {
        setFridge(foundFridge);
        setIsLoading(false);
        setError(null);
      } else {
        // If not found in feed, try to fetch from API
        fetchFridgeFromAPI();
      }
    } else {
      setIsLoading(false);
      setError('social.noFridgeId');
    }
  };

  const fetchFridgeFromAPI = async () => {
    if (!fridgeId || !session?.access_token) {
      setIsLoading(false);
      setError('social.unableToLoadFridge');
      return;
    }

    try {
      setIsLoading(true);
      const response = await apiClient.get<SharedFridge>(
        `/api/social/fridges/${fridgeId}`,
        session.access_token
      );

      if (response.success && response.data) {
        setFridge(response.data);
        setError(null);
      } else {
        setError('social.fridgeNotFoundTitle');
      }
    } catch (err) {
      console.warn('Failed to fetch fridge:', err);
      setError('social.failedToLoadFridge');
    } finally {
      setIsLoading(false);
    }
  };

  const loadItems = async () => {
    if (!fridge || fridge.id.startsWith('example-')) return;
    
    setIsLoadingItems(true);
    try {
      const response = await apiClient.get<InventoryItem[]>(
        `/api/social/fridges/${fridge.id}/items`,
        session?.access_token
      );

      if (response.success && response.data) {
        setItems(response.data || []);
      }
    } catch (error) {
      console.warn('Failed to load fridge items:', error);
    } finally {
      setIsLoadingItems(false);
    }
  };

  const handleFavorite = async () => {
    if (!fridge) return;
    const isFavorite = fridge.isFavorite || false;
    const previous = fridge;
    const optimistic = {
      ...fridge,
      isFavorite: !isFavorite,
      favoritesCount: Math.max(0, (fridge.favoritesCount || 0) + (isFavorite ? -1 : 1)),
    };

    setFridge(optimistic);

    const updated = isFavorite ? await unfavoriteFridge(fridge.id) : await favoriteFridge(fridge.id);
    if (updated) {
      setFridge(updated);
    } else {
      setFridge(previous);
    }
  };

  const handleAward = async (awardType: string) => {
    if (!fridge) return;
    const hasAward = fridge.userAwards?.includes(awardType) || false;
    const previous = fridge;

    const optimistic = () => {
      const userAwards = new Set(fridge.userAwards || []);
      if (hasAward) {
        userAwards.delete(awardType);
      } else {
        userAwards.add(awardType);
      }
      const awardsByType = { ...(fridge.awardsByType || {}) };
      awardsByType[awardType] = Math.max(0, (awardsByType[awardType] || 0) + (hasAward ? -1 : 1));
      return {
        ...fridge,
        userAwards: Array.from(userAwards),
        awardsByType,
        awardsCount: Math.max(0, (fridge.awardsCount || 0) + (hasAward ? -1 : 1)),
      };
    };

    setFridge(optimistic());

    const updated = hasAward
      ? await removeAward(fridge.id, awardType)
      : await awardFridge(fridge.id, awardType);

    if (updated) {
      setFridge(updated);
    } else {
      setFridge(previous);
    }
  };

  const handleFollow = async () => {
    if (!fridge?.user) return;
    const isFollowing = fridge.user.isFollowing || false;
    const previousUser = fridge.user;

    setFridge({
      ...fridge,
      user: { ...fridge.user, isFollowing: !isFollowing },
    });

    const success = isFollowing
      ? await unfollowUser(fridge.user.id)
      : await followUser(fridge.user.id);

    if (!success) {
      setFridge({
        ...fridge,
        user: previousUser,
      });
    }
  };

  const navigateToUserProfile = () => {
    if (fridge?.user) {
      (navigation as any).navigate('UserProfile', { userId: fridge.user.id, username: fridge.user.username });
    }
  };

  const storageItems = items.filter((item) => item.location === storageType);
  const categories = STORAGE_CATEGORY_MAP[storageType];

  const getCategoryItems = (category: string) => {
    return storageItems.filter((item) => item.category === category);
  };

  const getCategoryStatus = (category: string): 'fresh' | 'warning' | 'critical' => {
    const categoryItems = getCategoryItems(category);
    if (categoryItems.length === 0) return 'fresh';

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const hasExpiring = categoryItems.some((item) => {
      if (!item.expiration_date) return false;
      const expDate = new Date(item.expiration_date);
      const daysDiff = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return daysDiff <= 3 && daysDiff >= 0;
    });

    const hasExpired = categoryItems.some((item) => {
      if (!item.expiration_date) return false;
      const expDate = new Date(item.expiration_date);
      return expDate.getTime() < today.getTime();
    });

    if (hasExpired) return 'critical';
    if (hasExpiring) return 'warning';
    return 'fresh';
  };

  const getStatusColor = (status: 'fresh' | 'warning' | 'critical') => {
    switch (status) {
      case 'fresh':
        return colors.fresh;
      case 'warning':
        return colors.warning;
      case 'critical':
        return colors.critical;
    }
  };

  if (isLoading) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>{t('social.fridgeDetails', 'Fridge Details')}</Text>
            <View style={styles.placeholder} />
          </View>
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.deepTurquoise} />
            <Text style={[styles.loadingText, { color: colors.textSecondary, marginTop: spacing.base }]}>
              {t('social.loadingFridgeDetails')}
            </Text>
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (error || !fridge) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>{t('social.fridgeDetails', 'Fridge Details')}</Text>
            <View style={styles.placeholder} />
          </View>
          <Card style={styles.emptyCard} padding={spacing['3xl']}>
            <Text style={styles.emptyEmoji}>🧊</Text>
            <Text style={[styles.emptyText, { color: colors.text }]}>
              {t(error || 'social.fridgeNotFoundTitle')}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary, marginTop: spacing.base }]}>
              {error 
                ? t('common.connectionError')
                : t('social.fridgeNotFound')}
            </Text>
            <Button
              title={t('common.back')}
              onPress={() => navigation.goBack()}
              variant="primary"
              style={{ marginTop: spacing.lg }}
            />
          </Card>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const hasBestFridgeAward = fridge.userAwards?.includes('best_fridge') || false;
  const awardsByType = fridge.awardsByType || {};
  const isExample = fridge.id.startsWith('example-');

  const expiringSoon = storageItems.filter((item) => {
    if (!item.expiration_date) return false;
    const expDate = new Date(item.expiration_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysDiff = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return daysDiff <= 3 && daysDiff >= 0;
  }).length;

  const expiredCount = storageItems.filter((item) => {
    if (!item.expiration_date) return false;
    const expDate = new Date(item.expiration_date);
    return expDate.getTime() < Date.now();
  }).length;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled={true}
          {...scrollProps}
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>{t('social.fridgeDetails', 'Fridge Details')}</Text>
            <View style={styles.placeholder} />
          </View>

          {/* Fridge Image - Full Size */}
          <View style={styles.imageContainer}>
            {fridge.image_url ? (
              <Image
                source={{ uri: fridge.image_url }}
                style={styles.fridgeImage}
                resizeMode="cover"
                onError={() => {
                  console.log('Fridge image failed to load:', fridge.image_url);
                }}
              />
            ) : (
              <View style={[styles.fridgeImagePlaceholder, { backgroundColor: accentSurface }]}>
                <Ionicons name="restaurant-outline" size={64} color={colors.deepTurquoise} />
              </View>
            )}
          </View>

          {/* User Header */}
          {fridge.user && (
            <Card style={styles.userCard} padding={spacing.lg}>
              <TouchableOpacity
                style={styles.userInfo}
                onPress={isExample ? undefined : navigateToUserProfile}
                activeOpacity={isExample ? 1 : 0.7}
                disabled={isExample}
              >
                {fridge.user.avatar_url ? (
                  <Image
                    source={{ uri: fridge.user.avatar_url }}
                    style={styles.avatar}
                  />
                ) : (
                  <View style={[styles.avatarPlaceholder, { backgroundColor: accentSurface }]}>
                    <Text style={styles.avatarText}>
                      {fridge.user.full_name?.[0]?.toUpperCase() || fridge.user.username?.[0]?.toUpperCase() || 'U'}
                    </Text>
                  </View>
                )}
                <View style={styles.userDetails}>
                  <Text style={[styles.userName, { color: colors.text }]}>
                    {fridge.user.full_name || fridge.user.username || t('common.anonymous')}
                  </Text>
                  {fridge.user.username && (
                    <Text style={[styles.userHandle, { color: colors.textSecondary }]}>
                      @{fridge.user.username}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
              {fridge.user.id !== currentUser?.id && !isExample && (
                <Button
                  title={fridge.user.isFollowing ? t('social.following') : t('social.follow')}
                  onPress={handleFollow}
                  variant={fridge.user.isFollowing ? 'secondary' : 'primary'}
                  size="medium"
                  style={styles.followButton}
                />
              )}
            </Card>
          )}

          {/* Fridge Info Card */}
          <Card style={styles.contentCard} padding={spacing['2xl']}>
            {/* Example badge */}
            {isExample && (
              <View style={[styles.exampleBadge, { backgroundColor: colors.mintTeal + '20' }]}>
                <Ionicons name="sparkles" size={14} color={colors.mintTeal} />
                <Text style={[styles.exampleBadgeText, { color: colors.mintTeal }]}>
                  {t('social.exampleFridge')}
                </Text>
              </View>
            )}

            {/* Awards badge */}
            {hasBestFridgeAward && (
              <View style={[styles.awardBadge, { backgroundColor: colors.warning + '20' }]}>
                <Ionicons name="trophy" size={16} color={colors.warning} />
                <Text style={[styles.awardBadgeText, { color: colors.warning }]}>
                  {t('social.bestFridge')}
                </Text>
              </View>
            )}

            <Text style={[styles.fridgeTitle, { color: colors.text }]}>
              {fridge.title}
            </Text>
            {fridge.description && (
              <Text style={[styles.fridgeDescription, { color: colors.textSecondary }]}>
                {fridge.description}
              </Text>
            )}
            
            {/* Fridge Context - Show if available */}
            {(fridge.items_count > 0 || fridge.categories_count > 0) && (
              <View style={styles.fridgeContext}>
                <Text style={[styles.contextLabel, { color: colors.textSecondary }]}>
                  {t('social.fridgeContext')}
                </Text>
                <View style={styles.contextItems}>
                  {fridge.items_count > 0 && (
                    <View style={styles.contextItem}>
                      <Ionicons name="cube-outline" size={16} color={colors.deepTurquoise} />
                      <Text style={[styles.contextText, { color: colors.text }]}>
                        {t('manualAdd.itemCount', { count: fridge.items_count })}
                      </Text>
                    </View>
                  )}
                  {fridge.categories_count > 0 && (
                    <View style={styles.contextItem}>
                      <Ionicons name="grid-outline" size={16} color={colors.mintTeal} />
                      <Text style={[styles.contextText, { color: colors.text }]}>
                        {t('social.categoryCount', { count: fridge.categories_count })}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* Stats Overview */}
            <View style={styles.statsOverview}>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {storageItems.length}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  {t('social.stats.items')}
                </Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {expiringSoon}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  {t('social.stats.expiringSoon')}
                </Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {fridge.categories_count || 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  {t('social.stats.categories')}
                </Text>
              </View>
            </View>

            {/* Actions */}
            <View style={styles.fridgeActions}>
              <TouchableOpacity
                onPress={handleFavorite}
                style={[
                  styles.actionButton,
                  isExample && { opacity: 0.6 }
                ]}
                disabled={isExample}
                activeOpacity={isExample ? 1 : 0.7}
              >
                <Ionicons
                  name={fridge.isFavorite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={fridge.isFavorite ? '#FF6B6B' : colors.textSecondary}
                />
                <Text style={[
                  styles.actionText,
                  { 
                    color: fridge.isFavorite ? '#FF6B6B' : colors.textSecondary
                  }
                ]}>
                  {fridge.isFavorite ? t('social.favorited') : t('social.favorite')}
                </Text>
              </TouchableOpacity>
              {fridge.user?.id !== currentUser?.id && !isExample && (
                <TouchableOpacity
                  onPress={() => handleAward('best_fridge')}
                  style={styles.actionButton}
                >
                  <Ionicons
                    name={hasBestFridgeAward ? 'trophy' : 'trophy-outline'}
                    size={20}
                    color={hasBestFridgeAward ? colors.warning : colors.textSecondary}
                  />
                  <Text style={[
                    styles.actionText,
                    { color: hasBestFridgeAward ? colors.warning : colors.textSecondary }
                  ]}>
                    {hasBestFridgeAward ? t('social.awarded') : t('social.award')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </Card>

          {/* Items Display - Only show if not example and items are loaded */}
          {!isExample && (
            <>
              {/* Storage Type Selector */}
              <View style={styles.segmentedControl}>
                {STORAGE_SEGMENTS.map((segment) => {
                  const active = storageType === segment.key;
                  const segmentItems = items.filter((item) => item.location === segment.key);
                  if (segmentItems.length === 0 && !active) return null;
                  
                  return (
                    <TouchableOpacity
                      key={segment.key}
                      onPress={() => setStorageType(segment.key)}
                      style={[
                        styles.segmentButton,
                        active && { backgroundColor: colors.deepTurquoise },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentLabel,
                          { color: active ? colors.whiteGlacier : colors.text },
                        ]}
                      >
                        {t(segment.labelKey)} ({segmentItems.length})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Loading Items */}
              {isLoadingItems ? (
                <Card style={styles.loadingCard} padding={spacing['2xl']}>
                  <ActivityIndicator size="large" color={colors.deepTurquoise} />
                  <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                    {t('social.loadingItems')}
                  </Text>
                </Card>
              ) : items.length === 0 ? (
                <Card style={styles.emptyItemsCard} padding={spacing['2xl']}>
                  <Text style={styles.emptyEmoji}>📦</Text>
                  <Text style={[styles.emptyText, { color: colors.text }]}>
                    {t('social.noItemsInFridge')}
                  </Text>
                </Card>
              ) : (
                <>
                  {/* Hero Stats Card */}
                  <Card style={styles.heroCard} padding={spacing.lg}>
                    <View style={styles.heroHeader}>
                      <View>
                        <Text style={[styles.heroTitle, { color: colors.text }]}>
                          {t('home.items', { count: storageItems.length })}
                        </Text>
                        <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                          {t(`home.hero.inStorageBy.${storageType}`)}
                        </Text>
                      </View>
                      {expiringSoon > 0 && (
                        <View style={styles.statusPill}>
                          <Text style={styles.statusPillText}>{t('home.hero.expiringPill', { count: expiringSoon })}</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.heroStats}>
                      <View style={styles.heroStatItem}>
                        <Text style={[styles.heroStatNumber, { color: colors.text }]}>{expiringSoon}</Text>
                        <Text style={[styles.heroStatLabel, { color: colors.textSecondary }]}>
                          {t('home.hero.expiringSoon')}
                        </Text>
                      </View>
                      <View style={styles.heroStatItem}>
                        <Text style={[styles.heroStatNumber, { color: colors.text }]}>{expiredCount}</Text>
                        <Text style={[styles.heroStatLabel, { color: colors.textSecondary }]}>
                          {t('home.hero.pastDate')}
                        </Text>
                      </View>
                      <View style={styles.heroStatItem}>
                        <Text style={[styles.heroStatNumber, { color: colors.text }]}>{storageItems.length}</Text>
                        <Text style={[styles.heroStatLabel, { color: colors.textSecondary }]}>
                          {t('home.hero.totalItems')}
                        </Text>
                      </View>
                    </View>
                  </Card>

                  {/* Shelves with Categories */}
                  <View style={styles.shelvesContainer}>
                    {categories.map((category) => {
                      const categoryItems = getCategoryItems(category.key);
                      if (categoryItems.length === 0) return null;
                      
                      const status = getCategoryStatus(category.key);
                      const statusColor = getStatusColor(status);
                      const title = category.nameKey
                        ? t(category.nameKey)
                        : category.label;

                      return (
                        <Shelf key={category.key} height={90} showEdge={true}>
                          <TouchableOpacity
                            style={styles.categoryButton}
                            activeOpacity={0.9}
                          >
                            <Card style={styles.categoryCard} padding={spacing.md}>
                              <View style={styles.categoryHeader}>
                                <View style={styles.categoryHeaderLeft}>
                                  <Text style={styles.categoryEmoji}>{category.icon}</Text>
                                  <FitText style={[styles.categoryName, { color: colors.text }]} numberOfLines={2}>
                                    {title}
                                  </FitText>
                                </View>
                                <View
                                  style={[
                                    styles.categoryStatusDot,
                                    { backgroundColor: statusColor },
                                  ]}
                                />
                              </View>
                              <Text style={[styles.categoryCount, { color: colors.textSecondary }]}>
                                {t('home.items', { count: categoryItems.length })}
                              </Text>
                            </Card>
                          </TouchableOpacity>
                        </Shelf>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          )}
        </ScrollView>

        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingBottom: spacing['4xl'] + 100,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.base,
  },
  backButton: {
    padding: spacing.sm,
  },
  headerTitle: {
    ...textStyles.h3,
    fontWeight: '600',
  },
  placeholder: {
    width: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
  },
  loadingText: {
    ...textStyles.body,
    fontSize: 14,
  },
  emptyCard: {
    marginHorizontal: layout.screenPaddingLarge,
    marginTop: spacing['2xl'],
    borderRadius: 24,
    alignItems: 'center',
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: spacing.base,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 17,
    fontWeight: '600',
  },
  emptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
  imageContainer: {
    width: '100%',
    paddingHorizontal: layout.screenPaddingLarge,
    marginBottom: spacing.lg,
  },
  fridgeImage: {
    width: '100%',
    height: 300,
    borderRadius: 24,
  },
  fridgeImagePlaceholder: {
    width: '100%',
    height: 300,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userCard: {
    marginHorizontal: layout.screenPaddingLarge,
    marginBottom: spacing.lg,
    borderRadius: 24,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: spacing.base,
  },
  avatarPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: spacing.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#32C0B5',
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: spacing.xs / 2,
  },
  userHandle: {
    ...textStyles.body,
    fontSize: 14,
  },
  followButton: {
    marginTop: spacing.base,
  },
  contentCard: {
    marginHorizontal: layout.screenPaddingLarge,
    borderRadius: 24,
    marginBottom: spacing.lg,
  },
  exampleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    marginBottom: spacing.base,
    gap: spacing.xs,
  },
  exampleBadgeText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  awardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    marginBottom: spacing.base,
    gap: spacing.xs,
  },
  awardBadgeText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  fridgeTitle: {
    ...textStyles.h2,
    fontSize: 28,
    fontWeight: '700',
    marginBottom: spacing.base,
  },
  fridgeDescription: {
    ...textStyles.body,
    fontSize: 16,
    lineHeight: 24,
    marginBottom: spacing['2xl'],
  },
  statsOverview: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: spacing['2xl'],
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
    marginBottom: spacing['2xl'],
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    ...textStyles.h2,
    marginBottom: spacing.xs,
  },
  statLabel: {
    ...textStyles.caption,
  },
  fridgeActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs / 2,
    paddingVertical: spacing.xs,
  },
  actionText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentedControl: {
    flexDirection: 'row',
    marginHorizontal: layout.screenPaddingLarge,
    marginBottom: spacing.lg,
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  segmentButton: {
    paddingHorizontal: Platform.OS === 'android' ? spacing.md : spacing.base,
    paddingVertical: Platform.OS === 'android' ? 10 : spacing.sm,
    borderRadius: 16,
    backgroundColor: 'rgba(128, 128, 128, 0.1)',
    minHeight: Platform.OS === 'android' ? 40 : 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    fontSize: Platform.OS === 'ios' ? 12 : 12,
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  loadingCard: {
    marginHorizontal: layout.screenPaddingLarge,
    borderRadius: 24,
    alignItems: 'center',
  },
  emptyItemsCard: {
    marginHorizontal: layout.screenPaddingLarge,
    borderRadius: 24,
    alignItems: 'center',
  },
  heroCard: {
    marginHorizontal: layout.screenPaddingLarge,
    marginBottom: spacing.lg,
    borderRadius: 24,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.base,
  },
  heroTitle: {
    ...textStyles.h3,
    fontSize: 20,
    fontWeight: '600',
  },
  heroSubtitle: {
    ...textStyles.body,
    fontSize: 14,
  },
  statusPill: {
    backgroundColor: 'rgba(255, 193, 7, 0.2)',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: 999,
  },
  statusPillText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    color: '#FFC107',
  },
  heroStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: spacing.base,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  heroStatItem: {
    alignItems: 'center',
  },
  heroStatNumber: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: spacing.xs / 2,
  },
  heroStatLabel: {
    ...textStyles.caption,
    fontSize: 11,
  },
  shelvesContainer: {
    marginHorizontal: layout.screenPaddingLarge,
  },
  categoryButton: {
    width: '100%',
  },
  categoryCard: {
    borderRadius: 16,
  },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  categoryHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    marginRight: spacing.sm,
  },
  categoryEmoji: {
    fontSize: 20,
    marginRight: spacing.sm,
  },
  categoryName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
  },
  categoryStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  categoryCount: {
    ...textStyles.caption,
    fontSize: 12,
  },
  fridgeContext: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  contextLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.base,
  },
  contextItems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.base,
  },
  contextItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: 12,
    backgroundColor: 'rgba(50, 192, 181, 0.1)',
  },
  contextText: {
    ...textStyles.body,
    fontSize: 13,
    fontWeight: '500',
  },
});
