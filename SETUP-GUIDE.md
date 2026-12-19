# Step-by-step guide: GitHub + VPS deployment

Follow the parts in order. Each step says **where** to do it (💻 your Mac, 🖥️ the VPS, 🌐 github.com) and how to
**check** it worked before moving on. Tick the boxes as you go.

Replace these placeholders everywhere:

| Placeholder | Example | Your value |
|---|---|---|
| `YOUR_VPS_IP` | `203.0.113.10` | |
| `YOUR_DOMAIN` | `thanhle.example.com` | |
| `YOUR_GITHUB_USER` | `thongdang2708` | |
| `REPO` | `thanh-le-3d` | |

Time needed: about 45 minutes the first time.

---

## Part A: Put the project on GitHub

### A1. 🌐 Create an empty repository
- [ ] Go to **github.com → + (top right) → New repository**
- [ ] Repository name: `REPO`
- [ ] Choose **Private**
- [ ] Do **not** tick "Add a README", ".gitignore" or "license" (the project already has them)
- [ ] Click **Create repository**

### A2. 💻 Connect your Mac to GitHub (skip if `git push` already works for you)
```bash
ssh-keygen -t ed25519 -C "my-mac" -f ~/.ssh/id_ed25519      # press Enter for the questions
pbcopy < ~/.ssh/id_ed25519.pub                              # copies your public key
```
- [ ] 🌐 **github.com → your photo → Settings → SSH and GPG keys → New SSH key**, paste, **Add SSH key**
- [ ] 💻 Check:
  ```bash
  ssh -T git@github.com
  ```
  ✅ Expected: `Hi YOUR_GITHUB_USER! You've successfully authenticated…`

> This key is only for **you → GitHub**. The deploy key in Part C is a different one, for **GitHub → VPS**.

### A3. 💻 Push the project
```bash
cd ~/Desktop/christmas_dev_project
git remote add origin git@github.com:YOUR_GITHUB_USER/REPO.git
git push -u origin main
```
- [ ] 🌐 Open the repository → tab **Actions**: a run called **CI/CD** has started.

✅ Expected after ~10 minutes: **Type check · unit tests · build** ✅ and **Browser tests** ✅.
**Deploy to VPS** ❌ is **normal for now** (the server is not set up yet).

---

## Part B: Prepare the VPS

### B1. 💻 Log in to the VPS
```bash
ssh root@YOUR_VPS_IP          # or the user your provider gave you
```

### B2. 🖥️ Install the web server and rsync
```bash
sudo apt update && sudo apt install -y nginx rsync
```
- [ ] ✅ Check: open `http://YOUR_VPS_IP` in a browser → "Welcome to nginx!"

### B3. 🖥️ Create the `deploy` user and the site folder
```bash
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/thanh-le/releases
sudo chown -R deploy:deploy /var/www/thanh-le
```
`deploy` has no password and no admin rights: it can only write the website folder. That limits the damage if
its key were ever leaked.

### B4. 🖥️ Install the nginx site
Create the security-headers file:
```bash
sudo tee /etc/nginx/snippets/thanh-le-security.conf >/dev/null <<'EOF'
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
EOF
```
Create the site file:
```bash
sudo nano /etc/nginx/sites-available/thanh-le
```
Paste the contents of [`deploy/nginx.conf`](deploy/nginx.conf) from this project, change
`thanhle.example.com` to `YOUR_DOMAIN`, then save (**Ctrl+O**, **Enter**, **Ctrl+X**).

Turn it on:
```bash
sudo ln -s /etc/nginx/sites-available/thanh-le /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```
- [ ] ✅ `nginx -t` prints `syntax is ok` and `test is successful`

### B5. 🌐 Point your domain to the VPS
At your domain provider, add a DNS record: **type `A`**, **name** = the sub-domain (e.g. `thanhle`),
**value** = `YOUR_VPS_IP`.
- [ ] ✅ Check (may take a few minutes): 💻 `ping YOUR_DOMAIN` shows `YOUR_VPS_IP`

> No domain? You can skip B5 and B6 and use `http://YOUR_VPS_IP/` as the site address. Browsers allow less with
> plain `http` (some voice features), so a domain with HTTPS is recommended.

### B6. 🖥️ Turn on HTTPS
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d YOUR_DOMAIN
```
Answer the questions (email, accept terms). Certificates renew automatically.
- [ ] ✅ `https://YOUR_DOMAIN` opens (a 404 or 403 page is fine: the site is not deployed yet)

---

## Part C: The deploy key (GitHub → VPS)

### C1. 💻 Create the key pair
```bash
ssh-keygen -t ed25519 -N "" -C "github-deploy" -f ~/.ssh/thanh_le_deploy
```
This makes two files:

| File | What it is | Goes to |
|---|---|---|
| `~/.ssh/thanh_le_deploy` | **private** key: secret | GitHub (C3) |
| `~/.ssh/thanh_le_deploy.pub` | **public** key | the VPS (C2) |

### C2. Give the public key to the `deploy` user
💻 Show the public key, and copy the line:
```bash
cat ~/.ssh/thanh_le_deploy.pub
```
🖥️ On the VPS (logged in as root / admin):
```bash
sudo mkdir -p /home/deploy/.ssh
sudo nano /home/deploy/.ssh/authorized_keys        # paste the line, save, exit
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh && sudo chmod 600 /home/deploy/.ssh/authorized_keys
```
- [ ] 💻 ✅ Check, it must **not** ask for a password:
  ```bash
  ssh -i ~/.ssh/thanh_le_deploy deploy@YOUR_VPS_IP 'echo ok'
  ```
  Expected: `ok`

### C3. 💻 Collect the values for GitHub
```bash
pbcopy < ~/.ssh/thanh_le_deploy          # 1) private key → clipboard (paste into SSH_PRIVATE_KEY)
ssh-keyscan YOUR_VPS_IP | pbcopy         # 2) server fingerprint → clipboard (paste into SSH_KNOWN_HOSTS)
```
Copy one, paste it into GitHub (C4), then copy the next.

> ⚠️ Never paste the private key in a chat, an email, or a file in the project. It only goes into GitHub secrets.

### C4. 🌐 Store the secrets in GitHub
In the repository: **⚙ Settings → Environments → New environment** → name: **`production`** (exactly) →
**Configure environment**.

Under **Environment secrets → Add environment secret**, add each one:

| Name (exactly) | Value |
|---|---|
| [ ] `SSH_HOST` | `YOUR_VPS_IP` |
| [ ] `SSH_USER` | `deploy` |
| [ ] `SSH_PRIVATE_KEY` | the whole private key, from `-----BEGIN OPENSSH PRIVATE KEY-----` to `-----END OPENSSH PRIVATE KEY-----` |
| [ ] `SSH_KNOWN_HOSTS` | all the lines from `ssh-keyscan` |
| [ ] `SSH_PORT` | only if your SSH port is not `22` |

Under **Environment variables → Add environment variable**:

| Name | Value |
|---|---|
| [ ] `SITE_URL` | `https://YOUR_DOMAIN/` (or `http://YOUR_VPS_IP/`) |

Recommended, on the same page:
- [ ] **Deployment protection rules → Required reviewers** → add yourself → **Save protection rules**
  (every deploy then waits for your **Approve**)
- [ ] **Deployment branches and tags → Selected branches** → add `main`

---

## Part D: First deploy

### D1. 🌐 Run it
**Actions** → the CI/CD run from A3 → **Re-run jobs → Re-run failed jobs**.
(If you added a required reviewer: click **Review deployments → production → Approve and deploy**.)

### D2. ✅ Check
- [ ] The run is all green: **check ✅ → Browser tests ✅ → Deploy to VPS ✅**
- [ ] The deploy log ends with `✔ Live: <commit>` and `✔ Healthy`
- [ ] `https://YOUR_DOMAIN` shows the start screen of Thánh Lễ 3D, and **Bắt đầu** plays the Mass

🎉 Done. From now on, **every `git push` to `main` tests and deploys automatically.**

---

## Everyday use

| I want to… | Do this |
|---|---|
| Publish a change | 💻 `git add . && git commit -m "…" && git push` → watch **Actions** |
| Try a change without publishing | `git switch -c my-change`, push, open a **Pull request**: tests run, nothing is deployed |
| Go back to the previous version | 💻 `SSH_HOST=YOUR_VPS_IP SSH_USER=deploy SSH_KEY=~/.ssh/thanh_le_deploy DEPLOY_PATH=/var/www/thanh-le npm run deploy:rollback` |
| Redeploy an older version | 🌐 **Actions** → an older successful run → **Re-run all jobs** |
| See which version is live | 🖥️ `readlink /var/www/thanh-le/current` (the folder name is the commit id) |

---

## If something goes wrong

Open the failed run in **Actions**, click the red ❌ step, and read the last lines.

| Message | Fix |
|---|---|
| `Permission denied (publickey)` | C2 again: the public key is not in `/home/deploy/.ssh/authorized_keys`, or `SSH_USER` is not `deploy`, or the private key in `SSH_PRIVATE_KEY` was pasted incompletely |
| `Host key verification failed` | `SSH_KNOWN_HOSTS` is empty or outdated: repeat C3 step 2 and update the secret |
| `Connection timed out` | wrong `SSH_HOST`/`SSH_PORT`, or the VPS firewall blocks SSH: 🖥️ `sudo ufw allow OpenSSH` |
| `rsync: command not found` | 🖥️ `sudo apt install -y rsync` |
| `mkdir: … Permission denied` | 🖥️ `sudo chown -R deploy:deploy /var/www/thanh-le` |
| `✘ Health check failed` (and rolled back) | `SITE_URL` wrong, DNS not ready, or nginx not serving `/var/www/thanh-le/current`: check B4–B6 |
| Deploy job skipped | it only runs for pushes to `main` after both test jobs pass |
| Deploy waiting | a required reviewer must approve: **Review deployments** |
| Browser tests ❌ | download **playwright-report** under **Artifacts** at the bottom of the run, or send the error message for help |

More details: [DEPLOY.md](DEPLOY.md) (how the pipeline works) · [ARCHITECTURE.md](ARCHITECTURE.md) (how the app works).
