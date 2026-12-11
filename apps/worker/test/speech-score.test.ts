import { describe, expect, it } from "vitest";
import { alignChars, buildSpeechDict, normalizeTranscript, scoreSpeakSentence } from "../src/services/speech-score";

const dict = buildSpeechDict([
  { hanzi: "我", traditional: "我", pinyin_numbered: "wo3" },
  { hanzi: "想", traditional: "想", pinyin_numbered: "xiang3" },
  { hanzi: "买", traditional: "買", pinyin_numbered: "mai3" },
  { hanzi: "卖", traditional: "賣", pinyin_numbered: "mai4" },
  { hanzi: "书", traditional: "書", pinyin_numbered: "shu1" },
  { hanzi: "喜欢", traditional: "喜歡", pinyin_numbered: "xi3 huan5" },
  { hanzi: "喝", traditional: "喝", pinyin_numbered: "he1" },
  { hanzi: "茶", traditional: "茶", pinyin_numbered: "cha2" },
  { hanzi: "四", traditional: "四", pinyin_numbered: "si4" },
  { hanzi: "十", traditional: "十", pinyin_numbered: "shi2" },
  { hanzi: "岁", traditional: "歲", pinyin_numbered: "sui4" },
]);

describe("normalizeTranscript", () => {
  it("đổi phồn thể sang giản thể, bỏ dấu câu / chữ Latin, đổi chữ số", () => {
    expect(normalizeTranscript("我想買書。OK", dict).join("")).toBe("我想买书");
    expect(normalizeTranscript("我 4 歲", dict).join("")).toBe("我四岁");
  });
});

describe("alignChars", () => {
  it("đánh dấu đúng / đồng âm / thiếu / thừa", () => {
    const r = alignChars([..."我想买书"], [..."我卖书了"], dict);
    expect(r.chars.map((c) => c.status)).toEqual(["ok", "missing", "homophone", "ok"]);
    expect(r.extra).toBe(1);
  });
});

describe("scoreSpeakSentence", () => {
  it("đúng nguyên câu → pass", () => {
    const s = scoreSpeakSentence("我喜欢喝茶。", "喜欢", "我喜歡喝茶", dict);
    expect(s).toMatchObject({ verdict: "pass", target: "exact", match: 1 });
  });
  it("từ mục tiêu ra chữ đồng âm khác thanh → near", () => {
    expect(scoreSpeakSentence("我想买书。", "买", "我想卖书。", dict)).toMatchObject({ verdict: "near", target: "homophone" });
  });
  it("từ mục tiêu sai âm → fail", () => {
    expect(scoreSpeakSentence("我十岁。", "十", "我四岁。", dict)).toMatchObject({ verdict: "fail", target: "missing" });
  });
  it("thiếu từ mục tiêu → fail", () => {
    expect(scoreSpeakSentence("我喜欢喝茶。", "茶", "我喜欢喝", dict)).toMatchObject({ verdict: "fail", target: "missing" });
  });
  it("không nghe được gì → fail", () => {
    expect(scoreSpeakSentence("我喜欢喝茶。", "茶", "", dict)).toMatchObject({ verdict: "fail", match: 0 });
  });
});
