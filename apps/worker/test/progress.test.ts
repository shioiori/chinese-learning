import { env } from "cloudflare:test";
import { calibrationSchema, progressResponseSchema, type SurveyRequest } from "@cl/shared";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { calibrateUser, decideCalibration, vnDayStart, weekdayOf, type CalibrationStats } from "../src/services/calibration";
import { addDays, quotaSourceOf } from "../src/services/path-builder";
import { todayVN } from "../src/services/path-store";
import { computeStreak, vocabLevel } from "../src/services/progress";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.8.0.${++seq % 250}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

const SURVEY: SurveyRequest = {
  studyDuration: "3to12m",
  studyPlace: "self",
  selfLevel: 0,
  hasCertificate: false,
  targetLevel: 3,
  examDate: null,
  weakSkill: "listening",
};

/** Đăng ký + khảo sát "chưa biết gì" (bỏ qua phần B) → có lộ trình tự tính. */
async function onboardedUser(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `prog${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: "Học viên",
    username,
    email: `${username}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  const cookie = `cl_session=${m![1]}`;
  const s = await call("POST", "/api/onboarding/survey", SURVEY, cookie);
  expect(s.status).toBe(200);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>();
  return { cookie, userId: row!.id };
}

/** Ghi lượt trả lời trắc nghiệm vào `days` ngày gần nhất (trước hôm nay), mỗi ngày `perDay` lượt. */
async function addAttempts(userId: number, today: string, days: number, perDay: number, correctRatio: number) {
  const stmts: D1PreparedStatement[] = [];
  for (let d = 1; d <= days; d++) {
    const t = vnDayStart(addDays(today, -d)) + 3600;
    for (let i = 0; i < perDay; i++) {
      stmts.push(
        env.DB
          .prepare(
            `INSERT INTO attempts (user_id, exercise_type, item_type, item_id, correct, created_at)
             VALUES (?, 'mcq', 'word', ?, ?, ?)`,
          )
          .bind(userId, i + 1, i < perDay * correctRatio ? 1 : 0, t + i),
      );
    }
  }
  await env.DB.batch(stmts);
}

async function currentPath(userId: number) {
  const r = await env.DB
    .prepare("SELECT version, daily_new_quota, path_json FROM learning_paths WHERE user_id = ? ORDER BY version DESC LIMIT 1")
    .bind(userId)
    .first<{ version: number; daily_new_quota: number; path_json: string }>();
  return { version: r!.version, quota: r!.daily_new_quota, path: JSON.parse(r!.path_json) };
}

// ---------- Hàm thuần ----------

const stats = (over: Partial<CalibrationStats> = {}): CalibrationStats => ({
  activeDays: 5,
  answered: 100,
  correct: 85,
  sessions: 7,
  completed: 6,
  overdue: 5,
  reviewBudget: 24,
  ...over,
});

describe("decideCalibration", () => {
  it("chưa đủ 3 ngày học thì bỏ qua", () => {
    expect(decideCalibration(stats({ activeDays: 2 }), 10, 17)).toMatchObject({ decision: "skip", newQuota: 10 });
  });
  it("đúng ≥ 90% và ít thẻ tồn thì tăng 2, không vượt mức tối đa", () => {
    expect(decideCalibration(stats({ correct: 92 }), 10, 17)).toMatchObject({ decision: "increase", newQuota: 12 });
    expect(decideCalibration(stats({ correct: 92 }), 16, 17)).toMatchObject({ decision: "increase", newQuota: 17 });
    expect(decideCalibration(stats({ correct: 92 }), 17, 17)).toMatchObject({ decision: "keep", newQuota: 17 });
  });
  it("đúng cao nhưng thẻ tồn ≥ 1 ngày ôn thì giữ nguyên", () => {
    expect(decideCalibration(stats({ correct: 95, overdue: 24 }), 10, 17)).toMatchObject({ decision: "keep" });
  });
  it("giảm 2 khi đúng < 75%, tồn > 2 ngày ôn hoặc hoàn thành < 50%; không dưới 3", () => {
    expect(decideCalibration(stats({ correct: 70 }), 10, 17)).toMatchObject({ decision: "decrease", newQuota: 8 });
    expect(decideCalibration(stats({ correct: 95, overdue: 49 }), 10, 17)).toMatchObject({ decision: "decrease" });
    expect(decideCalibration(stats({ completed: 3 }), 10, 17)).toMatchObject({ decision: "decrease" });
    expect(decideCalibration(stats({ correct: 50 }), 4, 17)).toMatchObject({ decision: "decrease", newQuota: 3 });
    expect(decideCalibration(stats({ correct: 50 }), 3, 17)).toMatchObject({ decision: "keep", newQuota: 3 });
  });
  it("75–90% thì giữ nguyên", () => {
    expect(decideCalibration(stats(), 10, 17)).toMatchObject({ decision: "keep", newQuota: 10 });
  });
});

describe("computeStreak / vocabLevel / quotaSourceOf", () => {
  it("hôm nay chưa xong không làm đứt chuỗi", () => {
    const set = new Set(["2026-12-01", "2026-12-02", "2026-12-03", "2026-11-20"]);
    expect(computeStreak(set, "2026-12-04")).toEqual({ current: 3, longest: 3, todayDone: false });
    expect(computeStreak(set, "2026-12-03")).toEqual({ current: 3, longest: 3, todayDone: true });
    expect(computeStreak(set, "2026-12-05").current).toBe(0);
  });
  it("cấp từ vựng = cấp cao nhất đạt ≥ 80% từ cộng dồn", () => {
    const total = { 1: 100, 2: 100, 3: 200 };
    expect(vocabLevel({ 1: 90, 2: 75 }, total)).toBe(2); // 165/200
    expect(vocabLevel({ 1: 90, 2: 75, 3: 100 }, total)).toBe(2); // 265/400 < 80%
    expect(vocabLevel({ 1: 70 }, total)).toBe(0);
  });
  it("lộ trình cũ không lưu nguồn thì suy ra", () => {
    expect(quotaSourceOf({ quota: { required: null, used: 13, cap: 17, warning: null } })).toBe("auto");
    expect(quotaSourceOf({ quota: { required: null, used: 8, cap: 17, warning: null } })).toBe("user");
    expect(quotaSourceOf({ quota: { required: 20, used: 17, cap: 17, warning: "x" } })).toBe("auto");
    expect(quotaSourceOf({ quota: { required: null, used: 8, cap: 17, warning: null, source: "calibrated" } })).toBe("calibrated");
  });
  it("weekdayOf", () => {
    expect(weekdayOf("2026-12-07")).toBe(1); // thứ Hai
  });
});

// ---------- API + DB ----------

describe("GET /api/progress", () => {
  it("yêu cầu đăng nhập", async () => {
    expect((await call("GET", "/api/progress")).status).toBe(401);
  });

  it("trả số liệu Dashboard: chuỗi, heatmap, độ chính xác", async () => {
    const { cookie, userId } = await onboardedUser();
    const today = todayVN();
    await addAttempts(userId, today, 2, 10, 0.8);
    await env.DB.batch(
      [1, 2].map((d) =>
        env.DB
          .prepare("INSERT INTO daily_sessions (user_id, date, status, plan_json) VALUES (?, ?, 'completed', '{\"version\":1,\"items\":[]}')")
          .bind(userId, addDays(today, -d)),
      ),
    );
    const res = await call("GET", "/api/progress", undefined, cookie);
    expect(res.status).toBe(200);
    const p = progressResponseSchema.parse(await res.json());
    expect(p.streak).toEqual({ current: 2, longest: 2, todayDone: false });
    expect(p.heatmap.at(-1)).toEqual({ date: today, status: "none" });
    expect(p.heatmap.find((h) => h.date === addDays(today, -1))?.status).toBe("completed");
    expect(weekdayOf(p.heatmap[0]!.date)).toBe(1);
    const mcq = p.accuracy.find((a) => a.type === "mcq")!;
    expect(mcq.d7).toEqual({ answered: 20, correct: 16 });
    expect(p.target.rateSource).toBe("quota");
    expect(p.calibration).toBeNull();
  });
});

describe("hiệu chỉnh hằng tuần", () => {
  it("quota tự tính: tự đổi, tạo lộ trình mới, chạy lại không trùng", async () => {
    const { cookie, userId } = await onboardedUser();
    const today = todayVN();
    const before = await currentPath(userId);
    await addAttempts(userId, today, 4, 10, 1);

    const c = await calibrateUser(env.DB, userId, today);
    expect(c).toMatchObject({ status: "applied", decision: "increase", oldQuota: before.quota, newQuota: before.quota + 2 });
    const after = await currentPath(userId);
    expect(after.version).toBe(before.version + 1);
    expect(after.quota).toBe(before.quota + 2);
    expect(after.path.quota.source).toBe("calibrated");
    expect(await calibrateUser(env.DB, userId, today)).toBeNull();

    const p = progressResponseSchema.parse(await (await call("GET", "/api/progress", undefined, cookie)).json());
    expect(p.calibration).toMatchObject({ status: "applied", newQuota: before.quota + 2 });
  });

  it("quota tự đặt: chỉ đề xuất; chấp nhận thì dựng lại lộ trình", async () => {
    const { cookie, userId } = await onboardedUser();
    const today = todayVN();
    const set = await call("POST", "/api/onboarding/path", { targetLevel: 3, targetDate: null, dailyMinutes: 30, dailyNewQuota: 8 }, cookie);
    expect(set.status).toBe(200);
    await addAttempts(userId, today, 3, 10, 0.5);

    const c = await calibrateUser(env.DB, userId, today);
    expect(c).toMatchObject({ status: "proposed", decision: "decrease", oldQuota: 8, newQuota: 6 });
    expect((await currentPath(userId)).quota).toBe(8);

    const ok = await call("POST", `/api/progress/calibration/${c!.id}/accept`, {}, cookie);
    expect(ok.status).toBe(200);
    expect(calibrationSchema.parse(await ok.json()).status).toBe("accepted");
    const after = await currentPath(userId);
    expect(after.quota).toBe(6);
    expect(after.path.quota.source).toBe("user");
    expect((await call("POST", `/api/progress/calibration/${c!.id}/accept`, {}, cookie)).status).toBe(409);
  });

  it("bỏ qua đề xuất; người khác không trả lời được đề xuất của mình", async () => {
    const a = await onboardedUser();
    const b = await onboardedUser();
    const today = todayVN();
    await call("POST", "/api/onboarding/path", { targetLevel: 3, targetDate: null, dailyMinutes: 30, dailyNewQuota: 8 }, a.cookie);
    await addAttempts(a.userId, today, 3, 10, 1);
    const c = await calibrateUser(env.DB, a.userId, today);
    expect(c?.status).toBe("proposed");
    expect((await call("POST", `/api/progress/calibration/${c!.id}/dismiss`, {}, b.cookie)).status).toBe(409);
    const res = await call("POST", `/api/progress/calibration/${c!.id}/dismiss`, {}, a.cookie);
    expect(calibrationSchema.parse(await res.json()).status).toBe("dismissed");
    expect((await currentPath(a.userId)).quota).toBe(8);
  });

  it("học ít hơn 3 ngày thì ghi nhận bỏ qua, không đổi", async () => {
    const { userId } = await onboardedUser();
    const today = todayVN();
    await addAttempts(userId, today, 2, 10, 1);
    const before = await currentPath(userId);
    expect(await calibrateUser(env.DB, userId, today)).toMatchObject({ status: "none", decision: "skip" });
    expect((await currentPath(userId)).version).toBe(before.version);
  });
});
