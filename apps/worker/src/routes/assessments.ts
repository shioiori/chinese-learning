// Giai đoạn 10: kiểm tra cuối Unit, kiểm tra vượt (nhảy cóc), đề thi thử rút gọn. PLAN.md mục 6.2, 6.3.
import { Hono } from "hono";
import { assessmentAnswerRequestSchema, startAssessmentRequestSchema, type AssessmentAnswerResponse } from "@cl/shared";
import type { AppEnv } from "../app";
import { apiError, parseBody } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import {
  AssessmentError,
  abandonAssessment,
  answerQuestion,
  assessmentDetail,
  buildOverview,
  dismissSkipOffer,
  finishAssessment,
  startAssessment,
} from "../services/assessment";

export const assessmentRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
assessmentRoutes.use("*", requireAuth);

assessmentRoutes.onError((err, c) => {
  if (err instanceof AssessmentError) return c.json(apiError(err.code, err.message), err.code === "not_found" ? 404 : 409);
  throw err;
});

const idParam = (raw: string | undefined) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AssessmentError("not_found", "Không có bài kiểm tra này");
  return id;
};

/** GET /api/assessments — bài đang mở, Unit ôn tập, kết quả theo Unit, lịch sử đề thi thử. */
assessmentRoutes.get("/", async (c) => {
  const body = await buildOverview(c.env.DB, c.get("user").id);
  if (!body) return c.json(apiError("conflict", "Hãy hoàn thành khảo sát trình độ trước"), 409);
  return c.json(body);
});

/** POST /api/assessments/start {kind, unitId?} → {id}. Bài cùng loại đang làm dở thì trả lại id cũ. */
assessmentRoutes.post("/start", async (c) => {
  const p = await parseBody(c.req.raw, startAssessmentRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const id = await startAssessment(c.env.DB, c.get("user").id, p.data.kind, p.data.unitId);
  return c.json({ id });
});

assessmentRoutes.get("/:id", async (c) => {
  return c.json(await assessmentDetail(c.env.DB, c.get("user").id, idParam(c.req.param("id"))));
});

assessmentRoutes.post("/:id/answer", async (c) => {
  const id = idParam(c.req.param("id"));
  const p = await parseBody(c.req.raw, assessmentAnswerRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const { index, timeMs, ...answer } = p.data;
  const r = await answerQuestion(c.env.DB, c.get("user").id, id, index, answer, timeMs ?? null);
  return c.json({ ...r.answer, answered: r.answered, total: r.total } satisfies AssessmentAnswerResponse);
});

assessmentRoutes.post("/:id/finish", async (c) => {
  return c.json(await finishAssessment(c.env.DB, c.get("user").id, idParam(c.req.param("id"))));
});

assessmentRoutes.post("/:id/abandon", async (c) => {
  await abandonAssessment(c.env.DB, c.get("user").id, idParam(c.req.param("id")));
  return c.json({ ok: true });
});

/** Bỏ qua đề xuất kiểm tra vượt (của bài kiểm tra Unit gần nhất). */
assessmentRoutes.post("/skip-offer/dismiss", async (c) => {
  await dismissSkipOffer(c.env.DB, c.get("user").id);
  return c.json({ ok: true });
});
