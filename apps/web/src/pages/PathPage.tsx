import { useQuery } from "@tanstack/react-query";
import { HSK_LEVELS, MAX_HSK_LEVEL, SKILL_KEYS, SKILL_LABELS, type LearningPath, type UnitListResponse } from "@cl/shared";
import { useEffect } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { api } from "../lib/api";
import { speak } from "../lib/tts";
import { useOnboardingResult } from "../features/onboarding/onboarding";
import { unitBadge, useAssessments } from "../features/assessment/assessment";
import { Section, formatDate, levelLabel } from "../features/progress/Dashboard";
import { ErrorText } from "../features/exercises/common";
import { GrammarRow } from "../features/notebook/GrammarNotebook";
import { StatusChip } from "../features/notebook/wordStatus";
import { IconAlert, IconRepeat } from "../components/icons";

type UnitRow = UnitListResponse["units"][number];

const QUOTA_SOURCE_LABELS: Record<LearningPath["quota"]["source"], string> = {
  auto: "tự tính",
  user: "bạn tự đặt",
  calibrated: "hiệu chỉnh hằng tuần",
};

/** Tab cũ của trang /path (trước khi tách trang Tiến độ) → chuyển sang /progress. */
const OLD_PROGRESS_TABS = new Set(["target", "skills", "levels", "accuracy", "tests", "placement"]);

/** Tóm tắt lộ trình: phạm vi, tốc độ, ngày dự kiến, trọng số kỹ năng. */
function PathOverview({ p }: { p: LearningPath }) {
  const late = p.targetDate && p.estFinishDate && p.estFinishDate > p.targetDate;
  const gapCount = p.units.filter((u) => u.kind === "gap").length;
  return (
    <Section title={`Lộ trình của bạn (phiên bản ${p.version})`}>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>
          Từ <b>{levelLabel(p.startLevel)}</b> đến <b>HSK {MAX_HSK_LEVEL}</b> · mục tiêu <b>HSK {p.targetLevel}</b> (để tham khảo)
        </p>
        <p>
          <b>{p.dailyNewQuota}</b> từ mới / ngày ({QUOTA_SOURCE_LABELS[p.quota.source]}) · {p.dailyMinutes} phút / ngày
        </p>
        <p>
          Tổng: <b>{p.units.length}</b> bài, <b>{p.totalNewWords}</b> từ mới
          {gapCount > 0 && ` (${gapCount} bài lấp lỗ hổng)`} · tới HSK {p.targetLevel}: <b>{p.targetNewWords}</b> từ
        </p>
        <p>
          Dự kiến đạt HSK {p.targetLevel}: <b>{formatDate(p.estFinishDate)}</b>
          {p.targetDate && (
            <>
              {" "}
              · ngày thi {formatDate(p.targetDate)}{" "}
              <span className={late ? "text-son-600" : "text-green-700"}>{late ? "(trễ hạn)" : "(kịp)"}</span>
            </>
          )}
        </p>
        <p>
          Dự kiến xong cả lộ trình: <b>{formatDate(p.allFinishDate)}</b>
        </p>
        <p className="text-ink-600">
          Trọng số kỹ năng: {SKILL_KEYS.map((k) => `${SKILL_LABELS[k]} ×${p.skillWeights[k]}`).join(" · ")}
        </p>
      </div>
      {p.quota.warning && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          <IconAlert className="mt-0.5 shrink-0" /> {p.quota.warning}
        </p>
      )}
    </Section>
  );
}

/** Nhãn tiến độ của một bài: đang học / xong / đã biết (ngoài lộ trình) / số từ đã học. */
function progressChip(u: UnitRow, currentId: number | null): { text: string; cls: string } | null {
  if (u.id === currentId) return { text: "Đang học", cls: "bg-son-600 text-white" };
  if (!u.inPath) return { text: "Đã biết", cls: "bg-ink-100 text-ink-600" };
  if (u.words > 0 && u.learnedWords >= u.words) return { text: "Đã học xong", cls: "bg-green-100 text-green-800" };
  if (u.learnedWords > 0) return { text: `${u.learnedWords}/${u.words} từ`, cls: "bg-amber-100 text-amber-800" };
  return null;
}

/** Mục lục: các bài của một cấp, bài ngoài lộ trình mờ đi nhưng vẫn bấm xem được. */
function UnitToc({
  units,
  level,
  currentId,
  selectedId,
  onLevel,
  onSelect,
}: {
  units: UnitRow[];
  level: number;
  currentId: number | null;
  selectedId: number;
  onLevel: (l: number) => void;
  onSelect: (id: number) => void;
}) {
  const tests = useAssessments();
  const statusOf = new Map((tests.data?.units ?? []).map((u) => [u.unitId, u]));
  const reviewsAfter = new Map((tests.data?.reviewUnits ?? []).map((r) => [r.afterUnitId, r]));
  const levels = HSK_LEVELS.filter((l) => units.some((u) => u.level === l));
  const listed = units.filter((u) => u.level === level);
  return (
    <section className="card space-y-3 p-4">
      {/* Đủ 6 cấp trong khung hẹp: nút chia đều chiều ngang, không phải cuộn ngang. */}
      <div className="seg flex w-full" role="group" aria-label="Cấp HSK">
        {levels.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={l === level}
            onClick={() => onLevel(l)}
            className="seg-item flex-1 px-0 text-xs"
            title={`HSK ${l}`}
          >
            HSK {l}
          </button>
        ))}
      </div>
      <ol className="space-y-1">
        {listed.map((u) => {
          const test = unitBadge(statusOf.get(u.id));
          const chip = test?.text.startsWith("Nhảy cóc") ? null : progressChip(u, currentId);
          const review = reviewsAfter.get(u.id);
          return (
            <li key={u.id}>
              <button
                type="button"
                aria-current={u.id === selectedId ? "true" : undefined}
                onClick={() => onSelect(u.id)}
                className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  u.id === selectedId ? "bg-son-50 ring-1 ring-son-200" : "hover:bg-ink-50"
                } ${u.inPath ? "" : "opacity-60"}`}
              >
                <span className="w-12 shrink-0 pt-0.5 font-mono text-xs text-ink-500">{u.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink-900">{u.title}</span>
                  <span className="mt-0.5 block text-xs text-ink-500">
                    {u.words} từ · {u.grammar} ngữ pháp
                  </span>
                  {(chip || test || u.kind === "gap") && (
                    <span className="mt-1 flex flex-wrap gap-1 text-xs">
                      {chip && <span className={`chip ${chip.cls}`}>{chip.text}</span>}
                      {u.kind === "gap" && <span className="chip bg-amber-100 text-amber-800">Lấp lỗ hổng</span>}
                      {test && <span className={`chip ${test.cls}`}>{test.text}</span>}
                    </span>
                  )}
                </span>
              </button>
              {review && (
                <div className="mb-1 ml-15 mt-1 flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1.5 text-sm">
                  <span className="flex flex-1 items-center gap-1.5">
                    <IconRepeat className="shrink-0" /> Bài ôn tập {u.code}
                  </span>
                  <span className="shrink-0 text-xs text-orange-800">
                    ôn xong {review.cleared}/{review.words} từ
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Chi tiết bài: các từ và điểm ngữ pháp sẽ học (ngữ pháp mở ra xem cấu trúc, giải thích, ví dụ). */
function UnitDetail({ id, row, onBack }: { id: number; row?: UnitRow; onBack: () => void }) {
  const q = useQuery({ queryKey: ["unit", id], queryFn: () => api.unit(id) });
  if (q.isPending) return <p className="card p-6 text-ink-500">Đang tải…</p>;
  if (q.error) return <ErrorText error={q.error} />;
  const { unit, words, grammar } = q.data;
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm text-son-700 hover:text-son-800 md:hidden">
        ← Mục lục
      </button>
      <section className="card space-y-2 p-5">
        <p className="font-mono text-xs text-ink-500">
          {unit.code} · HSK {unit.level}
        </p>
        <h2 className="text-xl font-semibold">{unit.title}</h2>
        <p className="text-sm text-ink-600">{unit.topic}</p>
        {row && !row.inPath && (
          <p className="text-sm text-ink-500">Bài này không nằm trong lộ trình của bạn (đã biết phần lớn hoặc đã kiểm tra vượt).</p>
        )}
        {row?.kind === "gap" && <p className="text-sm text-amber-800">Bài lấp lỗ hổng: học trước các bài của cấp mới.</p>}
      </section>

      <section className="card">
        <h3 className="flex items-baseline justify-between gap-2 px-4 pb-2 pt-4 font-semibold">
          Từ vựng
          <span className="text-sm font-normal text-ink-500">
            {words.filter((w) => w.status !== "new").length}/{words.length} đã học
          </span>
        </h3>
        {words.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-500">Bài này không có từ mới.</p>
        ) : (
          <ul className="divide-y divide-ink-200 border-t border-ink-200">
            {words.map(({ word, status }) => (
              <li key={word.id} className="flex items-center gap-3 px-4 py-2.5 sm:gap-4">
                <button
                  type="button"
                  onClick={() => speak(word.hanzi)}
                  title="Nghe phát âm"
                  className="min-w-10 shrink-0 text-left text-2xl font-medium hover:text-son-600"
                  lang="zh-CN"
                >
                  {word.hanzi}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-son-700">
                    {word.pinyin}
                    {word.hanviet && <span className="ml-2 text-xs font-normal uppercase text-ink-500">{word.hanviet}</span>}
                  </div>
                  <div className="line-clamp-2 text-sm text-ink-700">{word.meaning}</div>
                </div>
                <StatusChip status={status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h3 className="flex items-baseline justify-between gap-2 px-4 pb-2 pt-4 font-semibold">
          Ngữ pháp
          <span className="text-sm font-normal text-ink-500">
            {grammar.filter((g) => g.learned).length}/{grammar.length} đã học
          </span>
        </h3>
        {grammar.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-500">Bài này không có điểm ngữ pháp mới.</p>
        ) : (
          <ul className="divide-y divide-ink-200 border-t border-ink-200">
            {grammar.map(({ grammar: g, learned }) => (
              <GrammarRow
                key={g.id}
                grammar={g}
                aside={
                  <span className={`chip ${learned ? "bg-amber-100 text-amber-800" : "bg-ink-50 text-ink-500"}`}>
                    {learned ? "Đã học" : "Chưa học"}
                  </span>
                }
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * Trang Lộ trình: tóm tắt lộ trình + mục lục mọi bài của web (theo cấp, như mục lục sách).
 * Bấm một bài để xem các từ và điểm ngữ pháp của bài (PLAN.md mục 6, 8).
 * Máy tính: mục lục bên trái, chi tiết bên phải (mặc định bài đang học). Điện thoại: mục lục, bấm bài thì mở chi tiết.
 */
export function PathPage() {
  const result = useOnboardingResult();
  const units = useQuery({ queryKey: ["units"], queryFn: api.units });
  const [params, setParams] = useSearchParams();
  const unitParam = Number(params.get("unit")) || 0;
  // Điện thoại: chi tiết thay chỗ mục lục nên cuộn lên đầu trang.
  useEffect(() => {
    if (unitParam && window.matchMedia("(max-width: 767px)").matches) window.scrollTo({ top: 0 });
  }, [unitParam]);

  const oldTab = params.get("tab");
  if (oldTab && OLD_PROGRESS_TABS.has(oldTab)) return <Navigate to={`/progress?tab=${oldTab}`} replace />;
  if (result.isPending || units.isPending) return <p className="text-ink-500">Đang tải…</p>;
  if (result.isError) return <p className="text-son-600">Không tải được lộ trình: {result.error.message}</p>;
  if (units.isError) return <ErrorText error={units.error} />;

  const list = units.data.units;
  const currentId = units.data.currentUnitId;
  const shownId = unitParam || currentId || list[0]?.id || 0;
  const shown = list.find((u) => u.id === shownId);
  const level = Number(params.get("level")) || shown?.level || HSK_LEVELS[0];

  /** Chọn bài thì thêm vào lịch sử (nút Back của điện thoại quay về mục lục); đổi cấp thì thay thế. */
  function update(next: Record<string, string | null>, replace = true) {
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.delete("tab");
        for (const [k, v] of Object.entries(next)) {
          if (v) n.set(k, v);
          else n.delete(k);
        }
        return n;
      },
      { replace },
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Lộ trình học</h1>
        <Link to="/" state={{ start: true }} className="btn btn-primary">
          Bắt đầu học →
        </Link>
      </div>
      <div className={unitParam ? "hidden md:block" : ""}>
        <PathOverview p={result.data.path} />
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <div
          className={`md:sticky md:top-20 md:max-h-[calc(100dvh-6rem)] md:w-80 md:shrink-0 md:overflow-y-auto ${
            unitParam ? "hidden md:block" : ""
          }`}
        >
          <UnitToc
            units={list}
            level={level}
            currentId={currentId}
            selectedId={shownId}
            onLevel={(l) => update({ level: String(l) })}
            onSelect={(id) => update({ unit: String(id) }, false)}
          />
        </div>
        <div className={`min-w-0 flex-1 ${unitParam ? "" : "hidden md:block"}`}>
          {shownId ? (
            <UnitDetail id={shownId} row={shown} onBack={() => update({ unit: null })} />
          ) : (
            <p className="card p-6 text-center text-ink-500">Chọn một bài để xem từ và ngữ pháp.</p>
          )}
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
