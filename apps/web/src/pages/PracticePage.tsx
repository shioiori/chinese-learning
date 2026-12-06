import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import {
  HSK_LEVELS,
  type ExerciseType,
  type HskLevel,
  type PracticeItem,
  type PreviewEntry,
  type Word,
} from "@cl/shared";
import { api } from "../lib/api";
import { Flashcard } from "../features/exercises/Flashcard";
import { FillBlank, Listening, Mcq } from "../features/exercises/Choice";
import { Reorder } from "../features/exercises/Reorder";
import { GrammarIntro } from "../features/exercises/Grammar";
import { PrimaryButton } from "../features/exercises/common";
import { speak } from "../lib/tts";

/** glyph: chữ Hán to làm "ảnh bìa" cho thẻ dạng bài. */
const TYPES: { type: ExerciseType; label: string; desc: string; glyph: string }[] = [
  { type: "flashcard", label: "Flashcard", desc: "Xem chữ, tự nhớ, tự chấm", glyph: "卡" },
  { type: "mcq", label: "Trắc nghiệm", desc: "Chữ Hán ↔ nghĩa", glyph: "选" },
  { type: "listening", label: "Nghe", desc: "Nghe và chọn chữ", glyph: "听" },
  { type: "reorder", label: "Sắp xếp câu", desc: "Ghép câu đúng thứ tự", glyph: "排" },
  { type: "fill_blank", label: "Điền từ", desc: "Chọn từ đúng cho chỗ trống", glyph: "填" },
];

function ItemView({ item, onNext }: { item: PracticeItem; onNext: (correct: boolean) => void }) {
  switch (item.type) {
    case "flashcard":
      return <Flashcard item={item} onNext={onNext} />;
    case "mcq":
      return <Mcq item={item} onNext={onNext} />;
    case "listening":
      return <Listening item={item} onNext={onNext} />;
    case "reorder":
      return <Reorder item={item} onNext={onNext} />;
    case "fill_blank":
      return <FillBlank item={item} onNext={onNext} />;
    case "grammar":
      return <GrammarIntro item={item} onNext={onNext} />;
  }
}

function NewBadge() {
  return <span className="chip bg-amber-100 text-amber-800">Mới</span>;
}

/** Một dòng từ: chữ Hán (bấm để nghe), pinyin, nghĩa. */
function WordRow({ word, isNew, action }: { word: Word; isNew: boolean; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:gap-4">
      <button
        type="button"
        onClick={() => speak(word.hanzi)}
        title="Nghe phát âm"
        className="min-w-10 shrink-0 whitespace-nowrap text-2xl font-medium hover:text-son-600"
        lang="zh-CN"
      >
        {word.hanzi}
      </button>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-son-700">{word.pinyin}</div>
        <div className="line-clamp-2 text-sm text-ink-700">{word.meaning}</div>
      </div>
      {isNew && <NewBadge />}
      {action}
    </li>
  );
}

/** Danh sách từ / điểm ngữ pháp của lượt luyện, hiện trước khi bắt đầu (mọi dạng bài). */
function LessonPreview({
  type,
  preview,
  onStart,
  onExit,
}: {
  type: ExerciseType;
  preview: PreviewEntry[];
  onStart: () => void;
  onExit: () => void;
}) {
  const byQuestion = type === "reorder" || type === "fill_blank";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm text-ink-500">
        <button type="button" onClick={onExit} className="hover:text-son-600">
          ← Thoát
        </button>
        <span>{preview.length} mục</span>
      </div>
      <div>
        <h2 className="text-xl font-semibold">
          {byQuestion ? "Từ / ngữ pháp trọng tâm của lượt này" : "Các từ sẽ học trong lượt này"}
        </h2>
        {byQuestion && preview.length > 0 && (
          <p className="text-sm text-ink-500">Mỗi câu trong lượt luyện một mục dưới đây.</p>
        )}
      </div>
      {preview.length > 0 ? (
        <ul className="divide-y divide-ink-200 card">
          {preview.map((e) =>
            e.kind === "word" ? (
              <WordRow key={`w-${e.word.id}`} word={e.word} isNew={e.isNew} />
            ) : (
              <li key={`g-${e.id}`} className="px-4 py-3">
                <div className="text-xs font-medium uppercase text-ink-400">Ngữ pháp</div>
                <div className="font-medium">{e.title}</div>
                {e.structure && <div className="text-sm text-son-700">{e.structure}</div>}
              </li>
            ),
          )}
        </ul>
      ) : (
        <p className="text-sm text-ink-500">Các câu trong lượt này chưa gắn từ hay điểm ngữ pháp mục tiêu.</p>
      )}
      <div className="flex justify-end">
        <PrimaryButton onClick={onStart}>Bắt đầu</PrimaryButton>
      </div>
    </div>
  );
}

/** Số từ mỗi lần tải thêm ở tab "Các từ cần học". */
const PATH_WORDS_PAGE = 30;
const PATH_WORDS_MAX = 200;

/**
 * Tab "Các từ cần học": từ mới còn phải học theo thứ tự lộ trình (bài hằng ngày lấy từ mới theo đúng thứ tự này).
 * Từ nào đã biết thì đánh dấu để bài các ngày sau bỏ qua, từ kế tiếp được đưa lên thay.
 */
function PathWords() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const level = Number(params.get("level")) || 0;
  const unit = Number(params.get("unit")) || 0;
  const filterKey = `${level}-${unit}`;
  // Số từ đã tải; đổi bộ lọc thì về lại trang đầu.
  const [more, setMore] = useState({ key: filterKey, limit: PATH_WORDS_PAGE });
  const limit = more.key === filterKey ? more.limit : PATH_WORDS_PAGE;
  const q = useQuery({
    queryKey: ["path-words", limit, level, unit],
    queryFn: () => api.pathWords(limit, { level, unit }),
    placeholderData: keepPreviousData,
  });
  const mark = useMutation({
    mutationFn: (wordId: number) => api.markWordKnown(wordId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["path-words"] });
      void qc.invalidateQueries({ queryKey: ["progress"] });
    },
  });

  function setFilter(key: "level" | "unit", value: number) {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (value) n.set(key, String(value));
        else n.delete(key);
        if (key === "level") n.delete("unit");
        return n;
      },
      { replace: true },
    );
  }

  const allUnits = q.data?.units ?? [];
  const levelCounts = new Map<number, number>();
  for (const u of allUnits) levelCounts.set(u.level, (levelCounts.get(u.level) ?? 0) + u.count);
  const unitOptions = allUnits.filter((u) => !level || u.level === level);

  // Gom từ liền nhau cùng Unit thành một nhóm (danh sách đã theo thứ tự lộ trình).
  const groups: { unit: { id: number; title: string; level: number }; words: Word[] }[] = [];
  for (const { word, unit } of q.data?.words ?? []) {
    const last = groups.at(-1);
    if (last && last.unit.id === unit.id) last.words.push(word);
    else groups.push({ unit, words: [word] });
  }

  return (
    <section className="space-y-4">
      <p className="text-sm text-ink-600">
        Đây là các từ mới bài hằng ngày sẽ lần lượt đưa vào, theo đúng thứ tự lộ trình. Từ nào bạn đã biết thì bấm{" "}
        <b>Đánh dấu là từ đã học</b>: từ đó được bỏ qua từ bài ngày mai (bài hôm nay giữ nguyên) và chỉ thỉnh thoảng được
        ôn lại; từ kế tiếp được đưa lên thay.
      </p>
      {allUnits.length > 0 && (
        <div className="card space-y-3 p-4">
          <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
            <div className="seg" role="group" aria-label="Cấp HSK">
              <button type="button" aria-pressed={!level} onClick={() => setFilter("level", 0)} className="seg-item">
                Tất cả
              </button>
              {HSK_LEVELS.filter((l) => levelCounts.has(l)).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={l === level}
                  onClick={() => setFilter("level", l)}
                  className="seg-item whitespace-nowrap"
                >
                  HSK {l} <span className="opacity-70">({levelCounts.get(l)})</span>
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="sr-only">Bài học</span>
            <select
              value={unit || ""}
              onChange={(e) => setFilter("unit", Number(e.target.value) || 0)}
              className="w-full border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-2 text-base outline-none hover:border-ink-400 focus:border-son-600"
            >
              <option value="">Mọi bài học</option>
              {unitOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.title} ({u.count})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {q.isPending ? (
        <p className="text-sm text-ink-500">Đang tải…</p>
      ) : q.isError ? (
        <p className="text-sm text-son-600">{q.error.message}</p>
      ) : allUnits.length === 0 ? (
        <p className="text-sm text-ink-500">Không còn từ mới nào cần học trong lộ trình.</p>
      ) : q.data.words.length === 0 ? (
        <p className="text-sm text-ink-500">Không có từ nào khớp bộ lọc.</p>
      ) : (
        <>
          <p className="text-sm text-ink-500">
            {level || unit ? `${q.data.total} từ mới khớp bộ lọc.` : `Còn ${q.data.total} từ mới trong lộ trình.`}
          </p>
          {groups.map((g, i) => (
            <div key={`${g.unit.id}-${i}`} className="space-y-2">
              <h3 className="text-sm font-semibold text-ink-700">
                HSK {g.unit.level} · {g.unit.title}
              </h3>
              <ul className="divide-y divide-ink-200 card">
                {g.words.map((word) => (
                  <WordRow
                    key={word.id}
                    word={word}
                    isNew={false}
                    action={
                      <button
                        type="button"
                        disabled={mark.isPending}
                        onClick={() => mark.mutate(word.id)}
                        title="Đánh dấu là từ đã học"
                        className="btn btn-sm shrink-0 border border-ink-300 bg-surface text-xs hover:border-green-600 hover:text-green-700"
                      >
                        {mark.isPending && mark.variables === word.id ? (
                          "Đang lưu…"
                        ) : (
                          <>
                            <span className="sm:hidden">Đã biết</span>
                            <span className="hidden sm:inline">Đánh dấu là từ đã học</span>
                          </>
                        )}
                      </button>
                    }
                  />
                ))}
              </ul>
            </div>
          ))}
          {q.data.words.length < q.data.total && limit < PATH_WORDS_MAX && (
            <div className="text-center">
              <button
                type="button"
                disabled={q.isFetching}
                onClick={() => setMore({ key: filterKey, limit: Math.min(limit + PATH_WORDS_PAGE, PATH_WORDS_MAX) })}
                className="btn btn-secondary"
              >
                {q.isFetching ? "Đang tải…" : "Xem thêm"}
              </button>
            </div>
          )}
        </>
      )}
      {mark.isError && <p className="text-sm text-son-600">{mark.error.message}</p>}
    </section>
  );
}

function Session({
  type,
  level,
  onExit,
}: {
  type: ExerciseType;
  level: HskLevel;
  onExit: () => void;
}) {
  const q = useQuery({
    queryKey: ["practice", type, level],
    queryFn: () => api.practice({ type, level, limit: 10 }),
    staleTime: Infinity,
    gcTime: 0,
  });
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);
  // Xem danh sách từ của lượt trước, bấm "Bắt đầu" mới vào học.
  const [started, setStarted] = useState(false);

  if (q.isPending || q.isRefetching) return <p className="text-center text-ink-500">Đang tải…</p>;
  if (q.isError) return <p className="text-center text-son-600">{q.error.message}</p>;

  const items = q.data.items;
  if (items.length === 0) {
    return (
      <div className="space-y-4 text-center">
        <p>Không có câu nào cho cấp này. (Dữ liệu từ vựng đã được seed chưa?)</p>
        <PrimaryButton onClick={onExit}>Quay lại</PrimaryButton>
      </div>
    );
  }

  if (!started) {
    return <LessonPreview type={type} preview={q.data.preview} onStart={() => setStarted(true)} onExit={onExit} />;
  }

  if (index >= items.length) {
    const right = results.filter(Boolean).length;
    return (
      <div className="space-y-4 text-center">
        <p className="text-2xl font-semibold">Xong lượt luyện! 🎉</p>
        <p>
          Đúng <b>{right}</b>/{results.length}
        </p>
        <div className="flex justify-center gap-2">
          <button
            type="button"
            onClick={onExit}
            className="btn btn-secondary"
          >
            Chọn dạng khác
          </button>
          <PrimaryButton
            onClick={() => {
              setIndex(0);
              setResults([]);
              setStarted(false);
              void q.refetch();
            }}
          >
            Luyện tiếp
          </PrimaryButton>
        </div>
      </div>
    );
  }

  const item = items[index]!;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between text-sm text-ink-500">
        <button type="button" onClick={onExit} className="hover:text-son-600">
          ← Thoát
        </button>
        <span>
          {index + 1}/{items.length}
          {item.isNew && <span className="ml-2 chip bg-amber-100 text-amber-800">Mới</span>}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded bg-ink-200">
        <div className="h-full bg-son-600 transition-all" style={{ width: `${(index / items.length) * 100}%` }} />
      </div>
      <div className={item.type === "flashcard" ? "" : "card p-5 sm:p-6"}>
        <ItemView
          key={`${item.key}-${index}`}
          item={item}
          onNext={(correct) => {
            setResults((r) => [...r, correct]);
            setIndex((i) => i + 1);
          }}
        />
      </div>
    </div>
  );
}

type TabId = "words" | "practice";

/** Hai tab của trang Luyện tập; tab đang chọn lưu ở ?tab= (trang "Mỗi ngày" link thẳng tới ?tab=words). */
const TABS: { id: TabId; label: string }[] = [
  { id: "words", label: "Các từ cần học" },
  { id: "practice", label: "Ôn luyện" },
];

/** Tab "Ôn luyện": chọn cấp + dạng bài, luyện thêm ngoài bài hằng ngày. */
function PracticeTypes({
  level,
  onLevel,
  onPick,
}: {
  level: HskLevel;
  onLevel: (l: HskLevel) => void;
  onPick: (t: ExerciseType) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-ink-600">Cấp HSK</span>
        <div className="seg" role="group" aria-label="Cấp HSK">
          {HSK_LEVELS.map((l) => (
            <button key={l} type="button" aria-pressed={l === level} onClick={() => onLevel(l)} className="seg-item w-10">
              {l}
            </button>
          ))}
        </div>
      </div>
      <h2 className="font-semibold">Chọn dạng bài</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {TYPES.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => onPick(t.type)}
            className="card group flex items-center gap-4 p-4 text-left transition-colors hover:border-son-400"
          >
            <span lang="zh-CN" aria-hidden="true" className="text-4xl text-son-600 transition-transform group-hover:-translate-y-0.5">
              {t.glyph}
            </span>
            <span>
              <span className="block font-semibold">{t.label}</span>
              <span className="block text-sm text-ink-500">{t.desc}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function PracticePage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "words";
  const [level, setLevel] = useState<HskLevel>(1);
  const [type, setType] = useState<ExerciseType | null>(null);
  const [run, setRun] = useState(0);

  if (type) return <Session key={run} type={type} level={level} onExit={() => setType(null)} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Luyện tập</h1>
      <div className="seg flex w-full sm:inline-flex sm:w-auto" role="tablist" aria-label="Mục luyện tập">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams({ tab: t.id }, { replace: true })}
            className="seg-item flex-1 px-4 sm:flex-none"
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "words" ? (
        <PathWords />
      ) : (
        <PracticeTypes
          level={level}
          onLevel={setLevel}
          onPick={(t) => {
            setRun((r) => r + 1);
            setType(t);
          }}
        />
      )}
    </div>
  );
}
