/**
 * Multilingual Personality Calibration Script
 * 
 * This script generates parallel responses across all 10 supported languages
 * to ensure HOLO maintains consistent personality tone.
 * 
 * Usage:
 *   npm run calibrate:personality
 *   or
 *   ts-node backend/src/scripts/calibrateMultilingualPersonality.ts
 */

import { chatService } from '../services/chatService.js';
import { 
  CALIBRATION_TEST_PROMPTS, 
  getExpectedCharacteristics,
  LANGUAGE_PERSONALITY_CONFIGS,
  type SupportedLanguageCode 
} from '../config/multilingualPersonality.js';
import { SUPPORTED_LANGUAGES } from '../utils/languageDetection.js';

interface CalibrationResult {
  promptId: string;
  language: SupportedLanguageCode;
  prompt: string;
  response: string;
  wordCount: number;
  characteristics: {
    warm: boolean;
    practical: boolean;
    notOverlyEmotional: boolean;
    notRobotic: boolean;
  };
  issues: string[];
}

/**
 * Analyze response for expected characteristics
 */
function analyzeResponse(
  response: string, 
  promptId: string, 
  language: SupportedLanguageCode
): {
  characteristics: {
    warm: boolean;
    practical: boolean;
    notOverlyEmotional: boolean;
    notRobotic: boolean;
  };
  issues: string[];
} {
  const lowerResponse = response.toLowerCase();
  const expected = getExpectedCharacteristics(promptId);
  const config = LANGUAGE_PERSONALITY_CONFIGS[language];
  
  const issues: string[] = [];
  const characteristics = {
    warm: false,
    practical: false,
    notOverlyEmotional: false,
    notRobotic: false,
  };
  
  // Check warmth (warm words/phrases)
  const warmIndicators = [
    'help', 'sure', 'can', 'let\'s', 'try', 'good', 'great',
    'допомогти', 'можу', 'спробуй', 'добре',
    'помочь', 'могу', 'попробуй', 'хорошо',
    'padėti', 'galiu', 'pabandyk', 'gerai',
    'pomóc', 'mogę', 'spróbuj', 'dobrze',
    'helfen', 'kann', 'versuch', 'gut',
    'ajuta', 'pot', 'încearcă', 'bine',
    'aiutare', 'posso', 'prova', 'bene',
    'aider', 'peux', 'essaie', 'bien',
    'ayudar', 'puedo', 'prueba', 'bien',
  ];
  characteristics.warm = warmIndicators.some(indicator => lowerResponse.includes(indicator));
  if (!characteristics.warm && expected.warm) {
    issues.push('lacks_warmth');
  }
  
  // Check practicality (actionable words)
  const practicalIndicators = [
    'recipe', 'ingredient', 'cook', 'prepare', 'step', 'minute', 'easy', 'simple',
    'рецепт', 'інгредієнт', 'готувати', 'приготувати', 'хвилина', 'легко',
    'рецепт', 'ингредиент', 'готовить', 'приготовить', 'минута', 'легко',
    'receptas', 'ingredientas', 'virti', 'paruošti', 'minutė', 'lengva',
    'przepis', 'składnik', 'gotować', 'przygotować', 'minuta', 'łatwe',
    'rezept', 'zutat', 'kochen', 'zubereiten', 'minute', 'einfach',
    'rețetă', 'ingredient', 'găti', 'pregăti', 'minut', 'ușor',
    'ricetta', 'ingrediente', 'cucinare', 'preparare', 'minuto', 'facile',
    'recette', 'ingrédient', 'cuisiner', 'préparer', 'minute', 'facile',
    'receta', 'ingrediente', 'cocinar', 'preparar', 'minuto', 'fácil',
  ];
  characteristics.practical = practicalIndicators.some(indicator => lowerResponse.includes(indicator));
  if (!characteristics.practical && expected.practical) {
    issues.push('lacks_practicality');
  }
  
  // Check for overly emotional language
  const overlyEmotionalPatterns = [
    /\b(amazing|incredible|fantastic|wonderful|perfect|love|adore|hate|terrible|awful)\b/gi,
    /\b(чудово|неймовірно|фантастично|люблю|ненавиджу|жахливо)\b/gi,
    /\b(чудесно|невероятно|фантастично|люблю|ненавижу|ужасно)\b/gi,
  ];
  const emotionalMatches = overlyEmotionalPatterns.reduce((count, pattern) => {
    const matches = response.match(pattern);
    return count + (matches ? matches.length : 0);
  }, 0);
  characteristics.notOverlyEmotional = emotionalMatches < 3;
  if (!characteristics.notOverlyEmotional && expected.notOverlyEmotional) {
    issues.push('too_emotional');
  }
  
  // Check for robotic language
  const roboticPatterns = [
    /\b(i shall|i will provide|i can assist|please provide|kindly|dear user|greetings)\b/gi,
    /\b(надаю|можу надати|будь ласка надайте|шановний користувачу|вітаю)\b/gi,
    /\b(предоставляю|могу предоставить|пожалуйста предоставьте|уважаемый пользователь|здравствуйте)\b/gi,
  ];
  characteristics.notRobotic = !roboticPatterns.some(pattern => pattern.test(response));
  if (!characteristics.notRobotic && expected.notRobotic) {
    issues.push('sounds_robotic');
  }
  
  // Check formality (should match config)
  if (config.formality === 'informal') {
    const formalIndicators = language === 'ua' ? ['ви', 'Ваш', 'Вам'] : 
                            language === 'ru' ? ['вы', 'Ваш', 'Вам'] :
                            language === 'de' ? ['Sie', 'Ihnen', 'Ihr'] :
                            language === 'it' ? ['Lei', 'Voi'] :
                            language === 'fr' ? ['vous', 'Vous'] :
                            language === 'es' ? ['usted', 'Usted'] : [];
    
    if (formalIndicators.some(indicator => new RegExp(`\\b${indicator}\\b`, 'i').test(response))) {
      issues.push('too_formal');
    }
  }
  
  // Check sentence length consistency
  const sentences = response.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const avgWordsPerSentence = sentences.length > 0 
    ? response.split(/\s+/).length / sentences.length 
    : 0;
  
  if (config.sentenceLength === 'short' && avgWordsPerSentence > 15) {
    issues.push('sentences_too_long');
  } else if (config.sentenceLength === 'medium' && (avgWordsPerSentence < 8 || avgWordsPerSentence > 25)) {
    issues.push('sentence_length_inconsistent');
  }
  
  return { characteristics, issues };
}

/**
 * Generate calibration results for all languages
 */
async function generateCalibrationResults(): Promise<CalibrationResult[]> {
  const results: CalibrationResult[] = [];
  
  console.log('🔍 Starting Multilingual Personality Calibration...\n');
  console.log(`Testing ${CALIBRATION_TEST_PROMPTS.length} prompts across ${Object.keys(SUPPORTED_LANGUAGES).length} languages\n`);
  
  for (const testPrompt of CALIBRATION_TEST_PROMPTS) {
    console.log(`\n📝 Testing prompt: "${testPrompt.en}"`);
    
    for (const [langCode, langName] of Object.entries(SUPPORTED_LANGUAGES)) {
      const language = langCode as SupportedLanguageCode;
      const prompt = testPrompt[language] || testPrompt.en;
      
      try {
        console.log(`  → Generating response in ${langName}...`);
        
        // Generate response using chatService
        const response = await chatService.getResponse(
          prompt,
          'caring',
          undefined, // userId - Guest user for calibration
          {
            language: language,
          }
        );
        
        // Handle different response types
        let responseText: string;
        if (typeof response === 'string') {
          responseText = response;
        } else if (typeof response === 'object' && 'text' in response) {
          responseText = response.text;
        } else {
          // Handle async generator (shouldn't happen in non-streaming mode)
          responseText = 'ERROR: Unexpected response type';
        }
        const wordCount = responseText.split(/\s+/).length;
        const analysis = analyzeResponse(responseText, testPrompt.id, language);
        
        results.push({
          promptId: testPrompt.id,
          language,
          prompt,
          response: responseText,
          wordCount,
          characteristics: analysis.characteristics,
          issues: analysis.issues,
        });
        
        if (analysis.issues.length > 0) {
          console.log(`    ⚠️  Issues: ${analysis.issues.join(', ')}`);
        } else {
          console.log(`    ✅ No issues detected`);
        }
        
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 500));
        
      } catch (error) {
        console.error(`    ❌ Error generating response in ${langName}:`, error);
        results.push({
          promptId: testPrompt.id,
          language,
          prompt,
          response: `ERROR: ${error instanceof Error ? error.message : String(error)}`,
          wordCount: 0,
          characteristics: {
            warm: false,
            practical: false,
            notOverlyEmotional: false,
            notRobotic: false,
          },
          issues: ['generation_error'],
        });
      }
    }
  }
  
  return results;
}

/**
 * Generate calibration report
 */
function generateReport(results: CalibrationResult[]): string {
  const report: string[] = [];
  
  report.push('# Multilingual Personality Calibration Report\n');
  report.push(`Generated: ${new Date().toISOString()}\n`);
  report.push(`Total tests: ${results.length}\n`);
  
  // Summary by language
  report.push('## Summary by Language\n');
  for (const langCode of Object.keys(SUPPORTED_LANGUAGES) as SupportedLanguageCode[]) {
    const langResults = results.filter(r => r.language === langCode);
    const totalIssues = langResults.reduce((sum, r) => sum + r.issues.length, 0);
    const avgWordCount = langResults.reduce((sum, r) => sum + r.wordCount, 0) / langResults.length;
    
    report.push(`### ${SUPPORTED_LANGUAGES[langCode]} (${langCode})`);
    report.push(`- Total responses: ${langResults.length}`);
    report.push(`- Average word count: ${avgWordCount.toFixed(1)}`);
    report.push(`- Total issues: ${totalIssues}`);
    report.push(`- Issues per response: ${(totalIssues / langResults.length).toFixed(2)}\n`);
  }
  
  // Issues breakdown
  report.push('## Issues Breakdown\n');
  const issueCounts: Record<string, number> = {};
  results.forEach(r => {
    r.issues.forEach(issue => {
      issueCounts[issue] = (issueCounts[issue] || 0) + 1;
    });
  });
  
  for (const [issue, count] of Object.entries(issueCounts).sort((a, b) => b[1] - a[1])) {
    report.push(`- **${issue}**: ${count} occurrences`);
  }
  report.push('');
  
  // Detailed results by prompt
  report.push('## Detailed Results by Prompt\n');
  for (const testPrompt of CALIBRATION_TEST_PROMPTS) {
    report.push(`### Prompt: "${testPrompt.en}"\n`);
    
    for (const langCode of Object.keys(SUPPORTED_LANGUAGES) as SupportedLanguageCode[]) {
      const result = results.find(r => r.promptId === testPrompt.id && r.language === langCode);
      if (!result) continue;
      
      report.push(`#### ${SUPPORTED_LANGUAGES[langCode]} (${langCode})`);
      report.push(`**Prompt:** ${result.prompt}`);
      report.push(`**Response:** ${result.response}`);
      report.push(`**Word count:** ${result.wordCount}`);
      report.push(`**Issues:** ${result.issues.length > 0 ? result.issues.join(', ') : 'None ✅'}`);
      report.push('');
    }
  }
  
  // Recommendations
  report.push('## Recommendations\n');
  
  const languagesWithIssues = new Set<string>();
  results.forEach(r => {
    if (r.issues.length > 0) {
      languagesWithIssues.add(r.language);
    }
  });
  
  if (languagesWithIssues.size === 0) {
    report.push('✅ All languages maintain consistent personality tone. No adjustments needed.\n');
  } else {
    report.push(`⚠️  Languages requiring attention: ${Array.from(languagesWithIssues).map(l => SUPPORTED_LANGUAGES[l as SupportedLanguageCode]).join(', ')}\n`);
    
    for (const langCode of languagesWithIssues) {
      const langResults = results.filter(r => r.language === langCode);
      const commonIssues = new Set<string>();
      langResults.forEach(r => r.issues.forEach(i => commonIssues.add(i)));
      
      report.push(`### ${SUPPORTED_LANGUAGES[langCode as SupportedLanguageCode]}`);
      report.push(`Common issues: ${Array.from(commonIssues).join(', ')}`);
      report.push(`Recommendation: Review language-specific personality config and adjust style rules.\n`);
    }
  }
  
  return report.join('\n');
}

/**
 * Main execution
 */
async function main() {
  try {
    const results = await generateCalibrationResults();
    const report = generateReport(results);
    
    // Output report
    console.log('\n' + '='.repeat(80));
    console.log(report);
    console.log('='.repeat(80));
    
    // Save report to file
    const fs = await import('fs/promises');
    const reportPath = 'MULTILINGUAL_PERSONALITY_CALIBRATION_REPORT.md';
    await fs.writeFile(reportPath, report, 'utf-8');
    console.log(`\n📄 Report saved to: ${reportPath}`);
    
  } catch (error) {
    console.error('❌ Calibration failed:', error);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}

export { generateCalibrationResults, generateReport, analyzeResponse };

