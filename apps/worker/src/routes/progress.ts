// Giai đoạn 8: Dashboard tiến độ + đề xuất hiệu chỉnh tốc độ. PLAN.md mục 6.3, 8.
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { apiError } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { resolveProposal } from "../services/calibration";
import { buildProgress } from "../services/progress";

export const progressRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
progressRoutes.use("*", requireAuth);

/** GET /api/progress — số liệu Dashboard. */
progressRoutes.get("/", async (c) => {
  const body = await buildProgress(c.env.DB, c.get("user").id);
  if (!body) return c.json(apiError("conflict", "Hãy hoàn thành khảo sát trình độ trước"), 409);
  return c.json(body);
});

/** POST /api/progress/calibration/:id/(accept|dismiss) — trả lời đề xuất đổi số từ mới / ngày. */
progressRoutes.post("/calibration/:id/:action{accept|dismiss}", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json(apiError("not_found"), 404);
  const r = await resolveProposal(c.env.DB, c.get("user").id, id, c.req.param("action") === "accept");
  if (!r) return c.json(apiError("conflict", "Đề xuất không còn hiệu lực"), 409);
  return c.json(r);
});
