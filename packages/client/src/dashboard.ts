import type { Room } from "colyseus.js";
import { getBindings, getLastDevice } from "./input/bindings";
import { interactHint } from "./hud-rules";
import { MAPS, MAX_ROUND_SECONDS, MIN_ROUND_SECONDS, PICKUP_NAMES, PICKUP_TYPES } from "@catchme/shared";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

interface DashState {
  hostId: string;
  roundSeconds: number;
  mapId: string;
  powerups: boolean;
  odds: ArrayLike<number>;
}

/**
 * The lobby dashboard window: pickup odds, map, round length and the power-ups switch. Everyone can
 * look; only the host's controls are enabled, and the server rejects anyone else's changes anyway.
 */
export function setupDashboard(room: Room) {
  const el = document.getElementById("dashboard")!;
  const state = room.state as unknown as DashState;
  el.innerHTML = `
    <h2>Match settings <button id="dashclose" title="Close (${esc(interactHint(getBindings(), getLastDevice()))})">×</button></h2>
    <div id="dashnote"></div>
    <label>Map <select id="dashmap">${Object.values(MAPS).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("")}</select></label>
    <label>Round length (s) <input type="number" id="dashlen" min="${MIN_ROUND_SECONDS}" max="${MAX_ROUND_SECONDS}" step="30" /></label>
    <label><input type="checkbox" id="dashpower" /> Power-ups and items</label>
    <h3>Pickup odds <span id="dashtotal"></span></h3>
    <div id="dashodds">${PICKUP_TYPES.map((t) => `<label>${esc(PICKUP_NAMES[t])} <input type="range" min="0" max="100" step="1" data-t="${t}" /> <output data-o="${t}"></output></label>`).join("")}</div>`;
  const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
  const map = q<HTMLSelectElement>("#dashmap");
  const len = q<HTMLInputElement>("#dashlen");
  const power = q<HTMLInputElement>("#dashpower");
  const sliders = Array.from(el.querySelectorAll<HTMLInputElement>("input[type=range]"));
  map.addEventListener("change", () => room.send("setMap", map.value));
  len.addEventListener("change", () => room.send("setRoundLength", Number(len.value)));
  power.addEventListener("change", () => room.send("setPowerups", power.checked));
  for (const s of sliders) {
    // Show the number while dragging; send only when released, so the others do not jump around mid-drag.
    s.addEventListener("input", () => (q(`output[data-o="${s.dataset.t}"]`).textContent = `${s.value}%`));
    s.addEventListener("change", () => room.send("setOdds", { type: s.dataset.t, percent: Number(s.value) }));
  }
  let open = false;
  const refresh = () => {
    const isHost = state.hostId === room.sessionId;
    q("#dashnote").textContent = isHost ? "You are the host: you can change these." : "Only the host can change these.";
    for (const c of [map, len, power, ...sliders]) c.disabled = !isHost;
    if (document.activeElement !== map) map.value = state.mapId;
    if (document.activeElement !== len) len.value = String(state.roundSeconds);
    power.checked = state.powerups;
    let total = 0;
    PICKUP_TYPES.forEach((t, i) => {
      const v = state.odds?.[i] ?? 0;
      total += v;
      const s = sliders.find((x) => x.dataset.t === t)!;
      if (document.activeElement !== s) s.value = String(v);
      q(`output[data-o="${t}"]`).textContent = `${v}%`;
    });
    q("#dashtotal").textContent = `(total ${total}%)`;
  };
  return {
    refresh,
    get open() {
      return open;
    },
    setOpen(on: boolean) {
      if (on === open) return;
      open = on;
      el.style.display = on ? "block" : "none";
      if (on) {
        document.exitPointerLock?.();
        refresh();
      }
    },
    onClose(fn: () => void) {
      q("#dashclose").addEventListener("click", fn);
    },
  };
}
