import { useEffect, useState } from "react";
import type { Option, PracticeItem } from "@cl/shared";
import { ErrorText, Feedback, OptionButton, ReportButton, SpeakButton, useAttempt, type ExerciseProps } from "./common";
import { speak, stopSpeaking } from "../../lib/tts";

type McqItem = Extract<PracticeItem, { type: "mcq" }>;
type ListeningItem = Extract<PracticeItem, { type: "listening" }>;
type FillBlankItem = Extract<PracticeItem, { type: "fill_blank" }>;

function Options({
  options,
  chosen,
  correctId,
  disabled,
  big,
  onChoose,
}: {
  options: Option[];
  chosen: number | null;
  correctId: number | undefined;
  disabled: boolean;
  big?: boolean;
  onChoose: (id: number) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => {
        const state =
          correctId === undefined
            ? "idle"
            : o.id === correctId
              ? "correct"
              : o.id === chosen
                ? "wrong"
                : "dim";
        return (
          <OptionButton
            key={o.id}
            label={o.label}
            big={big}
            state={state}
            disabled={disabled || correctId !== undefined}
            onClick={() => onChoose(o.id)}
          />
        );
      })}
    </div>
  );
}

/** Trắc nghiệm: chữ Hán → nghĩa, hoặc nghĩa → chữ Hán. */
export function Mcq({ item, onNext }: ExerciseProps<McqItem>) {
  const [chosen, setChosen] = useState<number | null>(null);
  const attempt = useAttempt();
  const res = attempt.data;
  const toMeaning = item.direction === "hanzi_to_meaning";

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <p className="text-sm text-stone-500">{toMeaning ? "Chọn nghĩa đúng" : "Chọn chữ Hán đúng"}</p>
        <div className={toMeaning ? "text-5xl font-semibold" : "text-2xl font-medium"}>{item.prompt}</div>
      </div>
      <Options
        options={item.options}
        chosen={chosen}
        correctId={res?.correctOptionId}
        disabled={attempt.isPending}
        big={!toMeaning}
        onChoose={(id) => {
          setChosen(id);
          attempt.mutate({ type: "mcq", wordId: item.wordId, direction: item.direction, chosenId: id });
        }}
      />
      <ErrorText error={attempt.error} />
      {res && <Feedback res={res} onNext={() => onNext(res.correct)} />}
    </div>
  );
}

/** Nghe: nghe TTS rồi chọn chữ Hán đúng. */
export function Listening({ item, onNext }: ExerciseProps<ListeningItem>) {
  const [chosen, setChosen] = useState<number | null>(null);
  const attempt = useAttempt();
  const res = attempt.data;

  // Tự phát một lần khi mở câu.
  useEffect(() => {
    const t = setTimeout(() => speak(item.tts), 250);
    return () => {
      clearTimeout(t);
      stopSpeaking();
    };
  }, [item.tts]);

  return (
    <div className="space-y-6">
      <div className="space-y-3 text-center">
        <p className="text-sm text-stone-500">Nghe và chọn từ đúng</p>
        <div className="flex justify-center gap-2">
          <SpeakButton text={item.tts} label="🔊 Nghe lại" />
          <button
            type="button"
            onClick={() => speak(item.tts, 0.6)}
            className="rounded-md border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100"
          >
            🐢 Chậm
          </button>
        </div>
      </div>
      <Options
        options={item.options}
        chosen={chosen}
        correctId={res?.correctOptionId}
        disabled={attempt.isPending}
        big
        onChoose={(id) => {
          setChosen(id);
          attempt.mutate({ type: "listening", wordId: item.wordId, chosenId: id });
        }}
      />
      <ErrorText error={attempt.error} />
      {res && <Feedback res={res} onNext={() => onNext(res.correct)} />}
    </div>
  );
}

/** Điền từ: chọn từ đúng cho chỗ trống trong câu (câu do AI sinh, lấy từ question_bank). */
export function FillBlank({ item, onNext }: ExerciseProps<FillBlankItem>) {
  const [chosen, setChosen] = useState<number | null>(null);
  const attempt = useAttempt();
  const res = attempt.data;
  const full = res?.correctTokens?.join("");

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <p className="text-sm text-stone-500">Chọn từ đúng điền vào chỗ trống</p>
        <div className="text-3xl leading-relaxed">{item.sentence}</div>
      </div>
      <Options
        options={item.options}
        chosen={chosen}
        correctId={res?.correctOptionId}
        disabled={attempt.isPending}
        big
        onChoose={(id) => {
          setChosen(id);
          attempt.mutate({ type: "fill_blank", questionId: item.questionId, chosenId: id });
        }}
      />
      <ErrorText error={attempt.error} />
      {res && (
        <Feedback res={res} onNext={() => onNext(res.correct)}>
          {full && (
            <div className="space-y-1 text-center">
              <p className="text-2xl">{full}</p>
              {res.translation && <p className="text-stone-600">“{res.translation}”</p>}
              <div className="flex justify-center gap-2 pt-1">
                <SpeakButton text={full} />
                <ReportButton questionId={item.questionId} />
              </div>
            </div>
          )}
        </Feedback>
      )}
    </div>
  );
}
