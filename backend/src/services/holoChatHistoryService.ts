/**
 * Holo chat transcript persistence, for the main chat and the scoped panels.
 *
 * Both turns of every successful exchange are stored, on every plan: the
 * deterministic free answers are part of the conversation too, and dropping
 * them would leave gaps in a restored transcript.
 *
 * Assistant turns store the whole response envelope, not just its text, so a
 * restored conversation re-renders its cards instead of degrading to prose.
 *
 * Nothing here is allowed to fail a chat request. A missing transcript is a
 * lost convenience; a 500 on a working answer is a broken feature. Every
 * function swallows its errors after logging them, and the writes go through the
 * unwrapped client so they cannot spend the shared circuit breaker's failure
 * budget — tripping it would fail the reads the answer itself needs.
 *
 * A conversation carries the scope it belongs to. The recipe and shopping
 * panels are bound to one recipe or one list, and their history lists are read
 * per subject, so a conversation has to record which subject it was about. A
 * topic chat is the same shape: scope 'topic', the topic key as its subject.
 */

import { supabaseBestEffort as supabase } from '../config/supabase.js';
import { isChatTopic } from '../config/multilingualPersonality.js';
import { logger } from '../utils/logger.js';

/** How much of the transcript the chat screen restores. */
export const HISTORY_PAGE_SIZE = 50;

/**
 * Set when the transcript tables are not there — a deployment running ahead of
 * its migration. Retrying every turn would log the same error forever, so the
 * feature switches itself off until the process restarts.
 *
 * Deliberately not applied to other errors: those are transient.
 */
let schemaMissing = false;

function isMissingSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  // PGRST205: table not found in PostgREST's schema cache. 42P01: undefined_table.
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  return /schema cache|does not exist/i.test(error.message ?? '');
}

/** `userId` is null for work that spans every user, such as the retention sweep. */
function noteError(
  userId: string | null,
  error: { code?: string; message?: string },
  what: string
): void {
  if (isMissingSchema(error)) {
    if (!schemaMissing) {
      schemaMissing = true;
      logger.warn(
        { error: error.message },
        'Holo chat history tables are missing — transcript disabled until the migration is applied'
      );
    }
    return;
  }
  logger.warn({ userId: userId ?? undefined, error: error.message }, what);
}

/** Test seam: lets a suite start from a clean slate. */
export function __resetHistoryState(): void {
  schemaMissing = false;
}

export interface HoloChatHistoryMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  /** User turns: { message }. Assistant turns: the response envelope. */
  content: Record<string, unknown>;
  createdAt: string;
}

/**
 * Which chat a conversation belongs to.
 *
 * The scoped panels are bound to one recipe or one list, and a topic chat to
 * one topic, so `scope` alone is not enough to list them — see
 * `HoloChatScopeFilter`.
 */
export type HoloChatScope = 'main' | 'recipe' | 'shopping' | 'topic';

const SCOPES: readonly HoloChatScope[] = ['main', 'recipe', 'shopping', 'topic'];

export function isHoloChatScope(value: unknown): value is HoloChatScope {
  return typeof value === 'string' && (SCOPES as readonly string[]).includes(value);
}

export interface HoloChatScopeFilter {
  scope: HoloChatScope;
  /** The recipe, shopping list or topic the chat is about. Always null for `main`. */
  scopeId: string | null;
}

export interface HoloChatConversationSummary {
  id: string;
  /** Derived from the opening user message; null for rows written before titles existed. */
  title: string | null;
  createdAt: string;
  lastMessageAt: string;
  /** The topic a topic chat was about; null for every other conversation. */
  topic: string | null;
}

/** How many conversations the history screen lists. */
export const CONVERSATION_PAGE_SIZE = 100;

/**
 * How much of the opening message becomes the conversation's name.
 *
 * Long enough to tell two recipe requests apart, short enough for two lines on
 * a phone. Naming is derived rather than generated: a second model call per
 * conversation buys a nicer label than the user's own words, which is not worth
 * the latency or the spend.
 */
const TITLE_MAX_LENGTH = 40;

export function deriveConversationTitle(userMessage: string): string {
  const collapsed = userMessage.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= TITLE_MAX_LENGTH) return collapsed;
  // Cut on a word boundary when there is one close to the limit, so the label
  // does not end mid-word.
  const clipped = collapsed.slice(0, TITLE_MAX_LENGTH);
  const lastSpace = clipped.lastIndexOf(' ');
  return (lastSpace > TITLE_MAX_LENGTH * 0.6 ? clipped.slice(0, lastSpace) : clipped).trimEnd();
}

/**
 * Normalise a caller's scope into what the table stores.
 *
 * Only scoped chats have a subject, so a `scope_id` sent alongside `main` is
 * dropped rather than trusted: it would split the main history into buckets no
 * screen ever asks for. A topic outside the known set is no topic chat at all
 * and is stored as the main chat it otherwise is.
 */
export function normalizeScope(
  scope?: HoloChatScope | null,
  scopeId?: string | null
): HoloChatScopeFilter {
  const resolved: HoloChatScope = isHoloChatScope(scope) ? scope : 'main';
  if (resolved === 'main') return { scope: 'main', scopeId: null };
  const subject = scopeId?.trim() || null;
  if (resolved === 'topic' && !isChatTopic(subject)) return { scope: 'main', scopeId: null };
  return { scope: resolved, scopeId: subject };
}

/**
 * Confirm a conversation belongs to this user before reading or writing it.
 *
 * The service-role client bypasses RLS, so ownership that the database would
 * otherwise enforce has to be checked here — an id from the client is not
 * proof of anything.
 *
 * `filter` additionally requires the conversation to be the one the caller
 * thinks it is. Continuing a chat is the only place this matters: a recipe
 * panel handed a stale id must not append to the main chat, or to a different
 * recipe's transcript.
 */
async function ownsConversation(
  userId: string,
  conversationId: string,
  filter?: HoloChatScopeFilter
): Promise<boolean> {
  const { data, error } = await supabase
    .from('holo_chat_conversations')
    .select('id, scope, scope_id')
    .eq('id', conversationId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    noteError(userId, error, 'Could not verify Holo chat conversation ownership');
    return false;
  }
  if (!data) return false;
  if (!filter) return true;

  // Rows written before the scope column existed read back as main-chat rows,
  // which is what they are.
  const scope = isHoloChatScope((data as any).scope) ? (data as any).scope : 'main';
  const scopeId = ((data as any).scope_id as string | null) ?? null;
  return scope === filter.scope && scopeId === filter.scopeId;
}

/**
 * Start a conversation for a chat that does not have one yet.
 *
 * The chat screens now open empty and every fresh chat becomes its own record,
 * so this no longer reuses the most recent row: that would silently append a
 * new conversation to an old one.
 */
async function createConversation(
  userId: string,
  title: string,
  filter: HoloChatScopeFilter
): Promise<string | null> {
  const { data: created, error: insertError } = await supabase
    .from('holo_chat_conversations')
    .insert({ user_id: userId, title, scope: filter.scope, scope_id: filter.scopeId })
    .select('id')
    .single();

  if (insertError) {
    noteError(userId, insertError, 'Could not create Holo chat conversation');
    return null;
  }
  return created?.id ?? null;
}

/**
 * Store a user message and the answer it produced, in that order.
 *
 * `conversationId` continues an existing chat; without one — or with one that
 * is not the caller's, or belongs to a different subject — the turn opens a new
 * conversation named after this message. Returns the conversation the turn was
 * written to so the caller can hand it to the client, or null when nothing was
 * persisted.
 */
export async function persistChatTurn(params: {
  userId: string;
  userMessage: string;
  response: Record<string, unknown>;
  conversationId?: string | null;
  scope?: HoloChatScope | null;
  scopeId?: string | null;
}): Promise<string | null> {
  const { userId, userMessage, response } = params;
  const message = userMessage.trim();
  if (!userId || !message || schemaMissing) return null;

  try {
    const filter = normalizeScope(params.scope, params.scopeId);
    const requested = params.conversationId?.trim();
    const conversationId =
      requested && (await ownsConversation(userId, requested, filter))
        ? requested
        : await createConversation(userId, deriveConversationTitle(message), filter);
    if (!conversationId) return null;

    const now = new Date();
    const { error: insertError } = await supabase.from('holo_chat_messages').insert([
      {
        user_id: userId,
        conversation_id: conversationId,
        role: 'user',
        content: { message },
        created_at: now.toISOString(),
      },
      {
        user_id: userId,
        conversation_id: conversationId,
        role: 'assistant',
        content: response,
        // A millisecond apart so the pair always reads back in the order it
        // happened, whatever the insert order ends up being.
        created_at: new Date(now.getTime() + 1).toISOString(),
      },
    ]);

    if (insertError) {
      noteError(userId, insertError, 'Could not persist Holo chat turn');
      return null;
    }

    const { error: touchError } = await supabase
      .from('holo_chat_conversations')
      .update({ last_message_at: new Date().toISOString() })
      .eq('id', conversationId)
      .eq('user_id', userId);

    if (touchError) {
      noteError(userId, touchError, 'Could not bump Holo chat conversation');
    }

    return conversationId;
  } catch (error: any) {
    logger.warn({ userId, error: error?.message }, 'Unexpected error persisting Holo chat turn');
    return null;
  }
}

/** How many prior turns the router and the generator get to see. */
export const CONTEXT_TURNS = 12;

/** How many cards of one answer, and how many entries of one card, the memory names. */
const MEMORY_CARDS_MAX = 3;
const MEMORY_CARD_ENTRIES_MAX = 12;

function stringList(value: unknown, max: number): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, max)
    : [];
}

/**
 * One line per card, so the model remembers WHAT it showed and not just the
 * sentence above it.
 *
 * Without this, "but I made it with oats and protein" after a recipe card, or
 * "my portion was 63 g" after a photo-meal card, arrive with no idea which dish
 * or which items were on the table. The summary names the things a follow-up
 * refers back to — title and ingredients, items and grams, days and dishes —
 * and nothing else. Nutrition numbers are repeated only where the app computed
 * them (the photo card), labelled as such, so the model repeats rather than
 * invents.
 */
export function summarizeCardsForMemory(cards: unknown): string {
  if (!Array.isArray(cards)) return '';
  const parts: string[] = [];
  for (const raw of cards.slice(0, MEMORY_CARDS_MAX)) {
    if (!raw || typeof raw !== 'object') continue;
    const card = raw as Record<string, any>;
    switch (card.type) {
      case 'recipe': {
        const ingredients = [
          ...stringList(card.ingredients_have, MEMORY_CARD_ENTRIES_MAX),
          ...stringList(card.ingredients_need_to_buy, MEMORY_CARD_ENTRIES_MAX),
          ...stringList(card.ingredients_need, MEMORY_CARD_ENTRIES_MAX),
        ].slice(0, MEMORY_CARD_ENTRIES_MAX);
        const title = typeof card.title === 'string' ? card.title : 'recipe';
        parts.push(`[recipe card: ${title}${ingredients.length ? ` — ingredients: ${ingredients.join(', ')}` : ''}]`);
        break;
      }
      case 'photo_meal': {
        const items = (Array.isArray(card.items) ? card.items : [])
          .slice(0, MEMORY_CARD_ENTRIES_MAX)
          .filter((item: any) => item && typeof item.name === 'string')
          .map((item: any) => {
            const grams = typeof item.grams === 'number' ? ` ~${item.grams} g` : '';
            const kcal = item.db_source === 'unmatched' ? ' (unmatched)' : typeof item.kcal === 'number' ? ` ${item.kcal} kcal` : '';
            return `${item.name}${grams}${kcal}`;
          });
        const total = typeof card.totals?.kcal === 'number' ? `; total ${card.totals.kcal} kcal, computed by the app` : '';
        parts.push(`[photo meal card: ${items.length ? items.join(', ') : 'no items'}${total}]`);
        break;
      }
      case 'week_plan': {
        const meals = (Array.isArray(card.meals) ? card.meals : [])
          .filter((meal: any) => meal && typeof meal.title === 'string')
          .map((meal: any) => `${meal.day} ${meal.slot}: ${meal.title}`);
        parts.push(`[week plan card: ${meals.join('; ')}]`);
        break;
      }
      case 'shopping_list': {
        const names: string[] = [];
        for (const group of Array.isArray(card.groups) ? card.groups : []) {
          for (const item of Array.isArray(group?.items) ? group.items : []) {
            if (typeof item?.name === 'string') names.push(item.name);
            if (names.length >= MEMORY_CARD_ENTRIES_MAX) break;
          }
          if (names.length >= MEMORY_CARD_ENTRIES_MAX) break;
        }
        parts.push(`[shopping list card: ${typeof card.title === 'string' ? card.title : 'list'}${names.length ? ` — ${names.join(', ')}` : ''}]`);
        break;
      }
      case 'storage':
        if (typeof card.product === 'string') parts.push(`[storage card: ${card.product}]`);
        break;
      case 'howto':
      case 'inventory_help':
        if (typeof card.title === 'string') parts.push(`[${card.type === 'howto' ? 'how-to' : 'help'} card: ${card.title}]`);
        break;
      default:
        break;
    }
  }
  return parts.join(' ');
}

/**
 * The tail of the conversation as plain text, for the model's context block.
 *
 * The main chat is otherwise stateless, which makes follow-ups unanswerable: "and
 * if I don't want to cook, just advice?" reads as a fresh recipe request with no
 * idea a recipe was just proposed.
 *
 * Assistant turns contribute their sentence — `message_short`, or `message` for
 * the photo and scoped answers that store the full text — followed by a one-line
 * summary of each card they showed. The caller clamps the result to its budget.
 */
export async function getRecentTurns(
  userId: string,
  maxTurns: number = CONTEXT_TURNS,
  conversationId?: string | null
): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
  // A fresh chat has no conversation yet and must not inherit context from the
  // last one: the whole point of opening empty is starting from nothing.
  if (!conversationId) return [];

  const { messages } = await getRecentMessages(
    userId,
    Math.max(2, Math.min(maxTurns * 2, HISTORY_PAGE_SIZE)),
    conversationId
  );

  const turns: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const message of messages) {
    const content = turnText(message.role, message.content);
    if (!content) continue;
    turns.push({ role: message.role, content });
  }

  return turns.slice(-maxTurns);
}

/** One stored message as the line the model reads: the user's words, or Holo's sentence plus its cards. */
function turnText(role: 'user' | 'assistant', content: Record<string, unknown>): string {
  if (role === 'user') {
    return typeof content.message === 'string' ? content.message.trim() : '';
  }
  const text = content.message_short ?? content.message;
  const sentence = typeof text === 'string' ? text.trim() : '';
  const cards = summarizeCardsForMemory(content.cards);
  return [sentence, cards].filter(Boolean).join(' ');
}

/** How far back a chat remembers its earlier conversations: the whole retention window. */
export const MEMORY_WINDOW_DAYS = 14;
/** Earlier conversations of the same chat that are recalled, newest first. */
export const EARLIER_CONVERSATIONS = 3;
/** Turns kept from each earlier conversation — its last exchanges. */
export const EARLIER_TURNS_PER_CONVERSATION = 4;
/** Characters kept of an earlier turn; a recap, not a transcript. */
const EARLIER_TURN_MAX_CHARS = 280;

function daysAgoLabel(lastMessageAt: string, now: Date): string {
  const then = new Date(lastMessageAt).getTime();
  if (!Number.isFinite(then)) return 'earlier chat';
  const days = Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
  if (days === 0) return 'earlier chat, today';
  if (days === 1) return 'earlier chat, yesterday';
  return `earlier chat, ${days} days ago`;
}

/**
 * The tail of the user's other recent conversations in the same chat — the
 * same topic, the same recipe or list, or the main chat — within the memory
 * window, oldest first, each opened by a bracketed note saying when it was.
 *
 * This is what lets a chat opened fresh pick up where the last one on that
 * topic left off: "the pancakes from yesterday" means something because
 * yesterday's chat is in front of the model. A recap only — the last few
 * exchanges of each, clipped — so the current thread keeps most of the budget.
 */
export async function getEarlierTurns(
  userId: string,
  options: {
    scope?: HoloChatScope | null;
    scopeId?: string | null;
    /** The conversation being continued, which is read in full elsewhere. */
    excludeConversationId?: string | null;
    maxConversations?: number;
    turnsPerConversation?: number;
    now?: Date;
  } = {}
): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
  if (!userId || schemaMissing) return [];
  const filter = normalizeScope(options.scope, options.scopeId);
  const now = options.now ?? new Date();
  const maxConversations = Math.max(0, Math.min(options.maxConversations ?? EARLIER_CONVERSATIONS, 10));
  const turnsPer = Math.max(1, Math.min(options.turnsPerConversation ?? EARLIER_TURNS_PER_CONVERSATION, 10));
  if (maxConversations === 0) return [];
  const cutoff = new Date(now.getTime() - MEMORY_WINDOW_DAYS * 86_400_000).toISOString();

  try {
    let query = supabase
      .from('holo_chat_conversations')
      .select('id, last_message_at')
      .eq('user_id', userId)
      .eq('scope', filter.scope)
      .gte('last_message_at', cutoff);
    query = filter.scopeId ? query.eq('scope_id', filter.scopeId) : query.is('scope_id', null);
    if (options.excludeConversationId) query = query.neq('id', options.excludeConversationId);
    const { data: conversations, error: conversationError } = await query
      .order('last_message_at', { ascending: false })
      .limit(maxConversations);
    if (conversationError) {
      noteError(userId, conversationError, 'Could not read earlier Holo chat conversations');
      return [];
    }
    const ordered = ((conversations ?? []) as Array<{ id: string; last_message_at: string }>).reverse();
    if (ordered.length === 0) return [];

    const { data: rows, error: messagesError } = await supabase
      .from('holo_chat_messages')
      .select('conversation_id, role, content, created_at')
      .eq('user_id', userId)
      .in('conversation_id', ordered.map((c) => String(c.id)))
      .order('created_at', { ascending: false })
      .limit(Math.min(HISTORY_PAGE_SIZE, ordered.length * turnsPer * 3));
    if (messagesError) {
      noteError(userId, messagesError, 'Could not read earlier Holo chat messages');
      return [];
    }

    const byConversation = new Map<string, Array<{ role: 'user' | 'assistant'; content: string }>>();
    for (const row of (rows ?? []) as any[]) {
      const id = String(row.conversation_id);
      const bucket = byConversation.get(id) ?? [];
      if (bucket.length >= turnsPer) continue;
      const role = row.role === 'assistant' ? ('assistant' as const) : ('user' as const);
      const text = turnText(role, row.content && typeof row.content === 'object' ? row.content : {});
      if (!text) continue;
      bucket.push({ role, content: text.length > EARLIER_TURN_MAX_CHARS ? `${text.slice(0, EARLIER_TURN_MAX_CHARS - 1).trimEnd()}…` : text });
      byConversation.set(id, bucket);
    }

    const turns: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    for (const conversation of ordered) {
      const tail = (byConversation.get(String(conversation.id)) ?? []).reverse();
      if (tail.length === 0) continue;
      const label = daysAgoLabel(String(conversation.last_message_at), now);
      tail.forEach((turn, index) => {
        turns.push(index === 0 ? { role: turn.role, content: `[${label}] ${turn.content}` } : turn);
      });
    }
    return turns;
  } catch (error: any) {
    logger.warn({ userId, error: error?.message }, 'Unexpected error reading earlier Holo chat turns');
    return [];
  }
}

/**
 * Everything a chat remembers, oldest first: a recap of the user's earlier
 * conversations in the same chat over the last two weeks, then the thread
 * being continued. The current thread comes last so a clamp that keeps the
 * tail drops the recap first.
 */
export async function getThreadMemory(
  userId: string,
  options: {
    conversationId?: string | null;
    scope?: HoloChatScope | null;
    scopeId?: string | null;
    maxTurns?: number;
    now?: Date;
  } = {}
): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
  const maxTurns = options.maxTurns ?? CONTEXT_TURNS;
  const [earlier, current] = await Promise.all([
    getEarlierTurns(userId, {
      scope: options.scope,
      scopeId: options.scopeId,
      excludeConversationId: options.conversationId ?? null,
      now: options.now,
    }),
    options.conversationId ? getRecentTurns(userId, maxTurns, options.conversationId) : Promise.resolve([]),
  ]);
  return [...earlier, ...current].slice(-maxTurns);
}

/**
 * The tail of one conversation, oldest first — the order the chat screen
 * renders. Read newest-first so the limit takes the most recent turns, then
 * reversed.
 *
 * Without an explicit id this falls back to the most recently used
 * conversation, which is what the legacy `/history` endpoint still asks for.
 */
export async function getRecentMessages(
  userId: string,
  limit: number = HISTORY_PAGE_SIZE,
  requestedConversationId?: string | null
): Promise<{ conversationId: string | null; messages: HoloChatHistoryMessage[] }> {
  if (!userId || schemaMissing) return { conversationId: null, messages: [] };

  try {
    let conversationId: string | undefined;

    if (requestedConversationId) {
      if (!(await ownsConversation(userId, requestedConversationId))) {
        return { conversationId: null, messages: [] };
      }
      conversationId = requestedConversationId;
    } else {
      // Scoped to the main chat: the fallback exists for the legacy `/history`
      // endpoint, which only ever meant "the main conversation".
      const { data: conversations, error: conversationError } = await supabase
        .from('holo_chat_conversations')
        .select('id')
        .eq('user_id', userId)
        .eq('scope', 'main')
        .order('last_message_at', { ascending: false })
        .limit(1);

      if (conversationError) {
        noteError(userId, conversationError, 'Could not read Holo chat conversation for history');
        return { conversationId: null, messages: [] };
      }
      conversationId = conversations?.[0]?.id as string | undefined;
    }

    if (!conversationId) return { conversationId: null, messages: [] };

    const { data: rows, error: messagesError } = await supabase
      .from('holo_chat_messages')
      .select('id, conversation_id, role, content, created_at')
      .eq('user_id', userId)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(limit, HISTORY_PAGE_SIZE)));

    if (messagesError) {
      noteError(userId, messagesError, 'Could not read Holo chat history');
      return { conversationId, messages: [] };
    }

    const messages: HoloChatHistoryMessage[] = (rows ?? [])
      .map((row: any) => ({
        id: String(row.id),
        conversationId: String(row.conversation_id),
        role: row.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content:
          row.content && typeof row.content === 'object'
            ? (row.content as Record<string, unknown>)
            : {},
        createdAt: String(row.created_at),
      }))
      .reverse();

    return { conversationId, messages };
  } catch (error: any) {
    logger.warn({ userId, error: error?.message }, 'Unexpected error reading Holo chat history');
    return { conversationId: null, messages: [] };
  }
}

/** How far back a follow-up looks for the meal it changes, in messages. */
export const MEAL_CARD_LOOKBACK = 12;

/**
 * The newest photo-meal card Holo showed in this conversation — photographed
 * or typed — as it was stored, rows and all; null when there is none. This is
 * what "without avocado" or "half of each" changes (photo/adjust.ts), so the
 * change starts from the card's own grams and database rows, not from the
 * summary line the model read.
 */
export async function getLastMealCard(
  userId: string,
  conversationId: string | null | undefined
): Promise<Record<string, any> | null> {
  if (!userId || !conversationId) return null;
  const { messages } = await getRecentMessages(userId, MEAL_CARD_LOOKBACK, conversationId);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== 'assistant' || !Array.isArray(message.content.cards)) continue;
    const card = (message.content.cards as unknown[]).find(
      (c: any) => c && c.type === 'photo_meal' && Array.isArray(c.items) && c.items.length > 0
    );
    if (card) return card as Record<string, any>;
  }
  return null;
}

/**
 * The user's conversations for one history list, newest first.
 *
 * Scoped by subject: the recipe panel's list shows chats about the recipe that
 * is open, not about every recipe. Ordered by `last_message_at`, which the
 * (user_id, scope, scope_id, last_message_at DESC) index covers. Messages are
 * not joined in — the list only needs a name and a date, and the transcript is
 * fetched when a row is actually opened.
 *
 * A scoped list without a subject would be every recipe chat at once, which no
 * screen asks for, so it returns nothing rather than guessing.
 *
 * `includeTopics` is for the main chat's history, which groups the topic chats
 * under their topics next to the general conversations. Main rows never carry
 * a subject, so reading both scopes needs no `scope_id` filter.
 */
export async function listConversations(
  userId: string,
  options: {
    scope?: HoloChatScope | null;
    scopeId?: string | null;
    includeTopics?: boolean;
    limit?: number;
  } = {}
): Promise<HoloChatConversationSummary[]> {
  if (!userId || schemaMissing) return [];

  const requestedScope = isHoloChatScope(options.scope) ? options.scope : 'main';
  const filter = normalizeScope(options.scope, options.scopeId);
  // A topic list asked for with an unknown topic normalizes to main; answering
  // with the main history would put the wrong chats on the topic screen.
  if (requestedScope !== filter.scope) return [];
  if (filter.scope !== 'main' && !filter.scopeId) return [];
  const withTopics = filter.scope === 'main' && options.includeTopics === true;
  const limit = options.limit ?? CONVERSATION_PAGE_SIZE;

  try {
    let query = supabase
      .from('holo_chat_conversations')
      .select('id, title, created_at, last_message_at, scope, scope_id')
      .eq('user_id', userId);

    if (withTopics) {
      query = query.in('scope', ['main', 'topic']);
    } else {
      query = query.eq('scope', filter.scope);
      query = filter.scopeId ? query.eq('scope_id', filter.scopeId) : query.is('scope_id', null);
    }

    const { data, error } = await query
      .order('last_message_at', { ascending: false })
      .limit(Math.max(1, Math.min(limit, CONVERSATION_PAGE_SIZE)));

    if (error) {
      noteError(userId, error, 'Could not list Holo chat conversations');
      return [];
    }

    return (data ?? []).map((row: any) => ({
      id: String(row.id),
      title: typeof row.title === 'string' && row.title.trim() ? row.title : null,
      createdAt: String(row.created_at),
      lastMessageAt: String(row.last_message_at),
      topic: row.scope === 'topic' && isChatTopic(row.scope_id) ? row.scope_id : null,
    }));
  } catch (error: any) {
    logger.warn({ userId, error: error?.message }, 'Unexpected error listing Holo chat conversations');
    return [];
  }
}

/**
 * Outcome of a delete, so the caller can tell "it is gone" from "it broke".
 *
 * A conversation that is not there — already deleted, or never the caller's —
 * is reported as `not_found` rather than an error: the row the user pointed at
 * does not exist, which is not a failure of the delete itself.
 */
export type DeleteConversationResult = 'deleted' | 'not_found' | 'failed';

/**
 * Erase one conversation and its messages.
 *
 * Messages go before the conversation even though the foreign key cascades, so
 * a database where that cascade was never applied does not leave orphans.
 */
export async function deleteConversation(
  userId: string,
  conversationId: string
): Promise<DeleteConversationResult> {
  if (!userId || !conversationId) return 'failed';
  // Nothing is stored without the tables, which is the state the caller asked
  // for. Reporting a failure here would put an error dialog in front of a user
  // whose history is already empty.
  if (schemaMissing) return 'deleted';

  try {
    if (!(await ownsConversation(userId, conversationId))) return 'not_found';

    const { error: messagesError } = await supabase
      .from('holo_chat_messages')
      .delete()
      .eq('user_id', userId)
      .eq('conversation_id', conversationId);

    if (messagesError) {
      noteError(userId, messagesError, 'Could not delete Holo chat conversation messages');
      return isMissingSchema(messagesError) ? 'deleted' : 'failed';
    }

    const { error: conversationError } = await supabase
      .from('holo_chat_conversations')
      .delete()
      .eq('id', conversationId)
      .eq('user_id', userId);

    if (conversationError) {
      noteError(userId, conversationError, 'Could not delete Holo chat conversation');
      return isMissingSchema(conversationError) ? 'deleted' : 'failed';
    }

    return 'deleted';
  } catch (error: any) {
    logger.warn(
      { userId, conversationId, error: error?.message },
      'Unexpected error deleting Holo chat conversation'
    );
    return 'failed';
  }
}

/**
 * How long a conversation survives its last message.
 *
 * Chat history is a convenience for picking a recent thread back up, not an
 * archive: two weeks covers "what did Holo tell me about that recipe" and stops
 * the transcript tables growing without bound.
 */
export const RETENTION_DAYS = 14;

/** Conversations erased per round trip, so one sweep cannot build a huge filter. */
const PURGE_BATCH_SIZE = 200;

/** Ceiling on batches per sweep; the rest is caught by the next run. */
const PURGE_MAX_BATCHES = 50;

/**
 * Erase every conversation whose last message is older than the retention
 * window, for all users.
 *
 * Runs on a schedule rather than on read, so a conversation is gone whether or
 * not its owner opens the app. Age is measured from the last message, not from
 * creation: a thread someone is still using is not old.
 *
 * Batched because a single unfiltered delete over the whole table would hold
 * locks for as long as it takes; failures stop the sweep and leave the rest for
 * the next run, since nothing here is urgent.
 */
export async function purgeExpiredConversations(now: Date = new Date()): Promise<number> {
  if (schemaMissing) return 0;

  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000).toISOString();
  let purged = 0;

  try {
    for (let batch = 0; batch < PURGE_MAX_BATCHES; batch += 1) {
      const { data, error } = await supabase
        .from('holo_chat_conversations')
        .select('id')
        .lt('last_message_at', cutoff)
        .limit(PURGE_BATCH_SIZE);

      if (error) {
        noteError(null, error, 'Could not read expired Holo chat conversations');
        return purged;
      }

      const ids = (data ?? []).map((row: any) => String(row.id));
      if (ids.length === 0) return purged;

      // Messages first: the foreign key cascades, but a database where that
      // cascade was never applied would otherwise be left with orphans.
      const { error: messagesError } = await supabase
        .from('holo_chat_messages')
        .delete()
        .in('conversation_id', ids);

      if (messagesError) {
        noteError(null, messagesError, 'Could not delete expired Holo chat messages');
        return purged;
      }

      const { error: conversationsError } = await supabase
        .from('holo_chat_conversations')
        .delete()
        .in('id', ids);

      if (conversationsError) {
        noteError(null, conversationsError, 'Could not delete expired Holo chat conversations');
        return purged;
      }

      purged += ids.length;
      // A short batch means the table is drained; anything written since is
      // newer than the cutoff.
      if (ids.length < PURGE_BATCH_SIZE) return purged;
    }

    return purged;
  } catch (error: any) {
    logger.warn({ error: error?.message }, 'Unexpected error purging expired Holo chat history');
    return purged;
  }
}

/**
 * Erase the user's whole stored transcript.
 *
 * This is the one read/write pair here that reports failure instead of
 * swallowing it. Clearing is something the user explicitly asked for, and
 * answering "done" while the rows survive is a lie the next restore exposes.
 *
 * Messages are deleted before conversations even though the foreign key
 * cascades, so a database where that cascade was never applied still ends up
 * empty. With no tables at all there is nothing stored, which is the state the
 * caller asked for, so that counts as cleared — including on the first call,
 * which is the one that discovers the tables are missing.
 */
export async function deleteChatHistory(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (schemaMissing) return true;

  try {
    const { error: messagesError } = await supabase
      .from('holo_chat_messages')
      .delete()
      .eq('user_id', userId);

    if (messagesError) {
      noteError(userId, messagesError, 'Could not delete Holo chat messages');
      return isMissingSchema(messagesError);
    }

    const { error: conversationsError } = await supabase
      .from('holo_chat_conversations')
      .delete()
      .eq('user_id', userId);

    if (conversationsError) {
      noteError(userId, conversationsError, 'Could not delete Holo chat conversations');
      return isMissingSchema(conversationsError);
    }

    return true;
  } catch (error: any) {
    logger.warn({ userId, error: error?.message }, 'Unexpected error deleting Holo chat history');
    return false;
  }
}
