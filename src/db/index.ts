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

function isLocalDev(): boolean {
  const meta = (import.meta as unknown as { env?: Record<string, unknown> }).env;
  return Boolean(meta?.DEV) && !meta?.PROD && process.env.NODE_ENV !== 'production';
}

function resolveDbConfig(): { url: string; authToken?: string } {
  const configured = readEnv('TURSO_DATABASE_URL');
  const allowRemoteDev = readEnv('USE_REMOTE_TURSO') === '1';
  // Prevent local `astro dev` from blocking on remote Turso WAN round-trips unless explicitly opted in.
  if (isLocalDev() && configured && !configured.startsWith('file:') && configured !== ':memory:' && !allowRemoteDev) {
    return { url: 'file:local.db' };
  }
  const url = configured || 'file:local.db';
  const authToken = url.startsWith('file:') || url === ':memory:' ? undefined : readEnv('TURSO_AUTH_TOKEN');
  return authToken ? { url, authToken } : { url };
}

const dbConfig = resolveDbConfig();

/** libSQL connection: a local SQLite file by default, Turso when the env vars are set. */
function makeClient(): Client {
  return createClient(dbConfig);
}

export const client = makeClient();
export const db = drizzle(client, { schema });

type GlobalReady = typeof globalThis & { __irzanoDbReady?: Map<string, Promise<void>> };
const readyByUrl = ((globalThis as GlobalReady).__irzanoDbReady ??= new Map<string, Promise<void>>());

async function bootstrap(): Promise<void> {
  if (dbConfig.url.startsWith('file:')) {
    await client.execute('PRAGMA journal_mode = WAL');
    await client.execute('PRAGMA synchronous = NORMAL');
    await client.execute('PRAGMA busy_timeout = 5000');
  }
  await client.execute('PRAGMA foreign_keys = ON').catch(() => {});
  await migrate(client);
}

/**
 * Ensures the schema exists; runs once per process (and persists across dev HMR via globalThis).
 * A rejected promise is cleared rather than cached so transient Turso blips recover cleanly.
 */
export function ensureReady(): Promise<void> {
  let pending = readyByUrl.get(dbConfig.url);
  if (!pending) {
    pending = bootstrap().catch((err: unknown) => {
      readyByUrl.delete(dbConfig.url);
      throw err;
    });
    readyByUrl.set(dbConfig.url, pending);
  }
  return pending;
}

export { schema };
