import { env } from "cloudflare:test";
import { adminAnnouncementsResponseSchema, adminUsersResponseSchema, announcementsResponseSchema, meResponseSchema } from "@cl/shared";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const h: Record<string, string> = { "cf-connecting-ip": `10.21.0.${++seq % 250}` };
  if (body !== undefined) h["content-type"] = "application/json";
  if (cookie) h.cookie = cookie;
  return app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `adm${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: `Người ${seq}`,
    username,
    email: `${username}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>();
  return { cookie: `cl_session=${m![1]}`, userId: row!.id };
}

async function registerAdmin() {
  const u = await register();
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(u.userId).run();
  return u;
}

describe("trang admin: thông báo trong web", () => {
  it("chỉ admin gọi được API admin; /me trả role", async () => {
    const learner = await register();
    expect((await call("GET", "/api/admin/users", undefined, learner.cookie)).status).toBe(403);
    expect((await call("GET", "/api/admin/users")).status).toBe(401);
    const me = meResponseSchema.parse(await (await call("GET", "/api/auth/me", undefined, learner.cookie)).json());
    expect(me.user?.role).toBe("user");

    const admin = await registerAdmin();
    const me2 = meResponseSchema.parse(await (await call("GET", "/api/auth/me", undefined, admin.cookie)).json());
    expect(me2.user?.role).toBe("admin");
    const users = adminUsersResponseSchema.parse(await (await call("GET", "/api/admin/users", undefined, admin.cookie)).json());
    expect(users.users.some((u) => u.id === learner.userId)).toBe(true);
    expect(users.users.some((u) => u.id === admin.userId)).toBe(false);
  });

  it("gửi cho người được chọn, hiện tới khi bấm đã biết; admin thấy đã xem; thu hồi", async () => {
    const admin = await registerAdmin();
    const a = await register();
    const b = await register();

    const bad = await call("POST", "/api/admin/announcements", { title: "T", body: "B", audience: "selected", userIds: [] }, admin.cookie);
    expect(bad.status).toBe(400);
    // Không gửi được cho admin (chỉ người học).
    const toAdmin = await call("POST", "/api/admin/announcements", { title: "T", body: "B", audience: "selected", userIds: [admin.userId] }, admin.cookie);
    expect(toAdmin.status).toBe(400);

    const res = await call(
      "POST",
      "/api/admin/announcements",
      { title: "Nghỉ lễ", body: "Dòng 1\nDòng 2", audience: "selected", userIds: [a.userId] },
      admin.cookie,
    );
    expect(res.status).toBe(201);
    const { id, recipients } = (await res.json()) as { id: number; recipients: number };
    expect(recipients).toBe(1);

    const listA = announcementsResponseSchema.parse(await (await call("GET", "/api/announcements", undefined, a.cookie)).json());
    expect(listA.announcements.map((x) => x.id)).toContain(id);
    expect(listA.announcements.find((x) => x.id === id)?.body).toBe("Dòng 1\nDòng 2");
    const listB = announcementsResponseSchema.parse(await (await call("GET", "/api/announcements", undefined, b.cookie)).json());
    expect(listB.announcements.map((x) => x.id)).not.toContain(id);

    // Người không nhận không bấm được.
    expect((await call("POST", `/api/announcements/${id}/dismiss`, {}, b.cookie)).status).toBe(404);
    expect((await call("POST", `/api/announcements/${id}/dismiss`, {}, a.cookie)).status).toBe(200);
    const after = announcementsResponseSchema.parse(await (await call("GET", "/api/announcements", undefined, a.cookie)).json());
    expect(after.announcements.map((x) => x.id)).not.toContain(id);

    const sent = adminAnnouncementsResponseSchema.parse(
      await (await call("GET", "/api/admin/announcements", undefined, admin.cookie)).json(),
    );
    const item = sent.announcements.find((x) => x.id === id)!;
    expect(item.recipients).toHaveLength(1);
    expect(item.recipients[0]!.dismissedAt).not.toBeNull();

    expect((await call("POST", `/api/admin/announcements/${id}/delete`, {}, admin.cookie)).status).toBe(200);
    expect((await call("POST", `/api/admin/announcements/${id}/delete`, {}, admin.cookie)).status).toBe(404);
  });

  it("sửa thông báo (có / không hiện lại) và hiện lại (retrigger)", async () => {
    const admin = await registerAdmin();
    const a = await register();
    const b = await register();
    const res = await call(
      "POST",
      "/api/admin/announcements",
      { title: "Cũ", body: "Nội dung cũ", audience: "selected", userIds: [a.userId, b.userId] },
      admin.cookie,
    );
    const { id } = (await res.json()) as { id: number };
    const shown = async (cookie: string) =>
      announcementsResponseSchema
        .parse(await (await call("GET", "/api/announcements", undefined, cookie)).json())
        .announcements.find((x) => x.id === id);

    // a đã xem, b chưa.
    expect((await call("POST", `/api/announcements/${id}/dismiss`, {}, a.cookie)).status).toBe(200);

    // Người học không sửa / hiện lại được.
    expect((await call("POST", `/api/admin/announcements/${id}/update`, { title: "X", body: "Y" }, a.cookie)).status).toBe(403);
    expect((await call("POST", `/api/admin/announcements/${id}/retrigger`, {}, a.cookie)).status).toBe(403);
    expect((await call("POST", `/api/admin/announcements/${id}/update`, { title: "", body: "Y" }, admin.cookie)).status).toBe(400);
    expect((await call("POST", `/api/admin/announcements/999999/update`, { title: "X", body: "Y" }, admin.cookie)).status).toBe(404);
    expect((await call("POST", `/api/admin/announcements/999999/retrigger`, {}, admin.cookie)).status).toBe(404);

    // Sửa không hiện lại: b thấy bản mới, a vẫn không thấy.
    const u1 = await call("POST", `/api/admin/announcements/${id}/update`, { title: "Mới", body: "Nội dung mới" }, admin.cookie);
    expect(u1.status).toBe(200);
    expect(((await u1.json()) as { reshown: number }).reshown).toBe(0);
    expect((await shown(b.cookie))?.title).toBe("Mới");
    expect(await shown(a.cookie)).toBeUndefined();

    // Sửa có hiện lại: a thấy lại.
    const u2 = await call("POST", `/api/admin/announcements/${id}/update`, { title: "Mới 2", body: "Nội dung 2", reshow: true }, admin.cookie);
    expect(((await u2.json()) as { reshown: number }).reshown).toBe(1);
    expect((await shown(a.cookie))?.body).toBe("Nội dung 2");

    // Cả hai xem rồi retrigger: cả hai thấy lại, người nhận không đổi.
    await call("POST", `/api/announcements/${id}/dismiss`, {}, a.cookie);
    await call("POST", `/api/announcements/${id}/dismiss`, {}, b.cookie);
    const rt = await call("POST", `/api/admin/announcements/${id}/retrigger`, {}, admin.cookie);
    expect(rt.status).toBe(200);
    expect(((await rt.json()) as { reshown: number }).reshown).toBe(2);
    expect(await shown(a.cookie)).toBeDefined();
    expect(await shown(b.cookie)).toBeDefined();
    const sent = adminAnnouncementsResponseSchema.parse(await (await call("GET", "/api/admin/announcements", undefined, admin.cookie)).json());
    const item = sent.announcements.find((x) => x.id === id)!;
    expect(item.recipients.map((r) => r.id).sort()).toEqual([a.userId, b.userId].sort());
    expect(item.recipients.every((r) => r.dismissedAt === null)).toBe(true);
  });

  it("gửi tất cả: mọi người học hiện có nhận, admin không nhận", async () => {
    const admin = await registerAdmin();
    const a = await register();
    const res = await call("POST", "/api/admin/announcements", { title: "Chung", body: "Cho mọi người", audience: "all" }, admin.cookie);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: number };
    const listA = announcementsResponseSchema.parse(await (await call("GET", "/api/announcements", undefined, a.cookie)).json());
    expect(listA.announcements.map((x) => x.id)).toContain(id);
    const listAdmin = announcementsResponseSchema.parse(await (await call("GET", "/api/announcements", undefined, admin.cookie)).json());
    expect(listAdmin.announcements.map((x) => x.id)).not.toContain(id);
  });
});
