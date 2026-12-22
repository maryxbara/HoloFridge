/**
 * The sign-up context goes out once, for a new account only, with the region
 * as the device reports it or not at all.
 */

const mockPost = jest.fn(() => Promise.resolve({ success: true }));
jest.mock('../api', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...(args as [])) } }));

let mockLocales: Array<{ regionCode?: string | null }> = [{ regionCode: 'UA' }];
jest.mock('expo-localization', () => ({ getLocales: () => mockLocales }));

const NOW = Date.parse('2026-10-26T12:00:00.000Z');
const NEW_USER = { id: 'u-new', created_at: '2026-10-26T11:58:00.000Z' };

function load() {
  let mod!: typeof import('../signupContext');
  jest.isolateModules(() => { mod = require('../signupContext'); });
  return mod;
}

beforeEach(() => {
  mockPost.mockClear();
  mockLocales = [{ regionCode: 'UA' }];
});

it('a new account: sends the platform and the upper-case region, once', () => {
  const { sendSignupContext } = load();
  mockLocales = [{ regionCode: 'ua' }];

  sendSignupContext(NEW_USER, 'token', NOW);
  sendSignupContext(NEW_USER, 'token', NOW);

  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith('/api/users/signup-context', { platform: 'ios', country: 'UA' }, 'token');
});

it('an account older than a day: nothing is sent', () => {
  const { sendSignupContext } = load();

  sendSignupContext({ id: 'u-old', created_at: '2026-01-01T00:00:00.000Z' }, 'token', NOW);

  expect(mockPost).not.toHaveBeenCalled();
});

it('no region, or one that is not two letters: the platform alone', () => {
  const { sendSignupContext } = load();
  mockLocales = [{ regionCode: null }];
  sendSignupContext(NEW_USER, 'token', NOW);
  mockLocales = [{ regionCode: '419' }];
  sendSignupContext({ ...NEW_USER, id: 'u-new-2' }, 'token', NOW);

  expect(mockPost).toHaveBeenNthCalledWith(1, '/api/users/signup-context', { platform: 'ios' }, 'token');
  expect(mockPost).toHaveBeenNthCalledWith(2, '/api/users/signup-context', { platform: 'ios' }, 'token');
});

it('no session token or no creation time: nothing is sent', () => {
  const { sendSignupContext } = load();

  sendSignupContext(NEW_USER, undefined, NOW);
  sendSignupContext({ id: 'u-x' }, 'token', NOW);

  expect(mockPost).not.toHaveBeenCalled();
});
