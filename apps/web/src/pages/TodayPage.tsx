import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { MAKEUP_FREE_DAYS_PER_WEEK, type PracticeItem, type TodayResponse } from "@cl/shared";
import { api } from "../lib/api";
import { Flashcard } from "../features/exercises/Flashcard";
import { FillBlank, Listening, Mcq } from "../features/exercises/Choice";
import { Reorder } from "../features/exercises/Reorder";
import { GrammarIntro } from "../features/exercises/Grammar";
import { PrimaryButton, SessionIdContext } from "../features/exercises/common";
import { AvailableTests, ReviewUnitsList } from "../features/assessment/assessment";

function ItemView({ item, onNext }: { item: PracticeItem; onNext: (correct: boolean) => void }) {
  switch (item.type) {
    case "flashcard":
      return <Flashcard item={item} onNext={onNext} learnNew />;
    case "mcq":
      return <Mcq item={item} onNext={onNext} />;
    case "listening":
      return <Listening item={item} onNext={onNext} />;
    case "reorder":
      return <Reorder item={item} onNext={onNext} />;
    case "fill_blank":
      return <FillBlank item={item} onNext={onNext} />;
    case "grammar":
      return <GrammarIntro item={item} onNext={onNext} />;
  }
}

/** Câu sai được đưa lại sau ngần này câu khác (hoặc cuối hàng nếu còn ít câu hơn). */
const RETRY_GAP = 3;
/** Phải khớp RETRY_STREAK ở server (session-planner.ts). */
const RETRY_STREAK = 2;

type Entry = { item: PracticeItem; need: number; seq: number };

/** Gộp "N từ mới và M câu" (bỏ phần bằng 0). */
function debtText(newWords: number, items: number): string {
  const parts = [newWords > 0 ? `${newWords} từ mới` : null, items > 0 ? `${items} câu` : null].filter(Boolean);
  return parts.join(" và ");
}

/** Ngày nghỉ trong tuần + làm bù khi bỏ bài quá số ngày nghỉ (PLAN.md mục 7). */
function MakeupNotice({ data }: { data: TodayResponse }) {
  const { makeup, missedThisWeek } = data;
  // Đã dùng hết ngày nghỉ của tuần mà bài hôm nay chưa xong: bỏ hôm nay thì bị dồn bài.
  const restUsed = missedThisWeek >= MAKEUP_FREE_DAYS_PER_WEEK && data.session.status !== "completed";
  const carried = makeup ? debtText(makeup.carriedNew, makeup.carriedItems) : "";
  const debt = makeup ? debtText(makeup.debtNew, makeup.debtItems) : "";
  if (!restUsed && !carried && !debt) return null;
  return (
    <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {restUsed && <p>Bạn đã sử dụng hết ngày nghỉ trong tuần, hãy làm bài để tránh bị dồn bài tập nhé.</p>}
      {carried && (
        <p>
          {missedThisWeek > MAKEUP_FREE_DAYS_PER_WEEK ? (
            <>
              Tuần này bạn đã bỏ bài <b>{missedThisWeek} ngày</b>, nên bài hôm nay có thêm <b>{carried}</b> làm bù.
            </>
          ) : (
            <>
              Bài hôm nay có thêm <b>{carried}</b> làm bù cho những ngày bỏ bài trước.
            </>
          )}
        </p>
      )}
      {debt && <p>Còn nợ {debt}, sẽ bù tiếp vào các ngày sau (mỗi ngày thêm tối đa một bài).</p>}
    </div>
  );
}

function Summary({ data, onStart }: { data: TodayResponse; onStart: () => void }) {
  const { session } = data;
  const pct = session.total ? Math.round((session.done / session.total) * 100) : 0;
  const finished = session.status === "completed";
  const retrying = Object.keys(data.retries).length;
  const relearned = session.total - session.correct;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Mỗi ngày</h1>
        <p className="text-sm text-ink-500">{session.date}</p>
      </div>
      <AvailableTests compact />
      <ReviewUnitsList />
      <MakeupNotice data={data} />
      <div className="space-y-4 card p-5 sm:p-6">
        {finished ? (
          <div className="space-y-2 text-center">
            <p className="text-2xl font-semibold">Xong bài hôm nay! 🎉</p>
            <p>
              Đúng ngay lần đầu <b>{session.correct}</b>/{session.total} câu
            </p>
            {relearned > 0 && (
              <p className="text-sm text-ink-600">
                Đã luyện lại {relearned} câu sai cho đến khi đúng {RETRY_STREAK} lần liên tiếp.
              </p>
            )}
            <p className="text-sm text-ink-500">Bài ngày mới sẽ có từ 00:00. Bạn vẫn có thể luyện thêm ở trang Luyện tập.</p>
            <Link to="/practice?tab=practice" className="btn btn-secondary">
              Luyện thêm
            </Link>
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-3 gap-2 text-center sm:gap-3">
              <li className="rounded-xl bg-son-50 px-2 py-3">
                <div className="text-3xl font-semibold text-son-700">{session.total - session.done}</div>
                <div className="text-xs text-son-800">câu còn lại</div>
              </li>
              <li className="rounded-xl bg-ink-50 px-2 py-3">
                <div className="text-3xl font-semibold">{session.newWords}</div>
                <div className="text-xs text-ink-500">từ mới</div>
              </li>
              <li className="rounded-xl bg-ink-50 px-2 py-3">
                <div className="text-3xl font-semibold">{session.reviews}</div>
                <div className="text-xs text-ink-500">câu ôn tập</div>
              </li>
            </ul>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-200">
              <div className="h-full bg-son-600" style={{ width: `${pct}%` }} />
            </div>
            {retrying > 0 && (
              <p className="text-center text-sm text-amber-700">
                Còn {retrying} câu đã làm sai cần luyện lại (đúng {RETRY_STREAK} lần liên tiếp) mới xong bài.
              </p>
            )}
            {session.total === 0 ? (
              <p className="text-center text-ink-600">Hôm nay chưa có câu nào. Hãy thử trang Luyện tập.</p>
            ) : (
              <div className="text-center">
                <PrimaryButton onClick={onStart} className="w-full sm:w-auto sm:min-w-48">
                  {session.attempted > 0 ? "Tiếp tục" : "Bắt đầu"}
                </PrimaryButton>
              </div>
            )}
          </>
        )}
      </div>
      <p className="text-center text-sm text-ink-500">
        Cảm thấy học quá chậm vì nhiều từ vựng đã biết rồi?{" "}
        <Link to="/practice?tab=words" className="text-son-700 underline underline-offset-2 hover:text-son-800">
          Đánh dấu những từ đã học →
        </Link>
      </p>
    </div>
  );
}

function Runner({ data, onExit }: { data: TodayResponse; onExit: () => void }) {
  const qc = useQueryClient();
  // Chụp một lần lúc bắt đầu: refetch (vd. đổi tab rồi quay lại) không được làm lệch danh sách giữa chừng.
  const [snap] = useState(data);
  // Hàng đợi: câu sai được chèn lại sau vài câu, cần đúng RETRY_STREAK lần liên tiếp mới rời hàng.
  // Server chấm và tự tính lại "đã qua" từ attempts; hàng đợi ở đây chỉ để hỏi lại đúng lúc.
  const [queue, setQueue] = useState<Entry[]>(() =>
    snap.items.map((item, i) => ({ item, need: snap.retries[item.key] ?? 0, seq: i })),
  );
  const [passed, setPassed] = useState(0);
  const [seq, setSeq] = useState(snap.items.length);

  function exit() {
    void qc.invalidateQueries({ queryKey: ["today"] });
    onExit();
  }

  function answered(correct: boolean) {
    const [cur, ...rest] = queue;
    if (!cur) return;
    // need = 0: câu làm lần đầu. Đúng thì qua; sai (kể cả đang luyện lại) thì phải đúng lại từ đầu.
    const need = correct ? (cur.need === 0 ? 0 : cur.need - 1) : RETRY_STREAK;
    if (need === 0) {
      setQueue(rest);
      setPassed((p) => p + 1);
      return;
    }
    const at = Math.min(RETRY_GAP, rest.length);
    setQueue([...rest.slice(0, at), { item: cur.item, need, seq }, ...rest.slice(at)]);
    setSeq((s) => s + 1);
  }

  const total = snap.session.total;
  const done = snap.session.done + passed;

  if (queue.length === 0) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-2xl font-semibold">Đã học ổn tất cả! 🎉</p>
        <PrimaryButton onClick={exit}>Xem kết quả</PrimaryButton>
      </div>
    );
  }

  const { item, need } = queue[0]!;
  return (
    <SessionIdContext.Provider value={snap.session.id}>
      <div className="space-y-6">
        <div className="flex items-center justify-between text-sm text-ink-500">
          <button type="button" onClick={exit} className="hover:text-son-600">
            ← Tạm dừng
          </button>
          <span>
            Đã qua {done}/{total}
            {need > 0 ? (
              <span className="ml-2 chip bg-orange-100 text-orange-800">
                Luyện lại · cần đúng {need} lần nữa
              </span>
            ) : (
              item.isNew && <span className="ml-2 chip bg-amber-100 text-amber-800">Mới</span>
            )}
          </span>
        </div>
        <div className="h-1 overflow-hidden rounded bg-ink-200">
          <div className="h-full bg-son-600 transition-all" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        {/* Flashcard đã có khung thẻ riêng, không bọc thêm card. */}
        <div className={item.type === "flashcard" ? "" : "card p-5 sm:p-6"}>
          {/* seq trong key: hỏi lại cùng câu thì component được dựng mới (xoá đáp án cũ). */}
          <ItemView key={`${item.key}#${queue[0]!.seq}`} item={item} onNext={answered} />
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

  if (q.isPending) return <p className="text-center text-ink-500">Đang tải bài hôm nay…</p>;
  if (q.isError) return <p className="text-center text-son-600">{q.error.message}</p>;

  return running ? (
    <Runner data={q.data} onExit={() => setRunning(false)} />
  ) : (
    <Summary data={q.data} onStart={() => setRunning(true)} />
  );
}
