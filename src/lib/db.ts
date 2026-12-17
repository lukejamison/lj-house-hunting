import { mkdirSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "";
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() ?? "";
const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() ?? "";
const d1Ready = accountId !== "" && databaseId !== "" && apiToken !== "";

const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const onVercel = process.env.VERCEL === "1";

const cache = globalThis as unknown as {
  localDb?: DatabaseSync;
  migrated?: Promise<void>;
};

export class DatabaseConfigError extends Error {
  constructor() {
    super(
      "Houses aren't saved on this deploy yet. In the Vercel project, add CLOUDFLARE_API_TOKEN (a Cloudflare token with D1 Edit) and redeploy.",
    );
    this.name = "DatabaseConfigError";
  }
}

export function storageKind(): "d1" | "local" {
  return d1Ready ? "d1" : "local";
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
  if (d1Ready) {
    await ensureMigrations();
    return d1Query<T>(text, params);
  }

  if ((published || onVercel) && !isBuilding()) {
    throw new DatabaseConfigError();
  }

  await ensureMigrations();
  const statement = localDb().prepare(text);
  return statement.all(...bind(params)) as T[];
}

async function ensureMigrations(): Promise<void> {
  cache.migrated ??= applyMigrations().catch((error: unknown) => {
    cache.migrated = undefined;
    throw error;
  });
  await cache.migrated;
}

async function applyMigrations(): Promise<void> {
  await sqlRaw(
    "create table if not exists schema_migrations (name text primary key, applied_at text not null default (datetime('now')))",
  );
  const done = new Set(
    (await sqlRaw<{ name: string }>("select name from schema_migrations")).map((row) => row.name),
  );
  const files = (await readdir("migrations").catch(() => []))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files.filter((name) => !done.has(name))) {
    const migration = await readFile(`migrations/${file}`, "utf8");
    if (d1Ready) await d1Query(migration, []);
    else localDb().exec(migration);
    await sqlRaw("insert into schema_migrations (name) values (?)", [file]);
  }
}

async function sqlRaw<T>(text: string, params: unknown[] = []): Promise<T[]> {
  if (d1Ready) return d1Query<T>(text, params);
  const statement = localDb().prepare(text);
  return statement.all(...bind(params)) as T[];
}

function bind(params: unknown[]): SQLInputValue[] {
  return params.map((value) => {
    if (value == null) return null;
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
      return value;
    }
    if (value instanceof Uint8Array) return value;
    return String(value);
  });
}

function localDb(): DatabaseSync {
  if (!cache.localDb) {
    mkdirSync(".data", { recursive: true });
    const db = new DatabaseSync(".data/shortlist.sqlite");
    db.exec("pragma busy_timeout = 5000");
    cache.localDb = db;
  }
  return cache.localDb;
}

type D1Response<T> = {
  success?: boolean;
  errors?: { message?: string }[];
  result?: { results?: T[]; success?: boolean; error?: string }[];
};

async function d1Query<T>(text: string, params: unknown[]): Promise<T[]> {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql: text, params }),
    },
  );
  const body = (await response.json().catch(() => null)) as D1Response<T> | null;
  const failed = body?.result?.find((item) => item.success === false);
  if (!response.ok || !body?.success || failed) {
    const message =
      failed?.error || body?.errors?.[0]?.message || `Cloudflare D1 rejected the query (${response.status}).`;
    throw new Error(message);
  }
  return body.result?.[0]?.results ?? [];
}
