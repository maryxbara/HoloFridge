/**
 * Add Manual Item Editor Modal
 * Per-item detail editor for the multi-select manual add flow
 * Reuses styling from existing AddItemScreen
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  ScrollView as RNScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles } from '@/theme';
import { INVENTORY_LOCATIONS, INVENTORY_CATEGORIES } from '@/config/constants';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import type { SelectedProduct } from './AddManualSelectScreen';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ProductSuggestionChips } from '@/components/food/ProductSuggestionChips';
import { ALL_PICKER_EMOJI_IDS } from '@/components/EmojiPicker/EmojiPicker';
import { EmojiGrid } from '@/components/ui/EmojiGrid';

const PICKER_ITEM_HEIGHT = 44;

// Month names for picker
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Generate days array (1-31)
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

// Use gesture handler ScrollView on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;

// Metric units for selection
const METRIC_UNITS = ['pcs', 'g', 'kg', 'ml', 'L'];
// Imperial units for selection
const IMPERIAL_UNITS = ['pcs', 'oz', 'lb', 'fl oz'];

// Emoji picker options: the full app-wide emoji set (shared with every picker).
const EMOJI_OPTIONS = ALL_PICKER_EMOJI_IDS;

const LOCATION_OPTIONS = [
  { key: INVENTORY_LOCATIONS.FRIDGE, labelKey: 'home.storage.fridge', icon: '❄️' },
  { key: INVENTORY_LOCATIONS.FREEZER, labelKey: 'home.storage.freezer', icon: '🧊' },
  { key: INVENTORY_LOCATIONS.PANTRY, labelKey: 'home.storage.pantry', icon: '🥫' },
  { key: INVENTORY_LOCATIONS.LONG_TERM, labelKey: 'home.storage.longTerm', icon: '📦' },
];

const FRIDGE_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, labelKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, labelKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, labelKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, labelKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, labelKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, labelKey: 'home.categories.sweetsSnacks' },
];

const PANTRY_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, labelKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, labelKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, labelKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, labelKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, labelKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, labelKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, labelKey: 'home.pantryCategories.oilsVinegarSauces' },
];

interface AddManualItemEditorModalProps {
  visible: boolean;
  item: SelectedProduct | null;
  onSave: (item: SelectedProduct) => void;
  onClose: () => void;
}

/**
 * Create date from day/month/year
 */
const createDateFromSelection = (day: number, month: number, year: number): Date => {
  return new Date(year, month, day);
};

export const AddManualItemEditorModal: React.FC<AddManualItemEditorModalProps> = ({
  visible,
  item,
  onSave,
  onClose,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { isImperial, translateUnit } = useMeasurementSystem();

  // Get units based on measurement system
  const UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;
  
  // Helper to safely translate unit with fallback
  const getUnitLabel = useCallback((unit: string) => {
    if (translateUnit) {
      return translateUnit(unit);
    }
    return t(`inventory.units.${unit}`, { defaultValue: unit });
  }, [translateUnit, t]);

  // Form state
  const [name, setName] = useState('');
  const [customEmoji, setCustomEmoji] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [location, setLocation] = useState<'fridge' | 'freezer' | 'pantry' | 'longTerm'>('fridge');
  const [category, setCategory] = useState('');
  const [expirationDate, setExpirationDate] = useState<Date | null>(null);
  /** Per-100 g values of a product picked from Holo's base under the name field; saved with the item. */
  const [pickedNutrition, setPickedNutrition] = useState<Pick<
    SelectedProduct,
    'kcalPer100g' | 'proteinPer100g' | 'fatPer100g' | 'carbsPer100g'
  > | null>(null);
  
  // UI state
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedMonth, setSelectedMonth] = useState(0);
  
  // Refs for scroll pickers
  const dayScrollRef = useRef<RNScrollView>(null);
  const monthScrollRef = useRef<RNScrollView>(null);

  // Initialize form when item changes
  useEffect(() => {
    if (item) {
      // Use translated name if no custom name is set
      const translatedName = item.customName || t(item.nameKey, item.defaultName);
      setName(translatedName);
      setCustomEmoji(item.customEmoji || null);
      setQuantity(String(item.quantity));
      setUnit(item.unit);
      setLocation(item.location);
      setCategory(item.category);
      setExpirationDate(item.expirationDate ? new Date(item.expirationDate) : null);
      setPickedNutrition(null);
    }
  }, [item, t]);

  const availableCategories = location === INVENTORY_LOCATIONS.PANTRY || location === INVENTORY_LOCATIONS.LONG_TERM
    ? PANTRY_CATEGORIES
    : FRIDGE_CATEGORIES;

  const handleSave = useCallback(() => {
    if (!item) return;

    const updatedItem: SelectedProduct = {
      ...item,
      ...(pickedNutrition ?? {}),
      customName: name !== item.defaultName ? name : undefined,
      customEmoji: customEmoji || undefined,
      quantity: parseFloat(quantity) || 1,
      unit,
      location,
      category,
      expirationDate: expirationDate ? expirationDate.toISOString().split('T')[0] : null,
    };

    onSave(updatedItem);
  }, [item, name, customEmoji, quantity, unit, location, category, expirationDate, pickedNutrition, onSave]);

  // Handle opening date picker
  const handleOpenDatePicker = useCallback(() => {
    // Set initial values based on existing expiry date or default to 7 days from now
    if (expirationDate) {
      setSelectedDay(expirationDate.getDate());
      setSelectedMonth(expirationDate.getMonth());
    } else {
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 7);
      setSelectedDay(defaultDate.getDate());
      setSelectedMonth(defaultDate.getMonth());
    }
    
    setShowDatePicker(true);
    
    // Scroll to selected values after modal opens
    setTimeout(() => {
      const dayIndex = expirationDate 
        ? expirationDate.getDate() - 1 
        : new Date().getDate() + 6;
      const monthIndex = expirationDate 
        ? expirationDate.getMonth() 
        : new Date().getMonth();
      
      dayScrollRef.current?.scrollTo({ y: dayIndex * PICKER_ITEM_HEIGHT, animated: false });
      monthScrollRef.current?.scrollTo({ y: monthIndex * PICKER_ITEM_HEIGHT, animated: false });
    }, 100);
  }, [expirationDate]);

  // Handle day scroll
  const handleDayScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const index = Math.round(y / PICKER_ITEM_HEIGHT);
    const day = Math.max(1, Math.min(31, index + 1));
    setSelectedDay(day);
  }, []);

  // Handle month scroll
  const handleMonthScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const index = Math.round(y / PICKER_ITEM_HEIGHT);
    const month = Math.max(0, Math.min(11, index));
    setSelectedMonth(month);
  }, []);

  const handleDateConfirm = useCallback(() => {
    // Auto-determine year: use current year, or next year if the date has already passed
    const now = new Date();
    let year = now.getFullYear();
    const candidateDate = new Date(year, selectedMonth, selectedDay);
    if (candidateDate < now) {
      year = year + 1;
    }
    const newDate = new Date(year, selectedMonth, selectedDay);
    setExpirationDate(newDate);
    setShowDatePicker(false);
  }, [selectedDay, selectedMonth]);

  const handleClearDate = useCallback(() => {
    setExpirationDate(null);
    setShowDatePicker(false);
  }, []);

  // Format expiry date for display (day + month only)
  const formatExpiryDateDisplay = useCallback((date: Date | null): string => {
    if (!date) return t('inventory.form.expirationPlaceholder', 'Select date (optional)');
    const day = date.getDate();
    const month = date.getMonth();
    const monthKey = `common.months.${month}`;
    const monthName = t(monthKey, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]);
    return `${day} ${monthName}`;
  }, [t]);

  if (!item) return null;

  // Resolve through the single source of truth (matching the select/review
  // screens and Home) so the same product never shows a different icon here.
  const productIcon = resolveProductEmoji(item.defaultName, category, customEmoji || item.emoji);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.keyboardAvoid}>
            {/* Header */}
            <View style={styles.header}>
              <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
              <Text style={[styles.headerTitle, { color: colors.text }]}>
                {t('manualAdd.editItem', 'Edit Item')}
              </Text>
              <TouchableOpacity onPress={handleSave} style={styles.saveHeaderButton}>
                <Text style={[styles.saveHeaderText, { color: colors.deepTurquoise }]}>
                  {t('common.save', 'Save')}
                </Text>
              </TouchableOpacity>
            </View>

            <KeyboardAwareScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Card style={styles.formCard} padding={spacing.lg}>
                {/* Name with Emoji */}
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>
                    {t('inventory.name', 'Name')}
                  </Text>
                  <View style={styles.nameRow}>
                    <TouchableOpacity
                      onPress={() => setShowEmojiPicker(true)}
                      style={[
                        styles.emojiButton,
                        {
                          borderColor: colors.divider,
                          backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                        },
                      ]}
                    >
                      <HoloEmoji emoji={productIcon} name={item.defaultName} size={44} />
                    </TouchableOpacity>
                    <TextInput
                      style={[
                        styles.input,
                        styles.nameInput,
                        {
                          color: colors.text,
                          borderColor: colors.divider,
                          backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                        },
                      ]}
                      placeholder={t('inventory.form.namePlaceholder', 'e.g., Milk, Tomatoes')}
                      placeholderTextColor={colors.textSecondary}
                      value={name}
                      onChangeText={setName}
                      autoCapitalize="words"
                    />
                  </View>
                  {/* Holo's product base while typing: a tap fills name, emoji and per-100 g nutrition. */}
                  <ProductSuggestionChips
                    testID="manual-editor-suggestions"
                    query={name}
                    onPick={(product) => {
                      setName(product.name);
                      if (product.emoji) setCustomEmoji(product.emoji);
                      if (product.kcal_per_100g != null) {
                        setPickedNutrition({
                          kcalPer100g: product.kcal_per_100g,
                          proteinPer100g: product.protein_per_100g,
                          fatPer100g: product.fat_per_100g,
                          carbsPer100g: product.carbs_per_100g,
                        });
                      }
                    }}
                  />
                </View>

                {/* Quantity & Unit */}
                <View style={styles.row}>
                  <View style={[styles.field, { flex: 1, marginRight: spacing.md }]}>
                    <Text style={[styles.label, { color: colors.text }]}>
                      {t('inventory.quantity', 'Quantity')}
                    </Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          color: colors.text,
                          borderColor: colors.divider,
                          backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                        },
                      ]}
                      placeholder="1"
                      placeholderTextColor={colors.textSecondary}
                      value={quantity}
                      onChangeText={setQuantity}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                    />
                  </View>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={[styles.label, { color: colors.text }]}>
                      {t('inventory.unit', 'Unit')}
                    </Text>
                    <View style={styles.unitPicker}>
                      {UNITS.map((u) => (
                        <TouchableOpacity
                          key={u}
                          onPress={() => setUnit(u)}
                          style={[
                            styles.unitChip,
                            {
                              backgroundColor: unit === u ? colors.deepTurquoise : 'transparent',
                              borderColor: unit === u ? colors.deepTurquoise : colors.divider,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.unitText,
                              { color: unit === u ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {getUnitLabel(u)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                {/* Location */}
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>
                    {t('inventory.location', 'Location')}
                  </Text>
                  <View style={styles.segmentedControl}>
                    {LOCATION_OPTIONS.map((option) => {
                      const active = location === option.key;
                      return (
                        <TouchableOpacity
                          key={option.key}
                          onPress={() => {
                            setLocation(option.key);
                            // Reset category when location changes
                            setCategory('');
                          }}
                          style={[
                            styles.segmentButton,
                            active && { backgroundColor: colors.deepTurquoise },
                          ]}
                        >
                          <HoloEmoji emoji={option.icon} size={30} />
                          <Text
                            style={[
                              styles.segmentLabel,
                              { color: active ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {t(option.labelKey).replace(/-\n/g, '').replace(/\n/g, ' ')}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Category */}
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>
                    {t('inventory.category', 'Category')}
                  </Text>
                  <View style={styles.categoryGrid}>
                    {availableCategories.map((cat) => {
                      const active = category === cat.key;
                      return (
                        <TouchableOpacity
                          key={cat.key}
                          onPress={() => setCategory(cat.key)}
                          style={[
                            styles.categoryChip,
                            {
                              backgroundColor: active
                                ? colors.deepTurquoise
                                : isLight
                                ? 'rgba(255, 255, 255, 0.65)'
                                : 'rgba(255, 255, 255, 0.08)',
                              borderColor: active ? colors.deepTurquoise : colors.divider,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.categoryText,
                              { color: active ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {t(cat.labelKey)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Expiration Date */}
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>
                    {t('inventory.expirationDate', 'Expiration Date')}
                  </Text>
                  <TouchableOpacity
                    onPress={handleOpenDatePicker}
                    style={[
                      styles.dateButton,
                      {
                        borderColor: colors.divider,
                        backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                      },
                    ]}
                  >
                    <Ionicons name="calendar-outline" size={20} color={colors.deepTurquoise} />
                    <Text
                      style={[
                        styles.dateText,
                        { color: expirationDate ? colors.text : colors.textSecondary },
                      ]}
                    >
                      {formatExpiryDateDisplay(expirationDate)}
                    </Text>
                    {expirationDate && (
                      <TouchableOpacity
                        onPress={() => setExpirationDate(null)}
                        style={{ marginLeft: 'auto' }}
                      >
                        <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                </View>

                {/* Save Button */}
                <View style={styles.saveButtonContainer}>
                  <Button
                    title={t('common.save', 'Save')}
                    onPress={handleSave}
                    variant="primary"
                    size="medium"
                    style={styles.saveButton}
                  />
                </View>
              </Card>
            </KeyboardAwareScrollView>
          </View>

          {/* Date Picker Modal */}
          <Modal
            visible={showDatePicker}
            transparent={true}
            animationType="slide"
            onRequestClose={() => setShowDatePicker(false)}
          >
            <TouchableOpacity
              style={styles.datePickerModal}
              activeOpacity={1}
              onPress={() => setShowDatePicker(false)}
            >
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => {}}
                style={[styles.datePickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
              >
                <View style={styles.datePickerHeader}>
                  <TouchableOpacity
                    onPress={handleClearDate}
                    style={styles.datePickerCancelButton}
                  >
                    <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>
                      {t('inventory.datePicker.clear', 'Clear')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.datePickerTitle, { color: colors.text }]}>
                    {t('inventory.datePicker.selectDate', 'Select Date')}
                  </Text>
                  <TouchableOpacity
                    onPress={handleDateConfirm}
                    style={styles.datePickerDoneButton}
                  >
                    <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>
                      {t('inventory.datePicker.done', 'Done')}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Picker Content */}
                <View style={styles.datePickerContent}>
                  {/* Selection Indicator Background */}
                  <View 
                    style={[
                      styles.pickerSelectionBg, 
                      { backgroundColor: colors.deepTurquoise + '12' }
                    ]} 
                    pointerEvents="none" 
                  />

                  {/* Day Picker */}
                  <View style={styles.pickerColumn}>
                    <RNScrollView
                      ref={dayScrollRef}
                      showsVerticalScrollIndicator={false}
                      snapToInterval={PICKER_ITEM_HEIGHT}
                      decelerationRate="fast"
                      onMomentumScrollEnd={handleDayScroll}
                      onScrollEndDrag={handleDayScroll}
                      contentContainerStyle={styles.pickerScrollContent}
                      nestedScrollEnabled={true}
                    >
                      {DAYS.map((day) => (
                        <TouchableOpacity 
                          key={`day-${day}`} 
                          style={styles.pickerItem}
                          onPress={() => {
                            setSelectedDay(day);
                            dayScrollRef.current?.scrollTo({ y: (day - 1) * PICKER_ITEM_HEIGHT, animated: true });
                          }}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.pickerItemText,
                              { color: selectedDay === day ? colors.deepTurquoise : colors.textSecondary },
                              selectedDay === day && styles.pickerItemTextSelected,
                            ]}
                          >
                            {day}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </RNScrollView>
                  </View>

                  {/* Month Picker */}
                  <View style={styles.pickerColumn}>
                    <RNScrollView
                      ref={monthScrollRef}
                      showsVerticalScrollIndicator={false}
                      snapToInterval={PICKER_ITEM_HEIGHT}
                      decelerationRate="fast"
                      onMomentumScrollEnd={handleMonthScroll}
                      onScrollEndDrag={handleMonthScroll}
                      contentContainerStyle={styles.pickerScrollContent}
                      nestedScrollEnabled={true}
                    >
                      {MONTHS.map((month, index) => (
                        <TouchableOpacity 
                          key={`month-${index}`} 
                          style={styles.pickerItem}
                          onPress={() => {
                            setSelectedMonth(index);
                            monthScrollRef.current?.scrollTo({ y: index * PICKER_ITEM_HEIGHT, animated: true });
                          }}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.pickerItemText,
                              { color: selectedMonth === index ? colors.deepTurquoise : colors.textSecondary },
                              selectedMonth === index && styles.pickerItemTextSelected,
                            ]}
                          >
                            {t(`common.months.${index}`, month)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </RNScrollView>
                  </View>
                </View>
              </TouchableOpacity>
            </TouchableOpacity>
          </Modal>

          {/* Emoji Picker Modal */}
          <Modal
            visible={showEmojiPicker}
            transparent={true}
            animationType="slide"
            onRequestClose={() => setShowEmojiPicker(false)}
          >
            <View style={styles.datePickerModal}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={() => setShowEmojiPicker(false)}
              />
              <View
                style={[styles.emojiPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
              >
                <View style={styles.datePickerHeader}>
                  <TouchableOpacity
                    onPress={() => setShowEmojiPicker(false)}
                    style={styles.datePickerCancelButton}
                  >
                    <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>
                      {t('common.cancel', 'Cancel')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.datePickerTitle, { color: colors.text }]}>
                    {t('inventory.selectIcon', 'Select Icon')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setCustomEmoji(null);
                      setShowEmojiPicker(false);
                    }}
                    style={styles.datePickerDoneButton}
                  >
                    <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>
                      {t('inventory.autoIcon', 'Auto')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <EmojiGrid
                  emojis={EMOJI_OPTIONS}
                  selectedEmoji={customEmoji}
                  onSelect={(emoji) => {
                    setCustomEmoji(emoji);
                    setShowEmojiPicker(false);
                  }}
                  emojiSize={44}
                  highlightColor={colors.deepTurquoise + '30'}
                />
              </View>
            </View>
          </Modal>
        </SafeAreaView>
      </ScreenBackground>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardAvoid: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  closeButton: {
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
  saveHeaderButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  saveHeaderText: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing['2xl'],
  },
  formCard: {
    borderRadius: 24,
  },
  field: {
    marginBottom: spacing.lg,
  },
  label: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  emojiButton: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiDisplay: {
    fontSize: 28,
  },
  input: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 15,
    minHeight: 52,
  },
  nameInput: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
  },
  unitPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  unitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  unitText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  segmentedControl: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  segmentButton: {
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
  segmentEmoji: {
    fontSize: 18,
    marginRight: spacing.xs,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  segmentLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  categoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    flexShrink: 1,
  },
  categoryText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    gap: spacing.sm,
  },
  dateText: {
    ...textStyles.body,
    fontSize: 15,
    flex: 1,
  },
  saveButtonContainer: {
    marginTop: spacing.md,
  },
  saveButton: {
    width: '100%',
  },
  // Date picker modal styles
  datePickerModal: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  datePickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  datePickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  datePickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  datePickerCancelButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  datePickerDoneButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  datePickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  datePickerContent: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    height: PICKER_ITEM_HEIGHT * 3,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    position: 'relative',
  },
  pickerSelectionBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: PICKER_ITEM_HEIGHT,
    height: PICKER_ITEM_HEIGHT,
    borderRadius: 10,
  },
  pickerColumn: {
    flex: 1,
    height: PICKER_ITEM_HEIGHT * 3,
    overflow: 'hidden',
  },
  pickerScrollContent: {
    paddingVertical: PICKER_ITEM_HEIGHT,
  },
  pickerItem: {
    height: PICKER_ITEM_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerItemText: {
    fontSize: 16,
    fontWeight: '400',
    opacity: 0.5,
  },
  pickerItemTextSelected: {
    fontWeight: '600',
    fontSize: 18,
    opacity: 1,
  },
  // Emoji picker styles
  emojiPickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
  },
  emojiScrollView: {
    maxHeight: 300,
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  emojiOption: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  emojiOptionText: {
    fontSize: 28,
  },
});
