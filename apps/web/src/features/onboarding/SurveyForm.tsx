import { useMutation } from "@tanstack/react-query";
import {
  HSK_LEVELS,
  DEFAULT_TARGET_LEVEL,
  SKILL_KEYS,
  SKILL_LABELS,
  STUDY_DURATIONS,
  STUDY_PLACES,
  type SkillKey,
  type SurveyRequest,
} from "@cl/shared";
import { useState, type ReactNode } from "react";
import { FormError } from "../../components/form";
import { api } from "../../lib/api";
import { PrimaryButton } from "../exercises/common";

const DURATION_LABELS: Record<(typeof STUDY_DURATIONS)[number], string> = {
  none: "Chưa học",
  lt3m: "Dưới 3 tháng",
  "3to12m": "3–12 tháng",
  "1to2y": "1–2 năm",
  gt2y: "Trên 2 năm",
};
const PLACE_LABELS: Record<(typeof STUDY_PLACES)[number], string> = {
  self: "Tự học",
  center: "Trung tâm",
  university: "Đại học",
  other: "Khác",
};
const LEVEL_LABELS = ["Chưa biết gì", ...HSK_LEVELS.map((l) => `HSK ${l}`)];

/** Nhóm nút chọn một (radio dạng nút). */
export function Choices<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T | null;
  onChange: (v: T) => void;
  label: (v: T) => string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={`min-h-10 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${
            value === o ? "border-son-600 bg-son-600 text-white" : "border-ink-300 bg-surface text-ink-700 hover:border-ink-400"
          }`}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="font-medium">{title}</p>
      {children}
    </div>
  );
}

/** Ngày mai theo giờ máy (YYYY-MM-DD), làm min cho ô ngày thi. */
export function tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Phần A: hỏi đáp (PLAN.md mục 5.1). */
export function SurveyForm({ onDone }: { onDone: () => void }) {
  const [duration, setDuration] = useState<SurveyRequest["studyDuration"] | null>(null);
  const [place, setPlace] = useState<SurveyRequest["studyPlace"] | null>(null);
  const [selfLevel, setSelfLevel] = useState<number | null>(null);
  const [cert, setCert] = useState<"yes" | "no" | null>(null);
  const [target, setTarget] = useState<number>(DEFAULT_TARGET_LEVEL);
  const [examDate, setExamDate] = useState("");
  const [weak, setWeak] = useState<SkillKey | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = useMutation({ mutationFn: api.submitSurvey, onSuccess: onDone });

  function onSubmit() {
    if (!duration || !place || selfLevel === null || !cert || !weak) {
      setFormError("Vui lòng trả lời đủ các câu hỏi.");
      return;
    }
    setFormError(null);
    submit.mutate({
      studyDuration: duration,
      studyPlace: place,
      selfLevel,
      hasCertificate: cert === "yes",
      targetLevel: target,
      examDate: examDate || null,
      weakSkill: weak,
    });
  }

  return (
    <div className="space-y-6 card p-5 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Khảo sát trình độ · Phần A</h1>
        <p className="text-sm text-ink-500">Khoảng 2 phút. Chỉ làm một lần, dùng để dựng lộ trình học cho bạn.</p>
      </div>

      <Question title="1. Bạn đã học tiếng Trung bao lâu?">
        <Choices options={STUDY_DURATIONS} value={duration} onChange={setDuration} label={(v) => DURATION_LABELS[v]} />
      </Question>
      <Question title="2. Bạn học ở đâu?">
        <Choices options={STUDY_PLACES} value={place} onChange={setPlace} label={(v) => PLACE_LABELS[v]} />
      </Question>
      <Question title="3. Bạn tự đánh giá trình độ hiện tại?">
        <Choices options={[0, ...HSK_LEVELS]} value={selfLevel} onChange={setSelfLevel} label={(v) => LEVEL_LABELS[v]!} />
        {selfLevel === 0 && (
          <p className="text-sm text-ink-500">Bạn sẽ bỏ qua bài kiểm tra (phần B) và bắt đầu từ HSK 1.</p>
        )}
      </Question>
      <Question title="4. Bạn đã có chứng chỉ HSK chưa?">
        <Choices options={["yes", "no"] as const} value={cert} onChange={setCert} label={(v) => (v === "yes" ? "Có" : "Chưa")} />
      </Question>
      <Question title="5. Mục tiêu của bạn là cấp nào?">
        <Choices options={[...HSK_LEVELS]} value={target} onChange={setTarget} label={(v) => `HSK ${v}`} />
      </Question>
      <Question title="6. Ngày dự thi (nếu có)">
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={examDate}
            min={tomorrowStr()}
            onChange={(e) => setExamDate(e.target.value)}
            className="border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-1.5 outline-none focus:border-son-600 focus-visible:outline-none"
          />
          {examDate && (
            <button type="button" onClick={() => setExamDate("")} className="text-sm text-ink-500 hover:text-son-600">
              Xoá
            </button>
          )}
        </div>
      </Question>
      <Question title="7. Kỹ năng bạn thấy yếu nhất?">
        <Choices options={SKILL_KEYS} value={weak} onChange={setWeak} label={(v) => SKILL_LABELS[v]} />
      </Question>

      <FormError message={formError ?? submit.error?.message} />
      <div className="text-right">
        <PrimaryButton onClick={onSubmit} disabled={submit.isPending}>
          {submit.isPending ? "Đang lưu…" : selfLevel === 0 ? "Hoàn tất" : "Tiếp: làm bài kiểm tra →"}
        </PrimaryButton>
      </div>
    </div>
  );
}
