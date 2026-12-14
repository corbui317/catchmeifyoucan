import { getBindings, keyMatches } from "./input/bindings";
import type { Room } from "colyseus.js";
import { MAX_CHAT_LENGTH, QUICK_CHATS, wheelSlot } from "@catchme/shared";

interface ChatLine {
  nickname: string;
  color: string;
  text: string;
  spectator: boolean;
  /** A room announcement (e.g. a dashboard change): the text alone, no sender. */
  system?: boolean;
}

const MAX_LINES = 8;

/**
 * Chat log, Enter-to-type box for keyboards, and a quick-chat wheel for gamepads.
 * The server decides who hears what; this only displays what arrives.
 */
export function setupChat(room: Room, opts: { blocked: () => boolean } = { blocked: () => false }) {
  const log = document.getElementById("chatlog")!;
  const box = document.getElementById("chatinput") as HTMLInputElement;
  const wheelEl = document.getElementById("wheel")!;
  box.maxLength = MAX_CHAT_LENGTH;

  room.onMessage("chat", (m: ChatLine) => {
    const line = document.createElement("div");
    if (m.spectator) line.className = "spec";
    if (m.system) {
      line.className = "sys";
      line.textContent = m.text;
      log.append(line);
      while (log.children.length > MAX_LINES) log.firstChild!.remove();
      return;
    }
    const name = document.createElement("b");
    name.style.color = m.color; // nickname in the sender's color
    name.textContent = `${m.nickname}${m.spectator ? " (spectating)" : ""}: `;
    line.append(name, document.createTextNode(m.text));
    log.append(line);
    while (log.children.length > MAX_LINES) log.firstChild!.remove();
  });

  addEventListener("keydown", (e) => {
    if (e.target === box) {
      if (e.code === "Enter" || e.code === "NumpadEnter") {
        const text = box.value.trim();
        if (text) room.send("chat", { text });
        close();
      } else if (e.code === "Escape") close();
      e.stopPropagation();
    } else if (keyMatches(getBindings(), "chat", e.code) && !opts.blocked() && !(e.target instanceof HTMLInputElement) && !document.body.classList.contains("hide-chat")) {
      document.exitPointerLock?.();
      box.style.display = "block";
      box.focus();
      e.preventDefault();
    }
  });
  const close = () => {
    box.value = "";
    box.style.display = "none";
    box.blur();
  };

  wheelEl.innerHTML = QUICK_CHATS.map((t, i) => {
    const a = (i / QUICK_CHATS.length) * 2 * Math.PI;
    return `<span style="left:${50 + 38 * Math.sin(a)}%;top:${50 - 38 * Math.cos(a)}%">${t}</span>`;
  }).join("");
  const items = Array.from(wheelEl.children) as HTMLElement[];
  let open = false;
  let slot = -1;

  return {
    /** Feed once per tick; returns true while the wheel is open (so the caller can hold movement). */
    wheel(held: boolean, x: number, y: number): boolean {
      if (held) {
        open = true;
        slot = wheelSlot(x, y, QUICK_CHATS.length);
        items.forEach((el, i) => el.classList.toggle("sel", i === slot));
      } else if (open) {
        if (slot >= 0) room.send("chat", { quick: slot });
        open = false;
        slot = -1;
      }
      wheelEl.style.display = open ? "block" : "none";
      return open;
    },
  };
}
