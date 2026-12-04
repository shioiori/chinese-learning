import { useQuery } from "@tanstack/react-query";
import { fetchHealth } from "../lib/api";

export function HomePage() {
  const health = useQuery({ queryKey: ["health"], queryFn: fetchHealth });

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Học tiếng Trung HSK 1 → 5</h1>
      <p className="text-stone-600">Khung dự án đã chạy. Các tính năng sẽ được thêm theo PLAN.md.</p>

      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Trạng thái hệ thống</h2>
        {health.isPending && <p>Đang kiểm tra…</p>}
        {health.isError && <p className="text-red-600">API lỗi: {health.error.message}</p>}
        {health.data && (
          <ul className="space-y-1 text-sm">
            <li>API: {health.data.ok ? "✅ hoạt động" : "❌ lỗi"}</li>
            <li>Database (D1): {health.data.db === "ok" ? "✅ kết nối được" : "❌ lỗi"}</li>
            <li className="text-stone-500">Giờ máy chủ: {health.data.time}</li>
          </ul>
        )}
      </div>
    </section>
  );
}
