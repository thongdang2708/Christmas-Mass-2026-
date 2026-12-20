# Thánh Lễ 3D: Lễ Thánh Gia Thất (27/12/2026)

A Mass in 3D, built with Three.js: the priest and lector move, speak in **Vietnamese**, and their voices come from where they stand in the church.

```bash
npm install
npm run dev          # http://localhost:5173  (?cue=8 opens directly at the Gospel)
```

## Voice (giọng đọc)

Each spoken line is played in this order of preference:

| Priority | Source | How it sounds |
|---|---|---|
| 1 | **Audio files** in `public/audio/2026-12-27/` (real recordings or TTS) | `THREE.PositionalAudio` on the speaker's head: the voice comes from the priest or ambo in 3D, with church reverb, and moves the lips |
| 2 | The browser's Vietnamese voice (`speechSynthesis`, vi-VN) | Works with no setup. Not positional. Chrome and Edge ship "Google Tiếng Việt"; on macOS install *Linh* under System Settings → Accessibility → Spoken Content |
| 3 | Captions only | When no Vietnamese voice is available |

### Option A: AI voice (TTS)
```bash
cp .env.example .env     # add an Azure Speech key (or Google TTS)
npm run voice            # creates public/audio/2026-12-27/*.mp3 + manifest.json
```
Priest voice: `vi-VN-NamMinhNeural` (male). Lector, cantor and congregation: `vi-VN-HoaiMyNeural`. You can override these with `VOICE_PRIEST=...` etc. Only new or changed lines are regenerated.

### Option B: a real priest and lector (recommended for the final version)
```bash
npm run voice -- --list  # recording script: line id + speaker + text
```
Record each line as `public/audio/2026-12-27/<lineId>.wav` (or .m4a or .ogg), for example `chao_01.wav`, then run:
```bash
npm run voice:manifest
```
Human recordings always take priority over TTS. You can mix the two: record the priest and use TTS for the rest.

### Camera
Drag to look around · right-drag or Shift+drag to move sideways/up-down · scroll, pinch or the **＋/－** buttons to zoom
toward the pointer · trackpad two-finger left/right to move sideways · keys **W/S** forward/back, **A/D** left/right,
**E/Q** up/down · or hold the arrows of the pad at the bottom right. **🎥 Tự động** returns to the automatic shots.

### Voice controls
- **🔊 / M**: mute. The **volume slider** controls every voice: recorded audio, browser voice and bells.
- **⚙ Giọng**: speech speed (0.7–1.3×), a voice for the priest and a voice for the reader and congregation (by default a male voice such as *NamMinh* for the priest and a female voice such as *HoaiMy* for the others, if the browser has them), and **Đọc lời cộng đoàn**. Turn it off to say the responses yourself: they are shown on screen with time to respond. Settings are remembered.
- **Space** pauses and resumes. **←/→** go to the previous or next part.
- Pause stops the voice immediately. Resume repeats the interrupted sentence from its start, because the browsers' own `speechSynthesis.pause()` is unreliable with online voices.

## Content and copyright
The texts are in `src/content/mass-2026-12-27.json`, based on
[i-Catholic, 27/12/2026](https://i-catholic.org/lich-phung-vu/2026-12-27).
The full readings (St 15; Hr 11; Lc 2,22-40), the psalm verses and the three presidential prayers are **placeholders** (`"text": ""` + `ref`), because the translation is © Tổng Giáo phận Tp.HCM / Nhóm Phiên dịch KPV. Once you have permission, paste each text into its `text` field and run `npm run voice` again. Until then, the reader announces each passage aloud (e.g. "Bài Tin Mừng theo thánh Lu-ca, chương 2, câu 22 đến 40.") and the caption links to the text on i-Catholic. Choir parts are sung by the choir voice over a soft synthesized organ; stage directions in parentheses are shown but not read.

## Deploy (CI/CD)
GitHub Actions runs the type check, unit tests, build and browser tests on every push and pull request, and deploys `main` to your VPS over SSH. Copy-paste setup: **[VPS-DEPLOY-STEPS.md](VPS-DEPLOY-STEPS.md)** · detailed guide: [SETUP-GUIDE.md](SETUP-GUIDE.md) · how it works: [DEPLOY.md](DEPLOY.md).

**Videos of the sung parts** (Ca nhập lễ, Đáp ca, Tung hô Tin Mừng, Nghi thức hiệp lễ, Ca kết lễ): put the mp4 files in `public/media/2026-12-27/`, see **[MEDIA.md](MEDIA.md)**.

**Full prayers and readings** (Kinh Vinh Danh, Bài đọc 1 & 2, Kinh Tin Kính…): paste them into **[src/content/texts-2026-12-27.md](src/content/texts-2026-12-27.md)**, one paragraph per caption (instructions at the top of the file).

## Structure
See **[ARCHITECTURE.md](ARCHITECTURE.md)** for diagrams of the components, startup, frame loop, Mass timeline and voice flow.

```
src/voice/VoiceSystem.ts     positional voice, reverb, lip level, browser fallback, bells
src/actors/Figure.ts         stand-in priest/lector: poses, gestures, walking, lips
src/timeline/MassRunner.ts   plays the Mass cue by cue (voice + motion + captions in sync)
src/scene/Church.ts          church gray-box, grotto, congregation postures
src/camera/CameraDirector.ts automatic camera per cue (drag the view to switch to manual)
scripts/generate-voice.mjs   TTS / recording manifest
```

## Tests
```bash
npm test            # unit tests (Vitest): content, routes, gestures, Mass timeline, voice script
npm run test:e2e    # end-to-end (Playwright, uses your installed Google Chrome)
npm run test:all
```
- **Unit:** checks that the content follows the order of Mass and that the priest never walks through the altar and is at his place before he speaks. Also covers bells at the Gloria and elevations, pause and jump, motion that keeps the same speed at any frame rate, independent arms, and TTS requests to Azure and Google (mocked: no key needed), including SSML escaping, long-text chunking, regenerating only changed lines, and human recordings taking priority.
- **End-to-end:** the start screen, WebGL rendering, Catholic furnishings, the browser Vietnamese voice (pitch, sentence splitting, lip movement), captions-only mode, a **recorded voice played as 3D positional audio from the priest's head**, stale recordings being ignored, the controls (chapters, next/previous, pause with the space bar, auto camera), the phone layout, and a full Mass played at 40× speed.
