import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "@cl/shared";
import { app } from "../src/app";

function fakeEnv(dbWorks: boolean): Env {
  const DB = {
    prepare: () => ({
      first: async () => {
        if (!dbWorks) throw new Error("db down");
        return { 1: 1 };
      },
    }),
  };
  return { DB, ALLOW_SIGNUP: "true" } as unknown as Env;
}

describe("GET /api/health", () => {
  it("báo ok khi D1 trả lời", async () => {
    const res = await app.request("/api/health", {}, fakeEnv(true));
    expect(res.status).toBe(200);
    const body = healthResponseSchema.parse(await res.json());
    expect(body).toMatchObject({ ok: true, db: "ok" });
  });

  it("báo db=error khi D1 lỗi", async () => {
    const res = await app.request("/api/health", {}, fakeEnv(false));
    const body = healthResponseSchema.parse(await res.json());
    expect(body.db).toBe("error");
  });

  it("trả 404 JSON cho API không tồn tại", async () => {
    const res = await app.request("/api/khong-co", {}, fakeEnv(true));
    expect(res.status).toBe(404);
  });
});
