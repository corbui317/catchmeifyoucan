/** The one versioned settings object, with defaults, clamping and browser storage. Pure: no DOM. */

import { DEFAULT_BINDINGS, normalizeBindings, type Bindings } from "../input/bindings";

export const SETTINGS_VERSION = 1;
const KEY = "catchme.settings";
const OLD_VOLUMES_KEY = "catchme.volumes";

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  footsteps: number;
  heartbeat: number;
  muteAll: boolean;
}
export interface ControlSettings {
  /** Multiplier on mouse look speed. */
  mouseSens: number;
  invertY: boolean;
  /** Multiplier on right-stick look speed. */
  padLookSens: number;
  /** Radius of the stick dead zone, 0..0.5 of full deflection. */
  deadzone: number;
}
export const QUALITIES = ["low", "medium", "high"] as const;
export type Quality = (typeof QUALITIES)[number];
export interface VideoSettings {
  /** Vertical field of view in degrees. */
  fov: number;
  quality: Quality;
  showFps: boolean;
}
export interface InterfaceSettings {
  hideChat: boolean;
  /** Multiplier on the runner threat glow; 0 turns it off. */
  glowStrength: number;
  /** The lobby panel is slid away to its tab. */
  lobbyCollapsed: boolean;
}
export interface Settings {
  version: typeof SETTINGS_VERSION;
  audio: AudioSettings;
  controls: ControlSettings;
  video: VideoSettings;
  interface: InterfaceSettings;
  keybindings: Bindings;
}

/** Slider ranges, shared by the clamping here and the menu. */
export const RANGES = {
  mouseSens: { min: 0.25, max: 3, step: 0.05 },
  padLookSens: { min: 0.25, max: 3, step: 0.05 },
  deadzone: { min: 0, max: 0.5, step: 0.01 },
  fov: { min: 60, max: 100, step: 1 },
  glowStrength: { min: 0, max: 2, step: 0.05 },
} as const;

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  audio: { master: 1, music: 0.4, sfx: 0.8, footsteps: 1, heartbeat: 1, muteAll: false },
  controls: { mouseSens: 1, invertY: false, padLookSens: 1, deadzone: 0.15 },
  video: { fov: 70, quality: "medium", showFps: false },
  interface: { hideChat: false, glowStrength: 1, lobbyCollapsed: false },
  keybindings: DEFAULT_BINDINGS,
};

type Store = Pick<Storage, "getItem" | "setItem">;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number, min = 0, max = 1) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** Turn anything (saved JSON, old data) into a valid Settings: every field clamped, missing ones defaulted. */
export function normalizeSettings(raw: unknown): Settings {
  const sect = (k: string): Obj => (isObj(raw) && isObj(raw[k]) ? (raw[k] as Obj) : {});
  const a = sect("audio");
  const c = sect("controls");
  const v = sect("video");
  const i = sect("interface");
  const d = DEFAULT_SETTINGS.audio;
  const dc = DEFAULT_SETTINGS.controls;
  const dv = DEFAULT_SETTINGS.video;
  const di = DEFAULT_SETTINGS.interface;
  const r = RANGES;
  return {
    version: SETTINGS_VERSION,
    audio: {
      master: num(a.master, d.master),
      music: num(a.music, d.music),
      sfx: num(a.sfx, d.sfx),
      footsteps: num(a.footsteps, d.footsteps),
      heartbeat: num(a.heartbeat, d.heartbeat),
      muteAll: bool(a.muteAll, d.muteAll),
    },
    controls: {
      mouseSens: num(c.mouseSens, dc.mouseSens, r.mouseSens.min, r.mouseSens.max),
      invertY: bool(c.invertY, dc.invertY),
      padLookSens: num(c.padLookSens, dc.padLookSens, r.padLookSens.min, r.padLookSens.max),
      deadzone: num(c.deadzone, dc.deadzone, r.deadzone.min, r.deadzone.max),
    },
    video: {
      fov: num(v.fov, dv.fov, r.fov.min, r.fov.max),
      quality: QUALITIES.find((q) => q === v.quality) ?? dv.quality,
      showFps: bool(v.showFps, dv.showFps),
    },
    interface: {
      hideChat: bool(i.hideChat, di.hideChat),
      glowStrength: num(i.glowStrength, di.glowStrength, r.glowStrength.min, r.glowStrength.max),
      lobbyCollapsed: bool(i.lobbyCollapsed, di.lobbyCollapsed),
    },
    keybindings: normalizeBindings(isObj(raw) ? raw.keybindings : null),
  };
}

const parse = (store: Store, key: string): unknown => {
  try {
    return JSON.parse(store.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

export function loadSettings(store: Store): Settings {
  const saved = parse(store, KEY);
  if (isObj(saved)) return normalizeSettings(saved);
  // First run with this version: carry over the old bottom-left music / SFX volumes.
  const old = parse(store, OLD_VOLUMES_KEY);
  return normalizeSettings(isObj(old) ? { audio: { music: old.music, sfx: old.sfx } } : null);
}

export function saveSettings(store: Store, s: Settings) {
  try {
    store.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable (private mode): settings just won't persist */
  }
}
