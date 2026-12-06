import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HSK_LEVELS, DAILY_MINUTES_OPTIONS, type DailyMinutesOption, type LearningPath, type OnboardingResult } from "@cl/shared";
import { useState } from "react";
import { FormError } from "../../components/form";
import { api } from "../../lib/api";
import { PrimaryButton } from "../exercises/common";
import { ONBOARDING_RESULT_KEY, useOnboardingResult } from "./onboarding";
import { Choices, tomorrowStr } from "./SurveyForm";

function AdjustForm({ p, justSaved, onSaved }: { p: LearningPath; justSaved: boolean; onSaved: (version: number) => void }) {
  const qc = useQueryClient();
  const [target, setTarget] = useState(p.targetLevel);
  const [date, setDate] = useState(p.targetDate ?? "");
  const [minutes, setMinutes] = useState<DailyMinutesOption>(p.dailyMinutes as DailyMinutesOption);
  const [quota, setQuota] = useState("");

  const adjust = useMutation({
    mutationFn: api.adjustPath,
    onSuccess: (path) => {
      qc.setQueryData<OnboardingResult>(ONBOARDING_RESULT_KEY, (old) => (old ? { ...old, path } : old));
      setQuota("");
      onSaved(path.version);
    },
  });

  const quotaNum = quota.trim() === "" ? null : Number(quota);
  const quotaInvalid = quotaNum !== null && (!Number.isInteger(quotaNum) || quotaNum < 1 || quotaNum > 50);

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-500">
        Hiện tại: HSK {p.targetLevel} · {p.dailyMinutes} phút/ngày · {p.dailyNewQuota} từ mới/ngày (lộ trình phiên bản{" "}
        {p.version}). Mỗi lần dựng lại sẽ tạo phiên bản mới.
      </p>
      <div className="space-y-2">
        <p className="text-sm font-medium">Mục tiêu</p>
        <Choices options={[...HSK_LEVELS]} value={target} onChange={setTarget} label={(v) => `HSK ${v}`} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Ngày thi</p>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            min={tomorrowStr()}
            onChange={(e) => setDate(e.target.value)}
            className="border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-1.5 outline-none focus:border-son-600 focus-visible:outline-none"
          />
          {date && (
            <button type="button" onClick={() => setDate("")} className="text-sm text-ink-500 hover:text-son-600">
              Xoá
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Thời gian học mỗi ngày</p>
        <Choices options={DAILY_MINUTES_OPTIONS} value={minutes} onChange={setMinutes} label={(v) => `${v} phút`} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Số từ mới / ngày (để trống = tự tính)</p>
        <input
          type="number"
          min={1}
          max={50}
          value={quota}
          placeholder={String(p.dailyNewQuota)}
          onChange={(e) => setQuota(e.target.value)}
          className="w-28 border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-1.5 outline-none focus:border-son-600 focus-visible:outline-none"
        />
      </div>
      <FormError message={quotaInvalid ? "Số từ mới phải là số nguyên 1–50." : adjust.error?.message} />
      {justSaved && !adjust.isPending && !adjust.error && (
        <p className="text-sm text-green-700">Đã cập nhật lộ trình. Xem ở trang Lộ trình.</p>
      )}
      <PrimaryButton
        disabled={adjust.isPending || quotaInvalid}
        onClick={() =>
          adjust.mutate({ targetLevel: target, targetDate: date || null, dailyMinutes: minutes, dailyNewQuota: quotaNum })
        }
      >
        {adjust.isPending ? "Đang dựng lại…" : "Dựng lại lộ trình"}
      </PrimaryButton>
    </div>
  );
}

/** Chỉnh mục tiêu / ngày thi / thời gian học / số từ mới rồi dựng lại lộ trình (PLAN.md mục 6.1, 6.3). */
export function AdjustPathForm() {
  const result = useOnboardingResult();
  // Giữ ở đây vì AdjustForm được mount lại (key = version) sau mỗi lần dựng lại.
  const [savedVersion, setSavedVersion] = useState<number | null>(null);
  if (result.isPending) return <p className="text-sm text-ink-500">Đang tải…</p>;
  if (result.isError) return <p className="text-sm text-son-600">Không tải được lộ trình: {result.error.message}</p>;
  const p = result.data.path;
  return <AdjustForm key={p.version} p={p} justSaved={savedVersion === p.version} onSaved={setSavedVersion} />;
}
