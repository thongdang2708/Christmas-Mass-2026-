// @ts-check
/**
 * Full texts kept in a Markdown file (src/content/texts-<massId>.md) instead of the Mass script.
 * Each section starts with a marker naming the part:
 *
 *   ## Bài đọc 1 · St 15,1-6; 21,1-3
 *   <!-- part: bai_doc_1 -->
 *   First paragraph…            ← one paragraph = one caption / one spoken line
 *
 *   Second paragraph…
 *
 * The paragraphs replace the part's placeholder line: the reading's empty line (it has only a ref), or a
 * line in parentheses such as "(Cộng đoàn cùng tuyên xưng Kinh Tin Kính)". An empty section changes nothing.
 * Optional: `<!-- part: tin_kinh · speaker: congregation -->` sets who reads it (default: the placeholder's speaker).
 *
 * Plain JavaScript so the app (Vite) and scripts/generate-voice.mjs (Node) use the same code.
 */

const SPEAKERS = ['priest', 'lector', 'cantor', 'congregation', 'choir'];
const MARKER = /<!--\s*part:\s*([a-z0-9_]+)\s*(?:[·,;]\s*speaker:\s*([a-z]+)\s*)?-->/i;

/**
 * @param {string} md
 * @returns {{ part: string, speaker?: string, paragraphs: string[] }[]}
 */
export function parseTexts(md) {
  /** @type {{ part: string, speaker?: string, paragraphs: string[] }[]} */
  const sections = [];
  /** @type {{ part: string, speaker?: string, paragraphs: string[] } | null} */
  let cur = null;
  /** @type {string[]} */
  let para = [];
  const flush = () => {
    if (cur && para.length) cur.paragraphs.push(para.join(' ').replace(/\s+/g, ' ').trim());
    para = [];
  };
  // Comments that span lines are removed first (except part markers, which are single-line).
  const text = md.replace(/\r\n?/g, '\n').replace(/<!--(?!\s*part:)[\s\S]*?-->/gi, '');
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const m = line.match(MARKER);
    if (m) {
      flush();
      cur = { part: m[1], speaker: m[2]?.toLowerCase(), paragraphs: [] };
      sections.push(cur);
    } else if (line.startsWith('#')) {
      flush();
      cur = null; // a heading ends the section; its own marker follows
    } else if (!line) flush();
    else para.push(line);
  }
  flush();
  return sections;
}

/**
 * The placeholder line a section replaces.
 * @param {{ lines: { speaker: string, text: string, ref?: string }[] }} cue
 */
export function placeholderIndex(cue) {
  const empty = cue.lines.findIndex(l => !l.text && l.ref && l.speaker !== 'none');
  if (empty >= 0) return empty;
  return cue.lines.findIndex(l => l.speaker !== 'none' && /^\(.*\)$/.test(l.text.trim()));
}

/**
 * Returns a copy of the Mass with the texts applied, and any problems found (unknown part, …).
 * @template {{ cues: { id: string, lines: any[] }[] }} M
 * @param {M} mass
 * @param {string} md
 * @returns {{ mass: M, problems: string[] }}
 */
export function applyTexts(mass, md) {
  /** @type {string[]} */
  const problems = [];
  const cues = mass.cues.map(c => ({ ...c, lines: [...c.lines] }));
  const seen = new Set();
  for (const s of parseTexts(md)) {
    if (seen.has(s.part)) problems.push(`"${s.part}" appears twice: only the first is used`);
    if (seen.has(s.part) || !s.paragraphs.length) { seen.add(s.part); continue; }
    seen.add(s.part);
    const cue = cues.find(c => c.id === s.part);
    if (!cue) { problems.push(`unknown part "${s.part}" (see the list of part names at the top of the file)`); continue; }
    if (s.speaker && !SPEAKERS.includes(s.speaker)) { problems.push(`${s.part}: unknown speaker "${s.speaker}" (use ${SPEAKERS.join(', ')})`); continue; }
    const at = placeholderIndex(cue);
    if (at < 0) { problems.push(`${s.part}: this part has no placeholder line to replace`); continue; }
    const old = cue.lines[at];
    const { hold, text, ...keep } = old; // pose, gesture, posture, ref… stay on the first line
    const lines = s.paragraphs.map((p, i) => (i === 0 ? { ...keep, speaker: s.speaker ?? old.speaker, text: p } : { speaker: s.speaker ?? old.speaker, text: p }));
    cue.lines.splice(at, 1, ...lines);
  }
  return { mass: { ...mass, cues }, problems };
}
