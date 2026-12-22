/**
 * Every external AI provider this codebase can reach.
 *
 * The privacy policy's "Who receives data for AI features" section must list
 * exactly the 'disclosed' entries. Changing this file = changing the policy first.
 *
 * The reason this file exists rather than a comment somewhere: the provider list
 * has been wrong three times, and each time it was wrong in the same way — the
 * list was written by surveying the code once, and the code moved. A survey goes
 * stale silently. `tests/config/aiProviders.test.ts` reads the source and fails
 * when a provider appears that is not described here, so the next one is caught
 * the day it is added rather than the day someone re-reads the codebase.
 *
 * 'gated_off' means the code can reach it but a kill switch says no. Those are
 * not in the policy, and must not become reachable without being added to it
 * first — the env flag is the thing that enforces the ordering.
 */

export type AiProviderStatus = 'disclosed' | 'gated_off';

export interface AiProvider {
  /** Stable short id, used in code and in this file's tests. */
  id: string;
  /**
   * Legal name exactly as it should appear in the policy. Verify before moving
   * an entry to 'disclosed': a wrong legal name is the kind of detail an app
   * review reads closely.
   */
  company: string;
  /**
   * Hostnames we send request bodies to. SDK-reached providers may not have
   * their hostname written anywhere in `src` (the OpenAI SDK's default base URL
   * is one example), so this is the disclosure record, not a search result.
   */
  hostnames: string[];
  status: AiProviderStatus;
  /** For 'gated_off': the env flag that must be 'true' before it is reachable. */
  enabledBy?: string;
}

export const AI_PROVIDERS: readonly AiProvider[] = [
  {
    id: 'openai',
    company: 'OpenAI, L.L.C.',
    // The only model, speech and image provider, all on the Global project
    // (`src/ai/providers/openai.ts`). The EU endpoint was dropped on 12 Oct
    // 2026 along with the Vertex text fallback, ElevenLabs and xAI.
    hostnames: ['api.openai.com'],
    status: 'disclosed',
  },
  {
    id: 'google',
    company: 'Google LLC',
    // Cloud Vision only: OCR, labels and object boxes for receipt and product
    // scans (`services/ocrService.ts`, `controllers/scanController.ts`). The
    // consumer Gemini API host left in S2 and Vertex AI on 12 Oct 2026.
    hostnames: ['vision.googleapis.com'],
    status: 'disclosed',
  },
] as const;

/** The companies the policy must name, and nothing else. */
export function disclosedProviders(): AiProvider[] {
  return AI_PROVIDERS.filter((p) => p.status === 'disclosed');
}
