export type Speaker = 'priest' | 'lector' | 'cantor' | 'congregation' | 'choir' | 'none';
export type Posture = 'stand' | 'sit' | 'kneel';
export type PoseName =
  | 'idle' | 'join' | 'orans' | 'greet' | 'read' | 'preach'
  | 'offer' | 'handsOver' | 'elevate' | 'walk' | 'kneel';
export type GestureName = 'signCross' | 'bless' | 'bow' | 'lavabo' | 'genuflect';
export type CameraPreset = 'nave' | 'pew' | 'sanctuary' | 'altar' | 'ambo' | 'procession';
export type PriestStation = 'entrance' | 'altar' | 'chair' | 'ambo';
export type LectorStation = 'seat' | 'ambo';

export interface Line {
  speaker: Speaker;
  text: string;
  /** Scripture reference: when `text` is empty this line is a placeholder for a reading. */
  ref?: string;
  pose?: PoseName;
  gesture?: GestureName;
  posture?: Posture;
  /** Seconds to show a non-spoken line (choir / action). */
  hold?: number;
  sfx?: 'bell' | 'bells';
  /** A named place for more text (e.g. "tien_tung"): skipped while its text is empty. */
  slot?: string;
}

export interface Cue {
  id: string;
  chapter: string;
  title: string;
  ref?: string;
  camera: CameraPreset;
  posture: Posture;
  priestAt: PriestStation;
  lectorAt?: LectorStation;
  /**
   * Optional real recording for this part, e.g. "media/2026-12-27/ca-nhap-le.mp4" (a file in public/).
   * It plays instead of the cue's sung lines (see sungLines); without the file the built-in voice is used.
   */
  video?: string;
  lines: Line[];
}

export interface Mass {
  id: string;
  date: string;
  celebration: string;
  rank: string;
  color: string;
  source: { url: string; missalUrl: string; credit: string };
  cues: Cue[];
}

/**
 * The lines a cue's video replaces: from the first choir/cantor line, while the singing goes on
 * (choir, cantor, and the congregation's sung response). A cue without sung lines: all of them.
 */
export function sungLines(cue: Cue): { from: number; to: number } {
  const sung = (s: Speaker) => s === 'choir' || s === 'cantor';
  const from = cue.lines.findIndex(l => sung(l.speaker));
  if (from < 0) return { from: 0, to: cue.lines.length - 1 };
  let to = from;
  while (to + 1 < cue.lines.length && (sung(cue.lines[to + 1].speaker) || cue.lines[to + 1].speaker === 'congregation')) to++;
  return { from, to };
}

/** Stable id for a line, shared with scripts/generate-voice.mjs → audio file name. */
export const lineId = (cue: Cue, index: number) => `${cue.id}_${String(index + 1).padStart(2, '0')}`;

/** Speakers that have a voice (recorded/TTS). Only actions ('none') are captions only. */
export const isVoiced = (s: Speaker) =>
  s === 'priest' || s === 'lector' || s === 'cantor' || s === 'congregation' || s === 'choir';

/**
 * The words actually read aloud: stage directions in parentheses, e.g. "(Ca đoàn hát ca tiến lễ)", are shown
 * in the caption but not spoken. Keep in sync with spokenText() in scripts/generate-voice.mjs.
 */
export const spokenText = (text: string) => sayNames(text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim());

/**
 * Names the Vietnamese voices misread. In Vietnamese spelling "ia" is read "iơ" (as in "mía"), so "Maria"
 * came out as "Ma-ri-ơ"; written with hyphens each syllable is read as it is. The caption keeps the original.
 */
const sayNames = (text: string) => text.replace(/\bMaria\b/g, 'Ma-ri-a');
