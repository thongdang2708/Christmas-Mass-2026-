import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { caption, fakeSpeech, makeWav, said, watchErrors } from './helpers';

const debug = (page: import('@playwright/test').Page, fn: string) => page.evaluate(`(() => { const m = window.__thanhLe; return ${fn}; })()`);

test.describe('Start screen and 3D scene', () => {
  test('shows the Mass, the 16 parts and the voice status, then starts on click', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true });
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.locator('#start-title')).toHaveText(/Lễ Thánh Gia Thất/);
    await expect(page.locator('#start-date')).toHaveText('Chúa Nhật 27/12/2026');
    await expect(page.locator('#chapters button')).toHaveCount(16);
    // the menu shows only the names of the parts, without scripture references
    await expect(page.locator('#chapters button', { hasText: 'Bài đọc 1' })).toHaveText('Bài đọc 1');
    for (const b of await page.locator('#chapters button').allInnerTexts()) expect(b).not.toMatch(/\d+,\d+/);
    await expect(page.locator('#voice-info')).toContainText('Fake Tiếng Việt');
    await expect(page.locator('#credit a')).toHaveAttribute('href', 'https://i-catholic.org/lich-phung-vu/2026-12-27');

    await page.click('#start-btn');
    await expect(page.locator('#start')).toHaveClass(/hidden/);
    await expect(caption(page)).toContainText('Các mục đồng hối hả ra đi');
    await expect(page.locator('#cue-title')).toContainText('Ca nhập lễ');
    await expect.poll(() => debug(page, 'm.started')).toBe(true);
    errors.check();
  });

  test('renders the church with WebGL (not a blank canvas)', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true });
    await page.goto('/?cue=14&quality=high');
    await page.waitForTimeout(2500);
    const stats = await page.evaluate(() => {
      const c = document.querySelector('canvas')!;
      const gl = c.getContext('webgl2', { preserveDrawingBuffer: true }) as WebGL2RenderingContext;
      return { w: c.width, h: c.height, webgl: !!gl };
    });
    expect(stats.webgl).toBe(true);
    const png = await page.locator('canvas').screenshot();
    expect(png.length).toBeGreaterThan(60_000); // a detailed render, a blank canvas compresses to a few KB
  });
});

test('the church has its Catholic furnishings', async ({ page }) => {
  await fakeSpeech(page, { vietnamese: true });
  await page.goto('/?cue=1');
  await expect.poll(() => debug(page, 'm.started')).toBe(true);
  const counts = await debug(page, `(() => {
    const lights = []; let meshes = 0;
    m.church.group.traverse(o => { if (o.isMesh) meshes++; if (o.isPointLight) lights.push(o.color.getHexString()); });
    return { meshes, redLamp: lights.includes('ff2a1a') };
  })()`) as any;
  expect(counts.redLamp).toBe(true); // sanctuary lamp burning near the tabernacle
  expect(counts.meshes).toBeGreaterThan(300); // crucifix, tabernacle, statues, Stations, retable…
});

test.describe('Voice', () => {
  test('browser Vietnamese voice: the priest speaks vi-VN with a lower pitch and his lips move', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 4000 });
    const errors = watchErrors(page);
    await page.goto('/?cue=1');
    await expect(caption(page)).toContainText('Nhân danh Cha và Con và Thánh Thần.');
    await expect(caption(page).locator('.mode')).toHaveText('🗣 Giọng trình duyệt');
    await expect(caption(page).locator('.who')).toHaveText('Linh mục');
    await expect.poll(() => debug(page, "m.voice.level('priest')")).toBeGreaterThan(0.2);
    const said = await page.evaluate(() => (window as any).__said);
    expect(said[0]).toMatchObject({ text: 'Nhân danh Cha và Con và Thánh Thần.', lang: 'vi-VN', voice: 'Fake Tiếng Việt' });
    expect(said[0].pitch).toBeLessThan(1);
    // the congregation answers next, as a prompt (after the 4 s fake utterance)
    await expect(caption(page)).toContainText('Amen.', { timeout: 20_000 });
    await expect(caption(page).locator('.who')).toHaveText('Cộng đoàn thưa');
    errors.check();
  });

  test('long texts are spoken sentence by sentence (Chrome cuts long utterances)', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 100 });
    await page.goto('/?cue=9'); // homily
    await expect.poll(async () => (await page.evaluate(() => (window as any).__said)).length).toBeGreaterThan(2);
    const said: { text: string }[] = await page.evaluate(() => (window as any).__said);
    expect(said[0].text).toBe('Anh chị em thân mến, ông Áp-ra-ham đã tin vào lời hứa của Thiên Chúa, ngay cả khi mọi sự dường như không thể.');
    for (const s of said) expect(s.text.length).toBeLessThan(200);
  });

  test('no Vietnamese voice installed: captions only, and the Mass still advances', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: false });
    const errors = watchErrors(page);
    await page.goto('/?speed=4');
    await expect(page.locator('#voice-info')).toContainText('chỉ hiện phụ đề');
    await page.click('#start-btn');
    await expect(caption(page)).toContainText('Nhân danh Cha', { timeout: 30_000 });
    await expect(caption(page).locator('.mode')).toHaveText('💬 Phụ đề');
    expect(await page.evaluate(() => (window as any).__said.length)).toBe(0);
    await expect(caption(page)).toContainText('Amen.', { timeout: 15_000 });
    errors.check();
  });

  test('recorded voice plays as 3D positional audio from the priest, with lips moving', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 400 });
    const errors = watchErrors(page);
    // serve a fake recording for the first line of "chao" without touching public/
    await page.route('**/audio/2026-12-27/manifest.json', r => r.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ chao_01: { file: 'chao_01.wav', text: 'Nhân danh Cha và Con và Thánh Thần.', voice: 'recorded' } }),
    }));
    await page.route('**/audio/2026-12-27/chao_01.wav', r => r.fulfill({ contentType: 'audio/wav', body: makeWav(4) }));
    await page.goto('/?cue=1');
    await expect(caption(page)).toContainText('Nhân danh Cha và Con và Thánh Thần.');
    await expect(caption(page).locator('.mode')).toHaveText('🔊 Giọng 3D');
    // The caption appears as soon as the line starts; the recording may still be loading (slow CI machines).
    await expect.poll(() => debug(page, "m.priest.head.children.find(c => c.type === 'Audio' && c.panner).isPlaying"),
      { timeout: 10_000 }).toBe(true);

    const audio = await debug(page, `(() => {
      const a = m.priest.head.children.find(c => c.type === 'Audio' && c.panner);
      const p = new m.priest.head.position.constructor();
      a.getWorldPosition(p);
      return { playing: a.isPlaying, duration: a.buffer && a.buffer.duration, ctx: a.context.state, x: p.x, y: p.y, z: p.z,
               reverb: a.getFilters().length };
    })()`) as any;
    expect(audio.playing).toBe(true);
    expect(audio.ctx).toBe('running');
    expect(audio.duration).toBeCloseTo(4, 1);
    expect(audio.reverb).toBe(1);
    // the sound source is at the priest's head, behind the altar
    expect(audio.z).toBeCloseTo(-14.3, 0);
    expect(audio.y).toBeGreaterThan(1.8);
    await expect.poll(() => debug(page, "m.voice.level('priest')")).toBeGreaterThan(0.15);
    // the browser engine was not used for the recorded line
    expect((await page.evaluate(() => (window as any).__said)).map((s: any) => s.text)).not.toContain('Nhân danh Cha và Con và Thánh Thần.');
    // after the 4 s recording the people answer
    await expect(caption(page)).toContainText('Amen.', { timeout: 15_000 });
    errors.check();
  });

  test('a recording whose text no longer matches the content is not used', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true });
    await page.route('**/audio/2026-12-27/manifest.json', r => r.fulfill({
      contentType: 'application/json', body: JSON.stringify({ chao_01: { file: 'chao_01.wav', text: 'old text', voice: 'recorded' } }),
    }));
    await page.goto('/?cue=1');
    await expect(caption(page).locator('.mode')).toHaveText('🗣 Giọng trình duyệt');
  });
});

test.describe('Controls', () => {
  test('chapters, next/previous, pause/resume (button and space bar)', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 800 });
    const errors = watchErrors(page);
    await page.goto('/');
    await page.click('#start-btn');
    await page.locator('#chapters button', { hasText: /^Tin Mừng/ }).click();
    await expect(page.locator('#cue-title')).toContainText('Tin Mừng (Lc 2,22-40)');
    await expect(page.locator('#chapters button.active')).toContainText('Tin Mừng');
    await page.click('#btn-next');
    await expect(page.locator('#cue-title')).toContainText('Bài giảng');
    await page.click('#btn-prev');
    await expect(page.locator('#cue-title')).toContainText('Tin Mừng');

    await expect(caption(page)).toContainText('Chúa ở cùng anh chị em.', { timeout: 20_000 });
    await page.click('#btn-play');
    await expect(page.locator('#btn-play')).toHaveText('▶');
    expect(await debug(page, 'm.runner.paused')).toBe(true);
    const frozen = await caption(page).innerText();
    await page.waitForTimeout(3000);
    expect(await caption(page).innerText()).toBe(frozen);

    await page.keyboard.press('Space');
    await expect(page.locator('#btn-play')).toHaveText('❚❚');
    await expect(caption(page)).not.toHaveText(frozen, { timeout: 10_000 });
    errors.check();
  });

  test('dragging the view switches to manual camera; the button restores automatic', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true });
    await page.goto('/?cue=2');
    await expect(page.locator('#btn-auto')).toHaveClass(/on/);
    await page.mouse.move(400, 300); await page.mouse.down(); await page.mouse.move(600, 320, { steps: 5 }); await page.mouse.up();
    await expect(page.locator('#btn-auto')).not.toHaveClass(/on/);
    await page.click('#btn-auto');
    await expect(page.locator('#btn-auto')).toHaveClass(/on/);
  });

  test('phone layout: the parts list opens from the menu button', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?cue=0');
    await expect(page.locator('#btn-menu')).toBeVisible();
    await expect(page.locator('#panel')).not.toHaveClass(/open/);
    await page.click('#btn-menu');
    await expect(page.locator('#panel')).toHaveClass(/open/);
    await page.locator('#chapters button', { hasText: 'Bài giảng' }).click();
    await expect(page.locator('#cue-title')).toContainText('Bài giảng');
  });
});

test.describe('Videos of the sung parts', () => {
  const testVideo = readFileSync(new URL('../fixtures/test-video.webm', import.meta.url));

  test('"Ca nhập lễ" plays the sound of its video (nothing shown), then the Mass goes on', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 200 });
    const errors = watchErrors(page);
    await page.route('**/media/2026-12-27/*.mp4', r => r.fulfill({ body: testVideo, contentType: 'video/webm' }));
    await page.goto('/?speed=1'); // the test clip lasts 8 s
    await page.click('#start-btn');
    const rec = page.locator('#mass-recording');
    await expect(caption(page)).toContainText('🎵 Bản thu âm');
    await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.currentSrc)).toContain('media/2026-12-27/ca-nhap-le.mp4');
    await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime > 0)).toBe(true); // the sound plays
    // nothing is shown: no video on the page, the recording element is invisible
    expect(await page.locator('video').count()).toBe(0);
    await expect(rec).toBeHidden();
    // pause / resume control the recording too
    await page.click('#btn-play');
    await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
    await page.click('#btn-play');
    await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.paused)).toBe(false);
    // when it ends, the next part begins
    await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.getAttribute('src')), { timeout: 20_000 }).toBeNull();
    await expect(page.locator('#cue-title')).toContainText('Dấu Thánh Giá', { timeout: 90_000 }); // the priest still walks up the aisle at normal speed
    errors.check();
  });

  for (const [how, go, expected] of [
    ['clicking a part without a recording', (p: import('@playwright/test').Page) => p.locator('#chapters button', { hasText: 'Bài đọc 1' }).first().click(), null],
    ['clicking another part with a recording', (p: import('@playwright/test').Page) => p.locator('#chapters button', { hasText: 'Đáp ca' }).first().click(), 'dap-ca.mp4'],
    ['the next button', (p: import('@playwright/test').Page) => p.click('#btn-next'), null],
    ['the → key', (p: import('@playwright/test').Page) => p.keyboard.press('ArrowRight'), null],
  ] as const) {
    test(`a recording stops when moving to another part: ${how}`, async ({ page }) => {
      await fakeSpeech(page, { vietnamese: true, ms: 200 });
      await page.route('**/media/2026-12-27/*.mp4', r => r.fulfill({ body: testVideo, contentType: 'video/webm' }));
      await page.goto('/');
      await page.click('#start-btn');
      const rec = page.locator('#mass-recording');
      await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.5); // Ca nhập lễ is playing
      await go(page);
      // the entrance hymn is no longer playing
      await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.getAttribute('src') ?? '')).not.toContain('ca-nhap-le.mp4');
      if (expected) await expect.poll(() => rec.evaluate((a: HTMLAudioElement) => a.getAttribute('src') ?? '')).toContain(expected);
      else expect(await rec.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
    });
  }

  test('a missing video file never stops the Mass: the built-in voice sings instead', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 200 });
    const errors = watchErrors(page);
    await page.route('**/media/2026-12-27/*.mp4', r => r.fulfill({ status: 404, body: '' }));
    await page.goto('/?speed=4');
    await page.click('#start-btn');
    await expect(caption(page)).toContainText('Giọng trình duyệt');
    await expect.poll(() => page.locator('#mass-recording').evaluate((a: HTMLAudioElement) => a.getAttribute('src'))).toBeNull(); // the missing file was given up
    await expect(caption(page)).toContainText('Giọng trình duyệt');
    await expect(page.locator('#cue-title')).toContainText('Dấu Thánh Giá', { timeout: 30_000 });
    errors.check();
  });
});

test.describe('End of the Mass', () => {
  test('after "Ca kết lễ" the Mass stops and a notice says it has ended; it can be watched again', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 200 });
    const errors = watchErrors(page);
    await page.goto('/?cue=15&speed=6'); // "Ca kết lễ"
    await expect(page.locator('#cue-title')).toContainText('Ca kết lễ');
    await expect(page.locator('#end-notice')).toBeHidden();
    const notice = page.locator('#end-notice');
    await expect(notice).toBeVisible({ timeout: 60_000 });
    await expect(notice).toContainText('Thánh Lễ đã kết thúc');
    await expect(notice).toContainText('Lễ Thánh Gia Thất');
    await expect(caption(page)).toContainText('Thánh Lễ đã kết thúc');
    await expect(page.locator('#btn-play')).toHaveText('▶');
    expect(await debug(page, 'm.runner.ended')).toBe(true);
    expect(await debug(page, 'm.voice.musicPlaying')).toBe(false); // the organ has stopped
    // "Đóng" closes the notice; the Mass stays ended
    await page.click('#end-close');
    await expect(notice).toBeHidden();
    expect(await debug(page, 'm.runner.ended')).toBe(true);
    // ▶ starts it again from the beginning
    await page.click('#btn-play');
    await expect(page.locator('#cue-title')).toContainText('Ca nhập lễ');
    await expect(page.locator('#btn-play')).toHaveText('❚❚');
    errors.check();
  });

  test('"Xem lại từ đầu" restarts the Mass from the entrance', async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 200 });
    await page.goto('/?cue=15&speed=6');
    await expect(page.locator('#end-notice')).toBeVisible({ timeout: 60_000 });
    await page.click('#end-restart');
    await expect(page.locator('#end-notice')).toBeHidden();
    await expect(page.locator('#cue-title')).toContainText('Ca nhập lễ');
    expect(await debug(page, 'm.runner.ended')).toBe(false);
  });
});

test.describe('Whole Mass', () => {
  test('plays from the entrance to the final hymn without errors (×80 speed)', async ({ page }) => {
    test.setTimeout(420_000);
    await fakeSpeech(page, { vietnamese: false });
    const errors = watchErrors(page);
    await page.goto('/?speed=80');
    await page.click('#start-btn');
    const seen = new Set<string>();
    const deadline = Date.now() + 360_000;
    while (Date.now() < deadline) {
      seen.add((await page.locator('#cue-title').innerText()).split(' · ')[1]?.split(' (')[0] ?? '');
      if ((await caption(page).innerText()).includes('Mừng Chúa Giáng Sinh! Chúc anh chị em')) break;
      await page.waitForTimeout(200);
    }
    await expect(caption(page)).toContainText('Mừng Chúa Giáng Sinh! Chúc anh chị em');
    await expect(page.locator('#end-notice')).toContainText('Thánh Lễ đã kết thúc');
    for (const part of ['Ca nhập lễ', 'Kinh Vinh Danh', 'Bài đọc 1', 'Tin Mừng', 'Bài giảng', 'Kinh Nguyện Thánh Thể', 'Phép lành và giải tán', 'Ca kết lễ']) {
      expect(seen, part).toContain(part);
    }
    // the priest walked out at the end
    expect(await debug(page, 'm.priest.root.position.z')).toBeGreaterThan(14);
    errors.check();
  });
});

test.describe('Layout', () => {
  for (const [w, h] of [[1100, 700], [1280, 720], [1440, 900]]) {
    test(`the caption is never hidden behind the menu (${w}×${h})`, async ({ page }) => {
      await fakeSpeech(page, { vietnamese: true, ms: 60_000 });
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/?cue=8');
      await page.mouse.click(w / 2, 40);
      const caption = page.locator('#caption');
      await expect(caption).toBeVisible({ timeout: 30_000 });
      // the longest kind of text: a whole paragraph of a reading
      await caption.locator('.text').evaluate(e => { e.textContent = 'Khi đã đủ thời gian cho các ông bà được thanh tẩy theo luật Mô-sê, bà Ma-ri-a và ông Giu-se đem con lên Giê-ru-sa-lem, để tiến dâng cho Chúa. '.repeat(6); });
      const box = async (s: string) => (await page.locator(s).boundingBox())!;
      const c = await box('#caption'), m = await box('#panel');
      expect(c.x + c.width, 'caption right edge vs menu left edge').toBeLessThanOrEqual(m.x);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y, 'the caption stays in the lower part of the screen').toBeGreaterThan(h * 0.4);
    });
  }

  for (const [w, h] of [[320, 568], [390, 844], [667, 375], [844, 390], [768, 1024]]) {
    test(`phones and tablets: nothing overlaps or leaves the screen (${w}×${h})`, async ({ page }) => {
      await fakeSpeech(page, { vietnamese: true, ms: 60_000, voices: ['Một giọng đọc tiếng Việt có tên rất dài (Natural Premium Enhanced)'] });
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      // the whole start card can be reached, by scrolling if needed
      expect(await page.locator('#start').evaluate(e => {
        const card = e.querySelector('.card')!;
        const top = card.getBoundingClientRect().top;
        e.scrollTop = e.scrollHeight;
        const bottom = card.getBoundingClientRect().bottom;
        e.scrollTop = 0;
        return top >= 0 && bottom <= innerHeight + 1;
      }), 'start card reachable').toBe(true);
      await page.click('#start-btn');
      const text = page.locator('#caption .text');
      // the missing video has been given up and the voice is speaking: the caption stays as it is from now on
      await expect.poll(async () => (await said(page)).length, { timeout: 30_000 }).toBeGreaterThan(0);
      await expect(text).toBeVisible();
      await text.evaluate(e => { e.textContent = 'Khi đã đủ thời gian cho các ông bà được thanh tẩy theo luật Mô-sê, bà Ma-ri-a và ông Giu-se đem con lên Giê-ru-sa-lem. '.repeat(8); });
      const box = async (s: string) => {
        const b = (await page.locator(s).boundingBox())!;
        expect(b.x, `${s} left`).toBeGreaterThanOrEqual(0);
        expect(b.y, `${s} top`).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, `${s} right`).toBeLessThanOrEqual(w);
        expect(b.y + b.height, `${s} bottom`).toBeLessThanOrEqual(h);
        return b;
      };
      const boxes = { caption: await box('#caption'), controls: await box('#controls'), pad: await box('#nav-pad') };
      const apart = (a: typeof boxes.pad, b: typeof boxes.pad) =>
        a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart(boxes.caption, boxes.controls), 'caption / controls').toBe(true);
      expect(apart(boxes.caption, boxes.pad), 'caption / camera pad').toBe(true);
      expect(apart(boxes.controls, boxes.pad), 'controls / camera pad').toBe(true);

      await page.click('#btn-voice');
      await box('#voice-panel');
      // the fields fit the settings box: no sideways scrolling
      expect(await page.locator('#voice-panel').evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      await page.click('#btn-voice'); // the button is not covered by the box it opens
      await expect(page.locator('#voice-panel')).toBeHidden();
    });
  }
});
