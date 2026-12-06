import { env } from "cloudflare:test";
import {
  MAX_HSK_LEVEL,
  learningPathSchema,
  onboardingResultSchema,
  onboardingStatusSchema,
  placementAnswerResponseSchema,
  placementNextResponseSchema,
  type SurveyRequest,
} from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { TOTAL_QUESTIONS, estimateKnownWords } from "../src/services/placement";

let seq = 0;
let lastUsername = "";

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.8.0.${++seq % 250}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function login(): Promise<string> {
  seq += 1;
  lastUsername = `onb${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: "Học viên",
    username: lastUsername,
    email: `${lastUsername}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  return `cl_session=${m![1]}`;
}

// ---------- Dữ liệu mẫu ----------
// Mỗi cấp 1–MAX_HSK_LEVEL: 3 từ (id 9200 + 10·cấp + k), 1 Unit chứa 3 từ đó.
// Mỗi kỹ năng × cấp: 3 câu placement (độ khó 1–3) ⇒ 72 câu (6 cấp), đủ quota 32.
type Answer = { chosenId: number } | { tokens: string[] };
const ANSWERS = new Map<number, Answer>();
const SKILLS = ["vocab", "listening", "grammar", "reading"] as const;

const words: [number, string, number][] = [];
for (let l = 1; l <= MAX_HSK_LEVEL; l++) for (let k = 0; k < 3; k++) words.push([9200 + l * 10 + k, `测${l}${k}`, l]);

beforeAll(async () => {
  const db = env.DB;
  const stmts: D1PreparedStatement[] = [];
  for (const [id, hanzi, level] of words) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
           VALUES (?, ?, ?, 'cè', 'ce4', 'test', 'thử', ?, ?)`,
        )
        .bind(id, hanzi, hanzi, level, id),
    );
  }
  for (let l = 1; l <= MAX_HSK_LEVEL; l++) {
    const unitId = 9300 + l;
    stmts.push(
      db
        .prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, ?, ?, 1, ?, 'test')")
        .bind(unitId, `T${l}-U1`, l, `Unit thử cấp ${l}`),
    );
    words
      .filter((w) => w[2] === l)
      .forEach(([wid], i) => {
        stmts.push(
          db
            .prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'word', ?, ?)")
            .bind(unitId, wid, i + 1),
        );
      });
  }
  let qid = 9400;
  for (const skill of SKILLS) {
    for (let l = 1; l <= MAX_HSK_LEVEL; l++) {
      for (let d = 1; d <= 3; d++) {
        const id = ++qid;
        let type: "mcq" | "reorder" = "mcq";
        let payload: unknown;
        if (skill === "grammar" && d === 2) {
          type = "reorder";
          payload = { tokens: ["我", "是", "学生"], vi: "Tôi là học sinh" };
          ANSWERS.set(id, { tokens: ["我", "是", "学生"] });
        } else {
          const answer = d % 4;
          payload = {
            ...(skill === "listening" ? { audio_zh: "你好" } : { prompt_zh: "你好" }),
            question_vi: `Câu ${id}`,
            options: ["A", "B", "C", "D"],
            answer,
            ...(skill === "vocab" ? { target_word: `测${l}${d - 1}` } : {}),
          };
          ANSWERS.set(id, { chosenId: answer });
        }
        stmts.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO placement_questions (id, code, level, skill, type, payload_json, difficulty)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(id, `TEST-${id}`, l, skill, type, JSON.stringify(payload), d),
        );
      }
    }
  }
  await db.batch(stmts);
});

const SURVEY: SurveyRequest = {
  studyDuration: "3to12m",
  studyPlace: "self",
  selfLevel: 2,
  hasCertificate: false,
  targetLevel: 3,
  examDate: null,
  weakSkill: "listening",
};

async function status(cookie: string) {
  const res = await call("GET", "/api/onboarding/status", undefined, cookie);
  expect(res.status).toBe(200);
  return onboardingStatusSchema.parse(await res.json());
}

describe("onboarding", () => {
  it("yêu cầu đăng nhập", async () => {
    const res = await call("GET", "/api/onboarding/status");
    expect(res.status).toBe(401);
  });

  it("trạng thái ban đầu và chặn placement trước khi làm phần A", async () => {
    const cookie = await login();
    expect(await status(cookie)).toEqual({ surveyDone: false, placementDone: false, hasPath: false });
    expect((await call("GET", "/api/onboarding/placement/next", undefined, cookie)).status).toBe(409);
    expect((await call("GET", "/api/onboarding/result", undefined, cookie)).status).toBe(404);
  });

  it("phần A không hợp lệ trả 400", async () => {
    const cookie = await login();
    const res = await call("POST", "/api/onboarding/survey", { ...SURVEY, selfLevel: 9 }, cookie);
    expect(res.status).toBe(400);
  });

  it("chưa biết gì: bỏ qua phần B, bắt đầu từ HSK 1", async () => {
    const cookie = await login();
    const res = await call("POST", "/api/onboarding/survey", { ...SURVEY, selfLevel: 0 }, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, skippedPlacement: true });
    expect(await status(cookie)).toEqual({ surveyDone: true, placementDone: true, hasPath: true });

    const r = onboardingResultSchema.parse(await (await call("GET", "/api/onboarding/result", undefined, cookie)).json());
    expect(r.overallLevel).toBe(0);
    expect(r.skippedPlacement).toBe(true);
    expect(r.path.version).toBe(1);
    expect(r.path.targetLevel).toBe(3);
    expect(r.path.units[0]!.level).toBe(1);
    // Lộ trình luôn tới cấp cao nhất; cấp đích (3) chỉ dùng để tính số từ / ngày và ngày dự kiến đạt.
    expect(r.path.units.every((u) => u.kind === "main")).toBe(true);
    expect(Math.max(...r.path.units.map((u) => u.level))).toBe(MAX_HSK_LEVEL);
    expect(r.path.targetNewWords).toBeLessThan(r.path.totalNewWords);
    // Khảo sát không hỏi thời gian học ⇒ mặc định 30 phút ⇒ 13 từ mới/ngày.
    expect(r.path.dailyMinutes).toBe(30);
    expect(r.path.dailyNewQuota).toBe(13);

    // Đã xong thì không làm lại.
    expect((await call("POST", "/api/onboarding/survey", SURVEY, cookie)).status).toBe(409);
    expect((await call("GET", "/api/onboarding/placement/next", undefined, cookie)).status).toBe(409);
  });

  it("làm trọn bài kiểm tra thích ứng, có kết quả, lộ trình và seed SRS", async () => {
    const cookie = await login();
    const username = lastUsername;
    expect((await call("POST", "/api/onboarding/survey", SURVEY, cookie)).status).toBe(200);
    expect(await status(cookie)).toEqual({ surveyDone: true, placementDone: false, hasPath: false });

    // Câu không tồn tại.
    const nf = await call("POST", "/api/onboarding/placement/answer", { questionId: 1, chosenId: 0 }, cookie);
    expect(nf.status).toBe(404);

    let answered = 0;
    let firstId: number | null = null;
    const seen = new Set<number>();
    for (;;) {
      const next = placementNextResponseSchema.parse(
        await (await call("GET", "/api/onboarding/placement/next", undefined, cookie)).json(),
      );
      expect(next.progress.answered).toBe(answered);
      if (next.done) break;
      const q = next.question;
      if (answered === 0) expect(q.level).toBe(2); // bắt đầu ở cấp tự đánh giá
      expect(seen.has(q.id)).toBe(false);
      seen.add(q.id);
      firstId ??= q.id;
      expect(next.progress.total).toBe(TOTAL_QUESTIONS);
      // Payload công khai không lộ đáp án.
      expect(JSON.stringify(q)).not.toContain("target_word");

      if (answered === 3) {
        // Chưa xong thì không cho kết thúc.
        expect((await call("POST", "/api/onboarding/placement/finish", {}, cookie)).status).toBe(409);
      }
      const res = await call("POST", "/api/onboarding/placement/answer", { questionId: q.id, ...ANSWERS.get(q.id)! }, cookie);
      expect(res.status).toBe(200);
      const a = placementAnswerResponseSchema.parse(await res.json());
      expect(a.correct).toBe(true);
      answered++;
      expect(a.progress.answered).toBe(answered);
    }
    expect(answered).toBe(TOTAL_QUESTIONS);

    // Không trả lời lại được.
    const dup = await call("POST", "/api/onboarding/placement/answer", { questionId: firstId!, chosenId: 0 }, cookie);
    expect(dup.status).toBe(409);

    const fin = await call("POST", "/api/onboarding/placement/finish", {}, cookie);
    expect(fin.status).toBe(200);
    expect(await status(cookie)).toEqual({ surveyDone: true, placementDone: true, hasPath: true });
    expect((await call("POST", "/api/onboarding/placement/finish", {}, cookie)).status).toBe(409);

    const r = onboardingResultSchema.parse(await (await call("GET", "/api/onboarding/result", undefined, cookie)).json());
    expect(r.skippedPlacement).toBe(false);
    expect(r.overallLevel).toBeGreaterThanOrEqual(3); // đúng hết ⇒ leo bậc thang
    expect(r.skillLevels.vocab).toBeGreaterThanOrEqual(3);
    expect(r.path.version).toBe(1);

    // Từ mục tiêu của câu từ vựng trả lời đúng được đánh dấu known và có thẻ SRS.
    const uid = (await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>())!.id;
    const known = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM user_items WHERE user_id = ? AND item_type = 'word' AND status = 'known'",
    )
      .bind(uid)
      .first<{ n: number }>();
    expect(known!.n).toBeGreaterThan(0);
    const cards = await env.DB.prepare("SELECT COUNT(*) AS n FROM srs_cards WHERE user_id = ? AND skill = 'recog'")
      .bind(uid)
      .first<{ n: number }>();
    expect(cards!.n).toBeGreaterThanOrEqual(known!.n);

    // Chỉnh lộ trình ⇒ phiên bản mới.
    const adj = await call(
      "POST",
      "/api/onboarding/path",
      { targetLevel: 5, targetDate: null, dailyMinutes: 45, dailyNewQuota: 20 },
      cookie,
    );
    expect(adj.status).toBe(200);
    const p = learningPathSchema.parse(await adj.json());
    expect(p.version).toBe(2);
    expect(p.dailyNewQuota).toBe(20);
    expect(p.dailyMinutes).toBe(45);
    const u = await env.DB.prepare("SELECT daily_new_quota, daily_minutes FROM users WHERE id = ?")
      .bind(uid)
      .first<{ daily_new_quota: number; daily_minutes: number }>();
    expect(u).toEqual({ daily_new_quota: 20, daily_minutes: 45 });
  });

  it("lộ trình cũ dừng ở cấp đích được dựng lại tới cấp cao nhất trước khi sinh bài", async () => {
    const cookie = await login();
    expect((await call("POST", "/api/onboarding/survey", { ...SURVEY, selfLevel: 0 }, cookie)).status).toBe(200);
    const user = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(lastUsername).first<{ id: number }>();
    // Giả lập lộ trình cũ: không có fullTo.
    await env.DB
      .prepare("UPDATE learning_paths SET path_json = json_remove(path_json, '$.fullTo') WHERE user_id = ?")
      .bind(user!.id)
      .run();
    expect((await call("GET", "/api/today", undefined, cookie)).status).toBe(200);
    const last = await env.DB
      .prepare("SELECT version, json_extract(path_json, '$.fullTo') AS full_to FROM learning_paths WHERE user_id = ? ORDER BY version DESC LIMIT 1")
      .bind(user!.id)
      .first<{ version: number; full_to: number }>();
    expect(last).toEqual({ version: 2, full_to: MAX_HSK_LEVEL });
  });

  it("chỉnh lộ trình khi chưa có kết quả trả 409", async () => {
    const cookie = await login();
    const res = await call("POST", "/api/onboarding/path", { targetLevel: 3, targetDate: null, dailyMinutes: 20 }, cookie);
    expect(res.status).toBe(409);
  });
});

describe("placement: bỏ qua câu hỏi", () => {
  it("bấm Không biết ở mọi câu ⇒ tính sai, có đáp án, bậc thang xuống, trình độ 0", async () => {
    const cookie = await login();
    expect((await call("POST", "/api/onboarding/survey", SURVEY, cookie)).status).toBe(200);
    const levels: number[] = [];
    for (;;) {
      const next = placementNextResponseSchema.parse(
        await (await call("GET", "/api/onboarding/placement/next", undefined, cookie)).json(),
      );
      if (next.done) break;
      const q = next.question;
      levels.push(q.level);
      const res = await call("POST", "/api/onboarding/placement/answer", { questionId: q.id, skipped: true }, cookie);
      expect(res.status).toBe(200);
      const a = placementAnswerResponseSchema.parse(await res.json());
      expect(a.correct).toBe(false);
      if (q.type === "mcq") expect(a.correctOptionId).toBeTypeOf("number");
      else expect(a.correctTokens?.length).toBeGreaterThan(0);
    }
    expect(levels.length).toBe(TOTAL_QUESTIONS);
    // Vòng đầu mỗi kỹ năng ở cấp tự đánh giá (2); bỏ qua ⇒ vòng sau xuống HSK 1.
    expect(levels.slice(0, 4)).toEqual([2, 2, 2, 2]);
    expect(levels.slice(4, 8)).toEqual([1, 1, 1, 1]);
    expect((await call("POST", "/api/onboarding/placement/finish", {}, cookie)).status).toBe(200);
    const r = onboardingResultSchema.parse(await (await call("GET", "/api/onboarding/result", undefined, cookie)).json());
    expect(r.overallLevel).toBe(0);
  });
});

describe("estimateKnownWords", () => {
  const perLevel = { 1: 100, 2: 100, 3: 100, 4: 100, 5: 100, 6: 100 };
  const ans = (level: number, correct: boolean) => ({ level, correct });

  it("cấp thấp không thấp hơn cấp cao hơn", () => {
    // HSK1 đúng 1/5 (20%), HSK2 đúng 2/3 (67%), trình độ từ vựng = 2.
    const est = estimateKnownWords(
      [ans(1, true), ans(1, false), ans(1, false), ans(1, false), ans(1, false), ans(2, true), ans(2, true), ans(2, false)],
      2,
      perLevel,
    );
    expect(est).toEqual({ "1": 67, "2": 67, "3": 0, "4": 0, "5": 0, "6": 0 });
  });

  it("cấp không hỏi dùng mặc định 90% / 70%, cấp trên trình độ = 0", () => {
    const est = estimateKnownWords([ans(4, true), ans(4, true)], 3, perLevel);
    expect(est).toEqual({ "1": 90, "2": 90, "3": 70, "4": 0, "5": 0, "6": 0 });
  });

  it("cấp dưới đúng cao hơn thì giữ nguyên", () => {
    const est = estimateKnownWords([ans(3, true), ans(3, false)], 3, perLevel);
    expect(est).toEqual({ "1": 90, "2": 90, "3": 50, "4": 0, "5": 0, "6": 0 });
  });
});
