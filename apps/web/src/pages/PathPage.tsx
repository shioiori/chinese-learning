import { SKILL_KEYS, SKILL_LABELS, type LearningPath, type OnboardingResult } from "@cl/shared";
import { Link, useSearchParams } from "react-router";
import { useOnboardingResult } from "../features/onboarding/onboarding";
import { AvailableTests, MockHistory, ReviewUnitsList, unitBadge, useAssessments } from "../features/assessment/assessment";
import { useProgress } from "../features/progress/Dashboard";
import {
  CalibrationBanner,
  NotifyIssueBanner,
  ProgressCard,
  Section,
  formatDate,
  levelLabel,
  type ProgressCardId,
} from "../features/progress/Dashboard";

const LEVELS = ["1", "2", "3", "4", "5"] as const;

const QUOTA_SOURCE_LABELS: Record<LearningPath["quota"]["source"], string> = {
  auto: "tự tính",
  user: "bạn tự đặt",
  calibrated: "hiệu chỉnh hằng tuần",
};

function LevelSummary({ r }: { r: OnboardingResult }) {
  return (
    <Section title="Kết quả khảo sát ban đầu">
      <p className="text-2xl font-bold text-red-700">
        {r.overallLevel <= 0 ? "Bắt đầu từ HSK 1" : `HSK ${r.overallLevel}`}
      </p>
      {r.skippedPlacement ? (
        <p className="text-sm text-stone-500">Bạn chọn “chưa biết gì” nên bỏ qua bài kiểm tra.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SKILL_KEYS.map((k) => (
              <div key={k} className="rounded-md bg-stone-50 p-3 text-center">
                <div className="text-xs text-stone-500">{SKILL_LABELS[k]}</div>
                <div className="font-semibold">{levelLabel(r.skillLevels[k])}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-500">Trình độ tổng = mức thấp hơn giữa từ vựng và ngữ pháp.</p>
        </>
      )}
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Ước tính số từ đã biết</p>
        {LEVELS.map((l) => {
          const known = r.estKnownWords[l] ?? 0;
          const total = r.wordsPerLevel[l] ?? 0;
          const pct = total > 0 ? Math.round((known / total) * 100) : 0;
          return (
            <div key={l} className="flex items-center gap-2 text-sm">
              <span className="w-14 shrink-0">HSK {l}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-200">
                <div className="h-full bg-green-500" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-24 shrink-0 text-right text-stone-500">
                {known}/{total}
              </span>
            </div>
          );
        })}
      </div>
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
        {progress.data ? <MockHistory items={progress.data.mockTests} /> : <p className="text-sm text-stone-500">Đang tải…</p>}
      </Section>
    </div>
  );
}

function PathSummary({ p }: { p: LearningPath }) {
  const tests = useAssessments();
  const statusOf = new Map((tests.data?.units ?? []).map((u) => [u.unitId, u]));
  const reviewsAfter = new Map((tests.data?.reviewUnits ?? []).map((r) => [r.afterUnitId, r]));
  const late = p.targetDate && p.estFinishDate && p.estFinishDate > p.targetDate;
  const gapCount = p.units.filter((u) => u.kind === "gap").length;
  return (
    <Section title={`Lộ trình (phiên bản ${p.version})`}>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>
          Từ <b>{levelLabel(p.startLevel)}</b> đến <b>HSK {p.targetLevel}</b>
        </p>
        <p>
          <b>{p.dailyNewQuota}</b> từ mới / ngày ({QUOTA_SOURCE_LABELS[p.quota.source]}) · {p.dailyMinutes} phút / ngày
        </p>
        <p>
          Tổng: <b>{p.units.length}</b> Unit, <b>{p.totalNewWords}</b> từ mới
          {gapCount > 0 && ` (${gapCount} Unit lấp lỗ hổng)`}
        </p>
        <p>
          Dự kiến xong: <b>{formatDate(p.estFinishDate)}</b>
          {p.targetDate && (
            <>
              {" "}
              · ngày thi {formatDate(p.targetDate)}{" "}
              <span className={late ? "text-red-600" : "text-green-700"}>{late ? "(trễ hạn)" : "(kịp)"}</span>
            </>
          )}
        </p>
      </div>
      {p.quota.warning && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">⚠️ {p.quota.warning}</p>
      )}
      <div className="text-sm">
        <span className="text-stone-500">Trọng số kỹ năng trong bài hằng ngày: </span>
        {SKILL_KEYS.map((k) => `${SKILL_LABELS[k]} ×${p.skillWeights[k]}`).join(" · ")}
      </div>
      {p.units.length === 0 ? (
        <p className="text-sm text-stone-500">Bạn đã nắm hết nội dung đến cấp mục tiêu. Hãy nâng mục tiêu trong Cài đặt.</p>
      ) : (
        <ol className="max-h-96 space-y-1 overflow-y-auto pr-1 text-sm">
          {p.units.map((u, i) => {
            const badge = unitBadge(statusOf.get(u.unitId));
            const review = reviewsAfter.get(u.unitId);
            return [
            <li key={u.unitId} className="flex items-center gap-2 rounded-md px-2 py-1.5 odd:bg-stone-50">
              <span className="w-6 shrink-0 text-right text-stone-400">{i + 1}.</span>
              <span className="w-14 shrink-0 font-mono text-xs text-stone-500">{u.code}</span>
              <span className="flex-1">{u.title}</span>
              {u.kind === "gap" && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Lấp lỗ hổng</span>
              )}
              {badge && <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${badge.cls}`}>{badge.text}</span>}
              <span className="shrink-0 text-xs text-stone-500">
                {u.newWords} từ · {u.grammar} NP
              </span>
            </li>,
            review && (
              <li key={`review-${review.id}`} className="ml-8 flex items-center gap-2 rounded-md border border-orange-200 bg-orange-50 px-2 py-1.5">
                <span className="flex-1">🔁 Unit ôn tập {u.code}</span>
                <span className="shrink-0 text-xs text-orange-800">
                  ôn xong {review.cleared}/{review.words} từ
                </span>
              </li>
            ),
            ];
          })}
        </ol>
      )}
    </Section>
  );
}

type TabId = ProgressCardId | "path" | "placement" | "tests";

/** Menu dọc: mỗi lần hiện một card. Card đang chọn lưu ở ?tab= để tải lại trang vẫn giữ. */
const TABS: { id: TabId; label: string }[] = [
  { id: "target", label: "Tiến độ đến mục tiêu" },
  { id: "skills", label: "Trình độ theo kỹ năng" },
  { id: "levels", label: "Từ vựng theo cấp" },
  { id: "accuracy", label: "Độ chính xác & ôn tập" },
  { id: "tests", label: "Kiểm tra & thi thử" },
  { id: "path", label: "Lộ trình" },
  { id: "placement", label: "Kết quả khảo sát" },
];

/** Dashboard tiến độ (giai đoạn 8) + lộ trình + kết quả khảo sát (PLAN.md mục 5.3, 6, 8). */
export function PathPage() {
  const result = useOnboardingResult();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "target";
  if (result.isPending) return <p className="text-stone-500">Đang tải…</p>;
  if (result.isError) return <p className="text-red-600">Không tải được lộ trình: {result.error.message}</p>;
  const r = result.data;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Tiến độ & lộ trình học</h1>
        <Link to="/" state={{ start: true }} className="rounded-md bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700">
          Bắt đầu học →
        </Link>
      </div>
      <CalibrationBanner />
      <NotifyIssueBanner />
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <nav aria-label="Mục tiến độ & lộ trình" className="md:sticky md:top-4 md:w-48 md:shrink-0">
          <ul className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
            {TABS.map((t) => (
              <li key={t.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={tab === t.id ? "page" : undefined}
                  onClick={() => setParams({ tab: t.id }, { replace: true })}
                  className={`w-full whitespace-nowrap rounded-md px-3 py-2 text-left text-sm md:whitespace-normal ${
                    tab === t.id
                      ? "bg-red-50 font-medium text-red-700 md:border-l-2 md:border-red-600"
                      : "text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          {tab === "path" ? (
            <PathSummary p={r.path} />
          ) : tab === "placement" ? (
            <LevelSummary r={r} />
          ) : tab === "tests" ? (
            <TestsCard />
          ) : (
            <ProgressCard id={tab} />
          )}
        </div>
      </div>
      <p className="text-center text-sm text-stone-500">
        Muốn đổi mục tiêu, ngày thi, thời gian học hay số từ mới mỗi ngày?{" "}
        <Link to="/settings" className="text-red-700 underline underline-offset-2 hover:text-red-800">
          Chỉnh lộ trình trong Cài đặt →
        </Link>
      </p>
    </div>
  );
}
