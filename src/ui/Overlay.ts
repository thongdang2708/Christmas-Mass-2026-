import type { Cue, Line, Mass, Speaker } from '../types';
import type { RunnerUI } from '../timeline/MassRunner';
import type { VoiceMode, VoiceSettings } from '../voice/VoiceSystem';

const SPEAKER_LABEL: Record<Speaker, string> = {
  priest: 'Linh mục',
  lector: 'Người đọc sách',
  cantor: 'Ca viên',
  congregation: 'Cộng đoàn thưa',
  choir: 'Ca đoàn',
  none: '',
};

const MODE_LABEL: Record<VoiceMode | 'placeholder' | 'silent' | 'video', string> = {
  recorded: '🔊 Giọng 3D',
  browser: '🗣 Giọng trình duyệt',
  captions: '💬 Phụ đề',
  placeholder: '📖 Bài đọc',
  video: '🎵 Bản thu âm',
  silent: '',
};

export interface OverlayHandlers {
  onStart(): void;
  onJump(index: number): void;
  onTogglePause(): boolean;
  onAuto(): void;
  onVoice(patch: Partial<VoiceSettings>, apply: boolean): void;
}

/** "Microsoft NamMinh Online (Natural) - Vietnamese (Vietnam)" → "NamMinh (Natural)" */
const shortName = (v: string) => v.replace(/^Microsoft\s+/i, '').replace(/\s+Online/i, '').replace(/\s*-\s*Vietnamese.*$/i, '').trim();

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Overlay implements RunnerUI {
  private chapters: HTMLElement[] = [];

  constructor(private mass: Mass, h: OverlayHandlers) {
    $('#mass-date').textContent = mass.date;
    $('#mass-title').textContent = mass.celebration;
    $('#mass-rank').textContent = `${mass.rank} · Màu phụng vụ: ${mass.color}`;
    $('#start-title').textContent = mass.celebration;
    $('#start-date').textContent = mass.date;
    $('#credit').innerHTML = `${esc(mass.source.credit)} · <a href="${mass.source.url}" target="_blank" rel="noopener">Nguồn</a>`;

    const list = $('#chapters');
    let lastChapter = '';
    mass.cues.forEach((cue, i) => {
      if (cue.chapter !== lastChapter) {
        const h4 = document.createElement('h4');
        h4.textContent = cue.chapter;
        list.append(h4);
        lastChapter = cue.chapter;
      }
      const b = document.createElement('button');
      b.textContent = cue.title; // the scripture reference is shown only in the title above the caption
      b.onclick = () => h.onJump(i);
      list.append(b);
      this.chapters.push(b);
    });

    $('#start-btn').onclick = () => { $('#start').classList.add('hidden'); h.onStart(); };
    // End-of-Mass notice
    $('#end-date').textContent = mass.date;
    $('#end-celebration').textContent = mass.celebration;
    $('#end-restart').onclick = () => h.onJump(0);
    $('#end-close').onclick = () => this.hideEndNotice();
    addEventListener('keydown', e => { if (e.key === 'Escape') this.hideEndNotice(); });
    $<HTMLButtonElement>('#btn-prev').onclick = () => h.onJump(this.current - 1);
    $<HTMLButtonElement>('#btn-next').onclick = () => h.onJump(this.current + 1);
    $<HTMLButtonElement>('#btn-play').onclick = () => this.setPaused(h.onTogglePause());
    $<HTMLButtonElement>('#btn-auto').onclick = () => h.onAuto();
    $('#btn-menu').onclick = () => $('#panel').classList.toggle('open');

    // Voice controls. Volume/speed apply live to recorded audio, and to the browser voice on release.
    const volume = $<HTMLInputElement>('#volume');
    volume.oninput = () => { h.onVoice({ volume: Number(volume.value), muted: false }, false); this.showMuted(false); };
    volume.onchange = () => h.onVoice({ volume: Number(volume.value), muted: false }, true);
    $('#btn-mute').onclick = () => this.toggleMute();
    $('#btn-voice').onclick = () => {
      const panel = $('#voice-panel');
      panel.hidden = !panel.hidden;
      $('#btn-voice').setAttribute('aria-expanded', String(!panel.hidden));
    };
    const rate = $<HTMLInputElement>('#rate');
    rate.oninput = () => { $('#rate-out').textContent = `${Number(rate.value).toFixed(2).replace(/0$/, '')}×`; h.onVoice({ rate: Number(rate.value) }, false); };
    rate.onchange = () => h.onVoice({ rate: Number(rate.value) }, true);
    $<HTMLSelectElement>('#voice-priest').onchange = e => h.onVoice({ voices: { priest: (e.target as HTMLSelectElement).value || undefined } }, true);
    $<HTMLSelectElement>('#voice-reader').onchange = e => h.onVoice({ voices: { reader: (e.target as HTMLSelectElement).value || undefined } }, true);
    $<HTMLInputElement>('#speak-people').onchange = e => h.onVoice({ speakCongregation: (e.target as HTMLInputElement).checked }, false);
    this.onVoice = h.onVoice;

    // A clicked button must not keep focus: Space would "click" it again on top of the shortcut.
    document.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b) b.blur();
    });
  }

  private onVoice: OverlayHandlers['onVoice'];
  private muted = false;

  /** Fill the voice controls from the saved settings and the voices this browser has. */
  initVoiceControls(s: VoiceSettings, voices: string[], defaults: { priest: string | null; reader: string | null }) {
    $<HTMLInputElement>('#volume').value = String(s.volume);
    $<HTMLInputElement>('#rate').value = String(s.rate);
    $('#rate-out').textContent = `${s.rate}×`;
    $<HTMLInputElement>('#speak-people').checked = s.speakCongregation;
    this.showMuted(s.muted);
    for (const role of ['priest', 'reader'] as const) {
      const sel = $<HTMLSelectElement>(`#voice-${role}`);
      sel.innerHTML = '';
      const auto = new Option(`Tự động${defaults[role] ? ` (${shortName(defaults[role]!)})` : ''}`, '');
      sel.append(auto, ...voices.map(v => new Option(shortName(v), v)));
      sel.value = s.voices[role] && voices.includes(s.voices[role]!) ? s.voices[role]! : '';
      sel.disabled = voices.length === 0;
      sel.closest('label')!.toggleAttribute('hidden', voices.length === 0);
    }
  }

  toggleMute() {
    this.showMuted(!this.muted);
    this.onVoice({ muted: this.muted }, true);
  }

  private showMuted(m: boolean) {
    this.muted = m;
    $('#btn-mute').textContent = m ? '🔇' : '🔊';
    $('#btn-mute').setAttribute('aria-pressed', String(m));
  }

  setPaused(p: boolean) { $('#btn-play').textContent = p ? '▶' : '❚❚'; }

  private current = 0;
  get currentIndex() { return this.current; }

  setVoiceInfo(recorded: number, browserVoice: string | null) {
    const parts: string[] = [];
    if (recorded) parts.push(`${recorded} câu đã ghi âm (giọng 3D theo vị trí)`);
    parts.push(browserVoice ? `giọng tiếng Việt của trình duyệt: ${browserVoice}` : 'trình duyệt không có giọng tiếng Việt, chỉ hiện phụ đề');
    $('#voice-info').textContent = 'Giọng đọc: ' + parts.join(' · ');
  }

  setAuto(on: boolean) { $('#btn-auto').classList.toggle('on', on); }

  setCue(index: number, cue: Cue) {
    this.hideEndNotice(); // a new start or a jump: the Mass is running again
    this.current = index;
    this.chapters.forEach((b, i) => b.classList.toggle('active', i === index));
    const box = $('#caption');
    box.className = 'caption none';
    box.innerHTML = '';
    $('#cue-title').textContent = `${cue.chapter} · ${cue.title}${cue.ref ? ` (${cue.ref})` : ''}`;
  }

  caption(line: Line, mode: VoiceMode | 'placeholder' | 'silent' | 'video') {
    const box = $('#caption');
    box.className = `caption ${line.speaker}`;
    const who = SPEAKER_LABEL[line.speaker];
    let body: string;
    if (mode === 'placeholder') {
      body = `<em>[${esc(line.ref!)}]: toàn văn sẽ được thêm khi có phép sử dụng bản dịch.</em>
        <a href="${this.mass.source.url}" target="_blank" rel="noopener">Đọc tại i-Catholic ↗</a>`;
    } else {
      body = esc(line.text);
    }
    box.innerHTML = `${who ? `<span class="who">${who}</span>` : ''}<span class="text">${body}</span>${MODE_LABEL[mode] ? `<span class="mode">${MODE_LABEL[mode]}</span>` : ''}`;
  }

  /** The line on screen is now voiced differently (a voice became available while it was shown). */
  setMode(mode: VoiceMode) {
    const label = document.querySelector('#caption .mode');
    if (label) label.textContent = MODE_LABEL[mode];
  }

  /** The closing hymn is over: the Mass has ended. */
  finished() {
    const box = $('#caption');
    box.className = 'caption none';
    box.innerHTML = '<span class="text">Thánh Lễ đã kết thúc. Mừng Chúa Giáng Sinh! Chúc anh chị em và gia đình bình an. ✨</span>';
    this.setPaused(true); // ▶ now means "watch again from the beginning"
    $('#btn-play').title = 'Xem lại từ đầu';
    const notice = $('#end-notice');
    notice.hidden = false;
  }

  private hideEndNotice() {
    $('#end-notice').hidden = true;
    $('#btn-play').title = 'Tạm dừng / Tiếp tục (phím cách)';
  }
}
