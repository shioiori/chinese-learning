import { useEffect, useState } from "react";
import type { PracticeItem } from "@cl/shared";
import { ErrorText, Feedback, PrimaryButton, ReportButton, SpeakButton, useAttempt, type ExerciseProps } from "./common";
import { speak, stopSpeaking } from "../../lib/tts";
import { GrammarHint } from "./Grammar";

type Item = Extract<PracticeItem, { type: "reorder" }>;

/**
 * Sắp xếp câu: bấm các mảnh theo đúng thứ tự; bấm lại mảnh đã chọn để bỏ.
 * Mảnh đã chọn nền trắng; kiểm tra xong thì cả khung chuyển xanh (đúng) / đỏ (sai) và tự đọc câu đúng một lần.
 */
export function Reorder({ item, onNext }: ExerciseProps<Item>) {
  // Lưu chỉ số mảnh (token có thể trùng nhau).
  const [picked, setPicked] = useState<number[]>([]);
  const attempt = useAttempt();
  const res = attempt.data;
  const done = res !== undefined;
  const remaining = item.tokens.map((t, i) => ({ t, i })).filter(({ i }) => !picked.includes(i));
  const answer = picked.map((i) => item.tokens[i]!);
  const sentence = res?.correctTokens?.join("");

  // Hiện đáp án thì tự đọc câu đúng một lần.
  useEffect(() => {
    if (!sentence) return;
    const t = setTimeout(() => speak(sentence), 250);
    return () => {
      clearTimeout(t);
      stopSpeaking();
    };
  }, [sentence]);

  const zone = !res
    ? "border-dashed border-ink-300 bg-surface"
    : res.correct
      ? "border-green-600 bg-green-100"
      : "border-son-500 bg-son-100";
  const chip = !res
    ? "border-ink-300 bg-surface"
    : res.correct
      ? "border-green-600 bg-green-200 text-green-800"
      : "border-son-500 bg-son-200 text-son-700";

  return (
    <div className="space-y-6">
      <div className="space-y-1 text-center">
        <p className="text-sm text-ink-500">Sắp xếp thành câu đúng</p>
        <p className="text-lg">“{item.translation}”</p>
      </div>

      <div className={`flex min-h-16 flex-wrap items-center justify-center gap-2 rounded-xl border-2 p-3 transition-colors ${zone}`}>
        {picked.length === 0 && <span className="text-sm text-ink-400">Bấm các mảnh bên dưới…</span>}
        {picked.map((i) => (
          <button
            key={i}
            type="button"
            disabled={done || attempt.isPending}
            onClick={() => setPicked(picked.filter((p) => p !== i))}
            className={`rounded-lg border px-3 py-2 text-2xl transition-colors ${chip}`}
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
            className="rounded-lg border border-ink-300 bg-surface px-3 py-2 text-2xl hover:bg-ink-100"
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
            className="btn btn-secondary"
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
        <Feedback res={res} onNext={() => onNext(res.correct)} showResult={false}>
          {sentence && (
            <div className="space-y-2 text-center">
              {!res.correct && <p className="text-sm text-ink-500">Câu đúng:</p>}
              <p className="text-2xl">{sentence}</p>
              <div className="flex justify-center gap-2">
                <SpeakButton text={sentence} />
                <ReportButton questionId={item.sentenceId} />
              </div>
            </div>
          )}
          {res.grammar && <GrammarHint grammar={res.grammar} />}
        </Feedback>
      )}
    </div>
  );
}
