import { useState } from "react";
import type { PracticeItem } from "@cl/shared";
import { ErrorText, Feedback, PrimaryButton, ReportButton, SpeakButton, useAttempt, type ExerciseProps } from "./common";

type Item = Extract<PracticeItem, { type: "reorder" }>;

/** Sắp xếp câu: bấm các mảnh theo đúng thứ tự; bấm lại mảnh đã chọn để bỏ. */
export function Reorder({ item, onNext }: ExerciseProps<Item>) {
  // Lưu chỉ số mảnh (token có thể trùng nhau).
  const [picked, setPicked] = useState<number[]>([]);
  const attempt = useAttempt();
  const res = attempt.data;
  const done = res !== undefined;
  const remaining = item.tokens.map((t, i) => ({ t, i })).filter(({ i }) => !picked.includes(i));
  const answer = picked.map((i) => item.tokens[i]!);

  return (
    <div className="space-y-6">
      <div className="space-y-1 text-center">
        <p className="text-sm text-stone-500">Sắp xếp thành câu đúng</p>
        <p className="text-lg">“{item.translation}”</p>
      </div>

      <div className="flex min-h-16 flex-wrap items-center justify-center gap-2 rounded-lg border-2 border-dashed border-stone-300 bg-white p-3">
        {picked.length === 0 && <span className="text-sm text-stone-400">Bấm các mảnh bên dưới…</span>}
        {picked.map((i) => (
          <button
            key={i}
            type="button"
            disabled={done || attempt.isPending}
            onClick={() => setPicked(picked.filter((p) => p !== i))}
            className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-2xl"
          >
            {item.tokens[i]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {remaining.map(({ t, i }) => (
          <button
            key={i}
            type="button"
            disabled={done || attempt.isPending}
            onClick={() => setPicked([...picked, i])}
            className="rounded-md border border-stone-300 bg-white px-3 py-2 text-2xl hover:bg-stone-100"
          >
            {t}
          </button>
        ))}
      </div>

      {!done && (
        <div className="flex justify-center gap-2">
          <button
            type="button"
            onClick={() => setPicked([])}
            disabled={picked.length === 0}
            className="rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100 disabled:opacity-50"
          >
            Làm lại
          </button>
          <PrimaryButton
            disabled={remaining.length > 0 || attempt.isPending}
            onClick={() => attempt.mutate({ type: "reorder", sentenceId: item.sentenceId, tokens: answer })}
          >
            Kiểm tra
          </PrimaryButton>
        </div>
      )}
      <ErrorText error={attempt.error} />

      {res && (
        <Feedback res={res} onNext={() => onNext(res.correct)}>
          {res.correctTokens && (
            <div className="space-y-2 text-center">
              {!res.correct && <p className="text-sm text-stone-500">Câu đúng:</p>}
              <p className="text-2xl">{res.correctTokens.join("")}</p>
              <div className="flex justify-center gap-2">
                <SpeakButton text={res.correctTokens.join("")} />
                <ReportButton questionId={item.sentenceId} />
              </div>
            </div>
          )}
        </Feedback>
      )}
    </div>
  );
}
