import { describe, expect, it } from 'vitest';
import massData from '../../src/content/mass-2026-12-27.json';
import type { Mass } from '../../src/types';
import { isVoiced, lineId } from '../../src/types';
import { STATION_FACING, route } from '../../src/scene/Church';

const mass = massData as Mass;

const SPEAKERS = ['priest', 'lector', 'cantor', 'congregation', 'choir', 'none'];
const POSES = ['idle', 'join', 'orans', 'greet', 'read', 'preach', 'offer', 'handsOver', 'elevate', 'walk'];
const GESTURES = ['signCross', 'bless', 'bow', 'lavabo', 'genuflect'];
const CAMERAS = ['nave', 'pew', 'sanctuary', 'altar', 'ambo', 'procession'];
const POSTURES = ['stand', 'sit', 'kneel'];
const PRIEST_AT = ['entrance', 'altar', 'chair', 'ambo'];
const LECTOR_AT = ['seat', 'ambo'];

describe('Mass content: 27/12/2026, Lễ Thánh Gia Thất', () => {
  it('matches the i-Catholic calendar entry', () => {
    expect(mass.id).toBe('2026-12-27');
    expect(mass.celebration).toContain('Thánh Gia');
    expect(mass.color).toBe('Trắng');
    expect(mass.source.url).toBe('https://i-catholic.org/lich-phung-vu/2026-12-27');
    const refs = mass.cues.map(c => c.ref);
    for (const r of ['Lc 2,16', 'St 15,1-6; 21,1-3', 'Hr 11,8.11-12.17-19', 'Hr 1,1-2', 'Lc 2,22-40']) expect(refs).toContain(r);
  });

  it('follows the order of Mass', () => {
    const chapters = [...new Set(mass.cues.map(c => c.chapter))];
    expect(chapters).toEqual(['Nghi thức đầu lễ', 'Phụng vụ Lời Chúa', 'Phụng vụ Thánh Thể', 'Nghi thức kết lễ']);
    const ids = mass.cues.map(c => c.id);
    const order = ['nhap_le', 'chao', 'vinh_danh', 'nguyen_nhap_le', 'bai_doc_1', 'dap_ca', 'bai_doc_2', 'tung_ho', 'tin_mung',
      'bai_giang', 'tin_kinh', 'tien_le', 'kinh_nguyen_thanh_the', 'hiep_le', 'ket_le', 'ra_ve'];
    expect(ids).toEqual(order);
  });

  it('has unique cue ids and unique line ids', () => {
    const cueIds = mass.cues.map(c => c.id);
    expect(new Set(cueIds).size).toBe(cueIds.length);
    const lineIds = mass.cues.flatMap(c => c.lines.map((_, j) => lineId(c, j)));
    expect(new Set(lineIds).size).toBe(lineIds.length);
  });

  it.each(mass.cues.map(c => [c.id, c]))('cue %s uses only known values', (_id, cue) => {
    expect(CAMERAS).toContain(cue.camera);
    expect(POSTURES).toContain(cue.posture);
    expect(PRIEST_AT).toContain(cue.priestAt);
    if (cue.lectorAt) expect(LECTOR_AT).toContain(cue.lectorAt);
    expect(cue.lines.length).toBeGreaterThan(0);
    for (const line of cue.lines) {
      expect(SPEAKERS).toContain(line.speaker);
      if (line.pose) expect(POSES).toContain(line.pose);
      if (line.gesture) expect(GESTURES).toContain(line.gesture);
      if (line.posture) expect(POSTURES).toContain(line.posture);
      if (line.sfx) expect(['bell', 'bells']).toContain(line.sfx);
      if (line.hold !== undefined) expect(line.hold).toBeGreaterThan(0);
      // a line must show something: text, a reading placeholder, or a timed action
      expect(Boolean(line.text) || Boolean(line.ref) || line.hold !== undefined || Boolean(line.gesture) || Boolean(line.slot)).toBe(true);
    }
  });

  it('every voiced line with text can be spoken (no stray markup)', () => {
    for (const cue of mass.cues) for (const l of cue.lines) {
      if (isVoiced(l.speaker) && l.text) {
        expect(l.text.trim()).toBe(l.text);
        expect(l.text).not.toMatch(/[<>{}]/);
      }
    }
  });

  it('the readings are placeholders until permission is granted (copyright)', () => {
    const readings = mass.cues.flatMap(c => c.lines).filter(l => l.ref && ['St 15,1-6; 21,1-3', 'Hr 11,8.11-12.17-19', 'Lc 2,22-40'].includes(l.ref));
    expect(readings).toHaveLength(3);
    // If someone pastes texts in, this test reminds them to confirm permission by updating it.
    for (const r of readings) expect(r.text).toBe('');
  });

  it('the people respond after the priest greets them', () => {
    for (const cue of mass.cues) cue.lines.forEach((l, j) => {
      if (l.speaker === 'priest' && l.text === 'Chúa ở cùng anh chị em.') {
        expect(cue.lines[j + 1]).toMatchObject({ speaker: 'congregation', text: 'Và ở cùng cha.' });
      }
    });
  });

  it('every station the content uses is reachable and has a facing', () => {
    let priestAt = 'entrance', lectorAt = 'seat';
    for (const cue of mass.cues) {
      if (cue.priestAt !== priestAt) expect(route(priestAt, cue.priestAt).length).toBeGreaterThan(0);
      expect(STATION_FACING[cue.priestAt]).toBeTypeOf('number');
      priestAt = cue.priestAt;
      if (cue.lectorAt && cue.lectorAt !== lectorAt) expect(route(lectorAt, cue.lectorAt).length).toBeGreaterThan(0);
      lectorAt = cue.lectorAt ?? lectorAt;
    }
  });
});
