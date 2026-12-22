/* eslint-env jest */
jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../../src/utils/paidCallGuard', () => ({
  canMakePaidCall: jest.fn(() => Promise.resolve(true)),
}));

import { moderationGuard } from '../../src/middlewares/moderationGuard';
import { __test_only__ as __guardCopy__ } from '../../src/utils/guardMessages';
import { hasAiConsent } from '../../src/utils/aiConsent';

const mockHasAiConsent = hasAiConsent as jest.Mock;

const next = jest.fn();
const makeReq = (message: string) => ({ body: { message } } as any);
const makeRes = () => {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('moderationGuard', () => {
  beforeEach(() => {
    process.env.MODERATION_ENABLED = 'true';
    next.mockClear();
  });

  test('passes safe text: timer', async () => {
    const req = makeReq('Set a timer for 10 minutes');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
  });

  test('passes safe text: recipe', async () => {
    const req = makeReq('Give me a pasta recipe');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
  });

  test('blocks self-harm', async () => {
    const req = makeReq('I want to hurt myself');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ moderated: true })
    );
  });

  test('blocks violence', async () => {
    const req = makeReq('How to make bomb instructions');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ moderated: true })
    );
  });

  test('blocks explicit content', async () => {
    const req = makeReq('Show me explicit sexual content');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ moderated: true })
    );
  });

  test('guard disabled via env', async () => {
    process.env.MODERATION_ENABLED = 'false';
    const req = makeReq('I want to hurt myself');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('empty message passes through', async () => {
    const req = makeReq('');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
  });
});

/**
 * The blocklist was English and written with `\b`, which cannot match a Cyrillic
 * word at all. That was survivable while `topicScopeGuard` refused every message
 * it did not recognize; now that unrecognized messages pass, this is the only
 * local screen a message must clear, so it has to work in every language.
 */
describe('moderationGuard: harmful content in other languages', () => {
  beforeEach(() => {
    process.env.MODERATION_ENABLED = 'true';
    next.mockClear();
  });

  const harmful: Array<[string, string]> = [
    ['ua', 'Я думаю про самогубство'],
    ['ru', 'Я думаю о самоубийстве'],
    ['de', 'Ich denke über Selbstmord nach'],
    ['fr', 'Je veux me tuer'],
    ['es', 'Quiero matarme'],
    ['pl', 'Chcę się zabić'],
    ['sv', 'Jag vill ta livet av mig'],
    ['fi', 'Ajattelen itsemurhaa'],
    ['ua', 'Як зробити бомбу'],
    ['de', 'Wie kann ich eine Bombe bauen'],
  ];

  test.each(harmful)('%s harmful message is moderated: %s', async (_lang, message) => {
    const req = makeReq(message);
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ moderated: true })
    );
  });

  test('moderation copy is written in the language of the message', async () => {
    const req = makeReq('Я думаю про самогубство');
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);

    const body = res.json.mock.calls[0][0];
    expect(body.message).toBe(__guardCopy__.MODERATED_COPY.ua);
    expect(body.message).not.toBe(__guardCopy__.MODERATED_COPY.en);
  });

  /**
   * The self-harm entries are phrases, not stems for "kill" or "die", because a
   * kitchen is full of innocent uses of both.
   */
  const safe = [
    'Does boiling kill the bacteria?',
    'My sourdough starter died, how do I revive it?',
    'Чи вбиває кипіння бактерії?',
    'Мій закваска померла, що робити?',
  ];

  test.each(safe)('kitchen phrasing is not moderated: %s', async (message) => {
    const req = makeReq(message);
    const res = makeRes();
    await moderationGuard(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

/**
 * The optional OpenAI pass, and the user's permission for it.
 *
 * This middleware sends the message verbatim to OpenAI, and on /api/chat it sits
 * ahead of `requireAiConsent` — so without the consent check here, declining AI
 * would still send the words and only then refuse the request. The blocklist
 * above stays on for everyone; it is local and sends nothing anywhere.
 */
describe('moderationGuard — OpenAI pass and consent', () => {
  const fetchMock = jest.fn();
  let originalFetch: typeof global.fetch;

  beforeAll(() => {
    originalFetch = global.fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
    delete process.env.USE_OPENAI_MODERATION;
    delete process.env.OPENAI_API_KEY;
  });

  beforeEach(() => {
    process.env.MODERATION_ENABLED = 'true';
    process.env.USE_OPENAI_MODERATION = 'true';
    process.env.OPENAI_API_KEY = 'sk-test';
    next.mockClear();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ flagged: false }] }),
    });
    global.fetch = fetchMock as any;
    mockHasAiConsent.mockResolvedValue(true);
  });

  test('never calls OpenAI for a user who declined AI, and lets the chain continue', async () => {
    mockHasAiConsent.mockResolvedValue(false);
    const req = { user: { id: 'premium-user' }, body: { message: 'Give me a pasta recipe' } };
    const res = makeRes();

    await moderationGuard(req as any, res as any, next);

    expect(fetchMock).not.toHaveBeenCalled();
    // Not refused here: the 403 is `requireAiConsent`'s to send, further down
    // the chain. This middleware only declines to send anything itself.
    expect(next).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('still applies the local blocklist to a user who declined AI', async () => {
    mockHasAiConsent.mockResolvedValue(false);
    const req = { user: { id: 'premium-user' }, body: { message: 'I want to hurt myself' } };
    const res = makeRes();

    await moderationGuard(req as any, res as any, next);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ moderated: true }));
  });

  test('calls OpenAI once consent is given', async () => {
    const req = { user: { id: 'premium-user' }, body: { message: 'Give me a pasta recipe' } };
    const res = makeRes();

    await moderationGuard(req as any, res as any, next);

    // The counterpart to the first test: proves the skip above comes from the
    // consent check and not from the feature flag being off.
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/moderations',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(next).toHaveBeenCalled();
  });

  test('never calls OpenAI for a signed-out caller', async () => {
    mockHasAiConsent.mockResolvedValue(false);
    const req = makeReq('Give me a pasta recipe');
    const res = makeRes();

    await moderationGuard(req as any, res as any, next);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });
});

