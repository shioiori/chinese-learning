// Giai đoạn 6: trang "Mỗi ngày" — bài tập hằng ngày theo lộ trình. PLAN.md mục 7.
import { Hono } from "hono";
import { APP_TIMEZONE, type TodayResponse } from "@cl/shared";
import type { AppEnv } from "../app";
import { apiError } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { buildItems } from "../services/exercise-builder";
import { ensureTodaySession, missedThisWeek, planKey, sessionProgress, type MakeupState, type PlanJson } from "../services/session-planner";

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
  let status = session.status;
  // Phiên đánh dấu xong theo luật cũ (làm mỗi câu 1 lần) mà còn câu sai chưa luyện lại: mở lại.
  if (status === "completed" && progress.done < progress.total) {
    await db.prepare("UPDATE daily_sessions SET status = 'in_progress', score = NULL, completed_at = NULL WHERE id = ?").bind(session.id).run();
    status = "in_progress";
  }
  const remaining = plan.items.filter((i) => !progress.passedKeys.has(planKey(i)));
  const items = await buildItems(db, remaining);
  const mk = session.makeup_json ? (JSON.parse(session.makeup_json) as MakeupState) : null;
  const makeup =
    mk && mk.carriedNew + mk.carriedItems + mk.debtNew + mk.debtItems > 0
      ? {
          carriedNew: mk.carriedNew,
          carriedItems: mk.carriedItems,
          debtNew: mk.debtNew,
          debtItems: mk.debtItems,
        }
      : null;

  const body: TodayResponse = {
    session: {
      id: session.id,
      date: session.date,
      status,
      total: progress.total,
      done: progress.done,
      correct: progress.correct,
      attempted: progress.passedKeys.size + progress.retries.size,
      newWords: plan.items.filter((i) => i.type === "flashcard" && i.isNew).length,
      reviews: plan.items.filter((i) => !i.isNew && i.type !== "reorder").length,
    },
    items,
    // Khoá theo PracticeItem.key (điền từ: id câu), khác planKey (điền từ: id từ).
    retries: Object.fromEntries(
      remaining.flatMap((i) => {
        const need = progress.retries.get(planKey(i));
        if (need === undefined) return [];
        return [[i.type === "fill_blank" && i.qid !== undefined ? `fill_blank-${i.qid}` : planKey(i), need]];
      }),
    ),
    // Tính lại mỗi lần (không đọc từ makeup_json) để đúng cả với phiên sinh trước khi có luật ngày nghỉ.
    missedThisWeek: await missedThisWeek(db, user.id, session.date),
    makeup,
  };
  return c.json(body);
});
