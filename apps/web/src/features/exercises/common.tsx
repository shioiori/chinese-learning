import { useMutation } from "@tanstack/react-query";
import { createContext, useContext, useRef, useState } from "react";
import type { AttemptRequest, AttemptResponse, Word } from "@cl/shared";
import { api } from "../../lib/api";
import { speak, ttsSupported } from "../../lib/tts";

/** Trang "Mỗi ngày" bọc các bài tập trong provider này để mọi câu trả lời gắn với phiên hằng ngày. */
export const SessionIdContext = createContext<number | undefined>(undefined);

/** Gửi câu trả lời, tự tính thời gian làm (ms) từ lúc component mount. */
export function useAttempt() {
  const startedAt = useRef(Date.now());
  const sessionId = useContext(SessionIdContext);
  const m = useMutation({
    mutationFn: (b: AttemptRequest) =>
      api.attempt({ ...b, sessionId, timeMs: Math.min(Date.now() - startedAt.current, 3_600_000) }),
  });
  return m;
}

/** Báo câu sai / không tự nhiên (câu trong question_bank). Câu bị đánh dấu sẽ không xuất hiện ở bài mới. */
export function ReportButton({ questionId }: { questionId: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const m = useMutation({ mutationFn: () => api.reportQuestion(questionId, reason.trim() ? { reason: reason.trim() } : {}) });
  if (m.isSuccess) return <span className="px-3 py-1 text-sm text-stone-500">✓ Đã báo lỗi, cảm ơn bạn</span>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md border border-stone-300 px-3 py-1 text-sm text-stone-500 hover:bg-stone-100"
      >
        ⚑ Báo lỗi câu
      </button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center justify-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <input
        autoFocus
        value={reason}
        maxLength={300}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Sai ở đâu? (không bắt buộc)"
        className="w-56 rounded-md border border-stone-300 px-2 py-1 text-sm"
      />
      <button
        type="submit"
        disabled={m.isPending}
        className="rounded-md border border-red-300 px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
      >
        Gửi
      </button>
      <button type="button" onClick={() => setOpen(false)} className="px-2 py-1 text-sm text-stone-500">
        Huỷ
      </button>
      {m.error && <span className="w-full text-center text-xs text-red-600">{m.error.message}</span>}
    </form>
  );
}

export type ExerciseProps<T> = {
  item: T;
  /** Gọi khi người học bấm "Tiếp" sau khi đã thấy kết quả. */
  onNext: (correct: boolean) => void;
};

export function SpeakButton({ text, label = "🔊 Nghe" }: { text: string; label?: string }) {
  if (!ttsSupported()) return <span className="text-xs text-stone-400">(Trình duyệt không hỗ trợ đọc)</span>;
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      className="rounded-md border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100"
    >
      {label}
    </button>
  );
}

export function WordReveal({ word }: { word: Word }) {
  return (
    <div className="space-y-1 text-center">
      <div className="text-4xl font-semibold">{word.hanzi}</div>
      <div className="text-lg text-red-700">{word.pinyin}</div>
      <div className="text-stone-700">{word.meaning}</div>
      {word.meaningVi && word.meaningEn && (
        <div className="text-xs text-stone-400">EN: {word.meaningEn.split(";").slice(0, 3).join("; ")}</div>
      )}
      <div className="pt-1">
        <SpeakButton text={word.hanzi} />
      </div>
    </div>
  );
}

export function Feedback({
  res,
  onNext,
  children,
}: {
  res: AttemptResponse;
  onNext: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <p className={`text-center font-semibold ${res.correct ? "text-green-700" : "text-red-600"}`}>
        {res.correct ? "✅ Chính xác!" : "❌ Chưa đúng"}
      </p>
      {children}
      {res.word && <WordReveal word={res.word} />}
      {res.nextDueAt && (
        <p className="text-center text-xs text-stone-400">Ôn lại: {new Date(res.nextDueAt).toLocaleString("vi-VN")}</p>
      )}
      <div className="text-center">
        <PrimaryButton onClick={onNext} autoFocus>
          Tiếp →
        </PrimaryButton>
      </div>
    </div>
  );
}

export function PrimaryButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`rounded-md bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50 ${props.className ?? ""}`}
    />
  );
}

export function ErrorText({ error }: { error: Error | null }) {
  if (!error) return null;
  return <p className="text-center text-sm text-red-600">{error.message}</p>;
}

/** Nút lựa chọn của trắc nghiệm / nghe: tô màu đúng–sai sau khi có kết quả. */
export function OptionButton({
  label,
  state,
  disabled,
  onClick,
  big,
}: {
  label: string;
  state: "idle" | "correct" | "wrong" | "dim";
  disabled: boolean;
  onClick: () => void;
  big?: boolean;
}) {
  const cls = {
    idle: "border-stone-300 bg-white hover:bg-stone-100",
    correct: "border-green-600 bg-green-50 text-green-800",
    wrong: "border-red-500 bg-red-50 text-red-700",
    dim: "border-stone-200 bg-white text-stone-400",
  }[state];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full rounded-lg border px-3 py-3 text-left ${big ? "text-2xl" : ""} ${cls}`}
    >
      {label}
    </button>
  );
}
