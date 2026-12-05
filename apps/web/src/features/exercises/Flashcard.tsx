import { useState, type ReactNode } from "react";
import type { PracticeItem, Rating } from "@cl/shared";
import { ErrorText, SpeakButton, useAttempt, type ExerciseProps } from "./common";

type Item = Extract<PracticeItem, { type: "flashcard" }>;

const RATING_BUTTONS: { rating: Rating; label: string; cls: string }[] = [
  { rating: 1, label: "Quên", cls: "bg-red-600 hover:bg-red-700" },
  { rating: 2, label: "Khó", cls: "bg-orange-500 hover:bg-orange-600" },
  { rating: 3, label: "Được", cls: "bg-green-600 hover:bg-green-700" },
  { rating: 4, label: "Dễ", cls: "bg-sky-600 hover:bg-sky-700" },
];

/** Một mặt thẻ. Mặt đang bị úp thì `inert` để không bấm / focus nhầm vào nút bên trong. */
function Face({ hidden, back, children }: { hidden: boolean; back?: boolean; children: ReactNode }) {
  return (
    <div
      inert={hidden}
      aria-hidden={hidden}
      className={`col-start-1 row-start-1 flex min-h-56 flex-col items-center justify-center gap-3 rounded-xl border p-6 text-center shadow-sm backface-hidden ${
        back ? "rotate-y-180 border-red-200 bg-red-50/40" : "border-stone-200 bg-white"
      }`}
    >
      {children}
    </div>
  );
}

/** Nút nghe trong thẻ: bấm không làm lật thẻ. */
function CardSpeak({ text }: { text: string }) {
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <SpeakButton text={text} />
    </span>
  );
}

/** Flashcard: xem chữ Hán → tự nhớ → lật (có hiệu ứng, lật qua lại được) → tự chấm (FSRS 1–4). */
export function Flashcard({ item, onNext }: ExerciseProps<Item>) {
  const [flipped, setFlipped] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const attempt = useAttempt();
  const { word } = item;

  function flip() {
    setFlipped((f) => !f);
    setRevealed(true);
  }

  return (
    <div className="space-y-6">
      <div className="perspective-distant">
        <div
          role="button"
          tabIndex={0}
          autoFocus
          aria-label={flipped ? "Lật về mặt trước" : "Lật thẻ"}
          onClick={flip}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              flip();
            }
          }}
          className={`grid cursor-pointer select-none rounded-xl transition-transform duration-500 ease-out transform-3d focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 motion-reduce:transition-none ${
            flipped ? "rotate-y-180" : ""
          }`}
        >
          <Face hidden={flipped}>
            <div className="text-5xl font-semibold">{word.hanzi}</div>
            <CardSpeak text={word.hanzi} />
            <p className="text-sm text-stone-500">Nhớ lại pinyin và nghĩa, rồi bấm vào thẻ để lật.</p>
          </Face>
          <Face hidden={!flipped} back>
            <div className="text-4xl font-semibold">{word.hanzi}</div>
            <div className="text-lg text-red-700">{word.pinyin}</div>
            <div className="text-stone-700">{word.meaning}</div>
            {word.meaningVi && word.meaningEn && (
              <div className="text-xs text-stone-400">EN: {word.meaningEn.split(";").slice(0, 3).join("; ")}</div>
            )}
            <CardSpeak text={word.hanzi} />
          </Face>
        </div>
        <p className="mt-2 text-center text-xs text-stone-400">Bấm vào thẻ (hoặc Space) để lật qua lại</p>
      </div>

      {revealed && (
        <>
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
