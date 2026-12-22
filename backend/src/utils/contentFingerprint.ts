/**
 * Deterministic content fingerprinting (NO AI).
 *
 * sha256 fingerprint used for deduplication across sources/titles.
 */

import crypto from 'crypto';
import type { NormalizedIngredient } from './ingredientParser.js';

function normalizeStep(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeContentFingerprint(input: {
  servings?: number | null;
  ingredientsNormalized: NormalizedIngredient[];
  stepsNormalized: string[];
}): string {
  const servings = input.servings ?? null;

  const ingredientItems = (input.ingredientsNormalized || [])
    .map(i => (i.item || '').toLowerCase().trim())
    .filter(Boolean)
    .sort();

  const steps = (input.stepsNormalized || [])
    .map(normalizeStep)
    .filter(Boolean);

  const payload = {
    servings,
    ingredients: ingredientItems,
    steps,
  };

  const json = JSON.stringify(payload);
  return crypto.createHash('sha256').update(json).digest('hex');
}


