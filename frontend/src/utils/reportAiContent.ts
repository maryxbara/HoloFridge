/**
 * Report AI-generated content to the backend.
 *
 * Used by Holo chat / Holo voice / recipe-gen screens to satisfy Apple's 2024
 * AI-content reporting requirement and the EU AI Act transparency rules.
 *
 * Presents a native Alert with category options, then POSTs to /api/ai-reports.
 * Works for both signed-in and guest users.
 */

import { Platform } from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import Constants from 'expo-constants';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import i18n from '@/i18n';

export type ReportCategory = 'inappropriate' | 'inaccurate' | 'unsafe' | 'spam' | 'other';

export interface ReportAiPayload {
  feature: string;            // 'holo', 'voice', 'chat', 'recipe_gen', etc.
  messageId?: string;
  contentExcerpt?: string;    // First ~2KB of the AI message text
  conversationContext?: unknown;
}

const CATEGORIES: ReportCategory[] = ['inappropriate', 'inaccurate', 'unsafe', 'spam', 'other'];

async function submit(payload: ReportAiPayload, category: ReportCategory): Promise<void> {
  const token = useAuthStore.getState().session?.access_token;
  await apiClient.post(
    '/api/ai-reports',
    {
      ...payload,
      category,
      clientMetadata: {
        platform: Platform.OS,
        appVersion: (Constants as any).expoConfig?.version ?? null,
        locale: (Constants as any).expoConfig?.locale ?? null,
      },
    },
    token,
  );
}

/**
 * Prompt the user for a report category and submit. Resolves once submission
 * has been attempted (errors are surfaced via Alert and swallowed otherwise).
 */
export function presentReportAiDialog(payload: ReportAiPayload): void {
  const options = CATEGORIES.map((key) => ({
    text: i18n.t(`holo.report.categories.${key}`),
    onPress: async () => {
      try {
        await submit(payload, key);
        holoAlert(i18n.t('holo.report.successTitle'), i18n.t('holo.report.successMessage'));
      } catch (err: any) {
        holoAlert(
          i18n.t('holo.report.failedTitle'),
          err?.message ?? i18n.t('holo.report.failedMessage'),
        );
      }
    },
  }));

  holoAlert(
    i18n.t('holo.report.title'),
    i18n.t('holo.report.question'),
    [
      ...options,
      { text: i18n.t('common.cancel'), style: 'cancel' },
    ],
    { cancelable: true },
  );
}
