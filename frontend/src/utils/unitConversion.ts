/**
 * Unit Conversion Utility
 *
 * Backward-compatible wrapper around the new amountSystem.
 * All public exports are preserved for existing call sites.
 * New code should use amountSystem.ts directly via the useMeasurementSystem hook.
 */

import {
  type MeasurementSystem as AmountMeasurementSystem,
  formatAmount,
  formatQuantityValueCompat,
  convertForSystem,
  normalizeUnit,
  getUnitOptions as amountGetUnitOptions,
} from './amountSystem';

export type MeasurementSystem = AmountMeasurementSystem;

export const IMPERIAL_COUNTRIES = ['US', 'LR', 'MM'] as const;

export const getMeasurementSystem = (countryCode?: string): MeasurementSystem => {
  if (!countryCode) return 'metric';
  return IMPERIAL_COUNTRIES.includes(countryCode as typeof IMPERIAL_COUNTRIES[number])
    ? 'imperial'
    : 'metric';
};

export const convertQuantity = (
  value: number | undefined | null,
  unit: string | undefined | null,
  targetSystem: MeasurementSystem
): { value: number; unit: string } => {
  const safeValue = typeof value === 'number' && !isNaN(value) ? value : 0;
  const safeUnit = typeof unit === 'string' ? unit : '';
  return convertForSystem(safeValue, safeUnit, targetSystem);
};

export const formatQuantityValue = (value: number | undefined | null): string => {
  return formatQuantityValueCompat(value);
};

export const formatQuantityWithUnit = (
  value: number | undefined | null,
  unit: string | undefined | null,
  measurementSystem: MeasurementSystem = 'metric',
  translateUnit?: (unit: string) => string
): string => {
  const result = formatAmount(value, unit, {
    system: measurementSystem,
    style: 'simple',
    translateUnit,
  });
  return result.formatted;
};

export const getDisplayUnit = (
  unit: string | undefined | null,
  measurementSystem: MeasurementSystem = 'metric'
): string => {
  if (!unit || typeof unit !== 'string') return 'pcs';
  const converted = convertForSystem(0, unit, measurementSystem);
  return converted.unit;
};

export const isWeightUnit = (unit: string): boolean => {
  const u = normalizeUnit(unit);
  return ['kg', 'g', 'lb', 'oz'].includes(u);
};

export const isVolumeUnit = (unit: string): boolean => {
  const u = normalizeUnit(unit);
  return ['ml', 'L', 'fl oz', 'gal'].includes(u);
};

export const getDefaultUnitOptions = (measurementSystem: MeasurementSystem = 'metric'): string[] => {
  return amountGetUnitOptions(measurementSystem);
};
