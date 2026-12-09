import type { AudioEngine } from "./engine";

/** Small music / SFX slider panel, bottom-left. Values persist via the engine. */
export function mountVolumePanel(engine: AudioEngine) {
  const el = document.getElementById("volume")!;
  const row = (label: string, key: "music" | "sfx") => {
    const wrap = document.createElement("label");
    wrap.textContent = `${label} `;
    const input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.max = "1";
    input.step = "0.05";
    input.value = String(engine.volumes[key]);
    input.addEventListener("input", () => engine.setVolumes({ [key]: Number(input.value) }));
    wrap.appendChild(input);
    el.appendChild(wrap);
  };
  row("Music", "music");
  row("SFX", "sfx");
}
