/**
 * ProductSuggestionChips — Holo's product base under a name field.
 *
 * Approved on mockup 15 Oct (Mariia: chips as shown, without the data-source
 * line). Sits directly under the emoji + name row of the four product editors
 * (Item details, Add item, the manual-add editor modal, the shopping → fridge
 * editor modal) and shows up to five packaged products that match what the
 * user is typing: emoji, name in the app's language, kcal per 100 g. A tap
 * hands the product to the screen, which fills its own fields; the row then
 * hides until the text changes again.
 *
 * Quiet by design: nothing until two characters are typed, nothing while the
 * field still holds the name the screen opened with, nothing when the base has
 * no match or the phone is offline. Card fill and border tokens only — picking
 * a suggestion is not the primary action, so no turquoise.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';
import { searchProductBase, type BaseProduct } from '@/services/productBaseSearchService';

export interface ProductSuggestionChipsProps {
  /** The name field's current text. */
  query: string;
  /** The chosen product; the screen fills name, emoji, nutrition (and section on a new item). */
  onPick: (product: BaseProduct) => void;
  testID?: string;
}

const MIN_QUERY_LENGTH = 2;
/** Same pause the Add manually grids use. */
const DEBOUNCE_MS = 200;
const MAX_CHIPS = 5;

const norm = (s: string): string => s.trim().toLowerCase();

/** One chip per name the user reads: the base often holds the same pack in several sizes. */
export function uniqueByName(products: BaseProduct[]): BaseProduct[] {
  const seen = new Set<string>();
  return products.filter((p) => {
    const key = norm(p.name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const ProductSuggestionChips: React.FC<ProductSuggestionChipsProps> = ({ query, onPick, testID }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  /** The text the field opened with: an existing product's name is not a search. */
  const initialQuery = useRef(norm(query));
  const [picked, setPicked] = useState<string | null>(null);
  const [products, setProducts] = useState<BaseProduct[]>([]);
  const requestIdRef = useRef(0);

  const trimmed = query.trim();
  const dormant =
    trimmed.length < MIN_QUERY_LENGTH || norm(trimmed) === initialQuery.current || (picked !== null && norm(trimmed) === picked);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    if (dormant) {
      setProducts([]);
      return;
    }
    const handle = setTimeout(() => {
      // searchProductBase never rejects: [] when offline or the server is down.
      searchProductBase(trimmed, i18n.language, MAX_CHIPS * 2).then((rows) => {
        if (requestIdRef.current !== requestId) return;
        setProducts(uniqueByName(rows).slice(0, MAX_CHIPS));
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [trimmed, dormant, i18n.language]);

  if (dormant || products.length === 0) return null;

  const kcalUnit = t('profile.insights.kcalUnit', { defaultValue: 'kcal' });

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      style={styles.row}
      contentContainerStyle={styles.content}
      testID={testID}
    >
      {products.map((product) => {
        const kcal = product.kcal_per_100g != null ? `${Math.round(product.kcal_per_100g)} ${kcalUnit}` : null;
        return (
          <TouchableOpacity
            key={product.code}
            onPress={() => {
              setPicked(norm(product.name));
              onPick(product);
            }}
            style={[styles.chip, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={kcal ? `${product.name}, ${kcal}` : product.name}
            testID={testID ? `${testID}-chip` : undefined}
          >
            <HoloEmoji emoji={product.emoji ?? undefined} name={product.product_name ?? product.name} size={18} />
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
              {product.name}
            </Text>
            {kcal ? <Text style={[styles.kcal, { color: colors.textTertiary }]}>{kcal}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: {
    marginTop: spacing.md,
    flexGrow: 0,
  },
  content: {
    gap: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 40,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: borderRadius.large,
    borderWidth: 1,
    maxWidth: 260,
  },
  name: {
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  kcal: {
    fontSize: 12,
  },
});
