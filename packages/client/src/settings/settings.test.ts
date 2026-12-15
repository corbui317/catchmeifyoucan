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

  it("defaults the new sections", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      controls: { mouseSens: 1, invertY: false, padLookSens: 1, deadzone: 0.15 },
      video: { fov: 70, quality: "medium", showFps: false },
      interface: { hideChat: false, glowStrength: 1, lobbyCollapsed: false },
    });
  });

  it("clamps controls, video and interface fields and rejects bad types", () => {
    const s = normalizeSettings({
      controls: { mouseSens: 99, invertY: 1, padLookSens: 0, deadzone: -3 },
      video: { fov: 200, quality: "ultra", showFps: true },
      interface: { hideChat: true, glowStrength: "x", lobbyCollapsed: "yes" },
    });
    expect(s.controls).toEqual({ mouseSens: 3, invertY: false, padLookSens: 0.25, deadzone: 0 });
    expect(s.video).toEqual({ fov: 100, quality: "medium", showFps: true });
    expect(s.interface).toEqual({ hideChat: true, glowStrength: 1, lobbyCollapsed: false });
    expect(normalizeSettings({ video: { fov: 10, quality: "low" } }).video).toMatchObject({ fov: 60, quality: "low" });
  });

  it("round-trips through storage", () => {
    const st = fakeStorage();
    const s = { ...DEFAULT_SETTINGS, controls: { mouseSens: 2, invertY: true, padLookSens: 1.5, deadzone: 0.3 }, video: { fov: 90, quality: "low" as const, showFps: true }, interface: { hideChat: true, glowStrength: 0.5, lobbyCollapsed: true }, audio: { master: 0.3, music: 0.2, sfx: 0.1, footsteps: 0.6, heartbeat: 0.7, muteAll: true } };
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
