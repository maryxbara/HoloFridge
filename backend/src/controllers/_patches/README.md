# Holo Chat Message Endpoint v1 - Integration Patch

This directory contains the complete, copy-paste ready implementation for the Holo Chat message endpoint.

## Files

- `holoChatController.message.v1.ts` - Complete message handler function
- `IMPORTS_TO_ADD.md` - Required imports to add to holoChatController.ts
- `README.md` - This file

## Quick Integration Steps

### Step 1: Add Imports

Open `backend/src/controllers/holoChatController.ts` and update line 15:

**Before:**
```typescript
import { routeIntent } from "../services/holoIntentRouter.js";
```

**After:**
```typescript
import { routeIntent as routeIntentAI } from "../services/holoIntentRouter.js";
import { routeIntent, type IntentMatch } from "../services/holoChatIntentRouter.js";
import { executeAction } from "../services/holoChatActionExecutor.js";
import { buildResponse } from "../services/holoChatResponseBuilder.js";
```

Also ensure `crypto` is imported (add if missing):
```typescript
import crypto from 'crypto';
```

### Step 2: Replace Message Handler Logic

In `holoChatController.ts`, find the `message` function (around line 588).

**Replace lines 647-675** (the HELP-only block) with the code from the "COPY-PASTE BLOCK" section in `holoChatController.message.v1.ts`.

The block starts with:
```typescript
// Step 2: Route intent
let intentMatch: IntentMatch;
```

And ends with:
```typescript
  },
});
```

### Step 3: Verify

The message endpoint should now:
1. ✅ Build context snapshot
2. ✅ Route intent (quick reply or normal)
3. ✅ Execute actions (idempotent)
4. ✅ Rebuild context if mutated
5. ✅ Build response with cards
6. ✅ Attach server state patch
7. ✅ Log observability

## Testing

Test with these requests:

### 1. HELP Fallback
```bash
curl -X POST http://localhost:3000/api/holo-chat/message \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "text": "hello",
    "locale": "en",
    "clientMessageId": "test-1"
  }'
```

**Expected:** Response with `schemaVersion: 1`, HELP intent, quick replies

### 2. Quick Reply Bypass
```bash
curl -X POST http://localhost:3000/api/holo-chat/message \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "text": "__qr=EXPIRING_SOON_LIST",
    "locale": "en",
    "clientMessageId": "test-2"
  }'
```

**Expected:** Expiring items card + counts

### 3. Mutation Test
```bash
curl -X POST http://localhost:3000/api/holo-chat/message \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "text": "add eggs to shopping list",
    "locale": "en",
    "clientMessageId": "test-3"
  }'
```

**Expected:** `shoppingListUpdated: true` + updated shopping list count

## Alternative: Use Function Directly

Instead of copying code, you can call the function directly:

```typescript
import { handleHoloChatMessageV1 } from "./_patches/holoChatController.message.v1.js";

// In holoChatController:
message: handleHoloChatMessageV1,
```

This is cleaner but requires the function signature to match exactly.

## What This Implements

✅ **Context Snapshot** - Fresh DB data on every request  
✅ **Intent Router** - Deterministic pattern matching  
✅ **Action Handlers** - Idempotent with atomic RPC functions  
✅ **Response Builder** - Cards + quick replies with IDs  
✅ **Schema Versioning** - `schemaVersion: 1` on all responses  
✅ **Safe Fallback** - Never blank screen  
✅ **Observability** - Request logging with requestId, intent, actions, duration  

## Next Steps

After integration:
1. Test with Postman/cURL (3 tests above)
2. Verify logs show requestId, intent, actionTypes
3. Check that mutations update counts correctly
4. Proceed to recipe engine implementation
