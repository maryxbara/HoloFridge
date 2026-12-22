# Expo App Entry Fix

## Issue
```
Unable to resolve "../../App" from "node_modules/expo/AppEntry.js"
```

## Solution

The `App.tsx` file exists, but Metro bundler cache might be stale. Try these steps:

### Step 1: Clear All Caches

```bash
cd frontend

# Clear Expo cache
rm -rf .expo

# Clear Metro bundler cache
rm -rf node_modules/.cache

# Clear watchman (if installed)
watchman watch-del-all 2>/dev/null || true

# Clear npm cache (optional)
npm cache clean --force
```

### Step 2: Restart Expo with Clean Cache

```bash
npx expo start --clear
```

### Step 3: If Still Not Working

**Option A: Verify App.tsx exists**
```bash
ls -la App.tsx
# Should show: -rw-r--r-- App.tsx
```

**Option B: Check package.json main entry**
```json
{
  "main": "index.js"
}
```

**Option C: Reinstall node_modules**
```bash
rm -rf node_modules
npm install
npx expo start --clear
```

**Option D: Check TypeScript compilation**
```bash
npx tsc --noEmit
# Should not show errors
```

### Step 4: Verify File Structure

Make sure you have:
```
frontend/
  ├── App.tsx          ✅ Must exist
  ├── index.js         ✅ Must exist
  ├── package.json     ✅ Must have "main": "index.js"
  └── app.config.ts    ✅ Must exist
```

### Step 5: Check index.js

Make sure `index.js` imports App correctly:
```javascript
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
```

## Common Causes

1. **Stale Metro cache** - Most common, fixed by `--clear`
2. **TypeScript compilation error** - Check with `tsc --noEmit`
3. **Missing node_modules** - Run `npm install`
4. **Wrong working directory** - Make sure you're in `frontend/` directory

## Quick Fix Command

```bash
cd frontend && \
rm -rf .expo node_modules/.cache && \
npx expo start --clear
```

---

**Status**: Try clearing cache first! ✅

