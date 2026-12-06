import { createClient, type Client } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from './migrate';
import * as schema from './schema';

/**
 * Reads a config var from Astro/Vite's `import.meta.env` (populated from `.env` in dev and inlined at
 * build) first, then `process.env` (production hosting vars). This module runs only in the Astro
 * runtime; standalone scripts create their own client.
 */
function readEnv(name: string): string | undefined {
  const meta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (meta?.[name] ?? process.env[name])?.trim() || undefined;
}

/** libSQL connection: a local SQLite file by default, Turso when the env vars are set. */
function makeClient(): Client {
  const url = readEnv('TURSO_DATABASE_URL') || 'file:local.db';
  const authToken = readEnv('TURSO_AUTH_TOKEN');
  return createClient(authToken ? { url, authToken } : { url });
}

export const client = makeClient();
export const db = drizzle(client, { schema });

let ready: Promise<void> | null = null;

/** Ensures the schema exists; runs once per process and is safe to await on every request. */
export function ensureReady(): Promise<void> {
  ready ??= migrate(client);
  return ready;
}

export { schema };
