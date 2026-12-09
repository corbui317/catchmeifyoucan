import * as THREE from "three";
import { Client, getStateCallbacks } from "colyseus.js";
import {
  HATS, PLAYER_STATE_KEYS, SnapshotBuffer, TICK_DT, TUNING, createPlayerState, getMap, groundHeight, type MapDef,
  type Hat, type PlayerState,
} from "@catchme/shared";
import { GamepadSource, InputManager, KeyboardMouseSource } from "./input";
import { OrbitCamera } from "./camera/orbit";
import { buildMapMeshes, CAMERA_FAR } from "./map-view";
import { renderRoundHud } from "./round-hud";
import { AudioEngine } from "./audio/engine";
import { AudioDirector } from "./audio/director";
import { mountVolumePanel } from "./audio/volume-panel";
import { createCharacter, installGltfCharacter, type CharacterVisual } from "./character-provider";
import { advancePhase, computePose } from "./pose";
import { setupChat } from "./chat";
import { SpectateTracker, isSpectating } from "./spectate";
import { drawCompass, setCompassVisible } from "./compass";
import { fadeToward, glowAnchor, showThreatGlow, threatGlow } from "./threat-glow";
import { controlsHint, compassIcons, showCharacter, showCompass, staminaRing } from "./hud-rules";
import { OwnPlayer, movementFrozen } from "./own-player";
import { enterRoom, renderLobby, type LobbyPlayer } from "./lobby";

const hud = document.getElementById("hud")!;
const threatEl = document.getElementById("threat")!;
let threatShown = 0;
const staminaBar = document.getElementById("stamina")!;

// Browsers only allow audio after a user gesture.
const audio = new AudioEngine();
const audioDirector = new AudioDirector(audio);
mountVolumePanel(audio);
for (const ev of ["pointerdown", "keydown", "gamepadconnected"]) addEventListener(ev, () => audio.unlock());

// --- scene ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b8e8);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, CAMERA_FAR);

const orbit = new OrbitCamera();
/** The selected map; replaced by applyMap when the host picks another. */
let currentMap: MapDef = getMap("");
let mapMeshes: THREE.Object3D | undefined;
/** Hooks run after the map changes (prediction etc. register here). */
const onMapChange: Array<(map: MapDef) => void> = [];

/** Swap meshes and camera colliders (axis-aligned bounds of each oriented wall) to `map`. */
function applyMap(map: MapDef) {
  currentMap = map;
  orbit.colliders.length = 0;
  for (const w of map.walls) {
    const ex = Math.abs(Math.cos(w.angle)) * w.halfLength + Math.abs(Math.sin(w.angle)) * w.halfThickness;
    const ez = Math.abs(Math.sin(w.angle)) * w.halfLength + Math.abs(Math.cos(w.angle)) * w.halfThickness;
    const y = groundHeight(map, w.x, w.z);
    orbit.colliders.push({ min: { x: w.x - ex, y: y - 1, z: w.z - ez }, max: { x: w.x + ex, y: y + w.height, z: w.z + ez } });
  }
  if (mapMeshes) scene.remove(mapMeshes);
  mapMeshes = buildMapMeshes(map);
  scene.add(mapMeshes);
  for (const f of onMapChange) f(map);
}

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(10, 20, 5);
scene.add(sun);

applyMap(currentMap);

addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// --- players ---
interface Remote {
  character: CharacterVisual;
  net: { role: string; caught: boolean; dive: number; faceX: number; faceZ: number; nickname: string; color: string };
  buffer: SnapshotBuffer;
  /** Last rendered position, to derive speed for animation. */
  last: { x: number; y: number; z: number } | null;
  phase: number;
  yaw: number;
}
const players = new Map<string, Remote>();


// --- networking ---
const serverUrl =
  import.meta.env.VITE_SERVER_URL ?? `ws://${location.hostname}:2567`;
let seq = 0;
const input = new InputManager([new KeyboardMouseSource(renderer.domElement), new GamepadSource()]);

/** `?latency=100` delays every message each way by that many ms, to feel what prediction hides. */
const fakeLatency = Number(new URLSearchParams(location.search).get("latency") ?? 0) || 0;
const delayed = (fn: () => void) => (fakeLatency > 0 ? setTimeout(fn, fakeLatency) : fn());

type NetPlayer = PlayerState & { lastSeq: number };
const readState = (p: NetPlayer): PlayerState =>
  createPlayerState(Object.fromEntries(PLAYER_STATE_KEYS.map((k) => [k, p[k]])) as Partial<PlayerState>);

async function main() {
  await installGltfCharacter(); // no-op (code-built model stays) unless a developer added public/models/character.glb
  const client = new Client(serverUrl);
  const room = await enterRoom(client);
  // Schema is reflected from the server; keep client-side typing loose for now.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const $: any = getStateCallbacks(room as any);
  const myId = room.sessionId;
  hud.textContent = controlsHint(false);
  const lobbyPlayers = new Map<string, LobbyPlayer>();
  const refreshLobby = renderLobby(room, lobbyPlayers);
  $(room.state).listen("hostId", refreshLobby);
  $(room.state).listen("roundSeconds", refreshLobby);
  $(room.state).listen("phase", refreshLobby);
  $(room.state).listen("roundsPlayed", refreshLobby);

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
  const syncMap = () => applyMap(getMap((room.state as { mapId: string }).mapId));
  syncMap();
  $(room.state).listen("mapId", () => {
    syncMap();
    refreshLobby();
  });

  $(room.state).players.onAdd((p: NetPlayer & LobbyPlayer & { role: string; caught: boolean }, id: string) => {
    lobbyPlayers.set(id, p);
    refreshLobby();
    const character = createCharacter(p.color, ((HATS as readonly string[]).includes(p.hat) ? p.hat : "none") as Hat);
    character.root.position.set(p.x, p.y, p.z);
    scene.add(character.root);
    const buffer = new SnapshotBuffer();
    players.set(id, { character, net: p, buffer, last: null, phase: 0, yaw: 0 });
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
      r.character.dispose();
    }
    players.delete(id);
    lobbyPlayers.delete(id);
    refreshLobby();
  });

  const chat = setupChat(room);

  // Spectating: caught runners and mid-round joiners watch a remaining player, cycling with the button.
  const spectate = new SpectateTracker();
  let spectateButton: -1 | 0 | 1 = 0;

  setInterval(() => {
    const frame = input.read();
    spectateButton = frame.spectateCycle;
    // Holding quick-chat opens the wheel: the move stick picks, releasing sends. No movement meanwhile.
    if (chat.wheel(frame.quickChat, frame.moveX, frame.moveZ)) {
      frame.moveX = 0;
      frame.moveZ = 0;
    }
    orbit.look(frame.lookDX, frame.lookDY);
    const w = orbit.toWorld(frame.moveX, frame.moveZ);
    const live = { seq: ++seq, moveX: w.x, moveZ: w.z, sprint: frame.sprint, jump: frame.jump, dive: frame.dive };
    // Predict a frozen player standing still, but always send the real input: the server decides
    // when the freeze ends (e.g. the head start), and our view of the phase lags behind it.
    own.tick(frozen() ? { seq, moveX: 0, moveZ: 0, sprint: false, jump: false, dive: false } : live, performance.now());
    delayed(() => room.send("input", live));
  }, TICK_DT * 1000);

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    own.decay(dt);
    const phase = (room.state as { phase: string }).phase;
    let ownStamina = 1;

    const me = players.get(myId);
    const pos = new THREE.Vector3();
    const watching = isSpectating(phase, myPlayer());
    let followed: Remote | undefined;
    if (watching) {
      const id = spectate.update([...players].map(([pid, r]) => [pid, r.net] as const), spectateButton, myId);
      followed = id ? players.get(id) : undefined;
    } else spectate.reset();
    for (const [id, r] of players) {
      const visible = showCharacter(r.net.role, phase);
      r.character.root.visible = visible;
      // Own player: prediction leads the server, so pose from it; everyone else from synced state.
      let look = { dive: r.net.dive, faceX: r.net.faceX, faceZ: r.net.faceZ };
      if (id === myId) {
        // Blend between the last two predicted ticks so 30 Hz sim looks smooth at display rate.
        const p = own.renderPosition(performance.now());
        pos.set(p.x, p.y, p.z);
        const cur = own.state;
        look = { dive: cur.dive, faceX: cur.faceX, faceZ: cur.faceZ };
        if (!watching) hud.textContent = controlsHint(document.pointerLockElement === renderer.domElement);
        ownStamina = cur.stamina;
      } else {
        const s = r.buffer.sample(performance.now() - TUNING.interpolationDelayMs);
        if (!s) continue;
        pos.set(s.x, s.y, s.z);
      }
      const speed = r.last && dt > 0 ? Math.hypot(pos.x - r.last.x, pos.z - r.last.z) / dt : 0;
      const airborne = pos.y - groundHeight(currentMap, pos.x, pos.z) > 0.15;
      r.last = { x: pos.x, y: pos.y, z: pos.z };
      r.phase = advancePhase(r.phase, speed, dt);
      if (Math.hypot(look.faceX, look.faceZ) > 0.01) r.yaw = Math.atan2(-look.faceX, -look.faceZ);
      r.character.root.position.copy(pos);
      r.character.setChaser(r.net.role === "chaser" && !r.net.caught);
      r.character.applyPose(computePose({ speed, airborne, dive: look.dive, caught: r.net.caught, phase: r.phase }), r.yaw, dt);
    }
    renderRoundHud(room.state as never, myRole(), myPlayer()?.caught ?? false);
    if (watching) {
      hud.textContent = followed
        ? `Watching ${followed.net.nickname}  (Z / X or bumpers: switch player)`
        : "Nobody left to watch";
    }
    const role = myRole();
    const ring = staminaRing(role, phase, myPlayer()?.caught ?? false, ownStamina);
    const ownPos = players.get(myId)?.last;
    if (ring.visible && ownPos && !watching) {
      // Screen-space ring beside the character: project a point to its right, so it follows the orbiting camera.
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const p = new THREE.Vector3(ownPos.x, ownPos.y + 1.2, ownPos.z).addScaledVector(right, 1.1).project(camera);
      if (p.z < 1) {
        staminaBar.style.display = "block";
        staminaBar.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
        staminaBar.style.setProperty("--p", `${ring.fraction * 100}%`);
      } else staminaBar.style.display = "none";
    } else staminaBar.style.display = "none";
    const compassOn = showCompass(role, phase);
    setCompassVisible(compassOn);
    if (compassOn && me?.last) {
      // Chaser only: free runners as icons at their bearing from the camera's facing.
      const runners = [...players.values()]
        .filter((r) => r.last)
        .map((r) => ({ role: r.net.role, caught: r.net.caught, color: r.net.color, x: r.last!.x, z: r.last!.z }));
      drawCompass(orbit.yaw, compassIcons(role, phase, orbit.yaw, me.last, runners));
    }
    {
      // Runner threat glow: direction toward the chaser relative to the camera, never position.
      let target = 0;
      let angle = 0;
      const chaserP = [...players.values()].find((r) => r.net.role === "chaser" && r.last);
      if (chaserP?.last && me?.last && showThreatGlow(role, myPlayer()?.caught ?? false, phase)) {
        const g = threatGlow(orbit.yaw, me.last, chaserP.last);
        target = g.intensity;
        angle = g.angle;
      }
      threatShown = fadeToward(threatShown, target, dt);
      if (target > 0) threatEl.dataset.angle = String(angle);
      const a = Number(threatEl.dataset.angle ?? 0);
      const anchor = glowAnchor(a);
      threatEl.style.opacity = String(threatShown < 0.01 ? 0 : threatShown);
      threatEl.style.background = `radial-gradient(ellipse 60% 60% at ${anchor.x * 100}% ${anchor.y * 100}%, rgba(255,20,20,0.85) 0%, rgba(255,20,20,0) 100%)`;
    }
    {
      const st = room.state as unknown as { phase: string; headstartLeft: number };
      const ap = new Map<string, { pos: { x: number; y: number; z: number }; role: string; caught: boolean; dive: number }>();
      for (const [id, r] of players) {
        if (!r.last || !showCharacter(r.net.role, st.phase)) continue;
        ap.set(id, { pos: r.last, role: r.net.role, caught: r.net.caught, dive: r.net.dive });
      }
      audioDirector.update({
        now: now / 1000, phase: st.phase, headstartLeft: st.headstartLeft, myId,
        map: currentMap, myDive: own.state.dive, players: ap,
      });
    }
    const target = (followed ?? me)?.last;
    if (target) {
      const cp = orbit.position({ x: target.x, y: target.y + 1, z: target.z });
      camera.position.set(cp.x, cp.y, cp.z);
      camera.lookAt(target.x, target.y + 2.5, target.z);
    }
    renderer.render(scene, camera);
  });
}

main().catch((err) => {
  hud.textContent = `Could not connect to ${serverUrl}: ${err?.message ?? err}`;
});
