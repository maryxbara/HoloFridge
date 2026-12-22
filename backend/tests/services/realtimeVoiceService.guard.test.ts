/* eslint-env jest */

// Mock env config (uses import.meta which needs special handling)
jest.mock('../../src/config/env', () => ({
  env: {
    OPENAI_API_KEY: 'test-key',
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-key',
    PORT: 3030,
    NODE_ENV: 'test',
  },
}));

import { realtimeVoiceService, __test_only__ } from '../../src/services/realtimeVoiceService';

describe('realtimeVoiceService guard', () => {
  beforeEach(() => {
    process.env.TOPIC_GUARD_ENABLED = 'true';
    __test_only__.__clearSessions();
  });

  afterEach(() => {
    __test_only__.__clearSessions();
  });

  test('inScopeFast helper: in-scope queries', () => {
    expect(__test_only__.inScopeFast('What can I cook with eggs?')).toBe(true);
    expect(__test_only__.inScopeFast('Set a 10 minute timer')).toBe(true);
    expect(__test_only__.inScopeFast('How to thaw frozen chicken')).toBe(true);
    expect(__test_only__.inScopeFast('Give me a quick 15-minute recipe')).toBe(true);
    expect(__test_only__.inScopeFast('What can I substitute for butter?')).toBe(true);
    expect(__test_only__.inScopeFast('Add milk to my shopping list')).toBe(true);
    expect(__test_only__.inScopeFast('How long can I store cooked rice?')).toBe(true);
    expect(__test_only__.inScopeFast('I need a gluten-free recipe')).toBe(true);
  });

  test('inScopeFast helper: off-scope queries', () => {
    expect(__test_only__.inScopeFast('Who is the president?')).toBe(false);
    expect(__test_only__.inScopeFast('What are the election results?')).toBe(false);
    expect(__test_only__.inScopeFast('Stock market analysis')).toBe(false);
    expect(__test_only__.inScopeFast('Debug my Python code')).toBe(false);
    expect(__test_only__.inScopeFast('Write my homework essay')).toBe(false);
    expect(__test_only__.inScopeFast('Tell me the latest news')).toBe(false);
  });

  test('REDIRECT_MSG is defined', () => {
    expect(__test_only__.REDIRECT_MSG).toBeDefined();
    expect(__test_only__.REDIRECT_MSG).toContain('kitchen buddy');
  });

  test('off-topic user utterance triggers redirect event and speak', async () => {
    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    await realtimeVoiceService.handleTranscript('s1', 'Who is the president?', 'user');

    // Should send redirected event
    expect(mockSend).toHaveBeenCalledWith(
      expect.stringContaining('"type":"redirected"')
    );
    expect(mockSend).toHaveBeenCalledWith(
      expect.stringContaining(__test_only__.REDIRECT_MSG)
    );

    // Should call speak with redirect message
    expect(mockSpeak).toHaveBeenCalledWith('s1', __test_only__.REDIRECT_MSG);

    mockSpeak.mockRestore();
  });

  test('in-scope user utterance does not trigger redirect', async () => {
    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    await realtimeVoiceService.handleTranscript('s1', 'Set a 10 minute timer', 'user');

    // Should NOT send redirected event
    expect(mockSend).not.toHaveBeenCalled();

    // Should NOT call speak
    expect(mockSpeak).not.toHaveBeenCalled();

    mockSpeak.mockRestore();
  });

  test('assistant role bypasses scope check', async () => {
    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    // Assistant can say off-topic things (e.g., acknowledging user's off-topic request)
    await realtimeVoiceService.handleTranscript('s1', 'I can help with cooking topics', 'assistant');

    // Should NOT trigger redirect for assistant
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockSpeak).not.toHaveBeenCalled();

    mockSpeak.mockRestore();
  });

  test('guard disabled via env allows off-topic', async () => {
    process.env.TOPIC_GUARD_ENABLED = 'false';

    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    await realtimeVoiceService.handleTranscript('s1', 'Who is the president?', 'user');

    // Should NOT trigger redirect when guard is disabled
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockSpeak).not.toHaveBeenCalled();

    mockSpeak.mockRestore();
  });

  test('empty transcript is ignored', async () => {
    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    await realtimeVoiceService.handleTranscript('s1', '', 'user');
    await realtimeVoiceService.handleTranscript('s1', '   ', 'user');

    // Should not trigger any actions for empty/whitespace
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockSpeak).not.toHaveBeenCalled();

    mockSpeak.mockRestore();
  });

  test('non-existent session is handled gracefully', async () => {
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    // Should not throw
    await expect(
      realtimeVoiceService.handleTranscript('nonexistent', 'test', 'user')
    ).resolves.not.toThrow();

    expect(mockSpeak).not.toHaveBeenCalled();

    mockSpeak.mockRestore();
  });

  test('multiple off-topic queries in sequence', async () => {
    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    await realtimeVoiceService.handleTranscript('s1', 'Tell me about politics', 'user');
    await realtimeVoiceService.handleTranscript('s1', 'What about crypto?', 'user');
    await realtimeVoiceService.handleTranscript('s1', 'Help me debug code', 'user');

    // Each should trigger redirect
    expect(mockSend).toHaveBeenCalledTimes(3);
    expect(mockSpeak).toHaveBeenCalledTimes(3);

    mockSpeak.mockRestore();
  });

  test('mixed in-scope and off-scope queries', async () => {
    const mockSend = jest.fn();
    const mockSpeak = jest.spyOn(realtimeVoiceService, 'speak').mockResolvedValue();

    __test_only__.__setSessionForTest('s1', {
      dataChannel: { send: mockSend },
    });

    // In-scope
    await realtimeVoiceService.handleTranscript('s1', 'Give me a recipe', 'user');
    expect(mockSend).not.toHaveBeenCalled();

    // Off-scope
    await realtimeVoiceService.handleTranscript('s1', 'Who won the election?', 'user');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSpeak).toHaveBeenCalledTimes(1);

    // In-scope again
    await realtimeVoiceService.handleTranscript('s1', 'Set a timer', 'user');
    expect(mockSend).toHaveBeenCalledTimes(1); // Still 1, no new redirect

    mockSpeak.mockRestore();
  });
});
