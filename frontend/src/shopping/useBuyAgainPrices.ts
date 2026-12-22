/**
 * Prices for Buy again, phone only. Starts from the same local estimate the
 * budget ring uses, then calibrates against "what you paid" saved on recent
 * lists (see `calibrationFactor` / `shownPriceMinor` in buyAgain.ts).
 */

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { countryAdjustedPriceUSD, estimateItemPriceUSD } from '@/utils/averageProductPrices';
import { convertPrice } from '@/utils/currencyConversion';
import { toMinor } from '@/utils/money';
import { calibrationFactor, shownPriceMinor, type PastLine, type PastList, type UsualSize } from '@/shopping/buyAgain';

/** Lists whose saved "what you paid" is read; calibration uses the first five that have one. */
const PAID_LOOKUP_LISTS = 20;

/** Same key the list view writes when the user enters what they paid. */
export const paidTotalKey = (listId: string) => `shopping_actual_total_${listId}_solo`;

export function rawPriceMinor(name: string, size: UsualSize | null, country: string, currency: string): number {
  const usd = countryAdjustedPriceUSD(estimateItemPriceUSD(name, size?.quantity ?? 1, size?.unit ?? 'pieces'), country);
  return toMinor(convertPrice(usd, currency), currency);
}

function lineSize(line: PastLine): UsualSize {
  const q = Number(line.original_quantity);
  if (line.original_unit && Number.isFinite(q) && q > 0) return { quantity: q, unit: line.original_unit };
  return { quantity: Number(line.quantity) || 1, unit: line.unit || 'pieces' };
}

export interface BuyAgainPrices {
  factor: number | null;
  /** Saved "what you paid" per list id, in minor units of the current currency. */
  paidByList: Record<string, number>;
  priceOf: (name: string, size: UsualSize | null) => number;
  /** Estimated total of a past list, at the prices shown. */
  listTotal: (list: PastList) => number;
}

export function useBuyAgainPrices(lists: readonly PastList[], country: string, currency: string, refreshKey: unknown): BuyAgainPrices {
  const recent = React.useMemo(
    () => [...lists].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, PAID_LOOKUP_LISTS),
    [lists],
  );
  const recentKey = recent.map((l) => l.id).join('|');
  const [paidByList, setPaidByList] = React.useState<Record<string, number>>({});

  React.useEffect(() => {
    let cancelled = false;
    if (recent.length === 0) {
      setPaidByList({});
      return;
    }
    (async () => {
      try {
        const rows = await AsyncStorage.multiGet(recent.map((l) => paidTotalKey(l.id)));
        const out: Record<string, number> = {};
        rows.forEach(([, raw], i) => {
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.currency === currency && typeof parsed.minor === 'number' && parsed.minor > 0) out[recent[i].id] = parsed.minor;
          } catch {
            // A damaged entry is ignored; the list keeps its estimate.
          }
        });
        if (!cancelled) setPaidByList(out);
      } catch {
        if (!cancelled) setPaidByList({});
      }
    })();
    return () => {
      cancelled = true;
    };
    // recentKey stands in for `recent`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentKey, currency, refreshKey]);

  const rawListTotal = React.useCallback(
    (list: PastList) => (list.items ?? []).reduce((s, i) => s + rawPriceMinor(i.name, lineSize(i), country, currency), 0),
    [country, currency],
  );

  const factor = React.useMemo(
    () => calibrationFactor(recent.filter((l) => paidByList[l.id]).map((l) => ({ paidMinor: paidByList[l.id], estimateMinor: rawListTotal(l) }))),
    [recent, paidByList, rawListTotal],
  );

  const priceOf = React.useCallback(
    (name: string, size: UsualSize | null) => shownPriceMinor(rawPriceMinor(name, size, country, currency), factor, currency),
    [country, currency, factor],
  );
  const listTotal = React.useCallback(
    (list: PastList) => (list.items ?? []).reduce((s, i) => s + priceOf(i.name, lineSize(i)), 0),
    [priceOf],
  );

  return { factor, paidByList, priceOf, listTotal };
}
