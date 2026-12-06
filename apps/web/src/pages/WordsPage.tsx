import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { LearnedStatus, LearnedWordsResponse } from "@cl/shared";
import { api } from "../lib/api";
import { speak } from "../lib/tts";
import { CardSpeak } from "../features/exercises/Flashcard";
import { StrokeHanzi } from "../features/exercises/StrokeHanzi";
import { ErrorText } from "../features/exercises/common";

type Entry = LearnedWordsResponse["words"][number];

const STATUS: Record<LearnedStatus, { label: string; cls: string }> = {
  learning: { label: "Đang học", cls: "bg-amber-100 text-amber-800" },
  probably_known: { label: "Chắc đã biết", cls: "bg-ink-100 text-ink-600" },
  known: { label: "Đã biết", cls: "bg-sky-100 text-sky-800" },
  mastered: { label: "Thành thạo", cls: "bg-green-100 text-green-800" },
};

const PAGE = 100;

/** Bỏ dấu + chữ thường để tìm "xue xi" khớp "xuéxí", "hoc" khớp "học". */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

function matches(e: Entry, q: string): boolean {
  if (!q) return true;
  const { hanzi, pinyin, meaning } = e.word;
  if (hanzi.includes(q.trim())) return true;
  const needle = fold(q).replace(/\s+/g, "");
  return [pinyin, meaning].some((s) => fold(s).replace(/\s+/g, "").includes(needle));
}

function StatusChip({ status }: { status: LearnedStatus }) {
  const s = STATUS[status];
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

/** Dạng danh sách: chữ Hán (bấm để nghe), pinyin, nghĩa, trạng thái. Hiện dần mỗi lần 100 từ. */
function WordList({ entries, showLevel }: { entries: Entry[]; showLevel: boolean }) {
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [entries]);
  if (entries.length === 0) return <p className="card p-6 text-center text-ink-500">Không có từ nào khớp bộ lọc.</p>;
  return (
    <div className="space-y-3">
      <ul className="card divide-y divide-ink-200">
        {entries.slice(0, shown).map(({ word, status }) => (
          <li key={word.id} className="flex items-center gap-3 px-4 py-3 sm:gap-4">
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
              <div className="text-sm font-medium text-son-700">{word.pinyin}</div>
              <div className="line-clamp-2 text-sm text-ink-700">{word.meaning}</div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
              {showLevel && <span className="chip bg-son-50 text-son-700">HSK {word.hskLevel}</span>}
              <StatusChip status={status} />
            </div>
          </li>
        ))}
      </ul>
      {shown < entries.length && (
        <div className="text-center">
          <button type="button" className="btn btn-secondary" onClick={() => setShown((n) => n + PAGE)}>
            Hiện thêm ({entries.length - shown} từ)
          </button>
        </div>
      )}
    </div>
  );
}

type Unit = LearnedWordsResponse["units"][number];

/** Nghĩa đầy đủ (không cắt ngắn): nghĩa Việt; từ chưa có nghĩa Việt thì dùng nghĩa ngắn sẵn có. */
function fullMeaning(e: Entry): string[] {
  const src = e.word.meaningVi?.trim();
  if (!src) return [e.word.meaning];
  return src
    .split(";")
    .map((m) => m.trim())
    .filter(Boolean);
}

/**
 * Dạng thẻ: một mặt, không lật. Bên trái chữ Hán (tự viết từng nét khi hiện thẻ), bên phải mọi thông tin còn lại.
 * Màn hẹp thì chữ ở trên, thông tin ở dưới. Không chấm điểm, không đổi lịch ôn.
 */
function WordCards({ entries, units }: { entries: Entry[]; units: Map<number, Unit> }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => setIdx(0), [entries]);

  const total = entries.length;
  const go = (d: number) => {
    if (total === 0) return;
    setIdx((i) => (i + d + total) % total);
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (total === 0) return <p className="card p-6 text-center text-ink-500">Không có từ nào khớp bộ lọc.</p>;
  const entry = entries[Math.min(idx, total - 1)]!;
  const { word, status } = entry;
  const unit = entry.unitId == null ? undefined : units.get(entry.unitId);

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-500">
        Thẻ <b className="text-ink-900">{idx + 1}</b> / {total}
      </p>

      <div className="card flex min-h-64 flex-col overflow-hidden sm:flex-row">
        <div className="flex items-center justify-center p-6 pb-0 sm:w-3/5 sm:p-4">
          <StrokeHanzi key={word.id} text={word.hanzi} large />
        </div>
        <div className="flex flex-col justify-center gap-3 p-6 sm:w-2/5 sm:pl-2">
          <div className="flex items-center gap-2">
            <span className="text-2xl font-medium text-son-700">{word.pinyin}</span>
            <CardSpeak text={word.hanzi} />
          </div>
          {word.hanviet && (
            <p className="text-ink-600">
              Hán Việt: <span className="font-medium uppercase tracking-wide text-ink-900">{word.hanviet}</span>
            </p>
          )}
          <ul className="space-y-1 text-ink-800">
            {fullMeaning(entry).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="chip bg-son-50 text-son-700">HSK {word.hskLevel}</span>
            <StatusChip status={status} />
          </div>
          {unit && (
            <p className="text-sm text-ink-500">
              {unit.code} · {unit.title}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => go(-1)}>
          ← Trước
        </button>
        <button type="button" className="btn btn-ink" onClick={() => go(1)}>
          Sau →
        </button>
      </div>
    </div>
  );
}

const LEVELS = [1, 2, 3, 4, 5];

/** Sổ từ: xem lại mọi từ đã học, dạng danh sách hoặc thẻ một mặt; lọc theo cấp, Unit, tìm kiếm (danh sách). */
export function WordsPage() {
  const q = useQuery({ queryKey: ["learned-words"], queryFn: api.learnedWords });
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "cards" ? "cards" : "list";
  const level = Number(params.get("level")) || 0;
  const unitId = Number(params.get("unit")) || 0;
  const [search, setSearch] = useState("");

  function setParam(key: string, value: string | null) {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (value) n.set(key, value);
        else n.delete(key);
        if (key === "level") n.delete("unit");
        return n;
      },
      { replace: true },
    );
  }

  const words = q.data?.words;
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of words ?? []) m.set(e.word.hskLevel, (m.get(e.word.hskLevel) ?? 0) + 1);
    return m;
  }, [words]);

  const units = useMemo(
    () => (q.data?.units ?? []).filter((u) => !level || u.level === level),
    [q.data?.units, level],
  );

  const unitMap = useMemo(() => new Map((q.data?.units ?? []).map((u) => [u.id, u])), [q.data?.units]);

  const filtered = useMemo(
    () =>
      (words ?? []).filter(
        (e) => (!level || e.word.hskLevel === level) && (!unitId || e.unitId === unitId),
      ),
    [words, level, unitId],
  );
  const listed = useMemo(() => filtered.filter((e) => matches(e, search)), [filtered, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Sổ từ</h1>
          <p className="text-sm text-ink-500">
            {words ? `${words.length} từ đã học` : "Xem lại các từ đã học"}
          </p>
        </div>
        <div className="seg" role="group" aria-label="Cách xem">
          <button type="button" aria-pressed={view === "list"} onClick={() => setParam("view", null)} className="seg-item px-4">
            Danh sách
          </button>
          <button type="button" aria-pressed={view === "cards"} onClick={() => setParam("view", "cards")} className="seg-item px-4">
            Thẻ từ
          </button>
        </div>
      </div>

      {q.isPending && <p className="text-ink-500">Đang tải…</p>}
      <ErrorText error={q.error} />

      {words && words.length === 0 && (
        <div className="card space-y-2 p-6 text-center">
          <p className="text-ink-700">Bạn chưa học từ nào.</p>
          <Link to="/" className="btn btn-primary">
            Vào bài Mỗi ngày
          </Link>
        </div>
      )}

      {words && words.length > 0 && (
        <>
          <div className="card space-y-3 p-4">
            <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
              <div className="seg" role="group" aria-label="Cấp HSK">
                <button type="button" aria-pressed={!level} onClick={() => setParam("level", null)} className="seg-item">
                  Tất cả
                </button>
                {LEVELS.filter((l) => counts.has(l)).map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={l === level}
                    onClick={() => setParam("level", String(l))}
                    className="seg-item"
                  >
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
              {view === "list" && (
                <label className="flex-1">
                  <span className="sr-only">Tìm từ</span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm chữ Hán, pinyin hoặc nghĩa…"
                    className="w-full border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-2 text-base outline-none placeholder:text-ink-400 hover:border-ink-400 focus:border-son-600"
                  />
                </label>
              )}
            </div>
          </div>

          {view === "list" ? (
            <>
              <p className="text-sm text-ink-500">{listed.length} từ</p>
              <WordList entries={listed} showLevel={!level} />
            </>
          ) : (
            <WordCards entries={filtered} units={unitMap} />
          )}
        </>
      )}
    </div>
  );
}
