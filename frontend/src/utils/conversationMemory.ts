/**
 * Session memory for the scoped Holo chats (recipe and shopping panels).
 *
 * The panels keep their transcript in local state and resend its tail with each
 * request, so a follow-up like "why isn't olive oil on the list?" can be
 * answered. Nothing is persisted: close the panel and the memory is gone.
 *
 * The budgets mirror the backend clamp in `holoScopedContext.ts`. Trimming here
 * as well keeps the request small; the backend still clamps what it receives
 * because a client cannot be trusted to.
 */

export const CONVERSATION_TURNS_MAX = 6;
export const CONVERSATION_TURN_CHARS = 300;

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface TranscriptMessage {
  role: string;
  content?: string;
  pending?: boolean;
}

/**
 * The most recent turns of a panel transcript. Pending and empty messages are
 * dropped: a placeholder bubble awaiting a reply is not something to remember.
 */
export function buildConversationContext(messages: TranscriptMessage[]): ConversationTurn[] {
  return messages
    .filter((message) => !message.pending && !!message.content?.trim())
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => ({
      role: message.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: message.content!.trim().slice(0, CONVERSATION_TURN_CHARS),
    }))
    .slice(-CONVERSATION_TURNS_MAX);
}
