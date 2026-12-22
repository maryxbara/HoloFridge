/**
 * Messaging a demo persona was the last path that could put a user's typed words
 * in front of OpenAI without asking. It is not a Holo feature, so it was never
 * behind the AI routers, their consent gate, or their cost ceilings.
 *
 * Refusing it with a 403 would strand a sender mid-thread, so the refusal is the
 * reply: the persona answers with a fixed line explaining where to turn AI on.
 * The sender's own message is saved either way — declining AI does not lose mail.
 *
 * Messaging a real person never touched a model and must stay untouched.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../../src/services/chatService', () => ({
  chatService: { getResponseForUser: jest.fn() },
  getMockUserResponse: jest.fn(() => 'Deterministic persona line'),
}));

jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(),
}));

jest.mock('../../src/utils/paidCallGuard', () => ({
  canMakePaidCall: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../../src/utils/aiUsageContext', () => ({
  withAiUsageAttribution: (_attribution: any, fn: any) => fn(),
}));

import { messageController } from '../../src/controllers/messageController';
import { supabase } from '../../src/config/supabase';
import { chatService, getMockUserResponse } from '../../src/services/chatService';
import { hasAiConsent } from '../../src/utils/aiConsent';
import { canMakePaidCall } from '../../src/utils/paidCallGuard';

const mockFrom = supabase.from as jest.Mock;
const mockGetResponse = chatService.getResponseForUser as jest.Mock;
const mockMockResponse = getMockUserResponse as jest.Mock;
const mockHasAiConsent = hasAiConsent as jest.Mock;
const mockCanMakePaidCall = canMakePaidCall as jest.Mock;

const SAVED_MESSAGE = { id: 'msg-1', content: 'hey there' };

/** Rows written to `user_messages`, in order, so the reply can be inspected. */
let inserted: any[] = [];

/**
 * `user_settings.language` as the sender has it stored. `null` stands for a row
 * that exists but holds no choice yet, which is the common case.
 */
let settingsLanguage: string | null = null;

/**
 * `user_messages` is used three ways on this path: insert-and-return for the
 * sender's message, a select for the thread history, and a bare insert for the
 * persona's reply. One thenable builder covers all three.
 */
function userMessagesBuilder() {
  const b: any = {};
  let mode: 'insert' | 'history' | null = null;

  b.insert = (row: any) => {
    mode = 'insert';
    inserted.push(row);
    return b;
  };
  b.select = () => {
    if (mode !== 'insert') mode = 'history';
    return b;
  };
  b.or = () => b;
  b.order = () => b;
  b.limit = () => b;
  b.single = () => Promise.resolve({ data: SAVED_MESSAGE, error: null });
  b.then = (resolve: any, reject: any) =>
    Promise.resolve(
      mode === 'history'
        ? { data: [{ sender_id: 'user-1', content: 'hey there', created_at: '2026-01-01' }], error: null }
        : { data: null, error: null },
    ).then(resolve, reject);

  return b;
}

function withRecipient(recipient: any) {
  mockFrom.mockImplementation((table: string) => {
    if (table === 'users') {
      const b: any = {};
      b.select = () => b;
      b.eq = () => b;
      b.single = () => Promise.resolve({ data: recipient, error: null });
      return b;
    }
    if (table === 'user_messages') return userMessagesBuilder();
    if (table === 'user_settings') {
      // What `resolveLanguage` reads to pick the language of the refusal.
      const b: any = {};
      b.select = () => b;
      b.eq = () => b;
      b.maybeSingle = () => Promise.resolve({ data: { language: settingsLanguage }, error: null });
      return b;
    }
    throw new Error(`Unexpected table: ${table}`);
  });
}

const EXAMPLE_USER = {
  id: 'persona-1',
  is_example_user: true,
  personality: 'caring',
  username: 'maria',
  full_name: 'Maria Rodriguez',
};

const REAL_USER = {
  id: 'friend-1',
  is_example_user: false,
  personality: null,
  username: 'sam',
  full_name: 'Sam Doe',
};

function send(recipientId: string) {
  const req: any = {
    body: { recipientId, content: 'hey there' },
    user: { id: 'user-1' },
    // `resolveLanguage` consults both after the DB, so they have to exist.
    query: {},
    headers: {},
  };
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return messageController.sendMessage(req, res).then(() => res);
}

beforeEach(() => {
  jest.clearAllMocks();
  inserted = [];
  settingsLanguage = null;
  mockCanMakePaidCall.mockResolvedValue(true);
  mockMockResponse.mockReturnValue('Deterministic persona line');
  mockGetResponse.mockResolvedValue('A warm reply from the persona');
});

describe('messaging a demo persona without AI consent', () => {
  beforeEach(() => {
    withRecipient(EXAMPLE_USER);
    mockHasAiConsent.mockResolvedValue(false);
  });

  it('sends nothing to OpenAI', async () => {
    await send('persona-1');

    expect(mockGetResponse).not.toHaveBeenCalled();
  });

  it('answers with the fallback line instead of silence', async () => {
    const res = await send('persona-1');

    expect(res.statusCode).toBe(200);
    expect(res.body.data.autoResponse).toContain('Turn on AI features');
    // The persona's reply is stored like any other message, so the thread reads
    // normally when the sender opens it again.
    expect(inserted.at(-1)).toMatchObject({ sender_id: 'persona-1', recipient_id: 'user-1' });
  });

  it('writes the refusal in the language the sender chose', async () => {
    settingsLanguage = 'de';

    const res = await send('persona-1');

    expect(res.body.data.autoResponse).toContain('Aktiviere KI-Funktionen');
    expect(res.body.data.autoResponse).not.toContain('Turn on AI features');
    // Persisted in that language too — the row is the message, not a key the
    // client could re-render later.
    expect(inserted.at(-1).content).toContain('Aktiviere KI-Funktionen');
  });

  it('falls back to English for a language it carries no line for', async () => {
    settingsLanguage = 'xx';

    const res = await send('persona-1');

    expect(res.body.data.autoResponse).toContain('Turn on AI features');
  });

  it('falls back to English when the sender has chosen no language yet', async () => {
    settingsLanguage = null;

    const res = await send('persona-1');

    expect(res.body.data.autoResponse).toContain('Turn on AI features');
  });

  it('still delivers the sender their own message', async () => {
    const res = await send('persona-1');

    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toMatchObject({ id: 'msg-1' });
    expect(inserted[0]).toMatchObject({ sender_id: 'user-1', content: 'hey there' });
  });
});

describe('messaging a demo persona with AI consent', () => {
  beforeEach(() => {
    withRecipient(EXAMPLE_USER);
    mockHasAiConsent.mockResolvedValue(true);
  });

  it('replies from the model, as it did before the gate', async () => {
    const res = await send('persona-1');

    expect(mockGetResponse).toHaveBeenCalledWith(
      'hey there',
      'caring',
      expect.stringContaining('Maria Rodriguez'),
      expect.any(Array),
    );
    expect(res.body.data.autoResponse).toBe('A warm reply from the persona');
  });

  it('sends no account identifier with the prompt', async () => {
    await send('persona-1');

    const [, , contextPrompt] = mockGetResponse.mock.calls[0];
    expect(contextPrompt).not.toContain('user-1');
  });

  it('falls back to a deterministic line when the paid-call guard refuses', async () => {
    // The guard this path never had. A refusal must not become an uncapped call,
    // and must not become silence either.
    mockCanMakePaidCall.mockResolvedValue(false);

    const res = await send('persona-1');

    expect(mockGetResponse).not.toHaveBeenCalled();
    expect(res.body.data.autoResponse).toBe('Deterministic persona line');
  });
});

describe('fail-closed behaviour', () => {
  beforeEach(() => withRecipient(EXAMPLE_USER));

  it('reaches no model when the consent lookup itself breaks', async () => {
    mockHasAiConsent.mockRejectedValue(new Error('user_settings unreachable'));

    const res = await send('persona-1');

    expect(mockGetResponse).not.toHaveBeenCalled();
    // The sender's message survives; only the auto-response is dropped.
    expect(res.body.success).toBe(true);
    expect(res.body.data.autoResponse).toBeUndefined();
  });
});

describe('messaging a real person', () => {
  beforeEach(() => withRecipient(REAL_USER));

  it('is unchanged when the sender declined AI', async () => {
    mockHasAiConsent.mockResolvedValue(false);

    const res = await send('friend-1');

    expect(res.body).toEqual({ success: true, data: { message: SAVED_MESSAGE } });
    expect(mockGetResponse).not.toHaveBeenCalled();
  });

  it('is unchanged when the sender allowed AI, and never consults consent', async () => {
    mockHasAiConsent.mockResolvedValue(true);

    const res = await send('friend-1');

    expect(res.body).toEqual({ success: true, data: { message: SAVED_MESSAGE } });
    expect(mockGetResponse).not.toHaveBeenCalled();
    expect(mockHasAiConsent).not.toHaveBeenCalled();
  });
});
