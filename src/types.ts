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

/** Stable id for a line, shared with scripts/generate-voice.mjs → audio file name. */
export const lineId = (cue: Cue, index: number) => `${cue.id}_${String(index + 1).padStart(2, '0')}`;

/** Speakers that have a voice (recorded/TTS). Only actions ('none') are captions only. */
export const isVoiced = (s: Speaker) =>
  s === 'priest' || s === 'lector' || s === 'cantor' || s === 'congregation' || s === 'choir';

/**
 * The words actually read aloud: stage directions in parentheses, e.g. "(Ca đoàn hát ca tiến lễ)", are shown
 * in the caption but not spoken. Keep in sync with spokenText() in scripts/generate-voice.mjs.
 */
export const spokenText = (text: string) => text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
