import { Client, type Room } from "colyseus.js";
import {
  HATS,
  MAX_PLAYERS,
  MAPS,
  suggestMapId,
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

/** Room id lives in the URL hash so a copied link is the invite. */
const roomIdFromUrl = () => new URLSearchParams(location.hash.slice(1)).get("room");
const linkFor = (roomId: string) => `${location.origin}${location.pathname}#room=${encodeURIComponent(roomId)}`;

function esc(s: string) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

/** Show the join/create form; resolves with a connected room. Errors are shown in the form. */
export function enterRoom(client: Client): Promise<Room> {
  const roomId = roomIdFromUrl();
  let color: string = PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]!;
  panel.style.display = "block";
  panel.innerHTML = `
    <h2>${roomId ? "Join room" : "Create a room"}</h2>
    <label>Nickname <input type="text" id="nick" maxlength="16" /></label>
    <div id="colors">${PLAYER_COLORS.map((c) => `<span data-c="${c}" style="background:${c}"></span>`).join("")}</div>
    <label>Hat <select id="hat">${HATS.map((h) => `<option>${h}</option>`).join("")}</select></label>
    <button id="go">${roomId ? "Join" : "Create room"}</button>
    <div id="error"></div>`;
  const nick = panel.querySelector<HTMLInputElement>("#nick")!;
  const err = panel.querySelector<HTMLElement>("#error")!;
  const paint = () =>
    panel.querySelectorAll<HTMLElement>("#colors span").forEach((el) => el.classList.toggle("sel", el.dataset.c === color));
  panel.querySelectorAll<HTMLElement>("#colors span").forEach((el) =>
    el.addEventListener("click", () => {
      color = el.dataset.c!;
      paint();
    }),
  );
  paint();

  return new Promise((resolve) => {
    const go = panel.querySelector<HTMLButtonElement>("#go")!;
    go.addEventListener("click", async () => {
      const options: JoinOptions = { nickname: nick.value, color, hat: panel.querySelector<HTMLSelectElement>("#hat")!.value };
      go.disabled = true;
      err.textContent = "";
      try {
        const room = roomId ? await client.joinById(roomId, options) : await client.create("game", options);
        if (!roomId) history.replaceState(null, "", linkFor(room.roomId));
        panel.style.display = "none";
        resolve(room);
      } catch (e) {
        err.textContent = describeError(e, !!roomId);
        go.disabled = false;
      }
    });
  });
}

function describeError(e: unknown, joining: boolean): string {
  const msg = String((e as { message?: string })?.message ?? e);
  if (/locked|full|maxClients/i.test(msg)) return `This room is full (${MAX_PLAYERS} players max).`;
  if (/not found|invalid|no rooms|room id/i.test(msg)) return "That room doesn't exist (the link may be old or wrong).";
  if (/connect|network|fetch|websocket/i.test(msg)) return "Could not reach the game server.";
  return joining ? `Could not join: ${msg}` : `Could not create room: ${msg}`;
}

/** Live lobby list, link copy button, and host-only round length control. */
export function renderLobby(room: Room, players: Map<string, LobbyPlayer>) {
  const state = room.state as { hostId: string; roundSeconds: number; mapId: string; phase: string; roundsPlayed: number; powerups: boolean };
  const me = room.sessionId;
  lobby.style.display = "block";
  lobby.innerHTML = `
    <b id="title">Lobby</b> (<span id="count"></span>/${MAX_PLAYERS})
    <ul id="list"></ul>
    <button id="copy">Copy invite link</button>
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
