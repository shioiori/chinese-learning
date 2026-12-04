import { useState } from "react";
import type { PracticeItem, Rating } from "@cl/shared";
import { ErrorText, PrimaryButton, SpeakButton, WordReveal, useAttempt, type ExerciseProps } from "./common";

type Item = Extract<PracticeItem, { type: "flashcard" }>;

const RATING_BUTTONS: { rating: Rating; label: string; cls: string }[] = [
  { rating: 1, label: "Quên", cls: "bg-red-600 hover:bg-red-700" },
  { rating: 2, label: "Khó", cls: "bg-orange-500 hover:bg-orange-600" },
  { rating: 3, label: "Được", cls: "bg-green-600 hover:bg-green-700" },
  { rating: 4, label: "Dễ", cls: "bg-sky-600 hover:bg-sky-700" },
];

/** Flashcard: xem chữ Hán → tự nhớ → lật → tự chấm (FSRS 1–4). */
export function Flashcard({ item, onNext }: ExerciseProps<Item>) {
  const [flipped, setFlipped] = useState(false);
  const attempt = useAttempt();
  const { word } = item;

  return (
    <div className="space-y-6">
      {!flipped ? (
        <div className="space-y-4 text-center">
          <div className="text-5xl font-semibold">{word.hanzi}</div>
          <SpeakButton text={word.hanzi} />
          <p className="text-sm text-stone-500">Nhớ lại pinyin và nghĩa, rồi lật thẻ.</p>
          <PrimaryButton onClick={() => setFlipped(true)} autoFocus>
            Lật thẻ
          </PrimaryButton>
        </div>
      ) : (
        <>
          <WordReveal word={word} />
          <div className="grid grid-cols-4 gap-2">
            {RATING_BUTTONS.map((b) => (
              <button
                key={b.rating}
                type="button"
                disabled={attempt.isPending}
                onClick={() =>
                  attempt.mutate(
                    { type: "flashcard", wordId: word.id, rating: b.rating },
                    { onSuccess: (r) => onNext(r.correct) },
                  )
                }
                className={`rounded-md px-2 py-2 font-medium text-white disabled:opacity-50 ${b.cls}`}
              >
                {b.label}
              </button>
            ))}
          </div>
          <ErrorText error={attempt.error} />
        </>
      )}
    </div>
  );
}
