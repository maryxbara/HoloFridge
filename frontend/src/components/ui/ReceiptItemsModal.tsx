/**
 * Receipt Items Preview - Full Screen
 * Matches Add Item screen design with compact list items
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from './ScreenBackground';
import { Card } from './Card';
import { Button } from './Button';
import { spacing, layout, textStyles } from '@/theme';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import type { ReceiptItem } from '@/services/productDetectionService';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ALL_PICKER_EMOJI_IDS } from '@/components/EmojiPicker/EmojiPicker';
import { EmojiGrid } from '@/components/ui/EmojiGrid';

interface ReceiptItemsModalProps {
  visible: boolean;
  items: ReceiptItem[];
  onClose: () => void;
  onAddSelected: (items: ReceiptItem[]) => void;
  onAddAll: () => void;
}

// The shelf names the Home page uses, so a receipt row and the card it becomes
// read the same in every language.
const CATEGORY_KEYS: Record<string, string> = {
  'vegetables_fruits': 'home.categories.vegetablesFruits',
  'dairy_eggs': 'home.categories.dairyEggs',
  'meat_fish_protein': 'home.categories.meatFishProtein',
  'grains_bakery': 'home.categories.grainsBakery',
  'fats_oils': 'home.categories.fatsOils',
  'ready_meals_leftovers': 'home.categories.readyMealsLeftovers',
  'sweets_snacks': 'home.categories.sweetsSnacks',
  'grains_pasta': 'home.pantryCategories.grainsPasta',
  'legumes_beans': 'home.pantryCategories.legumesBeans',
  'spices_seasonings': 'home.pantryCategories.spicesSeasonings',
  'baking': 'home.pantryCategories.baking',
  'canned_goods_jars': 'home.pantryCategories.cannedGoodsJars',
  'drinks': 'home.pantryCategories.drinks',
  'oils_vinegar_sauces': 'home.pantryCategories.oilsVinegarSauces',
};

const LOCATION_KEYS: Record<string, string> = {
  'fridge': 'inventory.locations.fridge',
  'freezer': 'inventory.locations.freezer',
  'pantry': 'inventory.locations.pantry',
  'longTerm': 'inventory.locations.longTerm',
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

// Emoji picker options: the full app-wide emoji set (shared with every picker).
const EMOJI_OPTIONS = ALL_PICKER_EMOJI_IDS;

// Get product emoji - comprehensive 1:1 matching by product name
const getProductEmoji = (name: string): string => {
  const n = name.toLowerCase();
  
  // === CHOCOLATE & CANDY BRANDS (check first!) ===
  if (n.includes('milka') || n.includes('lindt') || n.includes('ferrero') || n.includes('kinder') ||
      n.includes('nutella') || n.includes('snickers') || n.includes('mars') || n.includes('twix') ||
      n.includes('bounty') || n.includes('kitkat') || n.includes('kit kat') || n.includes('toblerone') ||
      n.includes('raffaello') || n.includes('ritter') || n.includes('cadbury') || n.includes('hershey') ||
      n.includes('reese') || n.includes('maltesers') || n.includes('m&m') || n.includes('roshen') ||
      n.includes('korona') || n.includes('svitoch') || n.includes('avk')) return '🍫';
  if (n.includes('oreo')) return '🍪';
  if (n.includes('haribo') || n.includes('trolli') || n.includes('gummy') || n.includes('gummi')) return '🍬';
  if (n.includes('skittles')) return '🍬';

  // === EGGS ===
  if (n.includes('egg')) return '🥚';

  // === DAIRY ===
  if (n.includes('milk') && !n.includes('milka') && !n.includes('coconut milk') && !n.includes('almond milk')) return '🥛';
  if (n.includes('yogurt') || n.includes('yoghurt') || n.includes('kefir')) return '🥛';
  if (n.includes('cottage cheese')) return '🧀';
  if (n.includes('cream cheese') || n.includes('philadelphia')) return '🧀';
  if (n.includes('cheddar') || n.includes('mozzarella') || n.includes('parmesan') || n.includes('gouda') ||
      n.includes('brie') || n.includes('feta') || n.includes('cheese')) return '🧀';
  if (n.includes('butter')) return '🧈';
  if (n.includes('cream') || n.includes('sour cream') || n.includes('whip')) return '🍦';

  // === FRUITS ===
  if (n.includes('banana')) return '🍌';
  if (n.includes('apple') && !n.includes('pineapple')) return '🍎';
  if (n.includes('orange') && !n.includes('juice')) return '🍊';
  if (n.includes('lemon')) return '🍋';
  if (n.includes('lime') && !n.includes('sublime')) return '🍋';
  if (n.includes('grape') && !n.includes('grapefruit')) return '🍇';
  if (n.includes('grapefruit')) return '🍊';
  if (n.includes('strawberr')) return '🍓';
  if (n.includes('blueberr') || n.includes('raspberr') || n.includes('blackberr')) return '🫐';
  if (n.includes('cherry') && !n.includes('tomato')) return '🍒';
  if (n.includes('peach') || n.includes('nectarine')) return '🍑';
  if (n.includes('pear')) return '🍐';
  if (n.includes('mango')) return '🥭';
  if (n.includes('pineapple')) return '🍍';
  if (n.includes('watermelon')) return '🍉';
  if (n.includes('melon') || n.includes('cantaloupe') || n.includes('honeydew')) return '🍈';
  if (n.includes('kiwi')) return '🥝';
  if (n.includes('coconut')) return '🥥';
  if (n.includes('avocado')) return '🥑';
  if (n.includes('plum') || n.includes('prune')) return '🍑';
  if (n.includes('apricot')) return '🍑';
  if (n.includes('fig')) return '🍇';
  if (n.includes('pomegranate')) return '🍎';
  if (n.includes('passion fruit') || n.includes('passionfruit')) return '🥭';
  if (n.includes('papaya')) return '🥭';
  if (n.includes('dragon fruit') || n.includes('dragonfruit')) return '🍈';
  if (n.includes('berry') || n.includes('berries')) return '🫐';

  // === VEGETABLES ===
  if (n.includes('tomato')) return '🍅';
  if (n.includes('cucumber')) return '🥒';
  if (n.includes('zucchini') || n.includes('courgette')) return '🥒';
  if (n.includes('carrot')) return '🥕';
  if (n.includes('corn') && !n.includes('unicorn') && !n.includes('corner')) return '🌽';
  if (n.includes('potato') && !n.includes('sweet potato')) return '🥔';
  if (n.includes('sweet potato') || n.includes('yam')) return '🍠';
  if (n.includes('onion')) return '🧅';
  if (n.includes('garlic')) return '🧄';
  if (n.includes('bell pepper') || n.includes('capsicum') || (n.includes('pepper') && !n.includes('black pepper') && !n.includes('chili'))) return '🫑';
  if (n.includes('chili') || n.includes('jalapen') || n.includes('habanero') || n.includes('serrano')) return '🌶️';
  if (n.includes('broccoli')) return '🥦';
  if (n.includes('cauliflower')) return '🥦';
  if (n.includes('lettuce') || n.includes('salad') || n.includes('romaine') || n.includes('arugula')) return '🥬';
  if (n.includes('spinach') || n.includes('kale') || n.includes('chard')) return '🥬';
  if (n.includes('cabbage') || n.includes('coleslaw') || n.includes('sauerkraut')) return '🥬';
  if (n.includes('mushroom')) return '🍄';
  if (n.includes('eggplant') || n.includes('aubergine')) return '🍆';
  if (n.includes('pumpkin') || n.includes('squash') || n.includes('butternut')) return '🎃';
  if (n.includes('celery')) return '🥬';
  if (n.includes('asparagus')) return '🥬';
  if (n.includes('artichoke')) return '🥬';
  if (n.includes('leek') || n.includes('scallion') || n.includes('green onion') || n.includes('shallot')) return '🧅';
  if (n.includes('radish') || n.includes('turnip') || n.includes('beet')) return '🥕';
  if (n.includes('pea') && !n.includes('peach') && !n.includes('pear') && !n.includes('peanut')) return '🫛';
  if (n.includes('green bean') || n.includes('string bean')) return '🫛';

  // === MEAT ===
  if (n.includes('chicken') || n.includes('poultry')) return '🍗';
  if (n.includes('beef') || n.includes('steak') || n.includes('ribeye') || n.includes('sirloin')) return '🥩';
  if (n.includes('pork') && !n.includes('bacon') && !n.includes('ham')) return '🥩';
  if (n.includes('lamb') || n.includes('mutton')) return '🥩';
  if (n.includes('turkey')) return '🦃';
  if (n.includes('duck')) return '🦆';
  if (n.includes('bacon')) return '🥓';
  if (n.includes('ham') || n.includes('prosciutto')) return '🥓';
  if (n.includes('sausage') || n.includes('hot dog') || n.includes('frankfurter') || n.includes('bratwurst')) return '🌭';
  if (n.includes('salami') || n.includes('pepperoni') || n.includes('chorizo')) return '🥓';
  if (n.includes('meatball')) return '🧆';
  if (n.includes('ground') || n.includes('minced')) return '🥩';

  // === FISH & SEAFOOD ===
  if (n.includes('salmon')) return '🐟';
  if (n.includes('tuna')) return '🐟';
  if (n.includes('cod') || n.includes('haddock') || n.includes('halibut') || n.includes('tilapia') || 
      n.includes('trout') || n.includes('bass') || n.includes('fish')) return '🐟';
  if (n.includes('shrimp') || n.includes('prawn')) return '🦐';
  if (n.includes('crab')) return '🦀';
  if (n.includes('lobster')) return '🦞';
  if (n.includes('oyster')) return '🦪';
  if (n.includes('mussel') || n.includes('clam') || n.includes('scallop')) return '🦪';
  if (n.includes('squid') || n.includes('calamari') || n.includes('octopus')) return '🦑';
  if (n.includes('caviar') || n.includes('roe')) return '🐟';

  // === BREAD & BAKERY ===
  if (n.includes('bread') || n.includes('loaf')) return '🍞';
  if (n.includes('bagel')) return '🥯';
  if (n.includes('croissant')) return '🥐';
  if (n.includes('pretzel')) return '🥨';
  if (n.includes('baguette') || n.includes('french bread')) return '🥖';
  if (n.includes('toast')) return '🍞';
  if (n.includes('muffin') && !n.includes('english muffin')) return '🧁';
  if (n.includes('english muffin')) return '🥯';
  if (n.includes('cupcake')) return '🧁';
  if (n.includes('cake') && !n.includes('pancake') && !n.includes('cheesecake')) return '🍰';
  if (n.includes('cheesecake')) return '🍰';
  if (n.includes('pie')) return '🥧';
  if (n.includes('donut') || n.includes('doughnut')) return '🍩';
  if (n.includes('cookie') || n.includes('biscuit')) return '🍪';
  if (n.includes('waffle')) return '🧇';
  if (n.includes('pancake')) return '🥞';
  if (n.includes('crepe')) return '🥞';
  if (n.includes('brownie')) return '🍫';
  if (n.includes('pastry') || n.includes('danish') || n.includes('strudel')) return '🥐';
  if (n.includes('roll') || n.includes('bun')) return '🍞';
  if (n.includes('tortilla') || n.includes('wrap') || n.includes('pita') || n.includes('naan') || n.includes('flatbread')) return '🫓';

  // === GRAINS & PASTA ===
  if (n.includes('pasta') || n.includes('spaghetti') || n.includes('penne') || n.includes('fusilli') ||
      n.includes('linguine') || n.includes('fettuccine') || n.includes('macaroni') || n.includes('rigatoni') ||
      n.includes('lasagna') || n.includes('ravioli') || n.includes('tortellini') || n.includes('gnocchi')) return '🍝';
  if (n.includes('noodle') || n.includes('ramen') || n.includes('udon') || n.includes('soba') || n.includes('pho')) return '🍜';
  if (n.includes('rice') && !n.includes('rice cake') && !n.includes('rice paper')) return '🍚';
  if (n.includes('rice cake') || n.includes('mochi')) return '🍘';
  if (n.includes('cereal') || n.includes('granola') || n.includes('muesli')) return '🥣';
  if (n.includes('oat') || n.includes('oatmeal') || n.includes('porridge')) return '🥣';
  if (n.includes('quinoa') || n.includes('couscous') || n.includes('bulgur') || n.includes('barley')) return '🌾';

  // === SWEETS & SNACKS ===
  if (n.includes('chocolate') && !n.includes('milk')) return '🍫';
  if (n.includes('candy') || n.includes('sweet') || n.includes('lollipop')) return '🍬';
  if (n.includes('ice cream') || n.includes('gelato') || n.includes('sorbet')) return '🍨';
  if (n.includes('popsicle') || n.includes('ice pop')) return '🍦';
  if (n.includes('chip') || n.includes('crisp') || n.includes('nacho')) return '🍟';
  if (n.includes('popcorn')) return '🍿';
  if (n.includes('cracker')) return '🍘';
  if (n.includes('honey')) return '🍯';
  if (n.includes('maple syrup') || n.includes('syrup')) return '🍯';
  if (n.includes('jam') || n.includes('jelly') || n.includes('marmalade') || n.includes('preserve')) return '🍓';
  if (n.includes('pudding') || n.includes('custard') || n.includes('mousse')) return '🍮';

  // === DRINKS ===
  if (n.includes('coffee') || n.includes('espresso') || n.includes('latte') || n.includes('cappuccino')) return '☕';
  if (n.includes('tea') && !n.includes('steak')) return '🍵';
  if (n.includes('juice')) return '🧃';
  if (n.includes('smoothie')) return '🥤';
  if (n.includes('soda') || n.includes('cola') || n.includes('pepsi') || n.includes('sprite') || n.includes('fanta')) return '🥤';
  if (n.includes('water') || n.includes('mineral') || n.includes('sparkling')) return '💧';
  if (n.includes('wine')) return '🍷';
  if (n.includes('beer') || n.includes('ale') || n.includes('lager')) return '🍺';
  if (n.includes('whiskey') || n.includes('whisky') || n.includes('bourbon') || n.includes('scotch')) return '🥃';
  if (n.includes('vodka') || n.includes('gin') || n.includes('rum') || n.includes('tequila')) return '🍸';
  if (n.includes('champagne') || n.includes('prosecco')) return '🍾';
  if (n.includes('cocktail') || n.includes('margarita') || n.includes('mojito')) return '🍹';
  if (n.includes('milkshake') || n.includes('shake')) return '🥛';
  if (n.includes('lemonade')) return '🍋';
  if (n.includes('energy drink') || n.includes('red bull') || n.includes('monster')) return '🥫';

  // === CONDIMENTS & SAUCES ===
  if (n.includes('ketchup') || n.includes('catsup')) return '🍅';
  if (n.includes('mustard')) return '🟡';
  if (n.includes('mayonnaise') || n.includes('mayo')) return '🥫';
  if (n.includes('soy sauce') || n.includes('teriyaki') || n.includes('fish sauce')) return '🍶';
  if (n.includes('hot sauce') || n.includes('sriracha') || n.includes('tabasco') || n.includes('salsa')) return '🌶️';
  if (n.includes('bbq sauce') || n.includes('barbecue')) return '🍖';
  if (n.includes('vinegar')) return '🍶';
  if (n.includes('olive oil') || n.includes('vegetable oil') || n.includes('cooking oil') || n.includes('oil')) return '🫒';
  if (n.includes('dressing') || n.includes('ranch') || n.includes('caesar')) return '🥗';
  if (n.includes('sauce') || n.includes('gravy')) return '🍶';

  // === SPICES & SEASONINGS ===
  if (n.includes('salt') || n.includes('pepper') || n.includes('seasoning')) return '🧂';
  if (n.includes('spice') || n.includes('cinnamon') || n.includes('paprika') || n.includes('cumin') ||
      n.includes('curry') || n.includes('turmeric') || n.includes('oregano') || n.includes('basil') ||
      n.includes('thyme') || n.includes('rosemary') || n.includes('parsley') || n.includes('cilantro') ||
      n.includes('dill') || n.includes('mint') || n.includes('herb')) return '🌿';
  if (n.includes('vanilla')) return '🍦';
  if (n.includes('ginger')) return '🫚';

  // === LEGUMES & BEANS ===
  if (n.includes('bean') || n.includes('kidney') || n.includes('black bean') || n.includes('pinto') ||
      n.includes('navy bean') || n.includes('cannellini')) return '🫘';
  if (n.includes('lentil')) return '🫘';
  if (n.includes('chickpea') || n.includes('garbanzo') || n.includes('hummus')) return '🫘';
  if (n.includes('edamame') || n.includes('soybean')) return '🫛';
  if (n.includes('tofu') || n.includes('tempeh')) return '🧆';

  // === NUTS & SEEDS ===
  if (n.includes('peanut') || n.includes('almond') || n.includes('walnut') || n.includes('cashew') ||
      n.includes('pistachio') || n.includes('hazelnut') || n.includes('pecan') || n.includes('macadamia') ||
      n.includes('nut') || n.includes('seed') || n.includes('sunflower') || n.includes('pumpkin seed') ||
      n.includes('chia') || n.includes('flax')) return '🥜';

  // === CANNED GOODS ===
  if (n.includes('canned') || n.includes('can of') || n.includes('tin of')) return '🥫';
  if (n.includes('soup') && !n.includes('soup bowl')) return '🍲';

  // === DEFAULT ===
  return '🛒';
};


export const ReceiptItemsModal: React.FC<ReceiptItemsModalProps> = ({
  visible,
  items,
  onClose,
  onAddSelected,
  onAddAll,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { t } = useTranslation();
  const [selectedItems, setSelectedItems] = useState<Set<string>>(
    new Set(items.map((item) => item.id))
  );
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [customEmojis, setCustomEmojis] = useState<Record<string, string>>({});

  // Product translation
  const productNames = items.map(item => item.name);
  const { getTranslatedName } = useProductTranslation(productNames);
  const { formatWithUnit } = useMeasurementSystem();

  const formatCategory = useCallback((category: string | undefined): string => {
    if (!category) return t('multiScan.general', 'General');
    const key = CATEGORY_KEYS[category];
    return key ? t(key) : category.replace(/_/g, ' ');
  }, [t]);

  const formatLocation = useCallback((location: string | undefined): string => {
    const key = LOCATION_KEYS[location || 'fridge'] || LOCATION_KEYS.fridge;
    return t(key);
  }, [t]);

  useEffect(() => {
    setSelectedItems(new Set(items.map((item) => item.id)));
  }, [items]);

  const handleOpenEmojiPicker = useCallback((itemId: string) => {
    setEditingItemId(itemId);
    setShowEmojiPicker(true);
  }, []);

  const handleSelectEmoji = useCallback((emoji: string) => {
    if (editingItemId) {
      setCustomEmojis(prev => ({ ...prev, [editingItemId]: emoji }));
    }
    setShowEmojiPicker(false);
    setEditingItemId(null);
  }, [editingItemId]);

  const handleClearEmoji = useCallback(() => {
    if (editingItemId) {
      setCustomEmojis(prev => {
        const newEmojis = { ...prev };
        delete newEmojis[editingItemId];
        return newEmojis;
      });
    }
    setShowEmojiPicker(false);
    setEditingItemId(null);
  }, [editingItemId]);

  const toggleItem = (id: string) => {
    const newSelected = new Set(selectedItems);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedItems(newSelected);
  };

  const selectAll = () => setSelectedItems(new Set(items.map((item) => item.id)));
  const deselectAll = () => setSelectedItems(new Set());

  const handleAddSelected = () => {
    const itemsToAdd = items.filter((item) => selectedItems.has(item.id));
    onAddSelected(itemsToAdd);
    onClose();
  };

  const selectedCount = selectedItems.size;
  const allSelected = selectedCount === items.length;

  const accentColor = colors.deepTurquoise;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <StatusBar barStyle={isLight ? 'dark-content' : 'light-content'} />
          
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={28} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              {t('uiComponents.receiptPreview')}
            </Text>
            <View style={styles.placeholder} />
          </View>

          {/* Select All link */}
          <TouchableOpacity 
            onPress={allSelected ? deselectAll : selectAll}
            style={styles.selectAllButton}
          >
            <Ionicons 
              name={allSelected ? "checkbox" : "checkbox-outline"} 
              size={20} 
              color={accentColor} 
            />
            <Text style={[styles.selectAllText, { color: accentColor }]}>
              {allSelected ? t('uiComponents.deselectAll') : t('uiComponents.selectAll')} ({selectedCount}/{items.length})
            </Text>
          </TouchableOpacity>

          {/* Items List */}
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <Card style={styles.formCard} padding={spacing.lg}>
              {items.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="receipt-outline" size={48} color={colors.textSecondary} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>
                    {t('uiComponents.noProductsFound')}
                  </Text>
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {t('uiComponents.tryScanningAgain')}
                  </Text>
                </View>
              ) : (
                items.map((item, index) => {
                  const isSelected = selectedItems.has(item.id);
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.itemRow,
                        index < items.length - 1 && { 
                          borderBottomWidth: 1, 
                          borderBottomColor: colors.divider 
                        },
                      ]}
                      onPress={() => toggleItem(item.id)}
                      activeOpacity={0.7}
                    >
                      {/* Checkbox */}
                      <View style={[
                        styles.checkbox,
                        {
                          backgroundColor: isSelected ? accentColor : 'transparent',
                          borderColor: isSelected ? accentColor : colors.divider,
                        }
                      ]}>
                        {isSelected && (
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                        )}
                      </View>

                      {/* Emoji - tappable to change */}
                      <TouchableOpacity
                        onPress={() => handleOpenEmojiPicker(item.id)}
                        style={styles.emojiButton}
                      >
                        <HoloEmoji emoji={customEmojis[item.id] || getProductEmoji(item.name)} name={item.name} size={38} />
                      </TouchableOpacity>

                      {/* Content */}
                      <View style={styles.itemContent}>
                        {/* Name - matching home categoryName */}
                        <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                          {getTranslatedName(item.name)}
                        </Text>
                        
                        {/* Tags - matching home statusPill */}
                        <View style={styles.tagsRow}>
                          <View style={styles.tag}>
                            <Text style={[styles.tagText, { color: accentColor }]}>
                              {formatWithUnit(item.quantity, item.unit)}
                            </Text>
                          </View>
                          <View style={[styles.tag, { backgroundColor: isLight ? 'rgba(255, 215, 0, 0.15)' : 'rgba(255, 215, 0, 0.12)' }]}>
                            <Text style={[styles.tagText, { color: colors.goldDark || '#B8860B' }]}>
                              {formatCategory(item.category)}
                            </Text>
                          </View>
                          <View style={[styles.tag, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}>
                            <HoloEmoji emoji={getLocationEmoji(item.location)} size={18} />
                            <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                              {formatLocation(item.location)}
                            </Text>
                          </View>
                        </View>

                        {/* Price */}
                        {item.price_per_unit != null && item.price_per_unit > 0 && (
                          <Text style={[styles.priceText, { color: colors.fresh }]}>
                            ${item.price_per_unit.toFixed(2)}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </Card>

            {/* Add Items Button */}
            {items.length > 0 && (
              <View style={styles.saveButtonContainer}>
                <Button
                  title={t('uiComponents.addItems', { count: selectedCount })}
                  onPress={handleAddSelected}
                  variant="primary"
                  size="medium"
                  disabled={selectedCount === 0}
                  style={styles.saveButton}
                />
              </View>
            )}
          </ScrollView>
        </SafeAreaView>

        {/* Emoji Picker Modal */}
        <Modal
          visible={showEmojiPicker}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowEmojiPicker(false)}
        >
          <View style={styles.emojiPickerOverlay}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowEmojiPicker(false)}
            />
            <View
              style={[styles.emojiPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : '#1E1E1E' }]}
            >
              <View style={styles.emojiPickerHeader}>
                <TouchableOpacity
                  onPress={() => setShowEmojiPicker(false)}
                  style={styles.emojiPickerCancelButton}
                >
                  <Text style={[styles.emojiPickerButtonText, { color: colors.textSecondary }]}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <Text style={[styles.emojiPickerTitle, { color: colors.text }]}>{t('uiComponents.selectIcon')}</Text>
                <TouchableOpacity
                  onPress={handleClearEmoji}
                  style={styles.emojiPickerClearButton}
                >
                  <Text style={[styles.emojiPickerButtonText, { color: accentColor }]}>{t('uiComponents.auto')}</Text>
                </TouchableOpacity>
              </View>
              <EmojiGrid
                emojis={EMOJI_OPTIONS}
                selectedEmoji={editingItemId ? customEmojis[editingItemId] : null}
                onSelect={handleSelectEmoji}
                emojiSize={44}
                highlightColor={accentColor + '30'}
              />
            </View>
          </View>
        </Modal>
      </ScreenBackground>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },

  // Header - matching AddItem/Home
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
    fontSize: 22, // matching home heroTitle
  },
  placeholder: {
    width: 40,
  },

  // Select All
  selectAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  selectAllText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 15, // matching home categoryName
  },

  // Scroll
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing['2xl'],
  },

  // Card - matching home heroCard
  formCard: {
    borderRadius: 24,
  },

  // Item row
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    marginTop: 2,
  },
  // Emoji - matching home categoryEmoji exactly
  emojiButton: {
    marginRight: spacing.sm,
  },
  emoji: {
    fontSize: 24,
    lineHeight: 24,
  },
  itemContent: {
    flex: 1,
  },
  // Name - matching home categoryName exactly
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.xs,
  },
  // Tags - matching home statusPill
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
    gap: 2,
  },
  // Tag text - matching home statusPillText exactly
  tagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
  },
  locationEmoji: {
    fontSize: 10,
  },
  priceText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '700',
    marginTop: spacing.xs,
  },

  // Empty
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
  },
  emptyTitle: {
    ...textStyles.h3,
    fontSize: 20,
    fontWeight: '600',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },

  // Button
  saveButtonContainer: {
    marginTop: spacing.xl,
    marginBottom: Platform.OS === 'android' ? spacing['2xl'] : spacing.md,
  },
  saveButton: {
    width: '100%',
  },
  // Emoji picker styles
  emojiPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  emojiPickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
  },
  emojiPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  emojiPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  emojiPickerCancelButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  emojiPickerClearButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  emojiPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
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
