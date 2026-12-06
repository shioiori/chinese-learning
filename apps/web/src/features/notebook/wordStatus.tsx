import type { LearnedStatus } from "@cl/shared";

/** Nhãn trạng thái của một từ (Sổ tay, chi tiết bài ở trang Lộ trình). `new` = chưa học. */
export const WORD_STATUS: Record<LearnedStatus | "new", { label: string; cls: string }> = {
  new: { label: "Chưa học", cls: "bg-ink-50 text-ink-500" },
  learning: { label: "Đang học", cls: "bg-amber-100 text-amber-800" },
  probably_known: { label: "Chắc đã biết", cls: "bg-ink-100 text-ink-600" },
  known: { label: "Đã biết", cls: "bg-sky-100 text-sky-800" },
  mastered: { label: "Thành thạo", cls: "bg-green-100 text-green-800" },
};

export function StatusChip({ status }: { status: LearnedStatus | "new" }) {
  const s = WORD_STATUS[status];
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}
