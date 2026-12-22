/**
 * Deterministic recipe quality scoring (NO AI).
 */

import { detectWikiArtifacts } from './wikiCleanup.js';
import type { NormalizedIngredient } from './ingredientParser.js';

export interface QualityScoreResult {
  score: number; // 0-100
  reasons: string[]; // human-readable reasons affecting score
  signals: {
    ingredientCount: number;
    stepCount: number;
    wikiArtifacts: string[];
    missingQtyRatio: number;
    hasUrlsInSteps: boolean;
    duplicateStepCount: number;
    avgStepLen: number;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function normalizeStep(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function hasUrl(s: string): boolean {
  return /\bhttps?:\/\/|www\./i.test(s);
}

function looksWeirdNonFood(s: string): boolean {
  const t = s.toLowerCase();
  // Small deterministic set of strong signals; keep minimal to avoid false positives.
  return (
    /\b(lorem|ipsum|dummy|placeholder)\b/.test(t) ||
    /\b(category:|template:|module:)\b/.test(t)
  );
}

function countsAsQuantified(ing: NormalizedIngredient): boolean {
  if (ing.qty != null && isFinite(ing.qty)) return true;
  if (ing.unit && ['pinch', 'dash'].includes(ing.unit)) return true;
  if (ing.notes && /\b(to taste|as needed)\b/i.test(ing.notes)) return true;
  return false;
}

export function scoreRecipeQuality(input: {
  title: string;
  rawTextForArtifacts?: string | null; // original wikitext or raw payload
  ingredientsNormalized: NormalizedIngredient[];
  stepsNormalized: string[];
}): QualityScoreResult {
  const ingredientCount = (input.ingredientsNormalized || []).length;
  const stepCount = (input.stepsNormalized || []).length;

  const raw = input.rawTextForArtifacts || '';
  const wikiArtifacts = detectWikiArtifacts(raw).map(a => String(a));

  const quantifiedCount = (input.ingredientsNormalized || []).filter(countsAsQuantified).length;
  const missingQtyRatio = ingredientCount > 0 ? 1 - quantifiedCount / ingredientCount : 1;

  const normSteps = (input.stepsNormalized || []).map(normalizeStep).filter(Boolean);
  const stepLens = normSteps.map(s => s.length);
  const avgStepLen = stepLens.length ? stepLens.reduce((a, b) => a + b, 0) / stepLens.length : 0;

  const stepSet = new Set<string>();
  let duplicateStepCount = 0;
  for (const s of normSteps) {
    if (stepSet.has(s)) duplicateStepCount++;
    stepSet.add(s);
  }

  const hasUrlsInSteps = normSteps.some(hasUrl);
  const weird = looksWeirdNonFood(input.title || '') || normSteps.some(looksWeirdNonFood);

  const reasons: string[] = [];
  let score = 0;

  // Positive signals
  if (ingredientCount >= 5) score += 20;
  else if (ingredientCount >= 4) score += 10;
  else reasons.push(`low_ingredient_count:${ingredientCount}`);

  if (stepCount >= 4) score += 20;
  else if (stepCount >= 3) score += 10;
  else reasons.push(`low_step_count:${stepCount}`);

  // Basic baseline for having content
  if (ingredientCount >= 2 && stepCount >= 1) score += 30;

  // Negative signals
  if (wikiArtifacts.length > 0) {
    score -= 30;
    reasons.push(`wiki_artifacts:${wikiArtifacts.join(',')}`);
  }

  if (ingredientCount > 0 && missingQtyRatio > 0.5) {
    score -= 15;
    reasons.push(`missing_quantities_ratio:${missingQtyRatio.toFixed(2)}`);
  }

  if (avgStepLen > 0 && avgStepLen < 10) {
    score -= 10;
    reasons.push(`steps_too_short_avg:${avgStepLen.toFixed(1)}`);
  }

  if (duplicateStepCount >= 1) {
    score -= 10;
    reasons.push(`duplicate_steps:${duplicateStepCount}`);
  }

  if (hasUrlsInSteps) {
    score -= 20;
    reasons.push('urls_in_steps');
  }

  if (weird) {
    score -= 20;
    reasons.push('weird_non_food_tokens');
  }

  score = clamp(score, 0, 100);

  return {
    score,
    reasons,
    signals: {
      ingredientCount,
      stepCount,
      wikiArtifacts,
      missingQtyRatio,
      hasUrlsInSteps,
      duplicateStepCount,
      avgStepLen,
    },
  };
}


