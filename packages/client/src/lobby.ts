import { Client, type Room } from "colyseus.js";
import { skipWelcomeNextLoad } from "./welcome-rules";
import {
  HATS,
  MAX_PLAYERS,
  MAPS,
  suggestMapId,
  normalizeRoomCode,
  MIN_PLAYERS,
  PLAYER_COLORS,
  type JoinOptions,
} from "@catchme/shared";

const panel = document.getElementById("panel")!;
const lobby = document.getElementById("lobby")!;

export interface LobbyPlayer {
  nickname: string;
  color: string;
  hat: string;
  score: number;
  lastRoundScore: number;
}

/** Room code lives in the URL hash so a copied link is the invite. */
const roomIdFromUrl = () => new URLSearchParams(location.hash.slice(1)).get("room");
const linkFor = (roomId: string) => `${location.origin}${location.pathname}#room=${encodeURIComponent(roomId)}`;

const PROFILE_KEY = "catchme.profile";

/** Nickname, color and hat remembered in this browser. */
function loadProfile(): JoinOptions {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "{}") as JoinOptions;
    return { nickname: String(p.nickname ?? ""), color: p.color, hat: p.hat };
  } catch {
    return {};
  }
}
function saveProfile(p: JoinOptions) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* private mode: nothing to remember */
  }
}

/** Replay the wobble animation on an element (color dot or hat picker) when it is picked. */
function wobble(el: HTMLElement) {
  el.classList.remove("wobble");
  void el.offsetWidth;
  el.classList.add("wobble");
}

function esc(s: string) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

/** Show the start menu (profile, Host game, Join game); resolves with a connected room. Errors are shown in the menu. */
export function enterRoom(client: Client): Promise<Room> {
  const saved = loadProfile();
  let color: string = (PLAYER_COLORS as readonly string[]).includes(saved.color ?? "")
    ? saved.color!
    : PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]!;
  const invite = roomIdFromUrl();
  panel.style.display = "block";
  panel.innerHTML = `
    <h2>Catch me if you can</h2>
    <label>Nickname <input type="text" id="nick" maxlength="16" /></label>
    <div id="colors">${PLAYER_COLORS.map((c) => `<span data-c="${c}" style="background:${c}"></span>`).join("")}</div>
    <label>Hat <select id="hat">${HATS.map((h) => `<option>${h}</option>`).join("")}</select></label>
    <button id="host">Host game</button>
    <label>Room code or invite link <input type="text" id="code" autocomplete="off" spellcheck="false" /></label>
    <button id="join">Join game</button>
    <div id="error"></div>`;
  const nick = panel.querySelector<HTMLInputElement>("#nick")!;
  const hat = panel.querySelector<HTMLSelectElement>("#hat")!;
  const codeInput = panel.querySelector<HTMLInputElement>("#code")!;
  const err = panel.querySelector<HTMLElement>("#error")!;
  nick.value = saved.nickname ?? "";
  if ((HATS as readonly string[]).includes(saved.hat ?? "")) hat.value = saved.hat!;
  if (invite) codeInput.value = normalizeRoomCode(invite) ?? invite;
  const paint = () =>
    panel.querySelectorAll<HTMLElement>("#colors span").forEach((el) => el.classList.toggle("sel", el.dataset.c === color));
  // Remember the profile as soon as it changes, not only once Host or Join is pressed.
  const remember = () => saveProfile({ nickname: nick.value, color, hat: hat.value });
  panel.querySelectorAll<HTMLElement>("#colors span").forEach((el) =>
    el.addEventListener("click", () => {
      color = el.dataset.c!;
      paint();
      wobble(el);
      remember();
    }),
  );
  nick.addEventListener("input", remember);
  hat.addEventListener("change", () => {
    remember();
    wobble(hat);
  });
  paint();

  return new Promise((resolve) => {
    const hostBtn = panel.querySelector<HTMLButtonElement>("#host")!;
    const joinBtn = panel.querySelector<HTMLButtonElement>("#join")!;
    const run = async (joinCode: string | null) => {
      const options: JoinOptions = { nickname: nick.value, color, hat: hat.value };
      saveProfile(options);
      hostBtn.disabled = joinBtn.disabled = true;
      err.textContent = "";
      try {
        const room = joinCode ? await client.joinById(joinCode, options) : await client.create("game", options);
        history.replaceState(null, "", `${location.pathname}${location.search}#room=${encodeURIComponent(room.roomId)}`);
        panel.style.display = "none";
        resolve(room);
      } catch (e) {
        err.textContent = describeError(e, !!joinCode);
        hostBtn.disabled = joinBtn.disabled = false;
      }
    };
    hostBtn.addEventListener("click", () => void run(null));
    joinBtn.addEventListener("click", () => {
      const code = normalizeRoomCode(codeInput.value);
      if (!code) {
        err.textContent = "That isn't a room code. Codes are 6 letters, or paste the invite link.";
        return;
      }
      void run(code);
    });
  });
}

function describeError(e: unknown, joining: boolean): string {
  const msg = String((e as { message?: string })?.message ?? e);
  if (/too many tries/i.test(msg)) return "Too many tries, wait a moment and try again.";
  if (/locked|full|maxClients/i.test(msg)) return `This room is full (${MAX_PLAYERS} players max).`;
  if (/not found|invalid|no rooms|room id/i.test(msg)) return "No such room. Check the code, or the room may have closed.";
  if (/connect|network|fetch|websocket/i.test(msg)) return "Could not reach the game server.";
  return joining ? `Could not join: ${msg}` : `Could not host a game: ${msg}`;
}

/** Live lobby list, link copy button, and host-only round length control. */
export function renderLobby(room: Room, players: Map<string, LobbyPlayer>) {
  const state = room.state as { hostId: string; roundSeconds: number; mapId: string; phase: string; roundsPlayed: number; powerups: boolean };
  const me = room.sessionId;
  lobby.style.display = "block";
  lobby.innerHTML = `
    <b id="title">Lobby</b> (<span id="count"></span>/${MAX_PLAYERS})
    <ul id="list"></ul>
    <div id="invite">Room code <b id="roomcode">${esc(room.roomId)}</b></div>
    <button id="copy">Copy invite link</button>
    <button id="leave">Leave room</button>
    <div id="settings"></div>
    <button id="start">Start round</button>
    <div id="hint"></div>`;
  lobby.querySelector("#copy")!.addEventListener("click", async (ev) => {
    const btn = ev.target as HTMLButtonElement;
    try {
      await navigator.clipboard.writeText(linkFor(room.roomId));
      btn.textContent = "Copied!";
    } catch {
      prompt("Copy this link", linkFor(room.roomId));
    }
  });
  lobby.querySelector("#start")!.addEventListener("click", () => room.send("start"));
  // Reloading rebuilds the whole game view (renderer, listeners, input) from scratch, which is safer than
  // tearing it down by hand. The server hands host to the next player when the socket closes.
  lobby.querySelector("#leave")!.addEventListener("click", async () => {
    history.replaceState(null, "", location.pathname + location.search);
    skipWelcomeNextLoad(sessionStorage); // the reload goes straight to the start menu
    try {
      await room.leave();
    } finally {
      location.reload();
    }
  });

  const refresh = () => {
    const isHost = state.hostId === me;
    lobby.querySelector("#count")!.textContent = String(players.size);
    // Once a round has been played the lobby doubles as the scoreboard, best score first.
    const scored = state.roundsPlayed > 0;
    lobby.querySelector("#title")!.textContent = scored ? `Scoreboard (after round ${state.roundsPlayed})` : "Lobby";
    const rows = [...players.entries()];
    if (scored) rows.sort((a, b) => b[1].score - a[1].score);
    lobby.querySelector("#list")!.innerHTML = rows
      .map(
        ([id, p]) =>
          `<li><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.nickname)}${p.hat !== "none" ? ` (${esc(p.hat)})` : ""}${id === state.hostId ? " ★host" : ""}${id === me ? " (you)" : ""}${scored ? ` — <b>${p.score}</b> pts${p.lastRoundScore ? ` (+${p.lastRoundScore})` : ""}` : ""}</li>`,
      )
      .join("");
    // Settings live on the dashboard in the lobby room; here only a summary and, for the host, a pointer.
    const suggested = suggestMapId(players.size, Object.keys(MAPS));
    const hint = isHost && suggested !== state.mapId ? ` Suggested for ${players.size} players: ${MAPS[suggested]?.name}.` : "";
    lobby.querySelector("#settings")!.textContent = `${MAPS[state.mapId]?.name ?? state.mapId}, ${state.roundSeconds}s, power-ups ${state.powerups ? "on" : "off"}. Settings are on the dashboard (F / Y).${hint}`;
    const idle = state.phase === "lobby" || state.phase === "ended";
    lobby.style.display = idle ? "block" : "none"; // out of the way during a round
    const start = lobby.querySelector<HTMLButtonElement>("#start")!;
    start.textContent = scored ? "Next round" : "Start round";
    start.toggleAttribute("hidden", !isHost);
    start.disabled = players.size < MIN_PLAYERS;
    lobby.querySelector("#hint")!.textContent = players.size < MIN_PLAYERS ? `Need at least ${MIN_PLAYERS} players.` : "";
  };
  return refresh;
}
