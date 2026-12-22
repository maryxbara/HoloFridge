export type PriceInfo = {
  amount: number | null;
  currency: 'UAH' | 'EUR' | 'USD' | null;
  source: 'user_input' | 'receipt_history' | 'external_api' | null;
  region: string | null;
  reason?: string;
};

export const priceProviders = {
  userInput(region?: string): PriceInfo {
    return {
      amount: null,
      currency: region === 'UA' ? 'UAH' : region === 'EU' ? 'EUR' : null,
      source: 'user_input',
      region: region || null,
      reason: 'User to provide price after scan',
    };
  },
};
