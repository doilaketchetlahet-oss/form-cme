/**
 * Hall size and decorative objects of a booth map (booth_draw_sessions.layout).
 * Pure code shared by the API (cleaning input), the 2D maps and the 3D view.
 *
 * Positions follow booth_zones: x, y, width, height are % of the map, for the
 * box BEFORE rotation; rotation is in degrees, clockwise, around the centre.
 */

export type BoothLayoutItemType = "stage" | "led" | "column" | "door" | "table";

export type BoothBox = { x: number; y: number; width: number; height: number; rotation: number };

export type BoothLayoutItem = BoothBox & { id: string; type: BoothLayoutItemType; label: string };

export type BoothHall = { width: number; depth: number };

export type BoothLayout = { hall: BoothHall | null; items: BoothLayoutItem[] };

/** Default size in metres and the 2D colours of each object type. */
export const LAYOUT_ITEM_TYPES: Record<BoothLayoutItemType, { name: string; width: number; depth: number; background: string; border: string; color: string }> = {
  stage: { name: "Sân khấu", width: 8, depth: 4, background: "#475569", border: "#1e293b", color: "#ffffff" },
  led: { name: "Màn LED", width: 6, depth: 0.5, background: "#0f172a", border: "#38bdf8", color: "#ffffff" },
  column: { name: "Cột", width: 0.8, depth: 0.8, background: "#94a3b8", border: "#475569", color: "#0f172a" },
  door: { name: "Cửa ra vào", width: 2, depth: 0.5, background: "#bbf7d0", border: "#16a34a", color: "#14532d" },
  table: { name: "Bàn / quầy", width: 1.8, depth: 0.8, background: "#fde68a", border: "#b45309", color: "#451a03" },
};

export const EMPTY_LAYOUT: BoothLayout = { hall: null, items: [] };
export const MAX_LAYOUT_ITEMS = 300;
export const DEFAULT_MAP_ASPECT = 16 / 9;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function finite(value: unknown, min: number, max: number, fallback: number) {
  const number = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}

/** A hall is 5–500 m a side and at most 4 times longer than wide; anything else is null. */
export function cleanHall(value: unknown): BoothHall | null {
  if (!value || typeof value !== "object") return null;
  const { width, depth } = value as Record<string, unknown>;
  if (typeof width !== "number" || typeof depth !== "number") return null;
  if (!(width >= 5 && width <= 500 && depth >= 5 && depth <= 500)) return null;
  const ratio = width / depth;
  return ratio >= 0.25 && ratio <= 4 ? { width, depth } : null;
}

/** Turn stored or submitted JSON into a valid layout; unknown or broken items are dropped. */
export function cleanLayout(value: unknown): BoothLayout {
  if (!value || typeof value !== "object") return { hall: null, items: [] };
  const raw = value as Record<string, unknown>;
  const seen = new Set<string>();
  const items: BoothLayoutItem[] = [];
  for (const entry of Array.isArray(raw.items) ? raw.items : []) {
    if (items.length >= MAX_LAYOUT_ITEMS) break;
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id.slice(0, 64) : "";
    if (!id || seen.has(id) || typeof item.type !== "string" || !Object.hasOwn(LAYOUT_ITEM_TYPES, item.type)) continue;
    seen.add(id);
    const width = finite(item.width, 0.1, 100, 5);
    const height = finite(item.height, 0.1, 100, 5);
    items.push({
      id,
      type: item.type as BoothLayoutItemType,
      label: typeof item.label === "string" ? item.label.trim().slice(0, 60) : "",
      // The centre always stays on the map; a turned object may have x < 0.
      x: finite(item.x, -width / 2, 100 - width / 2, 5),
      y: finite(item.y, -height / 2, 100 - height / 2, 5),
      width,
      height,
      rotation: finite(item.rotation, -180, 180, 0),
    });
  }
  return { hall: cleanHall(raw.hall), items };
}

/** width / height of the map box on screen. */
export function mapAspect(layout: BoothLayout | null | undefined): number {
  return layout?.hall ? layout.hall.width / layout.hall.depth : DEFAULT_MAP_ASPECT;
}

/** Hall size in metres: the entered one, or estimated so the median booth is `boothSize` m wide. */
export function resolveHall(layout: BoothLayout | null | undefined, booths: BoothBox[], boothSize = 3): BoothHall {
  if (layout?.hall) return layout.hall;
  const units = booths
    .map((b) => Math.min(b.width / 100, b.height / 100 / DEFAULT_MAP_ASPECT))
    .filter((value) => value > 0)
    .sort((a, b) => a - b);
  const median = units.length ? units[Math.floor(units.length / 2)] : 0.06;
  const width = clamp(boothSize / median, 12, 800);
  return { width, depth: width / DEFAULT_MAP_ASPECT };
}

/** Size of the box around a turned object, in % of the map. */
export function turnedSize(box: BoothBox, aspect: number): { width: number; height: number } {
  const angle = (box.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return { width: box.width * cos + (box.height * sin) / aspect, height: box.width * aspect * sin + box.height * cos };
}

export type BoxLimits = { minX: number; maxX: number; minY: number; maxY: number };

/** Allowed x/y. Booths keep the database rule (0 … 100 − size); objects may touch the wall when turned. */
export function boxLimits(box: BoothBox, aspect: number, isBooth: boolean): BoxLimits {
  if (isBooth) return { minX: 0, maxX: Math.max(0, 100 - box.width), minY: 0, maxY: Math.max(0, 100 - box.height) };
  const size = turnedSize(box, aspect);
  const range = (own: number, turned: number): [number, number] => {
    const min = (turned - own) / 2;
    const max = 100 - (turned + own) / 2;
    return max >= min ? [min, max] : [50 - own / 2, 50 - own / 2];
  };
  const [minX, maxX] = range(box.width, size.width);
  const [minY, maxY] = range(box.height, size.height);
  return { minX, maxX, minY, maxY };
}

export function keepInside<T extends BoothBox>(box: T, aspect: number, isBooth: boolean): T {
  const limits = boxLimits(box, aspect, isBooth);
  return { ...box, x: clamp(box.x, limits.minX, limits.maxX), y: clamp(box.y, limits.minY, limits.maxY) };
}

/** Next free codes after "A01": A02, A03… keeping the zero padding. Existing codes are skipped. */
export function nextBoothCodes(code: string, count: number, existing: Iterable<string>): string[] {
  const used = new Set([...existing].map((item) => item.toUpperCase()));
  const match = /^(.*?)(\d+)$/.exec(code.toUpperCase());
  const prefix = match ? match[1] : `${code.toUpperCase()}-`;
  const pad = match ? match[2].length : 1;
  let number = match ? Number(match[2]) : 1;
  const out: string[] = [];
  while (out.length < count) {
    number += 1;
    const next = `${prefix}${String(number).padStart(pad, "0")}`;
    if (!used.has(next)) out.push(next);
  }
  return out;
}

/** Positions of `count` copies in a row (right) or column (down); copies that would leave the map are left out. */
export function repeatBox(box: BoothBox, count: number, direction: "right" | "down", gap: number, aspect: number, isBooth: boolean): BoothBox[] {
  const size = turnedSize(box, aspect);
  const limits = boxLimits(box, aspect, isBooth);
  const out: BoothBox[] = [];
  for (let i = 1; i <= count; i += 1) {
    const x = box.x + (direction === "right" ? (size.width + gap) * i : 0);
    const y = box.y + (direction === "down" ? (size.height + gap) * i : 0);
    if (x > limits.maxX + 0.01 || y > limits.maxY + 0.01) break;
    out.push({ ...box, x: Math.min(x, limits.maxX), y: Math.min(y, limits.maxY) });
  }
  return out;
}

export type AlignMode = "left" | "centerX" | "right" | "top" | "centerY" | "bottom" | "spreadX" | "spreadY";

/** Align or evenly spread objects, using the boxes around them as seen on the map. */
export function alignBoxes<T extends BoothBox>(boxes: T[], mode: AlignMode, aspect: number): T[] {
  if (boxes.length < 2) return boxes;
  const horizontal = mode === "left" || mode === "centerX" || mode === "right" || mode === "spreadX";
  const parts = boxes.map((box) => {
    const size = turnedSize(box, aspect);
    return horizontal
      ? { centre: box.x + box.width / 2, half: size.width / 2 }
      : { centre: box.y + box.height / 2, half: size.height / 2 };
  });
  const low = Math.min(...parts.map((p) => p.centre - p.half));
  const high = Math.max(...parts.map((p) => p.centre + p.half));
  const centres = parts.map((p) => {
    if (mode === "left" || mode === "top") return low + p.half;
    if (mode === "right" || mode === "bottom") return high - p.half;
    return (low + high) / 2;
  });
  if (mode === "spreadX" || mode === "spreadY") {
    const order = parts.map((_, i) => i).sort((a, b) => parts[a].centre - parts[b].centre);
    const gap = (high - low - parts.reduce((sum, p) => sum + p.half * 2, 0)) / (boxes.length - 1);
    let at = low;
    for (const i of order) {
      centres[i] = at + parts[i].half;
      at += parts[i].half * 2 + gap;
    }
  }
  return boxes.map((box, i) => (horizontal ? { ...box, x: centres[i] - box.width / 2 } : { ...box, y: centres[i] - box.height / 2 }));
}
