/**
 * Core domain types, theme presets, and default YEP Tết preset stations
 * for the Event Mini-game Hub (/admin/tools/event-games).
 */

export type CampaignStatus = "draft" | "open" | "paused" | "closed";

export type StationStatus = "open" | "paused" | "closed";

export type IdentityMode = "whitelist" | "open" | "hybrid";

export type GameType = "quiz" | "lucky_envelope" | "memory_quiz";

export type ScoringMode = "fixed" | "speed";

export type ReconcileStatus = "pending" | "matched" | "unmatched" | "verified";

export type AttemptStatus = "observing" | "in_progress" | "completed";

export type MultiplierScope = "all_points" | "previous_games";

export type ThemePresetId =
  | "tet-red-gold"
  | "corporate-navy"
  | "gala-emerald"
  | "custom";

export interface CampaignTheme {
  presetId: ThemePresetId;
  brandName?: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  tagline?: string | null;
  eventLabel?: string | null;
}

export interface ThemePresetDefinition extends CampaignTheme {
  name: string;
  description: string;
}

export interface CampaignSettings {
  showLeaderboardToPlayers?: boolean;
  leaderboardTopN?: number;
  allowStationSkip?: boolean;
  showStationQrCodes?: boolean;
  /** Optional dedicated short-link domain for QR codes (e.g. "game.philao.com"). */
  customDomain?: string | null;
}

export interface QuizQuestion {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
  imageUrl?: string | null;
  explanation?: string | null;
  /** Optional per-question time override (seconds); defaults to station config timePerQuestionSec. */
  timeLimitSec?: number | null;
}

export type SafeQuizQuestion = Omit<QuizQuestion, "correctIndex">;

export interface QuizConfig {
  scoringMode: ScoringMode;
  timePerQuestionSec: number;
  pointsPerCorrect: number;
  speedBonusMax: number;
  rules?: string[];
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  showExplanation?: boolean;
  questions: QuizQuestion[];
}

export interface SafeQuizConfig extends Omit<QuizConfig, "questions"> {
  questions: SafeQuizQuestion[];
}

export interface LuckyReward {
  id: string;
  label: string;
  type: "points" | "multiplier";
  value: number;
  /** Applies only when type === "multiplier". Defaults to "all_points". */
  multiplierScope?: MultiplierScope;
  weight: number;
  maxStock: number | null;
  color?: string;
}

export interface LuckyEnvelopeConfig {
  countdownSec: number;
  allowShake?: boolean;
  allowTap?: boolean;
  interactionMode?: "shake_or_tap" | "tap_only" | "shake_only";
  envelopeStyle?: "tet-red" | "gold-luxury" | "corporate";
  greetingText?: string;
  instructionText?: string;
  rules?: string[];
  rewards: LuckyReward[];
}

export interface MemoryQuizConfig {
  imageUrl: string;
  imageCaption?: string | null;
  observeDurationSec: number;
  scoringMode: ScoringMode;
  timePerQuestionSec: number;
  pointsPerCorrect: number;
  speedBonusMax: number;
  rules?: string[];
  questions: QuizQuestion[];
}

export interface SafeMemoryQuizConfig extends Omit<MemoryQuizConfig, "questions"> {
  questions: SafeQuizQuestion[];
}

export type StationConfig = QuizConfig | LuckyEnvelopeConfig | MemoryQuizConfig;

export type SafeStationConfig =
  | SafeQuizConfig
  | LuckyEnvelopeConfig
  | SafeMemoryQuizConfig;

export interface EventGameCampaign {
  id: string;
  /** Short uppercase code for URLs/QR: /event-games/[code] ([A-Z0-9-]{3,24}) */
  code: string;
  title: string;
  subtitle: string;
  description: string;
  status: CampaignStatus;
  identity_mode: IdentityMode;
  identity_label: string;
  identity_placeholder: string;
  require_full_name: boolean;
  require_department: boolean;
  theme: CampaignTheme;
  settings: CampaignSettings;
  owner_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventGameStationBase {
  id: string;
  campaign_id: string;
  /** URL slug unique per campaign: e.g. "game-1", "game-2", "game-3" */
  slug: string;
  title: string;
  subtitle: string;
  sort_order: number;
  status: StationStatus;
  opens_at: string | null;
  closes_at: string | null;
  created_at: string;
  updated_at: string;
}

export type EventGameStation =
  | (EventGameStationBase & { game_type: "quiz"; config: QuizConfig })
  | (EventGameStationBase & {
      game_type: "lucky_envelope";
      config: LuckyEnvelopeConfig;
    })
  | (EventGameStationBase & {
      game_type: "memory_quiz";
      config: MemoryQuizConfig;
    });

export type SafeEventGameStation =
  | (EventGameStationBase & { game_type: "quiz"; config: SafeQuizConfig })
  | (EventGameStationBase & {
      game_type: "lucky_envelope";
      config: LuckyEnvelopeConfig;
    })
  | (EventGameStationBase & {
      game_type: "memory_quiz";
      config: SafeMemoryQuizConfig;
    });

export type EventGameStationDraft =
  | {
      slug: string;
      title: string;
      subtitle: string;
      game_type: "quiz";
      sort_order: number;
      status: StationStatus;
      opens_at?: string | null;
      closes_at?: string | null;
      config: QuizConfig;
    }
  | {
      slug: string;
      title: string;
      subtitle: string;
      game_type: "lucky_envelope";
      sort_order: number;
      status: StationStatus;
      opens_at?: string | null;
      closes_at?: string | null;
      config: LuckyEnvelopeConfig;
    }
  | {
      slug: string;
      title: string;
      subtitle: string;
      game_type: "memory_quiz";
      sort_order: number;
      status: StationStatus;
      opens_at?: string | null;
      closes_at?: string | null;
      config: MemoryQuizConfig;
    };

export interface EventGamePlayer {
  id: string;
  campaign_id: string;
  employee_code: string;
  raw_employee_code: string;
  full_name: string;
  department: string;
  email: string;
  phone: string;
  roster_imported: boolean;
  roster_matched: boolean;
  reconcile_status: ReconcileStatus;
  reconcile_note: string;
  base_points: number;
  multiplier: number;
  total_score: number;
  total_elapsed_ms: number;
  games_completed: number;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttemptAnswerRecord {
  questionIndex: number;
  questionId: string;
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  timedOut?: boolean;
  elapsedMs: number;
  points: number;
  answeredAt: string;
}

export interface EnvelopeRewardResult {
  rewardId: string;
  label: string;
  type: "points" | "multiplier";
  value: number;
  multiplierScope?: MultiplierScope | null;
  color?: string | null;
  drawnAt: string;
}

export interface EventGameAttempt {
  id: string;
  campaign_id: string;
  station_id: string;
  player_id: string;
  status: AttemptStatus;
  current_index: number;
  question_started_at: string | null;
  observe_started_at: string | null;
  observe_ends_at: string | null;
  answers: AttemptAnswerRecord[];
  correct_count: number;
  total_questions: number;
  raw_points: number;
  multiplier_value: number | null;
  reward_result: EnvelopeRewardResult | null;
  total_elapsed_ms: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaderboardStationScore {
  stationId: string;
  stationSlug: string;
  gameType: GameType;
  status: AttemptStatus;
  rawPoints: number;
  multiplierValue: number | null;
  rewardLabel?: string | null;
  correctCount?: number;
  totalQuestions?: number;
  elapsedMs: number;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  employeeCode: string;
  fullName: string;
  department: string;
  reconcileStatus: ReconcileStatus;
  rosterImported: boolean;
  basePoints: number;
  multiplier: number;
  totalScore: number;
  totalElapsedMs: number;
  gamesCompleted: number;
  totalStations: number;
  stationScores: Record<string, LeaderboardStationScore>;
  lastActiveAt: string | null;
}

export type EventGameBroadcastPayload =
  | {
      type: "leaderboard_updated";
      updatedAt?: string;
      stationSlug?: string;
      playerId?: string;
    }
  | {
      type: "leaderboard";
      code: string;
      updatedAt: string;
      top?: LeaderboardEntry[];
      totalPlayers?: number;
    }
  | {
      type: "campaign_state";
      code: string;
      status: CampaignStatus;
      updatedAt: string;
    }
  | {
      type: "station_state";
      code: string;
      stationId: string;
      stationSlug: string;
      status: StationStatus;
      updatedAt: string;
    }
  | {
      type: "player_scored";
      code: string;
      playerId: string;
      employeeCode: string;
      fullName: string;
      stationSlug: string;
      gameType: GameType;
      deltaPoints: number;
      multiplierValue?: number | null;
      rewardLabel?: string | null;
      totalScore: number;
      updatedAt: string;
    };

export const DEFAULT_MEMORY_IMAGE_URL = "/event-games/tet-memory-default.webp";

export const THEME_BACKGROUNDS: Record<
  Exclude<ThemePresetId, "custom">,
  { mobile: string; led: string }
> = {
  "tet-red-gold": {
    mobile: "/event-games/bg-tet-mobile.webp",
    led: "/event-games/bg-tet-led.webp",
  },
  "corporate-navy": {
    mobile: "/event-games/bg-navy-gala.webp",
    led: "/event-games/bg-navy-gala.webp",
  },
  "gala-emerald": {
    mobile: "/event-games/bg-emerald-gala.webp",
    led: "/event-games/bg-emerald-gala.webp",
  },
};

export const THEME_PRESETS: Record<ThemePresetId, ThemePresetDefinition> = {
  "tet-red-gold": {
    presetId: "tet-red-gold",
    name: "Tết Đỏ Vàng (YEP)",
    description: "Đỏ son lễ hội & vàng ánh kim cho Year End Party / Xuân sum vầy.",
    brandName: "YEAR END PARTY",
    primaryColor: "#B91C1C",
    secondaryColor: "#7F1D1D",
    accentColor: "#F59E0B",
    backgroundColor: "#450A0A",
    surfaceColor: "#FFFBEB",
    textColor: "#1F2937",
    mutedTextColor: "#78350F",
    logoUrl: null,
    bannerUrl: null,
    tagline: "Chúc Mừng Năm Mới — Vui Xuân Gắn Kết",
    eventLabel: "YEAR END PARTY",
  },
  "corporate-navy": {
    presetId: "corporate-navy",
    name: "Corporate Navy",
    description: "Xanh hải quân chuyên nghiệp kết hợp điểm nhấn cyan cho hội nghị doanh nghiệp.",
    brandName: "CORPORATE EVENT",
    primaryColor: "#0F3D7A",
    secondaryColor: "#0A2540",
    accentColor: "#06B6D4",
    backgroundColor: "#091A32",
    surfaceColor: "#F8FAFC",
    textColor: "#0F172A",
    mutedTextColor: "#475569",
    logoUrl: null,
    bannerUrl: null,
    tagline: "Connect · Compete · Celebrate",
    eventLabel: "CORPORATE EVENT",
  },
  "gala-emerald": {
    presetId: "gala-emerald",
    name: "Gala Emerald",
    description: "Xanh ngọc lục bảo sang trọng phối vàng champagne cho đêm Gala Dinner.",
    brandName: "GALA DINNER",
    primaryColor: "#047857",
    secondaryColor: "#064E3B",
    accentColor: "#EAB308",
    backgroundColor: "#022C22",
    surfaceColor: "#F0FDF4",
    textColor: "#064E3B",
    mutedTextColor: "#047857",
    logoUrl: null,
    bannerUrl: null,
    tagline: "Gala Night — Shine Together",
    eventLabel: "GALA DINNER",
  },
  custom: {
    presetId: "custom",
    name: "Tùy chỉnh thương hiệu",
    description: "Tự chọn bảng màu và nhận diện riêng cho sự kiện.",
    brandName: "EVENT MINI-GAME",
    primaryColor: "#B91C1C",
    secondaryColor: "#7F1D1D",
    accentColor: "#F59E0B",
    backgroundColor: "#1E1B4B",
    surfaceColor: "#FFFFFF",
    textColor: "#111827",
    mutedTextColor: "#6B7280",
    logoUrl: null,
    bannerUrl: null,
    tagline: "Mini-game Sự Kiện",
    eventLabel: "EVENT MINI-GAME",
  },
};

export const DEFAULT_CAMPAIGN_THEME: CampaignTheme = {
  presetId: THEME_PRESETS["tet-red-gold"].presetId,
  brandName: THEME_PRESETS["tet-red-gold"].brandName,
  primaryColor: THEME_PRESETS["tet-red-gold"].primaryColor,
  secondaryColor: THEME_PRESETS["tet-red-gold"].secondaryColor,
  accentColor: THEME_PRESETS["tet-red-gold"].accentColor,
  backgroundColor: THEME_PRESETS["tet-red-gold"].backgroundColor,
  surfaceColor: THEME_PRESETS["tet-red-gold"].surfaceColor,
  textColor: THEME_PRESETS["tet-red-gold"].textColor,
  mutedTextColor: THEME_PRESETS["tet-red-gold"].mutedTextColor,
  logoUrl: null,
  bannerUrl: null,
  tagline: THEME_PRESETS["tet-red-gold"].tagline,
  eventLabel: THEME_PRESETS["tet-red-gold"].eventLabel,
};

export const DEFAULT_CAMPAIGN_SETTINGS: CampaignSettings = {
  showLeaderboardToPlayers: true,
  leaderboardTopN: 20,
  allowStationSkip: true,
  showStationQrCodes: true,
};

/**
 * Returns the 3 complete, ready-to-play default YEP Tết stations:
 * 1. game-1: GAME 1 - TẾT QUIZ (15 authentic Vietnamese Tết questions)
 * 2. game-2: GAME 2 - SĂN LÌ XÌ ONLINE (weighted points & multipliers with stock caps)
 * 3. game-3: GAME 3 - THỬ TÀI GHI NHỚ (60s image observation + 5 exact countable questions)
 */
export function buildYepTetPresetStations(): EventGameStationDraft[] {
  return [
    {
      slug: "game-1",
      title: "GAME 1 - TẾT QUIZ",
      subtitle: "15 câu hỏi trắc nghiệm nhanh về văn hóa Tết Việt — 10 giây mỗi câu",
      game_type: "quiz",
      sort_order: 1,
      status: "open",
      opens_at: null,
      closes_at: null,
      config: {
        scoringMode: "fixed",
        timePerQuestionSec: 10,
        pointsPerCorrect: 100,
        speedBonusMax: 50,
        rules: [
          "Gồm 15 câu hỏi trắc nghiệm, mỗi câu có 10 giây suy nghĩ.",
          "Hệ thống tự động chuyển câu tiếp theo, không thể quay lại câu trước.",
          "Trả lời đúng ghi điểm ngay vào Bảng xếp hạng tổng.",
        ],
        shuffleQuestions: false,
        shuffleOptions: false,
        showExplanation: false,
        questions: [
          {
            id: "tet-q1",
            text: "Mâm ngũ quả truyền thống ngày Tết ở miền Nam thường gồm 5 loại quả tượng trưng cho câu chúc nào?",
            options: [
              "Cầu - Sung - Vừa - Đủ - Xài",
              "Phúc - Lộc - Thọ - Khang - Ninh",
              "An - Khang - Thịnh - Vượng - Phát",
              "Tài - Lộc - Phú - Quý - Thọ",
            ],
            correctIndex: 0,
            explanation:
              "Mãng cầu, Sung, Dừa (Vừa), Đu đủ, Xoài (Xài) mang ý nghĩa cầu sung túc vừa đủ xài.",
          },
          {
            id: "tet-q2",
            text: "Theo truyền thuyết Việt Nam, ai là người đã sáng tạo ra bánh chưng và bánh dày?",
            options: ["Sơn Tinh", "Lang Liêu", "Thánh Gióng", "An Dương Vương"],
            correctIndex: 1,
            explanation:
              "Hoàng tử Lang Liêu làm bánh chưng vuông tượng trưng cho Đất và bánh dày tròn tượng trưng cho Trời.",
          },
          {
            id: "tet-q3",
            text: "Lễ tiễn ông Công, ông Táo về trời diễn ra vào ngày nào theo Âm lịch?",
            options: [
              "20 tháng Chạp",
              "22 tháng Chạp",
              "23 tháng Chạp",
              "25 tháng Chạp",
            ],
            correctIndex: 2,
            explanation:
              "Ngày 23 tháng Chạp hằng năm là ngày cúng ông Công, ông Táo chầu trời.",
          },
          {
            id: "tet-q4",
            text: "Trong 12 con giáp Việt Nam, con giáp nào đứng ở vị trí thứ tư?",
            options: [
              "Con Rồng (Thìn)",
              "Con Hổ (Dần)",
              "Con Rắn (Tỵ)",
              "Con Mèo (Mão)",
            ],
            correctIndex: 3,
            explanation:
              "Thứ tự 12 con giáp Việt Nam bắt đầu bằng Tý, Sửu, Dần, Mão (Con Mèo).",
          },
          {
            id: "tet-q5",
            text: "Loài hoa đặc trưng biểu tượng cho Tết Nguyên Đán ở miền Bắc Việt Nam là hoa gì?",
            options: ["Hoa mai vàng", "Hoa đào", "Hoa sứ trắng", "Hoa phượng vĩ"],
            correctIndex: 1,
            explanation:
              "Hoa đào hồng thắm là biểu tượng Tết miền Bắc, trong khi hoa mai vàng gắn liền với Tết miền Nam.",
          },
          {
            id: "tet-q6",
            text: "Tục lệ mời người hợp tuổi đến thăm nhà đầu tiên sau giao thừa được gọi là gì?",
            options: ["Hái lộc", "Chúc thọ", "Xông đất", "Khai bút"],
            correctIndex: 2,
            explanation:
              "Xông đất (đạp đất) đầu năm gửi gắm mong ước may mắn và thuận lợi cho gia chủ cả năm.",
          },
          {
            id: "tet-q7",
            text: "Loại lá truyền thống dùng để gói bánh chưng tạo màu xanh tự nhiên và mùi thơm đặc trưng là lá gì?",
            options: ["Lá dong", "Lá sen", "Lá bàng", "Lá mít"],
            correctIndex: 0,
            explanation:
              "Lá dong giúp bánh chưng giữ màu xanh đẹp mắt và hương thơm đặc trưng khi luộc.",
          },
          {
            id: "tet-q8",
            text: "Câu tục ngữ quen thuộc về thứ tự chúc Tết ba ngày đầu năm là gì?",
            options: [
              "Mùng 1 Tết Thầy, mùng 2 Tết Cha, mùng 3 Tết Mẹ",
              "Mùng 1 Tết Mẹ, mùng 2 Tết Cha, mùng 3 Tết Bạn",
              "Mùng 1 Tết Ông, mùng 2 Tết Bà, mùng 3 Tết Bạn",
              "Mùng 1 Tết Cha, mùng 2 Tết Mẹ, mùng 3 Tết Thầy",
            ],
            correctIndex: 3,
            explanation:
              "Truyền thống uống nước nhớ nguồn: mùng 1 thăm bên nội, mùng 2 bên ngoại, mùng 3 tri ân thầy cô.",
          },
          {
            id: "tet-q9",
            text: "Món ăn kèm quen thuộc không thể thiếu cùng bánh tét trong mâm cơm Tết miền Nam là gì?",
            options: [
              "Canh chua cá lóc",
              "Củ kiệu tôm khô",
              "Cà pháo mắm tôm",
              "Rau muống xào tỏi",
            ],
            correctIndex: 1,
            explanation:
              "Bánh tét ăn cùng củ kiệu chua ngọt và tôm khô là hương vị kinh điển của Tết phương Nam.",
          },
          {
            id: "tet-q10",
            text: "Từ 'Lì xì' trong phong tục mừng tuổi đầu năm bắt nguồn từ cụm từ nào?",
            options: [
              "Lễ nghi (kính trọng)",
              "Lộc xuân (phước lành)",
              "Lợi thị (may mắn, phát tài)",
              "Liên hỷ (niềm vui nối tiếp)",
            ],
            correctIndex: 2,
            explanation:
              "Lì xì là âm đọc của 'lợi thị', mang ý nghĩa chúc tiền tài, may mắn và hanh thông.",
          },
          {
            id: "tet-q11",
            text: "Khoảnh khắc chuyển giao giữa năm cũ và năm mới vào lúc 00:00 mùng 1 Tết gọi là gì?",
            options: ["Tất niên", "Hóa vàng", "Tân niên", "Giao thừa"],
            correctIndex: 3,
            explanation:
              "Giao thừa (Trừ tịch) là thời khắc thiêng liêng khép lại năm cũ và chào đón năm mới.",
          },
          {
            id: "tet-q12",
            text: "Điền cụm từ còn thiếu vào câu đối Tết quen thuộc: 'Thịt mỡ, dưa hành, câu đối đỏ / Cây nêu, tràng pháo, ...'",
            options: [
              "Bánh chưng xanh",
              "Hoa mai vàng",
              "Rượu cần thơm",
              "Mứt gừng cay",
            ],
            correctIndex: 0,
            explanation:
              "Câu đối dân gian nổi tiếng: 'Thịt mỡ, dưa hành, câu đối đỏ / Cây nêu, tràng pháo, bánh chưng xanh'.",
          },
          {
            id: "tet-q13",
            text: "Theo quan niệm dân gian, vì sao nhiều gia đình kiêng quét nhà trong ngày mùng 1 Tết?",
            options: [
              "Sợ làm ồn hàng xóm",
              "Vì chổi mới chưa dùng được",
              "Sợ quét đi tài lộc và may mắn đầu năm",
              "Vì thời tiết đầu năm quá lạnh",
            ],
            correctIndex: 2,
            explanation:
              "Dân gian tin rằng quét nhà và hất rác ngày mùng 1 có thể làm hao hụt tài lộc đầu xuân.",
          },
          {
            id: "tet-q14",
            text: "Nhân truyền thống bên trong một chiếc bánh chưng miền Bắc gồm những nguyên liệu chính nào?",
            options: [
              "Đậu đen và lạc rang",
              "Đậu xanh và thịt ba chỉ",
              "Khoai môn và dừa nạo",
              "Chuối chín và mè đen",
            ],
            correctIndex: 1,
            explanation:
              "Bánh chưng truyền thống gồm gạo nếp, nhân đậu xanh đãi vỏ và thịt heo ba chỉ ướp tiêu.",
          },
          {
            id: "tet-q15",
            text: "Tục lệ viết những dòng chữ đầu tiên vào dịp đầu xuân để cầu mong học hành, công việc hanh thông gọi là gì?",
            options: [
              "Khai bút đầu xuân",
              "Xông đất đầu năm",
              "Cầu an đầu tháng",
              "Mừng thọ đầu năm",
            ],
            correctIndex: 0,
            explanation:
              "Khai bút đầu xuân thể hiện tinh thần hiếu học và gửi gắm mong ước thành công trong năm mới.",
          },
        ],
      },
    },
    {
      slug: "game-2",
      title: "GAME 2 - SĂN LÌ XÌ ONLINE",
      subtitle: "Lắc điện thoại hoặc chạm màn hình trong 10 giây để mở 1 phong bao lì xì duy nhất",
      game_type: "lucky_envelope",
      sort_order: 2,
      status: "open",
      opens_at: null,
      closes_at: null,
      config: {
        countdownSec: 10,
        allowShake: true,
        allowTap: true,
        interactionMode: "shake_or_tap",
        envelopeStyle: "tet-red",
        greetingText: "Chúc mừng năm mới! An khang thịnh vượng — Vạn sự như ý!",
        instructionText:
          "Lắc mạnh điện thoại hoặc chạm vào bao lì xì để nhận điểm thưởng hoặc hệ số nhân điểm!",
        rules: [
          "Mỗi mã định danh chỉ có 01 lượt săn lì xì duy nhất.",
          "Lắc điện thoại hoặc chạm trực tiếp vào bao lì xì trong 10 giây.",
          "Phần thưởng có thể là Điểm cộng (+100 đến +1000) hoặc Hệ số nhân điểm (x1.5, x2).",
        ],
        rewards: [
          {
            id: "lixi-100",
            label: "+100 Point",
            type: "points",
            value: 100,
            weight: 30,
            maxStock: null,
            color: "#DC2626",
          },
          {
            id: "lixi-200",
            label: "+200 Point",
            type: "points",
            value: 200,
            weight: 25,
            maxStock: null,
            color: "#EA580C",
          },
          {
            id: "lixi-300",
            label: "+300 Point",
            type: "points",
            value: 300,
            weight: 18,
            maxStock: null,
            color: "#D97706",
          },
          {
            id: "lixi-500",
            label: "+500 Point",
            type: "points",
            value: 500,
            weight: 12,
            maxStock: 15,
            color: "#CA8A04",
          },
          {
            id: "lixi-1000",
            label: "+1000 Point",
            type: "points",
            value: 1000,
            weight: 5,
            maxStock: 5,
            color: "#B45309",
          },
          {
            id: "lixi-x1-5",
            label: "x1.5 Hệ số",
            type: "multiplier",
            value: 1.5,
            multiplierScope: "all_points",
            weight: 7,
            maxStock: 10,
            color: "#7C3AED",
          },
          {
            id: "lixi-x2",
            label: "x2 Hệ số",
            type: "multiplier",
            value: 2,
            multiplierScope: "all_points",
            weight: 3,
            maxStock: 5,
            color: "#BE123C",
          },
        ],
      },
    },
    {
      slug: "game-3",
      title: "GAME 3 - THỬ TÀI GHI NHỚ",
      subtitle: "Quan sát bức tranh Tết trong 60 giây rồi trả lời 5 câu hỏi chi tiết",
      game_type: "memory_quiz",
      sort_order: 3,
      status: "open",
      opens_at: null,
      closes_at: null,
      config: {
        imageUrl: DEFAULT_MEMORY_IMAGE_URL,
        imageCaption:
          "Hãy ghi nhớ thật kỹ số lượng đèn lồng, bánh chưng, bao lì xì, chén trà và loài hoa trên bàn tiệc Tết!",
        observeDurationSec: 60,
        scoringMode: "fixed",
        timePerQuestionSec: 15,
        pointsPerCorrect: 100,
        speedBonusMax: 50,
        rules: [
          "Bạn có 60 giây để quan sát thật kỹ bức tranh bàn tiệc Tết.",
          "Hết thời gian quan sát, bức tranh sẽ tự động ẩn đi và không thể xem lại.",
          "Trả lời nhanh 5 câu hỏi trắc nghiệm (15 giây/câu) để ghi điểm.",
        ],
        questions: [
          {
            id: "mem-q1",
            text: "Có bao nhiêu chiếc đèn lồng đỏ đang treo phía trên bàn tiệc Tết?",
            options: ["2 chiếc", "3 chiếc", "4 chiếc", "5 chiếc"],
            correctIndex: 2,
            explanation: "Có đúng 4 chiếc đèn lồng đỏ treo đều phía trên bàn tiệc Tết.",
          },
          {
            id: "mem-q2",
            text: "Trên mâm bên trái bàn tiệc có bao nhiêu chiếc bánh chưng xanh?",
            options: ["3 chiếc", "4 chiếc", "5 chiếc", "6 chiếc"],
            correctIndex: 0,
            explanation: "Mâm bên trái bày 3 chiếc bánh chưng xanh vuông vức buộc lạt vàng.",
          },
          {
            id: "mem-q3",
            text: "Có bao nhiêu phong bao lì xì đỏ được bày ở phía trước mặt bàn?",
            options: ["4 phong bao", "5 phong bao", "6 phong bao", "7 phong bao"],
            correctIndex: 1,
            explanation: "Phía trước chính giữa bàn có đúng 5 phong bao lì xì đỏ viền vàng.",
          },
          {
            id: "mem-q4",
            text: "Bộ ấm trà trên khay bên phải bàn có bao nhiêu chiếc chén trà?",
            options: ["3 chiếc", "4 chiếc", "5 chiếc", "6 chiếc"],
            correctIndex: 3,
            explanation: "Khay trà sứ bên phải có 1 ấm trà và đúng 6 chiếc chén trà trắng viền xanh.",
          },
          {
            id: "mem-q5",
            text: "Loại hoa nào được cắm trong chiếc bình gốm xanh lam đặt ở giữa bàn?",
            options: [
              "Hoa đào hồng",
              "Hoa cúc trắng",
              "Hoa mai vàng",
              "Hoa sen hồng",
            ],
            correctIndex: 2,
            explanation:
              "Chiếc bình gốm xanh lam ở trung tâm cắm một cành hoa mai vàng nở rộ.",
          },
        ],
      },
    },
  ];
}
