import * as THREE from 'three';
import type { GestureName, PoseName } from '../types';

/**
 * Stand-in character with a simple procedural rig (shoulder and elbow joints, torso bow, knee dip).
 * It plays the gestures of the Mass with smooth interpolation. In production it is replaced by a
 * motion-captured GLB played through THREE.AnimationMixer, and the public API (setPose, gesture,
 * walkTo, mouth) stays the same.
 */

/** Arm: [shoulder pitch (− = forward/up), spread (+ = outward), elbow (− = bend)] */
type Arm = [number, number, number];
interface Pose { L: Arm; R: Arm; bow: number; dip: number }

const P = (L: Arm, R: Arm, bow = 0, dip = 0): Pose => ({ L, R, bow, dip });
// Each arm gets its own array: sharing one would couple the arms (structuredClone keeps shared refs).
const mirror = (a: Arm, bow = 0, dip = 0) => P([...a] as Arm, [...a] as Arm, bow, dip);

const POSES: Record<PoseName, Pose> = {
  idle: mirror([-0.35, -0.22, -1.25]),
  join: mirror([-0.55, -0.38, -1.95]),
  orans: mirror([-0.55, 0.75, -0.7]),
  greet: mirror([-0.85, 0.55, -0.3]),
  read: mirror([-0.7, -0.08, -0.75], 0.12),
  preach: P([-0.35, -0.2, -1.3], [-0.6, 0.15, -1.1]),
  offer: mirror([-1.15, -0.12, -0.6]),
  handsOver: mirror([-1.2, 0.05, -0.3], 0.18),
  elevate: mirror([-2.75, -0.12, -0.25]),
  walk: mirror([0.02, 0.06, -0.2]),
  kneel: mirror([-0.55, -0.38, -1.95], 0.1, 0.42),
};

const CHEST: Arm = [-0.4, -0.2, -1.4];
type Key = [Partial<Pose>, number]; // [pose override, seconds]
const GESTURES: Record<GestureName, Key[]> = {
  signCross: [
    [{ L: CHEST, R: [-1.35, -0.55, -2.35] }, 0.55], // forehead
    [{ L: CHEST, R: [-0.6, -0.45, -1.8] }, 0.5],    // chest
    [{ L: CHEST, R: [-0.95, -0.95, -2.2] }, 0.45],  // left shoulder
    [{ L: CHEST, R: [-0.95, -0.15, -2.45] }, 0.45], // right shoulder
    [{ L: CHEST, R: [-0.55, -0.38, -1.95] }, 0.4],
  ],
  bless: [
    [{ R: [-1.9, 0.05, -0.3] }, 0.6],
    [{ R: [-1.05, 0.05, -0.3] }, 0.55],
    [{ R: [-1.45, -0.4, -0.35] }, 0.45],
    [{ R: [-1.45, 0.5, -0.35] }, 0.55],
    [{ R: [-0.55, -0.3, -1.6] }, 0.5],
  ],
  bow: [[{ ...POSES.join, bow: 0.5 }, 1.3], [{ ...POSES.join, bow: 0 }, 0.9]],
  lavabo: [[mirror([-0.65, -0.3, -1.0], 0.15), 1.6], [POSES.join, 0.8]],
  genuflect: [[{ ...POSES.join, dip: 0.42, bow: 0.15 }, 1.2], [{ ...POSES.join, dip: 0 }, 1]],
};

export interface FigureStyle { robe: number; outer?: number; trim?: number; skin: number; hair: number; height?: number }

export class Figure {
  readonly root = new THREE.Group();
  readonly head = new THREE.Group();
  mouth = 0; // 0..1, set from the voice level each frame

  private torso = new THREE.Group();
  private shoulders: Record<'L' | 'R', THREE.Group> = { L: new THREE.Group(), R: new THREE.Group() };
  private elbows: Record<'L' | 'R', THREE.Group> = { L: new THREE.Group(), R: new THREE.Group() };
  private mouthMesh: THREE.Mesh;
  private body = new THREE.Group();
  private cur: Pose = structuredClone(POSES.idle);
  private target: Pose = structuredClone(POSES.idle);
  private poseName: PoseName = 'idle';
  private stiffness = 5;
  private gestureToken = 0;
  private walking = false;
  private walkPhase = 0;
  private facing = 0;

  constructor(style: FigureStyle) {
    const s = style.height ?? 1;
    const mat = (c: number, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
    const robeM = mat(style.robe), skinM = mat(style.skin, 0.6), hairM = mat(style.hair, 0.9);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; return x;
    };

    this.root.add(this.body);
    this.body.scale.setScalar(s);

    // Alb / robe (lower body)
    const skirt = mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.95, 20), robeM);
    skirt.position.y = 0.475;
    this.body.add(skirt);

    // Torso pivots at the hips, for bowing
    this.torso.position.y = 0.95;
    this.body.add(this.torso);
    const chest = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 20), robeM);
    chest.position.y = 0.25;
    this.torso.add(chest);

    if (style.outer !== undefined) {
      // Chasuble: a wide, soft bell shape over the shoulders, with a gold orphrey stripe
      const chas = mesh(new THREE.CylinderGeometry(0.24, 0.5, 1.05, 28, 1, true), new THREE.MeshStandardMaterial({ color: style.outer, roughness: 0.7, side: THREE.DoubleSide }));
      chas.scale.z = 0.62;
      chas.position.y = 0.0;
      this.torso.add(chas);
      const yoke = mesh(new THREE.SphereGeometry(0.245, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), chas.material as THREE.Material);
      yoke.scale.set(1, 0.35, 0.68);
      yoke.position.y = 0.52;
      this.torso.add(yoke);
      if (style.trim !== undefined) {
        const trimM = new THREE.MeshStandardMaterial({ color: style.trim, metalness: 0.6, roughness: 0.35 });
        for (const z of [1, -1]) {
          const stripe = mesh(new THREE.BoxGeometry(0.11, 1.0, 0.01), trimM);
          stripe.position.set(0, 0.02, z * 0.205);
          stripe.rotation.x = z * -0.255;
          this.torso.add(stripe);
          const cross = mesh(new THREE.BoxGeometry(0.3, 0.07, 0.01), trimM);
          cross.position.set(0, 0.28, z * 0.15);
          cross.rotation.x = z * -0.255;
          this.torso.add(cross);
        }
      }
    }

    // Head
    this.head.position.y = 0.66;
    this.torso.add(this.head);
    const neck = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 10), skinM);
    neck.position.y = -0.08;
    this.head.add(neck);
    const skull = mesh(new THREE.SphereGeometry(0.115, 24, 18), skinM);
    skull.scale.set(0.92, 1.08, 0.98);
    skull.position.y = 0.07;
    this.head.add(skull);
    const hair = mesh(new THREE.SphereGeometry(0.121, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM);
    hair.position.set(0, 0.085, -0.01);
    hair.scale.set(0.95, 1.05, 1.02);
    this.head.add(hair);
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x1b120c });
    for (const x of [-0.038, 0.038]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), eyeM);
      eye.position.set(x, 0.085, 0.104);
      this.head.add(eye);
    }
    this.mouthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: 0x3a1512 }));
    this.mouthMesh.position.set(0, 0.022, 0.104);
    this.head.add(this.mouthMesh);

    // Arms
    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? 1 : -1;
      const sh = this.shoulders[side];
      sh.position.set(sx * 0.25, 0.46, 0);
      sh.rotation.order = 'XYZ';
      this.torso.add(sh);
      const upper = mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.3, 12), robeM);
      upper.position.y = -0.15;
      sh.add(upper);
      const el = this.elbows[side];
      el.position.y = -0.3;
      sh.add(el);
      const fore = mesh(new THREE.CylinderGeometry(0.05, 0.085, 0.27, 12), robeM); // wide sleeve
      fore.position.y = -0.135;
      el.add(fore);
      const hand = mesh(new THREE.SphereGeometry(0.042, 12, 10), skinM);
      hand.scale.set(0.8, 1.2, 0.55);
      hand.position.y = -0.31;
      el.add(hand);
    }
  }

  get pose() { return this.poseName; }

  setPose(name: PoseName) {
    this.poseName = name;
    this.gestureToken++;
    this.stiffness = 4;
    this.target = structuredClone(POSES[name]);
  }

  async gesture(name: GestureName, wait: (s: number) => Promise<void>) {
    const token = ++this.gestureToken;
    const base = POSES[this.poseName === 'walk' ? 'idle' : this.poseName];
    this.stiffness = 7;
    for (const [over, secs] of GESTURES[name]) {
      if (token !== this.gestureToken) return;
      this.target = { ...structuredClone(base), ...structuredClone(over) } as Pose;
      await wait(secs);
    }
    if (token === this.gestureToken) { this.target = structuredClone(base); this.stiffness = 4; }
  }

  /**
   * Walk along waypoints (gait with a bob and arm swing), then turn to face `faceY`.
   * Movement is advanced in update() from real time, so speed does not depend on frame rate.
   */
  walkTo(path: THREE.Vector3[], faceY: number, speed = 1.05): Promise<void> {
    this.walkDone?.();
    if (!path.length) return Promise.resolve();
    this.walkReturnPose = this.poseName === 'walk' ? 'join' : this.poseName;
    this.setPose('walk');
    this.target = structuredClone(POSES.join);
    this.walkPath = path.map(p => p.clone());
    this.walkFace = faceY;
    this.walkSpeed = speed;
    this.walking = true;
    return new Promise(resolve => { this.walkDone = resolve; });
  }

  private walkPath: THREE.Vector3[] = [];
  private walkFace = 0;
  private walkSpeed = 1;
  private walkReturnPose: PoseName = 'join';
  private walkDone: (() => void) | null = null;
  private turning = false;

  private stepWalk(dt: number) {
    if (this.walking) {
      let budget = this.walkSpeed * dt;
      while (budget > 0 && this.walkPath.length) {
        const next = this.walkPath[0];
        const d = this.root.position.distanceTo(next);
        const dir = Math.atan2(next.x - this.root.position.x, next.z - this.root.position.z);
        if (d > 0.02) this.facing = lerpAngle(this.facing, dir, Math.min(1, dt * 8));
        if (d <= budget) { this.root.position.copy(next); this.walkPath.shift(); budget -= d; }
        else { this.root.position.lerp(next, budget / d); budget = 0; }
      }
      if (!this.walkPath.length) { this.walking = false; this.turning = true; }
    } else if (this.turning) {
      this.facing = lerpAngle(this.facing, this.walkFace, Math.min(1, dt * 6));
      if (Math.abs(angleDiff(this.facing, this.walkFace)) < 0.02) {
        this.facing = this.walkFace;
        this.turning = false;
        this.setPose(this.walkReturnPose);
        const done = this.walkDone; this.walkDone = null; done?.();
      }
    }
  }

  place(p: THREE.Vector3, faceY: number) {
    this.root.position.copy(p);
    this.facing = faceY;
    this.walking = this.turning = false;
    this.walkPath = [];
    this.walkDone = null;
  }

  /** `dt` is 0 while the Mass is paused (motion freezes), `t` keeps running for breathing. */
  update(dt: number, t: number) {
    this.stepWalk(dt);
    const k = 1 - Math.exp(-dt * this.stiffness);
    for (const side of ['L', 'R'] as const) {
      for (let i = 0; i < 3; i++) this.cur[side][i] += (this.target[side][i] - this.cur[side][i]) * k;
    }
    this.cur.bow += (this.target.bow - this.cur.bow) * k;
    this.cur.dip += (this.target.dip - this.cur.dip) * k;

    // Talking gesture: while preaching, the right hand moves with the voice
    const talk = this.poseName === 'preach' ? this.mouth : 0;
    const breathe = Math.sin(t * 1.6) * 0.012;

    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? 1 : -1;
      const [p, s, e] = this.cur[side];
      const extra = side === 'R' ? talk * (0.35 * Math.sin(t * 2.3) - 0.25) : 0;
      const swing = this.walking ? Math.sin(this.walkPhase) * 0.06 * sx : 0;
      this.shoulders[side].rotation.set(p + extra + swing + breathe, 0, sx * s);
      this.elbows[side].rotation.x = e + extra * 0.5;
    }
    this.torso.rotation.x = this.cur.bow + breathe;

    if (this.walking) this.walkPhase += dt * 7.5;
    const bob = this.walking ? Math.abs(Math.sin(this.walkPhase)) * 0.025 : 0;
    this.body.position.y = bob - this.cur.dip;
    this.body.rotation.y = this.facing;
    this.body.rotation.z = this.walking ? Math.sin(this.walkPhase) * 0.02 : 0;

    // Lips/jaw follow the voice level
    this.mouthMesh.scale.y = 0.25 + this.mouth * 1.6;
    this.mouthMesh.position.y = 0.022 - this.mouth * 0.008;
    this.head.rotation.x = -0.05 + this.mouth * 0.04 + Math.sin(t * 0.7) * 0.02;
  }
}

function angleDiff(a: number, b: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
const lerpAngle = (a: number, b: number, k: number) => a + angleDiff(a, b) * k;
