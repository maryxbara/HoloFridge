import { scrubSentryEvent, scrubString, shouldDropBody } from '../../src/observability/scrub';

const PATH = 'meal-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.jpg';
const SIGNED = 'https://x.supabase.co/storage/v1/object/sign/meal-photos/a/b.jpg?token=eyJhbGciOi';

describe('Sentry scrubbing (B4.7)', () => {
  it('drops request bodies on the nutrition, health, consent and adapt routes only', () => {
    for (const url of ['/api/meals', '/api/meals/photo/analyze', '/api/nutrition/goal', '/api/health/connection', '/api/consent/ai', '/api/recipes/borscht/adapt', 'https://api.holo.app/api/meals?date=1']) {
      expect(shouldDropBody(url)).toBe(true);
    }
    for (const url of ['/api/recipes/borscht', '/api/inventory', '/api/mealsx', '/health']) {
      expect(shouldDropBody(url)).toBe(false);
    }
  });

  it('strips photo paths, signed URLs and image bytes from strings', () => {
    const s = `path=${PATH} url=${SIGNED} img=data:image/jpeg;base64,/9j/4AAQSkZJRg==`;
    const out = scrubString(s);
    expect(out).not.toContain('meal-photos/aaaa');
    expect(out).not.toContain('token=eyJ');
    expect(out).not.toContain('/9j/');
    expect(out).not.toContain('storage/v1/object/sign');
  });

  it('scrubs the whole event and never leaks photo_path', () => {
    const event = {
      message: `failed for ${PATH}`,
      request: { url: '/api/meals/photo/confirm', data: { preview_id: 'p', items: [{ grams: 100 }] }, query_string: 'token=abc' },
      extra: { photo_path: PATH, signedUrl: SIGNED, task: 'meal_photo', model: 'gpt-4o-mini', latencyMs: 812, tokensIn: 1200, tokensOut: 90, outcome: 'ok', nested: { imageUrl: SIGNED, kcal: 500 } },
      breadcrumbs: [{ message: `GET ${SIGNED}`, data: { photo_path: PATH, grams: 80 } }],
      exception: { values: [{ type: 'Error', value: `cannot read ${PATH}` }] },
      tags: { route: '/api/meals' },
    };
    const out = scrubSentryEvent(event);
    const json = JSON.stringify(out);
    expect(json).not.toContain(PATH);
    expect(json).not.toContain('token=eyJ');
    expect(json).not.toContain('token=abc');
    expect(out.request.data).toBeUndefined();
    expect(out.extra.photo_path).toBe('[redacted]');
    expect(out.extra.nested.kcal).toBe('[redacted]');
    expect(out.extra).toMatchObject({ task: 'meal_photo', model: 'gpt-4o-mini', latencyMs: 812, tokensIn: 1200, tokensOut: 90, outcome: 'ok' });
    expect(out.breadcrumbs[0].data.grams).toBe('[redacted]');
    expect(out.tags.route).toBe('/api/meals');
  });

  it('S19: redacts topic-chat activity aggregates but keeps the topic', () => {
    const out = scrubSentryEvent({
      request: { url: '/api/holo-chat/respond', data: { message: 'how many steps', topic: 'activity', activity: { steps_rounded: 6500, active_kcal_rounded: 350 } } },
      extra: { steps_rounded: 6500, active_kcal_rounded: 350 },
    });
    expect(out.request.data.topic).toBe('activity');
    expect(out.request.data.activity).toBe('[redacted]');
    expect(out.extra.steps_rounded).toBe('[redacted]');
    expect(out.extra.active_kcal_rounded).toBe('[redacted]');
    expect(JSON.stringify(out)).not.toContain('6500');
  });

  it('keeps bodies on other routes but still redacts sensitive keys inside them', () => {
    const out = scrubSentryEvent({ request: { url: '/api/inventory/deduct', data: { ingredients: ['egg'], image: 'data:image/png;base64,AAAA' } } });
    expect(out.request.data.ingredients).toEqual(['egg']);
    expect(out.request.data.image).toBe('[redacted]');
  });
});
