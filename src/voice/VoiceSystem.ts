import * as THREE from 'three';
import type { Speaker } from '../types';
import { spokenText } from '../types';

/**
 * Voice for the Mass.
 *
 * Priority per line:
 *  1. "recorded": an audio file listed in /audio/<massId>/manifest.json (a real recording or a TTS file
 *     made by `npm run voice`). The file is played with THREE.PositionalAudio attached to the speaker's
 *     head, so the voice comes from the priest or lector in 3D space, with church reverb.
 *  2. "browser": the browser's built-in Vietnamese voice (Web Speech API, vi-VN). This works with no setup
 *     but is not positional.
 *  3. "captions": no voice is available, so the caption is shown for a reading-time estimate.
 *
 * The choir is voiced through the diffuse congregation emitters (no single position), and `organ()` plays a
 * soft accompaniment under sung parts, so the hymns and acclamations are never silent.
 *
 * `level(speaker)` returns 0..1 and drives the character's mouth (lip movement).
 */

type VoiceKey = 'priest' | 'lector' | 'congregation';
interface ManifestEntry { file: string; text: string }
export type VoiceMode = 'recorded' | 'browser' | 'captions';

export interface Speech { done: Promise<void>; cancel(): void; mode: VoiceMode }

const keyOf = (s: Speaker): VoiceKey | null =>
  s === 'priest' ? 'priest' : s === 'lector' || s === 'cantor' ? 'lector' : s === 'congregation' || s === 'choir' ? 'congregation' : null;

/** How many times a sentence that failed (an online voice that lost its connection) is tried again. */
const RETRIES = 2;

export class VoiceSystem {
  readonly listener = new THREE.AudioListener();
  private ctx = this.listener.context;
  private manifest: Record<string, ManifestEntry> = {};
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private loader = new THREE.AudioLoader();
  private emitters = new Map<VoiceKey, THREE.Audio<any>[]>();
  private analysers = new Map<VoiceKey, THREE.AudioAnalyser>();
  private reverbSend: GainNode;
  private viVoices: SpeechSynthesisVoice[] = [];
  /** Called when the browser's list of Vietnamese voices changes after init(); `speaking`: the line on screen is now said aloud. */
  onVoicesChange: ((speaking: boolean) => void) | null = null;
  /** The line shown as a caption only because there is no voice yet: said aloud if one arrives meanwhile. */
  private unvoiced: { sayAloud(): void } | null = null;
  private browserPulse = 0;
  /** Current browser utterance sequence (one line, split into sentences). */
  private browser: { chunks: string[]; i: number; key: VoiceKey; speaker: Speaker; resolve: () => void; token: number; tries: number } | null = null;
  private browserToken = 0;
  private voiceUnlocked = false;
  private utterance: SpeechSynthesisUtterance | null = null; // kept referenced: Chrome drops onend if it is garbage-collected
  private watchdog = 0;
  private paused = false;
  private restartTimer = 0;

  /** User settings (persisted). */
  readonly settings = loadSettings();
  private levels: Record<VoiceKey, number> = { priest: 0, lector: 0, congregation: 0 };
  private basePath = '';

  constructor(camera: THREE.Camera) {
    camera.add(this.listener);
    // Shared church reverb bus. Every voice sends into it, and it plays back non-positionally (diffuse).
    const convolver = this.ctx.createConvolver();
    convolver.buffer = this.makeImpulse(3.2, 2.6);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.32;
    this.reverbSend.connect(convolver);
    convolver.connect(this.listener.getInput());
  }

  async init(massId: string) {
    this.basePath = `${import.meta.env.BASE_URL}audio/${massId}/`;
    try {
      const res = await fetch(`${this.basePath}manifest.json`, { cache: 'no-cache' });
      if (res.ok && res.headers.get('content-type')?.includes('json')) this.manifest = await res.json();
    } catch { /* no recordings yet */ }
    this.viVoices = await vietnameseVoices();
    // The list can arrive (or grow, with online voices) long after the first wait: keep following it.
    window.speechSynthesis?.addEventListener?.('voiceschanged', () => this.refreshVoices());
    this.listener.setMasterVolume(this.settings.muted ? 0 : this.settings.volume);
    addEventListener('pagehide', () => window.speechSynthesis?.cancel());
  }

  private refreshVoices() {
    const now = installedVietnameseVoices();
    if (!now.length || now.map(v => v.name).join() === this.availableVoices.join()) return;
    this.viVoices = now;
    const line = this.unvoiced;
    this.unvoiced = null;
    line?.sayAloud();
    this.onVoicesChange?.(!!line);
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  async unlock() {
    // Safari lets the browser voice speak only if it first spoke during a click. The first real sentence may
    // come much later (after the entrance recording), so say a silent one now, before anything is awaited.
    if (!this.voiceUnlocked && 'speechSynthesis' in window) {
      this.voiceUnlocked = true;
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  get recordedCount() { return Object.keys(this.manifest).length; }
  get browserVoiceName() { return this.voiceFor('priest')?.name ?? null; }
  /** Vietnamese voices offered by this browser (for the voice pickers). */
  get availableVoices() { return this.viVoices.map(v => v.name); }

  /** Voice used for a role: the user's choice, else a male voice for the priest and a female one for the others. */
  voiceFor(role: 'priest' | 'reader'): SpeechSynthesisVoice | null {
    const chosen = this.viVoices.find(v => v.name === this.settings.voices[role]);
    if (chosen) return chosen;
    // Names such as "Microsoft NamMinh Online (Natural) - Vietnamese (Vietnam)": match whole names, not "Vietnam".
    const male = /namminh|nam minh|\ban\b|\bmale\b/i, female = /hoaimy|hoài my|\blinh\b|\bfemale\b/i;
    const quality = (v: SpeechSynthesisVoice) => (/natural|online|google/i.test(v.name) ? 1 : 0);
    const sorted = [...this.viVoices].sort((a, b) => quality(b) - quality(a));
    return (role === 'priest' ? sorted.find(v => male.test(v.name)) : sorted.find(v => female.test(v.name))) ?? sorted[0] ?? null;
  }

  /** Attach a positional voice to a character's head. */
  attach(speaker: 'priest' | 'lector', head: THREE.Object3D) {
    const audio = new THREE.PositionalAudio(this.listener);
    audio.setRefDistance(3.5);
    audio.setRolloffFactor(0.8);
    audio.setDistanceModel('inverse');
    this.wire(speaker, [audio]);
    head.add(audio);
  }

  /** The congregation is a diffuse crowd: two slightly detuned copies give a "many voices" sound. */
  attachCongregation() {
    const a = new THREE.Audio(this.listener);
    const b = new THREE.Audio(this.listener);
    a.setVolume(0.55);
    b.setVolume(0.4);
    b.setDetune(-45);
    this.wire('congregation', [a, b]);
  }

  private wire(key: VoiceKey, audios: THREE.Audio<any>[]) {
    for (const audio of audios) {
      const send = this.ctx.createGain();
      send.connect(this.reverbSend);
      audio.setFilters([send]); // source → send → (dry) output, and send → reverb
    }
    this.emitters.set(key, audios);
    this.analysers.set(key, new THREE.AudioAnalyser(audios[0], 64));
  }

  /**
   * Change a voice setting. Recorded audio follows immediately; the browser voice re-speaks the current
   * sentence with the new setting when `apply` is true (on slider release), so dragging does not stutter.
   */
  updateSettings(patch: Partial<VoiceSettings>, apply = true) {
    Object.assign(this.settings, patch);
    if (patch.voices) this.settings.voices = { ...this.settings.voices, ...patch.voices };
    saveSettings(this.settings);
    this.listener.setMasterVolume(this.settings.muted ? 0 : this.settings.volume);
    if (apply) this.restartSentence();
  }

  modeFor(id: string, text: string, speaker?: Speaker): VoiceMode {
    if (speaker === 'congregation' && !this.settings.speakCongregation) return 'captions';
    if (this.manifest[id]?.text === text) return 'recorded';
    if (!this.viVoices.length) this.refreshVoices(); // a slow browser may have its voices by now
    return this.viVoices.length ? 'browser' : 'captions';
  }

  speak(id: string, speaker: Speaker, text: string, wait: (s: number) => Promise<void>): Speech {
    const key = keyOf(speaker);
    const say = spokenText(text);
    if (!key || !say) return { done: Promise.resolve(), cancel() {}, mode: 'captions' };
    const mode = this.modeFor(id, text, speaker);
    if (mode === 'recorded') return this.playRecorded(key, this.manifest[id].file);
    if (mode === 'browser') return this.speakBrowser(key, speaker, say);
    let aloud: Speech | null = null;
    let resolve!: () => void;
    const done = new Promise<void>(r => { resolve = r; });
    const line = { sayAloud: () => { aloud = this.speakBrowser(key, speaker, say); void aloud.done.then(resolve); } };
    const forget = () => { if (this.unvoiced === line) this.unvoiced = null; };
    // Captions chosen by the user (the people's parts) stay silent; only a missing voice is waited for.
    this.unvoiced = this.viVoices.length ? null : line;
    // reading time; a little longer for the people's parts so you can say them yourself
    void wait(Math.max(2, say.length * (speaker === 'congregation' ? 0.08 : 0.065))).then(() => {
      if (aloud) return; // now spoken: the line ends with the voice
      forget();
      resolve();
    });
    return { mode, done, cancel: () => { forget(); aloud?.cancel(); } };
  }

  private playRecorded(key: VoiceKey, file: string): Speech {
    const audios = this.emitters.get(key)!;
    let cancelled = false;
    const done = this.load(file).then(buffer => {
      if (cancelled) return;
      return Promise.all(audios.map((audio, i) => new Promise<void>(resolve => {
        if (audio.isPlaying) audio.stop();
        audio.setBuffer(buffer);
        audio.play(i === 0 ? 0 : 0.035);
        // Keep Three's bookkeeping (isPlaying = false) and also resolve when this clip ends.
        const src = audio.source as AudioBufferSourceNode;
        const threeOnEnded = src.onended;
        src.onended = ev => { threeOnEnded?.call(src, ev); resolve(); };
      }))).then(() => {});
    });
    return {
      mode: 'recorded',
      done,
      cancel: () => {
        cancelled = true;
        for (const a of audios) if (a.isPlaying) a.stop();
      },
    };
  }

  /**
   * Browser speech, sentence by sentence. Pause stops the current sentence and resume repeats it from
   * the start: Chrome/Edge often ignore speechSynthesis.pause() with online voices, so it is not used.
   */
  private speakBrowser(key: VoiceKey, speaker: Speaker, text: string): Speech {
    this.stopBrowser();
    // Chrome cuts long utterances (~15 s), so speak sentence by sentence.
    const chunks = text.match(/[^.!?:;]+[.!?:;]*/g)?.map(c => c.trim()).filter(Boolean) ?? [text];
    let resolve!: () => void;
    const done = new Promise<void>(r => { resolve = r; });
    const token = ++this.browserToken;
    this.browser = { chunks, i: 0, key, speaker, resolve, token, tries: 0 };
    if (!this.paused) this.speakSentence();
    return {
      mode: 'browser',
      done,
      cancel: () => { if (this.browser?.token === token) this.stopBrowser(); },
    };
  }

  private speakSentence() {
    const b = this.browser;
    const synth = window.speechSynthesis;
    if (!b || this.paused || !synth) return;
    const i = b.i;
    const u = new SpeechSynthesisUtterance(b.chunks[i]);
    // After failed tries, an online voice is given up for this sentence: a voice installed on the computer says it.
    const chosen = this.voiceFor(b.speaker === 'priest' ? 'priest' : 'reader');
    const voice = b.tries > RETRIES ? this.viVoices.find(v => v.localService) ?? chosen : chosen;
    const priestVoice = this.voiceFor('priest'), readerVoice = this.voiceFor('reader');
    u.lang = 'vi-VN';
    if (voice) u.voice = voice;
    const s = this.settings;
    const slow = b.speaker === 'priest' ? 0.92 : b.speaker === 'choir' ? 0.8 : 0.97; // the choir chants slowly
    u.rate = Math.min(2, Math.max(0.5, s.rate * slow));
    // With a single Vietnamese voice, pitch tells the roles apart.
    const sameVoice = priestVoice?.name === readerVoice?.name;
    u.pitch = b.speaker === 'choir' ? 1.15 : sameVoice ? (b.speaker === 'priest' ? 0.8 : 1.1) : 1;
    u.volume = s.muted ? 0 : s.volume * (b.speaker === 'congregation' ? 0.8 : 1);
    u.onboundary = () => { this.browserPulse = 1; };
    const finish = () => {
      if (this.utterance !== u) return; // stale: cancelled for pause, restart or a jump
      this.utterance = null;
      clearTimeout(this.watchdog);
      if (this.browser !== b) return;
      b.i++;
      b.tries = 0;
      if (b.i >= b.chunks.length) { this.browser = null; b.resolve(); } else this.speakSentence();
    };
    u.onend = finish;
    u.onerror = e => {
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      // Online voices (Edge: "… Online (Natural)") often fail the first sentence after a long silence, e.g.
      // after a recording: say it again instead of skipping it silently, then with a voice on the computer.
      if (this.utterance === u && this.browser === b && b.tries <= RETRIES) {
        b.tries++;
        this.utterance = null;
        clearTimeout(this.watchdog);
        clearTimeout(this.restartTimer);
        this.restartTimer = window.setTimeout(() => this.speakSentence(), 300);
      } else finish();
    };
    this.utterance = u;
    // Watchdog: some engines stop speaking but never fire onend. After the expected duration, continue
    // only once the engine reports it is no longer speaking (never cut a slow voice mid-sentence),
    // with a hard limit in case `speaking` is stuck too.
    const started = performance.now();
    const expected = (2500 + b.chunks[i].length * 120) / Math.max(0.5, s.rate);
    const check = () => {
      if (this.utterance !== u) return;
      const elapsed = performance.now() - started;
      if (!synth.speaking || elapsed > expected * 4 + 20000) {
        if (synth.speaking) { this.utterance = null; synth.cancel(); this.utterance = u; }
        finish();
      } else this.watchdog = window.setTimeout(check, 1000);
    };
    clearTimeout(this.watchdog);
    this.watchdog = window.setTimeout(check, expected);
    synth.speak(u);
  }

  /** Stop speaking immediately (jump, next line). The pending line is dropped. */
  private stopBrowser() {
    clearTimeout(this.watchdog);
    clearTimeout(this.restartTimer);
    this.browser = null;
    if (this.utterance) { this.utterance = null; window.speechSynthesis?.cancel(); }
  }

  /** Re-speak the current sentence (after pause, or a change of volume, speed or voice). */
  private restartSentence() {
    if (!this.browser || this.paused) return;
    clearTimeout(this.watchdog);
    this.utterance = null;
    window.speechSynthesis?.cancel();
    clearTimeout(this.restartTimer);
    // Chrome can drop an utterance spoken in the same tick as cancel()
    this.restartTimer = window.setTimeout(() => this.speakSentence(), 80);
  }

  private load(file: string) {
    let p = this.buffers.get(file);
    if (!p) { p = this.loader.loadAsync(this.basePath + file); this.buffers.set(file, p); }
    return p;
  }

  /** Preload the recordings for upcoming lines. */
  preload(ids: string[]) {
    for (const id of ids) { const e = this.manifest[id]; if (e) this.load(e.file).catch(() => {}); }
  }

  pause() {
    this.paused = true;
    this.ctx.suspend();
    clearTimeout(this.watchdog);
    clearTimeout(this.restartTimer);
    if (this.utterance) { this.utterance = null; window.speechSynthesis?.cancel(); }
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.ctx.resume();
    if (this.browser) {
      clearTimeout(this.restartTimer);
      this.restartTimer = window.setTimeout(() => this.speakSentence(), 80);
    }
  }

  /** Call once per frame. */
  update(dt: number, t: number) {
    this.browserPulse = Math.max(0, this.browserPulse - dt * 4);
    for (const key of ['priest', 'lector', 'congregation'] as VoiceKey[]) {
      let target = 0;
      const an = this.analysers.get(key);
      const emitting = this.emitters.get(key)?.[0]?.isPlaying;
      if (an && emitting) target = Math.min(1, an.getAverageFrequency() / 90);
      if (this.browser?.key === key && this.utterance && !this.paused && !this.settings.muted) {
        // No audio signal is available from speechSynthesis, so syllable-like motion is simulated.
        target = 0.25 + 0.45 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 3.1)) + 0.3 * this.browserPulse;
      }
      this.levels[key] += (target - this.levels[key]) * Math.min(1, dt * 18);
    }
  }

  level(key: VoiceKey) { return this.levels[key]; }

  /** Church bell(s): bright, inharmonic partials with a long decay, sent through the reverb. */
  ring(times = 1) {
    const now = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.value = 0.22;
    out.connect(this.listener.getInput());
    out.connect(this.reverbSend);
    for (let n = 0; n < times; n++) {
      const t0 = now + n * 0.9;
      for (const [ratio, amp] of [[1, 1], [2.76, 0.5], [5.4, 0.3], [8.93, 0.15]] as const) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.frequency.value = 1320 * ratio;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(amp, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4 / ratio ** 0.3);
        osc.connect(g).connect(out);
        osc.start(t0);
        osc.stop(t0 + 3);
      }
    }
  }

  /** True while the organ accompaniment is sounding (for tests and the UI). */
  get musicPlaying() { return this.organs > 0; }
  private organs = 0;

  /**
   * Soft organ accompaniment (flute and principal stops) for sung parts: a slow hymn-like chord progression in
   * F major, through the church reverb. It follows the master volume and mute, freezes with pause (the audio
   * context is suspended) and fades out on stop().
   */
  organ(): { stop(): void } {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(0.09, now + 1.5);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1600;
    tone.connect(out);
    out.connect(this.listener.getInput());
    out.connect(this.reverbSend);
    // I – IV – V – vi – IV – I – V – I  (MIDI notes: bass + three upper voices)
    const chords = [[41, 60, 65, 69], [46, 62, 65, 70], [48, 60, 64, 67], [50, 62, 65, 69],
      [46, 62, 65, 70], [41, 60, 65, 69], [48, 60, 64, 70], [41, 60, 65, 69]];
    const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
    const bar = 2.6;
    const bars = 64; // ~2.8 minutes scheduled ahead; sung parts are much shorter
    const oscs: OscillatorNode[] = [];
    for (let v = 0; v < 4; v++) {
      for (const [mult, type, amp] of [[1, 'sine', 0.32], [2, 'triangle', 0.08]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        const g = ctx.createGain();
        g.gain.value = amp * (v === 0 ? 1.3 : 1);
        for (let k = 0; k < bars; k++) {
          const f = hz(chords[k % chords.length][v]) * mult;
          if (k === 0) osc.frequency.setValueAtTime(f, now);
          else osc.frequency.setTargetAtTime(f, now + k * bar, 0.06); // legato change of chord
        }
        osc.detune.value = (v - 1.5) * 3; // a little life between pipes
        osc.connect(g).connect(tone);
        osc.start(now);
        oscs.push(osc);
      }
    }
    this.organs++;
    let stopped = false;
    return {
      stop: () => {
        if (stopped) return;
        stopped = true;
        this.organs--;
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t);
        out.gain.setValueAtTime(out.gain.value, t);
        out.gain.linearRampToValueAtTime(0, t + 1.2);
        for (const o of oscs) o.stop(t + 1.3);
        setTimeout(() => { out.disconnect(); }, 2000);
      },
    };
  }

  private makeImpulse(seconds: number, decay: number) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
    }
    return buf;
  }
}

async function vietnameseVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!('speechSynthesis' in window)) return [];
  if (!speechSynthesis.getVoices().length) {
    await new Promise<void>(r => {
      speechSynthesis.addEventListener('voiceschanged', () => r(), { once: true });
      setTimeout(r, 1500);
    });
  }
  return installedVietnameseVoices();
}

function installedVietnameseVoices(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().replace('_', '-').startsWith('vi'));
}

export interface VoiceSettings {
  volume: number;            // 0..1
  muted: boolean;
  rate: number;              // 0.7..1.3, browser voice speed
  speakCongregation: boolean; // false: the people's parts are shown for you to say
  voices: { priest?: string; reader?: string };
}

const SETTINGS_KEY = 'thanhLe.voice';
function loadSettings(): VoiceSettings {
  const d: VoiceSettings = { volume: 1, muted: false, rate: 1, speakCongregation: true, voices: {} };
  try { return { ...d, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') }; } catch { return d; }
}
function saveSettings(s: VoiceSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}
