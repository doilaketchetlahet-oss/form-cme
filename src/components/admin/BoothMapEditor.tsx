"use client";

/**
 * "Sơ đồ" tab of the booth draw: place booths and hall objects (stage, LED,
 * columns, doors, tables) on the 2D map. The 3D draw view is built from the
 * same data. Booths live in booth_zones; hall size and objects are one JSON
 * document (booth_draw_sessions.layout, see src/lib/booth-layout.ts).
 */

import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  CircleHelp,
  Copy,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { BoothMapObjects, mapObjectStyle, mapObjectText } from "@/components/booth/BoothMapObjects";
import { mutateBoothDraw, uploadBoothMap, type BoothApiOptions, type BoothDrawState, type BoothZone } from "@/lib/booth-draw";
import {
  LAYOUT_ITEM_TYPES,
  MAX_LAYOUT_ITEMS,
  alignBoxes,
  boxLimits,
  cleanHall,
  keepInside,
  mapAspect,
  nextBoothCodes,
  repeatBox,
  resolveHall,
  turnedSize,
  type AlignMode,
  type BoothBox,
  type BoothLayout,
  type BoothLayoutItem,
  type BoothLayoutItemType,
} from "@/lib/booth-layout";
import { useConfirm } from "@/lib/ui/confirm";
import { cn } from "@/lib/utils";

type Notice = { type: "success" | "error"; text: string } | null;
type Point = { x: number; y: number };
type Drag = { pointerId: number; mainId: string; startX: number; startY: number; origins: Map<string, Point>; dx: number; dy: number };
type Entry = { id: string; box: BoothBox; isBooth: boolean };

const smallButton = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50";
const smallField = "w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 outline-none focus:border-sky-400 disabled:bg-slate-50";

const ALIGN_BUTTONS: Array<{ mode: AlignMode; label: string; icon: typeof AlignStartVertical }> = [
  { mode: "left", label: "Căn mép trái", icon: AlignStartVertical },
  { mode: "centerX", label: "Căn giữa theo chiều ngang", icon: AlignCenterVertical },
  { mode: "right", label: "Căn mép phải", icon: AlignEndVertical },
  { mode: "spreadX", label: "Giãn đều theo chiều ngang", icon: AlignHorizontalSpaceAround },
  { mode: "top", label: "Căn mép trên", icon: AlignStartHorizontal },
  { mode: "centerY", label: "Căn giữa theo chiều dọc", icon: AlignCenterHorizontal },
  { mode: "bottom", label: "Căn mép dưới", icon: AlignEndHorizontal },
  { mode: "spreadY", label: "Giãn đều theo chiều dọc", icon: AlignVerticalSpaceAround },
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const metres = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");
const parseNumber = (text: string) => Number(text.trim().replace(",", "."));
const errorText = (error: unknown) => (error instanceof Error ? error.message : "Có lỗi xảy ra.");

/** crypto.randomUUID needs https; layout ids only have to be unique within one map. */
function newItemId() {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function BoothMapEditor({ current, canManage, busy, apiOptions, setNotice, onRefresh, onTrackSave }: {
  current: BoothDrawState;
  canManage: boolean;
  busy: boolean;
  apiOptions: BoothApiOptions;
  setNotice: (notice: Notice) => void;
  onRefresh: () => Promise<void>;
  onTrackSave: (operation: Promise<void>) => void;
}) {
  const confirm = useConfirm();
  const [selectedIds, setSelectedIds] = useState<string[]>(() => (current.booths[0] ? [current.booths[0].id] : []));
  const [multi, setMulti] = useState(false);
  const [localBooths, setLocalBooths] = useState(current.booths);
  const [layout, setLayoutState] = useState(current.layout);
  const [uploading, setUploading] = useState(false);
  const [adding, setAdding] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // The newest layout, for event handlers that run before the next render.
  const layoutRef = useRef(current.layout);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  const editable = canManage && current.session.status !== "finalized";
  const aspect = mapAspect(layout);
  const hall = layout.hall;
  const poolById = useMemo(() => new Map(current.pools.map((pool) => [pool.id, pool])), [current.pools]);
  const assignedByBooth = useMemo(() => new Map(current.assignments.map((item) => [item.booth_id, item])), [current.assignments]);
  const companyById = useMemo(() => new Map(current.companies.map((item) => [item.id, item])), [current.companies]);

  const entries: Entry[] = [
    ...localBooths.map((zone) => ({ id: zone.id, box: zone, isBooth: true })),
    ...layout.items.map((item) => ({ id: item.id, box: item, isBooth: false })),
  ];
  const selection = entries.filter((entry) => selectedIds.includes(entry.id));
  const selectedBooth = selection.length === 1 ? localBooths.find((zone) => zone.id === selection[0].id) : undefined;
  const selectedItem = selection.length === 1 ? layout.items.find((item) => item.id === selection[0].id) : undefined;

  // ---- saving -------------------------------------------------------------

  const enqueue = (work: () => Promise<void>, success: string, onError?: () => void) => {
    // Keep edit order: an older, slower request must not overwrite a newer one.
    const operation = saveQueue.current.then(async () => {
      try {
        await work();
        // The draw tab and result overlay read the workspace snapshot. Refreshing
        // clears the notice, so it is set afterwards.
        await onRefresh();
        setNotice({ type: "success", text: success });
      } catch (error) {
        onError?.();
        await onRefresh();
        setNotice({ type: "error", text: errorText(error) });
      }
    });
    saveQueue.current = operation;
    onTrackSave(operation);
    return operation;
  };

  const boxOf = ({ x, y, width, height, rotation }: BoothBox) => ({ x, y, width, height, rotation });

  const saveBooths = (zones: BoothZone[]) => {
    if (!zones.length) return;
    const restore = () => setLocalBooths(current.booths);
    if (zones.length === 1) {
      const zone = zones[0];
      void enqueue(async () => {
        await mutateBoothDraw({ action: "update_booth", sessionId: current.session.id, boothId: zone.id, ...boxOf(zone) }, apiOptions);
      }, `Đã lưu vị trí gian ${zone.booth_code}.`, restore);
      return;
    }
    void enqueue(async () => {
      await mutateBoothDraw({ action: "update_booths", sessionId: current.session.id, booths: zones.map((zone) => ({ id: zone.id, ...boxOf(zone) })) }, apiOptions);
    }, `Đã lưu vị trí ${zones.length} gian.`, restore);
  };

  const setLayout = (next: BoothLayout) => {
    layoutRef.current = next;
    setLayoutState(next);
  };

  // On failure the local layout stays, so the next save sends everything again.
  const saveLayout = (success = "Đã lưu bố cục.") => {
    const snapshot = layoutRef.current;
    return enqueue(async () => {
      await mutateBoothDraw({ action: "update_layout", sessionId: current.session.id, layout: snapshot }, apiOptions);
    }, success);
  };

  const patchBooth = (id: string, patch: Partial<BoothBox>) => {
    setLocalBooths((zones) => zones.map((zone) => (zone.id === id ? { ...zone, ...patch } : zone)));
  };

  const patchItem = (id: string, patch: Partial<BoothLayoutItem>) => {
    const now = layoutRef.current;
    setLayout({ ...now, items: now.items.map((item) => (item.id === id ? keepInside({ ...item, ...patch }, mapAspect(now), false) : item)) });
  };

  // ---- selecting and dragging ---------------------------------------------

  const toggle = (id: string) => setSelectedIds((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));

  const pointerDown = (event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0) return;
    // Commit a value still being typed for the previous selection first.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (multi || event.shiftKey || event.ctrlKey || event.metaKey) {
      toggle(id);
      return;
    }
    const ids = selectedIds.includes(id) ? selectedIds : [id];
    if (ids !== selectedIds) setSelectedIds(ids);
    if (!editable) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      mainId: id,
      startX: event.clientX,
      startY: event.clientY,
      origins: new Map(entries.filter((entry) => ids.includes(entry.id)).map((entry) => [entry.id, { x: entry.box.x, y: entry.box.y }])),
      dx: 0,
      dy: 0,
    };
  };

  /** Pull an edge or centre onto a nearby one of the objects that stay put. */
  const snap = (main: Entry, origin: Point, dx: number, dy: number, moving: Map<string, Point>, canvas: DOMRect) => {
    const size = turnedSize(main.box, aspect);
    const cx = origin.x + dx + main.box.width / 2;
    const cy = origin.y + dy + main.box.height / 2;
    let bestX = 0;
    let bestY = 0;
    let nearX = (6 / canvas.width) * 100;
    let nearY = (6 / canvas.height) * 100;
    for (const other of entries) {
      if (moving.has(other.id)) continue;
      const own = turnedSize(other.box, aspect);
      const ox = other.box.x + other.box.width / 2;
      const oy = other.box.y + other.box.height / 2;
      for (const mine of [cx - size.width / 2, cx, cx + size.width / 2]) {
        for (const line of [ox - own.width / 2, ox, ox + own.width / 2]) {
          if (Math.abs(line - mine) < nearX) {
            nearX = Math.abs(line - mine);
            bestX = line - mine;
          }
        }
      }
      for (const mine of [cy - size.height / 2, cy, cy + size.height / 2]) {
        for (const line of [oy - own.height / 2, oy, oy + own.height / 2]) {
          if (Math.abs(line - mine) < nearY) {
            nearY = Math.abs(line - mine);
            bestY = line - mine;
          }
        }
      }
    }
    return { dx: dx + bestX, dy: dy + bestY };
  };

  const pointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    const canvas = canvasRef.current?.getBoundingClientRect();
    if (!state || state.pointerId !== event.pointerId || !canvas) return;
    const movedX = event.clientX - state.startX;
    const movedY = event.clientY - state.startY;
    // A small jitter while clicking is not a move.
    if (state.dx === 0 && state.dy === 0 && Math.hypot(movedX, movedY) < 3) return;
    let dx = (movedX / canvas.width) * 100;
    let dy = (movedY / canvas.height) * 100;
    const main = entries.find((entry) => entry.id === state.mainId);
    const mainOrigin = state.origins.get(state.mainId);
    if (main && mainOrigin && !event.altKey) ({ dx, dy } = snap(main, mainOrigin, dx, dy, state.origins, canvas));
    // The whole group stops when its first member reaches a wall.
    for (const entry of entries) {
      const origin = state.origins.get(entry.id);
      if (!origin) continue;
      const limits = boxLimits(entry.box, aspect, entry.isBooth);
      dx = clamp(dx, limits.minX - origin.x, limits.maxX - origin.x);
      dy = clamp(dy, limits.minY - origin.y, limits.maxY - origin.y);
    }
    state.dx = dx;
    state.dy = dy;
    const move = <T extends BoothBox & { id: string }>(box: T): T => {
      const origin = state.origins.get(box.id);
      return origin ? { ...box, x: origin.x + dx, y: origin.y + dy } : box;
    };
    setLocalBooths((zones) => zones.map(move));
    setLayout({ ...layoutRef.current, items: layoutRef.current.items.map(move) });
  };

  const pointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (state.dx === 0 && state.dy === 0) {
      setSelectedIds([state.mainId]);
      return;
    }
    saveBooths(localBooths.flatMap((zone) => {
      const origin = state.origins.get(zone.id);
      return origin ? [{ ...zone, x: origin.x + state.dx, y: origin.y + state.dy }] : [];
    }));
    if (layoutRef.current.items.some((item) => state.origins.has(item.id))) void saveLayout();
  };

  const pointerProps = (id: string) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => pointerDown(event, id),
    onPointerMove: pointerMove,
    onPointerUp: pointerUp,
    onPointerCancel: pointerUp,
    // Keyboard activation only; the mouse is handled by the pointer events.
    onClick: (event: { detail: number }) => { if (event.detail === 0) setSelectedIds([id]); },
  });

  // ---- actions ------------------------------------------------------------

  const upload = async (file?: File) => {
    if (!file || !canManage) return;
    setUploading(true);
    setNotice(null);
    try {
      await uploadBoothMap(current.session.id, file, apiOptions);
      await onRefresh();
      setNotice({ type: "success", text: "Đã tải sơ đồ lên." });
    } catch (error) {
      setNotice({ type: "error", text: errorText(error) });
    } finally {
      setUploading(false);
    }
  };

  const addItem = (type: BoothLayoutItemType) => {
    const now = layoutRef.current;
    if (now.items.length >= MAX_LAYOUT_ITEMS) {
      setNotice({ type: "error", text: `Mỗi sơ đồ có tối đa ${MAX_LAYOUT_ITEMS} vật thể.` });
      return;
    }
    const size = resolveHall(now, localBooths);
    const width = clamp((LAYOUT_ITEM_TYPES[type].width / size.width) * 100, 0.1, 100);
    const height = clamp((LAYOUT_ITEM_TYPES[type].depth / size.depth) * 100, 0.1, 100);
    // Step new objects aside so several in a row do not hide each other.
    const shift = (now.items.length % 6) * 3;
    const item = keepInside({ id: newItemId(), type, label: "", x: 50 - width / 2 + shift, y: 50 - height / 2 + shift, width, height, rotation: 0 }, mapAspect(now), false);
    setLayout({ ...now, items: [...now.items, item] });
    setSelectedIds([item.id]);
    void saveLayout(`Đã thêm ${LAYOUT_ITEM_TYPES[type].name.toLowerCase()}. Kéo tới đúng vị trí trên sơ đồ.`);
  };

  const deleteItems = () => {
    const now = layoutRef.current;
    const items = now.items.filter((item) => !selectedIds.includes(item.id));
    if (items.length === now.items.length) return;
    setLayout({ ...now, items });
    setSelectedIds([]);
    void saveLayout("Đã xóa vật thể.");
  };

  const duplicate = async (count: number, direction: "right" | "down", gapInUnits: number) => {
    const gap = hall ? (gapInUnits / (direction === "right" ? hall.width : hall.depth)) * 100 : gapInUnits;
    if (selectedItem) {
      const now = layoutRef.current;
      const boxes = repeatBox(selectedItem, Math.min(count, MAX_LAYOUT_ITEMS - now.items.length), direction, gap, aspect, false);
      if (!boxes.length) {
        setNotice({ type: "error", text: "Không còn chỗ theo hướng này. Hãy đổi hướng hoặc giảm khoảng cách." });
        return;
      }
      const copies = boxes.map((box) => ({ ...selectedItem, ...boxOf(box), id: newItemId() }));
      setLayout({ ...now, items: [...now.items, ...copies] });
      void saveLayout(copies.length < count ? `Đã thêm ${copies.length}/${count} bản sao, phần còn lại không đủ chỗ.` : `Đã thêm ${copies.length} bản sao.`);
      return;
    }
    if (!selectedBooth) return;
    const boxes = repeatBox(selectedBooth, count, direction, gap, aspect, true);
    if (!boxes.length) {
      setNotice({ type: "error", text: "Không còn chỗ theo hướng này. Hãy đổi hướng hoặc giảm khoảng cách." });
      return;
    }
    const codes = nextBoothCodes(selectedBooth.booth_code, boxes.length, localBooths.map((zone) => zone.booth_code));
    const poolId = selectedBooth.pool_id;
    setAdding(true);
    await enqueue(async () => {
      const response = await mutateBoothDraw<{ booths: BoothZone[] }>({
        action: "add_placed_booths",
        sessionId: current.session.id,
        poolId,
        booths: boxes.map((box, i) => ({ code: codes[i], ...boxOf(box) })),
      }, apiOptions);
      setLocalBooths((zones) => [...zones, ...response.booths]);
    }, `Đã thêm ${boxes.length}${boxes.length < count ? `/${count}` : ""} gian: ${codes[0]}${codes.length > 1 ? ` … ${codes[codes.length - 1]}` : ""}.${boxes.length < count ? " Phần còn lại không đủ chỗ." : ""}`);
    setAdding(false);
  };

  const align = (mode: AlignMode) => {
    const moved = alignBoxes(selection.map((entry) => entry.box), mode, aspect);
    const byId = new Map(selection.map((entry, i) => [entry.id, keepInside(moved[i], aspect, entry.isBooth)]));
    const place = <T extends BoothBox & { id: string }>(box: T): T => {
      const next = byId.get(box.id);
      return next ? { ...box, x: next.x, y: next.y } : box;
    };
    const zones = localBooths.map(place);
    setLocalBooths(zones);
    saveBooths(zones.filter((zone) => byId.has(zone.id)));
    if (selection.some((entry) => !entry.isBooth)) {
      setLayout({ ...layoutRef.current, items: layoutRef.current.items.map(place) });
      void saveLayout();
    }
  };

  const applyStyleToPool = async (booth: BoothZone) => {
    const pool = poolById.get(booth.pool_id);
    const count = localBooths.filter((zone) => zone.pool_id === booth.pool_id).length;
    const accepted = await confirm({
      title: `Áp dụng cho ${count} gian pool ${pool?.name ?? "này"}?`,
      description: "Chiều rộng, chiều cao và góc xoay của ô đang chọn sẽ được áp dụng cho tất cả gian trong pool. Vị trí X/Y của từng gian vẫn được giữ riêng.",
      confirmText: "Áp dụng tất cả",
    });
    if (!accepted) return;
    const { width, height, rotation } = booth;
    void enqueue(async () => {
      await mutateBoothDraw({ action: "apply_booth_style_to_pool", sessionId: current.session.id, poolId: booth.pool_id, width, height, rotation }, apiOptions);
      setLocalBooths((zones) => zones.map((zone) => (zone.pool_id === booth.pool_id
        ? { ...zone, width, height, rotation, x: Math.min(zone.x, 100 - width), y: Math.min(zone.y, 100 - height) }
        : zone)));
    }, `Đã áp dụng kích thước cho ${count} gian thuộc pool ${pool?.name ?? "đã chọn"}.`);
  };

  // ---- view ---------------------------------------------------------------

  const boxFields = (box: BoothBox, isBooth: boolean, patch: (next: Partial<BoothBox>) => void, commit: () => void) => {
    const unitX = hall ? hall.width / 100 : 1;
    const unitY = hall ? hall.depth / 100 : 1;
    const suffix = hall ? "m" : "%";
    const limits = boxLimits(box, aspect, isBooth);
    const min = isBooth ? 0.3 : 0.1;
    // Values are measured from the left/top wall to the object as seen on the map.
    return (
      <>
        <ZoneField label={`Cách mép trái (${suffix})`} value={(box.x - limits.minX) * unitX} max={(limits.maxX - limits.minX) * unitX} disabled={!editable} onChange={(value) => patch({ x: value / unitX + limits.minX })} onCommit={commit} />
        <ZoneField label={`Cách mép trên (${suffix})`} value={(box.y - limits.minY) * unitY} max={(limits.maxY - limits.minY) * unitY} disabled={!editable} onChange={(value) => patch({ y: value / unitY + limits.minY })} onCommit={commit} />
        <ZoneField label={`Chiều rộng (${suffix})`} value={box.width * unitX} min={min * unitX} max={(isBooth ? 100 - box.x : 100) * unitX} disabled={!editable} onChange={(value) => patch({ width: value / unitX })} onCommit={commit} />
        <ZoneField label={`Chiều sâu (${suffix})`} value={box.height * unitY} min={min * unitY} max={(isBooth ? 100 - box.y : 100) * unitY} disabled={!editable} onChange={(value) => patch({ height: value / unitY })} onCommit={commit} />
        <ZoneField label="Góc xoay (độ)" value={box.rotation} min={-180} max={180} step={1} disabled={!editable} onChange={(value) => patch({ rotation: value })} onCommit={commit} />
      </>
    );
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <section className="glass min-w-0 rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h3 className="font-bold text-slate-900">Sơ đồ 2D tương tác</h3><p className="mt-1 text-xs text-slate-500">Kéo gian hàng và vật thể tới đúng vị trí. Giữ Shift để chọn nhiều, giữ Alt khi kéo để tắt hít mép. Màn 3D dựng theo sơ đồ này.</p></div>
          {editable && (
            <label className={cn(smallButton, "shrink-0 cursor-pointer")}>
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {current.mapUrl ? "Thay ảnh" : "Tải sơ đồ"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploading || busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
            </label>
          )}
        </div>

        <HallForm
          key={hall ? `${hall.width}x${hall.depth}` : "none"}
          hall={hall}
          disabled={!editable}
          onError={(text) => setNotice({ type: "error", text })}
          onSave={(next) => {
            const now = layoutRef.current;
            setLayout({ ...now, hall: next });
            void saveLayout(next ? `Đã đặt sảnh ${metres(next.width)} × ${metres(next.depth)} m.` : "Đã bỏ kích thước sảnh, sơ đồ dùng tỷ lệ 16:9.");
          }}
        />

        {editable && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {(Object.keys(LAYOUT_ITEM_TYPES) as BoothLayoutItemType[]).map((type) => (
              <button key={type} type="button" className={smallButton} onClick={() => addItem(type)}><Plus size={14} /> {LAYOUT_ITEM_TYPES[type].name}</button>
            ))}
            <button type="button" aria-pressed={multi} className={cn(smallButton, "sm:ml-auto", multi && "border-sky-500 bg-sky-100")} onClick={() => setMulti((value) => !value)}>Chọn nhiều: {multi ? "bật" : "tắt"}</button>
          </div>
        )}

        <div
          ref={canvasRef}
          onPointerDown={(event) => { if (event.target === event.currentTarget && !multi) setSelectedIds([]); }}
          className="relative mx-auto w-full touch-none overflow-hidden rounded-xl border border-slate-200 bg-white"
          style={{
            aspectRatio: aspect,
            maxWidth: `calc(85vh * ${aspect})`,
            ...(!current.mapUrl ? { backgroundImage: "linear-gradient(#e2e8f0 1px, transparent 1px), linear-gradient(90deg, #e2e8f0 1px, transparent 1px)", backgroundSize: "24px 24px" } : {}),
          }}
        >
          {current.mapUrl
            ? <MapImage src={current.mapUrl} />
            : entries.length === 0 && <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-slate-400"><div><ImagePlus className="mx-auto mb-2" size={32} /><p className="text-sm font-medium">Chưa tải ảnh sơ đồ</p><p className="mt-1 text-xs">Bạn vẫn có thể sắp ô trên lưới tạm</p></div></div>}
          {editable ? layout.items.map((item) => (
            <button
              key={item.id}
              type="button"
              {...pointerProps(item.id)}
              className={cn("absolute grid cursor-move select-none place-items-center text-[9px] font-bold leading-none sm:text-[11px]", selectedIds.includes(item.id) ? "z-20 ring-4 ring-sky-400/70" : "z-[5] hover:ring-2 hover:ring-sky-300")}
              style={mapObjectStyle(item)}
              title={item.label || LAYOUT_ITEM_TYPES[item.type].name}
            >
              {/* Thin objects (LED, door) keep a comfortable grab area. */}
              <span className="absolute -inset-1.5" />
              <span className="pointer-events-none whitespace-nowrap">{mapObjectText(item)}</span>
            </button>
          )) : <BoothMapObjects items={layout.items} />}
          {localBooths.map((zone) => {
            const color = poolById.get(zone.pool_id)?.color ?? "#0ea5e9";
            const assignment = assignedByBooth.get(zone.id);
            const company = assignment ? companyById.get(assignment.company_id) : undefined;
            return (
              <button
                key={zone.id}
                type="button"
                {...pointerProps(zone.id)}
                className={cn("absolute grid select-none place-items-center overflow-hidden border-2 text-[10px] font-black shadow-md transition-shadow sm:text-xs", selectedIds.includes(zone.id) ? "z-20 ring-4 ring-sky-400/70" : "z-10 hover:z-20 hover:ring-2 hover:ring-white", editable ? "cursor-move" : "cursor-default")}
                style={{ left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.width}%`, height: `${zone.height}%`, transform: `rotate(${zone.rotation}deg)`, borderColor: color, background: `${color}d9`, color: "white" }}
                title={company ? `${zone.booth_code} · ${company.name}` : `${zone.booth_code} · Còn trống`}
              >
                <span className="truncate px-1 drop-shadow">{zone.booth_code}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">{current.pools.map((pool) => <span key={pool.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: pool.color }} />{pool.name}</span>)}</div>
      </section>

      <section className="glass h-fit rounded-2xl p-5">
        <h3 className="font-bold text-slate-900">{selection.length > 1 ? `Đang chọn ${selection.length} vật` : selectedItem ? "Thuộc tính vật thể" : "Thuộc tính ô gian"}</h3>
        {selection.length === 0 && <p className="mt-4 text-sm leading-6 text-slate-500">Bấm vào một gian hoặc vật thể trên sơ đồ để chỉnh.</p>}

        {selection.length > 1 && (
          <div className="mt-4 space-y-4">
            <p className="text-xs leading-5 text-slate-500">Kéo một vật để di chuyển cả nhóm, hoặc căn hàng bằng các nút dưới đây.</p>
            <div className="grid grid-cols-4 gap-2">
              {ALIGN_BUTTONS.map(({ mode, label, icon: Icon }) => (
                <button key={mode} type="button" title={label} aria-label={label} disabled={!editable || (mode.startsWith("spread") && selection.length < 3)} onClick={() => align(mode)} className={cn(smallButton, "min-h-11 px-0")}><Icon size={18} /></button>
              ))}
            </div>
            {selection.some((entry) => !entry.isBooth) && <button type="button" disabled={!editable} onClick={deleteItems} className={cn(smallButton, "w-full text-red-600")}><Trash2 size={14} /> Xóa vật thể đang chọn (giữ gian hàng)</button>}
          </div>
        )}

        {selectedItem && (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-slate-100 bg-white p-3">
              <p className="text-lg font-black text-slate-900">{LAYOUT_ITEM_TYPES[selectedItem.type].name}</p>
              <label className="mt-2 block text-xs font-semibold text-slate-500">Tên hiển thị
                <input value={selectedItem.label} maxLength={60} disabled={!editable} placeholder={LAYOUT_ITEM_TYPES[selectedItem.type].name} onChange={(event) => patchItem(selectedItem.id, { label: event.target.value })} onBlur={() => { if (selectedItem.label !== (current.layout.items.find((item) => item.id === selectedItem.id)?.label ?? "")) void saveLayout(); }} className={cn(smallField, "mt-1 font-normal")} />
              </label>
              {selectedItem.type === "led" && <p className="mt-2 text-xs leading-5 text-slate-500">Cạnh xanh sáng là mặt hướng về khán giả. Xoay 180° để đổi chiều.</p>}
            </div>
            {boxFields(selectedItem, false, (next) => patchItem(selectedItem.id, next), () => void saveLayout())}
            {editable && <DuplicateForm key={selectedItem.id} metres={!!hall} busy={busy || adding} onSubmit={duplicate} />}
            {editable && <button type="button" onClick={deleteItems} className={cn(smallButton, "w-full text-red-600")}><Trash2 size={14} /> Xóa vật thể</button>}
          </div>
        )}

        {selectedBooth && (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-slate-100 bg-white p-3"><p className="text-xl font-black text-slate-900">{selectedBooth.booth_code}</p><p className="text-xs text-slate-500">Pool {poolById.get(selectedBooth.pool_id)?.name}</p>{assignedByBooth.has(selectedBooth.id) && <p className="mt-2 text-xs font-medium text-emerald-600">{companyById.get(assignedByBooth.get(selectedBooth.id)!.company_id)?.name}</p>}</div>
            {boxFields(selectedBooth, true, (next) => patchBooth(selectedBooth.id, next), () => saveBooths([selectedBooth]))}
            <button type="button" onClick={() => void applyStyleToPool(selectedBooth)} disabled={!editable || busy} className={cn(smallButton, "w-full")}><LayoutGrid size={16} /> Áp dụng kích thước cho cả pool</button>
            <button type="button" onClick={() => setSelectedIds(localBooths.filter((zone) => zone.pool_id === selectedBooth.pool_id).map((zone) => zone.id))} className={cn(smallButton, "w-full")}>Chọn tất cả gian cùng pool</button>
            {editable && <DuplicateForm key={selectedBooth.id} metres={!!hall} busy={busy || adding} onSubmit={duplicate} hint="Số gian tự tăng tiếp, cùng pool với gian này." />}
          </div>
        )}
        {!hall && <p className="mt-4 rounded-xl bg-sky-50 p-3 text-xs leading-5 text-sky-700"><CircleHelp size={14} className="mr-1 inline" /> Nhập kích thước sảnh để chỉnh mọi thứ theo mét và để 3D đúng tỷ lệ thật.</p>}
      </section>
    </div>
  );
}

function HallForm({ hall, disabled, onSave, onError }: { hall: BoothLayout["hall"]; disabled: boolean; onSave: (hall: BoothLayout["hall"]) => void; onError: (text: string) => void }) {
  const [width, setWidth] = useState(hall ? metres(hall.width) : "");
  const [depth, setDepth] = useState(hall ? metres(hall.depth) : "");
  const submit = () => {
    if (!width.trim() && !depth.trim()) {
      if (hall) onSave(null);
      return;
    }
    const next = cleanHall({ width: parseNumber(width), depth: parseNumber(depth) });
    if (!next) {
      onError("Nhập cả hai cạnh sảnh, từ 5 đến 500 m, cạnh dài không quá 4 lần cạnh ngắn.");
      return;
    }
    onSave(next);
  };
  const unchanged = hall ? width === metres(hall.width) && depth === metres(hall.depth) : !width.trim() && !depth.trim();
  return (
    <form className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <span>Kích thước sảnh</span>
      <input aria-label="Chiều ngang sảnh (m)" inputMode="decimal" placeholder="Ngang" value={width} disabled={disabled} onChange={(event) => setWidth(event.target.value)} className={cn(smallField, "!w-20 text-right")} />
      <span>×</span>
      <input aria-label="Chiều dọc sảnh (m)" inputMode="decimal" placeholder="Dọc" value={depth} disabled={disabled} onChange={(event) => setDepth(event.target.value)} className={cn(smallField, "!w-20 text-right")} />
      <span>m</span>
      <button type="submit" disabled={disabled || unchanged} className={smallButton}>Lưu</button>
      <span className="font-normal text-slate-500">Đo theo khung ảnh sơ đồ: ngang là cạnh trên, dọc là cạnh bên.</span>
    </form>
  );
}

function DuplicateForm({ metres: inMetres, busy, onSubmit, hint }: { metres: boolean; busy: boolean; onSubmit: (count: number, direction: "right" | "down", gap: number) => Promise<void>; hint?: string }) {
  const [count, setCount] = useState("1");
  const [gap, setGap] = useState("0");
  const [direction, setDirection] = useState<"right" | "down">("right");
  const amount = parseNumber(count);
  const space = parseNumber(gap || "0");
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= 100 && space >= 0 && space <= 100;
  return (
    <form className="rounded-xl border border-slate-200 bg-white p-3" onSubmit={(event) => { event.preventDefault(); if (valid && !busy) void onSubmit(amount, direction, space); }}>
      <p className="text-xs font-bold text-slate-700">Nhân bản thành hàng</p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] font-semibold text-slate-500">
        <label>Số bản<input inputMode="numeric" value={count} onChange={(event) => setCount(event.target.value)} className={cn(smallField, "mt-1")} /></label>
        <label>Hướng<select value={direction} onChange={(event) => setDirection(event.target.value === "down" ? "down" : "right")} className={cn(smallField, "mt-1")}><option value="right">Phải</option><option value="down">Xuống</option></select></label>
        <label>Cách nhau ({inMetres ? "m" : "%"})<input inputMode="decimal" value={gap} onChange={(event) => setGap(event.target.value)} className={cn(smallField, "mt-1")} /></label>
      </div>
      <button type="submit" disabled={!valid || busy} className={cn(smallButton, "mt-3 w-full")}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />} Nhân bản</button>
      {hint && <p className="mt-2 text-[11px] leading-4 text-slate-500">{hint}</p>}
    </form>
  );
}

function ZoneField({ label, value, min = 0, max, step = 0.1, disabled, onChange, onCommit }: { label: string; value: number; min?: number; max: number; step?: number; disabled: boolean; onChange: (value: number) => void; onCommit: () => void }) {
  const safeMax = Math.max(min, max);
  // While typing, show the raw text; reformatting on every keystroke turned
  // "12" into "1.0" and made multi-digit values impossible.
  const [draft, setDraft] = useState<string | null>(null);
  const update = (raw: string) => {
    setDraft(raw);
    if (raw.trim() === "") return;
    const number = parseNumber(raw);
    if (Number.isFinite(number)) onChange(clamp(number, min, safeMax));
  };
  const finish = () => {
    if (draft === null) return;
    setDraft(null);
    onCommit();
  };
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
      <div className="grid grid-cols-[1fr_82px] items-center gap-3">
        <input type="range" value={value} min={min} max={safeMax} step="any" disabled={disabled} onChange={(event) => onChange(clamp(Math.round(Number(event.target.value) / step) * step, min, safeMax))} onPointerUp={onCommit} onKeyUp={onCommit} className="w-full accent-sky-500" />
        <input inputMode="decimal" value={draft ?? metres(value)} disabled={disabled} onChange={(event) => update(event.target.value)} onBlur={finish} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); finish(); } }} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-semibold text-slate-700 outline-none focus:border-sky-400 disabled:bg-slate-50" />
      </div>
    </label>
  );
}

export function MapImage({ src }: { src: string }) {
  // Signed private-storage URLs should be loaded directly rather than cached by
  // the Next image optimizer after their token expires.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Sơ đồ gian hàng" className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />;
}
