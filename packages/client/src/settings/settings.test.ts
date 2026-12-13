import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, normalizeSettings, saveSettings } from "./settings";

const fakeStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("settings store", () => {
  it("falls back to defaults on empty storage", () => {
    expect(loadSettings(fakeStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps every audio field and rejects wrong types", () => {
    const s = normalizeSettings({ version: 1, audio: { master: 5, music: -1, sfx: "loud", footsteps: NaN, heartbeat: 0.5, muteAll: "yes" } });
    expect(s.audio).toEqual({ ...DEFAULT_SETTINGS.audio, master: 1, music: 0, heartbeat: 0.5 });
  });

  it("round-trips through storage", () => {
    const st = fakeStorage();
    const s = { ...DEFAULT_SETTINGS, audio: { master: 0.3, music: 0.2, sfx: 0.1, footsteps: 0.6, heartbeat: 0.7, muteAll: true } };
    saveSettings(st, s);
    expect(loadSettings(st)).toEqual(s);
  });

  it("uses defaults for corrupt data", () => {
    const st = fakeStorage();
    st.setItem("catchme.settings", "{nope");
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS);
    st.setItem("catchme.settings", "42");
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS);
  });

  it("migrates the old music/sfx volumes when there are no settings yet", () => {
    const st = fakeStorage();
    st.setItem("catchme.volumes", JSON.stringify({ music: 0.1, sfx: 0.9 }));
    const s = loadSettings(st);
    expect(s.audio).toEqual({ ...DEFAULT_SETTINGS.audio, music: 0.1, sfx: 0.9 });
  });

  it("prefers saved settings over old volumes", () => {
    const st = fakeStorage();
    st.setItem("catchme.volumes", JSON.stringify({ music: 0.1, sfx: 0.9 }));
    saveSettings(st, DEFAULT_SETTINGS);
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS);
  });
});
