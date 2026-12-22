# Holo Fridge

**Not just a fridge app. A kitchen system.**

Holo knows what's in your fridge, what ends first and what to cook tonight. Recipes, a smart shopping list, an AI assistant and voice, in 15 languages, on iOS, Android and the web.

[holofridge.com](https://holofridge.com) · [Case study](https://lumariagency.com/cv) · Built by [Mariia Baranauskas](https://www.linkedin.com/in/mariia-baranauskas-4a59aa457)

---

## What it does

- **Fridge, freezer and pantry** — add products by photo, barcode, receipt or voice; Holo tracks what expires first.
- **4,600+ recipes** — our own library, each with its own photo, kcal and step-by-step cooking mode.
- **Ask Holo anything** — an assistant chat for recipes, meal plans and advice, by text or voice.
- **Voice** — say "two bananas, a carton of milk and three eggs" and review it before it lands in the list. Voice powered by ElevenLabs.
- **Shopping list and budget** — from recipe to list, with savings tracked week by week.
- **LEGRAM Coach** — trainers plan meals in LEGRAM, clients cook them at home in Holo. Two products, one system.

## Stack

| Layer | Technology |
|---|---|
| App | React Native, Expo, TypeScript |
| Data and auth | Supabase (Postgres, RLS, Storage) |
| Backend | Node.js on Render, Redis |
| AI | ElevenLabs (voice), OpenAI, Gemini, Groq, behind consent gates, usage limits and fallbacks |
| Quality | Sentry, Jest |
| Release | EAS Build and Submit, App Store and Google Play |
| Languages | 15: EN, UA, PL, LT, DE, ES, FR, IT, PT, NL, DA, SV, FI, RO, RU |

## Repository

```
frontend/   Expo app: screens, components, navigation, i18n, assets
backend/    Node.js API: AI routes, nutrition, recipes, tests
```

This is a public showcase copy of the source. Environment files, store credentials and database migrations are kept private.

## Run locally

```bash
cd frontend && npm install && npx expo start
cd backend && npm install && npm run dev
```

Both need their own `.env` files (see `.env.example` in the private repo).

---

Designed, built and shipped end to end by **Mariia Baranauskas** · [LUMARI Agency](https://lumariagency.com)
