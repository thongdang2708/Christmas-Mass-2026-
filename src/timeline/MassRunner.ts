import type { Figure } from '../actors/Figure';
import type { CameraDirector } from '../camera/CameraDirector';
import { Church, STATION_FACING, route, stationPos } from '../scene/Church';
import type { Cue, Line, LectorStation, Mass, PriestStation } from '../types';
import { isVoiced, lineId, sungLines } from '../types';
import type { VideoClip, VideoPlayerLike } from '../media/VideoPlayer';
import { announceRef } from '../content/refs';
import type { Speech, VoiceMode, VoiceSystem } from '../voice/VoiceSystem';

export interface RunnerUI {
  setCue(index: number, cue: Cue): void;
  caption(line: Line, mode: VoiceMode | 'placeholder' | 'silent' | 'video'): void;
  finished(): void;
  setPaused?(paused: boolean): void;
}

/**
 * Plays the Mass as a sequence of cues and lines. Each line can carry a voice, a pose, a gesture,
 * a posture for the congregation, a sound effect and a caption. All waiting uses a clock that
 * stops while paused, so motion, voice and captions pause together.
 */
export class MassRunner {
  index = 0;
  paused = false;
  /** True once the closing hymn is over: the Mass has ended and nothing plays until it is started again. */
  ended = false;
  private gen = 0;
  private time = 0;
  private timers: { at: number; resolve: () => void }[] = [];
  private speech: Speech | null = null;
  private music: { stop(): void } | null = null;
  private clip: VideoClip | null = null;
  private priestAt: PriestStation = 'entrance';
  private lectorAt: LectorStation = 'seat';

  constructor(
    private mass: Mass,
    private church: Church,
    private priest: Figure,
    private lector: Figure,
    private voice: VoiceSystem,
    private camera: CameraDirector,
    private ui: RunnerUI,
    /** Plays the real recordings set with "video" in the Mass script (optional). */
    private video?: VideoPlayerLike,
  ) {}

  wait = (s: number) => new Promise<void>(resolve => this.timers.push({ at: this.time + s, resolve }));

  tick(dt: number) {
    if (this.paused) return;
    this.time += dt;
    const due = this.timers.filter(t => t.at <= this.time);
    if (due.length) {
      this.timers = this.timers.filter(t => t.at > this.time);
      due.forEach(t => t.resolve());
    }
  }

  /** Jump to (or start from) a cue. Characters are placed where they would be at that moment. */
  start(index: number) {
    const gen = ++this.gen;
    this.ended = false;
    this.timers = [];
    this.speech?.cancel();
    this.speech = null;
    this.music?.stop();
    this.music = null;
    this.clip?.stop();
    this.clip = null;
    this.video?.stop(); // and anything still playing, whatever started it
    if (this.paused) this.setPaused(false);
    const cues = this.mass.cues;
    this.index = Math.max(0, Math.min(index, cues.length - 1));
    this.priestAt = this.index === 0 ? 'entrance' : cues[this.index - 1].priestAt;
    this.lectorAt = 'seat';
    for (let i = 0; i < this.index; i++) this.lectorAt = cues[i].lectorAt ?? this.lectorAt;
    this.priest.place(stationPos(this.priestAt), STATION_FACING[this.priestAt]);
    this.priest.setPose('join');
    this.lector.place(stationPos(this.lectorAt), STATION_FACING[this.lectorAt]);
    this.lector.setPose('join');
    void this.run(this.index, gen);
  }

  /** Play/pause button and Space: after the end of the Mass they start it again from the beginning. */
  togglePause() {
    if (this.ended) this.start(0);
    else this.setPaused(!this.paused);
    return this.paused;
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) this.voice.pause(); else this.voice.resume();
    if (p) this.video?.pause(); else this.video?.resume();
    this.ui.setPaused?.(p);
  }

  private async run(from: number, gen: number) {
    const cues = this.mass.cues;
    const alive = () => gen === this.gen;

    for (let c = from; c < cues.length; c++) {
      const cue = cues[c];
      this.index = c;
      this.ui.setCue(c, cue);
      this.camera.cut(cue.camera, this.priest.root);
      this.church.setPosture(cue.posture);
      this.voice.preload([...cue.lines.map((_, j) => lineId(cue, j)), ...(cues[c + 1]?.lines.map((_, j) => lineId(cues[c + 1], j)) ?? [])]);

      let priestMove: Promise<void> = Promise.resolve();
      if (cue.priestAt !== this.priestAt) {
        priestMove = this.priest.walkTo(route(this.priestAt, cue.priestAt), STATION_FACING[cue.priestAt], cue.priestAt === 'entrance' || this.priestAt === 'entrance' ? 1.0 : 1.4);
        this.priestAt = cue.priestAt;
      }
      let lectorMove: Promise<void> = Promise.resolve();
      if (cue.lectorAt && cue.lectorAt !== this.lectorAt) {
        lectorMove = this.lector.walkTo(route(this.lectorAt, cue.lectorAt), STATION_FACING[cue.lectorAt], 1.15);
        this.lectorAt = cue.lectorAt;
      }

      // A real recording for this part (if configured) replaces its sung lines.
      const video = cue.video && this.video ? { src: cue.video, ...sungLines(cue) } : null;

      for (let j = 0; j < cue.lines.length; j++) {
        const line = cue.lines[j];
        if (line.slot && !line.text) continue; // an empty place for more text: nothing to say yet
        if (line.speaker === 'priest' || line.pose || line.gesture) await priestMove;
        if (line.speaker === 'lector' || line.speaker === 'cantor') await lectorMove;
        if (!alive()) return;

        if (line.posture) this.church.setPosture(line.posture);
        if (line.pose) this.priest.setPose(line.pose);
        const gesture = line.gesture ? this.priest.gesture(line.gesture, this.wait) : Promise.resolve();
        if (line.sfx) this.voice.ring(line.sfx === 'bell' ? 3 : 6);

        let played = false;
        if (video && j === video.from) {
          this.ui.caption(line, 'video');
          const clip = this.video!.play(video.src);
          this.clip = clip;
          played = await clip.done;
          // Only forget OUR clip: after a jump, a newer run may already be playing another one.
          if (this.clip === clip) this.clip = null;
          if (!alive()) return;
          if (played) j = video.to; // the recording covered these lines
          // not played (file missing or unplayable): carry on with the built-in voice below
        }

        // Sung parts (entrance hymn, Alleluia, Sanctus…) have the organ underneath, so they are never silent.
        if (!played && line.speaker === 'choir' && !this.music) this.music = this.voice.organ();
        const id = lineId(cue, j);
        const announcement = !line.text && line.ref ? announceRef(line.ref) : null;

        if (played) {
          // done: the video was this part
        } else if (!line.text && line.ref) {
          // A reading whose full text has not been added yet (see README: copyright). The reader still
          // announces the passage aloud ("Bài Tin Mừng theo thánh Lu-ca, chương 2…") rather than leaving silence.
          this.ui.caption(line, 'placeholder');
          if (announcement && isVoiced(line.speaker)) {
            this.speech = this.voice.speak(id, line.speaker, announcement, this.wait);
            await Promise.all([this.speech.done, this.wait(line.hold ?? 2)]);
          } else await this.wait(line.hold ?? 5);
        } else if (isVoiced(line.speaker) && line.text) {
          this.speech = this.voice.speak(id, line.speaker, line.text, this.wait);
          this.ui.caption(line, this.speech.mode);
          // A sung part lasts at least its hold time, with the organ playing.
          await Promise.all([this.speech.done, line.hold ? this.wait(line.hold) : null]);
        } else {
          this.ui.caption(line, 'silent');
          await this.wait(line.hold ?? 4);
        }
        if (!alive()) return;
        // The organ stops when the choir's part is over.
        if (this.music && cue.lines[j + 1]?.speaker !== 'choir') { this.music.stop(); this.music = null; }
        await gesture;
        if (!alive()) return;
        await this.wait(0.5);
        if (!alive()) return;
      }
      await Promise.all([priestMove, lectorMove]);
      if (!alive()) return;
      await this.wait(0.8);
      if (!alive()) return;
    }
    // End of the Mass (after the closing hymn): stop everything and tell the viewer.
    this.speech?.cancel();
    this.speech = null;
    this.clip?.stop();
    this.clip = null;
    this.video?.stop();
    this.music?.stop();
    this.music = null;
    this.ended = true;
    this.ui.finished();
  }
}
