import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { HSK_LEVELS, type GrammarInfo, type LearnedGrammarResponse } from "@cl/shared";
import type { ReactNode } from "react";
import { api } from "../../lib/api";
import { ErrorText } from "../exercises/common";
import { GrammarBody } from "../exercises/Grammar";

type Point = LearnedGrammarResponse["points"][number];

/** Bỏ dấu + chữ thường để tìm "ca" khớp "câu", "ba" khớp "把". */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

function matches(p: Point, q: string): boolean {
  const needle = fold(q.trim());
  if (!needle) return true;
  const g = p.grammar;
  return [g.title, g.structure, g.explanationVi, g.code, ...g.examples.map((e) => e.zh)].some((s) => fold(s).includes(needle));
}

/** Một dòng điểm ngữ pháp: tên + cấu trúc, bấm để mở giải thích + ví dụ. */
export function GrammarRow({ grammar: g, aside }: { grammar: GrammarInfo; aside?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-ink-50 sm:flex-row sm:items-center sm:gap-4"
      >
        <span className="flex-1 space-y-1">
          <span className="block font-medium text-ink-900">{g.title}</span>
          <span className="block text-son-700" lang="zh-CN">
            {g.structure}
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
          {aside}
        </span>
      </button>
      {open && (
        <div className="px-4 pb-4">
          <GrammarBody grammar={g} />
        </div>
      )}
    </li>
  );
}

/** Sổ tay — phần ngữ pháp: các điểm đã học (đã gặp ở bài hằng ngày), lọc theo cấp / Unit, tìm kiếm. */
export function GrammarNotebook() {
  const q = useQuery({ queryKey: ["learned-grammar"], queryFn: api.learnedGrammar });
  const [params, setParams] = useSearchParams();
  const level = Number(params.get("level")) || 0;
  const unitId = Number(params.get("unit")) || 0;
  const [search, setSearch] = useState("");

  function setParam(key: string, value: string | null) {
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (value) n.set(key, value);
        else n.delete(key);
        if (key === "level") n.delete("unit");
        return n;
      },
      { replace: true },
    );
  }

  const points = q.data?.points;
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of points ?? []) m.set(p.grammar.level, (m.get(p.grammar.level) ?? 0) + 1);
    return m;
  }, [points]);
  const unitMap = useMemo(() => new Map((q.data?.units ?? []).map((u) => [u.id, u])), [q.data?.units]);
  const units = useMemo(() => (q.data?.units ?? []).filter((u) => !level || u.level === level), [q.data?.units, level]);
  const listed = useMemo(
    () =>
      (points ?? []).filter(
        (p) => (!level || p.grammar.level === level) && (!unitId || p.unitId === unitId) && matches(p, search),
      ),
    [points, level, unitId, search],
  );

  if (q.isPending) return <p className="text-ink-500">Đang tải…</p>;
  if (q.error) return <ErrorText error={q.error} />;
  if (!points || points.length === 0) {
    return (
      <div className="card space-y-2 p-6 text-center">
        <p className="text-ink-700">Bạn chưa học điểm ngữ pháp nào. Điểm ngữ pháp mới xuất hiện trong bài Mỗi ngày theo tiến độ từng bài.</p>
        <Link to="/" className="btn btn-primary">
          Vào bài Mỗi ngày
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-4">
        <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
          <div className="seg" role="group" aria-label="Cấp HSK">
            <button type="button" aria-pressed={!level} onClick={() => setParam("level", null)} className="seg-item">
              Tất cả
            </button>
            {HSK_LEVELS.filter((l) => counts.has(l)).map((l) => (
              <button key={l} type="button" aria-pressed={l === level} onClick={() => setParam("level", String(l))} className="seg-item">
                HSK {l} <span className="opacity-70">({counts.get(l)})</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="flex-1">
            <span className="sr-only">Unit</span>
            <select
              value={unitId || ""}
              onChange={(e) => setParam("unit", e.target.value || null)}
              className="w-full border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-2 text-base outline-none hover:border-ink-400 focus:border-son-600"
            >
              <option value="">Mọi Unit</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex-1">
            <span className="sr-only">Tìm ngữ pháp</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên, cấu trúc, giải thích…"
              className="w-full border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-2 text-base outline-none placeholder:text-ink-400 hover:border-ink-400 focus:border-son-600"
            />
          </label>
        </div>
      </div>
      <p className="text-sm text-ink-500">{listed.length} điểm ngữ pháp</p>
      {listed.length === 0 ? (
        <p className="card p-6 text-center text-ink-500">Không có điểm ngữ pháp nào khớp bộ lọc.</p>
      ) : (
        <ul className="card divide-y divide-ink-200">
          {listed.map((p) => {
            const unit = p.unitId == null ? undefined : unitMap.get(p.unitId);
            return (
              <GrammarRow
                key={p.grammar.id}
                grammar={p.grammar}
                aside={
                  <>
                    <span className="chip bg-son-50 text-son-700">HSK {p.grammar.level}</span>
                    {unit && <span className="text-ink-500">{unit.code}</span>}
                  </>
                }
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
