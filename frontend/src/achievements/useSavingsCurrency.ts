import { useTranslation } from 'react-i18next';
import { currencyFor } from '@/utils/currencyFor';
import { useUserStore } from '@/store/useUserStore';

/** The currency the Savings badges read in — the one Analytics resolves (Profile's choice, else the app language's). */
export function useSavingsCurrency(): string {
  const { i18n } = useTranslation();
  const settingsCode = useUserStore((s) => s.settings?.currency?.code);
  const language = useUserStore((s) => s.settings?.language) || i18n?.language;
  const country = useUserStore((s) => s.settings?.country);
  return currencyFor(settingsCode, language, country);
}

/** The one currency the whole app shows money in: Profile's choice, else the country's, else the language's. */
export const useUserCurrency = useSavingsCurrency;
