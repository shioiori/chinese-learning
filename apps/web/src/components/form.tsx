import { MAX_HSK_LEVEL } from "@cl/shared";
import { useRef, type InputHTMLAttributes, type ReactNode } from "react";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: ReactNode;
};

/** Ô nhập dạng gạch chân: chỉ có đường kẻ dưới, đậm màu son khi đang nhập. */
export function Field({ label, error, hint, id, ...input }: FieldProps) {
  const fid = id ?? input.name;
  return (
    <div className="space-y-1">
      <label htmlFor={fid} className="block text-sm font-medium text-ink-700">
        {label}
      </label>
      <input
        id={fid}
        aria-invalid={error ? true : undefined}
        className={`w-full border-0 border-b-2 bg-transparent px-0.5 py-2 text-base outline-none transition-colors placeholder:text-ink-400 focus:border-son-600 focus-visible:outline-none ${
          error ? "border-son-500" : "border-ink-300 hover:border-ink-400"
        }`}
        {...input}
      />
      {error ? <p className="text-sm text-son-600">{error}</p> : hint && <p className="text-sm text-ink-500">{hint}</p>}
    </div>
  );
}

/** Lớp chung cho select / input khác muốn cùng kiểu gạch chân với Field. */
export const underlineInput =
  "w-full border-0 border-b-2 border-ink-300 bg-transparent px-0.5 py-2 text-base outline-none transition-colors hover:border-ink-400 focus:border-son-600 focus-visible:outline-none";

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-son-200 bg-son-50 px-3 py-2 text-sm text-son-700">
      {message}
    </p>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={pending} className="btn btn-primary w-full">
      {pending ? "Đang xử lý…" : children}
    </button>
  );
}

/** Tên web (chữ Hán giản thể). */
export const APP_NAME = "学汉语";
/** Chữ đứng cạnh logo: logo đã là chữ 学 nên chỉ ghi phần còn lại, đọc liền thành 学汉语. */
export const LOGO_TEXT = "汉语";

/**
 * Dấu son: chữ 学 trắng trong ô vuông đỏ, dùng làm logo.
 * "Đóng dấu" (rơi xuống, ấn, mực loang một vòng) khi hiện ra và mỗi lần rê chuột vào / chạm vào.
 * Người dùng bật "giảm chuyển động" trong hệ điều hành thì không chạy animation (xem index.css).
 */
export function Seal({ size = "md" }: { size?: "md" | "lg" }) {
  const sealRef = useRef<HTMLSpanElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  // Lần đầu: class CSS `seal-stamping` / `seal-ring`. Các lần sau: chạy lại cùng keyframes bằng
  // Web Animations API (không cần đổi class, không phụ thuộc sự kiện animationend).
  const stamp = () => {
    const seal = sealRef.current;
    const ring = ringRef.current;
    if (!seal?.animate || !ring || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Đang đóng dấu thì không chạy chồng (rê chuột qua lại liên tục).
    if (seal.getAnimations().some((a) => a.playState === "running")) return;
    seal.animate(
      [
        { transform: "scale(1.6) rotate(-12deg)", opacity: 0, offset: 0 },
        { transform: "scale(0.92) rotate(2deg)", opacity: 1, offset: 0.55 },
        { transform: "scale(1.04) rotate(-1deg)", offset: 0.75 },
        { transform: "scale(1) rotate(0)", offset: 1 },
      ],
      { duration: 700, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
    );
    ring.animate(
      [
        { transform: "scale(1)", opacity: 0, offset: 0 },
        { transform: "scale(1)", opacity: 0.5, offset: 0.5 },
        { transform: "scale(1.7)", opacity: 0, offset: 1 },
      ],
      { duration: 900, easing: "ease-out" },
    );
  };
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 ${size === "lg" ? "h-16 w-16" : "h-9 w-9"}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && stamp()}
      onPointerDown={(e) => e.pointerType !== "mouse" && stamp()}
    >
      <span ref={ringRef} className={`seal-ring ${size === "lg" ? "rounded-2xl" : "rounded-lg"}`} />
      <span
        className={`flex h-full w-full items-center justify-center bg-son-600 font-medium text-surface ${
          size === "lg" ? "rounded-2xl text-4xl" : "rounded-lg text-xl"
        } seal-stamping`}
        ref={sealRef}
        lang="zh-CN"
      >
        学
      </span>
    </span>
  );
}

/** Khung trang đăng nhập / đăng ký: logo + khẩu hiệu ở trên, form trong thẻ. */
export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md space-y-6 pt-2 sm:pt-8">
      <div className="flex items-center gap-3" aria-label={APP_NAME}>
        <Seal size="lg" />
        <div>
          <p className="text-3xl font-semibold text-ink-900" lang="zh-CN">
            {LOGO_TEXT}
          </p>
          <p className="text-sm text-ink-500">HSK 1–{MAX_HSK_LEVEL} theo chuẩn HSK 3.0, mỗi ngày một chút</p>
        </div>
      </div>
      <div className="card p-6 sm:p-8">
        <h1 className="mb-5 text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
