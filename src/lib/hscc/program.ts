import type { HsccSession, HsccSessionGroup, HsccSpeaker } from "./types";

export const OVERVIEW_HALL_NAME = "Chương trình tổng thể";
export const TMH2027_EVENT_ID = "ef493d51-f816-41bf-bf7f-748c87286901";

export const DEFAULT_HALL_PRESETS = [
  OVERVIEW_HALL_NAME,
  "Tiền hội nghị",
  "Phiên toàn thể",
  "Hội trường 1",
  "Hội trường 2",
  "Hội trường 3",
  "Hội trường 4",
  "Phiên E-Poster",
] as const;

export function normalizeSearchText(value: string): string {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

export function getSpeakerAffiliation(
  speaker: Pick<HsccSpeaker, "title" | "hospital">,
): string {
  const parts = [speaker.title, speaker.hospital]
    .map((part) => (part ?? "").trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).join(" - ") || "Chưa cập nhật thông tin công tác";
}

export function formatVietnamDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate ?? "").trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : isoDate;
}

export function formatVietnamDateRange(
  startDate: string,
  endDate?: string | null,
): string {
  const start = (startDate ?? "").trim();
  const end = (endDate ?? "").trim();
  if (!start && !end) return "Đang cập nhật thời gian";
  if (!start) return formatVietnamDate(end);
  if (!end || start === end) return formatVietnamDate(start);

  const sm = /^(\d{4})-(\d{2})-(\d{2})/.exec(start);
  const em = /^(\d{4})-(\d{2})-(\d{2})/.exec(end);
  if (sm && em && sm[1] === em[1] && sm[2] === em[2]) {
    return `${sm[3]} - ${em[3]}/${em[2]}/${em[1]}`;
  }
  return `${formatVietnamDate(start)} - ${formatVietnamDate(end)}`;
}

export function formatVietnamDateHeading(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate ?? "").trim());
  if (!m) return isoDate;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!year || !month || !day) return isoDate;
  const weekday = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(Date.UTC(year, month - 1, day, 12, 0, 0)));
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * TMH 2027: ceremonial items (khai mạc, bế mạc, Gala, ký kết, phát biểu) are speeches, not scientific
 * talks, so the portal labels them "phát biểu" instead of "báo cáo". Only used when the event is TMH 2027.
 */
export function isTmh2027SpeechSession(session: Pick<HsccSession, "title">): boolean {
  return /\b(khai mac|be mac|gala|ky ket|phat bieu)\b/.test(normalizeSearchText(session.title));
}

export function parseFirstMinute(time: string): number {
  const match = (time ?? "").match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 24 * 60;
}

export function formatOverviewTitle(title: string): string {
  return (title ?? "")
    .replace(/E-POSTER/gi, "E\u2011POSTER")
    .replace(/\s+(?=\((?:(?:Le Grand )?Salon|Sảnh chính|Hội trường)\b)/gi, "\n");
}

export function programRank(tab: { label: string; hall: string }): number {
  const label = normalizeSearchText(`${tab.label} ${tab.hall}`);
  if (label.includes("tien hoi nghi")) return 0;
  if (label.includes("khai mac")) return 1;
  if (label.includes("toan the")) return 2;

  const code = label.match(/\b(\d+)\s*([a-z])\b/);
  if (code) {
    return 10 + Number(code[1]) * 10 + (code[2].charCodeAt(0) - 97);
  }

  const hall = label.match(/hoi truong\s*(\d+)/);
  if (hall) return 200 + Number(hall[1]);

  if (label.includes("poster")) return 500;
  return 999;
}

export function sortSessionsChronologically<T extends Pick<HsccSession, "id" | "sessionDate" | "time" | "sortOrder">>(
  sessions: T[],
): T[] {
  return [...sessions].sort(
    (a, b) =>
      a.sessionDate.localeCompare(b.sessionDate)
      || parseFirstMinute(a.time) - parseFirstMinute(b.time)
      || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      || a.id.localeCompare(b.id),
  );
}

export interface HsccOverviewSlot {
  time: string;
  sessions: HsccSession[];
}

export interface HsccOverviewDateTable {
  date: string;
  groups: HsccOverviewSlot[];
}

export function groupOverviewByDateAndSlot(
  sessions: HsccSession[],
): HsccOverviewDateTable[] {
  const byDate = new Map<string, HsccSession[]>();
  for (const session of sessions) {
    if (session.hallName !== OVERVIEW_HALL_NAME) continue;
    const list = byDate.get(session.sessionDate) ?? [];
    list.push(session);
    byDate.set(session.sessionDate, list);
  }

  return Array.from(byDate.entries())
    .map(([date, items]) => {
      const sorted = [...items].sort(
        (a, b) =>
          parseFirstMinute(a.time) - parseFirstMinute(b.time)
          || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
          || a.id.localeCompare(b.id),
      );
      const groups: HsccOverviewSlot[] = [];
      for (const session of sorted) {
        const time = session.time.trim().replace(/\s+/g, " ");
        const last = groups[groups.length - 1];
        if (last && last.time === time) {
          last.sessions.push(session);
        } else {
          groups.push({ time, sessions: [session] });
        }
      }
      return { date, groups };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface HsccProgramTab {
  id: string;
  groupId: string | null;
  label: string;
  date: string;
  hall: string;
  time: string;
  order: number;
  chairs: HsccSpeaker[];
  sessions: HsccSession[];
}

export function buildProgramTabs(
  sessions: HsccSession[],
  groups: HsccSessionGroup[],
  speakersById?: Map<string, HsccSpeaker>,
): HsccProgramTab[] {
  const detailSessions = sessions.filter((s) => s.hallName !== OVERVIEW_HALL_NAME);
  const knownGroups = new Set(groups.map((g) => g.id));
  const byGroup = new Map<string, HsccSession[]>();
  const standalone = new Map<string, HsccProgramTab>();

  const attachSpeaker = (session: HsccSession): HsccSession => {
    if (session.speaker !== undefined) return session;
    return {
      ...session,
      speaker: session.speakerId ? speakersById?.get(session.speakerId) ?? null : null,
    };
  };

  for (const rawSession of detailSessions) {
    const session = attachSpeaker(rawSession);
    if (session.groupId && knownGroups.has(session.groupId)) {
      const list = byGroup.get(session.groupId) ?? [];
      list.push(session);
      byGroup.set(session.groupId, list);
      continue;
    }

    const key = `${session.sessionDate}|${session.hallName}`;
    let tab = standalone.get(key);
    if (!tab) {
      tab = {
        id: `standalone:${key}`,
        groupId: null,
        label: session.hallName,
        date: session.sessionDate,
        hall: session.hallName,
        time: "",
        order: 1000 + standalone.size,
        chairs: [],
        sessions: [],
      };
      standalone.set(key, tab);
    }
    tab.sessions.push(session);
  }

  const groupTabs: HsccProgramTab[] = groups.map((group) => {
    const chairs =
      group.chairs && group.chairs.length > 0
        ? group.chairs
        : (group.chairIds ?? [])
            .map((cid) => speakersById?.get(cid))
            .filter((s): s is HsccSpeaker => Boolean(s));

    return {
      id: `group:${group.id}`,
      groupId: group.id,
      label: group.name,
      date: group.sessionDate,
      hall: group.hallName,
      time: group.time,
      order: group.sortOrder ?? 0,
      chairs,
      sessions: byGroup.get(group.id) ?? [],
    };
  });

  return [...groupTabs, ...standalone.values()]
    .map((tab) => {
      const isPoster = normalizeSearchText(tab.label).includes("poster");
      return {
        ...tab,
        sessions: [...tab.sessions].sort(
          (a, b) =>
            (isPoster ? (a.posterSession ?? 99) - (b.posterSession ?? 99) : 0)
            || parseFirstMinute(a.time) - parseFirstMinute(b.time)
            || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
            || a.id.localeCompare(b.id),
        ),
      };
    })
    .sort(
      (a, b) =>
        programRank(a) - programRank(b)
        || a.date.localeCompare(b.date)
        || a.order - b.order
        || parseFirstMinute(a.time) - parseFirstMinute(b.time)
        || a.label.localeCompare(b.label, "vi"),
    );
}

export interface HsccSpeakerRoleSummary {
  speaker: HsccSpeaker;
  isReporter: boolean;
  talkCount: number;
  chairedGroups: HsccSessionGroup[];
}

export function buildSpeakerRolesMap(
  speakers: HsccSpeaker[],
  sessions: HsccSession[],
  groups: HsccSessionGroup[],
): Map<string, HsccSpeakerRoleSummary> {
  const talkCountBySpeaker = new Map<string, number>();
  for (const session of sessions) {
    if (!session.speakerId) continue;
    talkCountBySpeaker.set(
      session.speakerId,
      (talkCountBySpeaker.get(session.speakerId) ?? 0) + 1,
    );
  }

  const chairedBySpeaker = new Map<string, HsccSessionGroup[]>();
  for (const group of groups) {
    for (const chairId of group.chairIds ?? []) {
      const list = chairedBySpeaker.get(chairId) ?? [];
      list.push(group);
      chairedBySpeaker.set(chairId, list);
    }
  }

  const map = new Map<string, HsccSpeakerRoleSummary>();
  for (const speaker of speakers) {
    const talkCount = talkCountBySpeaker.get(speaker.id) ?? 0;
    const chairedGroups = chairedBySpeaker.get(speaker.id) ?? [];
    map.set(speaker.id, {
      speaker,
      isReporter: talkCount > 0,
      talkCount,
      chairedGroups,
    });
  }
  return map;
}
