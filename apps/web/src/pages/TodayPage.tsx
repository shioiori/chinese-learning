import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { PracticeItem, TodayResponse } from "@cl/shared";
import { api } from "../lib/api";
import { Flashcard } from "../features/exercises/Flashcard";
import { FillBlank, Listening, Mcq } from "../features/exercises/Choice";
import { Reorder } from "../features/exercises/Reorder";
import { PrimaryButton, SessionIdContext } from "../features/exercises/common";

function ItemView({ item, onNext }: { item: PracticeItem; onNext: (correct: boolean) => void }) {
  switch (item.type) {
    case "flashcard":
      return <Flashcard item={item} onNext={onNext} />;
    case "mcq":
      return <Mcq item={item} onNext={onNext} />;
    case "listening":
      return <Listening item={item} onNext={onNext} />;
    case "reorder":
      return <Reorder item={item} onNext={onNext} />;
    case "fill_blank":
      return <FillBlank item={item} onNext={onNext} />;
  }
}

function Summary({ data, onStart }: { data: TodayResponse; onStart: () => void }) {
  const { session } = data;
  const pct = session.total ? Math.round((session.done / session.total) * 100) : 0;
  const finished = session.status === "completed";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Hôm nay</h1>
        <p className="text-sm text-stone-500">{session.date}</p>
      </div>
      <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        {finished ? (
          <div className="space-y-2 text-center">
            <p className="text-2xl font-semibold">Xong bài hôm nay! 🎉</p>
            <p>
              Đúng ngay lần đầu <b>{session.correct}</b>/{session.total} câu
            </p>
            <p className="text-sm text-stone-500">Bài ngày mới sẽ có từ 00:00. Bạn vẫn có thể luyện thêm ở trang Luyện tập.</p>
            <Link to="/practice" className="inline-block rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100">
              Luyện thêm
            </Link>
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-3 gap-3 text-center">
              <li>
                <div className="text-2xl font-semibold">{session.total - session.done}</div>
                <div className="text-xs text-stone-500">câu còn lại</div>
              </li>
              <li>
                <div className="text-2xl font-semibold">{session.newWords}</div>
                <div className="text-xs text-stone-500">từ mới</div>
              </li>
              <li>
                <div className="text-2xl font-semibold">{session.reviews}</div>
                <div className="text-xs text-stone-500">câu ôn tập</div>
              </li>
            </ul>
            <div className="h-1.5 overflow-hidden rounded bg-stone-200">
              <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
            </div>
            {session.total === 0 ? (
              <p className="text-center text-stone-600">Hôm nay chưa có câu nào. Hãy thử trang Luyện tập.</p>
            ) : (
              <div className="text-center">
                <PrimaryButton onClick={onStart}>{session.done > 0 ? "Tiếp tục" : "Bắt đầu"}</PrimaryButton>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Runner({ data, onExit }: { data: TodayResponse; onExit: () => void }) {
  const qc = useQueryClient();
  // Chụp một lần lúc bắt đầu: refetch (vd. đổi tab rồi quay lại) không được làm lệch danh sách giữa chừng.
  const [snap] = useState(data);
  const items = snap.items;
  const [index, setIndex] = useState(0);

  function exit() {
    void qc.invalidateQueries({ queryKey: ["today"] });
    onExit();
  }

  if (index >= items.length) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-2xl font-semibold">Hết lượt này! 🎉</p>
        <PrimaryButton onClick={exit}>Xem kết quả</PrimaryButton>
      </div>
    );
  }

  const item = items[index]!;
  const base = snap.session.done;
  return (
    <SessionIdContext.Provider value={snap.session.id}>
      <div className="space-y-6">
        <div className="flex items-center justify-between text-sm text-stone-500">
          <button type="button" onClick={exit} className="hover:text-red-600">
            ← Tạm dừng
          </button>
          <span>
            {base + index + 1}/{snap.session.total}
            {item.isNew && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Mới</span>}
          </span>
        </div>
        <div className="h-1 overflow-hidden rounded bg-stone-200">
          <div className="h-full bg-red-600 transition-all" style={{ width: `${((base + index) / snap.session.total) * 100}%` }} />
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
          <ItemView key={item.key} item={item} onNext={() => setIndex((i) => i + 1)} />
        </div>
      </div>
    </SessionIdContext.Provider>
  );
}

export function TodayPage() {
  const q = useQuery({ queryKey: ["today"], queryFn: api.today });
  const [running, setRunning] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const autoStart = (location.state as { start?: boolean } | null)?.start === true;

  // Vào từ nút "Bắt đầu học" ở trang lộ trình: chạy thẳng bài hôm nay như bấm "Bắt đầu".
  useEffect(() => {
    if (!autoStart || !q.data) return;
    const { session } = q.data;
    if (session.status !== "completed" && session.total > 0) setRunning(true);
    // Xoá state để tải lại trang không tự chạy lần nữa.
    void navigate(location.pathname, { replace: true, state: null });
  }, [autoStart, q.data, navigate, location.pathname]);

  if (q.isPending) return <p className="text-center text-stone-500">Đang tải bài hôm nay…</p>;
  if (q.isError) return <p className="text-center text-red-600">{q.error.message}</p>;

  return running ? (
    <Runner data={q.data} onExit={() => setRunning(false)} />
  ) : (
    <Summary data={q.data} onStart={() => setRunning(true)} />
  );
}
