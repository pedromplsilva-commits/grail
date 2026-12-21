# Putting the backend on your own server

Two processes, no database, no build step, no dependencies. Node 24 runs the TypeScript directly,
and `package.json` has **zero runtime dependencies** — there is no `npm install` step on the server
and nothing to compile.

| Process | What it is | Port |
| --- | --- | --- |
| `scripts/serve.ts` | the API the phone talks to, and the `web/` prototype | 4317 |
| `scripts/watch.ts` | the crawl loop: refresh every 10 min, full discovery every 6 h | — |

State is six JSON files in `data/`. That is the whole persistence story, and it is the only
directory that must survive a redeploy.

---

## First, the recommendation you asked for

**Use Tailscale. Do not put this on the public internet.**

You chose to leave the write endpoints unauthenticated for now, which is a reasonable call for a
personal tool — but it is only reasonable if strangers cannot reach them. Anyone who can POST to
`/api/matches/:listing` can refile a product into any set, and that filing applies to *everyone*,
not just them. There is no login to stop it and no audit trail beyond a device id the caller makes
up themselves.

Tailscale removes the problem instead of mitigating it:

- Nothing is exposed. No port forwarding, no firewall holes, no hostname to find.
- It works on cellular, not just at home — the phone joins the same private network from anywhere.
- It gives you **real HTTPS with a real certificate**, which matters more than it sounds: iOS blocks
  plain HTTP by default, so the public-IP route would force you to weaken the app's transport
  security. This route never raises the question.
- It costs nothing at this scale and takes about five minutes.

The trade is that the app only works with Tailscale connected on the phone. In practice that is a
toggle you set once.

Take the public route only if you specifically want other people to use this. If you do, read the
risk paragraph above again first — that is the moment the missing authentication starts to matter.

---

## 1. Install Node 24

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version          # must be v24 or newer
```

Older Node will not run this project at all: it type-strips `.ts` at startup, which is a Node 24
feature. There is no transpile step to fall back on.

## 2. Create a user and lay the code down

```bash
sudo useradd --system --home /opt/tcg-watcher --shell /usr/sbin/nologin tcgwatcher
sudo mkdir -p /opt/tcg-watcher
sudo rsync -a --exclude node_modules --exclude .git \
    ./ root@YOUR_SERVER:/opt/tcg-watcher/        # from your Mac, in the repo root
sudo chown -R tcgwatcher:tcgwatcher /opt/tcg-watcher
```

The paths in the unit files assume `/opt/tcg-watcher`. If you put it elsewhere, edit both files.

**Decide what to do with `data/` before you copy.** Shipping your Mac's copy carries over the
current snapshot, your watches and any filed matches. Starting clean means the first crawl
rebuilds the snapshot within ten minutes, and every watch is lost. Either is fine — just choose on
purpose.

## 3. Start both services

```bash
sudo cp deploy/tcg-watcher-api.service deploy/tcg-watcher-crawler.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now tcg-watcher-api tcg-watcher-crawler
systemctl status tcg-watcher-api --no-pager
journalctl -u tcg-watcher-crawler -f      # watch the first crawl land
curl -s localhost:4317/health
```

Both units are hardened (`ProtectSystem=strict`, `NoNewPrivileges`, and `data/` as the only
writable path). The crawler's unit sets `KillSignal=SIGINT` deliberately: `watch.ts` traps SIGINT
to finish the pass in flight, and **does not trap SIGTERM**, so systemd's default would kill it
mid-write and risk a half-written snapshot.

## 4a. Reach it — Tailscale (recommended)

On the server:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale cert "$(tailscale status --json | jq -r .Self.DNSName | sed 's/\.$//')"
sudo tailscale serve --bg --https=443 http://127.0.0.1:4317
tailscale serve status        # prints your https:// URL
```

Install Tailscale on your phone, sign in to the same account, and that `https://…ts.net` URL is
your API address. Use it as `EXPO_PUBLIC_API_URL` when you build.

## 4b. Reach it — public domain (only if you need it)

Point an A record at the server, then:

```bash
sudo cp deploy/nginx-tcg-watcher.conf /etc/nginx/sites-available/tcg-watcher
sudo sed -i 's/tcg.example.com/YOUR_DOMAIN/' /etc/nginx/sites-available/tcg-watcher
sudo ln -s /etc/nginx/sites-available/tcg-watcher /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d YOUR_DOMAIN       # rewrites the file to add TLS and the redirect
```

Do not stop before certbot. Without it the API is plain HTTP, and iOS will refuse to connect
unless you weaken App Transport Security in `app.json` — which you should not do to reach your
own server when a certificate is free.

Firewall, if you use one:

```bash
sudo ufw allow 80,443/tcp      # NOT 4317 — nginx is the only thing that should reach it
```

## 5. Point the app at it

```bash
cd mobile
EXPO_PUBLIC_API_URL=https://your-server-address \
  npx eas-cli@latest build --profile preview --platform android
```

`EXPO_PUBLIC_API_URL` is read at build time by `baseUrl()` in `src/api.ts`. Once the server has a
stable address this stops being a per-build decision — unlike the LAN-IP era, where it changed
every time the router reissued a lease.

---

## Updating later

```bash
sudo systemctl stop tcg-watcher-crawler
sudo rsync -a --exclude node_modules --exclude .git --exclude data ./ root@YOUR_SERVER:/opt/tcg-watcher/
sudo systemctl restart tcg-watcher-api
sudo systemctl start tcg-watcher-crawler
```

`--exclude data` is the important flag: without it you overwrite the server's live snapshot,
watches and matches with whatever is on your Mac.

## Backups

`data/` is small and plain JSON, so this is enough:

```bash
sudo tar czf /var/backups/tcg-watcher-$(date +%F).tar.gz -C /opt/tcg-watcher data
```

Worth doing before any update. `watches.json` and `matches.json` cannot be regenerated — the
snapshot can, by waiting for a crawl.

## Known risk, accepted on purpose

The write endpoints take no credential. A caller supplies an `x-device-id` header they invented,
and `POST /api/matches/:listing` changes how a product is filed **for every user**. `src/api/server.ts`
documents this itself and is explicit that accounts, not a narrower CORS origin, are what would fix
it. This was accepted as a deliberate trade for a personal tool on 2026-10-22.

Tailscale is what keeps that trade sound. If this ever goes on the public internet, revisit it.
