import { Hono } from "hono";
import type { HealthResponse } from "@cl/shared";
import { requireJsonForMutations } from "./middleware/auth";
import { authRoutes } from "./routes/auth";
import { onboardingRoutes } from "./routes/onboarding";
import { practiceRoutes } from "./routes/practice";
import { progressRoutes } from "./routes/progress";
import { telegramRoutes } from "./routes/telegram";
import { todayRoutes } from "./routes/today";
import { webhookTelegramRoutes } from "./routes/webhook-telegram";

export type AppEnv = { Bindings: Env };

export const app = new Hono<AppEnv>();

app.use("/api/*", requireJsonForMutations);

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

app.route("/api/auth", authRoutes);
app.route("/api/practice", practiceRoutes);
app.route("/api/onboarding", onboardingRoutes);
app.route("/api/today", todayRoutes);
app.route("/api/progress", progressRoutes);
app.route("/api/telegram", telegramRoutes);
app.route("/webhook/telegram", webhookTelegramRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});
