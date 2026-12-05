import { useState, type ReactNode } from "react";
import type { PracticeItem, Rating } from "@cl/shared";
import { ErrorText, SpeakButton, useAttempt, type ExerciseProps } from "./common";

type Item = Extract<PracticeItem, { type: "flashcard" }>;

/** Nút chấm điểm ít màu: Quên = viền son, Khó = viền cam đất, Được = đen mực (lựa chọn hay dùng nhất), Dễ = viền mực. */
const RATING_BUTTONS: { rating: Rating; label: string; cls: string }[] = [
  { rating: 1, label: "Quên", cls: "border border-son-500 bg-surface text-son-700 hover:bg-son-50" },
  { rating: 2, label: "Khó", cls: "border border-orange-500 bg-surface text-orange-700 hover:bg-orange-50" },
  { rating: 3, label: "Được", cls: "btn-ink" },
  { rating: 4, label: "Dễ", cls: "border border-ink-400 bg-surface text-ink-700 hover:bg-ink-50" },
];

/** Một mặt thẻ. Mặt đang bị úp thì `inert` để không bấm / focus nhầm vào nút bên trong. */
function Face({ hidden, back, children }: { hidden: boolean; back?: boolean; children: ReactNode }) {
  return (
    <div
      inert={hidden}
      aria-hidden={hidden}
      className={`col-start-1 row-start-1 flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl border p-6 text-center backface-hidden ${
        back ? "rotate-y-180 border-son-200 bg-son-50/40" : "border-ink-200 bg-surface"
      }`}
    >
      {children}
    </div>
  );
}

/** Chữ Hán trong ô chữ điền 田字格: mỗi chữ một ô vuông, chữ dài thì các ô tự xuống dòng. */
export function HanziBox({ text, small }: { text: string; small?: boolean }) {
  const chars = Array.from(text);
  const size = small ? "h-16 w-16 text-4xl" : chars.length > 3 ? "h-18 w-18 text-5xl" : "h-24 w-24 text-6xl";
  return (
    <div className="flex flex-wrap justify-center gap-1" lang="zh-CN" aria-label={text}>
      {chars.map((c, i) => (
        <span key={i} aria-hidden="true" className={`tianzige font-medium leading-none text-ink-900 ${size}`}>
          {c}
        </span>
      ))}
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
          className={`grid cursor-pointer select-none rounded-2xl transition-transform duration-500 ease-out transform-3d focus:outline-none focus-visible:ring-2 focus-visible:ring-son-400 motion-reduce:transition-none ${
            flipped ? "rotate-y-180" : ""
          }`}
        >
          <Face hidden={flipped}>
            <HanziBox text={word.hanzi} />
            <CardSpeak text={word.hanzi} />
            <p className="text-sm text-ink-500">Nhớ lại pinyin và nghĩa, rồi bấm vào thẻ để lật.</p>
          </Face>
          <Face hidden={!flipped} back>
            <HanziBox text={word.hanzi} small />
            <div className="text-lg font-medium text-son-700">{word.pinyin}</div>
            <div className="text-ink-700">{word.meaning}</div>
            {word.meaningVi && word.meaningEn && (
              <div className="text-xs text-ink-400">EN: {word.meaningEn.split(";").slice(0, 3).join("; ")}</div>
            )}
            <CardSpeak text={word.hanzi} />
          </Face>
        </div>
        <p className="mt-2 text-center text-xs text-ink-400">Bấm vào thẻ (hoặc Space) để lật qua lại</p>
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
                className={`btn px-2 ${b.cls}`}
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
