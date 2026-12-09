import * as THREE from "three";
import { Client, getStateCallbacks } from "colyseus.js";
import { ARENA_HALF_SIZE, TICK_DT } from "@catchme/shared";
import { KeyboardInput } from "./input";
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
camera.position.set(0, 22, 18);
camera.lookAt(0, 0, 0);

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
const input = new KeyboardInput();

async function main() {
  const client = new Client(serverUrl);
  const room = await enterRoom(client);
  // Schema is reflected from the server; keep client-side typing loose for now.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const $: any = getStateCallbacks(room as any);
  hud.textContent = "WASD to move.";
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

  setInterval(() => room.send("input", input.read()), TICK_DT * 1000);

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
    renderer.render(scene, camera);
  });
}

main().catch((err) => {
  hud.textContent = `Could not connect to ${serverUrl}: ${err?.message ?? err}`;
});
