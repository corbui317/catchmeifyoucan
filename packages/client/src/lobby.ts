import { Client, type Room } from "colyseus.js";
import { skipWelcomeNextLoad } from "./welcome-rules";
import { getBindings, getLastDevice } from "./input/bindings";
import { interactHint } from "./hud-rules";
import { panelShown, panelView } from "./lobby-panel-rules";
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
export function enterRoom(client: Client, sfx?: { boing(): void }): Promise<Room> {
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
  const showError = (text: string) => {
    err.textContent = text;
    if (text) sfx?.boing();
  };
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
        showError(describeError(e, !!joinCode));
        hostBtn.disabled = joinBtn.disabled = false;
      }
    };
    hostBtn.addEventListener("click", () => void run(null));
    joinBtn.addEventListener("click", () => {
      const code = normalizeRoomCode(codeInput.value);
      if (!code) {
        showError("That isn't a room code. Codes are 6 letters, or paste the invite link.");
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

/** What the settings menu's Room tab needs: code, invite link and a Leave action. */
export function roomInfo(room: Room) {
  return {
    code: room.roomId,
    inviteLink: linkFor(room.roomId),
    // Reloading rebuilds the whole game view (renderer, listeners, input) from scratch, which is safer than
    // tearing it down by hand. The server hands host to the next player when the socket closes.
    async leave() {
      history.replaceState(null, "", location.pathname + location.search);
      skipWelcomeNextLoad(sessionStorage); // the reload goes straight to the start menu
      try {
        await room.leave();
      } finally {
        location.reload();
      }
    },
  };
}

export interface LobbyPanelOptions {
  /** Is the panel slid away to its tab right now (saved in the settings). */
  collapsed(): boolean;
  setCollapsed(c: boolean): void;
}

/** Live lobby list and host-only Start round button; collapses to a tab on the right edge. */
export function renderLobby(room: Room, players: Map<string, LobbyPlayer>, opts: LobbyPanelOptions) {
  const state = room.state as { hostId: string; roundSeconds: number; mapId: string; phase: string; roundsPlayed: number; powerups: boolean };
  const me = room.sessionId;
  lobby.innerHTML = `
    <button id="lobbytab" class="toon-button" title="Show the lobby (L)"></button>
    <div id="lobbybody" class="lobby-body">
      <button id="lobbytitle" class="lobby-title" title="Hide the lobby (L)"><span id="lobbyarrow"></span><b id="title"></b></button>
      <div id="subtitle" class="lobby-sub"></div>
      <ul id="list"></ul>
      <dl id="settings"></dl>
      <div id="dashhint" class="lobby-note"></div>
      <div id="suggest" class="lobby-note"></div>
      <button id="start">Start round</button>
      <div id="hint"></div>
    </div>`;
  const q = <T extends HTMLElement>(sel: string) => lobby.querySelector<T>(sel)!;
  lobby.querySelector("#start")!.addEventListener("click", () => room.send("start"));
  const toggle = () => {
    if (!panelShown(state.phase)) return; // the panel is hidden during a round: leave its saved state alone
    opts.setCollapsed(!opts.collapsed());
    refresh();
  };
  q("#lobbytab").addEventListener("click", toggle);
  q("#lobbytitle").addEventListener("click", toggle);
  const refresh = () => {
    const suggested = suggestMapId(players.size, Object.keys(MAPS));
    const view = panelView({
      players: [...players.entries()].map(([id, p]) => ({ id, ...p })),
      hostId: state.hostId,
      meId: me,
      roundsPlayed: state.roundsPlayed,
      maxPlayers: MAX_PLAYERS,
      minPlayers: MIN_PLAYERS,
      mapName: MAPS[state.mapId]?.name ?? state.mapId,
      roundSeconds: state.roundSeconds,
      powerups: state.powerups,
      collapsed: opts.collapsed(),
      interactKey: interactHint(getBindings(), getLastDevice()),
      suggestedMapName: suggested !== state.mapId ? MAPS[suggested]?.name : undefined,
    });
    lobby.classList.toggle("collapsed", view.collapsed);
    q("#lobbytab").textContent = view.tabLabel;
    q("#lobbytab").setAttribute("aria-label", `Show ${view.title}`);
    q("#lobbyarrow").textContent = view.arrow;
    q("#title").textContent = view.title;
    q("#subtitle").textContent = view.subtitle;
    q("#subtitle").toggleAttribute("hidden", !view.subtitle);
    q("#list").innerHTML = view.rows
      .map(
        (r) =>
          `<li><span class="dot" style="background:${esc(r.color)}"></span><span class="pname">${esc(r.name)}</span>${r.badges
            .map((b) => `<span class="badge ${b.kind}" title="${esc(b.title)}">${esc(b.icon)}</span>`)
            .join("")}${r.score ? `<span class="pts"><b>${r.score.total}</b> pts${r.score.gain ? ` <i>+${r.score.gain}</i>` : ""}</span>` : ""}</li>`,
      )
      .join("");
    q("#settings").innerHTML = view.settings.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join("");
    q("#dashhint").textContent = view.dashboardHint ?? "";
    q("#dashhint").toggleAttribute("hidden", !view.dashboardHint);
    q("#suggest").textContent = view.suggestion ?? "";
    q("#suggest").toggleAttribute("hidden", !view.suggestion);
    lobby.style.display = panelShown(state.phase) ? "block" : "none"; // out of the way during a round
    const start = q<HTMLButtonElement>("#start");
    start.textContent = view.startLabel;
    start.toggleAttribute("hidden", !view.showStart);
    start.disabled = view.startDisabled;
    q("#hint").textContent = view.needMore ?? "";
    q("#hint").toggleAttribute("hidden", !view.needMore);
  };
  return { refresh, toggle };
}
