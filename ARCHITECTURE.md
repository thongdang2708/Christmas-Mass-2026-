# Architecture — Thánh Lễ Thánh Gia Thất (27/12/2026) in Three.js

This document explains how the app is put together and how data and control flow through it at runtime.
For setup and usage see [README.md](README.md); for the project plan see [PLAN.md](PLAN.md).

> Diagrams use [Mermaid](https://mermaid.js.org/). They render on GitHub and in VS Code's Markdown preview
> (with the *Markdown Preview Mermaid Support* extension).

---

## 1. Overview

A **single-page, client-only** app (Vite + TypeScript + Three.js, no backend).

The core idea: **the Mass is data, the app is an engine that performs it.**

| Concern | Where | Notes |
|---|---|---|
| *What* happens (texts, order, gestures, postures) | `src/content/mass-2026-12-27.json` | Edited by content people, no code |
| *When* it happens | `src/timeline/MassRunner.ts` | The only orchestrator |
| *How* it looks / sounds / is filmed | `scene/`, `actors/`, `voice/`, `camera/` | Independent subsystems |
| *How the user controls it* | `ui/Overlay.ts`, `index.html` | DOM only, talks via callbacks |
| *Wiring + frame loop* | `src/main.ts` | Composition root |

```
christmas_dev_project/
├── index.html                    HUD markup: start screen, chapters, captions, controls, voice panel
├── src/
│   ├── main.ts                   composition root + render loop + keyboard
│   ├── types.ts                  Mass / Cue / Line types, lineId()
│   ├── style.css
│   ├── content/mass-2026-12-27.json   the Mass script (16 cues)
│   ├── timeline/MassRunner.ts    cue/line state machine with its own pausable clock
│   ├── scene/Church.ts           church geometry, lights, congregation, waypoint graph
│   ├── scene/CatholicFurnishings.ts   altar, tabernacle, crucifix, statues, windows, Stations…
│   ├── actors/Figure.ts          procedural character rig: poses, gestures, walking, mouth
│   ├── camera/CameraDirector.ts  shot presets, follow cam, manual orbit
│   ├── voice/VoiceSystem.ts      recorded 3D audio or browser TTS, bells, lip level
│   └── ui/Overlay.ts             DOM controls → handlers; implements RunnerUI
├── scripts/generate-voice.mjs    offline: JSON → TTS/recordings → public/audio/<massId>/
├── public/audio/<massId>/        manifest.json + audio files (optional)
└── tests/  unit/ (Vitest) · e2e/ (Playwright)
```

---

## 2. Component diagram

```mermaid
flowchart TB
    subgraph Content["Content (data)"]
        JSON["mass-2026-12-27.json<br/>16 cues × lines"]
        TYPES["types.ts<br/>Mass · Cue · Line · lineId()"]
    end

    subgraph Offline["Offline tooling"]
        GEN["scripts/generate-voice.mjs<br/>Azure / Google TTS · human recordings"]
        AUDIO[("public/audio/&lt;massId&gt;/<br/>manifest.json + mp3/wav")]
    end

    MAIN["main.ts<br/>composition root · render loop · keyboard"]

    subgraph Engine["Runtime subsystems"]
        RUN["MassRunner<br/>(orchestrator)"]
        CH["Church + CatholicFurnishings<br/>scene · posture · waypoint graph"]
        FIG["Figure ×4<br/>priest · lector · 2 servers"]
        CAM["CameraDirector"]
        VOX["VoiceSystem"]
        UI["Overlay (RunnerUI)"]
    end

    JSON --> RUN
    TYPES -.-> RUN
    JSON --> GEN --> AUDIO --> VOX

    MAIN -->|creates & wires| RUN & CH & FIG & CAM & VOX & UI

    RUN -->|setPosture, route| CH
    RUN -->|walkTo, setPose, gesture| FIG
    RUN -->|cut preset| CAM
    RUN -->|speak, ring, preload, pause/resume| VOX
    RUN -->|setCue, caption, setPaused, finished| UI

    UI -->|onStart / onJump / onTogglePause| MAIN
    UI -->|onVoice settings| MAIN
    VOX -->|level → mouth| FIG
    VOX -.->|PositionalAudio on head bones| FIG
```

**Dependency rule:** only `MassRunner` knows the order of the Mass. Subsystems never call each other
(the one exception, lip level → mouth, is wired in `main.ts` each frame). The UI never touches the 3D
scene; it only raises callbacks that `main.ts` forwards to the runner, camera or voice.

---

## 3. The content model

```mermaid
classDiagram
    class Mass {
        id: "2026-12-27"
        celebration, rank, color
        source: url, missalUrl, credit
        cues: Cue[]
    }
    class Cue {
        id: "bai_giang"
        chapter, title, ref?
        camera: CameraPreset
        posture: stand|sit|kneel
        priestAt: entrance|altar|chair|ambo
        lectorAt?: seat|ambo
        lines: Line[]
    }
    class Line {
        speaker: priest|lector|cantor|congregation|choir|none
        text: string
        ref?: scripture reference (placeholder when text is "")
        pose?, gesture?, posture?
        hold?: seconds
        sfx?: bell|bells
    }
    Mass "1" *-- "16" Cue
    Cue "1" *-- "n" Line
```

- **Line id** = `${cue.id}_${nn}` (e.g. `bai_giang_03`) via `lineId()`. The same function is used by
  `generate-voice.mjs`, so audio files map 1:1 to lines.
- **Placeholders:** copyrighted readings/prayers have `text: ""` + `ref`. The runner shows the reference
  as a caption and, for scripture, the reader announces the passage aloud via `content/refs.ts`
  (`Lc 2,22-40` → "Bài Tin Mừng theo thánh Lu-ca, chương 2, câu 22 đến 40."). Priest's prayers stay captions only.
- **Stage directions** in parentheses, e.g. `(Ca đoàn hát ca tiến lễ)`, are shown but not read (`spokenText()`).
- Cue order follows the Order of Mass: Nhập lễ → Chào → Vinh danh → … → Kinh nguyện Thánh Thể → Hiệp lễ →
  Kết lễ → Ra về. `tests/unit/content.test.ts` enforces it.

---

## 4. Startup flow

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant M as main.ts
    participant V as VoiceSystem
    participant R as MassRunner
    participant U as Overlay

    B->>M: load module
    M->>M: renderer (quality=low?), scene, camera
    M->>M: new Church, Figures (priest, lector, servers)
    M->>V: new VoiceSystem(camera); attach(priest.head / lector.head); attachCongregation()
    M->>V: voiceReady = init(massId)  (fetch manifest, load TTS voices, settings)
    M->>U: new Overlay(mass, handlers)
    M->>R: new MassRunner(mass, church, priest, lector, voice, director, ui)
    M->>R: start(0); setPaused(true)   — scene staged, waiting
    M->>B: setAnimationLoop(frame)
    V-->>M: voiceReady resolves
    M->>U: setVoiceInfo(), initVoiceControls()

    Note over B,U: User clicks "Bắt đầu" (audio needs a user gesture)
    U->>M: onStart()
    M->>V: unlock()  (resume AudioContext)
    M->>M: await voiceReady
    M->>R: start(0)  → run loop begins
```

Dev shortcut `?cue=N` skips the start screen and calls `runner.start(N)` once `voiceReady` resolves.

---

## 5. Frame loop (`main.ts`)

Every animation frame, in this order:

```mermaid
flowchart LR
    T["Timer.update<br/>dt = min(delta, 0.5) × speed"] --> RT["runner.tick(dt)<br/>advance Mass clock,<br/>resolve due waits"]
    RT --> VU["voice.update(dt)<br/>analyser → levels"]
    VU --> MO["priest/lector.mouth =<br/>voice.level()"]
    MO --> FU["figures.update(motionDt)<br/>motionDt = 0 when paused"]
    FU --> SV["servers follow<br/>church.posture"]
    SV --> CU["church.update<br/>(flames, lamp flicker)"]
    CU --> DU["director.update(dt)"]
    DU --> RR["renderer.render"]
```

- **Two clocks.** Rendering always runs; the **Mass clock** (`runner.tick`) stops while paused, and figures get
  `motionDt = 0`, so the whole scene freezes mid-gesture or mid-walk and continues exactly from there.
- `dt` is capped at 0.5 s so a slow device or a throttled tab keeps real time instead of drifting.
- **Dynamic resolution** (`adaptResolution`): if frames average slower than 40 fps the pixel ratio drops by 0.25
  (down to 0.75); with headroom it climbs back, but never to a level that was already too slow.
- Walking and gestures are time-based (not per-frame), so motion speed is frame-rate independent.

---

## 6. Runtime flow of the Mass (`MassRunner`)

### 6.1 Cue loop

```mermaid
flowchart TD
    S(["start(index)"]) --> G["gen++ · clear timers · cancel speech<br/>place priest & lector where they'd be"]
    G --> C{"next cue?"}
    C -- no --> F(["ui.finished()"])
    C -- yes --> A["ui.setCue · camera.cut(preset)<br/>church.setPosture(cue.posture)<br/>voice.preload(this cue + next)"]
    A --> W["start walks if station changes<br/>priest: route(from,to) → walkTo()<br/>lector: same"]
    W --> L{"next line?"}
    L -- yes --> LINE["perform line (6.2)"] --> L
    L -- no --> E["await both walks · wait 0.8 s"] --> C
```

### 6.2 One line

```mermaid
flowchart TD
    L0(["line j"]) --> L1["await speaker's walk<br/>(priest / lector reaches station first)"]
    L1 --> L2["line.posture → church.setPosture<br/>line.pose → priest.setPose<br/>line.gesture → priest.gesture() (async)<br/>line.sfx → voice.ring(3 | 6)"]
    L2 --> O["speaker = choir → start voice.organ()<br/>(if not already playing)"]
    O --> D{"kind of line?"}
    D -- "text empty + ref<br/>(copyrighted)" --> P["caption 'placeholder'<br/>scripture → speak announceRef(ref)<br/>wait ≥ hold ?? 2 (prayers: 5 s silent)"]
    D -- "voiced speaker<br/>(priest, lector, cantor,<br/>congregation, choir)" --> V["speech = voice.speak(id, speaker, text)<br/>caption(line, speech.mode)<br/>await speech.done and hold"]
    D -- "action ('none')" --> Q["caption 'silent'<br/>wait(hold ?? 4)"]
    P & V & Q --> OS["next line not choir → organ.stop()"]
    OS --> G2["await gesture · wait 0.5 s"]
    G2 --> X{"alive()?<br/>gen unchanged"}
    X -- yes --> N(["next line"])
    X -- no --> STOP(["abandon run"])
```

### 6.3 Concurrency model

- `wait(s)` returns a promise resolved by `tick()` when the **Mass clock** passes `time + s`. All delays
  (holds, gestures, caption-only lines) use it, so pause/speed affect everything uniformly.
- **Cancellation by generation:** `start()` increments `gen`. An old `run()` keeps awaiting, but every step
  checks `alive()` and returns when its `gen` is stale. Timers are cleared and the current speech is cancelled,
  so jumping never leaves two runs talking at once.
- **Jumping** places characters directly at the station of the previous cue (no replaying walks).

### 6.4 Pause / resume

```mermaid
sequenceDiagram
    participant U as Overlay / keyboard
    participant R as MassRunner
    participant V as VoiceSystem
    U->>R: setPaused(true)
    R->>V: pause()  — stop utterance, suspend AudioContext
    R->>U: setPaused(true)  → ▶
    Note over R: tick() ignores dt · figures get motionDt = 0
    U->>R: setPaused(false)
    R->>V: resume()  — resume context; re-speak current sentence
    R->>U: setPaused(false) → ❚❚
```

---

## 7. Voice subsystem

### 7.1 Choosing a mode per line

```mermaid
flowchart TD
    IN(["speak(id, speaker, text)"]) --> K{"voiced speaker and<br/>spokenText(text) not empty?"}
    K -- no --> CAP["captions"]
    K -- yes --> CG{"congregation and<br/>'Đọc lời cộng đoàn' off?"}
    CG -- yes --> CAP
    CG -- no --> MF{"manifest has id<br/>and text matches?"}
    MF -- yes --> REC["recorded<br/>PositionalAudio at speaker's head<br/>+ reverb send"]
    MF -- no --> TTS{"speechSynthesis<br/>available?"}
    TTS -- yes --> BR["browser<br/>vi-VN voice, sentence chunks"]
    TTS -- no --> CAP
    CAP --> CW["done after max(2 s, len × 0.065 s)"]
```

The returned `Speech { mode, done, cancel }` lets the runner show the mode badge on the caption and await the end.

### 7.2 Recorded path (Web Audio graph)

```
AudioBuffer ─► PositionalAudio (priest/lector head) ─┬─► gain ─► AudioListener (camera) ─► speakers
                THREE.Audio ×2 detuned (congregation) └─► send ─► ConvolverNode (church reverb) ─┘
                                     │
                                     └─► AudioAnalyser ─► level() ─► Figure.mouth
```

Bells are synthesized (`ring(n)`: inharmonic partials with exponential decay) into the same graph.
The **organ** (`organ()`: four sine/triangle voices playing an F-major hymn progression, low-passed, with fade-in/out)
also goes into it, so it follows volume and mute and freezes with pause. The choir is voiced through the diffuse
congregation emitters, with the reader voice at a slower rate and higher pitch.

### 7.3 Browser TTS path

- Text is split into **sentences**; one `SpeechSynthesisUtterance` per sentence.
- **Pause** = `cancel()` (the native pause is unreliable in Chrome/Edge); **resume** re-speaks the current sentence.
- **Volume / rate / voice changes** restart the current sentence with the new settings.
- **Watchdog:** if `onend` never fires, the line finishes once the engine is no longer speaking
  (hard cap `expected × 4 + 20 s`), so the Mass cannot freeze.
- Voice selection: user choice, else NamMinh (male) for the priest, HoaiMy (female) for reader and congregation.
  Pitch differs per role only when there is a single Vietnamese voice.

### 7.4 Settings

`localStorage['thanhLe.voice'] = { volume, muted, rate, speakCongregation, voices: { priest?, reader? } }`
changed only through `voice.updateSettings(patch, apply)`.

### 7.5 Offline audio generation

```mermaid
flowchart LR
    J["mass JSON"] --> S["generate-voice.mjs"]
    H["human recordings<br/>public/audio/&lt;id&gt;/*.wav|ogg|m4a|flac"] -->|preferred| S
    S -->|text changed or --force| P["TTS provider<br/>Azure NamMinh/HoaiMy · Google Neural2"]
    P --> O["&lt;lineId&gt;.mp3<br/>(long text chunked and concatenated)"]
    S --> MAN["manifest.json<br/>{ id: { file, text } }"]
```

At runtime a manifest entry is used only if its `text` still matches the JSON, so stale audio is ignored
and the browser voice takes over.

---

## 8. Scene, actors, camera

### Church (`scene/Church.ts`, `scene/CatholicFurnishings.ts`)
- Geometry: nave, vault, columns, sanctuary, altar, ambo, presider's chair, instanced pews and congregation.
- Furnishings: high altar and reredos, tabernacle with the red sanctuary lamp, crucifix, Mary and Joseph,
  stained glass and rose window, Stations of the Cross, Gloria banner, votive candles, fonts.
- `setPosture(stand|sit|kneel)` moves the instanced congregation; `posture` is read by the servers.
- **Navigation:** named stations + waypoint graph; `route(from, to)` (BFS) returns a path that never crosses
  the altar; `stationPos()` / `STATION_FACING` give positions and orientations.

### Figure (`actors/Figure.ts`)
- Procedural rig: shoulder pitch/spread, elbow, bow, dip; head; mouth.
- **Pose** = target arm angles (idle, join, orans, greet, read, preach, offer, handsOver, elevate, walk, kneel),
  blended toward each frame.
- **Gesture** = keyframe sequence on top of the pose (signCross, bless, bow, lavabo, genuflect), timed with the
  runner's `wait` so it pauses with the Mass.
- **walkTo(path, faceY, speed)** → promise resolved after walking and turning; `place()` teleports and cancels a walk.

### CameraDirector (`camera/CameraDirector.ts`)
- `cut(preset, subject)` for nave, pew, sanctuary, altar, ambo, procession (follows the priest).
- **Free navigation** (any input switches auto off; **🎥 Tự động** returns to directed shots):

  | Input | Action |
  |---|---|
  | drag | look around (OrbitControls, damped) |
  | right-drag / Shift+drag | move sideways and up/down (pan) |
  | wheel, trackpad two-finger up/down, pinch (ctrl+wheel), touch pinch | smooth zoom toward the pointer |
  | trackpad two-finger left/right | move sideways |
  | W/S (↑/↓, +/−) · A/D · E/Q | forward/back · left/right · up/down while held |
  | on-screen pad `#nav-pad` | the same moves, hold to move |

- Zoom and held moves are **eased** (pending distance decays exponentially; velocity accelerates to 3 m/s and
  decelerates on release). Zoom pushes the orbit centre ahead, so it never gets stuck at it.
- The camera is clamped **inside the church**; the orbit centre may lie up to 4 m beyond the walls.
- The camera runs on **real time** (`director.update(min(realDt, 0.1))`), independent of the Mass speed and pause.

---

## 9. UI and input

```mermaid
flowchart LR
    subgraph DOM["index.html / Overlay"]
        B1["Bắt đầu"] --> H1[onStart]
        CH["chapter list"] --> H2["onJump(i)"]
        PB["◀ ❚❚ ▶"] --> H2 & H3[onTogglePause]
        AU["Auto cam"] --> H4[onAuto]
        VC["🔊 · volume · ⚙ Giọng<br/>rate · voices · people"] --> H5["onVoice(patch, apply)"]
    end
    KB["keyboard<br/>Space ← → M"] --> H3 & H2 & H5
    H1 & H2 & H3 --> R[MassRunner]
    H4 --> D[CameraDirector]
    H5 --> V[VoiceSystem]
    R -->|RunnerUI| DOM
```

- Jumping stops the organ together with the current speech (`start()` in the runner).
- `Overlay` implements `RunnerUI` (`setCue`, `caption`, `setPaused`, `finished`), so the runner can drive it
  without knowing about the DOM.
- Buttons blur after a click and the keyboard handler ignores form fields, repeats and modifier keys, so
  Space never triggers twice.
- Layout: sidebar at ≥ 1100 px, slide-in panel on smaller screens.

---

## 10. Configuration switches

| Switch | Scope | Effect |
|---|---|---|
| `?quality=low` / `localStorage['thanhLe.quality']='low'` | all builds | pixel ratio 0.5, no shadows, extra lights off |
| `?speed=N` | dev only | Mass clock × N |
| `?cue=N` | all builds | open at cue N |
| `window.__thanhLe` | dev only | handle for e2e tests (runner, voice, figures, church, director) |
| `.env` (`TTS_PROVIDER`, keys, `VOICE_<SPEAKER>`) | `npm run voice` | TTS provider and voices |

---

## 11. Testing architecture

```mermaid
flowchart TB
    subgraph Unit["Vitest — tests/unit (71)"]
        U1["content.test<br/>order of Mass, ids, placeholders"]
        U2["route.test<br/>paths avoid the altar"]
        U3["figure.test<br/>walk timing, pause, gestures, arm independence"]
        U4["runner.test<br/>full Mass with fake voice/UI/camera"]
        U5["voice-script.test<br/>generate-voice with mocked fetch"]
    end
    subgraph E2E["Playwright — tests/e2e (20), real Chrome"]
        E1["fake speechSynthesis<br/>(addInitScript)"]
        E2["page.route → fake manifest + WAV"]
        E3["app.spec: render, furnishings, voice modes,<br/>controls, phone layout, full Mass ×80"]
        E4["voice-controls.spec: pause/resume, volume, mute,<br/>rate, voice choice, keyboard, watchdog"]
    end
```

The narrow interfaces (`RunnerUI`, `Speech`, `wait`) are what make the runner testable without WebGL or audio.

---

## 12. Extension points

| To… | Change |
|---|---|
| Perform another Mass | add `src/content/mass-<date>.json`, import it in `main.ts`, run `npm run voice -- --mass=<date>` |
| Use real readings (after permission) | fill `text` for placeholder lines; regenerate voice |
| Use a real priest's voice | drop files named `<lineId>.wav` into `public/audio/<massId>/`, run `npm run voice:manifest` |
| Replace stand-ins with mocap models | implement the `Figure` surface (`setPose`, `gesture`, `walkTo`, `place`, `update`, `head`, `mouth`) over a GLTF + AnimationMixer; the runner is unchanged |
| Add a station (e.g. credence table) | add a node/edges in `Church.ts`, extend `PriestStation` in `types.ts` |
| Add a camera shot | add a preset in `CameraDirector.ts` and `CameraPreset` |
