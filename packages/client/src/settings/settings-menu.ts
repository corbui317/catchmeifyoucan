import {
  ACTIONS, ACTION_LABELS, bindKey, bindPad, canBindInput, clearKey, getBindings, isPadAction, keyLabel, keyMatches, padLabel,
  resetBindings, type Action,
} from "../input/bindings";
import { QUALITIES, RANGES, saveSettings, type AudioSettings, type ControlSettings, type InterfaceSettings, type Settings, type VideoSettings } from "./settings";

const TABS = ["Audio", "Controls", "Keybindings", "Video", "Interface", "Room"] as const;
const SLIDERS: { key: Exclude<keyof AudioSettings, "muteAll">; label: string }[] = [
  { key: "master", label: "Master" },
  { key: "music", label: "Music" },
  { key: "sfx", label: "SFX" },
  { key: "footsteps", label: "Footsteps" },
  { key: "heartbeat", label: "Heartbeat" },
];

/** What the Room tab shows; set once the player is in a room. */
export interface RoomInfo {
  code: string;
  inviteLink: string;
  leave(): Promise<void>;
}

export interface SettingsMenuOptions {
  settings: Settings;
  /** Called after every change, with the new settings (already saved). */
  onChange(s: Settings): void;
  /** Something else (chat, dashboard) owns Esc / lock loss right now. */
  busy(): boolean;
  /** Clicking this closes the menu (the game canvas). */
  gameSurface: HTMLElement;
}

const MOVEMENT: readonly Action[] = ["forward", "back", "left", "right"];

/** Input types that take no typed text, so keys pressed on them are not typing. */
const NOT_TEXT = new Set(["range", "checkbox", "radio", "button", "submit", "reset", "color"]);

/**
 * The settings box: gear button, Esc, gamepad Start, and (once `armLockLoss` is called) losing the
 * mouse lock all open it. Changes apply and save instantly.
 */

export function mountSettingsMenu(opts: SettingsMenuOptions) {
  let settings = opts.settings;
  let open = false;
  let lockArmed = false;
  let room: RoomInfo | null = null;
  let currentTab = "Audio";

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

  const setControls = (patch: Partial<ControlSettings>) => change({ ...settings, controls: { ...settings.controls, ...patch } });
  const setVideo = (patch: Partial<VideoSettings>) => change({ ...settings, video: { ...settings.video, ...patch } });
  const setInterface = (patch: Partial<InterfaceSettings>) => change({ ...settings, interface: { ...settings.interface, ...patch } });

  /** A labelled slider; `id` is the data-setting hook, `show` formats the value shown beside it. */
  const slider = (label: string, id: string, v: number, r: { min: number; max: number; step: number }, show: (v: number) => string, set: (v: number) => void) => {
    const row = document.createElement("label");
    row.textContent = `${label} `;
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(r.min);
    input.max = String(r.max);
    input.step = String(r.step);
    input.dataset.setting = id;
    input.value = String(v);
    const out = document.createElement("output");
    out.textContent = show(v);
    input.addEventListener("input", () => {
      out.textContent = show(Number(input.value));
      set(Number(input.value));
    });
    row.append(input, out);
    body.append(row);
  };
  const checkbox = (label: string, id: string, v: boolean, set: (v: boolean) => void) => {
    const row = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.dataset.setting = id;
    cb.checked = v;
    cb.addEventListener("change", () => set(cb.checked));
    row.append(cb, ` ${label}`);
    body.append(row);
  };
  const times = (v: number) => `${v.toFixed(2)}×`;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const note = (text: string) => {
    const p = document.createElement("p");
    p.className = "soon";
    p.textContent = text;
    body.append(p);
  };

  const showRoomTab = (info: RoomInfo) => {
    const code = document.createElement("div");
    code.id = "invite";
    code.append("Room code ");
    const b = document.createElement("b");
    b.id = "roomcode";
    b.textContent = info.code;
    code.append(b);
    const copy = document.createElement("button");
    copy.id = "copy";
    copy.className = "toon-button";
    copy.textContent = "Copy invite link";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(info.inviteLink);
        copy.textContent = "Copied!";
      } catch {
        prompt("Copy this link", info.inviteLink);
      }
    });
    const leave = document.createElement("button");
    leave.id = "leave";
    leave.className = "toon-button";
    leave.textContent = "Leave room";
    leave.addEventListener("click", () => void info.leave());
    body.append(code, copy, leave);
  };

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
        if (slot === "pad" || e.repeat) return; // a held Enter that started the capture must not bind itself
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
          // Swallow what this press fires next: a click (left), the context menu (right) or an auxclick (the rest).
          // Only the left button fires "click", so a click swallower for the others would eat the next real click.
          const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
          for (const type of e.button === 0 ? ["click"] : e.button === 2 ? ["contextmenu", "auxclick"] : ["auxclick"]) {
            addEventListener(type, swallow, { capture: true, once: true });
            setTimeout(() => removeEventListener(type, swallow, { capture: true }), 600);
          }
          done(bindKey(settings.keybindings, action, slot, code));
        }
      };
      // Buttons already held when the capture starts (the A press that picked this slot) don't count until released.
      const heldAtStart = new Set<number>();
      Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected)?.buttons.forEach((b, i) => b.pressed && heldAtStart.add(i));
      const timer = setInterval(() => {
        if (slot !== "pad" || !isPadAction(action)) return;
        const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
        for (const i of [...heldAtStart]) if (!pad?.buttons[i]?.pressed) heldAtStart.delete(i);
        const i = pad?.buttons.findIndex((b, n) => b.pressed && !heldAtStart.has(n)) ?? -1;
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
        fixed.textContent = MOVEMENT.includes(a) ? "Stick" : "—";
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

  const showTab = (tab: string) => {
    stopCapture();
    currentTab = tab;
    tabButtons.forEach((b) => b.classList.toggle("sel", b.dataset.tab === tab));
    body.replaceChildren();
    const c = settings.controls;
    const v = settings.video;
    const ui = settings.interface;
    if (tab === "Keybindings") return showKeybindings();
    if (tab === "Controls") {
      slider("Mouse sensitivity", "controls.mouseSens", c.mouseSens, RANGES.mouseSens, times, (x) => setControls({ mouseSens: x }));
      checkbox("Invert Y (mouse and stick)", "controls.invertY", c.invertY, (x) => setControls({ invertY: x }));
      slider("Gamepad look speed", "controls.padLookSens", c.padLookSens, RANGES.padLookSens, times, (x) => setControls({ padLookSens: x }));
      slider("Stick dead zone", "controls.deadzone", c.deadzone, RANGES.deadzone, pct, (x) => setControls({ deadzone: x }));
      return;
    }
    if (tab === "Video") {
      slider("Field of view", "video.fov", v.fov, RANGES.fov, (x) => `${x}°`, (x) => setVideo({ fov: x }));
      const row = document.createElement("label");
      row.textContent = "Quality ";
      const sel = document.createElement("select");
      sel.dataset.setting = "video.quality";
      for (const q of QUALITIES) sel.add(new Option(q[0]!.toUpperCase() + q.slice(1), q, false, q === v.quality));
      sel.addEventListener("change", () => setVideo({ quality: sel.value as VideoSettings["quality"] }));
      row.append(sel);
      body.append(row);
      checkbox("Show FPS", "video.showFps", v.showFps, (x) => setVideo({ showFps: x }));
      note("Low: smaller picture, no dust, less scenery. Medium: full picture. High: everything.");
      return;
    }
    if (tab === "Interface") {
      checkbox("Hide chat", "interface.hideChat", ui.hideChat, (x) => setInterface({ hideChat: x }));
      slider("Threat glow strength", "interface.glowStrength", ui.glowStrength, RANGES.glowStrength, pct, (x) => setInterface({ glowStrength: x }));
      return;
    }
    if (tab === "Room") {
      if (room) showRoomTab(room);
      return;
    }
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
  };
  tabButtons.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab!)));
  // The Room tab only exists while in a room.
  const roomTabButton = tabButtons.find((b) => b.dataset.tab === "Room")!;
  roomTabButton.hidden = true;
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
    // Only text boxes count as typing: a focused slider or check box must not block the settings key.
    const typing = (e.target instanceof HTMLInputElement && !NOT_TEXT.has(e.target.type)) || e.target instanceof HTMLTextAreaElement;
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
    /** True while a slot waits for a key or button (menu navigation stays out of the way). */
    get capturing() {
      return capture !== null;
    },
    /** Close the box (gamepad B). */
    close() {
      setOpen(false);
    },
    /** Call once in a room: from now on losing the mouse lock opens the menu. */
    /** Show the Room tab (code, invite link, Leave room) for this room. */
    setRoom(info: RoomInfo) {
      room = info;
      roomTabButton.hidden = false;
      if (currentTab === "Room") showTab("Room");
    },
    /** Change an Interface setting from outside the menu (the lobby panel's collapse), saved like any other. */
    patchInterface(patch: Partial<InterfaceSettings>) {
      setInterface(patch);
    },
    armLockLoss() {
      lockArmed = true;
    },
  };
}
