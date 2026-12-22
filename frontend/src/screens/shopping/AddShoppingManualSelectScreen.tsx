/**
 * Add Shopping Manual Select Screen
 * Step 1 of the multi-select manual add flow for shopping list
 * Shows popular products grid + search functionality
 */

import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Dimensions,
  ScrollView as RNScrollView,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAnimatedStyle } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { TextInput } from '@/components/ui/TextInput';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { BottomActionDock, getDockScrollPadding } from '@/components/ui/BottomActionDock';
import { Card } from '@/components/ui/Card';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { spacing, layout, textStyles } from '@/theme';
import {
  ProductSuggestion,
  searchProducts,
  getProductsBySection,
} from '@/data/manualAddSuggestions';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useRecipeStore } from '@/store/useRecipeStore';
import { useMostUsedProducts } from '@/hooks/useMostUsedProducts';
import { useProgressiveCount } from '@/hooks/useProgressiveCount';
import { ESSENTIALS_CATEGORY } from '@/config/constants';
import { mergeProductSearchResults, productDisplayName } from '@/services/productSearchService';
import { searchIngredients, ingredientToSuggestion } from '@/services/ingredientSearchService';
import { searchProductBase, baseProductToSuggestion } from '@/services/productBaseSearchService';

// Bottom dock height constant
const DOCK_CONTENT_HEIGHT = Platform.OS === 'android' ? 56 : 36;

// Use gesture handler ScrollView on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;

// Category chip icons (mirror the emoji picker section tabs)
const SECTION_ICONS: Record<string, string> = {
  fruits: '🍎',
  vegetables: '🥦',
  proteins: '🐟',
  carbs: '🍞',
  fats: '🥑',
  drinks: '🥤',
  essentials: '🧴',
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_COLUMNS = 4;
const GRID_GAP = spacing.sm;
const GRID_PADDING = layout.screenPaddingLarge;
const ITEM_WIDTH = (SCREEN_WIDTH - GRID_PADDING * 2 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;

export interface SelectedShoppingProduct extends ProductSuggestion {
  quantity: number;
  unit: string;
  aisle_category: string;
  customEmoji?: string;
  customName?: string;
  expirationDate?: string | null;
}

type RouteParams = {
  AddShoppingManualSelect: {
    existingSelections?: SelectedShoppingProduct[];
  } | undefined;
};

export const AddShoppingManualSelectScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'AddShoppingManualSelect'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // On Android ensure bottom padding so the button is easy to tap (above nav/gesture area)
  const bottomInset = Platform.OS === 'android'
    ? Math.max(insets.bottom, 24)
    : insets.bottom;
  const dockHeight = DOCK_CONTENT_HEIGHT + bottomInset;

  // Initialize with existing selections if coming back from Review screen
  const initialSelections = useMemo(() => {
    const map = new Map<string, SelectedShoppingProduct>();
    if (route.params?.existingSelections) {
      route.params.existingSelections.forEach(product => {
        map.set(product.id, product);
      });
    }
    return map;
  }, [route.params?.existingSelections]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<Map<string, SelectedShoppingProduct>>(initialSelections);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeSection, setActiveSection] = useState<string | null>(null);

  // The dock steps aside while the keyboard is up, or it would hover over the
  // results being searched. It slides out on the keyboard's own animation
  // instead of being switched off, so nothing on screen jumps.
  const isKeyboardVisible = useKeyboardVisible();
  const { progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  // It used to sit inside the screen's safe area, so it keeps resting that far
  // above the bottom edge and slides the rest of the way out.
  const dockRestOffset = insets.bottom;
  const dockTravel = dockHeight + dockRestOffset;
  const dockStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: keyboardProgress.value * dockTravel }],
    opacity: 1 - keyboardProgress.value,
  }));

  const searchInputRef = useRef<TextInput>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedScrollRef = useRef<RNScrollView>(null);
  // `ScrollView` here is a runtime alias (GH on Android), so the ref is untyped.
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<any>();

  const { recipes, favoriteRecipeIds } = useRecipeStore();

  // Update selections when route params change (e.g., coming back from Review with "Add more")
  useEffect(() => {
    if (route.params?.existingSelections) {
      const map = new Map<string, SelectedShoppingProduct>();
      route.params.existingSelections.forEach(product => {
        map.set(product.id, product);
      });
      setSelectedProducts(map);
    }
  }, [route.params?.existingSelections]);

  // Debounce search query
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 200);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchQuery]);

  const isSearching = debouncedQuery.trim().length > 0;

  // Canonical foods from the ingredient catalog and packaged products from
  // Holo's base, in the user's language. Refetched on every debounced query;
  // stale responses are ignored via the request id guard; [] when offline so
  // the curated local results still work. Unlike the fridge grid, household
  // essentials stay: they belong on a shopping list.
  const [remoteResults, setRemoteResults] = useState<ProductSuggestion[]>([]);
  const remoteRequestIdRef = useRef(0);

  useEffect(() => {
    const query = debouncedQuery.trim();
    const requestId = ++remoteRequestIdRef.current;
    if (query.length < 2) {
      setRemoteResults([]);
      return;
    }
    Promise.all([
      searchIngredients(query, i18n.language, 30),
      searchProductBase(query, i18n.language, 20),
    ])
      .then(([ingredients, baseProducts]) => {
        if (remoteRequestIdRef.current !== requestId) return;
        setRemoteResults([
          ...ingredients.map(ingredientToSuggestion),
          ...baseProducts.map(baseProductToSuggestion),
        ]);
      })
      .catch(() => {
        if (remoteRequestIdRef.current === requestId) setRemoteResults([]);
      });
  }, [debouncedQuery, i18n.language]);

  // Search results (flat list) when the user is searching: curated local
  // suggestions merged with the catalog and the product base, globally ranked
  // exact match > starts-with > contains, one tile per name the user reads.
  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const translateName = (p: ProductSuggestion) => productDisplayName(p, t);
    const localResults = searchProducts(debouncedQuery, 50, translateName);
    return mergeProductSearchResults(localResults, remoteResults, debouncedQuery, translateName);
  }, [isSearching, debouncedQuery, t, remoteResults]);

  // The current user's most used products, ranked from their own history/usage.
  const mostUsedProducts = useMostUsedProducts({ limit: 8 });

  // Browse sections (fruits, vegetables, proteins, carbs, fats, drinks) shown
  // when the user is not searching.
  const sections = useMemo(() => getProductsBySection(), []);

  // Sections shown after applying the selected category chip filter.
  const visibleSections = useMemo(() => {
    if (!activeSection) return sections;
    return sections.filter((s) => s.key === activeSection);
  }, [sections, activeSection]);
  // Every browse tile in one commit hung the main thread for over 2 s.
  const renderedSectionCount = useProgressiveCount(visibleSections.length);

  const userRecipes = useMemo(() => {
    if (!recipes || recipes.length === 0) return [];
    const favIds = favoriteRecipeIds instanceof Set ? favoriteRecipeIds : new Set<string>();
    const favs = recipes.filter(r => favIds.has(r.id));
    const nonFavs = recipes.filter(r => !favIds.has(r.id));
    const combined = [...favs, ...nonFavs];
    return combined.filter(r => r.title && r.ingredients && r.ingredients.length > 0);
  }, [recipes, favoriteRecipeIds]);

  const selectedCount = selectedProducts.size;

  const handleToggleProduct = useCallback((product: ProductSuggestion) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    setSelectedProducts(prev => {
      const newMap = new Map(prev);
      if (newMap.has(product.id)) {
        newMap.delete(product.id);
      } else {
        // Add with default values for shopping list
        newMap.set(product.id, {
          ...product,
          quantity: product.defaultQuantity ?? 1,
          unit: 'pcs',
          aisle_category: product.defaultCategory,
        });
        // Scroll to end to show newly added product
        setTimeout(() => {
          selectedScrollRef.current?.scrollToEnd({ animated: true });
        }, 50);
      }
      return newMap;
    });
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setDebouncedQuery('');
    searchInputRef.current?.focus();
  }, []);

  const handleContinue = useCallback(() => {
    if (selectedCount === 0) return;
    
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    
    navigation.navigate('AddShoppingManualReview', {
      selectedProducts: Array.from(selectedProducts.values()),
    });
  }, [selectedCount, selectedProducts, navigation]);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleAddCustomProduct = useCallback(() => {
    // Navigate to the AddItem screen with directToManual: true to skip method selection
    // and hideChangeMethod: true since we're in shopping list flow
    navigation.navigate('AddManualCreateCustom', {
      directToManual: true,
      hideChangeMethod: true,
    });
  }, [navigation]);

  const renderProductItem = useCallback((product: ProductSuggestion) => {
    const isSelected = selectedProducts.has(product.id);
    
    return (
      <TouchableOpacity
        key={product.id}
        style={[
          styles.productItem,
          {
            width: ITEM_WIDTH,
          },
        ]}
        onPress={() => handleToggleProduct(product)}
        activeOpacity={0.7}
      >
        <View
          style={[
            styles.productIconContainer,
            {
              backgroundColor: isSelected
                ? colors.deepTurquoise + '20'
                : isLight
                ? 'rgba(255, 255, 255, 0.8)'
                : 'rgba(255, 255, 255, 0.08)',
              borderColor: isSelected
                ? colors.deepTurquoise
                : isLight
                ? 'rgba(0, 0, 0, 0.06)'
                : 'rgba(255, 255, 255, 0.1)',
            },
          ]}
        >
          <HoloEmoji
            emoji={product.emoji}
            {...(product.defaultCategory === ESSENTIALS_CATEGORY
              ? {}
              : { name: product.defaultName })}
            size={44}
          />
          {isSelected && (
            <View style={[styles.selectedBadge, { backgroundColor: colors.deepTurquoise }]}>
              <Ionicons name="checkmark" size={10} color="#FFFFFF" />
            </View>
          )}
        </View>
        <FitText
          style={[
            styles.productName,
            {
              color: isSelected ? colors.deepTurquoise : colors.text,
              fontWeight: isSelected ? '600' : '400',
            },
          ]}
          numberOfLines={2}
        >
          {productDisplayName(product, t)}
        </FitText>
      </TouchableOpacity>
    );
  }, [selectedProducts, handleToggleProduct, colors, isLight, t]);

  // Render selected items bar at top
  const renderSelectedBar = () => {
    if (selectedCount === 0) return null;

    const selectedArray = Array.from(selectedProducts.values());

    return (
      <View style={[styles.selectedBar, { backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(30, 30, 30, 0.95)' }]}>
        <Text style={[styles.selectedLabel, { color: colors.textSecondary }]}>
          {t('manualAdd.selected', 'Selected')}:
        </Text>
        <RNScrollView
          ref={selectedScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectedChipsScroll}
          contentContainerStyle={styles.selectedChipsContent}
        >
          {selectedArray.map(product => (
            <TouchableOpacity
              key={product.id}
              style={[styles.selectedChip, { backgroundColor: colors.deepTurquoise + '15' }]}
              onPress={() => handleToggleProduct(product)}
            >
              <HoloEmoji
                emoji={product.emoji}
                {...(product.defaultCategory === ESSENTIALS_CATEGORY
                  ? {}
                  : { name: product.defaultName })}
                size={26}
              />
              <Ionicons name="close" size={12} color={colors.deepTurquoise} />
            </TouchableOpacity>
          ))}
        </RNScrollView>
        <TouchableOpacity
          onPress={() => setSelectedProducts(new Map())}
          style={styles.clearAllButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={[styles.clearAllText, { color: colors.text }]}>
            {t('manualAdd.clearAll', 'Clear')}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <ScreenBackground>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('shoppingList.addItems', 'Add to Shopping List')}
          </Text>
          <TouchableOpacity onPress={handleAddCustomProduct} style={styles.addCustomButton}>
            <Ionicons name="add" size={24} color={colors.deepTurquoise} />
          </TouchableOpacity>
        </View>

        {/* Search Input */}
        <View style={styles.searchContainer}>
          <View
            style={[
              styles.searchInputContainer,
              {
                backgroundColor: isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.06)',
                borderColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)',
                shadowColor: isLight ? '#000' : '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isLight ? 0.06 : 0.25,
                shadowRadius: 12,
                elevation: 3,
              },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} style={styles.searchIcon} />
            <TextInput
              ref={searchInputRef}
              style={[styles.searchInput, { color: colors.text }]}
              placeholder={t('manualAdd.searchPlaceholder', "What do you need?")}
              placeholderTextColor={colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={handleClearSearch} style={styles.clearButton}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Selected Items Bar */}
        {renderSelectedBar()}

        {/* Category chips (browse mode only) */}
        {!isSearching && (
          <RNScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoryBar}
            contentContainerStyle={styles.categoryBarContent}
            keyboardShouldPersistTaps="handled"
          >
            {sections.map((section) => {
              const active = activeSection === section.key;
              return (
                <TouchableOpacity
                  key={section.key}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: active
                        ? colors.deepTurquoise
                        : isLight
                        ? 'rgba(255,255,255,0.9)'
                        : 'rgba(255,255,255,0.06)',
                    },
                  ]}
                  onPress={() => setActiveSection(active ? null : section.key)}
                  activeOpacity={0.7}
                >
                  <FitText
                    style={[
                      styles.categoryChipText,
                      { color: active ? '#FFFFFF' : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {SECTION_ICONS[section.key] || ''} {t(section.titleKey)}
                  </FitText>
                </TouchableOpacity>
              );
            })}
          </RNScrollView>
        )}

        {/* Section Title (search mode only) */}
        {isSearching && (
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('manualAdd.searchResults', 'Search results')}
            </Text>
          </View>
        )}

        {/* Products Grid */}
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={[styles.gridContainer, { paddingBottom: getDockScrollPadding(dockHeight, dockRestOffset) }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          {...scrollProps}
        >
          {/* From Your Recipes - navigates to recipe preview */}
          {!isSearching && recipes.length > 0 && (
            <View style={styles.recipeSuggestionsSection}>
              <TouchableOpacity
                style={[
                  styles.recipeToggleBtn,
                  { backgroundColor: isLight ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.05)' },
                ]}
                onPress={() => navigation.navigate('ShoppingRecipePreview')}
                activeOpacity={0.7}
              >
                <Ionicons name="restaurant-outline" size={16} color={colors.deepTurquoise} />
                <Text style={[styles.recipeToggleText, { color: colors.text }]}>
                  {t('shopping.recipeSuggestions.title', 'From your recipes')}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>
          )}

          {/* Most Used Products - ranked from this user's own history/usage */}
          {!isSearching && !activeSection && mostUsedProducts.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitleInline, { color: colors.text }]}>
                {t('manualAdd.mostUsed', 'Most Used Products')}
              </Text>
              <View style={styles.grid}>
                {mostUsedProducts.map(renderProductItem)}
              </View>
            </View>
          )}

          {isSearching ? (
            searchResults.length > 0 ? (
              <View style={styles.grid}>
                {searchResults.map(renderProductItem)}
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {t('manualAdd.noResults', 'No products found')}
                </Text>
              </View>
            )
          ) : (
            visibleSections.slice(0, renderedSectionCount).map((section) => (
              <View key={section.key} style={styles.section}>
                <Text style={[styles.sectionTitleInline, { color: colors.text }]}>
                  {t(section.titleKey)}
                </Text>
                <View style={styles.grid}>
                  {section.products.map(renderProductItem)}
                </View>
              </View>
            ))
          )}
        </ScrollView>

        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
      </KeyboardAvoidingView>

      {/* Bottom action dock. It sits outside the avoiding view so the
          keyboard cannot carry it up over the grid; it slides out of the way
          on the keyboard's own animation instead. */}
      <BottomActionDock
        pointerEvents={isKeyboardVisible ? 'none' : 'auto'}
        height={dockHeight}
        bottom={dockRestOffset}
        style={dockStyle}
      >
        {/* Button container */}
        <View style={[styles.dockContent, { paddingBottom: bottomInset }]}>
          <TouchableOpacity
            onPress={handleContinue}
            disabled={selectedCount === 0}
            activeOpacity={0.7}
            style={[
              styles.saveButton,
              { backgroundColor: colors.deepTurquoise },
              selectedCount === 0 && styles.saveButtonDisabled,
            ]}
          >
            <Text style={[
              styles.saveButtonText,
              selectedCount === 0 && styles.saveButtonTextDisabled,
              Platform.OS === 'android' && { textDecorationLine: 'none' },
            ]}>
              {selectedCount > 0
                ? `${t('common.continue', 'Continue')} (${selectedCount})`
                : t('common.continue', 'Continue')
              }
            </Text>
          </TouchableOpacity>
        </View>
      </BottomActionDock>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  addCustomButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    paddingHorizontal: spacing.md,
    minHeight: 52,
  },
  searchIcon: {
    marginRight: spacing.sm,
    opacity: 0.6,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: spacing.sm,
    letterSpacing: -0.2,
  },
  clearButton: {
    padding: spacing.xs,
  },
  selectedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingVertical: spacing.sm,
    // Match the gap above the bar (search -> chosen) so spacing is symmetric.
    marginBottom: spacing.sm,
  },
  selectedLabel: {
    ...textStyles.caption,
    fontSize: 12,
    marginRight: spacing.sm,
  },
  selectedChipsScroll: {
    flex: 1,
  },
  selectedChipsContent: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingRight: spacing.xs,
  },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 12,
    gap: 4,
  },
  selectedChipEmoji: {
    fontSize: 14,
  },
  clearAllButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  clearAllText: {
    ...textStyles.caption,
    fontSize: 12,
  },
  categoryBar: {
    flexGrow: 0,
    flexShrink: 0,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  categoryBarContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    gap: spacing.sm,
    alignItems: 'center',
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  sectionHeader: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  sectionTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '500',
  },
  section: {
    paddingTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionTitleInline: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '500',
    marginBottom: spacing.sm,
  },
  scrollView: {
    flex: 1,
  },
  gridContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  productItem: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  productIconContainer: {
    width: ITEM_WIDTH - 8,
    height: ITEM_WIDTH - 8,
    borderRadius: (ITEM_WIDTH - 8) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    position: 'relative',
  },
  productEmoji: {
    fontSize: 28,
  },
  selectedBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productName: {
    ...textStyles.caption,
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 14,
    maxWidth: ITEM_WIDTH,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 14,
    marginBottom: spacing.md,
  },
  recipeSuggestionsSection: {
    marginBottom: spacing.md,
  },
  recipeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  } as any,
  recipeToggleText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  recipeList: {
    marginTop: 6,
    gap: 4,
  } as any,
  recipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    gap: 10,
  } as any,
  recipeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeThumb: {
    width: 34,
    height: 34,
  },
  recipeThumbInner: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeInfo: {
    flex: 1,
  },
  recipeName: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
  },
  recipeMeta: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  // Bottom action dock styles (the container itself lives in BottomActionDock)
  dockContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: Platform.OS === 'android' ? 20 : 14,
    paddingHorizontal: 20,
  },
  saveButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 14,
    minWidth: 110,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3ECFB2',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Platform.OS === 'android' ? 0 : 0.35,
    shadowRadius: 10,
    elevation: Platform.OS === 'android' ? 0 : 6,
  },
  saveButtonDisabled: {
    opacity: 0.4,
    shadowOpacity: 0,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  saveButtonTextDisabled: {
    opacity: 0.6,
  },
});
