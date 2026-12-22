/**
 * Add Manual Select Screen
 * Step 1 of the multi-select manual add flow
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
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles } from '@/theme';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { Eyebrow, RoundButton, useLux } from '@/components/lux/kit';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import {
  ProductSuggestion,
  searchProducts,
  getProductsBySection,
} from '@/data/manualAddSuggestions';
import {
  mergeProductSearchResults,
  productDisplayName,
} from '@/services/productSearchService';
import {
  searchIngredients,
  ingredientToSuggestion,
  isEssentialIngredient,
} from '@/services/ingredientSearchService';
import { searchProductBase, baseProductToSuggestion } from '@/services/productBaseSearchService';
import { ESSENTIALS_CATEGORY, INVENTORY_CATEGORIES } from '@/config/constants';
import { classifyStorage } from '@/utils/storageClassifier';
import { useMostUsedProducts } from '@/hooks/useMostUsedProducts';
import { useProgressiveCount } from '@/hooks/useProgressiveCount';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useProductTranslation, getCanonicalKey } from '@/hooks/useProductTranslation';
import { getInventoryItemSection } from '@/data/manualAddSuggestions';
import { PICKER_SECTION_CONFIGS } from '@/components/inventory/usedIngredientsConfig';
import { filterInventoryCandidates, mergeFamilyAwareInventory, type FamilyAwareInventoryItem } from '@/utils/familyAwareInventory';
import { toRealProductId } from '@/utils/productPermissions';
import type { UsedIngredientDraft } from '@/utils/usedIngredientDrafts';
import { handBackUsedDrafts } from '@/components/inventory/useUsedIngredientsAddMore';
import { FitText } from '@/components/ui/FitText';

/**
 * Default expiry days for common products (used for auto-detection - Premium only)
 */
const DEFAULT_EXPIRY_DAYS: Record<string, number> = {
  // Dairy
  'milk': 7,
  'yogurt': 14,
  'cottage cheese': 10,
  'cheese': 21,
  'butter': 90,
  'eggs': 28,
  'cream': 10,
  'sour cream': 14,
  
  // Meat & Fish
  'chicken': 2,
  'beef': 3,
  'pork': 3,
  'fish': 2,
  'salmon': 2,
  'ground beef': 2,
  'minced beef': 2,
  'bacon': 7,
  'sausage': 7,
  'ham': 5,
  
  // Produce
  'spinach': 7,
  'lettuce': 10,
  'broccoli': 7,
  'carrots': 30,
  'tomatoes': 10,
  'berries': 7,
  'bananas': 7,
  'apples': 30,
  'oranges': 21,
  'lemons': 30,
  'avocado': 5,
  'cucumber': 7,
  'peppers': 10,
  'onions': 30,
  'potatoes': 30,
  'mushrooms': 7,
  
  // Bread & Bakery
  'bread': 7,
  'bagels': 5,
  'croissant': 3,
  'muffins': 5,
  
  // Beverages
  'juice': 10,
  'orange juice': 10,
  
  // Default fallback
  'default': 7,
};

/**
 * Default shelf life (days) for shelf-stable pantry categories. Dry goods,
 * canned goods, spices, baking supplies, oils and sauces last for months or
 * years, so they should not inherit the generic 7-day fallback.
 */
const CATEGORY_EXPIRY_DAYS: Record<string, number> = {
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: 365,
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 365,
  [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 730,
  [INVENTORY_CATEGORIES.BAKING]: 365,
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 730,
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 365,
};

/**
 * Get default expiry days for a product, using its category to give realistic
 * shelf lives for pantry staples (rice, pasta, beans, spices, canned goods…).
 */
const getDefaultExpiryDays = (productName: string, category?: string): number => {
  const lowerName = productName.toLowerCase();

  // 1. Exact name match (most specific).
  if (DEFAULT_EXPIRY_DAYS[lowerName] !== undefined) {
    return DEFAULT_EXPIRY_DAYS[lowerName];
  }

  // 2. Shelf-stable pantry categories get a long shelf life. Checked before the
  //    fuzzy name match so e.g. "Peanut Butter" isn't shortened by "butter".
  if (category && CATEGORY_EXPIRY_DAYS[category] !== undefined) {
    return CATEGORY_EXPIRY_DAYS[category];
  }

  // 3. Fuzzy name match for perishables (dairy, meat, produce, bread…).
  for (const [key, days] of Object.entries(DEFAULT_EXPIRY_DAYS)) {
    if (lowerName.includes(key)) {
      return days;
    }
  }

  // 4. Broad keyword fallbacks.
  if (lowerName.includes('milk') || lowerName.includes('dairy') || lowerName.includes('yogurt')) {
    return 10;
  }
  if (lowerName.includes('meat') || lowerName.includes('chicken') || lowerName.includes('beef') || lowerName.includes('pork')) {
    return 3;
  }
  if (lowerName.includes('fish') || lowerName.includes('seafood')) {
    return 2;
  }
  if (lowerName.includes('vegetable') || lowerName.includes('fruit')) {
    return 7;
  }
  
  return DEFAULT_EXPIRY_DAYS['default'];
};

/**
 * Calculate expiry date from today + days (returns ISO date string)
 */
const calculateExpiryDateString = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split('T')[0];
};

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

export interface SelectedProduct extends ProductSuggestion {
  quantity: number;
  unit: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  category: string;
  expirationDate: string | null;
  customEmoji?: string;
  customName?: string;
  /** The user changed the location in the editor, so it is saved as their choice. */
  locationEdited?: boolean;
}

type RouteParams = {
  AddManualSelect: {
    existingSelections?: SelectedProduct[];
    /**
     * Update inventory → Manually: the same screen, but the products are the
     * ones in the fridge and Save opens the Used Ingredients preview with them.
     */
    mode?: 'consume';
    append?: boolean;
    appendTo?: 'RecipeDetail';
  } | undefined;
};

/** A browse section of the grid; `icon` is set for the fridge sections, the catalog ones look it up. */
type BrowseSection = { key: string; titleKey: string; icon?: string; products: ProductSuggestion[] };

/** A fridge row as a grid tile. The id is the row's own, so Save can find it again. */
function fridgeItemToSuggestion(item: FamilyAwareInventoryItem, displayName: string): ProductSuggestion {
  return {
    id: item.id,
    emoji: item.emoji ?? '',
    nameKey: '',
    defaultName: item.name,
    localizedName: displayName,
    defaultUnit: 'pcs',
    defaultLocation: item.location,
    defaultCategory: item.category,
    popularityRank: 0,
  };
}

export const AddManualSelectScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'AddManualSelect'>>();
  const theme = useTheme();
  const lux = useLux();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const { isPremium } = useUserStore();
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  const isConsume = route.params?.mode === 'consume';

  // Consume mode: what is in the fridge (and a family member's, when shown)
  // is the catalog. The same scope the Used Ingredients preview deducts from.
  const ownItems = useInventoryStore((s) => s.items);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const { getTranslatedName } = useProductTranslation([]);
  const fridgeCandidates = useMemo(
    () => (isConsume ? mergeFamilyAwareInventory(ownItems, familyItems, showFamilyItems) : []),
    [isConsume, ownItems, familyItems, showFamilyItems],
  );
  const fridgeById = useMemo(() => new Map(fridgeCandidates.map((i) => [i.id, i])), [fridgeCandidates]);
  const fridgeSections = useMemo<BrowseSection[]>(() => {
    const bySection = new Map<string, ProductSuggestion[]>();
    for (const item of fridgeCandidates) {
      const section = getInventoryItemSection(item.category, getCanonicalKey(item.name), item.name) ?? 'other';
      if (!bySection.has(section)) bySection.set(section, []);
      bySection.get(section)!.push(fridgeItemToSuggestion(item, getTranslatedName(item.name)));
    }
    return PICKER_SECTION_CONFIGS.filter((c) => bySection.has(c.key)).map((c) => ({
      key: c.key,
      titleKey: c.nameKey,
      icon: c.icon,
      products: bySection.get(c.key)!,
    }));
  }, [fridgeCandidates, getTranslatedName]);
  
  // Calculate dock height with safe area
  const dockHeight = DOCK_CONTENT_HEIGHT + insets.bottom;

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

  // Initialize with existing selections if coming back from Review screen
  const initialSelections = useMemo(() => {
    const map = new Map<string, SelectedProduct>();
    if (route.params?.existingSelections) {
      route.params.existingSelections.forEach(product => {
        map.set(product.id, product);
      });
    }
    return map;
  }, [route.params?.existingSelections]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<Map<string, SelectedProduct>>(initialSelections);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeSection, setActiveSection] = useState<string | null>(null);
  
  const searchInputRef = useRef<TextInput>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedScrollRef = useRef<RNScrollView>(null);

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<any>();

  // Update selections when route params change (e.g., coming back from Review with "Add more")
  useEffect(() => {
    if (route.params?.existingSelections) {
      const map = new Map<string, SelectedProduct>();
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

  // Canonical ingredient catalog results, searched and ranked in the user's
  // own language by the backend. Cleared/refetched on every debounced query
  // change; stale responses are ignored via the request id guard. Falls back
  // to [] when offline so the curated local results still work.
  const [remoteResults, setRemoteResults] = useState<ProductSuggestion[]>([]);
  const remoteRequestIdRef = useRef(0);

  useEffect(() => {
    const query = debouncedQuery.trim();
    const requestId = ++remoteRequestIdRef.current;
    if (query.length < 2 || isConsume) {
      setRemoteResults([]);
      return;
    }
    // Canonical foods from the catalog and packaged products from Holo's base,
    // fetched together; either half may come back empty on its own.
    Promise.all([
      searchIngredients(query, i18n.language, 30),
      searchProductBase(query, i18n.language, 20),
    ])
      .then(([ingredients, baseProducts]) => {
        if (remoteRequestIdRef.current !== requestId) return;
        // Household essentials (non-food) belong only on the shopping list,
        // never the fridge — the same rule the curated results below follow.
        setRemoteResults([
          ...ingredients.map(ingredientToSuggestion).filter((p) => !isEssentialIngredient(p)),
          ...baseProducts.map(baseProductToSuggestion),
        ]);
      })
      .catch(() => {
        if (remoteRequestIdRef.current === requestId) setRemoteResults([]);
      });
  }, [debouncedQuery, i18n.language, isConsume]);

  // Search results (flat list) when the user is searching: curated local
  // suggestions merged with the full products database, globally ranked
  // exact match > starts-with > contains.
  // Household essentials (non-food) belong only on the shopping list, never the fridge.
  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    if (isConsume) {
      // Only the fridge; the same name match the Used Ingredients picker uses.
      return filterInventoryCandidates(fridgeCandidates, debouncedQuery, getTranslatedName).map((item) =>
        fridgeItemToSuggestion(item, getTranslatedName(item.name)),
      );
    }
    const translateName = (p: ProductSuggestion) => productDisplayName(p, t);
    const localResults = searchProducts(debouncedQuery, 50, translateName)
      .filter((p) => p.defaultCategory !== ESSENTIALS_CATEGORY);
    return mergeProductSearchResults(localResults, remoteResults, debouncedQuery, translateName);
  }, [isSearching, isConsume, fridgeCandidates, getTranslatedName, debouncedQuery, t, remoteResults]);

  // The current user's most used products, ranked from their own history/usage.
  // Essentials are excluded here since they belong only to the shopping flow.
  // Not in consume mode: a most-used product is not necessarily in the fridge today.
  const mostUsedCatalog = useMostUsedProducts({ limit: 8, excludeEssentials: true });
  const mostUsedProducts = isConsume ? [] : mostUsedCatalog;

  // Browse sections (fruits, vegetables, proteins, carbs, fats, drinks) shown
  // when the user is not searching. Essentials are excluded from the fridge flow.
  const catalogSections = useMemo<BrowseSection[]>(
    () => getProductsBySection().filter((s) => s.key !== 'essentials'),
    []
  );
  const sections = isConsume ? fridgeSections : catalogSections;

  // Sections shown after applying the selected category chip filter.
  const visibleSections = useMemo(() => {
    if (!activeSection) return sections;
    return sections.filter((s) => s.key === activeSection);
  }, [sections, activeSection]);
  // Every browse tile in one commit hung the main thread for over 2 s.
  const renderedSectionCount = useProgressiveCount(visibleSections.length);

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
        let autoExpiryDate: string | null = null;
        if (isPaidUser) {
          const defaultDays = getDefaultExpiryDays(product.defaultName, product.defaultCategory);
          autoExpiryDate = calculateExpiryDateString(defaultDays);
        }
        
        // Add with default values. Everything defaults to "1 pcs" (a whole
        // pack/bottle/jar) so users don't see confusing units like "1 g". The
        // product's original defaultUnit is preserved on the item for showing
        // an estimated package amount (see getPackageEstimate).
        // The shared storage rules, with the catalog's location as the
        // product's default, so the review shows where the save will put it.
        const resolvedLocation = classifyStorage({
          name: product.defaultName,
          category: product.defaultCategory,
          productLocation: product.defaultLocation,
          quantity: product.defaultQuantity ?? 1,
          unit: 'pcs',
        }).location;
        newMap.set(product.id, {
          ...product,
          quantity: product.defaultQuantity ?? 1,
          unit: 'pcs',
          location: resolvedLocation,
          category: product.defaultCategory,
          expirationDate: autoExpiryDate,
        });
        // Scroll to end to show newly added product
        setTimeout(() => {
          selectedScrollRef.current?.scrollToEnd({ animated: true });
        }, 50);
      }
      return newMap;
    });
  }, [isPaidUser]);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setDebouncedQuery('');
    searchInputRef.current?.focus();
  }, []);

  const handleContinue = useCallback(() => {
    if (selectedCount === 0) return;
    
    // Haptic feedback
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }

    if (isConsume) {
      // The picked rows go to the Used Ingredients preview, each starting at
      // its whole stock like the preview's own picker; the amount is adjusted
      // there and nothing changes until it is confirmed.
      const drafts: UsedIngredientDraft[] = [];
      for (const id of selectedProducts.keys()) {
        const item = fridgeById.get(id);
        if (!item) continue;
        drafts.push({ name: item.name, inventoryItemId: toRealProductId(item.id), amount: item.quantity ?? 1, unit: item.unit || 'pcs' });
      }
      if (route.params?.append) handBackUsedDrafts(navigation, route.params.appendTo, drafts);
      else navigation.replace('UsedIngredients', { drafts });
      return;
    }
    
    // Navigate to review screen with selected products
    navigation.navigate('AddManualReview', {
      selectedProducts: Array.from(selectedProducts.values()),
    });
  }, [selectedCount, selectedProducts, navigation, isConsume, fridgeById, route.params?.append, route.params?.appendTo]);

  const handleAddCustomProduct = useCallback(() => {
    // Navigate to the original AddItem screen (now AddManualCreateCustomScreen)
    // Pass directToManual: true to skip method selection and go directly to manual form.
    // returnRoute + existingSelections make the created product flow back into
    // this selection list (instead of saving straight to inventory) so the user
    // can continue selecting and then move on to the preview to add to fridge.
    navigation.navigate('AddManualCreateCustom', {
      directToManual: true,
      returnRoute: 'AddManualSelect',
      existingSelections: Array.from(selectedProducts.values()),
    });
  }, [navigation, selectedProducts]);

  const handleBack = useCallback(() => {
    navigation.goBack();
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
              backgroundColor: isSelected ? 'rgba(46,196,182,0.12)' : lux.card,
              borderColor: isSelected ? lux.teal : lux.cardBorder,
            },
            isSelected && styles.productSelectedGlow,
          ]}
        >
          <HoloEmoji emoji={resolveProductEmoji(product.defaultName, product.defaultCategory, product.emoji)} size={44} />
          {isSelected && (
            <View style={[styles.selectedBadge, { backgroundColor: lux.teal }]}>
              <Ionicons name="checkmark" size={11} color="#062523" />
            </View>
          )}
        </View>
        <Text
          style={[
            styles.productName,
            {
              color: isSelected ? lux.ink : lux.soft,
              fontWeight: isSelected ? '600' : '400',
            },
          ]}
          numberOfLines={2}
        >
          {productDisplayName(product, t)}
        </Text>
      </TouchableOpacity>
    );
  }, [selectedProducts, handleToggleProduct, colors, isLight, t, lux]);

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
              <HoloEmoji emoji={product.emoji} name={product.defaultName} size={26} />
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
        {/* Lux header (17 Nov 2026): glass back and plus, then the title
            the way every lux screen carries it. */}
        <View style={styles.header}>
          <RoundButton icon="back" label={t('common.back')} onPress={handleBack} testID="manual-add-back" />
          {/* Nothing to create in consume mode: what was used is already in the fridge. */}
          {!isConsume ? <RoundButton icon="plus" label={t('manualAdd.addCustomProduct', 'Add custom product')} onPress={handleAddCustomProduct} testID="manual-add-custom" /> : <View style={{ width: 44 }} />}
        </View>
        <View style={styles.titleBlock}>
          <Eyebrow text={isConsume ? t('fridgeV2.title', { defaultValue: 'Fridge' }) : t('fridgeV2.add.title')} />
          <Text style={[styles.headerTitle, { color: lux.ink }]}>
            {isConsume ? t('updateInventory.title') : t('manualAdd.title', 'Include ingredients')}
          </Text>
        </View>

        {/* Search Input */}
        <View style={styles.searchContainer}>
          <View
            style={[
              styles.searchInputContainer,
              {
                backgroundColor: lux.card,
                borderColor: lux.cardBorder,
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
              placeholder={t('manualAdd.searchPlaceholder', "What's in your pantry?")}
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
                      backgroundColor: active ? 'rgba(46,196,182,0.16)' : lux.card,
                      borderColor: active ? 'rgba(46,196,182,0.6)' : lux.cardBorder,
                    },
                  ]}
                  onPress={() => setActiveSection(active ? null : section.key)}
                  activeOpacity={0.7}
                >
                  <FitText
                    style={[
                      styles.categoryChipText,
                      { color: active ? lux.ink : lux.soft },
                    ]}
                    numberOfLines={1}
                  >
                    {t(section.titleKey)}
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
          {/* Most Used Products - ranked from this user's own history/usage */}
          {!isSearching && !activeSection && mostUsedProducts.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitleInline, { color: lux.muted }]}>
                {t('manualAdd.mostUsed', 'Most Used Products').toUpperCase()}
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
                {!isConsume && (
                  <TouchableOpacity onPress={handleAddCustomProduct} style={styles.addCustomLink}>
                    <Ionicons name="add-circle-outline" size={20} color={colors.deepTurquoise} />
                    <Text style={[styles.addCustomLinkText, { color: colors.deepTurquoise }]}>
                      {t('manualAdd.addCustomProduct', 'Add custom product')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )
          ) : visibleSections.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {t('manualAdd.noResults', 'No products found')}
              </Text>
            </View>
          ) : (
            visibleSections.slice(0, renderedSectionCount).map((section) => (
              <View key={section.key} style={styles.section}>
                <Text style={[styles.sectionTitleInline, { color: lux.muted }]}>
                  {t(section.titleKey).toUpperCase()}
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
        <View style={[styles.dockContent, { paddingBottom: insets.bottom }]}>
          <TouchableOpacity
            onPress={handleContinue}
            disabled={selectedCount === 0}
            activeOpacity={0.7}
            style={[
              styles.saveButton,
              { backgroundColor: lux.teal },
              selectedCount === 0 && styles.saveButtonDisabled,
            ]}
          >
            <Text style={[
              styles.saveButtonText,
              selectedCount === 0 && styles.saveButtonTextDisabled,
            ]}>
              {selectedCount > 0
                ? `${t('manualAdd.save', 'Save')} (${selectedCount})`
                : t('manualAdd.save', 'Save')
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
  headerTitle: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  titleBlock: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 14 },
  productSelectedGlow: { shadowColor: '#2EC4B6', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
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
    borderWidth: 1,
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
    marginBottom: spacing.xs,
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
  moreChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 12,
  },
  moreChipText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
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
  categoryChip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  categoryChipText: { fontSize: 13, fontWeight: '500' },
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
  sectionTitleInline: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, marginBottom: 12, marginTop: 6 },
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
  productIconContainer: { width: ITEM_WIDTH - 8, height: ITEM_WIDTH - 8, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 1, position: 'relative' },
  productEmoji: {
    fontSize: 28,
  },
  selectedBadge: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  productName: { fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 15, maxWidth: ITEM_WIDTH },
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
  addCustomLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  addCustomLinkText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  // Bottom action dock styles (the container itself lives in BottomActionDock)
  dockContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 14,
    paddingHorizontal: 20,
  },
  saveButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 999,
    minWidth: 160,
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
    color: '#062523',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
    ...(Platform.OS === 'android' ? { textDecorationLine: 'none' as const } : {}),
  },
  saveButtonTextDisabled: {
    opacity: 0.6,
  },
});
