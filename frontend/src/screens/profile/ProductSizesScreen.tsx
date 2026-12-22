/**
 * Product Sizes Screen
 *
 * Lets the user review and change how much the app assumes one pack (or one
 * piece) of a product is. Deliberately not a browsable catalog: most products
 * only have a generic fallback size, and listing hundreds of confident-looking
 * guesses reads as noise. Instead the screen shows the sizes the user has
 * actually set, and a search for finding a specific product to correct.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ProductSizeEditor } from '@/components/ui/ProductSizeEditor';
import { useProductSizes } from '@/hooks/useProductSizes';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { holoAlert } from '@/store/useHoloPromptStore';
import { searchProducts } from '@/data/manualAddSuggestions';
import {
  createCustomProductSizeTarget,
  getProductSizeTarget,
  type ProductSizeTarget,
} from '@/utils/productSizeInfo';
import type { RootStackParamList } from '@/navigation/types';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { GroupCard } from '@/components/profile/ProfileGroup';
import { SettingsPageHeader, useSheetFrames } from '@/components/profile/SettingsSheet';
import { FitText } from '@/components/ui/FitText';

type Nav = StackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'ProductSizes'>;

export const ProductSizesScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const theme = useTheme();
  const colors = theme.colors;
  const shadowStyles = theme.shadows;
  const isLight = colors.scheme === 'light';
  // Profile v2 look (9 Oct): header, search field, group card rows, eyebrow.
  const v2 = useProfileV2();
  const ps = useMemo(() => (v2 ? { ...styles, ...stylesV2 } : styles), [v2]);
  const { inputFrame, listFrame } = useSheetFrames(v2);
  const { formatWithUnit } = useMeasurementSystem();
  const { productSizes, resetAllProductSizes } = useProductSizes();

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [editing, setEditing] = useState<ProductSizeTarget | null>(null);
  // The switch the editor opens with when Holo's chat sent the user here;
  // cleared once that sheet closes so a later tap opens a plain editor.
  const [presetAlwaysHave, setPresetAlwaysHave] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Arrived from the chat's "Add rule" (13 Oct): open the editor for that
  // product at once, the catalog entry when the engine knew it, otherwise a
  // custom one under the user's own wording. Consumed once, so coming back to
  // this screen later does not reopen it.
  const prefill = route.params?.prefill;
  useEffect(() => {
    if (!prefill?.name && !prefill?.productKey) return;
    const target =
      (prefill.productKey ? getProductSizeTarget(prefill.productKey) : null) ??
      getProductSizeTarget(null, prefill.name) ??
      createCustomProductSizeTarget(prefill.name);
    setPresetAlwaysHave(prefill.alwaysHave === true);
    setEditing(target);
    navigation.setParams({ prefill: undefined });
    // Runs once per arrival; `prefill` is the only input that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.name, prefill?.productKey, prefill?.alwaysHave]);

  const closeEditor = useCallback(() => {
    setEditing(null);
    setPresetAlwaysHave(false);
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQuery(searchQuery), 200);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchQuery]);

  const isSearching = debouncedQuery.trim().length > 0;

  const savedTargets = useMemo(
    () =>
      Object.keys(productSizes)
        .map((key) => getProductSizeTarget(key))
        .filter(
          (target): target is ProductSizeTarget =>
            target != null && (target.userAmount != null || target.userNutrition != null || target.alwaysHave),
        ),
    [productSizes],
  );

  // Wipes every rule at once, so it is asked first — same confirm dialog as the
  // app's other destructive actions.
  const handleResetAll = useCallback(() => {
    holoAlert(
      t('productSizes.resetAll', { defaultValue: 'Reset all rules' }),
      t('productSizes.resetAllConfirm', {
        defaultValue: 'All products will return to Holo default values.',
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('productSizes.resetAll', { defaultValue: 'Reset all rules' }),
          style: 'destructive',
          onPress: resetAllProductSizes,
        },
      ],
    );
  }, [resetAllProductSizes, t]);

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    return searchProducts(debouncedQuery, 30, (p) => t(p.nameKey, p.defaultName))
      .map((product) => getProductSizeTarget(product.id))
      .filter((target): target is ProductSizeTarget => target != null);
  }, [isSearching, debouncedQuery, t, productSizes]);

  // Same turquoise wash the Profile setting rows use for their icon circles, so
  // the product thumbnails read as part of the same family.
  const emojiSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)';

  const renderRow = useCallback(
    (target: ProductSizeTarget, index: number, all: ProductSizeTarget[]) => {
      const unitLabel = t(`inventory.units.${target.unit}`, { defaultValue: target.unit });
      const kindLabel =
        target.kind === 'piece'
          ? t('productSizes.onePiece', { defaultValue: 'One piece' })
          : t('productSizes.onePack', { defaultValue: 'One pack' });
      // What this rule actually changes, so a row is never a mystery.
      const overrides = [
        target.userAmount != null
          ? t('productSizes.pillSize', { defaultValue: 'Size' })
          : null,
        target.userNutrition != null
          ? t('productSizes.pillNutrition', { defaultValue: 'Nutrition' })
          : null,
        target.alwaysHave
          ? t('productSizes.pillAlwaysHave', { defaultValue: 'Always at home' })
          : null,
      ]
        .filter((label): label is string => label != null)
        .join(' · ');

      return (
        <TouchableOpacity
          key={target.key}
          style={[
            ps.row,
            index < all.length - 1 && [
              ps.rowDivider,
              // Mirrored from ItemDetailScreen `detailRow` — keep in sync
              { borderBottomColor: v2 ? colors.divider : 'rgba(128, 128, 128, 0.1)' },
            ],
          ]}
          onPress={() => setEditing(target)}
          activeOpacity={0.7}
        >
          <View style={[ps.rowEmoji, v2 ? { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.1)', borderColor: isLight ? 'rgba(50, 192, 181, 0.35)' : 'rgba(50, 192, 181, 0.4)' } : { backgroundColor: emojiSurface }]}>
            <HoloEmoji emoji={target.emoji} name={target.name} size={v2 ? 18 : 26} />
          </View>
          <View style={styles.rowText}>
            <Text style={[ps.rowName, { color: colors.text }]} numberOfLines={1}>
              {target.nameKey ? t(target.nameKey, { defaultValue: target.name }) : target.name}
            </Text>
            <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
              {target.userAmount != null && target.catalogAmount != null
                ? `${kindLabel} · ${t('productSizes.weNormallyUse', {
                    amount: `${target.catalogAmount} ${unitLabel}`,
                    defaultValue: `We normally use ${target.catalogAmount} ${unitLabel}`,
                  })}`
                : kindLabel}
            </Text>
            {!!overrides && (
              <Text style={[styles.rowOverrides, { color: colors.textSecondary }]} numberOfLines={1}>
                {overrides}
              </Text>
            )}
          </View>
          <Text
            style={[
              styles.rowValue,
              { color: target.userAmount != null ? colors.deepTurquoise : colors.textSecondary },
            ]}
          >
            {target.userAmount != null
              ? formatWithUnit(target.userAmount, target.unit)
              : target.catalogAmount != null
                ? `≈ ${formatWithUnit(target.catalogAmount, target.unit)}`
                : '—'}
          </Text>
        </TouchableOpacity>
      );
    },
    [colors, emojiSurface, formatWithUnit, t, v2, ps, isLight],
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        {v2 ? (
          <View style={stylesV2.headerWrap}>
            <SettingsPageHeader
              eyebrow={t('profile.settings')}
              title={t('productSizes.title', { defaultValue: 'Product rules' })}
              onBack={() => navigation.goBack()}
              backLabel={t('common.back')}
              testID="product-rules"
              right={
                <TouchableOpacity
                  onPress={() => setEditing(createCustomProductSizeTarget())}
                  style={styles.addButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityRole="button"
                  accessibilityLabel={t('productSizes.addCustom', { defaultValue: 'Add your own product' })}
                >
                  <Ionicons name="add" size={26} color={colors.deepTurquoise} />
                </TouchableOpacity>
              }
            />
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
            {t('productSizes.title', { defaultValue: 'Product rules' })}
          </Text>
          <TouchableOpacity
            onPress={() => setEditing(createCustomProductSizeTarget())}
            style={styles.addButton}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel={t('productSizes.addCustom', { defaultValue: 'Add your own product' })}
          >
            <Ionicons name="add" size={26} color={colors.deepTurquoise} />
          </TouchableOpacity>
        </View>
        )}

        <View style={ps.searchContainer}>
          <View
            style={[
              ps.searchInputContainer,
              v2
                ? inputFrame
                : {
                backgroundColor: isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.06)',
                borderColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)',
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isLight ? 0.06 : 0.25,
                shadowRadius: 12,
                elevation: 3,
              },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} style={styles.searchIcon} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder={t('productSizes.searchPlaceholder', {
                defaultValue: 'Search a product you buy often',
              })}
              placeholderTextColor={colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <KeyboardAwareScrollView
          style={styles.scrollView}
          contentContainerStyle={ps.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {isSearching ? (
            <>
              {searchResults.length > 0 && (
                <RulesCard v2={v2} shadow={shadowStyles.level1} frame={listFrame}>
                  {searchResults.map(renderRow)}
                </RulesCard>
              )}
              {searchResults.length === 0 && (
                <Text style={[styles.emptyText, styles.noResultsText, { color: colors.textTertiary }]}>
                  {t('productSizes.noResults', { defaultValue: 'No products found' })}
                </Text>
              )}
              {/* The point where the user discovers we do not stock their
                  product, so the way out sits right here. */}
              <TouchableOpacity
                style={[
                  styles.addRow,
                  { borderColor: colors.deepTurquoise + '55', backgroundColor: colors.deepTurquoise + '0A' },
                ]}
                onPress={() => setEditing(createCustomProductSizeTarget(searchQuery.trim()))}
                activeOpacity={0.8}
              >
                <Ionicons name="add-circle-outline" size={20} color={colors.deepTurquoise} />
                <FitText style={[styles.addRowText, { color: colors.deepTurquoise }]} numberOfLines={1}>
                  {searchResults.length > 0
                    ? t('productSizes.addCustom', { defaultValue: 'Add your own product' })
                    : t('productSizes.addNamed', {
                        name: searchQuery.trim(),
                        defaultValue: `Add "${searchQuery.trim()}" yourself`,
                      })}
                </FitText>
              </TouchableOpacity>
            </>
          ) : savedTargets.length > 0 ? (
            <>
              <Text style={[ps.sectionTitle, { color: v2 ? colors.textTertiary : colors.text }]}>
                {t('productSizes.yourSizes', { defaultValue: 'Your rules' })}
              </Text>
              <RulesCard v2={v2} shadow={shadowStyles.level1} frame={listFrame}>
                {savedTargets.map(renderRow)}
              </RulesCard>
              <TouchableOpacity
                onPress={handleResetAll}
                style={styles.resetAllButton}
                activeOpacity={0.7}
              >
                <Text style={[styles.resetAllText, { color: colors.textSecondary }]}>
                  {t('productSizes.resetAll', { defaultValue: 'Reset all rules' })}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <Card style={[ps.emptyCard, shadowStyles.level1]} padding={spacing.xl}>
              <View style={styles.emptyState}>
                <View style={[styles.emptyIconCircle, { backgroundColor: accentSurface }]}>
                  <Ionicons name="cube-outline" size={32} color={colors.deepTurquoise} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {t('productSizes.emptyTitle', { defaultValue: 'Nothing changed yet' })}
                </Text>
                <Text style={[styles.emptyText, { color: colors.textTertiary }]}>
                  {t('productSizes.emptyBody', {
                    defaultValue:
                      'Search a product you buy often and tell us how big your pack is. We use it everywhere.',
                  })}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.addRow,
                    styles.addRowWide,
                    { borderColor: colors.deepTurquoise + '55', backgroundColor: colors.deepTurquoise + '0A' },
                  ]}
                  onPress={() => setEditing(createCustomProductSizeTarget())}
                  activeOpacity={0.8}
                >
                  <Ionicons name="add-circle-outline" size={20} color={colors.deepTurquoise} />
                  <Text style={[styles.addRowText, { color: colors.deepTurquoise }]}>
                    {t('productSizes.addCustom', { defaultValue: 'Add your own product' })}
                  </Text>
                </TouchableOpacity>
              </View>
            </Card>
          )}
        </KeyboardAwareScrollView>

        {editing && (
          <ProductSizeEditor
            target={editing}
            presetAlwaysHave={presetAlwaysHave}
            onClose={closeEditor}
            onSaved={closeEditor}
          />
        )}
      </SafeAreaView>
    </ScreenBackground>
  );
};

/** The rows' card: legacy Card, or the Profile group card under v2. */
const RulesCard: React.FC<{ v2: boolean; shadow: object; frame: object | null; children: React.ReactNode }> = ({ v2, shadow, frame, children }) =>
  v2 ? (
    <GroupCard style={[stylesV2.listCard, frame]}>{children}</GroupCard>
  ) : (
    <Card style={[styles.listCard, shadow]} padding={spacing.xl}>
      {children}
    </Card>
  );

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingVertical: spacing.md,
  },
  backButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    ...textStyles.h3,
    flex: 1,
    fontWeight: '600',
    textAlign: 'center',
  },
  addButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  searchContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.sm,
    paddingBottom: spacing.base,
  },
  // Matches the product search on the manual-add screens: same radius, height,
  // surface and shadow, so the two searches feel like one control.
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
  scrollView: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing['3xl'],
  },
  // Mirrored from ItemDetailScreen — keep in sync
  // (`label`, `sectionCard`, `detailRow`, `detailValue`, `nutritionScopePill`),
  // so the rules screen reads as the same surface as a product's own card.
  sectionTitle: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  listCard: {
    borderRadius: borderRadius.extraLarge,
    marginBottom: spacing.base,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowDivider: {
    borderBottomWidth: 1,
  },
  rowEmoji: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: spacing.lg,
  },
  addRowText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  addRowWide: { alignSelf: 'stretch' },
  rowText: { flex: 1 },
  rowName: {
    ...textStyles.bodyLarge,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  rowMeta: {
    ...textStyles.caption,
    marginTop: 2,
  },
  rowOverrides: {
    ...textStyles.caption,
    marginTop: 2,
  },
  rowValue: {
    ...textStyles.body,
    fontWeight: '600',
    marginLeft: spacing.sm,
  },
  // Quiet text action, like the "clear all" entries elsewhere in the app: a
  // whole-list wipe should not compete with the rows above it.
  resetAllButton: {
    alignSelf: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  resetAllText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  emptyCard: {
    borderRadius: borderRadius.extraLarge,
    marginTop: spacing.lg,
  },
  emptyState: {
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.base,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
  noResultsText: {
    alignSelf: 'center',
    paddingTop: spacing['2xl'],
  },
});

// Profile v2 (9 Oct): Profile page padding, the All settings search field,
// eyebrow + group card with 34pt tiles and 56pt rows.
const stylesV2 = StyleSheet.create({
  headerWrap: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm },
  searchContainer: { paddingHorizontal: layout.screenPadding, paddingTop: 0, paddingBottom: spacing.base },
  searchInputContainer: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, paddingHorizontal: spacing.md, height: 46 },
  content: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing['3xl'] },
  sectionTitle: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  listCard: { marginBottom: spacing.base },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowEmoji: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  rowName: { ...textStyles.cardTitle },
  emptyCard: { borderRadius: borderRadius.large, marginTop: spacing.lg },
});

export default ProductSizesScreen;
