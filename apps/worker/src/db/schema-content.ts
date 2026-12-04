import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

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
    pos: text("pos"), // nhãn từ loại, nối bằng ","
    hskLevel: integer("hsk_level").notNull(),
    hskLevel2021: integer("hsk_level_2021"),
    frequency: integer("frequency"), // hạng tần suất, nhỏ = hay gặp
    // Các cách đọc khác (vd 行 xíng / háng): [{ traditional, pinyin, pinyinNumbered, meaningEn, meaningVi }]
    altFormsJson: text("alt_forms_json"),
  },
  (t) => [index("words_level_freq_idx").on(t.hskLevel, t.frequency)],
);
