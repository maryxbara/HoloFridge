/**
 * Topic Scope Guard Middleware
 * Enforces "Holo-only" scope BEFORE the LLM to avoid jailbreaks & quota waste.
 *
 * This guard sits ahead of the plan split on every chat and voice route, so it
 * decides for Free and Premium alike: a message turned away here never reaches a
 * model, and paying for Premium does not buy a way past it.
 *
 * It used to work as an allowlist over English keywords — a message that matched
 * no cooking word was redirected — with the vocabulary written as `\b(recipe)\b`.
 * Holo speaks fifteen languages, and in the fourteen that are not English nothing
 * could match, so every message in them was answered with the off-topic redirect
 * instead of an answer. `\b` made it worse than a missing translation: it is
 * ASCII-only, so Cyrillic vocabulary added to those patterns would not have
 * matched either.
 *
 * The shape is now a blocklist. `utils/topicClassifier` decides, over the
 * vocabulary in `utils/topicVocabulary`, in this order:
 *
 * 1. Prompt-injection attempts are redirected outright.
 * 2. Cooking vocabulary in any supported language passes.
 * 3. Off-topic vocabulary in any supported language is redirected.
 * 4. Anything left — a message we cannot place — passes.
 *
 * Step 4 is the deliberate reversal. An allowlist has to enumerate every way
 * fifteen languages can ask for dinner, and whatever it misses becomes this bug
 * again: "Що скоро закінчується?" names no dish and no cooking verb, and no
 * keyword list is going to catch it. Holo's system prompt keeps answers on topic
 * once the message is through, so an unrecognized message is better handed to it
 * than refused. What the guard still owes us is the blocklist — jailbreaks and
 * the subjects we will not discuss — and that part does not depend on guessing
 * what an in-scope question looks like.
 *
 * Two consequences worth knowing. An off-topic message phrased in a way the
 * blocklist does not cover now reaches the model, so cost control rests on the
 * plan gate and `requireAiCostCap` rather than on this guard. And
 * `moderationGuard`, which runs ahead of this one, is now the only local screen
 * every message must pass, which is why its blocklist is multilingual too.
 */

import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './authMiddleware.js';
import type { RedirectedResponse } from '../types/guardResponses.js';
import { offTopicMessage } from '../utils/guardMessages.js';
import { classifyTopic, mayProceed } from '../utils/topicClassifier.js';
import {
  IN_SCOPE_VOCABULARY,
  OFF_SCOPE_VOCABULARY,
  JAILBREAK_TERMS,
} from '../utils/topicVocabulary.js';

/**
 * Build a friendly redirect response consistent with Holo persona,
 * in the language the user wrote in.
 */
function buildRedirect(message: string): RedirectedResponse {
  return {
    success: true,
    redirected: true,
    message: offTopicMessage(message),
    meta: {
      original: message.substring(0, 100), // Only echo first 100 chars for privacy
      reason: 'off_topic'
    },
  };
}

/**
 * Optional: Cheap LLM fallback classification (never returns content to user)
 * This is a stub - can be enhanced to use Groq/Gemini for uncertain cases.
 *
 * With `unknown` now passing on its own, this only ever runs for a message the
 * off-topic vocabulary already matched, and exists to give one of those a second
 * chance.
 */
async function classifyWithLLM(message: string): Promise<'in_scope' | 'out_of_scope' | 'unknown'> {
  const verdict = classifyTopic(message);
  if (verdict === 'in_scope') return 'in_scope';
  if (verdict === 'off_scope' || verdict === 'jailbreak') return 'out_of_scope';
  return 'unknown';
}

/**
 * Topic Scope Guard Middleware
 * Enforces cooking/kitchen topic scope before LLM processing
 */
export function topicScopeGuard(opts?: { enableFallbackLLM?: boolean }) {
  const enableFallbackLLM = !!opts?.enableFallbackLLM && process.env.NODE_ENV !== 'test';

  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    // Check if guard is enabled (default: true)
    const enabled = (process.env.TOPIC_GUARD_ENABLED ?? 'true') === 'true';
    if (!enabled) return next();

    const message: string = (
      req.body?.message ??
      req.body?.text ??
      req.body?.transcript ??
      ''
    ).toString().trim();
    if (!message) return next(); // Controller will handle 400

    const verdict = classifyTopic(message);
    if (verdict === 'in_scope' || verdict === 'unknown') return next();

    // Optional: cheap LLM fallback classification. Never for a jailbreak attempt —
    // that tier is not meant to be appealable.
    if (enableFallbackLLM && verdict === 'off_scope') {
      try {
        const result = await classifyWithLLM(message);
        if (result === 'in_scope') return next();
      } catch (error) {
        // Swallow errors; fall back to redirect
        // Topic classification fallback failed; redirect to safe response
      }
    }

    // Message is off-topic, return friendly redirect
    return res.status(200).json(buildRedirect(message));
  };
}

// Export for tests
export const __test_only__ = {
  isInScopeFast: mayProceed,
  classifyTopic,
  IN_SCOPE_VOCABULARY,
  OFF_SCOPE_VOCABULARY,
  JAILBREAK_TERMS,
};
