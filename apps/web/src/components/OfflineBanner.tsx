import { useEffect, useState } from "react";

/** PWA (giai đoạn 10): giao diện mở được khi mất mạng, nhưng chấm bài nằm trên server nên cần mạng để học. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  if (online) return null;
  return (
    <div role="status" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
      Bạn đang offline. Cần kết nối mạng để tải bài và chấm điểm.
    </div>
  );
}
