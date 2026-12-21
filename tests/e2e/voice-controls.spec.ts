import { expect, test } from '@playwright/test';
import { caption, fakeSpeech, said, setRange, watchErrors } from './helpers';

const debug = (page: import('@playwright/test').Page, fn: string) => page.evaluate(`(() => { const m = window.__thanhLe; return ${fn}; })()`);
const FIRST = 'Nhân danh Cha và Con và Thánh Thần.';
const NAM_MINH = 'Microsoft NamMinh Online (Natural) - Vietnamese (Vietnam)';
const HOAI_MY = 'Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)';

test.describe('Voice controls', () => {
  test('Safari: the voice is unlocked by the click on "Bắt đầu", for sentences spoken much later', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true });
    await page.goto('/');
    expect(await page.evaluate(() => (window as any).__unlocks ?? 0)).toBe(0);
    await page.click('#start-btn');
    // a silent sentence during the click itself, before the entrance recording
    expect(await page.evaluate(() => (window as any).__unlocks)).toBe(1);
  });

  test('voices that load slowly (Chrome): a part clicked later is spoken, not only captioned', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, voicesAfter: 8000 });
    await page.goto('/');
    await page.click('#start-btn');
    await expect.poll(() => debug(page, 'm.started'), { timeout: 30_000 }).toBe(true);
    expect(await debug(page, 'm.voice.availableVoices.length')).toBe(0); // gave up waiting: no voice yet
    await page.waitForFunction(() => speechSynthesis.getVoices().length > 0);
    await page.locator('#chapters button', { hasText: 'Dấu Thánh Giá' }).click();
    await expect.poll(async () => (await said(page)).map(s => s.text), { timeout: 30_000 }).toContain(FIRST);
    await expect(page.locator('#voice-priest option')).toHaveCount(2); // the voice picker is filled too
  });

  test('a voice that arrives while a line is only captioned says that line at once', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000, voicesAfter: 9000 });
    await page.goto('/');
    await page.click('#start-btn');
    await expect.poll(() => debug(page, 'm.started'), { timeout: 30_000 }).toBe(true);
    await page.locator('#chapters button', { hasText: 'Bài giảng' }).click(); // begins with a long line
    await expect(caption(page).locator('.mode')).toHaveText('💬 Phụ đề');
    const line = await caption(page).locator('.text').textContent();
    await expect.poll(async () => (await said(page)).length, { timeout: 30_000 }).toBe(1);
    expect(line!.startsWith((await said(page))[0].text)).toBe(true); // the same line, from its beginning
    await expect(caption(page).locator('.mode')).toHaveText('🗣 Giọng trình duyệt');
    await page.locator('#chapters button', { hasText: 'Dấu Thánh Giá' }).click(); // and a jump still stops it
    await expect.poll(async () => (await said(page)).map(s => s.text).at(-1)).toBe(FIRST);
  });

  test('a part clicked right after "Bắt đầu" is not replaced by the beginning of the Mass', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000, voicesAfter: 1000 });
    await page.goto('/');
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('#start-btn')!.click();
      [...document.querySelectorAll<HTMLElement>('#chapters button')].find(b => b.textContent!.startsWith('Dấu Thánh Giá'))!.click();
    });
    await expect.poll(async () => (await said(page)).map(s => s.text), { timeout: 30_000 }).toEqual([FIRST]);
    expect(await debug(page, 'm.runner.index')).toBe(1);
  });

  test('a sentence the voice fails to say (Edge online voice after a recording) is said again, not skipped', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, online: [NAM_MINH, HOAI_MY], fail: 2 });
    const errors = watchErrors(page);
    await page.goto('/?cue=1');
    await expect.poll(async () => (await said(page)).map(s => s.text).slice(0, 4), { timeout: 30_000 }).toEqual([FIRST, FIRST, FIRST, 'Amen.']);
    expect((await said(page))[2].voice).toBe(NAM_MINH); // the online voice works again on the third try
    errors.check();
  });

  test('when the online voice keeps failing, a voice on the computer says the sentence', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, online: [NAM_MINH, HOAI_MY], voices: ['Linh'], onlineFails: true });
    await page.goto('/?cue=1');
    // tried 3 times with the online voice, then said by Linh; the Mass then goes on to the next line
    await expect.poll(async () => (await said(page)).filter(s => s.text === FIRST).map(s => s.voice), { timeout: 30_000 })
      .toEqual([NAM_MINH, NAM_MINH, NAM_MINH, 'Linh']);
    await expect.poll(async () => (await said(page)).filter(s => s.text === 'Amen.').at(-1)?.voice, { timeout: 30_000 }).toBe('Linh');
  });

  test('pause stops the browser voice at once; resume repeats the interrupted sentence', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000 });
    const errors = watchErrors(page);
    await page.goto('/?cue=1');
    await expect.poll(async () => (await said(page)).length, { timeout: 30_000 }).toBe(1);
    await page.click('#btn-play');
    await expect(page.locator('#btn-play')).toHaveText('▶');
    expect(await page.evaluate(() => (window as any).__cancels)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).speechSynthesis.speaking)).toBe(false);
    await page.waitForTimeout(1500);
    expect((await said(page)).length).toBe(1); // nothing new while paused
    expect(await debug(page, "m.voice.level('priest')")).toBeLessThan(0.05); // lips stop too
    await page.click('#btn-play');
    await expect.poll(async () => (await said(page)).map(s => s.text)).toEqual([FIRST, FIRST]);
    await expect(caption(page)).toContainText(FIRST); // still the same line, not skipped
    errors.check();
  });

  test('volume and mute apply to the browser voice (the slider used to affect recordings only)', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000 });
    await page.goto('/?cue=1');
    await expect.poll(async () => (await said(page)).length, { timeout: 30_000 }).toBe(1);
    expect((await said(page))[0].volume).toBe(1);

    await setRange(page, '#volume', 0.4);
    await expect.poll(async () => (await said(page)).at(-1)!.volume).toBeCloseTo(0.4);
    expect((await said(page)).at(-1)!.text).toBe(FIRST); // same sentence, re-spoken at the new volume

    await page.click('#btn-mute');
    await expect(page.locator('#btn-mute')).toHaveText('🔇');
    await expect.poll(async () => (await said(page)).at(-1)!.volume).toBe(0);
    expect(await debug(page, 'm.voice.listener.getMasterVolume()')).toBe(0); // recordings muted too

    await page.keyboard.press('m');
    await expect(page.locator('#btn-mute')).toHaveText('🔊');
    await expect.poll(async () => (await said(page)).at(-1)!.volume).toBeCloseTo(0.4);
  });

  test('speech speed setting', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000 });
    await page.goto('/?cue=1');
    await expect.poll(async () => (await said(page)).length, { timeout: 30_000 }).toBe(1);
    await page.click('#btn-voice');
    await expect(page.locator('#voice-panel')).toBeVisible();
    await setRange(page, '#rate', 1.3);
    await expect(page.locator('#rate-out')).toHaveText('1.3×');
    await expect.poll(async () => (await said(page)).at(-1)!.rate).toBeCloseTo(1.3 * 0.92, 2);
  });

  test('male voice for the priest, female for readers and people; can be changed and is remembered', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 300, voices: [HOAI_MY, NAM_MINH] });
    await page.goto('/?cue=1');
    await expect(caption(page)).toContainText('Amen.', { timeout: 20_000 });
    const lines = await said(page);
    expect(lines.find(l => l.text === FIRST)!.voice).toBe(NAM_MINH);
    expect(lines.find(l => l.text === 'Amen.')!.voice).toBe(HOAI_MY);
    expect(lines[0].pitch).toBe(1); // two real voices: no pitch tricks

    await page.click('#btn-voice');
    await expect(page.locator('#voice-priest option')).toHaveText(['Tự động (NamMinh (Natural))', 'HoaiMy (Natural)', 'NamMinh (Natural)']);
    await page.selectOption('#voice-priest', HOAI_MY);
    await page.click('#btn-next'); // next part: the priest speaks with the chosen voice
    await expect.poll(async () => (await said(page)).filter(l => l.text.startsWith('Vinh danh')).map(l => l.voice)).toContain(HOAI_MY);

    await page.reload();
    await page.click('#btn-voice');
    await expect(page.locator('#voice-priest')).toHaveValue(HOAI_MY);
  });

  test('"Đọc lời cộng đoàn" off: the people\'s parts are shown for you to say, not spoken', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 300 });
    await page.goto('/?cue=1');
    await page.click('#btn-voice');
    await page.uncheck('#speak-people');
    await expect(caption(page)).toContainText('Amen.', { timeout: 20_000 });
    await expect(caption(page).locator('.mode')).toHaveText('💬 Phụ đề');
    await expect(caption(page)).toContainText('Ân sủng', { timeout: 20_000 }); // continues after the reading time
    expect((await said(page)).map(s => s.text)).not.toContain('Amen.');
  });

  test('Space toggles exactly once, even right after clicking a button', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000 });
    await page.goto('/?cue=1');
    await expect.poll(async () => (await said(page)).length, { timeout: 30_000 }).toBe(1);
    await page.click('#btn-play'); // paused, the button used to keep focus
    expect(await debug(page, 'm.runner.paused')).toBe(true);
    await page.keyboard.press('Space');
    expect(await debug(page, 'm.runner.paused')).toBe(false);
    await expect(page.locator('#btn-play')).toHaveText('❚❚');
    await page.locator('#chapters button', { hasText: 'Kinh Vinh Danh' }).click();
    await page.keyboard.press('Space'); // must pause, not re-click the chapter
    expect(await debug(page, 'm.runner.paused')).toBe(true);
    expect(await debug(page, 'm.runner.index')).toBe(2);
  });

  test('arrow keys move between parts; jumping while paused resumes and shows ❚❚', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 30_000 });
    await page.goto('/?cue=1');
    await expect.poll(() => debug(page, 'm.started')).toBe(true);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#cue-title')).toContainText('Kinh Vinh Danh');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#cue-title')).toContainText('Dấu Thánh Giá');
    await page.click('#btn-play');
    await expect(page.locator('#btn-play')).toHaveText('▶');
    await page.locator('#chapters button', { hasText: 'Bài giảng' }).click();
    await expect(page.locator('#btn-play')).toHaveText('❚❚');
    expect(await debug(page, 'm.runner.paused')).toBe(false);
    // the old sentence was cancelled: nothing from "chao" is spoken after the jump
    await expect.poll(async () => (await said(page)).at(-1)!.text).toContain('Áp-ra-ham');
  });

  test('a voice engine that never reports "finished" cannot freeze the Mass (watchdog)', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, neverEnd: true });
    await page.goto('/?cue=1');
    await expect(caption(page)).toContainText(FIRST);
    await expect(caption(page)).toContainText('Amen.', { timeout: 20_000 });
  });
});

test.describe('Sung parts and readings are never silent', () => {
  test('Ca nhập lễ: the choir sings with the organ underneath', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 400 });
    const errors = watchErrors(page);
    await page.goto('/?cue=0');
    await expect.poll(async () => (await said(page)).map(s => s.text), { timeout: 30_000 }).toContain('Các mục đồng hối hả ra đi…');
    expect(await debug(page, 'm.voice.musicPlaying')).toBe(true);
    expect((await said(page))[0].text).not.toContain('('); // the stage direction is shown, not read
    await expect(caption(page)).toContainText('Ca nhập lễ, Lc 2,16');
    errors.check();
  });

  test('Tung hô Tin Mừng: Alleluia is sung and the verse is announced', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 300 });
    const errors = watchErrors(page);
    await page.goto('/?cue=7&speed=3');
    await expect.poll(async () => (await said(page)).map(s => s.text), { timeout: 40_000 }).toEqual(expect.arrayContaining([
      'Ha-lê-lui-a.', 'Câu tung hô, trích thư gửi tín hữu Híp-ri, chương 1, câu 1 đến 2.',
    ]));
    expect(await debug(page, 'm.voice.musicPlaying')).toBe(true);
    errors.check();
  });

  test('Tin Mừng: the priest reads the full Gospel (from texts-2026-12-27.md), then the dialogue continues', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 300, voices: [NAM_MINH, HOAI_MY] });
    const errors = watchErrors(page);
    await page.goto('/?cue=8&speed=3');
    await expect.poll(async () => (await said(page)).map(s => s.text), { timeout: 90_000 }).toContain('Đó là Lời Chúa.');
    const s = await said(page);
    const i = s.findIndex(x => x.text.startsWith('Khi đã đủ thời gian'));         // the first paragraph of the Gospel
    expect(i).toBeGreaterThan(-1);
    expect(s[i].voice).toBe(NAM_MINH);                                             // read by the priest
    expect(s[i - 1].text).toBe('Lạy Chúa, vinh danh Chúa.');
    const end = s.findIndex(x => x.text === 'Đó là Lời Chúa.');
    const gospel = s.slice(i, end);                                                 // the browser voice reads long paragraphs in pieces
    expect(gospel.every(x => x.voice === NAM_MINH)).toBe(true);                    // all by the priest
    expect(gospel.some(x => x.text.startsWith('Khi hai ông bà'))).toBe(true);      // up to the last paragraph
    expect(s.filter(x => x.text.includes('Hài Nhi ngày càng lớn lên')).length).toBe(1); // verse 40 is read once
    expect(s.some(x => /\d/.test(x.text))).toBe(false);                            // no verse numbers read aloud
    expect(await debug(page, 'm.voice.musicPlaying')).toBe(false); // no organ under the Gospel
    errors.check();
  });
});
