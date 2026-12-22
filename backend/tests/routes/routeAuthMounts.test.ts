import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The app has no guest mode. Routes that spend AI budget or touch another
 * user's data must reject callers without an account. Two stay open because
 * the app calls them before sign-in: config (feature flags at startup) and
 * feedback (the login screen).
 */
const server = readFileSync(join(__dirname, '../../src/server.ts'), 'utf8');

function middlewareFor(path: string): string | undefined {
  const escaped = path.replace(/[/-]/g, (c) => `\\${c}`);
  const match = server.match(new RegExp(`app\\.use\\('${escaped}',\\s*(\\w+),`));
  return match?.[1];
}

describe('route auth mounts', () => {
  it.each([
    '/api/chat',
    '/api/voice',
    '/api/social',
    '/api/ai-reports',
    '/api/ai/holo',
    '/api/recipes',
    '/api/scan',
    '/api/shopping-list',
    '/api/holo-chat',
    '/api/catalog',
    '/api/products',
    '/api/ingredients',
  ])('%s requires sign-in', (path) => {
    expect(middlewareFor(path)).toBe('authMiddleware');
  });

  it.each(['/api/config', '/api/feedback'])('%s accepts signed-out callers', (path) => {
    expect(middlewareFor(path)).toBe('optionalAuthMiddleware');
  });

  it('no other route group is mounted with optional auth', () => {
    const optional = [...server.matchAll(/app\.use\('([^']+)',\s*optionalAuthMiddleware,/g)].map((m) => m[1]);
    expect(optional.sort()).toEqual(['/api/config', '/api/feedback']);
  });
});
