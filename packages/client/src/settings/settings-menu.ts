import {
  ACTIONS, ACTION_LABELS, bindKey, bindPad, canBindInput, clearKey, getBindings, isPadAction, keyLabel, keyMatches, padLabel,
  resetBindings, type Action,
} from "../input/bindings";
import { saveSettings, type AudioSettings, type Settings } from "./settings";

const TABS = ["Audio", "Controls", "Keybindings", "Video", "Interface", "Room"] as const;
const SLIDERS: { key: Exclude<keyof AudioSettings, "muteAll">; label: string }[] = [
  { key: "master", label: "Master" },
  { key: "music", label: "Music" },
  { key: "sfx", label: "SFX" },
  { key: "footsteps", label: "Footsteps" },
  { key: "heartbeat", label: "Heartbeat" },
];

export interface SettingsMenuOptions {
  settings: Settings;
  /** Called after every change, with the new settings (already saved). */
  onChange(s: Settings): void;
  /** Something else (chat, dashboard) owns Esc / lock loss right now. */
  busy(): boolean;
  /** Clicking this closes the menu (the game canvas). */
  gameSurface: HTMLElement;
}

/**
 * The settings box: gear button, Esc, gamepad Start, and (once `armLockLoss` is called) losing the
 * mouse lock all open it; only Audio has content so far. Changes apply and save instantly.
 */
export function mountSettingsMenu(opts: SettingsMenuOptions) {
  let settings = opts.settings;
  let open = false;
  let lockArmed = false;

  const gear = document.createElement("button");
  gear.id = "gear";
  gear.className = "toon-button";
  gear.title = "Settings (Esc)";
  gear.textContent = "⚙";
  const box = document.createElement("div");
  box.id = "settingsmenu";
  box.className = "toon-box";
  box.style.display = "none";
  box.innerHTML = `
    <h2>Settings <button id="settingsclose" class="toon-button" title="Close (Esc)">×</button></h2>
    <div id="settingstabs">${TABS.map((t) => `<button class="toon-button" data-tab="${t}">${t}</button>`).join("")}</div>
    <div id="settingsbody"></div>`;
  document.body.append(gear, box);
  const body = box.querySelector<HTMLElement>("#settingsbody")!;
  const tabButtons = Array.from(box.querySelectorAll<HTMLElement>("#settingstabs button"));

  const change = (next: Settings) => {
    settings = next;
    saveSettings(localStorage, settings);
    opts.onChange(settings);
  };
  const setAudio = (patch: Partial<AudioSettings>) => change({ ...settings, audio: { ...settings.audio, ...patch } });

  let tab = "Audio";
  /** The slot waiting for a key press: "keys:jump:0" or "pad:jump". Null when not capturing. */
  let capture: { stop(): void } | null = null;
  const stopCapture = () => {
    capture?.stop();
    capture = null;
  };

  const showKeybindings = () => {
    const kb = settings.keybindings;
    const table = document.createElement("div");
    table.id = "keybindings";
    const head = document.createElement("div");
    head.className = "kbrow kbhead";
    head.innerHTML = "<span>Action</span><span>Key 1</span><span>Key 2</span><span>Gamepad</span>";
    table.append(head);
    const slotButton = (text: string, id: string, onClear?: () => void) => {
      const btn = document.createElement("button");
      btn.className = "toon-button kbslot";
      btn.dataset.slot = id;
      btn.textContent = text;
      btn.title = onClear ? "Click, then press a key. Right-click clears." : "Click, then press a button.";
      if (onClear) btn.addEventListener("contextmenu", (e) => { e.preventDefault(); onClear(); });
      return btn;
    };
    const listen = (btn: HTMLElement, action: Action, slot: 0 | 1 | "pad") => {
      stopCapture();
      btn.textContent = "Press…";
      btn.classList.add("capturing");
      const done = (next?: Settings["keybindings"]) => {
        stopCapture();
        if (next) change({ ...settings, keybindings: next });
        showTab("Keybindings");
      };
      const onKey = (e: KeyboardEvent) => {
        if (slot === "pad") return;
        e.preventDefault();
        e.stopPropagation(); // nothing else (play input, the menu's Esc) sees it
        if (e.code === "Escape") return done();
        if (canBindInput(action, e.code)) done(bindKey(settings.keybindings, action, slot, e.code));
      };
      const onMouse = (e: MouseEvent) => {
        if (slot === "pad" || (e.target instanceof Element && e.target.closest(".kbslot"))) return; // clicking a slot starts or restarts a capture, it is not a binding
        if (e.button > 4) return;
        e.preventDefault();
        e.stopPropagation();
        const code = `Mouse${e.button}`;
        if (canBindInput(action, code)) {
          const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
          addEventListener("click", swallow, { capture: true, once: true });
          done(bindKey(settings.keybindings, action, slot, code));
        }
      };
      const timer = setInterval(() => {
        if (slot !== "pad" || !isPadAction(action)) return;
        const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
        const i = pad?.buttons.findIndex((b) => b.pressed) ?? -1;
        if (i >= 0) done(bindPad(settings.keybindings, action, i));
      }, 50);
      addEventListener("keydown", onKey, true);
      addEventListener("mousedown", onMouse, true);
      capture = {
        stop() {
          clearInterval(timer);
          removeEventListener("keydown", onKey, true);
          removeEventListener("mousedown", onMouse, true);
        },
      };
    };
    for (const a of ACTIONS) {
      const row = document.createElement("div");
      row.className = "kbrow";
      row.dataset.action = a;
      const name = document.createElement("span");
      name.textContent = ACTION_LABELS[a];
      row.append(name);
      for (const slot of [0, 1] as const) {
        const code = kb.keys[a][slot];
        const btn = slotButton(code ? keyLabel(code) : "—", `${a}:${slot}`, () => {
          change({ ...settings, keybindings: clearKey(settings.keybindings, a, slot) });
          showTab("Keybindings");
        });
        btn.addEventListener("click", () => listen(btn, a, slot));
        row.append(btn);
      }
      if (isPadAction(a)) {
        const p = kb.pad[a];
        const btn = slotButton(p === null ? "—" : padLabel(p), `${a}:pad`);
        btn.addEventListener("click", () => listen(btn, a, "pad"));
        row.append(btn);
      } else {
        const fixed = document.createElement("span");
        fixed.className = "kbfixed";
        fixed.textContent = "Stick";
        row.append(fixed);
      }
      table.append(row);
    }
    const note = document.createElement("p");
    note.className = "soon";
    note.textContent = "Esc cancels and can't be bound. Taking a used key swaps the two. Right-click a slot to clear it.";
    const reset = document.createElement("button");
    reset.className = "toon-button";
    reset.id = "resetkeys";
    reset.textContent = "Reset to defaults";
    reset.addEventListener("click", () => {
      change({ ...settings, keybindings: resetBindings() });
      showTab("Keybindings");
    });
    body.append(table, note, reset);
  };

  function showTab(next: string) {
    stopCapture();
    tab = next;
    tabButtons.forEach((b) => b.classList.toggle("sel", b.dataset.tab === tab));
    body.replaceChildren();
    if (tab === "Keybindings") return showKeybindings();
    if (tab !== "Audio") {
      const p = document.createElement("p");
      p.className = "soon";
      p.textContent = "Coming soon.";
      body.append(p);
      return;
    }
    for (const { key, label } of SLIDERS) {
      const row = document.createElement("label");
      row.textContent = `${label} `;
      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "1";
      input.step = "0.05";
      input.dataset.audio = key;
      input.value = String(settings.audio[key]);
      const out = document.createElement("output");
      out.textContent = `${Math.round(settings.audio[key] * 100)}%`;
      input.addEventListener("input", () => {
        out.textContent = `${Math.round(Number(input.value) * 100)}%`;
        setAudio({ [key]: Number(input.value) });
      });
      row.append(input, out);
      body.append(row);
    }
    const mute = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.dataset.audio = "muteAll";
    cb.checked = settings.audio.muteAll;
    cb.addEventListener("change", () => setAudio({ muteAll: cb.checked }));
    mute.append(cb, " Mute all");
    body.append(mute);
  }
  tabButtons.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab!)));
  showTab("Audio");

  const setOpen = (on: boolean) => {
    if (on === open) return;
    open = on;
    if (!on) stopCapture();
    box.style.display = on ? "block" : "none";
    if (on) {
      document.exitPointerLock?.();
      if (document.activeElement instanceof HTMLElement && document.activeElement.id !== "chatinput") document.activeElement.blur();
    }
  };
  const toggle = () => setOpen(!open);

  gear.addEventListener("click", toggle);
  box.querySelector("#settingsclose")!.addEventListener("click", () => setOpen(false));
  // Clicking back into the game closes the menu; the game's own click handler then re-locks the mouse.
  opts.gameSurface.addEventListener("click", () => setOpen(false));
  addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    // Esc always; the bound "open settings" key too, but never while typing in a text box.
    if (e.code !== "Escape" && (typing || !keyMatches(getBindings(), "settings", e.code))) return;
    if (open) setOpen(false);
    else if (!opts.busy()) setOpen(true);
  });
  // Losing the mouse lock in play (Esc is eaten by the browser then) opens settings.
  document.addEventListener("pointerlockchange", () => {
    if (lockArmed && !document.pointerLockElement && !opts.busy()) setOpen(true);
  });
  let startHeld = false;
  setInterval(() => {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
    const startButton = getBindings().pad.settings;
    const down = startButton !== null && pad?.buttons[startButton]?.pressed === true;
    if (down && !startHeld && !capture && (open || !opts.busy())) toggle();
    startHeld = down;
  }, 50);

  return {
    get open() {
      return open;
    },
    /** Call once in a room: from now on losing the mouse lock opens the menu. */
    armLockLoss() {
      lockArmed = true;
    },
  };
}
