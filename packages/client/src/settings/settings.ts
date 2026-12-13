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
export interface Settings {
  version: typeof SETTINGS_VERSION;
  audio: AudioSettings;
  keybindings: Bindings;
}

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  audio: { master: 1, music: 0.4, sfx: 0.8, footsteps: 1, heartbeat: 1, muteAll: false },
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
  const a = isObj(raw) && isObj(raw.audio) ? raw.audio : {};
  const d = DEFAULT_SETTINGS.audio;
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
