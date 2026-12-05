import { useState, type ReactNode } from "react";
import type { PracticeItem, Rating, Word } from "@cl/shared";
import { ErrorText, useAttempt, type ExerciseProps } from "./common";
import { IconSpeaker } from "../../components/icons";
import { speak, ttsSupported } from "../../lib/tts";
import { StrokeHanzi } from "./StrokeHanzi";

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

/** Nút nghe trong thẻ: chỉ có icon, không viền, nằm cạnh pinyin; bấm không làm lật thẻ. */
export function CardSpeak({ text }: { text: string }) {
  if (!ttsSupported()) return null;
  return (
    <button
      type="button"
      title="Nghe phát âm"
      aria-label="Nghe phát âm"
      onClick={(e) => {
        e.stopPropagation();
        speak(text);
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="-m-1 inline-flex rounded-full p-1 text-xl text-ink-500 transition-colors hover:text-son-600 focus-visible:outline-2 focus-visible:outline-son-400"
    >
      <IconSpeaker />
    </button>
  );
}

/**
 * Thẻ lật của flashcard khi học (Luyện tập, Mỗi ngày). Mặt trước: chữ Hán tự viết từng nét khi hiện thẻ;
 * mặt sau: cùng chữ (hanzi-writer, tĩnh) để hai mặt cùng kiểu chữ,
 * pinyin, nghĩa (kèm nghĩa tiếng Anh). Bấm thẻ / Enter / Space để lật qua lại.
 */
export function FlipCard({
  word,
  flipped,
  onFlip,
  autoFocus,
}: {
  word: Word;
  flipped: boolean;
  onFlip: () => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="perspective-distant">
      <div
        role="button"
        tabIndex={0}
        autoFocus={autoFocus}
        aria-label={flipped ? "Lật về mặt trước" : "Lật thẻ"}
        onClick={onFlip}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onFlip();
          }
        }}
        className={`grid cursor-pointer select-none rounded-2xl transition-transform duration-500 ease-out transform-3d focus:outline-none focus-visible:ring-2 focus-visible:ring-son-400 motion-reduce:transition-none ${
          flipped ? "rotate-y-180" : ""
        }`}
      >
        <Face hidden={flipped}>
          <StrokeHanzi text={word.hanzi} />
        </Face>
        <Face hidden={!flipped} back>
          <StrokeHanzi text={word.hanzi} small animate={false} />
          <div className="flex items-center gap-2">
            <span className="text-lg font-medium text-son-700">{word.pinyin}</span>
            <CardSpeak text={word.hanzi} />
          </div>
          <div className="text-ink-700">{word.meaning}</div>
          {word.meaningVi && word.meaningEn && (
            <div className="text-xs text-ink-400">EN: {word.meaningEn.split(";").slice(0, 3).join("; ")}</div>
          )}
        </Face>
      </div>
    </div>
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
      <FlipCard word={word} flipped={flipped} onFlip={flip} autoFocus />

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
