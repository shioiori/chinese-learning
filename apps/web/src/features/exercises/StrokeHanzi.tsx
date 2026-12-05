import HanziWriter from "hanzi-writer";
import { useEffect, useRef, useState } from "react";

const HAN = /\p{Script=Han}/u;

function cssColor(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * Chữ Hán trong ô 田字格 vẽ bằng hanzi-writer: `animate` thì tự vẽ lại từng nét khi hiện, lần lượt từng chữ;
 * không thì hiện chữ tĩnh cùng nét (để hai mặt flashcard cùng một kiểu chữ).
 * Dữ liệu nét (Make Me a Hanzi) tải từ CDN jsdelivr của hanzi-writer; tải lỗi (mất mạng, chữ không có dữ liệu)
 * thì hiện chữ tĩnh. Người dùng chọn giảm chuyển động thì hiện chữ ngay, không vẽ.
 */
export function StrokeHanzi({
  text,
  small,
  large,
  animate = true,
}: {
  text: string;
  small?: boolean;
  /** Ô to (thẻ ở Sổ từ). */
  large?: boolean;
  animate?: boolean;
}) {
  const chars = Array.from(text);
  const n = chars.length;
  const px = small ? 64 : large ? (n <= 2 ? 144 : n === 3 ? 92 : 68) : n > 3 ? 72 : 96;
  const hosts = useRef<(HTMLDivElement | null)[]>([]);
  const [failed, setFailed] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    setFailed(new Set());
    let cancelled = false;
    const reduce = !animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stroke = cssColor("--color-ink-900", "#1c1917");
    const outline = cssColor("--color-ink-200", "#e2d8c5");
    const fail = (i: number) => {
      if (!cancelled) setFailed((s) => new Set(s).add(i));
    };

    const writers = Array.from(text).map((c, i) => {
      const el = hosts.current[i];
      if (!el) return null;
      el.innerHTML = "";
      if (!HAN.test(c)) {
        fail(i);
        return null;
      }
      return HanziWriter.create(el, c, {
        width: px,
        height: px,
        padding: Math.round(px * 0.06),
        showCharacter: reduce,
        showOutline: true,
        strokeColor: stroke,
        outlineColor: outline,
        strokeAnimationSpeed: 1.6,
        delayBetweenStrokes: 120,
        onLoadCharDataError: () => fail(i),
      });
    });

    if (!reduce) {
      void (async () => {
        for (const w of writers) {
          if (cancelled) return;
          if (!w) continue;
          try {
            await w.animateCharacter();
          } catch {
            /* tải lỗi: đã hiện chữ tĩnh qua onLoadCharDataError */
          }
        }
      })();
    }

    return () => {
      cancelled = true;
      for (const w of writers) void w?.pauseAnimation();
      for (const el of hosts.current) if (el) el.innerHTML = "";
    };
  }, [text, px, animate]);

  return (
    <div className="flex flex-wrap justify-center gap-1" lang="zh-CN" aria-label={text}>
      {chars.map((c, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="tianzige font-medium leading-none text-ink-900"
          style={{ width: px, height: px, fontSize: Math.round(px * 0.62) }}
        >
          {/* hanzi-writer tự vẽ SVG vào div này; React không quản lý con của nó. */}
          <div ref={(el) => void (hosts.current[i] = el)} className={failed.has(i) ? "hidden" : "absolute inset-0"} />
          {failed.has(i) && c}
        </span>
      ))}
    </div>
  );
}
