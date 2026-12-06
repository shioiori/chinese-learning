import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";

// Giai đoạn 3: bảng nội dung học (dữ liệu dùng chung, không gắn với user).
// Tách khỏi schema.ts để không đụng các bảng auth / nghiệp vụ.
//
// Cấp HSK theo đại cương HSK 3.0 sửa đổi 11/2025 (áp dụng thi từ 07/2026).
// hsk_level_2021 giữ cấp theo chuẩn 2021 để tham khảo (null nếu từ không có trong bản 2021).
export const words = sqliteTable(
  "words",
  {
    id: integer("id").primaryKey(),
    hanzi: text("hanzi").notNull().unique(), // giản thể
    traditional: text("traditional").notNull(),
    pinyin: text("pinyin").notNull(), // có dấu: "ā yí"
    pinyinNumbered: text("pinyin_numbered").notNull(), // "a1 yi2"
    meaningEn: text("meaning_en").notNull(), // CC-CEDICT, nối bằng "; "
    meaningVi: text("meaning_vi"), // CVDICT; null nếu không tra được
    viReviewed: integer("vi_reviewed", { mode: "boolean" }).notNull().default(false),
    hanviet: text("hanviet"), // âm Hán Việt theo cách đọc chính, vd "học tập" (hanviet-pinyin-wordlist)
    pos: text("pos"), // nhãn từ loại, nối bằng ","
    hskLevel: integer("hsk_level").notNull(),
    hskLevel2021: integer("hsk_level_2021"),
    frequency: integer("frequency"), // hạng tần suất, nhỏ = hay gặp
    // Các cách đọc khác (vd 行 xíng / háng): [{ traditional, pinyin, pinyinNumbered, meaningEn, meaningVi }]
    altFormsJson: text("alt_forms_json"),
  },
  (t) => [index("words_level_freq_idx").on(t.hskLevel, t.frequency)],
);

// ---------------------------------------------------------------------------
// Giai đoạn 3b: ngữ pháp, Unit, chữ Hán theo cấp, bộ đề placement.
// Nội dung soạn một lần trong scripts/seed/content/*.json, seed bằng scripts/seed/build-content.mjs.
// Mỗi bảng có `code` ổn định để seed lại bằng UPSERT mà không đổi id (srs_cards tham chiếu id).

export const grammarPoints = sqliteTable(
  "grammar_points",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull().unique(), // vd "G3-012"
    hskLevel: integer("hsk_level").notNull(),
    orderNo: integer("order_no").notNull(),
    category: text("category"), // nhóm: câu hỏi, bổ ngữ, giới từ...
    title: text("title").notNull(), // tên ngắn tiếng Việt, vd "Câu chữ 把"
    structure: text("structure").notNull(), // vd "S + 把 + O + V + thành phần khác"
    explanationVi: text("explanation_vi").notNull(),
  },
  (t) => [index("grammar_level_order_idx").on(t.hskLevel, t.orderNo)],
);

export const EXAMPLE_ITEM_TYPES = ["word", "grammar"] as const;

export const examples = sqliteTable(
  "examples",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    itemType: text("item_type", { enum: EXAMPLE_ITEM_TYPES }).notNull(),
    itemId: integer("item_id").notNull(),
    orderNo: integer("order_no").notNull().default(0),
    zh: text("zh").notNull(),
    pinyin: text("pinyin").notNull(),
    vi: text("vi").notNull(),
    source: text("source", { enum: ["ai", "manual"] }).notNull().default("ai"),
  },
  (t) => [uniqueIndex("examples_item_zh_uq").on(t.itemType, t.itemId, t.zh)],
);

export const units = sqliteTable(
  "units",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull().unique(), // vd "U3-07"
    level: integer("level").notNull(),
    orderNo: integer("order_no").notNull(),
    title: text("title").notNull(),
    topic: text("topic").notNull(),
  },
  (t) => [index("units_level_order_idx").on(t.level, t.orderNo)],
);

export const unitItems = sqliteTable(
  "unit_items",
  {
    unitId: integer("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    itemType: text("item_type", { enum: EXAMPLE_ITEM_TYPES }).notNull(),
    itemId: integer("item_id").notNull(),
    orderNo: integer("order_no").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.unitId, t.itemType, t.itemId] }),
    // Mỗi từ / điểm ngữ pháp chỉ thuộc một Unit.
    uniqueIndex("unit_items_item_uq").on(t.itemType, t.itemId),
  ],
);

/** Chữ Hán theo cấp. Suy ra từ từ vựng: cấp của chữ = cấp thấp nhất của từ chứa nó. */
export const hanzi = sqliteTable(
  "hanzi",
  {
    char: text("char").primaryKey(),
    hskLevel: integer("hsk_level").notNull(),
    firstWord: text("first_word").notNull(), // từ đầu tiên (cấp thấp, tần suất cao) chứa chữ này
    wordCount: integer("word_count").notNull(), // số từ HSK (cấp 1 tới cấp cao nhất) chứa chữ này
  },
  (t) => [index("hanzi_level_idx").on(t.hskLevel)],
);

export const PLACEMENT_SKILLS = ["vocab", "listening", "grammar", "reading"] as const;

export const placementQuestions = sqliteTable(
  "placement_questions",
  {
    id: integer("id").primaryKey(),
    code: text("code").notNull().unique(), // vd "P3-G-02"
    level: integer("level").notNull(),
    skill: text("skill", { enum: PLACEMENT_SKILLS }).notNull(),
    type: text("type", { enum: ["mcq", "reorder"] }).notNull(),
    payloadJson: text("payload_json").notNull(),
    difficulty: integer("difficulty").notNull().default(2), // 1–3 trong cấp
  },
  (t) => [index("placement_level_skill_idx").on(t.level, t.skill)],
);
