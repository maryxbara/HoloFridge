/**
 * Feedback Service
 *
 * Sends in-app user feedback (post-action rating prompts + the monthly UX
 * questionnaire) to the backend, which forwards it to the Holo Fridge Gmail.
 */

import { Platform } from 'react-native';
import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import { APP_VERSION } from '@/config/constants';
import i18n from '@/i18n';

export type FeedbackType =
  | 'scan'
  | 'pricing'
  | 'holo_help'
  | 'recipe'
  | 'monthly_survey';

export interface FeedbackAnswer {
  question: string;
  rating?: number | null;
  text?: string | null;
}

export interface SubmitFeedbackInput {
  type: FeedbackType;
  /** Localized prompt/question shown to the user. */
  prompt?: string;
  /** Star rating 1-5 for single-question prompts. */
  rating?: number | null;
  /** Optional free-text comment. */
  comment?: string | null;
  /** Structured answers for the monthly questionnaire. */
  answers?: FeedbackAnswer[];
}

/**
 * Submit feedback to the backend. Resolves to `true` when the server accepts
 * the payload (even if email delivery is deferred). Never throws.
 */
export async function submitFeedback(input: SubmitFeedbackInput): Promise<boolean> {
  try {
    const { session, user } = useAuthStore.getState();
    const token = session?.access_token;

    const body = {
      type: input.type,
      prompt: input.prompt,
      rating: input.rating ?? null,
      comment: input.comment ?? null,
      answers: input.answers ?? undefined,
      language: i18n.language,
      meta: {
        appVersion: APP_VERSION,
        platform: Platform.OS,
        userId: user?.id ?? null,
      },
    };

    const res = await apiClient.post('/api/feedback', body, token, 15000);
    return !!res.success;
  } catch {
    return false;
  }
}
