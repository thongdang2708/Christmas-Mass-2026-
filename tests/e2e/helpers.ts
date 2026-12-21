import { expect, type Page } from '@playwright/test';

/** Replace the browser's speech engine: a fake Vietnamese voice (or none) that records what it is asked to say. */
export async function fakeSpeech(page: Page, opts: { vietnamese: boolean; ms?: number; voices?: string[]; neverEnd?: boolean; online?: string[]; fail?: number; onlineFails?: boolean; voicesAfter?: number }) {
  // Tests never depend on the real videos someone may have in public/media/: they answer 404 (the app then
  // uses its voice). Video tests register their own route afterwards, which takes precedence.
  await page.route('**/media/**/*.mp4', r => r.fulfill({ status: 404, body: '' }));
  await page.addInitScript(({ vietnamese, ms, voices, neverEnd, online, fail, onlineFails, voicesAfter }) => {
    // Software rendering in headless Chrome is slow: use the app's low-graphics mode unless a test asks otherwise.
    localStorage.setItem('thanhLe.quality', 'low');
    const said: { text: string; lang: string; voice?: string; pitch: number; rate: number; volume: number }[] = [];
    (window as any).__said = said;
    (window as any).__cancels = 0;
    const vi = [
      // online: like Edge's "… Online (Natural)" voices, which need Microsoft's service
      ...(online ?? []).map(name => ({ name, lang: 'vi-VN', default: false, localService: false, voiceURI: name })),
      ...(voices ?? ['Fake Tiếng Việt']).map(name => ({ name, lang: 'vi-VN', default: false, localService: true, voiceURI: name })),
    ];
    // fail: the next N sentences fail ("synthesis-failed"), as an online voice does after a long silence;
    // onlineFails: an online voice never works (no connection).
    let failures = fail;
    const en = { name: 'Samantha', lang: 'en-US', default: true, localService: true, voiceURI: 'Samantha' };
    let current: any = null;
    let timer: any = null;
    const synth = {
      speaking: false, paused: false, pending: false,
      // voicesAfter: the browser gives an empty list for the first N ms (Chrome while its voices load)
      getVoices: () => (performance.now() < voicesAfter ? [] : vietnamese ? [...vi, en] : [en]),
      speak(u: any) {
        // The silent sentence said on the first click to unlock the voice (Safari) is not part of the Mass.
        if (!u.text.trim()) { (window as any).__unlocks = ((window as any).__unlocks ?? 0) + 1; setTimeout(() => u.onend?.({}), 0); return; }
        said.push({ text: u.text, lang: u.lang, voice: u.voice?.name, pitch: u.pitch, rate: u.rate, volume: u.volume });
        current = u; synth.speaking = true;
        if (failures > 0 || (onlineFails && u.voice && !u.voice.localService)) {
          failures--;
          timer = setTimeout(() => { synth.speaking = false; current = null; u.onerror?.({ error: 'synthesis-failed' }); }, 50);
          return;
        }
        u.onboundary?.({});
        // neverEnd: the engine finishes speaking but never fires onend (a real Chrome bug)
        timer = setTimeout(() => { synth.speaking = false; current = null; if (!neverEnd) u.onend?.({}); }, ms);
      },
      cancel() {
        (window as any).__cancels++;
        clearTimeout(timer);
        if (current) { const u = current; current = null; u.onerror?.({ error: 'interrupted' }); u.onend?.({}); }
        synth.speaking = false;
      },
      pause() { synth.paused = true; }, resume() { synth.paused = false; },
      addEventListener(type: string, fn: () => void) {
        if (type === 'voiceschanged' && voicesAfter) setTimeout(fn, Math.max(0, voicesAfter - performance.now()) + 20);
      },
      removeEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    (window as any).SpeechSynthesisUtterance = class { text: string; lang = ''; voice: any = null; rate = 1; pitch = 1; volume = 1; onend: any; onerror: any; onboundary: any; constructor(t: string) { this.text = t; } };
  }, { vietnamese: opts.vietnamese, ms: opts.ms ?? 300, voices: opts.voices ?? null, neverEnd: opts.neverEnd ?? false, online: opts.online ?? [], fail: opts.fail ?? 0, onlineFails: opts.onlineFails ?? false, voicesAfter: opts.voicesAfter ?? 0 });
}

/** Set a range input like a user dragging then releasing it. */
export async function setRange(page: Page, selector: string, value: number) {
  await page.locator(selector).evaluate((el: HTMLInputElement, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

export const said = (page: Page) => page.evaluate(() => (window as any).__said) as Promise<{ text: string; voice?: string; pitch: number; rate: number; volume: number }[]>;

/** Collect console errors and uncaught exceptions; assert none at the end of a test. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g|\/media\/.*\.(mp4|webm|mov)/.test(m.text() + (m.location().url ?? ''))) errors.push(m.text()); });
  // Only the app's own requests: a third-party hiccup (e.g. Google Fonts) is not an app error.
  // Videos (media/) are optional: a missing one gives 404 and the app uses its own voice instead.
  const own = (url: string) => url.startsWith('http://localhost') && !/\/media\/.*\.(mp4|webm|mov)$/.test(url);
  page.on('requestfailed', r => { if (own(r.url())) errors.push(`request failed: ${r.url()}`); });
  page.on('response', r => { if (r.status() >= 400 && own(r.url())) errors.push(`${r.status()} ${r.url()}`); });
  return { check: () => expect(errors, errors.join('\n')).toEqual([]) };
}

export const caption = (page: Page) => page.locator('#caption');

/** A short WAV (mono 16-bit) with a speech-like amplitude envelope, to stand in for a recording. */
export function makeWav(seconds = 1.5, rate = 16000) {
  const n = Math.floor(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = 0.5 + 0.5 * Math.sin(2 * Math.PI * 4 * t); // syllable rhythm
    const s = env * (0.6 * Math.sin(2 * Math.PI * 180 * t) + 0.3 * Math.sin(2 * Math.PI * 720 * t));
    buf.writeInt16LE(Math.round(s * 20000), 44 + i * 2);
  }
  return buf;
}
