// Thông báo trong web cho người học (PLAN.md mục 16): hiện hộp nổi khi mở web cho tới khi bấm
// "Đã biết và không hiện lại".
import type { AnnouncementsResponse } from "@cl/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { announcementRecipients, announcements } from "../db/schema";
import { getDb } from "../lib/db";
import { apiError } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";

export const announcementRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
announcementRoutes.use("*", requireAuth);

announcementRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select({ id: announcements.id, title: announcements.title, body: announcements.body, createdAt: announcements.createdAt })
    .from(announcementRecipients)
    .innerJoin(announcements, eq(announcements.id, announcementRecipients.announcementId))
    .where(and(eq(announcementRecipients.userId, c.var.user.id), isNull(announcementRecipients.dismissedAt)))
    .orderBy(asc(announcements.id))
    .all();
  const body: AnnouncementsResponse = {
    announcements: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
  return c.json(body);
});

announcementRoutes.post("/:id/dismiss", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json(apiError("not_found"), 404);
  const db = getDb(c.env.DB);
  const r = await db
    .update(announcementRecipients)
    .set({ dismissedAt: new Date() })
    .where(and(eq(announcementRecipients.announcementId, id), eq(announcementRecipients.userId, c.var.user.id)))
    .returning({ id: announcementRecipients.announcementId })
    .get();
  if (!r) return c.json(apiError("not_found"), 404);
  return c.json({ ok: true });
});
