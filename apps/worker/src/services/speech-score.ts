// Chấm câu nói (luyện nói, PLAN.md mục 7, docs/luyen-noi.md) từ chữ mà máy nhận dạng giọng nói nghe được.
// Hàm thuần, không gọi model: dùng cho script đo (scripts/speech-eval.ts) và sau này cho API chấm.
//
// Cách chấm: đổi kết quả sang giản thể, chỉ giữ chữ Hán, căn chỉnh từng chữ với câu mẫu
// (khoảng cách chỉnh sửa; chữ khác nhưng cùng pinyin bỏ thanh = "đồng âm", tính nửa lỗi).
// Không chấm được thanh điệu: máy nhận dạng có thể tự sửa thanh sai về chữ đúng.

export type SpeechDict = {
  /** Chữ phồn thể → giản thể (theo cột words.traditional). */
  t2s: Map<string, string>;
  /** Chữ giản thể → các cách đọc bỏ thanh (vd 长 → chang, zhang). */
  readings: Map<string, Set<string>>;
};

export type SpeechDictRow = { hanzi: string; traditional: string | null; pinyin_numbered: string | null };

export function buildSpeechDict(rows: SpeechDictRow[]): SpeechDict {
  const t2s = new Map<string, string>();
  const readings = new Map<string, Set<string>>();
  for (const r of rows) {
    const simp = [...r.hanzi];
    if (r.traditional) {
      const trad = [...r.traditional];
      if (trad.length === simp.length) trad.forEach((c, i) => c !== simp[i] && !t2s.has(c) && t2s.set(c, simp[i]!));
    }
    const syl = (r.pinyin_numbered ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (syl.length !== simp.length) continue;
    simp.forEach((c, i) => {
      const s = syl[i]!.replace(/[0-9]/g, "").replace(/u:|v/g, "ü");
      if (!s) return;
      let set = readings.get(c);
      if (!set) readings.set(c, (set = new Set()));
      set.add(s);
    });
  }
  return { t2s, readings };
}

const DIGITS = "零一二三四五六七八九";
const HAN = /\p{Script=Han}/u;

/** Kết quả nhận dạng → chuỗi chữ Hán giản thể (bỏ dấu câu, khoảng trắng, chữ Latin; chữ số đổi từng chữ). */
export function normalizeTranscript(text: string, dict: SpeechDict): string[] {
  const out: string[] = [];
  for (const ch of text) {
    if (ch >= "0" && ch <= "9") out.push(DIGITS[Number(ch)]!);
    else if (HAN.test(ch)) out.push(dict.t2s.get(ch) ?? ch);
  }
  return out;
}

export function sameSound(a: string, b: string, dict: SpeechDict): boolean {
  const ra = dict.readings.get(a);
  const rb = dict.readings.get(b);
  if (!ra || !rb) return false;
  for (const x of ra) if (rb.has(x)) return true;
  return false;
}

export type CharStatus = "ok" | "homophone" | "wrong" | "missing";
export type CharResult = { ch: string; status: CharStatus; heard?: string };

/** Căn chỉnh câu mẫu với chữ nghe được. extra = số chữ thừa (nói thêm). */
export function alignChars(ref: string[], hyp: string[], dict: SpeechDict): { chars: CharResult[]; extra: number } {
  const n = ref.length;
  const m = hyp.length;
  const sub = (i: number, j: number) => (ref[i] === hyp[j] ? 0 : sameSound(ref[i]!, hyp[j]!, dict) ? 0.5 : 1);
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + sub(i - 1, j - 1));
  const chars: CharResult[] = [];
  let extra = 0;
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + sub(i - 1, j - 1)) {
      const c = sub(i - 1, j - 1);
      chars.push({ ch: ref[i - 1]!, status: c === 0 ? "ok" : c === 0.5 ? "homophone" : "wrong", heard: hyp[j - 1] });
      i--;
      j--;
    } else if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) {
      chars.push({ ch: ref[i - 1]!, status: "missing" });
      i--;
    } else {
      extra++;
      j--;
    }
  }
  return { chars: chars.reverse(), extra };
}

export type SpeakVerdict = "pass" | "near" | "fail";
export type SpeakScore = {
  heard: string;
  chars: CharResult[];
  extra: number;
  /** Tỉ lệ khớp cả câu, 0–1 (đồng âm tính 0,5 chữ đúng; chữ thừa trừ điểm). */
  match: number;
  /** Từ mục tiêu: exact = đúng chữ; homophone = cùng pinyin bỏ thanh; missing = sai / thiếu. */
  target: "exact" | "homophone" | "missing";
  verdict: SpeakVerdict;
};

export const SPEAK_PASS_MATCH = 0.7;

/** Chấm "nói câu chứa từ": pass = từ đúng chữ + câu khớp ≥ 70%; near = từ đồng âm + câu khớp; còn lại fail. */
export function scoreSpeakSentence(sentence: string, target: string, transcript: string, dict: SpeechDict): SpeakScore {
  const ref = normalizeTranscript(sentence, dict);
  const hyp = normalizeTranscript(transcript, dict);
  const { chars, extra } = alignChars(ref, hyp, dict);
  const good = chars.reduce((s, c) => s + (c.status === "ok" ? 1 : c.status === "homophone" ? 0.5 : 0), 0);
  const match = ref.length ? Math.max(0, good - extra * 0.5) / ref.length : 0;

  const t = [...target];
  const at = ref.join("").indexOf(target);
  let targetRes: SpeakScore["target"] = "missing";
  if (at >= 0) {
    // indexOf trên chuỗi: đổi sang vị trí theo chữ (chữ Hán BMP = 1 code unit, an toàn với dữ liệu HSK).
    const pos = [...ref.join("").slice(0, at)].length;
    const st = chars.slice(pos, pos + t.length).map((c) => c.status);
    if (st.every((s) => s === "ok")) targetRes = "exact";
    else if (st.every((s) => s === "ok" || s === "homophone")) targetRes = "homophone";
  }
  const verdict: SpeakVerdict =
    match >= SPEAK_PASS_MATCH && targetRes === "exact" ? "pass" : match >= SPEAK_PASS_MATCH && targetRes === "homophone" ? "near" : "fail";
  return { heard: hyp.join(""), chars, extra, match, target: targetRes, verdict };
}
