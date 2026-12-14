/**
 * Default game server address when VITE_SERVER_URL is not set at build time.
 * On https the page must use wss on the same host (no mixed content); the web proxy
 * strips /game and forwards to the game server. On http (tailnet) talk to :2567 directly.
 */
export function defaultServerUrl(loc: Pick<Location, "protocol" | "host" | "hostname">): string {
  return loc.protocol === "https:" ? `wss://${loc.host}/game` : `ws://${loc.hostname}:2567`;
}
