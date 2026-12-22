/**
 * Shapes of the handwritten Academy files in this folder (spec 15.2 and 22.2).
 * Generators and screens read the JSON; this file is the type side of that.
 */
import type { AcademyGiftFeature, AcademyNodeKind } from '../types';

export const ACADEMY_TRACKS = ['kitchen', 'fridge', 'market', 'save', 'nutrition', 'plan'] as const;
export type AcademyTrack = (typeof ACADEMY_TRACKS)[number];

export const ACADEMY_LEVELS = ['easy', 'medium', 'hard', 'pro'] as const;
export type AcademyLevel = (typeof ACADEMY_LEVELS)[number];

export const ACADEMY_TEMPLATES = ['L1', 'L2', 'L3', 'L7', 'learn', 'meet'] as const;
export type AcademyTemplate = (typeof ACADEMY_TEMPLATES)[number];

export const ACADEMY_TASKS = ['fill', 'meet', 'list', 'rescue', 'audit', 'plan3'] as const;
export type AcademyTask = (typeof ACADEMY_TASKS)[number];

export const STORAGE_PLACES = ['pantry', 'fridge', 'freezer'] as const;
export type StoragePlace = (typeof STORAGE_PLACES)[number];

/** i18n key for a FoodKeeper storage tip. Missing in a locale → the note is not shown. */
export function storageNoteKey(fkId: number, place: StoragePlace): string {
  return `academy.note.fk_${fkId}_${place}`;
}

export interface AcademyPathNode {
  id: string;
  day: number;
  kind: AcademyNodeKind;
  track: AcademyTrack;
  level: AcademyLevel;
  minutes: number;
  titleKey: string;
  templates?: AcademyTemplate[];
  questions?: number;
  task?: AcademyTask;
  /** 'own': questions come from the user's own fridge first, then common products (spec 4.5). */
  products?: 'own';
  /** L3 nutrients for this node (spec 5, days 10 and 17); all six when absent. */
  nutrients?: ('kcal' | 'protein' | 'fat' | 'carbs' | 'fibre' | 'sugars')[];
  video?: 'd7' | 'd11' | 'd14' | 'd21';
  recipe?:
    | { kind: 'streak'; day: 3 | 7 | 14 }
    | { kind: 'rank' }
    | { kind: 'handwritten'; id: string }
    | { kind: 'tag'; tag: string };
}

export interface AcademyPathUnit {
  id: 'u1' | 'u2' | 'u3';
  titleKey: string;
  subtitleKey: string;
  days: [number, number];
  nodes: AcademyPathNode[];
}

export interface AcademyPath {
  version: 1;
  days: 21;
  first_week: { fill: string; meet: string; list: string; rescue: string };
  units: AcademyPathUnit[];
  gifts: { feature: AcademyGiftFeature; titleKey: string; bodyKey: string }[];
}

export interface OrderSet {
  id: string;
  dishKey: string;
  whyKey: string;
  holoKey: string;
  steps: string[];
}

export interface LearnChoice {
  key: string;
  correct: boolean;
}

export interface LearnQuestion {
  id: string;
  track: AcademyTrack;
  level: AcademyLevel;
  promptKey: string;
  choices: LearnChoice[];
  whyKey: string;
  source: 'usda_fsis' | 'kitchen_technique';
  sourceKey: 'academy.source.usda_fsis' | 'academy.source.technique';
  source_ref: string;
}

export interface CookMissionStep {
  key: string;
  timer_s?: number;
  /** USDA FSIS page behind a food-safety step. */
  source_ref?: string;
}

/** A handwritten cook-mission recipe (`recipe: { kind: 'handwritten', id }`). */
export interface CookMission {
  id: string;
  titleKey: string;
  holoKey: string;
  minutes: number;
  servings: number;
  /** Profile allergy keys (`profile.allergiesList`), as in streak and rank recipes. */
  contains: string[];
  ingredients: { product_key: string; key: string }[];
  steps: CookMissionStep[];
}

export interface HoloLines {
  lesson: string[];
  cook: string[];
  welcome_back: string;
}

export interface RipenessStage {
  id: 'hard' | 'ripe' | 'soft';
  titleKey: string;
  hintKey: string;
}

export interface RipenessProduct {
  product_key: string;
  categoryKey: string;
  /** Signs only, no day counts. */
  sourceKey: 'academy.source.kitchen_guide';
  stages: RipenessStage[];
}
