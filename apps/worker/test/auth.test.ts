import { env } from "cloudflare:test";
import { meResponseSchema } from "@cl/shared";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";

let ipSeq = 0;
/** Mỗi lần gọi một IP riêng để rate limit giữa các test không ảnh hưởng nhau. */
function newIp() {
  ipSeq += 1;
  return `10.0.${Math.floor(ipSeq / 250)}.${ipSeq % 250}`;
}

let userSeq = 0;
/** Tên đăng nhập + email duy nhất cho mỗi tài khoản test. */
function newAccount() {
  userSeq += 1;
  return { username: `user${userSeq}`, email: `u${userSeq}@example.com` };
}

type Opts = { ip?: string; cookie?: string; env?: Env; json?: boolean };

async function call(method: string, path: string, body?: unknown, o: Opts = {}) {
  const headers: Record<string, string> = { "cf-connecting-ip": o.ip ?? "127.0.0.1" };
  if (body !== undefined) headers["content-type"] = o.json === false ? "text/plain" : "application/json";
  if (o.cookie) headers.cookie = o.cookie;
  return app.request(
    path,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    o.env ?? env,
  );
}

/** Lấy "cl_session=..." từ Set-Cookie để gửi lại. */
function sessionCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  const m = raw.match(/cl_session=([^;]*)/);
  expect(m, "thiếu cookie phiên").toBeTruthy();
  return `cl_session=${m![1]}`;
}

async function register(over: Record<string, string | undefined> = {}, o: Opts = {}) {
  const body = { displayName: "An", ...newAccount(), password: "matkhau123", ...over };
  const res = await call("POST", "/api/auth/register", body, { ip: newIp(), ...o });
  return { res, body: body as Record<string, string> };
}

async function me(cookie: string) {
  const res = await call("GET", "/api/auth/me", undefined, { cookie });
  return meResponseSchema.parse(await res.json()).user;
}

describe("đăng ký", () => {
  it("tạo tài khoản, chuẩn hoá tên đăng nhập/email về chữ thường, đặt cookie HttpOnly/Secure", async () => {
    const { res } = await register({ username: "  An_Nguyen.1 ", email: "An@Example.com" });
    expect(res.status).toBe(201);
    const user = meResponseSchema.parse(await res.json()).user;
    expect(user?.username).toBe("an_nguyen.1");
    expect(user?.email).toBe("an@example.com");
    expect(user?.notificationsEnabled).toBe(false);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("từ chối tên đăng nhập trùng (khác hoa/thường) với 409", async () => {
    await register({ username: "trungten" });
    const { res } = await register({ username: "TrungTen" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "username_taken" });
  });

  it("từ chối email trùng với 409", async () => {
    await register({ email: "trung@example.com" });
    const { res } = await register({ email: "TRUNG@example.com" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "email_taken" });
  });

  it("validate dữ liệu, trả fields", async () => {
    const { res } = await register({ username: "1a", password: "ngan" });
    expect(res.status).toBe(400);
    const j = (await res.json()) as { error: string; fields: Record<string, string> };
    expect(j.error).toBe("validation_error");
    expect(j.fields).toHaveProperty("username");
    expect(j.fields).toHaveProperty("password");
  });

  it("email và tên hiển thị là bắt buộc", async () => {
    const { res } = await register({ email: undefined, displayName: "" });
    expect(res.status).toBe(400);
    const j = (await res.json()) as { fields: Record<string, string> };
    expect(j.fields).toHaveProperty("email");
    expect(j.fields).toHaveProperty("displayName");
  });

  it("khoá đăng ký khi ALLOW_SIGNUP=false", async () => {
    const locked = { ...env, ALLOW_SIGNUP: "false" } as unknown as Env;
    const { res } = await register({}, { env: locked });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "signup_disabled" });
    const cfg = await call("GET", "/api/auth/config", undefined, { env: locked });
    expect(await cfg.json()).toEqual({ allowSignup: false });
  });

  it("chặn request thay đổi dữ liệu không phải JSON (415)", async () => {
    const res = await call("POST", "/api/auth/register", { a: 1 }, { json: false });
    expect(res.status).toBe(415);
  });
});

describe("đăng nhập / phiên", () => {
  it("đăng nhập bằng tên đăng nhập hoặc email, không phân biệt hoa/thường", async () => {
    const { body } = await register({ username: "dangnhap", email: "login@example.com" });
    for (const identifier of ["dangnhap", " DangNhap ", "login@example.com", "LOGIN@example.com"]) {
      const res = await call("POST", "/api/auth/login", { identifier, password: body.password }, { ip: newIp() });
      expect(res.status, identifier).toBe(200);
    }
  });

  it("sai mật khẩu hoặc tài khoản không tồn tại → 401 giống nhau", async () => {
    const { body } = await register();
    const ip = newIp();
    const a = await call("POST", "/api/auth/login", { identifier: body.username, password: "saimatkhau" }, { ip });
    const b = await call("POST", "/api/auth/login", { identifier: "khongtontai", password: "saimatkhau" }, { ip });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual(await b.json());
  });

  it("rate limit theo tài khoản: lần thứ 6 bị 429, kể cả khi đúng mật khẩu", async () => {
    const { body } = await register();
    for (let i = 0; i < 5; i++) {
      const r = await call("POST", "/api/auth/login", { identifier: body.username, password: "sai-sai-sai" }, { ip: newIp() });
      expect(r.status).toBe(401);
    }
    const r = await call("POST", "/api/auth/login", { identifier: body.username, password: body.password }, { ip: newIp() });
    expect(r.status).toBe(429);
  });

  it("rate limit theo IP: sau 20 lần sai thì chặn", async () => {
    const ip = newIp();
    for (let i = 0; i < 20; i++) {
      await call("POST", "/api/auth/login", { identifier: `khongco${i}`, password: "x" }, { ip });
    }
    const r = await call("POST", "/api/auth/login", { identifier: "khongco99", password: "x" }, { ip });
    expect(r.status).toBe(429);
  });

  it("/me trả user khi có cookie, null sau khi đăng xuất", async () => {
    const { res } = await register();
    const cookie = sessionCookie(res);
    expect(await me(cookie)).not.toBeNull();
    const out = await call("POST", "/api/auth/logout", {}, { cookie });
    expect(out.status).toBe(200);
    expect(await me(cookie)).toBeNull();
  });

  it("D1 chỉ lưu hash của token phiên", async () => {
    const { res } = await register();
    const token = sessionCookie(res).split("=")[1]!;
    const row = await env.DB.prepare("SELECT count(*) AS n FROM sessions WHERE token_hash = ?")
      .bind(token)
      .first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});

describe("đổi mật khẩu", () => {
  it("cần đăng nhập", async () => {
    const r = await call("POST", "/api/auth/change-password", { currentPassword: "a", newPassword: "b" });
    expect(r.status).toBe(401);
  });

  it("sai mật khẩu hiện tại → 400; đúng → đổi được và huỷ phiên khác", async () => {
    const { res, body } = await register();
    const cookieA = sessionCookie(res);
    const login = await call("POST", "/api/auth/login", { identifier: body.username, password: body.password }, { ip: newIp() });
    const cookieB = sessionCookie(login);

    const bad = await call(
      "POST",
      "/api/auth/change-password",
      { currentPassword: "khongdung1", newPassword: "matkhaumoi1" },
      { cookie: cookieA },
    );
    expect(bad.status).toBe(400);

    const ok = await call(
      "POST",
      "/api/auth/change-password",
      { currentPassword: body.password, newPassword: "matkhaumoi1" },
      { cookie: cookieA },
    );
    expect(ok.status).toBe(200);
    expect(await me(cookieA)).not.toBeNull();
    expect(await me(cookieB)).toBeNull();

    const oldPw = await call("POST", "/api/auth/login", { identifier: body.email, password: body.password }, { ip: newIp() });
    expect(oldPw.status).toBe(401);
    const newPw = await call("POST", "/api/auth/login", { identifier: body.email, password: "matkhaumoi1" }, { ip: newIp() });
    expect(newPw.status).toBe(200);
  });
});

describe("sửa tài khoản", () => {
  it("cần đăng nhập", async () => {
    const r = await call("POST", "/api/auth/profile", { displayName: "B", email: "b@example.com" });
    expect(r.status).toBe(401);
  });

  it("đổi tên hiển thị không cần mật khẩu; tên rỗng bị từ chối", async () => {
    const { res, body } = await register();
    const cookie = sessionCookie(res);
    const ok = await call("POST", "/api/auth/profile", { displayName: "  Bình  ", email: body.email }, { cookie });
    expect(ok.status).toBe(200);
    expect(meResponseSchema.parse(await ok.json()).user?.displayName).toBe("Bình");
    expect((await me(cookie))?.displayName).toBe("Bình");

    const empty = await call("POST", "/api/auth/profile", { displayName: "  ", email: body.email }, { cookie });
    expect(empty.status).toBe(400);
  });

  it("đổi email: cần mật khẩu đúng, không trùng email người khác, đăng nhập được bằng email mới", async () => {
    const other = await register();
    const { res, body } = await register();
    const cookie = sessionCookie(res);

    const noPw = await call("POST", "/api/auth/profile", { displayName: "An", email: "moi@example.com" }, { cookie });
    expect(noPw.status).toBe(400);
    const badPw = await call(
      "POST",
      "/api/auth/profile",
      { displayName: "An", email: "moi@example.com", currentPassword: "khongdung1" },
      { cookie },
    );
    expect(badPw.status).toBe(400);
    const taken = await call(
      "POST",
      "/api/auth/profile",
      { displayName: "An", email: other.body.email, currentPassword: body.password },
      { cookie },
    );
    expect(taken.status).toBe(409);

    const ok = await call(
      "POST",
      "/api/auth/profile",
      { displayName: "An", email: " Moi@Example.com ", currentPassword: body.password },
      { cookie },
    );
    expect(ok.status).toBe(200);
    expect((await me(cookie))?.email).toBe("moi@example.com");

    const oldEmail = await call("POST", "/api/auth/login", { identifier: body.email, password: body.password }, { ip: newIp() });
    expect(oldEmail.status).toBe(401);
    const newEmail = await call("POST", "/api/auth/login", { identifier: "moi@example.com", password: body.password }, { ip: newIp() });
    expect(newEmail.status).toBe(200);
  });
});
