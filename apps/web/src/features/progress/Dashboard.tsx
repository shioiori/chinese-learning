import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SKILL_LABELS, type Calibration, type ProgressResponse } from "@cl/shared";
import type { ReactNode } from "react";
import { api } from "../../lib/api";
import { TelegramIssueNotice } from "../notifications/Telegram";
import { ONBOARDING_RESULT_KEY } from "../onboarding/onboarding";

// Giai đoạn 8: Dashboard tiến độ (PLAN.md mục 8), gộp vào trang Lộ trình.

export const PROGRESS_KEY = ["progress"] as const;

export function useProgress() {
  return useQuery({ queryKey: PROGRESS_KEY, queryFn: api.progress });
}

const ACCURACY_LABELS: Record<ProgressResponse["accuracy"][number]["type"], string> = {
  mcq: "Trắc nghiệm",
  fill_blank: "Điền từ",
  listening: "Nghe",
  reorder: "Sắp xếp câu",
};

export function levelLabel(l: number) {
  return l <= 0 ? "Mới bắt đầu" : `HSK ${l}`;
}

export function formatDate(s: string | null) {
  if (!s) return "—";
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function pctOf(correct: number, answered: number): string {
  return answered > 0 ? `${Math.round((correct / answered) * 100)}%` : "—";
}

// ---------- Hiệu chỉnh hằng tuần ----------

function CalibrationNotice({ c }: { c: Calibration }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (action: "accept" | "dismiss") => api.resolveCalibration(c.id, action),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: PROGRESS_KEY }),
        qc.invalidateQueries({ queryKey: ONBOARDING_RESULT_KEY }),
      ]),
  });
  if (c.status === "dismissed") return null;
  const tone =
    c.status === "proposed"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : c.decision === "decrease"
        ? "border-sky-300 bg-sky-50 text-sky-900"
        : "border-green-300 bg-green-50 text-green-900";
  const head =
    c.status === "applied"
      ? `Đã tự ${c.decision === "increase" ? "tăng" : "giảm"} số từ mới: ${c.oldQuota} → ${c.newQuota} từ/ngày`
      : c.status === "proposed"
        ? `Đề xuất ${c.decision === "increase" ? "tăng" : "giảm"} số từ mới: ${c.oldQuota} → ${c.newQuota} từ/ngày`
        : c.status === "accepted"
          ? `Đã áp dụng đề xuất: ${c.newQuota} từ mới/ngày`
          : c.decision === "skip"
            ? "Tuần này chưa hiệu chỉnh tốc độ"
            : `Giữ nguyên ${c.oldQuota} từ mới/ngày`;
  return (
    <div className={`space-y-2 rounded-lg border p-4 text-sm ${tone}`}>
      <p className="font-medium">
        {head} <span className="font-normal opacity-70">(hiệu chỉnh tuần {formatDate(c.weekStart)})</span>
      </p>
      {c.reasons.map((r) => (
        <p key={r}>{r}</p>
      ))}
      {c.status === "proposed" && (
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            disabled={m.isPending}
            onClick={() => m.mutate("accept")}
            className="rounded-md bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            Áp dụng
          </button>
          <button
            type="button"
            disabled={m.isPending}
            onClick={() => m.mutate("dismiss")}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            Bỏ qua
          </button>
        </div>
      )}
      {m.error && <p className="text-red-700">{m.error.message}</p>}
      {c.status === "applied" && <p className="opacity-70">Muốn tự đặt số từ mới/ngày? Chỉnh trong Cài đặt.</p>}
    </div>
  );
}

// ---------- Chuỗi ngày + heatmap ----------

const HEAT_CLS = { completed: "bg-green-500", partial: "bg-green-200", none: "bg-stone-100" } as const;
const WEEKDAYS = ["T2", "", "T4", "", "T6", "", "CN"];

/** Đang ẩn (người dùng chọn 2026-12-05); server vẫn tính streak + heatmap để bật lại khi cần. */
export function StreakHeatmap({ p }: { p: ProgressResponse }) {
  const weeks: ProgressResponse["heatmap"][] = [];
  for (let i = 0; i < p.heatmap.length; i += 7) weeks.push(p.heatmap.slice(i, i + 7));
  const done = p.heatmap.filter((h) => h.status === "completed").length;
  return (
    <Section title="Chuỗi ngày học" aside={<span className="text-xs text-stone-500">{weeks.length} tuần gần nhất</span>}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-stone-50 p-3">
          <div className="text-2xl font-bold text-red-700">{p.streak.current} 🔥</div>
          <div className="text-xs text-stone-500">chuỗi hiện tại{!p.streak.todayDone && p.streak.current > 0 && " (làm bài hôm nay để giữ)"}</div>
        </div>
        <div className="rounded-md bg-stone-50 p-3">
          <div className="text-2xl font-bold">{p.streak.longest}</div>
          <div className="text-xs text-stone-500">chuỗi dài nhất</div>
        </div>
        <div className="rounded-md bg-stone-50 p-3">
          <div className="text-2xl font-bold">{done}</div>
          <div className="text-xs text-stone-500">ngày hoàn thành</div>
        </div>
      </div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        <div className="grid shrink-0 grid-rows-7 gap-1 pr-1 text-[10px] leading-3 text-stone-400">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="h-3">
              {d}
            </span>
          ))}
        </div>
        {weeks.map((w) => (
          <div key={w[0]!.date} className="grid shrink-0 grid-rows-7 gap-1">
            {w.map((h) => (
              <div
                key={h.date}
                title={`${formatDate(h.date)}: ${h.status === "completed" ? "hoàn thành" : h.status === "partial" ? "có học" : "không học"}`}
                className={`h-3 w-3 rounded-sm ${HEAT_CLS[h.status]} ${h.date === p.today ? "ring-1 ring-red-500" : ""}`}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs text-stone-500">
        {(["completed", "partial", "none"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <span className={`inline-block h-3 w-3 rounded-sm ${HEAT_CLS[s]}`} />
            {s === "completed" ? "Xong bài" : s === "partial" ? "Có học" : "Không học"}
          </span>
        ))}
      </div>
    </Section>
  );
}

// ---------- Mục tiêu ----------

function TargetProgress({ p }: { p: ProgressResponse }) {
  const t = p.target;
  const pct = t.totalWords > 0 ? Math.round((t.learnedWords / t.totalWords) * 100) : 0;
  return (
    <Section title={`Tiến độ đến HSK ${t.level}`}>
      <div className="flex items-center gap-3">
        <div className="h-3 flex-1 overflow-hidden rounded-full bg-stone-200">
          <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
        </div>
        <span className="w-12 text-right font-semibold">{pct}%</span>
      </div>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>
          Đã học <b>{t.learnedWords}</b>/{t.totalWords} từ (HSK 1–{t.level}), còn <b>{t.remaining}</b>
        </p>
        <p>
          Unit hiện tại:{" "}
          {p.currentUnit ? (
            <b>
              {p.currentUnit.code} · {p.currentUnit.title} ({p.currentUnit.index}/{p.currentUnit.total})
            </b>
          ) : (
            "—"
          )}
        </p>
        <p>
          Tốc độ: <b>{t.ratePerDay}</b> từ/ngày{" "}
          <span className="text-stone-500">({t.rateSource === "actual" ? "thực tế 14 ngày qua" : "theo lộ trình"})</span>
        </p>
        <p>
          Ước tính đạt mục tiêu: <b>{formatDate(t.estDate)}</b>
          {t.targetDate && t.diffDays !== null && (
            <>
              {" "}
              · ngày thi {formatDate(t.targetDate)}{" "}
              <span className={t.diffDays > 0 ? "text-red-600" : "text-green-700"}>
                {t.diffDays > 0 ? `(trễ ${t.diffDays} ngày)` : t.diffDays < 0 ? `(sớm ${-t.diffDays} ngày)` : "(đúng hạn)"}
              </span>
            </>
          )}
        </p>
      </div>
    </Section>
  );
}

// ---------- Trình độ theo kỹ năng ----------

function SkillLevels({ p }: { p: ProgressResponse }) {
  return (
    <Section title="Trình độ theo kỹ năng">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {p.skills.map((s) => {
          const up = s.current - s.placement;
          return (
            <div key={s.skill} className="space-y-0.5 rounded-md bg-stone-50 p-3 text-center">
              <div className="text-xs text-stone-500">{SKILL_LABELS[s.skill]}</div>
              <div className="font-semibold">
                {levelLabel(s.current)}
                {up !== 0 && <span className={up > 0 ? "text-green-700" : "text-red-600"}> {up > 0 ? "▲" : "▼"}</span>}
              </div>
              <div className="text-xs text-stone-500">khảo sát: {levelLabel(s.placement)}</div>
              <div className="text-xs text-stone-500">
                đúng 30 ngày: {pctOf(s.accuracy30.correct, s.accuracy30.answered)}
                {s.accuracy30.answered > 0 && ` (${s.accuracy30.answered})`}
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ---------- Theo cấp ----------

function LevelBars({ p }: { p: ProgressResponse }) {
  return (
    <Section title="Từ vựng theo cấp (HSK 3.0)">
      <div className="space-y-1.5">
        {p.levels.map((l) => {
          const w = (n: number) => (l.total > 0 ? `${(n / l.total) * 100}%` : "0%");
          const learned = l.learning + l.known + l.mastered;
          return (
            <div key={l.level} className="flex items-center gap-2 text-sm">
              <span className="w-14 shrink-0">HSK {l.level}</span>
              <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-stone-200">
                <div className="h-full bg-green-700" style={{ width: w(l.mastered) }} />
                <div className="h-full bg-green-500" style={{ width: w(l.known) }} />
                <div className="h-full bg-amber-400" style={{ width: w(l.learning) }} />
              </div>
              <span className="w-24 shrink-0 text-right text-stone-500">
                {learned}/{l.total}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-stone-500">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-green-700" /> Thành thạo
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-green-500" /> Đã biết
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-400" /> Đang học
        </span>
      </div>
    </Section>
  );
}

// ---------- Độ chính xác + ôn tập ----------

function AccuracyAndReviews({ p }: { p: ProgressResponse }) {
  return (
    <Section title="Độ chính xác & ôn tập">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-stone-500">
            <th className="py-1 font-normal">Dạng bài</th>
            <th className="py-1 text-right font-normal">7 ngày</th>
            <th className="py-1 text-right font-normal">30 ngày</th>
          </tr>
        </thead>
        <tbody>
          {p.accuracy.map((a) => (
            <tr key={a.type} className="border-t border-stone-100">
              <td className="py-1.5">{ACCURACY_LABELS[a.type]}</td>
              <td className="py-1.5 text-right">
                {pctOf(a.d7.correct, a.d7.answered)} <span className="text-xs text-stone-400">({a.d7.answered})</span>
              </td>
              <td className="py-1.5 text-right">
                {pctOf(a.d30.correct, a.d30.answered)} <span className="text-xs text-stone-400">({a.d30.answered})</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-md bg-stone-50 p-3">
          <div className="text-xl font-bold">{p.reviews.overdue}</div>
          <div className="text-xs text-stone-500">thẻ đến hạn ôn bây giờ</div>
        </div>
        <div className="rounded-md bg-stone-50 p-3">
          <div className="text-xl font-bold">{p.reviews.tomorrow}</div>
          <div className="text-xs text-stone-500">thẻ cần ôn đến hết ngày mai</div>
        </div>
      </div>
      <p className="text-xs text-stone-500">Đề thi thử: chưa có (giai đoạn 10), lịch sử điểm sẽ hiện ở đây.</p>
    </Section>
  );
}

export type ProgressCardId = "target" | "skills" | "levels" | "accuracy";

const CARDS: Record<ProgressCardId, (props: { p: ProgressResponse }) => ReactNode> = {
  target: TargetProgress,
  skills: SkillLevels,
  levels: LevelBars,
  accuracy: AccuracyAndReviews,
};

/** Thông báo hiệu chỉnh tốc độ hằng tuần (nếu có). */
export function CalibrationBanner() {
  const q = useProgress();
  return q.data?.calibration ? <CalibrationNotice c={q.data.calibration} /> : null;
}

/** Sự cố gửi tin Telegram gần đây: bị chặn bot hoặc gửi lỗi (giai đoạn 9). */
export function TelegramIssueBanner() {
  const q = useProgress();
  return q.data?.telegramIssue ? <TelegramIssueNotice issue={q.data.telegramIssue} withLink /> : null;
}

/** Một card của Dashboard tiến độ (giai đoạn 8). Card "Chuỗi ngày học" đang ẩn. */
export function ProgressCard({ id }: { id: ProgressCardId }) {
  const q = useProgress();
  if (q.isPending) return <p className="text-stone-500">Đang tải tiến độ…</p>;
  if (q.isError) return <p className="text-red-600">Không tải được tiến độ: {q.error.message}</p>;
  const Card = CARDS[id];
  return <Card p={q.data} />;
}
