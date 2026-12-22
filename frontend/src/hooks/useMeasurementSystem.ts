/**
 * useMeasurementSystem Hook
 *
 * Provides easy access to the user's measurement system preference,
 * display style, and the unified amount formatting API.
 */

import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserStore } from '@/store/useUserStore';
import {
  type MeasurementSystem,
  type AmountDisplayStyle,
  type FormattedAmount,
  type AmountFormatOptions,
  formatAmount,
  formatAmountString,
  normalizeUnit,
  getUnitOptions,
  getRecipeUnitOptions,
  getDefaultUnit,
  getDefaultUnitForCategory,
  formatQuantityValueCompat,
  convertForSystem,
} from '@/utils/amountSystem';
import { getMeasurementSystem } from '@/utils/unitConversion';

const UNIT_TRANSLATION_MAP: Record<string, string> = {
  'pcs': 'pcs',
  'pc': 'pcs',
  'pieces': 'pieces',
  'piece': 'pieces',
  'kg': 'kg',
  'g': 'g',
  'г': 'g',
  'ml': 'ml',
  'L': 'L',
  'l': 'L',
  'cups': 'cups',
  'cup': 'cups',
  'tbsp': 'tbsp',
  'tsp': 'tsp',
  'lb': 'lb',
  'lbs': 'lb',
  'oz': 'oz',
  'ounce': 'oz',
  'ounces': 'oz',
  'унц': 'oz',
  'унція': 'oz',
  'унції': 'oz',
  'унция': 'oz',
  'унции': 'oz',
  'fl oz': 'floz',
  'gal': 'gal',
  'small': 'small',
  'medium': 'medium',
  'large': 'large',
  'bunch': 'bunch',
  'clove': 'clove',
  'cloves': 'cloves',
  'slice': 'slice',
  'slices': 'slices',
  'pinch': 'pinch',
  'handful': 'handful',
  'sprig': 'sprig',
  'sprigs': 'sprigs',
  'head': 'head',
  'stalk': 'stalk',
  'stalks': 'stalks',
  'can': 'can',
  'cans': 'cans',
  'jar': 'jar',
  'package': 'package',
  'packet': 'packet',
  'bottle': 'bottle',
  'bottles': 'bottles',
  'leaves': 'leaves',
  'leaf': 'leaf',
  'box': 'box',
  'boxes': 'boxes',
  'pack': 'pack',
  'packs': 'packs',
  'dash': 'dash',
  'drop': 'drop',
};

export const useMeasurementSystem = () => {
  const units = useUserStore((s) => s.settings?.units);
  const country = useUserStore((s) => s.settings?.country);
  const amountDisplayStyle = useUserStore((s) => s.settings?.amountDisplayStyle);
  const { t } = useTranslation();

  const measurementSystem: MeasurementSystem = useMemo(() => {
    if (units) return units;
    return getMeasurementSystem(country);
  }, [units, country]);

  const displayStyle: AmountDisplayStyle = useMemo(() => {
    return amountDisplayStyle || 'simple';
  }, [amountDisplayStyle]);

  const isImperial = measurementSystem === 'imperial';

  const translateUnit = useCallback(
    (unit: string | undefined | null): string => {
      if (!unit || typeof unit !== 'string') {
        return t('inventory.units.pcs', { defaultValue: 'pcs' });
      }
      const normalizedUnit = unit.toLowerCase().trim();
      const translationKey = UNIT_TRANSLATION_MAP[normalizedUnit] || UNIT_TRANSLATION_MAP[unit] || normalizedUnit;
      const translated = t(`inventory.units.${translationKey}`, { defaultValue: '' });
      if (translated && translated !== `inventory.units.${translationKey}` && translated !== '') {
        return translated;
      }
      return unit;
    },
    [t]
  );

  /**
   * The primary formatter — returns a full FormattedAmount object.
   * Uses the new amount system with smart display.
   */
  const format = useCallback(
    (value: number | undefined | null, unit: string | undefined | null, overrides?: Partial<AmountFormatOptions>): FormattedAmount => {
      return formatAmount(value, unit, {
        system: measurementSystem,
        style: displayStyle,
        translateUnit,
        ...overrides,
      });
    },
    [measurementSystem, displayStyle, translateUnit]
  );

  /**
   * Quick formatter — returns just the string.
   * Drop-in replacement for the old formatWithUnit.
   */
  const formatWithUnit = useCallback(
    (value: number | undefined | null, unit: string | undefined | null): string => {
      return formatAmountString(value, unit, {
        system: measurementSystem,
        style: displayStyle,
        translateUnit,
      });
    },
    [measurementSystem, displayStyle, translateUnit]
  );

  const convert = useCallback(
    (value: number | undefined | null, unit: string | undefined | null) => {
      const safeValue = typeof value === 'number' && !isNaN(value) ? value : 0;
      const safeUnit = typeof unit === 'string' ? unit : 'pcs';
      return convertForSystem(safeValue, safeUnit, measurementSystem);
    },
    [measurementSystem]
  );

  const getUnit = useCallback(
    (unit: string | undefined | null) => {
      const safeUnit = typeof unit === 'string' ? unit : 'pcs';
      const converted = convertForSystem(0, safeUnit, measurementSystem);
      return translateUnit(converted.unit);
    },
    [measurementSystem, translateUnit]
  );

  const formatValue = useCallback((value: number | undefined | null) => {
    return formatQuantityValueCompat(value);
  }, []);

  const unitOptions = useMemo(() => {
    return getUnitOptions(measurementSystem);
  }, [measurementSystem]);

  const recipeUnitOptions = useMemo(() => {
    return getRecipeUnitOptions(measurementSystem);
  }, [measurementSystem]);

  return useMemo(
    () => ({
      measurementSystem,
      displayStyle,
      isImperial,
      format,
      formatWithUnit,
      convert,
      getUnit,
      formatValue,
      translateUnit,
      unitOptions,
      recipeUnitOptions,
      getDefaultUnit,
      getDefaultUnitForCategory,
      normalizeUnit,
    }),
    [
      measurementSystem,
      displayStyle,
      isImperial,
      format,
      formatWithUnit,
      convert,
      getUnit,
      formatValue,
      translateUnit,
      unitOptions,
      recipeUnitOptions,
    ],
  );
};
