# Imports to Add to holoChatController.ts

Add these imports at the top of the file (around line 15-23):

```typescript
import { routeIntent as routeIntentAI } from "../services/holoIntentRouter.js";
import { routeIntent, type IntentMatch } from "../services/holoChatIntentRouter.js";
import { executeAction } from "../services/holoChatActionExecutor.js";
import { buildResponse } from "../services/holoChatResponseBuilder.js";
```

**Note:** The first import (`routeIntentAI`) renames the existing AI-based router to avoid conflicts. The new deterministic router is imported as `routeIntent`.

**Current imports (line 15):**
```typescript
import { routeIntent } from "../services/holoIntentRouter.js";
```

**Replace with:**
```typescript
import { routeIntent as routeIntentAI } from "../services/holoIntentRouter.js";
import { routeIntent, type IntentMatch } from "../services/holoChatIntentRouter.js";
import { executeAction } from "../services/holoChatActionExecutor.js";
import { buildResponse } from "../services/holoChatResponseBuilder.js";
```

The `buildContextSnapshot` and `HoloChatContext` imports should already be present (line 23).
