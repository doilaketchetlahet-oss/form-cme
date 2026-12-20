"use client";

/**
 * Zero-dependency WebAudio sound synthesizer for Event Mini-games.
 *
 * - Unlocks cleanly on the first user tap (iOS Safari / Android Chrome compliant).
 * - Respects a persistent mute preference (`eg_sound_muted` in localStorage).
 * - Never throws when AudioContext is unavailable or blocked.
 */

const MUTE_KEY = "eg_sound_muted";
const CHANGE_EVENT = "eg-sound-change";

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function isEventGameSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setEventGameSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (muted) window.localStorage.setItem(MUTE_KEY, "1");
    else window.localStorage.removeItem(MUTE_KEY);
  } catch {
    /* ignore storage errors */
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { muted } }));
}

export function subscribeEventGameSoundMute(listener: (muted: boolean) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onChange = () => listener(isEventGameSoundMuted());
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Call synchronously inside click/tap handlers so iOS Safari unlocks WebAudio.
 */
export function unlockEventGameAudio(): AudioContext | null {
  const Ctor = getAudioCtor();
  if (!Ctor) return null;
  try {
    if (!sharedCtx) sharedCtx = new Ctor();
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => undefined);
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function getPlayableContext(): AudioContext | null {
  if (isEventGameSoundMuted()) return null;
  const ctx = unlockEventGameAudio();
  if (!ctx || ctx.state === "closed") return null;
  return ctx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  opts?: {
    type?: OscillatorType;
    gain?: number;
    endFreq?: number;
  },
) {
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = opts?.type ?? "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (opts?.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + duration);
  }
  const peak = opts?.gain ?? 0.14;
  gainNode.gain.setValueAtTime(0.0001, t0);
  gainNode.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, duration * 0.25));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gainNode).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

/** Subtle confirmation chime when toggling sound on or pressing primary actions. */
export function playTapSound(): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    playTone(ctx, 660, 0, 0.075, { type: "triangle", gain: 0.09, endFreq: 880 });
  } catch {
    /* ignore */
  }
}

/** Crisp coin-clink + shaker rattle on each phone shake (pitch rises with progress 0..1). */
export function playShakeTick(progress = 0.5): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    const clamped = Math.max(0, Math.min(1, progress));
    // Crisp paper/shaker burst
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800 + clamped * 900;
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.14, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + 0.12);

    // Metallic gold coin clink rising with progress
    const base = 1046 + clamped * 520;
    playTone(ctx, base, 0.01, 0.14, { type: "sine", gain: 0.11, endFreq: base * 1.12 });
    playTone(ctx, base * 1.5, 0.04, 0.12, { type: "triangle", gain: 0.07 });
  } catch {
    /* ignore */
  }
}

/** Dramatic swoosh + sparkling glissando when a lì xì envelope pops open. */
export function playEnvelopeOpenSound(): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    // Paper tear / sparkle swoosh
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(900, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(3800, ctx.currentTime + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.13, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(ctx.currentTime);
    src.stop(ctx.currentTime + 0.25);

    // Rising pentatonic anticipation notes (C5 D5 E5 G5 A5)
    [523.25, 587.33, 659.25, 783.99, 880].forEach((freq, i) => {
      playTone(ctx, freq, i * 0.065, 0.22, { type: "triangle", gain: 0.11 });
    });
  } catch {
    /* ignore */
  }
}

/** Festive Tết pentatonic fanfare when revealing a lì xì reward. */
export function playRewardFanfare(isBigPrize = false): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    // Vietnamese pentatonic festive chord cascade (C5 - E5 - G5 - A5 - C6 [+ E6/G6 for big prize])
    const notes = isBigPrize
      ? [523.25, 659.25, 783.99, 880, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      playTone(ctx, freq, i * 0.085, isBigPrize ? 0.55 : 0.4, {
        type: i % 2 === 0 ? "triangle" : "sine",
        gain: isBigPrize ? 0.14 : 0.12,
      });
    });
    // Warm shimmer chord at peak
    const chordStart = (notes.length - 1) * 0.085;
    playTone(ctx, 523.25, chordStart, 0.7, { type: "sine", gain: 0.08 });
    playTone(ctx, 783.99, chordStart, 0.7, { type: "sine", gain: 0.08 });
    playTone(ctx, 1046.5, chordStart, 0.8, { type: "triangle", gain: 0.1 });
  } catch {
    /* ignore */
  }
}

/** Bright rising two-note chime for a correct quiz answer. */
export function playCorrectSound(): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    playTone(ctx, 659.25, 0, 0.14, { type: "triangle", gain: 0.13 });
    playTone(ctx, 987.77, 0.09, 0.26, { type: "triangle", gain: 0.14 });
  } catch {
    /* ignore */
  }
}

/** Soft low muted tone for a wrong answer or timeout. */
export function playWrongSound(): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    playTone(ctx, 310, 0, 0.15, { type: "sine", gain: 0.11, endFreq: 245 });
    playTone(ctx, 230, 0.11, 0.22, { type: "sine", gain: 0.1, endFreq: 180 });
  } catch {
    /* ignore */
  }
}

/** Crisp countdown tick for the final 3 seconds. */
export function playCountdownTick(urgent = false): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    playTone(ctx, urgent ? 960 : 740, 0, 0.06, { type: "sine", gain: urgent ? 0.1 : 0.06 });
  } catch {
    /* ignore */
  }
}

/** Warm celebratory chime when completing Game 1 or Game 3. */
export function playCompleteFanfare(): void {
  const ctx = getPlayableContext();
  if (!ctx) return;
  try {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      playTone(ctx, freq, i * 0.1, 0.45, { type: "triangle", gain: 0.12 });
    });
  } catch {
    /* ignore */
  }
}
