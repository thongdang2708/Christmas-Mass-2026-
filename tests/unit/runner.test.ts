import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import massData from '../../src/content/mass-2026-12-27.json';
import { Figure } from '../../src/actors/Figure';
import { MassRunner } from '../../src/timeline/MassRunner';
import { stationPos } from '../../src/scene/Church';
import type { Line, Mass } from '../../src/types';
import { isVoiced, lineId, sungLines } from '../../src/types';

const mass = massData as Mass;
const style = { robe: 0xffffff, skin: 0xd9a77e, hair: 0x111111 };

interface Caption { cue: number; line: Line; mode: string; priestPos: THREE.Vector3; lectorPos: THREE.Vector3 }

/** video: 'plays' = every configured video plays for 30 s · 'missing' = the files cannot be played · none = no player. */
function setup(video?: 'plays' | 'missing') {
  const priest = new Figure({ ...style, outer: 0xffffff });
  const lector = new Figure(style);
  const captions: Caption[] = [];
  const postures: string[] = [];
  const spoken: { id: string; speaker: string; text: string }[] = [];
  let currentCue = -1;
  let finished = false;
  const cancels: string[] = [];
  const organs: { stop: ReturnType<typeof vi.fn> }[] = [];
  const voice = {
    speak: vi.fn((id: string, speaker: string, text: string, wait: (s: number) => Promise<void>) => {
      spoken.push({ id, speaker, text });
      return { mode: 'browser', done: wait(0.6), cancel: () => cancels.push(id) };
    }),
    ring: vi.fn(), preload: vi.fn(), pause: vi.fn(), resume: vi.fn(),
    organ: vi.fn(() => { const m = { stop: vi.fn() }; organs.push(m); return m; }),
  };
  const church = { setPosture: vi.fn((p: string) => postures.push(p)) };
  const camera = { cut: vi.fn() };
  const ui = {
    setCue: (i: number) => { currentCue = i; },
    caption: (line: Line, mode: string) => captions.push({
      cue: currentCue, line, mode, priestPos: priest.root.position.clone(), lectorPos: lector.root.position.clone(),
    }),
    finished: () => { finished = true; },
  };
  const videos: { src: string; stop: ReturnType<typeof vi.fn> }[] = [];
  const player = {
    play: vi.fn((src: string) => {
      // Like the real player: stop() ends the clip at once, and `done` then resolves to false.
      let stopped!: (ok: boolean) => void;
      const ended = new Promise<boolean>(r => (stopped = r));
      const clip = { src, stop: vi.fn(() => stopped(false)) };
      videos.push(clip);
      const done = video === 'plays' ? Promise.race([runner.wait(30).then(() => true), ended]) : Promise.resolve(false);
      return { done, stop: clip.stop };
    }),
    pause: vi.fn(), resume: vi.fn(), stop: vi.fn(),
  };
  const runner: MassRunner = new MassRunner(mass, church as any, priest, lector, voice as any, camera as any, ui, video ? player : undefined);
  const step = async (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) {
      runner.tick(0.05);
      const d = runner.paused ? 0 : 0.05;
      priest.update(d, t); lector.update(d, t);
      await Promise.resolve(); await Promise.resolve();
    }
  };
  const runToEnd = async (limit = 2000) => { for (let i = 0; i < limit && !finished; i++) await step(1); };
  return { runner, priest, lector, captions, postures, spoken, voice, organs, camera, cancels, videos, player, step, runToEnd, get finished() { return finished; } };
}

describe('MassRunner: a full Mass', () => {
  let s: ReturnType<typeof setup>;
  beforeEach(async () => { s = setup(); s.runner.start(0); await s.runToEnd(); });

  it('reaches the end', () => { expect(s.finished).toBe(true); });

  it('ends after the closing hymn: nothing more plays, and play starts it again from the beginning', async () => {
    expect(s.runner.ended).toBe(true);
    expect(s.captions.at(-1)!.line).toBe(mass.cues.at(-1)!.lines.at(-1)); // "Ca kết lễ" was the last thing shown
    for (const o of s.organs) expect(o.stop).toHaveBeenCalled();           // the music stopped
    const shown = s.captions.length;
    await s.step(30);
    expect(s.captions.length).toBe(shown);                                 // the Mass does not continue or loop
    s.runner.togglePause();                                                // ▶ / Space after the end
    expect(s.runner.ended).toBe(false);
    await s.step(1);
    expect(s.captions.at(-1)!.cue).toBe(0);                                // restarted at "Ca nhập lễ"
  });

  it('shows every line exactly once, in order (empty slots for more text are skipped)', () => {
    const expected = mass.cues.flatMap((c, i) => c.lines.filter(l => !(l.slot && !l.text)).map(l => ({ cue: i, line: l })));
    expect(s.captions.map(c => [c.cue, c.line])).toEqual(expected.map(e => [e.cue, e.line]));
  });

  it('speaks every voiced line (choir included) with its stable id (matches the audio file name)', () => {
    const expected = mass.cues.flatMap(c => c.lines.map((l, j) => ({ l, id: lineId(c, j) })))
      .filter(({ l }) => isVoiced(l.speaker) && l.text)
      .map(({ l, id }) => ({ id, speaker: l.speaker, text: l.text }));
    const placeholderIds = new Set(mass.cues.flatMap(c => c.lines.map((l, j) => (l.text ? '' : lineId(c, j)))));
    expect(s.spoken.filter(sp => !placeholderIds.has(sp.id))).toEqual(expected);
    expect(s.spoken.map(sp => sp.id)).toContain('tung_ho_01'); // "Ha-lê-lui-a" is sung, not silent
    expect(s.spoken.map(sp => sp.id)).toContain('nhap_le_01'); // entrance antiphon
  });

  it('reading placeholders are announced aloud by their reference (full text pending permission)', () => {
    const ph = s.captions.filter(c => c.mode === 'placeholder');
    expect(ph.map(c => c.line.ref)).toEqual(expect.arrayContaining(['St 15,1-6; 21,1-3', 'Hr 11,8.11-12.17-19', 'Lc 2,22-40']));
    const said = Object.fromEntries(s.spoken.map(sp => [sp.id, sp]));
    expect(said['tin_mung_05']).toMatchObject({ speaker: 'priest', text: 'Bài Tin Mừng theo thánh Lu-ca, chương 2, câu 22 đến 40.' });
    expect(said['tung_ho_02'].text).toBe('Câu tung hô, trích thư gửi tín hữu Híp-ri, chương 1, câu 1 đến 2.');
    expect(said['bai_doc_1_02'].text).toMatch(/^Bài trích sách Sáng thế/);
    // the priest's prayers (not scripture) stay captions only
    expect(said['nguyen_nhap_le_03']).toBeUndefined();
  });

  it('the organ plays under every sung part and stops after it', () => {
    const choirCues = new Set(mass.cues.filter(c => c.lines.some(l => l.speaker === 'choir')).map(c => c.id));
    expect(s.organs.length).toBeGreaterThanOrEqual(choirCues.size);
    for (const o of s.organs) expect(o.stop).toHaveBeenCalled();
  });

  it('rings the bells at the Gloria (6) and at both elevations (3)', () => {
    expect(s.voice.ring.mock.calls.map(c => c[0])).toEqual([6, 3, 3]);
  });

  it('the congregation kneels for the Consecration and stands for the Our Father', () => {
    const iKneel = s.postures.indexOf('kneel');
    expect(iKneel).toBeGreaterThan(-1);
    expect(s.postures.slice(iKneel)).toContain('stand');
  });

  it('the priest is at his place before he speaks (altar, chair or ambo)', () => {
    for (const c of s.captions) {
      if (c.line.speaker !== 'priest') continue;
      const station = mass.cues[c.cue].priestAt;
      expect(c.priestPos.distanceTo(stationPos(station)), `${mass.cues[c.cue].id}: ${c.line.text}`).toBeLessThan(0.05);
    }
  });

  it('the lector is at the ambo for the readings', () => {
    for (const c of s.captions) if (c.line.speaker === 'lector' || c.line.speaker === 'cantor') {
      expect(c.lectorPos.distanceTo(stationPos('ambo'))).toBeLessThan(0.05);
    }
  });

  it('the priest leaves in procession at the end', () => {
    expect(s.priest.root.position.distanceTo(stationPos('entrance'))).toBeLessThan(0.05);
  });

  it('the camera follows the cue plan', () => {
    expect(s.camera.cut.mock.calls.map(c => c[0])).toEqual(mass.cues.map(c => c.camera));
  });
});

describe('MassRunner: controls', () => {
  it('jumping to a part cancels the current speech and continues only from there', async () => {
    const s = setup();
    s.runner.start(1);
    await s.step(1.5); // the priest is speaking in "chao"
    const before = s.captions.length;
    s.runner.start(8); // Tin Mừng
    await s.step(30);
    expect(s.cancels.length).toBeGreaterThan(0);
    const after = s.captions.slice(before);
    expect(after[0].cue).toBe(8);
    expect(after[0].line).toBe(mass.cues[8].lines[0]);
    expect(after.every(c => c.cue >= 8)).toBe(true);
    // the priest is placed at his previous station (chair) and then walks to the ambo before speaking
    expect(after[0].priestPos.distanceTo(stationPos('ambo'))).toBeLessThan(0.05);
  });

  it('pause freezes voice, captions and motion; resume continues', async () => {
    const s = setup();
    s.runner.start(0);
    await s.step(3);
    s.runner.setPaused(true);
    expect(s.voice.pause).toHaveBeenCalled();
    const n = s.captions.length, pos = s.priest.root.position.clone();
    await s.step(20);
    expect(s.captions.length).toBe(n);
    expect(s.priest.root.position.equals(pos)).toBe(true);
    s.runner.setPaused(false);
    expect(s.voice.resume).toHaveBeenCalled();
    await s.step(40);
    expect(s.captions.length).toBeGreaterThan(n);
  });

  it('jumping clamps to valid parts', async () => {
    const s = setup();
    s.runner.start(-5); expect(s.runner.index).toBe(0);
    s.runner.start(999); expect(s.runner.index).toBe(mass.cues.length - 1);
  });
});

describe('Videos of the sung parts ("video" in the Mass script)', () => {
  const withVideo = mass.cues.map((c, i) => ({ c, i })).filter(x => x.c.video);

  it('the five sung parts are configured, each with its own file under media/', () => {
    expect(withVideo.map(x => x.c.title)).toEqual(['Ca nhập lễ', 'Đáp ca', 'Tung hô Tin Mừng', 'Chuẩn bị lễ vật', 'Nghi thức hiệp lễ', 'Ca kết lễ']);
    for (const { c } of withVideo) expect(c.video).toMatch(/^media\/2026-12-27\/[a-z-]+\.mp4$/);
    expect(new Set(withVideo.map(x => x.c.video)).size).toBe(withVideo.length);
  });

  it('a video replaces only the sung lines of its part', () => {
    const range = (id: string) => sungLines(mass.cues.find(c => c.id === id)!);
    expect(range('nhap_le')).toEqual({ from: 0, to: 0 });   // the entrance hymn, not the action after it
    expect(range('dap_ca')).toEqual({ from: 0, to: 2 });    // cantor · people's response · cantor
    expect(range('tung_ho')).toEqual({ from: 0, to: 2 });   // Alleluia · verse · Alleluia
    const hiep = mass.cues.find(c => c.id === 'hiep_le')!;
    const r = range('hiep_le');
    expect(r.from).toBe(r.to);
    expect(hiep.lines[r.from].speaker).toBe('choir');       // only the communion hymn: the priest's prayers stay
    expect(range('ra_ve')).toEqual({ from: 0, to: 0 });
    const tien = mass.cues.find(c => c.id === 'tien_le')!;
    expect(range('tien_le')).toEqual({ from: 0, to: 0 });     // the offertory hymn only
    expect(tien.lines[0].text).toContain('ca tiến lễ');
  });

  it('when the videos play, they are used instead of the voice and organ for those lines', async () => {
    const s = setup('plays');
    s.runner.start(0);
    await s.runToEnd();
    expect(s.finished).toBe(true);
    expect(s.videos.map(v => v.src)).toEqual(withVideo.map(x => x.c.video));
    for (const { c, i } of withVideo) {
      const { from, to } = sungLines(c);
      const covered = new Set(Array.from({ length: to - from + 1 }, (_, k) => lineId(c, from + k)));
      expect(s.spoken.filter(x => covered.has(x.id)), c.title).toEqual([]);           // not read by the computer voice
      expect(s.captions.find(x => x.cue === i && x.mode === 'video')?.line, c.title).toBe(c.lines[from]);
    }
    // the rest of "Nghi thức hiệp lễ" (the priest's prayers) is still spoken
    const hiep = mass.cues.find(c => c.id === 'hiep_le')!;
    expect(s.spoken.some(x => x.id === lineId(hiep, 0))).toBe(true);
  });

  it('a missing video never stops the Mass: the built-in voice and organ take over', async () => {
    const s = setup('missing');
    s.runner.start(0);
    await s.runToEnd();
    expect(s.finished).toBe(true);
    expect(s.videos.length).toBe(withVideo.length);                                     // each was tried
    const tungHo = mass.cues.find(c => c.id === 'tung_ho')!;
    expect(s.spoken.filter(x => x.id.startsWith('tung_ho_')).length).toBe(tungHo.lines.length); // and then sung by the voice
    expect(s.organs.length).toBeGreaterThan(0);
  });

  it('pause, jump and the end of the Mass control the video', async () => {
    const s = setup('plays');
    s.runner.start(0);
    await s.step(2);
    expect(s.videos.length).toBe(1);
    s.runner.setPaused(true);
    expect(s.player.pause).toHaveBeenCalled();
    s.runner.setPaused(false);
    expect(s.player.resume).toHaveBeenCalled();
    s.runner.start(3);                                                                   // jump to another part
    expect(s.videos[0].stop).toHaveBeenCalled();
  });

  it('a recording stops when moving to another part, even after the Mass was restarted (Bắt đầu)', async () => {
    // As in the app: the first part is prepared behind the start screen, then "Bắt đầu" restarts it.
    const s = setup('plays');
    s.runner.start(0);
    s.runner.start(0);                       // "Bắt đầu Thánh Lễ"
    await s.step(2);                         // the old run finishes after the new one has started
    const playing = s.videos.at(-1)!;
    expect(playing.stop).not.toHaveBeenCalled();
    s.runner.start(4);                       // the user clicks "Bài đọc 1"
    expect(playing.stop).toHaveBeenCalled();
    expect(s.player.stop).toHaveBeenCalled();
  });
});
