import { useState } from "react";
import type { GrammarInfo, PracticeItem } from "@cl/shared";
import { CardSpeak, ErrorText, PrimaryButton, useAttempt, type ExerciseProps } from "./common";

type Item = Extract<PracticeItem, { type: "grammar" }>;

/** Giải thích + câu ví dụ của một điểm ngữ pháp (pinyin, nghĩa, nút nghe). */
export function GrammarBody({ grammar }: { grammar: GrammarInfo }) {
  return (
    <div className="space-y-3 text-left">
      <p className="whitespace-pre-line text-ink-800">{grammar.explanationVi}</p>
      {grammar.examples.length > 0 && (
        <ul className="space-y-2">
          {grammar.examples.map((ex, i) => (
            <li key={i} className="rounded-xl border border-ink-200 bg-paper/60 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xl" lang="zh-CN">
                  {ex.zh}
                </span>
                <CardSpeak text={ex.zh} />
              </div>
              <div className="text-sm text-son-700">{ex.pinyin}</div>
              <div className="text-sm text-ink-600">{ex.vi}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Tên + cấu trúc của điểm ngữ pháp. */
function GrammarHead({ grammar }: { grammar: GrammarInfo }) {
  return (
    <div className="space-y-1.5 text-left">
      <p className="text-lg font-semibold text-ink-900">{grammar.title}</p>
      <p className="inline-block rounded-lg bg-son-50 px-2.5 py-1 font-medium text-son-700" lang="zh-CN">
        {grammar.structure}
      </p>
    </div>
  );
}

/** Thẻ giới thiệu điểm ngữ pháp mới (bài hằng ngày): đọc giải thích + ví dụ rồi bấm "Đã hiểu". */
export function GrammarIntro({ item, onNext }: ExerciseProps<Item>) {
  const attempt = useAttempt();
  const g = item.grammar;
  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="chip bg-amber-100 text-amber-800">Ngữ pháp mới</span>
          <span className="chip bg-son-50 text-son-700">HSK {g.level}</span>
          {item.unit && (
            <span className="text-sm text-ink-500">
              {item.unit.code} · {item.unit.title}
            </span>
          )}
        </div>
        <GrammarHead grammar={g} />
        <GrammarBody grammar={g} />
      </div>
      <div className="text-center">
        <PrimaryButton
          autoFocus
          disabled={attempt.isPending}
          onClick={() =>
            attempt.mutate({ type: "grammar", grammarId: g.id }, { onSuccess: () => onNext(true) })
          }
        >
          Đã hiểu →
        </PrimaryButton>
      </div>
      <ErrorText error={attempt.error} />
    </div>
  );
}

/** Sau câu sắp xếp có mục tiêu là điểm ngữ pháp: tên + cấu trúc, bấm để mở giải thích + ví dụ. */
export function GrammarHint({ grammar }: { grammar: GrammarInfo }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3 rounded-xl border border-ink-200 bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Điểm ngữ pháp</p>
      <GrammarHead grammar={grammar} />
      {open ? (
        <GrammarBody grammar={grammar} />
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary btn-sm">
          Xem giải thích
        </button>
      )}
    </div>
  );
}
