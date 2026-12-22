/**
 * No Supabase request waits forever. A request with no answer is aborted after
 * 15 s (uploads 60 s) and reaches the caller as an ordinary `{ error }`, which
 * ends its spinner the way any failed read does.
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { fetchWithTimeout, SUPABASE_TIMEOUT_MS, SUPABASE_UPLOAD_TIMEOUT_MS, supabase } from '@/services/supabase';

/** A fetch that never answers, but honours its abort signal like the real one. */
const hang = jest.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
}));

const realFetch = global.fetch;

beforeEach(() => {
  jest.useFakeTimers();
  hang.mockClear();
  global.fetch = hang as unknown as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
});

it('a read with no answer fails at 15 s', async () => {
  const outcome = jest.fn();
  fetchWithTimeout('https://x.supabase.co/rest/v1/user_events?select=*').then(() => outcome('ok'), (e) => outcome(e.name));
  await jest.advanceTimersByTimeAsync(SUPABASE_TIMEOUT_MS - 1);
  expect(outcome).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(outcome).toHaveBeenCalledWith('AbortError');
});

it('an upload gets 60 s', async () => {
  const outcome = jest.fn();
  fetchWithTimeout('https://x.supabase.co/storage/v1/object/avatars/u/1.jpg', { method: 'POST' }).catch(() => outcome('failed'));
  await jest.advanceTimersByTimeAsync(SUPABASE_TIMEOUT_MS);
  expect(outcome).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(SUPABASE_UPLOAD_TIMEOUT_MS - SUPABASE_TIMEOUT_MS);
  expect(outcome).toHaveBeenCalledWith('failed');
});

it('reading a photo is a read, not an upload', async () => {
  const outcome = jest.fn();
  fetchWithTimeout('https://x.supabase.co/storage/v1/object/public/recipe-images/r.jpg').catch(() => outcome('failed'));
  await jest.advanceTimersByTimeAsync(SUPABASE_TIMEOUT_MS);
  expect(outcome).toHaveBeenCalledWith('failed');
});

it('a signal the caller passed still aborts the request', async () => {
  const outcome = jest.fn();
  const caller = new AbortController();
  fetchWithTimeout('https://x.supabase.co/rest/v1/x', { signal: caller.signal }).catch((e) => outcome(e.name));
  caller.abort();
  await jest.advanceTimersByTimeAsync(0);
  expect(outcome).toHaveBeenCalledWith('AbortError');
});

it('the client uses it: a hung table read resolves with { error } at 15 s', async () => {
  const outcome = jest.fn();
  void Promise.resolve(supabase.from('daily_user_rollups').select('date')).then(outcome);
  await jest.advanceTimersByTimeAsync(SUPABASE_TIMEOUT_MS);
  expect(hang).toHaveBeenCalled();
  expect(outcome).toHaveBeenCalledWith(expect.objectContaining({ data: null, error: expect.objectContaining({ message: expect.stringContaining('AbortError') }) }));
});
