/**
 * Jest setup file
 * Runs before all tests to configure mocks and environment
 */

// Mock redis module (optional dependency)
jest.mock('redis', () => ({
  createClient: jest.fn(() => ({
    connect: jest.fn(),
    disconnect: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
  })),
}), { virtual: true });

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.TOPIC_GUARD_ENABLED = 'true';
process.env.MODERATION_ENABLED = 'true';

// Dummy Supabase credentials so config/env.ts passes zod validation when a
// suite imports the real env (no network calls are made with these in unit
// tests). Real integration tests gate on RUN_DB_INTEGRATION instead.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key';
// The OpenAI client throws at import without a key, so suites that load it
// would fail before any of their mocks apply.
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'test-openai-key';
