# Catch Me If You Can

A browser-based multiplayer 3D tag game. See [docs/DESIGN.md](docs/DESIGN.md) for the design.

## Run locally

Requires Node 20+.

```sh
npm install
npm run dev
```

This starts the Colyseus server on `ws://localhost:2567` and the Vite client on <http://localhost:5173>.
Open the client in two tabs and move with WASD: each tab sees the other's capsule move.

To point the client at a different server, set `VITE_SERVER_URL` (for example `wss://game.example.com`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Server and client with live reload |
| `npm run typecheck` | Type-check every package |
| `npm test` | Run Vitest |
| `npm run build` | Build every package |
| `npm run loadtest` | Run 8 bots through a full round and report server CPU, memory and bandwidth (see below) |

## Load test

`npm run loadtest` starts a local server, joins 8 bots to one room, plays a full round (default 60 s, bots chase, flee, sprint, jump, dive, slide through openings, take pickups, use every item and chat; add `-- --map map2` for Map 2) and prints server CPU, memory and bytes sent per second, plus how many slides, pickups and item uses the bots made.
Use `-- --url wss://host` for a remote server (CPU and memory then cover the whole server process), `-- --seconds 120` for a longer round, `-- --bots 4` for fewer bots, `-- --map map2` to play on Map 2 (default `map1`).
Bytes are WebSocket payload bytes counted at the bots.

## Layout

- `packages/shared`: game rules and simulation, used by the server (and later client prediction)
- `packages/server`: Node + Colyseus authoritative game server (with a `/health` endpoint)
- `packages/client`: Vite + Three.js client
- `packages/loadtest`: bot clients and the load test script
