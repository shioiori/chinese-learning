// Xu và cửa hàng (PLAN.md mục 17): ô số xu trên header, thông báo "+4 xu" sau mỗi câu ở trang Luyện tập.
import type { AttemptResponse, ShopResponse } from "@cl/shared";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { IconCoin } from "../../components/icons";
import { api } from "../../lib/api";

export const SHOP_KEY = ["shop"] as const;
const COIN_EVENT = "cl:coins";

export const fmtCoins = (n: number) => n.toLocaleString("vi-VN");

export function useShop(enabled = true) {
  return useQuery({ queryKey: SHOP_KEY, queryFn: api.shop, enabled });
}

/** Gọi sau mỗi câu trả lời: cập nhật số dư đang lưu + hiện "+N xu" (chỉ khi server trả coins, tức ở Luyện tập). */
export function onAttemptCoins(qc: QueryClient, res: AttemptResponse) {
  const c = res.coins;
  if (!c) return;
  qc.setQueryData<ShopResponse>(SHOP_KEY, (old) =>
    old
      ? { ...old, balance: c.balance, earnedTotal: old.earnedTotal + c.earned, earnedToday: old.earnedToday + c.earned }
      : old,
  );
  if (c.earned > 0) window.dispatchEvent(new CustomEvent(COIN_EVENT, { detail: c.earned }));
}

/** Ô số xu trên header, bấm mở cửa hàng. */
export function CoinChip() {
  const shop = useShop();
  return (
    <Link
      to="/shop"
      title="Xu luyện tập · mở cửa hàng"
      aria-label={`Cửa hàng, đang có ${shop.data ? fmtCoins(shop.data.balance) : "…"} xu`}
      className="flex items-center gap-1 rounded-full border border-ink-200 bg-surface px-3 py-1.5 text-sm hover:text-son-700"
    >
      <IconCoin className="text-amber-500" />
      <b className="font-semibold">{shop.data ? fmtCoins(shop.data.balance) : "–"}</b>
      <span className="hidden text-ink-500 sm:inline">xu</span>
    </Link>
  );
}

/** "+4 xu" nổi lên góc dưới màn hình một lúc sau mỗi câu được xu. */
export function CoinToast() {
  const [toast, setToast] = useState<{ n: number; key: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const n = (e as CustomEvent<number>).detail;
      setToast({ n, key: Date.now() });
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 1600);
    };
    window.addEventListener(COIN_EVENT, on);
    return () => {
      window.removeEventListener(COIN_EVENT, on);
      clearTimeout(timer);
    };
  }, []);
  if (!toast) return null;
  return (
    <div
      key={toast.key}
      role="status"
      className="coin-toast pointer-events-none fixed bottom-24 left-1/2 z-40 flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 font-semibold text-amber-700 shadow-sm md:bottom-8"
    >
      <IconCoin /> +{toast.n} xu
    </div>
  );
}
