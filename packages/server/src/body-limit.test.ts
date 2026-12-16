import { createServer, request, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { limitMatchmakeBodies } from "./body-limit";

let server: Server;
let port = 0;
/** Bytes the inner handler (Colyseus, in production) got to read. */
let received = 0;
beforeAll(async () => {
  server = createServer((req, res) => {
    let n = 0;
    req.on("data", (c: Buffer) => (n += c.length));
    req.on("end", () => {
      received = n;
      if (!res.headersSent) res.writeHead(200).end("ok");
    });
  });
  limitMatchmakeBodies(server, 1024);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const post = (path: string, body: Buffer, chunked = false) =>
  new Promise<number>((resolve) => {
    const req = request({ host: "127.0.0.1", port, path, method: "POST", headers: chunked ? { "transfer-encoding": "chunked" } : { "content-length": body.length } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", () => resolve(-1));
    if (chunked) for (let i = 0; i < body.length; i += 256) req.write(body.subarray(i, i + 256));
    else req.write(body);
    req.end();
  });

describe("matchmake body limit", () => {
  it("passes small bodies through", async () => {
    expect(await post("/matchmake/create/game", Buffer.from('{"nickname":"A"}'))).toBe(200);
    expect(received).toBe(16);
  });

  it("refuses a body declared too big before reading it", async () => {
    expect(await post("/matchmake/create/game", Buffer.alloc(4096))).toBe(413);
  });

  it("stops a chunked body once it passes the limit", async () => {
    received = 0;
    const status = await post("/matchmake/create/game", Buffer.alloc(64 * 1024), true);
    expect([413, -1]).toContain(status);
    expect(received).toBe(0);
  });

  it("leaves other paths alone", async () => {
    expect(await post("/other", Buffer.alloc(4096))).toBe(200);
  });
});
