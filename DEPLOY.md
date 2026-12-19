# CI/CD: GitHub Actions → your VPS over SSH

> First time? Follow the checklist in **[SETUP-GUIDE.md](SETUP-GUIDE.md)**. This page explains how it works.

```
push / pull request ──► check (type check · unit tests · build) ──► e2e (Playwright, Chromium)
                                                                          │
push to main ─────────────────────────────────────────────────────────────┴─► deploy
      build → rsync to VPS → switch "current" symlink → health check → (rollback if unhealthy)
```

- Workflow: [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml)
- Deploy script: [`scripts/deploy.sh`](scripts/deploy.sh) (also usable from your own computer)
- Web server: [`deploy/nginx.conf`](deploy/nginx.conf)
- Dependency updates: [`.github/dependabot.yml`](.github/dependabot.yml) (weekly PRs, tested by the same CI)

Pull requests only run the checks. Only a push to `main` that passes **both** check jobs is deployed.

---

## 1. Prepare the VPS (once)

Commands for Ubuntu/Debian; run them as a user with `sudo`.

```bash
# nginx and rsync
sudo apt update && sudo apt install -y nginx rsync

# a dedicated deploy user, who can only write the site folder (no sudo)
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/thanh-le/releases
sudo chown -R deploy:deploy /var/www/thanh-le

# nginx site (edit server_name first)
sudo cp deploy/nginx.conf /etc/nginx/sites-available/thanh-le      # copy the file from this repo
sudo tee /etc/nginx/snippets/thanh-le-security.conf >/dev/null <<'EOF'
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
EOF
sudo ln -s /etc/nginx/sites-available/thanh-le /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# HTTPS (recommended: browsers restrict audio and speech on plain http)
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d thanhle.example.com
```

## 2. Create a deploy key (once, on your computer)

```bash
ssh-keygen -t ed25519 -N "" -C "github-actions-deploy" -f ~/.ssh/thanh_le_deploy
ssh-copy-id -i ~/.ssh/thanh_le_deploy.pub deploy@YOUR_VPS          # or append it to ~deploy/.ssh/authorized_keys
ssh -i ~/.ssh/thanh_le_deploy deploy@YOUR_VPS 'echo ok'              # test
ssh-keyscan -p 22 YOUR_VPS                                           # → value for SSH_KNOWN_HOSTS
```

Optional hardening in `~deploy/.ssh/authorized_keys`, in front of the key:
`from="<GitHub runner IPs or your IP>",no-agent-forwarding,no-port-forwarding,no-X11-forwarding,no-pty`.

## 3. Configure GitHub (once)

**Settings → Environments → New environment `production`.** Optionally add *Required reviewers*, so every
deploy waits for a click, and restrict it to the `main` branch. Then add to that environment:

| Kind | Name | Value |
|---|---|---|
| Secret | `SSH_HOST` | VPS address, e.g. `203.0.113.10` or `vps.example.com` |
| Secret | `SSH_USER` | `deploy` |
| Secret | `SSH_PRIVATE_KEY` | contents of `~/.ssh/thanh_le_deploy` (the private key) |
| Secret | `SSH_KNOWN_HOSTS` | output of `ssh-keyscan` above (pins the server's identity) |
| Secret | `SSH_PORT` | optional, default `22` |
| Variable | `SITE_URL` | `https://thanhle.example.com/` (health check; enables auto-rollback) |
| Variable | `DEPLOY_PATH` | optional, default `/var/www/thanh-le` |
| Variable | `BASE_PATH` | optional, default `/`; set e.g. `/thanh-le/` if the site lives in a sub-folder |
| Secret | `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | optional: neural voice generated at deploy time |
| Secret / Variable | `GOOGLE_TTS_API_KEY` / `TTS_PROVIDER=google` | optional alternative to Azure |

## 4. Push

```bash
git init -b main
git add .
git commit -m "Thánh Lễ 3D with CI/CD"
git remote add origin git@github.com:<you>/<repo>.git
git push -u origin main
```

Watch it under **Actions**. The first run downloads Chromium (~2 min); the browser tests take about 5–8 min.

---

## How a deploy works on the server

```
/var/www/thanh-le/
├── current -> releases/3f2c1e9…      ← nginx serves this
└── releases/
    ├── 3f2c1e9…/                      ← this deploy (git commit sha)
    └── a81b0d4…/                      ← previous ones (last 5 kept)
```

1. A new folder is created as a hard-link copy of the live release, and `rsync` sends only what changed.
2. `current` is switched with an atomic rename: visitors never see a half-uploaded site.
3. If `SITE_URL` is set, the page is checked; if it fails, `current` goes back to the previous release and the
   broken release is deleted, and the workflow run fails (you get an email from GitHub).

## Rollback and manual deploy

```bash
# from your computer (same variables as the workflow)
export SSH_HOST=YOUR_VPS SSH_USER=deploy SSH_KEY=~/.ssh/thanh_le_deploy DEPLOY_PATH=/var/www/thanh-le
scripts/deploy.sh --rollback                         # previous release, instantly
npm run build && SITE_URL=https://thanhle.example.com/ scripts/deploy.sh   # deploy without GitHub
```

Or re-run an older successful workflow run in **Actions** to redeploy that commit.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Host key verification failed` | `SSH_KNOWN_HOSTS` missing or the server key changed: run `ssh-keyscan` again |
| `Permission denied (publickey)` | public key not in `~deploy/.ssh/authorized_keys`, or wrong `SSH_USER` |
| `rsync: command not found` | install rsync on the VPS |
| Health check fails, site works in the browser | `SITE_URL` wrong, or HTTP→HTTPS redirect to another host: use the final URL |
| Blank page, 404 for `/assets/…` | the site is in a sub-folder: set `BASE_PATH` |
| Browser tests fail only in CI | download the `playwright-report` artifact from the run; it has screenshots and traces |
