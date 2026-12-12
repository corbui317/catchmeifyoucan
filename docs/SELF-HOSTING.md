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

## 5. Deploy the server automatically

The "Deploy server" workflow (`.github/workflows/deploy-server.yml`) runs after CI passes on a push to `main`, or from Actions > Deploy server > Run workflow. It runs on a GitHub Actions runner installed on this machine, which connects out to GitHub, so no ports or SSH keys are needed. Each deploy:

1. Checks out the tip of `main` in the server's clone (only if CI passed on that exact commit), dropping any edits to tracked files. `.env` is untracked, so it stays.
2. Rebuilds and restarts only the game server. Games in progress drop; the tunnel keeps running.
3. Waits up to 90 seconds for the server to report healthy. If it doesn't, it rebuilds the previous commit and fails the run, so GitHub emails you.
4. Deletes unused Docker images.
5. If the `DEPLOY_WEB_DIR` variable is set, builds the web client in a `node:22-alpine` container and copies `packages/client/dist/` into that folder with `rsync --delete`, so the page served from it matches `main`. The build has no `VITE_SERVER_URL`, so the page connects to `ws://<page host>:2567`. A failed build fails the run and leaves the folder untouched. Without the variable, this step is skipped.

### Lock down the repo first

The runner can run any workflow pointed at it, and a pull request can change workflows. Since the repo is public, make sure only you can get code to it:

- Settings > General > Pull Requests: allow pull requests from collaborators only.
- Settings > Actions > General > Approval for running fork pull request workflows: "Require approval for all external contributors".

### Create the runner account

The runner gets its own account, which can use Docker and the game folder but not your files. (Being in the `docker` group is as good as root on this machine, which is why the lockdown above matters.)

```sh
sudo adduser --system --group --shell /bin/bash --home /home/github-runner github-runner
sudo usermod -aG docker github-runner
```

### Move the clone where the runner can reach it

Ubuntu home folders are private to their owner, so move the clone to `/srv` and give it to the runner account. The Compose project keeps its name, since the folder name is unchanged.

```sh
cd ~/catchmeifyoucan && docker compose down
sudo mv ~/catchmeifyoucan /srv/catchmeifyoucan
sudo chown -R github-runner:github-runner /srv/catchmeifyoucan
cd /srv/catchmeifyoucan
sudo -u github-runner git remote set-url origin https://github.com/corbui317/catchmeifyoucan.git
sudo -u github-runner docker compose up -d --build
```

To run Git or Compose there yourself later, prefix the command with `sudo -u github-runner`.

### Install the runner

1. In the GitHub repo: Settings > Actions > Runners > New self-hosted runner > Linux. Leave the page open; it shows the download commands and a one-time token.
2. Switch to the runner account and run the page's Download commands inside its home folder:

   ```sh
   sudo -iu github-runner
   mkdir actions-runner && cd actions-runner
   # paste the curl and tar lines from the GitHub page here
   ```

3. Register it with the `catchme-deploy` label (use the token from the page):

   ```sh
   ./config.sh --url https://github.com/corbui317/catchmeifyoucan --token <TOKEN> --name game-server --labels catchme-deploy --unattended
   exit
   ```

4. Run it as a service so it starts on boot:

   ```sh
   cd /home/github-runner/actions-runner
   sudo ./svc.sh install github-runner
   sudo ./svc.sh start
   ```

The runner now shows as Idle under Settings > Actions > Runners.

### Tell the workflow where the clone is

Settings > Secrets and variables > Actions > Variables: add `DEPLOY_DIR` = `/srv/catchmeifyoucan`. To also publish the web page, add `DEPLOY_WEB_DIR` = the folder your web server serves (for example `/srv/catchmeifyoucan-web`); the `github-runner` account must be able to write to it.

### Try it

Actions > Deploy server > Run workflow (on `main`). The log ends with `Deployed <commit>`.

To undo a bad change that still passes the health check, revert it on `main`; the revert deploys like any other commit.

## Local client against the server

`VITE_SERVER_URL=wss://game.example.com npm run dev -w @catchme/client`
