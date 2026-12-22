/**
 * My Recipes Screen
 * Full-page grid of user's custom recipes.
 */

import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Dimensions,
  Platform,
  Image,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useRecipeStore, type Recipe } from '@/store/useRecipeStore';
import type { RootStackParamList } from '@/navigation/types';
import { spacing } from '@/theme';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { recipeTitle } from '@/utils/recipeTitle';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_GAP = 12;
const HORIZONTAL_PADDING = 20;
const CARD_WIDTH = (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - CARD_GAP) / 2;

type Nav = StackNavigationProp<RootStackParamList>;

export const MyRecipesScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const theme = useTheme();
  const colors = theme.colors;
  // Profile v2 look (9 Oct): the Settings page header; recipe cards keep their own design.
  const v2 = useProfileV2();
  const isLight = colors.scheme === 'light';

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<FlatList<Recipe>>();

  const customRecipes = useRecipeStore((s) => s.customRecipes);
  const fetchCustomRecipes = useRecipeStore((s) => s.fetchCustomRecipes);
  const deleteCustomRecipe = useRecipeStore((s) => s.deleteCustomRecipe);

  useFocusEffect(
    useCallback(() => {
      fetchCustomRecipes();
    }, [fetchCustomRecipes]),
  );

  const handleRecipePress = useCallback(
    (recipe: Recipe) => {
      navigation.navigate('RecipeDetail', {
        recipeId: recipe.id,
        isCustomRecipe: true,
        customRecipeData: recipe,
      });
    },
    [navigation],
  );

  const handleLongPress = useCallback(
    (recipe: Recipe) => {
      holoAlert(
        t('recipeDetail.deleteCustomRecipe'),
        t('recipeDetail.confirmDeleteCustomRecipe'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.delete'),
            style: 'destructive',
            onPress: () => deleteCustomRecipe(recipe.id),
          },
        ],
      );
    },
    [t, deleteCustomRecipe],
  );

  const renderItem = useCallback(
    ({ item }: { item: Recipe }) => {
      return (
        <TouchableOpacity
          style={[
            styles.recipeCard,
            {
              backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
              borderColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
            },
          ]}
          activeOpacity={0.7}
          onPress={() => handleRecipePress(item)}
          onLongPress={() => handleLongPress(item)}
        >
          <Image
            source={item.image_url ? { uri: item.image_url } : getHoloChefImage(item.id)}
            style={styles.recipeImage}
            resizeMode="cover"
          />
          <View style={styles.recipeInfo}>
            <Text style={[styles.recipeTitle, { color: colors.text }]}>
              {recipeTitle(item.title)}
            </Text>
            <Text style={[styles.recipeMeta, { color: colors.textSecondary }]}>
              {item.ingredients?.length || 0} {t('recipeDetailScreen.ingredients').toLowerCase()}
            </Text>
          </View>
        </TouchableOpacity>
      );
    },
    [isLight, colors, t, handleRecipePress, handleLongPress],
  );

  const renderEmpty = useCallback(
    () => (
      <View style={styles.emptyContainer}>
        <Ionicons name="book-outline" size={56} color={colors.textSecondary} />
        <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>
          {t('profile.myRecipesEmpty')}
        </Text>
        <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>
          {t('profile.myRecipesEmptyHint')}
        </Text>
      </View>
    ),
    [colors, t],
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        {v2 ? (
          <View style={styles.headerV2}>
            <SettingsPageHeader eyebrow={t('profile.settings')} title={t('profile.myRecipes')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="my-recipes" />
          </View>
        ) : (
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="chevron-back" size={28} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('profile.myRecipes')}
          </Text>
          <View style={styles.headerRight} />
        </View>
        )}

        <FlatList
          ref={scrollRef}
          data={customRecipes}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[
            styles.listContent,
            customRecipes.length === 0 && styles.emptyList,
          ]}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS !== 'web'}
          {...scrollProps}
        />

        {!v2 && <ScrollArrows {...arrowProps} />}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingVertical: 12,
  },
  // Profile v2 (9 Oct): the header's own bottom margin replaces the row padding.
  headerV2: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: spacing.sm,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  headerRight: {
    width: 36,
  },
  listContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingBottom: 40,
    paddingTop: 8,
  },
  emptyList: {
    flex: 1,
    justifyContent: 'center',
  },
  row: {
    justifyContent: 'space-between',
    marginBottom: CARD_GAP,
  },
  recipeCard: {
    width: CARD_WIDTH,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  recipeImage: {
    width: '100%',
    height: CARD_WIDTH * 0.65,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  recipeInfo: {
    padding: 10,
  },
  recipeTitle: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
  },
  recipeMeta: {
    fontSize: 12,
    marginTop: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyHint: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
