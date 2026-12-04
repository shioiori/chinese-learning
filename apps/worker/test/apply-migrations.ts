import { applyD1Migrations, env } from "cloudflare:test";

// Chạy migration lên D1 giả của test (idempotent).
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
