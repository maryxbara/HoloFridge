/**
 * Holo Chat Action Handlers
 * 
 * Idempotent action handlers for inventory and shopping list operations.
 * All actions use Postgres RPC functions for atomic operations.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import type { HoloChatContext } from './holoChatContextService.js';
import { buildContextSnapshot } from './holoChatContextService.js';
import type { Slots } from './holoChatIntentRouter.js';
import crypto from 'crypto';

/**
 * Action result
 */
export interface ActionResult {
  success: boolean;
  updatedContext?: HoloChatContext;
  error?: string;
}

/**
 * Generate action hash for idempotency
 */
function generateActionHash(
  actionType: string,
  slots: Slots,
  userId: string
): string {
  const data = JSON.stringify({
    actionType,
    slots,
    userId,
  });
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Check if action was already processed (idempotency)
 */
async function isActionProcessed(
  userId: string,
  clientMessageId: string,
  actionType: string,
  actionHash: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('holo_chat_actions_processed')
    .select('id')
    .eq('user_id', userId)
    .eq('client_message_id', clientMessageId)
    .eq('action_type', actionType)
    .eq('action_hash', actionHash)
    .single();

  if (error && error.code !== 'PGRST116') { // PGRST116 = not found
    logger.error({ error: error.message }, 'Error checking action idempotency');
    return false;
  }

  return !!data;
}

/**
 * Mark action as processed
 */
async function markActionProcessed(
  userId: string,
  clientMessageId: string,
  actionType: string,
  actionHash: string,
  resultSnapshot?: any
): Promise<void> {
  const { error } = await supabase
    .from('holo_chat_actions_processed')
    .insert({
      user_id: userId,
      client_message_id: clientMessageId,
      action_type: actionType,
      action_hash: actionHash,
      result_snapshot: resultSnapshot ? JSON.stringify(resultSnapshot) : null,
    });

  if (error) {
    logger.error({ error: error.message }, 'Error marking action as processed');
  }
}

/**
 * Handle inventory add action
 */
export async function handleInventoryAdd(
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<ActionResult> {
  const userId = context.user.id;
  const actionType = 'INVENTORY_ADD';
  const actionHash = generateActionHash(actionType, slots, userId);

  // Check idempotency
  if (await isActionProcessed(userId, clientMessageId, actionType, actionHash)) {
    logger.debug({ userId, actionType, clientMessageId }, 'Action already processed (idempotent)');
    // Return cached result - rebuild context
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  }

  if (!slots.itemName) {
    return { success: false, error: 'Item name required' };
  }

  const section = slots.section || 'fridge';
  const quantity = slots.quantity || 1;
  const unit = slots.unit || 'pieces';

  try {
    const { data, error } = await supabase.rpc('holo_inventory_add', {
      p_user_id: userId,
      p_item_name: slots.itemName,
      p_section: section,
      p_quantity: quantity,
      p_unit: unit,
      p_expiration_date: null, // Can be extended to parse from slots
    });

    if (error) {
      logger.error({ error: error.message }, 'Error adding inventory item');
      return { success: false, error: error.message };
    }

    // Mark as processed
    await markActionProcessed(userId, clientMessageId, actionType, actionHash);

    // Rebuild context snapshot
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);

    return { success: true, updatedContext };
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Exception in handleInventoryAdd');
    return { success: false, error: err?.message };
  }
}

/**
 * Handle inventory remove action
 */
export async function handleInventoryRemove(
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<ActionResult> {
  const userId = context.user.id;
  const actionType = 'INVENTORY_REMOVE';
  const actionHash = generateActionHash(actionType, slots, userId);

  // Check idempotency
  if (await isActionProcessed(userId, clientMessageId, actionType, actionHash)) {
    logger.debug({ userId, actionType, clientMessageId }, 'Action already processed (idempotent)');
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  }

  // Find item by name
  const itemName = slots.itemName?.toLowerCase();
  if (!itemName) {
    return { success: false, error: 'Item name required' };
  }

  const item = Object.values(context.inventory.itemsIndex).find(
    i => i.name.toLowerCase() === itemName
  );

  if (!item) {
    return { success: false, error: 'Item not found in inventory' };
  }

  try {
    const { data, error } = await supabase.rpc('holo_inventory_remove', {
      p_user_id: userId,
      p_item_id: item.id,
    });

    if (error) {
      logger.error({ error: error.message }, 'Error removing inventory item');
      return { success: false, error: error.message };
    }

    await markActionProcessed(userId, clientMessageId, actionType, actionHash);

    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Exception in handleInventoryRemove');
    return { success: false, error: err?.message };
  }
}

/**
 * Handle inventory move action
 */
export async function handleInventoryMove(
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<ActionResult> {
  const userId = context.user.id;
  const actionType = 'INVENTORY_MOVE';
  const actionHash = generateActionHash(actionType, slots, userId);

  if (await isActionProcessed(userId, clientMessageId, actionType, actionHash)) {
    logger.debug({ userId, actionType, clientMessageId }, 'Action already processed (idempotent)');
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  }

  const itemName = slots.itemName?.toLowerCase();
  if (!itemName || !slots.section) {
    return { success: false, error: 'Item name and target section required' };
  }

  const item = Object.values(context.inventory.itemsIndex).find(
    i => i.name.toLowerCase() === itemName
  );

  if (!item) {
    return { success: false, error: 'Item not found in inventory' };
  }

  try {
    const { data, error } = await supabase.rpc('holo_inventory_move', {
      p_user_id: userId,
      p_item_id: item.id,
      p_to_section: slots.section,
    });

    if (error) {
      logger.error({ error: error.message }, 'Error moving inventory item');
      return { success: false, error: error.message };
    }

    await markActionProcessed(userId, clientMessageId, actionType, actionHash);

    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Exception in handleInventoryMove');
    return { success: false, error: err?.message };
  }
}

/**
 * Handle shopping list add action
 */
export async function handleShoppingAdd(
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<ActionResult> {
  const userId = context.user.id;
  const actionType = 'SHOPPING_LIST_ADD';
  const actionHash = generateActionHash(actionType, slots, userId);

  if (await isActionProcessed(userId, clientMessageId, actionType, actionHash)) {
    logger.debug({ userId, actionType, clientMessageId }, 'Action already processed (idempotent)');
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  }

  const itemName = slots.itemName || (slots.items && slots.items[0]);
  if (!itemName) {
    return { success: false, error: 'Item name required' };
  }

  try {
    const { data, error } = await supabase.rpc('holo_shopping_add', {
      p_user_id: userId,
      p_item_name: itemName,
      p_quantity: slots.quantity || null,
      p_unit: slots.unit || null,
    });

    if (error) {
      logger.error({ error: error.message }, 'Error adding shopping list item');
      return { success: false, error: error.message };
    }

    await markActionProcessed(userId, clientMessageId, actionType, actionHash);

    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Exception in handleShoppingAdd');
    return { success: false, error: err?.message };
  }
}

/**
 * Handle shopping list remove action
 */
export async function handleShoppingRemove(
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<ActionResult> {
  const userId = context.user.id;
  const actionType = 'SHOPPING_LIST_REMOVE';
  const actionHash = generateActionHash(actionType, slots, userId);

  if (await isActionProcessed(userId, clientMessageId, actionType, actionHash)) {
    logger.debug({ userId, actionType, clientMessageId }, 'Action already processed (idempotent)');
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  }

  const itemName = slots.itemName?.toLowerCase();
  if (!itemName) {
    return { success: false, error: 'Item name required' };
  }

  const item = context.shoppingList.items.find(
    i => i.name.toLowerCase() === itemName
  );

  if (!item) {
    return { success: false, error: 'Item not found in shopping list' };
  }

  try {
    const { data, error } = await supabase.rpc('holo_shopping_remove', {
      p_user_id: userId,
      p_item_id: item.id,
    });

    if (error) {
      logger.error({ error: error.message }, 'Error removing shopping list item');
      return { success: false, error: error.message };
    }

    await markActionProcessed(userId, clientMessageId, actionType, actionHash);

    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Exception in handleShoppingRemove');
    return { success: false, error: err?.message };
  }
}

/**
 * Handle shopping list toggle action
 */
export async function handleShoppingToggle(
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<ActionResult> {
  const userId = context.user.id;
  const actionType = 'SHOPPING_LIST_TOGGLE';
  const actionHash = generateActionHash(actionType, slots, userId);

  if (await isActionProcessed(userId, clientMessageId, actionType, actionHash)) {
    logger.debug({ userId, actionType, clientMessageId }, 'Action already processed (idempotent)');
    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  }

  const itemName = slots.itemName?.toLowerCase();
  if (!itemName) {
    return { success: false, error: 'Item name required' };
  }

  const item = context.shoppingList.items.find(
    i => i.name.toLowerCase() === itemName
  );

  if (!item) {
    return { success: false, error: 'Item not found in shopping list' };
  }

  try {
    const { data, error } = await supabase.rpc('holo_shopping_toggle', {
      p_user_id: userId,
      p_item_id: item.id,
    });

    if (error) {
      logger.error({ error: error.message }, 'Error toggling shopping list item');
      return { success: false, error: error.message };
    }

    await markActionProcessed(userId, clientMessageId, actionType, actionHash);

    const updatedContext = await buildContextSnapshot(userId, context.user.locale);
    return { success: true, updatedContext };
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Exception in handleShoppingToggle');
    return { success: false, error: err?.message };
  }
}
