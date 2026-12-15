import { attachDatabasePool } from "@vercel/functions";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

export class DatabaseConfigurationError extends Error {
  constructor() {
    super("DATABASE_URL is not configured.");
    this.name = "DatabaseConfigurationError";
  }
}

// One client (and one small connection pool) per server instance. Nothing
// connects until the first query, so the Next.js build works without a database.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPool(connectionString: string) {
  const pool = new Pool({
    connectionString,
    // Vercel runs many instances at once; keep each one's share small so they
    // don't use up the database's connection limit together.
    max: 5,
    // Close idle connections quickly, before the database or its proxy drops
    // them, so a reused instance never picks up a dead connection.
    idleTimeoutMillis: 5_000,
    // Fail fast with a clear error instead of hanging the request.
    connectionTimeoutMillis: 10_000,
  });
  // An idle connection the server closes emits "error" on the pool. Without a
  // listener Node treats it as unhandled and the whole function crashes.
  pool.on("error", (error) => console.error("Database pool error:", error.message));
  // Lets Vercel close idle connections before it suspends the instance.
  attachDatabasePool(pool);
  return pool;
}

export function getPrisma(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new DatabaseConfigurationError();
  }

  const client = new PrismaClient({ adapter: new PrismaPg(createPool(connectionString)) });
  globalForPrisma.prisma = client;
  return client;
}
