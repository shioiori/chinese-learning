import type { ReactNode } from "react";
import type { Word } from "@cl/shared";
import { CardSpeak } from "./common";
import { StrokeHanzi } from "./StrokeHanzi";

/** Nghĩa đầy đủ (không cắt ngắn): nghĩa Việt, mỗi nghĩa một phần tử; từ chưa có nghĩa Việt thì dùng nghĩa ngắn sẵn có. */
export function fullMeaning(word: Word): string[] {
  const src = word.meaningVi?.trim();
  if (!src) return [word.meaning];
  return src
    .split(";")
    .map((m) => m.trim())
    .filter(Boolean);
}

/**
 * Thẻ từ một mặt, không lật (Sổ từ; thẻ từ mới ở trang Mỗi ngày). Bên trái chữ Hán tự viết từng nét khi hiện thẻ,
 * bên phải pinyin + nút nghe, Hán Việt, nghĩa Việt đầy đủ, cấp HSK + `chips`, Unit. Màn hẹp thì chữ trên, thông tin dưới.
 */
export function WordInfoCard({
  word,
  chips,
  unit,
}: {
  word: Word;
  chips?: ReactNode;
  unit?: { code: string; title: string } | null;
}) {
  return (
    <div className="card flex min-h-64 flex-col overflow-hidden sm:flex-row">
      <div className="flex items-center justify-center p-6 pb-0 sm:w-3/5 sm:p-4">
        <StrokeHanzi key={word.id} text={word.hanzi} large />
      </div>
      <div className="flex flex-col justify-center gap-3 p-6 sm:w-2/5 sm:pl-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl font-medium text-son-700">{word.pinyin}</span>
          <CardSpeak text={word.hanzi} />
        </div>
        {word.hanviet && (
          <p className="text-ink-600">
            Hán Việt: <span className="font-medium uppercase tracking-wide text-ink-900">{word.hanviet}</span>
          </p>
        )}
        <ul className="space-y-1 text-ink-800">
          {fullMeaning(word).map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="chip bg-son-50 text-son-700">HSK {word.hskLevel}</span>
          {chips}
        </div>
        {unit && (
          <p className="text-sm text-ink-500">
            {unit.code} · {unit.title}
          </p>
        )}
      </div>
    </div>
  );
}
