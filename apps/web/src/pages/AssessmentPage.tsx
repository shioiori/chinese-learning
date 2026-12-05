// Giai đoạn 10: làm bài kiểm tra Unit / kiểm tra vượt / đề thi thử. Mỗi câu chấm một lần, xong thì nộp và xem kết quả.
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ASSESSMENT_KIND_LABELS,
  SKILL_LABELS,
  SKILL_KEYS,
  UNIT_PASS_RATIO,
  type AssessmentAnswer,
  type AssessmentDetail,
  type AssessmentResult,
} from "@cl/shared";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../lib/api";
import { ErrorText, PrimaryButton } from "../features/exercises/common";
import { McqQuestion, ReorderQuestion, type AnswerBody } from "../features/onboarding/Placement";
import { skillChangeText, useInvalidateAfterAssessment } from "../features/assessment/assessment";

function title(d: AssessmentDetail) {
  if (d.kind === "mock") return `Đề thi thử rút gọn · HSK ${d.level}`;
  return `${ASSESSMENT_KIND_LABELS[d.kind]} · ${d.unit?.code ?? ""} ${d.unit?.title ?? ""}`;
}

const sectionLabel = (s: string) => (s === "grammar" ? "Ngữ pháp (sắp xếp câu)" : SKILL_LABELS[s as keyof typeof SKILL_LABELS]);

function ResultView({ d, r }: { d: AssessmentDetail; r: AssessmentResult }) {
  const navigate = useNavigate();
  const invalidate = useInvalidateAfterAssessment();
  const startSkip = useMutation({
    mutationFn: (unitId: number) => api.startAssessment({ kind: "skip", unitId }),
    onSuccess: ({ id }) => navigate(`/test/${id}`),
  });
  const dismiss = useMutation({ mutationFn: api.dismissSkipOffer, onSuccess: invalidate });
  const pct = r.total ? Math.round((r.score / r.total) * 100) : 0;
  return (
    <div className="space-y-5 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="space-y-1 text-center">
        <p className="text-sm text-stone-500">{title(d)}</p>
        <p className="text-4xl font-bold text-red-700">{pct}%</p>
        <p>
          Đúng <b>{r.score}</b>/{r.total} câu
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SKILL_KEYS.filter((s) => r.sections[s]).map((s) => {
          const sec = r.sections[s]!;
          return (
            <div key={s} className="rounded-md bg-stone-50 p-3 text-center">
              <div className="text-xs text-stone-500">{sectionLabel(s)}</div>
              <div className="font-semibold">
                {sec.correct}/{sec.total}
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-2 text-sm">
        {r.reviewUnit && (
          <p className="rounded-md border border-orange-200 bg-orange-50 p-3 text-orange-950">
            Điểm dưới {Math.round(UNIT_PASS_RATIO * 100)}% nên đã chèn <b>Unit ôn tập</b> với {r.reviewUnit.words} từ. Bài hằng ngày từ lần sinh
            bài tới sẽ thêm câu ôn các từ này; ôn xong bạn làm lại bài kiểm tra.
          </p>
        )}
        {d.kind === "unit" && !r.reviewUnit && (
          <p className="rounded-md border border-green-200 bg-green-50 p-3 text-green-900">Đạt bài kiểm tra Unit. Tiếp tục lộ trình nhé!</p>
        )}
        {r.skipOffer && (
          <div className="space-y-2 rounded-md border border-sky-200 bg-sky-50 p-3 text-sky-950">
            <p>
              Làm rất tốt! Bạn có muốn <b>kiểm tra vượt</b> {r.skipOffer.code} · {r.skipOffer.title}? Đạt ≥ 80% thì bỏ qua Unit đó.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={startSkip.isPending}
                onClick={() => startSkip.mutate(r.skipOffer!.id)}
                className="rounded-md bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800 disabled:opacity-50"
              >
                Làm kiểm tra vượt
              </button>
              {!dismiss.isSuccess && (
                <button
                  type="button"
                  disabled={dismiss.isPending}
                  onClick={() => dismiss.mutate()}
                  className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-stone-700 hover:bg-stone-100"
                >
                  Để sau / bỏ qua
                </button>
              )}
            </div>
            <ErrorText error={startSkip.error} />
          </div>
        )}
        {d.kind === "skip" &&
          (r.skipped ? (
            <p className="rounded-md border border-green-200 bg-green-50 p-3 text-green-900">
              Đã nhảy cóc qua {d.unit?.code}: {r.skipped.words} từ được đánh dấu “có lẽ đã biết” và sẽ được ôn lại sớm. Lộ trình đã cập nhật.
            </p>
          ) : (
            <p className="rounded-md border border-stone-200 bg-stone-50 p-3">Chưa đạt 80% nên vẫn học {d.unit?.code} như bình thường.</p>
          ))}
        {d.kind === "mock" &&
          (r.skillChanges.length > 0 ? (
            <div className="rounded-md border border-violet-200 bg-violet-50 p-3 text-violet-950">
              <p className="font-medium">Trình độ kỹ năng đã cập nhật:</p>
              {r.skillChanges.map((c) => (
                <p key={c.skill}>{skillChangeText(c)}</p>
              ))}
            </div>
          ) : (
            <p className="rounded-md border border-stone-200 bg-stone-50 p-3">Trình độ kỹ năng giữ nguyên sau đề thi thử này.</p>
          ))}
      </div>

      <div className="flex justify-center gap-2">
        <Link to="/" className="rounded-md bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700">
          Về trang Mỗi ngày
        </Link>
        <Link to="/path?tab=tests" className="rounded-md border border-stone-300 px-4 py-2 hover:bg-stone-100">
          Xem kết quả kiểm tra
        </Link>
      </div>
    </div>
  );
}

function Runner({ d }: { d: AssessmentDetail }) {
  const navigate = useNavigate();
  const invalidate = useInvalidateAfterAssessment();
  const [answers, setAnswers] = useState<Record<string, AssessmentAnswer>>(d.answers);
  const firstOpen = () => d.questions.findIndex((q) => !(String(q.id) in d.answers));
  const [index, setIndex] = useState(() => Math.max(0, firstOpen()));
  const [chosen, setChosen] = useState<number | null>(null);
  const startedAt = useRef(Date.now());
  const [result, setResult] = useState<AssessmentResult | null>(null);

  const answer = useMutation({
    mutationFn: (b: AnswerBody) =>
      api.answerAssessment(d.id, { index, ...b, timeMs: Math.min(Date.now() - startedAt.current, 3_600_000) }),
    onSuccess: (r) => setAnswers((a) => ({ ...a, [String(index)]: r })),
  });
  const finish = useMutation({
    mutationFn: () => api.finishAssessment(d.id),
    onSuccess: (r) => {
      setResult(r);
      void invalidate();
    },
  });
  const abandon = useMutation({
    mutationFn: () => api.abandonAssessment(d.id),
    onSuccess: async () => {
      await invalidate();
      navigate("/");
    },
  });

  const allDone = d.questions.every((q) => String(q.id) in answers);
  const current = d.questions[index];
  const res = current ? answers[String(current.id)] : undefined;
  const isLast = index >= d.questions.length - 1;

  useEffect(() => {
    startedAt.current = Date.now();
    setChosen(null);
  }, [index]);

  if (result) return <ResultView d={d} r={result} />;
  if (!current) return null;

  function submit(b: AnswerBody) {
    if ("chosenId" in b) setChosen(b.chosenId);
    answer.mutate(b);
  }
  function next() {
    const open = d.questions.findIndex((q) => !(String(q.id) in answers));
    if (open === -1) finish.mutate();
    else setIndex(open);
  }

  const answered = Object.keys(answers).length;
  return (
    <div className="space-y-5 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-2 text-sm text-stone-500">
        <Link to="/" className="hover:text-red-600">
          ← Tạm dừng
        </Link>
        <span>
          Câu {index + 1}/{d.questions.length} · {sectionLabel(current.skill)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-stone-200">
        <div className="h-full bg-sky-600 transition-all" style={{ width: `${(answered / d.questions.length) * 100}%` }} />
      </div>
      <h1 className="text-center font-semibold">{title(d)}</h1>

      {current.type === "mcq" ? (
        <McqQuestion
          key={current.id}
          q={current}
          result={res ?? null}
          chosen={res?.chosenId ?? chosen}
          disabled={answer.isPending}
          onAnswer={submit}
        />
      ) : (
        <ReorderQuestion key={current.id} q={current} result={res ?? null} disabled={answer.isPending} onAnswer={submit} />
      )}

      {!res && (
        <div className="text-center">
          <button
            type="button"
            disabled={answer.isPending}
            onClick={() => submit({ skipped: true })}
            className="text-sm text-stone-500 underline underline-offset-2 hover:text-stone-800 disabled:opacity-50"
          >
            Không biết, bỏ qua câu này
          </button>
        </div>
      )}
      <ErrorText error={answer.error} />

      {res && (
        <div className="space-y-3 text-center">
          {!res.skipped && (
            <p className={`font-semibold ${res.correct ? "text-green-700" : "text-red-600"}`}>{res.correct ? "✅ Chính xác!" : "❌ Chưa đúng"}</p>
          )}
          {res.explain && <p className="text-stone-700">{res.explain}</p>}
          <PrimaryButton autoFocus disabled={finish.isPending} onClick={next}>
            {allDone || isLast ? "Nộp bài & xem kết quả →" : "Tiếp →"}
          </PrimaryButton>
          <ErrorText error={finish.error} />
        </div>
      )}

      <div className="border-t border-stone-100 pt-3 text-center">
        <button
          type="button"
          disabled={abandon.isPending}
          onClick={() => {
            if (window.confirm("Bỏ bài kiểm tra này? Bài sẽ không được tính điểm.")) abandon.mutate();
          }}
          className="text-xs text-stone-400 hover:text-red-600"
        >
          Bỏ bài này
        </button>
      </div>
    </div>
  );
}

export function AssessmentPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["assessment", id], queryFn: () => api.assessment(id), staleTime: Infinity, gcTime: 0 });
  if (q.isPending) return <p className="text-center text-stone-500">Đang tải bài kiểm tra…</p>;
  if (q.isError) return <p className="text-center text-red-600">{q.error.message}</p>;
  const d = q.data;
  if (d.status === "abandoned") return <p className="text-center text-stone-500">Bài kiểm tra này đã bị bỏ.</p>;
  if (d.status === "completed" && d.result) return <ResultView d={d} r={d.result} />;
  return <Runner d={d} />;
}
