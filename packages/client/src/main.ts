import * as THREE from "three";
import { Client, getStateCallbacks } from "colyseus.js";
import { ARENA_HALF_SIZE, TICK_DT } from "@catchme/shared";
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
  target: THREE.Vector2;
}
const players = new Map<string, Remote>();
const capsuleGeo = new THREE.CapsuleGeometry(0.5, 1, 4, 12);


// --- networking ---
const serverUrl =
  import.meta.env.VITE_SERVER_URL ?? `ws://${location.hostname}:2567`;
const input = new InputManager([new KeyboardMouseSource(renderer.domElement), new GamepadSource()]);

async function main() {
  const client = new Client(serverUrl);
  const room = await enterRoom(client);
  // Schema is reflected from the server; keep client-side typing loose for now.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const $: any = getStateCallbacks(room as any);
  hud.textContent = "Click to capture mouse. WASD / left stick move, mouse / right stick look.";
  const lobbyPlayers = new Map<string, LobbyPlayer>();
  const refreshLobby = renderLobby(room, lobbyPlayers);
  $(room.state).listen("hostId", refreshLobby);
  $(room.state).listen("roundSeconds", refreshLobby);

  $(room.state).players.onAdd((p: { x: number; z: number } & LobbyPlayer, id: string) => {
    lobbyPlayers.set(id, p);
    refreshLobby();
    const mesh = new THREE.Mesh(capsuleGeo, new THREE.MeshStandardMaterial({ color: p.color }));
    mesh.position.set(p.x, 1, p.z);
    scene.add(mesh);
    const remote: Remote = { mesh, target: new THREE.Vector2(p.x, p.z) };
    players.set(id, remote);
    $(p).onChange(() => {
      remote.target.set(p.x, p.z);
      refreshLobby();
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
    room.send("input", { moveX: w.x, moveZ: w.z });
  }, TICK_DT * 1000);

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    // Plain interpolation toward the latest server position (prediction comes later).
    const k = 1 - Math.exp(-15 * dt);
    for (const r of players.values()) {
      r.mesh.position.x += (r.target.x - r.mesh.position.x) * k;
      r.mesh.position.z += (r.target.y - r.mesh.position.z) * k;
    }
    const me = players.get(room.sessionId);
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
