# Backend Scripts

## Seed Example Users

This script creates example user accounts in the database that serve as inspiration for other users in the social feed.

### Usage

```bash
cd backend
npm run seed:examples
```

### What it does

1. Creates 5 example user accounts in Supabase Auth
2. Creates corresponding user profiles in the `users` table
3. Adds example inventory items for each user
4. Creates shared fridge posts for each user
5. Sets personality traits for GPT responses

### Example Users

- **chefmaria** - Maria Rodriguez - Professional chef with gourmet ingredients (personality: inspired)
- **healthylife** - Alex Chen - Plant-based lifestyle enthusiast (personality: caring)
- **momofthree** - Sarah Johnson - Family-friendly fridge organization (personality: happy)
- **minimalistmike** - Michael Park - Minimalist setup (personality: serious)
- **worldchef** - Priya Sharma - International cuisine enthusiast (personality: inspired)

### Requirements

- Backend `.env` file must have `SUPABASE_SERVICE_ROLE_KEY` configured
- Supabase project must have all migrations applied
- Script is idempotent - safe to run multiple times

### Notes

- Example users use email addresses ending in `@holofridge.example`
- All example users have `is_public: true` so they appear in the social feed
- The script skips users that already exist
- Example users have personality traits for GPT-powered messaging

## Daily Posts Scheduler

Creates daily posts from example users to keep the feed active.

### Usage

```bash
cd backend
npm run posts:daily
```

### Automatic Scheduling

The daily posts scheduler runs automatically when the backend server starts (if `ENABLE_DAILY_POSTS` is not set to `false`). It will:

1. Run once per day at 9 AM
2. Create new posts for all example users
3. Update their fridge shares with new content

### Manual Execution

You can also run it manually:

```bash
npm run posts:daily
```

### What it does

- Updates fridge shares for all example users
- Uses randomized post templates specific to each user
- Updates item counts and category counts based on current inventory
- Rotates through different fridge images

### Disabling Automatic Posts

Set `ENABLE_DAILY_POSTS=false` in your `.env` file to disable automatic daily posts.
