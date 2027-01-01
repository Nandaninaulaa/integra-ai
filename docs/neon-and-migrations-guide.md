# Neon Serverless Transactions and Drizzle Migrations

This guide covers how Integra.AI configures the Neon serverless PostgreSQL driver for interactive transactions, how SQL migrations under `drizzle/` are numbered and ordered, and how to troubleshoot common local database errors.

It is based on [`src/db/index.ts`](../src/db/index.ts), [`drizzle.config.ts`](../drizzle.config.ts), [`package.json`](../package.json), the SQL files in `drizzle/`, and [`src/modules/webhooks/__tests__/db-driver.test.ts`](../src/modules/webhooks/__tests__/db-driver.test.ts).

## Neon serverless driver and interactive transactions

[`src/db/index.ts`](../src/db/index.ts) initializes the shared Drizzle client using `drizzle-orm/neon-serverless` and calls `configureNeonServerless()` when `src/db/index.ts` loads:

```ts
neonConfig.poolQueryViaFetch = true;

const nativeWs =
  options && "globalWebSocket" in options
    ? options.globalWebSocket
    : globalThis.WebSocket;

if (typeof nativeWs === "undefined") {
  neonConfig.webSocketConstructor =
    options?.fallbackWebSocket ??
    (ws as unknown as typeof neonConfig.webSocketConstructor);
} else {
  neonConfig.webSocketConstructor = undefined;
}
```

This configuration gives you two transport paths on the same `db` export:

- **Standalone queries:** `neonConfig.poolQueryViaFetch = true` keeps regular single-statement queries going over HTTP fetch.
- **Interactive transactions (`db.transaction(...)`):** Neon requires WebSockets for interactive transactions.
  - On **Node 22+** (`package.json` declares `"node": ">=22.22.0"`), `globalThis.WebSocket` exists, so `neonConfig.webSocketConstructor` is set to `undefined` to use the native runtime WebSocket.
  - On **Node 20**, where `globalThis.WebSocket` is `undefined`, `configureNeonServerless()` falls back to the `ws` package.

### Verifying driver compatibility

Run the driver compatibility unit test (it mocks HTTP fetch and WebSockets and does not require a live database):

```bash
npx tsx --test src/modules/webhooks/__tests__/db-driver.test.ts
```

## Drizzle migration ordering and choosing the next prefix

SQL migration files live in `drizzle/`. As of this writing, the directory contains:

| File | Notes |
| --- | --- |
| `0000_add_agent_voice.sql` | Initial agent voice column |
| `0001_webhook_events.sql` | Webhook event deduplication table |
| `0002_meeting_decision_items.sql` | Decision items and questions (historical `0002_*` collision) |
| `0002_meetings_scheduled_at.sql` | Scheduled meeting timestamp column (historical `0002_*` collision) |
| `0002_preserve_meetings.sql` | Preserve meetings on agent deletion (historical `0002_*` collision) |
| `0003_meeting_tasks.sql` | Meeting tasks |
| `0004_media_access_policies.sql` | Media access policies and audit logs |
| `0005_meeting_risks.sql` | Meeting risks and alerts |
| `0006_webhook_subscriptions.sql` | Outbound webhook subscriptions |
| `0007_retention_deletion.sql` | Retention policies and deletion audit |
| `0008_pii_redaction_preferences.sql` | PII redaction preferences |
| `0009_ask_ai_rate_limits.sql` | Per-user/meeting Ask AI rate limits |
| `0010_auth_rate_limit.sql` | Authentication rate-limit table |
| `0011_email_notification_preferences.sql` | Email notification preferences |

> **Note:** Three historical migrations share the `0002_*` prefix. Do not rename or delete them, and do not introduce new prefix collisions.

### Choosing the next migration prefix

The next available migration prefix is currently **`0012+`** (for example, `0012_short_snake_case_description.sql`).

When adding a new SQL migration:

1. Pull or fetch the latest `main` branch and inspect `drizzle/` first.
2. Increment the highest existing 4-digit prefix by 1 (do not fill gaps or reuse an existing prefix).
3. Use a concise `snake_case` name after the prefix.
4. Keep SQL migrations idempotent where appropriate (for example, `IF NOT EXISTS` / `IF EXISTS` guards) so re-running them on partially migrated development databases is safer.
5. Keep [`src/db/schema.ts`](../src/db/schema.ts) in sync with your SQL migration.
6. If another PR merges a migration with your prefix before yours lands, rebase onto `main` and renumber your file to the next free prefix before merging.

## Running Drizzle CLI locally

[`drizzle.config.ts`](../drizzle.config.ts) imports `dotenv/config`, which loads `.env` by default rather than Next.js's `.env.local`. Pass `DATABASE_URL` in your shell when running `npm run db:push` or `npm run db:studio` against a **development** Neon database:

**Windows PowerShell**

```powershell
$env:DATABASE_URL = "postgresql://DEV_USER:DEV_PASSWORD@DEV_HOST/DEV_DATABASE?sslmode=require"
npm run db:push
npm run db:studio
```

**macOS / Linux**

```bash
DATABASE_URL="postgresql://DEV_USER:DEV_PASSWORD@DEV_HOST/DEV_DATABASE?sslmode=require" npm run db:push
DATABASE_URL="postgresql://DEV_USER:DEV_PASSWORD@DEV_HOST/DEV_DATABASE?sslmode=require" npm run db:studio
```

Do not run `db:push` against a production `DATABASE_URL` during local development. For production schema changes, follow the procedure in [`docs/deployment.md`](deployment.md).

Never commit `.env*` files.

Note that `package.json` defines no `db:generate` or `db:migrate` script: `npm run db:push` synchronizes `src/db/schema.ts` directly with the target database, while SQL migration files under `drizzle/` are maintained and applied separately.

## Troubleshooting common local errors

| Error / Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `No transactions support in neon-http driver` | Code imported `drizzle-orm/neon-http` instead of using the shared `db` from `@/db` (`drizzle-orm/neon-serverless`). | Import `db` from [`src/db/index.ts`](../src/db/index.ts) so interactive `db.transaction(...)` calls run over WebSockets. |
| `ReferenceError: WebSocket is not defined` | Running on Node 20 (or a test environment without `globalThis.WebSocket`) without calling `configureNeonServerless()`. | Use Node 22.22.0+ (matching `package.json` `engines.node`) or import `db` through `src/db/index.ts` so `ws` fallback is configured when the module loads. |
| `drizzle-kit` fails because `DATABASE_URL` is undefined | `DATABASE_URL` is only set in `.env.local`, while `drizzle.config.ts` loads `.env` via `dotenv/config`. | Export `DATABASE_URL` in your shell (see examples above) before running `npm run db:push` or `npm run db:studio`. |
| SSL or connection errors against Neon | Connection string is missing `sslmode=require` or uses invalid credentials/host. | Copy the full connection string from your development Neon project and retain `?sslmode=require`. |
| Migration prefix collision during PR review | Another PR merged a migration using the same 4-digit prefix (like the historical `0002_*` files). | Rebase onto latest `main`, check `drizzle/`, and renumber your migration file to the next free prefix. |

## Source references

- [`src/db/index.ts`](../src/db/index.ts)
- [`src/db/schema.ts`](../src/db/schema.ts)
- [`drizzle.config.ts`](../drizzle.config.ts)
- [`package.json`](../package.json)
- [`src/modules/webhooks/__tests__/db-driver.test.ts`](../src/modules/webhooks/__tests__/db-driver.test.ts)
- [`CONTRIBUTING.md`](../CONTRIBUTING.md)
