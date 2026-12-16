import "./theme.css";
import * as THREE from "three";
import { Client, getStateCallbacks } from "colyseus.js";
import {
  COURSE_BUTTON, HATS, LOBBY_MAP, PLAYER_STATE_KEYS, SnapshotBuffer, TICK_DT, TUNING, createPlayerState, getMap, surfaceHeight, type MapDef,
  PLAYER_RADIUS, type Hat, type PlayerState, type Vec3,
  hiddenBySmoke, smokeLanding,
} from "@catchme/shared";
import { GamepadSource, getBindings, keyMatches, getLastDevice, InputManager, KeyboardMouseSource, setBindings } from "./input";
import { OrbitCamera } from "./camera/orbit";
import { mapBlockers } from "./camera/blockers";
import { buildMapMeshes, CAMERA_FAR, disposeMapMeshes } from "./map-view";
import { buildScenery } from "./scenery";
import { renderRoundHud } from "./round-hud";
import { AudioEngine } from "./audio/engine";
import { AudioDirector } from "./audio/director";
import { loadSettings, type Settings } from "./settings/settings";
import { qualityPlan } from "./video-quality";
import { ReleaseGate } from "./input/release-gate";
import { SwitchableMsaa } from "./msaa";
import { mountSettingsMenu } from "./settings/settings-menu";
import { mountMenuNav } from "./menu-nav";
import { DustView } from "./dust-view";
import { shouldEmitDust } from "./dust";
import { createCharacter, installGltfCharacter, type CharacterVisual } from "./character-provider";
import { CHARACTER_HEIGHT } from "./character";
import { advancePhase, computePose } from "./pose";
import { setupChat } from "./chat";
import { SpectateTracker, isSpectating } from "./spectate";
import { drawCompass, setCompassVisible } from "./compass";
import { fadeToward, glowAnchor, glowOpacity, showThreatGlow, threatGlow } from "./threat-glow";
import { ITEM_LABELS, POWER_UP_COLORS, POWER_UP_LABELS, controlsHint, interactHint, spectateHint, compassIcons, inRound, itemSlot, powerUpRing, showCharacter, showCompass, showCrosshair, staminaRing } from "./hud-rules";
import { courseFinishGain, positionalGain } from "./audio/mix";
import { ShotTracers } from "./shot-tracers";
import { SmokeView, ThrowArc } from "./smoke-view";
import { PadView, type PadInfo } from "./pad-view";
import { CourseButtonView } from "./course-button-view";
import { PowerHalo } from "./power-halo";
import { OwnPlayer, movementFrozen } from "./own-player";
import { LobbyBoard } from "./lobby-board";
import { LobbyDashboardProp } from "./lobby-dashboard";
import { setupDashboard } from "./dashboard";
import { nearDashboard, nextDashboardOpen } from "./dashboard-rules";
import { consumeSkipWelcome } from "./welcome-rules";
import { startWelcome } from "./welcome";
import { enterRoom, renderLobby, roomInfo, type LobbyPlayer } from "./lobby";
import { defaultServerUrl } from "./server-url";

const hud = document.getElementById("hud")!;
const threatEl = document.getElementById("threat")!;
let threatShown = 0;
const staminaBar = document.getElementById("stamina")!;
const powerBar = document.getElementById("powerup")!;
const powerIcon = document.getElementById("powericon")!;
const itemSlotEl = document.getElementById("itemslot")!;
const crosshairEl = document.getElementById("crosshair")!;

// Browsers only allow audio after a user gesture.
const audio = new AudioEngine();
const audioDirector = new AudioDirector(audio);
for (const ev of ["pointerdown", "keydown", "gamepadconnected"]) addEventListener(ev, () => audio.unlock());

// --- scene ---
const savedSettings = loadSettings(localStorage);
let settingsNow: Settings = savedSettings;
// No built-in antialiasing: it can't change after the canvas is made, so SwitchableMsaa does it instead.
const renderer = new THREE.WebGLRenderer({ antialias: false });
const msaa = new SwitchableMsaa(renderer);
renderer.setPixelRatio(qualityPlan(savedSettings.video.quality, devicePixelRatio).pixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
audio.setAudio(savedSettings.audio);
setBindings(savedSettings.keybindings);
const fpsEl = document.getElementById("fps")!;
// Esc and mouse-lock loss belong to the chat box and the dashboard first, then to settings.
let dashboardOpen = () => false;
// The welcome screen takes any key or button (Esc and Start too) to enter, so settings waits until it is passed,
// and, when a pad button entered, until that button is let go.
let welcomeWaiting = true;
let padHeldFromWelcome = false;
const anyPadButton = () => Array.from(navigator.getGamepads?.() ?? []).some((p) => p?.buttons.some((b) => b.pressed));
function welcomeHoldsInput() {
  if (padHeldFromWelcome && !anyPadButton()) padHeldFromWelcome = false;
  return welcomeWaiting || padHeldFromWelcome;
}
const settingsMenu = mountSettingsMenu({
  settings: savedSettings,
  onChange: (s) => {
    settingsNow = s;
    setBindings(s.keybindings);
    audio.setAudio(s.audio);
    applyVideo(s);
  },
  busy: () => dashboardOpen() || document.activeElement?.id === "chatinput" || welcomeHoldsInput(),
  gameSurface: renderer.domElement,
});

const menuNav = mountMenuNav({ sounds: audio, back: () => settingsMenu.close(), paused: () => settingsMenu.capturing });

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b8e8);
const camera = new THREE.PerspectiveCamera(savedSettings.video.fov, innerWidth / innerHeight, 0.1, CAMERA_FAR);

const orbit = new OrbitCamera();
/** The selected map; replaced by applyMap when the host picks another. */
let currentMap: MapDef = getMap("");
let mapMeshes: THREE.Object3D | undefined;
let sceneryMeshes: THREE.Object3D | undefined;
/** Hooks run after the map changes (prediction etc. register here). */
const onMapChange: Array<(map: MapDef) => void> = [];

function addScenery() {
  if (sceneryMeshes) {
    scene.remove(sceneryMeshes);
    disposeMapMeshes(sceneryMeshes);
  }
  sceneryMeshes = buildScenery(currentMap, qualityPlan(settingsNow.video.quality, devicePixelRatio).sceneryDensity);
  scene.add(sceneryMeshes);
}
let shownQuality = savedSettings.video.quality;
/** Apply the Video and Interface settings now, without a reload. */
function applyVideo(s: Settings) {
  camera.fov = s.video.fov;
  camera.updateProjectionMatrix();
  fpsEl.style.display = s.video.showFps ? "block" : "none";
  document.body.classList.toggle("hide-chat", s.interface.hideChat);
  dust.enabled = qualityPlan(s.video.quality, devicePixelRatio).dust;
  msaa.enabled = qualityPlan(s.video.quality, devicePixelRatio).antialias;
  if (s.video.quality !== shownQuality) {
    shownQuality = s.video.quality;
    renderer.setPixelRatio(qualityPlan(shownQuality, devicePixelRatio).pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
    addScenery();
  }
}

/** Swap meshes and camera blockers to `map`, freeing the old meshes. Does nothing if `map` is already shown. */
function applyMap(map: MapDef) {
  if (mapMeshes && map === currentMap) return;
  currentMap = map;
  orbit.colliders = mapBlockers(map);
  if (mapMeshes) {
    scene.remove(mapMeshes);
    disposeMapMeshes(mapMeshes);
  }
  mapMeshes = buildMapMeshes(map);
  scene.add(mapMeshes);
  addScenery();
  for (const f of onMapChange) f(map);
}

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(10, 20, 5);
scene.add(sun);

const dust = new DustView(scene);
applyVideo(savedSettings);
applyMap(LOBBY_MAP);
const board = new LobbyBoard();
scene.add(board.root);
const dashProp = new LobbyDashboardProp();
scene.add(dashProp.root);

addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// --- players ---
interface Remote {
  character: CharacterVisual;
  net: { role: string; caught: boolean; dive: number; slide: number; climb: number; faceX: number; faceZ: number; nickname: string; color: string; doubleJump: number; glide: number; invulnerable: number; powerUp: string; powerUpLeft: number; item: string; stun: number };
  halo: PowerHalo;
  buffer: SnapshotBuffer;
  /** Last rendered position, to derive speed for animation. */
  last: { x: number; y: number; z: number } | null;
  phase: number;
  yaw: number;
}
const players = new Map<string, Remote>();
const aimDir = new THREE.Vector3();
let frameUse = false;


// --- networking ---
const serverUrl = import.meta.env.VITE_SERVER_URL ?? defaultServerUrl(location);
let seq = 0;
const kbm = new KeyboardMouseSource(renderer.domElement);
const gamepad = new GamepadSource();
kbm.controls = gamepad.controls = () => settingsNow.controls;
const input = new InputManager([kbm, gamepad]);

/** `?latency=100` delays every message each way by that many ms, to feel what prediction hides. */
const fakeLatency = Number(new URLSearchParams(location.search).get("latency") ?? 0) || 0;
const delayed = (fn: () => void) => (fakeLatency > 0 ? setTimeout(fn, fakeLatency) : fn());

type NetPlayer = PlayerState & { lastSeq: number };
const readState = (p: NetPlayer): PlayerState =>
  createPlayerState(Object.fromEntries(PLAYER_STATE_KEYS.map((k) => [k, p[k]])) as Partial<PlayerState>);

async function main() {
  // A developer-added public/models/character.glb loads while the player fills in the join form;
  // without one the code-built model stays. Characters are only made once both are done.
  const client = new Client(serverUrl);
  // Welcome screen first (not after Leave room); the stadium flyover keeps running behind the start menu.
  const showWelcome = !consumeSkipWelcome(sessionStorage);
  if (showWelcome) hud.textContent = "";
  const welcome = startWelcome({ renderer, msaa, scene, camera, audio, show: showWelcome });
  await welcome.entered;
  welcomeWaiting = false;
  padHeldFromWelcome = anyPadButton();
  if (showWelcome) document.getElementById("panel")!.classList.add("spring-in");
  const [, room] = await Promise.all([installGltfCharacter(), enterRoom(client, audio)]);
  // Schema is reflected from the server; keep client-side typing loose for now.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const $: any = getStateCallbacks(room as any);
  const myId = room.sessionId;
  hud.textContent = controlsHint(false, getBindings(), getLastDevice());
  const lobbyPlayers = new Map<string, LobbyPlayer>();
  const lobbyPanel = renderLobby(room, lobbyPlayers, {
    collapsed: () => settingsNow.interface.lobbyCollapsed,
    setCollapsed: (c) => settingsMenu.patchInterface({ lobbyCollapsed: c }),
  });
  const refreshLobby = lobbyPanel.refresh;
  addEventListener("keydown", (e) => {
    if (e.repeat || !keyMatches(getBindings(), "toggleLobby", e.code)) return;
    const t = e.target;
    const typing = (t instanceof HTMLInputElement && !["range", "checkbox", "radio", "button", "color"].includes(t.type)) || t instanceof HTMLTextAreaElement;
    if (typing || settingsMenu.open || dash.open || welcomeHoldsInput()) return;
    lobbyPanel.toggle();
  });
  const dash = setupDashboard(room);
  dashboardOpen = () => dash.open;
  settingsMenu.setRoom(roomInfo(room));
  settingsMenu.armLockLoss();
  const interactEl = document.getElementById("interact")!;
  const dashClose = document.getElementById("dashclose")!;
  dash.onClose(() => dash.setOpen(false));
  addEventListener("keydown", (e) => e.code === "Escape" && dash.setOpen(false));
  let interactHeld = false;
  $(room.state).listen("hostId", refreshLobby);
  $(room.state).listen("roundSeconds", refreshLobby);
  $(room.state).listen("phase", refreshLobby);
  $(room.state).listen("roundsPlayed", refreshLobby);
  $(room.state).listen("powerups", refreshLobby);
  $(room.state).listen("roundSeconds", () => dash.refresh());
  $(room.state).listen("hostId", () => dash.refresh());
  $(room.state).listen("powerups", () => dash.refresh());
  $(room.state).listen("mapId", () => dash.refresh());
  $(room.state).odds.onChange(() => dash.refresh());

  // Ping so the server can lag-compensate catches for the chaser's view.
  room.onMessage("pong", (t: number) => room.send("latency", Math.round(performance.now() - t)));
  setInterval(() => room.send("ping", performance.now()), 2000);
  room.send("ping", performance.now());

  // `players` is undefined until the first state patch arrives, which can be after the loops start.
  // A throw inside the render loop would stop it for good, so these must not assume it exists.
  const myPlayer = () => (room.state as { players?: Map<string, { role: string; caught: boolean }> }).players?.get(myId);
  const myRole = () => myPlayer()?.role ?? "";
  /** The server ignores movement from these players, so don't predict it either. */
  const frozen = () => movementFrozen((room.state as { phase: string }).phase, myPlayer());

  // Own player: predicted locally, corrected by the server. Never write predictions into `room.state`:
  // reconciliation reads the server's values from there.
  const own = new OwnPlayer(createPlayerState(), currentMap);
  onMapChange.push((m) => own.setMap(m));
  // The lobby room whenever no round is running; the host's chosen map only during a round.
  const syncMap = () => {
    const st = room.state as { mapId: string; phase: string };
    applyMap(inRound(st.phase) ? getMap(st.mapId) : LOBBY_MAP);
    board.root.visible = !inRound(st.phase);
    dashProp.root.visible = !inRound(st.phase);
  };
  let boardKey = "";
  /** Redraw the board when something it shows changed (cheap check; called often). */
  const redrawBoard = () => {
    const rounds = (room.state as { roundsPlayed: number }).roundsPlayed;
    const list = [...lobbyPlayers.values()];
    const key = `${rounds}|${list.map((p) => `${p.nickname}:${p.color}:${p.score}:${p.lastRoundScore}`).join(",")}`;
    if (key === boardKey) return;
    boardKey = key;
    board.update(list, rounds);
  };
  setInterval(redrawBoard, 500);
  syncMap();
  $(room.state).listen("mapId", () => {
    syncMap();
    refreshLobby();
  });
  $(room.state).listen("phase", syncMap);
  $(room.state).listen("roundsPlayed", redrawBoard);

  $(room.state).players.onAdd((p: NetPlayer & LobbyPlayer & { role: string; caught: boolean; doubleJump: number; glide: number; invulnerable: number; powerUp: string; powerUpLeft: number; item: string; stun: number }, id: string) => {
    lobbyPlayers.set(id, p);
    refreshLobby();
    redrawBoard();
    const character = createCharacter(p.color, ((HATS as readonly string[]).includes(p.hat) ? p.hat : "none") as Hat);
    character.root.position.set(p.x, p.y, p.z);
    scene.add(character.root);
    const buffer = new SnapshotBuffer();
    players.set(id, { character, net: p, buffer, last: null, phase: 0, yaw: 0, halo: new PowerHalo(character.root) });
    if (id === myId) own.reset(readState(p));
    $(p).onChange(() => {
      refreshLobby();
      const snap = { ...readState(p), lastSeq: p.lastSeq };
      delayed(() => {
        if (id === myId) own.onServerState(snap, snap.lastSeq);
        else buffer.push({ t: performance.now(), x: snap.x, y: snap.y, z: snap.z });
      });
    });
  });
  $(room.state).players.onRemove((_: unknown, id: string) => {
    const r = players.get(id);
    if (r) {
      scene.remove(r.character.root);
      dust.forget(id);
      r.halo.dispose();
      r.character.dispose();
    }
    players.delete(id);
    lobbyPlayers.delete(id);
    refreshLobby();
    redrawBoard();
  });

  // Enter picks settings items, so the chat key waits until the settings box is closed.
  const chat = setupChat(room, { blocked: () => settingsMenu.open });

  // Spectating: caught runners and mid-round joiners watch a remaining player, cycling with the button.
  const spectate = new SpectateTracker();
  let spectateButton: -1 | 0 | 1 = 0;

  const releaseGate = new ReleaseGate();
  let settingsWasOpen = false;
  setInterval(() => {
    const frame = input.read();
    // A button still held from closing settings (pad A on Close) waits for release before it reaches play.
    if (settingsWasOpen && !settingsMenu.open) releaseGate.close();
    settingsWasOpen = settingsMenu.open;
    releaseGate.filter(frame);
    // Read by the e2e tests to see which actions the current bindings trigger.
    const jumpFlag = frame.jump ? "1" : "0";
    if (document.documentElement.dataset.jump !== jumpFlag) document.documentElement.dataset.jump = jumpFlag;
    spectateButton = frame.spectateCycle;
    // Holding quick-chat opens the wheel: the move stick picks, releasing sends. No movement meanwhile.
    // At the dashboard F / Y opens it (Y would otherwise open the quick-chat wheel); open, it holds you still.
    const phaseNow = (room.state as { phase: string }).phase;
    const near = nearDashboard(phaseNow, players.get(myId)?.last ?? undefined);
    const pressed = frame.interact && !interactHeld;
    interactHeld = frame.interact;
    if (settingsMenu.open) frame.interact = frame.quickChat = false;
    dash.setOpen(nextDashboardOpen(dash.open, pressed && !settingsMenu.open, near));
    interactEl.style.display = near && !dash.open ? "block" : "none";
    interactEl.textContent = `Press ${interactHint(getBindings(), getLastDevice())}: match settings`;
    dashClose.title = `Close (${interactHint(getBindings(), getLastDevice())})`;
    if (near) frame.quickChat = false;
    // Pad A / B picking on the lobby panel (D-pad cursor) must not also jump or dive.
    if (menuNav.holdsPadButtons()) frame.jump = frame.dive = false;
    if (dash.open || settingsMenu.open) {
      frame.moveX = frame.moveZ = 0;
      frame.lookDX = frame.lookDY = 0;
      frame.spectateCycle = 0;
      frame.jump = frame.dive = frame.slide = frame.sprint = frame.use = false;
    }
    if (chat.wheel(frame.quickChat, frame.moveX, frame.moveZ)) {
      frame.moveX = 0;
      frame.moveZ = 0;
    }
    orbit.look(frame.lookDX, frame.lookDY);
    const w = orbit.toWorld(frame.moveX, frame.moveZ);
    // The crosshair sits at the screen center, so the camera's forward direction is the aim.
    camera.getWorldDirection(aimDir);
    frameUse = frame.use;
    const live = { seq: ++seq, moveX: w.x, moveZ: w.z, sprint: frame.sprint, jump: frame.jump, dive: frame.dive, slide: frame.slide, use: frame.use, aimX: aimDir.x, aimY: aimDir.y, aimZ: aimDir.z };
    // Predict a frozen player standing still, but always send the real input: the server decides
    // when the freeze ends (e.g. the head start), and our view of the phase lags behind it.
    own.tick(frozen() ? { seq, moveX: 0, moveZ: 0, sprint: false, jump: false, dive: false, slide: false, use: false, aimX: 0, aimY: 0, aimZ: 0 } : live, performance.now());
    delayed(() => room.send("input", live));
  }, TICK_DT * 1000);

  const tracers = new ShotTracers(scene);
  // A pistol shot: heard by everyone (quieter the farther away), drawn as a short-lived line.
  room.onMessage("shot", (s: { from: string; a: { x: number; y: number; z: number }; b: { x: number; y: number; z: number }; hit: string; wasted: boolean }) => {
    const me = players.get(myId)?.last;
    audio.pistol(s.from === myId || !me ? 1 : positionalGain(Math.hypot(s.a.x - me.x, s.a.y - me.y, s.a.z - me.z)));
    tracers.add(s.a, s.b, performance.now() / 1000);
  });
  const smokeView = new SmokeView(scene);
  const throwArc = new ThrowArc(scene);
  const smokes = () => Array.from((room.state as unknown as { smokes?: Iterable<{ x: number; y: number; z: number; left: number }> }).smokes ?? []);
  // A smoke bomb bursting: heard by everyone, quieter the farther away.
  room.onMessage("smoke", (s: { from: string; at: { x: number; y: number; z: number } }) => {
    const me = players.get(myId)?.last;
    audio.smoke(!me ? 1 : positionalGain(Math.hypot(s.at.x - me.x, s.at.y - me.y, s.at.z - me.z)));
  });
  // A grapple fired: the same cue for a hit (the rope stays a moment while the pull runs) and a miss (a brief flash).
  room.onMessage("grapple", (g: { from: string; a: Vec3; b: Vec3; hit: boolean }) => {
    const me = players.get(myId)?.last;
    audio.grapple(g.from === myId || !me ? 1 : positionalGain(Math.hypot(g.a.x - me.x, g.a.y - me.y, g.a.z - me.z)));
    tracers.add(g.a, g.b, performance.now() / 1000, POWER_UP_COLORS.grapple!, g.hit ? 0.9 : 0.15);
  });
  // The course's finish button: everyone sees it sink and the confetti in the presser's color, and hears the cheer.
  const courseButton = new CourseButtonView(scene);
  room.onMessage("courseButton", (m: { from: string; color: string }) => {
    const me = players.get(myId)?.last;
    audio.courseFinish(m.from === myId || !me ? 1 : courseFinishGain(Math.hypot(COURSE_BUTTON.x - me.x, COURSE_BUTTON.y - me.y, COURSE_BUTTON.z - me.z)));
    courseButton.press(m.color, matchMedia("(prefers-reduced-motion: reduce)").matches, settingsNow.video.quality);
  });
  const padView = new PadView(scene, document.getElementById("padrings")!);
  // Reused every frame, so the render loop allocates as little as possible.
  const pos = new THREE.Vector3();
  const right = new THREE.Vector3();
  const ringAt = new THREE.Vector3();
  let glowAngle = Number.NaN;
  let last = performance.now();
  let fpsFrames = 0;
  let fpsSince = last;
  renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    if (settingsNow.video.showFps) {
      fpsFrames++;
      if (now - fpsSince >= 500) {
        fpsEl.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsSince))} FPS`;
        fpsFrames = 0;
        fpsSince = now;
      }
    }
    own.decay(dt);
    const phase = (room.state as { phase: string }).phase;
    let ownStamina = 1;

    const me = players.get(myId);
    const watching = isSpectating(phase, myPlayer());
    let followed: Remote | undefined;
    let viewerId = myId;
    if (watching) {
      const id = spectate.update([...players].map(([pid, r]) => [pid, r.net] as const), spectateButton, myId);
      followed = id ? players.get(id) : undefined;
      if (id) viewerId = id;
    } else spectate.reset();
    const clouds = smokes();
    smokeView.update(clouds, now / 1000);
    // Whoever's view this is: smoke hides people inside it from anyone outside.
    const viewer = (followed ?? me)?.last;
    for (const [id, r] of players) {
      const inView = showCharacter(r.net.role, phase);
      const hidden = id !== viewerId && !!viewer && !!r.last && hiddenBySmoke(clouds, viewer, r.last);
      const visible = inView && !hidden;
      r.character.root.visible = visible;
      // Own player: prediction leads the server, so pose from it; everyone else from synced state.
      let look = { dive: r.net.dive, slide: r.net.slide, climb: r.net.climb, faceX: r.net.faceX, faceZ: r.net.faceZ };
      if (id === myId) {
        // Blend between the last two predicted ticks so 30 Hz sim looks smooth at display rate.
        const p = own.renderPosition(performance.now());
        pos.set(p.x, p.y, p.z);
        const cur = own.state;
        look = { dive: cur.dive, slide: cur.slide, climb: cur.climb, faceX: cur.faceX, faceZ: cur.faceZ };
        if (!watching) hud.textContent = controlsHint(document.pointerLockElement === renderer.domElement, getBindings(), getLastDevice());
        ownStamina = cur.stamina;
      } else {
        const s = r.buffer.sample(performance.now() - TUNING.interpolationDelayMs);
        if (!s) continue;
        pos.set(s.x, s.y, s.z);
      }
      // On a ladder the limbs follow the vertical speed instead.
      const speed = r.last && dt > 0 ? (look.climb > 0 ? Math.abs(pos.y - r.last.y) : Math.hypot(pos.x - r.last.x, pos.z - r.last.z)) / dt : 0;
      // Dust uses the own player's predicted speed: the rendered one includes easing of server corrections.
      const dustSpeed = look.climb > 0 ? 0 : id === myId ? own.horizontalSpeed() : speed;
      const airborne = look.climb === 0 && pos.y - surfaceHeight(currentMap, pos.x, pos.z, pos.y) > 0.15;
      if (r.last) {
        r.last.x = pos.x;
        r.last.y = pos.y;
        r.last.z = pos.z;
      } else r.last = { x: pos.x, y: pos.y, z: pos.z };
      r.phase = advancePhase(r.phase, speed, dt);
      if (Math.hypot(look.faceX, look.faceZ) > 0.01) r.yaw = Math.atan2(-look.faceX, -look.faceZ);
      r.character.root.position.copy(pos);
      r.character.setChaser(r.net.role === "chaser" && !r.net.caught && inRound(phase));
      const kind = r.net.invulnerable > 0 ? "invulnerable" : r.net.glide > 0 ? "glide" : "doubleJump";
      r.halo.update(visible && r.net.powerUp !== "" && !r.net.caught, now / 1000, POWER_UP_COLORS[kind]);
      r.character.setHeldItem?.(visible && !r.net.caught ? r.net.item : "");
      r.character.applyPose(computePose({ speed, airborne, dive: look.dive, slide: look.slide, climb: look.climb, caught: r.net.caught, stun: r.net.stun, phase: r.phase }), r.yaw, dt);
      dust.emit(id, visible && shouldEmitDust({ speed: dustSpeed, airborne, dive: look.dive, caught: r.net.caught }), pos, look.faceX, look.faceZ, dt);
    }
    dust.update(dt);
    courseButton.update(dt, !inRound(phase));
    tracers.update(now / 1000);
    const pads = Array.from((room.state as unknown as { pads?: Iterable<PadInfo> }).pads ?? []) as PadInfo[];
    padView.update(pads, now / 1000, camera, inRound(phase) ? TUNING.padRefillSeconds : TUNING.lobbyPadRefillSeconds);
    renderRoundHud(room.state as never, myRole(), myPlayer()?.caught ?? false);
    if (watching) {
      hud.textContent = followed
        ? `Watching ${followed.net.nickname}  (${spectateHint(getBindings(), getLastDevice())})`
        : "Nobody left to watch";
    }
    const role = myRole();
    const ring = staminaRing(role, phase, myPlayer()?.caught ?? false, ownStamina);
    const ownPos = players.get(myId)?.last;
    if (ring.visible && ownPos && !watching) {
      // Screen-space ring beside the character: project a point to its right, so it follows the orbiting camera.
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      // Level with the character's middle, just outside its collision circle.
      const p = ringAt.set(ownPos.x, ownPos.y + CHARACTER_HEIGHT * 0.55, ownPos.z).addScaledVector(right, PLAYER_RADIUS + 0.45).project(camera);
      if (p.z < 1) {
        staminaBar.style.display = "block";
        staminaBar.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
        staminaBar.style.setProperty("--p", `${ring.fraction * 100}%`);
      } else staminaBar.style.display = "none";
    } else staminaBar.style.display = "none";
    {
      // Power-up icon and timer ring, mirrored to the left of the character from the stamina ring.
      const me = myPlayer() as { powerUp?: string; powerUpLeft?: number } | undefined;
      const pr = powerUpRing(role, phase, myPlayer()?.caught ?? false, me?.powerUp ?? "", me?.powerUpLeft ?? 0);
      if (pr.visible && ownPos && !watching) {
        camera.updateMatrixWorld();
        right.setFromMatrixColumn(camera.matrixWorld, 0);
        const p = ringAt.set(ownPos.x, ownPos.y + CHARACTER_HEIGHT * 0.55, ownPos.z).addScaledVector(right, -(PLAYER_RADIUS + 0.45)).project(camera);
        if (p.z < 1) {
          const at = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
          powerBar.style.display = powerIcon.style.display = "block";
          powerBar.style.transform = powerIcon.style.transform = at;
          powerBar.style.setProperty("--p", `${pr.fraction * 100}%`);
          powerIcon.textContent = POWER_UP_LABELS[pr.type] ?? "";
        } else powerBar.style.display = powerIcon.style.display = "none";
      } else powerBar.style.display = powerIcon.style.display = "none";
    }
    {
      // Item slot (bottom-right) and the crosshair, for the player's own view only.
      const mine = myPlayer() as { item?: string } | undefined;
      const caught = myPlayer()?.caught ?? false;
      const slot = itemSlot(role, phase, caught, mine?.item ?? "");
      itemSlotEl.style.display = slot.visible && !watching ? "block" : "none";
      itemSlotEl.textContent = ITEM_LABELS[slot.item] ?? "";
      // Holding the throw button with a smoke bomb: show where it will land.
      const ownNow = own.state;
      const aiming = !watching && (mine?.item ?? "") === "smoke" && itemSlot(role, phase, caught, "smoke").visible && frameUse;
      const from = { x: ownNow.x, y: ownNow.y + TUNING.aimOriginHeight * 0.8, z: ownNow.z };
      throwArc.update(aiming, from, smokeLanding(currentMap, ownNow, ownNow, { aimX: aimDir.x, aimY: aimDir.y, aimZ: aimDir.z }));
      crosshairEl.style.display = showCrosshair(role, phase, caught, mine?.item ?? "") && !watching ? "block" : "none";
    }
    const compassOn = showCompass(role, phase);
    setCompassVisible(compassOn);
    if (compassOn && me?.last) {
      // Chaser only: free runners as icons at their bearing from the camera's facing.
      const runners: Array<{ role: string; caught: boolean; color: string; x: number; y: number; z: number }> = [];
      for (const r of players.values()) {
        if (r.last) runners.push({ role: r.net.role, caught: r.net.caught, color: r.net.color, x: r.last.x, y: r.last.y, z: r.last.z });
      }
      drawCompass(orbit.yaw, compassIcons(role, phase, orbit.yaw, me.last, runners, clouds));
    }
    {
      // Runner threat glow: direction toward the chaser relative to the camera, never position.
      let target = 0;
      let angle = 0;
      let chaserP: Remote | undefined;
      for (const r of players.values()) {
        if (r.net.role === "chaser" && r.last) {
          chaserP = r;
          break;
        }
      }
      if (chaserP?.last && me?.last && showThreatGlow(role, myPlayer()?.caught ?? false, phase)) {
        const g = threatGlow(orbit.yaw, me.last, chaserP.last);
        target = g.intensity;
        angle = g.angle;
      }
      threatShown = fadeToward(threatShown, target, dt);
      if (target > 0) threatEl.dataset.angle = String(angle);
      const a = Number(threatEl.dataset.angle ?? 0);
      threatEl.style.opacity = String(glowOpacity(threatShown, settingsNow.interface.glowStrength));
      if (a !== glowAngle) {
        // Rebuild the gradient only when the direction changes.
        glowAngle = a;
        const anchor = glowAnchor(a);
        threatEl.style.background = `radial-gradient(ellipse 60% 60% at ${anchor.x * 100}% ${anchor.y * 100}%, rgba(255,20,20,0.85) 0%, rgba(255,20,20,0) 100%)`;
      }
    }
    {
      const st = room.state as unknown as { phase: string; headstartLeft: number };
      const ap = new Map<string, { pos: { x: number; y: number; z: number }; role: string; caught: boolean; dive: number; slide: number; climb: number }>();
      for (const [id, r] of players) {
        if (!r.last || !showCharacter(r.net.role, st.phase)) continue;
        ap.set(id, { pos: r.last, role: r.net.role, caught: r.net.caught, dive: r.net.dive, slide: r.net.slide, climb: r.net.climb });
      }
      audioDirector.update({
        now: now / 1000, phase: st.phase, headstartLeft: st.headstartLeft, myId,
        map: currentMap, myDive: own.state.dive, mySlide: own.state.slide, myClimb: own.state.climb, players: ap, pads,
      });
    }
    const target = (followed ?? me)?.last;
    if (target) {
      const cp = orbit.position({ x: target.x, y: target.y + 1, z: target.z });
      camera.position.set(cp.x, cp.y, cp.z);
      camera.lookAt(target.x, target.y + 2.5, target.z);
    }
    msaa.draw(() => renderer.render(scene, camera));
  });
}

main().catch((err) => {
  hud.textContent = `Could not connect to ${serverUrl}: ${err?.message ?? err}`;
});
