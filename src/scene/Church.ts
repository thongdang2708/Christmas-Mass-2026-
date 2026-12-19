import * as THREE from 'three';
import type { LectorStation, Posture, PriestStation } from '../types';
import { addCatholicFurnishings } from './CatholicFurnishings';

/**
 * Gray-box Vietnamese parish church (red-brick neo-Gothic feel), decorated for Christmas.
 * Axes: the congregation faces −z, the sanctuary is at z ≈ −10…−18, the main door at z = +16.
 */

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SANCTUARY_Y = 0.6;

// Waypoint graph for walking (priest and lector)
const NODES: Record<string, THREE.Vector3> = {
  entrance: v(0, 0, 14.5),
  front: v(0, 0, -9.3),
  step: v(0, SANCTUARY_Y, -10.8),
  sideR: v(2.1, SANCTUARY_Y, -12.0),
  backR: v(2.1, SANCTUARY_Y, -14.3),
  altar: v(0, SANCTUARY_Y, -14.3),
  chair: v(4.6, SANCTUARY_Y, -15.2),
  ambo: v(-4.0, SANCTUARY_Y, -12.35),
  amboStep: v(-3.2, SANCTUARY_Y, -10.9),
  seat: v(-2.6, 0, -8.4),
  seatAisle: v(-1.0, 0, -9.3),
};
const EDGES: [string, string][] = [
  ['entrance', 'front'], ['front', 'step'], ['step', 'sideR'], ['sideR', 'backR'], ['backR', 'altar'],
  ['backR', 'chair'], ['sideR', 'chair'], ['step', 'amboStep'], ['amboStep', 'ambo'],
  ['seat', 'seatAisle'], ['seatAisle', 'front'], ['seatAisle', 'amboStep'],
];

export const STATION_FACING: Record<string, number> = {
  altar: 0, chair: -Math.PI / 2 + 0.3, ambo: 0.35, entrance: Math.PI, seat: Math.PI,
};

export function route(from: string, to: string): THREE.Vector3[] {
  const prev = new Map<string, string>([[from, from]]);
  const queue = [from];
  while (queue.length) {
    const n = queue.shift()!;
    if (n === to) break;
    for (const [a, b] of EDGES) {
      const m = a === n ? b : b === n ? a : null;
      if (m && !prev.has(m)) { prev.set(m, n); queue.push(m); }
    }
  }
  const path: THREE.Vector3[] = [];
  for (let n = to; n !== from; n = prev.get(n)!) path.unshift(NODES[n].clone());
  return path;
}

export const stationPos = (s: PriestStation | LectorStation) => NODES[s].clone();

export class Church {
  readonly group = new THREE.Group();
  private crowd: THREE.InstancedMesh;
  private crowdHeads: THREE.InstancedMesh;
  private crowdBase: THREE.Matrix4[] = [];
  private postureY = 0;
  private postureTarget = 0;
  private flames: { light: THREE.PointLight; mesh: THREE.Mesh; seed: number }[] = [];
  private star!: THREE.Mesh;
  private furnishings: ReturnType<typeof addCatholicFurnishings>;
  posture: Posture = 'stand';

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    scene.background = new THREE.Color(0x0c0a10);
    scene.fog = new THREE.Fog(0x0c0a10, 24, 60);

    const M = (color: number, rough = 0.9, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };

    const W = 16, L = 36, H = 9;
    const brick = M(0x8a3b2a), plaster = M(0xe9dfcf), floor = M(0x6f5f55, 0.6), wood = M(0x5b3a24, 0.7);
    const marble = M(0xcfc6b8, 0.45), gold = M(0xc9a24a, 0.3, { metalness: 0.7 });

    // Floor, walls, vault
    add(new THREE.PlaneGeometry(W, L), floor).rotation.x = -Math.PI / 2;
    for (const sx of [-1, 1]) {
      const wall = add(new THREE.BoxGeometry(0.4, H, L), plaster, sx * (W / 2), H / 2, 0);
      wall.receiveShadow = true;
      // brick wainscot
      add(new THREE.BoxGeometry(0.42, 1.4, L), brick, sx * (W / 2 - 0.01), 0.7, 0);
    }
    add(new THREE.BoxGeometry(W, H, 0.4), plaster, 0, H / 2, -L / 2);
    add(new THREE.BoxGeometry(W, H, 0.4), plaster, 0, H / 2, L / 2);
    const vault = add(new THREE.CylinderGeometry(W / 2, W / 2, L, 32, 1, true, -Math.PI / 2, Math.PI), M(0xd9cbb5, 0.95, { side: THREE.BackSide }), 0, H, 0, false);
    vault.rotation.x = Math.PI / 2;
    vault.scale.z = 0.45;
    for (const z of [-L / 2 + 0.2, L / 2 - 0.2]) {
      const gable = add(new THREE.CircleGeometry(W / 2, 32, 0, Math.PI), plaster, 0, H, z, false);
      gable.scale.y = 0.45;
      gable.material = (plaster as THREE.MeshStandardMaterial).clone();
      (gable.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }

    // Columns and arches along the aisles
    for (let z = -12; z <= 12; z += 4) {
      for (const sx of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.32, 0.38, H, 16), plaster, sx * 5, H / 2, z);
        add(new THREE.BoxGeometry(0.9, 0.3, 0.9), brick, sx * 5, 0.15, z);
      }
    }
    // Ribs
    for (let z = -16; z <= 16; z += 4) {
      const rib = add(new THREE.TorusGeometry(W / 2 - 0.05, 0.12, 6, 40, Math.PI), brick, 0, H, z, false);
      rib.scale.y = 0.45;
    }

    // Sanctuary platform + steps
    add(new THREE.BoxGeometry(W, SANCTUARY_Y, 8), marble, 0, SANCTUARY_Y / 2, -14);
    add(new THREE.BoxGeometry(8, SANCTUARY_Y / 2, 0.6), marble, 0, SANCTUARY_Y / 4, -9.7);

    // Altar with white Christmas frontal and a gold band
    add(new THREE.BoxGeometry(2.6, 1.0, 1.1), marble, 0, SANCTUARY_Y + 0.5, -13.1);
    add(new THREE.BoxGeometry(2.64, 0.85, 1.14), M(0xfbfaf6, 0.8), 0, SANCTUARY_Y + 0.55, -13.1);
    add(new THREE.BoxGeometry(2.66, 0.08, 1.16), gold, 0, SANCTUARY_Y + 0.9, -13.1);
    // Chalice + book on the altar
    add(new THREE.CylinderGeometry(0.06, 0.04, 0.22, 16), gold, 0.25, SANCTUARY_Y + 1.11, -13.3);
    add(new THREE.BoxGeometry(0.35, 0.06, 0.26), M(0x7a1d1d, 0.6), -0.4, SANCTUARY_Y + 1.03, -13.3);

    // Ambo
    add(new THREE.BoxGeometry(0.9, 1.15, 0.6), wood, -4.0, SANCTUARY_Y + 0.575, -11.75);
    const lectern = add(new THREE.BoxGeometry(0.95, 0.05, 0.55), wood, -4.0, SANCTUARY_Y + 1.2, -11.8);
    lectern.rotation.x = 0.3;
    add(new THREE.BoxGeometry(0.5, 0.04, 0.36), M(0xf3ead8, 0.6), -4.0, SANCTUARY_Y + 1.24, -11.8).rotation.x = 0.3;

    // Presider's chair
    add(new THREE.BoxGeometry(0.8, 0.5, 0.7), M(0x8b1a1a, 0.6), 5.1, SANCTUARY_Y + 0.25, -15.3).rotation.y = -0.3;
    add(new THREE.BoxGeometry(0.8, 1.6, 0.12), wood, 5.25, SANCTUARY_Y + 0.8, -15.65).rotation.y = -0.3;

    // Altar candles
    for (const x of [-1.1, 1.1]) {
      add(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 10), M(0xfff8e8, 0.4), x, SANCTUARY_Y + 1.18, -13.4);
      this.addFlame(x, SANCTUARY_Y + 1.48, -13.4);
    }

    // Christmas: nativity grotto (hang đá) on the left of the sanctuary, a star and a tree on the right
    const rock = M(0x6b665e, 1.0);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI;
      const r = 1.9 + Math.random() * 0.3;
      const m = add(new THREE.DodecahedronGeometry(0.5 + Math.random() * 0.35, 0), rock, -5.3 + Math.cos(a) * r, Math.sin(a) * r * 1.1 + 0.2, -15.5 + Math.random() * 0.6);
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    }
    add(new THREE.BoxGeometry(0.7, 0.25, 0.4), M(0xb08a4a), -5.3, 0.25, -15.0); // manger
    add(new THREE.SphereGeometry(0.13, 12, 10), M(0xf2d1b0, 0.5), -5.3, 0.45, -15.0); // Infant
    for (const [x, c] of [[-6.1, 0x2f5fa8], [-4.5, 0x7a5a3a]] as const) {
      add(new THREE.CylinderGeometry(0.14, 0.3, 1.0, 12), M(c), x, 0.5, -15.2);
      add(new THREE.SphereGeometry(0.13, 12, 10), M(0xe5c3a0, 0.5), x, 1.12, -15.2);
    }
    this.star = add(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd35a, emissiveIntensity: 2.2 }), -5.3, 3.4, -15.3, false);
    const starLight = new THREE.PointLight(0xffd88a, 6, 8, 1.6);
    starLight.position.set(-5.3, 3.0, -14.6);
    this.group.add(starLight);

    const tree = M(0x1d5a32, 0.9);
    for (let i = 0; i < 4; i++) add(new THREE.ConeGeometry(1.1 - i * 0.22, 1.2, 16), tree, 5.5, 1.0 + i * 0.75, -11.6);
    const bulbColors = [0xff4040, 0xffd040, 0x40a0ff, 0xffffff];
    for (let i = 0; i < 36; i++) {
      const h = Math.random(), a = Math.random() * Math.PI * 2, r = (1 - h) * 1.0 + 0.1;
      add(new THREE.SphereGeometry(0.05, 6, 6), new THREE.MeshBasicMaterial({ color: bulbColors[i % 4] }), 5.5 + Math.cos(a) * r, 0.6 + h * 3.2, -11.6 + Math.sin(a) * r, false);
    }

    // Catholic furnishings: crucifix with corpus, high altar + tabernacle, sanctuary lamp, statues, Stations…
    this.furnishings = addCatholicFurnishings(this.group);

    // Pews
    const pewGeo = new THREE.BoxGeometry(4.0, 0.9, 0.5);
    const pews = new THREE.InstancedMesh(pewGeo, wood, 26);
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (let z = -7.6; z <= 10.5; z += 1.45) {
      for (const sx of [-1, 1]) { m4.makeTranslation(sx * 2.85, 0.45, z + 0.35); pews.setMatrixAt(n++, m4); }
    }
    pews.count = n;
    pews.castShadow = pews.receiveShadow = true;
    this.group.add(pews);

    // Congregation (instanced, posture driven by the Mass)
    const people: THREE.Matrix4[] = [];
    for (let z = -7.6; z <= 10.5; z += 1.45) {
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          if (Math.random() < 0.2 || (sx < 0 && z < -7)) continue; // gaps; the front-left place is the lector's seat
          const x = sx * (1.4 + k * 0.95 + Math.random() * 0.2);
          people.push(new THREE.Matrix4().makeTranslation(x, 0, z));
        }
      }
    }
    const clothes = [0x2b3a55, 0x6b2b2b, 0xe8e1d4, 0x3e5a3a, 0x8a6d3b, 0x222222, 0xc9a7a0];
    this.crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 10), M(0xffffff, 0.85), people.length);
    this.crowdHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 12, 10), M(0xffffff, 0.6), people.length);
    const col = new THREE.Color();
    people.forEach((p, i) => {
      this.crowdBase.push(p);
      this.crowd.setColorAt(i, col.setHex(clothes[i % clothes.length]));
      this.crowdHeads.setColorAt(i, col.setHex(i % 5 === 0 ? 0xd9d9d9 : 0x1a1410).lerp(new THREE.Color(0xd8b08c), 0.0));
    });
    this.crowd.castShadow = true;
    this.group.add(this.crowd, this.crowdHeads);
    this.applyPosture();

    // Lighting: warm, dim nave; brighter sanctuary
    this.group.add(new THREE.HemisphereLight(0xffe2c0, 0x2a1d18, 0.4));
    const key = new THREE.SpotLight(0xfff0d8, 110, 40, 0.5, 0.7, 1.4);
    key.position.set(0, 8.5, -6);
    key.target.position.set(0, 0.8, -13);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    this.group.add(key, key.target);
    for (let z = -6; z <= 12; z += 6) {
      const lamp = new THREE.PointLight(0xffc98a, 9, 14, 1.5);
      lamp.position.set(0, 6.8, z);
      this.group.add(lamp);
      add(new THREE.SphereGeometry(0.25, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }), 0, 6.8, z, false);
    }
  }

  private addFlame(x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    mesh.scale.y = 1.8;
    mesh.position.set(x, y, z);
    const light = new THREE.PointLight(0xffb45a, 1.8, 4, 2);
    light.position.set(x, y + 0.08, z);
    this.group.add(mesh, light);
    this.flames.push({ light, mesh, seed: Math.random() * 100 });
  }

  setPosture(p: Posture) { this.posture = p; this.postureTarget = p === 'stand' ? 0 : p === 'sit' ? -0.42 : -0.62; }

  private applyPosture() {
    const m = new THREE.Matrix4(), h = new THREE.Matrix4();
    this.crowdBase.forEach((base, i) => {
      m.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, 0.58 + this.postureY, 0));
      h.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, 1.18 + this.postureY, 0));
      this.crowd.setMatrixAt(i, m);
      this.crowdHeads.setMatrixAt(i, h);
    });
    this.crowd.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, t: number) {
    if (Math.abs(this.postureTarget - this.postureY) > 0.002) {
      this.postureY += (this.postureTarget - this.postureY) * Math.min(1, dt * 2.5);
      this.applyPosture();
    }
    for (const f of this.flames) {
      const flick = 0.85 + 0.15 * Math.sin(t * 13 + f.seed) * Math.sin(t * 7.3 + f.seed * 2);
      f.light.intensity = 1.8 * flick;
      f.mesh.scale.y = 1.6 + 0.4 * flick;
    }
    this.star.rotation.y = t * 0.5;
    this.furnishings.update(t);
  }
}
