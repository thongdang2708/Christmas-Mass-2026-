import { expect, test, type Page } from '@playwright/test';
import { fakeSpeech, watchErrors } from './helpers';

type V = { x: number; y: number; z: number };
const cam = (page: Page) => page.evaluate(() => {
  const c = (window as any).__thanhLe.camera.position;
  return { x: c.x, y: c.y, z: c.z };
}) as Promise<V>;
const target = (page: Page) => page.evaluate(() => {
  const t = (window as any).__thanhLe.director.controls.target;
  return { x: t.x, y: t.y, z: t.z };
}) as Promise<V>;
const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const settled = async (page: Page) => {
  // wait until the camera stops moving (easing finished)
  let last = await cam(page);
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(250);
    const now = await cam(page);
    if (dist(now, last) < 0.002) return now;
    last = now;
  }
  return last;
};

test.describe('Camera navigation', () => {
  test.beforeEach(async ({ page }) => {
    await fakeSpeech(page, { vietnamese: true, ms: 60_000 });
    await page.goto('/?cue=2');
    await page.click('#btn-play'); // pause the Mass: only the camera moves
    await page.mouse.move(600, 260); // over the church, away from the HUD
  });

  test('mouse wheel zooms smoothly toward the church and switches to manual camera', async ({ page }) => {
    const errors = watchErrors(page);
    const a = await settled(page);
    await page.mouse.wheel(0, -300);
    await expect(page.locator('#btn-auto')).not.toHaveClass(/on/);
    // eased over several frames, not a jump
    const mid = await cam(page);
    const b = await settled(page);
    expect(a.z - b.z).toBeGreaterThan(2); // moved forward (toward the altar, −z)
    expect(dist(a, mid)).toBeLessThan(dist(a, b) + 1e-6);
    await page.mouse.wheel(0, 300);
    const c = await settled(page);
    expect(c.z).toBeGreaterThan(b.z + 2); // zoom out goes back
    errors.check();
  });

  test('zooming never gets stuck at the orbit centre and never leaves the church', async ({ page }) => {
    for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -400);
    const p = await settled(page);
    const t = await target(page);
    expect(dist(p, t)).toBeGreaterThan(0.5); // the centre was pushed ahead, the camera kept moving
    expect(p.z).toBeGreaterThan(-17.5); // stopped at the apse wall, not through it
    expect(p.z).toBeLessThan(-10); // and really went far into the sanctuary
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, 400);
    const q = await settled(page);
    expect(q.z).toBeLessThan(17.4); // stops at the entrance wall
  });

  test('two-finger swipe left/right (trackpad) moves sideways', async ({ page }) => {
    const a = await settled(page);
    await page.mouse.wheel(300, 0);
    const b = await settled(page);
    expect(Math.abs(b.x - a.x)).toBeGreaterThan(1.5);
    expect(Math.abs(b.z - a.z)).toBeLessThan(1);
  });

  test('keys: W forward, D right, E up, Q down; movement eases in and out', async ({ page }) => {
    const a = await settled(page);
    await page.keyboard.down('KeyW'); await page.waitForTimeout(900); await page.keyboard.up('KeyW');
    const b = await settled(page);
    expect(a.z - b.z).toBeGreaterThan(0.5);
    await page.keyboard.down('KeyD'); await page.waitForTimeout(900); await page.keyboard.up('KeyD');
    const c = await settled(page);
    expect(Math.abs(c.x - b.x)).toBeGreaterThan(0.5);
    await page.keyboard.down('KeyE'); await page.waitForTimeout(900); await page.keyboard.up('KeyE');
    const d = await settled(page);
    expect(d.y - c.y).toBeGreaterThan(0.5);
    await page.keyboard.down('KeyQ'); await page.waitForTimeout(6000); await page.keyboard.up('KeyQ');
    const e = await settled(page);
    expect(e.y).toBeGreaterThanOrEqual(0.44); // never under the floor
    // the Mass keys still work: ← → change part, not the camera
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#cue-title')).toContainText('Lời nguyện nhập lễ');
  });

  test('on-screen pad: hold to move, release to stop; auto button restores the directed shots', async ({ page }) => {
    const a = await settled(page);
    const up = page.locator('#nav-pad button[data-move="0,1,0"]');
    const box = (await up.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down(); await page.waitForTimeout(800);
    await expect(up).toHaveClass(/down/);
    await page.mouse.up();
    await expect(up).not.toHaveClass(/down/);
    const b = await settled(page);
    expect(b.y - a.y).toBeGreaterThan(0.4);
    const c = await settled(page);
    expect(dist(b, c)).toBeLessThan(0.01); // stopped after release
    await page.click('#btn-auto');
    await expect(page.locator('#btn-auto')).toHaveClass(/on/);
    await expect.poll(async () => dist(await cam(page), { x: 0, y: 2.6, z: 7 } /* the 'nave' shot of this part */), { timeout: 30_000 }).toBeLessThan(0.5);
  });
});
