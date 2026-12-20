import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import massData from '../../src/content/mass-2026-12-27.json';
import { applyTexts, parseTexts, placeholderIndex } from '../../src/content/texts.js';
import type { Mass } from '../../src/types';

const mass = massData as Mass;
const realFile = readFileSync(new URL('../../src/content/texts-2026-12-27.md', import.meta.url), 'utf8');
const cue = (m: Mass, id: string) => m.cues.find(c => c.id === id)!;

describe('texts-2026-12-27.md (full prayers and readings)', () => {
  it('the real file has no problems: every part name exists and has a placeholder', () => {
    const { problems } = applyTexts(mass, realFile);
    expect(problems).toEqual([]);
    expect(parseTexts(realFile).map(s => s.part)).toEqual(['vinh_danh', 'bai_doc_1', 'bai_doc_2', 'tin_mung', 'tin_kinh']);
  });

  it('each part replaces the right placeholder line', () => {
    expect(cue(mass, 'vinh_danh').lines[placeholderIndex(cue(mass, 'vinh_danh'))].text).toContain('hát tiếp Kinh Vinh Danh');
    expect(cue(mass, 'bai_doc_1').lines[placeholderIndex(cue(mass, 'bai_doc_1'))].ref).toBe('St 15,1-6; 21,1-3');
    expect(cue(mass, 'bai_doc_2').lines[placeholderIndex(cue(mass, 'bai_doc_2'))].ref).toBe('Hr 11,8.11-12.17-19');
    expect(cue(mass, 'tin_kinh').lines[placeholderIndex(cue(mass, 'tin_kinh'))].text).toContain('Kinh Tin Kính');
    expect(cue(mass, 'tin_mung').lines[placeholderIndex(cue(mass, 'tin_mung'))].ref).toBe('Lc 2,22-40');
  });

  it('paragraphs become lines: one paragraph = one line; the reading keeps its reference', () => {
    const md = `# Title
<!-- a comment
over two lines -->
## Bài đọc 1
<!-- part: bai_doc_1 -->
Hồi ấy, có lời Đức Chúa phán
với ông Áp-ram trong một thị kiến.

Ông Áp-ram thưa: (pause) "Lạy Đức Chúa…"
`;
    const { mass: m, problems } = applyTexts(mass, md);
    expect(problems).toEqual([]);
    const lines = cue(m, 'bai_doc_1').lines;
    expect(lines.map(l => [l.speaker, l.text])).toEqual([
      ['lector', 'Bài trích sách Sáng thế.'],
      ['lector', 'Hồi ấy, có lời Đức Chúa phán với ông Áp-ram trong một thị kiến.'],
      ['lector', 'Ông Áp-ram thưa: (pause) "Lạy Đức Chúa…"'],
      ['lector', 'Đó là Lời Chúa.'],
      ['congregation', 'Tạ ơn Chúa.'],
    ]);
    expect(lines[1].ref).toBe('St 15,1-6; 21,1-3');
    expect(lines[2].ref).toBeUndefined();
    expect(cue(mass, 'bai_doc_1').lines[1].text).toBe(''); // the original is not changed
  });

  it('the speaker can be set; the choir placeholder\'s hold time is dropped', () => {
    const { mass: m } = applyTexts(mass, '<!-- part: tin_kinh · speaker: congregation -->\nTôi tin kính một Thiên Chúa…\n\nTôi tin kính một Chúa Giê-su Ki-tô…');
    const lines = cue(m, 'tin_kinh').lines;
    expect(lines[1]).toEqual({ speaker: 'congregation', text: 'Tôi tin kính một Thiên Chúa…' });
    expect(lines[2].speaker).toBe('congregation');
    expect(lines[0].speaker).toBe('priest');
  });

  it('empty sections change nothing; mistakes are reported, not fatal', () => {
    expect(applyTexts(mass, '<!-- part: vinh_danh -->\n\n').mass.cues).toEqual(mass.cues);
    const { problems, mass: m } = applyTexts(mass, '<!-- part: bai_doc_9 -->\nX\n<!-- part: vinh_danh · speaker: angel -->\nY\n<!-- part: chao -->\nZ');
    expect(problems.join('\n')).toMatch(/unknown part "bai_doc_9"/);
    expect(problems.join('\n')).toMatch(/unknown speaker "angel"/);
    expect(problems.join('\n')).toMatch(/chao: this part has no placeholder/);
    expect(m.cues).toEqual(mass.cues);
  });
});
