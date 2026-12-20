# Videos of the sung parts

Real recordings (mp4) can replace the built-in voice and organ for the sung parts of the Mass.
Only their **sound** is played (nothing is shown: the 3D church stays in view). They follow pause / volume / mute,
and when one ends the Mass goes on. **A missing or broken video never stops the Mass**: the built-in voice sings that part instead.

## 1. Put the files here (the names must match)

```
public/media/2026-12-27/
├── ca-nhap-le.mp4          → Ca nhập lễ
├── dap-ca.mp4              → Đáp ca
├── tung-ho-tin-mung.mp4    → Tung hô Tin Mừng
├── dang-le.mp4             → Chuẩn bị lễ vật   (only the offertory hymn: the priest's actions and prayers stay)
├── hiep-le.mp4             → Nghi thức hiệp lễ   (only the communion hymn: the priest's prayers stay)
└── ca-ket-le.mp4           → Ca kết lễ
```
Test on the Mac: `npm run dev` → http://localhost:5173/

**Any length** (e.g. a 3-minute hymn): the Mass waits until the video ends, then goes on. The only time limit:
a file that does not even *start* loading within 15 s (wrong name, server down) is skipped, and the built-in voice sings instead.

Format: **mp4 (H.264 video + AAC audio)** plays in every browser. Keep them small (720p is plenty): the browser
streams them, so a 3-minute 720p video (≈30–60 MB) starts playing after a second or two.
These files are **not** put in git (see `.gitignore`): they are too big for GitHub.

## 2. Which part uses which file: the Mass script

`src/content/mass-2026-12-27.json`, one `"video"` line per part:
```json
{
  "id": "nhap_le",
  "chapter": "Nghi thức đầu lễ",
  "title": "Ca nhập lễ",
  "video": "media/2026-12-27/ca-nhap-le.mp4",
  ...
}
```
- Another file name → change the path. No video for a part → delete its `"video"` line.
- A video for another part → add a `"video"` line to that cue.
- The video replaces the part's **sung lines** (choir, cantor and the people's sung response); spoken
  lines before or after it (e.g. the priest's prayers in "Nghi thức hiệp lễ") are still spoken. See `sungLines()` in `src/types.ts`.

## 3. Put them on the VPS (once, and again when a video changes)

Videos live **outside the releases**, in `/var/www/thanh-le/media/`, so deploys stay fast:
```bash
npm run media:upload
```
The server settings come from a private file, `.env.deploy` (never committed): copy `.env.deploy.example` and fill it in.
Settings typed in the terminal win over the file: if an upload uses a wrong value (e.g. a placeholder key),
run `unset SSH_HOST SSH_USER SSH_KEY DEPLOY_PATH SITE_URL` and then `npm run media:upload` again.
The script never prints the server's address; only a failed SSH login does (keep that output private).

**One-time nginx change** (as root on the VPS): add this block to `/etc/nginx/sites-available/thanh-le`,
just before `location / {` (it is already in `deploy/nginx.conf`):
```nginx
    location /media/ {
        root /var/www/thanh-le;
        try_files $uri =404;
        add_header Cache-Control "public, max-age=86400";
        include snippets/thanh-le-security.conf;
    }
```
then `nginx -t && systemctl reload nginx`.
Check: `curl -I http://YOUR_SITE/media/2026-12-27/ca-nhap-le.mp4` → `200` and `Content-Type: video/mp4`.

## Where the code is

| File | Role |
|---|---|
| `src/media/VideoPlayer.ts` | Plays the sound of a file; reports "played" or "could not play" |
| `src/timeline/MassRunner.ts` | At a part with `"video"`: plays it instead of the sung lines, or falls back to the voice |
| `index.html` (`#mass-recording`) | The hidden `<audio>` element that plays it |
| `scripts/upload-media.sh` | `npm run media:upload` |
| `scripts/deploy.sh` | Excludes `media/` from releases |

**Permission:** the site is public. Use recordings you are allowed to publish (e.g. your parish choir's own, with their consent).
