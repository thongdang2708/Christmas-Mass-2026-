# Thánh Lễ 3D: an animated priest celebrating a full Mass (Three.js)

**Goal:** a real-time 3D church in the browser, where an animated **priest (Cha chủ tế)** celebrates the whole Mass with **realistic, motion-captured movement**. Altar servers, readers and a choir take part as well. All words and captions are in **Vietnamese**.

**Content source:** [i-Catholic, Lịch Phụng Vụ 27/12/2026](https://i-catholic.org/lich-phung-vu/2026-12-27)
(Readings: bản dịch Nhóm Phiên dịch Các Giờ Kinh Phụng Vụ · © Tổng Giáo phận Tp.HCM. **Permission is needed before the full texts are published.** See §7.)

---

## 1. The celebration being shown

| Field | Value |
|---|---|
| Date | **Chúa Nhật 27/12/2026** |
| Celebration | **Lễ Thánh Gia Thất (Chúa Giêsu, Đức Maria, Thánh Giuse)**, a Feast (*Lễ kính*) |
| Season | Mùa Giáng Sinh, liturgical Year B |
| Vestment colour | **White**: chasuble, stole and altar cloths |
| Gloria / Creed | Both are said (it is a feast in the Christmas season, on a Sunday) |

| Part | Reference (from i-Catholic) |
|---|---|
| Ca nhập lễ | Lc 2,16 |
| Bài đọc 1 | St 15,1-6; 21,1-3, *"Một kẻ do chính ngươi sinh ra, mới thừa kế ngươi."* |
| Đáp ca | Tv 104,1-2.3-4.5-6.8-9. Đ: *"Chính Đức Chúa là Thiên Chúa chúng ta, giao ước đã lập ra, muôn đời Người nhớ mãi."* |
| Bài đọc 2 | Hr 11,8.11-12.17-19, *"Đức tin của ông Áp-ra-ham, của bà Xa-ra và của ông I-xa-ác."* |
| Tung hô Tin Mừng | Hr 1,1-2 |
| Tin Mừng | Lc 2,22-40, *"Hài Nhi ngày càng lớn lên, đầy khôn ngoan."* |
| Ca hiệp lễ | Br 3,38 |
| Lời nguyện nhập lễ, tiến lễ, hiệp lễ | Not on the calendar page. They are on the linked page `…/2026-12-27/sach-le`, which needs to be fetched or entered by hand. |

> All texts are kept in `src/content/masses/2026-12-27.json` (§5). The 3D engine reads **any** Mass from a JSON file of the same shape, so a different date (for example Christmas 2027) means writing a new JSON file, with no code changes.

---

## 2. What the user experiences

1. **Opening:** the user arrives in the nave. The church is filled with people and the choir sings softly.
2. **The Mass plays as one continuous, timed sequence** of about 60 to 70 minutes, which the user can also replay in a shorter "highlights" version of about 15 minutes.
3. **Camera modes:**
   - *Ngồi giữa giáo dân* (in a pew, first person)
   - *Góc cung thánh* (cinematic, with automatic cuts between angles)
   - Free orbit
4. **On-screen UI:**
   - Vietnamese captions for every spoken and sung part.
   - A chapter list for the rites (*Nghi thức đầu lễ → Phụng vụ Lời Chúa → Phụng vụ Thánh Thể → Nghi thức kết lễ*), so the user can jump to any section.
   - The parts the congregation says (*"Và ở cùng cha"*, *"Amen"*) appear as prompts, so the user can respond.
5. **Disclaimer:** *"Đây là mô phỏng nhằm mục đích giáo dục và chiêm niệm, không thay thế việc tham dự Thánh Lễ."* (This is a simulation for learning and prayer. It does not replace attending Mass.)

---

## 3. "Real motion": how the priest moves

### 3.1 Pipeline
```
Motion capture session ─► Clean-up & retarget (Blender) ─► Character + vestments
        │                                                         │
        └──► Face/voice capture ──► Lip-sync visemes ─────────────┤
                                                                   ▼
                                         GLB (skinned mesh + ~40 animation clips)
                                                                   ▼
                              Three.js AnimationMixer, driven by Mass timeline JSON
```

| Step | Recommendation |
|---|---|
| **Performer** | A real priest, or a trained actor coached by a priest, performing the full rite at a real altar or a mock-up of one |
| **Body capture** | **Rokoko Smartsuit** or **Xsens** for the best quality; **Move.ai** (multiple iPhones) for mid-range; **Rokoko Vision / FreeMoCap** as the low-cost option. Capture with **mock props at real altar height** so the hands line up with the chalice, the book and the altar. |
| **Hands/fingers** | Finger capture gloves, or pose the fingers by hand in Blender. They are essential for the blessing gesture, the sign of the cross and holding the Host. |
| **Face + lip-sync** | iPhone ARKit (*Live Link Face*) during voice recording gives 52 blendshapes. The fallback is **Rhubarb Lip Sync** on the Vietnamese audio. |
| **Character** | A Vietnamese-looking priest, built with **Character Creator 4** or **MPFB2 (Blender)**, on a standard humanoid rig. |
| **Vestments** | A white chasuble over an alb, plus a stole. The cloth simulation is computed in Blender for each clip and baked onto extra bones, so it plays cheaply in the browser. |
| **Other actors** | 2 altar servers (*giúp lễ*), 1–2 lectors (*người đọc sách*), 1 cantor (*đáp ca*), a choir and about 150 people in the congregation. The background crowd is instanced, using simpler animations such as sit, stand, kneel and the sign of the cross, which can come from Mixamo. |

### 3.2 Priest animation clip list (captured)
| # | Clip | Used in |
|---|---|---|
| 1 | `procession_walk` (in-place, follows a path) | Nhập lễ |
| 2 | `bow_altar`, `kiss_altar` | Nhập lễ |
| 3 | `incense_altar` (optional, with a thurible) | Nhập lễ |
| 4 | `sign_of_cross`, `greeting_open_arms` (*"Chúa ở cùng anh chị em"*) | Đầu lễ |
| 5 | `orans_pray` (arms raised, loop) | Lời nguyện nhập lễ, Kinh Nguyện Thánh Thể, Kinh Lạy Cha |
| 6 | `sit_chair`, `listen_idle` (loop) | Bài đọc 1, Đáp ca, Bài đọc 2 |
| 7 | `bow_munda_cor` (quiet prayer before the Gospel) | Trước Tin Mừng |
| 8 | `walk_ambo`, `gospel_triple_cross` (forehead, lips, chest) | Tin Mừng |
| 9 | `read_book_loop` (page turn, gaze) | Tin Mừng |
| 10 | `kiss_book` | Sau Tin Mừng |
| 11 | `homily_talk_loop` ×3 variations | Bài giảng |
| 12 | `creed_bow` (*"…nhập thể…"*) | Kinh Tin Kính |
| 13 | `receive_gifts`, `raise_paten`, `pour_wine_water`, `raise_chalice` | Chuẩn bị lễ vật |
| 14 | `lavabo_wash_hands` | Rửa tay |
| 15 | `epiclesis_hands_over` | Kinh Nguyện Thánh Thể |
| 16 | `elevation_host`, `genuflect`, `elevation_chalice`, `genuflect` | Truyền phép |
| 17 | `doxology_raise` | *"Chính nhờ Người…"* |
| 18 | `peace_gesture`, `fraction_break` | Chúc bình an, Bẻ bánh |
| 19 | `show_host_ecce_agnus` | *"Đây Chiên Thiên Chúa…"* |
| 20 | `communion_distribute_loop` | Hiệp lễ |
| 21 | `purify_vessels`, `sit_silence` | Sau hiệp lễ |
| 22 | `final_blessing` (the cross drawn in the air) | Kết lễ |
| 23 | `kiss_altar`, `recess_walk` | Ra về |

Props are attached to and detached from the hand bones at events marked in the timeline (`attach: chalice → hand_R`), so the hands and objects always match.

---

## 3.3 Voice (implemented, see README)
- `VoiceSystem` plays each line from `public/audio/<massId>/<lineId>.*` with **`THREE.PositionalAudio` attached to the speaker's head**, a shared church reverb, a two-voice blend for the congregation, and the audio level driving the lips.
- Sources, in order: human recordings → TTS files (`npm run voice`, Azure or Google vi-VN) → the browser's vi-VN voice → captions.
- With the motion-capture character, the same level (or ARKit/viseme data) drives the face blendshapes instead of the stand-in mouth.

## 4. The Mass timeline (what drives everything)

Each rite is a **cue**. Its duration comes from the length of its audio recording, so voice, motion and captions stay in sync:

```jsonc
{
  "id": "tin_mung",
  "chapter": "Phụng vụ Lời Chúa",
  "audio": "audio/2026-12-27/tin_mung.ogg",
  "actors": {
    "priest": { "path": "chair_to_ambo", "clips": ["walk_ambo", "gospel_triple_cross", "read_book_loop"] },
    "servers": { "clips": ["hold_candles_idle"] },
    "congregation": { "pose": "stand", "atStart": "sign_of_cross_small" }
  },
  "props": [{ "attach": "evangeliary", "to": "priest.hand_L" }],
  "camera": "ambo_medium",
  "lighting": "word_spot",
  "text": "content.tin_mung",          // from 2026-12-27.json
  "responses": [{ "at": 3.2, "vi": "Lạy Chúa, vinh danh Chúa." }]
}
```

The camera paths and cue timings are adjusted visually with **Theatre.js**, an animation editor that runs on top of Three.js, so no one has to tune numbers by hand.

---

## 5. Technical architecture

| Layer | Choice |
|---|---|
| Build | Vite + TypeScript |
| 3D | Three.js (WebGL2), with `AnimationMixer` crossfades between clips and path following for walking |
| Sequencing | Custom `MassTimeline` state machine plus Theatre.js for camera and cue timing |
| Faces | Morph targets for ARKit blendshapes or visemes, driven by a per-cue lip-sync track |
| Audio | Web Audio. The priest's voice is placed in 3D space, with reverb (a recorded church reverb) and separate choir and organ tracks. |
| Text | An HTML caption overlay using **Be Vietnam Pro** or **Noto Serif** (Vietnamese subset) |
| Assets | GLB + Meshopt/Draco, KTX2 textures, baked lightmaps for the church, instanced crowd |
| Hosting | Static hosting on Cloudflare Pages, with a CDN point of presence in Vietnam |

```
christmas_dev_project/
├─ public/
│  ├─ models/   church.glb, priest.glb, servers.glb, lector.glb, crowd.glb, props.glb
│  └─ audio/2026-12-27/   one file per cue (voice), plus choir/organ stems
├─ src/
│  ├─ core/         renderer, loop, loader, quality tiers
│  ├─ actors/       Priest.ts, Server.ts, Lector.ts, Crowd.ts (clip control, prop attach, lip-sync)
│  ├─ timeline/     MassTimeline.ts, cues/*.json, theatre-state.json
│  ├─ camera/       CameraDirector.ts (pew / cinematic / orbit)
│  ├─ ui/           captions, chapter list, responses, disclaimer
│  └─ content/masses/2026-12-27.json   ← liturgical texts (from i-Catholic, with permission)
└─ blender/         church.blend, priest.blend, mocap/ (raw FBX), vestment cloth bakes
```

**Performance budget:** the priest uses about 40k triangles, 1 skinned mesh and ≤ 80 bones including cloth bones. Each crowd figure uses about 2k triangles. The whole scene targets fewer than 150 draw calls. Clips are compressed with `gltf-transform resample` and quantization. Animations are about 6 MB in total and stream in chapter by chapter.

---

## 6. Production plan

| Phase | Work | Duration |
|---|---|---|
| 0. Prep | Get permissions (§7), find a priest consultant, write a shot list of every gesture, write the cue JSON skeleton | 2 weeks |
| 1. Prototype | Graybox church, a Mixamo stand-in priest, the timeline running the full Mass with placeholder clips and captions | 2–3 weeks |
| 2. Capture day | Body + finger + face mocap of every clip in §3.2, plus recording the Vietnamese voice (priest, lectors, cantor) | 1–2 days + 1 week clean-up |
| 3. Characters & church | Priest model with white vestments + cloth bakes, servers, lectors, crowd, church interior, props | 5–6 weeks |
| 4. Integration | Retarget clips, prop attach/detach, lip-sync, camera direction in Theatre.js, reverb | 3–4 weeks |
| 5. Review & polish | **Liturgical review by the priest** (gestures, order, reverence), performance on phones, captions QA | 2–3 weeks |

**Total: about 4 months** for full quality.

---

## 7. Rights and reverence
- **Texts:** the readings are © Tổng Giáo phận Tp.HCM / Nhóm Phiên dịch KPV, published through i-Catholic. **Ask i-Catholic or the Archdiocese in writing** before using the full texts. Until permission is granted, the build shows the references and headings only, with a link to the i-Catholic page.
- **Eucharistic Prayer and Consecration:** decide with the priest consultant how these are shown. Options are the full words and gestures, the gestures with music only, or a respectful fade. The user can never interact with the sacred actions.
- **Performer consent:** if a real priest is captured, get a signed release for their likeness, voice and motion.
- **Music:** use public-domain hymns recorded as new performances, or a licensed parish choir recording.

---

## 8. Open decisions
1. **Target date:** this content is for **27/12/2026, eight days from now.** That is enough time for the Phase 1 prototype (stand-in motion and captions) but not for real motion capture. Choose one:
   (a) a quick prototype for 27/12/2026, then the full version later, or
   (b) the full version, with this Mass as the template and a 2027 date added later.
2. Motion capture budget: suit-based (Rokoko or Xsens) or video-based (Move.ai or FreeMoCap)?
3. Will a real priest perform and give the voice, or an actor with a priest coaching?
