/**
 * Holo Shopping Chat — shared types
 *
 * The shopping chat is the "Holo Suggestions" entry point on the Shopping List
 * page, presented as a full-page Holo-chat-style card (same layout as the
 * recipe-scoped Holo Assistant). The current shopping list travels in as a
 * compact attachment snapshot; any list Holo proposes comes back as a
 * `ShoppingProposal` that the user must explicitly confirm ("Apply to my
 * list") before the real list is modified.
 */

export interface ShoppingChatListItem {
  /** Raw item name as stored on the list (sent to the AI as context). */
  name: string;
  /** Localized display name shown in the expanded list view. */
  displayName: string;
  quantity: number;
  unit: string;
  /** Display-ready quantity text, e.g. "× 2" or "500 g". */
  quantityText: string;
  category?: string;
}

/** One line of a list proposal returned by Holo (same shape as the existing
 *  /api/shopping-list/ai-suggestions items). */
export interface ShoppingProposalItem {
  name: string;
  quantity: number;
  unit: string;
  category: string;
  action: 'keep' | 'add' | 'remove' | 'replace';
  replaces?: string;
  reason?: string;
}

/** A list Holo proposes in chat — applied only on explicit user confirm. */
export interface ShoppingProposal {
  summary: string;
  items: ShoppingProposalItem[];
}
