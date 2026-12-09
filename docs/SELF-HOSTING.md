# Self-hosting on Ubuntu

The server runs in Docker next to `cloudflared`, which exposes it at a stable `wss://` address without port forwarding. The client is a static site on GitHub Pages.

## 1. Install Docker

```sh
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in
```

## 2. Create the Cloudflare Tunnel

1. In Cloudflare Zero Trust, go to Networks > Tunnels > Create a tunnel (Cloudflared).
2. Copy the tunnel token.
3. Add a public hostname, e.g. `game.example.com`, with service `http://server:2567`.

## 3. Run the server

```sh
git clone https://github.com/corbui317/catchmeifyoucan && cd catchmeifyoucan
cp .env.example .env     # paste the token as TUNNEL_TOKEN
docker compose up -d --build
```

Both services use `restart: unless-stopped`, so they come back after a crash or reboot. If the server hangs instead of crashing, a watchdog inside it exits the process after 20 seconds without progress, so the same restart policy brings it back (Docker on its own would only mark it unhealthy). Check status with `docker compose ps` (the server shows `healthy`) or `curl http://127.0.0.1:2567/health`.

## 4. Point the client at the server

In the GitHub repo: Settings > Pages > Source: GitHub Actions. Then Settings > Secrets and variables > Actions > Variables, add `SERVER_URL` = `wss://game.example.com`. Push to `main` (or run the "Deploy client" workflow) to publish.

## Local client against the server

`VITE_SERVER_URL=wss://game.example.com npm run dev -w @catchme/client`
