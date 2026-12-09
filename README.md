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

## Layout

- `packages/shared`: game rules and simulation, used by the server (and later client prediction)
- `packages/server`: Node + Colyseus authoritative game server (with a `/health` endpoint)
- `packages/client`: Vite + Three.js client
