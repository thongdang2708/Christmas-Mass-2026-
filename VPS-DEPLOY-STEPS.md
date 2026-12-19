# Deploy to your VPS: copy-paste steps

The quick, command-line version of the setup: 4 steps, about 30 minutes.
(The same setup with GitHub web forms and more explanation: [SETUP-GUIDE.md](SETUP-GUIDE.md). How the pipeline
works: [DEPLOY.md](DEPLOY.md).)

```
1. Prepare the VPS      →  nginx, a "deploy" user, the website folder
2. Deploy key           →  lets GitHub log in to the VPS (as "deploy" only)
3. GitHub secrets       →  stored with the gh command, no web forms
4. Deploy               →  re-run the workflow, check the site
```

## Before you start

Replace these in every command:

| Placeholder | Meaning | Example |
|---|---|---|
| `YOUR_VPS_IP` | the server's IP address | `203.0.113.10` |
| `YOUR_DOMAIN` | your domain (optional) | `thanhle.example.com` |
| `root` | the user you log in to the VPS with; if it is not `root` (e.g. `ubuntu`), use it and put `sudo` before the 🖥️ commands | |

- 💻 = run in Terminal on your Mac, **in the project folder**: `cd ~/Desktop/christmas_dev_project`
- 🖥️ = run on the VPS, after logging in
- No domain? Use the IP instead and skip step 1.6. (Browsers may limit the voice features on plain `http`.)
- You need `gh` logged in on your Mac: `gh auth status` shows ✓ Logged in.

---

## Step 1: Set up nginx on the VPS

### 1.1 💻 Copy the nginx config to the server, then log in
```bash
scp deploy/nginx.conf root@YOUR_VPS_IP:/tmp/thanh-le.conf
ssh root@YOUR_VPS_IP
```

### 1.2 🖥️ Install nginx and rsync
```bash
apt update && apt install -y nginx rsync
```

### 1.3 🖥️ Create the `deploy` user and the website folder
```bash
adduser --disabled-password --gecos "" deploy
mkdir -p /var/www/thanh-le/releases
chown -R deploy:deploy /var/www/thanh-le
```
`deploy` has no password and no admin rights. It can only write the website folder.

### 1.4 🖥️ Install the site config
```bash
sed -i 's/thanhle.example.com/YOUR_DOMAIN/' /tmp/thanh-le.conf      # no domain? use: s/thanhle.example.com/_/
mv /tmp/thanh-le.conf /etc/nginx/sites-available/thanh-le
cat > /etc/nginx/snippets/thanh-le-security.conf <<'EOF'
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
EOF
ln -s /etc/nginx/sites-available/thanh-le /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```
✅ `nginx -t` must say **syntax is ok** and **test is successful**.

### 1.5 🖥️ Open the firewall (only if `ufw status` says *active*)
```bash
ufw allow OpenSSH && ufw allow 'Nginx Full'
```

### 1.6 🖥️ HTTPS (only with a domain)
First, at your domain provider, add a DNS **A record** pointing `YOUR_DOMAIN` to `YOUR_VPS_IP`. Then:
```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d YOUR_DOMAIN
```
Certificates renew automatically. Type `exit` to go back to your Mac.

---

## Step 2: Create the deploy key

### 2.1 💻 Create the key pair
```bash
ssh-keygen -t ed25519 -N "" -C "github-deploy" -f ~/.ssh/thanh_le_deploy
```

| File | What it is | Goes to |
|---|---|---|
| `~/.ssh/thanh_le_deploy` | **private** key: secret, never share or commit it | GitHub (step 3) |
| `~/.ssh/thanh_le_deploy.pub` | **public** key | the VPS (step 2.2) |

### 2.2 💻 Install the public key for the `deploy` user
```bash
cat ~/.ssh/thanh_le_deploy.pub | ssh root@YOUR_VPS_IP 'mkdir -p /home/deploy/.ssh && cat >> /home/deploy/.ssh/authorized_keys && chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys'
```

### 2.3 💻 Test it
```bash
ssh -i ~/.ssh/thanh_le_deploy deploy@YOUR_VPS_IP 'echo ok'
```
✅ It must print **`ok`** without asking for a password.

---

## Step 3: Store the secrets in GitHub

### 3.1 💻 Create the `production` environment
```bash
gh api -X PUT repos/thongdang2708/Christmas-Mass-2026-/environments/production
```

### 3.2 💻 Add the secrets and the site address
```bash
gh secret set SSH_HOST --env production --body "YOUR_VPS_IP"
gh secret set SSH_USER --env production --body "deploy"
gh secret set SSH_PRIVATE_KEY --env production < ~/.ssh/thanh_le_deploy
ssh-keyscan YOUR_VPS_IP | gh secret set SSH_KNOWN_HOSTS --env production
gh variable set SITE_URL --env production --body "https://YOUR_DOMAIN/"     # no domain: "http://YOUR_VPS_IP/"
```
If SSH is not on port 22, also run:
```bash
gh secret set SSH_PORT --env production --body "2222"                       # your port
```

### 3.3 💻 Check
```bash
gh secret list --env production
gh variable list --env production
```
✅ You should see `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` and the variable `SITE_URL`.
GitHub never shows secret values, which is normal.

### 3.4 Optional: approve each deploy
🌐 github.com → repository → **Settings → Environments → production → Required reviewers** → add yourself →
**Save protection rules**. Every deploy then waits for your **Approve**.

---

## Step 4: Deploy and check

### 4.1 💻 Re-run the latest workflow
```bash
gh run list --limit 1                      # note the run ID (the long number)
gh run rerun RUN_ID                        # runs the tests and the deploy again
gh run watch RUN_ID                        # live progress
```
(Any new `git push` to `main` also deploys.)

### 4.2 ✅ Check
- [ ] The **Deploy to VPS** log ends with **`✔ Live: …`** and **`✔ Healthy`**
- [ ] `https://YOUR_DOMAIN/` (or `http://YOUR_VPS_IP/`) shows the Thánh Lễ 3D start screen
- [ ] 🖥️ `readlink /var/www/thanh-le/current` shows the live version (the folder is named after the commit)

🎉 From now on, **every `git push` to `main` tests and deploys automatically.**

---

## Everyday commands

| I want to… | 💻 Command |
|---|---|
| Publish a change | `git add . && git commit -m "…" && git push` |
| Watch the pipeline | `gh run watch` |
| Go back to the previous version | `SSH_HOST=YOUR_VPS_IP SSH_USER=deploy SSH_KEY=~/.ssh/thanh_le_deploy DEPLOY_PATH=/var/www/thanh-le npm run deploy:rollback` |
| Deploy from my Mac, without GitHub | `npm run build && SSH_HOST=YOUR_VPS_IP SSH_USER=deploy SSH_KEY=~/.ssh/thanh_le_deploy DEPLOY_PATH=/var/www/thanh-le SITE_URL=https://YOUR_DOMAIN/ npm run deploy` |

---

## If something fails

See the error: 💻 `gh run view --log-failed`

| Message | Fix |
|---|---|
| ⚠ `Deploy skipped: The VPS is not configured yet` | step 3 is not done, or a secret name is misspelled: check with `gh secret list --env production` |
| `Permission denied (publickey)` | redo step 2.2, then 2.3 |
| `Host key verification failed` | redo the `ssh-keyscan` line in step 3.2 |
| `Connection timed out` | wrong IP or port, or the firewall blocks SSH: 🖥️ `ufw allow OpenSSH` |
| `rsync: command not found` | 🖥️ `apt install -y rsync` |
| `mkdir: … Permission denied` | 🖥️ `chown -R deploy:deploy /var/www/thanh-le` |
| `✘ Health check failed` (it rolled back) | `SITE_URL` is wrong, DNS is not ready, or nginx is not serving the site: check step 1.4 and `nginx -t` |
| The deploy is waiting | a required reviewer must approve it: **Actions → the run → Review deployments** |
