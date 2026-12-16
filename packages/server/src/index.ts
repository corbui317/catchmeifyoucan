import { createServer } from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GameRoom } from "./room";
import { limitJoins } from "./join-limit";
import { limitMatchmakeBodies } from "./body-limit";
import { startWatchdog } from "./watchdog";

const port = Number(process.env.PORT ?? 2567);

const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    // cpuMs and rssBytes let the load test (and an operator) watch the process from outside.
    const cpu = process.cpuUsage();
    res
      .writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" })
      .end(JSON.stringify({ status: "ok", uptime: Math.round(process.uptime()), cpuMs: (cpu.user + cpu.system) / 1000, rssBytes: process.memoryUsage().rss }));
    return;
  }
  res.writeHead(404).end();
});

const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
gameServer.define("game", GameRoom);
// Slow down anyone guessing room codes or making rooms in bulk, and refuse oversized matchmaking requests.
limitJoins();
limitMatchmakeBodies(httpServer);

await gameServer.listen(port);
// A hung event loop exits the process so the container restarts (Docker alone only marks it unhealthy).
startWatchdog();
console.log(`[server] listening on ws://localhost:${port}`);
