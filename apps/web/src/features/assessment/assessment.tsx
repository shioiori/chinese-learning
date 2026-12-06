// Giai đoạn 10: kiểm tra cuối Unit, kiểm tra vượt (nhảy cóc), đề thi thử. PLAN.md mục 6.2, 6.3, 8.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ASSESSMENT_KIND_LABELS,
  MOCK_EVERY_UNITS,
  SKILL_LABELS,
  SKILL_KEYS,
  type AssessmentsOverview,
  type MockTestSummary,
  type SkillChange,
} from "@cl/shared";
import { useNavigate } from "react-router";
import { api } from "../../lib/api";
import { IconClipboard, IconRepeat } from "../../components/icons";

export const ASSESSMENTS_KEY = ["assessments"] as const;

export function useAssessments() {
  return useQuery({ queryKey: ASSESSMENTS_KEY, queryFn: api.assessments });
}

/** Sau khi làm xong / bỏ một bài: các số liệu liên quan đều có thể đổi (lộ trình, bài hằng ngày, Dashboard). */
export function useInvalidateAfterAssessment() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      [ASSESSMENTS_KEY, ["progress"], ["today"], ["onboarding"]].map((queryKey) => qc.invalidateQueries({ queryKey })),
    );
}

export function levelText(l: number) {
  return l <= 0 ? "Mới bắt đầu" : `HSK ${l}`;
}

export function formatDay(s: string) {
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}

export function skillChangeText(c: SkillChange) {
  return `${SKILL_LABELS[c.skill]}: ${levelText(c.from)} → ${levelText(c.to)} ${c.to > c.from ? "▲" : "▼"}`;
}

type Available = AssessmentsOverview["available"][number];

function describe(a: Available): { title: string; detail: string } {
  if (a.kind === "mock") {
    return { title: `Đề thi thử rút gọn HSK ${a.level}`, detail: "Khoảng 22 câu: nghe, đọc, sắp xếp câu. Kết quả dùng để nâng / hạ trình độ kỹ năng." };
  }
  const u = a.unit!;
  if (a.kind === "skip") {
    return {
      title: `Kiểm tra vượt ${u.code} · ${u.title}`,
      detail: "Bạn làm bài Unit trước rất tốt. Đạt ≥ 80% thì bỏ qua Unit này (từ được đưa vào ôn tập).",
    };
  }
  return {
    title: `${a.retake ? "Làm lại kiểm tra" : "Kiểm tra cuối"} ${u.code} · ${u.title}`,
    detail: a.retake
      ? "Bạn đã ôn xong Unit ôn tập. Làm lại bài kiểm tra để đóng Unit ôn tập."
      : "Bạn đã học hết từ mới của Unit. Khoảng 20 câu: từ vựng, nghe, sắp xếp câu, đọc.",
  };
}

/** Danh sách bài đang mở + nút bắt đầu. compact: chỉ hiện bài đầu tiên (trang "Mỗi ngày"). */
export function AvailableTests({ compact = false }: { compact?: boolean }) {
  const q = useAssessments();
  const navigate = useNavigate();
  const invalidate = useInvalidateAfterAssessment();
  const start = useMutation({
    mutationFn: (a: Available) =>
      a.assessmentId ? Promise.resolve({ id: a.assessmentId }) : api.startAssessment({ kind: a.kind, unitId: a.unit?.id }),
    onSuccess: ({ id }) => navigate(`/test/${id}`),
  });
  const dismiss = useMutation({ mutationFn: api.dismissSkipOffer, onSuccess: invalidate });
  if (!q.data) return compact ? null : <p className="text-sm text-ink-500">{q.isError ? q.error.message : "Đang tải…"}</p>;
  const list = compact ? q.data.available.slice(0, 2) : q.data.available;
  if (list.length === 0) {
    return compact ? null : (
      <p className="text-sm text-ink-500">
        Chưa có bài nào đang mở. Bài kiểm tra Unit mở khi bạn học hết từ mới của Unit; cứ {MOCK_EVERY_UNITS} Unit có một đề thi thử
        (đã kiểm tra {q.data.unitsSinceMock}/{MOCK_EVERY_UNITS}).
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {list.map((a) => {
        const d = describe(a);
        const key = `${a.kind}-${a.unit?.id ?? a.level}-${a.assessmentId ?? "new"}`;
        return (
          <div
            key={key}
            className="flex flex-col gap-2 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950 sm:flex-row sm:items-center"
          >
            <div className="flex-1 space-y-0.5">
              <p className="flex flex-wrap items-center gap-1.5 font-medium">
                <IconClipboard className="text-base" /> {d.title}
                {a.assessmentId && <span className="ml-2 chip bg-amber-100 text-amber-800">đang làm dở</span>}
              </p>
              <p className="opacity-80">{d.detail}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              {a.kind === "skip" && !a.assessmentId && (
                <button
                  type="button"
                  disabled={dismiss.isPending}
                  onClick={() => dismiss.mutate()}
                  className="rounded-lg border border-ink-300 bg-surface px-3 py-1.5 text-ink-700 hover:bg-ink-100 disabled:opacity-50"
                >
                  Bỏ qua
                </button>
              )}
              <button
                type="button"
                disabled={start.isPending}
                onClick={() => start.mutate(a)}
                className="btn btn-primary"
              >
                {a.assessmentId ? "Làm tiếp" : "Làm bài"}
              </button>
            </div>
          </div>
        );
      })}
      {start.error && <p className="text-sm text-son-600">{start.error.message}</p>}
    </div>
  );
}

/** Unit ôn tập đang mở. */
export function ReviewUnitsList() {
  const q = useAssessments();
  if (!q.data || q.data.reviewUnits.length === 0) return null;
  return (
    <div className="space-y-2">
      {q.data.reviewUnits.map((r) => (
        <div key={r.id} className="space-y-1 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950">
          <p className="flex items-center gap-1.5 font-medium">
            <IconRepeat className="shrink-0" /> Unit ôn tập: {r.unit.code} · {r.unit.title}
          </p>
          <p>
            Đã ôn xong {r.cleared}/{r.words} từ (mỗi từ cần đúng 1 câu trắc nghiệm / điền từ và 1 câu nghe). Bài hằng ngày tự thêm các
            câu này; ôn xong thì làm lại bài kiểm tra Unit.
          </p>
          <div className="h-1.5 overflow-hidden rounded bg-orange-200">
            <div className="h-full bg-orange-500" style={{ width: `${r.words ? (r.cleared / r.words) * 100 : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function pctText(correct: number, total: number) {
  return total > 0 ? `${Math.round((correct / total) * 100)}%` : "—";
}

/** Lịch sử điểm đề thi thử (Dashboard). */
export function MockHistory({ items }: { items: MockTestSummary[] }) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-ink-500">
        Chưa làm đề thi thử nào. Cứ {MOCK_EVERY_UNITS} Unit có bài kiểm tra thì mở một đề thi thử rút gọn của cấp đang học.
      </p>
    );
  }
  const sections = (["listening", "reading", "grammar"] as const).filter((s) => SKILL_KEYS.includes(s));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-500">
            <th className="py-1 font-normal">Ngày</th>
            <th className="py-1 font-normal">Cấp</th>
            <th className="py-1 text-right font-normal">Tổng</th>
            {sections.map((s) => (
              <th key={s} className="py-1 text-right font-normal">
                {s === "grammar" ? "Sắp xếp câu" : SKILL_LABELS[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((m) => (
            <tr key={m.id} className="border-t border-ink-100 align-top">
              <td className="py-1.5">{formatDay(m.date)}</td>
              <td className="py-1.5">HSK {m.level}</td>
              <td className="py-1.5 text-right font-medium">
                {m.score}/{m.total} <span className="text-xs text-ink-500">({pctText(m.score, m.total)})</span>
              </td>
              {sections.map((s) => {
                const sec = m.sections[s];
                return (
                  <td key={s} className="py-1.5 text-right">
                    {sec ? pctText(sec.correct, sec.total) : "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {items.some((m) => m.skillChanges.length > 0) && (
        <ul className="mt-2 space-y-0.5 text-xs text-ink-600">
          {items.flatMap((m) =>
            m.skillChanges.map((c) => (
              <li key={`${m.id}-${c.skill}`}>
                {formatDay(m.date)} · {skillChangeText(c)}
              </li>
            )),
          )}
        </ul>
      )}
    </div>
  );
}

/** Kết quả kiểm tra Unit / nhảy cóc theo từng Unit (hiện cạnh lộ trình). */
export function unitBadge(status: AssessmentsOverview["units"][number] | undefined) {
  if (!status) return null;
  if (status.status === "skipped") return { cls: "bg-sky-100 text-sky-800", text: `Nhảy cóc · ${status.lastPct}%` };
  if (status.status === "review") return { cls: "bg-orange-100 text-orange-800", text: `Cần ôn · ${status.lastPct}%` };
  return { cls: "bg-green-100 text-green-800", text: `✓ ${status.lastPct}%` };
}

export { ASSESSMENT_KIND_LABELS };
