/**
 * Unit Localization Utility
 * Handles unit formatting, decimal separators, pluralization, and number formatting
 * for all supported languages
 */

import { SupportedLanguageCode } from './languageDetection.js';

export interface UnitLocalizationProfile {
  /** Decimal separator (e.g., '.' for EN, ',' for DE/FR/ES/etc.) */
  decimalSeparator: string;
  /** Thousands separator (e.g., ',' for EN, '.' for DE/FR/ES/etc.) */
  thousandsSeparator: string;
  /** Unit abbreviations mapping */
  units: Record<string, string>;
  /** Pluralization rules */
  pluralize: (word: string, count: number) => string;
  /** Format number with proper separators */
  formatNumber: (num: number, decimals?: number) => string;
  /** Format time (minutes) */
  formatTime: (minutes: number) => string;
  /** Format temperature */
  formatTemperature: (celsius: number) => string;
}

/**
 * Unit localization profiles for each language
 */
const UNIT_PROFILES: Record<SupportedLanguageCode, UnitLocalizationProfile> = {
  en: {
    decimalSeparator: '.',
    thousandsSeparator: ',',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'L',
      tbsp: 'tbsp',
      tsp: 'tsp',
      cup: 'cup',
      cups: 'cups',
      piece: 'piece',
      pieces: 'pieces',
      clove: 'clove',
      cloves: 'cloves',
    },
    pluralize: (word: string, count: number) => {
      if (count === 1) return word;
      if (word.endsWith('y')) return word.slice(0, -1) + 'ies';
      if (word.endsWith('s') || word.endsWith('x') || word.endsWith('z') || word.endsWith('ch') || word.endsWith('sh')) return word + 'es';
      return word + 's';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} minute${minutes !== 1 ? 's' : ''}`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} hour${hours !== 1 ? 's' : ''}`;
      return `${hours} hour${hours !== 1 ? 's' : ''} ${mins} minute${mins !== 1 ? 's' : ''}`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  ua: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'г',
      kg: 'кг',
      ml: 'мл',
      l: 'л',
      tbsp: 'ст. л.',
      tsp: 'ч. л.',
      cup: 'чашка',
      cups: 'чашки',
      piece: 'шт',
      pieces: 'шт',
      clove: 'зубчик',
      cloves: 'зубчики',
    },
    pluralize: (word: string, count: number) => {
      // Ukrainian has complex pluralization rules
      // Simplified version - in production, use a proper Ukrainian pluralization library
      if (count === 1 || (count % 10 === 1 && count % 100 !== 11)) return word;
      if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20)) {
        // Genitive singular form
        return word + 'и';
      }
      // Genitive plural form
      return word + 'ів';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) {
        const plural = minutes % 10 === 1 && minutes % 100 !== 11 ? 'хвилину' : 
                      minutes % 10 >= 2 && minutes % 10 <= 4 && (minutes % 100 < 10 || minutes % 100 >= 20) ? 'хвилини' : 'хвилин';
        return `${minutes} ${plural}`;
      }
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      const hourPlural = hours % 10 === 1 && hours % 100 !== 11 ? 'годину' :
                        hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 10 || hours % 100 >= 20) ? 'години' : 'годин';
      if (mins === 0) return `${hours} ${hourPlural}`;
      const minPlural = mins % 10 === 1 && mins % 100 !== 11 ? 'хвилину' :
                        mins % 10 >= 2 && mins % 10 <= 4 && (mins % 100 < 10 || mins % 100 >= 20) ? 'хвилини' : 'хвилин';
      return `${hours} ${hourPlural} ${mins} ${minPlural}`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  ru: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'г',
      kg: 'кг',
      ml: 'мл',
      l: 'л',
      tbsp: 'ст. л.',
      tsp: 'ч. л.',
      cup: 'чашка',
      cups: 'чашки',
      piece: 'шт',
      pieces: 'шт',
      clove: 'зубчик',
      cloves: 'зубчики',
    },
    pluralize: (word: string, count: number) => {
      // Russian pluralization (simplified)
      if (count % 10 === 1 && count % 100 !== 11) return word;
      if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20)) {
        return word + 'а';
      }
      return word + 'ов';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) {
        const plural = minutes % 10 === 1 && minutes % 100 !== 11 ? 'минуту' :
                      minutes % 10 >= 2 && minutes % 10 <= 4 && (minutes % 100 < 10 || minutes % 100 >= 20) ? 'минуты' : 'минут';
        return `${minutes} ${plural}`;
      }
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      const hourPlural = hours % 10 === 1 && hours % 100 !== 11 ? 'час' :
                        hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 10 || hours % 100 >= 20) ? 'часа' : 'часов';
      if (mins === 0) return `${hours} ${hourPlural}`;
      const minPlural = mins % 10 === 1 && mins % 100 !== 11 ? 'минуту' :
                        mins % 10 >= 2 && mins % 10 <= 4 && (mins % 100 < 10 || mins % 100 >= 20) ? 'минуты' : 'минут';
      return `${hours} ${hourPlural} ${mins} ${minPlural}`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  lt: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'valg.',
      tsp: 'šaukšt.',
      cup: 'puodelis',
      cups: 'puodeliai',
      piece: 'vnt',
      pieces: 'vnt',
      clove: 'skiltelė',
      cloves: 'skiltelės',
    },
    pluralize: (word: string, count: number) => {
      // Lithuanian pluralization (simplified)
      if (count === 1 || (count % 10 === 1 && count % 100 !== 11)) return word;
      return word + 'ai';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min.`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} val.`;
      return `${hours} val. ${mins} min.`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  pl: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'łyżka',
      tsp: 'łyżeczka',
      cup: 'szklanka',
      cups: 'szklanki',
      piece: 'szt',
      pieces: 'szt',
      clove: 'ząbek',
      cloves: 'ząbki',
    },
    pluralize: (word: string, count: number) => {
      // Polish pluralization (simplified)
      if (count === 1) return word;
      if (word.endsWith('a')) return word.slice(0, -1) + 'y';
      if (word.endsWith('ek')) return word.slice(0, -2) + 'ki';
      return word + 'y';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) {
        const plural = minutes === 1 ? 'minutę' : minutes < 5 ? 'minuty' : 'minut';
        return `${minutes} ${plural}`;
      }
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      const hourPlural = hours === 1 ? 'godzinę' : hours < 5 ? 'godziny' : 'godzin';
      if (mins === 0) return `${hours} ${hourPlural}`;
      const minPlural = mins === 1 ? 'minutę' : mins < 5 ? 'minuty' : 'minut';
      return `${hours} ${hourPlural} ${mins} ${minPlural}`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  de: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'EL',
      tsp: 'TL',
      cup: 'Tasse',
      cups: 'Tassen',
      piece: 'Stück',
      pieces: 'Stücke',
      clove: 'Zehe',
      cloves: 'Zehen',
    },
    pluralize: (word: string, count: number) => {
      // German pluralization (simplified)
      if (count === 1) return word;
      if (word.endsWith('e')) return word + 'n';
      if (word.endsWith('el') || word.endsWith('er') || word.endsWith('en')) return word;
      return word + 'e';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} Min.`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} Std.`;
      return `${hours} Std. ${mins} Min.`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  ro: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'lingură',
      tsp: 'linguriță',
      cup: 'cană',
      cups: 'căni',
      piece: 'buc',
      pieces: 'buc',
      clove: 'cățel',
      cloves: 'căței',
    },
    pluralize: (word: string, count: number) => {
      // Romanian pluralization (simplified)
      if (count === 1) return word;
      if (word.endsWith('ă')) return word.slice(0, -1) + 'e';
      if (word.endsWith('e')) return word + 'uri';
      return word + 'uri';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min.`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} ore`;
      return `${hours} ore ${mins} min.`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  it: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'cucchiaio',
      tsp: 'cucchiaino',
      cup: 'tazza',
      cups: 'tazze',
      piece: 'pezzo',
      pieces: 'pezzi',
      clove: 'spicchio',
      cloves: 'spicchi',
    },
    pluralize: (word: string, count: number) => {
      // Italian pluralization (simplified)
      if (count === 1) return word;
      if (word.endsWith('o')) return word.slice(0, -1) + 'i';
      if (word.endsWith('a')) return word.slice(0, -1) + 'e';
      if (word.endsWith('e')) return word.slice(0, -1) + 'i';
      return word + 'i';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} ore`;
      return `${hours} ore ${mins} min`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  fr: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'c. à soupe',
      tsp: 'c. à café',
      cup: 'tasse',
      cups: 'tasses',
      piece: 'pièce',
      pieces: 'pièces',
      clove: 'gousse',
      cloves: 'gousses',
    },
    pluralize: (word: string, count: number) => {
      // French pluralization (simplified)
      if (count <= 1) return word;
      if (word.endsWith('al')) return word.slice(0, -2) + 'aux';
      if (word.endsWith('eau') || word.endsWith('eu')) return word + 'x';
      if (word.endsWith('s') || word.endsWith('x') || word.endsWith('z')) return word;
      return word + 's';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} h`;
      return `${hours} h ${mins} min`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  es: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'cda',
      tsp: 'cdta',
      cup: 'taza',
      cups: 'tazas',
      piece: 'pieza',
      pieces: 'piezas',
      clove: 'diente',
      cloves: 'dientes',
    },
    pluralize: (word: string, count: number) => {
      // Spanish pluralization (simplified)
      if (count === 1) return word;
      if (word.endsWith('z')) return word.slice(0, -1) + 'ces';
      if (word.endsWith('s') || word.endsWith('x')) return word;
      if (word.endsWith('ón')) return word.slice(0, -2) + 'ones';
      return word + 's';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} h`;
      return `${hours} h ${mins} min`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  nl: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'el',
      tsp: 'tl',
      cup: 'kopje',
      cups: 'kopjes',
      piece: 'stuk',
      pieces: 'stuks',
      clove: 'teentje',
      cloves: 'teentjes',
    },
    pluralize: (word: string, count: number) => {
      if (count === 1) return word;
      if (word.endsWith('je')) return word + 's';
      if (word.endsWith('s') || word.endsWith('x') || word.endsWith('z')) return word + 'en';
      return word + 'en';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min.`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} uur`;
      return `${hours} uur ${mins} min.`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  sv: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'msk',
      tsp: 'tsk',
      cup: 'kopp',
      cups: 'koppar',
      piece: 'st',
      pieces: 'st',
      clove: 'klyfta',
      cloves: 'klyftor',
    },
    pluralize: (word: string, count: number) => {
      if (count === 1) return word;
      if (word.endsWith('a')) return word.slice(0, -1) + 'or';
      return word + 'ar';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} tim`;
      return `${hours} tim ${mins} min`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  da: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'spsk',
      tsp: 'tsk',
      cup: 'kop',
      cups: 'kopper',
      piece: 'stk',
      pieces: 'stk',
      clove: 'fed',
      cloves: 'fed',
    },
    pluralize: (word: string, count: number) => {
      if (count === 1) return word;
      if (word.endsWith('e')) return word + 'r';
      return word + 'er';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min.`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} t`;
      return `${hours} t ${mins} min.`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  fi: {
    decimalSeparator: ',',
    thousandsSeparator: ' ',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'rkl',
      tsp: 'tl',
      cup: 'kuppi',
      cups: 'kupit',
      piece: 'kpl',
      pieces: 'kpl',
      clove: 'kynsi',
      cloves: 'kynttä',
    },
    pluralize: (word: string, count: number) => {
      if (count === 1) return word;
      if (word.endsWith('i')) return word.slice(0, -1) + 'it';
      return word + 't';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} t`;
      return `${hours} t ${mins} min`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
  pt: {
    decimalSeparator: ',',
    thousandsSeparator: '.',
    units: {
      g: 'g',
      kg: 'kg',
      ml: 'ml',
      l: 'l',
      tbsp: 'colher de sopa',
      tsp: 'colher de chá',
      cup: 'xícara',
      cups: 'xícaras',
      piece: 'un',
      pieces: 'un',
      clove: 'dente',
      cloves: 'dentes',
    },
    pluralize: (word: string, count: number) => {
      if (count === 1) return word;
      if (word.endsWith('ão')) return word.slice(0, -2) + 'ões';
      if (word.endsWith('m')) return word.slice(0, -1) + 'ns';
      if (word.endsWith('r') || word.endsWith('z') || word.endsWith('s')) return word + 'es';
      return word + 's';
    },
    formatNumber: (num: number, decimals = 2) => {
      return num.toFixed(decimals).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    },
    formatTime: (minutes: number) => {
      if (minutes < 60) return `${minutes} min`;
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) return `${hours} h`;
      return `${hours} h ${mins} min`;
    },
    formatTemperature: (celsius: number) => `${celsius}°C`,
  },
};

/**
 * Get unit localization profile for a language
 */
export function getUnitLocalizationProfile(language: SupportedLanguageCode): UnitLocalizationProfile {
  return UNIT_PROFILES[language] || UNIT_PROFILES.en;
}

/**
 * Format a quantity with unit in the specified language
 */
export function formatQuantity(
  quantity: number,
  unit: string,
  language: SupportedLanguageCode = 'en'
): string {
  const profile = getUnitLocalizationProfile(language);
  const formattedNumber = profile.formatNumber(quantity, quantity % 1 === 0 ? 0 : 2);
  const localizedUnit = profile.units[unit.toLowerCase()] || unit;
  
  // Handle pluralization for countable units
  const countableUnits = ['piece', 'pieces', 'clove', 'cloves', 'cup', 'cups'];
  if (countableUnits.includes(unit.toLowerCase())) {
    const pluralizedUnit = profile.pluralize(localizedUnit, quantity);
    return `${formattedNumber} ${pluralizedUnit}`;
  }
  
  return `${formattedNumber} ${localizedUnit}`;
}

/**
 * Localize a unit name
 */
export function localizeUnit(unit: string, language: SupportedLanguageCode = 'en'): string {
  const profile = getUnitLocalizationProfile(language);
  return profile.units[unit.toLowerCase()] || unit;
}

/**
 * Format a number according to language conventions
 */
export function formatLocalizedNumber(
  num: number,
  language: SupportedLanguageCode = 'en',
  decimals: number = 2
): string {
  const profile = getUnitLocalizationProfile(language);
  return profile.formatNumber(num, decimals);
}

