import { useMutation, useQuery } from "@tanstack/react-query";
import { SKILL_LABELS, type PlacementAnswerResponse, type PlacementQuestion } from "@cl/shared";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { speak, stopSpeaking, ttsSupported } from "../../lib/tts";
import { ErrorText, OptionButton, PrimaryButton } from "../exercises/common";

const PLACEMENT_NEXT_KEY = ["onboarding", "placement", "next"] as const;

function ProgressBar({ answered, total }: { answered: number; total: number }) {
  const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-stone-500">
        <span>
          Câu {Math.min(answered + 1, total)} / {total}
        </span>
        <span>{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200">
        <div className="h-full bg-red-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export type AnswerBody = { chosenId: number } | { tokens: string[] } | { skipped: true };

/** Kết quả chấm một câu (khảo sát hoặc bài kiểm tra giai đoạn 10). */
export type QuestionResult = { correct: boolean; correctOptionId?: number; correctTokens?: string[] };

export function McqQuestion({
  q,
  result,
  chosen,
  disabled,
  onAnswer,
}: {
  q: Extract<PlacementQuestion, { type: "mcq" }>;
  result: QuestionResult | null;
  chosen: number | null;
  disabled: boolean;
  onAnswer: (b: AnswerBody) => void;
}) {
  useEffect(() => {
    if (!q.audio || !ttsSupported()) return;
    const t = setTimeout(() => speak(q.audio!), 250);
    return () => {
      clearTimeout(t);
      stopSpeaking();
    };
  }, [q.id, q.audio]);

  return (
    <div className="space-y-4">
      {q.audio && (
        <div className="flex justify-center gap-2">
          {ttsSupported() ? (
            <>
              <button
                type="button"
                onClick={() => speak(q.audio!)}
                className="rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100"
              >
                🔊 Nghe lại
              </button>
              <button
                type="button"
                onClick={() => speak(q.audio!, 0.6)}
                className="rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100"
                title="Đọc chậm"
              >
                🐢
              </button>
            </>
          ) : (
            <span className="text-sm text-stone-400">(Trình duyệt không hỗ trợ đọc)</span>
          )}
        </div>
      )}
      {q.prompt && <div className="text-center text-3xl font-semibold">{q.prompt}</div>}
      <p className="text-center text-stone-700">{q.question}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {q.options.map((o) => {
          let state: "idle" | "correct" | "wrong" | "dim" = "idle";
          if (result) {
            if (o.id === result.correctOptionId) state = "correct";
            else if (o.id === chosen) state = "wrong";
            else state = "dim";
          }
          return (
            <OptionButton
              key={o.id}
              label={o.label}
              state={state}
              disabled={disabled || !!result}
              onClick={() => onAnswer({ chosenId: o.id })}
            />
          );
        })}
      </div>
    </div>
  );
}

export function ReorderQuestion({
  q,
  result,
  disabled,
  onAnswer,
}: {
  q: Extract<PlacementQuestion, { type: "reorder" }>;
  result: QuestionResult | null;
  disabled: boolean;
  onAnswer: (b: AnswerBody) => void;
}) {
  const [picked, setPicked] = useState<number[]>([]);
  const locked = disabled || !!result;
  return (
    <div className="space-y-4">
      <p className="text-center text-stone-700">
        Sắp xếp thành câu: <span className="font-medium">“{q.question}”</span>
      </p>
      <div className="flex min-h-14 flex-wrap items-center gap-2 rounded-lg border-2 border-dashed border-stone-300 p-3">
        {picked.length === 0 && <span className="text-sm text-stone-400">Bấm các từ bên dưới theo thứ tự…</span>}
        {picked.map((i, pos) => (
          <button
            key={`${i}-${pos}`}
            type="button"
            disabled={locked}
            onClick={() => setPicked(picked.filter((_, p) => p !== pos))}
            className="rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xl"
          >
            {q.tokens[i]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {q.tokens.map((t, i) =>
          picked.includes(i) ? null : (
            <button
              key={i}
              type="button"
              disabled={locked}
              onClick={() => setPicked([...picked, i])}
              className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xl hover:bg-stone-100"
            >
              {t}
            </button>
          ),
        )}
      </div>
      {result && !result.correct && result.correctTokens && (
        <p className="text-center text-stone-700">
          Đáp án: <span className="text-xl">{result.correctTokens.join("")}</span>
        </p>
      )}
      {!result && (
        <div className="flex justify-center gap-2">
          <button
            type="button"
            disabled={locked || picked.length === 0}
            onClick={() => setPicked([])}
            className="rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100 disabled:opacity-50"
          >
            Làm lại
          </button>
          <PrimaryButton
            disabled={locked || picked.length !== q.tokens.length}
            onClick={() => onAnswer({ tokens: picked.map((i) => q.tokens[i]!) })}
          >
            Kiểm tra
          </PrimaryButton>
        </div>
      )}
    </div>
  );
}

/** Phần B: bài kiểm tra thích ứng (PLAN.md mục 5.2). Có thể dừng giữa chừng, lần sau làm tiếp. */
export function Placement({ onFinished }: { onFinished: () => void }) {
  const next = useQuery({ queryKey: PLACEMENT_NEXT_KEY, queryFn: api.placementNext, staleTime: Infinity, gcTime: 0 });
  const [result, setResult] = useState<PlacementAnswerResponse | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(false);
  const startedAt = useRef(Date.now());

  const answer = useMutation({
    mutationFn: api.placementAnswer,
    onSuccess: (r) => setResult(r),
  });
  const finish = useMutation({ mutationFn: api.placementFinish, onSuccess: onFinished });

  const questionId = next.data && !next.data.done ? next.data.question.id : null;
  useEffect(() => {
    startedAt.current = Date.now();
    setResult(null);
    setChosen(null);
    setSkipped(false);
    answer.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionId]);

  // Hết câu: tự chấm kết quả.
  const done = next.data?.done === true;
  useEffect(() => {
    if (done && finish.isIdle) finish.mutate();
  }, [done, finish]);

  if (next.isPending) return <p className="text-stone-500">Đang tải câu hỏi…</p>;
  if (next.isError) return <ErrorText error={next.error} />;

  if (next.data.done) {
    return (
      <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-6 text-center shadow-sm">
        <p className="font-medium">Đã xong bài kiểm tra. Đang tính kết quả và dựng lộ trình…</p>
        <ErrorText error={finish.error} />
        {finish.isError && <PrimaryButton onClick={() => finish.mutate()}>Thử lại</PrimaryButton>}
      </div>
    );
  }

  const { question: q, progress } = next.data;

  function submit(b: AnswerBody) {
    if ("chosenId" in b) setChosen(b.chosenId);
    setSkipped("skipped" in b);
    answer.mutate({ questionId: q.id, ...b, timeMs: Math.min(Date.now() - startedAt.current, 3_600_000) });
  }

  return (
    <div className="space-y-5 rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
      <div className="space-y-1">
        <h1 className="text-xl font-bold">Khảo sát trình độ · Phần B</h1>
        <p className="text-sm text-stone-500">
          Câu hỏi tự điều chỉnh độ khó theo câu trả lời. Không biết thì bấm “Không biết” thay vì đoán, để kết quả sát
          trình độ thật. Có thể dừng và quay lại làm tiếp.
        </p>
      </div>
      <ProgressBar answered={result ? result.progress.answered - 1 : progress.answered} total={progress.total} />
      <p className="text-xs uppercase tracking-wide text-stone-400">{SKILL_LABELS[q.skill]}</p>

      {q.type === "mcq" ? (
        <McqQuestion key={q.id} q={q} result={result} chosen={chosen} disabled={answer.isPending} onAnswer={submit} />
      ) : (
        <ReorderQuestion key={q.id} q={q} result={result} disabled={answer.isPending} onAnswer={submit} />
      )}

      {!result && (
        <div className="text-center">
          <button
            type="button"
            disabled={answer.isPending}
            onClick={() => submit({ skipped: true })}
            className="text-sm text-stone-500 underline underline-offset-2 hover:text-stone-800 disabled:opacity-50"
          >
            Không biết, bỏ qua câu này
          </button>
        </div>
      )}

      <ErrorText error={answer.error} />
      {result && (
        <div className="space-y-3 text-center">
          {!skipped && (
            <p className={`font-semibold ${result.correct ? "text-green-700" : "text-red-600"}`}>
              {result.correct ? "✅ Chính xác!" : "❌ Chưa đúng"}
            </p>
          )}
          <PrimaryButton autoFocus disabled={next.isFetching} onClick={() => next.refetch()}>
            {result.progress.answered >= result.progress.total ? "Xem kết quả →" : "Tiếp →"}
          </PrimaryButton>
        </div>
      )}
    </div>
  );
}
