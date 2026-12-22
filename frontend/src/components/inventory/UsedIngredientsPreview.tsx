/**
 * Used Ingredients preview: the full-screen list of products about to leave
 * the fridge — select all, per-row chips with quick edits, expand, the inline
 * editor, the product picker, and the two actions "Keep rest in Just Used" and
 * "Remove completely". Shared by the recipe page and Update inventory; the
 * caller owns the rows, the selection and what the two buttons do. Edits here
 * change the preview only, never the fridge.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Platform, TextInput as RNTextInput } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { AdjustServingsSheet } from '@/components/ui/AdjustServingsSheet';
import { EmojiPicker } from '@/components/EmojiPicker/EmojiPicker';
import type { EmojiEntry } from '@/lib/emoji/emojiManifest';
import { getProductIcon } from '@/utils/productIcons';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation, getCanonicalKey } from '@/hooks/useProductTranslation';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { filterInventoryCandidates, type FamilyAwareInventoryItem } from '@/utils/familyAwareInventory';
import { getInventoryItemSection } from '@/data/manualAddSuggestions';
import { applyQuantityEdit } from '@/utils/usedIngredientsEdit';
import { MAX_SERVINGS, MIN_SERVINGS, amountPicks, isCountUnit, parseAmount, scaleRows } from '@/utils/usedIngredientAmounts';
import {
  EDIT_FRIDGE_CATEGORIES,
  EDIT_LOCATION_OPTIONS,
  EDIT_PANTRY_CATEGORIES,
  IMPERIAL_UNITS,
  METRIC_UNITS,
  PICKER_GRID_GAP,
  PICKER_ITEM_WIDTH,
  PICKER_SECTION_CONFIGS,
  resolvePickUnit,
  useApproxPiecesHint,
} from './usedIngredientsConfig';

export interface UsedIngredientRow {
  id: string;
  ingredientName: string;
  // May be another member's product: it keeps the shared id prefix and its
  // group, which is what routes the deduction to the owner and gates it on
  // the delete permission.
  inventoryItem: FamilyAwareInventoryItem;
  /** The amount used, shown on the row's first chip; falls back to the stock. */
  recipeQuantity?: number;
  recipeUnit?: string;
}

export interface UsedIngredientsPreviewProps {
  visible: boolean;
  onClose: () => void;
  items: UsedIngredientRow[];
  setItems: Dispatch<SetStateAction<UsedIngredientRow[]>>;
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  /** What "+" and "Replace" can pick from. */
  candidates: FamilyAwareInventoryItem[];
  busy: boolean;
  onKeep: () => void;
  onRemove: () => void;
  /** Label of the used amount in the expanded row; "Recipe needs" by default. */
  neededLabel?: string;
  busyText?: string;
  /** Opens "+" the first time the preview shows (Update inventory → Manually). */
  openPickerOnShow?: boolean;
  /** The "N servings ▾" chip and per-row amount quick picks (Update inventory, a cooked recipe). */
  servingControls?: boolean;
  /** Servings the rows' amounts are for when the preview opens: the recipe's, else 1. */
  initialServings?: number;
  /** "Add more" by Voice, Photo or Manually (the "+" picker when not given). */
  onAddMore?: { voice: () => void; photo: () => void; manual?: () => void };
}

export const UsedIngredientsPreview: React.FC<UsedIngredientsPreviewProps> = ({
  visible,
  onClose,
  items,
  setItems,
  selected,
  setSelected,
  candidates,
  busy,
  onKeep,
  onRemove,
  neededLabel,
  busyText,
  openPickerOnShow,
  servingControls,
  initialServings,
  onAddMore,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isDark = colors.scheme === 'dark';
  const { formatWithUnit, isImperial, translateUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);
  const getApproxPiecesHint = useApproxPiecesHint();

  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [servings, setServings] = useState(() => Math.max(MIN_SERVINGS, Math.round(initialServings ?? MIN_SERVINGS)));
  const [showServings, setShowServings] = useState(false);
  // The row whose quick picks are open, and the amount each row's picks centre on.
  const [pickRowId, setPickRowId] = useState<string | null>(null);
  const [pickBase, setPickBase] = useState<Record<string, number>>({});
  const [pickCustom, setPickCustom] = useState<Record<string, string>>({});
  const chipOff = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [productPickerSearch, setProductPickerSearch] = useState('');
  const [editingMatchIndex, setEditingMatchIndex] = useState<number | null>(null);
  const [productPickerMode, setProductPickerMode] = useState<'replace' | 'add'>('replace');
  const [pickerActiveSection, setPickerActiveSection] = useState<string | null>(null);
  // Amount-adjustment step shown after a product is tapped in the picker
  const [pendingPickItem, setPendingPickItem] = useState<FamilyAwareInventoryItem | null>(null);
  const [pendingPickQty, setPendingPickQty] = useState('');
  const [pendingPickUnit, setPendingPickUnit] = useState('pcs');
  // Selects the old amount on open so typing immediately overwrites it
  const [pendingPickSel, setPendingPickSel] = useState<{ start: number; end: number } | undefined>(undefined);

  // Inline item editor state (replaces navigation to ItemDetail)
  const [showInlineEditor, setShowInlineEditor] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmoji, setEditEmoji] = useState<string | null>(null);
  const [editQuantity, setEditQuantity] = useState('1');
  const [editUnit, setEditUnit] = useState('pcs');
  const [editLocation, setEditLocation] = useState<string>('fridge');
  const [editCategory, setEditCategory] = useState('');
  const [showEditEmojiPicker, setShowEditEmojiPicker] = useState(false);

  // Quick inline edit popup state (tap a tag to edit just that field)
  const [quickEditField, setQuickEditField] = useState<'quantity' | 'category' | 'location' | 'emoji' | null>(null);
  const [quickEditIdx, setQuickEditIdx] = useState<number | null>(null);

  const changeServings = useCallback(
    (next: number) => {
      if (next === servings) return;
      setItems((prev) => scaleRows(prev, servings, next));
      setServings(next);
      setPickBase({});
      setPickCustom({});
    },
    [servings, setItems]
  );

  const toggleAmountPicks = useCallback((row: UsedIngredientRow) => {
    setPickRowId((cur) => (cur === row.id ? null : row.id));
    const shown = row.recipeQuantity != null && row.recipeUnit ? row.recipeQuantity : row.inventoryItem.quantity;
    setPickBase((b) => (row.id in b ? b : { ...b, [row.id]: shown }));
  }, []);

  const setRowAmount = useCallback(
    (idx: number, amount: number) => {
      setItems((prev) =>
        prev.map((r, i) =>
          i === idx ? { ...r, recipeQuantity: amount, recipeUnit: r.recipeQuantity != null && r.recipeUnit ? r.recipeUnit : r.inventoryItem.unit } : r
        )
      );
    },
    [setItems]
  );

  // Open product picker to add a new product from inventory
  const handleOpenAddProductPicker = useCallback(() => {
    setEditingMatchIndex(null);
    setProductPickerMode('add');
    setPickerActiveSection(null);
    setShowProductPicker(true);
  }, []);

  const pickerOpenedOnShow = useRef(false);
  useEffect(() => {
    if (visible && openPickerOnShow && !pickerOpenedOnShow.current) {
      pickerOpenedOnShow.current = true;
      handleOpenAddProductPicker();
    }
  }, [visible, openPickerOnShow, handleOpenAddProductPicker]);

  // Toggle ingredient selection by item ID
  const handleToggleIngredient = useCallback((itemId: string) => {
    setSelected((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  }, []);

  // Select/deselect all ingredients
  const handleSelectAllIngredients = useCallback(() => {
    if (selected.size === items.length) {
      setSelected(new Set());
    } else {
      const allSelected = new Set<string>();
      items.forEach((item) => {
        allSelected.add(item.id);
      });
      setSelected(allSelected);
    }
  }, [items, selected.size]);

  // Toggle expanded item for editing
  const handleToggleExpand = useCallback((itemId: string) => {
    setExpandedItemId((prev) => (prev === itemId ? null : itemId));
  }, []);


  // Open product picker to replace an item
  const handleOpenProductPicker = useCallback((matchIndex: number) => {
    setEditingMatchIndex(matchIndex);
    setProductPickerMode('replace');
    setPickerActiveSection(null);
    setShowProductPicker(true);
  }, []);

  // Replace matched item with a different inventory item
  const handleReplaceProduct = useCallback((newInventoryItem: FamilyAwareInventoryItem) => {
    if (editingMatchIndex === null) return;

    setItems((prev) => {
      const newItems = [...prev];
      const oldItem = newItems[editingMatchIndex];
      
      // Update selection - remove old, add new
      setSelected((prevSelected) => {
        const newSelected = new Set(prevSelected);
        newSelected.delete(oldItem.id);
        newSelected.add(newInventoryItem.id);
        return newSelected;
      });

      newItems[editingMatchIndex] = {
        ...oldItem,
        id: newInventoryItem.id,
        inventoryItem: newInventoryItem,
      };
      // Drop any duplicate entry that already referenced this item elsewhere.
      return newItems.filter(
        (m, idx) => idx === editingMatchIndex || m.id !== newInventoryItem.id
      );
    });

    setShowProductPicker(false);
    setProductPickerSearch('');
    setEditingMatchIndex(null);
  }, [editingMatchIndex]);

  // Add a new product from inventory to the used ingredients list
  const handleAddProduct = useCallback((newInventoryItem: FamilyAwareInventoryItem) => {
    setItems((prev) => {
      // Avoid duplicates: if the item is already in the list, keep it as-is.
      if (prev.some((m) => m.id === newInventoryItem.id)) return prev;
      return [
        ...prev,
        {
          id: newInventoryItem.id,
          ingredientName: getTranslatedName(newInventoryItem.name),
          inventoryItem: { ...newInventoryItem },
          // The amount chosen in the picker is the amount used.
          recipeQuantity: newInventoryItem.quantity,
          recipeUnit: newInventoryItem.unit,
        },
      ];
    });
    setSelected((prevSelected) => {
      const newSelected = new Set(prevSelected);
      newSelected.add(newInventoryItem.id);
      return newSelected;
    });
    setShowProductPicker(false);
    setProductPickerSearch('');
  }, [getTranslatedName]);

  // Step 1: tap a product in the picker → open the amount-adjustment step
  const pickUnitFor = useCallback(
    (invItem: FamilyAwareInventoryItem): string => resolvePickUnit(invItem, isImperial),
    [isImperial],
  );

  const handlePickProductForAmount = useCallback((invItem: FamilyAwareInventoryItem) => {
    const qty = String(invItem.quantity ?? 1);
    setPendingPickItem(invItem);
    setPendingPickQty(qty);
    setPendingPickUnit(pickUnitFor(invItem));
    setPendingPickSel({ start: 0, end: qty.length });
  }, [pickUnitFor]);

  // Step 2: confirm the chosen amount → apply replace/add with that amount
  const handleConfirmPickAmount = useCallback(() => {
    if (!pendingPickItem) return;
    const adjustedItem = {
      ...pendingPickItem,
      quantity: parseFloat(pendingPickQty) || 1,
      unit: pendingPickUnit,
    };
    if (productPickerMode === 'add') {
      handleAddProduct(adjustedItem);
    } else {
      handleReplaceProduct(adjustedItem);
    }
    setPendingPickItem(null);
  }, [pendingPickItem, pendingPickQty, pendingPickUnit, productPickerMode, handleAddProduct, handleReplaceProduct]);

  // Open inline editor for an inventory item (replaces navigating to ItemDetail)
  const handleOpenInlineEditor = useCallback((matched: UsedIngredientRow) => {
    const item = matched.inventoryItem;
    setEditingItemId(matched.id);
    setEditName(getTranslatedName(item.name));
    setEditEmoji(item.emoji || null);
    setEditQuantity(String(item.quantity));
    setEditUnit(item.unit || 'pcs');
    setEditLocation(item.location || 'fridge');
    setEditCategory(item.category || '');
    setShowInlineEditor(true);
  }, [getTranslatedName]);

  // Save inline edit locally only (preview state, not the actual inventory)
  const handleSaveInlineEdit = useCallback(() => {
    if (!editingItemId) return;
    setItems((prev) =>
      prev.map((m) => {
        if (m.id !== editingItemId) return m;
        return {
          ...m,
          inventoryItem: {
            ...m.inventoryItem,
            name: editName,
            emoji: editEmoji,
            quantity: parseFloat(editQuantity) || 1,
            unit: editUnit,
            location: editLocation as 'fridge' | 'freezer' | 'pantry' | 'longTerm',
            category: editCategory,
          },
        };
      })
    );
    setShowInlineEditor(false);
    setEditingItemId(null);
  }, [editingItemId, editName, editEmoji, editQuantity, editUnit, editLocation, editCategory]);

  const editAvailableCategories = editLocation === 'pantry' || editLocation === 'longTerm'
    ? EDIT_PANTRY_CATEGORIES
    : EDIT_FRIDGE_CATEGORIES;

  const EDIT_UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;

  const getEditUnitLabel = useCallback((unit: string) => {
    if (translateUnit) return translateUnit(unit);
    return t(`inventory.units.${unit}`, { defaultValue: unit });
  }, [translateUnit, t]);

  // Open quick-edit popup for a specific field by tapping a tag
  const handleQuickEdit = useCallback((idx: number, field: 'quantity' | 'category' | 'location' | 'emoji') => {
    const matched = items[idx];
    const item = matched?.inventoryItem;
    if (!item) return;
    setQuickEditIdx(idx);
    setQuickEditField(field);
    // Pre-fill edit fields to match what the preview row shows
    // (prefer the recipe quantity/unit, fall back to the inventory item)
    const usesRecipe = matched.recipeQuantity != null && !!matched.recipeUnit;
    setEditQuantity(String(usesRecipe ? matched.recipeQuantity : item.quantity));
    setEditUnit((usesRecipe ? matched.recipeUnit : item.unit) || 'pcs');
    setEditCategory(item.category || '');
    setEditLocation(item.location || 'fridge');
    setEditEmoji(item.emoji || null);
    setEditName(getTranslatedName(item.name));
  }, [items, getTranslatedName]);

  // Apply a quick-edit change to a single field (local only)
  const applyQuickEdit = useCallback((field: string, value: any) => {
    if (quickEditIdx === null) return;
    setItems((prev) =>
      prev.map((m, i) => {
        if (i !== quickEditIdx) return m;
        return {
          ...m,
          inventoryItem: { ...m.inventoryItem, [field]: value },
        };
      })
    );
  }, [quickEditIdx]);

  const closeQuickEdit = useCallback(() => {
    setQuickEditField(null);
    setQuickEditIdx(null);
  }, []);

  // Group inventory items for the product picker by category (product type).
  // Same scope as the availability check, so a product the recipe reported as
  // being in the kitchen can always be picked here as well.
  const groupedPickerItems = useMemo(() => {
    const filtered = filterInventoryCandidates(
      candidates,
      productPickerSearch,
      getTranslatedName,
    );

    const itemsBySection = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const section = getInventoryItemSection(item.category, getCanonicalKey(item.name), item.name) ?? 'other';
      if (!itemsBySection.has(section)) {
        itemsBySection.set(section, []);
      }
      itemsBySection.get(section)!.push(item);
    }

    const groups: Array<{
      categoryKey: string;
      categoryLabel: string;
      categoryIcon: string;
      items: typeof filtered;
    }> = [];

    for (const config of PICKER_SECTION_CONFIGS) {
      const sectionItems = itemsBySection.get(config.key);
      if (!sectionItems || sectionItems.length === 0) continue;
      groups.push({
        categoryKey: config.key,
        categoryLabel: t(config.nameKey),
        categoryIcon: config.icon,
        items: sectionItems,
      });
    }

    return groups;
  }, [candidates, productPickerSearch, getTranslatedName, t]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => onClose()}
    >
      <SafeAreaProvider>
      <View style={styles.modalFullContainer}>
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

        <View style={[styles.modalGlow, styles.modalGlowTop, isDark ? styles.modalGlowDark : styles.modalGlowLight]} />
        <View style={[styles.modalGlow, styles.modalGlowBottom, isDark ? styles.modalGlowDarkSoft : styles.modalGlowLightSoft]} />

        <SafeAreaView style={styles.modalSafeArea} edges={['top', 'left', 'right', 'bottom']}>
          <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

          {/* Header */}
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => onClose()}
              style={styles.modalCloseButton}
            >
              <Ionicons name="close" size={28} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.modalHeaderTitle, { color: colors.text }]}>
              {t('recipeDetailScreen.usedIngredientsTitle', 'Used Ingredients')}
            </Text>
            <TouchableOpacity
              onPress={handleOpenAddProductPicker}
              style={styles.modalCloseButton}
            >
              <Ionicons name="add-circle" size={28} color={colors.deepTurquoise} />
            </TouchableOpacity>
          </View>

          {/* Select All, and with servingControls the servings chip beside it */}
          <View style={servingControls ? styles.selectAllRow : undefined}>
            <TouchableOpacity
              onPress={handleSelectAllIngredients}
              style={styles.modalSelectAllButton}
            >
              <Ionicons
                name={selected.size === items.length ? 'checkbox' : 'checkbox-outline'}
                size={20}
                color={colors.deepTurquoise}
              />
              <Text style={[styles.modalSelectAllText, { color: colors.deepTurquoise }]}>
                {selected.size === items.length
                  ? t('recipeDetailScreen.deselectAll', 'Deselect All')
                  : t('recipeDetailScreen.selectAll', 'Select All')}{' '}
                ({selected.size}/{items.length})
              </Text>
            </TouchableOpacity>
            {servingControls ? (
              <TouchableOpacity
                onPress={() => setShowServings(true)}
                style={[styles.amountChip, styles.servingsChip, { backgroundColor: chipOff }]}
                accessibilityRole="button"
                testID="used-servings"
              >
                <Text style={[styles.amountChipText, { color: colors.text }]}>
                  {`${t('recipeDetailScreen.servingsCount', { count: servings })} ▾`}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Items List */}
          <ScrollView
            style={styles.modalScrollView}
            contentContainerStyle={styles.modalContent}
            showsVerticalScrollIndicator={false}
          >
            <Card style={styles.modalFormCard} padding={spacing.lg}>
              {items.map((matched, idx) => {
                const isSelected = selected.has(matched.id);
                const item = matched.inventoryItem;
                const productEmoji = getProductIcon(item.name, item.category);
                const isExpanded = expandedItemId === matched.id;

                // Format category - use proper mapping for translation keys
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
                    [INVENTORY_CATEGORIES.JUST_USED]: 'home.categories.justUsed',
                    [INVENTORY_CATEGORIES.OTHER]: 'home.categories.other',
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

                // Format location
                const formatLocation = (location: string | undefined): string => {
                  const loc = location || 'fridge';
                  const locationKey = `inventory.locations.${loc}` as any;
                  return t(locationKey, loc);
                };

                // Get location emoji
                const getLocationEmoji = (location: string | undefined): string => {
                  switch (location) {
                    case 'freezer': return '❄️';
                    case 'pantry': return '🗄️';
                    case 'longTerm': return '📦';
                    default: return '🧊';
                  }
                };

                // Format expiry date
                const formatExpiryDate = (dateString: string | null | undefined): string | null => {
                  if (!dateString) return null;
                  const date = new Date(dateString);
                  const day = date.getDate();
                  const month = date.getMonth();
                  const monthKey = `common.months.${month}` as any;
                  const monthName = t(monthKey, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]);
                  return `${day} ${monthName}`;
                };

                // Check if expiring soon (within 3 days)
                const isExpiringSoon = item.expiration_date
                  ? new Date(item.expiration_date).getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000
                  : false;

                return (
                  <View key={`${matched.id}-${idx}`}>
                    <View
                      style={[
                        styles.modalItemRow,
                        idx < items.length - 1 && !isExpanded && {
                          borderBottomWidth: 1,
                          borderBottomColor: colors.divider,
                        },
                      ]}
                    >
                      {/* Checkbox - tappable */}
                      <TouchableOpacity
                        onPress={() => handleToggleIngredient(matched.id)}
                        style={[
                          styles.modalCheckbox,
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
                      <TouchableOpacity onPress={() => handleQuickEdit(idx, 'emoji')} activeOpacity={0.7}>
                        <HoloEmoji emoji={productEmoji} name={item.name} size={38} />
                      </TouchableOpacity>

                      {/* Content */}
                      <View style={styles.modalItemContent}>
                        <TouchableOpacity onPress={() => handleToggleIngredient(matched.id)} activeOpacity={0.7}>
                          <Text style={[styles.modalItemName, { color: colors.text }]} numberOfLines={1}>
                            {getTranslatedName(item.name)}
                          </Text>
                        </TouchableOpacity>

                        {/* Tags - each tappable for quick edit */}
                        <View style={styles.modalTagsRow}>
                          {/* Quantity - tappable */}
                          <TouchableOpacity
                            onPress={() => (servingControls ? toggleAmountPicks(matched) : handleQuickEdit(idx, 'quantity'))}
                            activeOpacity={0.7}
                            testID={`used-amount-${idx}`}
                          >
                            <View style={styles.modalTag}>
                              <Text style={[styles.modalTagText, { color: colors.deepTurquoise }]}>
                                {matched.recipeQuantity != null && matched.recipeUnit
                                  ? formatWithUnit(matched.recipeQuantity, matched.recipeUnit)
                                  : formatWithUnit(item.quantity, item.unit)}
                                {servingControls ? ' ▾' : ''}
                              </Text>
                            </View>
                          </TouchableOpacity>

                          {/* Approximate piece-count hint (display only) */}
                          {(() => {
                            const usesRecipe = matched.recipeQuantity != null && !!matched.recipeUnit;
                            const hint = getApproxPiecesHint(
                              item.name,
                              usesRecipe ? matched.recipeQuantity : item.quantity,
                              usesRecipe ? matched.recipeUnit : item.unit
                            );
                            return hint ? (
                              <Text style={[styles.modalPiecesHint, { color: colors.textSecondary }]}>
                                {hint}
                              </Text>
                            ) : null;
                          })()}

                          {/* Category - tappable */}
                          <TouchableOpacity onPress={() => handleQuickEdit(idx, 'category')} activeOpacity={0.7}>
                            <View style={[styles.modalTag, { backgroundColor: isDark ? 'rgba(255, 215, 0, 0.12)' : 'rgba(255, 215, 0, 0.15)' }]}>
                              <Text style={[styles.modalTagText, { color: colors.goldDark || '#B8860B' }]}>
                                {formatCategory(item.category)}
                              </Text>
                            </View>
                          </TouchableOpacity>

                          {/* Location - tappable */}
                          <TouchableOpacity onPress={() => handleQuickEdit(idx, 'location')} activeOpacity={0.7}>
                            <View style={[styles.modalTag, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)' }]}>
                              <HoloEmoji emoji={getLocationEmoji(item.location)} size={18} />
                              <Text style={[styles.modalTagText, { color: colors.textSecondary }]}>
                                {formatLocation(item.location)}
                              </Text>
                            </View>
                          </TouchableOpacity>

                          {/* Expiry Date */}
                          {item.expiration_date && (
                            <View style={[styles.modalTag, { backgroundColor: isExpiringSoon ? 'rgba(255, 107, 107, 0.15)' : 'rgba(50, 192, 181, 0.12)' }]}>
                              <Ionicons name="calendar-outline" size={10} color={isExpiringSoon ? '#FF6B6B' : colors.deepTurquoise} />
                              <Text style={[styles.modalTagText, { color: isExpiringSoon ? '#FF6B6B' : colors.deepTurquoise }]}>
                                {formatExpiryDate(item.expiration_date)}
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Update inventory: Less · Used · More · Other amount, like "Your meal" */}
                        {servingControls && pickRowId === matched.id ? (() => {
                          const unit = matched.recipeQuantity != null && matched.recipeUnit ? matched.recipeUnit : item.unit;
                          const shown = matched.recipeQuantity != null && matched.recipeUnit ? matched.recipeQuantity : item.quantity;
                          const base = pickBase[matched.id] ?? shown;
                          const custom = pickCustom[matched.id] ?? '';
                          const count = isCountUnit(unit);
                          const label = (key: 'less' | 'used' | 'more') =>
                            key === 'used' ? t('updateInventory.usedLabel') : key === 'less' ? (count ? '−1' : '−25 %') : count ? '+1' : '+25 %';
                          return (
                            <View style={styles.amountPickRow} testID={`used-picks-${idx}`}>
                              {amountPicks(base, unit).map((c) => {
                                const on = shown === c.amount && !custom;
                                return (
                                  <TouchableOpacity
                                    key={c.key}
                                    onPress={() => {
                                      setPickCustom((m) => ({ ...m, [matched.id]: '' }));
                                      setRowAmount(idx, c.amount);
                                    }}
                                    style={[styles.amountChip, { backgroundColor: on ? colors.deepTurquoise : chipOff }]}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: on }}
                                    testID={`used-pick-${idx}-${c.key}`}
                                  >
                                    <Text style={[styles.amountChipText, { color: on ? '#FFFFFF' : colors.text }]}>
                                      {`${label(c.key)} · ${formatWithUnit(c.amount, unit)}`}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                              <View style={[styles.amountCustomChip, { backgroundColor: custom ? colors.deepTurquoise : chipOff }]}>
                                <RNTextInput
                                  value={custom}
                                  onChangeText={(txt) => {
                                    setPickCustom((m) => ({ ...m, [matched.id]: txt }));
                                    const n = parseAmount(txt);
                                    if (n) setRowAmount(idx, n);
                                  }}
                                  keyboardType="decimal-pad"
                                  placeholder={t('food.custom_grams')}
                                  placeholderTextColor={colors.textTertiary}
                                  style={[styles.amountCustomInput, { color: custom ? '#FFFFFF' : colors.text }]}
                                  accessibilityLabel={t('food.custom_grams')}
                                  testID={`used-pick-${idx}-custom`}
                                />
                              </View>
                            </View>
                          );
                        })() : null}
                      </View>

                      {/* Expand/Collapse button */}
                      <TouchableOpacity
                        onPress={() => handleToggleExpand(matched.id)}
                        style={styles.modalExpandButton}
                      >
                        <Ionicons
                          name={isExpanded ? 'chevron-up' : 'chevron-down'}
                          size={22}
                          color={colors.deepTurquoise}
                        />
                      </TouchableOpacity>

                      {/* Edit button - open inline editor modal */}
                      <TouchableOpacity
                        onPress={() => handleOpenInlineEditor(matched)}
                        style={styles.modalEditButton}
                      >
                        <Ionicons
                          name="create-outline"
                          size={20}
                          color={colors.deepTurquoise}
                        />
                      </TouchableOpacity>
                    </View>

                    {/* Expanded Info */}
                    {isExpanded && (
                      <View style={[styles.modalExpandedInfo, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)' }]}>
                        {/* Recipe needs */}
                        <View style={styles.modalInfoRow}>
                          <Text style={[styles.modalInfoLabel, { color: colors.textSecondary }]}>
                            {neededLabel ?? t('recipeDetailScreen.recipeNeeds', 'Recipe needs')}:
                          </Text>
                          <Text style={[styles.modalInfoValue, { color: colors.text }]}>
                            {matched.recipeQuantity && matched.recipeUnit
                              ? formatWithUnit(matched.recipeQuantity, matched.recipeUnit)
                              : t('recipeDetailScreen.notSpecified', 'Not specified')}
                          </Text>
                        </View>

                        {/* You have (in fridge) */}
                        <View style={styles.modalInfoRow}>
                          <Text style={[styles.modalInfoLabel, { color: colors.textSecondary }]}>
                            {t('recipeDetailScreen.youHaveInFridge', 'You have')}:
                          </Text>
                          <Text style={[styles.modalInfoValue, { color: colors.fresh }]}>
                            {formatWithUnit(item.quantity, item.unit)}
                          </Text>
                        </View>

                        {/* Expiry date */}
                        {item.expiration_date && (
                          <View style={styles.modalInfoRow}>
                            <Text style={[styles.modalInfoLabel, { color: colors.textSecondary }]}>
                              {t('recipeDetailScreen.expiresOn', 'Expires')}:
                            </Text>
                            <Text style={[styles.modalInfoValue, { color: isExpiringSoon ? '#FF6B6B' : colors.text }]}>
                              {formatExpiryDate(item.expiration_date)}
                            </Text>
                          </View>
                        )}

                        {/* Replace product button only */}
                        <TouchableOpacity
                          style={[
                            styles.modalReplaceButton, 
                            { 
                              borderColor: colors.deepTurquoise,
                              backgroundColor: isDark ? 'rgba(0, 206, 201, 0.1)' : 'rgba(0, 206, 201, 0.08)',
                            }
                          ]}
                          onPress={() => handleOpenProductPicker(idx)}
                        >
                          <Ionicons name="swap-horizontal" size={18} color={colors.deepTurquoise} />
                          <Text style={[styles.modalReplaceButtonText, { color: colors.deepTurquoise }]}>
                            {t('recipeDetailScreen.replaceProduct', 'Replace with different product')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {/* Divider after expanded */}
                    {isExpanded && idx < items.length - 1 && (
                      <View style={{ borderBottomWidth: 1, borderBottomColor: colors.divider }} />
                    )}
                  </View>
                );
              })}
            </Card>

            {servingControls && onAddMore ? (
              <View testID="used-add-more">
                <Text style={[styles.addMoreTitle, { color: colors.textTertiary }]}>
                  {t('updateInventory.addMore').toUpperCase()}
                </Text>
                <View style={styles.addMoreRow}>
                  {([
                    { key: 'voice', icon: 'mic-outline', label: t('inventory.methodSelection.voiceTitle'), onPress: onAddMore.voice },
                    { key: 'photo', icon: 'camera-outline', label: t('updateInventory.photoTitle'), onPress: onAddMore.photo },
                    { key: 'manual', icon: 'create-outline', label: t('inventory.methodSelection.manualTitle'), onPress: onAddMore.manual ?? handleOpenAddProductPicker },
                  ] as const).map((m, i) => (
                    <TouchableOpacity
                      key={m.key}
                      onPress={m.onPress}
                      style={[styles.amountChip, styles.addMoreChip, i === 2 && styles.addMoreChipLast, { backgroundColor: chipOff }]}
                      accessibilityRole="button"
                      testID={`used-add-${m.key}`}
                    >
                      <Ionicons name={m.icon} size={16} color={colors.text} />
                      <Text style={[styles.amountChipText, { color: colors.text }]} numberOfLines={1}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Two stacked actions for all selected products: keep the open
                rest in Just Used, or remove them completely. */}
            <View style={styles.modalSaveButtonContainer}>
              <Button
                title={`${t('recipeDetailScreen.keepRestInJustUsed', 'Keep rest in Just Used')} (${selected.size})`}
                onPress={() => onKeep()}
                variant="primary"
                size="medium"
                disabled={selected.size === 0 || busy}
                loading={busy}
                style={styles.modalSaveButtonStacked}
              />
              <Button
                title={`${t('recipeDetailScreen.removeCompletely', 'Remove completely')} (${selected.size})`}
                onPress={() => onRemove()}
                variant="secondary"
                size="medium"
                disabled={selected.size === 0 || busy}
                loading={busy}
                style={styles.modalSaveButton}
              />
            </View>
          </ScrollView>
        </SafeAreaView>

        {servingControls ? (
          <AdjustServingsSheet
            visible={showServings}
            value={servings}
            min={MIN_SERVINGS}
            max={Math.max(MAX_SERVINGS, servings)}
            onChange={changeServings}
            onClose={() => setShowServings(false)}
          />
        ) : null}

        {/* Quick Edit Popup - small bottom sheet for single-field edits */}
        <Modal
          visible={quickEditField !== null && quickEditField !== 'emoji'}
          transparent={true}
          animationType="slide"
          onRequestClose={closeQuickEdit}
        >
          <KeyboardAvoidingView
            style={styles.quickEditKeyboardAvoid}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <TouchableOpacity
              style={styles.productPickerOverlay}
              activeOpacity={1}
              onPress={closeQuickEdit}
            >
              <View
                style={[styles.quickEditContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
                onStartShouldSetResponder={() => true}
              >
              {/* Quantity editor */}
              {quickEditField === 'quantity' && (
                <View style={styles.quickEditContent}>
                  <Text style={[styles.quickEditTitle, { color: colors.text }]}>
                    {t('inventory.quantity', 'Quantity')} & {t('inventory.unit', 'Unit')}
                  </Text>
                  <View style={styles.quickEditQuantityRow}>
                    <TextInput
                      style={[styles.quickEditInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)' }]}
                      value={editQuantity}
                      onChangeText={setEditQuantity}
                      keyboardType="decimal-pad"
                      autoFocus
                      selectTextOnFocus
                    />
                    <View style={styles.quickEditUnitRow}>
                      {EDIT_UNITS.map((u) => (
                        <TouchableOpacity
                          key={u}
                          onPress={() => setEditUnit(u)}
                          style={[styles.quickEditUnitChip, { backgroundColor: editUnit === u ? colors.deepTurquoise : 'transparent', borderColor: editUnit === u ? colors.deepTurquoise : colors.divider }]}
                        >
                          <Text style={[styles.quickEditUnitText, { color: editUnit === u ? '#FFFFFF' : colors.text }]}>
                            {getEditUnitLabel(u)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  {/* Live approximate piece-count hint (display only) */}
                  {(() => {
                    if (quickEditIdx === null) return null;
                    const editName = items[quickEditIdx]?.inventoryItem.name;
                    if (!editName) return null;
                    const parsedQty = parseFloat(editQuantity.replace(',', '.'));
                    const hint = getApproxPiecesHint(editName, parsedQty, editUnit);
                    return hint ? (
                      <Text style={[styles.quickEditPiecesHint, { color: colors.textSecondary }]}>
                        {hint}
                      </Text>
                    ) : null;
                  })()}

                  <TouchableOpacity
                    style={[styles.quickEditDoneBtn, { backgroundColor: colors.deepTurquoise }]}
                    onPress={() => {
                      if (quickEditIdx !== null) {
                        const updated = applyQuantityEdit(items, quickEditIdx, editQuantity, editUnit);
                        // Reject empty/0/negative input: keep the modal open and the previous value.
                        if (updated === null) return;
                        setItems(updated);
                      }
                      closeQuickEdit();
                    }}
                  >
                    <Text style={styles.quickEditDoneText}>{t('common.done', 'Done')}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Category editor */}
              {quickEditField === 'category' && (
                <View style={styles.quickEditContent}>
                  <Text style={[styles.quickEditTitle, { color: colors.text }]}>
                    {t('inventory.category', 'Category')}
                  </Text>
                  <View style={styles.quickEditChipsGrid}>
                    {(editLocation === 'pantry' || editLocation === 'longTerm' ? EDIT_PANTRY_CATEGORIES : EDIT_FRIDGE_CATEGORIES).map((cat) => {
                      const active = editCategory === cat.key;
                      return (
                        <TouchableOpacity
                          key={cat.key}
                          onPress={() => {
                            setEditCategory(cat.key);
                            applyQuickEdit('category', cat.key);
                            closeQuickEdit();
                          }}
                          style={[styles.quickEditCategoryChip, { backgroundColor: active ? colors.deepTurquoise : isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)', borderColor: active ? colors.deepTurquoise : colors.divider }]}
                        >
                          <Text style={[styles.quickEditCategoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                            {t(cat.labelKey)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Location editor */}
              {quickEditField === 'location' && (
                <View style={styles.quickEditContent}>
                  <Text style={[styles.quickEditTitle, { color: colors.text }]}>
                    {t('inventory.location', 'Location')}
                  </Text>
                  <View style={styles.quickEditLocationRow}>
                    {EDIT_LOCATION_OPTIONS.map((opt) => {
                      const active = editLocation === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          onPress={() => {
                            setEditLocation(opt.key);
                            applyQuickEdit('location', opt.key);
                            closeQuickEdit();
                          }}
                          style={[styles.quickEditLocationBtn, active && { backgroundColor: colors.deepTurquoise }]}
                        >
                          <HoloEmoji emoji={opt.icon} size={26} />
                          <Text style={[styles.quickEditLocationLabel, { color: active ? '#FFFFFF' : colors.text }]}>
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

        {/* Quick Edit Emoji Picker - dedicated modal with proper sizing */}
        <Modal
          visible={quickEditField === 'emoji'}
          transparent={true}
          animationType="slide"
          onRequestClose={closeQuickEdit}
        >
          <View style={styles.inlineEditorEmojiOverlay}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={closeQuickEdit}
            />
            <View style={[styles.inlineEditorEmojiContainer, { backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}>
              <View style={styles.inlineEditorEmojiHeader}>
                <TouchableOpacity onPress={closeQuickEdit}>
                  <Text style={[styles.inlineEditorEmojiHeaderText, { color: colors.textSecondary }]}>
                    {t('common.cancel', 'Cancel')}
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.inlineEditorEmojiTitle, { color: colors.text }]}>
                  {t('inventory.selectIcon', 'Select Icon')}
                </Text>
                <View style={{ width: 60 }} />
              </View>
              <EmojiPicker
                maxHeight={400}
                showSearch={true}
                showCategories={true}
                onSelect={(entry: EmojiEntry) => {
                  applyQuickEdit('emoji', entry.id);
                  closeQuickEdit();
                }}
              />
            </View>
          </View>
        </Modal>

        {/* Product Picker Modal - outside SafeAreaView for proper overlay */}
        <Modal
          visible={showProductPicker}
          transparent={true}
          animationType="slide"
          onRequestClose={() => { setShowProductPicker(false); setProductPickerSearch(''); }}
        >
          <KeyboardAvoidingView
            style={styles.quickEditKeyboardAvoid}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
          <TouchableOpacity
            style={styles.productPickerOverlay}
            activeOpacity={1}
            onPress={() => { setShowProductPicker(false); setProductPickerSearch(''); }}
          >
            <View
              style={[
                styles.productPickerContainer,
                { backgroundColor: isDark ? '#0F0F0F' : '#F5F7FA' },
              ]}
              onStartShouldSetResponder={() => true}
            >
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <ScreenBackground>{null}</ScreenBackground>
              </View>
              <View style={styles.productPickerHeader}>
                <TouchableOpacity
                  onPress={() => { setShowProductPicker(false); setProductPickerSearch(''); }}
                  style={styles.productPickerCancelButton}
                >
                  <Text style={[styles.productPickerButtonText, { color: colors.textSecondary }]}>
                    {t('common.cancel', 'Cancel')}
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.productPickerTitle, { color: colors.text }]}>
                  {t('recipeDetailScreen.selectProduct', 'Select Product')}
                </Text>
                <View style={{ width: 60 }} />
              </View>

              <View style={[styles.productPickerSearchContainer, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
                <Ionicons name="search" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
                <TextInput
                  style={[styles.productPickerSearchInput, { color: colors.text }]}
                  placeholder={t('recipeDetailScreen.searchProducts', 'Search products...')}
                  placeholderTextColor={colors.textSecondary}
                  value={productPickerSearch}
                  onChangeText={setProductPickerSearch}
                  autoCorrect={false}
                />
                {productPickerSearch.length > 0 && (
                  <TouchableOpacity onPress={() => setProductPickerSearch('')}>
                    <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Category chips (browse by section, like the add-manually screen) */}
              {groupedPickerItems.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.pickerCategoryBar}
                  contentContainerStyle={styles.pickerCategoryBarContent}
                  keyboardShouldPersistTaps="handled"
                >
                  {groupedPickerItems.map((group) => {
                    const active = pickerActiveSection === group.categoryKey;
                    return (
                      <TouchableOpacity
                        key={group.categoryKey}
                        style={[
                          styles.pickerCategoryChip,
                          {
                            backgroundColor: active
                              ? colors.deepTurquoise
                              : isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF',
                            borderColor: active
                              ? 'transparent'
                              : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
                          },
                        ]}
                        onPress={() => setPickerActiveSection(active ? null : group.categoryKey)}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[styles.pickerCategoryChipText, { color: active ? '#FFFFFF' : colors.text }]}
                          numberOfLines={1}
                        >
                          {group.categoryIcon} {group.categoryLabel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              <ScrollView
                style={styles.productPickerScrollView}
                contentContainerStyle={styles.productPickerList}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {groupedPickerItems
                  .filter((group) => !pickerActiveSection || group.categoryKey === pickerActiveSection)
                  .map((group) => (
                  <View key={group.categoryKey}>
                    <View style={styles.pickerCategoryHeader}>
                      <HoloEmoji emoji={group.categoryIcon} size={20} />
                      <Text style={[styles.pickerCategoryTitle, { color: colors.textSecondary }]}>
                        {group.categoryLabel}
                      </Text>
                    </View>
                    <View style={styles.pickerGrid}>
                      {group.items.map((invItem) => {
                        const emoji = getProductIcon(invItem.name, invItem.category);
                        return (
                          <TouchableOpacity
                            key={invItem.id}
                            style={styles.pickerGridItem}
                            activeOpacity={0.7}
                            onPress={() => handlePickProductForAmount(invItem)}
                          >
                            <View
                              style={[
                                styles.pickerGridIconContainer,
                                {
                                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.8)',
                                  borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)',
                                },
                              ]}
                            >
                              <HoloEmoji emoji={emoji} name={invItem.name} size={44} />
                            </View>
                            <FitText style={[styles.pickerGridName, { color: colors.text }]} numberOfLines={2}>
                              {getTranslatedName(invItem.name)}
                            </FitText>
                            <Text style={[styles.pickerGridInfo, { color: colors.textSecondary }]} numberOfLines={1}>
                              {formatWithUnit(invItem.quantity, invItem.unit)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>

              {/* Amount-adjustment step for the chosen product (nested) */}
              <Modal
                visible={pendingPickItem !== null}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setPendingPickItem(null)}
              >
                <KeyboardAvoidingView
                  style={styles.quickEditKeyboardAvoid}
                  behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                  <TouchableOpacity
                    style={styles.productPickerOverlay}
                    activeOpacity={1}
                    onPress={() => setPendingPickItem(null)}
                  >
                    <View
                      style={[styles.quickEditContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
                      onStartShouldSetResponder={() => true}
                    >
                      {pendingPickItem && (
                        <View style={styles.quickEditContent}>
                          <View style={styles.pendingPickHeader}>
                            <HoloEmoji emoji={getProductIcon(pendingPickItem.name, pendingPickItem.category)} name={pendingPickItem.name} size={40} />
                            <Text style={[styles.quickEditTitle, { color: colors.text, marginBottom: 0 }]} numberOfLines={1}>
                              {getTranslatedName(pendingPickItem.name)}
                            </Text>
                          </View>
                          <View style={styles.quickEditQuantityRow}>
                            <TextInput
                              style={[styles.quickEditInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)' }]}
                              value={pendingPickQty}
                              onChangeText={(v) => { setPendingPickQty(v); setPendingPickSel(undefined); }}
                              selection={pendingPickSel}
                              onFocus={() => setPendingPickSel({ start: 0, end: pendingPickQty.length })}
                              keyboardType="decimal-pad"
                              autoFocus
                              selectTextOnFocus
                            />
                            <View style={styles.quickEditUnitRow}>
                              {EDIT_UNITS.map((u) => (
                                <TouchableOpacity
                                  key={u}
                                  onPress={() => setPendingPickUnit(u)}
                                  style={[styles.quickEditUnitChip, { backgroundColor: pendingPickUnit === u ? colors.deepTurquoise : 'transparent', borderColor: pendingPickUnit === u ? colors.deepTurquoise : colors.divider }]}
                                >
                                  <Text style={[styles.quickEditUnitText, { color: pendingPickUnit === u ? '#FFFFFF' : colors.text }]}>
                                    {getEditUnitLabel(u)}
                                  </Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </View>
                          <TouchableOpacity
                            style={[styles.quickEditDoneBtn, { backgroundColor: colors.deepTurquoise }]}
                            onPress={handleConfirmPickAmount}
                          >
                            <Text style={styles.quickEditDoneText}>
                              {productPickerMode === 'add'
                                ? t('common.add', 'Add')
                                : t('common.done', 'Done')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                </KeyboardAvoidingView>
              </Modal>
            </View>
          </TouchableOpacity>
          </KeyboardAvoidingView>
        </Modal>

        {/* Inline Item Editor Modal */}
        <Modal
          visible={showInlineEditor}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => { setShowInlineEditor(false); setEditingItemId(null); }}
        >
          <ScreenBackground>
            <SafeAreaView style={styles.inlineEditorSafeArea}>
              <View style={{ flex: 1 }}>
                {/* Header */}
                <View style={styles.inlineEditorHeader}>
                  <TouchableOpacity
                    onPress={() => { setShowInlineEditor(false); setEditingItemId(null); }}
                    style={styles.inlineEditorCloseBtn}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={[styles.inlineEditorTitle, { color: colors.text }]}>
                    {t('manualAdd.editItem', 'Edit Item')}
                  </Text>
                  <TouchableOpacity onPress={handleSaveInlineEdit} style={styles.inlineEditorSaveBtn}>
                    <Text style={[styles.inlineEditorSaveText, { color: colors.deepTurquoise }]}>
                      {t('common.save', 'Save')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <KeyboardAwareScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={styles.inlineEditorContent}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <Card style={styles.inlineEditorCard} padding={spacing.lg}>
                    {/* Name + Emoji */}
                    <View style={styles.inlineEditorField}>
                      <Text style={[styles.inlineEditorLabel, { color: colors.text }]}>
                        {t('inventory.name', 'Name')}
                      </Text>
                      <View style={styles.inlineEditorNameRow}>
                        <TouchableOpacity
                          onPress={() => setShowEditEmojiPicker(true)}
                          style={[styles.inlineEditorEmojiBtn, { borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                        >
                          <HoloEmoji emoji={editEmoji || getProductIcon(editName, editCategory)} name={editName} size={44} />
                        </TouchableOpacity>
                        <TextInput
                          style={[styles.inlineEditorInput, styles.inlineEditorNameInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                          value={editName}
                          onChangeText={setEditName}
                          autoCapitalize="words"
                        />
                      </View>
                    </View>

                    {/* Quantity + Unit */}
                    <View style={styles.inlineEditorRow}>
                      <View style={[styles.inlineEditorField, { flex: 1, marginRight: spacing.md }]}>
                        <Text style={[styles.inlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.quantity', 'Quantity')}
                        </Text>
                        <TextInput
                          style={[styles.inlineEditorInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                          value={editQuantity}
                          onChangeText={setEditQuantity}
                          keyboardType="decimal-pad"
                          placeholder="1"
                          placeholderTextColor={colors.textSecondary}
                          selectTextOnFocus
                        />
                      </View>
                      <View style={[styles.inlineEditorField, { flex: 1 }]}>
                        <Text style={[styles.inlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.unit', 'Unit')}
                        </Text>
                        <View style={styles.inlineEditorUnitPicker}>
                          {EDIT_UNITS.map((u) => (
                            <TouchableOpacity
                              key={u}
                              onPress={() => setEditUnit(u)}
                              style={[styles.inlineEditorUnitChip, { backgroundColor: editUnit === u ? colors.deepTurquoise : 'transparent', borderColor: editUnit === u ? colors.deepTurquoise : colors.divider }]}
                            >
                              <Text style={[styles.inlineEditorUnitText, { color: editUnit === u ? '#FFFFFF' : colors.text }]}>
                                {getEditUnitLabel(u)}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    </View>

                    {/* Location */}
                    <View style={styles.inlineEditorField}>
                      <Text style={[styles.inlineEditorLabel, { color: colors.text }]}>
                        {t('inventory.location', 'Location')}
                      </Text>
                      <View style={styles.inlineEditorSegmented}>
                        {EDIT_LOCATION_OPTIONS.map((opt) => {
                          const active = editLocation === opt.key;
                          return (
                            <TouchableOpacity
                              key={opt.key}
                              onPress={() => { setEditLocation(opt.key); setEditCategory(''); }}
                              style={[styles.inlineEditorSegmentBtn, active && { backgroundColor: colors.deepTurquoise }]}
                            >
                              <HoloEmoji emoji={opt.icon} size={30} />
                              <Text style={[styles.inlineEditorSegmentLabel, { color: active ? '#FFFFFF' : colors.text }]}>
                                {t(opt.labelKey).replace(/-\n/g, '').replace(/\n/g, ' ')}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>

                    {/* Category */}
                    <View style={styles.inlineEditorField}>
                      <Text style={[styles.inlineEditorLabel, { color: colors.text }]}>
                        {t('inventory.category', 'Category')}
                      </Text>
                      <View style={styles.inlineEditorCategoryGrid}>
                        {editAvailableCategories.map((cat) => {
                          const active = editCategory === cat.key;
                          return (
                            <TouchableOpacity
                              key={cat.key}
                              onPress={() => setEditCategory(cat.key)}
                              style={[styles.inlineEditorCategoryChip, { backgroundColor: active ? colors.deepTurquoise : isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.65)', borderColor: active ? colors.deepTurquoise : colors.divider }]}
                            >
                              <Text style={[styles.inlineEditorCategoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                                {t(cat.labelKey)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>

                    {/* Save Button */}
                    <View style={{ marginTop: spacing.md }}>
                      <Button
                        title={t('common.save', 'Save')}
                        onPress={handleSaveInlineEdit}
                        variant="primary"
                        size="medium"
                        style={{ width: '100%' }}
                      />
                    </View>
                  </Card>
                </KeyboardAwareScrollView>
              </View>

              {/* Emoji Picker */}
              <Modal
                visible={showEditEmojiPicker}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setShowEditEmojiPicker(false)}
              >
                <View style={styles.inlineEditorEmojiOverlay}>
                  <TouchableOpacity
                    style={StyleSheet.absoluteFill}
                    activeOpacity={1}
                    onPress={() => setShowEditEmojiPicker(false)}
                  />
                  <View style={[styles.inlineEditorEmojiContainer, { backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}>
                    <View style={styles.inlineEditorEmojiHeader}>
                      <TouchableOpacity onPress={() => setShowEditEmojiPicker(false)}>
                        <Text style={[styles.inlineEditorEmojiHeaderText, { color: colors.textSecondary }]}>
                          {t('common.cancel', 'Cancel')}
                        </Text>
                      </TouchableOpacity>
                      <Text style={[styles.inlineEditorEmojiTitle, { color: colors.text }]}>
                        {t('inventory.selectIcon', 'Select Icon')}
                      </Text>
                      <TouchableOpacity onPress={() => { setEditEmoji(null); setShowEditEmojiPicker(false); }}>
                        <Text style={[styles.inlineEditorEmojiHeaderText, { color: colors.deepTurquoise }]}>
                          {t('inventory.autoIcon', 'Auto')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <EmojiPicker
                      maxHeight={300}
                      showSearch={true}
                      showCategories={true}
                      onSelect={(entry: EmojiEntry) => {
                        setEditEmoji(entry.id);
                        setShowEditEmojiPicker(false);
                      }}
                    />
                  </View>
                </View>
              </Modal>
            </SafeAreaView>
          </ScreenBackground>
        </Modal>

        {/* Holo loading overlay while removing used ingredients — nested inside
            this modal so it presents on top of it */}
        <HoloScanLoadingOverlay
          visible={busy}
          context="recipe"
          mainText={busyText ?? t('recipeDetailScreen.updatingFridge', 'Holo is updating your fridge')}
          imageSource={require('@/assets/holo/holo_chef.png')}
        />

        {/* Holo prompt host — nested inside this modal for the same reason:
            on iOS the root host cannot present a dialog above this fullScreen
            modal, so the confirm/save/success prompts fired by the buttons on
            this screen would never appear (the taps looked completely dead).
            `enabled` hands prompts back to the root host the moment this
            modal starts closing (its children stay mounted while the close
            animation runs), so post-close alerts present exactly once. */}
        <HoloPrompt nested enabled={visible} />
      </View>
      </SafeAreaProvider>
    </Modal>
  );
};

const styles = StyleSheet.create({
  inlineEditorCard: {
    borderRadius: 24,
  },
  inlineEditorCategoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    flexShrink: 1,
  },
  inlineEditorCategoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  inlineEditorCategoryText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  inlineEditorCloseBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineEditorContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing['2xl'],
  },
  inlineEditorEmojiBtn: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineEditorEmojiContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
  },
  inlineEditorEmojiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  inlineEditorEmojiHeaderText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  inlineEditorEmojiOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  inlineEditorEmojiTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  inlineEditorField: {
    marginBottom: spacing.lg,
  },
  inlineEditorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  inlineEditorInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 15,
    minHeight: 52,
  },
  inlineEditorLabel: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  inlineEditorNameInput: {
    flex: 1,
  },
  inlineEditorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  inlineEditorRow: {
    flexDirection: 'row',
  },
  inlineEditorSafeArea: {
    flex: 1,
  },
  inlineEditorSaveBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  inlineEditorSaveText: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  inlineEditorSegmentBtn: {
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
  inlineEditorSegmentLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  inlineEditorSegmented: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  inlineEditorTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  inlineEditorUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  inlineEditorUnitPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  inlineEditorUnitText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  modalCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    marginTop: 2,
  },
  modalCloseButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    marginLeft: -spacing.xs,
  },
  modalContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing['4xl'],
  },
  modalEditButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalExpandButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalExpandedInfo: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginLeft: 50,
    marginRight: spacing.xs,
    marginBottom: spacing.sm,
    borderRadius: 16,
    borderWidth: 0.5,
    borderColor: 'rgba(50, 192, 181, 0.15)',
  },
  modalFormCard: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  modalFullContainer: {
    flex: 1,
    position: 'relative',
  },
  modalGlow: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    opacity: 0.55,
  },
  modalGlowBottom: {
    bottom: -120,
    left: -60,
  },
  modalGlowDark: {
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
  },
  modalGlowDarkSoft: {
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
  },
  modalGlowLight: {
    backgroundColor: 'rgba(166, 245, 232, 0.55)',
  },
  modalGlowLightSoft: {
    backgroundColor: 'rgba(126, 183, 191, 0.35)',
  },
  modalGlowTop: {
    top: -40,
    right: -80,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    minHeight: 56,
  },
  modalHeaderTitle: {
    ...textStyles.h2,
    fontSize: 20,
    flex: 1,
    textAlign: 'center',
  },
  modalInfoLabel: {
    ...textStyles.caption,
    fontSize: 13,
  },
  modalInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  modalInfoValue: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  modalItemContent: {
    flex: 1,
    minWidth: 0,
  },
  modalItemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.xs,
  },
  modalItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    minHeight: 68,
  },
  modalPiecesHint: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
    alignSelf: 'center',
  },
  modalReplaceButton: {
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
  modalReplaceButtonText: {
    ...textStyles.body,
    fontSize: 13,
    fontWeight: '600',
  },
  modalSafeArea: {
    flex: 1,
  },
  modalSaveButton: {
    width: '100%',
  },
  modalSaveButtonContainer: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  modalSaveButtonStacked: {
    width: '100%',
    marginBottom: spacing.sm,
  },
  modalScrollView: {
    flex: 1,
  },
  // Update inventory amount controls: the "Your meal" chips (PhotoMealResult), same values.
  amountChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.round, minHeight: 30, justifyContent: 'center', marginRight: spacing.sm, marginBottom: spacing.xs },
  amountChipText: { ...textStyles.caption, fontWeight: '600' },
  amountPickRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
  amountCustomChip: { paddingHorizontal: spacing.base, borderRadius: borderRadius.round, minHeight: 30, justifyContent: 'center', minWidth: 96, marginBottom: spacing.xs },
  amountCustomInput: { ...textStyles.caption, fontWeight: '600', paddingVertical: 0 },
  addMoreTitle: { ...textStyles.micro, letterSpacing: 1, marginTop: spacing.lg, marginBottom: spacing.sm },
  addMoreRow: { flexDirection: 'row' },
  addMoreChip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  addMoreChipLast: { marginRight: 0 },
  selectAllRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: spacing.base },
  servingsChip: { marginRight: 0, marginBottom: 0 },
  modalSelectAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
    minHeight: 44,
  },
  modalSelectAllText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 15,
  },
  modalTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
    borderWidth: 0.5,
    borderColor: 'rgba(50, 192, 181, 0.2)',
    gap: 3,
    maxWidth: '100%',
    flexShrink: 1,
  },
  modalTagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  modalTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  pendingPickHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  pickerCategoryBar: {
    flexGrow: 0,
    flexShrink: 0,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  pickerCategoryBarContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    gap: spacing.sm,
    alignItems: 'center',
  },
  pickerCategoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  pickerCategoryChipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  pickerCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  pickerCategoryTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: PICKER_GRID_GAP,
    marginBottom: spacing.sm,
  },
  pickerGridIconContainer: {
    width: PICKER_ITEM_WIDTH - 8,
    height: PICKER_ITEM_WIDTH - 8,
    borderRadius: (PICKER_ITEM_WIDTH - 8) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  pickerGridInfo: {
    ...textStyles.caption,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 1,
  },
  pickerGridItem: {
    width: PICKER_ITEM_WIDTH,
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  pickerGridName: {
    ...textStyles.caption,
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 14,
    maxWidth: PICKER_ITEM_WIDTH,
  },
  productPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
  },
  productPickerCancelButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    minWidth: 70,
  },
  productPickerContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: spacing.xl + 34, // Extra padding for home indicator
    maxHeight: '80%',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  productPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  productPickerList: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingVertical: spacing.md,
    paddingBottom: spacing['2xl'],
  },
  productPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  productPickerScrollView: {
    flexShrink: 1,
    maxHeight: 350,
  },
  productPickerSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.base,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
  },
  productPickerSearchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
    margin: 0,
    height: 36,
    includeFontPadding: false,
  },
  productPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 17,
    flex: 1,
    textAlign: 'center',
  },
  quickEditCategoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  quickEditCategoryText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  quickEditChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  quickEditContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingTop: spacing.lg,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  quickEditContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  quickEditDoneBtn: {
    marginTop: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  quickEditDoneText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  quickEditInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 18,
    fontWeight: '600',
    minHeight: 52,
  },
  quickEditKeyboardAvoid: {
    flex: 1,
  },
  quickEditLocationBtn: {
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
  quickEditLocationLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  quickEditLocationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  quickEditPiecesHint: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
    marginBottom: spacing.md,
  },
  quickEditQuantityRow: {
    gap: spacing.md,
  },
  quickEditTitle: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  quickEditUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  quickEditUnitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  quickEditUnitText: {
    ...textStyles.caption,
    fontSize: 14,
    fontWeight: '500',
  },
});
