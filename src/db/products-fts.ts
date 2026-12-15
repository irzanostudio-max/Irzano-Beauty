import type { Client } from '@libsql/client';
import { isFtsEnabled } from './migrate';

/**
 * Query side of the products_fts full-text index (built in src/db/migrate.ts).
 *
 * The semantics are defined by expandSearchTokens() in src/lib/search.ts and must not drift from it:
 * the query is a list of token groups, EVERY group must be satisfied (AND), and a group is satisfied by
 * ANY of its alternatives (OR). Both sides of the comparison are already folded and lowercased.
 */

/** A folded query as expandSearchTokens() produces it: groups of interchangeable alternatives. */
export type SearchTokenGroups = readonly (readonly string[])[];

/** Characters FTS5's unicode61 tokenizer can turn into a token. Anything else is a separator. */
const HAS_TOKEN_CHARS = /[\p{L}\p{N}]/u;

/**
 * One alternative as an FTS5 prefix phrase. Quoting is what makes multi-word alternatives ("eau de")
 * and alternatives holding separators ("d&g") safe: FTS5 tokenizes the phrase itself, so "d&g"* becomes
 * the adjacent pair d + g*, which is exactly how the blob stores it. Embedded quotes are doubled.
 */
function prefixPhrase(alternative: string): string | null {
  const cleaned = alternative.trim().replace(/"/g, '""');
  if (!cleaned || !HAS_TOKEN_CHARS.test(cleaned)) return null;
  return `"${cleaned}"*`;
}

/**
 * Maps token groups onto an FTS5 MATCH expression: `("a"* OR "b"*) AND ("c"*)`.
 *
 * Returns null when nothing can match — an empty query (every product qualifies, so the caller should
 * not filter at all) or a group whose alternatives all tokenize to nothing (no product can qualify).
 * The caller must tell those apart by checking whether `groups` was empty.
 */
export function ftsMatchExpression(groups: SearchTokenGroups): string | null {
  if (groups.length === 0) return null;
  const clauses: string[] = [];
  for (const alternatives of groups) {
    const phrases = alternatives.map(prefixPhrase).filter((p): p is string => p !== null);
    if (phrases.length === 0) return null; // Unsatisfiable group: the whole query matches nothing.
    clauses.push(`(${phrases.join(' OR ')})`);
  }
  return clauses.join(' AND ');
}

/** Relevance-ordered id lookup. product_id is UNINDEXED, so it is read straight off the index row. */
const SELECT_SQL = 'SELECT product_id FROM products_fts WHERE products_fts MATCH ? ORDER BY rank';

export interface FtsSearchOptions {
  /** Defaults to the shared libSQL client; tests pass their own. */
  client?: Client;
  /** Caps the result set. Omit for every match. */
  limit?: number;
}

/**
 * Product ids whose search text satisfies every token group, best match first.
 *
 * Returns null when the index cannot answer — FTS5 is unavailable, or the query is empty — which means
 * "no opinion, do not filter on this". An empty array means "matched nothing", which is a real answer.
 */
export async function ftsProductIds(
  groups: SearchTokenGroups,
  options: FtsSearchOptions = {},
): Promise<string[] | null> {
  if (!isFtsEnabled()) return null;
  if (groups.length === 0) return null;
  const match = ftsMatchExpression(groups);
  if (match === null) return [];

  // Imported lazily so this module stays side-effect free: importing it must not open a connection.
  const db = options.client ?? (await import('./index')).client;
  const limit = options.limit;
  const result =
    limit === undefined
      ? await db.execute({ sql: SELECT_SQL, args: [match] })
      : await db.execute({ sql: `${SELECT_SQL} LIMIT ?`, args: [match, limit] });
  return result.rows.map((row) => String(row.product_id));
}
