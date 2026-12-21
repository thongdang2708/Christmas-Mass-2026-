#!/usr/bin/env node
/**
 * Creates the Vietnamese voice files for every spoken line of a Mass and writes
 * public/audio/<massId>/manifest.json, which the app reads to play positional 3D voice.
 *
 *   npm run voice                 # TTS for new or changed lines (Azure or Google, see .env)
 *   npm run voice -- --force      # regenerate all lines
 *   npm run voice:manifest        # no TTS: index human recordings named <lineId>.(wav|ogg|m4a|mp3)
 *   npm run voice -- --list       # print line ids + text (a recording script for a real priest/lector)
 *   npm run voice -- --mass=src/content/mass-XXXX.json
 *
 * Human recordings always take priority: if <lineId>.wav/.ogg/.m4a exists, TTS is skipped for that line.
 */
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { applyTexts } from '../src/content/texts.js';

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const massPath = path.resolve(root, args.mass ?? 'src/content/mass-2026-12-27.json');
const baseMass = JSON.parse(await readFile(massPath, 'utf8'));
// Full prayers/readings from texts-<massId>.md next to the script (the same merge the app does).
const textsPath = path.join(path.dirname(massPath), `texts-${baseMass.id}.md`);
const { mass, problems } = existsSync(textsPath) ? applyTexts(baseMass, await readFile(textsPath, 'utf8')) : { mass: baseMass, problems: [] };
for (const p of problems) console.warn(`⚠ ${path.basename(textsPath)}: ${p}`);
const outDir = path.join(root, 'public', 'audio', mass.id);
const manifestPath = path.join(outDir, 'manifest.json');

const VOICED = new Set(['priest', 'lector', 'cantor', 'congregation', 'choir']);
// Stage directions in parentheses are shown but not read. Keep in sync with spokenText() in src/types.ts.
const spokenText = text => text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().replace(/\bMaria\b/g, 'Ma-ri-a');
const lineId = (cue, j) => `${cue.id}_${String(j + 1).padStart(2, '0')}`;

const lines = [];
for (const cue of mass.cues) {
  cue.lines.forEach((line, j) => {
    const say = spokenText(line.text ?? '');
    // `text` (as written) is what the app matches; `say` is what is synthesized.
    if (VOICED.has(line.speaker) && say) lines.push({ id: lineId(cue, j), speaker: line.speaker, text: line.text.trim(), say });
  });
}

if (args.list) {
  for (const l of lines) console.log(`${l.id.padEnd(30)} [${l.speaker}] ${l.text}`);
  process.exit(0);
}

await mkdir(outDir, { recursive: true });
const files = new Set(await readdir(outDir));
const old = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : {};
const humanFile = id => ['wav', 'ogg', 'm4a', 'flac'].map(e => `${id}.${e}`).find(f => files.has(f));

const manifest = {};
let made = 0, kept = 0, human = 0, missing = 0;

if (args['manifest-only']) {
  for (const l of lines) {
    const file = humanFile(l.id) ?? (files.has(`${l.id}.mp3`) ? `${l.id}.mp3` : null);
    if (file) { manifest[l.id] = { file, text: l.text, voice: old[l.id]?.voice ?? 'recorded' }; human++; } else missing++;
  }
} else {
  const provider = (process.env.TTS_PROVIDER ?? 'azure').toLowerCase();
  const synth = provider === 'google' ? googleTTS : azureTTS;
  checkKeys(provider);
  for (const l of lines) {
    const hf = humanFile(l.id);
    if (hf) { manifest[l.id] = { file: hf, text: l.text, voice: 'recorded' }; human++; continue; }
    const file = `${l.id}.mp3`;
    if (!args.force && old[l.id]?.text === l.text && files.has(file)) { manifest[l.id] = old[l.id]; kept++; continue; }
    const voice = voiceFor(provider, l.speaker);
    process.stdout.write(`🗣  ${l.id} (${voice.name}) … `);
    const audio = await synth(l.say, voice);
    await writeFile(path.join(outDir, file), audio);
    manifest[l.id] = { file, text: l.text, voice: voice.name };
    made++;
    console.log(`${(audio.length / 1024).toFixed(0)} KB`);
    await new Promise(r => setTimeout(r, 150));
  }
}

await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\n✔ manifest: ${Object.keys(manifest).length}/${lines.length} lines · new TTS ${made} · unchanged ${kept} · human recordings ${human}${missing ? ` · missing ${missing}` : ''}`);
console.log(`  → ${path.relative(root, manifestPath)}`);

// ─── Voices ──────────────────────────────────────────────────────────────────────────────

function voiceFor(provider, speaker) {
  const env = process.env[`VOICE_${speaker.toUpperCase()}`];
  if (provider === 'google') {
    const names = { priest: 'vi-VN-Neural2-D', lector: 'vi-VN-Neural2-A', cantor: 'vi-VN-Neural2-A', choir: 'vi-VN-Neural2-A', congregation: 'vi-VN-Wavenet-C' };
    const rate = { priest: 0.9, lector: 0.95, cantor: 0.85, choir: 0.8, congregation: 0.95 }[speaker];
    const pitch = { priest: -2, lector: 0, cantor: 1, choir: 2, congregation: 0 }[speaker];
    return { name: env ?? names[speaker], rate, pitch };
  }
  const names = { priest: 'vi-VN-NamMinhNeural', lector: 'vi-VN-HoaiMyNeural', cantor: 'vi-VN-HoaiMyNeural', choir: 'vi-VN-HoaiMyNeural', congregation: 'vi-VN-HoaiMyNeural' };
  const rate = { priest: '-10%', lector: '-6%', cantor: '-15%', choir: '-20%', congregation: '-4%' }[speaker];
  const pitch = { priest: '-4%', lector: '+0%', cantor: '+3%', choir: '+5%', congregation: '-2%' }[speaker];
  return { name: env ?? names[speaker], rate, pitch };
}

function checkKeys(provider) {
  const need = provider === 'google' ? ['GOOGLE_TTS_API_KEY'] : ['AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION'];
  const lacking = need.filter(k => !process.env[k]);
  if (lacking.length) {
    console.error(`✖ Missing ${lacking.join(', ')}. Copy .env.example to .env and fill it in,\n  or record the lines yourself and run: npm run voice:manifest`);
    process.exit(1);
  }
}

/** Split long texts (whole Gospel) at sentence ends to respect request limits; MP3 frames concatenate cleanly. */
function chunks(text, max = 1200) {
  const out = []; let cur = '';
  for (const s of text.match(/[^.!?:;]+[.!?:;]*\s*/g) ?? [text]) {
    if ((cur + s).length > max && cur) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// A function declaration (hoisted): the main code above runs before any `const` here is initialised.
function xml(s) {
  return s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
}

async function azureTTS(text, voice) {
  const url = `https://${process.env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const parts = [];
  for (const c of chunks(text, 2500)) {
    const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="vi-VN"><voice name="${voice.name}"><prosody rate="${voice.rate}" pitch="${voice.pitch}">${xml(c)}</prosody></voice></speak>`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': process.env.AZURE_SPEECH_KEY,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
        'User-Agent': 'thanh-le-3d',
      },
      body: ssml,
    });
    if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${await res.text()}`);
    parts.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(parts);
}

async function googleTTS(text, voice) {
  const url = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${process.env.GOOGLE_TTS_API_KEY}`;
  const parts = [];
  for (const c of chunks(text, 1200)) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { text: c },
        voice: { languageCode: 'vi-VN', name: voice.name },
        audioConfig: { audioEncoding: 'MP3', speakingRate: voice.rate, pitch: voice.pitch, sampleRateHertz: 24000 },
      }),
    });
    if (!res.ok) throw new Error(`Google TTS ${res.status}: ${await res.text()}`);
    parts.push(Buffer.from((await res.json()).audioContent, 'base64'));
  }
  return Buffer.concat(parts);
}
