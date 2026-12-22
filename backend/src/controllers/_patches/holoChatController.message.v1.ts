/**
 * Holo Chat Message Handler v1 - Complete Pipeline
 * 
 * Copy-paste ready implementation for POST /api/holo-chat/message
 * 
 * This implements the full deterministic pipeline:
 * 1. Build context snapshot (fresh from DB)
 * 2. Route intent (quick reply bypass or normal routing)
 * 3. Execute action (if needed, idempotent + atomic RPC)
 * 4. Rebuild context if mutated
 * 5. Build response (text + cards + quick replies with IDs)
 * 6. Attach server state patch
 * 7. Log observability
 * 
 * USAGE:
 * Replace lines 647-675 in holoChatController.ts with the code from handleHoloChatMessageV1 function body
 * (or call this function directly from the controller)
 */

import crypto from 'crypto';
import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/authMiddleware.js";
import { logger } from "../../config/logger.js";
import { buildContextSnapshot, type HoloChatContext } from "../../services/holoChatContextService.js";
import { routeIntent, type IntentMatch } from "../../services/holoChatIntentRouter.js";
import { executeAction } from "../../services/holoChatActionExecutor.js";
import { buildResponse, type HoloChatResponse } from "../../services/holoChatResponseBuilder.js";

/**
 * Normalize language code
 */
function normalizeLangCode(lang: string): string {
  const code = String(lang || "en").trim().toLowerCase();
  return code.split(/[-_]/)[0] || "en";
}

/**
 * Complete Holo Chat Message Handler v1
 * 
 * This is the full pipeline implementation. Copy the function body
 * (everything inside the try block) to replace lines 647-675 in holoChatController.ts
 */
export async function handleHoloChatMessageV1(req: AuthRequest, res: Response): Promise<void> {
  const startTime = Date.now();
  const requestId = crypto.randomUUID();

  try {
    const userId = req.user?.id;
    
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized"
      }).end();
    }

    const text = String(req.body?.text || req.body?.message || "").trim();
    const requestedLang = req.body?.locale || req.body?.language || req.body?.lang || req.headers["x-app-lang"] as string;
    const locale = requestedLang ? normalizeLangCode(requestedLang) : 'en';
    const clientMessageId = req.body?.clientMessageId || crypto.randomUUID();
    const timezone = req.body?.timezone || 'UTC';

    // Validate message
    if (!text) {
      return res.status(400).json({
        success: false,
        error: "Missing message text"
      }).end();
    }

    // ============================================================================
    // STEP 1: Build context snapshot (fresh from DB - single source of truth)
    // ============================================================================
    let context: HoloChatContext;
    try {
      context = await buildContextSnapshot(userId, locale);
    } catch (contextError: any) {
      // Safe fallback: return error message with helpful quick replies
      logger.error({ userId, error: contextError?.message, requestId }, 'Error building context snapshot');
      return res.json({
        success: true,
        response: {
          schemaVersion: 1,
          messages: [
            {
              type: 'text',
              text: "I can't sync right now. Want to see cached counts or open Shopping List?"
            },
            {
              type: 'quickReplies',
              items: [
                { id: "SHOW_CACHED_COUNTS", label: "Show cached" },
                { id: "OPEN_SHOPPING_LIST", label: "Open Shopping List" }
              ]
            }
          ],
          uiEvents: []
        },
        serverStatePatch: {},
        meta: {
          requestId,
          processingTimeMs: Date.now() - startTime,
          error: 'context_fetch_failed'
        }
      }).end();
    }

    // ============================================================================
    // STEP 2: Route intent (quick reply bypass or normal routing)
    // ============================================================================
    let intentMatch: IntentMatch;
    const isQuickReply = text.startsWith('__qr=');
    const quickReplyIntent = isQuickReply ? text.substring(5) : null;

    if (isQuickReply && quickReplyIntent) {
      // Quick reply: route directly to intent (bypasses NLP)
      intentMatch = {
        intentKey: quickReplyIntent,
        score: 100, // Perfect match for quick replies
        slots: {},
      };
    } else {
      // Normal message: use deterministic intent router
      intentMatch = await routeIntent(text, locale, context);
    }

    const intentKey = intentMatch.intentKey;
    const slots = intentMatch.slots;

    // ============================================================================
    // STEP 3: Execute action (if needed) - idempotent + atomic RPC underneath
    // ============================================================================
    const actionResult = await executeAction(intentKey, context, slots, clientMessageId);
    const actionTypes: string[] = [];
    if (actionResult.inventoryUpdated) actionTypes.push('inventory');
    if (actionResult.shoppingListUpdated) actionTypes.push('shopping');

    // ============================================================================
    // STEP 4: Rebuild context if mutation occurred (always safe)
    // ============================================================================
    let freshContext = context;
    if (actionResult.updatedContext) {
      // Action handler already returned updated context
      freshContext = actionResult.updatedContext;
    } else if (actionResult.inventoryUpdated || actionResult.shoppingListUpdated) {
      // Rebuild context to get fresh counts after mutation
      try {
        freshContext = await buildContextSnapshot(userId, locale);
      } catch (rebuildError: any) {
        logger.warn({ userId, error: rebuildError?.message, requestId }, 'Error rebuilding context after action, using original');
        // Continue with original context (better than failing)
      }
    }

    // ============================================================================
    // STEP 5: Build response (text + cards + quick replies with IDs)
    // ============================================================================
    const response = await buildResponse(
      intentKey,
      locale,
      freshContext,
      slots,
      {
        inventoryUpdated: actionResult.inventoryUpdated,
        shoppingListUpdated: actionResult.shoppingListUpdated,
      }
    );

    // ============================================================================
    // STEP 6: Attach server state patch (store refresh hints + counts)
    // ============================================================================
    response.serverStatePatch = {
      inventoryUpdated: actionResult.inventoryUpdated,
      shoppingListUpdated: actionResult.shoppingListUpdated,
      counts: {
        fridge: freshContext.inventory.counts.fridge,
        freezer: freshContext.inventory.counts.freezer,
        pantry: freshContext.inventory.counts.pantry,
        longTerm: freshContext.inventory.counts.longTerm,
        total: freshContext.inventory.counts.total,
      },
    };

    // ============================================================================
    // STEP 7: Observability logging
    // ============================================================================
    const duration = Date.now() - startTime;
    logger.info({
      requestId,
      userId,
      intent: intentKey,
      actionTypes,
      durationMs: duration,
      errorCode: actionResult.error ? 'action_failed' : null,
    }, 'Chat message processed');

    // ============================================================================
    // Return response
    // ============================================================================
    return res.json({
      success: true,
      response,
      meta: {
        requestId,
        processingTimeMs: duration,
        intent: intentKey,
        actionTypes,
      },
    }).end();

  } catch (error: any) {
    // ============================================================================
    // Error handling with safe fallback (never blank screen)
    // ============================================================================
    const duration = Date.now() - startTime;
    const requestId = crypto.randomUUID(); // Fallback if not set

    logger.error({
      requestId,
      userId: req.user?.id,
      error: error?.message,
      stack: error?.stack,
      durationMs: duration,
    }, 'Error in Holo Chat message endpoint');

    // Safe fallback response (never blank)
    return res.json({
      success: true,
      response: {
        schemaVersion: 1,
        messages: [
          {
            type: 'text',
            text: "I can't sync right now. Want to open Shopping List?"
          },
          {
            type: 'quickReplies',
            items: [
              { id: 'SHOPPING_LIST_SUMMARY', label: 'Open Shopping List' },
              { id: 'HELP', label: 'What can you do?' },
            ],
          },
        ],
        uiEvents: [],
      },
      serverStatePatch: {},
      meta: {
        requestId,
        processingTimeMs: duration,
        error: 'message_endpoint_error',
      },
    }).end();
  }
}

/**
 * COPY-PASTE BLOCK FOR holoChatController.ts
 * 
 * Replace lines 647-675 with the code below (everything inside the try block above):
 * 
 * --- START COPY ---
 * 
 *      // Step 2: Route intent
 *      let intentMatch: IntentMatch;
 *      const isQuickReply = text.startsWith('__qr=');
 *      const quickReplyIntent = isQuickReply ? text.substring(5) : null;
 * 
 *      if (isQuickReply && quickReplyIntent) {
 *        // Quick reply: route directly to intent (bypasses NLP)
 *        intentMatch = {
 *          intentKey: quickReplyIntent,
 *          score: 100,
 *          slots: {},
 *        };
 *      } else {
 *        // Normal message: use deterministic intent router
 *        intentMatch = await routeIntent(text, locale, context);
 *      }
 * 
 *      const intentKey = intentMatch.intentKey;
 *      const slots = intentMatch.slots;
 * 
 *      // Step 3: Execute action (if needed)
 *      const actionResult = await executeAction(intentKey, context, slots, clientMessageId);
 *      const actionTypes: string[] = [];
 *      if (actionResult.inventoryUpdated) actionTypes.push('inventory');
 *      if (actionResult.shoppingListUpdated) actionTypes.push('shopping');
 * 
 *      // Step 4: Rebuild context if mutation occurred
 *      let freshContext = context;
 *      if (actionResult.updatedContext) {
 *        freshContext = actionResult.updatedContext;
 *      } else if (actionResult.inventoryUpdated || actionResult.shoppingListUpdated) {
 *        try {
 *          freshContext = await buildContextSnapshot(userId, locale);
 *        } catch (rebuildError: any) {
 *          logger.warn({ userId, error: rebuildError?.message }, 'Error rebuilding context after action, using original');
 *        }
 *      }
 * 
 *      // Step 5: Build response
 *      const response = await buildResponse(
 *        intentKey,
 *        locale,
 *        freshContext,
 *        slots,
 *        {
 *          inventoryUpdated: actionResult.inventoryUpdated,
 *          shoppingListUpdated: actionResult.shoppingListUpdated,
 *        }
 *      );
 * 
 *      // Step 6: Attach server state patch
 *      response.serverStatePatch = {
 *        inventoryUpdated: actionResult.inventoryUpdated,
 *        shoppingListUpdated: actionResult.shoppingListUpdated,
 *        counts: {
 *          fridge: freshContext.inventory.counts.fridge,
 *          freezer: freshContext.inventory.counts.freezer,
 *          pantry: freshContext.inventory.counts.pantry,
 *          longTerm: freshContext.inventory.counts.longTerm,
 *          total: freshContext.inventory.counts.total,
 *        },
 *      };
 * 
 *      const duration = Date.now() - startTime;
 * 
 *      // Log request (observability)
 *      logger.info({
 *        requestId,
 *        userId,
 *        intent: intentKey,
 *        actionTypes,
 *        durationMs: duration,
 *        errorCode: actionResult.error ? 'action_failed' : null,
 *      }, 'Chat message processed');
 * 
 *      return res.json({
 *        success: true,
 *        response,
 *        meta: {
 *          requestId,
 *          processingTimeMs: duration,
 *          intent: intentKey,
 *          actionTypes,
 *        },
 *      });
 * 
 * --- END COPY ---
 */
