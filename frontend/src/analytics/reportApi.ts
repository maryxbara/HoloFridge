/**
 * Premium's report words (12 Oct). Free and Standard never get here: the plan
 * is checked before anything else, so their report makes no request and no
 * model call. Premium sends the report's own numbers, the answers and the
 * language — no product names, notes or people — and gets a headline and a
 * tip back, or null for anything else (fallback, error, timeout), in which case
 * the fixed sentences stand and the user sees no difference.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { PlanId } from '@/features/subscription/plans';
import type { ReportAnswers } from './useAnalyticsPrefs';

export const AI_REPORT_TIMEOUT_MS = 15_000;

export interface AiReportText {
  headline: string;
  tip: string;
}

export async function fetchAiReport(input: {
  plan: PlanId;
  answers: ReportAnswers;
  numbers: Record<string, number>;
  range: { from: string; to: string };
  language: string;
}): Promise<AiReportText | null> {
  if (input.plan !== 'premium') return null;
  try {
    const res = await apiClient.post<{ headline?: string; tip?: string; fallback?: boolean }>(
      '/api/analytics/report',
      {
        period: input.answers.period,
        goals: input.answers.goals,
        compare: input.answers.compare,
        language: input.language.slice(0, 2).toLowerCase(),
        range: input.range,
        numbers: input.numbers,
      },
      useAuthStore.getState().session?.access_token,
      AI_REPORT_TIMEOUT_MS,
    );
    const data = res.success ? res.data : null;
    if (!data || data.fallback || !data.headline || !data.tip) return null;
    return { headline: data.headline, tip: data.tip };
  } catch {
    return null;
  }
}
