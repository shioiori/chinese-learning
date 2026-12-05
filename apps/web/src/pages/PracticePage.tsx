import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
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
        className="w-10 shrink-0 text-2xl font-medium hover:text-son-600 sm:w-auto"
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

/** Bước trước khi chọn dạng bài: các từ sắp học của cấp, đánh dấu từ đã học để thay bằng từ khác. */
function UpcomingWords({ level }: { level: HskLevel }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["practice-upcoming", level], queryFn: () => api.upcomingWords(level) });
  const mark = useMutation({
    mutationFn: (wordId: number) => api.markWordKnown(wordId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["practice-upcoming", level] }),
  });
  return (
    <section className="space-y-2">
      <div>
        <h2 className="font-semibold">Từ sắp học (HSK {level})</h2>
        <p className="text-sm text-ink-500">
          Từ nào đã biết thì đánh dấu để bỏ qua; từ khác sẽ được đưa vào thay. Từ đã đánh dấu chỉ thỉnh thoảng được ôn lại.
        </p>
      </div>
      {q.isPending ? (
        <p className="text-sm text-ink-500">Đang tải…</p>
      ) : q.isError ? (
        <p className="text-sm text-son-600">{q.error.message}</p>
      ) : q.data.words.length === 0 ? (
        <p className="text-sm text-ink-500">Không còn từ nào cần học ở cấp này.</p>
      ) : (
        <ul className="divide-y divide-ink-200 card">
          {q.data.words.map(({ word, isNew }) => (
            <WordRow
              key={word.id}
              word={word}
              isNew={isNew}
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

export function PracticePage() {
  const [level, setLevel] = useState<HskLevel>(1);
  const [type, setType] = useState<ExerciseType | null>(null);
  const [run, setRun] = useState(0);

  if (type) return <Session key={run} type={type} level={level} onExit={() => setType(null)} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Luyện tập</h1>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-ink-600">Cấp HSK</span>
        <div className="seg" role="group" aria-label="Cấp HSK">
          {HSK_LEVELS.map((l) => (
            <button key={l} type="button" aria-pressed={l === level} onClick={() => setLevel(l)} className="seg-item w-10">
              {l}
            </button>
          ))}
        </div>
      </div>
      <UpcomingWords level={level} />
      <h2 className="font-semibold">Chọn dạng bài</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {TYPES.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => {
              setRun((r) => r + 1);
              setType(t.type);
            }}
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
