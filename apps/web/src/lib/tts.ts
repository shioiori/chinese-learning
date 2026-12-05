/**
 * Phát âm tiếng Trung. Giai đoạn 10: ưu tiên audio sinh sẵn (Workers AI MeloTTS, lưu R2, GET /api/audio);
 * chưa có file hoặc lỗi tải thì dùng Web Speech API (zh-CN) của trình duyệt như giai đoạn 1. PLAN.md mục 3.
 */

function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Có cách nào để đọc: audio sinh sẵn (mọi trình duyệt có Audio) hoặc Web Speech. */
export function ttsSupported(): boolean {
  return typeof window !== "undefined" && (typeof Audio !== "undefined" || speechSupported());
}

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "zh-CN") ??
    voices.find((v) => v.lang.toLowerCase().startsWith("zh-cn")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("zh"))
  );
}

function speakWeb(text: string, rate: number): void {
  if (!speechSupported()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  u.rate = rate;
  const voice = pickVoice();
  if (voice) u.voice = voice;
  synth.speak(u);
}

/** Văn bản đã biết là chưa có audio sinh sẵn (trong phiên này) — khỏi hỏi server lại. */
const missing = new Set<string>();
let current: HTMLAudioElement | null = null;
/** Tăng mỗi lần speak/stop: lỗi tải của lần phát cũ không được đọc chen bằng Web Speech. */
let generation = 0;

export function speak(text: string, rate = 0.85): void {
  if (typeof window === "undefined") return;
  stopSpeaking();
  const gen = generation;
  const t = text.trim();
  if (!t) return;
  if (missing.has(t) || typeof Audio === "undefined") {
    speakWeb(t, rate);
    return;
  }
  const audio = new Audio(`/api/audio?t=${encodeURIComponent(t)}`);
  // Audio sinh sẵn đọc ở tốc độ tự nhiên; "chậm" (rate < 0.85) thì giảm tốc độ phát, giữ cao độ.
  audio.playbackRate = rate < 0.85 ? 0.7 : 1;
  current = audio;
  let fellBack = false;
  const fallback = () => {
    if (fellBack) return;
    fellBack = true;
    missing.add(t);
    if (gen === generation) speakWeb(t, rate);
  };
  audio.addEventListener("error", fallback, { once: true });
  audio.play().catch((err: unknown) => {
    // Trình duyệt chặn tự phát (chưa có thao tác của người dùng): không đọc chen bằng Web Speech.
    // AbortError: đã dừng (chuyển câu) trước khi kịp phát — không phải lỗi thiếu file.
    if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "AbortError")) return;
    fallback();
  });
}

/** Dừng câu đang đọc (khi chuyển câu hoặc rời trang). */
export function stopSpeaking(): void {
  generation++;
  if (current) {
    current.pause();
    current = null;
  }
  if (speechSupported()) window.speechSynthesis.cancel();
}
