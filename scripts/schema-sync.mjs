/**
 * Schema reconciliation, shared by the runtime migration (`src/db/migrate.ts`) and the seed script
 * (`scripts/seed-db.mjs`).
 *
 * These two used to carry separate copies of the same logic, and they drifted: the seed script
 * omitted the full-text index entirely, so a freshly seeded database had `search_blob` populated
 * but no `products_fts` table. Plain ESM so the `.mjs` seed script can import it; TypeScript reads
 * the JSDoc below for types.
 *
 * Callers pass the contents of `src/db/schema.sql`, because the runtime imports it with `?raw`
 * while the seed script reads it from disk.
 */

import { createHash } from 'node:crypto';

/** @typedef {import('@libsql/client').Client} Client */
/** @typedef {{ name: string, definition: string }} ColumnSpec */

/** Splits schema.sql into executable statements. Comments first: they can contain a `;`. */
export function parseStatements(schemaSql) {
  return schemaSql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** `CREATE TABLE` statements; these must run before anything that references a column. */
export const isCreateTable = (sql) => /^CREATE\s+TABLE\b/i.test(sql);

/** Splits a comma-separated SQL list, ignoring commas nested in parentheses or string literals. */
function splitTopLevel(body) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = '';
  for (const ch of body) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
    } else if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const TABLE_CONSTRAINTS = /^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT)\b/i;

/**
 * The columns schema.sql declares per table, derived from its `CREATE TABLE` statements so the
 * additive-migration path cannot drift from the single source of truth the way a hand-kept list does.
 *
 * @param {string} schemaSql
 * @returns {Map<string, ColumnSpec[]>}
 */
export function declaredColumns(schemaSql) {
  return new Map(
    parseStatements(schemaSql)
      .filter(isCreateTable)
      .flatMap((sql) => {
        const match = /^CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(\w+)\s*\(([\s\S]*)\)\s*$/i.exec(sql);
        if (!match) return [];
        const columns = splitTopLevel(match[2])
          .filter((part) => !TABLE_CONSTRAINTS.test(part))
          .map((definition) => ({ name: definition.split(/\s+/)[0], definition }));
        return [[match[1].toLowerCase(), columns]];
      }),
  );
}

/**
 * `ALTER TABLE ... ADD COLUMN` for every column an existing table is missing, for databases created
 * before a column was added. Tables that do not exist yet are skipped — `CREATE TABLE` has already
 * built those with every column.
 *
 * SQLite cannot add a NOT NULL column without a default, nor a UNIQUE one, so those are skipped
 * rather than attempted; none exist in this schema today, and the guard keeps a future one from
 * breaking every request instead of just being absent.
 *
 * @param {Client} client
 * @param {string} schemaSql
 * @returns {Promise<string[]>} the columns added, as `table.column`
 */
export async function addMissingColumns(client, schemaSql) {
  const declared = [...declaredColumns(schemaSql)];
  const added = [];
  if (declared.length === 0) return added;
  const infos = await client.batch(
    declared.map(([table]) => `PRAGMA table_info(${table})`),
    'read',
  );
  for (let i = 0; i < declared.length; i++) {
    const [table, columns] = declared[i];
    const info = infos[i];
    if (!info || info.rows.length === 0) continue;
    const present = new Set(info.rows.map((row) => String(row.name).toLowerCase()));
    for (const column of columns) {
      if (present.has(column.name.toLowerCase())) continue;
      const notNullNoDefault =
        /\bNOT\s+NULL\b/i.test(column.definition) && !/\bDEFAULT\b/i.test(column.definition);
      if (notNullNoDefault || /\bUNIQUE\b/i.test(column.definition)) continue;
      try {
        await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column.definition}`);
        added.push(`${table}.${column.name}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!/duplicate column/i.test(msg)) throw err;
      }
    }
  }
  return added;
}

/**
 * Full-text index over products.search_blob. It lives here rather than in schema.sql because the
 * trigger bodies contain semicolons, which the `split(';')` loader would tear into invalid
 * fragments, and because FTS5 is an optional SQLite module, so these must run guarded.
 */
export const FTS_STATEMENTS = [
  `CREATE VIRTUAL TABLE IF NOT EXISTS products_fts USING fts5(
     product_id UNINDEXED,
     search_blob,
     tokenize = 'unicode61 remove_diacritics 2'
   )`,
  `CREATE TRIGGER IF NOT EXISTS products_fts_insert AFTER INSERT ON products BEGIN
     INSERT INTO products_fts (product_id, search_blob) VALUES (new.id, new.search_blob);
   END`,
  `CREATE TRIGGER IF NOT EXISTS products_fts_update AFTER UPDATE OF search_blob ON products BEGIN
     DELETE FROM products_fts WHERE product_id = old.id;
     INSERT INTO products_fts (product_id, search_blob) VALUES (new.id, new.search_blob);
   END`,
  `CREATE TRIGGER IF NOT EXISTS products_fts_delete AFTER DELETE ON products BEGIN
     DELETE FROM products_fts WHERE product_id = old.id;
   END`,
  // Backfill for databases whose products table predates the index. Idempotent by construction: a
  // product already in the index is skipped, so a second run inserts nothing.
  `INSERT INTO products_fts (product_id, search_blob)
   SELECT p.id, p.search_blob FROM products p
   WHERE NOT EXISTS (SELECT 1 FROM products_fts f WHERE f.product_id = p.id)`,
];

/**
 * Builds the full-text index, degrading quietly on any failure.
 *
 * The index is an optimisation with a complete fallback behind it, so no FTS5 problem — a libSQL
 * build without the module, a read-only replica, a token that cannot create a virtual table — is
 * worth failing the migration for. Search gets slower; the site stays up.
 *
 * @param {Client} client
 * @returns {Promise<boolean>} whether the index is usable
 */
export async function migrateFts(client) {
  try {
    for (const sql of FTS_STATEMENTS) await client.execute(sql);
    return true;
  } catch {
    return false;
  }
}

/**
 * The whole bootstrap, in the one order that works.
 *
 * `CREATE TABLE IF NOT EXISTS` is a no-op on a table that already exists, so a column added to
 * schema.sql never reaches an existing database — and an index or FTS5 table over that column then
 * fails with "no such column", which through `ensureReady()` takes down every request. Tables
 * first, then the missing columns, then everything that depends on them.
 *
 * @param {Client} client
 * @param {string} schemaSql
 * @returns {Promise<{ added: string[], fts: boolean }>}
 */
const DATA_MIGRATION_VERSION = 'v2-source-studio';

function computeSchemaHash(schemaSql) {
  return createHash('sha256')
    .update(schemaSql + '\n' + FTS_STATEMENTS.join('\n') + '\n' + DATA_MIGRATION_VERSION)
    .digest('hex')
    .slice(0, 24);
}

export async function syncSchema(client, schemaSql) {
  const targetHash = computeSchemaHash(schemaSql);
  try {
    const check = await client.execute({
      sql: "SELECT value FROM settings WHERE key = '__schema_hash'",
      args: [],
    });
    const stored = check.rows[0]?.value ? String(check.rows[0].value) : '';
    if (stored === `${targetHash}:1` || stored === `${targetHash}:0`) {
      return { added: [], fts: stored.endsWith(':1') };
    }
  } catch {
    // Fresh or pre-settings DB: fall through to full sync.
  }
  const statements = parseStatements(schemaSql);
  const createTables = statements.filter(isCreateTable);
  const otherStatements = statements.filter((sql) => !isCreateTable(sql));
  if (createTables.length > 0) await client.batch(createTables, 'write');
  const added = await addMissingColumns(client, schemaSql);
  if (otherStatements.length > 0) await client.batch(otherStatements, 'write');
  // Normalize legacy product source label so DB rows are owned exclusively by the studio/Turso app.
  try {
    await client.execute({
      sql: "UPDATE products SET source = 'studio' WHERE source = 'vault'",
      args: [],
    });
  } catch {
    // Table absent or read-only replica: ignore.
  }
  const fts = await migrateFts(client);
  try {
    await client.execute({
      sql: "INSERT INTO settings (key, value, updated_at) VALUES ('__schema_hash', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at=excluded.updated_at",
      args: [`${targetHash}:${fts ? '1' : '0'}`, Date.now()],
    });
  } catch {
    // Read-only DB or replica: ignore marker persistence.
  }
  return { added, fts };
}
