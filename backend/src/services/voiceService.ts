/**
 * Voice Service
 *
 * Holo does not speak. Voice is a microphone feeding speech-to-text and nothing
 * else — dictating a product to add, dictating a message into Holo Chat — so the
 * production flow is: microphone → transcription → the same Holo logic that
 * handles typed text.
 *
 * Transcription is Premium-only, because it is a per-minute OpenAI bill and Free
 * and Standard cost us nothing. Those plans still dictate: the operating system
 * keyboard has its own microphone and hands the app finished text, which costs us
 * nothing at all. What they cannot reach is our transcriber.
 *
 * Text-to-speech below is unreachable in production — see `VOICE_TTS_ENABLED` in
 * config/costGuard.ts. The code stays because the product may want Holo to speak
 * one day; what it may not do is sit on a live route billing us per character for
 * a feature no screen calls.
 */

import { env } from '../config/env.js';
import OpenAI, { toFile } from 'openai';
import type { UserTier } from '../utils/userTier.js';
import { classifyWithValidation } from './scan/locationCategoryClassifier.js';
import { findProductMatch } from './scan/productKnowledgeBase.js';
import { installAiBilling, billSpend, releaseReservation } from '../utils/aiBilling.js';
import { isPaidCallBlocked, guardRawCall } from '../utils/paidCallGuard.js';
import { estimateTranscriptionCostEur } from '../utils/aiCostEstimator.js';
import { withAiUsageFeature, getAiUsageContext } from '../utils/aiUsageContext.js';
import { withIdempotency } from '../utils/paidCallIdempotency.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import { logger } from '../utils/logger.js';
import { clipToTokens, estimateTokens, HOLO_CALL_TOKEN_LIMITS, PROMPT_TOKEN_BUDGET } from './holoScopedContext.js';

// Own clients rather than the shared ones from aiService, so billing is
// installed here too — transcription and speech are charged by the minute and
// by the character, not by the token, but they are charged.
const openai = env.OPENAI_API_KEY
  ? installAiBilling(new OpenAI({ apiKey: env.OPENAI_API_KEY }), 'openai')!
  : null;

/**
 * OpenAI's transcription model — the only speech-to-text path.
 *
 * ElevenLabs Scribe stood behind it as a second-vendor fallback until 12 Oct
 * 2026, when OpenAI became the only AI provider (Mariia). An OpenAI outage now
 * takes dictation down for its duration; the app already has copy for that.
 */
const OPENAI_STT_MODEL = 'gpt-4o-mini-transcribe';

/**
 * ElevenLabs Scribe — the first hearing when ELEVENLABS_API_KEY is set
 * (21 Dec 2026, Mariia). OpenAI stays behind it as the fallback.
 *
 * Billed through the same ledger as every other paid call: guarded and
 * reserved before the request, settled after it at $0.20 per audio hour, so
 * the monthly AI cap (config/costGuard.ts) counts it with everything else.
 */
const ELEVENLABS_STT_MODEL = () => process.env.ELEVENLABS_STT_MODEL || 'scribe_v2';
const elevenLabsOn = () => !!process.env.ELEVENLABS_API_KEY;

async function transcribeWithElevenLabs(audioBuffer: Buffer, lang?: string): Promise<string> {
  const model = ELEVENLABS_STT_MODEL();
  // The longest recording the route admits, priced: the most this call can cost.
  const reservation = await guardRawCall({
    model,
    featureKey: VOICE_TRANSCRIBE_FEATURE_KEY,
    reserveEur: estimateTranscriptionCostEur(model, PAID_CALL_LIMITS.audioMaxSeconds),
  });
  try {
    const form = new FormData();
    form.append('model_id', model);
    form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: 'audio/m4a' }), 'audio.m4a');
    if (lang) form.append('language_code', lang);
    form.append('tag_audio_events', 'false');
    const res = await withTimeout(
      fetch('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY as string },
        body: form,
      }),
      'ElevenLabs',
    );
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`ElevenLabs STT ${res.status} ${detail}`);
    }
    const body = (await res.json()) as { text?: string; words?: { end?: number }[] };
    // Seconds heard: the last word's end; a silent clip is billed as one second.
    const lastEnd = Math.max(0, ...(body.words ?? []).map((w) => Number(w.end) || 0));
    const seconds = Math.min(PAID_CALL_LIMITS.audioMaxSeconds, Math.max(1, Math.ceil(lastEnd)));
    billSpend(model, estimateTranscriptionCostEur(model, seconds), reservation);
    return (body.text ?? '').trim();
  } catch (e) {
    releaseReservation(model, reservation);
    throw e;
  }
}

/**
 * How long we wait on a transcriber before giving up on it.
 *
 * A hung provider is worse than a failed one: without this the request sits until
 * the client times out and the user is left waiting for nothing. Sized well
 * above the ~2s a minute of audio normally takes.
 */
const STT_TIMEOUT_MS = 20_000;

/**
 * Grocery vocabulary Whisper is primed with, per language.
 *
 * Whisper biases its output toward words that appear in the `prompt`, which is
 * the documented way to steer it at a domain. Given only a language code it
 * returns phonetically plausible non-words for anything it considers unusual —
 * dictating "obuoliai" (apples) came back as "Ovaliai", and "avietė"
 * (raspberry) as "Avjetė". Priming it with the words people actually dictate
 * into a shopping list gives it real spellings to settle on.
 *
 * Each list stays well inside Whisper's 224-token prompt window.
 */
const STT_GROCERY_VOCABULARY: Record<string, string> = {
  en: 'apples, bananas, milk, bread, cheese, eggs, chicken, beef, fish, rice, pasta, potatoes, carrots, onions, garlic, tomatoes, cucumbers, lettuce, broccoli, raspberries, strawberries, blueberries, oranges, lemons, grapes, yogurt, butter, cream, oil, salt, sugar, flour, coffee, tea, water, juice, nuts, chocolate',
  lt: 'obuoliai, bananai, pienas, duona, sūris, kiaušiniai, vištiena, jautiena, žuvis, ryžiai, makaronai, bulvės, morkos, svogūnai, česnakai, pomidorai, agurkai, salotos, brokoliai, avietės, braškės, mėlynės, apelsinai, citrinos, vynuogės, jogurtas, sviestas, grietinė, aliejus, druska, cukrus, miltai, kava, arbata, vanduo, sultys, riešutai, šokoladas',
  uk: 'яблука, банани, молоко, хліб, сир, яйця, курка, яловичина, риба, рис, макарони, картопля, морква, цибуля, часник, помідори, огірки, салат, броколі, малина, полуниця, чорниця, апельсини, лимони, виноград, йогурт, масло, сметана, олія, сіль, цукор, борошно, кава, чай, вода, сік, горіхи, шоколад',
  ru: 'яблоки, бананы, молоко, хлеб, сыр, яйца, курица, говядина, рыба, рис, макароны, картофель, морковь, лук, чеснок, помидоры, огурцы, салат, брокколи, малина, клубника, черника, апельсины, лимоны, виноград, йогурт, масло, сметана, соль, сахар, мука, кофе, чай, вода, сок, орехи, шоколад',
  pl: 'jabłka, banany, mleko, chleb, ser, jajka, kurczak, wołowina, ryba, ryż, makaron, ziemniaki, marchew, cebula, czosnek, pomidory, ogórki, sałata, brokuły, maliny, truskawki, borówki, pomarańcze, cytryny, winogrona, jogurt, masło, śmietana, olej, sól, cukier, mąka, kawa, herbata, woda, sok, orzechy, czekolada',
  de: 'Äpfel, Bananen, Milch, Brot, Käse, Eier, Hähnchen, Rindfleisch, Fisch, Reis, Nudeln, Kartoffeln, Karotten, Zwiebeln, Knoblauch, Tomaten, Gurken, Salat, Brokkoli, Himbeeren, Erdbeeren, Blaubeeren, Orangen, Zitronen, Trauben, Joghurt, Butter, Sahne, Öl, Salz, Zucker, Mehl, Kaffee, Tee, Wasser, Saft, Nüsse, Schokolade',
  fr: 'pommes, bananes, lait, pain, fromage, œufs, poulet, bœuf, poisson, riz, pâtes, pommes de terre, carottes, oignons, ail, tomates, concombres, salade, brocoli, framboises, fraises, myrtilles, oranges, citrons, raisins, yaourt, beurre, crème, huile, sel, sucre, farine, café, thé, eau, jus, noix, chocolat',
  es: 'manzanas, plátanos, leche, pan, queso, huevos, pollo, ternera, pescado, arroz, pasta, patatas, zanahorias, cebollas, ajo, tomates, pepinos, lechuga, brócoli, frambuesas, fresas, arándanos, naranjas, limones, uvas, yogur, mantequilla, nata, aceite, sal, azúcar, harina, café, té, agua, zumo, nueces, chocolate',
  it: 'mele, banane, latte, pane, formaggio, uova, pollo, manzo, pesce, riso, pasta, patate, carote, cipolle, aglio, pomodori, cetrioli, lattuga, broccoli, lamponi, fragole, mirtilli, arance, limoni, uva, yogurt, burro, panna, olio, sale, zucchero, farina, caffè, tè, acqua, succo, noci, cioccolato',
  pt: 'maçãs, bananas, leite, pão, queijo, ovos, frango, carne de vaca, peixe, arroz, massa, batatas, cenouras, cebolas, alho, tomates, pepinos, alface, brócolos, framboesas, morangos, mirtilos, laranjas, limões, uvas, iogurte, manteiga, natas, azeite, sal, açúcar, farinha, café, chá, água, sumo, nozes, chocolate',
  nl: 'appels, bananen, melk, brood, kaas, eieren, kip, rundvlees, vis, rijst, pasta, aardappelen, wortels, uien, knoflook, tomaten, komkommers, sla, broccoli, frambozen, aardbeien, bosbessen, sinaasappels, citroenen, druiven, yoghurt, boter, room, olie, zout, suiker, bloem, koffie, thee, water, sap, noten, chocolade',
  sv: 'äpplen, bananer, mjölk, bröd, ost, ägg, kyckling, nötkött, fisk, ris, pasta, potatis, morötter, lök, vitlök, tomater, gurka, sallad, broccoli, hallon, jordgubbar, blåbär, apelsiner, citroner, vindruvor, yoghurt, smör, grädde, olja, salt, socker, mjöl, kaffe, te, vatten, juice, nötter, choklad',
  da: 'æbler, bananer, mælk, brød, ost, æg, kylling, oksekød, fisk, ris, pasta, kartofler, gulerødder, løg, hvidløg, tomater, agurker, salat, broccoli, hindbær, jordbær, blåbær, appelsiner, citroner, druer, yoghurt, smør, fløde, olie, salt, sukker, mel, kaffe, te, vand, juice, nødder, chokolade',
  fi: 'omenat, banaanit, maito, leipä, juusto, kananmunat, kana, naudanliha, kala, riisi, pasta, perunat, porkkanat, sipulit, valkosipuli, tomaatit, kurkut, salaatti, parsakaali, vadelmat, mansikat, mustikat, appelsiinit, sitruunat, viinirypäleet, jogurtti, voi, kerma, öljy, suola, sokeri, jauhot, kahvi, tee, vesi, mehu, pähkinät, suklaa',
  ro: 'mere, banane, lapte, pâine, brânză, ouă, pui, vită, pește, orez, paste, cartofi, morcovi, ceapă, usturoi, roșii, castraveți, salată, broccoli, zmeură, căpșuni, afine, portocale, lămâi, struguri, iaurt, unt, smântână, ulei, sare, zahăr, făină, cafea, ceai, apă, suc, nuci, ciocolată',
};

/**
 * The prompt handed to Whisper: the existing script hint, if the language has
 * one, followed by that language's grocery vocabulary.
 */
function buildSttPrompt(whisperLang: string, scriptHint?: string): string | undefined {
  const vocabulary = STT_GROCERY_VOCABULARY[whisperLang];
  if (!vocabulary) return scriptHint;
  return scriptHint ? `${scriptHint} ${vocabulary}.` : `${vocabulary}.`;
}

// Whisper expects ISO 639-1; the app says 'ua' where Whisper says 'uk'.
const WHISPER_LANG_MAP: Record<string, string> = { ua: 'uk' };

/** App language code to the code Whisper and the vocabulary tables use. */
function toWhisperLang(language: string): string {
  return WHISPER_LANG_MAP[language] || language;
}

/** Compare without diacritics or case, so "Braškės" and "braskes" are the same word. */
function foldForCompare(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** Levenshtein distance, bailing out once it cannot beat `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    let rowBest = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowBest) rowBest = curr[j];
    }
    if (rowBest > limit) return limit + 1;
    prev = curr;
  }
  return prev[b.length];
}

/**
 * Snap transcribed segments back onto the grocery vocabulary for the language.
 *
 * Whisper is dependable on a spoken list but unstable on a single dictated word,
 * where it tends to break off a leading vowel: "obuoliai" comes back as
 * "O buoliai", "Abuoliai" or "Avaliais". Those are near misses of a word we
 * already primed it with, so each segment is compared against that same
 * vocabulary and replaced only when it is unambiguously the same word — joining
 * split words first, then allowing a small number of typos that scales with word
 * length. Anything that is not a clear match is left exactly as transcribed,
 * because inventing a product the user never said is worse than passing the
 * transcript through.
 */
export function correctGroceryTranscript(text: string, language?: string): string {
  if (!text || !language) return text;

  const vocabulary = STT_GROCERY_VOCABULARY[toWhisperLang(language)];
  if (!vocabulary) return text;

  const words = vocabulary.split(',').map((word) => word.trim()).filter(Boolean);
  const byFolded = new Map<string, string>();
  for (const word of words) byFolded.set(foldForCompare(word), word);

  return text
    .split(/([,;]\s*)/)
    .map((segment) => {
      if (/^[,;]/.test(segment) || !segment.trim()) return segment;

      const trailing = segment.match(/[.!?…]+$/)?.[0] ?? '';
      const core = segment.slice(0, segment.length - trailing.length).trim();
      if (!core) return segment;

      const folded = foldForCompare(core);
      if (byFolded.has(folded)) return segment;

      // "O buoliai" is "obuoliai" that Whisper split in two.
      const joined = folded.replace(/\s+/g, '');
      if (byFolded.has(joined)) return byFolded.get(joined) + trailing;

      // Otherwise accept a near miss: one typo for short words, two for longer.
      const candidate = joined.length >= 4 ? joined : folded;
      const limit = candidate.length >= 8 ? 2 : 1;
      let best: string | null = null;
      let bestDistance = limit + 1;
      let ambiguous = false;
      for (const [key, word] of byFolded) {
        const distance = editDistance(candidate, key, limit);
        if (distance > limit) continue;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = word;
          ambiguous = false;
        } else if (distance === bestDistance && word !== best) {
          ambiguous = true;
        }
      }
      if (best && !ambiguous) return best + trailing;

      return segment;
    })
    .join('');
}

/**
 * Refuse audio we have no business paying to transcribe.
 *
 * Checked on the base64 string before anything is decoded, so a 40MB upload costs
 * a string length rather than a buffer allocation. The duration is bounded by the
 * byte count rather than by decoding the container: m4a at the app's recording
 * settings is roughly 16 kB/s, so the size ceiling is the duration ceiling with
 * room to spare, and it holds for a hand-rolled payload that lies about its
 * length.
 */
function assertAudioWithinLimits(audio: string): void {
  if (!audio || typeof audio !== 'string') {
    throw new Error('Audio data is required');
  }
  if (audio.length > PAID_CALL_LIMITS.audioMaxBase64Bytes) {
    throw new Error(
      `Recording is too long. Please keep it under ${PAID_CALL_LIMITS.audioMaxSeconds} seconds.`,
    );
  }
}

/**
 * What transcription spend and usage are filed under.
 *
 * A key of its own rather than `voice.add_items`: dictation in Holo Chat and
 * in the recipe and shopping panels goes through the same endpoint, so folding
 * it into the add-items allowance would charge one feature for another's calls.
 */
export const VOICE_TRANSCRIBE_FEATURE_KEY = 'voice.transcribe';

/**
 * Voice emotion, derived from Holo's personality. It used to drive ElevenLabs'
 * stability settings; OpenAI TTS has no equivalent knob, so today it is carried
 * through the API contract and logged, nothing more.
 */
export type VoiceEmotion = 'calm' | 'cheerful' | 'confident' | 'neutral';
export type TTSVoice = 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';

// Map personality to voice emotion
const PERSONALITY_TO_EMOTION: Record<string, VoiceEmotion> = {
  happy: 'cheerful',
  caring: 'calm',
  funny: 'cheerful',
  serious: 'confident',
  inspired: 'confident',
};

interface TTSOptions {
  voice?: TTSVoice;
  emotion?: VoiceEmotion;
  speed?: number; // 0.25 to 4.0
  userTier: UserTier;
}

interface TTSResult {
  audio: string;
  engine: 'openai' | 'fallback';
  fallbackUsed: boolean;
  durationMs: number;
  latencyMs: number;
}

/**
 * One transcription attempt against OpenAI.
 *
 * Extracted from `speechToText` so the caching and attribution wrappers around it
 * stay legible.
 *
 * Returns '' when the provider answered but heard no speech, which the app
 * already has copy for. Throws when the provider failed, or when the paid-call
 * guard refused — a refusal is re-thrown untouched so it reads as a verdict,
 * not an outage.
 */
async function runTranscriptionChain(params: {
  audioBuffer: Buffer;
  whisperLang?: string;
  scriptPrompt?: string;
  userTier: UserTier;
  startTime: number;
}): Promise<string> {
  const { audioBuffer, whisperLang, scriptPrompt, userTier, startTime } = params;

  if (elevenLabsOn()) {
    try {
      const text = await transcribeWithElevenLabs(audioBuffer, whisperLang);
      console.log(`[Voice STT] ElevenLabs | Tier: ${userTier} | Lang: ${whisperLang || 'auto'} | Completed in ${Date.now() - startTime}ms`);
      return text;
    } catch (elevenError: any) {
      if (isPaidCallBlocked(elevenError)) throw elevenError;
      console.error('[Voice STT] ElevenLabs failed, falling back to OpenAI:', elevenError?.message || elevenError);
      if (!openai) throw new Error('Failed to transcribe audio');
    }
  }

  if (!openai) throw new Error('Speech-to-text not configured. Please set OPENAI_API_KEY.');

  // gpt-4o-mini-transcribe answers `json` only (no `verbose_json`) and bills
  // audio as tokens; the response's usage block carries the count the ledger
  // bills by (utils/aiBilling.ts).
  try {
    const audioFile = await toFile(audioBuffer, 'audio.m4a', { type: 'audio/m4a' });

    const transcription = await withTimeout(
      openai.audio.transcriptions.create({
        file: audioFile,
        model: OPENAI_STT_MODEL,
        response_format: 'json',
        ...(whisperLang ? { language: whisperLang } : {}),
        ...(scriptPrompt ? { prompt: scriptPrompt } : {}),
      }),
      'OpenAI',
    );

    const transcriptionTime = Date.now() - startTime;
    console.log(`[Voice STT] OpenAI | Tier: ${userTier} | Lang: ${whisperLang || 'auto'} | Completed in ${transcriptionTime}ms`);

    if (transcriptionTime > 3000) {
      console.warn(`[Voice Warning] Slow transcription: ${transcriptionTime}ms`);
    }

    if (transcription.text && transcription.text.trim()) {
      return transcription.text;
    }

    // A provider that answered with nothing heard silence; that is an empty
    // transcript, not a failure, and the app already says "no speech detected".
    console.warn('[Voice STT] OpenAI returned empty transcription');
    return '';
  } catch (openaiError: any) {
    if (isPaidCallBlocked(openaiError)) throw openaiError;
    console.error(`[Voice STT] Error for tier ${userTier}:`, openaiError?.message || openaiError);
    throw new Error('Failed to transcribe audio');
  }
}

export const voiceService = {
  /**
   * Speech-to-text. Premium-only, enforced by the `voice.transcribe` entitlement
   * on the route and by the paid-call guard behind the provider.
   *
   * OpenAI is the only transcriber: it is the one we have measured against the
   * fifteen languages the app ships, with real food names, product names and
   * quantities (see backend/scripts/transcriptionReliabilityCheck.ts). The
   * ElevenLabs fallback was removed on 12 Oct 2026 with every other non-OpenAI
   * provider; Groq went in Holo upgrade S2.
   *
   * @param audio - Base64 encoded audio
   * @param userTier - User tier for logging
   * @param language - ISO 639-1 language code (e.g. 'en', 'ua', 'de'). Defaults to undefined (auto-detect).
   */
  speechToText: async (audio: string, userTier: UserTier = 'guest', language?: string): Promise<string> => {
    const startTime = Date.now();

    assertAudioWithinLimits(audio);

    const whisperLang = language ? toWhisperLang(language) : undefined;

    // Prompt hints to ensure correct script (Cyrillic, etc.) - not English transliteration
    // The prompt should be in the target language to guide Whisper's output script
    const scriptPrompts: Record<string, string> = {
      uk: 'Розпізнавання української мови. Використовуй кирилицю.',
      ru: 'Распознавание русской речи. Используй кириллицу.',
      // Languages with Latin script don't need special prompts
    };
    const scriptPrompt = whisperLang ? buildSttPrompt(whisperLang, scriptPrompts[whisperLang]) : undefined;


    // Convert base64 audio to buffer
    const audioBuffer = Buffer.from(audio, 'base64');

    if (!openai && !elevenLabsOn()) {
      throw new Error('Speech-to-text not configured. Please set OPENAI_API_KEY.');
    }

    // Named so the spend lands under a feature rather than 'ai.unattributed'.
    // Set here rather than in the controller so every caller of the service —
    // the STT route, cook mode, anything added later — is attributed.
    return withAiUsageFeature(VOICE_TRANSCRIBE_FEATURE_KEY, async () => {
      const userId = getAiUsageContext()?.userId;

      // A phone on a weak connection retries a recording whose response was lost,
      // and the provider bills the second attempt as readily as the first. The same
      // bytes from the same user within the window replay the transcript we already
      // paid for. Keyed on the audio and the language, which is all that decides
      // the answer.
      return withIdempotency(
        {
          scope: VOICE_TRANSCRIBE_FEATURE_KEY,
          userId,
          parts: [whisperLang, audio],
        },
        () => runTranscriptionChain({ audioBuffer, whisperLang, scriptPrompt, userTier, startTime }),
      );
    });
  },

  /**
   * Text-to-speech with tier-based routing
   * Premium: OpenAI TTS
   * Free/Guest: Disabled (returns error)
   */
  textToSpeech: async (
    text: string,
    options: TTSOptions
  ): Promise<TTSResult> => {
    const startTime = Date.now();
    const { userTier, voice = 'alloy', emotion = 'neutral', speed = 1.0 } = options;

    // STRICT PREMIUM CHECK: Voice Mode is Premium-only
    if (userTier !== 'premium') {
      throw new Error('Voice Mode is available only in Premium. Please upgrade to access high-quality TTS.');
    }

    if (!text || text.trim().length === 0) {
      throw new Error('Text is required for TTS');
    }

    // Limit text length for stability
    const maxLength = 5000; // ~5 minutes of speech
    const truncatedText = text.length > maxLength ? text.substring(0, maxLength) + '...' : text;

    if (!openai) {
      throw new Error('TTS service unavailable. Please configure OPENAI_API_KEY.');
    }

    // `emotion` and `speed` are part of the API contract and used to shape
    // ElevenLabs' voice settings; OpenAI TTS has no equivalent, so they are
    // logged and otherwise left alone.
    try {
      const openaiResult = await generateOpenAITTS(truncatedText, voice);
      const duration = Date.now() - startTime;

      console.log(`[Voice TTS] Premium | Engine: OpenAI TTS | Emotion: ${emotion} | Speed: ${speed} | Duration: ${duration}ms`);

      return {
        audio: openaiResult,
        engine: 'openai',
        fallbackUsed: false,
        durationMs: duration,
        latencyMs: duration,
      };
    } catch (error: any) {
      console.error(`[Voice TTS] OpenAI TTS failed:`, error);
      throw new Error('Failed to generate speech. Please try again.');
    }
  },
};

/**
 * Fail a provider call that has stopped answering.
 *
 * `Promise.race` rather than an abort signal because the caller is an SDK
 * method that does not expose one. The underlying request is left to finish and
 * be discarded, which wastes a socket and — for a call that would have succeeded a
 * moment later — bills us for a transcript nobody reads. That is the cheaper half
 * of the trade: the alternative is a request that never returns.
 */
function withTimeout<T>(work: Promise<T>, provider: string): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_resolve, reject) =>
      setTimeout(
        () => reject(new Error(`${provider} transcription timed out after ${STT_TIMEOUT_MS}ms`)),
        STT_TIMEOUT_MS,
      ).unref(),
    ),
  ]);
}

/**
 * Generate TTS using OpenAI (Premium).
 *
 * Unreachable in production today: Holo does not speak, `/api/voice/tts`
 * answers 404 unless VOICE_TTS_ENABLED says otherwise, and nothing in the app
 * calls it. Kept for the day the product wants a talking Holo. Billed by the
 * SDK wrapper on `openai` per character.
 */
async function generateOpenAITTS(text: string, voice: TTSVoice): Promise<string> {
  if (!openai) {
    throw new Error('OpenAI not configured');
  }

  const mp3 = await openai.audio.speech.create({
    model: 'tts-1', // Use tts-1 for faster generation, tts-1-hd for higher quality
    voice: voice as any,
    input: text,
  });

  const buffer = Buffer.from(await mp3.arrayBuffer());
  return buffer.toString('base64');
}

/**
 * Get voice emotion from personality
 */
export function getVoiceEmotion(personality: string): VoiceEmotion {
  return PERSONALITY_TO_EMOTION[personality] || 'neutral';
}

/**
 * Parsed voice item structure
 */
export interface ParsedVoiceItem {
  name: string;
  quantity: number;
  unit: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  category: string;
  expiration_date?: string | null;
  price_per_unit?: number | null;
  confidence: number;
}

/**
 * Convert backend Location type to frontend location format
 */
function normalizeLocation(location: string): 'fridge' | 'freezer' | 'pantry' | 'longTerm' {
  const locationMap: Record<string, 'fridge' | 'freezer' | 'pantry' | 'longTerm'> = {
    'Fridge': 'fridge',
    'fridge': 'fridge',
    'Freezer': 'freezer',
    'freezer': 'freezer',
    'Pantry': 'pantry',
    'pantry': 'pantry',
    'Long-term': 'longTerm',
    'longTerm': 'longTerm',
    'long-term': 'longTerm',
  };
  return locationMap[location] || 'fridge';
}

/**
 * Normalize category from backend format to frontend format
 * Backend KB uses: "Vegetables & Fruits", "Dairy & Eggs", etc.
 * Frontend uses: "vegetables_fruits", "dairy_eggs", etc.
 */
function normalizeCategory(category: string): string {
  const categoryMap: Record<string, string> = {
    // Fridge categories
    'Vegetables & Fruits': 'vegetables_fruits',
    'vegetables_fruits': 'vegetables_fruits',
    'Dairy & Eggs': 'dairy_eggs',
    'dairy_eggs': 'dairy_eggs',
    'Meat, Fish & Protein': 'meat_fish_protein',
    'meat_fish_protein': 'meat_fish_protein',
    'Grains & Bakery': 'grains_bakery',
    'grains_bakery': 'grains_bakery',
    'Fats & Oils': 'fats_oils',
    'fats_oils': 'fats_oils',
    'Ready Meals & Leftovers': 'ready_meals_leftovers',
    'ready_meals_leftovers': 'ready_meals_leftovers',
    'Sweets & Snacks': 'sweets_snacks',
    'sweets_snacks': 'sweets_snacks',
    'Drinks': 'drinks',
    'drinks': 'drinks',
    // Pantry categories
    'Grains & Pasta': 'grains_pasta',
    'grains_pasta': 'grains_pasta',
    'Legumes & Beans': 'legumes_beans',
    'legumes_beans': 'legumes_beans',
    'Spices & Seasonings': 'spices_seasonings',
    'spices_seasonings': 'spices_seasonings',
    'Baking': 'baking',
    'baking': 'baking',
    'Canned Goods & Jars': 'canned_goods_jars',
    'canned_goods_jars': 'canned_goods_jars',
    'Oils, Vinegar & Sauces': 'oils_vinegar_sauces',
    'oils_vinegar_sauces': 'oils_vinegar_sauces',
    // Freezer categories
    'Frozen Protein': 'frozen_protein',
    'frozen_protein': 'frozen_protein',
    'Frozen Veggies': 'frozen_veg',
    'frozen_veg': 'frozen_veg',
    'Ice & Smoothies': 'ice',
    'ice': 'ice',
    'Ready Meals': 'frozen_meals',
    'frozen_meals': 'frozen_meals',
    'Desserts': 'desserts',
    'desserts': 'desserts',
    // Long-term categories
    'Preserves & Pickles': 'preserves',
    'preserves': 'preserves',
    'Bulk Dry Goods': 'bulk_storage',
    'bulk_storage': 'bulk_storage',
    'Canned Goods': 'canned_goods_jars',
    'Beverages': 'drinks',
  };
  
  return categoryMap[category] || category.toLowerCase().replace(/[&,\s]+/g, '_').replace(/_+/g, '_');
}

// ============================================================
// QUANTITY EXTRACTION PATTERNS
// ============================================================

/**
 * Common word-to-number mappings for quantity extraction
 */
const WORD_TO_NUMBER: Record<string, number> = {
  // English
  'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
  'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
  'eleven': 11, 'twelve': 12, 'dozen': 12, 'half': 0.5,
  'a': 1, 'an': 1,
  // Ukrainian
  'один': 1, 'одна': 1, 'одне': 1, 'два': 2, 'дві': 2, 'три': 3, 'чотири': 4, 'п\'ять': 5,
  'шість': 6, 'сім': 7, 'вісім': 8, 'дев\'ять': 9, 'десять': 10,
  'пів': 0.5, 'півтора': 1.5,
  // Russian (unique keys only, shared Cyrillic already covered above)
  'одно': 1, 'двa': 2, 'двe': 2,
  'полтора': 1.5, 'пол': 0.5,
  // German
  'ein': 1, 'eine': 1, 'zwei': 2, 'drei': 3, 'vier': 4, 'fünf': 5,
  'sechs': 6, 'sieben': 7, 'acht': 8, 'neun': 9, 'zehn': 10,
  'halb': 0.5, 'dutzend': 12,
};

/**
 * Unit normalization map (convert to standard units)
 */
const UNIT_NORMALIZATION: Record<string, { unit: string; multiplier: number }> = {
  // Weight
  'g': { unit: 'kg', multiplier: 0.001 },
  'gram': { unit: 'kg', multiplier: 0.001 },
  'grams': { unit: 'kg', multiplier: 0.001 },
  'грам': { unit: 'kg', multiplier: 0.001 },
  'г': { unit: 'kg', multiplier: 0.001 },
  'kg': { unit: 'kg', multiplier: 1 },
  'kilogram': { unit: 'kg', multiplier: 1 },
  'kilograms': { unit: 'kg', multiplier: 1 },
  'кг': { unit: 'kg', multiplier: 1 },
  'кілограм': { unit: 'kg', multiplier: 1 },
  'lb': { unit: 'kg', multiplier: 0.453592 },
  'lbs': { unit: 'kg', multiplier: 0.453592 },
  'pound': { unit: 'kg', multiplier: 0.453592 },
  'pounds': { unit: 'kg', multiplier: 0.453592 },
  'oz': { unit: 'kg', multiplier: 0.0283495 },
  'ounce': { unit: 'kg', multiplier: 0.0283495 },
  'ounces': { unit: 'kg', multiplier: 0.0283495 },
  // Volume
  'ml': { unit: 'ml', multiplier: 1 },
  'milliliter': { unit: 'ml', multiplier: 1 },
  'milliliters': { unit: 'ml', multiplier: 1 },
  'мл': { unit: 'ml', multiplier: 1 },
  'l': { unit: 'L', multiplier: 1 },
  'liter': { unit: 'L', multiplier: 1 },
  'liters': { unit: 'L', multiplier: 1 },
  'litre': { unit: 'L', multiplier: 1 },
  'litres': { unit: 'L', multiplier: 1 },
  'л': { unit: 'L', multiplier: 1 },
  'літр': { unit: 'L', multiplier: 1 },
  // Pieces
  'pcs': { unit: 'pcs', multiplier: 1 },
  'pc': { unit: 'pcs', multiplier: 1 },
  'piece': { unit: 'pcs', multiplier: 1 },
  'pieces': { unit: 'pcs', multiplier: 1 },
  'шт': { unit: 'pcs', multiplier: 1 },
  'штук': { unit: 'pcs', multiplier: 1 },
  'штуки': { unit: 'pcs', multiplier: 1 },
  'stück': { unit: 'pcs', multiplier: 1 },
};

/**
 * Extract quantity from text using word patterns
 */
function extractQuantityFromText(text: string): { quantity: number; unit: string } | null {
  const lower = text.toLowerCase();
  
  // Pattern: "number unit" (e.g., "2 liters", "500 grams")
  const numericPattern = /(\d+(?:\.\d+)?)\s*(g|gram|grams|kg|kilogram|kilograms|ml|milliliter|l|liter|liters|litre|litres|pcs|pc|piece|pieces|шт|штук|г|грам|кг|мл|л|літр|lb|lbs|oz|ounce|ounces)/i;
  const numericMatch = lower.match(numericPattern);
  if (numericMatch) {
    const value = parseFloat(numericMatch[1]);
    const rawUnit = numericMatch[2].toLowerCase();
    const normalized = UNIT_NORMALIZATION[rawUnit];
    if (normalized) {
      return {
        quantity: value * normalized.multiplier,
        unit: normalized.unit,
      };
    }
  }
  
  // Pattern: "word number of" (e.g., "two liters of", "three pieces of")
  for (const [word, num] of Object.entries(WORD_TO_NUMBER)) {
    const wordPattern = new RegExp(`\\b${word}\\s+(liter|liters|litre|litres|l|kg|kilogram|gram|grams|g|ml|piece|pieces|pcs|шт|штук|л|літр|кг|г|мл)s?\\b`, 'i');
    const wordMatch = lower.match(wordPattern);
    if (wordMatch) {
      const rawUnit = wordMatch[1].toLowerCase();
      const normalized = UNIT_NORMALIZATION[rawUnit] || { unit: 'pcs', multiplier: 1 };
      return {
        quantity: num * normalized.multiplier,
        unit: normalized.unit,
      };
    }
  }
  
  return null;
}

/**
 * Normalize unit to standard format (pcs, kg, ml, L)
 */
function normalizeUnit(unit: string, quantity: number): { unit: string; quantity: number } {
  const lower = unit.toLowerCase().trim();
  const normalized = UNIT_NORMALIZATION[lower];
  
  if (normalized) {
    return {
      unit: normalized.unit,
      quantity: quantity * normalized.multiplier,
    };
  }
  
  // Convert ml to L if >= 1000
  if (lower === 'ml' && quantity >= 1000) {
    return { unit: 'L', quantity: quantity / 1000 };
  }
  
  // Default to pcs
  return { unit: 'pcs', quantity: Math.max(1, Math.round(quantity)) };
}

/**
 * Validate quantity is within reasonable bounds
 */
function validateQuantity(quantity: number, unit: string): number {
  if (!quantity || quantity <= 0 || isNaN(quantity)) return 1;
  
  // Maximum reasonable values per unit
  const maxValues: Record<string, number> = {
    'pcs': 100,
    'kg': 50,
    'L': 20,
    'ml': 5000,
  };
  
  const max = maxValues[unit] || 100;
  return Math.min(quantity, max);
}

/**
 * Clean conversational phrases from product names
 * Removes phrases like "could you add", "please buy", etc.
 */
function cleanConversationalPhrases(name: string): string {
  let cleaned = name.trim();
  
  // Patterns to remove from the beginning (case-insensitive)
  const prefixPatterns = [
    // English
    /^(could you|can you|please|i want to|i need to|i have to|let me|help me|add|buy|get|put|need|want)\s+(some|a few|a|an|the)?\s*/i,
    /^(could you|can you|please|i want to|i need to|i have to|let me|help me|add|buy|get|put|need|want)\s*/i,
    /^(some|a few|a|an|the)\s+/i,
    // Ukrainian
    /^(можеш|можете|будь ласка|додай|додати|купи|купити|потрібно|хочу|маю|поклади|покласти|треба|давай)\s+(трохи|кілька|декілька)?\s*/i,
    /^(можеш|можете|будь ласка|додай|додати|купи|купити|потрібно|хочу|маю|поклади|покласти|треба|давай)\s*/i,
    /^(трохи|кілька|декілька)\s+/i,
    // Russian
    /^(можешь|можете|пожалуйста|добавь|добавить|купи|купить|нужно|хочу|положи|положить|надо|давай)\s+(немного|несколько)?\s*/i,
    /^(можешь|можете|пожалуйста|добавь|добавить|купи|купить|нужно|хочу|положи|положить|надо|давай)\s*/i,
    /^(немного|несколько)\s+/i,
    // German
    /^(kannst du|können sie|bitte|füge hinzu|fügen sie hinzu|kaufe|kaufen|brauche|brauchen|möchte|möchten|habe|haben|leg|legen)\s+(etwas|ein|eine|einen|einige)?\s*/i,
    /^(kannst du|können sie|bitte|füge hinzu|fügen sie hinzu|kaufe|kaufen|brauche|brauchen|möchte|möchten|habe|haben|leg|legen)\s*/i,
    /^(etwas|ein|eine|einen|einige)\s+/i,
    // Spanish
    /^(puedes|puede|por favor|añade|añadir|compra|comprar|necesito|necesita|quiero|quiere|hay|pon|poner)\s+(algo de|unos|unas|un|una)?\s*/i,
    /^(puedes|puede|por favor|añade|añadir|compra|comprar|necesito|necesita|quiero|quiere|hay|pon|poner)\s*/i,
    /^(algo de|unos|unas|un|una)\s+/i,
    // French
    /^(peux-tu|pouvez-vous|s'il te plaît|s'il vous plaît|ajoute|ajouter|achète|acheter|besoin de|veux|voulez|il y a|mets|mettre)\s+(du|de la|des|un|une|quelques)?\s*/i,
    /^(peux-tu|pouvez-vous|s'il te plaît|s'il vous plaît|ajoute|ajouter|achète|acheter|besoin de|veux|voulez|il y a|mets|mettre)\s*/i,
    /^(du|de la|des|un|une|quelques)\s+/i,
  ];
  
  // Apply prefix patterns iteratively until no more matches
  let previousCleaned = '';
  while (previousCleaned !== cleaned) {
    previousCleaned = cleaned;
    for (const pattern of prefixPatterns) {
      cleaned = cleaned.replace(pattern, '');
    }
    cleaned = cleaned.trim();
  }
  
  // Patterns to remove from the end
  const suffixPatterns = [
    // English
    /\s+(please|to the fridge|to the list|to my list|for me)$/i,
    // Ukrainian
    /\s+(будь ласка|до холодильника|до списку|в список|мені)$/i,
    // Russian
    /\s+(пожалуйста|в холодильник|в список|мне)$/i,
    // German
    /\s+(bitte|in den kühlschrank|zur liste|für mich)$/i,
  ];
  
  for (const pattern of suffixPatterns) {
    cleaned = cleaned.replace(pattern, '');
  }
  
  return cleaned.trim();
}

/**
 * Capitalize product name properly
 * First letter uppercase, rest lowercase (for single words)
 * For multi-word names, capitalize each word
 */
function capitalizeProductName(name: string): string {
  if (!name) return name;
  
  // Split by spaces and capitalize each word
  return name.split(/\s+/)
    .map(word => {
      if (word.length === 0) return word;
      // Keep all-caps abbreviations (like "TV")
      if (word.length <= 3 && word === word.toUpperCase()) return word;
      // Capitalize first letter, lowercase rest
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Normalize product name for better KB matching
 * Handles plurals, common variations, and case
 */
function normalizeProductName(name: string): string {
  let normalized = name.toLowerCase().trim();
  
  // English plural -> singular
  const pluralRules: [RegExp, string][] = [
    [/ies$/i, 'y'],      // berries -> berry
    [/oes$/i, 'o'],      // potatoes -> potato, tomatoes -> tomato
    [/ves$/i, 'f'],      // leaves -> leaf
    [/es$/i, ''],        // dishes -> dish
    [/s$/i, ''],         // apples -> apple
  ];
  
  for (const [pattern, replacement] of pluralRules) {
    if (pattern.test(normalized)) {
      const singular = normalized.replace(pattern, replacement);
      // Return singular if it's a valid word (at least 2 chars)
      if (singular.length >= 2) {
        normalized = singular;
        break;
      }
    }
  }
  
  return normalized;
}

/**
 * Calculate confidence based on extraction quality
 * TARGET: 95%+ for KB matches, 90%+ for recognized products
 * Range: 90% - 100%
 */
function calculateVoiceConfidence(item: any, kbMatch: any, classification: any): number {
  // Start with higher base confidence - voice input is intentional
  let confidence = 0.92; // Base confidence for AI extraction (minimum 90%)
  
  // Boost for knowledge base match (+0.05) - very reliable, targets 95%+
  if (kbMatch) {
    confidence += 0.05;
  }
  
  // Boost for high classifier confidence (+0.02)
  if (classification.confLoc >= 0.7 && classification.confCat >= 0.7) {
    confidence += 0.02;
  }
  
  // Boost for explicit quantity mentioned (+0.01)
  if (item.quantity && item.quantity !== 1) {
    confidence += 0.01;
  }
  
  // Use AI's own confidence if it's high (it knows the context)
  if (item.confidence && item.confidence >= 0.95) {
    confidence = Math.max(confidence, item.confidence);
  }
  
  // Cap at 1.0, minimum 0.90 for voice (user explicitly said the item)
  return Math.min(1.0, Math.max(0.90, confidence));
}

/**
 * Parse voice transcript into structured inventory items
 * Uses AI to extract product names, quantities, locations, and categories
 * ENHANCED: Supports up to 10 products per recording, 85-100% confidence range
 * Improved location/category detection with specific sections
 */
/**
 * The parse prompt, held with the spoken text inside the per-call input cap
 * (PROMPT_TOKEN_BUDGET). Up to 10 items fit easily in the 1,500 output tokens.
 */
export function buildVoiceParsePrompt(language: string): string {
  return `You parse a spoken grocery list into food items for a home inventory. Up to 10 items.

Split: every product is its own array item. Never one name like "milk, banana, potatoes"; that is 3 items. Separators: commas, and/also/plus/with, і/та/також/ще/плюс, и/а также/ещё/плюс, und/auch/plus/mit, y/también/más, et/aussi/plus. A list said without separators ("apples bananas milk") is still 3 items.
Names only: drop request words in every language (could you, can you, please, add, buy, need, want, get, some, a few, I have, there is, put; можеш, додай, будь ласка, купи, потрібно, хочу, є, маю, поклади; можешь, добавь, пожалуйста, купи, нужно, есть, положи; kannst du, bitte, füge hinzu, kaufe, brauche, möchte, habe, leg; puedes, por favor, añade, compra, necesito, quiero, hay, pon; peux-tu, s'il te plaît, ajoute, achète, besoin, veux, il y a, mets). "Could you add banana" → "Banana"; "Додай будь ласка хліб і масло" → "Хліб", "Масло".

Fields per item:
- name: the product only, in ${language}, proper capitalization, correct spelling, singular unless collective (Eggs, Grapes). Cyrillic for Russian/Ukrainian, Latin otherwise.
- quantity: a number. "two liters" 2, "half a kilo" 0.5, "a dozen" 12, one..ten 1..10. Default 1.
- unit: pcs | kg | L | ml. Grams become kg ("500 grams of cheese" → 0.5 kg), liters become L. No amount said: infer from the product (milk 1 L, tomato 1 pcs).
- location: "Fridge" (fresh dairy, eggs, fresh meat/fish, fresh produce, opened sauces, fresh juice) | "Freezer" (anything frozen, ice cream) | "Pantry" (dry goods, canned, pasta, rice, flour, sugar, cereals, unopened sauces, shelf-stable drinks) | "Long-term" (bulk, preserves, pickles, dried beans).
- category, exact names by location:
  Fridge: "Vegetables & Fruits", "Dairy & Eggs", "Meat, Fish & Protein" (also tofu, deli meats), "Grains & Bakery" (fresh bread), "Fats & Oils" (opened oil, mayonnaise), "Ready Meals & Leftovers", "Sweets & Snacks", "Drinks" (fresh juice, milk alternatives).
  Freezer: "Frozen Protein", "Frozen Veggies", "Ice & Smoothies" (ice, frozen berries), "Ready Meals" (frozen pizza), "Desserts" (ice cream).
  Pantry: "Grains & Pasta", "Legumes & Beans", "Spices & Seasonings", "Baking" (flour, sugar), "Canned Goods & Jars" (jam, peanut butter, canned tuna), "Drinks" (coffee, tea, soda), "Oils, Vinegar & Sauces", "Sweets & Snacks" (chips, cookies, nuts). Potato: "Vegetables & Fruits" in Pantry.
  Long-term: "Preserves & Pickles", "Bulk Dry Goods", "Canned Goods", "Beverages" (wine, beer).
- confidence 0.85-1.0: 0.95+ clear common product; 0.90-0.94 clear product with an amount; 0.85-0.89 good certainty.
- expiration_date: YYYY-MM-DD if said, else null. price_per_unit: a number if said, else null.

Return only JSON:
{"items":[{"name":"","quantity":1,"unit":"pcs","location":"Fridge","category":"Vegetables & Fruits","confidence":0.92,"expiration_date":null,"price_per_unit":null}]}`;
}

export async function parseVoiceItemsService(
  transcript: string,
  language: string,
  userTier: UserTier,
  options?: {
    locations?: string[];
    categories?: string[];
  }
): Promise<ParsedVoiceItem[]> {
  if (!openai) {
    throw new Error('Voice parsing not configured. Please set OPENAI_API_KEY.');
  }

  const startTime = Date.now();

  
  // Pre-extract quantities from transcript for validation
  const preExtractedQty = extractQuantityFromText(transcript);
  
  const systemPrompt = buildVoiceParsePrompt(language);
  const spokenText = clipToTokens(transcript, PROMPT_TOKEN_BUDGET - estimateTokens(systemPrompt));

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: spokenText },
      ],
      temperature: 0.1, // Lower temperature for more consistent parsing
      max_tokens: HOLO_CALL_TOKEN_LIMITS.output,
      response_format: { type: 'json_object' },
    });

    const responseText = completion.choices[0]?.message?.content || '{"items":[]}';
    
    let parsed: any;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      console.error(`[Voice Parse] Failed to parse JSON | Answer length: ${responseText.length}`);
      parsed = { items: [] };
    }

    // Handle both array and object with items property
    let rawItems = Array.isArray(parsed) ? parsed : (parsed.items || []);
    
    // POST-PROCESSING: Clean conversational phrases and split items that contain multiple products
    // This handles cases where AI incorrectly combines "milk, banana, coconut" into one item
    const splitItems: any[] = [];
    for (const item of rawItems) {
      // First clean conversational phrases
      let name = cleanConversationalPhrases((item.name || '').trim());
      
      // Clean trailing ellipsis and dots
      name = name.replace(/[.…]+$/, '').trim();
      
      // Check if name contains multiple products
      const separatorPattern = /[,،、;]\s*|\s+(?:and|und|et|y|і|та|и|also|auch|aussi|también|також|а также)\s+/gi;
      
      if (separatorPattern.test(name)) {
        // Reset lastIndex after test (important for global regex)
        separatorPattern.lastIndex = 0;
        const parts = name.split(separatorPattern)
          .map((p: string) => cleanConversationalPhrases(p.trim()))
          .filter((p: string) => p.length > 1); // Filter out single chars
        
        if (parts.length > 1) {
          console.log(`[Voice Parse] Splitting one item into ${parts.length} items`);
          for (const part of parts) {
            splitItems.push({
              ...item,
              name: part,
              quantity: 1, // Reset quantity for split items
            });
          }
          continue;
        }
      }
      
      // Keep cleaned name if no splitting needed
      splitItems.push({ ...item, name });
    }
    rawItems = splitItems;
    
    // Limit to 10 items maximum
    if (rawItems.length > 10) {
      console.log(`[Voice Parse] Limiting items from ${rawItems.length} to 10`);
      rawItems = rawItems.slice(0, 10);
    }
    
    // Validate and enhance each item with classifier and knowledge base
    const items: ParsedVoiceItem[] = rawItems.map((item: any) => {
      // Clean conversational phrases from the product name
      let productName = cleanConversationalPhrases(item.name || transcript);
      const normalizedName = normalizeProductName(productName);
      
      // Use classifier to validate/improve location and category
      const classification = classifyWithValidation({
        name: productName,
        text: productName,
      });
      
      // Check knowledge base for product match - try both original and normalized names
      let kbMatch = findProductMatch(productName);
      if (!kbMatch) {
        kbMatch = findProductMatch(normalizedName);
      }
      
      console.log(`[Voice Parse] Item | KB Match: ${kbMatch ? 'yes' : 'none'} | Classifier: ${classification.category}`);

      
      // Normalize and validate quantity
      let quantity = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1;
      let unit = item.unit || 'pcs';
      
      // Apply unit normalization
      const normalized = normalizeUnit(unit, quantity);
      quantity = normalized.quantity;
      unit = normalized.unit;
      
      // Validate quantity bounds
      quantity = validateQuantity(quantity, unit);
      
      // Use KB defaults if no quantity extracted and KB has defaults
      if (kbMatch && quantity === 1 && (!item.quantity || item.quantity === 1)) {
        quantity = kbMatch.defaultQuantity;
        unit = kbMatch.defaultUnit;
      }
      
      // Calculate confidence with all factors
      const confidence = calculateVoiceConfidence(item, kbMatch, classification);
      
      // Use KB category/location if available (KB is most reliable for common products)
      // Priority: KB match > AI extraction > classifier fallback
      const rawLocation = kbMatch?.location || item.location || classification.location;
      const rawCategory = kbMatch?.category || item.category || classification.category;
      
      const finalLocation = normalizeLocation(rawLocation);
      const finalCategory = normalizeCategory(rawCategory);
      
      console.log(`[Voice Parse] Final: location=${finalLocation}, category=${finalCategory}, confidence=${confidence.toFixed(2)}`);

      // Use KB name if available (most accurate), otherwise use cleaned and capitalized name
      const finalName = kbMatch?.name || capitalizeProductName(productName);
      
      return {
        name: finalName,
        quantity,
        unit,
        location: finalLocation,
        category: finalCategory,
        expiration_date: item.expiration_date || null,
        price_per_unit: typeof item.price_per_unit === 'number' ? item.price_per_unit : null,
        confidence,
      };
    });

    // If no items parsed, split transcript by separators and create items
    if (items.length === 0) {
      // First clean conversational phrases from the entire transcript
      let cleanTranscript = cleanConversationalPhrases(transcript);
      cleanTranscript = cleanTranscript.replace(/[.…]+$/, '').trim();
      const separatorPattern = /[,،、;]\s*|\s+(?:and|und|et|y|і|та|и|also|auch|aussi|también|також|а также)\s+/gi;
      
      let parts: string[] = [cleanTranscript];
      if (separatorPattern.test(cleanTranscript)) {
        separatorPattern.lastIndex = 0;
        parts = cleanTranscript.split(separatorPattern)
          .map((p: string) => cleanConversationalPhrases(p.trim()))
          .filter((p: string) => p.length > 1);
      }
      
      if (parts.length === 0) {
        parts = [cleanTranscript];
      }
      
      console.log(`[Voice Parse] Fallback | Transcript length: ${transcript.length} | Split into ${parts.length} parts`);
      
      for (const part of parts.slice(0, 10)) {
        const normalizedPart = normalizeProductName(part);
        
        const classification = classifyWithValidation({
          name: part,
          text: part,
        });
        
        let kbMatch = findProductMatch(part);
        if (!kbMatch) {
          kbMatch = findProductMatch(normalizedPart);
        }
        
        const rawCategory = kbMatch?.category || classification.category;
        // Use KB name if available, otherwise capitalize the cleaned name
        const finalName = kbMatch?.name || capitalizeProductName(part);
        
        items.push({
          name: finalName,
          quantity: kbMatch?.defaultQuantity || 1,
          unit: kbMatch?.defaultUnit || 'pcs',
          location: normalizeLocation(kbMatch?.location || classification.location),
          category: normalizeCategory(rawCategory),
          expiration_date: null,
          price_per_unit: null,
          confidence: kbMatch ? 0.95 : 0.90, // 95% for KB match, 90% for voice input
        });
      }
    }

    const processingTime = Date.now() - startTime;
    const avgConfidence = items.reduce((sum, i) => sum + i.confidence, 0) / items.length;
    console.log(`[Voice Parse] Tier: ${userTier} | Lang: ${language} | Items: ${items.length} | AvgConf: ${avgConfidence.toFixed(2)} | Time: ${processingTime}ms`);


    return items;
  } catch (error: any) {
    console.error('[Voice Parse] Error:', error?.message || error);
    
    // Fallback: clean conversational phrases and split transcript by separators
    let cleanTranscript = cleanConversationalPhrases(transcript);
    cleanTranscript = cleanTranscript.replace(/[.…]+$/, '').trim();
    const separatorPattern = /[,،、;]\s*|\s+(?:and|und|et|y|і|та|и|also|auch|aussi|también|також|а также)\s+/gi;
    
    let parts: string[] = [cleanTranscript];
    if (separatorPattern.test(cleanTranscript)) {
      separatorPattern.lastIndex = 0;
      parts = cleanTranscript.split(separatorPattern)
        .map((p: string) => cleanConversationalPhrases(p.trim()))
        .filter((p: string) => p.length > 1);
    }
    
    if (parts.length === 0) {
      parts = [cleanTranscript];
    }
    
    console.log(`[Voice Parse] Error fallback | Transcript length: ${transcript.length} | Split into ${parts.length} parts`);
    
    const fallbackItems: ParsedVoiceItem[] = parts.slice(0, 10).map((part) => {
      const normalizedPart = normalizeProductName(part);
      
      const classification = classifyWithValidation({
        name: part,
        text: part,
      });
      
      let kbMatch = findProductMatch(part);
      if (!kbMatch) {
        kbMatch = findProductMatch(normalizedPart);
      }
      
      const rawCategory = kbMatch?.category || classification.category;
      // Use KB name if available, otherwise capitalize the cleaned name
      const finalName = kbMatch?.name || capitalizeProductName(part);
      
      return {
        name: finalName,
        quantity: kbMatch?.defaultQuantity || 1,
        unit: kbMatch?.defaultUnit || 'pcs',
        location: normalizeLocation(kbMatch?.location || classification.location),
        category: normalizeCategory(rawCategory),
        expiration_date: null,
        price_per_unit: null,
        confidence: kbMatch ? 0.95 : 0.90, // 95% for KB match, 90% for voice input
      };
    });
    

    return fallbackItems;
  }
}

