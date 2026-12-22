/**
 * Backfill nutrition per 100g for all recipes in recipes_core.
 * Computes total_weight_g and calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g
 * from ingredients; falls back to estimated weight from servings when ingredient weight is 0.
 *
 * Run from backend dir: npm run backfill:nutrition-per-100g
 * Or: npx tsx src/scripts/backfillNutritionPer100g.ts
 * Optional: BACKFILL_FORCE=1 to recompute even when per_100g already set.
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { calculateNutritionAndWeightFromIngredients } from '../services/nutritionCalculationService.js';

dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BATCH_SIZE = 100;
const FORCE = process.env.BACKFILL_FORCE === '1';

function normalizeIngredient(ing: any): { name: string; quantity: number; unit: string } {
  const name = typeof ing?.name === 'string' ? ing.name : (ing?.item ?? ing?.ingredient ?? '');
  const quantity = typeof ing?.quantity === 'number' ? ing.quantity : parseFloat(String(ing?.quantity ?? 1)) || 1;
  const unit = typeof ing?.unit === 'string' ? ing.unit : (ing?.unit ?? 'g');
  return { name: String(name).trim(), quantity, unit: String(unit).trim() || 'g' };
}

async function main() {
  console.log('Backfilling nutrition per 100g for recipes_core...');
  if (FORCE) console.log('FORCE=1: recomputing all rows.\n');

  let offset = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;

  while (true) {
    const { data: rows, error } = await supabase
      .from('recipes_core')
      .select('id, ingredients, servings, calories, protein, carbs, fats, total_weight_g, calories_per_100g')
      .order('id', { ascending: true })
      .range(offset, offset + BATCH_SIZE - 1);

    if (error) {
      console.error('Fetch error:', error);
      break;
    }
    if (!rows?.length) break;

    for (const row of rows) {
      const hasPer100 = row.calories_per_100g != null && row.calories_per_100g > 0;
      if (!FORCE && hasPer100) {
        skipped++;
        continue;
      }

      const ingredients = Array.isArray(row.ingredients) ? row.ingredients : [];
      const normalized = ingredients.map(normalizeIngredient).filter((i) => i.name.length > 0);
      const servings = Math.max(1, Number(row.servings) || 4);

      let totalWeightG: number;
      let calories_per_100g: number | null;
      let protein_per_100g: number | null;
      let carbs_per_100g: number | null;
      let fats_per_100g: number | null;

      if (normalized.length > 0) {
        const result = await calculateNutritionAndWeightFromIngredients(normalized);
        totalWeightG = result.totalWeightG;
        calories_per_100g = result.calories_per_100g;
        protein_per_100g = result.protein_per_100g;
        carbs_per_100g = result.carbs_per_100g;
        fats_per_100g = result.fats_per_100g;

        if (totalWeightG <= 0) {
          totalWeightG = servings * 350;
          const totalCal = row.calories != null ? row.calories * servings : result.totalCalories;
          const totalP = row.protein != null ? row.protein * servings : result.totalProtein;
          const totalC = row.carbs != null ? row.carbs * servings : result.totalCarbs;
          const totalF = row.fats != null ? row.fats * servings : result.totalFats;
          if (totalWeightG > 0) {
            calories_per_100g = Math.round((totalCal / totalWeightG) * 100 * 100) / 100;
            protein_per_100g = Math.round((totalP / totalWeightG) * 100 * 100) / 100;
            carbs_per_100g = Math.round((totalC / totalWeightG) * 100 * 100) / 100;
            fats_per_100g = Math.round((totalF / totalWeightG) * 100 * 100) / 100;
          }
        }
      } else {
        totalWeightG = servings * 350;
        const totalCal = (row.calories ?? 0) * servings;
        const totalP = (row.protein ?? 0) * servings;
        const totalC = (row.carbs ?? 0) * servings;
        const totalF = (row.fats ?? 0) * servings;
        calories_per_100g = totalWeightG > 0 ? Math.round((totalCal / totalWeightG) * 100 * 100) / 100 : null;
        protein_per_100g = totalWeightG > 0 ? Math.round((totalP / totalWeightG) * 100 * 100) / 100 : null;
        carbs_per_100g = totalWeightG > 0 ? Math.round((totalC / totalWeightG) * 100 * 100) / 100 : null;
        fats_per_100g = totalWeightG > 0 ? Math.round((totalF / totalWeightG) * 100 * 100) / 100 : null;
      }

      const { error: updateErr } = await supabase
        .from('recipes_core')
        .update({
          total_weight_g: totalWeightG > 0 ? totalWeightG : null,
          calories_per_100g: calories_per_100g ?? null,
          protein_per_100g: protein_per_100g ?? null,
          carbs_per_100g: carbs_per_100g ?? null,
          fats_per_100g: fats_per_100g ?? null,
        })
        .eq('id', row.id);

      if (updateErr) {
        errors++;
        if (errors <= 5) console.error('Update error', row.id, updateErr.message);
      } else {
        updated++;
      }
    }

    offset += BATCH_SIZE;
    process.stdout.write(`\r  Processed ${offset} rows (updated ${updated}, skipped ${skipped}, errors ${errors})`);
  }

  console.log('\nDone. Updated:', updated, 'Skipped:', skipped, 'Errors:', errors);
}

main().catch(console.error);
