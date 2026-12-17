import { readdir, readFile } from "node:fs/promises";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "";
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() ?? "";
const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() ?? "";

if (accountId === "" || databaseId === "" || apiToken === "") {
  console.log("migrate: nothing to do");
  process.exit(0);
}

const files = (await readdir("migrations").catch(() => []))
  .filter((file) => file.endsWith(".sql"))
  .sort();

async function query(sql, params = []) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
    },
  );
  const body = await response.json().catch(() => null);
  const failed = body?.result?.find((item) => item.success === false);
  if (!response.ok || !body?.success || failed) {
    const message =
      failed?.error || body?.errors?.[0]?.message || `D1 request failed (${response.status})`;
    throw new Error(message);
  }
  return body.result?.[0]?.results ?? [];
}

await query(
  "create table if not exists schema_migrations (name text primary key, applied_at text not null default (datetime('now')))",
);
const done = new Set((await query("select name from schema_migrations")).map((row) => row.name));
for (const file of files.filter((name) => !done.has(name))) {
  await query(await readFile(`migrations/${file}`, "utf8"));
  await query("insert into schema_migrations (name) values (?)", [file]);
  console.log(`migrate: applied ${file}`);
}
