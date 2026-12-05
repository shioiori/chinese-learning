// Giai đoạn 6: trang "Hôm nay" — bài tập hằng ngày theo lộ trình. PLAN.md mục 7.
import { Hono } from "hono";
import { APP_TIMEZONE, type TodayResponse } from "@cl/shared";
import type { AppEnv } from "../app";
import { apiError } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { buildItems } from "../services/exercise-builder";
import { ensureTodaySession, planKey, sessionProgress, type PlanJson } from "../services/session-planner";

export function todayVN(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(now);
}

export const todayRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
todayRoutes.use("*", requireAuth);

/** GET /api/today — phiên của hôm nay (sinh lazily nếu cron chưa chạy) + các câu chưa làm. */
todayRoutes.get("/", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const now = new Date();
  const session = await ensureTodaySession(db, user.id, todayVN(now), now);
  if (!session) return c.json(apiError("conflict", "Hãy hoàn thành khảo sát trình độ trước"), 409);

  const plan = JSON.parse(session.plan_json) as PlanJson;
  const progress = await sessionProgress(db, session.id, plan);
  const remaining = plan.items.filter((i) => !progress.doneKeys.has(planKey(i)));
  const items = await buildItems(db, remaining);

  const body: TodayResponse = {
    session: {
      id: session.id,
      date: session.date,
      status: session.status,
      total: progress.total,
      done: progress.done,
      correct: progress.correct,
      newWords: plan.items.filter((i) => i.type === "flashcard" && i.isNew).length,
      reviews: plan.items.filter((i) => !i.isNew && i.type !== "reorder").length,
    },
    items,
  };
  return c.json(body);
});
