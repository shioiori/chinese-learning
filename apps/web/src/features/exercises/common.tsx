import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useRef, useState } from "react";
import type { AttemptRequest, AttemptResponse, Word } from "@cl/shared";
import { api } from "../../lib/api";
import { onAttemptCoins } from "../shop/coins";
import { speak, ttsSupported } from "../../lib/tts";
import { IconCheck, IconFlag, IconSpeaker, IconX } from "../../components/icons";

/** Trang "Mỗi ngày" bọc các bài tập trong provider này để mọi câu trả lời gắn với phiên hằng ngày. */
export const SessionIdContext = createContext<number | undefined>(undefined);

/** Gửi câu trả lời, tự tính thời gian làm (ms) từ lúc component mount. */
export function useAttempt() {
  const startedAt = useRef(Date.now());
  const sessionId = useContext(SessionIdContext);
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (b: AttemptRequest) =>
      api.attempt({ ...b, sessionId, timeMs: Math.min(Date.now() - startedAt.current, 3_600_000) }),
    // Ở trang Luyện tập server trả xu vừa nhận (PLAN.md mục 17).
    onSuccess: (res) => onAttemptCoins(qc, res),
  });
  return m;
}

/** Báo câu sai / không tự nhiên (câu trong question_bank). Câu bị đánh dấu sẽ không xuất hiện ở bài mới. */
export function ReportButton({ questionId }: { questionId: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const m = useMutation({ mutationFn: () => api.reportQuestion(questionId, reason.trim() ? { reason: reason.trim() } : {}) });
  if (m.isSuccess)
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 text-sm text-ink-500">
        <IconCheck /> Đã báo lỗi, cảm ơn bạn
      </span>
    );
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-secondary btn-sm gap-1.5 text-ink-500"
      >
        <IconFlag /> Báo lỗi câu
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
        className="w-56 border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-1 text-sm outline-none focus:border-son-600 focus-visible:outline-none"
      />
      <button
        type="submit"
        disabled={m.isPending}
        className="btn btn-sm border border-son-300 text-son-700 hover:bg-son-50"
      >
        Gửi
      </button>
      <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
        Huỷ
      </button>
      {m.error && <span className="w-full text-center text-xs text-son-600">{m.error.message}</span>}
    </form>
  );
}

export type ExerciseProps<T> = {
  item: T;
  /** Gọi khi người học bấm "Tiếp" sau khi đã thấy kết quả. */
  onNext: (correct: boolean) => void;
};

export function SpeakButton({ text, label = "Nghe" }: { text: string; label?: string }) {
  if (!ttsSupported()) return <span className="text-xs text-ink-400">(Trình duyệt không hỗ trợ đọc)</span>;
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      className="btn btn-secondary btn-sm gap-1.5"
    >
      <IconSpeaker /> {label}
    </button>
  );
}

/** Nút nghe trong thẻ: chỉ có icon, không viền, nằm cạnh pinyin; bấm không làm lật thẻ. */
export function CardSpeak({ text }: { text: string }) {
  if (!ttsSupported()) return null;
  return (
    <button
      type="button"
      title="Nghe phát âm"
      aria-label="Nghe phát âm"
      onClick={(e) => {
        e.stopPropagation();
        speak(text);
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="-m-1 inline-flex rounded-full p-1 text-xl text-ink-500 transition-colors hover:text-son-600 focus-visible:outline-2 focus-visible:outline-son-400"
    >
      <IconSpeaker />
    </button>
  );
}

/** Dòng kết quả đúng / sai (icon nét). */
export function ResultLine({ correct, className = "" }: { correct: boolean; className?: string }) {
  return (
    <p className={`flex items-center justify-center gap-1.5 font-semibold ${correct ? "text-green-700" : "text-son-600"} ${className}`}>
      {correct ? <IconCheck /> : <IconX />}
      {correct ? "Chính xác!" : "Chưa đúng"}
    </p>
  );
}

export function WordReveal({ word }: { word: Word }) {
  return (
    <div className="space-y-1 text-center">
      <div className="text-4xl font-medium" lang="zh-CN">{word.hanzi}</div>
      <div className="text-lg font-medium text-son-700">{word.pinyin}</div>
      <div className="text-ink-700">{word.meaning}</div>
      {word.meaningVi && word.meaningEn && (
        <div className="text-xs text-ink-400">EN: {word.meaningEn.split(";").slice(0, 3).join("; ")}</div>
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
  showResult = true,
  showWord = true,
  showDue = true,
}: {
  res: AttemptResponse;
  onNext: () => void;
  children?: React.ReactNode;
  /** Dòng "Chính xác / Chưa đúng" (bỏ khi màu nền đã cho biết kết quả). */
  showResult?: boolean;
  /** Khối từ đáp án (chữ, pinyin, nghĩa, nút nghe). */
  showWord?: boolean;
  /** Dòng "Ôn lại: …". */
  showDue?: boolean;
}) {
  return (
    <div className="space-y-3">
      {showResult && <ResultLine correct={res.correct} />}
      {children}
      {showWord && res.word && <WordReveal word={res.word} />}
      {showDue && res.nextDueAt && (
        <p className="text-center text-xs text-ink-400">Ôn lại: {new Date(res.nextDueAt).toLocaleString("vi-VN")}</p>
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
      className={`btn btn-primary min-w-28 ${props.className ?? ""}`}
    />
  );
}

export function ErrorText({ error }: { error: Error | null }) {
  if (!error) return null;
  return <p className="text-center text-sm text-son-600">{error.message}</p>;
}

/** Nút lựa chọn của trắc nghiệm / nghe: tô màu đúng–sai sau khi có kết quả. */
export function OptionButton({
  label,
  state,
  disabled,
  onClick,
  big,
  detail,
}: {
  label: string;
  state: "idle" | "correct" | "wrong" | "dim";
  disabled: boolean;
  onClick: () => void;
  big?: boolean;
  /** Thông tin thêm dưới nhãn (vd pinyin / Hán Việt / nghĩa sau khi trả lời bài nghe). */
  detail?: React.ReactNode;
}) {
  const cls = {
    idle: "border-ink-200 bg-surface hover:border-ink-400 hover:bg-ink-50",
    correct: "border-green-600 bg-green-50 text-green-800",
    wrong: "border-son-500 bg-son-50 text-son-700",
    dim: "border-ink-200 bg-surface text-ink-400",
  }[state];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-12 w-full rounded-xl border px-4 py-3 text-left transition-colors ${cls}`}
    >
      <span className={big ? "text-2xl" : ""}>{label}</span>
      {detail}
    </button>
  );
}
