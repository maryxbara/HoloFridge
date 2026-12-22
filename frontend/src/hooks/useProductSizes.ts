/**
 * Read and write the user's product rules: pack/piece size and nutrition.
 *
 * Saving updates the user store (which mirrors the map into the pure
 * `productSizeOverrides` module the conversion utils read from) and then syncs
 * to `user_settings.product_sizes`. The local write is not awaited on the
 * network: a failed sync leaves the value applied on this device, protected
 * from the server's older copy, and it is re-sent until it lands.
 */

import { useCallback } from 'react';
import { useUserStore } from '@/store/useUserStore';
import {
  clampProductSize,
  sanitizeProductNutrition,
  type ProductNutritionOverride,
  type ProductRule,
  type ProductSizeKind,
  type ProductSizeOverrides,
} from '@/utils/productSizeOverrides';

export function useProductSizes() {
  const productSizes = useUserStore((state) => state.settings.productSizes);
  const saveSettings = useUserStore((state) => state.saveSettings);

  const persist = useCallback(
    (next: ProductSizeOverrides) => {
      saveSettings({ productSizes: next });
    },
    [saveSettings],
  );

  /**
   * Save one product's rule. Each part is patched independently: leave a
   * part `undefined` to keep what is stored, pass `null` (or `false` for
   * `alwaysHave`) to drop it. A rule left with nothing set is deleted, so
   * clearing everything is the same as a reset.
   *
   * Size and nutrition go out in a single write — two calls from one Save would
   * both build on the same stale map and the second would undo the first.
   *
   * The `custom` options only apply to products the catalog does not stock:
   * `name` and `kind` have no catalog entry to be read back from, and
   * `replaceKey` drops the entry the product was previously stored under, since
   * renaming it changes its key — done in the same write so the old key cannot
   * survive a failed second one.
   */
  const setProductRule = useCallback(
    (
      key: string,
      rule: {
        amount?: number | null;
        unit?: string;
        nutrition?: ProductNutritionOverride | null;
        alwaysHave?: boolean | null;
      },
      custom?: { name?: string; kind?: ProductSizeKind; replaceKey?: string },
    ) => {
      if (!key) return false;
      const next = { ...(productSizes ?? {}) };
      const previous = next[custom?.replaceKey || key] ?? next[key];
      if (custom?.replaceKey && custom.replaceKey !== key) delete next[custom.replaceKey];

      const entry: ProductRule = {};

      // Size: keep, replace or drop.
      if (rule.amount === undefined) {
        if (previous?.amount != null && previous.unit) {
          entry.amount = previous.amount;
          entry.unit = previous.unit;
        }
      } else if (rule.amount != null && rule.unit) {
        const clamped = clampProductSize(rule.amount, rule.unit);
        if (clamped != null) {
          entry.amount = clamped;
          entry.unit = rule.unit;
        }
      }

      // Nutrition: same three cases.
      const nutrition =
        rule.nutrition === undefined
          ? sanitizeProductNutrition(previous?.nutrition)
          : sanitizeProductNutrition(rule.nutrition);
      if (nutrition) entry.nutrition = nutrition;

      // Always at home: keep, set or drop.
      const alwaysHave = rule.alwaysHave === undefined ? previous?.alwaysHave === true : rule.alwaysHave === true;
      if (alwaysHave) entry.alwaysHave = true;

      if (entry.amount == null && !entry.nutrition && !entry.alwaysHave) {
        // Nothing left to remember: the product goes back to defaults.
        if (!next[key]) {
          if (custom?.replaceKey && custom.replaceKey !== key) persist(next);
          return true;
        }
        delete next[key];
        persist(next);
        return true;
      }

      const name = custom?.name ?? previous?.name;
      const kind = custom?.kind ?? previous?.kind;
      if (name) entry.name = name;
      if (kind) entry.kind = kind;
      next[key] = entry;
      persist(next);
      return true;
    },
    [persist, productSizes],
  );

  /** Save only the size half, leaving any nutrition rule untouched. */
  const setProductSize = useCallback(
    (
      key: string,
      amount: number,
      unit: string,
      custom?: { name?: string; kind?: ProductSizeKind; replaceKey?: string },
    ) => {
      if (clampProductSize(amount, unit) == null) return false;
      return setProductRule(key, { amount, unit }, custom);
    },
    [setProductRule],
  );

  /** Drop the whole rule so the defaults apply again. */
  const resetProductSize = useCallback(
    (key: string) => {
      if (!key || !productSizes?.[key]) return;
      const next = { ...productSizes };
      delete next[key];
      persist(next);
    },
    [persist, productSizes],
  );

  /** Drop every rule, so every product goes back to Holo's own numbers. */
  const resetAllProductSizes = useCallback(() => {
    if (!productSizes || Object.keys(productSizes).length === 0) return;
    persist({});
  }, [persist, productSizes]);

  return {
    productSizes: productSizes ?? {},
    setProductRule,
    setProductSize,
    resetProductSize,
    resetAllProductSizes,
  };
}
