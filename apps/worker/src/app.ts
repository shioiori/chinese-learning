import { Hono } from "hono";
import type { HealthResponse } from "@cl/shared";

export type AppEnv = { Bindings: Env };

export const app = new Hono<AppEnv>();

app.get("/api/health", async (c) => {
  let db: HealthResponse["db"] = "ok";
  try {
    await c.env.DB.prepare("SELECT 1").first();
  } catch (err) {
    console.error("D1 health check failed", err);
    db = "error";
  }
  const body: HealthResponse = { ok: true, time: new Date().toISOString(), db };
  return c.json(body);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});
