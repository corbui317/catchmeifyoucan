# Catch Me If You Can: game design

A browser-based, 3D, third-person multiplayer tag game. One chaser tries to catch everyone else; the runners try to survive until the timer runs out.

These decisions were settled in a design interview with Corey on 2026-12-08. Numbers marked *(tune)* are starting values to adjust in playtesting.

## Goals and audience

- Private game for friends first; built so it can launch publicly later.
- Runs in the browser. No install, no accounts.

## Players and joining

- 2–8 players per room.
- A player creates a private room and shares a link. Others join with a nickname.
- In the lobby each player picks a color (and optionally a hat).
- The host is the room creator. If the host leaves, the next player becomes host.

## Round flow

1. The host starts the round. A chaser is chosen; across rounds the chaser rotates so everyone gets a turn.
2. Head start: 5 seconds. The chaser is frozen and their screen is dimmed while runners scatter.
3. Round timer: 3 minutes by default, adjustable by the host.
4. The round ends when:
   - every runner is caught (chaser wins), or
   - the timer runs out (surviving runners win).
5. The scoreboard shows, and the host presses "next round".

### Catching

- The chaser catches a runner simply by touching them. There is no tag button.
- The server decides catches, with lag compensation and a small forgiveness margin in the chaser's favor, so a touch that clearly connected on the chaser's screen counts.
- A caught runner is knocked down and becomes a spectator for the rest of the round.

### Spectating

- Spectators watch from the view of players still in the round and cycle between them with a button.
- No free-flying camera.

### Scoring *(tune)*

- Chaser: 1 point per catch, +3 for catching everyone.
- Runner: 1 point per 30 seconds survived, +3 for lasting the whole round.
- Scores last while the room is open. No saved stats or leaderboards until the public version.

### People joining and leaving

- Someone joining mid-round waits as a spectator until the next round.
- If the chaser disconnects, the round ends with no winner.
- If a runner disconnects, they are removed from the round.

## Movement

All players have:

- **Run.** The chaser's base speed is about 10% faster than runners' *(tune)*.
- **Sprint.** A stamina bar drains while sprinting and refills after about 1 second of not sprinting. Same bar for everyone.
- **Jump.**
- **Dive.** A quick forward lunge, then about 0.7 s on the ground before you can move *(tune)*, with a short cooldown so it can't be spammed. Both sides can use it.

## Information each side gets

- **Runners:** hear nearby footsteps; a soft heartbeat speeds up as the chaser gets closer; see their own stamina. No markers on the chaser.
- **Chaser:** a compass bar showing the direction of every free runner all round (no distances); hears footsteps.

## Camera

- Third-person orbit camera behind the player, controlled by mouse, right stick, or (later) a drag on the right side of a touch screen.
- Camera collision so it never clips through walls.

## Map 1

- A symmetrical circular arena, sized for 4–6 players.
- Three concentric rings at different elevations, forming a bowl: the center is the lowest point.
- Walls and ramps up and down between the rings.
- Spawns (default, not yet confirmed): runners spread evenly around the outer ring, chaser in the center.
- A low rounded wall closes the rim. Map 1 is kept for small groups; Map 2 is the big map.

## Map 2

A big terraced bowl for 6+ players, radius 120 (about 20 s to run across), 5 minute default round. Height depends only on distance from the center: flat 0 out to r 35, a walkable slope up to 4 at r 45, flat 4 to r 75, a slope up to 8 at r 85, flat 8 to the rim. There are no ramps, bridges, tunnels or overhangs, and slopes are walked at normal speed both ways. A rounded wall 6 tall closes the rim at r 120.

75 pieces of cover stand on the flat terraces, generated from a fixed seed so every machine builds the same map: round pillars, curved wall arcs and rounded-corner blocks. They are spaced so every walkable point, the outer terrace included, is within 3 s of walking to cover. Runners spawn on the outer terrace and the chaser in the center, both clear of cover. Players, the camera and the cartoon meshes all use the same shape data.

## Characters and art

- Cartoony and colorful, built in code: rounded shapes, toon shading and dark outlines on both the maps and the characters. No distance fog, so players can see across the whole map.
- One character model: a bean body, big round head, big eyes and stubby rounded limbs, in the player's color and hat. It fits inside the collision circle.
- The chaser is obvious: a red outline and tint, a red ring on the ground and a red marker bobbing above the head.
- glTF models (characters, and later map art) can be swapped in by the developer without gameplay changes; see [CHARACTER-MODELS.md](CHARACTER-MODELS.md). More character styles come later.

## Input

- v1: keyboard and mouse, and gamepads (Xbox and PlayStation controllers).
- Later: touch controls for phone browsers. The input layer is built so touch can be added without reworking it.

## Chat and voice

- **Text chat in v1.** Full typing on keyboard; controller (and later touch) players get a quick-chat wheel of preset messages.
- **Voice in v1.1.** Open mic by default, push-to-talk as a setting.
- During a round, alive players use proximity voice: you hear players near you, quieter with distance.
- Caught players share one spectator channel (voice and text). Alive players can't hear it until the round ends.
- In the lobby and between rounds, everyone hears and sees everyone.

## Audio

- Sound effects in v1: footsteps, dive, catch, countdown, heartbeat.
- A simple background music track with a volume slider.
- Only free-licensed sounds and music.

## Tech stack

Chosen to meet: runs in the browser, mobile later, real-time 3D, low latency, as lightweight as possible, code shared between client and server.

- **Language:** TypeScript on both client and server, with shared code for movement and game rules.
- **Client:** Three.js for 3D rendering.
- **Server:** Node.js with Colyseus for rooms, matchmaking by link, and state syncing.
- **Netcode:** server-authoritative. Clients predict their own movement immediately and reconcile with the server; other players are interpolated; catches are checked with lag compensation.
- **Voice (v1.1):** WebRTC peer to peer, with the game server handling signaling and a TURN relay (self-hosted or a free hosted one) as a fallback for strict networks.

## Hosting

- The web client is static and hosted for free on GitHub Pages or Cloudflare Pages.
- The game server runs in Docker on Corey's always-on Ubuntu home server (Intel i5-8500T, 6 cores, 7.6 GB RAM, wired ethernet), not on the gaming desktop.
- It is exposed through a Cloudflare Tunnel: no port forwarding, a stable secure (wss) address even if the home IP changes.
- Docker restarts the server automatically if it crashes, and a health check catches hangs.

### Server requirements (estimates, to confirm with a load test)

- 2+ CPU cores, 2 GB RAM free (4 GB comfortable), ~10 GB disk.
- Wired ethernet and at least 10 Mbps steady upload. A full 8-player room was estimated at 1–2 Mbps; the load test (`npm run loadtest`, 8 bots, 60 s round, dev machine) measured about 0.35 Mbps upload, 2% of one core and 90 MB of memory, so the estimate is conservative. With the new moves and pickups (bots also slide through openings, take pads and use the pistol, grapple and smoke) on Map 2 with 8 bots and a 60 s round, it measured about 0.60 Mbps upload, 5% of one core and 107 MB of memory: more than before, still well under the estimate.
- Players within about 60 ms ping of the server. The tunnel adds roughly 10–30 ms.

## Scope

**v1:** rooms with share links; lobby with nicknames and colors; Map 1; run, sprint, jump, dive; catching; spectating; timer; scoreboard; text chat with quick-chat; keyboard/mouse and gamepad; sound effects and music; self-hosted behind the tunnel.

**v1.1:** voice chat (proximity in-round, spectator channel, open mic / push-to-talk).

**Since then:** the cartoony look, Map 2 for big groups with a map picker, the chaser compass and runner threat glow.

**After that:** touch controls for phones, more maps (with a random map and a vote to skip), more character styles, and the work needed for a public launch.
