/**
 * Plays a real recording (mp4) for a sung part of the Mass, in a window over the 3D church.
 *
 * Which parts have a video is set in the Mass script (`"video": "media/…mp4"` on a cue, see MEDIA.md).
 * When a file is missing or cannot be played, `done` resolves to false and the Mass goes on with the
 * built-in voice and organ instead, so a missing video never stops the Mass.
 */

export interface VideoClip {
  /** true when the video played to the end, false when it could not be played. */
  done: Promise<boolean>;
  stop(): void;
}

/** What the Mass runner needs; tests use a fake. */
export interface VideoPlayerLike {
  play(src: string): VideoClip;
  pause(): void;
  resume(): void;
}

/** Give up on a file that has not started loading after this long (seconds of playing time, not paused time). */
const LOAD_TIMEOUT = 15;

export class VideoPlayer implements VideoPlayerLike {
  private paused = false;
  private active: { stop(): void } | null = null;

  constructor(
    private el: HTMLVideoElement,
    private box: HTMLElement,
    /** ?speed=N (dev/testing): videos play faster too, up to the browser's limit. */
    private speed = 1,
  ) {
    box.querySelector<HTMLButtonElement>('.video-size')?.addEventListener('click', () => box.classList.toggle('large'));
  }

  /** Follows the voice volume / mute settings. */
  setVolume(volume: number, muted: boolean) {
    this.el.volume = Math.max(0, Math.min(1, volume));
    this.el.muted = muted;
  }

  play(src: string): VideoClip {
    this.active?.stop();
    const el = this.el;
    let finish!: (ok: boolean) => void;
    const done = new Promise<boolean>(resolve => (finish = resolve));
    let settled = false;

    const cleanup = () => {
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
      el.removeEventListener('loadeddata', onLoaded);
      clearInterval(timer);
      el.pause();
      el.removeAttribute('src');
      el.load();
      this.box.hidden = true;
      if (this.active === clip) this.active = null;
    };
    const end = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      finish(ok);
    };
    const onEnded = () => end(true);
    const onError = () => end(false);
    const onLoaded = () => {
      clearInterval(timer);
      this.box.hidden = false;
    };
    // A file that never loads (bad link, server down) must not hold up the Mass. Paused time does not count.
    let waited = 0;
    const timer = setInterval(() => {
      if (!this.paused && el.readyState === 0 && ++waited >= LOAD_TIMEOUT) end(false);
    }, 1000);

    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);
    el.addEventListener('loadeddata', onLoaded);
    el.src = /^(https?:)?\/\//.test(src) || src.startsWith('/') ? src : `${import.meta.env.BASE_URL}${src}`;
    el.playbackRate = Math.min(16, Math.max(0.25, this.speed));
    const clip: VideoClip = { done, stop: () => end(false) };
    this.active = clip;
    if (!this.paused) this.start();
    return clip;
  }

  pause() {
    this.paused = true;
    if (this.active) this.el.pause();
  }

  resume() {
    this.paused = false;
    if (this.active) this.start();
  }

  private start() {
    const clip = this.active;
    this.el.play().catch((e: DOMException) => {
      // AbortError: the clip was stopped or paused before it began: not a failure. Otherwise (e.g. the browser
      // blocks sound before any click) give up on this clip only, and the built-in voice is used.
      if (e?.name !== 'AbortError' && clip && this.active === clip) clip.stop();
    });
  }
}
