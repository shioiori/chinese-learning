// Trang Quản trị: đơn đổi quà của người học (PLAN.md mục 17). Trao quà thật rồi bấm "Đã trao"; "Huỷ" thì hoàn xu.
import type { AdminOrder } from "@cl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiRequestError } from "../../lib/api";

const KEY = ["admin", "orders"] as const;
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<AdminOrder["status"], { label: string; cls: string }> = {
  pending: { label: "Chờ trao", cls: "bg-amber-100 text-amber-800" },
  delivered: { label: "Đã trao", cls: "bg-green-100 text-green-800" },
  cancelled: { label: "Đã huỷ", cls: "bg-ink-100 text-ink-600" },
};

export function AdminOrders() {
  const q = useQuery({ queryKey: KEY, queryFn: api.adminOrders });
  const pending = q.data?.orders.filter((o) => o.status === "pending").length ?? 0;
  return (
    <section id="orders" className="card p-5">
      <h2 className="mb-1 font-semibold">Đơn đổi quà{pending > 0 && ` · ${pending} chờ trao`}</h2>
      <p className="mb-4 text-sm text-ink-500">Trao quà cho người học rồi bấm "Đã trao". Huỷ đơn thì xu được hoàn lại.</p>
      {q.isLoading ? (
        <p className="text-sm text-ink-500">Đang tải…</p>
      ) : q.error ? (
        <p className="text-sm text-son-700">Không tải được danh sách đơn.</p>
      ) : q.data!.orders.length === 0 ? (
        <p className="text-sm text-ink-500">Chưa có đơn nào.</p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {q.data!.orders.map((o) => (
            <OrderRow key={o.id} o={o} />
          ))}
        </ul>
      )}
    </section>
  );
}

function OrderRow({ o }: { o: AdminOrder }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (action: "deliver" | "cancel") => api.resolveOrder(o.id, action),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0">
        <p className="font-medium">
          {o.itemName} <span className="font-normal text-ink-500">· {o.price.toLocaleString("vi-VN")} xu</span>
        </p>
        <p className="text-xs text-ink-500">
          {o.user.displayName} (@{o.user.username}) · {fmtDate(o.createdAt)}
          {o.resolvedAt && ` · xử lý ${fmtDate(o.resolvedAt)}`}
        </p>
        {m.error && <p className="text-xs text-son-700">{m.error instanceof ApiRequestError ? m.error.message : "Lỗi"}</p>}
      </div>
      {o.status === "pending" ? (
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary btn-sm" disabled={m.isPending} onClick={() => m.mutate("deliver")}>
            Đã trao
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={m.isPending}
            onClick={() => window.confirm(`Huỷ đơn ${o.itemName} của ${o.user.displayName} và hoàn ${o.price} xu?`) && m.mutate("cancel")}
          >
            Huỷ
          </button>
        </div>
      ) : (
        <span className={`chip ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</span>
      )}
    </li>
  );
}
