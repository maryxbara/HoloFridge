# 🌿 Holo Fridge v2.1

A premium, production-grade mobile app for tracking your fridge inventory, reducing food waste, and getting AI-powered recipe suggestions. Built with Expo React Native (iOS/Android/Web), Express backend, and Supabase.

## 🎯 Features

- **Smart Inventory Tracking**: Track items in fridge, freezer, pantry, and long-term storage
- **Expiration Management**: Automatic use-first scoring and expiration alerts
- **AI Recipe Generation**: Get recipes based on what's in your fridge
- **Shopping Lists**: Intelligent shopping lists organized by aisle
- **Holo Assistant**: 3D holographic assistant with voice and chat
- **Multi-language Support**: 10 languages (UA, EN, RO, PL, DE, ES, IT, FR, RU, LT)
- **Premium Design**: Glassmorphism, smooth animations, and Apple-level attention to detail

## 📁 Monorepo Structure

```
holo-fridge/
├── design/              # Design system and screen specifications
├── frontend/            # Expo React Native app
│   ├── src/
│   │   ├── navigation/  # React Navigation setup
│   │   ├── screens/     # All app screens
│   │   ├── components/  # UI components + Holo avatar
│   │   ├── store/       # Zustand state management
│   │   ├── services/    # Supabase + API clients
│   │   ├── theme/       # Design tokens
│   │   ├── i18n/        # Internationalization
│   │   └── assets/      # Images, fonts, 3D models
├── backend/             # Express + TypeScript API
│   └── src/
│       ├── routes/      # API routes
│       ├── controllers/ # Route handlers
│       ├── services/    # Business logic (AI, recipes, chat)
│       └── middlewares/ # Auth, error handling
└── supabase/            # Database migrations and RLS policies
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ and npm
- Expo CLI (`npm install -g expo-cli`)
- Supabase account
- (Optional) OpenAI API key for AI features
- (Optional) Google Cloud Vision API for OCR

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd holo-fridge
   ```

2. **Install frontend dependencies**
   ```bash
   cd frontend
   npm install
   ```

3. **Install backend dependencies**
   ```bash
   cd ../backend
   npm install
   ```

4. **Set up environment variables**

   **Frontend** (`frontend/.env`):
   ```env
   EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   EXPO_PUBLIC_API_URL=http://localhost:3000
   ```

   **Backend** (`backend/.env`):
   ```env
   PORT=3000
   NODE_ENV=development
   SUPABASE_URL=your_supabase_url
   SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
   OPENAI_API_KEY=your_openai_api_key
   CORS_ORIGIN=http://localhost:8081
   
   # Logging (optional)
   LOG_LEVEL=info  # debug, info, warn, error
   
   # Sentry Error Monitoring (optional)
   SENTRY_DSN=your-sentry-dsn
   SENTRY_ENVIRONMENT=development
   SENTRY_RELEASE=1.0.0
   ```
   
   **Frontend** (`frontend/.env` - additional variables):
   ```env
   # Sentry Error Monitoring (optional)
   EXPO_PUBLIC_SENTRY_DSN=your-sentry-dsn
   EXPO_PUBLIC_SENTRY_ENVIRONMENT=development
   EXPO_PUBLIC_SENTRY_RELEASE=1.0.0
   EXPO_PUBLIC_SENTRY_ENABLE_DEV=false  # Set to true to enable in dev
   ```

5. **Set up Supabase database**

   Run the migrations in `supabase/migrations/`:
   - `001_initial_schema.sql` - Creates all tables
   - `002_rls_policies.sql` - Sets up Row-Level Security
   - `003_privacy_and_social.sql` - Privacy and social features

   You can run these in the Supabase SQL Editor or using the Supabase CLI.

6. **Configure Supabase Authentication**

   In your Supabase Dashboard > Authentication:

   **URL Configuration:**
   - **Site URL**: `https://holofridge.com`
   - **Redirect URLs** (add all of these):
     - `https://holofridge.com/auth/callback` (for web production)
     - `holo-fridge://auth/callback` (for native iOS/Android)
     - `http://localhost:8081/auth/callback` (for local development web)

   **OAuth Providers:**
   - Go to **Authentication > Providers**
   - Enable **Apple** and configure:
     - Client ID
     - Client Secret
     - (iOS) Service ID
   - Enable **Google** and configure:
     - Client ID
     - Client Secret

   **Email Authentication:**
   - Email provider is enabled by default
   - Configure email templates in **Authentication > Email Templates** if needed
   - **Optional**: To allow users to sign in immediately without email confirmation:
     - Go to **Authentication > Settings**
     - Disable **"Enable email confirmations"**
     - This allows users to sign in right after creating an account

6. **Add assets**

   Place the following assets in `frontend/src/assets/`:
   - `logo.png` - App logo (recommended: 1024x1024px)
   - `3d/holo.glb` - 3D Holo model (Draco compressed, < 10MB, ≤ 30k triangles)

   **Note**: If assets are missing, the app will use placeholder emojis.

## 🏃 Running the App

### Frontend (Expo)

```bash
cd frontend
npx expo start
```

Then:
- Press `i` for iOS simulator
- Press `a` for Android emulator
- Press `w` for web browser
- Scan QR code with Expo Go app on your device

### Backend (Express)

```bash
cd backend
npm run dev
```

The backend will run on `http://localhost:3000`.

## 📱 Platform Support

- ✅ **iOS**: Full support via Expo
- ✅ **Android**: Full support via Expo
- ✅ **Web**: Development preview via Expo Web (some native features have fallbacks)

### Web Fallbacks

The app gracefully handles web limitations:
- **Camera**: Shows message "Camera not available in browser preview"
- **Microphone**: Shows message "Voice input not supported in browser preview"
- **3D Holo**: Falls back to static illustration if WebGL unavailable
- **Notifications**: Shows message "Notifications available only on mobile"

## 🎨 Design System

See `design/DesignSystem.md` for complete design tokens:
- Colors (Deep Turquoise, Mint, Glow Turquoise)
- Typography (Inter font family)
- Spacing (4px scale)
- Components (Buttons, Cards, etc.)
- Motion (Soft, slow, breathing animations)

## 🗄️ Database Schema

The app uses Supabase with the following main tables:
- `users` - User profiles
- `user_settings` - User preferences
- `inventory_items` - Fridge/pantry items
- `shopping_lists` - Shopping lists
- `shopping_list_items` - Shopping list items
- `recipes` - AI-generated recipes
- `chat_messages` - Holo chat history
- `price_book` - Price tracking (optional)

All tables have Row-Level Security (RLS) enabled to ensure users only see their own data.

## 🔧 Tech Stack

### Frontend
- **Expo SDK 51** - React Native framework
- **React Navigation** - Stack + Bottom tabs navigation
- **Zustand** - State management
- **Supabase JS** - Database and auth
- **react-i18next** - Internationalization
- **React Native Reanimated** - Animations
- **expo-three** - 3D rendering (for Holo avatar)

### Backend
- **Express** - Web framework
- **TypeScript** - Type safety
- **Supabase** - Database client
- **OpenAI** - GPT for recipes and chat
- **Google Cloud Vision** - OCR (optional)
- **Pino** - Structured logging
- **Sentry** - Error monitoring and tracking

## 📚 Documentation

Additional documentation is available in the `docs/` directory:

- **[ARCHITECTURE.md](./docs/ARCHITECTURE.md)** - System architecture overview
- **[CACHE_STRATEGY.md](./docs/CACHE_STRATEGY.md)** - Caching implementation details
- **[LOGGING.md](./docs/LOGGING.md)** - Logging guidelines and best practices
- **[ERROR_HANDLING.md](./docs/ERROR_HANDLING.md)** - Error handling patterns

## 📝 Development Notes

### Adding New Screens

1. Create screen component in `frontend/src/screens/`
2. Add route to navigation in `frontend/src/navigation/RootNavigator.tsx`
3. Add translations to `frontend/src/i18n/locales/`

### Adding New API Routes

1. Create route file in `backend/src/routes/`
2. Create controller in `backend/src/controllers/`
3. Add service logic in `backend/src/services/`
4. Register route in `backend/src/server.ts`

### 3D Holo Model

The Holo avatar requires a `.glb` file:
- Format: GLB (binary glTF)
- Compression: Draco recommended
- Size: < 10MB
- Polycount: ≤ 30k triangles
- Animations: Idle breathing (4-6s loop), Talking (triggered during TTS)

Place the model at `frontend/src/assets/3d/holo.glb`.

## 🐛 Troubleshooting

### Expo Web crashes
- Ensure all native modules have platform checks
- Check browser console for errors
- Some features (camera, mic) are mobile-only

### Supabase connection issues
- Verify `.env` variables are set correctly
- Check Supabase project is active
- Ensure RLS policies are applied

### Backend API errors
- Check backend logs
- Verify OpenAI API key is set (if using AI features)
- Ensure CORS is configured correctly

## 📄 License

[Add your license here]

## 🙏 Credits

Built with care for reducing food waste and helping people live more consciously.

---

**Holo Fridge v2.1** - Your smart, caring kitchen companion 🌿

