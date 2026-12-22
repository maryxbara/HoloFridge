/**
 * Monitor and Continue Script
 * 
 * Continuously monitors translations and image generation
 * Automatically restarts processes if they stop until 100% completion
 * 
 * Usage:
 *   npx tsx src/scripts/monitorAndContinue.ts
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import * as fs from 'fs';

const execAsync = promisify(exec);
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const CHECK_INTERVAL = 30000; // Check every 30 seconds for faster error detection
const MAX_RESTART_ATTEMPTS = 1000; // Allow many restarts to ensure completion

let translationRestarts = 0;
let imageRestarts = 0;

async function checkTranslationProgress(): Promise<{ complete: number; total: number; percent: number }> {
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  const TOTAL_RECIPES = totalRecipes || 0;
  const APP_LANGUAGES = ['ua', 'ru', 'lt', 'pl', 'de', 'ro', 'it', 'fr', 'es'];
  const totalNeeded = TOTAL_RECIPES * APP_LANGUAGES.length;
  
  let totalComplete = 0;
  for (const lang of APP_LANGUAGES) {
    const dbLang = lang === 'ua' ? 'uk' : lang;
    const { count } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', dbLang)
      .eq('translation_version', 1);
    totalComplete += count || 0;
  }
  
  const percent = totalNeeded > 0 ? (totalComplete / totalNeeded) * 100 : 100;
  return { complete: totalComplete, total: totalNeeded, percent };
}

async function checkImageProgress(): Promise<{ complete: number; total: number; percent: number }> {
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  const { count: recipesWithImages } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('image_url', 'is', null)
    .neq('image_url', '');
  
  const total = totalRecipes || 0;
  const complete = recipesWithImages || 0;
  const percent = (complete / total) * 100;
  
  return { complete, total, percent };
}

async function isProcessRunning(processName: string): Promise<boolean> {
  try {
    const { stdout } = await execAsync(`ps aux | grep "${processName}" | grep -v grep`);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

async function startTranslationProcess(): Promise<void> {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`[${timestamp}] Starting translation process (optimized: 9 concurrent, batch 50)...`);
  exec('cd "/Users/mariiabaranauskas/Desktop/holo-fridge 2" && npx tsx backend/src/scripts/translateAllRecipesParallel.ts --concurrent=9 --batch=50 > /tmp/translations_monitored.log 2>&1 &');
  translationRestarts++;
}

async function startImageProcess(): Promise<void> {
  console.log(`[${new Date().toLocaleTimeString()}] Starting image generation process...`);
  exec('cd "/Users/mariiabaranauskas/Desktop/holo-fridge 2" && npx tsx backend/src/scripts/ensureAllRecipesHaveImages.ts > /tmp/images_monitored.log 2>&1 &');
  imageRestarts++;
}

async function monitor(): Promise<void> {
  const logFile = '/tmp/monitor.log';
  
  function log(message: string) {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${message}`;
    console.log(logMessage);
    try {
      fs.appendFileSync(logFile, logMessage + '\n');
    } catch (err) {
      // If log file write fails, just continue
    }
  }
  
  log('=== MONITORING TRANSLATIONS AND IMAGE GENERATION ===');
  log('Will continue until 100% completion\n');
  
  while (true) {
    const translationProgress = await checkTranslationProgress();
    const imageProgress = await checkImageProgress();
    
    // Get total recipe count
    const { count: totalRecipes } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true });
    const TOTAL_RECIPES = totalRecipes || 0;
    
    // Get per-language breakdown
    const APP_LANGUAGES = ['ua', 'ru', 'lt', 'pl', 'de', 'ro', 'it', 'fr', 'es'];
    const langBreakdown: Record<string, { complete: number; total: number }> = {};
    for (const lang of APP_LANGUAGES) {
      const dbLang = lang === 'ua' ? 'uk' : lang;
      const { count: complete } = await supabase
        .from('recipes_core_translations')
        .select('id', { count: 'exact', head: true })
        .eq('language_code', dbLang)
        .eq('translation_version', 1);
      langBreakdown[lang.toUpperCase()] = {
        complete: complete || 0,
        total: TOTAL_RECIPES
      };
    }
    
    const translationRunning = await isProcessRunning('translateAllRecipesParallel');
    const imageRunning = await isProcessRunning('ensureAllRecipesHaveImages');
    
    const timestamp = new Date().toLocaleTimeString();
    log(`\n[${timestamp}] Status:`);
    log(`📊 Total Recipes: ${TOTAL_RECIPES}`);
    log(`🌍 Translations: ${translationProgress.percent.toFixed(1)}% (${translationProgress.complete}/${translationProgress.total}) ${translationRunning ? '✅ Running' : '❌ Stopped'}`);
    log(`   Remaining: ${translationProgress.total - translationProgress.complete} translations needed`);
    log(`   Per language:`);
    for (const [lang, stats] of Object.entries(langBreakdown)) {
      const pct = ((stats.complete / stats.total) * 100).toFixed(1);
      const remaining = stats.total - stats.complete;
      log(`     ${lang}: ${pct}% (${stats.complete}/${stats.total}) - ${remaining} remaining`);
    }
    log(`📸 Images: ${imageProgress.percent.toFixed(1)}% (${imageProgress.complete}/${imageProgress.total}) ${imageRunning ? '✅ Running' : '❌ Stopped'}`);
    
    // Check if translations need to be restarted
    if (translationProgress.percent < 100) {
      if (!translationRunning) {
        if (translationRestarts < MAX_RESTART_ATTEMPTS) {
          log(`  ⚠ Translation process stopped! Restarting... (attempt ${translationRestarts + 1}/${MAX_RESTART_ATTEMPTS})`);
          await startTranslationProcess();
          await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
        } else {
          log(`  ❌ Max restart attempts reached (${MAX_RESTART_ATTEMPTS}), but translations incomplete. Continuing to monitor...`);
        }
      }
    } else {
      log('  ✅ Translations complete!');
    }
    
    // Check if images need to be restarted
    if (imageProgress.percent < 100) {
      if (!imageRunning && imageRestarts < MAX_RESTART_ATTEMPTS) {
        await startImageProcess();
        await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
      }
    } else {
      log('  ✅ Images complete!');
    }
    
    // Check if both are complete
    if (translationProgress.percent >= 100 && imageProgress.percent >= 100) {
      log('\n🎉 ALL COMPLETE! 🎉');
      log(`Translations: 100% (${translationProgress.complete}/${translationProgress.total})`);
      log(`Images: 100% (${imageProgress.complete}/${imageProgress.total})`);
      break;
    }
    
    // Calculate time until next check
    const secondsUntilNext = CHECK_INTERVAL / 1000;
    log(`\nWaiting ${secondsUntilNext} seconds before next check...`);
    
    // Also log progress estimate
    const remaining = translationProgress.total - translationProgress.complete;
    if (remaining > 0) {
      const estimatedMinutes = Math.ceil((remaining / 15) * (CHECK_INTERVAL / 60000)); // 15 req/min
      log(`   Estimated time remaining: ~${estimatedMinutes} minutes (${remaining} translations at 15/min)`);
    }
    log('');
    
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL));
  }
}

monitor().catch(console.error);
