import { HSK_LEVELS, SKILL_KEYS, SKILL_LABELS, type OnboardingResult } from "@cl/shared";
import { Link, useSearchParams } from "react-router";
import { useOnboardingResult } from "../features/onboarding/onboarding";
import { AvailableTests, MockHistory, ReviewUnitsList } from "../features/assessment/assessment";
import {
  CalibrationBanner,
  NotifyIssueBanner,
  ProgressCard,
  Section,
  levelLabel,
  useProgress,
  type ProgressCardId,
} from "../features/progress/Dashboard";

function LevelSummary({ r }: { r: OnboardingResult }) {
  return (
    <Section title="Kết quả khảo sát ban đầu">
      <p className="text-2xl font-semibold text-son-700">
        {r.overallLevel <= 0 ? "Bắt đầu từ HSK 1" : `HSK ${r.overallLevel}`}
      </p>
      {r.skippedPlacement ? (
        <p className="text-sm text-ink-500">Bạn chọn “chưa biết gì” nên bỏ qua bài kiểm tra.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SKILL_KEYS.map((k) => (
              <div key={k} className="rounded-lg bg-ink-50 p-3 text-center">
                <div className="text-xs text-ink-500">{SKILL_LABELS[k]}</div>
                <div className="font-semibold">{levelLabel(r.skillLevels[k])}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-ink-500">Trình độ tổng = mức thấp hơn giữa từ vựng và ngữ pháp.</p>
        </>
      )}
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Ước tính số từ đã biết</p>
        {HSK_LEVELS.map((l) => {
          const known = r.estKnownWords[String(l)] ?? 0;
          const total = r.wordsPerLevel[String(l)] ?? 0;
          const pct = total > 0 ? Math.round((known / total) * 100) : 0;
          return (
            <div key={l} className="flex items-center gap-2 text-sm">
              <span className="w-14 shrink-0">HSK {l}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-200">
                <div className="h-full bg-green-500" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-24 shrink-0 text-right text-ink-500">
                {known}/{total}
              </span>
            </div>
          );
        })}
      </div>
      <Link to="/path" className="inline-block text-sm text-son-700 underline underline-offset-2 hover:text-son-800">
        Xem lộ trình học →
      </Link>
    </Section>
  );
}

/** Tab "Kiểm tra & thi thử" (giai đoạn 10): bài đang mở, Unit ôn tập, lịch sử đề thi thử. */
function TestsCard() {
  const progress = useProgress();
  return (
    <div className="space-y-4">
      <Section title="Bài kiểm tra đang mở">
        <AvailableTests />
        <ReviewUnitsList />
      </Section>
      <Section title="Lịch sử đề thi thử">
        {progress.data ? <MockHistory items={progress.data.mockTests} /> : <p className="text-sm text-ink-500">Đang tải…</p>}
      </Section>
    </div>
  );
}

type TabId = ProgressCardId | "placement" | "tests";

/** Menu dọc: mỗi lần hiện một card. Card đang chọn lưu ở ?tab= để tải lại trang vẫn giữ. */
const TABS: { id: TabId; label: string }[] = [
  { id: "target", label: "Tiến độ đến mục tiêu" },
  { id: "skills", label: "Trình độ theo kỹ năng" },
  { id: "levels", label: "Từ vựng theo cấp" },
  { id: "accuracy", label: "Độ chính xác & ôn tập" },
  { id: "tests", label: "Kiểm tra & thi thử" },
  { id: "placement", label: "Kết quả khảo sát" },
];

/** Trang Tiến độ: Dashboard (giai đoạn 8), kiểm tra & thi thử, kết quả khảo sát (PLAN.md mục 5.3, 8). */
export function ProgressPage() {
  const result = useOnboardingResult();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "target";
  if (result.isPending) return <p className="text-ink-500">Đang tải…</p>;
  if (result.isError) return <p className="text-son-600">Không tải được tiến độ: {result.error.message}</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tiến độ học</h1>
        <Link to="/" state={{ start: true }} className="btn btn-primary">
          Bắt đầu học →
        </Link>
      </div>
      <CalibrationBanner />
      <NotifyIssueBanner />
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <nav aria-label="Mục tiến độ" className="md:sticky md:top-4 md:w-48 md:shrink-0">
          <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:px-0 md:pb-0">
            {TABS.map((t) => (
              <li key={t.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={tab === t.id ? "page" : undefined}
                  onClick={() => setParams({ tab: t.id }, { replace: true })}
                  className={`w-full whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors md:whitespace-normal ${
                    tab === t.id
                      ? "bg-son-600 text-white"
                      : "border border-ink-200 bg-surface text-ink-600 hover:text-ink-900 md:border-transparent md:bg-transparent md:hover:bg-ink-100"
                  }`}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          {tab === "placement" ? <LevelSummary r={result.data} /> : tab === "tests" ? <TestsCard /> : <ProgressCard id={tab} />}
        </div>
      </div>
      <p className="text-center text-sm text-ink-500">
        Muốn đổi mục tiêu, ngày thi, thời gian học hay số từ mới mỗi ngày?{" "}
        <Link to="/settings" className="text-son-700 underline underline-offset-2 hover:text-son-800">
          Chỉnh lộ trình trong Cài đặt →
        </Link>
      </p>
    </div>
  );
}
