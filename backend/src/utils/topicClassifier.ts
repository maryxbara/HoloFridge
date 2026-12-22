/**
 * Whether a message is Holo's business.
 *
 * This lives in `utils` rather than beside the middleware that was its only
 * caller because it has two: `middlewares/topicGuard` for the HTTP chat and voice
 * routes, and `services/realtimeVoiceService` for spoken transcripts. The voice
 * service used to keep its own copy of the vocabulary and the verdict "to avoid
 * Express deps in services", and the copies drifted. Plain functions over strings
 * in `utils` satisfy that constraint without a second copy to maintain.
 */

import { buildTermPattern } from './termMatcher.js';
import {
  IN_SCOPE_VOCABULARY,
  OFF_SCOPE_VOCABULARY,
  JAILBREAK_TERMS,
  flattenVocabulary,
} from './topicVocabulary.js';

/**
 * Compiled once at module load. Each is a single alternation over every
 * language's terms — classification matches the union rather than picking a
 * language first, because a message is often mixed and misdetecting the language
 * should not decide whether chat works.
 */
const IN_SCOPE_PATTERN = buildTermPattern(flattenVocabulary(IN_SCOPE_VOCABULARY));
const OFF_SCOPE_PATTERN = buildTermPattern(flattenVocabulary(OFF_SCOPE_VOCABULARY));
const JAILBREAK_PATTERN = buildTermPattern(JAILBREAK_TERMS);

export type TopicVerdict = 'jailbreak' | 'in_scope' | 'off_scope' | 'unknown';

/**
 * Classify a message.
 *
 * Tier order is load-bearing. In-scope is checked before off-scope so a cooking
 * question that happens to mention a doctor, a budget or chopping ("hacka") is
 * answered rather than turned away. Jailbreak is checked before in-scope so
 * adding the word "recipe" to an override attempt does not launder it.
 *
 * `unknown` is a distinct verdict, not a synonym for off-topic: callers pass it
 * through. No keyword list covers fifteen languages, and treating whatever it
 * misses as off-topic is what made chat unusable outside English.
 */
export function classifyTopic(message: string): TopicVerdict {
  if (JAILBREAK_PATTERN.test(message)) return 'jailbreak';
  if (IN_SCOPE_PATTERN.test(message)) return 'in_scope';
  if (OFF_SCOPE_PATTERN.test(message)) return 'off_scope';
  return 'unknown';
}

/** True when the message may proceed to the model. */
export function mayProceed(message: string): boolean {
  const verdict = classifyTopic(message);
  return verdict === 'in_scope' || verdict === 'unknown';
}

// Export for tests
export const __test_only__ = { IN_SCOPE_PATTERN, OFF_SCOPE_PATTERN, JAILBREAK_PATTERN };
