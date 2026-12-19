import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Figure } from '../../src/actors/Figure';

const style = { robe: 0xffffff, outer: 0xffffff, trim: 0xd4af37, skin: 0xd9a77e, hair: 0x111111 };
const path = () => [new THREE.Vector3(0, 0, -4), new THREE.Vector3(2, 0.6, -6)];

/** Drive a figure at a fixed frame rate for `seconds` of simulated time. */
function simulate(f: Figure, seconds: number, fps: number) {
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) f.update(dt, t);
}

/** A test clock compatible with the runner's `wait`. */
function makeClock() {
  let now = 0;
  const timers: { at: number; r: () => void }[] = [];
  return {
    wait: (s: number) => new Promise<void>(r => timers.push({ at: now + s, r })),
    async advance(s: number, f?: Figure) {
      const end = now + s;
      while (now < end) {
        now += 0.02;
        f?.update(0.02, now);
        for (const t of timers.filter(t => t.at <= now)) { timers.splice(timers.indexOf(t), 1); t.r(); }
        await Promise.resolve();
      }
    },
  };
}

describe('Figure (stand-in priest)', () => {
  it('walks to the end of the path, turns to face the given direction and resolves', async () => {
    const f = new Figure(style);
    f.place(new THREE.Vector3(0, 0, 0), Math.PI);
    let done = false;
    f.walkTo(path(), 0.5, 1.2).then(() => { done = true; });
    simulate(f, 10, 60);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(f.root.position.distanceTo(new THREE.Vector3(2, 0.6, -6))).toBeLessThan(1e-6);
    expect(f.root.children[0].rotation.y).toBeCloseTo(0.5, 3);
  });

  it('walking speed does not depend on frame rate', () => {
    const fast = new Figure(style), slow = new Figure(style);
    for (const f of [fast, slow]) { f.place(new THREE.Vector3(), 0); f.walkTo(path(), 0, 1.0); }
    simulate(fast, 2.5, 60);
    simulate(slow, 2.5, 8);
    expect(fast.root.position.distanceTo(slow.root.position)).toBeLessThan(0.15);
    // 2.5 s at 1 m/s along a 4 m first segment → about 2.5 m travelled
    expect(fast.root.position.z).toBeCloseTo(-2.5, 0);
  });

  it('does not move while paused (dt = 0)', () => {
    const f = new Figure(style);
    f.place(new THREE.Vector3(), 0);
    f.walkTo(path(), 0);
    for (let i = 0; i < 100; i++) f.update(0, i);
    expect(f.root.position.length()).toBe(0);
  });

  it('place() cancels a walk in progress', () => {
    const f = new Figure(style);
    f.place(new THREE.Vector3(), 0);
    f.walkTo(path(), 0);
    simulate(f, 1, 30);
    f.place(new THREE.Vector3(5, 0, 5), 1);
    simulate(f, 5, 30);
    expect(f.root.position.toArray()).toEqual([5, 0, 5]);
  });

  it('a gesture (sign of the cross) raises the right hand to the forehead, then returns', async () => {
    const f = new Figure(style);
    const clock = makeClock();
    f.setPose('join');
    await clock.advance(2, f);
    const shoulderR = () => (f as any).shoulders.R.rotation.x as number;
    const rest = shoulderR();
    const g = f.gesture('signCross', clock.wait);
    await clock.advance(0.5, f);
    expect(shoulderR()).toBeLessThan(rest - 0.4); // arm lifted toward the forehead
    await clock.advance(4, f);
    await g;
    expect(Math.abs(shoulderR() - rest)).toBeLessThan(0.05);
    expect(f.pose).toBe('join');
  });

  it('left and right arms move independently (regression: shared pose arrays)', async () => {
    const f = new Figure(style);
    const clock = makeClock();
    f.setPose('greet');
    await clock.advance(2, f);
    const L = () => (f as any).shoulders.L.rotation.x as number;
    const leftBefore = L();
    f.gesture('bless', clock.wait); // right hand only
    await clock.advance(0.5, f);
    expect(Math.abs(L() - leftBefore)).toBeLessThan(0.05);
  });

  it('the mouth follows the voice level', () => {
    const f = new Figure(style);
    const mouth = (f as any).mouthMesh as THREE.Mesh;
    f.mouth = 0; f.update(0.016, 0);
    const closed = mouth.scale.y;
    f.mouth = 1; f.update(0.016, 0);
    expect(mouth.scale.y).toBeGreaterThan(closed * 3);
  });

  it('the voice anchor (head) follows the body when walking', () => {
    const f = new Figure(style);
    f.place(new THREE.Vector3(), 0);
    f.walkTo([new THREE.Vector3(0, 0, -3)], 0);
    simulate(f, 6, 30);
    f.root.updateMatrixWorld(true);
    const head = f.head.getWorldPosition(new THREE.Vector3());
    expect(head.z).toBeCloseTo(-3, 0);
    expect(head.y).toBeGreaterThan(1.4);
  });
});
