// Giai đoạn 5: dựng lộ trình học từ kết quả khảo sát. PLAN.md mục 6.1.
// Hàm thuần (không đụng DB) để dễ test; route lo việc nạp dữ liệu.
import { MAX_HSK_LEVEL } from "@cl/shared";

export const DAILY_MINUTES = [10, 20, 30, 45] as const;
export type DailyMinutes = (typeof DAILY_MINUTES)[number];

/** Từ mới / ngày mặc định và mức tối đa theo thời gian học. */
export const QUOTA_BY_MINUTES: Record<DailyMinutes, { def: number; cap: number }> = {
  10: { def: 5, cap: 7 },
  20: { def: 9, cap: 12 },
  30: { def: 13, cap: 17 },
  45: { def: 18, cap: 24 },
};
export const MIN_QUOTA = 3;

/** Unit ở cấp ≤ trình độ hiện tại mà còn ≥ 20% từ chưa biết thì coi là lỗ hổng cần lấp. */
export const GAP_UNKNOWN_RATIO = 0.2;
/** Unit ở cấp cần học mà đã biết ≥ 80% từ thì bỏ qua. */
export const SKIP_KNOWN_RATIO = 0.8;

export type UnitInfo = {
  id: number;
  code: string;
  level: number;
  orderNo: number;
  title: string;
  wordIds: number[];
  grammarCount: number;
};

export type SkillKey = "vocab" | "listening" | "grammar" | "reading";

export type PathUnit = {
  unitId: number;
  code: string;
  level: number;
  title: string;
  kind: "gap" | "main";
  newWords: number; // số từ còn phải học trong Unit
  grammar: number;
};

export type PathJson = {
  version: 1;
  units: PathUnit[];
  skillWeights: Record<SkillKey, number>;
  /** source: "auto" = tự tính, "user" = người dùng tự đặt, "calibrated" = hiệu chỉnh hằng tuần (giai đoạn 8). Lộ trình cũ không có. */
  quota: { required: number | null; used: number; cap: number; warning: string | null; source?: QuotaSource };
  /** Tổng số từ mới của cả lộ trình (tới cấp cao nhất). */
  totalNewWords: number;
  /** Số từ mới tới hết cấp đích. Lộ trình cũ không có. */
  targetNewWords?: number;
  /** Ngày dự kiến xong tới cấp đích (YYYY-MM-DD theo giờ VN). */
  estFinishDate: string | null;
  /** Ngày dự kiến xong cả lộ trình. Lộ trình cũ không có. */
  allFinishDate?: string | null;
  /** Cấp cao nhất lộ trình bao phủ. Lộ trình cũ (dừng ở cấp đích) không có → được dựng lại (xem ensureFullPath). */
  fullTo?: number;
};

export type QuotaSource = "auto" | "user" | "calibrated";

export type PathInput = {
  overallLevel: number; // 0..5
  skillLevels: Record<SkillKey, number>;
  weakSkill: SkillKey | null;
  targetLevel: number; // 1..MAX_HSK_LEVEL
  targetDate: string | null; // YYYY-MM-DD
  dailyMinutes: DailyMinutes;
  dailyNewQuota?: number | null; // người dùng tự đặt, hoặc hệ thống hiệu chỉnh (quotaSource)
  quotaSource?: QuotaSource; // nguồn của dailyNewQuota; mặc định "user"
  units: UnitInfo[];
  knownWordIds: Set<number>;
  /** Unit đã qua kiểm tra vượt (nhảy cóc, giai đoạn 10): không đưa vào lộ trình nữa. */
  skipUnitIds?: Set<number>;
  today: string; // YYYY-MM-DD giờ VN
};

export function effectiveTarget(target: number, overall: number): number {
  return Math.max(target, Math.min(MAX_HSK_LEVEL, overall + 1));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Nguồn số từ mới / ngày của một lộ trình. Lộ trình dựng trước giai đoạn 8 không lưu nguồn thì suy ra. */
export function quotaSourceOf(p: Pick<PathJson, "quota">): QuotaSource {
  const q = p.quota;
  if (q.source) return q.source;
  const auto = q.required === null ? null : Math.min(q.cap, Math.max(MIN_QUOTA, q.required));
  if (auto !== null) return q.used === auto ? "auto" : "user";
  const def = Object.values(QUOTA_BY_MINUTES).find((v) => v.cap === q.cap)?.def;
  return q.used === def ? "auto" : "user";
}

export function buildPath(input: PathInput): { path: PathJson; startLevel: number; targetLevel: number; dailyNewQuota: number } {
  const target = effectiveTarget(input.targetLevel, input.overallLevel);
  const sorted = [...input.units]
    .filter((u) => !input.skipUnitIds?.has(u.id))
    .sort((a, b) => a.level - b.level || a.orderNo - b.orderNo);

  const units: PathUnit[] = [];
  const toPath = (u: UnitInfo, kind: PathUnit["kind"], unknown: number): PathUnit => ({
    unitId: u.id,
    code: u.code,
    level: u.level,
    title: u.title,
    kind,
    newWords: unknown,
    grammar: u.grammarCount,
  });

  // 1. Lấp lỗ hổng ở các cấp đã đạt.
  for (const u of sorted) {
    if (u.level > input.overallLevel) continue;
    const unknown = u.wordIds.filter((id) => !input.knownWordIds.has(id)).length;
    const ratio = u.wordIds.length ? unknown / u.wordIds.length : 0;
    if (ratio >= GAP_UNKNOWN_RATIO) units.push(toPath(u, "gap", unknown));
  }
  // 2. Các cấp từ trình độ + 1 đến cấp cao nhất của web (cấp đích chỉ để tham khảo).
  for (const u of sorted) {
    if (u.level <= input.overallLevel) continue;
    const unknown = u.wordIds.filter((id) => !input.knownWordIds.has(id)).length;
    const known = u.wordIds.length - unknown;
    if (u.wordIds.length > 0 && known / u.wordIds.length >= SKIP_KNOWN_RATIO) continue;
    units.push(toPath(u, "main", unknown));
  }

  const totalNewWords = units.reduce((s, u) => s + u.newWords, 0);
  // Tốc độ cần để kịp ngày thi, ngày dự kiến đạt: tính tới hết cấp đích.
  const targetNewWords = units.filter((u) => u.level <= target).reduce((s, u) => s + u.newWords, 0);
  const { def, cap } = QUOTA_BY_MINUTES[input.dailyMinutes];

  let required: number | null = null;
  let warning: string | null = null;
  let used: number;
  let source: QuotaSource = "auto";
  if (input.dailyNewQuota) {
    source = input.quotaSource ?? "user";
    used = Math.max(1, Math.round(input.dailyNewQuota));
  } else if (input.targetDate) {
    const days = daysBetween(input.today, input.targetDate);
    required = days > 0 ? Math.ceil(targetNewWords / days) : targetNewWords;
    used = Math.min(cap, Math.max(MIN_QUOTA, required));
  } else {
    used = def;
  }
  if (input.targetDate && required === null) {
    const days = daysBetween(input.today, input.targetDate);
    required = days > 0 ? Math.ceil(targetNewWords / days) : targetNewWords;
  }
  if (input.targetDate && required !== null && required > used) {
    const reachable = addDays(input.today, Math.ceil(targetNewWords / used));
    warning =
      `Để kịp ngày thi cần khoảng ${required} từ mới/ngày, vượt mức ${used} từ/ngày. ` +
      `Với tốc độ hiện tại bạn xong vào khoảng ${reachable}. Hãy lùi ngày thi hoặc tăng thời gian học mỗi ngày.`;
  }

  const finish = (n: number) => (n > 0 ? addDays(input.today, Math.ceil(n / used)) : input.today);
  const estFinishDate = finish(targetNewWords);
  const allFinishDate = finish(totalNewWords);

  // Trọng số kỹ năng: gốc 1; +0.5 cho kỹ năng tự nhận yếu; +0.5 cho mỗi cấp thấp hơn trình độ tổng; tối đa 2.
  const skillWeights = {} as Record<SkillKey, number>;
  for (const s of ["vocab", "listening", "grammar", "reading"] as SkillKey[]) {
    let w = 1;
    if (input.weakSkill === s) w += 0.5;
    w += 0.5 * Math.max(0, input.overallLevel - input.skillLevels[s]);
    skillWeights[s] = Math.min(2, w);
  }

  return {
    path: {
      version: 1,
      units,
      skillWeights,
      quota: { required, used, cap, warning, source },
      totalNewWords,
      targetNewWords,
      estFinishDate,
      allFinishDate,
      fullTo: MAX_HSK_LEVEL,
    },
    startLevel: units[0]?.level ?? target,
    targetLevel: target,
    dailyNewQuota: used,
  };
}
