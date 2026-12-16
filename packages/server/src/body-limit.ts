import type { IncomingMessage, Server, ServerResponse } from "node:http";

/** Join and host options are a nickname, color and hat: a few hundred bytes. */
export const MAX_MATCHMAKE_BODY = 4 * 1024;

/**
 * Refuses matchmaking requests with bodies over `maxBytes`. Colyseus reads the whole body of a `/matchmake` POST
 * into memory before parsing it, with no limit, so one big upload could use up the server's memory.
 * Call after `new Server(...)`, which installs Colyseus's request handler, so this one runs first.
 */
export function limitMatchmakeBodies(server: Server, maxBytes = MAX_MATCHMAKE_BODY) {
  const handlers = server.listeners("request") as ((req: IncomingMessage, res: ServerResponse) => void)[];
  server.removeAllListeners("request");
  server.on("request", (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === "POST" && req.url?.includes("/matchmake")) {
      const refuse = () => {
        res.writeHead(413, { connection: "close" }).end();
        req.destroy();
      };
      if (Number(req.headers["content-length"] ?? 0) > maxBytes) return refuse();
      // Chunked uploads have no length up front: count as they arrive, and stop at the limit.
      let seen = 0;
      req.on("data", (chunk: Buffer) => {
        seen += chunk.length;
        if (seen > maxBytes && !res.headersSent) refuse();
      });
    }
    for (const handler of handlers) handler.call(server, req, res);
  });
}
