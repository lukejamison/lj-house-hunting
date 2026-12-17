import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const onVercel = process.env.VERCEL === "1";

// On globalThis, not in module variables: Next.js can load this module more
// than once, and each copy must share one database.
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
};

export class DatabaseConfigError extends Error {
  constructor() {
    super(
      "Connect a Postgres database to save houses. On Vercel, add the Neon integration and redeploy.",
    );
    this.name = "DatabaseConfigError";
  }
}

export function storageKind(): "postgres" | "local" {
  return databaseUrl !== "" ? "postgres" : "local";
}

function isBuilding(): boolean {
  return (
    process.env.npm_lifecycle_event === "build" ||
    process.env.NEXT_PHASE === "phase-production-build"
  );
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    if (!cache.dbPool) {
      const pool = new pg.Pool({
        connectionString: databaseUrl,
        max: onVercel ? 1 : 5,
        idleTimeoutMillis: 5_000,
        connectionTimeoutMillis: 10_000,
      });
      pool.on("error", () => {
        console.error("Database pool error");
      });
      if (onVercel) {
        const { attachDatabasePool } = await import("@vercel/functions");
        attachDatabasePool(pool);
      }
      cache.dbPool = pool;
    }
    return (await cache.dbPool.query(text, params)).rows as T[];
  }

  // A hosted deploy without DATABASE_URL cannot keep houses: the disk is wiped
  // on restart. Local development uses PGlite instead.
  if ((published || onVercel) && !isBuilding()) {
    throw new DatabaseConfigError();
  }

  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  // Two processes writing one PGlite folder corrupt it, and production builds
  // run several workers, so production builds and servers get a fresh
  // in-memory database.
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map(
        (row) => row.name,
      ),
    );
    const files = (await readdir("migrations").catch(() => []))
      .filter((file) => file.endsWith(".sql"))
      .sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
