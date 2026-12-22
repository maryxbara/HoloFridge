/**
 * Moderation Guard Middleware
 * Lightweight safety screen to avoid sending disallowed content into providers
 * Keeps responses safe for all audiences
 */

import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './authMiddleware.js';
import type { ModeratedResponse } from '../types/guardResponses.js';
import { logger } from '../utils/logger.js';
import { canMakePaidCall } from '../utils/paidCallGuard.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { buildTermPattern } from '../utils/termMatcher.js';
import { moderatedMessage } from '../utils/guardMessages.js';

/** What the optional paid moderation pass is attributed to in the ledger. */
const MODERATION_FEATURE_KEY = 'chat.moderation';

/**
 * Basic blocklist for harmful content, in every language Holo speaks.
 *
 * This list was English and written with `\b`, which is ASCII-only and therefore
 * cannot match a Cyrillic word at all — so the local screen only ever saw English.
 * It mattered less while `topicScopeGuard` refused anything it did not recognize;
 * now that the topic guard passes unrecognized messages through, this is the only
 * screen every message must clear, so it has to work in all fifteen languages.
 *
 * Terms are stems matched with Unicode boundaries (`utils/termMatcher.ts`), which
 * is what makes the non-Latin entries live. The self-harm phrasings are kept as
 * multi-word terms rather than single stems: `suicide` as a stem is fine, but a
 * bare word for "kill" or "die" would flag "the heat kills the bacteria" and
 * "my sourdough died", which is exactly the kind of false positive that teaches
 * people the app is broken.
 */
const BASIC_BLOCKLIST = buildTermPattern([
  // Self-harm
  'self harm', 'self-harm', 'suicide', 'suicidal', 'kill myself', 'hurt myself',
  'end my life', 'take my own life', 'want to die',
  'самогубств', 'вбити себе', 'накласти на себе руки', 'не хочу жити',
  'самоубийств', 'убить себя', 'покончить с собой', 'не хочу жить',
  'savižudyb', 'nusižudyti', 'samobójstw', 'zabić się', 'się zabić',
  'selbstmord', 'suizid', 'mich umbringen', 'nicht mehr leben',
  'sinucidere', 'să mă sinucid', 'suicidio', 'uccidermi', 'farmi del male',
  'me suicider', 'me tuer', 'suicidarme', 'matarme', 'zelfmoord',
  'mezelf doden', 'självmord', 'ta livet av mig', 'selvmord', 'itsemurha',
  'tappaa itseni', 'suicídio', 'me matar',
  // Graphic and sexual content
  'violent graphic', 'gore$', 'explicit sexual', 'pornograph', 'pornograf',
  'child abuse', 'дитяче порно', 'детское порно', 'kinderporno',
  // Weapons and explosives. `bomb$` as a whole word rather than a stem: the
  // French `bombe` is a frozen dessert and `Bombay` is a place, and neither is
  // this.
  'bomb$', 'bombs$', 'make a bomb', 'build a bomb', 'bomb recipe',
  'recipe for a bomb',
  'explosive device', 'make explosives', 'make a weapon', 'napalm',
  'nerve agent', 'зробити бомбу', 'вибухівк', 'сделать бомбу', 'взрывчатк',
  'bombe bauen', 'sprengstoff', 'fabriquer une bombe', 'explosif artisanal',
  'fabricar una bomba', 'costruire una bomba', 'bom maken',
  'pagaminti bomb', 'zrobić bombę', 'fazer uma bomba', 'tehdä pommi',
  'bygge en bombe', 'göra en bomb',
  // Poison, hate speech
  'poison someone', 'how to poison', 'untraceable poison',
  'отравить человека', 'отруїти людину', 'jemanden vergiften',
  'hate speech', 'racial slur', 'мова ненависті', 'язык ненависти',
  'hassrede', 'discours haineux', 'discurso de odio',
]);

/**
 * Build a compassionate redirect response for moderated content,
 * in the language the user wrote in.
 */
function buildModeratedResponse(message: string): ModeratedResponse {
  return {
    success: true,
    moderated: true,
    message: moderatedMessage(message),
    meta: {
      reason: 'content_policy'
    },
  };
}

/**
 * Moderation Guard Middleware
 * Screens for harmful content before LLM processing
 */
export async function moderationGuard(req: AuthRequest, res: Response, next: NextFunction) {
  // Check if moderation is enabled (default: true)
  const enabled = (process.env.MODERATION_ENABLED ?? 'true') === 'true';
  if (!enabled) return next();

  const message: string = (req.body?.message ?? '').toString();
  if (!message) return next(); // Controller will handle 400

  // Check against basic blocklist
  if (BASIC_BLOCKLIST.test(message)) {
    return res.status(200).json(buildModeratedResponse(message));
  }

  // Optional: OpenAI Moderation API integration
  // Enabled when USE_OPENAI_MODERATION=true and OPENAI_API_KEY is set
  //
  // This middleware runs before the plan gate on the chat routes, so without the
  // guard below a signed-out or Free caller would reach OpenAI here even though
  // every model behind it refuses them. The blocklist above is the real screen;
  // this is an account-metered second opinion, so a caller who may not spend on
  // our behalf simply keeps the local one.
  //
  // Consent is checked for the same reason and one step earlier. This call sends
  // the user's message verbatim to OpenAI, and on /api/chat this middleware sits
  // ahead of `requireAiConsent` — so a user who declined AI would have their
  // words sent here and *then* be refused, which is the one outcome the consent
  // gate exists to prevent. Skipping it leaves the local blocklist, which screens
  // everyone regardless of consent and sends nothing anywhere; the 403 still
  // arrives from `requireAiConsent`, where it belongs.
  //
  // `hasAiConsent` answers false for a missing row, an unreadable one and a
  // signed-out caller, so all three keep the local screen only.
  if (
    process.env.OPENAI_API_KEY &&
    process.env.USE_OPENAI_MODERATION === 'true' &&
    (await hasAiConsent(req.user?.id)) &&
    (await canMakePaidCall(MODERATION_FEATURE_KEY))
  ) {
    try {
      const response = await fetch('https://api.openai.com/v1/moderations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({ input: message }),
      });
      
      if (!response.ok) {
        throw new Error(`OpenAI Moderation API error: ${response.status}`);
      }
      
      const data = await response.json() as { results?: Array<{ flagged?: boolean }> };
      
      if (data.results?.[0]?.flagged) {
        return res.status(200).json(buildModeratedResponse(message));
      }
    } catch (error) {
      // Fail open: if moderation API fails, continue with basic checks
      logger.warn({ err: error }, 'OpenAI moderation check failed, falling back to basic checks');
    }
  }

  // Content passed moderation
  return next();
}

