import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraPreset } from '../types';

interface Shot { pos: THREE.Vector3; look: THREE.Vector3; follow?: boolean }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const SHOTS: Record<CameraPreset, Shot> = {
  nave: { pos: v(0, 2.6, 7), look: v(0, 1.6, -12) },
  pew: { pos: v(1.3, 1.35, -1.5), look: v(0, 1.6, -13) },
  sanctuary: { pos: v(3.4, 2.3, -6.5), look: v(0, 1.4, -13) },
  altar: { pos: v(0.6, 2.0, -8.6), look: v(0, 1.75, -14.2) },
  ambo: { pos: v(-1.9, 2.3, -9.0), look: v(-4, 1.75, -12.3) },
  procession: { pos: v(3.2, 2.0, 3), look: v(0, 1.5, 0), follow: true },
};

/** Inside of the church (walls at x = ±8, ends at z = ±18, vault above 9 m), with a margin. */
const BOUNDS = new THREE.Box3(v(-7.3, 0.45, -17.4), v(7.3, 9.5, 17.3));
/** The orbit centre may lie a little beyond the walls, so at a wall the camera can still look around smoothly. */
const TARGET_BOUNDS = BOUNDS.clone().expandByScalar(4);

/** Movement directions in camera space: x = right, y = up, z = forward. */
export type Move = { x: number; y: number; z: number };

const KEYS: Record<string, [keyof Move, number]> = {
  KeyW: ['z', 1], KeyS: ['z', -1], Equal: ['z', 1], Minus: ['z', -1], NumpadAdd: ['z', 1], NumpadSubtract: ['z', -1],
  ArrowUp: ['z', 1], ArrowDown: ['z', -1],
  KeyA: ['x', -1], KeyD: ['x', 1],
  KeyE: ['y', 1], KeyQ: ['y', -1], PageUp: ['y', 1], PageDown: ['y', -1],
};

/**
 * Camera: automatic shots per cue, or free navigation.
 *
 * Free navigation (any of these switches the automatic camera off; "🎥 Tự động" turns it back on):
 *  - drag: look around (orbit) · right-drag or Shift+drag: move sideways / up-down (pan)
 *  - mouse wheel, trackpad two-finger up/down or pinch: smooth zoom towards the pointer. Zoom moves the camera
 *    through the church (it never gets stuck at the orbit centre).
 *  - trackpad two-finger left/right: move sideways
 *  - keys W/S (or ↑/↓, +/−) forward/back, A/D left/right, E/Q up/down: smooth while held
 *  - on-screen pad: the same moves, for touch screens
 * The camera always stays inside the church.
 */
export class CameraDirector {
  readonly controls: OrbitControls;
  auto = true;
  onAutoChange?: (auto: boolean) => void;
  private shot: Shot = SHOTS.nave;
  private follow: THREE.Object3D | null = null;

  /** Pending zoom distance (metres, + = forward), eased out over a few frames. */
  private zoomLeft = 0;
  private zoomDir = new THREE.Vector3();
  /** Pending sideways move from the trackpad (metres). */
  private slideLeft = 0;
  /** Held movement (keys / on-screen pad), and the smoothed velocity that follows it. */
  private held = new Map<string, Move>();
  private velocity = new THREE.Vector3();
  private ray = new THREE.Raycaster();

  constructor(private camera: THREE.PerspectiveCamera, private dom: HTMLElement) {
    const c = (this.controls = new OrbitControls(camera, dom));
    c.enableDamping = true;
    c.dampingFactor = 0.09;
    c.rotateSpeed = 0.55;
    c.panSpeed = 0.9;
    c.screenSpacePanning = true; // drag up/down moves the view vertically
    c.enableZoom = false; // replaced by the smooth zoom below
    c.minPolarAngle = 0.08;
    c.maxPolarAngle = Math.PI - 0.08;
    // Shift+drag pans too (easier than right-drag on a trackpad).
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    c.addEventListener('start', () => this.manual());
    camera.position.copy(SHOTS.nave.pos);
    c.target.copy(SHOTS.nave.look);

    dom.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    // Two-finger pinch on a touch screen: the same smooth zoom (OrbitControls still pans with two fingers).
    let pinch = 0;
    const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    dom.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = spread(e.touches); }, { passive: true });
    dom.addEventListener('touchmove', e => {
      if (e.touches.length !== 2 || !pinch) return;
      const s = spread(e.touches);
      this.zoomBy((s - pinch) * 0.03);
      pinch = s;
    }, { passive: true });
    dom.addEventListener('touchend', () => { pinch = 0; }, { passive: true });
    addEventListener('keydown', e => this.onKey(e, true));
    addEventListener('keyup', e => this.onKey(e, false));
    addEventListener('blur', () => this.held.clear());
  }

  setAuto(on: boolean) {
    this.auto = on;
    if (on) { this.zoomLeft = this.slideLeft = 0; this.held.clear(); this.velocity.set(0, 0, 0); }
    this.onAutoChange?.(on);
  }

  /** Switch to free navigation (keeps the current view). */
  manual() { if (this.auto) this.setAuto(false); }

  cut(preset: CameraPreset, subject?: THREE.Object3D) {
    this.shot = SHOTS[preset];
    this.follow = this.shot.follow && subject ? subject : null;
  }

  /** Start or stop a held move (on-screen pad). `id` lets several buttons be held at once. */
  hold(id: string, move: Move | null) {
    if (move) { this.manual(); this.held.set(id, move); } else this.held.delete(id);
  }

  /** One zoom step (on-screen +/− click), in metres. */
  zoomBy(metres: number) {
    this.manual();
    this.camera.getWorldDirection(this.zoomDir);
    this.zoomLeft += metres;
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    this.manual();
    // Normalise: lines/pages → pixels. Pinch on a trackpad arrives as ctrl+wheel with small deltas.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dy = e.deltaY * unit, dx = e.deltaX * unit;
    if (Math.abs(dx) > Math.abs(dy)) {
      this.slideLeft += dx * 0.012; // two-finger swipe left/right
      return;
    }
    const metres = -dy * (e.ctrlKey ? 0.04 : 0.012);
    // Zoom towards the point under the pointer.
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    // Blend the pointer direction into the current one so consecutive wheel events stay smooth.
    if (Math.sign(metres) !== Math.sign(this.zoomLeft) || Math.abs(this.zoomLeft) < 0.01) this.zoomDir.copy(this.ray.ray.direction);
    else this.zoomDir.lerp(this.ray.ray.direction, 0.3).normalize();
    this.zoomLeft = THREE.MathUtils.clamp(this.zoomLeft + metres, -12, 12);
  }

  private onKey(e: KeyboardEvent, down: boolean) {
    const k = KEYS[e.code];
    if (!k) return;
    const el = e.target as HTMLElement;
    if (down && (e.metaKey || e.ctrlKey || el?.matches?.('input, select, textarea'))) return;
    if (down) {
      e.preventDefault();
      this.manual();
      this.held.set(e.code, { x: 0, y: 0, z: 0, [k[0]]: k[1] } as Move);
    } else this.held.delete(e.code);
  }

  /** Move camera and orbit centre together (so the view direction is kept). */
  private translate(d: THREE.Vector3) {
    this.camera.position.add(d);
    this.controls.target.add(d);
  }

  /** `dt` is real time in seconds (not the Mass speed). */
  update(dt: number) {
    const cam = this.camera, target = this.controls.target;
    if (this.auto) {
      const k = 1 - Math.exp(-dt * 1.4);
      const look = this.shot.look.clone();
      const pos = this.shot.pos.clone();
      if (this.follow) {
        const p = this.follow.getWorldPosition(new THREE.Vector3());
        look.set(p.x, p.y + 1.5, p.z);
        // Walk in front of the priest, looking back at him (stays inside the nave).
        pos.set(p.x + 2.4, p.y + 2.1, Math.min(p.z - 4.8, 14));
      }
      cam.position.lerp(pos, k);
      target.lerp(look, k);
    } else {
      const forward = cam.getWorldDirection(new THREE.Vector3());
      const right = new THREE.Vector3().crossVectors(forward, cam.up).normalize();
      const flatForward = new THREE.Vector3(forward.x, 0, forward.z).normalize();

      // Smooth zoom: ease out the pending distance (~90 % within 0.25 s).
      if (Math.abs(this.zoomLeft) > 1e-4) {
        const step = this.zoomLeft * (1 - Math.exp(-dt * 9));
        this.zoomLeft -= step;
        const d = this.zoomDir.clone().multiplyScalar(step);
        cam.position.add(d);
        // Never reach (or pass) the orbit centre: push it ahead, so zooming keeps moving through the church.
        const toTarget = target.clone().sub(cam.position);
        if (toTarget.dot(forward) < 1.5) target.copy(cam.position).addScaledVector(forward, 1.5);
        if (step < 0 && toTarget.length() < 4) target.add(d); // zooming out keeps a comfortable orbit distance
      }
      if (Math.abs(this.slideLeft) > 1e-4) {
        const step = this.slideLeft * (1 - Math.exp(-dt * 9));
        this.slideLeft -= step;
        this.translate(right.clone().multiplyScalar(step));
      }

      // Held keys / pad: accelerate smoothly to 3 m/s, decelerate smoothly when released.
      const want = new THREE.Vector3();
      for (const m of this.held.values()) {
        want.addScaledVector(right, m.x).addScaledVector(cam.up, m.y).addScaledVector(flatForward, m.z);
      }
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(3);
      this.velocity.lerp(want, 1 - Math.exp(-dt * 8));
      if (this.velocity.lengthSq() > 1e-6) this.translate(this.velocity.clone().multiplyScalar(dt));
    }

    this.controls.update();
    this.keepInside();
  }

  /** Keep the camera inside the church; the orbit centre moves with it so the view does not jerk. */
  private keepInside() {
    const cam = this.camera.position;
    const clamped = cam.clone().clamp(BOUNDS.min, BOUNDS.max);
    if (!clamped.equals(cam)) {
      const d = clamped.sub(cam);
      this.translate(d);
      if (this.zoomLeft > 0 && d.dot(this.zoomDir) < 0) this.zoomLeft = 0; // stop pushing into a wall
    }
    this.controls.target.clamp(TARGET_BOUNDS.min, TARGET_BOUNDS.max);
  }
}
