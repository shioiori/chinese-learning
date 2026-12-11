// Trang admin (PLAN.md mục 16): gửi thông báo trong web tới mọi người học hoặc người được chọn.
// Tin hiện dạng hộp nổi khi người nhận mở web (đã đăng nhập) cho tới khi họ bấm "Đã biết và không hiện lại".
import {
  createAnnouncementRequestSchema,
  updateAnnouncementRequestSchema,
  type AdminAnnouncement,
  type AdminAnnouncementsResponse,
  type AdminUsersResponse,
} from "@cl/shared";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { announcementRecipients, announcements, users } from "../db/schema";
import { getDb } from "../lib/db";
import { apiError, parseBody } from "../lib/http";
import { requireAdmin, requireAuth, type AuthVars } from "../middleware/auth";

export const adminRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
adminRoutes.use("*", requireAuth, requireAdmin);

const learnerCols = { id: users.id, displayName: users.displayName, username: users.username, email: users.email };

adminRoutes.get("/users", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db.select(learnerCols).from(users).where(eq(users.role, "user")).orderBy(users.id).all();
  const body: AdminUsersResponse = { users: rows };
  return c.json(body);
});

/** Mọi thông báo đã gửi (mới nhất trước) + trạng thái từng người nhận. */
adminRoutes.get("/announcements", async (c) => {
  const db = getDb(c.env.DB);
  const list = await db.select().from(announcements).orderBy(desc(announcements.id)).limit(100).all();
  const ids = list.map((a) => a.id);
  const recs = ids.length
    ? await db
        .select({ ...learnerCols, announcementId: announcementRecipients.announcementId, dismissedAt: announcementRecipients.dismissedAt })
        .from(announcementRecipients)
        .innerJoin(users, eq(users.id, announcementRecipients.userId))
        .where(inArray(announcementRecipients.announcementId, ids))
        .orderBy(users.id)
        .all()
    : [];
  const out: AdminAnnouncement[] = list.map((a) => ({
    id: a.id,
    title: a.title,
    body: a.body,
    audience: a.audience,
    createdAt: a.createdAt.toISOString(),
    recipients: recs
      .filter((r) => r.announcementId === a.id)
      .map(({ announcementId: _, dismissedAt, ...u }) => ({ ...u, dismissedAt: dismissedAt?.toISOString() ?? null })),
  }));
  const body: AdminAnnouncementsResponse = { announcements: out };
  return c.json(body);
});

/** Gửi ngay: tạo thông báo + một dòng cho mỗi người nhận (người học hiện có; 'all' không gồm người đăng ký sau). */
adminRoutes.post("/announcements", async (c) => {
  const parsed = await parseBody(c.req.raw, createAnnouncementRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const { title, body, audience, userIds } = parsed.data;
  const db = getDb(c.env.DB);

  const learnerFilter =
    audience === "all" ? eq(users.role, "user") : and(eq(users.role, "user"), inArray(users.id, [...new Set(userIds)]));
  const targets = await db.select({ id: users.id }).from(users).where(learnerFilter).all();
  if (targets.length === 0) {
    return c.json(apiError("validation_error", "Không có người nhận nào", { userIds: "Không có người nhận hợp lệ" }), 400);
  }

  const a = await db
    .insert(announcements)
    .values({ title, body, audience, createdBy: c.var.user.id })
    .returning({ id: announcements.id })
    .get();
  // D1 giới hạn số tham số mỗi câu lệnh, nên chèn theo lô.
  for (let i = 0; i < targets.length; i += 30) {
    await db
      .insert(announcementRecipients)
      .values(targets.slice(i, i + 30).map((t) => ({ announcementId: a.id, userId: t.id })))
      .run();
  }
  return c.json({ id: a.id, recipients: targets.length }, 201);
});

function announcementId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Sửa tiêu đề + nội dung; người nhận giữ nguyên. `reshow` thì người đã bấm "Đã biết" cũng thấy lại tin. */
adminRoutes.post("/announcements/:id/update", async (c) => {
  const id = announcementId(c.req.param("id"));
  if (id === null) return c.json(apiError("not_found"), 404);
  const parsed = await parseBody(c.req.raw, updateAnnouncementRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const { title, body, reshow } = parsed.data;
  const db = getDb(c.env.DB);
  const r = await db
    .update(announcements)
    .set({ title, body })
    .where(eq(announcements.id, id))
    .returning({ id: announcements.id })
    .get();
  if (!r) return c.json(apiError("not_found"), 404);
  const reshown = reshow ? await reshowTo(db, id) : 0;
  return c.json({ ok: true, reshown });
});

/** Retrigger: hiện lại tin cho mọi người nhận cũ (xoá trạng thái "đã xem"); không thêm người mới. */
adminRoutes.post("/announcements/:id/retrigger", async (c) => {
  const id = announcementId(c.req.param("id"));
  if (id === null) return c.json(apiError("not_found"), 404);
  const db = getDb(c.env.DB);
  const a = await db.select({ id: announcements.id }).from(announcements).where(eq(announcements.id, id)).get();
  if (!a) return c.json(apiError("not_found"), 404);
  return c.json({ ok: true, reshown: await reshowTo(db, id) });
});

async function reshowTo(db: ReturnType<typeof getDb>, id: number): Promise<number> {
  const rows = await db
    .update(announcementRecipients)
    .set({ dismissedAt: null })
    .where(and(eq(announcementRecipients.announcementId, id), isNotNull(announcementRecipients.dismissedAt)))
    .returning({ userId: announcementRecipients.userId })
    .all();
  return rows.length;
}

/** Thu hồi: xoá thông báo (người chưa xem sẽ không thấy nữa). */
adminRoutes.post("/announcements/:id/delete", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json(apiError("not_found"), 404);
  const db = getDb(c.env.DB);
  const r = await db.delete(announcements).where(eq(announcements.id, id)).returning({ id: announcements.id }).get();
  if (!r) return c.json(apiError("not_found"), 404);
  return c.json({ ok: true });
});
