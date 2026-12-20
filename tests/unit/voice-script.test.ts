import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import massData from '../../src/content/mass-2026-12-27.json';
import { applyTexts } from '../../src/content/texts.js';
import type { Mass } from '../../src/types';
import { isVoiced, lineId, spokenText } from '../../src/types';

const root = path.resolve(__dirname, '../..');
const script = path.join(root, 'scripts/generate-voice.mjs');
const tmp = path.join(root, 'tests/.tmp');
const MASS_ID = 'zz-test-mass';
const outDir = path.join(root, 'public/audio', MASS_ID);
const massFile = path.join(tmp, 'mass.json');
const log = path.join(tmp, 'fetch.log');

const baseMass = {
  id: MASS_ID,
  cues: [
    { id: 'a', lines: [
      { speaker: 'priest', text: 'Chúa ở cùng anh chị em.' },
      { speaker: 'congregation', text: 'Và ở cùng cha.' },
      { speaker: 'choir', text: '(Ca đoàn hát)', hold: 3 },
      { speaker: 'lector', ref: 'St 15', text: '' },
      { speaker: 'lector', text: 'A & B <test> "quote"' },
    ] },
    { id: 'b', lines: [{ speaker: 'priest', text: ('Câu dài. ').repeat(400).trim() }] },
  ],
};

const cleanEnv = () => {
  const env: Record<string, string> = { PATH: process.env.PATH!, MOCK_FETCH_LOG: log };
  return env;
};
const run = (args: string[], env: Record<string, string> = cleanEnv(), preload = true) =>
  spawnSync(process.execPath, [...(preload ? ['--import', path.join(__dirname, 'fixtures/mock-fetch.mjs')] : []), script, `--mass=${massFile}`, ...args],
    { env, encoding: 'utf8', cwd: root });
const requests = () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const manifest = () => JSON.parse(readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));

let testMass: typeof baseMass;
beforeEach(() => {
  testMass = structuredClone(baseMass);
  rmSync(tmp, { recursive: true, force: true });
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeFileSync(massFile, JSON.stringify(testMass));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
  rmSync(outDir, { recursive: true, force: true });
});

describe('scripts/generate-voice.mjs', () => {
  it('--list uses the same line ids as the app (real Mass content)', () => {
    const out = execFileSync(process.execPath, [script, '--list'], { cwd: root, encoding: 'utf8' });
    const ids = out.trim().split('\n').map(l => l.split(/\s+/)[0]);
    // the app's Mass: the script plus the full texts from texts-2026-12-27.md
    const mass = applyTexts(massData as Mass, readFileSync(path.join(root, 'src/content/texts-2026-12-27.md'), 'utf8')).mass;
    const expected = mass.cues.flatMap(c => c.lines.map((l, j) => ({ l, id: lineId(c, j) })))
      .filter(({ l }) => isVoiced(l.speaker) && spokenText(l.text)).map(x => x.id); // stage directions are not voiced
    expect(ids).toEqual(expected);
  });

  it('refuses to call TTS without keys and explains the alternatives', () => {
    const r = run([], cleanEnv(), false);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('AZURE_SPEECH_KEY');
    expect(r.stderr).toContain('voice:manifest');
  });

  it('Azure: one MP3 per spoken line, right voices, escaped SSML, manifest written', () => {
    const r = run([], { ...cleanEnv(), AZURE_SPEECH_KEY: 'k', AZURE_SPEECH_REGION: 'southeastasia' });
    expect(r.status, r.stderr).toBe(0);
    const m = manifest();
    expect(Object.keys(m).sort()).toEqual(['a_01', 'a_02', 'a_05', 'b_01']); // choir + empty placeholder skipped
    for (const id of Object.keys(m)) expect(existsSync(path.join(outDir, m[id].file))).toBe(true);
    expect(m.a_01).toMatchObject({ voice: 'vi-VN-NamMinhNeural', text: 'Chúa ở cùng anh chị em.' });
    expect(m.a_02.voice).toBe('vi-VN-HoaiMyNeural');

    const reqs = requests();
    expect(reqs[0].url).toBe('https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1');
    expect(reqs[0].headers['Ocp-Apim-Subscription-Key']).toBe('k');
    expect(reqs[0].body).toContain('xml:lang="vi-VN"');
    const escaped = reqs.find(q => q.body.includes('A &amp; B'));
    expect(escaped.body).toContain('&lt;test&gt; &quot;quote&quot;');
    // the long line is split into several requests, concatenated into one file
    const longReqs = reqs.filter(q => q.body.includes('Câu dài'));
    expect(longReqs.length).toBeGreaterThan(1);
    expect(readFileSync(path.join(outDir, 'b_01.mp3')).length).toBe(6 * longReqs.length);
  });

  it('only regenerates new or changed lines', () => {
    const env = { ...cleanEnv(), AZURE_SPEECH_KEY: 'k', AZURE_SPEECH_REGION: 'x' };
    run([], env);
    const first = requests().length;
    run([], env);
    expect(requests().length).toBe(first); // nothing changed → no calls
    testMass.cues[0].lines[0].text = 'Bình an của Chúa hằng ở cùng anh chị em.';
    writeFileSync(massFile, JSON.stringify(testMass));
    run([], env);
    expect(requests().length).toBe(first + 1);
    expect(manifest().a_01.text).toBe('Bình an của Chúa hằng ở cùng anh chị em.');
  });

  it('Google provider works too', () => {
    const r = run([], { ...cleanEnv(), TTS_PROVIDER: 'google', GOOGLE_TTS_API_KEY: 'g' });
    expect(r.status, r.stderr).toBe(0);
    const reqs = requests();
    expect(reqs[0].url).toContain('texttospeech.googleapis.com');
    expect(JSON.parse(reqs[0].body).voice).toEqual({ languageCode: 'vi-VN', name: 'vi-VN-Neural2-D' });
    expect(manifest().a_01.voice).toBe('vi-VN-Neural2-D');
  });

  it('human recordings win over TTS and are indexed by --manifest-only', () => {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'a_01.wav'), 'RIFF');
    const r = run(['--manifest-only'], cleanEnv(), false);
    expect(r.status, r.stderr).toBe(0);
    expect(manifest()).toEqual({ a_01: { file: 'a_01.wav', text: 'Chúa ở cùng anh chị em.', voice: 'recorded' } });
    expect(r.stdout).toContain('missing 3');

    const r2 = run([], { ...cleanEnv(), AZURE_SPEECH_KEY: 'k', AZURE_SPEECH_REGION: 'x' });
    expect(r2.status).toBe(0);
    expect(manifest().a_01.file).toBe('a_01.wav');
    expect(requests().some(q => q.body.includes('Chúa ở cùng anh chị em.'))).toBe(false);
  });
});
