import type {
  AttemptStatus,
  EnvelopeRewardResult,
  EventGameAttempt,
  EventGameStation,
  LeaderboardEntry,
  LuckyReward,
  MemoryQuizConfig,
  QuizConfig,
  SafeEventGameStation,
  ScoringMode,
} from "./types";

/**
 * Normalizes an Employee ID (mã định danh) consistently across Excel import,
 * player login, and admin reconciliation:
 * - Strips invisible / zero-width characters
 * - Trims leading/trailing whitespace
 * - Collapses internal whitespace runs to a single space
 * - Uppercases
 */
export function normalizeEmployeeCode(raw: string): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

export function isValidEmployeeCode(normalized: string): boolean {
  return normalized.length >= 1 && normalized.length <= 64;
}

/**
 * Normalizes a campaign code to uppercase `[A-Z0-9-]` (max 24 chars).
 */
export function normalizeCampaignCode(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

/**
 * Normalizes a station slug to lowercase `[a-z0-9-]` (max 60 chars).
 */
export function normalizeStationSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export interface ComputeQuestionPointsInput {
  scoringMode: ScoringMode;
  isCorrect: boolean;
  pointsPerCorrect: number;
  speedBonusMax: number;
  timeLimitMs: number;
  elapsedMs: number;
}

/**
 * Computes points earned for a single Quiz or Memory Quiz question.
 * - Incorrect answers always earn 0.
 * - `fixed` mode awards `pointsPerCorrect`.
 * - `speed` mode awards `pointsPerCorrect + round(speedBonusMax * remainingRatio)`.
 */
export function computeQuestionPoints(input: ComputeQuestionPointsInput): number {
  if (!input.isCorrect) return 0;

  const base = Number.isFinite(input.pointsPerCorrect)
    ? Math.max(0, Math.round(input.pointsPerCorrect))
    : 0;

  if (input.scoringMode !== "speed") {
    return base;
  }

  const maxBonus = Number.isFinite(input.speedBonusMax)
    ? Math.max(0, input.speedBonusMax)
    : 0;
  const limit = Number.isFinite(input.timeLimitMs) ? input.timeLimitMs : 0;

  if (maxBonus <= 0 || limit <= 0) {
    return base;
  }

  const elapsed = Number.isFinite(input.elapsedMs)
    ? Math.max(0, Math.min(limit, input.elapsedMs))
    : limit;
  const remainingRatio = Math.max(0, Math.min(1, (limit - elapsed) / limit));
  const speedBonus = Math.round(Number((maxBonus * remainingRatio).toFixed(6)));

  return base + speedBonus;
}

export interface RecomputeAttemptInput {
  station_id: string;
  status: AttemptStatus;
  raw_points: number;
  multiplier_value?: number | null;
  reward_result?: Pick<EnvelopeRewardResult, "multiplierScope"> | null;
  total_elapsed_ms?: number;
  /** Optional alias accepted by unit tests / callers */
  elapsed_ms?: number;
}

export interface RecomputeStationInput {
  id: string;
  sort_order: number;
}

export interface RecomputedScoreSummary {
  basePoints: number;
  multiplier: number;
  totalScore: number;
  totalElapsedMs: number;
  gamesCompleted: number;
}

/**
 * Pure TypeScript mirror of SQL `public.event_games_recompute_player_score`.
 *
 * Rules (must remain 100% identical to SQL):
 * 1. Considers attempts belonging to stations in the campaign (`observing`, `in_progress`, `completed`).
 * 2. `basePoints` = sum of `max(0, raw_points)`.
 * 3. `totalElapsedMs` = sum of `max(0, total_elapsed_ms)`.
 * 4. `gamesCompleted` = count of attempts with `status === 'completed'`.
 * 5. Multipliers (`multiplier_value > 0`):
 *    - `multiplier` = product of all valid multiplier values (rounded to 2 decimals, default 1).
 *    - Stations are processed in ascending `sort_order` groups:
 *      - Any `previous_games` multiplier at `sort_order = k` multiplies the running score
 *        accumulated strictly from stations with `sort_order < k`.
 *      - Then `raw_points` of stations at `sort_order = k` are added to the running score.
 *    - Finally, the product of all `all_points` multipliers multiplies the entire running score.
 *    - `totalScore` = `round(finalScore)` (half away from zero).
 */
export function recomputeScoreFromAttempts(
  attempts: ReadonlyArray<RecomputeAttemptInput | EventGameAttempt>,
  stations: ReadonlyArray<RecomputeStationInput | EventGameStation>,
): RecomputedScoreSummary {
  const sortOrderByStation = new Map<string, number>();
  for (const s of stations) {
    sortOrderByStation.set(s.id, Number.isFinite(s.sort_order) ? s.sort_order : 0);
  }

  let basePoints = 0;
  let totalElapsedMs = 0;
  let gamesCompleted = 0;
  let displayMultiplier = 1;
  let allPointsMultiplier = 1;

  const bucketByOrder = new Map<
    number,
    { rawPoints: number; prevMultiplier: number }
  >();

  for (const attempt of attempts) {
    if (attempt.status === "observing") continue;
    const sortOrder = sortOrderByStation.get(attempt.station_id);
    if (sortOrder === undefined) continue;

    const raw = Number.isFinite(attempt.raw_points)
      ? Math.max(0, Math.trunc(attempt.raw_points))
      : 0;
    const rawElapsed =
      "total_elapsed_ms" in attempt && typeof attempt.total_elapsed_ms === "number"
        ? attempt.total_elapsed_ms
        : "elapsed_ms" in attempt && typeof attempt.elapsed_ms === "number"
          ? attempt.elapsed_ms
          : 0;
    const elapsed = Number.isFinite(rawElapsed) ? Math.max(0, Math.trunc(rawElapsed)) : 0;

    basePoints += raw;
    totalElapsedMs += elapsed;
    if (attempt.status === "completed") {
      gamesCompleted += 1;
    }

    let bucket = bucketByOrder.get(sortOrder);
    if (!bucket) {
      bucket = { rawPoints: 0, prevMultiplier: 1 };
      bucketByOrder.set(sortOrder, bucket);
    }
    bucket.rawPoints += raw;

    const multVal =
      typeof attempt.multiplier_value === "number" &&
      Number.isFinite(attempt.multiplier_value) &&
      attempt.multiplier_value > 0
        ? attempt.multiplier_value
        : null;

    if (multVal !== null) {
      displayMultiplier *= multVal;
      const scope = attempt.reward_result?.multiplierScope ?? "all_points";
      if (scope === "previous_games") {
        bucket.prevMultiplier *= multVal;
      } else {
        allPointsMultiplier *= multVal;
      }
    }
  }

  const orderedLevels = Array.from(bucketByOrder.entries()).sort(
    ([orderA], [orderB]) => orderA - orderB,
  );

  let runningTotal = 0;
  for (const [, bucket] of orderedLevels) {
    if (bucket.prevMultiplier !== 1) {
      runningTotal = runningTotal * bucket.prevMultiplier;
    }
    runningTotal += bucket.rawPoints;
  }

  const finalNumeric = runningTotal * allPointsMultiplier;
  const totalScore = Math.max(0, Math.round(Number(finalNumeric.toFixed(6))));
  const roundedMultiplier = Number(displayMultiplier.toFixed(2));

  return {
    basePoints,
    multiplier: roundedMultiplier,
    totalScore,
    totalElapsedMs,
    gamesCompleted,
  };
}

/**
 * Strips `correctIndex` from all questions before sending station config to players.
 * Never mutates the input station object.
 */
export function sanitizeStationForPublic(
  station: EventGameStation,
): SafeEventGameStation {
  if (station.game_type === "quiz") {
    const cfg = station.config as QuizConfig;
    return {
      ...station,
      game_type: "quiz",
      config: {
        ...cfg,
        rules: cfg.rules ? [...cfg.rules] : undefined,
        questions: (cfg.questions ?? []).map((q) => {
          const { correctIndex: _omitted, ...safeQuestion } = q;
          void _omitted;
          return {
            ...safeQuestion,
            options: [...(q.options ?? [])],
          };
        }),
      },
    };
  }

  if (station.game_type === "memory_quiz") {
    const cfg = station.config as MemoryQuizConfig;
    return {
      ...station,
      game_type: "memory_quiz",
      config: {
        ...cfg,
        rules: cfg.rules ? [...cfg.rules] : undefined,
        questions: (cfg.questions ?? []).map((q) => {
          const { correctIndex: _omitted, ...safeQuestion } = q;
          void _omitted;
          return {
            ...safeQuestion,
            options: [...(q.options ?? [])],
          };
        }),
      },
    };
  }

  return {
    ...station,
    game_type: "lucky_envelope",
    config: {
      ...station.config,
      rules: station.config.rules ? [...station.config.rules] : undefined,
      rewards: (station.config.rewards ?? []).map((r) => ({ ...r })),
    },
  };
}

export function sanitizeStationsForPublic(
  stations: ReadonlyArray<EventGameStation>,
): SafeEventGameStation[] {
  return stations.map(sanitizeStationForPublic);
}

/**
 * Pure TypeScript mirror of weighted random reward selection with stock caps.
 * Useful for unit testing and admin probability previews.
 */
export function pickWeightedReward(
  rewards: ReadonlyArray<LuckyReward>,
  usedByRewardId: Readonly<Record<string, number>> = {},
  rng: () => number = Math.random,
): LuckyReward | null {
  const eligible = rewards.filter((r) => {
    if (!Number.isFinite(r.weight) || r.weight <= 0) return false;
    if (r.maxStock === null || r.maxStock === undefined) return true;
    const used = usedByRewardId[r.id] ?? 0;
    return used < r.maxStock;
  });

  if (eligible.length === 0) return null;

  const totalWeight = eligible.reduce((sum, r) => sum + r.weight, 0);
  if (totalWeight <= 0) return null;

  const clampedRoll = Math.max(0, Math.min(0.999999999999, rng()));
  const target = clampedRoll * totalWeight;

  let cumulative = 0;
  for (const reward of eligible) {
    cumulative += reward.weight;
    if (cumulative > target) {
      return reward;
    }
  }

  return eligible[eligible.length - 1];
}

/**
 * Comparator for unified leaderboard ranking:
 * 1. Higher `totalScore` first
 * 2. Lower `totalElapsedMs` first (faster tie-breaker)
 * 3. Higher `gamesCompleted` first
 * 4. Alphabetical `employeeCode`
 */
export function compareLeaderboardEntries(
  a: Pick<
    LeaderboardEntry,
    "totalScore" | "totalElapsedMs" | "gamesCompleted" | "employeeCode"
  >,
  b: Pick<
    LeaderboardEntry,
    "totalScore" | "totalElapsedMs" | "gamesCompleted" | "employeeCode"
  >,
): number {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  if (a.totalElapsedMs !== b.totalElapsedMs) {
    return a.totalElapsedMs - b.totalElapsedMs;
  }
  if (b.gamesCompleted !== a.gamesCompleted) {
    return b.gamesCompleted - a.gamesCompleted;
  }
  return a.employeeCode.localeCompare(b.employeeCode);
}
