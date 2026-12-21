import * as THREE from 'three';
import './style.css';
import massData from './content/mass-2026-12-27.json';
import textsMd from './content/texts-2026-12-27.md?raw';
import { applyTexts } from './content/texts.js';
import type { Mass } from './types';
import { Church } from './scene/Church';
import { Figure } from './actors/Figure';
import { CameraDirector } from './camera/CameraDirector';
import { VoiceSystem } from './voice/VoiceSystem';
import { VideoPlayer } from './media/VideoPlayer';
import { MassRunner } from './timeline/MassRunner';
import { Overlay } from './ui/Overlay';

// Full prayers and readings come from texts-2026-12-27.md (see the instructions at its top).
const texts = applyTexts(massData as Mass, textsMd);
for (const p of texts.problems) console.warn(`texts-2026-12-27.md: ${p}`);
const mass = texts.mass;

// Renderer
// ?quality=low (or localStorage 'thanhLe.quality' = 'low'): for weak phones and software rendering.
const lowQuality = (new URLSearchParams(location.search).get('quality') ?? localStorage.getItem('thanhLe.quality')) === 'low';
const renderer = new THREE.WebGLRenderer({ antialias: !lowQuality, powerPreference: 'high-performance' });
renderer.setPixelRatio(lowQuality ? 0.5 : Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !lowQuality;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
document.querySelector('#app')!.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 120);
scene.add(camera);

// World and characters
const church = new Church(scene);
const priest = new Figure({ robe: 0xf4f1ea, outer: 0xfbf8f0, trim: 0xd4af37, skin: 0xd9a77e, hair: 0x1a1412 });
const lector = new Figure({ robe: 0x2f4a7a, skin: 0xe0b48e, hair: 0x120d0b, height: 0.94 });
scene.add(priest.root, lector.root);
// Two altar servers (giúp lễ): red cassock and white surplice; they kneel with the people.
const servers = [new THREE.Vector3(-2.5, 0.6, -15.3), new THREE.Vector3(3.1, 0.6, -16.5)].map((p, i) => {
  const s = new Figure({ robe: 0x9b1c22, outer: 0xf7f5ee, skin: i ? 0xd9a77e : 0xe2b892, hair: 0x15100c, height: 0.86 });
  s.place(p, i ? -0.5 : 0.45);
  s.setPose('join');
  scene.add(s.root);
  return s;
});
let serverPosture = 'stand';

// Voice (positional, from the characters' heads)
const voice = new VoiceSystem(camera);
voice.attach('priest', priest.head);
voice.attach('lector', lector.head);
voice.attachCongregation();

if (lowQuality) {
  // Fewer lights → much cheaper shaders. Candle and lamp flames stay visible as glowing meshes.
  scene.traverse(o => { if ((o as THREE.PointLight).isPointLight || ((o as THREE.SpotLight).isSpotLight && (o as THREE.SpotLight).castShadow !== true)) o.visible = false; });
  scene.add(new THREE.AmbientLight(0xffe6c8, 0.6));
}

const director = new CameraDirector(camera, renderer.domElement);
// On-screen camera pad: hold a button to move (works with mouse and touch).
for (const b of document.querySelectorAll<HTMLButtonElement>('#nav-pad button')) {
  const [x, y, z] = b.dataset.move!.split(',').map(Number);
  const id = `pad:${b.dataset.move}`;
  const stop = () => { b.classList.remove('down'); director.hold(id, null); };
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); director.hold(id, { x, y, z }); });
  b.addEventListener('pointerup', stop);
  b.addEventListener('pointercancel', stop);
  b.addEventListener('lostpointercapture', stop);
}

let runner: MassRunner;
let started = false;
let firstCue = 0; // where the Mass begins: a part chosen while the voices are still loading replaces it
const params = new URLSearchParams(location.search);
// ?speed=N plays the Mass N× faster (dev/testing only)
const speed = import.meta.env.DEV ? Math.max(0.1, Number(params.get('speed') ?? 1)) : 1;
// Voices and the recordings manifest must be known before the first line is spoken.
const voiceReady = voice.init(mass.id);

const ui = new Overlay(mass, {
  onStart: async () => {
    await voice.unlock();
    await voiceReady;
    started = true;
    runner.start(firstCue);
  },
  onJump: i => { if (started) runner.start(i); else firstCue = i; },
  onTogglePause: () => runner.togglePause(),
  onAuto: () => director.setAuto(!director.auto),
  onVoice: (patch, apply) => { voice.updateSettings(patch, apply); video.setVolume(voice.settings.volume, voice.settings.muted); },
});
director.onAutoChange = on => ui.setAuto(on);
ui.setAuto(true);
// Real recordings ("video" in the Mass script): only their sound is played, at the voice volume.
const video = new VideoPlayer(document.querySelector<HTMLAudioElement>('#mass-recording')!, speed);
video.setVolume(voice.settings.volume, voice.settings.muted);
runner = new MassRunner(mass, church, priest, lector, voice, director, ui, video);
// Set the scene for the first cue, then hold until "Bắt đầu" (audio can only start after a click).
runner.start(0);
runner.setPaused(true);

// ?cue=N opens directly at a part of the Mass (useful for review). Audio stays locked until the first click.
const cueParam = params.get('cue');
if (cueParam !== null) {
  document.querySelector('#start')!.classList.add('hidden');
  firstCue = Number(cueParam);
  voiceReady.then(() => { started = true; runner.start(firstCue); });
  addEventListener('pointerdown', () => voice.unlock(), { once: true });
}

const showVoices = () => {
  ui.setVoiceInfo(voice.recordedCount, voice.browserVoiceName);
  ui.initVoiceControls(voice.settings, voice.availableVoices, {
    priest: voice.voiceFor('priest')?.name ?? null, reader: voice.voiceFor('reader')?.name ?? null,
  });
};
voice.onVoicesChange = speaking => { showVoices(); if (speaking) ui.setMode('browser'); };
voiceReady.then(showVoices);

if (import.meta.env.DEV) {
  // Handle for automated tests (tests/e2e). Not included in production builds.
  (window as any).__thanhLe = { runner, voice, video, priest, lector, church, director, camera, get pixelRatio() { return renderer.getPixelRatio(); }, get started() { return started; } };
}

// Dynamic resolution: if frames get slow (high-DPI screen, busy computer), render fewer pixels so moving the
// camera stays smooth; go back up when there is headroom. Explicit low-quality mode is left alone.
const maxRatio = lowQuality ? 0.5 : Math.min(devicePixelRatio, 2);
let ratio = maxRatio, ceiling = maxRatio, frameAvg = 1 / 60, settle = 0;
function adaptResolution(real: number) {
  if (lowQuality || real <= 0) return;
  frameAvg += (real - frameAvg) * 0.05;
  settle += real;
  if (settle < 2) return; // wait 2 s after each change
  // Never climb back to a level that was already too slow (no see-saw between two resolutions).
  if (frameAvg > 1 / 40 && ratio > 0.75) ceiling = ratio - 0.25;
  const next = frameAvg > 1 / 40 ? Math.max(0.75, ratio - 0.25) : frameAvg < 1 / 57 ? Math.min(ceiling, ratio + 0.25) : ratio;
  if (next !== ratio) { ratio = next; renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight); }
  settle = 0;
}

// Loop
const timer = new THREE.Timer();
timer.connect(document); // pauses cleanly while the tab is hidden
renderer.setAnimationLoop(time => {
  timer.update(time);
  // Up to 0.5 s per frame: on slow devices (or a throttled tab) the Mass keeps real time instead of slowing down.
  const real = Math.min(timer.getDelta(), 0.5);
  const dt = real * speed;
  adaptResolution(real);
  const t = timer.getElapsed();
  runner.tick(dt);
  voice.update(dt, t);
  priest.mouth = voice.level('priest');
  lector.mouth = voice.level('lector');
  const motionDt = runner.paused ? 0 : dt;
  priest.update(motionDt, t);
  lector.update(motionDt, t);
  if (church.posture !== serverPosture) {
    serverPosture = church.posture;
    for (const s of servers) s.setPose(serverPosture === 'kneel' ? 'kneel' : 'join');
  }
  for (const s of servers) s.update(motionDt, t);
  church.update(dt, t);
  director.update(Math.min(real, 0.1)); // camera moves in real time, smoothly even at ×N speed
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
// Keyboard: Space pause/resume · ←/→ previous/next part · M mute. Not while typing in a field or using a slider.
addEventListener('keydown', e => {
  const el = e.target as HTMLElement;
  if (!started || e.repeat || e.metaKey || e.ctrlKey || el.matches('input, select, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); runner.togglePause(); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); runner.start(runner.index + 1); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); runner.start(runner.index - 1); }
  else if (e.code === 'KeyM') ui.toggleMute();
});
