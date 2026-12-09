import * as THREE from "three";
import { Client, getStateCallbacks } from "colyseus.js";
import {
  ARENA_HALF_SIZE, PLAYER_STATE_KEYS, Predictor, SnapshotBuffer, TICK_DT, TUNING, createPlayerState,
  type PlayerState,
} from "@catchme/shared";
import { GamepadSource, InputManager, KeyboardMouseSource } from "./input";
import { OrbitCamera } from "./camera/orbit";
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

// Placeholder walls to exercise camera collision until the real map lands.
const orbit = new OrbitCamera();
for (const [x, z, w, d] of [[0, -8, 10, 1], [-10, 4, 1, 8]] as const) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), new THREE.MeshStandardMaterial({ color: 0xb0b0b0 }));
  wall.position.set(x, 2, z);
  scene.add(wall);
  orbit.colliders.push({ min: { x: x - w / 2, y: 0, z: z - d / 2 }, max: { x: x + w / 2, y: 4, z: z + d / 2 } });
}

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(10, 20, 5);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, ARENA_HALF_SIZE * 2),
  new THREE.MeshStandardMaterial({ color: 0x6aa84f }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// --- players ---
interface Remote {
  mesh: THREE.Mesh;
  buffer: SnapshotBuffer;
}
const players = new Map<string, Remote>();
const capsuleGeo = new THREE.CapsuleGeometry(0.5, 1, 4, 12);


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

  $(room.state).players.onAdd((p: NetPlayer & LobbyPlayer, id: string) => {
    lobbyPlayers.set(id, p);
    refreshLobby();
    const mesh = new THREE.Mesh(capsuleGeo, new THREE.MeshStandardMaterial({ color: p.color }));
    mesh.position.set(p.x, 1 + p.y, p.z);
    scene.add(mesh);
    const buffer = new SnapshotBuffer();
    players.set(id, { mesh, buffer });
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
    if (r) scene.remove(r.mesh);
    players.delete(id);
    lobbyPlayers.delete(id);
    refreshLobby();
  });

  setInterval(() => {
    const frame = input.read();
    orbit.look(frame.lookDX, frame.lookDY);
    const w = orbit.toWorld(frame.moveX, frame.moveZ);
    const i = { seq: ++seq, moveX: w.x, moveZ: w.z, sprint: frame.sprint, jump: frame.jump, dive: frame.dive };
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
    if (me) {
      // Blend between the last two predicted ticks so 30 Hz sim looks smooth at display rate.
      const a = Math.min(1, (now - lastTickAt) / (TICK_DT * 1000));
      const cur = predictor.state;
      me.mesh.position.set(
        prev.x + (cur.x - prev.x) * a + offset.x,
        1 + prev.y + (cur.y - prev.y) * a + offset.y,
        prev.z + (cur.z - prev.z) * a + offset.z,
      );
      me.mesh.scale.y = cur.dive === 2 ? 0.4 : 1;
      hud.textContent = `stamina ${"█".repeat(Math.round(cur.stamina * 10)).padEnd(10, "░")}  WASD move, Shift sprint, Space jump, E dive`;
    }
    for (const [id, r] of players) {
      if (id === myId) continue;
      const pos = r.buffer.sample(performance.now() - TUNING.interpolationDelayMs);
      if (pos) r.mesh.position.set(pos.x, 1 + pos.y, pos.z);
    }
    if (me) {
      const t = me.mesh.position;
      const pos = orbit.position({ x: t.x, y: t.y, z: t.z });
      camera.position.set(pos.x, pos.y, pos.z);
      camera.lookAt(t.x, t.y + 1.5, t.z);
    }
    renderer.render(scene, camera);
  });
}

main().catch((err) => {
  hud.textContent = `Could not connect to ${serverUrl}: ${err?.message ?? err}`;
});
