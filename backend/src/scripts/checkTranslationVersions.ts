/**
 * Check Translation Versions
 * Shows breakdown of version 0 (English copies) vs version 1 (real translations)
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { normalizeRecipeLanguageCode } from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const APP_LANGUAGES = ['ua', 'ru', 'lt', 'pl', 'de', 'ro', 'it', 'fr', 'es'] as const;

async function checkVersions(): Promise<void> {
  console.log('=== TRANSLATION VERSION BREAKDOWN ===\n');

  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  const TOTAL_RECIPES = totalRecipes || 0;

  console.log(`Total recipes: ${TOTAL_RECIPES}\n`);

  for (const appLang of APP_LANGUAGES) {
    const dbLang = normalizeRecipeLanguageCode(appLang);
    
    const { count: v0 } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', dbLang)
      .eq('translation_version', 0);
    
    const { count: v1 } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', dbLang)
      .eq('translation_version', 1);
    
    const { count: total } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', dbLang);
    
    const v0Count = v0 || 0;
    const v1Count = v1 || 0;
    const totalCount = total || 0;
    
    const v0pct = totalCount > 0 ? ((v0Count / totalCount) * 100).toFixed(1) : '0';
    const v1pct = totalCount > 0 ? ((v1Count / totalCount) * 100).toFixed(1) : '0';
    const realPct = TOTAL_RECIPES > 0 ? ((v1Count / TOTAL_RECIPES) * 100).toFixed(1) : '0';
    
    const status = v1Count === TOTAL_RECIPES ? '✓' : v1Count > 0 ? '~' : '✗';
    
    console.log(`${status} ${appLang.toUpperCase().padEnd(3)}: Real translations: ${v1Count.toString().padStart(5)}/${TOTAL_RECIPES} (${realPct.padStart(5)}%) | English copies: ${v0Count.toString().padStart(5)} (${v0pct.padStart(5)}%)`);
  }
  
  console.log('\n=== SUMMARY ===');
  console.log('Version 0 = English copies (need real translation)');
  console.log('Version 1 = Real AI translations (complete)');
}

checkVersions().catch(console.error);
