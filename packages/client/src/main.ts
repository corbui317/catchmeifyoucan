import * as THREE from "three";
import { Client, getStateCallbacks } from "colyseus.js";
import {
  HATS, MAP_1, PLAYER_STATE_KEYS, Predictor, SnapshotBuffer, TICK_DT, TUNING, createPlayerState, groundHeight,
  type Hat, type PlayerState,
} from "@catchme/shared";
import { GamepadSource, InputManager, KeyboardMouseSource } from "./input";
import { OrbitCamera } from "./camera/orbit";
import { buildMapMeshes } from "./map-view";
import { renderRoundHud } from "./round-hud";
import { Character } from "./character";
import { advancePhase, computePose } from "./pose";
import { enterRoom, renderLobby, type LobbyPlayer } from "./lobby";

const hud = document.getElementById("hud")!;

// --- scene ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b8e8);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 200);

// Camera collides with the map's walls (axis-aligned bounds of each oriented wall).
const orbit = new OrbitCamera();
for (const w of MAP_1.walls) {
  const ex = Math.abs(Math.cos(w.angle)) * w.halfLength + Math.abs(Math.sin(w.angle)) * w.halfThickness;
  const ez = Math.abs(Math.sin(w.angle)) * w.halfLength + Math.abs(Math.cos(w.angle)) * w.halfThickness;
  const y = groundHeight(MAP_1, w.x, w.z);
  orbit.colliders.push({ min: { x: w.x - ex, y: y - 1, z: w.z - ez }, max: { x: w.x + ex, y: y + w.height, z: w.z + ez } });
}

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(10, 20, 5);
scene.add(sun);

scene.add(buildMapMeshes());

addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// --- players ---
interface Remote {
  character: Character;
  net: { role: string; caught: boolean; dive: number; faceX: number; faceZ: number };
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
  const client = new Client(serverUrl);
  const room = await enterRoom(client);
  // Schema is reflected from the server; keep client-side typing loose for now.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const $: any = getStateCallbacks(room as any);
  const myId = room.sessionId;
  hud.textContent = "Click to capture mouse. WASD / left stick move, mouse / right stick look.";
  const lobbyPlayers = new Map<string, LobbyPlayer>();
  const refreshLobby = renderLobby(room, lobbyPlayers);
  $(room.state).listen("hostId", refreshLobby);
  $(room.state).listen("roundSeconds", refreshLobby);
  $(room.state).listen("phase", refreshLobby);

  // Ping so the server can lag-compensate catches for the chaser's view.
  room.onMessage("pong", (t: number) => room.send("latency", Math.round(performance.now() - t)));
  setInterval(() => room.send("ping", performance.now()), 2000);
  room.send("ping", performance.now());

  const myRole = () => (room.state as { players: Map<string, { role: string }> }).players.get(myId)?.role ?? "";
  const myPlayer = () => (room.state as { players: Map<string, { role: string; caught: boolean }> }).players.get(myId);
  /** The server ignores input from these players, so don't predict movement either. */
  const frozen = () => {
    const st = room.state as { phase: string };
    const me = myPlayer();
    if (!me) return false;
    return me.caught || me.role === "spectator" || (st.phase === "headstart" && me.role === "chaser");
  };

  // Own player: predicted locally, corrected by the server.
  const predictor = new Predictor(createPlayerState());
  let prev = predictor.state;
  let lastTickAt = performance.now();
  const offset = new THREE.Vector3(); // visual correction, decays to zero so fixes don't snap

  function onOwnServerState(p: NetPlayer) {
    const before = predictor.state;
    const after = predictor.reconcile(readState(p), p.lastSeq);
    const dx = before.x - after.x, dy = before.y - after.y, dz = before.z - after.z;
    if (Math.hypot(dx, dy, dz) > TUNING.reconcileSnapDistance) offset.set(0, 0, 0);
    else offset.add(new THREE.Vector3(dx, dy, dz));
    prev = after;
  }

  $(room.state).players.onAdd((p: NetPlayer & LobbyPlayer & { role: string; caught: boolean }, id: string) => {
    lobbyPlayers.set(id, p);
    refreshLobby();
    const character = new Character(p.color, ((HATS as readonly string[]).includes(p.hat) ? p.hat : "none") as Hat);
    character.root.position.set(p.x, p.y, p.z);
    scene.add(character.root);
    const buffer = new SnapshotBuffer();
    players.set(id, { character, net: p, buffer, last: null, phase: 0, yaw: 0 });
    if (id === myId) {
      const initial = readState(p);
      predictor.state = initial;
      prev = initial;
    }
    $(p).onChange(() => {
      refreshLobby();
      const snap = { ...readState(p), lastSeq: p.lastSeq };
      delayed(() => {
        if (id === myId) onOwnServerState(snap);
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

  setInterval(() => {
    const frame = input.read();
    orbit.look(frame.lookDX, frame.lookDY);
    const w = orbit.toWorld(frame.moveX, frame.moveZ);
    const live = { seq: ++seq, moveX: w.x, moveZ: w.z, sprint: frame.sprint, jump: frame.jump, dive: frame.dive };
    const i = frozen() ? { seq, moveX: 0, moveZ: 0, sprint: false, jump: false, dive: false } : live;
    prev = predictor.state;
    predictor.apply(i);
    lastTickAt = performance.now();
    delayed(() => room.send("input", i));
  }, TICK_DT * 1000);

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    offset.multiplyScalar(Math.exp(-TUNING.reconcileSmoothing * dt));

    const me = players.get(myId);
    const pos = new THREE.Vector3();
    let myPos: THREE.Vector3 | null = null;
    for (const [id, r] of players) {
      if (id === myId) {
        // Blend between the last two predicted ticks so 30 Hz sim looks smooth at display rate.
        const a = Math.min(1, (now - lastTickAt) / (TICK_DT * 1000));
        const cur = predictor.state;
        pos.set(
          prev.x + (cur.x - prev.x) * a + offset.x,
          prev.y + (cur.y - prev.y) * a + offset.y,
          prev.z + (cur.z - prev.z) * a + offset.z,
        );
        r.net.dive = cur.dive;
        r.net.faceX = cur.faceX;
        r.net.faceZ = cur.faceZ;
        hud.textContent = `stamina ${"█".repeat(Math.round(cur.stamina * 10)).padEnd(10, "░")}  WASD move, Shift sprint, Space jump, E dive`;
      } else {
        const s = r.buffer.sample(performance.now() - TUNING.interpolationDelayMs);
        if (!s) continue;
        pos.set(s.x, s.y, s.z);
      }
      const speed = r.last && dt > 0 ? Math.hypot(pos.x - r.last.x, pos.z - r.last.z) / dt : 0;
      const airborne = pos.y - groundHeight(MAP_1, pos.x, pos.z) > 0.15;
      r.last = { x: pos.x, y: pos.y, z: pos.z };
      r.phase = advancePhase(r.phase, speed, dt);
      const f = r.net;
      if (Math.hypot(f.faceX, f.faceZ) > 0.01) r.yaw = Math.atan2(-f.faceX, -f.faceZ);
      r.character.root.position.copy(pos);
      r.character.setChaser(r.net.role === "chaser" && !r.net.caught);
      r.character.applyPose(computePose({ speed, airborne, dive: r.net.dive, caught: r.net.caught, phase: r.phase }), r.yaw, dt);
      if (id === myId) myPos = pos.clone();
    }
    renderRoundHud(room.state as never, myRole());
    if (me && myPos) {
      const t: THREE.Vector3 = myPos;
      const cp = orbit.position({ x: t.x, y: t.y + 1, z: t.z });
      camera.position.set(cp.x, cp.y, cp.z);
      camera.lookAt(t.x, t.y + 2.5, t.z);
    }
    renderer.render(scene, camera);
  });
}

main().catch((err) => {
  hud.textContent = `Could not connect to ${serverUrl}: ${err?.message ?? err}`;
});
