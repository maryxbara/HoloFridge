/**
 * Chat Service
 * Frontend service layer for chat API communication with retry logic and error handling
 */

import { Platform } from 'react-native';
import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { supabase } from './supabase';
import { translateProductName, translateProductNamesIn } from '@/utils/productNameTranslation';
import i18n from '@/i18n';
import {
  parseLimitError,
  surfaceLimitError,
  limitRefusalMessage,
  type LimitError,
} from './limitErrorToast';
import { LIMIT_NOTICE_HEADER, surfaceLimitNotices } from './limitNotices';
import { handleAiConsentRefusal, isAiConsentRefusal } from './aiConsentGate';
import type { ChatMessage } from '@/store/useChatStore';
import type { ChatTopic } from '@/holo/topics';
import { composeHoloAnswer, localizeAnswerActions } from '@/holo/answers';

// Import react-native-sse for native platforms
let EventSource: any = null;
if (Platform.OS === 'ios' || Platform.OS === 'android') {
  try {
    EventSource = require('react-native-sse').EventSource;
  } catch (error) {
    console.warn('[Chat] react-native-sse not available, will fallback to non-streaming');
  }
}

/**
 * How a requested meal plan should be built.
 *
 * `generated` has Holo write every meal for this user; `from_base` picks the
 * best matches out of Holo's curated recipe base.
 */
export type PlanBuildMode = 'generated' | 'from_base';

export interface SendMessageRequest {
  message: string;
  personality?: string;
  conversationId?: string;
  /**
   * The answer to the plan-mode question, when this send is a button tap rather
   * than something the user typed. Absent on a plain plan request, which is
   * what makes the server ask.
   */
  planMode?: PlanBuildMode;
  screenContext?: {
    screen: 'recipe' | 'inventory' | 'feed' | 'ocr' | 'holo';
    data?: any;
  };
  /**
   * Exact products the user selected to build a recipe from (hologram flow).
   * When present, the recipe must be built around these and must not swap them
   * for other proteins/products from the fridge.
   */
  focusIngredients?: string[];
  /**
   * Spend the account's one-time welcome allowance on this request (backend
   * utils/welcomeAllowance.ts): the recipe, only with `focusIngredients`, or
   * one of the three welcome chat messages.
   */
  welcome?: 'recipe' | 'chat';
  /**
   * Recipe-scoped chat (recipe detail view): the recipe this chat is locked to.
   * When present, the backend answers with a single dedicated model call using
   * a strict recipe-only system prompt instead of the global Holo pipeline.
   */
  recipeContext?: {
    recipe: Record<string, unknown>;
    /**
     * The recipe this chat belongs to. Not part of the model's context — it is
     * what files the stored conversation under the right recipe, so the recipe's
     * history list can find it again.
     */
    recipeId?: string | null;
    /** Localized reply the assistant must return verbatim for off-topic questions. */
    offTopicMessage?: string;
  };
  /**
   * Shopping-list-scoped chat (Shopping List page "Holo Suggestions" entry
   * point): the current shopping list and budget this chat is locked to. When
   * present, the backend answers with a single dedicated model call using a
   * strict shopping-only system prompt. Fridge inventory is deliberately not
   * sent — the backend reads it from the database for the authenticated user.
   */
  shoppingContext?: {
    shoppingList: Array<Record<string, unknown>>;
    /**
     * Id of the list on screen. Users can own several lists, so this tells the
     * backend which one to read wherever it needs the persisted rows; it
     * re-checks ownership before using it.
     */
    listId?: string | null;
    budget?: number | null;
    currency?: string;
    /** Localized reply the assistant must return verbatim for off-topic questions. */
    offTopicMessage?: string;
    /**
     * Items of the most recent proposal, so "why isn't X on the list?" can be
     * answered. Names and actions only; the backend drops everything else.
     */
    lastProposal?: Array<{ name: string; action?: string }>;
  };
  /**
   * S19 topic chat. Narrows what Holo talks about on the server; the chat keeps
   * its own conversation like the scoped panels do. No activity value is ever
   * part of a request; health data stays on the phone.
   */
  topic?: ChatTopic;
  /**
   * The suggested question the user tapped, `${topic}.${key}` ("shopping.sections").
   * The server answers the data questions straight from the user's rows.
   */
  suggestion?: string;
  /** The shopping list the user has open, so "my list" is the one they see. */
  shoppingListId?: string;
  /**
   * A photo attached from the composer, already uploaded through the meal-photo
   * path (`kcal/photoApi.uploadPhoto`). The server runs it through the same
   * grounded pipeline as the photo screen and answers with a `photo_meal` card;
   * nothing is logged until the user taps the card.
   */
  photo?: { path: string };
  /**
   * Tail of the current scoped-chat session, so follow-up questions about what
   * was just said can be answered. The panel resends its own transcript and the
   * backend clamps it to 6 turns of 300 characters — cheaper than a read, since
   * the panel already has it.
   */
  conversationContext?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

/**
 * A non-2xx reply from the chat endpoint, carrying the fields callers need to
 * tell failure modes apart. A plain Error would collapse "you need Premium"
 * and "the model timed out" into the same generic message, and `withRetry`
 * relies on `status` to avoid retrying 4xx.
 */
export class ChatRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly upgradeRequired: boolean = false,
    /**
     * The spent allowance behind this refusal, when that is what it was. The
     * chat's fallbacks answer as if the question had been understood, which is
     * the wrong thing to say when the request was refused rather than failed.
     */
    public readonly limit: LimitError | null = null,
  ) {
    super(message);
    this.name = 'ChatRequestError';
  }
}

/** The caller's plan does not cover this chat, regardless of what the client thought. */
export function isPremiumRequiredError(error: unknown): boolean {
  return error instanceof ChatRequestError && error.code === 'PREMIUM_REQUIRED';
}

/**
 * What to put in the answer bubble when a turn was refused by an allowance
 * rather than failing. Returns null for a genuine failure, so callers keep their
 * own "something went wrong" copy for those.
 */
export function chatRefusalMessage(error: unknown): string | null {
  return error instanceof ChatRequestError ? limitRefusalMessage(error.limit) : null;
}

export interface HoloAction {
  type: string;
  payload?: Record<string, unknown>;
  refresh?: string[];
}

export interface SendMessageResponse {
  message: ChatMessage;
  assistantMessage: ChatMessage;
  structuredData?: {
    type: 'expiring_items' | 'inventory_list' | 'recipe_suggestions' | 'shopping_list' | 'recipe' | 'storage' | 'howto' | 'inventory_help' | 'week_plan' | 'plan_mode_choice' | 'training_plan' | 'meal_plan';
    data: any;
  };
  action?: HoloAction;
  /**
   * The conversation this turn was stored in. The first message of a fresh chat
   * is what creates it, so this is where its id arrives; holding on to it is
   * what makes the rest of the session one conversation instead of one per
   * message. The main chat keeps it in its store, the scoped panels in their
   * own state.
   */
  conversationId?: string | null;
  /** Welcome chat messages left after this answer, when it spent one. */
  welcomeChatLeft?: number;
}

/**
 * Map HOLO Chat mode to frontend type
 */
function mapModeToType(mode: string): string {
  const modeMap: Record<string, string> = {
    'recipe_suggest': 'recipe_suggestions',
    'shopping_list': 'shopping_list',
    'storage_advice': 'storage',
    'cooking_howto': 'howto',
    'inventory_help': 'inventory_help',
  };
  return modeMap[mode] || mode;
}

/** A scoped-chat answer card as the backend sends it. */
interface ScopedAnswerPayload {
  title?: string;
  intro?: string;
  bullets?: string[];
  steps?: string[];
  note?: string;
}

/**
 * Localize the product names inside a scoped answer card.
 *
 * The model answers in the user's language but echoes the stored product name
 * ("**Tofu**: відмінне джерело білка"), because the product dictionary only
 * exists in the app. `names` are the context names the server says the answer
 * mentions, so this stays a targeted substitution.
 */
function translateScopedAnswer(
  answer: ScopedAnswerPayload | undefined,
  names: string[]
): ScopedAnswerPayload | undefined {
  if (!answer || !names.length) return answer;
  const line = (value?: string) => (value ? translateProductNamesIn(value, names) : value);
  return {
    ...answer,
    title: line(answer.title),
    intro: line(answer.intro),
    note: line(answer.note),
    ...(answer.bullets ? { bullets: answer.bullets.map((b) => translateProductNamesIn(b, names)) } : {}),
    ...(answer.steps ? { steps: answer.steps.map((s) => translateProductNamesIn(s, names)) } : {}),
  };
}

/**
 * Localize the item names of a proposed shopping list. Translating here rather
 * than in the panel keeps the applied name identical to the displayed one.
 */
function translateShoppingProposal(proposal: any): any {
  if (!proposal || !Array.isArray(proposal.items)) return proposal;
  return {
    ...proposal,
    items: proposal.items.map((item: any) => ({
      ...item,
      name: translateProductName(String(item?.name ?? '')),
      ...(item?.replaces ? { replaces: translateProductName(String(item.replaces)) } : {}),
    })),
  };
}

/**
 * Rebuild a stored turn into the message shape the chat screen renders.
 *
 * Assistant rows hold the whole response envelope, so they go through the same
 * parser as a live answer — that is what makes restored cards identical to the
 * ones the user saw before the restart.
 */
/**
 * The scoped-chat cards carried on an assistant turn.
 *
 * Shared by the live path and the restore path so an opened conversation
 * re-renders its recipe or shopping card instead of dropping to plain text —
 * a restored panel has to look like the one the user left.
 */
function scopedAnswerMetadata(holoData: any, groundedNames: string[]): Record<string, unknown> {
  return {
    // Structured recipe-scoped answer (title/intro/bullets/steps/note) —
    // rendered as a premium-style card by the recipe chat panel.
    ...(holoData?.recipeAnswer
      ? { recipeAnswer: translateScopedAnswer(holoData.recipeAnswer, groundedNames) }
      : {}),
    // Same card shape for the shopping-scoped chat answers.
    ...(holoData?.shoppingAnswer
      ? { shoppingAnswer: translateScopedAnswer(holoData.shoppingAnswer, groundedNames) }
      : {}),
    // Structured shopping-list proposal (summary + items) — rendered as a
    // confirmable card by the shopping chat panel ("Apply to my list").
    ...(holoData?.shoppingProposal
      ? { shoppingProposal: translateShoppingProposal(holoData.shoppingProposal) }
      : {}),
  };
}

function restoreHistoryMessage(row: {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: Record<string, any>;
  createdAt: string;
}): ChatMessage {
  if (row.role === 'user') {
    return {
      id: row.id,
      conversation_id: row.conversationId,
      role: 'user',
      content: String(row.content?.message ?? ''),
      created_at: row.createdAt,
    };
  }

  const { content, metadata, groundedNames } = parseHoloChatResponse(
    row.content,
    row.conversationId
  );
  return {
    id: row.id,
    conversation_id: row.conversationId,
    role: 'assistant',
    content,
    metadata: { ...metadata, ...scopedAnswerMetadata(row.content, groundedNames) },
    created_at: row.createdAt,
  };
}

/**
 * Parse HOLO Chat response to ChatMessage format
 */
export function parseHoloChatResponse(
  holoData: any,
  conversationId: string | null | undefined,
  personality?: string
): { content: string; metadata: any; action?: HoloAction; groundedNames: string[] } {
  // Debug log to see what we're receiving
  if (__DEV__) {
    console.log('[parseHoloChatResponse] Received holoData:', JSON.stringify(holoData, null, 2)?.substring(0, 500));
  }
  
  // Handle null/undefined holoData
  if (!holoData) {
    console.warn('[parseHoloChatResponse] holoData is null/undefined');
    return {
      content: 'I can help you with that!',
      metadata: {
        personality,
        type: 'inventory_help',
        data: { mode: 'inventory_help', cards: [], actions: [], grounding: {} },
      },
      groundedNames: [],
    };
  }
  
  // Extract message content
  const rawContent = holoData?.message_short || holoData?.message || 'I can help you with that!';

  // The server can only send the stored product name, so the answer would say
  // "Яйця курячі" where the rest of the app says "Chicken". grounding.used_from_inventory
  // lists the exact names the sentence was built from.
  const groundedNames: string[] = Array.isArray(holoData?.grounding?.used_from_inventory)
    ? holoData.grounding.used_from_inventory
    : [];
  const content = translateProductNamesIn(rawContent, groundedNames);
  
  // Build structured metadata
  const metadata: any = {
    personality,
    type: mapModeToType(holoData?.mode || 'inventory_help'),
    data: {
      mode: holoData?.mode,
      cards: holoData?.cards || [],
      actions: holoData?.actions || [],
      grounding: holoData?.grounding || {},
      // Include items data for inventory/expiring/shopping displays
      items: holoData?.items || [],
    },
  };
  
  // Check for v1Response first (new format)
  if (holoData?.v1Response?.messages) {
    const v1Messages = holoData.v1Response.messages;
    
    // Find inventory card in v1 response
    const inventoryCard = v1Messages.find((m: any) => m.type === 'card' && m.cardType === 'inventory');
    if (inventoryCard?.data?.counts) {
      metadata.type = 'inventory_summary';
      metadata.data = {
        counts: inventoryCard.data.counts,
      };
    }
    
    // Find other card types
    const recipeCard = v1Messages.find((m: any) => m.type === 'card' && m.cardType === 'recipes');
    if (recipeCard?.data?.recipes) {
      metadata.type = 'recipe_suggestions';
      metadata.data.recipe = recipeCard.data.recipes[0] || recipeCard.data;
    }
    
    // The v1 shopping card is the list as it stands ({ count, items }), not a
    // grouped proposal, so it has no `groups` and is answered as text.
    const shoppingCard = v1Messages.find((m: any) => m.type === 'card' && m.cardType === 'shopping');
    if (Array.isArray(shoppingCard?.data?.groups)) {
      metadata.type = 'shopping_list';
      metadata.data.shoppingList = shoppingCard.data;
    }
    
    const expiringCard = v1Messages.find((m: any) => m.type === 'card' && m.cardType === 'expiring');
    if (expiringCard?.data?.items) {
      metadata.type = 'expiring_items';
      // The v1 card sends `daysLeft`; ExpiringItemsCard reads `days_until_expiry`.
      // Without this the card shows a bare "days left" and picks the wrong
      // urgency colour, because the day count is undefined.
      metadata.data.items = expiringCard.data.items.map((item: any) => ({
        ...item,
        // Same translation the sentence above the card gets, so the two agree.
        name: translateProductName(item.name),
        days_until_expiry: item.days_until_expiry ?? item.daysLeft,
      }));
    }
  }
  
  // Fallback to legacy cards format
  if (holoData?.cards && Array.isArray(holoData.cards) && holoData.cards.length > 0) {
    const firstCard = holoData.cards[0];
    metadata.data.items = holoData.cards;
    
    // Set type based on first card type for UI rendering
    if (firstCard?.type === 'recipe') {
      metadata.type = 'recipe_suggestions';
      metadata.data.recipe = firstCard;
    } else if (firstCard?.type === 'shopping_list' && Array.isArray(firstCard.groups)) {
      metadata.type = 'shopping_list';
      metadata.data.shoppingList = firstCard;
    } else if (firstCard?.type === 'storage') {
      metadata.type = 'storage';
      metadata.data.storage = firstCard;
    } else if (firstCard?.type === 'howto') {
      metadata.type = 'howto';
      metadata.data.howto = firstCard;
    } else if (firstCard?.type === 'week_plan') {
      metadata.type = 'week_plan';
      metadata.data.weekPlan = firstCard;
    } else if (firstCard?.type === 'plan_mode_choice') {
      metadata.type = 'plan_mode_choice';
      metadata.data.planModeChoice = firstCard;
    } else if (firstCard?.type === 'photo_meal') {
      metadata.type = 'photo_meal';
      metadata.data.photoMeal = firstCard;    } else if (firstCard?.type === 'training_plan' && firstCard.plan) {
      metadata.type = 'training_plan';
      metadata.data.trainingPlan = firstCard;
    } else if (firstCard?.type === 'meal_plan' && firstCard.week) {
      metadata.type = 'meal_plan';
      metadata.data.mealPlan = firstCard;
    }
  }
  
  // Extract action for frontend to handle (inventory/shopping refreshes)
  const action = holoData?.action as HoloAction | undefined;
  
  if (__DEV__) {
    console.log('[parseHoloChatResponse] Parsed metadata type:', metadata.type);
    if (action) {
      console.log('[parseHoloChatResponse] Action:', action.type, action.refresh);
    }
  }
  
  // A shopping answer with no list to show is text. Drawn as a card it fell
  // through to the inventory card and read "Your inventory is empty".
  if (metadata.type === 'shopping_list' && !metadata.data.shoppingList) {
    metadata.type = 'inventory_help';
  }

  // A data answer (the list by section, what the plan still needs) arrives as
  // facts; its sentence and its follow-up labels are written in the app language.
  const answerText = holoData?.holo_answer ? composeHoloAnswer(holoData.holo_answer, i18n.t.bind(i18n), i18n.language) : null;
  if (holoData?.holo_answer) {
    metadata.data.holoAnswer = holoData.holo_answer;
    metadata.data.actions = localizeAnswerActions(metadata.data.actions, i18n.t.bind(i18n));
  }

  // The plan-mode question is UI copy, not an answer the server composed, so it
  // is localized here rather than sent over the wire. The server's English text
  // stays the fallback for a locale that is missing the key.
  const planModePrompt =
    metadata.type === 'plan_mode_choice'
      ? i18n.t('holo.planMode.prompt', { defaultValue: content })
      : answerText ?? content;

  return { content: planModePrompt, metadata, action, groundedNames };
}

export interface ChatHistoryResponse {
  messages: ChatMessage[];
  conversationId?: string;
}

/**
 * Which chat a conversation belongs to.
 *
 * The chats keep separate histories: a question about the recipe on screen has
 * no place in the list of past kitchen conversations. Topic chats are scoped by
 * topic, and the main history can list them alongside its own, grouped.
 */
export type ChatScope = 'main' | 'recipe' | 'shopping' | 'topic';

/** A row in the chat history list: what it was about, and when. */
export interface ChatConversationSummary {
  id: string;
  /** Derived from the opening message; null for conversations stored before titles. */
  title: string | null;
  createdAt: string;
  lastMessageAt: string;
  /** The topic chat this conversation belongs to; null or absent for any other chat. */
  topic?: ChatTopic | null;
}

const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 2000, 4000]; // Exponential backoff
const REQUEST_TIMEOUT = 120000; // 120 seconds - Render free tier cold starts can take 50+ seconds

/**
 * Get a fresh access token, refreshing if needed.
 * Prevents premium users from being treated as unauthenticated due to expired tokens.
 */
async function getFreshToken(): Promise<string | null> {
  const { session } = useAuthStore.getState();
  if (!session?.access_token) return null;

  try {
    const { data, error } = await supabase.auth.getSession();
    if (!error && data.session?.access_token) {
      if (data.session.access_token !== session.access_token) {
        useAuthStore.getState().setSession(data.session);
      }
      return data.session.access_token;
    }
  } catch {
    // Fall through to stored token
  }
  return session.access_token;
}

/**
 * Sleep utility for retry delays
 */
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Retry wrapper with exponential backoff
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  retries: number = MAX_RETRIES
): Promise<T> {
  let lastError: Error | null = null;
  
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      
      // Don't retry on client errors (4xx)
      if (error.status >= 400 && error.status < 500) {
        throw error;
      }
      
      // Don't retry on rate limit errors
      if (error.message?.includes('too quickly') || error.message?.includes('rate limit')) {
        throw error;
      }
      
      // If this was the last retry, throw
      if (i === retries - 1) {
        throw error;
      }
      
      // Wait before retrying
      await sleep(RETRY_DELAYS[i] || RETRY_DELAYS[RETRY_DELAYS.length - 1]);
    }
  }
  
  throw lastError || new Error('Request failed after retries');
}

/**
 * What the chat says when the server could not be reached or failed. It says
 * so: an answer that talks around the question reads as Holo not knowing the
 * user's data, when the data was never read.
 */
export function chatFailedMessage(): string {
  return i18n.t('holoTopics.chat.failed');
}

/**
 * Extract a human-friendly message from guard/moderation responses
 */
function extractGuardMessage(payload: any): { content?: string; structuredData?: any } {
  if (!payload) return {};
  
  // Common shapes from backend guards
  const content =
    payload.message ||
    payload.response ||
    payload.content ||
    payload?.data?.message ||
    payload?.data?.response ||
    payload?.data?.content;
  
  let structuredData: any = null;
  if (payload.type && payload.data) {
    structuredData = { type: payload.type, data: payload.data };
  } else if (payload?.data?.type && payload?.data?.data) {
    structuredData = { type: payload.data.type, data: payload.data.data };
  }
  
  return { content, structuredData };
}

/**
 * Send message using new HOLO Chat endpoint (non-streaming, simulates streaming via chunks)
 */
async function sendMessageViaHoloChat(
  request: SendMessageRequest,
  onChunk: (chunk: string) => void
): Promise<SendMessageResponse> {
  const { currentConversationId, setCurrentConversation } = await import('@/store/useChatStore').then(m => m.useChatStore.getState());
  const { language } = useLanguageStore.getState();
  const token = await getFreshToken();
  
  // Source of truth: Language Selection (persisted in store). Backend still resolves from DB when available.
  const selectedLanguage = language || 'en';
  // The scoped panels keep their own conversation in their own state: they are
  // separate chats about a recipe or a list, and falling back to the store here
  // would append their turns to whatever the main chat last had open.
  const isScoped = !!(request.recipeContext || request.shoppingContext || request.topic);
  const conversationId = isScoped
    ? request.conversationId ?? null
    : request.conversationId || currentConversationId;

  
  // Debug authentication and request details
  if (__DEV__) {
    console.log(`[HOLO Chat] Request details:`, {
      hasToken: !!token,
      tokenPreview: token ? `${token.substring(0, 20)}...` : 'none',
      conversationId: conversationId || 'none',
      language: selectedLanguage,
      messageLength: request.message.trim().length,
    });
  }

  const userMessage: ChatMessage = {
    id: `msg_${Date.now()}_user`,
    conversation_id: conversationId || undefined,
    role: 'user',
    content: request.message.trim(),
    created_at: new Date().toISOString(),
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  
  try {
    // Use direct fetch with longer timeout for AI calls (60 seconds)
    // The apiClient.post has a 10 second timeout which is too short for OpenAI
    const API_URL = apiClient.getBaseUrl();
    
    const response = await fetch(`${API_URL}/api/holo-chat/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-lang': selectedLanguage,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message: request.message.trim(),
        personality: request.personality,
        language: selectedLanguage,
        conversationId: conversationId || undefined,
        focusIngredients:
          request.focusIngredients && request.focusIngredients.length > 0
            ? request.focusIngredients
            : undefined,
        welcome: request.welcome || undefined,
        recipeContext: request.recipeContext || undefined,
        shoppingContext: request.shoppingContext || undefined,
        conversationContext:
          request.conversationContext && request.conversationContext.length > 0
            ? request.conversationContext
            : undefined,
        planMode: request.planMode || undefined,
        topic: request.topic || undefined,
        suggestion: request.suggestion || undefined,
        shoppingListId: request.shoppingContext ? undefined : request.shoppingListId || undefined,
        imagePath: request.photo?.path || undefined,
        // So "today" in Holo's picture of the user (meals logged, kcal left) is
        // the user's day, not the server's. Same convention as the meal routes.
        tzOffset: new Date().getTimezoneOffset(),
      }),
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      const errorData: any = await response.json().catch(() => ({}));


      // A spent allowance is a refusal, not a failure, and the app already has
      // translated copy for it. `apiClient` raises these for every other
      // endpoint; this path talks to fetch directly, so it has to do it here or
      // the user is told nothing at all about why the answer never came.
      // And for the same reason, a consent refusal has to open the consent
      // screen here: the client-side gate lives in `apiClient.request`, which
      // this path goes around, so the server's 403 is the only thing that
      // catches it and nothing else would act on it.
      if (isAiConsentRefusal(errorData)) handleAiConsentRefusal();

      // The photo pipeline words a spent photo allowance as AI_LIMIT_REACHED
      // with the period it spent (photo/pipeline.ts). It is the same news as
      // usage_limit_reached, so it is read as that: otherwise a photo sent
      // from the chat past the daily cap got the generic "happy to help"
      // fallback instead of being told the limit resets tomorrow.
      const limit =
        parseLimitError(errorData) ??
        (errorData?.code === 'AI_LIMIT_REACHED'
          ? parseLimitError({ code: 'usage_limit_reached', featureKey: 'meal.photo', period: errorData.period })
          : null);
      if (limit) surfaceLimitError(limit, { userAction: true });

      throw new ChatRequestError(
        errorData.message || errorData.error || `HTTP error! status: ${response.status}`,
        response.status,
        errorData.code,
        errorData.upgradeRequired === true,
        limit,
      );
    }

    void surfaceLimitNotices(response.headers.get(LIMIT_NOTICE_HEADER));

    const result = await response.json();
    
    // Debug log to see what the server returned
    if (__DEV__) {
      console.log('[sendMessageViaHoloChat] Server response:', JSON.stringify(result, null, 2)?.substring(0, 800));
    }
    
    // Parse HOLO Chat response - handle both direct data and wrapped response
    const holoData = result?.data || result;

    // Which conversation the turn was stored in. The main chat parks it in the
    // store; a scoped panel gets it back through the response and keeps it
    // itself, so its chat never touches the main chat's state.
    const issuedConversationId =
      typeof result?.meta?.conversationId === 'string' ? result.meta.conversationId : null;
    if (!isScoped && issuedConversationId && issuedConversationId !== currentConversationId) {
      setCurrentConversation(issuedConversationId);
    }

    if (__DEV__) {
      console.log('[sendMessageViaHoloChat] holoData extracted:', typeof holoData, holoData ? 'exists' : 'null');
    }
    
    // Parse the response using our helper
    const { content, metadata, action, groundedNames } = parseHoloChatResponse(
      holoData,
      issuedConversationId || conversationId || undefined,
      request.personality
    );
    
    // Simulate streaming by sending the content as a chunk
    onChunk(content);
    
    const assistantMessage: ChatMessage = {
      id: `msg_${Date.now()}_assistant`,
      conversation_id: issuedConversationId || conversationId || undefined,
      role: 'assistant',
      content,
      metadata: {
        ...metadata,
        screen_context: request.screenContext?.screen,
        ...scopedAnswerMetadata(holoData, groundedNames),
      },
      created_at: new Date().toISOString(),
    };
    
    // Build structured data for the response
    const structuredData = metadata.type && metadata.data ? {
      type: metadata.type as any,
      data: metadata.data,
    } : undefined;
    
    return {
      message: userMessage,
      assistantMessage,
      structuredData,
      action, // Include action for frontend to handle refreshes
      conversationId: issuedConversationId ?? conversationId ?? null,
      ...(typeof result?.meta?.welcomeChatLeft === 'number' ? { welcomeChatLeft: result.meta.welcomeChatLeft } : {}),
    };
  } catch (error: any) {
    clearTimeout(timeoutId);
    // Better error message for timeout/abort
    if (error.name === 'AbortError' || error.name === 'Aborted' || error.message?.includes('aborted') || error.message?.includes('AbortError')) {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    throw error;
  }
}

/**
 * Send message with SSE streaming for native platforms (iOS/Android)
 * Now uses the new HOLO Chat endpoint
 */
async function sendMessageStreamingNativeSSE(
  request: SendMessageRequest,
  onChunk: (chunk: string) => void
): Promise<SendMessageResponse> {
  // Use new HOLO Chat endpoint (non-streaming but simulates via chunks)
  return sendMessageViaHoloChat(request, onChunk);
}

/**
 * Legacy SSE streaming function - kept for reference but not used
 */
async function sendMessageStreamingNativeSSELegacy(
  request: SendMessageRequest,
  onChunk: (chunk: string) => void
): Promise<SendMessageResponse> {
  // Check if EventSource is available
  if (!EventSource) {
    if (__DEV__) {
      console.warn('[Native SSE] EventSource not available');
    }
    // Fallback to HOLO Chat
    return sendMessageViaHoloChat(request, onChunk);
  }

  const { session } = useAuthStore.getState();
  const { currentConversationId } = await import('@/store/useChatStore').then(m => m.useChatStore.getState());
  const { language } = useLanguageStore.getState();
  const token = session?.access_token;
  
  // Source of truth: Language Selection (persisted in store). Backend still resolves from DB when available.
  const selectedLanguage = language || 'en';
  console.log(`[Language Selection - Native SSE] Using: ${selectedLanguage}`);

  const userMessage: ChatMessage = {
    id: `msg_${Date.now()}_user`,
    conversation_id: request.conversationId || currentConversationId || undefined,
    role: 'user',
    content: request.message.trim(),
    created_at: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const API_URL = apiClient.getBaseUrl();
    const url = `${API_URL}/api/chat`;
    
    let fullResponse = '';
    let conversationId = request.conversationId || currentConversationId || undefined;
    let structuredData: any = null;
    let hasError = false;
    const resolveWithGuardResponse = async () => {
      try {
        const guardResult = await apiClient.post<any>(
          '/api/chat',
          {
            message: request.message.trim(),
            personality: request.personality,
            conversationId: request.conversationId || currentConversationId,
            screenContext: request.screenContext,
            language: selectedLanguage,
            stream: false,
          },
          token,
          undefined,
          { userAction: true }
        );
        
        const payload = guardResult.data as any;
        const { content, structuredData: guardStructured } = extractGuardMessage(payload);
        if (content) {
          onChunk(content);
          const assistantMessage: ChatMessage = {
            id: `msg_${Date.now()}_assistant_guard`,
            conversation_id: conversationId || undefined,
            role: 'assistant',
            content,
            metadata: {
              personality: request.personality,
              screen_context: request.screenContext?.screen,
              ...(guardStructured || {}),
            },
            created_at: new Date().toISOString(),
          };
          
          resolve({
            message: userMessage,
            assistantMessage,
            structuredData: guardStructured || undefined,
          });
          return true;
        }
      } catch (err) {
        // Ignore and let outer fallback handle
      }
      return false;
    };

    const es = new EventSource(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-lang': selectedLanguage,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message: request.message.trim(),
        personality: request.personality,
        conversationId: request.conversationId || currentConversationId,
        screenContext: request.screenContext,
        language: selectedLanguage,
        stream: true,
      }),
      timeout: REQUEST_TIMEOUT,
    });

    es.addEventListener('open', () => {
      console.log('[Native SSE] Connection established');
    });

    // Handle 'message' events from SSE
    es.addEventListener('message', (event: any) => {
      try {
        if (!event?.data) return;
        
        // Handle [DONE] signal
        if (event.data === '[DONE]') {
          console.log('[Native SSE] Received [DONE] signal');
          return;
        }
        
        // Parse SSE data (backend sends JSON)
        const data = JSON.parse(event.data);
        
        if (data.error) {
          hasError = true;
          es.close();
          reject(new Error(data.error));
          return;
        }
        
        if (data.chunk) {
          fullResponse += data.chunk;
          onChunk(data.chunk);
        }
        
        if (data.structured && data.type && data.data) {
          console.log(`[Native SSE] Received structured response: ${data.type}`);
          structuredData = {
            type: data.type,
            data: data.data,
          };
        }
        
        if (data.done) {
          conversationId = data.conversationId || conversationId;
          if (data.type && data.data) {
            structuredData = {
              type: data.type,
              data: data.data,
            };
          }
        }
      } catch (parseError) {
        if (__DEV__) {
          console.warn('[Native SSE] Error processing message:', parseError);
        }
      }
    });

    // Handle 'done' events from SSE
    es.addEventListener('done', (event: any) => {
      console.log('[Native SSE] Received done signal');
      es.close();
      
      if (!hasError) {
        const assistantMessage: ChatMessage = {
          id: `msg_${Date.now()}_assistant`,
          conversation_id: conversationId || undefined,
          role: 'assistant',
          content: fullResponse,
          metadata: {
            personality: request.personality,
            screen_context: request.screenContext?.screen,
            ...(structuredData || {}),
          },
          created_at: new Date().toISOString(),
        };

        resolve({
          message: userMessage,
          assistantMessage,
          structuredData,
        });
      }
    });

    es.addEventListener('error', (event: any) => {
      // Only log in dev mode - SSE errors are expected on some networks
      if (__DEV__) {
        console.warn('[Native SSE] Connection error:', event?.message || 'Unknown error');
      }
      hasError = true;
      es.close();
      // Try to recover guard/moderation JSON response before failing
      resolveWithGuardResponse().then((handled) => {
        if (handled) return;
        const errorMessage = event?.message || 'SSE connection error';
        reject(new Error(errorMessage));
      });
    });
  });
}

/**
 * Send message with fetch streaming for web platform
 * Now uses the new HOLO Chat endpoint
 */
async function sendMessageStreamingWebFetch(
  request: SendMessageRequest,
  onChunk: (chunk: string) => void
): Promise<SendMessageResponse> {
  // Use new HOLO Chat endpoint (non-streaming but simulates via chunks)
  return sendMessageViaHoloChat(request, onChunk);
}

/**
 * Legacy web fetch streaming function - kept for reference but not used
 */
async function sendMessageStreamingWebFetchLegacy(
  request: SendMessageRequest,
  onChunk: (chunk: string) => void
): Promise<SendMessageResponse> {
  const { session } = useAuthStore.getState();
  const { currentConversationId } = await import('@/store/useChatStore').then(m => m.useChatStore.getState());
  const { language } = useLanguageStore.getState();
  const token = session?.access_token;
  
  // Source of truth: Language Selection (persisted in store). Backend still resolves from DB when available.
  const selectedLanguage = language || 'en';
  console.log(`[Language Selection - Web Fetch] Using: ${selectedLanguage}`);

  const userMessage: ChatMessage = {
    id: `msg_${Date.now()}_user`,
    conversation_id: request.conversationId || currentConversationId || undefined,
    role: 'user',
    content: request.message.trim(),
    created_at: new Date().toISOString(),
  };

  const API_URL = apiClient.getBaseUrl();
  
  // Create abort controller for timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT);
  
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-lang': selectedLanguage,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message: request.message.trim(),
        personality: request.personality,
        conversationId: request.conversationId || currentConversationId,
        screenContext: request.screenContext,
        language: selectedLanguage,
        stream: true,
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    // Another fetch that goes around `apiClient`, so the consent screen has to
    // be opened from here too. Read before throwing: the body is the only place
    // the refusal names itself, and the status alone cannot tell a missing
    // consent from any other 403.
    const errorData: any = await response.json().catch(() => ({}));
    if (isAiConsentRefusal(errorData)) handleAiConsentRefusal();

    throw new Error(`HTTP error! status: ${response.status}`);
  }

  void surfaceLimitNotices(response.headers.get(LIMIT_NOTICE_HEADER));

  // If backend returned JSON (guards/moderation), surface it immediately
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const payload = await response.json().catch(() => null);
    const { content, structuredData } = extractGuardMessage(payload);
    if (content) {
      onChunk(content);
      const assistantMessage: ChatMessage = {
        id: `msg_${Date.now()}_assistant_guard`,
        conversation_id: request.conversationId || currentConversationId || undefined,
        role: 'assistant',
        content,
        metadata: {
          personality: request.personality,
          screen_context: request.screenContext?.screen,
          ...(structuredData || {}),
        },
        created_at: new Date().toISOString(),
      };
      
      return {
        message: userMessage,
        assistantMessage,
        structuredData: structuredData || undefined,
      };
    }
    throw new Error('Unexpected non-streaming response from server');
  }

  // Check for response.body availability (web only)
  const reader = response.body?.getReader();
  if (!reader) {
    // Only warn in dev mode on web platform - this is expected on native
    if (__DEV__ && Platform.OS === 'web') {
      console.warn('[Chat] Web streaming not supported: response.body missing');
    }
    throw new Error('Streaming not supported on this platform');
  }

  const decoder = new TextDecoder();
  let fullResponse = '';
  let conversationId: string | undefined = request.conversationId || currentConversationId || undefined;
  let structuredData: any = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      const lines = chunk.split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.substring(6));
            
            if (data.error) {
              throw new Error(data.error);
            }
            
            if (data.chunk) {
              fullResponse += data.chunk;
              onChunk(data.chunk);
            }
            
            if (data.structured && data.type && data.data) {
              console.log(`[Web Fetch] Received structured response: ${data.type}`);
              structuredData = {
                type: data.type,
                data: data.data,
              };
            }
            
            if (data.done) {
              conversationId = data.conversationId || conversationId;
              if (data.type && data.data) {
                structuredData = {
                  type: data.type,
                  data: data.data,
                };
              }
            }
          } catch (parseError) {
            if (__DEV__) {
              console.warn('[Web Fetch] Error parsing SSE data:', parseError);
            }
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const assistantMessage: ChatMessage = {
    id: `msg_${Date.now()}_assistant`,
    conversation_id: conversationId || undefined,
    role: 'assistant',
    content: fullResponse,
    metadata: {
      personality: request.personality,
      screen_context: request.screenContext?.screen,
      ...(structuredData || {}),
    },
    created_at: new Date().toISOString(),
  };

  return {
    message: userMessage,
    assistantMessage,
    structuredData,
  };
}

export const chatService = {
  /**
   * Send a message to Holo assistant with streaming support
   */
  sendMessage: async (
    request: SendMessageRequest,
    onChunk?: (chunk: string) => void
  ): Promise<SendMessageResponse> => {
    const { session } = useAuthStore.getState();
    const { language } = useLanguageStore.getState();
    const { currentConversationId } = await import('@/store/useChatStore').then(m => m.useChatStore.getState());
    const token = session?.access_token;
    const selectedLanguage = language || 'en';
    
    // Validate message
    if (!request.message || request.message.trim().length === 0) {
      throw new Error('Message cannot be empty');
    }
    
    if (request.message.length > 2000) {
      throw new Error('Message is too long (max 2000 characters)');
    }

    // Create user message immediately
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_user`,
      conversation_id: request.conversationId || currentConversationId || undefined,
      role: 'user',
      content: request.message.trim(),
      created_at: new Date().toISOString(),
    };
    
    try {
      // If streaming callback provided, use streaming endpoint
      if (onChunk) {
        return await chatService.sendMessageStreaming(request, onChunk);
      }

      // Non-streaming: Use HOLO Chat fetch path so we always include `x-app-lang`
      // (Backend still resolves from DB when available; header is optional fallback.)
      return await withRetry(async () => {
        return await sendMessageViaHoloChat(request, () => {});
      });
    } catch (error: any) {
      console.error('Chat service error:', error);

      // Same rule as the streaming path: say what actually happened.
      const refusal = limitRefusalMessage(
        error instanceof ChatRequestError ? error.limit : null,
      );
      const fallbackContent = refusal ?? chatFailedMessage();

      
      const assistantMessage: ChatMessage = {
        id: `msg_${Date.now()}_assistant_fallback`,
        conversation_id: request.conversationId || currentConversationId || undefined,
        role: 'assistant',
        content: fallbackContent,
        metadata: {
          personality: request.personality,
          error_info: {
            fallback: true,
            originalError: error.message,
          },
        },
        created_at: new Date().toISOString(),
      };
      
      return {
        message: userMessage,
        assistantMessage,
      };
    }
  },

  /**
   * Send a recipe-scoped chat message (recipe detail view). Uses the same
   * HOLO chat endpoint but WITHOUT the global-chat contextual fallbacks:
   * errors propagate so the recipe chat can show its own inline error message
   * instead of a generic global-chat reply.
   */
  sendRecipeChatMessage: async (
    request: SendMessageRequest,
    onChunk?: (chunk: string) => void
  ): Promise<SendMessageResponse> => {
    if (!request.message || request.message.trim().length === 0) {
      throw new Error('Message cannot be empty');
    }
    return sendMessageViaHoloChat(request, onChunk || (() => {}));
  },

  /**
   * Send one of the three welcome chat messages from the free chat. Errors
   * propagate, so a refused or failed message can be answered on the device.
   */
  sendWelcomeChatMessage: async (message: string): Promise<SendMessageResponse> => {
    if (!message.trim()) {
      throw new Error('Message cannot be empty');
    }
    return sendMessageViaHoloChat({ message, screenContext: { screen: 'holo' }, welcome: 'chat' }, () => {});
  },

  /**
   * Send a shopping-list-scoped chat message (Shopping List page). Same
   * dedicated path as the recipe chat: errors propagate so the shopping chat
   * can show its own inline error message.
   */
  sendShoppingChatMessage: async (
    request: SendMessageRequest,
    onChunk?: (chunk: string) => void
  ): Promise<SendMessageResponse> => {
    if (!request.message || request.message.trim().length === 0) {
      throw new Error('Message cannot be empty');
    }
    return sendMessageViaHoloChat(request, onChunk || (() => {}));
  },

  /**
   * Send message with streaming response (platform-aware)
   */
  sendMessageStreaming: async (
    request: SendMessageRequest,
    onChunk: (chunk: string) => void
  ): Promise<SendMessageResponse> => {
    const { session } = useAuthStore.getState();
    const { currentConversationId } = await import('@/store/useChatStore').then(m => m.useChatStore.getState());
    const { language } = useLanguageStore.getState();
    const token = session?.access_token;
    const selectedLanguage = language || 'en';
    console.log(`[HOLO Chat] Using app language: ${selectedLanguage}`);

    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_user`,
      conversation_id: request.conversationId || currentConversationId || undefined,
      role: 'user',
      content: request.message.trim(),
      created_at: new Date().toISOString(),
    };

    // Platform-aware streaming: Route native to SSE BEFORE web streaming logic
    // This prevents "Response body is not readable" errors on iOS/Android
    let lastError: Error | null = null;
    const maxRetries = 2; // Retry once for network failures
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        // Route by platform BEFORE any response.body access
        if (Platform.OS === 'ios' || Platform.OS === 'android') {
          console.log('[Chat] Using native SSE streaming for', Platform.OS);
          return await sendMessageStreamingNativeSSE(request, onChunk);
        } else {
          console.log('[Chat] Using web fetch streaming');
          return await sendMessageStreamingWebFetch(request, onChunk);
        }
      } catch (error: any) {
        lastError = error;
        
        // Check if it's a network error that we should retry
        const isNetworkError = 
          error?.message?.includes('Network request failed') ||
          error?.message?.includes('Failed to fetch') ||
          error?.message?.includes('NetworkError') ||
          error?.message?.includes('SSE') ||
          error?.name === 'AbortError' ||
          error?.code === 'NETWORK_ERROR' ||
          (error?.message?.toLowerCase().includes('network') && !error?.message?.includes('HTTP error'));
        
        // Check if it's a timeout
        const isTimeout = error?.name === 'AbortError' || error?.message?.includes('timeout');
        
        // Log error with context (only warn for expected network issues)
        if (isNetworkError || isTimeout) {
          console.warn(`[Chat] Network error (attempt ${attempt + 1}/${maxRetries + 1}):`, error.message);
          
          // If we have retries left, wait and retry
          if (attempt < maxRetries) {
            await sleep(RETRY_DELAYS[attempt] || 1000);
            continue; // Retry the request
          }
        } else {
          // Non-network error - only log in dev mode
          if (__DEV__) {
            console.warn('[Chat] Streaming error (non-network):', error.message || error);
          }
          break;
        }
      }
    }
    
    // All retries failed or non-retryable error - use fallback
    if (__DEV__) {
      console.warn('[Chat] Streaming failed after retries, using fallback:', lastError?.message);
    }
    
    // A refusal explains itself; only a real failure falls back to answering
    // around the question.
    const refusal = limitRefusalMessage(
      lastError instanceof ChatRequestError ? lastError.limit : null,
    );
    const fallbackContent = refusal ?? chatFailedMessage();


    // Stream the fallback content
    const words = fallbackContent.split(' ');
    for (let i = 0; i < words.length; i++) {
      const chunk = (i === 0 ? '' : ' ') + words[i];
      onChunk(chunk);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    
    const assistantMessage: ChatMessage = {
      id: `msg_${Date.now()}_assistant_fallback`,
      conversation_id: request.conversationId || currentConversationId || undefined,
      role: 'assistant',
      content: fallbackContent,
      metadata: {
        personality: request.personality,
        error_info: {
          fallback: true,
          originalError: lastError?.message || 'Unknown error',
          networkError: lastError?.message?.includes('Network request failed') || false,
          platform: Platform.OS,
        },
      },
      created_at: new Date().toISOString(),
    };
    
    return {
      message: userMessage,
      assistantMessage,
    };
  },
  
  /**
   * Load the stored transcript of the main chat.
   *
   * The store already shows its cached copy, so this is a reconciliation: on
   * success the server transcript wins, plus any local turn newer than the last
   * stored one (a send still in flight, or an answer whose write did not land).
   * On failure the cached messages are left exactly as they are — an offline
   * chat screen should still show the conversation.
   */
  loadHistory: async (conversationId?: string, limit: number = 50): Promise<ChatHistoryResponse> => {
    const { useChatStore } = await import('@/store/useChatStore');
    const { currentConversationId, messages, setMessages, setCurrentConversation } =
      useChatStore.getState();
    const cached = { messages, conversationId: conversationId || currentConversationId || undefined };

    const { session } = useAuthStore.getState();
    if (!session?.access_token) return cached;

    try {
      const token = await getFreshToken();
      if (!token) return cached;

      const response = await apiClient.get<{
        conversationId: string | null;
        messages: Array<{
          id: string;
          conversationId: string;
          role: 'user' | 'assistant';
          content: Record<string, any>;
          createdAt: string;
        }>;
      }>(
        `/api/holo-chat/history?limit=${encodeURIComponent(limit)}`,
        token,
        false,
        REQUEST_TIMEOUT
      );

      if (!response.success || !response.data || !Array.isArray(response.data.messages)) {
        return cached;
      }

      const restored = response.data.messages.map((row) => restoreHistoryMessage(row));
      if (restored.length === 0) return cached;

      const newestStoredAt = restored[restored.length - 1].created_at ?? '';
      const localTail = messages.filter(
        (msg) => msg.pending || msg.failed || (msg.created_at ?? '') > newestStoredAt
      );

      const merged = [...restored, ...localTail];
      setMessages(merged);
      if (response.data.conversationId) setCurrentConversation(response.data.conversationId);

      return { messages: merged, conversationId: response.data.conversationId ?? undefined };
    } catch (error) {
      if (__DEV__) console.log('[chatService] History fetch failed, keeping cached messages');
      return cached;
    }
  },
  
  /**
   * The past conversations of one chat, newest first, for its history list.
   *
   * `scope` picks which chat is asking; the recipe and shopping panels also
   * pass the recipe or list they are open on, and a topic chat its topic, so
   * each list shows only the chats about that subject. `includeTopics` asks the
   * main list to carry the topic chats too, each naming its topic.
   */
  listConversations: async (
    scope: ChatScope = 'main',
    scopeId?: string | null,
    options: { includeTopics?: boolean } = {}
  ): Promise<ChatConversationSummary[]> => {
    const { session } = useAuthStore.getState();
    if (!session?.access_token) return [];
    // A scoped list with nothing to scope to would be every recipe chat at
    // once. The server refuses it; not asking saves the round trip.
    if (scope !== 'main' && !scopeId) return [];

    // A token restored from storage can already be expired, and the server
    // answers an unauthenticated request with an empty list rather than an
    // error, which would read as "you have no chats".
    const token = await getFreshToken();
    if (!token) return [];

    const query = new URLSearchParams({ scope });
    if (scopeId) query.set('scopeId', scopeId);
    if (scope === 'main' && options.includeTopics) query.set('includeTopics', '1');

    const response = await apiClient.get<{ conversations: ChatConversationSummary[] }>(
      `/api/holo-chat/conversations?${query.toString()}`,
      token,
      false,
      REQUEST_TIMEOUT
    );

    if (!response.success || !Array.isArray(response.data?.conversations)) {
      throw new Error(response.message || 'Could not load conversations');
    }
    return response.data.conversations;
  },

  /**
   * The transcript of one conversation.
   *
   * Stored assistant turns are the response envelopes they were rendered from,
   * so they go back through the same parser as a live answer and the restored
   * cards look exactly like the ones the user saw.
   *
   * Returns the messages rather than writing them anywhere: the main chat keeps
   * its transcript in the store and the scoped panels keep theirs in local
   * state, so who owns the result is the caller's business.
   */
  fetchConversation: async (
    conversationId: string,
    limit: number = 50
  ): Promise<ChatMessage[] | null> => {
    const { session } = useAuthStore.getState();
    if (!session?.access_token) return null;

    const token = await getFreshToken();
    if (!token) return null;

    const response = await apiClient.get<{
      conversationId: string | null;
      messages: Array<{
        id: string;
        conversationId: string;
        role: 'user' | 'assistant';
        content: Record<string, any>;
        createdAt: string;
      }>;
    }>(
      `/api/holo-chat/conversations/${encodeURIComponent(conversationId)}/messages?limit=${encodeURIComponent(limit)}`,
      token,
      false,
      REQUEST_TIMEOUT
    );

    if (!response.success || !Array.isArray(response.data?.messages)) return null;
    return response.data.messages.map((row) => restoreHistoryMessage(row));
  },

  /** Open a past conversation in the main chat screen. */
  openConversation: async (conversationId: string, limit: number = 50): Promise<boolean> => {
    const restored = await chatService.fetchConversation(conversationId, limit);
    if (!restored) return false;

    const { useChatStore } = await import('@/store/useChatStore');
    useChatStore.getState().resumeConversation(conversationId, restored);
    return true;
  },

  /**
   * Delete one conversation and its messages.
   *
   * The screen only removes the row once the server has, so a delete that did
   * not happen cannot look like one that did.
   */
  deleteConversation: async (conversationId: string): Promise<boolean> => {
    const { session } = useAuthStore.getState();
    const { useChatStore } = await import('@/store/useChatStore');

    if (!session?.access_token) return true;

    const response = await apiClient.delete(
      `/api/holo-chat/conversations/${encodeURIComponent(conversationId)}`,
      session.access_token
    );
    if (!response.success) return false;

    // Deleting the conversation that is currently open would otherwise leave
    // the chat screen writing new turns into a row that no longer exists.
    const { currentConversationId, startNewChat } = useChatStore.getState();
    if (currentConversationId === conversationId) startNewChat();

    return true;
  },

  /**
   * Ask for a different recipe for one meal of a plan already on screen.
   *
   * Resolves with null when nothing suitable is left for that slot, which the
   * card reports in place; it throws only when the request itself failed, so
   * the two outcomes stay tellable apart.
   */
  swapPlanMeal: async (params: {
    day: string;
    slot: string;
    kcal?: number | null;
    personal?: boolean;
    excludeTitles?: string[];
    excludeRecipeIds?: string[];
  }): Promise<any | null> => {
    const { session } = useAuthStore.getState();
    if (!session?.access_token) return null;

    const language = useLanguageStore.getState().language || 'en';
    const response = await apiClient.post<{ meal: any | null }>(
      '/api/holo-chat/plan-swap',
      {
        day: params.day,
        slot: params.slot,
        locale: language,
        kcal: params.kcal ?? null,
        personal: params.personal === true,
        excludeTitles: params.excludeTitles || [],
        excludeRecipeIds: params.excludeRecipeIds || [],
      },
      session.access_token,
      undefined,
      { userAction: true }
    );

    if (!response.success) throw new Error(response.message || 'Swap failed');
    return response.data?.meal ?? null;
  },

  /**
   * Clear chat history
   * - With a session: clears server history + local storage
   * - Without a session: clears local storage only
   */
  clearHistory: async (conversationId?: string): Promise<boolean> => {
    const { session } = useAuthStore.getState();
    const { useChatStore } = await import('@/store/useChatStore');
    const { clearMessages } = useChatStore.getState();

    if (!session?.access_token) {
      clearMessages();
      return true;
    }

    // The stored transcript has to go first. Clearing locally on a failed delete
    // would look like it worked until the next load restored the conversation,
    // so on failure the messages stay and the caller can say clearing failed.
    const response = await apiClient.delete(`/api/holo-chat/history`, session.access_token);
    if (!response.success) return false;

    clearMessages();
    return true;
  },
  
  /**
   * Check if backend is available
   */
  checkAvailability: async (): Promise<boolean> => {
    try {
      const isHealthy = await apiClient.checkHealth();
      return isHealthy;
    } catch (error) {
      return false;
    }
  },

  /**
   * Fetch context snapshot from backend
   * Returns real-time inventory, shopping list, and profile data
   */
  fetchContext: async (locale: string = 'en'): Promise<{
    success: boolean;
    data?: {
      userId: string;
      locale: string;
      now: string;
      user: {
        name?: string;
        locale: string;
      };
      inventory: {
        counts: {
          total: number;
          fridge: number;
          freezer: number;
          pantry: number;
          longTerm: number;
        };
        expiringSoon: Array<{
          id: string;
          name: string;
          daysLeft: number;
          expiration_date: string;
        }>;
        expired: Array<{
          id: string;
          name: string;
        }>;
      };
      shoppingList: {
        id: string | null;
        count: number;
        items: Array<{
          id: string;
          name: string;
        }>;
      };
    };
    error?: string;
  }> => {
    try {
      const { session } = useAuthStore.getState();
      
      if (!session?.access_token) {
        return { success: false, error: 'Not authenticated' };
      }

      const language = useLanguageStore.getState().language || locale;
      
      // Use apiClient.get with token parameter
      const response = await apiClient.get<any>(
        `/api/holo-chat/context?locale=${encodeURIComponent(language)}`,
        session.access_token,
        false // Don't cache context - always fetch fresh
      );

      if (response.success && response.data) {
        return { success: true, data: response.data };
      }

      return { success: false, error: response.message || 'Failed to fetch context' };
    } catch (error: any) {
      console.error('[Chat] Error fetching context:', error?.message || error);
      return { success: false, error: error?.message || 'Network error' };
    }
  },
};
