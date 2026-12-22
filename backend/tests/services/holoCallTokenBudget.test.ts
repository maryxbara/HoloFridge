/**
 * Every Holo model call reads at most 1,500 tokens and writes at most 1,500.
 *
 * The output side is enforced once, in `callResponsesAPI`. The input side is
 * each prompt builder's job: these are the worst cases each one can be handed —
 * the longest recipe, list, memory and message the clamps upstream allow — and
 * each must still arrive at the model within `promptTokenBudget` of its system prompt.
 */

jest.mock('../../src/config/env', () => ({ env: { OPENAI_API_KEY: 'test-key' } }));
jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../src/utils/aiBilling', () => ({ installAiBilling: (client: unknown) => client }));
jest.mock('../../src/ai/providers/openai', () => ({ installPrimaryModelRouting: (client: unknown) => client }));
jest.mock('openai', () => ({ __esModule: true, default: jest.fn().mockImplementation(() => ({})) }));
jest.mock('../../src/utils/llmUsageLog', () => ({ logLlmUsage: jest.fn() }));
jest.mock('../../src/ai/aiCall', () => ({ aiCall: jest.fn() }));
jest.mock('../../src/services/holoChatContextService', () => ({ buildContextSnapshot: jest.fn() }));

import { aiCall } from '../../src/ai/aiCall';
import { logger } from '../../src/utils/logger';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { respondToRecipeChat } from '../../src/services/holoRecipeChatService';
import { respondToShoppingChat } from '../../src/services/holoShoppingChatService';
import { repairOnce, repairScopedOnce } from '../../src/services/holoRepairService';
import {
  estimateTokens,
  HOLO_CALL_TOKEN_LIMITS,
  MAIN_CHAT_TURN_LIMITS,
  ESTIMATE_MAX_ERROR,
  measuredPrompts,
  promptTokenBudget,
  type SanitizedTurn,
} from '../../src/services/holoScopedContext';

const mockAiCall = aiCall as jest.Mock;
const mockSnapshot = buildContextSnapshot as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockAiCall.mockResolvedValue({ text: '{"title":"Ok"}', model: 'gpt-4o-mini', tokensIn: 1, tokensOut: 1, latencyMs: 1 });
});

/** What the model was handed on the last call, as the builders measure it. */
function lastInput(): number {
  const req = mockAiCall.mock.calls[mockAiCall.mock.calls.length - 1][1];
  return estimateTokens(req.system) + estimateTokens(req.user);
}

/** The budget the last call was fitted to. */
function lastBudget(): number {
  return promptTokenBudget(mockAiCall.mock.calls[mockAiCall.mock.calls.length - 1][1].system);
}

/** The main chat's full memory: 24 turns of 800 characters, in Ukrainian. */
const LONG_MEMORY: SanitizedTurn[] = Array.from({ length: MAIN_CHAT_TURN_LIMITS.maxTurns }, (_, i) => ({
  role: i % 2 ? 'assistant' : 'user',
  content: `${i} ${'ж'.repeat(MAIN_CHAT_TURN_LIMITS.maxChars - 3)}`,
}));
const LONG_QUESTION = 'а чим можна замінити '.repeat(150);
const PROFILE = {
  name: 'Mariia', household_size: 2, diet: 'vegetarian', allergies: ['peanuts', 'sesame'],
  likes: ['pasta'], dislikes: ['olives'], units: 'metric',
} as any;

describe('the input budget of a measured system prompt', () => {
  it('stays inside 1,500 even when the payload reads 1.2× under its real count', () => {
    expect(measuredPrompts().size).toBeGreaterThan(0);
    for (const [prompt, tokens] of measuredPrompts()) {
      const payload = promptTokenBudget(prompt) - tokens;
      // 15: what the request adds around the two messages.
      expect(tokens + payload * ESTIMATE_MAX_ERROR + 15).toBeLessThanOrEqual(HOLO_CALL_TOKEN_LIMITS.input);
    }
  });
});

describe('the output ceiling', () => {
  it('holds every call to 1,500 output tokens whatever the caller asks for', async () => {
    await callResponsesAPI({ systemPrompt: 's', userContent: 'u', maxOutputTokens: 2600, userId: 'u1', chatType: 'main', intent: 'TEST' });
    await callResponsesAPI({ systemPrompt: 's', userContent: 'u', maxOutputTokens: 300, userId: 'u1', chatType: 'main', intent: 'TEST' });

    expect(mockAiCall.mock.calls[0][1].maxOutputTokens).toBe(HOLO_CALL_TOKEN_LIMITS.output);
    expect(mockAiCall.mock.calls[1][1].maxOutputTokens).toBe(300);
  });

  it('logs a prompt that arrives over the input ceiling', async () => {
    await callResponsesAPI({ systemPrompt: 'x'.repeat(7000), userContent: 'u', maxOutputTokens: 300, userId: 'u1', chatType: 'main', intent: 'TEST' });

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'holo_prompt_over_limit', intent: 'TEST' }),
      'holo_prompt_over_limit'
    );
  });
});

describe('the input budget, worst cases', () => {
  it('fits the recipe panel with the longest recipe, memory and question', async () => {
    await respondToRecipeChat({
      userId: 'u1',
      userMessage: LONG_QUESTION,
      language: 'uk',
      languageName: 'Ukrainian',
      recipe: {
        title: 'Т'.repeat(120),
        ingredients: Array.from({ length: 40 }, (_, i) => `${i} ${'і'.repeat(117)}`),
        steps: Array.from({ length: 30 }, (_, i) => `${i} ${'к'.repeat(397)}`),
      },
      conversationTurns: LONG_MEMORY,
      userProfile: PROFILE,
    });

    expect(lastInput()).toBeLessThanOrEqual(lastBudget());
  });

  it('fits the shopping panel with the longest list, fridge, proposal, memory and question', async () => {
    const itemsIndex = Object.fromEntries(
      Array.from({ length: 200 }, (_, i) => [`k${i}`, { name: `${i} ${'м'.repeat(60)}`, quantity: 2, unit: 'pieces' }])
    );
    mockSnapshot.mockResolvedValue({ inventory: { itemsIndex } });

    await respondToShoppingChat({
      userId: 'u1',
      userMessage: LONG_QUESTION,
      language: 'uk',
      languageName: 'Ukrainian',
      shoppingList: Array.from({ length: 60 }, (_, i) => ({ name: `${i} ${'с'.repeat(117)}`, quantity: 3, unit: 'kg', category: 'Овочі' })),
      lastProposal: Array.from({ length: 40 }, (_, i) => ({ name: `${i} ${'п'.repeat(60)}`, action: 'add' })),
      conversationTurns: LONG_MEMORY,
      shoppingListId: null,
      userProfile: PROFILE,
    });

    expect(lastInput()).toBeLessThanOrEqual(lastBudget());
  });

  it('keeps the newest turn when the shopping panel has to drop memory', async () => {
    mockSnapshot.mockResolvedValue({ inventory: { itemsIndex: {} } });

    await respondToShoppingChat({
      userId: 'u1',
      userMessage: 'and the other one?',
      language: 'en',
      languageName: 'English',
      shoppingList: [],
      conversationTurns: LONG_MEMORY,
      shoppingListId: null,
    });

    const user = mockAiCall.mock.calls[0][1].user as string;
    expect(user).toContain(`assistant: ${LONG_MEMORY[LONG_MEMORY.length - 1].content}`);
    expect(user).not.toContain(`user: ${LONG_MEMORY[0].content}`);
  });

  it('fits a repair of an answer that ran to the output ceiling', async () => {
    const broken = `{"mode":"recipe_suggest","message_short":"${'Ш'.repeat(4500)}`;

    await repairOnce({ invalid_output: broken, language: 'uk', maxOutputTokens: 1100, userId: 'u1', intent: 'REPAIR' });
    expect(lastInput()).toBeLessThanOrEqual(lastBudget());

    await repairScopedOnce({ scope: 'shopping', invalid_output: broken, userQuestion: LONG_QUESTION, language: 'uk', maxOutputTokens: 900, userId: 'u1', intent: 'REPAIR' });
    expect(lastInput()).toBeLessThanOrEqual(lastBudget());
  });

  it('sends a repair that fits whole, untouched', async () => {
    await repairOnce({ invalid_output: '{"mode":"recipe"}', language: 'en', maxOutputTokens: 1100, userId: 'u1', intent: 'REPAIR' });

    expect(JSON.parse(mockAiCall.mock.calls[0][1].user).invalid_output).toBe('{"mode":"recipe"}');
  });
});
