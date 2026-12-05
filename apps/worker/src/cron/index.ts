// Các job định kỳ. Giai đoạn 6: sinh bài ngày mới (thứ Hai hiệu chỉnh tốc độ trước — giai đoạn 8). Giai đoạn 7: AI sinh ngân hàng câu hỏi lúc 23:30 VN
// (trước khi sinh bài 00:00). Giai đoạn 9: nhắc bài 20:00 VN qua Web Push. Giai đoạn 10: sinh audio TTS lúc 01:00 VN.
import { APP_TIMEZONE } from "@cl/shared";
import { CALIBRATION_WEEKDAY, runWeeklyCalibration, weekdayOf } from "../services/calibration";
import { llmFromEnv } from "../services/llm";
import { appUrl, notifierFromEnv } from "../services/notifier";
import { runEveningReminder } from "../services/notify";
import { runQuestionGen } from "../services/question-gen";
import { ensureTodaySession } from "../services/session-planner";
import { DEFAULT_TTS_PER_RUN, runTtsGen, ttsFromEnv } from "../services/tts";

export const CRON_GENERATE_DAILY = "0 17 * * *"; // 00:00 VN
export const CRON_EVENING_REMINDER = "0 13 * * *"; // 20:00 VN
export const CRON_QUESTION_GEN = "30 16 * * *"; // 23:30 VN
export const CRON_TTS_GEN = "0 18 * * *"; // 01:00 VN

function todayVN(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(now);
}

/** Sinh phiên hôm nay cho mọi người dùng đã xong onboarding. Lỗi của một người không chặn người khác. */
export async function generateDaily(db: D1Database, now = new Date()): Promise<{ ok: number; failed: number }> {
  const { results } = await db
    .prepare("SELECT user_id FROM user_progress WHERE placement_done = 1 AND current_path_id IS NOT NULL")
    .all<{ user_id: number }>();
  const date = todayVN(now);
  let ok = 0;
  let failed = 0;
  for (const u of results) {
    try {
      await ensureTodaySession(db, u.user_id, date, now);
      ok++;
    } catch (err) {
      failed++;
      console.error(`[cron] generate-daily lỗi với user ${u.user_id}`, err);
    }
  }
  return { ok, failed };
}

export async function runScheduled(cron: string, env: Env): Promise<void> {
  switch (cron) {
    case CRON_GENERATE_DAILY: {
      // Thứ Hai: hiệu chỉnh tốc độ trước, để bài hôm nay dùng số từ mới mới (giai đoạn 8).
      const now = new Date();
      const today = todayVN(now);
      if (weekdayOf(today) === CALIBRATION_WEEKDAY) {
        const c = await runWeeklyCalibration(env.DB, today, now);
        console.log(`[cron] calibration: ${c.applied} tự đổi, ${c.proposed} đề xuất, ${c.unchanged} giữ nguyên, ${c.failed} lỗi`);
      }
      const r = await generateDaily(env.DB, now);
      console.log(`[cron] generate-daily: ${r.ok} phiên, ${r.failed} lỗi`);
      return;
    }
    case CRON_QUESTION_GEN: {
      const llm = llmFromEnv(env);
      if (!llm) {
        console.warn("[cron] question-gen: chưa có secret GEMINI_API_KEY, bỏ qua");
        return;
      }
      const r = await runQuestionGen(env.DB, llm);
      console.log(
        `[cron] question-gen (${llm.model}): ${r.users} người, ${r.calls} lần gọi, ${r.returned} câu trả về, ${r.inserted} câu mới, ` +
          `${r.duplicates} trùng, loại ${JSON.stringify(r.rejected)}`,
      );
      if (r.samples.length > 0) console.log("[cron] question-gen ví dụ bị loại:", r.samples.join(" | "));
      for (const e of r.errors) console.error("[cron] question-gen lỗi:", e);
      return;
    }
    case CRON_EVENING_REMINDER: {
      const notifier = await notifierFromEnv(env);
      const r = await runEveningReminder(env.DB, notifier, appUrl(env));
      console.log(
        `[cron] evening-reminder (${notifier.channel}): ${r.candidates} người, gửi ${r.sent}, cảnh báo 7 ngày ${r.inactive}, ` +
          `đã xong bài ${r.done}, lỗi ${r.failed}, bỏ qua ${r.skipped}`,
      );
      return;
    }
    case CRON_TTS_GEN: {
      const e = env as Env & { AUDIO?: R2Bucket; TTS_PER_RUN?: string };
      const limit = Number(e.TTS_PER_RUN ?? DEFAULT_TTS_PER_RUN);
      const tts = ttsFromEnv(env);
      if (!tts || !e.AUDIO || !(limit > 0)) {
        console.warn("[cron] tts-gen: thiếu GEMINI_API_KEY / binding AUDIO, hoặc TTS_PER_RUN = 0 — bỏ qua");
        return;
      }
      const r = await runTtsGen(env.DB, e.AUDIO, tts, { limit, today: todayVN(new Date()) });
      console.log(
        `[cron] tts-gen (${tts.model}): chọn ${r.picked}, xong ${r.ok}, lỗi ${r.failed}, ${Math.round(r.bytes / 1024)} KB` +
          (r.rateLimited ? ", dừng vì hết hạn mức (429)" : ""),
      );
      for (const err of r.errors) console.error("[cron] tts-gen lỗi:", err);
      return;
    }
    default:
      console.warn(`[cron] không nhận ra lịch: ${cron}`);
  }
}
