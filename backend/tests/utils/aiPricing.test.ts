/**
 * The price list.
 *
 * These numbers decide whether the monthly AI cap fires at the right
 * moment, so the thing worth testing is not the arithmetic but the lookup: the
 * old estimator matched model ids by "first key that is a substring", and since
 * 'gpt-4o' is a substring of 'gpt-4o-mini' and came first in the object, every
 * mini call — the model most of this app runs on — was billed at the flagship
 * rate. Sixteen times the real input price, on the cheapest and most frequent
 * call in the product.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

import {
  estimateCostEur,
  estimateImageCostEur,
  estimateTranscriptionCostEur,
  estimateTtsCostEur,
  approximateTokens,
} from '../../src/utils/aiCostEstimator';

describe('model lookup', () => {
  it('bills gpt-4o-mini at the mini rate, not the 4o rate', () => {
    const mini = estimateCostEur('gpt-4o-mini', 1_000_000, 0);
    const full = estimateCostEur('gpt-4o', 1_000_000, 0);

    expect(mini).toBeLessThan(full);
    // $0.15 vs $2.50 per 1M input tokens.
    expect(full / mini).toBeCloseTo(2.5 / 0.15, 1);
  });

  it('sees through the dated snapshot suffixes the API returns', () => {
    expect(estimateCostEur('gpt-4o-mini-2024-07-18', 1_000_000, 0)).toBeCloseTo(
      estimateCostEur('gpt-4o-mini', 1_000_000, 0),
      10,
    );
    expect(estimateCostEur('gemini-1.5-flash-latest', 1_000_000, 0)).toBeCloseTo(
      estimateCostEur('gemini-1.5-flash', 1_000_000, 0),
      10,
    );
    expect(estimateCostEur('llama-3.1-8b-instant', 1_000_000, 0)).toBeCloseTo(
      estimateCostEur('llama-3.1-8b', 1_000_000, 0),
      10,
    );
  });

  it('keeps the 8b and 70b llamas apart', () => {
    const small = estimateCostEur('llama-3.1-8b-instant', 1_000_000, 0);
    const large = estimateCostEur('llama-3.3-70b-versatile', 1_000_000, 0);
    expect(large).toBeGreaterThan(small * 10);
  });

  it('charges output tokens more than input, as every vendor does', () => {
    expect(estimateCostEur('gpt-4o', 0, 1_000_000)).toBeGreaterThan(
      estimateCostEur('gpt-4o', 1_000_000, 0),
    );
  });

  it('guesses high for a model it has never heard of', () => {
    // An unknown id is far likelier to be a new flagship than a new budget
    // model, and a cap that guesses low is a cap that does not hold.
    const unknown = estimateCostEur('some-future-model-v9', 1_000_000, 0);
    expect(unknown).toBeGreaterThanOrEqual(estimateCostEur('gpt-4o-mini', 1_000_000, 0));
  });

  it('costs nothing when a call reports no tokens', () => {
    expect(estimateCostEur('gpt-4o', 0, 0)).toBe(0);
  });
});

describe('prompt cache', () => {
  it('bills cached input at the cached rate: a tenth on Luna, half on gpt-4o-mini', () => {
    // 2,000 prompt tokens, all cached: Luna $0.01 vs $0.10, mini $0.075 vs $0.15 per 1M.
    expect(estimateCostEur('gpt-6-luna', 2000, 0, 2000)).toBeCloseTo((2000 / 1e6) * 0.01 * 0.92, 10);
    expect(estimateCostEur('gpt-4o-mini', 2000, 0, 2000)).toBeCloseTo((2000 / 1e6) * 0.075 * 0.92, 10);
  });

  it('bills the uncached part of a cacheable Luna prompt at the cache-write rate, never below input', () => {
    // 3,000 in, 1,000 cached: 2,000 at $0.125 (write) + 1,000 at $0.01.
    const expected = ((2000 * 0.125 + 1000 * 0.01) / 1e6) * 0.92;
    expect(estimateCostEur('gpt-6-luna', 3000, 0, 1000)).toBeCloseTo(expected, 10);
  });

  it('charges a prompt too short to cache at the plain input rate', () => {
    expect(estimateCostEur('gpt-6-luna', 800, 0)).toBeCloseTo((800 / 1e6) * 0.1 * 0.92, 10);
  });

  it('never bills more cached tokens than were sent, and ignores the cache for models without a cached rate', () => {
    expect(estimateCostEur('gpt-4o-mini', 1000, 0, 5000)).toBeCloseTo(estimateCostEur('gpt-4o-mini', 1000, 0, 1000), 12);
    expect(estimateCostEur('llama-3.1-8b', 1000, 0, 1000)).toBeCloseTo(estimateCostEur('llama-3.1-8b', 1000, 0), 12);
  });
});

describe('transcription models', () => {
  it('prices gpt-4o-mini-transcribe at half of whisper-1 per minute', () => {
    expect(estimateTranscriptionCostEur('gpt-4o-mini-transcribe', 60) * 2).toBeCloseTo(estimateTranscriptionCostEur('whisper-1', 60), 10);
  });
});

describe('non-token pricing', () => {
  it('charges images per picture and doubles for hd', () => {
    const standard = estimateImageCostEur('dall-e-3', 1);
    expect(estimateImageCostEur('dall-e-3', 1, 'hd')).toBeCloseTo(standard * 2, 10);
    expect(estimateImageCostEur('dall-e-3', 3)).toBeCloseTo(standard * 3, 10);
  });

  it('makes one image cost far more than a typical chat turn', () => {
    // Worth stating: an image is the single most expensive thing the app does,
    // and it used to be entirely unbilled.
    const chatTurn = estimateCostEur('gpt-4o-mini', 2000, 800);
    expect(estimateImageCostEur('dall-e-3', 1, 'hd')).toBeGreaterThan(chatTurn * 50);
  });

  it('charges transcription by the minute', () => {
    const oneMinute = estimateTranscriptionCostEur('whisper-1', 60);
    expect(estimateTranscriptionCostEur('whisper-1', 120)).toBeCloseTo(oneMinute * 2, 10);
    expect(estimateTranscriptionCostEur('whisper-1', 0)).toBe(0);
  });

  it('charges speech by the character', () => {
    const short = estimateTtsCostEur('tts-1', 100);
    expect(estimateTtsCostEur('tts-1', 200)).toBeCloseTo(short * 2, 10);
    expect(estimateTtsCostEur('tts-1-hd', 100)).toBeGreaterThan(short);
  });
});

describe('approximateTokens', () => {
  it('is only used when the vendor did not tell us, and is in the right ballpark', () => {
    expect(approximateTokens('')).toBe(0);
    // ~4 characters per token.
    expect(approximateTokens('a'.repeat(400))).toBe(100);
  });
});
