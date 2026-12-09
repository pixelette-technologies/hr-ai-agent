import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type QueryResult, type QueryResultRow } from "pg";

export type Sql = {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<T>>;
};

const transaction = new AsyncLocalStorage<Sql>();

const holders = globalThis as typeof globalThis & {
  __hrDashboardPool?: Pool;
};

function getPool(): Pool {
  if (!holders.__hrDashboardPool) {
    const connectionString = process.env.DATABASE_URL?.replace(
      "sslmode=require",
      "sslmode=verify-full",
    );
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set");
    }
    holders.__hrDashboardPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
    });
  }
  return holders.__hrDashboardPool;
}

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

export function assertExecutable(sql: string): void {
  const cleaned = stripComments(sql);
  for (const statement of cleaned.split(";")) {
    const keyword = /^\s*(?:\(\s*)*([a-z]+)/i.exec(statement)?.[1]?.toLowerCase();
    if (
      keyword === "delete" ||
      keyword === "truncate" ||
      keyword === "drop" ||
      keyword === "alter"
    ) {
      throw new Error("This connection cannot delete or change schema");
    }
  }
  if (/\bdelete\s+from\b/i.test(cleaned)) {
    throw new Error("This connection cannot delete rows");
  }
  if (/\bupdate\s+(audit_log|attendance_corrections)\b/i.test(cleaned)) {
    throw new Error("This connection cannot update append-only rows");
  }
}

export async function endPool(): Promise<void> {
  const pool = holders.__hrDashboardPool;
  if (!pool) {
    return;
  }
  holders.__hrDashboardPool = undefined;
  await pool.end();
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: readonly unknown[],
): Promise<QueryResult<T>> {
  const current = transaction.getStore();
  if (current) {
    return current.query<T>(text, values);
  }
  assertExecutable(text);
  return getPool().query<T>(text, values as never[]);
}

export async function withTransaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
  if (transaction.getStore()) {
    throw new Error("Transactions do not nest");
  }
  const client = await getPool().connect();
  const tx: Sql = {
    query(text, values) {
      assertExecutable(text);
      return client.query(text, values as never[]);
    },
  };
  try {
    await client.query("begin");
    const result = await transaction.run(tx, () => fn(tx));
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // The original error is the one the caller needs.
    }
    throw error;
  } finally {
    client.release();
  }
}
