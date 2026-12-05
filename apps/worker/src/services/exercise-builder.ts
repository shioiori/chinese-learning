// Dựng PracticeItem (dữ liệu gửi cho trình duyệt) từ id từ / id câu. Dùng chung cho /api/practice và /api/today.
import type { Option, PracticeItem, Word } from "@cl/shared";
import { reorderTokens, SAMPLE_SENTENCES } from "./sample-sentences";

export type WordDbRow = {
  id: number;
  hanzi: string;
  pinyin: string;
  meaning_en: string;
  meaning_vi: string | null;
  hsk_level: number;
};

export const WORD_COLS = "w.id, w.hanzi, w.pinyin, w.meaning_en, w.meaning_vi, w.hsk_level";

/** Nghĩa ngắn để hiển thị: nghĩa đầu tiên, ưu tiên tiếng Việt. */
export function shortMeaning(vi: string | null, en: string): string {
  const src = vi?.trim() ? vi : en;
  const first = src.split(";")[0]!.trim();
  return first.length > 60 ? `${first.slice(0, 57)}…` : first;
}

export function toWord(r: WordDbRow): Word {
  return {
    id: r.id,
    hanzi: r.hanzi,
    pinyin: r.pinyin,
    meaning: shortMeaning(r.meaning_vi, r.meaning_en),
    meaningEn: r.meaning_en,
    meaningVi: r.meaning_vi,
    hskLevel: r.hsk_level,
  };
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Xáo các mảnh câu, tránh ra đúng thứ tự gốc. */
export function shuffledTokens(correct: string[]): string[] {
  let tokens = shuffle(correct);
  for (let i = 0; i < 5 && correct.length > 1 && tokens.join("") === correct.join(""); i++) {
    tokens = shuffle(correct);
  }
  return tokens;
}

export type ItemSpec = { type: PracticeItem["type"]; id: number; isNew: boolean };

/** mcq / nghe: phương án nhiễu là từ ngẫu nhiên cùng cấp. */
function choiceItem(
  spec: ItemSpec & { type: "mcq" | "listening" },
  row: WordDbRow,
  distractors: WordDbRow[],
): PracticeItem {
  const word = toWord(row);
  const direction = Math.random() < 0.5 ? "hanzi_to_meaning" : "meaning_to_hanzi";
  const labelOf = (w: Word) => (spec.type === "mcq" && direction === "hanzi_to_meaning" ? w.meaning : w.hanzi);
  const seen = new Set([labelOf(word)]);
  const options: Option[] = [{ id: word.id, label: labelOf(word) }];
  for (const d of distractors) {
    if (options.length >= 4) break;
    const dw = toWord(d);
    const label = labelOf(dw);
    if (seen.has(label)) continue;
    seen.add(label);
    options.push({ id: dw.id, label });
  }
  const shuffled = shuffle(options);
  if (spec.type === "mcq") {
    return {
      type: "mcq",
      key: `mcq-${word.id}`,
      isNew: spec.isNew,
      wordId: word.id,
      direction,
      prompt: direction === "hanzi_to_meaning" ? word.hanzi : word.meaning,
      options: shuffled,
    };
  }
  return { type: "listening", key: `listening-${word.id}`, isNew: spec.isNew, wordId: word.id, tts: word.hanzi, options: shuffled };
}

const CHUNK = 50; // D1 giới hạn số tham số bind mỗi câu lệnh

/** Dựng item theo đúng thứ tự `specs`; spec trỏ tới từ / câu không tồn tại thì bị bỏ. */
export async function buildItems(db: D1Database, specs: ItemSpec[]): Promise<PracticeItem[]> {
  const wordIds = [...new Set(specs.filter((s) => s.type !== "reorder").map((s) => s.id))];
  const rows = new Map<number, WordDbRow>();
  for (let i = 0; i < wordIds.length; i += CHUNK) {
    const part = wordIds.slice(i, i + CHUNK);
    const { results } = await db
      .prepare(`SELECT ${WORD_COLS} FROM words w WHERE w.id IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<WordDbRow>();
    for (const r of results) rows.set(r.id, r);
  }

  const choiceSpecs = specs.filter((s) => (s.type === "mcq" || s.type === "listening") && rows.has(s.id));
  const distractorStmt = db.prepare(
    `SELECT ${WORD_COLS} FROM words w WHERE w.hsk_level = ? AND w.id != ? ORDER BY random() LIMIT 8`,
  );
  const distractors = new Map<ItemSpec, WordDbRow[]>();
  for (let i = 0; i < choiceSpecs.length; i += 50) {
    const part = choiceSpecs.slice(i, i + 50);
    const res = await db.batch<WordDbRow>(part.map((s) => distractorStmt.bind(rows.get(s.id)!.hsk_level, s.id)));
    part.forEach((s, j) => distractors.set(s, res[j]!.results));
  }

  const out: PracticeItem[] = [];
  for (const spec of specs) {
    if (spec.type === "reorder") {
      const s = SAMPLE_SENTENCES.find((x) => x.id === spec.id);
      if (!s) continue;
      out.push({
        type: "reorder",
        key: `reorder-${s.id}`,
        isNew: false,
        sentenceId: s.id,
        translation: s.vi,
        tokens: shuffledTokens(reorderTokens(s)),
      });
      continue;
    }
    const row = rows.get(spec.id);
    if (!row) continue;
    if (spec.type === "flashcard") {
      out.push({ type: "flashcard", key: `flashcard-${row.id}`, isNew: spec.isNew, word: toWord(row) });
    } else {
      out.push(choiceItem(spec as ItemSpec & { type: "mcq" | "listening" }, row, distractors.get(spec) ?? []));
    }
  }
  return out;
}
