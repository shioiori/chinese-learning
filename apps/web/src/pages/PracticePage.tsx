import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { HSK_LEVELS, type ExerciseType, type HskLevel, type PracticeItem } from "@cl/shared";
import { api } from "../lib/api";
import { Flashcard } from "../features/exercises/Flashcard";
import { FillBlank, Listening, Mcq } from "../features/exercises/Choice";
import { Reorder } from "../features/exercises/Reorder";
import { PrimaryButton } from "../features/exercises/common";

const TYPES: { type: ExerciseType; label: string; desc: string }[] = [
  { type: "flashcard", label: "Flashcard", desc: "Xem chữ, tự nhớ, tự chấm" },
  { type: "mcq", label: "Trắc nghiệm", desc: "Chữ Hán ↔ nghĩa" },
  { type: "listening", label: "Nghe", desc: "Nghe và chọn chữ" },
  { type: "reorder", label: "Sắp xếp câu", desc: "Ghép câu đúng thứ tự" },
  { type: "fill_blank", label: "Điền từ", desc: "Chọn từ đúng cho chỗ trống" },
];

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

function Session({
  type,
  level,
  onExit,
}: {
  type: ExerciseType;
  level: HskLevel;
  onExit: () => void;
}) {
  const q = useQuery({
    queryKey: ["practice", type, level],
    queryFn: () => api.practice({ type, level, limit: 10 }),
    staleTime: Infinity,
    gcTime: 0,
  });
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);

  if (q.isPending) return <p className="text-center text-stone-500">Đang tải…</p>;
  if (q.isError) return <p className="text-center text-red-600">{q.error.message}</p>;

  const items = q.data.items;
  if (items.length === 0) {
    return (
      <div className="space-y-4 text-center">
        <p>Không có câu nào cho cấp này. (Dữ liệu từ vựng đã được seed chưa?)</p>
        <PrimaryButton onClick={onExit}>Quay lại</PrimaryButton>
      </div>
    );
  }

  if (index >= items.length) {
    const right = results.filter(Boolean).length;
    return (
      <div className="space-y-4 text-center">
        <p className="text-2xl font-semibold">Xong lượt luyện! 🎉</p>
        <p>
          Đúng <b>{right}</b>/{results.length}
        </p>
        <div className="flex justify-center gap-2">
          <button
            type="button"
            onClick={onExit}
            className="rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100"
          >
            Chọn dạng khác
          </button>
          <PrimaryButton
            onClick={() => {
              setIndex(0);
              setResults([]);
              void q.refetch();
            }}
          >
            Luyện tiếp
          </PrimaryButton>
        </div>
      </div>
    );
  }

  const item = items[index]!;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between text-sm text-stone-500">
        <button type="button" onClick={onExit} className="hover:text-red-600">
          ← Thoát
        </button>
        <span>
          {index + 1}/{items.length}
          {item.isNew && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Mới</span>}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded bg-stone-200">
        <div className="h-full bg-red-600 transition-all" style={{ width: `${(index / items.length) * 100}%` }} />
      </div>
      <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <ItemView
          key={`${item.key}-${index}`}
          item={item}
          onNext={(correct) => {
            setResults((r) => [...r, correct]);
            setIndex((i) => i + 1);
          }}
        />
      </div>
    </div>
  );
}

export function PracticePage() {
  const [level, setLevel] = useState<HskLevel>(1);
  const [type, setType] = useState<ExerciseType | null>(null);
  const [run, setRun] = useState(0);

  if (type) return <Session key={run} type={type} level={level} onExit={() => setType(null)} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Luyện tập</h1>
      <div className="flex items-center gap-2">
        <span className="text-sm text-stone-600">Cấp HSK:</span>
        {HSK_LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLevel(l)}
            className={`rounded-md border px-3 py-1 text-sm ${
              l === level ? "border-red-600 bg-red-600 text-white" : "border-stone-300 bg-white hover:bg-stone-100"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {TYPES.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => {
              setRun((r) => r + 1);
              setType(t.type);
            }}
            className="rounded-xl border border-stone-200 bg-white p-4 text-left shadow-sm hover:border-red-400"
          >
            <div className="font-semibold">{t.label}</div>
            <div className="text-sm text-stone-500">{t.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
