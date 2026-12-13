import { saveSettings, type AudioSettings, type Settings } from "./settings";

const TABS = ["Audio", "Controls", "Keybindings", "Video", "Interface", "Room"] as const;
const SLIDERS: { key: Exclude<keyof AudioSettings, "muteAll">; label: string }[] = [
  { key: "master", label: "Master" },
  { key: "music", label: "Music" },
  { key: "sfx", label: "SFX" },
  { key: "footsteps", label: "Footsteps" },
  { key: "heartbeat", label: "Heartbeat" },
];
/** Start / Options on a standard-mapping gamepad. */
const GAMEPAD_START = 9;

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

/**
 * The settings box: gear button, Esc, gamepad Start, and (once `armLockLoss` is called) losing the
 * mouse lock all open it; only Audio has content so far. Changes apply and save instantly.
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

  const showTab = (tab: string) => {
    currentTab = tab;
    tabButtons.forEach((b) => b.classList.toggle("sel", b.dataset.tab === tab));
    body.replaceChildren();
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
    if (e.code !== "Escape" || e.repeat) return;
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
    const down = pad?.buttons[GAMEPAD_START]?.pressed === true;
    if (down && !startHeld && (open || !opts.busy())) toggle();
    startHeld = down;
  }, 50);

  return {
    get open() {
      return open;
    },
    /** Call once in a room: from now on losing the mouse lock opens the menu. */
    /** Show the Room tab (code, invite link, Leave room) for this room. */
    setRoom(info: RoomInfo) {
      room = info;
      roomTabButton.hidden = false;
      if (currentTab === "Room") showTab("Room");
    },
    armLockLoss() {
      lockArmed = true;
    },
  };
}
