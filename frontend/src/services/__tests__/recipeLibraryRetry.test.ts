/**
 * Opening a library recipe the app does not hold yet (a streak reward): a busy
 * server's empty answer is asked again before the page says "Recipe not found".
 */

const mockGet = jest.fn();
jest.mock('../api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a) } }));

import { getRecipeLibraryByIdWithRetry } from '../recipeLibraryApi';

const ID = '5f0e828c-205c-49c4-a7c6-98cb61d30936';
const recipe = { id: ID, title: 'Chocolate Protein Chia Pudding' };
const ok = { success: true, data: recipe };
const fail = { success: false, error: 'Too many requests' };

beforeEach(() => {
  mockGet.mockReset();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

const settle = async <T>(p: Promise<T>): Promise<T> => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
    jest.runOnlyPendingTimers();
  }
  return p;
};

describe('getRecipeLibraryByIdWithRetry', () => {
  it('returns the first answer that carries the recipe', async () => {
    mockGet.mockResolvedValueOnce(ok);
    await expect(settle(getRecipeLibraryByIdWithRetry(ID, 'tok', 'uk'))).resolves.toEqual(recipe);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0][0]).toBe(`/api/recipes/library/${ID}?lang=uk`);
  });

  it('asks again after an empty answer and a network error', async () => {
    mockGet.mockResolvedValueOnce(fail).mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(ok);
    await expect(settle(getRecipeLibraryByIdWithRetry(ID, undefined, 'en'))).resolves.toEqual(recipe);
    expect(mockGet).toHaveBeenCalledTimes(3);
  });

  it('gives up after three reads', async () => {
    mockGet.mockResolvedValue(fail);
    await expect(settle(getRecipeLibraryByIdWithRetry(ID, undefined, 'en'))).resolves.toBeNull();
    expect(mockGet).toHaveBeenCalledTimes(3);
  });

  it('always makes the first read, and stops retrying once the screen has the recipe', async () => {
    mockGet.mockResolvedValue(fail);
    await expect(settle(getRecipeLibraryByIdWithRetry(ID, undefined, 'en', { stop: () => true }))).resolves.toBeNull();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('waits longer before each retry', async () => {
    mockGet.mockResolvedValue(fail);
    const p = getRecipeLibraryByIdWithRetry(ID, undefined, 'en', { delayMs: 1000 });
    await Promise.resolve();
    await Promise.resolve();
    expect(mockGet).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(999);
    expect(mockGet).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(mockGet).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1999);
    expect(mockGet).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(mockGet).toHaveBeenCalledTimes(3);
    await expect(p).resolves.toBeNull();
  });
});
