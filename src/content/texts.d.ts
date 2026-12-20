export function parseTexts(md: string): { part: string; speaker?: string; paragraphs: string[] }[];
export function placeholderIndex(cue: { lines: { speaker: string; text: string; ref?: string }[] }): number;
export function applyTexts<M extends { cues: { id: string; lines: any[] }[] }>(mass: M, md: string): { mass: M; problems: string[] };
