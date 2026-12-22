/**
 * Inventory screen — the fridge body (hero card, shelves, search, selection
 * bars, modals). Until the redesign (S15) this file was `HomeScreen.tsx`; it
 * moved here verbatim. `variant="home"` renders exactly the old Home (greeting
 * header, S5 grid, S9 guide card); `variant="inventory"` is the same body as
 * its own page behind a back button, reached from the Fridge widget.
 */

import { filmPass } from '@/features/films/filmBonus';
import { takeFreeUse } from '@/features/films/freeDailyUses';
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ImageBackground,
  Pressable,
  Platform,
  StatusBar,
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Keyboard,
  type LayoutRectangle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import Reanimated from 'react-native-reanimated';
import { holoAlert } from '@/store/useHoloPromptStore';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { BridgeGuide } from '@/components/academy/BridgeGuide';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import DraggableFlatList, { ScaleDecorator, RenderItemParams, NestableScrollContainer, NestableDraggableFlatList } from 'react-native-draggable-flatlist';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

// Use gesture handler components on Android for better touch handling in horizontal scroll
const HScrollView = Platform.OS === 'android' ? GHScrollView : ScrollView;
const HTouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : TouchableOpacity;
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useIsFocused, useNavigation, useRoute, useScrollToTop } from '@react-navigation/native';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore, withEnrichedNutrition, type InventoryItem } from '@/store/useInventoryStore';
import { mergeFamilyAwareInventory, filterInventoryCandidates } from '@/utils/familyAwareInventory';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { isInventoryLimitError } from '@/features/subscription/inventoryLimit';
import { useSelectedItemsStore } from '@/store/useSelectedItemsStore';
import { useDeleteItemsStore } from '@/store/useDeleteItemsStore';
import { Card } from '@/components/ui/Card';
import { isFeatureEnabled } from '@/services/featureFlags';
import { WidgetHost } from '@/widgets/WidgetHost';
import { GuideCard } from '@/components/holo/GuideCard';
import { TrainerPlanCard } from '@/components/trainer/TrainerPlanCard';
import { TrainerHomePill } from '@/components/trainer/TrainerHomePill';
import { QuickFridgeCard } from '@/components/onboarding/QuickFridgeCard';
import { AcademyHomeCard } from '@/components/academy/AcademyHomeCard';
import { SearchField } from '@/components/ui/SearchField';
import { ProductShelfCard, productShelfCardStyles } from '@/components/ui/ProductShelfCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { HoloTrigger } from '@/components/holo/HoloTrigger';
import { topicHoloImage } from '@/holo/topics';

/** The fridge's own Holo (12 Oct): the same one as the Fridge & food topic chat and the Home widget. */
const HOLO_FRIDGE = topicHoloImage('fridge');
import { QuickActionsFab } from '@/components/holo/QuickActionsFab';
import { FridgeDailyBubble, FridgeHoloBubbles, type FridgeBubbleView } from '@/components/inventory/FridgeHoloBubbles';
import { buildFridgeBubbles, hasUnseenFridgeBubbles, pickDailyFridgeBubble, tappedFridgeBubbles, type FridgeBubble } from '@/inventory/holoBubbles';
import { markAutoShown, markDismissed, markSeen as markBubblesSeen } from '@/shopping/redesign';
import { useHoloBubbleState } from '@/shopping/useHoloBubbleState';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { StaggeredItem } from '@/components/animations/StaggeredItem';
import { PressableScale } from '@/components/animations/PressableScale';
import { useSheetEntrance } from '@/hooks/useSheetEntrance';
import { Shelf } from '@/components/ui/Shelf';
import { SelectedItemsBar, type RecipeFilters } from '@/components/ui/SelectedItemsBar';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import {
  EXPIRING_SOON_DAYS,
  INVENTORY_CATEGORIES,
  INVENTORY_LOCATIONS,
  STORAGE_LOCATION_OPTIONS,
} from '@/config/constants';
import { useScanStore } from '@/store/useScanStore';
import { useRecipeStore, normalizeRecipe, type Recipe } from '@/store/useRecipeStore';
import { searchRecipeLibrary } from '@/services/recipeLibraryApi';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { generateHoloRecipeFromIngredients, HoloRecipeNotPossibleError } from '@/services/holoRecipeGenerator';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useUserStore } from '@/store/useUserStore';
import { useHoloStore } from '@/store/useHoloStore';
import { getProductIcon } from '@/utils/productIcons';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ServingsModal } from '@/components/ui/ServingsModal';
import { LogMealConfirmModal } from '@/components/ui/LogMealConfirmModal';
import { AmountTextInput } from '@/components/ui/AmountTextInput';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { wrapProductName } from '@/utils/wrapProductName';
import { FOCUS_REFRESH_MAX_AGE_MS, shouldRefreshOnFocus } from '@/utils/focusRefresh';
import {
  getProductCategory,
  enrichForRecipeSearch,
  resolveDisplayCategory,
} from '@/utils/productDetection';
import { recipeUsesAllSelectedProducts, missingSelectedProducts } from '@/utils/requiredProducts';
import { resolveSectionKey } from '@/utils/sectionPlacement';
import { isSharedProductId } from '@/utils/productPermissions';
import { reportActionError } from '@/utils/asyncSafety';
import { useFamilyStore } from '@/store/useFamilyStore';
import {
  useJustAddedStore,
  getLocationBadge,
  getSectionBadge,
  type JustAddedItem,
} from '@/store/useJustAddedStore';
import { EmojiPicker } from '@/components/EmojiPicker/EmojiPicker';
import type { EmojiEntry } from '@/lib/emoji/emojiManifest';
import { useRecentlyDeletedStore } from '@/store/useRecentlyDeletedStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { trackExpiryCheck, trackRecipeCooked } from '@/services/insightEventTracker';
import { computeUsedItemsNutrition, scalePortion, usedItemsPortionNutrition, type PortionNutrition } from '@/utils/mealNutrition';
import { amountInItemUnit } from '@/utils/unitSize';
import { normalizeQuantityInput } from '@/utils/usedIngredientsEdit';
import { TourAnchor, TourScrollHost } from '@/features/tour';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useHideOnScroll } from '@/hooks/useHideOnScroll';
import { useTabRetap } from '@/hooks/useTabRetap';
import { greetingPart } from '@/mood/holoMood';
import { useGiftOpens } from '@/features/subscription/useEntitlement';

type StorageKey = InventoryItem['location'];

interface CategoryConfig {
  key: string;
  icon: string;
  nameKey?: string;
  label?: string;
  /**
   * Optional multiplier for the rendered emoji size inside the fixed shelf icon slot.
   * The PNGs share the same bounding box but differ in how much of it they fill. Each scale is
   * min(1, √(0.33 / pixel coverage), 0.72 / content height, 0.66 / √(content area)), all as
   * fractions of the PNG canvas, so dense, tall or box-filling icons match the flat ones.
   */
  iconScale?: number;
}

const SHELF_ICON_SIZE = 38;

const FRIDGE_CATEGORIES: CategoryConfig[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🥬', nameKey: 'home.categories.vegetablesFruits', iconScale: 0.87 },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, icon: '🥛', nameKey: 'home.categories.dairyEggs', iconScale: 0.86 },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, icon: '🍱', nameKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, icon: '🍞', nameKey: 'home.categories.grainsBakery', iconScale: 0.94 },
  { key: INVENTORY_CATEGORIES.FATS_OILS, icon: '🫒', nameKey: 'home.categories.fatsOils', iconScale: 0.88 },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, icon: '🍣', nameKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, icon: '🍫', nameKey: 'home.categories.sweetsSnacks' },
  { key: INVENTORY_CATEGORIES.JUST_USED, icon: '🔄', nameKey: 'home.categories.justUsed', iconScale: 0.8 },
];

const PANTRY_CATEGORIES: CategoryConfig[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🍌', nameKey: 'home.categories.vegetablesFruits', iconScale: 0.81 },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, icon: '🍚', nameKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, icon: '🫘', nameKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, icon: '🧂', nameKey: 'home.pantryCategories.spicesSeasonings', iconScale: 0.86 },
  { key: INVENTORY_CATEGORIES.BAKING, icon: '🍰', nameKey: 'home.pantryCategories.baking', iconScale: 0.83 },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, icon: '🥫', nameKey: 'home.pantryCategories.cannedGoodsJars', iconScale: 0.86 },
  { key: INVENTORY_CATEGORIES.DRINKS, icon: '☕️', nameKey: 'home.pantryCategories.drinks', iconScale: 0.86 },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, icon: '🫙', nameKey: 'home.pantryCategories.oilsVinegarSauces', iconScale: 0.81 },
];

const FREEZER_CATEGORIES: CategoryConfig[] = [
  { key: 'frozen_protein', icon: '🐟', nameKey: 'home.freezerCategories.frozenProtein' },
  { key: 'frozen_veg', icon: '🥦', nameKey: 'home.freezerCategories.frozenVeg', iconScale: 0.81 },
  { key: 'frozen_meals', icon: '🍮', nameKey: 'home.freezerCategories.frozenMeals', iconScale: 0.81 },
  { key: 'desserts', icon: '🍨', nameKey: 'home.freezerCategories.desserts', iconScale: 0.88 },
  { key: 'ice', icon: '🧊', nameKey: 'home.freezerCategories.ice', iconScale: 0.89 },
];

const LONG_TERM_CATEGORIES: CategoryConfig[] = [
  { key: 'bulk_storage', icon: '📦', nameKey: 'home.longTermCategories.bulkStorage', iconScale: 0.86 },
  { key: 'ferments', icon: '🥒', nameKey: 'home.longTermCategories.ferments' },
  { key: 'preserves', icon: '🍯', nameKey: 'home.longTermCategories.preserves', iconScale: 0.81 },
  { key: 'emergency', icon: '🧺', nameKey: 'home.longTermCategories.emergency', iconScale: 0.8 },
];

/** The daily Holo bubble sits this far under the header, its dots pointing up at the Holo (as on Shopping). */
const DAILY_BUBBLE_GAP = 54;

const STORAGE_SEGMENTS: { key: StorageKey; labelKey: string }[] = [
  { key: INVENTORY_LOCATIONS.FRIDGE, labelKey: 'home.storage.fridge' },
  { key: INVENTORY_LOCATIONS.FREEZER, labelKey: 'home.storage.freezer' },
  { key: INVENTORY_LOCATIONS.PANTRY, labelKey: 'home.storage.pantry' },
  { key: INVENTORY_LOCATIONS.LONG_TERM, labelKey: 'home.storage.longTerm' },
];

const STORAGE_CATEGORY_MAP: Record<StorageKey, CategoryConfig[]> = {
  fridge: FRIDGE_CATEGORIES,
  pantry: PANTRY_CATEGORIES,
  freezer: FREEZER_CATEGORIES,
  longTerm: LONG_TERM_CATEGORIES,
};

// ---- Preview editing constants (matching RecipeDetailScreen) ----

const METRIC_UNITS = ['pcs', 'g', 'kg', 'ml', 'L'];
const IMPERIAL_UNITS = ['pcs', 'oz', 'lb', 'fl oz'];

const EDIT_LOCATION_OPTIONS = [
  { key: 'fridge', labelKey: 'home.storage.fridge', icon: '🧊' },
  { key: 'freezer', labelKey: 'home.storage.freezer', icon: '❄️' },
  { key: 'pantry', labelKey: 'home.storage.pantry', icon: '🥫' },
  { key: 'longTerm', labelKey: 'home.storage.longTerm', icon: '📦' },
] as const;

const EDIT_FRIDGE_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, labelKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, labelKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, labelKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, labelKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, labelKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, labelKey: 'home.categories.sweetsSnacks' },
];

const EDIT_PANTRY_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, labelKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, labelKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, labelKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, labelKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, labelKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, labelKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, labelKey: 'home.pantryCategories.oilsVinegarSauces' },
];

const ALL_CATEGORY_CONFIGS: { key: string; icon: string; nameKey: string }[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🥬', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, icon: '🥛', nameKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, icon: '🍱', nameKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, icon: '🍞', nameKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, icon: '🫒', nameKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, icon: '🍣', nameKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, icon: '🍫', nameKey: 'home.categories.sweetsSnacks' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, icon: '🍚', nameKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, icon: '🫘', nameKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, icon: '🧂', nameKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, icon: '🍰', nameKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, icon: '🥫', nameKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, icon: '☕️', nameKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, icon: '🫙', nameKey: 'home.pantryCategories.oilsVinegarSauces' },
  { key: 'other', icon: '📦', nameKey: 'home.categories.other' },
];

// ---- Pure helper functions (outside component to avoid re-creation) ----

/** Parse date string safely (handles Android date parsing issues) */
const parseDate = (dateStr: string): Date | null => {
  if (!dateStr) return null;
  let date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    const parts = dateStr.split(/[-/T]/);
    if (parts.length >= 3) {
      date = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    }
  }
  return isNaN(date.getTime()) ? null : date;
};

const parseQuantity = (qty: string) => {
  const match = qty.match(/([\d,.]+)/);
  const num = match ? parseFloat(match[1].replace(',', '.')) : 1;
  const unitMatch = qty.match(/\b(kg|g|ml|l|pcs|pieces|piece|bottle|carton|pack)\b/i);
  const unit = unitMatch ? unitMatch[1].toLowerCase() : 'pieces';
  return { num: Number.isNaN(num) ? 1 : num, unit };
};

const mapCategoryFromName = (name: string) => {
  return getProductCategory(name).category;
};

const parsePrice = (priceStr?: string | null) => {
  if (!priceStr) return null;
  const num = parseFloat(priceStr.replace(/[^0-9.]/g, ''));
  return Number.isNaN(num) ? null : num;
};

/** Cards per shelf, matching the category screen's own shelves. */
const SEARCH_RESULTS_PER_SHELF = 4;

const getStatusColor = (status: 'fresh' | 'warning' | 'critical', colors: any) => {
  switch (status) {
    case 'fresh': return colors.fresh;
    case 'warning': return colors.warning;
    case 'critical': return colors.critical;
  }
};

// ---- Expiry sheet rows ----

/**
 * The expiry sheet renders its two sections through one FlatList, so headers
 * and rows share a single virtualized data array.
 */
type ExpiryListRow =
  | { kind: 'header'; key: string; title: string }
  | {
      kind: 'item';
      key: string;
      item: any;
      name: string;
      quantityLabel: string | null;
      daysLabel: string;
      daysUntilExpiry: number;
    };

const getExpiryUrgencyColor = (daysUntilExpiry: number, accentColor: string) => {
  if (daysUntilExpiry < 0) return '#DC3545';
  if (daysUntilExpiry <= 1) return '#FF6B6B';
  if (daysUntilExpiry <= EXPIRING_SOON_DAYS) return '#FFA500';
  return accentColor;
};

// iOS-style glassmorphism backgrounds - more vibrant on Android to match iOS blur effect
const getExpiryRowBackground = (daysUntilExpiry: number, isLight: boolean) => {
  const isAndroid = Platform.OS === 'android';
  if (daysUntilExpiry < 0) {
    return isLight
      ? 'rgba(220, 53, 69, 0.15)'
      : (isAndroid ? 'rgba(220, 53, 69, 0.35)' : 'rgba(220, 53, 69, 0.25)');
  }
  if (daysUntilExpiry <= 1) {
    return isLight
      ? 'rgba(255, 107, 107, 0.12)'
      : (isAndroid ? 'rgba(255, 107, 107, 0.3)' : 'rgba(255, 107, 107, 0.2)');
  }
  if (daysUntilExpiry <= EXPIRING_SOON_DAYS) {
    return isLight
      ? 'rgba(255, 165, 0, 0.1)'
      : (isAndroid ? 'rgba(255, 165, 0, 0.25)' : 'rgba(255, 165, 0, 0.15)');
  }
  return isLight
    ? 'rgba(50, 192, 181, 0.1)'
    : (isAndroid ? 'rgba(50, 192, 181, 0.25)' : 'rgba(50, 192, 181, 0.15)');
};

const getExpiryRowIcon = (daysUntilExpiry: number) => {
  if (daysUntilExpiry < 0) return 'close-circle' as const;
  if (daysUntilExpiry <= 1) return 'alert-circle' as const;
  if (daysUntilExpiry <= EXPIRING_SOON_DAYS) return 'warning' as const;
  return 'time-outline' as const;
};

interface ExpiryRowProps {
  row: Extract<ExpiryListRow, { kind: 'item' }>;
  index: number;
  isLight: boolean;
  textColor: string;
  secondaryTextColor: string;
  accentColor: string;
  selected: boolean;
  onToggleSelect: (item: any) => void;
  onPress: (item: any) => void;
  onDelete: (item: any) => void;
}

/**
 * Memoized so scrolling or a parent state change doesn't re-render every row.
 * All props are primitives or values memoized by the parent, which is what
 * makes the comparison worth doing.
 */
const ExpiryRow = React.memo<ExpiryRowProps>(({
  row,
  index,
  isLight,
  textColor,
  secondaryTextColor,
  accentColor,
  selected,
  onToggleSelect,
  onPress,
  onDelete,
}) => {
  const urgencyColor = getExpiryUrgencyColor(row.daysUntilExpiry, accentColor);

  return (
    <StaggeredItem index={index}>
      <PressableScale
        style={[styles.modalItem, { backgroundColor: getExpiryRowBackground(row.daysUntilExpiry, isLight) }]}
        onPress={() => onPress(row.item)}
      >
        <View style={styles.modalItemLeft}>
          <PressableScale
            onPress={() => onToggleSelect(row.item)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.modalItemCheckbox}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={row.name}
          >
            <Ionicons
              name={selected ? 'checkbox' : 'ellipse-outline'}
              size={20}
              color={selected ? accentColor : secondaryTextColor}
            />
          </PressableScale>
          <View style={[styles.modalItemIcon, { backgroundColor: isLight ? urgencyColor + '25' : urgencyColor + '30' }]}>
            <Ionicons name={getExpiryRowIcon(row.daysUntilExpiry)} size={20} color={urgencyColor} />
          </View>
          <View style={styles.modalItemInfo}>
            <Text
              style={[styles.modalItemName, { color: textColor }]}
              numberOfLines={2}
              textBreakStrategy="simple"
              android_hyphenationFrequency="none"
            >
              {row.name}
            </Text>
            {row.quantityLabel ? (
              <Text style={[styles.modalItemQuantity, { color: secondaryTextColor }]}>
                {row.quantityLabel}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={styles.modalItemRight}>
          <FitText style={[styles.modalItemDays, { color: urgencyColor }]} numberOfLines={2}>
            {row.daysLabel}
          </FitText>
          <PressableScale
            onPress={() => onDelete(row.item)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.deleteButton}
          >
            <Ionicons name="trash-outline" size={18} color="#DC3545" />
          </PressableScale>
        </View>
      </PressableScale>
    </StaggeredItem>
  );
});

ExpiryRow.displayName = 'ExpiryRow';

const AnimatedPressable = Reanimated.createAnimatedComponent(Pressable);

/**
 * Own component so the spring runs when the sheet opens: RN's Modal unmounts
 * its children while hidden, so this mounts fresh on every open.
 */
const ExpiringSheetCard: React.FC<{
  style: any;
  children: React.ReactNode;
}> = ({ style, children }) => {
  const entranceStyle = useSheetEntrance();
  return (
    <AnimatedPressable style={[style, entranceStyle]} onPress={(e) => e.stopPropagation()}>
      {children}
    </AnimatedPressable>
  );
};

// ---- Component ----

export interface InventoryScreenProps {
  variant?: 'home' | 'inventory';
}

export const InventoryScreen: React.FC<InventoryScreenProps> = ({ variant = 'home' }) => {
  const isInventoryPage = variant === 'inventory';
  // Where the paywall comes back to after a purchase: this screen, which is the
  // Inventory page with Home v2 and the Home tab without it.
  const pricingReturn = useMemo(
    () => (isInventoryPage ? { returnRoute: 'Inventory' } : { returnRoute: 'Main', returnParams: { screen: 'Home' } }),
    [isInventoryPage],
  );
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const items = useInventoryStore((s) => s.items);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const deleteInvalidItems = useInventoryStore((s) => s.deleteInvalidItems);
  const addItem = useInventoryStore((s) => s.addItem);
  const handleInventoryLimit = useInventoryLimitGate();
  const deleteItem = useInventoryStore((s) => s.deleteItem);
  const deleteBatch = useInventoryStore((s) => s.deleteBatch);
  const updateItem = useInventoryStore((s) => s.updateItem);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);
  const fetchFamilyInventory = useFamilyStore((s) => s.fetchFamilyInventory);
  const fetchFamilyGroups = useFamilyStore((s) => s.fetchMyGroups);
  const toggleFamilyItems = useFamilyStore((s) => s.toggleFamilyItems);
  const myGroups = useFamilyStore((s) => s.myGroups);
  const selectedItems = useSelectedItemsStore((s) => s.selectedItems);
  const addSelectedItem = useSelectedItemsStore((s) => s.addItem);
  const removeSelectedItem = useSelectedItemsStore((s) => s.removeItem);
  const itemsToDelete = useDeleteItemsStore((s) => s.itemsToDelete);
  const deleteMode = useDeleteItemsStore((s) => s.isDeleteMode);
  const lastDeletedItems = useDeleteItemsStore((s) => s.lastDeletedItems);
  const toggleDeleteItem = useDeleteItemsStore((s) => s.toggleItem);
  const clearDeleteSelection = useDeleteItemsStore((s) => s.clearSelection);
  const setLastDeletedItems = useDeleteItemsStore((s) => s.setLastDeletedItems);
  const clearLastDeletedItems = useDeleteItemsStore((s) => s.clearLastDeletedItems);
  const [timeOfDay, setTimeOfDay] = React.useState('afternoon');
  const [storageType, setStorageType] = React.useState<StorageKey>('fridge');
  // "Just added" guidance: badges/highlights + focus request from View / Review.
  const pendingFocusLocation = useJustAddedStore((s) => s.pendingFocusLocation);
  const consumeFocus = useJustAddedStore((s) => s.consumeFocus);
  // Subscribe so the "+1" badges + section highlights re-render and expire.
  const justAddedLocationStamps = useJustAddedStore((s) => s.locationStamps);
  const justAddedSectionStamps = useJustAddedStore((s) => s.sectionStamps);

  // When the confirmation card's "View" / "Review" is tapped, switch to the
  // storage tab that received the product(s) so the highlights are in view.
  React.useEffect(() => {
    if (pendingFocusLocation) {
      setStorageType(pendingFocusLocation as StorageKey);
      consumeFocus();
    }
  }, [pendingFocusLocation, consumeFocus]);

  // Lightweight state view for the just-added badge helpers (kept fresh via the
  // subscriptions above so badges appear and expire without extra timers here).
  const justAddedStoreState = {
    locationStamps: justAddedLocationStamps,
    sectionStamps: justAddedSectionStamps,
    itemStamps: {},
  } as any;
  const scannedItems = useScanStore(state => state.items);
  const scannedImage = useScanStore(state => state.imageUri);
  const boundingBoxes = useScanStore(state => state.boundingBoxes);
  const annotatedImage = useScanStore(state => state.annotatedImage);
  const updateQuantity = useScanStore(state => state.updateQuantity);
  const preferredLocation = useScanStore(state => state.preferredLocation);
  const setPreferredLocation = useScanStore(state => state.setPreferredLocation);
  const clearScan = useScanStore(state => state.clear);
  const isGeneratingRecipe = useRecipeStore(state => state.isGenerating);
  const generatingCuisine = useRecipeStore(state => state.generatingCuisine);
  const [isSavingScan, setIsSavingScan] = React.useState(false);
  const [isMakeRecipeLoading, setIsMakeRecipeLoading] = useState(false);
  const [showExpiringModal, setShowExpiringModal] = useState(false);
  const [selectedExpiryIds, setSelectedExpiryIds] = useState<Set<string>>(new Set());

  // Expiry notifications deep-link here. The param is cleared once consumed so
  // a second tap opens the list again.
  const route = useRoute();
  const routeParams = route.params as { openExpiring?: boolean; openSearch?: boolean; storage?: StorageKey } | undefined;
  const openExpiringParam = routeParams?.openExpiring;
  React.useEffect(() => {
    if (!openExpiringParam) return;
    setShowExpiringModal(true);
    (navigation as any).setParams({ openExpiring: undefined });
  }, [openExpiringParam, navigation]);
  const openSearchParam = routeParams?.openSearch;
  // Freezer / Pantry quick actions (10 Oct) land on that tab. Cleared once consumed.
  const storageParam = routeParams?.storage;
  React.useEffect(() => {
    if (!storageParam) return;
    if (STORAGE_SEGMENTS.some((s) => s.key === storageParam)) setStorageType(storageParam);
    (navigation as any).setParams({ storage: undefined });
  }, [storageParam, navigation]);

  const isLight = colors.scheme === 'light';
  const isDark = colors.scheme === 'dark';
  const { formatWithUnit, isImperial, translateUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);

  // Recently deleted items
  const recentlyDeletedItems = useRecentlyDeletedStore((s) => s.items);
  const fetchDeletedItems = useRecentlyDeletedStore((s) => s.fetchDeletedItems);

  // Make My Recipe modal state
  const [showMakeMyRecipeModal, setShowMakeMyRecipeModal] = useState(false);
  const [makeMyRecipeSelectedItems, setMakeMyRecipeSelectedItems] = useState<Set<string>>(new Set());
  const [isMarkingAsUsed, setIsMarkingAsUsed] = useState(false);
  const [showMakeMyRecipeLoading, setShowMakeMyRecipeLoading] = useState(false);
  const [showMakeMyRecipeServings, setShowMakeMyRecipeServings] = useState(false);
  const [makeMyRecipeServingsValue, setMakeMyRecipeServingsValue] = useState<number | null>(null);
  const [showMakeMyRecipeLogConfirm, setShowMakeMyRecipeLogConfirm] = useState(false);

  // "Per 100 g" info tooltip in the Make My Recipe expanded panel — same
  // pattern as the nutrition block on the Item Details screen. Only one row
  // can be expanded at a time, so a single icon ref is enough.
  const [makeMyRecipeNutritionInfoVisible, setMakeMyRecipeNutritionInfoVisible] = useState(false);
  const [makeMyRecipeNutritionInfoAnchor, setMakeMyRecipeNutritionInfoAnchor] = useState<{ offset: number; showAbove: boolean } | null>(null);
  const makeMyRecipeNutritionInfoOpacity = useRef(new Animated.Value(0)).current;
  const makeMyRecipeNutritionInfoIconRef = useRef<View>(null);

  const openMakeMyRecipeNutritionInfo = useCallback(() => {
    const show = (offset: number, showAbove: boolean) => {
      setMakeMyRecipeNutritionInfoAnchor({ offset, showAbove });
      setMakeMyRecipeNutritionInfoVisible(true);
      makeMyRecipeNutritionInfoOpacity.setValue(0);
      Animated.timing(makeMyRecipeNutritionInfoOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
    const windowHeight = Dimensions.get('window').height;
    if (makeMyRecipeNutritionInfoIconRef.current?.measureInWindow) {
      makeMyRecipeNutritionInfoIconRef.current.measureInWindow((_x, y, _w, h) => {
        const showAbove = y > windowHeight * 0.5;
        show(showAbove ? windowHeight - y + 8 : y + h + 8, showAbove);
      });
    } else {
      show(windowHeight * 0.4, false);
    }
  }, [makeMyRecipeNutritionInfoOpacity]);

  const closeMakeMyRecipeNutritionInfo = useCallback(() => {
    Animated.timing(makeMyRecipeNutritionInfoOpacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setMakeMyRecipeNutritionInfoVisible(false);
    });
  }, [makeMyRecipeNutritionInfoOpacity]);

  // Holo Recipe generation state
  const [isGeneratingHoloRecipe, setIsGeneratingHoloRecipe] = useState(false);
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  // Family members are entitled to recipe generation just like Premium. Rely on
  // the resolved plan id (source of truth used across the app) in addition to the
  // legacy isPremium flag, which can lag for family members whose own settings
  // differ from their plan.
  const canGenerateRecipes = isPremium || planId === 'premium';
  // Matching against the curated recipe base is sold on Standard too
  // (`recipes.base_match_from_products`); only AI generation is Premium-only.
  const canMatchRecipes = canGenerateRecipes || planId === 'standard';
  const holoChefGift = useGiftOpens('recipes.ai_generate_from_products');
  const personality = useHoloStore((s) => s.personality);
  
  // Preview-local item copies (isolated from real inventory, matching Recipe page pattern)
  const [previewItems, setPreviewItems] = useState<Array<{
    id: string;
    ingredientName: string;
    inventoryItem: InventoryItem;
  }>>([]);
  const [previewExpandedItemId, setPreviewExpandedItemId] = useState<string | null>(null);
  
  // Product picker state (for preview modal)
  const [showPreviewProductPicker, setShowPreviewProductPicker] = useState(false);
  const [previewProductPickerSearch, setPreviewProductPickerSearch] = useState('');
  const [previewEditingMatchIndex, setPreviewEditingMatchIndex] = useState<number | null>(null);
  const [previewProductPickerMode, setPreviewProductPickerMode] = useState<'replace' | 'add'>('replace');
  
  // Inline editor state (for preview modal)
  const [showPreviewInlineEditor, setShowPreviewInlineEditor] = useState(false);
  const [previewEditingItemId, setPreviewEditingItemId] = useState<string | null>(null);
  const [previewEditName, setPreviewEditName] = useState('');
  const [previewEditEmoji, setPreviewEditEmoji] = useState<string | null>(null);
  const [previewEditQuantity, setPreviewEditQuantity] = useState('1');
  const [previewEditUnit, setPreviewEditUnit] = useState('pcs');
  const [previewEditLocation, setPreviewEditLocation] = useState<string>('fridge');
  const [previewEditCategory, setPreviewEditCategory] = useState('');
  const [showPreviewEditEmojiPicker, setShowPreviewEditEmojiPicker] = useState(false);
  
  // Quick edit popup state (for preview modal)
  const [previewQuickEditField, setPreviewQuickEditField] = useState<'quantity' | 'category' | 'location' | 'emoji' | null>(null);
  const [previewQuickEditIdx, setPreviewQuickEditIdx] = useState<number | null>(null);
  
  // State for shelf order per storage type
  const [shelfOrders, setShelfOrders] = useState<Record<StorageKey, CategoryConfig[]>>({
    fridge: FRIDGE_CATEGORIES,
    pantry: PANTRY_CATEGORIES,
    freezer: FREEZER_CATEGORIES,
    longTerm: LONG_TERM_CATEGORIES,
  });

  // Favorites state
  const scrollViewRef = useRef<ScrollView>(null);
  // Tap the active bottom-tab icon again to scroll back to top
  useScrollToTop(scrollViewRef);
  const { scrollRef, scrollProps } = useScrollArrows<ScrollView>();
  const [favoriteCategories, setFavoriteCategories] = useState<string[]>([]);
  const [showFavorites, setShowFavorites] = useState(false);
  const shelvesContainerY = useRef(0);
  const categoryYPositions = useRef<Record<string, number>>({});

  // Load shelf order from AsyncStorage on mount
  useEffect(() => {
    const loadShelfOrders = async () => {
      try {
        const stored = await AsyncStorage.getItem('@holo_fridge:shelf_orders');
        if (stored) {
          const parsedOrders = JSON.parse(stored) as Record<StorageKey, string[]>;
          // Reconstruct CategoryConfig arrays from stored keys
          const newOrders: Record<StorageKey, CategoryConfig[]> = {
            fridge: [],
            pantry: [],
            freezer: [],
            longTerm: [],
          };
          
          for (const storageKey of Object.keys(parsedOrders) as StorageKey[]) {
            const storedKeys = parsedOrders[storageKey];
            const defaultCategories = STORAGE_CATEGORY_MAP[storageKey];
            
            // Map stored keys back to CategoryConfig, preserving order
            const orderedCategories: CategoryConfig[] = [];
            for (const key of storedKeys) {
              const found = defaultCategories.find(cat => cat.key === key);
              if (found) orderedCategories.push(found);
            }
            
            // Add any new categories that weren't in stored order
            for (const cat of defaultCategories) {
              if (!orderedCategories.find(c => c.key === cat.key)) {
                orderedCategories.push(cat);
              }
            }
            
            newOrders[storageKey] = orderedCategories;
          }
          
          setShelfOrders(newOrders);
        }
      } catch (error) {
        console.error('Error loading shelf orders:', error);
      }
    };
    loadShelfOrders();
  }, []);

  // Save shelf order to AsyncStorage
  const saveShelfOrder = useCallback(async (storageKey: StorageKey, categories: CategoryConfig[]) => {
    try {
      const currentOrders = { ...shelfOrders, [storageKey]: categories };
      // Store only the keys to save space
      const keysToStore: Record<StorageKey, string[]> = {
        fridge: currentOrders.fridge.map(c => c.key),
        pantry: currentOrders.pantry.map(c => c.key),
        freezer: currentOrders.freezer.map(c => c.key),
        longTerm: currentOrders.longTerm.map(c => c.key),
      };
      await AsyncStorage.setItem('@holo_fridge:shelf_orders', JSON.stringify(keysToStore));
    } catch (error) {
      console.error('Error saving shelf order:', error);
    }
  }, [shelfOrders]);

  // Handle shelf reorder
  const handleShelfReorder = useCallback((data: CategoryConfig[]) => {
    if (!isPaidUser && !filmPass('inventory.reorder_sections')) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'inventory.reorder_sections',
        requiredPlan: 'standard',
        ...pricingReturn,
      });
      return;
    }
    setShelfOrders(prev => ({ ...prev, [storageType]: data }));
    saveShelfOrder(storageType, data);
  }, [storageType, saveShelfOrder, isPaidUser, navigation, pricingReturn]);

  // Load favorite categories from AsyncStorage
  useEffect(() => {
    AsyncStorage.getItem('@holo_fridge:favorite_categories').then(stored => {
      if (stored) {
        try { setFavoriteCategories(JSON.parse(stored)); } catch {}
      }
    });
  }, []);

  // Toggle a category as favorite (max 5)
  const toggleFavoriteCategory = useCallback((categoryKey: string) => {
    if (!isPaidUser) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'inventory.favorite_sections',
        requiredPlan: 'standard',
        ...pricingReturn,
      });
      return;
    }
    setFavoriteCategories(prev => {
      if (prev.includes(categoryKey)) {
        const next = prev.filter(k => k !== categoryKey);
        AsyncStorage.setItem('@holo_fridge:favorite_categories', JSON.stringify(next));
        return next;
      }
      if (prev.length >= 5) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return prev;
      }
      const next = [...prev, categoryKey];
      AsyncStorage.setItem('@holo_fridge:favorite_categories', JSON.stringify(next));
      return next;
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [isPaidUser, navigation, pricingReturn]);

  // Resolve favorite category configs across all storage types
  const favoriteCategoryConfigs = useMemo(() => {
    const configs: (CategoryConfig & { storageKey: StorageKey })[] = [];
    for (const [sk, cats] of Object.entries(STORAGE_CATEGORY_MAP)) {
      for (const cat of cats) {
        if (favoriteCategories.includes(cat.key)) {
          configs.push({ ...cat, storageKey: sk as StorageKey });
        }
      }
    }
    return configs;
  }, [favoriteCategories]);

  // Open a favorite category section (same as tapping a shelf)
  const scrollToCategory = useCallback((categoryKey: string) => {
    let targetStorage: StorageKey | null = null;
    for (const [sk, cats] of Object.entries(STORAGE_CATEGORY_MAP)) {
      if (cats.some(c => c.key === categoryKey)) {
        targetStorage = sk as StorageKey;
        break;
      }
    }
    setShowFavorites(false);
    (navigation as any).navigate('CategoryItems', {
      category: categoryKey,
      location: targetStorage || storageType,
    });
  }, [storageType, navigation]);

  const initialLoadDone = useRef(false);

  useEffect(() => {
    setTimeOfDay(greetingPart(new Date().getHours()));
  }, []);

  useEffect(() => {
    if (user) {
      // The startup prefetch and Home load the same rows: one that is running or
      // under 30 s old is shared, not repeated. The rest loads once per window.
      fetchItems(user.id, { maxAgeMs: FOCUS_REFRESH_MAX_AGE_MS });
      if (shouldRefreshOnFocus(`inventory:${user.id}`)) {
        fetchFamilyGroups().then(() => {
          fetchFamilyInventory();
        });
        fetchDeletedItems();
      }

      if (!initialLoadDone.current) {
        initialLoadDone.current = true;
        deleteInvalidItems().catch(() => {});
      }
    }
  }, [user]);

  // Combine own items with family items when toggle is on
  // Keep product name clean (no member suffix) so translation and emoji lookup work correctly.
  // member_name is stored separately for display-only attribution.
  const allItems = useMemo(() => {
    if (!showFamilyItems || familyItems.length === 0) return items;
    const mappedFamilyItems: (InventoryItem & { family_member_name?: string; family_group_id?: string })[] = familyItems.map((fi) => ({
      id: `family_${fi.id}`,
      user_id: fi.user_id,
      name: fi.name,
      category: fi.category,
      location: fi.location as InventoryItem['location'],
      quantity: fi.quantity,
      unit: fi.unit,
      is_open: fi.is_open,
      expiration_date: fi.expiration_date,
      price_per_unit: fi.price_per_unit,
      use_first_score: fi.use_first_score,
      created_at: fi.created_at,
      updated_at: fi.updated_at,
      family_member_name: fi.member_name,
      family_group_id: fi.family_group_id,
    }));
    return [...items, ...mappedFamilyItems];
  }, [items, showFamilyItems, familyItems]);

  const storageItems = useMemo(() => allItems.filter((item) => item.location === storageType), [allItems, storageType]);
  const categories = shelfOrders[storageType];

  // Re-classify items whose stored category doesn't match the detection engine.
  // This fixes items saved before detection improvements and prevents cross-section mistakes.
  const correctedStorageItems = useMemo(() => {
    return storageItems.map(item => {
      const category = resolveDisplayCategory(item.name, item.category);
      return category === item.category ? item : { ...item, category };
    });
  }, [storageItems]);

  // Persist category corrections to the database (fire-and-forget, runs once per item).
  const correctionAppliedRef = useRef(new Set<string>());
  useEffect(() => {
    for (const item of items) {
      if (item.id.startsWith('family_')) continue;
      if (correctionAppliedRef.current.has(item.id)) continue;
      const category = resolveDisplayCategory(item.name, item.category);
      if (category !== item.category) {
        correctionAppliedRef.current.add(item.id);
        updateItem(item.id, { category }).catch(() => {});
      }
    }
  }, [items, updateItem]);

  // Pre-compute category items map for O(1) lookups instead of O(n) per category.
  // Group by the tab's *section* key: on Fridge/Pantry this is just the category,
  // but on Freezer/Long-Term (whose sections use their own keys) a normal category
  // is mapped to the matching section so those tabs aren't left empty.
  const categoryItemsMap = useMemo(() => {
    const map: Record<string, InventoryItem[]> = {};
    for (const item of correctedStorageItems) {
      const sectionKey = resolveSectionKey(item.category, storageType);
      if (!map[sectionKey]) map[sectionKey] = [];
      map[sectionKey].push(item);
    }
    return map;
  }, [correctedStorageItems, storageType]);

  const getCategoryItems = useCallback((category: string) => {
    return categoryItemsMap[category] || [];
  }, [categoryItemsMap]);

  // Every product in the current storage location, regardless of whether its
  // category has a dedicated shelf on this tab. Used for the header total so the
  // "amount of products" count is always accurate (previously items whose category
  // had no shelf here — e.g. pantry-stored onions — were left out of the count).
  const displayedItems = useMemo(() => correctedStorageItems, [correctedStorageItems]);

  // ---------------------------------------------------------------------------
  // Local inventory search
  //
  // Someone typing a product name is asking "do we have this?", not "is this on
  // the shelf I happen to be looking at?". So the search reads every location
  // whichever segment is selected, and every shared product whether or not the
  // Family toggle is on — `fetchFamilyInventory` runs on mount either way, so
  // `familyItems` is populated even with the toggle off. Nothing here touches
  // `storageType`: the segmented control keeps behaving exactly as it did.
  // ---------------------------------------------------------------------------
  // The field is mounted by the icon beside "Add item" rather than living on the
  // page, so Home rests at exactly the height it had before search existed.
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const trimmedSearchQuery = searchQuery.trim();
  const isSearching = trimmedSearchQuery.length > 0;

  const handleCloseSearch = useCallback(() => {
    setSearchQuery('');
    setIsSearchOpen(false);
  }, []);

  // Re-tapping the Home tab mid-search closes the search field; useScrollToTop
  // brings the page back to the top. (The stack-mounted Inventory page never
  // receives tabPress, so this is a no-op there.)
  useTabRetap(() => {
    if (isSearchOpen) handleCloseSearch();
  });

  const handleToggleSearch = useCallback(() => {
    setIsSearchOpen((open) => {
      if (open) setSearchQuery('');
      return !open;
    });
  }, []);

  // The "Search fridge" quick action (10 Oct): opens the search field in place
  // of the toggle the fridge page no longer has. Cleared once consumed.
  useEffect(() => {
    if (!openSearchParam) return;
    setIsSearchOpen(true);
    (navigation as any).setParams({ openSearch: undefined });
  }, [openSearchParam, navigation]);

  // The keyboard overlays this page instead of resizing it, so the field and its
  // results can end up behind the keys with no way to scroll them out. Knowing
  // the keyboard's height lets us extend the scroll range by exactly that much
  // and lift the search row to the top of what is still visible.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const addItemContainerY = useRef(0);

  useEffect(() => {
    // iOS gets the `will` events so this rides the keyboard animation instead of
    // snapping after it; Android only reports `did`.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!isSearchOpen || keyboardHeight === 0) return;
    // A frame so the spacer that makes this scroll reachable is in the layout.
    const frame = requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(addItemContainerY.current - spacing.md, 0),
        animated: true,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isSearchOpen, keyboardHeight]);

  const searchPool = useMemo(
    () => mergeFamilyAwareInventory(items, familyItems, true),
    [items, familyItems],
  );

  // `getTranslatedName` falls through to the full detection engine whenever the
  // dictionary misses, which is far too slow to run across the whole inventory
  // on every keystroke. Resolve each distinct name once per inventory (or
  // language) change instead; the `includes()` that follows is free at this size.
  const searchPoolTranslations = useMemo(() => {
    const translations = new Map<string, string>();
    for (const item of searchPool) {
      if (!translations.has(item.name)) translations.set(item.name, getTranslatedName(item.name));
    }
    return translations;
  }, [searchPool, getTranslatedName]);

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    return filterInventoryCandidates(searchPool, trimmedSearchQuery, (name) =>
      // Every pool item's name is in the map by construction.
      searchPoolTranslations.get(name) ?? name,
    );
  }, [isSearching, searchPool, trimmedSearchQuery, searchPoolTranslations]);

  // Results are grouped by the location each product actually sits in, so the
  // location a match came from stays visible even though the shelves themselves
  // are the same card the category screen draws.
  const searchResultGroups = useMemo(() => {
    if (searchResults.length === 0) return [];

    const knownLocations = new Set<string>(STORAGE_LOCATION_OPTIONS.map((option) => option.key));
    const byLocation = new Map<string, InventoryItem[]>();
    for (const item of searchResults) {
      // A location the app no longer knows would otherwise drop the product out
      // of its own search results; it joins the fridge rather than vanishing.
      const key = knownLocations.has(item.location)
        ? item.location
        : STORAGE_LOCATION_OPTIONS[0].key;
      const bucket = byLocation.get(key);
      if (bucket) bucket.push(item);
      else byLocation.set(key, [item]);
    }

    return STORAGE_LOCATION_OPTIONS.flatMap((option) => {
      const inLocation = byLocation.get(option.key);
      if (!inLocation || inLocation.length === 0) return [];
      const shelves: InventoryItem[][] = [];
      for (let i = 0; i < inLocation.length; i += SEARCH_RESULTS_PER_SHELF) {
        shelves.push(inLocation.slice(i, i + SEARCH_RESULTS_PER_SHELF));
      }
      return [{ key: option.key, labelKey: option.labelKey, icon: option.icon, shelves }];
    });
  }, [searchResults]);

  // Name wrapping, emoji resolution and the expiry dot's colour, resolved once
  // per result rather than once per card per render — the same shape and the
  // same rules `CategoryItemsScreen` builds for its own shelves.
  const searchResultDisplay = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expirationColor = (item: InventoryItem) => {
      if (!item.expiration_date) return colors.textSecondary;
      const daysDiff = Math.ceil(
        (new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (daysDiff < 0) return colors.critical;
      if (daysDiff <= 3) return colors.warning;
      return colors.fresh;
    };

    const display = new Map<string, { displayName: string; productIcon: string; statusColor: string }>();
    for (const item of searchResults) {
      display.set(item.id, {
        displayName: wrapProductName(searchPoolTranslations.get(item.name) ?? item.name),
        productIcon: resolveProductEmoji(item.name, item.category, item.emoji),
        statusColor: expirationColor(item),
      });
    }
    return display;
  }, [
    searchResults,
    searchPoolTranslations,
    colors.textSecondary,
    colors.critical,
    colors.warning,
    colors.fresh,
  ]);

  const selectedItemIds = useMemo(
    () => new Set(selectedItems.map((item: InventoryItem) => item.id)),
    [selectedItems],
  );
  const itemIdsToDelete = useMemo(
    () => new Set(itemsToDelete.map((item: InventoryItem) => item.id)),
    [itemsToDelete],
  );

  const handleSearchResultPress = useCallback((item: InventoryItem) => {
    if (deleteMode) {
      toggleDeleteItem(item);
      return;
    }
    // Tapping a card already picked for cooking puts it back, as on the shelves.
    if (selectedItemIds.has(item.id)) {
      removeSelectedItem(item.id);
      return;
    }
    (navigation as any).navigate('ItemDetail', { itemId: item.id });
  }, [deleteMode, selectedItemIds, removeSelectedItem, toggleDeleteItem, navigation]);

  const handleSearchResultLongPress = useCallback((item: InventoryItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    toggleDeleteItem(item);
  }, [toggleDeleteItem]);

  // The utensils badge on the card. It feeds the same selection store the
  // shelves do, so Home's existing "selected items" bar picks the product up.
  const handleSearchResultUseForRecipe = useCallback((item: InventoryItem) => {
    addSelectedItem(item);
  }, [addSelectedItem]);

  // Pre-compute category statuses to avoid recalculating during render
  const categoryStatusMap = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const map: Record<string, 'fresh' | 'warning' | 'critical'> = {};
    
    for (const cat of categories) {
      const catItems = categoryItemsMap[cat.key] || [];
      if (catItems.length === 0) { map[cat.key] = 'fresh'; continue; }
      
      let hasExpired = false;
      let hasExpiring = false;
      for (const item of catItems) {
        if (!item.expiration_date) continue;
        const expDate = parseDate(item.expiration_date);
        if (!expDate) continue;
        const daysDiff = Math.ceil((expDate.getTime() - todayMs) / (1000 * 60 * 60 * 24));
        if (expDate.getTime() < todayMs) { hasExpired = true; break; }
        if (daysDiff <= 3 && daysDiff >= 0) hasExpiring = true;
      }
      map[cat.key] = hasExpired ? 'critical' : hasExpiring ? 'warning' : 'fresh';
    }
    return map;
  }, [categories, categoryItemsMap]);

  // Delete mode handlers
  const handleDeleteSelected = async () => {
    if (itemsToDelete.length === 0) return;

    // Block if any selected shared (family) product may not be deleted by the
    // current user. Same rule as everywhere else; the backend enforces it too.
    const { permission } = await ensureCanDeleteProducts(itemsToDelete as any);
    if (!permission.allowed) {
      holoAlert(
        t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
        t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
      );
      return;
    }

    const hasFamily = itemsToDelete.some((it) => isSharedProductId(it.id));
    const itemCount = itemsToDelete.length;
    const itemsText = hasFamily
      ? t('profile.family.deleteOthersConfirmMessage', 'The owner of each shared product will be notified that you deleted it.')
      : itemCount === 1 
        ? t('selectedItems.deleteConfirmSingle', 'Remove 1 item?')
        : t('selectedItems.deleteConfirmMultiple', { count: itemCount, defaultValue: `Remove ${itemCount} items?` });
    
    holoAlert(
      t('selectedItems.deleteTitle', 'Remove Items'),
      itemsText,
      [
        {
          text: t('common.cancel', 'Cancel'),
          style: 'cancel',
        },
        {
          text: t('common.delete', 'Remove'),
          style: 'destructive',
          onPress: async () => {
            // Save items for undo (own items only — a family member's product
            // cannot be restored into the current user's fridge).
            setLastDeletedItems(itemsToDelete.filter((it) => !isSharedProductId(it.id)));

            try {
              const idsToDelete = itemsToDelete.map(item => item.id);
              const res = await deleteBatch(idsToDelete);
              if (res?.error) reportActionError(res.error, t('inventory.deleteError'));
            } catch (error) {
              reportActionError(error, t('inventory.deleteError'));
            } finally {
              // Always leave delete mode so the bar can't strand the UI.
              clearDeleteSelection();
            }
          },
        },
      ]
    );
  };

  const handleUndo = async () => {
    const undoIds = lastDeletedItems.map((item) => item.id);
    for (const item of lastDeletedItems) {
      await addItem({
        name: item.name,
        category: item.category,
        location: item.location,
        quantity: item.quantity,
        unit: item.unit,
        expiration_date: item.expiration_date,
        is_open: item.is_open,
        price_per_unit: item.price_per_unit,
      }, { bypassLimit: true });
    }
    clearLastDeletedItems();
    // Clean up the recently-deleted records so the items don't appear in both places
    useRecentlyDeletedStore.getState().removeByOriginalIds(undoIds);
  };

  // Preview editing derived values
  const previewEditAvailableCategories = previewEditLocation === 'pantry' || previewEditLocation === 'longTerm'
    ? EDIT_PANTRY_CATEGORIES
    : EDIT_FRIDGE_CATEGORIES;

  const PREVIEW_EDIT_UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;

  const getPreviewEditUnitLabel = useCallback((unit: string) => {
    if (translateUnit) return translateUnit(unit);
    return t(`inventory.units.${unit}`, { defaultValue: unit });
  }, [translateUnit, t]);

  // Group inventory items for the preview product picker by category. In family
  // mode the picker offers the group's shared products too, matching what the
  // home page itself lists — a product the user can see and select there must
  // also be available as a replacement here.
  const previewGroupedPickerItems = useMemo(() => {
    const filtered = mergeFamilyAwareInventory(items, familyItems, showFamilyItems)
      .filter((invItem) => !previewItems.some((m) => m.id === invItem.id))
      .filter((invItem) => {
        if (!previewProductPickerSearch.trim()) return true;
        const query = previewProductPickerSearch.toLowerCase().trim();
        const translated = getTranslatedName(invItem.name).toLowerCase();
        const original = invItem.name.toLowerCase();
        return translated.includes(query) || original.includes(query);
      });

    const groups: Array<{
      categoryKey: string;
      categoryLabel: string;
      categoryIcon: string;
      items: typeof filtered;
    }> = [];

    for (const catCfg of ALL_CATEGORY_CONFIGS) {
      const catItems = filtered.filter((item) => (item.category || 'other') === catCfg.key);
      if (catItems.length === 0) continue;
      groups.push({
        categoryKey: catCfg.key,
        categoryLabel: t(catCfg.nameKey),
        categoryIcon: catCfg.icon,
        items: catItems,
      });
    }

    const knownKeys = new Set(ALL_CATEGORY_CONFIGS.map((c) => c.key));
    const uncategorized = filtered.filter((item) => !knownKeys.has(item.category || 'other'));
    if (uncategorized.length > 0) {
      groups.push({
        categoryKey: '_other',
        categoryLabel: t('home.categories.other', 'Other'),
        categoryIcon: '📦',
        items: uncategorized,
      });
    }

    return groups;
  }, [items, familyItems, showFamilyItems, previewItems, previewProductPickerSearch, getTranslatedName, t]);

  // Make My Recipe modal handlers
  const handleOpenMakeMyRecipeModal = useCallback(() => {
    if (selectedItems.length === 0) return;
    // The preview copy's quantity is the amount used for the recipe — it
    // always starts at 1 (never the full amount the user has in stock).
    const matched = selectedItems.map(item => ({
      id: item.id,
      ingredientName: getTranslatedName(item.name),
      inventoryItem: { ...item, quantity: Math.min(1, item.quantity) },
    }));
    setPreviewItems(matched);
    setMakeMyRecipeSelectedItems(new Set(selectedItems.map(item => item.id)));
    setShowMakeMyRecipeModal(true);

    // Ingredients with no nutrition are looked up by the server while the user
    // reviews the list, so per-serving kcal is ready by the "Log this meal?"
    // card; the server stores what it finds, labelled with its source.
    useInventoryStore.getState().enrichNutrition(matched.map((m) => m.id))
      .then((enriched) => {
        if (enriched.length === 0) return;
        setPreviewItems((prev) => withEnrichedNutrition(prev, enriched));
      })
      .catch(() => {});
  }, [selectedItems, getTranslatedName]);

  const handleHoloRecipe = useCallback(async () => {
    if (isGeneratingHoloRecipe || selectedItems.length === 0) return;

    if (!canGenerateRecipes && !holoChefGift) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'recipes.ai_generate_from_products',
        requiredPlan: 'premium',
        ...pricingReturn,
      });
      return;
    }

    setIsGeneratingHoloRecipe(true);
    try {
      const ingredientNames = selectedItems.map(i => getTranslatedName(i.name));
      const { recipe, unusedProducts } = await generateHoloRecipeFromIngredients(ingredientNames);

      // Remember which products this Holo recipe was generated from so the
      // "Another recipe" button can regenerate from the same ingredients.
      useRecipeStore.getState().setHoloRecipeIngredients(ingredientNames);
      useRecipeStore.getState().setHoloRecipeUnusedProducts(unusedProducts);
      useRecipeStore.getState().setCurrentRecipe(recipe);
      (navigation as any).navigate('RecipeDetail', { recipeId: recipe.id, source: 'holoHome' });
    } catch (error: any) {
      // Nothing in the selection is cookable. That is an answer, not a failure:
      // say it calmly and stay put. Logged quietly rather than as an error,
      // which in dev would red-box an outcome that is working as intended.
      if (error instanceof HoloRecipeNotPossibleError) {
        console.log('[HoloRecipe] No recipe possible from the selected products');
        holoAlert(
          t('holo.alerts.noRecipeFromSelectionTitle'),
          error.message || t('holo.alerts.noRecipeFromSelection')
        );
        return;
      }
      console.error('[HoloRecipe] Generation error:', error);
      holoAlert(
        t('holo.alerts.errorTitle') || 'Error',
        error.message || 'Failed to generate recipe. Please try again.'
      );
    } finally {
      setIsGeneratingHoloRecipe(false);
    }
  }, [selectedItems, isGeneratingHoloRecipe, canGenerateRecipes, holoChefGift, personality, navigation, getTranslatedName, t, pricingReturn]);

  const handleToggleMakeMyRecipeItem = useCallback((itemId: string) => {
    setMakeMyRecipeSelectedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  }, []);

  const handleSelectAllMakeMyRecipe = useCallback(() => {
    if (makeMyRecipeSelectedItems.size === previewItems.length) {
      setMakeMyRecipeSelectedItems(new Set());
    } else {
      setMakeMyRecipeSelectedItems(new Set(previewItems.map(item => item.id)));
    }
  }, [makeMyRecipeSelectedItems.size, previewItems]);

  // Toggle expanded item for editing
  const handlePreviewToggleExpand = useCallback((itemId: string) => {
    setPreviewExpandedItemId((prev) => (prev === itemId ? null : itemId));
  }, []);

  // Open product picker to replace an item
  const handlePreviewOpenProductPicker = useCallback((matchIndex: number) => {
    setPreviewEditingMatchIndex(matchIndex);
    setPreviewProductPickerMode('replace');
    setShowPreviewProductPicker(true);
  }, []);

  // Open product picker to add a new product
  const handlePreviewOpenAddProductPicker = useCallback(() => {
    setPreviewEditingMatchIndex(null);
    setPreviewProductPickerMode('add');
    setShowPreviewProductPicker(true);
  }, []);

  // Replace matched item with a different inventory item
  const handlePreviewReplaceProduct = useCallback((newInventoryItem: InventoryItem) => {
    if (previewEditingMatchIndex === null) return;

    setPreviewItems((prev) => {
      const newItems = [...prev];
      const oldItem = newItems[previewEditingMatchIndex];

      setMakeMyRecipeSelectedItems((prevSelected) => {
        const newSelected = new Set(prevSelected);
        newSelected.delete(oldItem.id);
        newSelected.add(newInventoryItem.id);
        return newSelected;
      });

      newItems[previewEditingMatchIndex] = {
        ...oldItem,
        id: newInventoryItem.id,
        inventoryItem: { ...newInventoryItem, quantity: Math.min(1, newInventoryItem.quantity) },
      };
      return newItems;
    });

    setShowPreviewProductPicker(false);
    setPreviewProductPickerSearch('');
    setPreviewEditingMatchIndex(null);
  }, [previewEditingMatchIndex]);

  // Add a new product from inventory to the preview
  const handlePreviewAddProduct = useCallback((newInventoryItem: InventoryItem) => {
    setPreviewItems((prev) => [
      ...prev,
      {
        id: newInventoryItem.id,
        ingredientName: getTranslatedName(newInventoryItem.name),
        inventoryItem: { ...newInventoryItem, quantity: Math.min(1, newInventoryItem.quantity) },
      },
    ]);
    setMakeMyRecipeSelectedItems((prevSelected) => {
      const newSelected = new Set(prevSelected);
      newSelected.add(newInventoryItem.id);
      return newSelected;
    });
    setShowPreviewProductPicker(false);
    setPreviewProductPickerSearch('');
  }, [getTranslatedName]);

  // Open inline editor for a preview item
  const handlePreviewOpenInlineEditor = useCallback((matched: typeof previewItems[0]) => {
    const item = matched.inventoryItem;
    setPreviewEditingItemId(matched.id);
    setPreviewEditName(getTranslatedName(item.name));
    setPreviewEditEmoji(item.emoji || null);
    setPreviewEditQuantity(String(item.quantity));
    setPreviewEditUnit(item.unit || 'pcs');
    setPreviewEditLocation(item.location || 'fridge');
    setPreviewEditCategory(item.category || '');
    setShowPreviewInlineEditor(true);
  }, [getTranslatedName]);

  // Save inline edit locally (preview state only)
  const handlePreviewSaveInlineEdit = useCallback(() => {
    if (!previewEditingItemId) return;
    setPreviewItems((prev) =>
      prev.map((m) => {
        if (m.id !== previewEditingItemId) return m;
        return {
          ...m,
          inventoryItem: {
            ...m.inventoryItem,
            name: previewEditName,
            emoji: previewEditEmoji,
            quantity: normalizeQuantityInput(previewEditQuantity) ?? 1,
            unit: previewEditUnit,
            location: previewEditLocation as InventoryItem['location'],
            category: previewEditCategory,
          },
        };
      })
    );
    setShowPreviewInlineEditor(false);
    setPreviewEditingItemId(null);
  }, [previewEditingItemId, previewEditName, previewEditEmoji, previewEditQuantity, previewEditUnit, previewEditLocation, previewEditCategory]);

  // Quick edit: open popup for a specific field by tapping a tag
  const handlePreviewQuickEdit = useCallback((idx: number, field: 'quantity' | 'category' | 'location' | 'emoji') => {
    const item = previewItems[idx]?.inventoryItem;
    if (!item) return;
    setPreviewQuickEditIdx(idx);
    setPreviewQuickEditField(field);
    setPreviewEditQuantity(String(item.quantity));
    setPreviewEditUnit(item.unit || 'pcs');
    setPreviewEditCategory(item.category || '');
    setPreviewEditLocation(item.location || 'fridge');
    setPreviewEditEmoji(item.emoji || null);
    setPreviewEditName(getTranslatedName(item.name));
  }, [previewItems, getTranslatedName]);

  // Apply a quick edit change to a single field (preview-local only)
  const applyPreviewQuickEdit = useCallback((field: string, value: any) => {
    if (previewQuickEditIdx === null) return;
    setPreviewItems((prev) =>
      prev.map((m, i) => {
        if (i !== previewQuickEditIdx) return m;
        return {
          ...m,
          inventoryItem: { ...m.inventoryItem, [field]: value },
        };
      })
    );
  }, [previewQuickEditIdx]);

  const closePreviewQuickEdit = useCallback(() => {
    setPreviewQuickEditField(null);
    setPreviewQuickEditIdx(null);
  }, []);

  const executeMakeMyRecipeDeduction = useCallback(async (
    // How many portions of the cooked dish were eaten; null when the user chose
    // not to log the meal at all.
    portionsEaten: number | null = null,
    // What the confirmation card's fields said, when the user corrected them.
    // Applies to this log entry only; the fridge and the product rules are
    // deducted and read exactly as before.
    loggedPortion: PortionNutrition | null = null,
  ) => {
    setIsMarkingAsUsed(true);
    setShowMakeMyRecipeLoading(true);
    try {
      const { deleteItem, consumeQuantity } = useInventoryStore.getState();
      const selectedForDeduction = previewItems.filter(item => makeMyRecipeSelectedItems.has(item.id));

      // Deducting can fully remove a product, so it goes through the same
      // shared delete rule. Products the user may not remove are left alone.
      const { denied } = await ensureCanDeleteProducts(
        selectedForDeduction.map((m) => ({
          id: m.id,
          user_id: (m.inventoryItem as any)?.user_id,
          family_group_id: (m.inventoryItem as any)?.family_group_id,
        })),
      );
      const deniedIds = new Set(denied.map((d) => d.id));
      const itemsToProcess = selectedForDeduction.filter(item => !deniedIds.has(item.id));

      // Total nutrition of the used ingredients (per-100g values); ingredients
      // without nutrition data are skipped and flag the log as an estimate.
      const nutritionTotals = computeUsedItemsNutrition(
        itemsToProcess.map((matched) => ({
          quantity: matched.inventoryItem.quantity,
          unit: matched.inventoryItem.unit,
          name: matched.inventoryItem.name,
          calories_per_100g: matched.inventoryItem.calories_per_100g,
          protein_per_100g: matched.inventoryItem.protein_per_100g,
          fat_per_100g: matched.inventoryItem.fat_per_100g,
          carbs_per_100g: matched.inventoryItem.carbs_per_100g,
        })),
      );

      for (const matched of itemsToProcess) {
        const realItem = items.find((inv) => inv.id === matched.id);
        // The row's amount is editable and can be in a different unit than the
        // product is stored in — 1 g of something the fridge holds as 1 pcs.
        // Comparing the two raw numbers read that as "all of it" and removed the
        // whole product, so the amount is brought into the product's own unit.
        const usedQuantity = realItem
          ? amountInItemUnit(matched.inventoryItem.quantity, matched.inventoryItem.unit, realItem)
            ?? matched.inventoryItem.quantity
          : matched.inventoryItem.quantity;

        if (realItem && usedQuantity < realItem.quantity) {
          // Only the opened/touched unit's remainder goes to "Just Used". The
          // unit/package size is resolved from the item (stored unit_size ->
          // defaults table -> bulk fallback).
          await consumeQuantity(matched.id, usedQuantity, undefined, { usedForRecipe: true });
        } else {
          // A family member's product left the fridge because it was cooked
          // with, so that is what the owner is told, not "deleted".
          await deleteItem(matched.id, { usedForRecipe: true });
        }
      }

      // The logged meal entry for this flow is the `recipe_cooked` event; it
      // stores how many portions were eaten plus the nutrition of exactly that
      // much dish — one PORTION_GRAMS plate of the ingredients, times the
      // portions. Skipped when the user chose not to log the meal.
      if (portionsEaten != null) {
        try {
          const onePortion = usedItemsPortionNutrition(nutritionTotals);
          const portion = loggedPortion ?? (onePortion
            ? scalePortion(onePortion, portionsEaten)
            : null);
          trackRecipeCooked({
            recipeId: 'make-my-recipe',
            recipeName: t('selectedItems.makeMyRecipe', 'Make My Recipe'),
            servings: portionsEaten,
            totalKcal: portion ? portion.kcal : undefined,
            macrosLogged: portion
              ? { protein: portion.protein, fat: portion.fat, carbs: portion.carbs }
              : undefined,
            isEstimate: nutritionTotals.skippedAny || !nutritionTotals.hasAny,
            fromFridge: true,
          });
        } catch {}
      }

      if (user?.id) {
        await fetchItems(user.id);
      }
      
      await new Promise(resolve => setTimeout(resolve, 2000));

      const { clearSelection } = useSelectedItemsStore.getState();
      clearSelection();
      setShowMakeMyRecipeLoading(false);
      setMakeMyRecipeSelectedItems(new Set());
      setPreviewItems([]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      setTimeout(() => {
        setShowMakeMyRecipeModal(false);
      }, 100);

      // Tell the user which shared products were left untouched.
      if (deniedIds.size > 0) {
        holoAlert(
          t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
          t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
        );
      }
    } catch (error) {
      holoAlert(
        t('common.error', 'Error'),
        t('inventory.markAsUsedError', 'Failed to mark items as used. Please try again.'),
        [{ text: t('common.ok', 'OK') }]
      );
    } finally {
      // Both flags gate a blocking overlay, so clear them on every path.
      setShowMakeMyRecipeLoading(false);
      setIsMarkingAsUsed(false);
    }
  }, [makeMyRecipeSelectedItems, previewItems, items, t, user, fetchItems, ensureCanDeleteProducts]);

  const handleConfirmMakeMyRecipe = useCallback(() => {
    if (makeMyRecipeSelectedItems.size === 0) return;

    // Step 1 of the logging flow: ask for servings right away. A root-level
    // holoAlert cannot present above this full-screen modal on iOS (it only
    // became visible after the modal closed), so the in-tree servings modal
    // opens directly instead.
    setShowMakeMyRecipeServings(true);
  }, [makeMyRecipeSelectedItems]);

  // Nutrition shown on the confirmation card — same calculation the log step
  // uses: one PORTION_GRAMS plate of the ingredients, times the portions eaten.
  // Null when no selected ingredient has per-100g data: the kcal lines are
  // hidden rather than showing a zero.
  const makeMyRecipePortion = useMemo(() => {
    if (makeMyRecipeServingsValue == null) return null;
    const itemsToProcess = previewItems.filter(item => makeMyRecipeSelectedItems.has(item.id));
    const totals = computeUsedItemsNutrition(
      itemsToProcess.map((matched) => ({
        quantity: matched.inventoryItem.quantity,
        unit: matched.inventoryItem.unit,
        name: matched.inventoryItem.name,
        calories_per_100g: matched.inventoryItem.calories_per_100g,
        protein_per_100g: matched.inventoryItem.protein_per_100g,
        fat_per_100g: matched.inventoryItem.fat_per_100g,
        carbs_per_100g: matched.inventoryItem.carbs_per_100g,
      })),
    );
    const onePortion = usedItemsPortionNutrition(totals);
    return onePortion ? scalePortion(onePortion, makeMyRecipeServingsValue) : null;
  }, [makeMyRecipeServingsValue, previewItems, makeMyRecipeSelectedItems]);

  const userName = useMemo(() => user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Friend', [user]);

  // Get expiring items with details (memoized - expensive computation).
  // Expired and expiring-soon are separate categories everywhere: the modal used
  // to pour both into one <=7-day list, so items that had been off for 18 days
  // showed up under an "Expiring Soon" heading and the list disagreed with the
  // badge beside it.
  const { expiredItemsList, expiringItemsList, expiringSoon, expiredCount } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();

    const dated = displayedItems
      .filter((item) => {
        if (item.category === 'just_used') return false;
        if (!item.expiration_date) return false;
        return parseDate(item.expiration_date) !== null;
      })
      .map((item) => {
        const expDate = parseDate(item.expiration_date!)!;
        const daysDiff = Math.ceil((expDate.getTime() - todayMs) / (1000 * 60 * 60 * 24));
        return { ...item, daysUntilExpiry: daysDiff };
      });

    // Oldest overdue first, then soonest-expiring first.
    const expired = dated
      .filter((item) => item.daysUntilExpiry < 0)
      .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
    const expiring = dated
      .filter((item) => item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= EXPIRING_SOON_DAYS)
      .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

    return {
      expiredItemsList: expired,
      expiringItemsList: expiring,
      expiringSoon: expiring.length,
      expiredCount: expired.length,
    };
  }, [displayedItems]);

  const expirySheetItems = useMemo(
    () => [...expiringItemsList, ...expiredItemsList],
    [expiringItemsList, expiredItemsList],
  );
  const expiryItemIds = useMemo(
    () => expirySheetItems.map((item) => item.id).filter(Boolean) as string[],
    [expirySheetItems],
  );
  const selectedExpiryItems = useMemo(
    () => expirySheetItems.filter((item) => selectedExpiryIds.has(item.id)),
    [expirySheetItems, selectedExpiryIds],
  );
  const allExpirySelected = expiryItemIds.length > 0 && selectedExpiryIds.size === expiryItemIds.length;

  useEffect(() => {
    if (!showExpiringModal) {
      setSelectedExpiryIds(new Set());
    }
  }, [showExpiringModal]);

  useEffect(() => {
    if (!showExpiringModal) return;
    setSelectedExpiryIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(expiryItemIds);
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [expiryItemIds, showExpiringModal]);

  // Holo's bubbles on the fridge page (10 Oct), the Shopping List pattern:
  // the header Holo carries a red dot while a suggestion is unseen, tapping it
  // fans the bubbles out, one flies out by itself at most once a day, and
  // "Ask Holo" opens the main chat. Built from the counts above; no server.
  const isFocused = useIsFocused();
  const { onScroll: fabHideOnScroll, controller: fabHide } = useHideOnScroll(isFocused);
  const onPageScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollProps.onScroll(event);
      fabHideOnScroll(event);
    },
    [scrollProps, fabHideOnScroll],
  );
  const [bubblesOpen, setBubblesOpen] = useState(false);
  const [bubbleAnchor, setBubbleAnchor] = useState<LayoutRectangle | null>(null);
  const [dailyBubbleId, setDailyBubbleId] = useState<string | null>(null);
  // The guide card and the daily bubble sit in the same spot: one at a time, the later one waits.
  const [guideCardReady, setGuideCardReady] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const { state: bubbleState, loaded: bubbleStateLoaded, update: updateBubbleState } = useHoloBubbleState(user?.id ?? null, 'inventory');
  const allBubbles = useMemo(
    () => (isInventoryPage ? buildFridgeBubbles({ expiringCount: expiringSoon, expiredCount, totalItems: allItems.length }, new Date()) : []),
    [isInventoryPage, expiringSoon, expiredCount, allItems.length],
  );
  // The guide card on the fridge page counts the selected tab, like the header.
  const guideHints = useMemo(() => (isInventoryPage ? { location: storageType } : undefined), [isInventoryPage, storageType]);
  const allBubblesKey = allBubbles.map((b) => b.id).join('|');
  const shownBubbles = useMemo(() => tappedFridgeBubbles(allBubbles), [allBubbles]);
  const holoHasNew = isInventoryPage && bubbleStateLoaded && hasUnseenFridgeBubbles(shownBubbles, bubbleState, Date.now());

  const toBubbleView = useCallback(
    (b: FridgeBubble): FridgeBubbleView => {
      switch (b.kind) {
        case 'pastDate':
          return { id: b.id, kind: b.kind, icon: 'alert-circle-outline', tone: 'warning', label: t('inventory.bubbles.label.pastDate'), text: t('inventory.bubbles.pastDate', { count: b.count }), actionLabel: t('inventory.bubbles.review') };
        case 'expiring':
          return { id: b.id, kind: b.kind, icon: 'time-outline', tone: 'warning', label: t('inventory.bubbles.label.expiring'), text: t('inventory.bubbles.expiring', { count: b.count, days: EXPIRING_SOON_DAYS }), actionLabel: t('inventory.bubbles.review') };
        case 'cook':
          return { id: b.id, kind: b.kind, icon: 'restaurant-outline', tone: 'teal', label: t('inventory.bubbles.label.suggested'), text: t('inventory.bubbles.cook'), actionLabel: null };
        case 'fill':
          return { id: b.id, kind: b.kind, icon: 'add-outline', tone: 'teal', label: t('inventory.bubbles.label.suggested'), text: t('inventory.bubbles.fill'), actionLabel: null };
      }
    },
    [t],
  );
  const onBubbleAction = useCallback(
    (b: FridgeBubbleView) => {
      updateBubbleState((s) => markBubblesSeen(s, [b.id], Date.now()));
      switch (b.kind) {
        case 'pastDate':
        case 'expiring':
          // The bubbles are a Modal too; iOS will not present a second one while
          // the first is still fading out, so wait for that when they were open.
          setTimeout(() => setShowExpiringModal(true), bubblesOpen ? 350 : 0);
          trackExpiryCheck();
          break;
        case 'cook':
          (navigation as any).popTo('Main', { screen: 'Recipes', params: { useExpiringItems: true } });
          break;
        case 'fill':
          navigation.navigate('AddItem' as never);
          break;
      }
    },
    [updateBubbleState, navigation, bubblesOpen],
  );
  // Addressed through Main: as a root-stack route above the tabs a bare 'Holo'
  // is not a screen any navigator here knows (same form as guide/navigate.ts).
  const askHolo = useCallback(() => (navigation as any).popTo('Main', { screen: 'Holo' }), [navigation]);
  const onHeaderHoloPress = useCallback(
    (anchor: LayoutRectangle) => {
      setBubbleAnchor(anchor);
      setDailyBubbleId(null);
      setBubblesOpen(true);
      updateBubbleState((s) => markBubblesSeen(s, shownBubbles.map((b) => b.id), Date.now()));
    },
    [updateBubbleState, shownBubbles],
  );

  // The daily bubble: at most once a day, only when a suggestion exists, never opens the chat.
  useEffect(() => {
    if (!isInventoryPage || !isFocused || !bubbleStateLoaded || bubblesOpen || dailyBubbleId || guideCardReady) return;
    const pick = pickDailyFridgeBubble(allBubbles, bubbleState, new Date());
    if (!pick) return;
    const timer = setTimeout(() => {
      setDailyBubbleId(pick.id);
      updateBubbleState((s) => markBubblesSeen(markAutoShown(s, new Date()), [pick.id], Date.now()));
    }, 900);
    return () => clearTimeout(timer);
    // allBubblesKey stands in for allBubbles, which is a new array when the counts change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInventoryPage, isFocused, bubbleStateLoaded, bubblesOpen, dailyBubbleId, guideCardReady, allBubblesKey, bubbleState.lastAutoDay, bubbleState.dismissed]);
  useEffect(() => {
    if (!dailyBubbleId || !isFocused) return;
    const timer = setTimeout(() => setDailyBubbleId(null), 8000);
    return () => clearTimeout(timer);
  }, [dailyBubbleId, isFocused]);
  const dailyBubble = dailyBubbleId ? allBubbles.find((b) => b.id === dailyBubbleId) ?? null : null;
  const dailyMore = dailyBubble ? shownBubbles.filter((b) => b.id !== dailyBubble.id).length : 0;

  const formatExpiryDaysText = useCallback((days: number) => {
    if (days < 0) {
      const daysAgo = Math.abs(days);
      if (daysAgo === 1) return t('home.expiredYesterday', 'Expired yesterday');
      return t('home.expiredDaysAgo', { count: daysAgo });
    }
    if (days === 0) return t('home.expiresToday', 'Expires today!');
    if (days === 1) return t('home.expiresTomorrow', 'Expires tomorrow');
    return t('home.daysLeft', { count: days });
  }, [t]);

  // The two sections flattened into one virtualized list. Built here rather
  // than in render so each row descriptor keeps a stable identity and the
  // memoized rows can actually skip work.
  const expiryListRows = useMemo<ExpiryListRow[]>(() => {
    const toRow = (item: any): ExpiryListRow => {
      const familyName = item.family_member_name
        ? ` (${item.family_member_name === 'Family Member' ? t('home.familyMember', 'Family Member') : item.family_member_name})`
        : '';
      return {
        kind: 'item',
        key: item.id || `${item.name}-${item.daysUntilExpiry}`,
        item,
        name: `${getTranslatedName(item.name)}${familyName}`,
        quantityLabel: item.quantity && item.unit ? formatWithUnit(item.quantity, item.unit) : null,
        daysLabel: formatExpiryDaysText(item.daysUntilExpiry),
        daysUntilExpiry: item.daysUntilExpiry,
      };
    };

    const rows: ExpiryListRow[] = [];
    if (expiringItemsList.length > 0) {
      rows.push({
        kind: 'header',
        key: 'header-expiring',
        title: `${t('home.expiringSoon', 'Expiring Soon')} (${expiringItemsList.length})`,
      });
      rows.push(...expiringItemsList.map(toRow));
    }
    if (expiredItemsList.length > 0) {
      rows.push({
        kind: 'header',
        key: 'header-expired',
        title: `${t('home.hero.pastDate', 'Past date')} (${expiredItemsList.length})`,
      });
      rows.push(...expiredItemsList.map(toRow));
    }
    return rows;
  }, [expiringItemsList, expiredItemsList, t, getTranslatedName, formatWithUnit, formatExpiryDaysText]);

  const handleExpiryRowPress = useCallback((item: any) => {
    setShowExpiringModal(false);
    (navigation as any).navigate('ItemDetail', { itemId: item.id });
  }, [navigation]);

  const handleExpiryRowDelete = useCallback(async (item: any) => {
    // Shared products may only be deleted with permission. Own products are
    // always deletable — the shared rule guarantees it.
    const { permission } = await ensureCanDeleteProducts([item]);
    if (!permission.allowed) {
      holoAlert(
        t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
        t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
      );
      return;
    }
    holoAlert(
      t('home.deleteItem', 'Delete Item'),
      isSharedProductId(item.id)
        ? t('profile.family.deleteOthersConfirmMessage', 'The owner of each shared product will be notified that you deleted it.')
        : t('home.deleteItemConfirm', 'Are you sure you want to delete "{{name}}"?', { name: getTranslatedName(item.name) }),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.delete', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteItem(item.id);
            } catch (error) {
              // Never fail silently: the row stays on screen, so the user
              // must be told the delete didn't take effect.
              const message = (error as Error)?.message === 'FAMILY_DELETE_FORBIDDEN'
                ? t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this.")
                : t('inventory.deleteError');
              reportActionError(error, message);
            }
          },
        },
      ]
    );
  }, [ensureCanDeleteProducts, deleteItem, t, getTranslatedName]);

  const handleToggleExpirySelect = useCallback((item: any) => {
    if (!item?.id) return;
    setSelectedExpiryIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  }, []);

  const handleToggleSelectAllExpiry = useCallback(() => {
    setSelectedExpiryIds((prev) => (
      expiryItemIds.length > 0 && prev.size === expiryItemIds.length
        ? new Set()
        : new Set(expiryItemIds)
    ));
  }, [expiryItemIds]);

  const handleDeleteExpiryItems = useCallback(async (items: any[]) => {
    if (items.length === 0) return;
    const { permission } = await ensureCanDeleteProducts(items);
    if (!permission.allowed) {
      holoAlert(
        t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
        t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
      );
      return;
    }
    const hasFamily = items.some((it) => isSharedProductId(it.id));
    const itemCount = items.length;
    holoAlert(
      t('selection.deleteTitle', 'Delete {{count}} items?', { count: itemCount }),
      hasFamily
        ? t('profile.family.deleteOthersConfirmMessage', 'The owner of each shared product will be notified that you deleted it.')
        : t('selection.deleteMessage', 'This will remove {{count}} items from your inventory.', { count: itemCount }),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.delete', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await deleteBatch(items.map((item) => item.id));
              if (res?.error) reportActionError(res.error, t('inventory.deleteError'));
            } catch (error) {
              reportActionError(error, t('inventory.deleteError'));
            }
          },
        },
      ],
    );
  }, [ensureCanDeleteProducts, deleteBatch, t]);

  const handleDeleteAllExpiry = useCallback(() => {
    handleDeleteExpiryItems(selectedExpiryItems.length > 0 ? selectedExpiryItems : expirySheetItems);
  }, [handleDeleteExpiryItems, selectedExpiryItems, expirySheetItems]);

  const handleGetExpiryRecipes = useCallback(async () => {
    const itemsForRecipes = selectedExpiryItems.length > 0 ? selectedExpiryItems : expirySheetItems;
    const rawNames = itemsForRecipes.map((item: any) => item.name);
    if (rawNames.length === 0) return;

    setShowExpiringModal(false);
    setIsMakeRecipeLoading(true);

    try {
      const lang = useLanguageStore.getState().language;
      const token = useAuthStore.getState().session?.access_token;
      // The recipe library, ranked by how many of the search
      // terms a recipe matches. This list is "what is about to
      // go off", not a set of products the user hand-picked, so
      // a recipe that uses one of them is a useful answer and
      // the endpoint that demands all of them is not the right
      // one to ask.
      const result = await searchRecipeLibrary(
        {
          ingredients: enrichForRecipeSearch(rawNames),
          limit: 30,
          lang,
          tier: 'all',
        },
        token
      );

      // Relevance ranks by matched search terms, and one product
      // contributes several of those, so re-rank by the products
      // themselves: the recipe that uses the most of what is
      // expiring is the one that saves the most food.
      let best: Recipe | null = null;
      let bestUsed = 0;
      for (const candidate of result.recipes) {
        const recipe = normalizeRecipe(candidate);
        const used = rawNames.length - missingSelectedProducts(recipe, rawNames).length;
        if (used > bestUsed) {
          best = recipe;
          bestUsed = used;
        }
      }

      // The search is widened on purpose — enrichForRecipeSearch
      // turns "lemon zest" into "lemon zest, lemon" — and the
      // backend ranks on those wider terms. A recipe can be a
      // good answer without naming the expiring product
      // literally, and such a recipe scores zero above, so with
      // one expiring product that no recipe lists verbatim every
      // candidate ties at zero. Keeping the backend's own top
      // match holds on to that answer rather than reporting that
      // none of the recipes it just returned exist.
      if (!best && result.recipes.length > 0) {
        best = normalizeRecipe(result.recipes[0]);
      }

      if (best) {
        useRecipeStore.getState().setCurrentRecipe(best);
        (navigation as any).navigate('RecipeDetail', { recipeId: best.id });
      } else {
        holoAlert(
          t('recipesErrors.noRecipesTitle', 'No Recipes Found'),
          t('recipesErrors.noRecipesForIngredients', 'Could not find recipes with these ingredients. Try adding more products.'),
          [{ text: t('common.done', 'OK') }]
        );
      }
    } catch (error: any) {
      console.error('[GET RECIPES BUTTON] Failed to find recipe:', error);
      holoAlert(
        t('recipesErrors.searchFailedTitle', 'Recipe Search Failed'),
        error?.message || t('recipesErrors.searchFailed', 'Could not search for recipes. Please try again.'),
        [{ text: t('common.done', 'OK') }]
      );
    } finally {
      setIsMakeRecipeLoading(false);
    }
  }, [selectedExpiryItems, expirySheetItems, navigation, t]);

  const expiryListKeyExtractor = useCallback((row: ExpiryListRow) => row.key, []);

  const renderExpiryListRow = useCallback(({ item: row, index }: { item: ExpiryListRow; index: number }) => {
    if (row.kind === 'header') {
      return (
        <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>
          {row.title}
        </Text>
      );
    }
    return (
      <ExpiryRow
        row={row}
        index={index}
        isLight={isLight}
        textColor={colors.text}
        secondaryTextColor={colors.textSecondary}
        accentColor={colors.deepTurquoise}
        selected={selectedExpiryIds.has(row.item.id)}
        onToggleSelect={handleToggleExpirySelect}
        onPress={handleExpiryRowPress}
        onDelete={handleExpiryRowDelete}
      />
    );
  }, [colors, isLight, selectedExpiryIds, handleToggleExpirySelect, handleExpiryRowPress, handleExpiryRowDelete]);

  const handleSaveScanToInventory = async () => {
    if (!scannedItems.length) return;
    try {
      setIsSavingScan(true);
      const added: JustAddedItem[] = [];
      for (const item of scannedItems) {
        const { num, unit } = parseQuantity(item.quantity || '');
        // The scan's own figures are a model guess (zeros when it had none), so
        // nutrition is left empty and the store's lookup fills it by the shared
        // rules: databases first, the model only for Premium within its limits.
        const result = await addItem({
          name: item.name || t('home.scannedItem'),
          category: mapCategoryFromName(item.name || ''),
          location: preferredLocation,
          quantity: num,
          unit: unit === 'piece' ? 'pieces' : (unit as any),
          is_open: false,
          expiration_date: null,
          price_per_unit: parsePrice(item.estimated_price),
          calories_per_100g: null,
          protein_per_100g: null,
          fat_per_100g: null,
          carbs_per_100g: null,
          nutrition_source: null,
        }, { locationSource: 'auto' });
        if (result?.justAdded) added.push(result.justAdded);
      }
      clearScan();
      useJustAddedStore.getState().confirm(added);
    } catch (error: any) {
      if (isInventoryLimitError(error)) {
        setIsSavingScan(false);
        handleInventoryLimit(error);
        return;
      }
      holoAlert(
        t('home.saveError', 'Error'),
        error?.message || t('home.saveErrorMessage', 'Failed to save scanned items.')
      );
    } finally {
      setIsSavingScan(false);
    }
  };

  return (
    <AnimatedTabScreen>
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
      {/* Lets the guided tour auto-scroll off-screen targets into view. */}
      <TourScrollHost pageId={isInventoryPage ? 'inventory' : 'home'} scrollRef={scrollViewRef} />
      <ScrollView
        ref={(node) => {
          (scrollViewRef as any).current = node;
          (scrollRef as any).current = node;
        }}
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        bounces={true}
        // Without this the first tap on a search result while the keyboard is up
        // only dismisses the keyboard, so the row looks unresponsive.
        keyboardShouldPersistTaps="handled"
        {...scrollProps}
        onScroll={onPageScroll}
      >
        <View style={styles.header} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
          <View style={styles.headerLeft}>
            {isInventoryPage ? (
              // S15: as its own page the fridge gets a back button and a title
              // in place of the greeting; everything below is unchanged.
              <>
                <TouchableOpacity
                  onPress={() => (navigation as any).goBack()}
                  style={styles.inventoryBack}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.back')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  testID="inventory-back"
                >
                  <Ionicons name="chevron-back" size={28} color={colors.text} />
                </TouchableOpacity>
                <View style={styles.greetingWrapper}>
                  <Text style={[styles.greetingName, { color: colors.text }]}>{t('inventory.title')}</Text>
                </View>
              </>
            ) : (
              <>
                <Logo size="medium" style={styles.logo} />
                <View style={styles.greetingWrapper}>
                  <View style={styles.greetingTextContainer}>
                    <Text style={[styles.greeting, { color: colors.text }]}>
                      {(timeOfDay === 'night'
                        ? t('home.greeting_night', { name: '' })
                        : t('home.greeting', { timeOfDay: t(`home.${timeOfDay}`), name: '' })
                      ).replace(' 🌿', '')}
                    </Text>
                    <Text style={[styles.greetingName, { color: colors.text }]}>
                      {userName} 🌿
                    </Text>
                  </View>
                </View>
              </>
            )}
          </View>
          {isInventoryPage ? (
            // 10 Oct: the bare Holo with a red dot, as on the Shopping List.
            // Tapping fans out the suggestion bubbles; "Ask Holo" opens the chat.
            <HoloTrigger size={46} hasNew={holoHasNew} onPress={onHeaderHoloPress} accessibilityLabel={t('inventory.bubbles.trigger_a11y')} imageSource={HOLO_FRIDGE} testID="inventory-holo" tourAnchorId="inventory.holoButton" />
          ) : (
            <TouchableOpacity
              onPress={askHolo}
              style={[styles.holoButton, { borderColor: colors.deepTurquoise }]}
              activeOpacity={0.7}
            >
              <HoloHologram
                size={46}
                intensity={0.9}
                interactive={false}
                animationState="idle"
                imageSource={HOLO_FRIDGE}
              />
            </TouchableOpacity>
          )}
        </View>

        {isInventoryPage && dailyBubble && !bubblesOpen ? (
          <FridgeDailyBubble
            bubble={toBubbleView(dailyBubble)}
            moreLabel={dailyMore > 0 ? t('inventory.bubbles.more', { count: dailyMore }) : null}
            dismissA11y={t('inventory.bubbles.dismiss')}
            onAction={(b) => {
              setDailyBubbleId(null);
              onBubbleAction(b);
            }}
            onDismiss={() => {
              const id = dailyBubble.id;
              setDailyBubbleId(null);
              updateBubbleState((s) => markDismissed(s, id, Date.now()));
            }}
            style={[styles.dailyBubble, { top: spacing.md + headerHeight + DAILY_BUBBLE_GAP }]}
          />
        ) : null}

          {/* Holo upgrade S5: widget grid, behind `home_widget_grid` until the
              Home mockup is approved (Q18). Off by default: nothing renders. */}
          {!isInventoryPage && isFeatureEnabled('home_widget_grid') ? <WidgetHost /> : null}
          {isFeatureEnabled('holo_guide') ? (
            <GuideCard
              page={isInventoryPage ? 'inventory' : 'home'}
              hints={guideHints}
              deferred={isInventoryPage && dailyBubble != null}
              onReadyChange={isInventoryPage ? setGuideCardReady : undefined}
            />
          ) : null}

          <Card style={styles.heroCard} padding={spacing.lg}>
            <TourAnchor id="home.hero" />
            <View style={styles.heroHeader}>
              <View style={styles.heroHeading}>
                {storageType === 'longTerm' ? (
                  <Text style={[styles.heroTitle, { color: colors.text }]} numberOfLines={2}>
                    {t(`home.hero.inTab.${storageType}`, { count: displayedItems.length })}
                  </Text>
                ) : (
                  <FitText style={[styles.heroTitle, { color: colors.text }]} numberOfLines={1}>
                    {t(`home.hero.inTab.${storageType}`, { count: displayedItems.length })}
                  </FitText>
                )}
                <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                  {storageType === 'fridge'
                    ? t('home.hero.fridgeOverview')
                    : t(`home.hero.inStorageBy.${storageType}`)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                {myGroups.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      toggleFamilyItems();
                      // Refresh family inventory when turning on
                      if (!showFamilyItems) {
                        fetchFamilyInventory();
                      }
                    }}
                    activeOpacity={0.7}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingHorizontal: spacing.sm,
                      paddingVertical: 4,
                      borderRadius: 20,
                      backgroundColor: showFamilyItems
                        ? (isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)')
                        : (isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)'),
                      borderWidth: 1,
                      borderColor: showFamilyItems
                        ? (isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.4)')
                        : 'transparent',
                    }}
                  >
                    <Ionicons
                      name={showFamilyItems ? 'people' : 'people-outline'}
                      size={14}
                      color={showFamilyItems ? colors.deepTurquoise : colors.textSecondary}
                    />
                    <Text style={{
                      marginLeft: 4,
                      fontSize: 11,
                      fontWeight: '600',
                      color: showFamilyItems ? colors.deepTurquoise : colors.textSecondary,
                    }}>
                      {t('home.familyItems')}
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity 
                  onPress={() => { setShowExpiringModal(true); trackExpiryCheck(); }}
                  activeOpacity={0.7}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: spacing.sm,
                    paddingVertical: 4,
                    borderRadius: 20,
                    backgroundColor: isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)',
                    borderWidth: 1,
                    borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.4)',
                  }}
                >
                  <Ionicons
                    name="timer-outline"
                    size={14}
                    color={colors.deepTurquoise}
                  />
                  <Text style={{
                    marginLeft: 4,
                    fontSize: 11,
                    fontWeight: '600',
                    color: colors.deepTurquoise,
                  }}>
                    {t('home.hero.expiringPill', { count: expiringSoon })}
                  </Text>
                  {isInventoryPage && <TourAnchor id="inventory.expiringPill" />}
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.heroStats}>
              <TouchableOpacity
                style={styles.heroStatItem}
                activeOpacity={0.7}
                onPress={() => { setShowExpiringModal(true); trackExpiryCheck(); }}
              >
                <Text style={[styles.heroStatNumber, { color: colors.text }]}>{expiringSoon}</Text>
                <Text style={[styles.heroStatLabel, { color: colors.textSecondary }]}>
                  {t('home.hero.expiringSoon')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.heroStatItem}
                activeOpacity={0.7}
                onPress={() => { setShowExpiringModal(true); trackExpiryCheck(); }}
              >
                <Text style={[styles.heroStatNumber, { color: colors.text }]}>{expiredCount}</Text>
                <Text style={[styles.heroStatLabel, { color: colors.textSecondary }]}>
                  {t('home.hero.pastDate')}
                </Text>
              </TouchableOpacity>
              <View style={styles.heroStatItem}>
                <Text style={[styles.heroStatNumber, { color: colors.text }]}>{allItems.length}</Text>
                <Text style={[styles.heroStatLabel, { color: colors.textSecondary }]}>
                  {t('home.hero.allStorage')}
                </Text>
              </View>
            </View>
          </Card>

          {/* Renders nothing unless the fridge is empty. */}
          {isInventoryPage ? null : <QuickFridgeCard />}

          {/* Renders nothing unless the Academy is open for this account. */}
          {isInventoryPage ? null : <AcademyHomeCard />}

          {/* Renders nothing unless a trainer has offered a plan or the client is linked. */}
          <TrainerHomePill />
          <TrainerPlanCard />

          <View style={styles.segmentedControl}>
            {STORAGE_SEGMENTS.map((segment) => {
              const active = storageType === segment.key;
              const justAddedCount = getLocationBadge(justAddedStoreState, segment.key);
              return (
                <TouchableOpacity
                  key={segment.key}
                  onPress={() => setStorageType(segment.key)}
                  style={[
                    styles.segmentButton,
                    active && { backgroundColor: colors.deepTurquoise },
                  ]}
                >
                  <FitText
                    numberOfLines={2}
                    ellipsizeMode="tail"
                    style={[
                      styles.segmentLabel,
                      { color: active ? colors.whiteGlacier : colors.text },
                    ]}
                  >
                    {t(segment.labelKey)}
                  </FitText>
                  {justAddedCount > 0 && (
                    <View style={[styles.justAddedSegmentBadge, { backgroundColor: colors.fresh }]}>
                      <Text style={styles.justAddedSegmentBadgeText}>
                        +{justAddedCount}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
            {isInventoryPage && <TourAnchor id="inventory.storageTabs" />}
          </View>

          {/* Family Items Toggle moved to hero card header */}

          {/* Add Item button, with search sharing its row. 10 Oct: on the fridge
              page both moved into the "+" quick actions; only the field the
              "Search fridge" action opens remains here. */}
          <View
            style={isInventoryPage && !isSearchOpen ? null : styles.addItemContainer}
            onLayout={(e) => { addItemContainerY.current = e.nativeEvent.layout.y; }}
          >
            <TourAnchor id="home.addButton" />
            {isInventoryPage ? null : (
            <View style={styles.addItemRow}>
              {/* `Button` puts the passed style on its inner touchable, so the
                  width it yields to the icon is given by this slot. */}
              <View style={styles.addItemButtonSlot}>
                <Button
                  title={t('home.addItem')}
                  onPress={() => {
                    navigation.navigate('AddItem' as never);
                  }}
                  variant="primary"
                  size="medium"
                  style={styles.addItemButton}
                />
              </View>
              <TouchableOpacity
                onPress={handleToggleSearch}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t('home.search.placeholder', 'Search your products.')}
                style={[
                  styles.searchToggle,
                  {
                    // The collapsed form of the field it opens, so the two read
                    // as one control.
                    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.06)',
                    borderColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)',
                  },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={22}
                  color={isSearchOpen ? colors.deepTurquoise : colors.textSecondary}
                />
              </TouchableOpacity>
            </View>
            )}
            {isSearchOpen && (
              <SearchField
                value={searchQuery}
                onChangeText={setSearchQuery}
                onClear={handleCloseSearch}
                placeholder={t('home.search.placeholder', 'Search your products.')}
                autoFocus
                style={isInventoryPage ? undefined : styles.searchField}
              />
            )}
          </View>

          {/* Selected Items Bar */}
          {selectedItems.length > 0 && !deleteMode && (
            <SelectedItemsBar
              showDeleteOption={true}
              onMakeRecipe={async (filters?: RecipeFilters) => {
                if (!canMatchRecipes && !takeFreeUse('recipes.base_match_from_products')) {
                  (navigation as any).navigate('Pricing', {
                    source: 'locked_feature',
                    sourceFeature: 'recipes.base_match_from_products',
                    requiredPlan: 'standard',
                    ...pricingReturn,
                  });
                  return;
                }
                setIsMakeRecipeLoading(true);
                try {
                  const ingredientNames = selectedItems.map(i => i.name);
                  const { findRecipeByIngredients } = useRecipeStore.getState();
                  let foundRecipe: any = null;
                  const searchOnce = async (ignoreProfileDiet: boolean) => {
                    const recipes = await findRecipeByIngredients(ingredientNames, {
                      mealType: filters?.mealType || undefined,
                      dietType: filters?.diet || undefined,
                      time: filters?.time ? parseInt(filters.time, 10) : undefined,
                      servings: filters?.servings || undefined,
                      budgetLevel: filters?.budgetLevel || undefined,
                      excludeIngredients: filters?.excludeIngredients || undefined,
                      ignoreProfileDiet,
                    });
                    if (recipes && recipes.length > 0) {
                      return recipes.find(r => recipeUsesAllSelectedProducts(r, ingredientNames)) || null;
                    }
                    return null;
                  };
                  try {
                    foundRecipe = await searchOnce(false);
                  } catch (_e) { /* fall through to library search */ }

                  // The base has no recipes for this diet at all, so no choice
                  // of products will ever produce one. Say that, and let the
                  // member decide to search without it — one deliberate tap.
                  const dietWithoutRecipes = useRecipeStore.getState().lastSearchDietUnavailable;
                  if (!foundRecipe && dietWithoutRecipes) {
                    setIsMakeRecipeLoading(false);
                    holoAlert(
                      t('recipesErrors.dietHasNoRecipesTitle'),
                      t('recipesErrors.dietHasNoRecipes'),
                      [
                        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
                        {
                          text: t('recipesErrors.searchWithoutDiet'),
                          onPress: async () => {
                            setIsMakeRecipeLoading(true);
                            try {
                              const retried = await searchOnce(true);
                              if (retried) {
                                useRecipeStore.getState().setCurrentRecipe(retried);
                                useSelectedItemsStore.getState().clearSelection();
                                (navigation as any).navigate('RecipeDetail', { recipeId: retried.id });
                              } else {
                                holoAlert(
                                  t('recipesScreen.noResultsTitle'),
                                  t('recipesErrors.noRecipesForIngredients'),
                                  [{ text: t('common.ok', 'OK') }]
                                );
                              }
                            } catch (retryError: any) {
                              holoAlert(
                                t('recipesScreen.searchFailed'),
                                retryError?.message || t('recipesErrors.noRecipesForIngredients'),
                                [{ text: t('common.ok', 'OK') }]
                              );
                            } finally {
                              setIsMakeRecipeLoading(false);
                            }
                          },
                        },
                      ]
                    );
                    return;
                  }

                  if (!foundRecipe) {
                    const lang = useLanguageStore.getState().language;
                    const token = useAuthStore.getState().session?.access_token;
                    const searchParams: any = { limit: 10, lang, tier: 'all' };
                    searchParams.ingredients = enrichForRecipeSearch(ingredientNames);
                    if (filters) {
                      if (filters.cuisine) searchParams.cuisine = filters.cuisine.replace(/_/g, ' ');
                      if (filters.mealType) searchParams.meal_type = filters.mealType;
                      if (filters.diet) searchParams.diet_type = filters.diet.replace(/_/g, '-');
                      if (filters.time) searchParams.max_time = parseInt(filters.time, 10);
                    }
                    const result = await searchRecipeLibrary(searchParams, token);
                    // The library ranks by relevance, not by whether the picked
                    // products are actually in the recipe, so take the first
                    // candidate that uses all of them instead of the top one.
                    const usableRecipe = result.recipes
                      .map(normalizeRecipe)
                      .find(r => recipeUsesAllSelectedProducts(r, ingredientNames));
                    if (usableRecipe) {
                      foundRecipe = usableRecipe;
                      const enrichedIngredients = searchParams.ingredients || enrichForRecipeSearch(ingredientNames);
                      useRecipeStore.setState({
                        lastSearchContext: {
                          ingredients: enrichedIngredients,
                          // The products themselves, not their enriched spellings:
                          // "Another recipe" has to require the same products, and
                          // every spelling of one could never all be present.
                          requiredIngredients: ingredientNames,
                          filters: {
                            mealType: filters?.mealType || undefined,
                            dietType: filters?.diet || undefined,
                            time: filters?.time ? parseInt(filters.time, 10) : undefined,
                          },
                          shownRecipeIds: [foundRecipe.id],
                          sourceRecipeId: foundRecipe.id,
                        },
                      });
                    }
                  }

                  if (foundRecipe) {
                    useRecipeStore.getState().setCurrentRecipe(foundRecipe);
                    const { clearSelection } = useSelectedItemsStore.getState();
                    clearSelection();
                    (navigation as any).navigate('RecipeDetail', { recipeId: foundRecipe.id });
                  } else {
                    holoAlert(
                      t('recipesScreen.noResultsTitle'),
                      t('recipesErrors.noRecipesForIngredients'),
                      [{ text: t('common.ok', 'OK') }]
                    );
                  }
                } catch (error: any) {
                  holoAlert(
                    t('recipesScreen.searchFailed'),
                    error?.message || t('recipesErrors.noRecipesForIngredients'),
                    [{ text: t('common.ok', 'OK') }]
                  );
                } finally {
                  setIsMakeRecipeLoading(false);
                }
              }}
              onMakeMyRecipe={handleOpenMakeMyRecipeModal}
              onHoloRecipe={handleHoloRecipe}
              onDeleteSelected={() => {}}
              favoriteConfigs={favoriteCategoryConfigs}
              showFavorites={showFavorites}
              onToggleFavorites={() => setShowFavorites(prev => !prev)}
              onFavoritePress={scrollToCategory}
              currentStorageType={storageType}
            />
          )}

          {/* Delete Items Bar - shows selected items for deletion */}
          {deleteMode && itemsToDelete.length > 0 && (
            <View style={styles.deleteBarContainer}>
              {/* Header */}
              <View style={[styles.deleteHeader, { backgroundColor: colors.critical + '15' }]}>
                <View style={styles.deleteHeaderLeft}>
                  <Ionicons name="trash-outline" size={18} color={colors.critical} />
                  <Text style={[styles.deleteHeaderText, { color: colors.critical }]}>
                    {itemsToDelete.length === 1
                      ? t('selectedItems.selectedToDelete', { count: 1, defaultValue: '1 selected' })
                      : t('selectedItems.selectedToDeleteMultiple', { count: itemsToDelete.length, defaultValue: `${itemsToDelete.length} selected` })}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={clearDeleteSelection}
                  style={styles.undoButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="arrow-undo-outline" size={16} color={colors.deepTurquoise} />
                  <Text style={[styles.undoText, { color: colors.deepTurquoise }]}>
                    {t('common.undo', 'Undo')}
                  </Text>
                </TouchableOpacity>
              </View>
              
              {/* Horizontal scrollable selected items */}
              <HScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.deleteItemsScrollContainer}
                style={styles.deleteItemsScroll}
              >
                {itemsToDelete.map((item) => {
                  const productIcon = resolveProductEmoji(item.name, item.category, item.emoji);
                  return (
                    <HTouchableOpacity 
                      key={item.id} 
                      style={[
                        styles.deleteItemChip,
                        { borderColor: colors.critical },
                      ]}
                      onPress={() => toggleDeleteItem(item)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.deleteItemIconWrapper}>
                        <HoloEmoji emoji={productIcon} name={item.emoji ? undefined : item.name} size={48} />
                        <View style={[styles.deleteCheckBadge, { backgroundColor: colors.critical }]}>
                          <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                        </View>
                      </View>
                      <Text style={[styles.deleteItemName, { color: colors.text }]} numberOfLines={1}>
                        {getTranslatedName(item.name)}
                      </Text>
                    </HTouchableOpacity>
                  );
                })}
              </HScrollView>
              
              {/* Delete button */}
              <TouchableOpacity
                style={[styles.deleteBarButton, { backgroundColor: colors.critical }]}
                onPress={handleDeleteSelected}
                activeOpacity={0.8}
              >
                <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
                <Text style={styles.deleteBarButtonText}>
                  {t('selectedItems.deleteSelected', { count: itemsToDelete.length, defaultValue: `Remove (${itemsToDelete.length})` })}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          
          {/* Undo bar - shows after deletion */}
          {lastDeletedItems.length > 0 && !deleteMode && (
            <View style={[styles.undoBar, { backgroundColor: colors.deepTurquoise + '15' }]}>
              <Text style={[styles.undoBarText, { color: colors.text }]}>
                {lastDeletedItems.length === 1
                  ? t('selectedItems.itemRemoved', { count: 1, defaultValue: '1 item removed' })
                  : t('selectedItems.itemsRemoved', { count: lastDeletedItems.length, defaultValue: `${lastDeletedItems.length} items removed` })}
              </Text>
              <TouchableOpacity
                onPress={handleUndo}
                style={styles.undoButton}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="arrow-undo-outline" size={16} color={colors.deepTurquoise} />
                <Text style={[styles.undoText, { color: colors.deepTurquoise }]}>
                  {t('common.undo', 'Undo')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

        {isSearching && (
          <View style={styles.searchResultsContainer}>
            {searchResults.length === 0 ? (
              <View style={styles.searchEmptyState}>
                <Text style={[styles.searchEmptyText, { color: colors.textSecondary }]}>
                  {t('manualAdd.noResults', 'No products found')}
                </Text>
              </View>
            ) : (
              searchResultGroups.map((group, groupIndex) => (
                <View key={group.key} style={styles.searchResultGroup}>
                  <View
                    style={[
                      styles.searchResultTag,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)' },
                    ]}
                  >
                    <HoloEmoji emoji={group.icon} size={18} />
                    <Text style={[styles.searchResultTagText, { color: colors.textSecondary }]}>
                      {t(group.labelKey)}
                    </Text>
                  </View>
                  {group.shelves.map((shelfItems, shelfIndex) => (
                    <Shelf
                      key={shelfItems.map((item) => item.id).join('|')}
                      height={120}
                      showEdge={true}
                    >
                      <View style={styles.searchShelfItemsContainer}>
                        {shelfItems.map((item, itemIndex) => {
                          const display = searchResultDisplay.get(item.id);
                          const ownerName = (item as any).family_member_name as string | undefined;
                          return (
                            <ProductShelfCard
                              key={item.id}
                              item={item}
                              cardIndex={(groupIndex + shelfIndex) * SEARCH_RESULTS_PER_SHELF + itemIndex}
                              isSelected={selectedItemIds.has(item.id) && !deleteMode}
                              isSelectedForDelete={itemIdsToDelete.has(item.id)}
                              showJustAdded={false}
                              showUseForRecipe={!selectedItemIds.has(item.id) && !deleteMode}
                              displayName={display?.displayName ?? wrapProductName(getTranslatedName(item.name))}
                              ownerLabel={
                                ownerName === 'Family Member'
                                  ? t('home.familyMember', 'Family Member')
                                  : ownerName
                              }
                              quantityLabel={null}
                              productIcon={
                                display?.productIcon
                                ?? resolveProductEmoji(item.name, item.category, item.emoji)
                              }
                              emojiFallbackName={item.emoji ? undefined : item.name}
                              statusColor={display?.statusColor ?? colors.textSecondary}
                              justAddedLabel={t('justAdded.badge', 'Just added')}
                              colors={colors}
                              onPress={handleSearchResultPress}
                              onLongPress={handleSearchResultLongPress}
                              onUseForRecipe={handleSearchResultUseForRecipe}
                            />
                          );
                        })}
                        {/* Pad the row so a short shelf's cards keep their width. */}
                        {Array.from({ length: SEARCH_RESULTS_PER_SHELF - shelfItems.length }).map(
                          (_, fillIndex) => (
                            <View key={`fill-${fillIndex}`} style={productShelfCardStyles.itemButton} />
                          ),
                        )}
                      </View>
                    </Shelf>
                  ))}
                </View>
              ))
            )}
          </View>
        )}

        {/* The category cards step aside for the results; everything else on the
            page stays, so clearing the query restores exactly this view. */}
        {!isSearching && (
        <View
          style={styles.shelvesContainer}
          onLayout={(e) => { shelvesContainerY.current = e.nativeEvent.layout.y; }}
        >
          {categories.map((category, index) => {
            const categoryItems = getCategoryItems(category.key);
            const status = categoryStatusMap[category.key] || 'fresh';
            const statusColor = getStatusColor(status, colors);
            const title = category.nameKey
              ? t(category.nameKey)
              : category.label;
            const isFav = favoriteCategories.includes(category.key);
            const justAddedCount = getSectionBadge(justAddedStoreState, storageType, category.key);

            return (
              <StaggeredItem
                key={category.key}
                index={index}
                onLayout={(e) => { categoryYPositions.current[category.key] = e.nativeEvent.layout.y; }}
              >
                <Shelf height={90} showEdge={true}>
                  <PressableScale
                    onPress={() => {
                      if (category.key === 'just_used' && !isPaidUser && !filmPass('inventory.just_used')) {
                        (navigation as any).navigate('Pricing', {
                          source: 'locked_feature',
                          sourceFeature: 'inventory.just_used',
                          requiredPlan: 'standard',
                          ...pricingReturn,
                        });
                        return;
                      }
                      (navigation as any).navigate('CategoryItems', {
                        category: category.key,
                        location: storageType,
                      });
                    }}
                    style={styles.categoryButton}
                  >
                    <Card
                      style={[
                        styles.categoryCard,
                        justAddedCount > 0 && {
                          borderWidth: 1.5,
                          borderColor: colors.fresh,
                          backgroundColor: colors.fresh + (colors.scheme === 'light' ? '12' : '1F'),
                        },
                      ]}
                      padding={spacing.md}
                    >
                      {index === 0 && <TourAnchor id="home.firstSection" />}
                      {category.key === 'just_used' && <TourAnchor id="home.justUsedSection" />}
                      {justAddedCount > 0 && (
                        <View style={[styles.justAddedSectionBadge, { backgroundColor: colors.fresh }]}>
                          <Text style={styles.justAddedSectionBadgeText}>
                            +{justAddedCount} {t('justAdded.badge', 'just added')}
                          </Text>
                        </View>
                      )}
                      <View style={styles.categoryHeader}>
                        <View style={styles.categoryHeaderLeft}>
                          <View style={styles.categoryEmojiImg}>
                            <HoloEmoji emoji={category.icon} size={SHELF_ICON_SIZE * (category.iconScale ?? 1)} />
                          </View>
                          <FitText style={[styles.categoryName, { color: colors.text }]} numberOfLines={2}>
                            {title}
                          </FitText>
                        </View>
                        <View style={styles.categoryHeaderRight}>
                          <PressableScale
                            onPress={() => toggleFavoriteCategory(category.key)}
                            style={styles.categoryFavoriteButton}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            {index === 0 && <TourAnchor id="home.favoriteButton" />}
                            <Ionicons
                              name="heart-outline"
                              size={16}
                              color={isFav ? colors.deepTurquoise : colors.textSecondary + '60'}
                            />
                          </PressableScale>
                          <PressableScale
                            onPress={() => {
                              if (index > 0) {
                                const newOrder = [...categories];
                                [newOrder[index - 1], newOrder[index]] = [newOrder[index], newOrder[index - 1]];
                                handleShelfReorder(newOrder);
                              }
                            }}
                            onLongPress={() => {
                              if (index < categories.length - 1) {
                                const newOrder = [...categories];
                                [newOrder[index], newOrder[index + 1]] = [newOrder[index + 1], newOrder[index]];
                                handleShelfReorder(newOrder);
                              }
                            }}
                            style={styles.dragHandleButton}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            delayLongPress={300}
                          >
                            {index === 0 && <TourAnchor id="home.reorderHandle" />}
                            <Ionicons
                              name="reorder-three"
                              size={24}
                              color={colors.textSecondary}
                            />
                          </PressableScale>
                          <View
                            style={[
                              styles.categoryStatusDot,
                              { backgroundColor: statusColor },
                            ]}
                          />
                        </View>
                      </View>
                      <Text style={[styles.categoryCount, { color: colors.textSecondary }]}>
                        {t('home.items', { count: categoryItems.length })}
                      </Text>
                    </Card>
                  </PressableScale>
                </Shelf>
              </StaggeredItem>
            );
          })}
        </View>
        )}

        {/* Recently Deleted — tappable row that opens the list page */}
        <TouchableOpacity
          style={styles.recentlyDeletedLink}
          onPress={() => {
            if (!isPaidUser && !filmPass('inventory.recently_deleted')) {
              (navigation as any).navigate('Pricing', {
                source: 'locked_feature',
                sourceFeature: 'inventory.recently_deleted',
                requiredPlan: 'standard',
                ...pricingReturn,
              });
              return;
            }
            (navigation as any).navigate('RecentlyDeleted');
          }}
          activeOpacity={0.6}
        >
          <Ionicons name="trash-outline" size={18} color={colors.textSecondary} />
          <Text style={[styles.recentlyDeletedLinkText, { color: colors.textSecondary }]}>
            {t('home.recentlyDeleted.title')}
          </Text>
          {recentlyDeletedItems.length > 0 && (
            <View style={[styles.recentlyDeletedBadge, { backgroundColor: colors.textSecondary + '30' }]}>
              <Text style={[styles.recentlyDeletedBadgeText, { color: colors.textSecondary }]}>
                {recentlyDeletedItems.length}
              </Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
          {isInventoryPage && <TourAnchor id="inventory.recentlyDeleted" />}
        </TouchableOpacity>

        {/* Scroll range for the keyboard while searching. Without it a short
            result list leaves nothing to scroll, so the field cannot be pulled
            clear of the keys. Off-screen below the content either way. */}
        {isSearchOpen && keyboardHeight > 0 && (
          <View style={{ height: keyboardHeight }} pointerEvents="none" />
        )}
      </ScrollView>

      {isInventoryPage ? (
        <>
          {/* The fridge page's own editable "+" (10 Oct): product actions only,
              chosen and ordered apart from Home's. No tab bar on this page. */}
          <QuickActionsFab bottom={insets.bottom + spacing.base} menu="fridge" scrollHide={fabHide} testID="inventory-quick-actions" />
          <FridgeHoloBubbles
            visible={bubblesOpen}
            anchor={bubbleAnchor}
            bubbles={shownBubbles.map(toBubbleView)}
            emptyLabel={t('inventory.bubbles.label.suggested')}
            askLabel={t('inventory.bubbles.ask')}
            closeHint={t('guide.bubbles_hint')}
            closeA11y={t('guide.bubbles_close_a11y')}
            holo={<HoloHologram size={Math.round(46 * 0.9)} intensity={0.8} interactive={false} animationState="idle" imageSource={HOLO_FRIDGE} />}
            onAsk={askHolo}
            onAction={onBubbleAction}
            onClose={() => setBubblesOpen(false)}
          />
        </>
      ) : null}

      {/* Expiring Items Modal */}
      <Modal
        visible={showExpiringModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowExpiringModal(false)}
      >
        <Pressable 
          style={styles.modalOverlay}
          onPress={() => setShowExpiringModal(false)}
        >
          <ExpiringSheetCard
            style={[
              styles.modalContent,
              // On Android, use Apple-style glassmorphism with subtle transparency
              Platform.OS === 'android' && {
                backgroundColor: isLight 
                  ? 'rgba(255, 255, 255, 0.88)' 
                  : 'rgba(44, 44, 46, 0.92)',
                borderWidth: 0.5,
                borderColor: isLight 
                  ? 'rgba(255, 255, 255, 0.6)' 
                  : 'rgba(255, 255, 255, 0.1)',
              },
            ]}
          >
            <BlurView
              intensity={isLight ? 85 : 80}
              tint={isLight ? 'light' : 'dark'}
              style={[
                styles.modalBlur,
                {
                  backgroundColor: isLight 
                    ? 'rgba(255, 255, 255, 0.75)' 
                    : 'rgba(44, 44, 46, 0.85)',
                },
              ]}
            >
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <TourAnchor id="bridge.inventory.expiring" />
                  <Ionicons name="timer-outline" size={22} color={colors.deepTurquoise} />
                  <Text style={[styles.modalTitle, { color: colors.text }]}>
                    {t('home.expiringSoon', 'Expiring Soon')}
                  </Text>
                </View>
                <View style={styles.modalHeaderRight}>
                  {expiryListRows.length > 0 ? (
                    <>
                      <PressableScale
                        onPress={handleToggleSelectAllExpiry}
                        style={styles.modalCloseButton}
                        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                        accessibilityRole="button"
                        accessibilityLabel={allExpirySelected
                          ? t('selection.deselectAll', 'Deselect all')
                          : t('selection.selectAll', 'Select all')}
                        testID="expiring-select-all"
                      >
                        <Ionicons
                          name={allExpirySelected ? 'checkbox' : 'checkbox-outline'}
                          size={22}
                          color={allExpirySelected ? colors.deepTurquoise : colors.textSecondary}
                        />
                      </PressableScale>
                      <PressableScale
                        onPress={handleDeleteAllExpiry}
                        style={styles.modalCloseButton}
                        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                        accessibilityRole="button"
                        accessibilityLabel={
                          selectedExpiryItems.length > 0 && !allExpirySelected
                            ? t('selection.delete', 'Delete')
                            : t('home.expiryGroups.deleteAll', 'Delete All')
                        }
                        testID="expiring-delete-all"
                      >
                        <Ionicons name="trash-outline" size={20} color="#DC3545" />
                      </PressableScale>
                    </>
                  ) : null}
                  <PressableScale
                    onPress={() => setShowExpiringModal(false)}
                    style={styles.modalCloseButton}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="close" size={24} color={colors.textSecondary} />
                  </PressableScale>
                </View>
              </View>

              {expiryListRows.length === 0 ? (
                <View style={styles.modalEmptyState}>
                  <Ionicons name="checkmark-circle" size={48} color={colors.deepTurquoise} />
                  <Text style={[styles.modalEmptyTitle, { color: colors.text }]}>
                    {t('home.allGood', 'All good!')}
                  </Text>
                  <Text style={[styles.modalEmptySubtitle, { color: colors.textSecondary }]}>
                    {t('home.noExpiring', 'No items expiring in the next {{days}} days', { days: EXPIRING_SOON_DAYS })}
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={expiryListRows}
                  keyExtractor={expiryListKeyExtractor}
                  renderItem={renderExpiryListRow}
                  style={styles.modalItemsList}
                  showsVerticalScrollIndicator={false}
                  bounces={true}
                />
              )}

              <View style={styles.modalFooter}>
                <PressableScale
                  style={[styles.modalButton, { backgroundColor: isLight ? '#32C0B5' : 'rgba(50, 192, 181, 0.85)' }]}
                  onPress={handleGetExpiryRecipes}
                >
                  <Ionicons name="restaurant-outline" size={18} color="#FFFFFF" />
                  <Text style={[styles.modalButtonText, { color: '#FFFFFF' }]}>
                    {t('home.getRecipes', 'Get Recipes')}
                  </Text>
                </PressableScale>
              </View>
            </BlurView>
          </ExpiringSheetCard>
        </Pressable>

        {/* Holo prompt host — nested inside this modal because on iOS the root
            host cannot present a dialog above an open modal. Without it the
            delete confirmation fired from this list never appeared (the tap
            looked dead) and, because an unpresented prompt never resolves, it
            also blocked every later dialog in the app. Mounted only while the
            modal is open so it can never strand the root host. */}
        {showExpiringModal && <HoloPrompt nested />}
        {/* A lesson bridge's hint, nested for the same reason: the root one draws below this modal. */}
        {showExpiringModal && <BridgeGuide modal />}
      </Modal>
      
      {/* Holo Loading Overlay - shown when generating recipe from expiring items */}
      <HoloScanLoadingOverlay
        visible={isGeneratingRecipe}
        context="recipe"
        cuisine={generatingCuisine ?? undefined}
        mainText={t('home.generatingRecipe', 'Holo is creating a recipe for you')}
      />

      <HoloScanLoadingOverlay
        visible={isMakeRecipeLoading}
        context="recipe"
        mainText={t('recipesScreen.loading.filtering', 'Holo finding recipes for you')}
        hintText={t('recipesScreen.loading.filteringHint', 'Searching through thousands of recipes...')}
      />

      {/* Holo Recipe Loading Overlay */}
      <HoloScanLoadingOverlay
        visible={isGeneratingHoloRecipe}
        context="recipe"
        mainText={t('home.generatingRecipe', 'Holo is creating a recipe for you')}
      />
    </SafeAreaView>
        <TrainerBubbleHost page={{ place: isInventoryPage ? 'fridge' : 'home' }} />
      </ScreenBackground>
      
      {/* Make My Recipe Modal - Full Screen like Recipe Preview */}
      <Modal
        visible={showMakeMyRecipeModal}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setShowMakeMyRecipeModal(false)}
      >
        <SafeAreaProvider>
        <View style={styles.makeMyRecipeFullContainer}>
          <LinearGradient
            colors={
              isDark
                ? ['#0A0A0A', '#0F0F0F', '#121212']
                : ['#F8FCFF', '#ECF5F7', '#F5F7FA']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.makeMyRecipeGlow, styles.makeMyRecipeGlowTop, isDark ? styles.makeMyRecipeGlowDark : styles.makeMyRecipeGlowLight]} />
          <View style={[styles.makeMyRecipeGlow, styles.makeMyRecipeGlowBottom, isDark ? styles.makeMyRecipeGlowDarkSoft : styles.makeMyRecipeGlowLightSoft]} />

          <SafeAreaView style={styles.makeMyRecipeSafeArea} edges={['top', 'left', 'right', 'bottom']}>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

            {/* Header */}
            <View style={styles.makeMyRecipeHeader}>
              <TouchableOpacity
                onPress={() => setShowMakeMyRecipeModal(false)}
                style={styles.makeMyRecipeCloseBtn}
              >
                <Ionicons name="close" size={28} color={colors.text} />
              </TouchableOpacity>
              <Text style={[styles.makeMyRecipeTitle, { color: colors.text }]}>
                {t('selectedItems.makeMyRecipe', 'Make My Recipe')}
              </Text>
              <TouchableOpacity
                onPress={handlePreviewOpenAddProductPicker}
                style={styles.makeMyRecipeCloseBtn}
              >
                <Ionicons name="add-circle" size={28} color={colors.deepTurquoise} />
              </TouchableOpacity>
            </View>

            {/* Select All */}
            <TouchableOpacity
              onPress={handleSelectAllMakeMyRecipe}
              style={styles.makeMyRecipeSelectAllBtn}
            >
              <Ionicons
                name={makeMyRecipeSelectedItems.size === previewItems.length ? 'checkbox' : 'checkbox-outline'}
                size={20}
                color={colors.deepTurquoise}
              />
              <Text style={[styles.makeMyRecipeSelectAllText, { color: colors.deepTurquoise }]}>
                {makeMyRecipeSelectedItems.size === previewItems.length
                  ? t('recipeDetailScreen.deselectAll', 'Deselect All')
                  : t('recipeDetailScreen.selectAll', 'Select All')}{' '}
                ({makeMyRecipeSelectedItems.size}/{previewItems.length})
              </Text>
            </TouchableOpacity>

            {/* Items List */}
            <ScrollView
              style={styles.makeMyRecipeScrollView}
              contentContainerStyle={styles.makeMyRecipeScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Card style={styles.makeMyRecipeFormCard} padding={spacing.lg}>
                {previewItems.map((matched, idx) => {
                  const isSelected = makeMyRecipeSelectedItems.has(matched.id);
                  const item = matched.inventoryItem;
                  const productEmoji = resolveProductEmoji(item.name, item.category, item.emoji);
                  const isExpanded = previewExpandedItemId === matched.id;

                  const formatCategory = (category: string | undefined): string => {
                    if (!category) return t('multiScan.general', 'General');
                    const categoryKeyMap: Record<string, string> = {
                      [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
                      [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
                      [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
                      [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
                      [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
                      [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
                      [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
                      [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
                      [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
                      [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
                      [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
                      [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
                      [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
                      [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
                    };
                    const translationKey = categoryKeyMap[category];
                    return translationKey ? t(translationKey) : t('home.categories.other');
                  };

                  const formatLocation = (location: string | undefined): string => {
                    const loc = location || 'fridge';
                    const locationKey = `inventory.locations.${loc}` as any;
                    return t(locationKey, loc);
                  };

                  const getLocationEmoji = (location: string | undefined): string => {
                    switch (location) {
                      case 'freezer': return '❄️';
                      case 'pantry': return '🗄️';
                      case 'longTerm': return '📦';
                      default: return '🧊';
                    }
                  };

                  const formatExpiryDate = (dateString: string | null | undefined): string | null => {
                    if (!dateString) return null;
                    const date = new Date(dateString);
                    const day = date.getDate();
                    const month = date.getMonth();
                    const monthKey = `common.months.${month}` as any;
                    const monthName = t(monthKey, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]);
                    return `${day} ${monthName}`;
                  };

                  const isExpiringSoon = item.expiration_date
                    ? new Date(item.expiration_date).getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000
                    : false;

                  // X/Y next to the edit icon: X = pcs used for the recipe
                  // (the editable preview quantity), Y = pcs currently in stock.
                  const stockQuantity = items.find((inv) => inv.id === matched.id)?.quantity ?? item.quantity;

                  return (
                    <View key={`${matched.id}-${idx}`}>
                      <View
                        style={[
                          styles.makeMyRecipeItemRow,
                          idx < previewItems.length - 1 && !isExpanded && {
                            borderBottomWidth: 1,
                            borderBottomColor: colors.divider,
                          },
                        ]}
                      >
                        {/* Checkbox */}
                        <TouchableOpacity
                          onPress={() => handleToggleMakeMyRecipeItem(matched.id)}
                          style={[
                            styles.makeMyRecipeCheckbox,
                            {
                              backgroundColor: isSelected ? colors.deepTurquoise : 'transparent',
                              borderColor: isSelected ? colors.deepTurquoise : colors.divider,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          {isSelected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                        </TouchableOpacity>

                        {/* Emoji - tappable to change */}
                        <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'emoji')} activeOpacity={0.7}>
                          <HoloEmoji emoji={productEmoji} name={item.name} size={38} />
                        </TouchableOpacity>

                        {/* Content */}
                        <View style={styles.makeMyRecipeItemContent}>
                          <TouchableOpacity onPress={() => handleToggleMakeMyRecipeItem(matched.id)} activeOpacity={0.7}>
                            <Text style={[styles.makeMyRecipeItemName, { color: colors.text }]} numberOfLines={1}>
                              {getTranslatedName(item.name)}
                            </Text>
                          </TouchableOpacity>

                          {/* Tags - each tappable for quick edit */}
                          <View style={styles.makeMyRecipeTagsRow}>
                            <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'quantity')} activeOpacity={0.7}>
                              <View style={styles.makeMyRecipeQtyRow}>
                                <View
                                  style={[
                                    styles.makeMyRecipeQtyPill,
                                    item.quantity > stockQuantity && { backgroundColor: 'rgba(255, 107, 107, 0.15)' },
                                  ]}
                                >
                                  <Text style={[styles.makeMyRecipeQtyPillText, { color: item.quantity > stockQuantity ? '#FF6B6B' : colors.deepTurquoise }]}>
                                    {formatWithUnit(item.quantity, item.unit)}
                                  </Text>
                                </View>
                                {stockQuantity > 1 && (
                                  <Text style={[styles.makeMyRecipeQtyStockText, { color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)' }]}>
                                    {'/ '}{stockQuantity}
                                  </Text>
                                )}
                              </View>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'category')} activeOpacity={0.7}>
                              <View style={[styles.makeMyRecipeTag, { backgroundColor: isDark ? 'rgba(255, 215, 0, 0.12)' : 'rgba(255, 215, 0, 0.15)' }]}>
                                <Text style={[styles.makeMyRecipeTagText, { color: colors.goldDark || '#B8860B' }]}>
                                  {formatCategory(item.category)}
                                </Text>
                              </View>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'location')} activeOpacity={0.7}>
                              <View style={[styles.makeMyRecipeTag, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)' }]}>
                                <HoloEmoji emoji={getLocationEmoji(item.location)} size={18} />
                                <Text style={[styles.makeMyRecipeTagText, { color: colors.textSecondary }]}>
                                  {formatLocation(item.location)}
                                </Text>
                              </View>
                            </TouchableOpacity>

                            {item.expiration_date && (
                              <View style={[styles.makeMyRecipeTag, { backgroundColor: isExpiringSoon ? 'rgba(255, 107, 107, 0.15)' : 'rgba(50, 192, 181, 0.12)' }]}>
                                <Ionicons name="calendar-outline" size={10} color={isExpiringSoon ? '#FF6B6B' : colors.deepTurquoise} />
                                <Text style={[styles.makeMyRecipeTagText, { color: isExpiringSoon ? '#FF6B6B' : colors.deepTurquoise }]}>
                                  {formatExpiryDate(item.expiration_date)}
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>

                        {/* Expand/Collapse button */}
                        <TouchableOpacity
                          onPress={() => handlePreviewToggleExpand(matched.id)}
                          style={styles.makeMyRecipeEditButton}
                        >
                          <Ionicons
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={22}
                            color={colors.deepTurquoise}
                          />
                        </TouchableOpacity>

                        {/* Edit button - open inline editor */}
                        <TouchableOpacity
                          onPress={() => handlePreviewOpenInlineEditor(matched)}
                          style={styles.makeMyRecipeEditButton}
                        >
                          <Ionicons name="create-outline" size={20} color={colors.deepTurquoise} />
                        </TouchableOpacity>
                      </View>

                      {/* Expanded Info */}
                      {isExpanded && (
                        <View style={styles.makeMyRecipeExpandedInfo}>
                          {/* Nutrition per 100 g (hidden entirely when the product has no nutrition data) */}
                          {item.calories_per_100g != null &&
                            item.protein_per_100g != null &&
                            item.fat_per_100g != null &&
                            item.carbs_per_100g != null && (
                            <View style={[styles.makeMyRecipeNutritionBlock, { borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)' }]}>
                              <View style={styles.nutritionHeader}>
                                <View style={styles.nutritionLabelRow}>
                                  <Text style={[styles.makeMyRecipeNutritionTitle, { color: isDark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.7)' }]}>
                                    {t('inventory.nutritionPer100g').split('·')[0].trim()}
                                  </Text>
                                  <Pressable
                                    ref={makeMyRecipeNutritionInfoIconRef}
                                    onPress={openMakeMyRecipeNutritionInfo}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.')}
                                  >
                                    <View
                                      style={[
                                        styles.nutritionInfoIcon,
                                        { opacity: 0.6, borderColor: isLight ? 'rgba(50,192,181,0.5)' : 'rgba(50,192,181,0.45)' },
                                      ]}
                                    >
                                      <Text style={[styles.nutritionInfoIconText, { color: colors.deepTurquoise }]}>i</Text>
                                    </View>
                                  </Pressable>
                                </View>
                                <Text>
                                  <Text style={[styles.makeMyRecipeKcalValue, { color: isDark ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.95)' }]}>
                                    {Math.round(Number(item.calories_per_100g))}
                                  </Text>
                                  <Text style={[styles.makeMyRecipeKcalUnit, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)' }]}>
                                    {' kcal'}
                                  </Text>
                                </Text>
                              </View>
                              <View style={styles.makeMyRecipeMacroRow}>
                                {[
                                  { label: t('scan.nutrition.protein', 'Protein'), value: item.protein_per_100g },
                                  { label: t('scan.nutrition.carbs', 'Carbs'), value: item.carbs_per_100g },
                                  { label: t('scan.nutrition.fat', 'Fat'), value: item.fat_per_100g },
                                ].map((macro) => (
                                  <View key={macro.label} style={styles.macroCol}>
                                    <Text style={styles.makeMyRecipeMacroValue}>
                                      <Text style={{ color: isDark ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.95)' }}>
                                        {Math.round(Number(macro.value))}
                                      </Text>
                                      <Text style={{ color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)' }}>
                                        {' g'}
                                      </Text>
                                    </Text>
                                    <Text style={[styles.makeMyRecipeMacroLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>
                                      {macro.label}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}

                          <TouchableOpacity
                            style={[
                              styles.makeMyRecipeReplaceButton,
                              {
                                borderColor: colors.deepTurquoise,
                                backgroundColor: isDark ? 'rgba(0, 206, 201, 0.1)' : 'rgba(0, 206, 201, 0.08)',
                              }
                            ]}
                            onPress={() => handlePreviewOpenProductPicker(idx)}
                          >
                            <Ionicons name="swap-horizontal" size={18} color={colors.deepTurquoise} />
                            <Text style={[styles.makeMyRecipeReplaceButtonText, { color: colors.deepTurquoise }]}>
                              {t('recipeDetailScreen.replaceProduct', 'Replace with different product')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      {/* Divider after expanded */}
                      {isExpanded && idx < previewItems.length - 1 && (
                        <View style={{ borderBottomWidth: 1, borderBottomColor: colors.divider }} />
                      )}
                    </View>
                  );
                })}
              </Card>

              {/* Confirm Button */}
              <View style={styles.makeMyRecipeSaveButtonContainer}>
                <Button
                  title={t('recipeDetailScreen.removeFromFridge', 'Remove {{count}} from Fridge', {
                    count: makeMyRecipeSelectedItems.size,
                  })}
                  onPress={handleConfirmMakeMyRecipe}
                  variant="primary"
                  size="medium"
                  disabled={makeMyRecipeSelectedItems.size === 0 || isMarkingAsUsed}
                  loading={isMarkingAsUsed}
                  style={styles.makeMyRecipeSaveButton}
                />
              </View>
            </ScrollView>
          </SafeAreaView>

          {/* Quick Edit Popup */}
          <Modal
            visible={previewQuickEditField !== null && previewQuickEditField !== 'emoji'}
            transparent={true}
            animationType="slide"
            onRequestClose={closePreviewQuickEdit}
          >
            <KeyboardAvoidingView
              style={styles.previewQuickEditKeyboardAvoid}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
              <TouchableOpacity
                style={styles.previewPickerOverlay}
                activeOpacity={1}
                onPress={closePreviewQuickEdit}
              >
                <View
                  style={[styles.previewQuickEditContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
                  onStartShouldSetResponder={() => true}
                >
                {previewQuickEditField === 'quantity' && (
                  <View style={styles.previewQuickEditContent}>
                    <Text style={[styles.previewQuickEditTitle, { color: colors.text }]}>
                      {t('inventory.quantity', 'Quantity')} & {t('inventory.unit', 'Unit')}
                    </Text>
                    <View style={styles.previewQuickEditQuantityRow}>
                      <AmountTextInput
                        style={[styles.previewQuickEditInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)' }]}
                        value={previewEditQuantity}
                        onChangeText={setPreviewEditQuantity}
                        keyboardType="decimal-pad"
                        autoFocus
                      />
                      <View style={styles.previewQuickEditUnitRow}>
                        {PREVIEW_EDIT_UNITS.map((u) => (
                          <TouchableOpacity
                            key={u}
                            onPress={() => setPreviewEditUnit(u)}
                            style={[styles.previewQuickEditUnitChip, { backgroundColor: previewEditUnit === u ? colors.deepTurquoise : 'transparent', borderColor: previewEditUnit === u ? colors.deepTurquoise : colors.divider }]}
                          >
                            <Text style={[styles.previewQuickEditUnitText, { color: previewEditUnit === u ? '#FFFFFF' : colors.text }]}>
                              {getPreviewEditUnitLabel(u)}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.previewQuickEditDoneBtn, { backgroundColor: colors.deepTurquoise }]}
                      onPress={() => {
                        if (previewQuickEditIdx !== null) {
                          setPreviewItems((prev) =>
                            prev.map((m, i) => i !== previewQuickEditIdx ? m : {
                              ...m,
                              inventoryItem: { ...m.inventoryItem, quantity: normalizeQuantityInput(previewEditQuantity) ?? m.inventoryItem.quantity, unit: previewEditUnit },
                            })
                          );
                        }
                        closePreviewQuickEdit();
                      }}
                    >
                      <Text style={styles.previewQuickEditDoneText}>{t('common.done', 'Done')}</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {previewQuickEditField === 'category' && (
                  <View style={styles.previewQuickEditContent}>
                    <Text style={[styles.previewQuickEditTitle, { color: colors.text }]}>
                      {t('inventory.category', 'Category')}
                    </Text>
                    <View style={styles.previewQuickEditChipsGrid}>
                      {(previewEditLocation === 'pantry' || previewEditLocation === 'longTerm' ? EDIT_PANTRY_CATEGORIES : EDIT_FRIDGE_CATEGORIES).map((cat) => {
                        const active = previewEditCategory === cat.key;
                        return (
                          <TouchableOpacity
                            key={cat.key}
                            onPress={() => {
                              setPreviewEditCategory(cat.key);
                              applyPreviewQuickEdit('category', cat.key);
                              closePreviewQuickEdit();
                            }}
                            style={[styles.previewQuickEditCategoryChip, { backgroundColor: active ? colors.deepTurquoise : isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)', borderColor: active ? colors.deepTurquoise : colors.divider }]}
                          >
                            <Text style={[styles.previewQuickEditCategoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                              {t(cat.labelKey)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {previewQuickEditField === 'location' && (
                  <View style={styles.previewQuickEditContent}>
                    <Text style={[styles.previewQuickEditTitle, { color: colors.text }]}>
                      {t('inventory.location', 'Location')}
                    </Text>
                    <View style={styles.previewQuickEditLocationRow}>
                      {EDIT_LOCATION_OPTIONS.map((opt) => {
                        const active = previewEditLocation === opt.key;
                        return (
                          <TouchableOpacity
                            key={opt.key}
                            onPress={() => {
                              setPreviewEditLocation(opt.key);
                              applyPreviewQuickEdit('location', opt.key);
                              closePreviewQuickEdit();
                            }}
                            style={[styles.previewQuickEditLocationBtn, active && { backgroundColor: colors.deepTurquoise }]}
                          >
                            <HoloEmoji emoji={opt.icon} size={26} />
                            <Text style={[styles.previewQuickEditLocationLabel, { color: active ? '#FFFFFF' : colors.text }]}>
                              {t(opt.labelKey).replace(/-\n/g, '').replace(/\n/g, ' ')}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
                </View>
              </TouchableOpacity>
            </KeyboardAvoidingView>
          </Modal>

          {/* Quick Edit Emoji Picker */}
          <Modal
            visible={previewQuickEditField === 'emoji'}
            transparent={true}
            animationType="slide"
            onRequestClose={closePreviewQuickEdit}
          >
            <View style={styles.previewEmojiOverlay}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={closePreviewQuickEdit}
              />
              <View style={[styles.previewEmojiContainer, { backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}>
                <View style={styles.previewEmojiHeader}>
                  <TouchableOpacity onPress={closePreviewQuickEdit}>
                    <Text style={[styles.previewEmojiHeaderText, { color: colors.textSecondary }]}>
                      {t('common.cancel', 'Cancel')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.previewEmojiTitle, { color: colors.text }]}>
                    {t('inventory.selectIcon', 'Select Icon')}
                  </Text>
                  <View style={{ width: 60 }} />
                </View>
                <EmojiPicker
                  maxHeight={400}
                  showSearch={true}
                  showCategories={true}
                  onSelect={(entry: EmojiEntry) => {
                    applyPreviewQuickEdit('emoji', entry.id);
                    closePreviewQuickEdit();
                  }}
                />
              </View>
            </View>
          </Modal>

          {/* NUTRITION PER 100 G INFO TOOLTIP */}
          <Modal
            visible={makeMyRecipeNutritionInfoVisible}
            transparent={true}
            animationType="none"
            onRequestClose={closeMakeMyRecipeNutritionInfo}
          >
            <Pressable style={styles.nutritionInfoOverlay} onPress={closeMakeMyRecipeNutritionInfo}>
              <Animated.View
                style={[
                  styles.nutritionInfoTooltip,
                  makeMyRecipeNutritionInfoAnchor?.showAbove
                    ? { bottom: makeMyRecipeNutritionInfoAnchor.offset }
                    : { top: makeMyRecipeNutritionInfoAnchor?.offset ?? 0 },
                  { opacity: makeMyRecipeNutritionInfoOpacity },
                ]}
              >
                <View style={styles.nutritionInfoClip}>
                  {Platform.OS === 'ios' ? (
                    <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
                      <View style={[styles.nutritionInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }]}>
                        <Text style={[styles.nutritionInfoText, { color: colors.textSecondary }]}>
                          {t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.')}
                        </Text>
                      </View>
                    </BlurView>
                  ) : (
                    <View style={[styles.nutritionInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }]}>
                      <Text style={[styles.nutritionInfoText, { color: colors.textSecondary }]}>
                        {t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.')}
                      </Text>
                    </View>
                  )}
                </View>
              </Animated.View>
            </Pressable>
          </Modal>

          {/* Product Picker Modal */}
          <Modal
            visible={showPreviewProductPicker}
            transparent={true}
            animationType="slide"
            onRequestClose={() => { setShowPreviewProductPicker(false); setPreviewProductPickerSearch(''); }}
          >
            <KeyboardAvoidingView
              style={styles.previewQuickEditKeyboardAvoid}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <TouchableOpacity
              style={styles.previewPickerOverlay}
              activeOpacity={1}
              onPress={() => { setShowPreviewProductPicker(false); setPreviewProductPickerSearch(''); }}
            >
              <View
                style={[
                  styles.previewProductPickerContainer,
                  { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' },
                ]}
                onStartShouldSetResponder={() => true}
              >
                <View style={styles.previewProductPickerHeader}>
                  <TouchableOpacity
                    onPress={() => { setShowPreviewProductPicker(false); setPreviewProductPickerSearch(''); }}
                    style={styles.previewProductPickerCancelButton}
                  >
                    <Text style={[styles.previewProductPickerButtonText, { color: colors.textSecondary }]}>
                      {t('common.cancel', 'Cancel')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.previewProductPickerTitle, { color: colors.text }]}>
                    {t('recipeDetailScreen.selectProduct', 'Select Product')}
                  </Text>
                  <View style={{ width: 60 }} />
                </View>

                <View style={[styles.previewProductPickerSearchContainer, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
                  <Ionicons name="search" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
                  <TextInput
                    style={[styles.previewProductPickerSearchInput, { color: colors.text }]}
                    placeholder={t('recipeDetailScreen.searchProducts', 'Search products...')}
                    placeholderTextColor={colors.textSecondary}
                    value={previewProductPickerSearch}
                    onChangeText={setPreviewProductPickerSearch}
                    autoCorrect={false}
                  />
                  {previewProductPickerSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setPreviewProductPickerSearch('')}>
                      <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                    </TouchableOpacity>
                  )}
                </View>

                <ScrollView
                  style={styles.previewProductPickerScrollView}
                  contentContainerStyle={styles.previewProductPickerList}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {previewGroupedPickerItems.map((group) => (
                    <View key={group.categoryKey}>
                      <View style={styles.previewPickerCategoryHeader}>
                        <HoloEmoji emoji={group.categoryIcon} size={20} />
                        <Text style={[styles.previewPickerCategoryTitle, { color: colors.textSecondary }]}>
                          {group.categoryLabel}
                        </Text>
                      </View>
                      {group.items.map((invItem) => {
                        const emoji = getProductIcon(invItem.name, invItem.category);
                        return (
                          <TouchableOpacity
                            key={invItem.id}
                            style={styles.previewProductPickerItem}
                            onPress={() => previewProductPickerMode === 'add' ? handlePreviewAddProduct(invItem) : handlePreviewReplaceProduct(invItem)}
                          >
                            <HoloEmoji emoji={emoji} name={invItem.name} size={48} />
                            <View style={styles.previewProductPickerItemContent}>
                              <Text style={[styles.previewProductPickerItemName, { color: colors.text }]}>
                                {getTranslatedName(invItem.name)}
                              </Text>
                              <Text style={[styles.previewProductPickerItemInfo, { color: colors.textSecondary }]}>
                                {formatWithUnit(invItem.quantity, invItem.unit)}
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ))}
                </ScrollView>
              </View>
            </TouchableOpacity>
            </KeyboardAvoidingView>
          </Modal>

          {/* Inline Item Editor Modal */}
          <Modal
            visible={showPreviewInlineEditor}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={() => { setShowPreviewInlineEditor(false); setPreviewEditingItemId(null); }}
          >
            <ScreenBackground>
              <SafeAreaView style={styles.previewInlineEditorSafeArea}>
                <View style={{ flex: 1 }}>
                  <View style={styles.previewInlineEditorHeader}>
                    <TouchableOpacity
                      onPress={() => { setShowPreviewInlineEditor(false); setPreviewEditingItemId(null); }}
                      style={styles.previewInlineEditorCloseBtn}
                    >
                      <Ionicons name="close" size={24} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={[styles.previewInlineEditorTitle, { color: colors.text }]}>
                      {t('manualAdd.editItem', 'Edit Item')}
                    </Text>
                    <TouchableOpacity onPress={handlePreviewSaveInlineEdit} style={styles.previewInlineEditorSaveBtn}>
                      <Text style={[styles.previewInlineEditorSaveText, { color: colors.deepTurquoise }]}>
                        {t('common.save', 'Save')}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <KeyboardAwareScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={styles.previewInlineEditorContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                  >
                    <Card style={styles.previewInlineEditorCard} padding={spacing.lg}>
                      {/* Name + Emoji */}
                      <View style={styles.previewInlineEditorField}>
                        <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.name', 'Name')}
                        </Text>
                        <View style={styles.previewInlineEditorNameRow}>
                          <TouchableOpacity
                            onPress={() => setShowPreviewEditEmojiPicker(true)}
                            style={[styles.previewInlineEditorEmojiBtn, { borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                          >
                            <HoloEmoji emoji={previewEditEmoji || getProductIcon(previewEditName, previewEditCategory)} name={previewEditName} size={44} />
                          </TouchableOpacity>
                          <TextInput
                            style={[styles.previewInlineEditorInput, styles.previewInlineEditorNameInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                            value={previewEditName}
                            onChangeText={setPreviewEditName}
                            autoCapitalize="words"
                          />
                        </View>
                      </View>

                      {/* Quantity + Unit */}
                      <View style={styles.previewInlineEditorRow}>
                        <View style={[styles.previewInlineEditorField, { flex: 1, marginRight: spacing.md }]}>
                          <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                            {t('inventory.quantity', 'Quantity')}
                          </Text>
                          <AmountTextInput
                            style={[styles.previewInlineEditorInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                            value={previewEditQuantity}
                            onChangeText={setPreviewEditQuantity}
                            keyboardType="decimal-pad"
                            placeholder="1"
                            placeholderTextColor={colors.textSecondary}
                          />
                        </View>
                        <View style={[styles.previewInlineEditorField, { flex: 1 }]}>
                          <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                            {t('inventory.unit', 'Unit')}
                          </Text>
                          <View style={styles.previewInlineEditorUnitPicker}>
                            {PREVIEW_EDIT_UNITS.map((u) => (
                              <TouchableOpacity
                                key={u}
                                onPress={() => setPreviewEditUnit(u)}
                                style={[styles.previewInlineEditorUnitChip, { backgroundColor: previewEditUnit === u ? colors.deepTurquoise : 'transparent', borderColor: previewEditUnit === u ? colors.deepTurquoise : colors.divider }]}
                              >
                                <Text style={[styles.previewInlineEditorUnitText, { color: previewEditUnit === u ? '#FFFFFF' : colors.text }]}>
                                  {getPreviewEditUnitLabel(u)}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      </View>

                      {/* Location */}
                      <View style={styles.previewInlineEditorField}>
                        <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.location', 'Location')}
                        </Text>
                        <View style={styles.previewInlineEditorSegmented}>
                          {EDIT_LOCATION_OPTIONS.map((opt) => {
                            const active = previewEditLocation === opt.key;
                            return (
                              <TouchableOpacity
                                key={opt.key}
                                onPress={() => { setPreviewEditLocation(opt.key); setPreviewEditCategory(''); }}
                                style={[styles.previewInlineEditorSegmentBtn, active && { backgroundColor: colors.deepTurquoise }]}
                              >
                                <HoloEmoji emoji={opt.icon} size={30} />
                                <Text style={[styles.previewInlineEditorSegmentLabel, { color: active ? '#FFFFFF' : colors.text }]}>
                                  {t(opt.labelKey).replace(/-\n/g, '').replace(/\n/g, ' ')}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      {/* Category */}
                      <View style={styles.previewInlineEditorField}>
                        <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.category', 'Category')}
                        </Text>
                        <View style={styles.previewInlineEditorCategoryGrid}>
                          {previewEditAvailableCategories.map((cat) => {
                            const active = previewEditCategory === cat.key;
                            return (
                              <TouchableOpacity
                                key={cat.key}
                                onPress={() => setPreviewEditCategory(cat.key)}
                                style={[styles.previewInlineEditorCategoryChip, { backgroundColor: active ? colors.deepTurquoise : isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.65)', borderColor: active ? colors.deepTurquoise : colors.divider }]}
                              >
                                <Text style={[styles.previewInlineEditorCategoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                                  {t(cat.labelKey)}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      <View style={{ marginTop: spacing.md }}>
                        <Button
                          title={t('common.save', 'Save')}
                          onPress={handlePreviewSaveInlineEdit}
                          variant="primary"
                          size="medium"
                          style={{ width: '100%' }}
                        />
                      </View>
                    </Card>
                  </KeyboardAwareScrollView>
                </View>

                {/* Emoji Picker for inline editor */}
                <Modal
                  visible={showPreviewEditEmojiPicker}
                  transparent={true}
                  animationType="slide"
                  onRequestClose={() => setShowPreviewEditEmojiPicker(false)}
                >
                  <View style={styles.previewEmojiOverlay}>
                    <TouchableOpacity
                      style={StyleSheet.absoluteFill}
                      activeOpacity={1}
                      onPress={() => setShowPreviewEditEmojiPicker(false)}
                    />
                    <View style={[styles.previewEmojiContainer, { backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}>
                      <View style={styles.previewEmojiHeader}>
                        <TouchableOpacity onPress={() => setShowPreviewEditEmojiPicker(false)}>
                          <Text style={[styles.previewEmojiHeaderText, { color: colors.textSecondary }]}>
                            {t('common.cancel', 'Cancel')}
                          </Text>
                        </TouchableOpacity>
                        <Text style={[styles.previewEmojiTitle, { color: colors.text }]}>
                          {t('inventory.selectIcon', 'Select Icon')}
                        </Text>
                        <TouchableOpacity onPress={() => { setPreviewEditEmoji(null); setShowPreviewEditEmojiPicker(false); }}>
                          <Text style={[styles.previewEmojiHeaderText, { color: colors.deepTurquoise }]}>
                            {t('inventory.autoIcon', 'Auto')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <EmojiPicker
                        maxHeight={300}
                        showSearch={true}
                        showCategories={true}
                        onSelect={(entry: EmojiEntry) => {
                          setPreviewEditEmoji(entry.id);
                          setShowPreviewEditEmojiPicker(false);
                        }}
                      />
                    </View>
                  </View>
                </Modal>
              </SafeAreaView>
            </ScreenBackground>
          </Modal>
        </View>

        <ServingsModal
          visible={showMakeMyRecipeServings}
          question={t('recipeDetailScreen.alerts.logMealPortionsQuestion', 'How many servings did you eat?')}
          confirmLabel={t('common.continue', 'Continue')}
          onClose={() => setShowMakeMyRecipeServings(false)}
          onConfirm={(portions) => {
            setShowMakeMyRecipeServings(false);
            setMakeMyRecipeServingsValue(portions);
            setShowMakeMyRecipeLogConfirm(true);
          }}
        />

        <LogMealConfirmModal
          visible={showMakeMyRecipeLogConfirm}
          portion={makeMyRecipePortion}
          onClose={() => {
            // Declining the log declines the log and nothing else: the removal
            // the user asked for goes ahead exactly as it does from "Log meal",
            // Holo's overlay and all, just without the meal entry.
            setShowMakeMyRecipeLogConfirm(false);
            setMakeMyRecipeServingsValue(null);
            executeMakeMyRecipeDeduction(null);
          }}
          onConfirm={(loggedPortion) => {
            const portionsEaten = makeMyRecipeServingsValue ?? 1;
            setShowMakeMyRecipeLogConfirm(false);
            setMakeMyRecipeServingsValue(null);
            executeMakeMyRecipeDeduction(portionsEaten, loggedPortion);
          }}
        />

        <HoloScanLoadingOverlay
          visible={showMakeMyRecipeLoading}
          context="makeRecipe"
        />
        </SafeAreaProvider>
      </Modal>
    </AnimatedTabScreen>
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
    paddingHorizontal: layout.screenPaddingLarge,
    // SafeAreaView already handles the device inset (notch/Dynamic Island),
    // so only a small breathing room is needed above the header.
    paddingTop: spacing.md,
    paddingBottom: 200, // Extra padding for FAB button
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing['2xl'],
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  logo: {
    marginRight: spacing.md,
    transform: [{ scale: 0.92 }],
  },
  greetingWrapper: {
    flex: 1,
  },
  greetingTextContainer: {
    marginTop: -1,
  },
  kicker: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 2.5,
    marginBottom: spacing.xs / 2,
    fontWeight: '600',
    opacity: 0.85,
  },
  greeting: {
    ...textStyles.h3,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  greetingName: {
    ...textStyles.h3,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginTop: -2,
  },
  inventoryBack: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm, marginLeft: -spacing.sm },
  // Same placement as the Shopping List's daily bubble: inset from the left so it hangs off the Holo.
  dailyBubble: { position: 'absolute', left: layout.screenPaddingLarge + 28, right: layout.screenPaddingLarge, zIndex: 20, elevation: 20 },
  holoButton: {
    width: 53,
    height: 53,
    borderRadius: 26.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    overflow: 'visible', // Allow glow effects to be visible
  },
  scanCard: {
    marginBottom: spacing['2xl'],
    borderRadius: 24,
  },
  scanHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  scanPreview: {
    width: '100%',
    height: 180,
    marginBottom: spacing.md,
  },
  scanPreviewImage: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  boxOverlay: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#3fc5b7',
    borderRadius: 8,
    backgroundColor: 'rgba(63, 197, 183, 0.15)',
  },
  boxLabel: {
    ...textStyles.caption,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderTopLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  qtyWrapper: {
    alignItems: 'flex-end',
    gap: spacing.xs / 2,
    minWidth: 100,
  },
  qtyInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
    minWidth: 100,
  },
  locationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  locationChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  locationChipActive: {
    backgroundColor: '#32C0B5',
    borderColor: '#32C0B5',
  },
  holoEmoji: {
    fontSize: 24,
  },
  heroCard: {
    marginBottom: spacing.xl,
    borderRadius: 24,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  // The title never pushes the pills past the card's edge: it shrinks a little on one line, and the long-term one wraps to two lines at full size.
  heroHeading: {
    flex: 1,
    minWidth: 0,
    marginRight: spacing.sm,
  },
  heroTitle: {
    ...textStyles.h2,
    fontSize: 22,
  },
  heroSubtitle: {
    ...textStyles.body,
    fontSize: 14,
  },
  statusPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
  },
  statusPillText: {
    ...textStyles.caption,
    fontSize: 11,
    color: '#32C0B5',
  },
  heroStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  heroStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  heroStatNumber: {
    ...textStyles.h3,
    fontSize: 20,
    lineHeight: 24,
    textAlign: 'center',
  },
  heroStatLabel: {
    ...textStyles.caption,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    marginTop: spacing.xs / 2,
    textAlign: 'center',
  },
  segmentedControl: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    marginBottom: spacing.lg,
  },
  segmentButton: {
    flex: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  segmentLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    textAlign: 'center',
  },
  justAddedSegmentBadge: {
    position: 'absolute',
    top: 1,
    right: 3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  justAddedSegmentBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  justAddedSectionBadge: {
    position: 'absolute',
    bottom: 8,
    right: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    zIndex: 2,
  },
  justAddedSectionBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  categoryFavoriteButton: {
    padding: spacing.xs,
  },
  // Only mounted once the icon is tapped, so Home rests at its original height.
  searchField: {
    marginTop: spacing.md,
  },
  // Sits a touch inside the Add item button's height, centred against it, and
  // keeps its corner radius, surface and border from the field it expands into.
  searchToggle: {
    width: 44,
    height: 44,
    alignSelf: 'center',
    borderRadius: borderRadius.medium,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addItemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  addItemButtonSlot: {
    flex: 1,
  },
  // Takes the slot the category cards leave, with their spacing, so the rest of
  // the page does not move when the results appear.
  searchResultsContainer: {
    marginTop: spacing.lg,
    marginBottom: spacing.xl,
  },
  searchResultGroup: {
    marginBottom: spacing.lg,
  },
  searchShelfItemsContainer: {
    flexDirection: 'row',
    width: '100%',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  searchEmptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
  },
  searchEmptyText: {
    ...textStyles.body,
    fontSize: 14,
  },
  searchResultTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 4,
    marginBottom: spacing.sm,
  },
  searchResultTagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  shelvesContainer: {
    marginTop: spacing.lg,
    marginBottom: spacing.xl,
  },
  categoryButton: {
    flex: 1,
    width: '100%',
    alignItems: 'stretch',
    justifyContent: 'center',
  },
  categoryButtonDragging: {
    opacity: 0.9,
    transform: [{ scale: 1.02 }],
  },
  categoryTouchable: {
    flex: 1,
    width: '100%',
  },
  categoryCard: {
    borderRadius: 16,
    minHeight: 70,
    flex: 1,
    justifyContent: 'center',
  },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs / 2,
  },
  categoryHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  categoryHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dragHandleButton: {
    padding: spacing.xs,
    opacity: 0.6,
  },
  dragHandle: {
    opacity: 0.5,
  },
  categoryEmoji: {
    fontSize: 24,
    marginRight: spacing.sm,
    lineHeight: 24,
    textAlignVertical: 'center',
  },
  categoryEmojiImg: {
    width: SHELF_ICON_SIZE,
    height: SHELF_ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  categoryName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
    lineHeight: 20,
    textAlignVertical: 'center',
  },
  categoryStatusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  categoryCount: {
    ...textStyles.caption,
  },
  addItemContainer: {
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  addItemButton: {
    width: '100%',
  },
  // Delete bar styles
  deleteBarContainer: {
    marginBottom: spacing.md,
  },
  deleteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  deleteHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  deleteHeaderText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  undoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  undoText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  undoBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  undoBarText: {
    ...textStyles.body,
    fontSize: 14,
  },
  deleteItemsScroll: {
    marginBottom: spacing.sm,
  },
  deleteItemsScrollContainer: {
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  deleteItemChip: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 87, 87, 0.1)',
    borderRadius: 16,
    padding: spacing.sm,
    minWidth: 70,
    maxWidth: 90,
    borderWidth: 2,
  },
  deleteItemIconWrapper: {
    position: 'relative',
    marginBottom: spacing.xs,
  },
  deleteItemIcon: {
    fontSize: 32,
    lineHeight: 32,
  },
  deleteItemName: {
    ...textStyles.caption,
    fontSize: 11,
    textAlign: 'center',
    flex: 1,
  },
  deleteCheckBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.base,
    borderRadius: 16,
    gap: spacing.sm,
  },
  deleteBarButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing['2xl'],
    paddingVertical: spacing.base,
    borderRadius: 999,
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    elevation: 8,
  },
  fabText: {
    fontSize: 20,
    color: '#FFFFFF',
    marginRight: spacing.sm,
  },
  fabLabel: {
    color: '#FFFFFF',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '80%',
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  modalBlur: {
    padding: spacing.xl,
    borderRadius: 28,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
    minWidth: 0,
  },
  modalHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  modalTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
  },
  modalCloseButton: {
    padding: spacing.xs,
  },
  modalItemCheckbox: {
    padding: spacing.xs,
  },
  modalEmptyState: {
    alignItems: 'center',
    paddingVertical: spacing['2xl'],
  },
  modalEmptyTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  modalEmptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
  modalItemsList: {
    maxHeight: 350,
  },
  modalSectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  modalItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 16,
    marginBottom: spacing.sm,
  },
  // Name and days both size from their text and shrink together, so a long
  // name keeps room for whole words and the days label wraps instead.
  modalItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexGrow: 1,
    flexShrink: 1,
  },
  modalItemIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalItemInfo: {
    flexGrow: 1,
    flexShrink: 1,
    marginRight: spacing.sm,
  },
  modalItemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 2,
  },
  modalItemQuantity: {
    ...textStyles.caption,
    fontSize: 13,
  },
  modalItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '45%',
  },
  modalItemDays: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    flexShrink: 1,
  },
  deleteButton: {
    padding: spacing.xs,
    marginLeft: spacing.xs,
  },
  modalFooter: {
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
  },
  modalButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  // Make My Recipe Modal styles (matching Recipe Detail preview)
  makeMyRecipeFullContainer: {
    flex: 1,
    position: 'relative',
  },
  makeMyRecipeSafeArea: {
    flex: 1,
  },
  makeMyRecipeGlow: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    opacity: 0.55,
  },
  makeMyRecipeGlowTop: {
    top: -40,
    right: -80,
  },
  makeMyRecipeGlowBottom: {
    bottom: -120,
    left: -60,
  },
  makeMyRecipeGlowLight: {
    backgroundColor: 'rgba(166, 245, 232, 0.55)',
  },
  makeMyRecipeGlowLightSoft: {
    backgroundColor: 'rgba(126, 183, 191, 0.35)',
  },
  makeMyRecipeGlowDark: {
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
  },
  makeMyRecipeGlowDarkSoft: {
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
  },
  makeMyRecipeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  makeMyRecipeCloseBtn: {
    padding: spacing.xs,
  },
  makeMyRecipeTitle: {
    ...textStyles.h2,
    fontSize: 20,
    flex: 1,
    textAlign: 'center',
  },
  makeMyRecipeSelectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  makeMyRecipeSelectAllText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 15,
  },
  makeMyRecipeScrollView: {
    flex: 1,
  },
  makeMyRecipeScrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing['4xl'],
  },
  makeMyRecipeFormCard: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  makeMyRecipeItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    minHeight: 68,
  },
  makeMyRecipeCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    marginTop: 2,
  },
  makeMyRecipeItemContent: {
    flex: 1,
    minWidth: 0,
  },
  makeMyRecipeItemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.xs,
  },
  makeMyRecipeTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  makeMyRecipeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
    gap: 4,
  },
  makeMyRecipeTagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  makeMyRecipeEditButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  makeMyRecipeQtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  makeMyRecipeQtyPill: {
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
  },
  makeMyRecipeQtyPillText: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 1,
  },
  makeMyRecipeQtyStockText: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  // Nutrition block in the expanded panel — minimal monochrome styling,
  // separated from surrounding content by hairline dividers only.
  makeMyRecipeNutritionBlock: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 20,
  },
  makeMyRecipeNutritionTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  makeMyRecipeKcalValue: {
    fontSize: 17,
    fontWeight: '600',
  },
  makeMyRecipeKcalUnit: {
    fontSize: 13,
    fontWeight: '400',
  },
  makeMyRecipeMacroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
  },
  makeMyRecipeMacroValue: {
    fontSize: 17,
    fontWeight: '600',
  },
  makeMyRecipeMacroLabel: {
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 1.2,
  },
  nutritionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nutritionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: spacing.md,
  },
  nutritionInfoIcon: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nutritionInfoIconText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  nutritionInfoOverlay: {
    flex: 1,
  },
  nutritionInfoTooltip: {
    position: 'absolute',
    left: spacing.lg,
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.35)',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  nutritionInfoClip: {
    borderRadius: 15,
    overflow: 'hidden',
  },
  nutritionInfoInner: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  nutritionInfoText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  macroCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  makeMyRecipeExpandedInfo: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginLeft: 50,
    marginRight: spacing.xs,
    marginBottom: spacing.sm,
  },
  makeMyRecipeInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  makeMyRecipeInfoLabel: {
    ...textStyles.caption,
    fontSize: 13,
  },
  makeMyRecipeInfoValue: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  makeMyRecipeReplaceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderRadius: 14,
    gap: spacing.xs,
  },
  makeMyRecipeReplaceButtonText: {
    ...textStyles.body,
    fontSize: 13,
    fontWeight: '600',
  },
  makeMyRecipeSaveButtonContainer: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  makeMyRecipeSaveButton: {
    width: '100%',
  },
  // Quick Edit Popup styles (for preview)
  previewPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  previewQuickEditKeyboardAvoid: {
    flex: 1,
  },
  previewQuickEditContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingTop: spacing.lg,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  previewQuickEditContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  previewQuickEditTitle: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  previewQuickEditQuantityRow: {
    gap: spacing.md,
  },
  previewQuickEditInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 18,
    fontWeight: '600',
    minHeight: 52,
  },
  previewQuickEditUnitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  previewQuickEditUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  previewQuickEditUnitText: {
    ...textStyles.caption,
    fontSize: 14,
    fontWeight: '500',
  },
  previewQuickEditDoneBtn: {
    marginTop: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  previewQuickEditDoneText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  previewQuickEditChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewQuickEditCategoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  previewQuickEditCategoryText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  previewQuickEditLocationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewQuickEditLocationBtn: {
    flex: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: 14,
    minHeight: 44,
    gap: 4,
  },
  previewQuickEditLocationLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Emoji Picker styles (for preview)
  previewEmojiOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  previewEmojiContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
  },
  previewEmojiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  previewEmojiTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  previewEmojiHeaderText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  // Product Picker styles (for preview)
  previewProductPickerContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: spacing.xl + 34,
    maxHeight: '65%',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  previewProductPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  previewProductPickerSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.base,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
  },
  previewProductPickerSearchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
    margin: 0,
    height: 36,
    includeFontPadding: false,
  },
  previewProductPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 17,
    flex: 1,
    textAlign: 'center',
  },
  previewProductPickerCancelButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    minWidth: 70,
  },
  previewProductPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
  },
  previewProductPickerScrollView: {
    maxHeight: 350,
  },
  previewProductPickerList: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    paddingBottom: spacing['2xl'],
  },
  previewProductPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: 16,
    backgroundColor: 'rgba(50, 192, 181, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.1)',
    minHeight: 64,
  },
  previewProductPickerItemContent: {
    flex: 1,
    minWidth: 0,
  },
  previewProductPickerItemName: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  previewProductPickerItemInfo: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: 3,
  },
  previewPickerCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  previewPickerCategoryTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  // Inline Editor styles (for preview)
  previewInlineEditorSafeArea: {
    flex: 1,
  },
  previewInlineEditorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  previewInlineEditorCloseBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewInlineEditorTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  previewInlineEditorSaveBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  previewInlineEditorSaveText: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  previewInlineEditorContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing['2xl'],
  },
  previewInlineEditorCard: {
    borderRadius: 24,
  },
  previewInlineEditorField: {
    marginBottom: spacing.lg,
  },
  previewInlineEditorLabel: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  previewInlineEditorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  previewInlineEditorEmojiBtn: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewInlineEditorInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 15,
    minHeight: 52,
  },
  previewInlineEditorNameInput: {
    flex: 1,
  },
  previewInlineEditorRow: {
    flexDirection: 'row',
  },
  previewInlineEditorUnitPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  previewInlineEditorUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  previewInlineEditorUnitText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  previewInlineEditorSegmented: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewInlineEditorSegmentBtn: {
    flex: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Platform.OS === 'android' ? 12 : spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: 'transparent',
    minHeight: Platform.OS === 'android' ? 44 : 40,
  },
  previewInlineEditorSegmentLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  previewInlineEditorCategoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewInlineEditorCategoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    flexShrink: 1,
  },
  previewInlineEditorCategoryText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  // Recently Deleted link
  recentlyDeletedLink: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.lg,
    marginBottom: spacing.xl,
    gap: spacing.sm,
  },
  recentlyDeletedLinkText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  recentlyDeletedBadge: {
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  recentlyDeletedBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
