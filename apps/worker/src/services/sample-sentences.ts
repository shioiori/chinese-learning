// Câu mẫu TẠM THỜI cho dạng bài sắp xếp câu (giai đoạn 4).
// Tự viết, chỉ dùng từ HSK 1–2, không chép từ giáo trình. Giai đoạn 7 sẽ thay bằng question_bank do AI sinh.
// tokens: các mảnh câu theo đúng thứ tự (đã tách từ).
// alts: các thứ tự khác cũng đúng ngữ pháp (chuỗi đã ghép, không có dấu câu cuối).

export type SampleSentence = { id: number; level: number; tokens: string[]; vi: string; alts?: string[] };

export const SAMPLE_SENTENCES: SampleSentence[] = [
  { id: 1, level: 1, tokens: ["我", "是", "学生", "。"], vi: "Tôi là học sinh." },
  { id: 2, level: 1, tokens: ["你", "叫", "什么", "名字", "？"], vi: "Bạn tên là gì?" },
  { id: 3, level: 1, tokens: ["我", "今天", "不", "去", "学校", "。"], vi: "Hôm nay tôi không đi học.", alts: ["今天我不去学校"] },
  { id: 4, level: 1, tokens: ["他", "在", "家", "看", "书", "。"], vi: "Anh ấy đọc sách ở nhà." },
  { id: 5, level: 1, tokens: ["这", "是", "我", "的", "朋友", "。"], vi: "Đây là bạn của tôi." },
  { id: 6, level: 1, tokens: ["我们", "明天", "一起", "吃饭", "吧", "。"], vi: "Ngày mai chúng ta cùng ăn cơm nhé.", alts: ["明天我们一起吃饭吧"] },
  { id: 7, level: 1, tokens: ["你", "想", "喝", "茶", "吗", "？"], vi: "Bạn có muốn uống trà không?" },
  { id: 8, level: 1, tokens: ["妈妈", "在", "医院", "工作", "。"], vi: "Mẹ làm việc ở bệnh viện." },
  { id: 9, level: 2, tokens: ["我", "已经", "吃", "过", "早饭", "了", "。"], vi: "Tôi đã ăn sáng rồi." },
  { id: 10, level: 2, tokens: ["他", "比", "我", "高", "一点儿", "。"], vi: "Anh ấy cao hơn tôi một chút." },
  { id: 11, level: 2, tokens: ["你", "从", "哪儿", "来", "的", "？"], vi: "Bạn từ đâu đến?" },
  { id: 12, level: 2, tokens: ["外面", "正在", "下雨", "呢", "。"], vi: "Bên ngoài đang mưa." },
  { id: 13, level: 2, tokens: ["因为", "太", "累", "了", "，", "所以", "我", "想", "休息", "。"], vi: "Vì mệt quá nên tôi muốn nghỉ ngơi." },
  { id: 14, level: 2, tokens: ["我", "每天", "早上", "跑步", "半", "个", "小时", "。"], vi: "Mỗi sáng tôi chạy bộ nửa tiếng.", alts: ["每天早上我跑步半个小时"] },
];

const PUNCT = new Set(["。", "？", "！", "，"]);

/** Mảnh cần xếp: bỏ dấu câu ở cuối (hiển thị cố định), giữ dấu phẩy giữa câu. */
export function reorderTokens(s: SampleSentence): string[] {
  const t = [...s.tokens];
  if (PUNCT.has(t[t.length - 1]!)) t.pop();
  return t;
}

/** Đáp án có khớp một trong các thứ tự đúng không. */
export function isCorrectOrder(s: SampleSentence, tokens: string[]): boolean {
  const answer = tokens.join("");
  return answer === reorderTokens(s).join("") || (s.alts ?? []).includes(answer);
}

export function findSentence(id: number): SampleSentence | undefined {
  return SAMPLE_SENTENCES.find((s) => s.id === id);
}

export function sentencesForLevel(level: number): SampleSentence[] {
  // Cấp 3+ chưa có câu riêng: dùng câu của cấp thấp hơn.
  const exact = SAMPLE_SENTENCES.filter((s) => s.level === level);
  return exact.length > 0 ? exact : SAMPLE_SENTENCES.filter((s) => s.level <= level);
}
