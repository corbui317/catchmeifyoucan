import { moveFocus, stepOption, stepValue, type Dir } from "./menu-nav-rules";

/** The menu sounds the navigation plays (the audio engine; all on the SFX slider). */
export interface MenuSounds {
  tick(): void;
  pop(): void;
}

export interface MenuNavOptions {
  sounds: MenuSounds;
  /** Esc / B: close the settings box. */
  back(): void;
  /** True while something else wants the keys and buttons (a key being captured, the welcome screen). */
  paused(): boolean;
}

const ITEM = "button, input, select, #colors span";
const PAD = { a: 0, b: 1, up: 12, down: 13, left: 14, right: 15 };
const KEY_DIR: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/** The menu screen that currently owns navigation: the settings box on top, else the start menu. */
function activeScope(): HTMLElement | null {
  for (const id of ["settingsmenu", "panel"]) {
    const el = document.getElementById(id);
    if (el && getComputedStyle(el).display !== "none") return el;
  }
  return null;
}

/**
 * The lobby panel, when it is on screen. Only the gamepad's D-pad reaches it: arrow keys move the
 * character in the room, and the D-pad is free there (no play action uses it by default).
 */
function lobbyScope(): HTMLElement | null {
  const el = document.getElementById("lobby");
  return el && getComputedStyle(el).display !== "none" ? el : null;
}

// Hidden by visibility (the collapsed lobby body keeps its layout) counts as off screen too.
const visible = (el: HTMLElement) => el.getClientRects().length > 0 && !(el as HTMLButtonElement).disabled && getComputedStyle(el).visibility !== "hidden";

/**
 * Arrow keys / D-pad move a cursor between the controls of the start menu and settings box, Enter / A
 * picks, B backs out. The cursor gets the `nav-focus` class (the same look as mouse hover) and plays a
 * tick when it moves and a pop when something is picked.
 */
export function mountMenuNav(opts: MenuNavOptions) {
  let cur: HTMLElement | null = null;
  let curScope: HTMLElement | null = null;

  const items = (scope: HTMLElement) => Array.from(scope.querySelectorAll<HTMLElement>(ITEM)).filter(visible);
  const setCursor = (el: HTMLElement | null) => {
    cur?.classList.remove("nav-focus");
    // Leaving a lobby button: drop its focus too, or Space (jump) would press it.
    if (cur && cur !== el && cur.closest("#lobby") && document.activeElement === cur) cur.blur();
    cur = el;
    if (el) {
      el.classList.add("nav-focus");
      if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) el.tabIndex = -1; // color dots: focusable by script only, so typing leaves the text box
      el.focus({ preventScroll: true });
      el.scrollIntoView?.({ block: "nearest" });
    }
  };
  /** Current cursor if it is still on screen in this scope, else null. */
  const live = (scope: HTMLElement, list: HTMLElement[]) => (cur && scope.contains(cur) && list.includes(cur) ? cur : null);

  const move = (dir: Dir, scope = activeScope()) => {
    if (!scope) return false;
    const list = items(scope);
    if (scope !== curScope) {
      curScope = scope;
      setCursor(null);
    }
    const here = live(scope, list);
    if (!here) {
      if (list[0]) {
        setCursor(list[0]);
        opts.sounds.tick();
      }
      return true;
    }
    const kind = here instanceof HTMLInputElement ? here.type : here instanceof HTMLSelectElement ? "select" : "";
    if (dir === "left" || dir === "right") {
      if (adjust(here, kind, dir === "right" ? 1 : -1, false)) return true;
    }
    const to = moveFocus(list.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })), list.indexOf(here), dir);
    if (list[to] && list[to] !== here) {
      setCursor(list[to]!);
      opts.sounds.tick();
    }
    return true;
  };

  /** Left/right on a slider or drop-down changes its value; true when it did (or the control owns the key). */
  const adjust = (el: HTMLElement, kind: string, dir: -1 | 1, wrap: boolean): boolean => {
    if (el instanceof HTMLInputElement && kind === "range") {
      const next = stepValue(Number(el.value), Number(el.min), Number(el.max), Number(el.step) || 1, dir);
      if (next !== Number(el.value)) {
        el.value = String(next);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        opts.sounds.tick();
      }
      return true;
    }
    if (el instanceof HTMLSelectElement) {
      const next = stepOption(el.selectedIndex, el.options.length, dir, wrap);
      if (next !== el.selectedIndex) {
        el.selectedIndex = next;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        opts.sounds.tick();
      }
      return true;
    }
    return kind === "text"; // the caret moves
  };

  const pick = (scope = activeScope()) => {
    if (!scope) return false;
    const here = live(scope, items(scope));
    if (!here) return move("down");
    if (here instanceof HTMLSelectElement) return adjust(here, "select", 1, true);
    if (here instanceof HTMLInputElement && here.type === "text") return move("down");
    if (here instanceof HTMLInputElement && here.type === "range") return true;
    here.click(); // buttons, check boxes and color dots; the click listener plays the pop
    return true;
  };

  addEventListener("keydown", (e) => {
    if (opts.paused() || e.ctrlKey || e.metaKey || e.altKey || document.getElementById("welcome")) return;
    if (e.target instanceof HTMLElement && e.target.id === "chatinput") return;
    const dir = KEY_DIR[e.code];
    const typing = e.target instanceof HTMLInputElement && e.target.type === "text";
    // Left/right belong to the caret in a text box.
    const handled = dir && !(typing && (dir === "left" || dir === "right")) ? move(dir) : e.code === "Enter" && !e.repeat ? pick() : false;
    if (handled) e.preventDefault();
  });

  // Mouse and keyboard picks both end up as clicks: one place for the pop.
  document.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>("button, #colors span, input[type=checkbox]") : null;
    if (t && (t.closest("#panel, #settingsmenu") || t.id === "gear") && !(t as HTMLButtonElement).disabled) opts.sounds.pop();
  });
  document.addEventListener("pointerover", (e) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>(ITEM) : null;
    if (t && t !== cur && t.closest("#panel, #settingsmenu") && !(e.relatedTarget instanceof Node && t.contains(e.relatedTarget))) opts.sounds.tick();
  });
  // A mouse press hands the cursor back to the mouse.
  addEventListener("pointerdown", () => setCursor(null));

  /** The pad cursor is on the lobby panel: A and B belong to it, not to play. */
  const inLobby = () => !!cur && !!cur.closest("#lobby") && curScope === lobbyScope() && visible(cur);
  /** A or B used on the lobby panel, held until released so it can't turn into a jump or dive. */
  let lobbyButtonHeld = false;

  // Gamepad: D-pad moves (holding repeats), A picks, B backs out.
  // In the room (no menu up) the D-pad moves a cursor onto the lobby panel; A picks there, B lets go.
  const down = new Set<number>();
  const repeatAt = new Map<number, number>();
  setInterval(() => {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
    const now = performance.now();
    const blocked = opts.paused() || !!document.getElementById("welcome");
    const menu = activeScope();
    const lobby = menu ? null : lobbyScope();
    // Walking off with the left stick lets go of the lobby cursor, so A is a jump again.
    if (inLobby() && Math.hypot(pad?.axes[0] ?? 0, pad?.axes[1] ?? 0) > 0.5) setCursor(null);
    if (lobbyButtonHeld && !pad?.buttons[PAD.a]?.pressed && !pad?.buttons[PAD.b]?.pressed) lobbyButtonHeld = false;
    for (const [name, i] of Object.entries(PAD)) {
      const pressed = pad?.buttons[i]?.pressed === true;
      const was = down.has(i);
      if (pressed) down.add(i);
      else down.delete(i);
      const repeat = pressed && was && (name === "up" || name === "down" || name === "left" || name === "right") && now >= (repeatAt.get(i) ?? Infinity);
      if (!pressed || (was && !repeat) || blocked) continue;
      if (!was) repeatAt.set(i, now + 400);
      else repeatAt.set(i, now + 110);
      if (!menu && lobby) {
        // The lobby panel: only once the D-pad put the cursor there, so A still jumps otherwise.
        if (name === "a" || name === "b") {
          if (!inLobby()) continue;
          lobbyButtonHeld = true;
          const here = cur!;
          setCursor(null);
          if (name === "a") {
            here.click();
            opts.sounds.pop();
          }
        } else move(name as Dir, lobby);
        continue;
      }
      if (name === "a") pick();
      else if (name === "b") {
        if (menu?.id === "settingsmenu") opts.back();
      } else move(name as Dir);
    }
  }, 50);

  return {
    /** True while the pad's A / B belong to the lobby panel cursor: play should not jump or dive on them. */
    holdsPadButtons: () => inLobby() || lobbyButtonHeld,
  };
}
