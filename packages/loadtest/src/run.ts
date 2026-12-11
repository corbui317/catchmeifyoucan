/**
 * Load test: one room, 8 bots, one full round. Reports server CPU, memory and bandwidth.
 *
 *   npm run loadtest                       start a local server, run, stop it
 *   npm run loadtest -- --url wss://host   test a remote server (it must expose /health)
 *
 * Bots chase, flee, sprint, jump, dive, slide through openings, take pickups and use every item.
 *
 * Options: --url <ws url>  --bots <2-8>  --seconds <30-600 round length>  --map <map id, default map1>
 * Bytes are WebSocket payload bytes counted at the bots (headers and TLS not included).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client, type Room } from "colyseus.js";
import { DEFAULT_MAP_ID, getMap, MAX_PLAYERS, MIN_PLAYERS, PLAYER_COLORS, TICK_RATE, clampRoundSeconds } from "@catchme/shared";
import { botInput, newMemory, type BotMemory, type PadSeen, type Seen } from "./bot";
import { mapSpots } from "./spots";
import { buildReport, formatReport, sumActions, type ServerSample } from "./report";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const botCount = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Number(arg("bots", String(MAX_PLAYERS)))));
const roundSeconds = clampRoundSeconds(arg("seconds", "60"));
const remoteUrl = arg("url", "");
const mapId = arg("map", DEFAULT_MAP_ID);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function startLocalServer(port: number): Promise<ChildProcess> {
  const entry = fileURLToPath(new URL("../../server/src/index.ts", import.meta.url));
  // cwd must be the server package so tsx picks up its tsconfig (decorator/class-field settings Colyseus schemas need).
  const child = spawn(process.execPath, ["--import", "tsx", entry], { cwd: fileURLToPath(new URL("../../server", import.meta.url)), env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`server exited early (${code})`)));
    child.stdout!.on("data", (d: Buffer) => d.toString().includes("listening") && resolve());
  });
  return child;
}

const httpBase = (wsUrl: string) => wsUrl.replace(/^ws/, "http");

async function sample(wsUrl: string): Promise<ServerSample> {
  const res = await fetch(`${httpBase(wsUrl)}/health`);
  const h = (await res.json()) as { cpuMs?: number; rssBytes?: number };
  if (typeof h.cpuMs !== "number" || typeof h.rssBytes !== "number") throw new Error("/health has no cpuMs/rssBytes: is the server up to date?");
  return { at: Date.now(), cpuMs: h.cpuMs, rssBytes: h.rssBytes };
}

const bytesOf = (data: unknown): number =>
  typeof data === "string" ? Buffer.byteLength(data) : ((data as { byteLength?: number })?.byteLength ?? 0);

interface Bot {
  room: Room;
  mem: BotMemory;
  timer?: NodeJS.Timeout;
}

async function main() {
  const port = 2600 + Math.floor(Math.random() * 300);
  const wsUrl = remoteUrl || `ws://localhost:${port}`;
  const server = remoteUrl ? undefined : await startLocalServer(port);
  const stop = () => server?.kill();
  process.on("SIGINT", () => (stop(), process.exit(130)));

  try {
    console.log(`Server: ${wsUrl}. Joining ${botCount} bots on ${mapId}, round length ${roundSeconds}s.`);
    const client = new Client(wsUrl);
    let bytesToBots = 0;
    let bytesFromBots = 0;
    const bots: Bot[] = [];
    for (let i = 0; i < botCount; i++) {
      const opts = { nickname: `Bot${i + 1}`, color: PLAYER_COLORS[i % PLAYER_COLORS.length], hat: "none" };
      const room = i === 0 ? await client.create("game", opts) : await client.joinById(bots[0]!.room.roomId, opts);
      const ws = (room.connection.transport as unknown as { ws: WebSocket }).ws;
      ws.addEventListener("message", (e) => void (bytesToBots += bytesOf(e.data)));
      const send = ws.send.bind(ws);
      ws.send = (d: Parameters<WebSocket["send"]>[0]) => ((bytesFromBots += bytesOf(d)), send(d));
      room.onMessage("*", () => {});
      bots.push({ room, mem: newMemory(Math.random) });
    }

    const host = bots[0]!.room;
    const state = host.state as { phase: string; winner: string; players: Map<string, Seen>; pads: PadSeen[] };
    // Picking a map resets the round length to that map's default, so set the length after it.
    host.send("setMap", mapId);
    await sleep(200);
    if ((host.state as { mapId?: string }).mapId !== mapId) throw new Error(`could not pick map "${mapId}"`);
    host.send("setRoundLength", roundSeconds);
    await sleep(200);
    const before = await sample(wsUrl);
    // Measure from the start of the round: reset counters at the moment the host presses start.
    bytesToBots = 0;
    bytesFromBots = 0;
    const samples: ServerSample[] = [before];
    host.send("start");

    const spots = mapSpots(getMap(mapId));
    const seen = (room: Room, id: string) => (room.state as typeof state).players.get(id);
    for (const [i, bot] of bots.entries()) {
      const nextAt = { t: Date.now() };
      const tick = () => {
        const players = (bot.room.state as typeof state).players;
        const me = seen(bot.room, bot.room.sessionId);
        if (me) {
          const others: Seen[] = [];
          players.forEach((p, id) => id !== bot.room.sessionId && others.push(p));
          bot.room.send("input", botInput(bot.mem, { me, others, random: Math.random, pads: [...(bot.room.state as typeof state).pads], spots }));
        }
        nextAt.t += 1000 / TICK_RATE;
        bot.timer = setTimeout(tick, Math.max(0, nextAt.t - Date.now()));
      };
      tick();
      const extras = setInterval(() => {
        bot.room.send("latency", 30 + Math.random() * 20);
        if (Math.random() < 0.05) bot.room.send("chat", `gg from bot ${i + 1}`);
      }, 2000);
      bot.room.onLeave(() => clearInterval(extras));
    }

    let ended = false;
    const t0 = Date.now();
    while (!ended && Date.now() - t0 < (roundSeconds + 30) * 1000) {
      await sleep(5000);
      samples.push(await sample(wsUrl));
      ended = state.phase === "ended";
      process.stdout.write(`  ${Math.round((Date.now() - t0) / 1000)}s phase=${state.phase}\n`);
    }
    samples.push(await sample(wsUrl));
    if (!ended) throw new Error("round did not end in time");

    for (const b of bots) clearTimeout(b.timer);
    console.log(`Round ended: ${state.winner} won.\n`);
    const report = buildReport({ bots: botCount, samples, bytesToBots, bytesFromBots, actions: sumActions(bots.map((b) => b.mem.stats)) });
    console.log(formatReport(report));
    if (remoteUrl) console.log("\nNote: CPU and memory cover the whole remote server process, not just this room.");
    await Promise.all(bots.map((b) => b.room.leave().catch(() => {})));
  } finally {
    stop();
  }
}

main().then(
  () => process.exit(0),
  (e) => (console.error(e), process.exit(1)),
);
