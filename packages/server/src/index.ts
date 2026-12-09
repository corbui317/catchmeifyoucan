import { createServer } from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GameRoom } from "./room";

const port = Number(process.env.PORT ?? 2567);

const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ status: "ok", uptime: Math.round(process.uptime()) }));
    return;
  }
  res.writeHead(404).end();
});

const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
gameServer.define("game", GameRoom);

await gameServer.listen(port);
console.log(`[server] listening on ws://localhost:${port}`);
