/**
 * Prisma client singleton.
 *
 * A single PrismaClient is reused process-wide so we don't open a new Postgres
 * connection pool per request (which would exhaust the DB at scale). The client
 * is created lazily on first use, so importing this module (e.g. to wire up
 * graceful shutdown) never connects and never crashes startup if DATABASE_URL
 * is unset — code paths that only use supabase-js are unaffected.
 *
 * Connection string: DATABASE_URL must point at the transaction-mode pooler
 * (`*-pooler.supabase.com:6543/...?pgbouncer=true`). DIRECT_URL (session-mode,
 * port 5432) is only used by `prisma migrate` / `prisma db pull`.
 */

import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Get the shared PrismaClient, creating it on first call. */
export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({ log: ['warn', 'error'] });
  }
  return globalForPrisma.prisma;
}

/**
 * Disconnect on shutdown. No-op if the client was never created (so it won't
 * force a connection just to tear one down).
 */
export async function disconnectPrisma(): Promise<void> {
  if (globalForPrisma.prisma) {
    await globalForPrisma.prisma.$disconnect();
  }
}
