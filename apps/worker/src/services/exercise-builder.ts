// Dựng PracticeItem (dữ liệu gửi cho trình duyệt) từ id từ / id câu. Dùng chung cho /api/practice và /api/today.
import type { Option, PracticeItem, Word } from "@cl/shared";
import { fillBlankItem, getQuestions, reorderItem } from "./question-bank";
import { loadGrammarInfo, loadGrammarUnits } from "./grammar";

export type WordDbRow = {
  id: number;
  hanzi: string;
  pinyin: string;
  meaning_en: string;
  meaning_vi: string | null;
  hsk_level: number;
  hanviet?: string | null;
};

export const WORD_COLS = "w.id, w.hanzi, w.pinyin, w.meaning_en, w.meaning_vi, w.hsk_level, w.hanviet";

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
    hanviet: r.hanviet ?? null,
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

/**
 * Một câu trong kế hoạch. reorder: id = id câu trong question_bank.
 * fill_blank: id = id từ (khoá tiến độ theo từ, như mcq), qid = id câu điền từ.
 */
export type ItemSpec = { type: PracticeItem["type"]; id: number; isNew: boolean; qid?: number };

const isWordSpec = (s: ItemSpec) => s.type === "flashcard" || s.type === "mcq" || s.type === "listening";

/** mcq / nghe: phương án nhiễu là từ ngẫu nhiên cùng cấp. Bài nghe: mỗi lựa chọn kèm thông tin từ (hiện sau khi trả lời). */
export function choiceItem(
  spec: { type: "mcq" | "listening"; isNew: boolean },
  row: WordDbRow,
  distractors: WordDbRow[],
): PracticeItem {
  const word = toWord(row);
  const direction = Math.random() < 0.5 ? "hanzi_to_meaning" : "meaning_to_hanzi";
  const labelOf = (w: Word) => (spec.type === "mcq" && direction === "hanzi_to_meaning" ? w.meaning : w.hanzi);
  const seen = new Set([labelOf(word)]);
  const withWord = (w: Word): Option => (spec.type === "listening" ? { id: w.id, label: labelOf(w), word: w } : { id: w.id, label: labelOf(w) });
  const options: Option[] = [withWord(word)];
  for (const d of distractors) {
    if (options.length >= 4) break;
    const dw = toWord(d);
    const label = labelOf(dw);
    if (seen.has(label)) continue;
    seen.add(label);
    options.push(withWord(dw));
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
  const wordIds = [...new Set(specs.filter(isWordSpec).map((s) => s.id))];
  const questions = await getQuestions(
    db,
    specs.flatMap((s) => (s.type === "reorder" ? [s.id] : s.type === "fill_blank" && s.qid !== undefined ? [s.qid] : [])),
  );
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

  // Unit chứa từ của thẻ flashcard (mỗi từ mới thuộc đúng 1 Unit).
  const cardIds = [...new Set(specs.filter((s) => s.type === "flashcard" && rows.has(s.id)).map((s) => s.id))];
  const units = new Map<number, { code: string; title: string }>();
  for (let i = 0; i < cardIds.length; i += CHUNK) {
    const part = cardIds.slice(i, i + CHUNK);
    const { results } = await db
      .prepare(
        `SELECT ui.item_id, u.code, u.title FROM unit_items ui JOIN units u ON u.id = ui.unit_id
         WHERE ui.item_type = 'word' AND ui.item_id IN (${part.map(() => "?").join(",")})`,
      )
      .bind(...part)
      .all<{ item_id: number; code: string; title: string }>();
    for (const r of results) if (!units.has(r.item_id)) units.set(r.item_id, { code: r.code, title: r.title });
  }

  // Thẻ giới thiệu điểm ngữ pháp (bài hằng ngày).
  const grammarIds = specs.filter((s) => s.type === "grammar").map((s) => s.id);
  const [grammarInfo, grammarUnits] = grammarIds.length
    ? await Promise.all([loadGrammarInfo(db, grammarIds), loadGrammarUnits(db, grammarIds)])
    : [new Map(), new Map()];

  const out: PracticeItem[] = [];
  for (const spec of specs) {
    if (spec.type === "grammar") {
      const g = grammarInfo.get(spec.id);
      if (g) out.push({ type: "grammar", key: `grammar-${g.id}`, isNew: true, grammar: g, unit: grammarUnits.get(g.id) ?? null });
      continue;
    }
    // Câu trong kho vẫn được dựng kể cả khi đã bị báo lỗi, để phiên đã lên kế hoạch vẫn hoàn thành được.
    if (spec.type === "reorder" || spec.type === "fill_blank") {
      const q = questions.get(spec.type === "reorder" ? spec.id : (spec.qid ?? -1));
      const item = q && (spec.type === "reorder" ? reorderItem(q) : fillBlankItem(q));
      if (item) out.push(item);
      continue;
    }
    const row = rows.get(spec.id);
    if (!row) continue;
    if (spec.type === "flashcard") {
      out.push({ type: "flashcard", key: `flashcard-${row.id}`, isNew: spec.isNew, word: toWord(row), unit: units.get(row.id) ?? null });
    } else {
      out.push(choiceItem(spec as ItemSpec & { type: "mcq" | "listening" }, row, distractors.get(spec) ?? []));
    }
  }
  return out;
}
