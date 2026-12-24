"use client";

/**
 * 3D presentation view for the booth draw ("Bốc thăm gian hàng").
 *
 * Built from the data the 2D map already has: the uploaded floor plan becomes the
 * floor texture and every booth zone (x, y, width, height in % of the 16:9 map,
 * rotation in degrees) becomes a framed booth. Stage, LED, columns, doors and
 * tables come from the session's layout (src/lib/booth-layout.ts). The hall uses
 * the size entered on the map; without one it is estimated so that the median
 * booth is `boothSize` metres wide (default 3 m, adjustable in the view and
 * remembered per session on this computer).
 *
 * Loaded only through next/dynamic (ssr: false) so three.js stays out of every
 * other page. The draw screen drives it through a Booth3DController.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BoothAssignment, BoothCompany, BoothPool, BoothZone } from "@/lib/booth-draw";
import { LAYOUT_ITEM_TYPES, resolveHall, type BoothLayout, type BoothLayoutItem } from "@/lib/booth-layout";
import { cn } from "@/lib/utils";
import type { Booth3DController, Booth3DWinner } from "./booth3d-controller";

type StageData = {
  booths: BoothZone[];
  pools: BoothPool[];
  assignments: BoothAssignment[];
  companies: BoothCompany[];
  mapUrl: string | null;
  layout: BoothLayout;
  focusPoolId: string;
  boothSize: number;
};

export type Booth3DStageProps = Omit<StageData, "boothSize"> & {
  sessionId: string;
  controller: Booth3DController;
  onUnsupported: () => void;
  className?: string;
};

type Picked = { code: string; company: string | null; color: string };

const WALL_H = 2.5;
const DEFAULT_COLOR = "#0ea5e9";
const BACKGROUND = "#dfe6ee";
const sizeKey = (sessionId: string) => `booth3d-size:${sessionId}`;

function canUseWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function readBoothSize(sessionId: string): number {
  try {
    const value = Number(window.localStorage.getItem(sizeKey(sessionId)));
    return value >= 1 && value <= 30 ? value : 3;
  } catch {
    return 3;
  }
}

export default function Booth3DStage({ sessionId, controller, onUnsupported, className, booths, pools, assignments, companies, mapUrl, layout, focusPoolId }: Booth3DStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<BoothScene | null>(null);
  const unsupportedRef = useRef(onUnsupported);
  const [supported] = useState(canUseWebGL);
  const [boothSize, setBoothSize] = useState(() => readBoothSize(sessionId));
  const [sizeText, setSizeText] = useState(() => String(readBoothSize(sessionId)));
  const [autoRotate, setAutoRotate] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);

  useEffect(() => {
    unsupportedRef.current = onUnsupported;
  });

  useEffect(() => {
    if (!supported) {
      unsupportedRef.current();
      return;
    }
    const host = hostRef.current;
    if (!host) return;
    let stage: BoothScene;
    try {
      stage = new BoothScene(host, setPicked);
    } catch {
      unsupportedRef.current();
      return;
    }
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, [supported]);

  useEffect(() => {
    stageRef.current?.setData({ booths, pools, assignments, companies, mapUrl, layout, focusPoolId, boothSize });
  }, [booths, pools, assignments, companies, mapUrl, layout, focusPoolId, boothSize, supported]);

  useEffect(() => controller.register({
    spin: (ids) => stageRef.current?.spin(ids),
    land: (winners) => stageRef.current?.land(winners) ?? Promise.resolve(),
    stop: () => stageRef.current?.stop(),
    reset: () => {
      stageRef.current?.stop();
      stageRef.current?.showPool();
    },
  }), [controller]);

  const commitSize = (text: string) => {
    setSizeText(text);
    const value = Number(text.replace(",", "."));
    if (!(value >= 1 && value <= 30)) return;
    setBoothSize(value);
    try {
      window.localStorage.setItem(sizeKey(sessionId), String(value));
    } catch {
      // the size still applies for this visit
    }
  };

  if (!supported) {
    return (
      <div className={cn("grid place-items-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500", className)}>
        Máy này không chạy được 3D (WebGL), màn bốc thăm dùng vòng quay.
      </div>
    );
  }

  const chip = "inline-flex min-h-9 items-center rounded-xl border border-slate-200 bg-white/95 px-3 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-sky-300 hover:bg-sky-50";
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border border-slate-200", className)} style={{ background: BACKGROUND }}>
      <div ref={hostRef} className="absolute inset-0" />
      <div className="absolute left-3 top-3 flex flex-wrap gap-2">
        <button type="button" className={chip} onClick={() => stageRef.current?.showOverview()}>Toàn cảnh</button>
        <button type="button" className={chip} onClick={() => stageRef.current?.showPool()}>Khu đang quay</button>
        <button
          type="button"
          aria-pressed={autoRotate}
          className={cn(chip, autoRotate && "border-slate-800 bg-slate-800 text-on-brand hover:bg-slate-700")}
          onClick={() => {
            const next = !autoRotate;
            setAutoRotate(next);
            stageRef.current?.setAutoRotate(next);
          }}
        >
          Tự xoay
        </button>
      </div>
      {layout.hall ? (
        <p className="pointer-events-none absolute right-3 top-3 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm">Sảnh {layout.hall.width.toLocaleString("vi-VN")} × {layout.hall.depth.toLocaleString("vi-VN")} m</p>
      ) : (
        <label className="absolute right-3 top-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm" title="Kích thước của gian phổ biến nhất, dùng để quy đổi sơ đồ ra mét">
          Gian chuẩn
          <input
            type="number"
            inputMode="decimal"
            min={1}
            max={30}
            step={0.5}
            value={sizeText}
            onChange={(event) => commitSize(event.target.value)}
            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-sm text-slate-800 outline-none focus:border-sky-400"
          />
          m
        </label>
      )}
      {picked ? (
        <div className="absolute bottom-3 right-3 flex max-w-[70%] items-center gap-2 rounded-xl bg-white/95 px-3 py-2 text-sm shadow-md">
          <span className="rounded-lg px-2 py-0.5 text-xs font-black text-on-brand" style={{ background: picked.color }}>{picked.code}</span>
          <span className="truncate font-semibold text-slate-800">{picked.company ?? "Còn trống"}</span>
        </div>
      ) : null}
      <p className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] text-slate-600">Kéo để xoay · cuộn để phóng to · bấm vào gian để xem</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

type Placed = { id: string; code: string; poolId: string; cx: number; cz: number; w: number; d: number; rot: number; matrix: THREE.Matrix4 };
type Tween = { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number; done: () => void };
type Landing = { seq: number[]; times: number[]; k: number; winners: number[]; names: string[]; resolve: () => void };
type Spin = { order: number[]; step: number; nextAt: number; landing: Landing | null };
type Disposable = { dispose: () => void };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const shuffle = <T,>(list: T[]) => {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const pathOf = (url: string | null) => (url ? url.split("?")[0] : "");

class BoothScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 3000);
  private readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private readonly layout = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly font: string;
  private readonly ray = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private layoutDisposables: Disposable[] = [];
  private placed: Placed[] = [];
  private indexById = new Map<string, number>();
  private carpets: THREE.InstancedMesh | null = null;
  private counters: THREE.InstancedMesh | null = null;
  private fascia: Array<{ canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }> = [];
  private pickables: THREE.Object3D[] = [];
  private atlas: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; cols: number; cell: number } | null = null;
  private floorMat: THREE.MeshStandardMaterial | null = null;
  private itemSigns: Array<() => void> = [];
  private readonly beams: THREE.Mesh[] = [];
  private readonly beamMats: THREE.MeshBasicMaterial[] = [];
  private readonly confetti: THREE.InstancedMesh;
  private readonly confPos: THREE.Vector3[] = [];
  private readonly confVel: THREE.Vector3[] = [];
  private readonly confSpin: THREE.Vector3[] = [];
  private confLeft = 0;
  private W = 40;
  private D = 22.5;
  private signature = "";
  private data: StageData | null = null;
  private owner = new Map<string, string>();
  private poolColor = new Map<string, string>();
  private overrides = new Map<string, string>();
  private lit: number[] = [];
  private spinState: Spin | null = null;
  private tween: Tween | null = null;
  private autoRotate = false;
  private aspect = 1;
  private disposed = false;
  private downAt: [number, number] | null = null;
  private lastTime = performance.now();

  constructor(private readonly host: HTMLElement, private readonly onPick: (picked: Picked | null) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab";
    host.appendChild(this.renderer.domElement);
    this.font = getComputedStyle(host).fontFamily || "system-ui, sans-serif";

    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8792a5, 1.5));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);
    const fill = new THREE.DirectionalLight(0xfff3e4, 0.35);
    fill.position.set(-30, 25, -20);
    this.scene.add(fill);
    this.scene.add(this.layout);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = 1.45;
    this.controls.minDistance = 3;
    this.controls.autoRotateSpeed = 0.6;

    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true);
    for (let i = 0; i < 2; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: DEFAULT_COLOR, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.visible = false;
      this.beams.push(beam);
      this.beamMats.push(mat);
      this.scene.add(beam);
    }

    const CONF = 240;
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.14, 0.24), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONF);
    this.confetti.frustumCulled = false;
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < CONF; i += 1) {
      this.confetti.setColorAt(i, white);
      this.confPos.push(new THREE.Vector3());
      this.confVel.push(new THREE.Vector3());
      this.confSpin.push(new THREE.Vector3());
    }
    this.confetti.count = 0;
    this.scene.add(this.confetti);

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.camera.position.set(0, 30, 30);
    this.renderer.setAnimationLoop(this.frame);
    void document.fonts?.ready.then(() => {
      if (!this.disposed) this.redrawText();
    });
  }

  // ---- data ---------------------------------------------------------------

  setData(data: StageData) {
    if (this.disposed) return;
    const previous = this.data;
    if (previous && data.assignments !== previous.assignments) this.overrides.clear();
    this.data = data;
    const signature = [
      pathOf(data.mapUrl),
      data.layout.hall ? `${data.layout.hall.width}x${data.layout.hall.depth}` : data.boothSize,
      ...data.layout.items.map((i) => `${i.id}:${i.type}:${i.label}:${i.x}:${i.y}:${i.width}:${i.height}:${i.rotation}`),
      ...data.booths.filter((b) => b.active).map((b) => `${b.id}:${b.x}:${b.y}:${b.width}:${b.height}:${b.rotation}:${b.pool_id}:${b.booth_code}`),
    ].join("|");
    if (signature !== this.signature) {
      const first = !this.signature;
      this.signature = signature;
      this.rebuild(data.mapUrl);
      if (first) this.showOverview(true);
      else if (!this.spinState) this.showOverview();
    } else {
      this.paint();
    }
    if (previous && previous.focusPoolId !== data.focusPoolId && !this.spinState) this.showPool();
  }

  private rebuild(mapUrl: string | null) {
    this.clearLayout();
    const data = this.data;
    if (!data) return;
    const active = data.booths.filter((b) => b.active);
    const hall = resolveHall(data.layout, active, data.boothSize);
    this.W = hall.width;
    this.D = hall.depth;
    const up = new THREE.Vector3(0, 1, 0);
    this.placed = active.map((b) => {
      const cx = ((b.x + b.width / 2) / 100) * this.W - this.W / 2;
      const cz = ((b.y + b.height / 2) / 100) * this.D - this.D / 2;
      const rot = -((Number(b.rotation) || 0) * Math.PI) / 180;
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion().setFromAxisAngle(up, rot), new THREE.Vector3(1, 1, 1));
      return {
        id: b.id,
        code: b.booth_code,
        poolId: b.pool_id,
        cx,
        cz,
        w: Math.max(0.4, (b.width / 100) * this.W),
        d: Math.max(0.4, (b.height / 100) * this.D),
        rot,
        matrix,
      };
    });
    this.indexById = new Map(this.placed.map((p, i) => [p.id, i]));
    this.buildFloor(mapUrl);
    this.buildBooths();
    this.buildLabels();
    this.buildItems(data.layout.items);
    const span = Math.max(this.W, this.D);
    this.sun.position.set(span * 0.3, span * 0.75, span * 0.45);
    const cam = this.sun.shadow.camera;
    cam.left = -span * 0.7;
    cam.right = span * 0.7;
    cam.top = span * 0.7;
    cam.bottom = -span * 0.7;
    cam.near = 1;
    cam.far = span * 3;
    cam.updateProjectionMatrix();
    this.controls.maxDistance = span * 2.2;
    this.paint();
  }

  private track<T extends Disposable>(item: T): T {
    this.layoutDisposables.push(item);
    return item;
  }

  private clearLayout() {
    this.light([]);
    this.layout.clear();
    for (const item of this.layoutDisposables) item.dispose();
    this.layoutDisposables = [];
    this.carpets = null;
    this.counters = null;
    this.fascia = [];
    this.pickables = [];
    this.atlas = null;
    this.floorMat = null;
    this.itemSigns = [];
  }

  private buildFloor(mapUrl: string | null) {
    const geo = this.track(new THREE.PlaneGeometry(this.W, this.D));
    const mat = this.track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 1 }));
    this.floorMat = mat;
    const floor = new THREE.Mesh(geo, mat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.layout.add(floor);
    if (mapUrl) {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("anonymous");
      loader.load(mapUrl, (texture) => {
        if (this.disposed || this.floorMat !== mat) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        this.track(texture);
        mat.map = texture;
        mat.color.set(0xffffff);
        mat.needsUpdate = true;
      }, undefined, () => {
        // Keep the plain floor if the image cannot be read as a texture.
      });
    }
    const edgeGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
    const edgeMat = this.track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 }));
    const t = 0.25;
    const h = 0.35;
    const edges: Array<[number, number, number, number]> = [
      [0, -this.D / 2 - t / 2, this.W + 2 * t, t],
      [0, this.D / 2 + t / 2, this.W + 2 * t, t],
      [-this.W / 2 - t / 2, 0, t, this.D],
      [this.W / 2 + t / 2, 0, t, this.D],
    ];
    for (const [x, z, sx, sz] of edges) {
      const edge = new THREE.Mesh(edgeGeo, edgeMat);
      edge.position.set(x, h / 2, z);
      edge.scale.set(sx, h, sz);
      edge.receiveShadow = true;
      this.layout.add(edge);
    }
  }

  private buildBooths() {
    const n = this.placed.length;
    if (!n) return;
    const unit = this.track(new THREE.BoxGeometry(1, 1, 1));
    const carpets = new THREE.InstancedMesh(unit, this.track(new THREE.MeshStandardMaterial({ roughness: 0.9 })), n);
    carpets.receiveShadow = true;
    const frame = new THREE.InstancedMesh(unit, this.track(new THREE.MeshStandardMaterial({ color: 0xc3cad3, roughness: 0.35, metalness: 0.6 })), n * 6);
    frame.castShadow = n <= 160;
    const counters = new THREE.InstancedMesh(unit, this.track(new THREE.MeshStandardMaterial({ roughness: 0.5 })), n);
    counters.castShadow = n <= 160;
    const white = new THREE.Color(0xffffff);
    const local = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    let k = 0;
    this.placed.forEach((b, i) => {
      local.compose(pos.set(0, 0.03, 0), quat.identity(), scale.set(b.w * 0.98, 0.06, b.d * 0.98));
      carpets.setMatrixAt(i, out.multiplyMatrices(b.matrix, local));
      carpets.setColorAt(i, white);
      counters.setMatrixAt(i, zero);
      counters.setColorAt(i, white);
      const hx = b.w * 0.485;
      const hz = b.d * 0.485;
      const corners: Array<[number, number]> = [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]];
      for (const [px, pz] of corners) {
        local.compose(pos.set(px, WALL_H / 2, pz), quat.identity(), scale.set(0.07, WALL_H, 0.07));
        frame.setMatrixAt(k, out.multiplyMatrices(b.matrix, local));
        k += 1;
      }
      for (const px of [-hx, hx]) {
        local.compose(pos.set(px, WALL_H - 0.04, 0), quat.identity(), scale.set(0.06, 0.06, b.d * 0.97));
        frame.setMatrixAt(k, out.multiplyMatrices(b.matrix, local));
        k += 1;
      }
      // Header boards with the booth code and company, on the two long-axis faces.
      const boardW = b.w * 0.97;
      const canvas = document.createElement("canvas");
      canvas.height = 64;
      canvas.width = Math.round(clamp((64 * boardW) / 0.34, 160, 1024));
      const texture = this.track(new THREE.CanvasTexture(canvas));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const mat = this.track(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 }));
      const geo = this.track(new THREE.PlaneGeometry(boardW, 0.34));
      const group = new THREE.Group();
      group.position.set(b.cx, WALL_H - 0.19, b.cz);
      group.rotation.y = b.rot;
      const front = new THREE.Mesh(geo, mat);
      front.position.z = hz + 0.01;
      const back = new THREE.Mesh(geo, mat);
      back.position.z = -hz - 0.01;
      back.rotation.y = Math.PI;
      for (const board of [front, back]) {
        board.castShadow = n <= 160;
        board.userData.boothIndex = i;
        this.pickables.push(board);
      }
      group.add(front, back);
      this.layout.add(group);
      this.fascia.push({ canvas, texture });
    });
    this.layout.add(carpets, frame, counters);
    this.track(carpets);
    this.track(frame);
    this.track(counters);
    this.carpets = carpets;
    this.counters = counters;
  }

  private buildLabels() {
    const n = this.placed.length;
    if (!n) return;
    const cols = 16;
    const cell = n > 256 ? 64 : 128;
    const rows = Math.ceil(n / cols);
    const canvas = document.createElement("canvas");
    canvas.width = cols * cell;
    canvas.height = rows * cell;
    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.atlas = { canvas, texture, cols, cell };
    this.drawAtlas();
    const positions = new Float32Array(n * 12);
    const uvs = new Float32Array(n * 8);
    const index: number[] = [];
    const y = 0.075;
    this.placed.forEach((b, i) => {
      const half = Math.min(b.w, b.d) * 0.42;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const u0 = col / cols;
      const u1 = (col + 1) / cols;
      const vTop = 1 - row / rows;
      const vBottom = 1 - (row + 1) / rows;
      positions.set([b.cx - half, y, b.cz - half, b.cx + half, y, b.cz - half, b.cx - half, y, b.cz + half, b.cx + half, y, b.cz + half], i * 12);
      uvs.set([u0, vTop, u1, vTop, u0, vBottom, u1, vBottom], i * 8);
      const o = i * 4;
      index.push(o, o + 2, o + 3, o, o + 3, o + 1);
    });
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(index);
    const mat = this.track(new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const labels = new THREE.Mesh(geo, mat);
    labels.renderOrder = 1;
    this.layout.add(labels);
  }

  // ---- hall objects ---------------------------------------------------------

  /** A flat sign with text; redrawn once the page font has loaded. */
  private sign(text: string, width: number, height: number, background: string, color: string, glow: boolean) {
    const canvas = document.createElement("canvas");
    const ratio = width / height;
    canvas.width = Math.round(ratio >= 1 ? 1024 : clamp(1024 * ratio, 64, 1024));
    canvas.height = Math.round(clamp(canvas.width / ratio, 32, 1024));
    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = background;
      if (glow) {
        const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        gradient.addColorStop(0, "#0c4a6e");
        gradient.addColorStop(1, "#0ea5e9");
        ctx.fillStyle = gradient;
      }
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      this.fitText(ctx, text, canvas.width * 0.88, canvas.height * (glow ? 0.26 : 0.6), 800);
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);
      texture.needsUpdate = true;
    };
    draw();
    this.itemSigns.push(draw);
    const material = this.track(glow
      ? new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
      : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 }));
    return new THREE.Mesh(this.track(new THREE.PlaneGeometry(width, height)), material);
  }

  private buildItems(items: BoothLayoutItem[]) {
    if (!items.length) return;
    const unit = this.track(new THREE.BoxGeometry(1, 1, 1));
    const paint = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => this.track(new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }));
    const mats = {
      stage: paint(0x334155),
      dark: paint(0x111827, { roughness: 0.5 }),
      column: paint(0xe2e8f0),
      door: paint(0x64748b),
      glass: paint(0x86efac, { transparent: true, opacity: 0.4, depthWrite: false }),
      cloth: paint(0xf8fafc),
      top: paint(0xd6b98c),
    };
    const STAGE_H = 0.8;
    const spots = items.map((item) => ({
      item,
      cx: ((item.x + item.width / 2) / 100) * this.W - this.W / 2,
      cz: ((item.y + item.height / 2) / 100) * this.D - this.D / 2,
      w: Math.max(0.08, (item.width / 100) * this.W),
      d: Math.max(0.08, (item.height / 100) * this.D),
      rot: -(item.rotation * Math.PI) / 180,
    }));
    const stages = spots.filter((spot) => spot.item.type === "stage");
    for (const { item, cx, cz, w, d, rot } of spots) {
      const group = new THREE.Group();
      // An LED or table placed on the stage stands on top of it.
      const raised = item.type !== "stage" && item.type !== "column" && stages.some((stage) => {
        const dx = cx - stage.cx;
        const dz = cz - stage.cz;
        const lx = dx * Math.cos(stage.rot) - dz * Math.sin(stage.rot);
        const lz = dx * Math.sin(stage.rot) + dz * Math.cos(stage.rot);
        return Math.abs(lx) <= stage.w / 2 && Math.abs(lz) <= stage.d / 2;
      });
      group.position.set(cx, raised ? STAGE_H : 0, cz);
      group.rotation.y = rot;
      const box = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, shadow = true) => {
        const mesh = new THREE.Mesh(unit, mat);
        mesh.scale.set(sx, sy, sz);
        mesh.position.set(x, y, z);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        group.add(mesh);
      };
      const text = item.label || LAYOUT_ITEM_TYPES[item.type].name;
      if (item.type === "stage") {
        box(mats.stage, w, STAGE_H, d, 0, STAGE_H / 2, 0);
        const label = this.sign(text.toUpperCase(), w * 0.98, d * 0.96, "#475569", "#e2e8f0", false);
        label.rotation.x = -Math.PI / 2;
        label.position.y = STAGE_H + 0.012;
        label.receiveShadow = true;
        group.add(label);
      } else if (item.type === "led") {
        const h = clamp(w * 0.5, 1.5, 4);
        box(mats.dark, w, h + 0.2, d, 0, h / 2 + 0.1, 0);
        const screen = this.sign(text, w * 0.97, h, "#0c4a6e", "#ffffff", true);
        screen.position.set(0, h / 2 + 0.1, d / 2 + 0.015);
        group.add(screen);
      } else if (item.type === "column") {
        box(mats.column, w, 3.4, d, 0, 1.7, 0);
      } else if (item.type === "door") {
        const h = 2.3;
        const post = Math.min(0.14, w * 0.1);
        const thick = Math.min(d, 0.3);
        for (const side of [-1, 1]) box(mats.door, post, h, thick, side * (w / 2 - post / 2), h / 2, 0);
        box(mats.door, w, post, thick, 0, h - post / 2, 0);
        box(mats.glass, w - post * 2, h - post, thick * 0.2, 0, (h - post) / 2, 0, false);
        for (const side of [-1, 1]) {
          const label = this.sign(text, w, 0.42, "#15803d", "#ffffff", false);
          label.position.set(0, h + 0.23, side * 0.03);
          if (side < 0) label.rotation.y = Math.PI;
          group.add(label);
        }
      } else {
        box(mats.cloth, w * 0.94, 0.72, d * 0.9, 0, 0.36, 0);
        box(mats.top, w, 0.05, d, 0, 0.745, 0);
        if (item.label) {
          const label = this.sign(text, w * 0.9, Math.min(0.45, w * 0.3), "#ffffff", "#0f172a", false);
          label.position.set(0, 0.4, d * 0.45 + 0.012);
          group.add(label);
        }
      }
      this.layout.add(group);
    }
  }

  private fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight: number) {
    let s = size;
    for (;;) {
      ctx.font = `${weight} ${Math.round(s)}px ${this.font}`;
      if (ctx.measureText(text).width <= maxWidth || s <= 10) return;
      s -= 2;
    }
  }

  private drawAtlas() {
    const atlas = this.atlas;
    if (!atlas) return;
    const ctx = atlas.canvas.getContext("2d");
    if (!ctx) return;
    const { cols, cell } = atlas;
    ctx.clearRect(0, 0, atlas.canvas.width, atlas.canvas.height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    this.placed.forEach((b, i) => {
      const x = (i % cols) * cell + cell / 2;
      const y = Math.floor(i / cols) * cell + cell / 2;
      this.fitText(ctx, b.code, cell * 0.9, cell * 0.42, 800);
      ctx.lineWidth = cell * 0.07;
      ctx.strokeStyle = "rgba(15,23,42,.7)";
      ctx.strokeText(b.code, x, y + 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(b.code, x, y + 2);
    });
    atlas.texture.needsUpdate = true;
  }

  private redrawText() {
    this.drawAtlas();
    for (const draw of this.itemSigns) draw();
    this.paint();
  }

  // ---- paint --------------------------------------------------------------

  private paint() {
    const data = this.data;
    if (!data || !this.carpets || !this.counters) return;
    this.poolColor = new Map(data.pools.map((p) => [p.id, p.color || DEFAULT_COLOR]));
    const companyName = new Map(data.companies.map((c) => [c.id, c.name]));
    this.owner = new Map();
    for (const a of data.assignments) this.owner.set(a.booth_id, companyName.get(a.company_id) ?? "Đã có chủ");
    for (const [boothId, name] of this.overrides) if (!this.owner.has(boothId)) this.owner.set(boothId, name);
    const local = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.placed.forEach((b, i) => {
      const base = new THREE.Color(this.poolColor.get(b.poolId) ?? DEFAULT_COLOR);
      const company = this.owner.get(b.id) ?? null;
      this.carpets?.setColorAt(i, this.carpetColor(i));
      if (company) {
        local.compose(new THREE.Vector3(0, 0.5, 0), new THREE.Quaternion(), new THREE.Vector3(Math.min(1.6, b.w * 0.5), 1, Math.min(0.6, b.d * 0.3)));
        this.counters?.setMatrixAt(i, out.multiplyMatrices(b.matrix, local));
        this.counters?.setColorAt(i, base);
      } else {
        this.counters?.setMatrixAt(i, zero);
      }
      this.drawFascia(i, b, company, base);
    });
    if (this.carpets.instanceColor) this.carpets.instanceColor.needsUpdate = true;
    if (this.counters.instanceColor) this.counters.instanceColor.needsUpdate = true;
    this.counters.instanceMatrix.needsUpdate = true;
  }

  private carpetColor(i: number) {
    const b = this.placed[i];
    const base = new THREE.Color(this.poolColor.get(b.poolId) ?? DEFAULT_COLOR);
    if (this.lit.includes(i)) return base.lerp(new THREE.Color(0xffffff), 0.12);
    if (this.owner.has(b.id)) return base;
    const focus = !this.data?.focusPoolId || b.poolId === this.data.focusPoolId;
    return focus ? base.lerp(new THREE.Color(0xffffff), 0.55) : base.lerp(new THREE.Color(0xa3acb8), 0.88);
  }

  private drawFascia(i: number, b: Placed, company: string | null, base: THREE.Color) {
    const entry = this.fascia[i];
    const ctx = entry?.canvas.getContext("2d");
    if (!entry || !ctx) return;
    const W = entry.canvas.width;
    const H = entry.canvas.height;
    const focus = !this.data?.focusPoolId || b.poolId === this.data.focusPoolId;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    const band = Math.min(W * 0.34, H * 2.6);
    ctx.fillStyle = company || focus ? `#${base.getHexString()}` : "#94a3b8";
    ctx.fillRect(0, 0, band, H);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    this.fitText(ctx, b.code, band - 10, H * 0.62, 800);
    ctx.fillText(b.code, band / 2, H / 2 + 2);
    ctx.textAlign = "left";
    const text = company ? company.toUpperCase() : "Còn trống";
    ctx.fillStyle = company ? "#0f172a" : "#94a3b8";
    this.fitText(ctx, text, W - band - 18, H * (company ? 0.5 : 0.42), company ? 800 : 600);
    ctx.fillText(text, band + 10, H / 2 + 2);
    entry.texture.needsUpdate = true;
  }

  private light(indices: number[], strong = false) {
    const previous = this.lit;
    this.lit = indices;
    for (const i of previous) if (this.carpets && !indices.includes(i)) this.carpets.setColorAt(i, this.carpetColor(i));
    this.beams.forEach((beam, slot) => {
      const i = indices[slot];
      const b = i === undefined ? undefined : this.placed[i];
      if (!b) {
        beam.visible = false;
        return;
      }
      const r = Math.max(b.w, b.d) * 0.62;
      const h = 9;
      beam.visible = true;
      beam.position.set(b.cx, h / 2, b.cz);
      beam.scale.set(r, h, r);
      this.beamMats[slot].color.set(this.poolColor.get(b.poolId) ?? DEFAULT_COLOR);
      this.beamMats[slot].opacity = strong ? 0.3 : 0.24;
      this.carpets?.setColorAt(i, this.carpetColor(i));
    });
    if (this.carpets?.instanceColor) this.carpets.instanceColor.needsUpdate = true;
  }

  // ---- draw animation -----------------------------------------------------

  spin(candidateIds: string[]) {
    const candidates = candidateIds.map((id) => this.indexById.get(id)).filter((v): v is number => v !== undefined);
    if (!candidates.length || this.disposed) return;
    this.onPick(null);
    this.spinState = { order: shuffle(candidates), step: 0, nextAt: 0, landing: null };
    void this.frameIndices(candidates, 1.1);
  }

  land(winners: Booth3DWinner[]): Promise<void> {
    const idx = winners.map((w) => this.indexById.get(w.boothId)).filter((v): v is number => v !== undefined);
    if (!idx.length || this.disposed) {
      this.stop();
      return Promise.resolve();
    }
    const names = winners.filter((w) => this.indexById.has(w.boothId)).map((w) => w.companyName);
    if (!this.spinState) this.spinState = { order: shuffle(idx), step: 0, nextAt: 0, landing: null };
    const spin = this.spinState;
    const steps = this.reduced ? 1 : 16;
    const seq: number[] = [];
    const times: number[] = [];
    let at = performance.now();
    for (let j = 0; j < steps; j += 1) {
      const last = j === steps - 1;
      seq.push(last ? idx[0] : spin.order[(spin.step + j) % spin.order.length]);
      times.push(at);
      at += 90 + (j / Math.max(1, steps - 1)) ** 2.6 * 520;
    }
    return new Promise((resolve) => {
      spin.landing = { seq, times, k: 0, winners: idx, names, resolve };
    });
  }

  stop() {
    const landing = this.spinState?.landing;
    this.spinState = null;
    this.light([]);
    landing?.resolve();
  }

  private finishLanding(landing: Landing) {
    this.spinState = null;
    landing.winners.forEach((i, j) => this.overrides.set(this.placed[i].id, landing.names[j] ?? ""));
    this.paint();
    this.light(landing.winners, true);
    const first = this.placed[landing.winners[0]];
    if (!this.reduced) this.burst(first, this.poolColor.get(first.poolId) ?? DEFAULT_COLOR);
    const reveal = landing.winners.length > 1 ? this.frameIndices(landing.winners, 1.8) : this.flyTo(...this.boothView(landing.winners[0]), 1.8);
    void reveal.then(() => window.setTimeout(landing.resolve, 250));
  }

  // ---- camera -------------------------------------------------------------

  showOverview(instant = false) {
    if (this.disposed) return;
    this.onPick(null);
    this.light([]);
    const [pos, target] = this.overviewBox();
    if (instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }
    void this.flyTo(pos, target, 1.2);
  }

  showPool() {
    if (this.disposed || this.spinState) return;
    const focus = this.data?.focusPoolId;
    const list = this.placed.map((b, i) => (b.poolId === focus ? i : -1)).filter((i) => i >= 0);
    this.onPick(null);
    if (list.length) void this.frameIndices(list, 1.1);
    else this.showOverview();
  }

  setAutoRotate(on: boolean) {
    this.autoRotate = on;
  }

  private boothView(i: number): [THREE.Vector3, THREE.Vector3] {
    const b = this.placed[i];
    const dist = Math.max(7, Math.max(b.w, b.d) * 2.6);
    return [new THREE.Vector3(b.cx + dist * 0.22, dist * 0.62, b.cz + dist * 0.85), new THREE.Vector3(b.cx, 1, b.cz)];
  }

  private frameIndices(list: number[], secs: number) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const i of list) {
      const b = this.placed[i];
      const r = Math.max(b.w, b.d) / 2;
      minX = Math.min(minX, b.cx - r);
      maxX = Math.max(maxX, b.cx + r);
      minZ = Math.min(minZ, b.cz - r);
      maxZ = Math.max(maxZ, b.cz + r);
    }
    const [pos, target] = this.frameBox(minX - 2, maxX + 2, minZ - 2, maxZ + 2);
    return this.flyTo(pos, target, secs);
  }

  /**
   * With a floor plan image, a hall size or hall objects the overview shows the whole hall (entrances, stage, aisles).
   * Without one it frames the booths plus a margin, so an auto-placed strip of booths
   * is not lost in an empty floor.
   */
  private overviewBox(): [THREE.Vector3, THREE.Vector3] {
    if (!this.placed.length || this.data?.mapUrl || this.data?.layout.hall || this.data?.layout.items.length) return this.frameBox(-this.W / 2, this.W / 2, -this.D / 2, this.D / 2);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const b of this.placed) {
      const r = Math.max(b.w, b.d) / 2;
      minX = Math.min(minX, b.cx - r);
      maxX = Math.max(maxX, b.cx + r);
      minZ = Math.min(minZ, b.cz - r);
      maxZ = Math.max(maxZ, b.cz + r);
    }
    const pad = Math.max(3, Math.max(maxX - minX, maxZ - minZ) * 0.08);
    return this.frameBox(
      Math.max(-this.W / 2, minX - pad), Math.min(this.W / 2, maxX + pad),
      Math.max(-this.D / 2, minZ - pad), Math.min(this.D / 2, maxZ + pad),
    );
  }

  private frameBox(minX: number, maxX: number, minZ: number, maxZ: number): [THREE.Vector3, THREE.Vector3] {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const sx = Math.max(maxX - minX, 8);
    const sz = Math.max(maxZ - minZ, 8);
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const dist = (Math.max(sx / Math.max(this.aspect, 0.3), sz * 1.3) / 2 / half) * 1.05 + 3;
    return [new THREE.Vector3(cx, dist * 0.74, cz + dist * 0.68), new THREE.Vector3(cx, 0, cz)];
  }

  private flyTo(pos: THREE.Vector3, target: THREE.Vector3, secs: number): Promise<void> {
    return new Promise((resolve) => {
      this.tween?.done();
      this.tween = {
        p0: this.camera.position.clone(),
        t0: this.controls.target.clone(),
        p1: pos,
        t1: target,
        start: performance.now(),
        dur: this.reduced ? 1 : secs * 1000,
        done: resolve,
      };
    });
  }

  // ---- confetti -----------------------------------------------------------

  private burst(b: Placed, color: string) {
    const palette = [color, "#ffffff", "#ffd166", "#4cc9f0", "#f72585"].map((c) => new THREE.Color(c));
    const count = this.confPos.length;
    for (let i = 0; i < count; i += 1) {
      this.confPos[i].set(b.cx + (Math.random() - 0.5) * b.w, WALL_H + 0.5 + Math.random(), b.cz + (Math.random() - 0.5) * b.d);
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      this.confVel[i].set(Math.cos(a) * s, 5 + Math.random() * 5, Math.sin(a) * s);
      this.confSpin[i].set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.confetti.setColorAt(i, palette[i % palette.length]);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
    this.confetti.count = count;
    this.confLeft = 4.2;
  }

  private stepConfetti(dt: number) {
    if (this.confLeft <= 0) return;
    this.confLeft -= dt;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.confetti.count; i += 1) {
      const v = this.confVel[i];
      const p = this.confPos[i];
      v.y -= 9.8 * dt * 0.55;
      v.multiplyScalar(1 - 1.4 * dt);
      p.addScaledVector(v, dt);
      if (p.y < 0.08) {
        p.y = 0.08;
        v.set(0, 0, 0);
      }
      const r = this.confSpin[i];
      dummy.position.copy(p);
      dummy.rotation.set(r.x * this.confLeft, r.y * this.confLeft, r.z * this.confLeft);
      dummy.updateMatrix();
      this.confetti.setMatrixAt(i, dummy.matrix);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    if (this.confLeft <= 0) this.confetti.count = 0;
  }

  // ---- loop, input, size --------------------------------------------------

  private frame = () => {
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    const spin = this.spinState;
    if (spin) {
      const landing = spin.landing;
      if (landing) {
        while (landing.k < landing.seq.length && now >= landing.times[landing.k]) {
          this.light([landing.seq[landing.k]]);
          landing.k += 1;
        }
        if (landing.k >= landing.seq.length && now >= landing.times[landing.seq.length - 1] + 120) this.finishLanding(landing);
      } else if (now >= spin.nextAt && spin.order.length) {
        this.light([spin.order[spin.step % spin.order.length]]);
        spin.step += 1;
        spin.nextAt = now + 75;
      }
    }
    const tween = this.tween;
    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.dur);
      const e = ease(k);
      this.camera.position.lerpVectors(tween.p0, tween.p1, e);
      this.controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (k >= 1) {
        this.tween = null;
        tween.done();
      }
    }
    if (this.lit.length && !this.spinState) {
      const pulse = 0.22 + Math.sin(now / 260) * 0.08;
      for (const mat of this.beamMats) mat.opacity = pulse;
    }
    this.stepConfetti(dt);
    this.controls.enabled = !this.spinState && !this.tween;
    this.controls.autoRotate = this.autoRotate && !this.spinState && !this.tween;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  private onPointerDown = (event: PointerEvent) => {
    this.downAt = [event.clientX, event.clientY];
  };

  private onPointerUp = (event: PointerEvent) => {
    const down = this.downAt;
    this.downAt = null;
    if (!down || this.spinState || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 6) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
    const targets: THREE.Object3D[] = this.carpets ? [this.carpets, ...this.pickables] : this.pickables;
    const hit = this.ray.intersectObjects(targets, false)[0];
    if (!hit) {
      this.onPick(null);
      return;
    }
    const index = hit.object === this.carpets ? hit.instanceId : (hit.object.userData.boothIndex as number | undefined);
    if (index === undefined) return;
    const b = this.placed[index];
    if (!b) return;
    this.light([index], true);
    void this.flyTo(...this.boothView(index), 1.2);
    this.onPick({ code: b.code, company: this.owner.get(b.id) ?? null, color: this.poolColor.get(b.poolId) ?? DEFAULT_COLOR });
  };

  private resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.tween?.done();
    this.tween = null;
    const landing = this.spinState?.landing;
    this.spinState = null;
    landing?.resolve();
    this.controls.dispose();
    this.clearLayout();
    for (const beam of this.beams) beam.geometry.dispose();
    for (const mat of this.beamMats) mat.dispose();
    this.confetti.geometry.dispose();
    (this.confetti.material as THREE.Material).dispose();
    this.confetti.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
