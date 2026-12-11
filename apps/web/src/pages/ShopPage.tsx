import { ASSESSMENT_COINS_PER_QUESTION, COINS_CORRECT, COINS_FLASHCARD_EASY, COINS_FLASHCARD_GOOD, type ShopItem, type ShopOrder } from "@cl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { IconBag, IconCoin } from "../components/icons";
import { fmtCoins, SHOP_KEY, useShop } from "../features/shop/coins";
import { api, ApiRequestError } from "../lib/api";

const STATUS: Record<ShopOrder["status"], { label: string; cls: string }> = {
  pending: { label: "Chờ trao", cls: "bg-amber-100 text-amber-800" },
  delivered: { label: "Đã nhận", cls: "bg-green-100 text-green-800" },
  cancelled: { label: "Đã huỷ, hoàn xu", cls: "bg-ink-100 text-ink-600" },
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Cửa hàng (PLAN.md mục 17): xu kiếm ở trang Luyện tập, đổi voucher; admin trao quà thật. */
export function ShopPage() {
  const shop = useShop();
  if (shop.isLoading) return <p className="text-ink-500">Đang tải…</p>;
  if (shop.error || !shop.data) return <p className="text-son-700">Không tải được cửa hàng.</p>;
  const d = shop.data;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Cửa hàng</h1>

      <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="text-sm text-ink-500">Số xu đang có</p>
          <p className="flex items-center gap-2 text-3xl font-semibold">
            <IconCoin className="text-amber-500" />
            {fmtCoins(d.balance)}
          </p>
          <p className="mt-1 text-sm text-ink-500">Hôm nay +{fmtCoins(d.earnedToday)} xu</p>
        </div>
        <div className="max-w-sm text-sm text-ink-600">
          <p>
            Kiếm xu ở trang <Link to="/practice" className="font-medium text-son-700 underline">Luyện tập</Link>: trắc nghiệm, nghe,
            điền từ, sắp xếp câu: mỗi câu đúng +{COINS_CORRECT}. Flashcard: chọn Được +{COINS_FLASHCARD_GOOD}, Dễ +{COINS_FLASHCARD_EASY}
            (mỗi từ 1 lần / ngày).
          </p>
          <p className="mt-1">
            Nộp xong bài kiểm tra cuối Unit, kiểm tra vượt hay đề thi thử: +({ASSESSMENT_COINS_PER_QUESTION} × số câu) xu.
          </p>
          <p className="mt-1 text-ink-500">Bài Mỗi ngày không tính xu.</p>
          <p className="mt-1 text-ink-500">1 xu = 10 đồng.</p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Đổi quà</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {d.items.map((i) => (
            <ItemCard key={i.code} item={i} balance={d.balance} />
          ))}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <IconBag /> Túi đồ
        </h2>
        {d.orders.length === 0 ? (
          <p className="text-sm text-ink-500">Chưa đổi món nào.</p>
        ) : (
          <ul className="divide-y divide-ink-100">
            {d.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">{o.itemName}</p>
                  <p className="text-xs text-ink-500">
                    {fmtDate(o.createdAt)} · {fmtCoins(o.price)} xu
                  </p>
                </div>
                <span className={`chip ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</span>
              </li>
            ))}
          </ul>
        )}
        {d.orders.some((o) => o.status === "pending") && (
          <p className="mt-2 text-xs text-ink-500">Món "Chờ trao" sẽ được admin trao cho bạn rồi đánh dấu đã nhận.</p>
        )}
      </section>
    </div>
  );
}

function ItemCard({ item, balance }: { item: ShopItem; balance: number }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const buy = useMutation({
    mutationFn: () => api.buy({ itemCode: item.code }),
    onSuccess: () => {
      setConfirming(false);
      void qc.invalidateQueries({ queryKey: SHOP_KEY });
    },
  });
  const short = item.price - balance;
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex-1">
        <p className="font-semibold">{item.name}</p>
        <p className="text-sm text-ink-500">{item.description}</p>
      </div>
      <p className="flex items-center gap-1.5 text-lg font-semibold">
        <IconCoin className="text-amber-500" /> {fmtCoins(item.price)}
      </p>
      {short > 0 ? (
        <>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
            <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, (balance / item.price) * 100)}%` }} />
          </div>
          <p className="text-sm text-ink-500">Còn thiếu {fmtCoins(short)} xu</p>
        </>
      ) : confirming ? (
        <div className="space-y-2">
          <p className="text-sm">
            Đổi {fmtCoins(item.price)} xu lấy <b>{item.name}</b>?
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary btn-sm flex-1" disabled={buy.isPending} onClick={() => buy.mutate()}>
              Đổi
            </button>
            <button type="button" className="btn btn-secondary btn-sm flex-1" disabled={buy.isPending} onClick={() => setConfirming(false)}>
              Thôi
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)}>
          Đổi quà
        </button>
      )}
      {buy.isSuccess && !confirming && <p className="text-sm text-green-700">Đã đổi! Xem trong Túi đồ.</p>}
      {buy.error && (
        <p className="text-sm text-son-700">{buy.error instanceof ApiRequestError ? buy.error.message : "Không đổi được, thử lại sau."}</p>
      )}
    </div>
  );
}
