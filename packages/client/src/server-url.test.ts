import { describe, expect, it } from "vitest";
import { Client } from "colyseus.js";
import { defaultServerUrl } from "./server-url";

describe("defaultServerUrl", () => {
  it("uses wss on the page host under /game for https pages", () => {
    expect(defaultServerUrl({ protocol: "https:", host: "cmiyc.example.com", hostname: "cmiyc.example.com" }))
      .toBe("wss://cmiyc.example.com/game");
  });

  it("keeps a non-default https port", () => {
    expect(defaultServerUrl({ protocol: "https:", host: "example.com:8443", hostname: "example.com" }))
      .toBe("wss://example.com:8443/game");
  });

  it("uses ws on port 2567 for http pages", () => {
    expect(defaultServerUrl({ protocol: "http:", host: "worth-server:8090", hostname: "worth-server" }))
      .toBe("ws://worth-server:2567");
  });

  it("colyseus.js keeps /game for matchmaking and the room WebSocket", () => {
    // Both methods are protected in the typings; this checks the library's real URL building.
    const client = new Client("wss://cmiyc.example.com/game") as unknown as {
      getHttpEndpoint(segments: string): string;
      buildEndpoint(room: object, options?: object): string;
    };
    expect(client.getHttpEndpoint("matchmake/joinOrCreate/game")).toBe(
      "https://cmiyc.example.com/game/matchmake/joinOrCreate/game",
    );
    const ws = client.buildEndpoint(
      { roomId: "r1", processId: "p1", publicAddress: undefined },
      {},
    );
    expect(ws.startsWith("wss://cmiyc.example.com/game/p1/r1")).toBe(true);
  });
});
