/** TTS giai đoạn 1: Web Speech API (zh-CN) trên trình duyệt. PLAN.md mục 3. */
export function ttsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "zh-CN") ??
    voices.find((v) => v.lang.toLowerCase().startsWith("zh-cn")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("zh"))
  );
}

export function speak(text: string, rate = 0.85): void {
  if (!ttsSupported()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  u.rate = rate;
  const voice = pickVoice();
  if (voice) u.voice = voice;
  synth.speak(u);
}

/** Dừng câu đang đọc (khi chuyển câu hoặc rời trang). */
export function stopSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.cancel();
}
