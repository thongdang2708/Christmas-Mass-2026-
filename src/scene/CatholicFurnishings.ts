import * as THREE from 'three';

/**
 * Catholic furnishings of the church: what makes it read as a Catholic parish, not a plain hall.
 *  - Crucifix with the corpus of Christ (and INRI) above a Gothic high altar (reredos)
 *  - Tabernacle with a white veil, and the red sanctuary lamp (đèn chầu) burning beside it
 *  - Six candles on the high altar, a crucifix and an IHS frontal on the altar
 *  - Side altars with statues of Đức Mẹ (Our Lady) and Thánh Giuse holding the Child (Holy Family feast)
 *  - Votive candles, the 14 Stations of the Cross (Đàng Thánh Giá), lancet stained glass with saints,
 *    a rose window, kneelers, holy-water fonts, a Gothic sanctuary arch, and the Vietnamese Christmas
 *    Gloria banner "Vinh danh Thiên Chúa trên trời, bình an dưới thế cho loài người Chúa thương".
 */

const SANCTUARY_Y = 0.6;
const BACK_Z = -17.8;

type Flame = { light?: THREE.PointLight; mesh: THREE.Mesh; seed: number; base: number };

export function addCatholicFurnishings(group: THREE.Group) {
  const M = (color: number, rough = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const gold = M(0xd4af37, 0.3, { metalness: 0.8 });
  const ivory = M(0xece3d0, 0.55);
  const marble = M(0xd8d0c2, 0.4);
  const darkWood = M(0x4a2c1a, 0.7);
  const candleWax = M(0xfff8e8, 0.4);
  const flames: Flame[] = [];

  const flame = (x: number, y: number, z: number, withLight = false, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    mesh.scale.y = 1.8;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    let light: THREE.PointLight | undefined;
    if (withLight) {
      light = new THREE.PointLight(0xffb45a, 1.2, 4, 2);
      light.position.set(x, y + 0.08, z);
      parent.add(light);
    }
    flames.push({ mesh, light, seed: Math.random() * 100, base: 1.2 });
  };
  const candlestick = (x: number, y: number, z: number, h = 0.55, light = false) => {
    add(new THREE.CylinderGeometry(0.03, 0.09, 0.12, 12), gold, x, y + 0.06, z);
    add(new THREE.CylinderGeometry(0.018, 0.018, h * 0.45, 8), gold, x, y + 0.12 + h * 0.22, z);
    add(new THREE.CylinderGeometry(0.035, 0.035, h * 0.5, 10), candleWax, x, y + 0.12 + h * 0.45 + h * 0.25, z);
    flame(x, y + 0.12 + h * 0.95 + 0.04, z, light);
  };

  // ── High altar (reredos) with tabernacle ─────────────────────────────────────────
  const reredosZ = BACK_Z + 0.55;
  add(new THREE.BoxGeometry(5.2, 1.1, 1.0), marble, 0, SANCTUARY_Y + 0.55, reredosZ);
  add(new THREE.BoxGeometry(5.24, 0.06, 1.04), gold, 0, SANCTUARY_Y + 1.1, reredosZ);
  // gradines (steps for the candles)
  add(new THREE.BoxGeometry(4.6, 0.22, 0.5), marble, 0, SANCTUARY_Y + 1.24, reredosZ - 0.2);
  add(new THREE.BoxGeometry(4.0, 0.22, 0.35), marble, 0, SANCTUARY_Y + 1.46, reredosZ - 0.3);
  // six candles on the high altar
  for (const x of [-2.0, -1.55, -1.1, 1.1, 1.55, 2.0]) candlestick(x, SANCTUARY_Y + 1.57, reredosZ - 0.3, 0.75, Math.abs(x) === 1.1);

  // Gothic retable: tall ivory panels with pointed niches and gold pinnacles
  const retable = new THREE.Group();
  retable.position.set(0, SANCTUARY_Y + 1.1, BACK_Z + 0.25);
  group.add(retable);
  const panel = (x: number, w: number, h: number) => {
    add(new THREE.BoxGeometry(w, h, 0.3), ivory, x, h / 2, 0, retable);
    const arch = add(new THREE.ConeGeometry(w / 2, w * 0.9, 4), ivory, x, h + w * 0.45, 0, retable);
    arch.rotation.y = Math.PI / 4;
    arch.scale.z = 0.3;
    add(new THREE.ConeGeometry(0.06, 0.5, 6), gold, x, h + w * 0.9 + 0.2, 0, retable);
    // niche (darker, recessed)
    const niche = add(new THREE.BoxGeometry(w * 0.6, h * 0.55, 0.05), M(0x2f3f6a, 0.9), x, h * 0.55, 0.16, retable);
    niche.castShadow = false;
    add(new THREE.BoxGeometry(w * 0.66, 0.04, 0.06), gold, x, h * 0.27, 0.17, retable);
  };
  panel(-1.9, 0.9, 2.6);
  panel(1.9, 0.9, 2.6);
  panel(-1.0, 0.8, 2.0);
  panel(1.0, 0.8, 2.0);
  // little angels in the outer niches (adoring the tabernacle)
  for (const x of [-1.9, 1.9]) {
    add(new THREE.ConeGeometry(0.16, 0.6, 12), M(0xf6f3ea, 0.6), x, 1.55, 0.25, retable);
    add(new THREE.SphereGeometry(0.08, 12, 10), M(0xf1d9bd, 0.5), x, 1.93, 0.25, retable);
    for (const s of [-1, 1]) {
      const wing = add(new THREE.BoxGeometry(0.03, 0.4, 0.18), M(0xffffff, 0.6), x + s * 0.13, 1.7, 0.2, retable);
      wing.rotation.z = s * 0.35;
    }
  }

  // Tabernacle (Nhà Tạm): gilded box, domed top, cross, white veil for the Christmas season
  const tab = new THREE.Group();
  tab.position.set(0, SANCTUARY_Y + 1.57, reredosZ - 0.25);
  group.add(tab);
  add(new THREE.BoxGeometry(0.62, 0.7, 0.5), gold, 0, 0.35, 0, tab);
  add(new THREE.SphereGeometry(0.31, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 0.7, 0, tab).scale.z = 0.8;
  add(new THREE.BoxGeometry(0.03, 0.22, 0.03), gold, 0, 1.12, 0, tab);
  add(new THREE.BoxGeometry(0.13, 0.03, 0.03), gold, 0, 1.16, 0, tab);
  const veil = add(new THREE.CylinderGeometry(0.33, 0.4, 0.62, 24, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    M(0xfbf9f2, 0.85, { side: THREE.DoubleSide }), 0, 0.33, 0.02, tab);
  veil.rotation.y = 0;
  // door with a gold IHS-cross relief
  add(new THREE.BoxGeometry(0.22, 0.32, 0.02), M(0xb8902a, 0.3, { metalness: 0.9 }), 0, 0.36, 0.42, tab);

  // Sanctuary lamp (đèn chầu): red glass that always burns near the Blessed Sacrament
  const lampGroup = new THREE.Group();
  lampGroup.position.set(1.35, SANCTUARY_Y, BACK_Z + 1.5);
  group.add(lampGroup);
  add(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 8), gold, 0, 0.85, 0, lampGroup);
  add(new THREE.CylinderGeometry(0.15, 0.18, 0.05, 16), gold, 0, 0.03, 0, lampGroup);
  const redGlass = add(new THREE.CylinderGeometry(0.09, 0.07, 0.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a10, emissiveIntensity: 2.2, transparent: true, opacity: 0.9 }), 0, 1.82, 0, lampGroup);
  redGlass.castShadow = false;
  const redLight = new THREE.PointLight(0xff2a1a, 2.4, 4.5, 2);
  redLight.position.set(0, 1.85, 0.1);
  lampGroup.add(redLight);

  // ── Crucifix with corpus above the high altar ─────────────────────────────────────
  const crucifix = new THREE.Group();
  crucifix.position.set(0, 4.1, BACK_Z + 0.4);
  group.add(crucifix);
  add(new THREE.BoxGeometry(0.26, 4.2, 0.16), darkWood, 0, 0.9, 0, crucifix);
  add(new THREE.BoxGeometry(2.3, 0.24, 0.16), darkWood, 0, 1.9, 0, crucifix);
  for (const [x, y] of [[0, 3.0], [-1.15, 1.9], [1.15, 1.9]]) add(new THREE.SphereGeometry(0.09, 10, 8), gold, x, y, 0.02, crucifix);
  add(new THREE.BoxGeometry(0.42, 0.18, 0.03), M(0xf3ead2, 0.6), 0, 2.45, 0.1, crucifix); // INRI title
  const corpus = makeCorpus(M(0xf0dcc0, 0.5), M(0xfbf8f0, 0.8));
  corpus.scale.setScalar(1.25);
  corpus.position.y = 1.1;
  crucifix.add(corpus);
  const crossLight = new THREE.SpotLight(0xfff2dc, 60, 14, 0.32, 0.6, 1.2);
  crossLight.position.set(0, 9, -11.5);
  crossLight.target = corpus;
  group.add(crossLight);

  // ── Altar: crucifix to the side, IHS frontal ──────────────────────────────────────
  const altarCross = new THREE.Group();
  altarCross.position.set(-1.0, SANCTUARY_Y + 1.06, -13.35);
  group.add(altarCross);
  add(new THREE.CylinderGeometry(0.03, 0.09, 0.08, 12), gold, 0, 0.04, 0, altarCross);
  add(new THREE.BoxGeometry(0.03, 0.55, 0.03), gold, 0, 0.32, 0, altarCross);
  add(new THREE.BoxGeometry(0.24, 0.03, 0.03), gold, 0, 0.47, 0, altarCross);
  const frontal = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshStandardMaterial({ map: ihsTexture(), roughness: 0.7 }));
  frontal.position.set(0, SANCTUARY_Y + 0.55, -13.1 + 0.575);
  group.add(frontal);

  // ── Gothic sanctuary arch + Christmas Gloria banner ───────────────────────────────
  const brick = M(0x8a3b2a, 0.9);
  // Pointed (Gothic) sanctuary arch: a wall with a lancet-shaped opening between nave and sanctuary
  const archShape = new THREE.Shape();
  archShape.moveTo(-8, 0); archShape.lineTo(-6, 0); archShape.lineTo(-6, 5.2);
  archShape.quadraticCurveTo(-6, 8.2, 0, 9.4);
  archShape.quadraticCurveTo(6, 8.2, 6, 5.2);
  archShape.lineTo(6, 0); archShape.lineTo(8, 0); archShape.lineTo(8, 12.8); archShape.lineTo(-8, 12.8); archShape.lineTo(-8, 0);
  const archWall = add(new THREE.ExtrudeGeometry(archShape, { depth: 0.5, bevelEnabled: false, curveSegments: 24 }), M(0xe6dccb, 0.9), 0, 0, -10.25);
  archWall.castShadow = false;
  const archTrim = new THREE.Shape();
  archTrim.moveTo(-6.35, 0); archTrim.lineTo(-6.35, 5.2); archTrim.quadraticCurveTo(-6.35, 8.5, 0, 9.8);
  archTrim.quadraticCurveTo(6.35, 8.5, 6.35, 5.2); archTrim.lineTo(6.35, 0); archTrim.lineTo(6, 0); archTrim.lineTo(6, 5.2);
  archTrim.quadraticCurveTo(6, 8.2, 0, 9.4); archTrim.quadraticCurveTo(-6, 8.2, -6, 5.2); archTrim.lineTo(-6, 0); archTrim.lineTo(-6.35, 0);
  add(new THREE.ExtrudeGeometry(archTrim, { depth: 0.56, bevelEnabled: false, curveSegments: 24 }), brick, 0, 0, -10.28).castShadow = false;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 0.82), new THREE.MeshStandardMaterial({
    map: bannerTexture(), emissive: 0xffffff, emissiveMap: bannerTexture(), emissiveIntensity: 0.25, side: THREE.DoubleSide,
  }));
  banner.position.set(0, 6.7, -9.85);
  group.add(banner);

  // ── Side altars: Đức Mẹ (left) and Thánh Giuse with the Child (right) ─────────────
  const mary = makeStatue({ robe: 0xf6f3ec, mantle: 0x3d6fc4, veil: 0x3d6fc4, skin: 0xf0d6bc, starsHalo: true });
  mary.position.set(-6.9, 0, -8.4);
  mary.rotation.y = 0.9;
  group.add(mary);
  const joseph = makeStatue({ robe: 0x6f7f4a, mantle: 0x8a5a33, skin: 0xe6c4a0, beard: 0x5a4030, child: true, lily: true });
  joseph.position.set(6.9, 0, -8.4);
  joseph.rotation.y = -0.9;
  group.add(joseph);
  for (const [x, rot] of [[-6.9, 0.9], [6.9, -0.9]] as const) {
    // side-altar table with flowers and two candles
    const side = new THREE.Group();
    side.position.set(x, 0, -8.4);
    side.rotation.y = rot;
    group.add(side);
    add(new THREE.BoxGeometry(1.4, 0.9, 0.5), marble, 0, 0.45, 0.75, side);
    add(new THREE.BoxGeometry(1.44, 0.04, 0.54), gold, 0, 0.92, 0.75, side);
    for (const fx of [-0.45, 0.45]) {
      add(new THREE.CylinderGeometry(0.07, 0.05, 0.18, 10), gold, fx, 1.03, 0.75, side);
      for (let k = 0; k < 6; k++) add(new THREE.SphereGeometry(0.05, 8, 6), M(k % 2 ? 0xffffff : 0xd9263a, 0.7), fx + (Math.random() - 0.5) * 0.12, 1.16 + Math.random() * 0.08, 0.75 + (Math.random() - 0.5) * 0.1, side);
    }
  }
  // votive candles (red glass) in front of Our Lady
  const votiveStand = new THREE.Group();
  votiveStand.position.set(-5.7, 0, -7.4);
  votiveStand.rotation.y = 0.9;
  group.add(votiveStand);
  add(new THREE.BoxGeometry(1.0, 0.75, 0.45), darkWood, 0, 0.375, 0, votiveStand);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) {
    const x = -0.4 + c * 0.16, z = -0.1 + r * 0.17, lit = (r * 6 + c) % 3 !== 2;
    const glass = add(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 10), new THREE.MeshStandardMaterial({
      color: 0x5a0a0a, emissive: lit ? 0xff3020 : 0x000000, emissiveIntensity: 1.4, transparent: true, opacity: 0.9,
    }), x, 0.8, z, votiveStand);
    glass.castShadow = false;
    if (lit) flame(x, 0.86, z, false, votiveStand);
  }
  const votiveLight = new THREE.PointLight(0xff6a30, 1.6, 3, 2);
  votiveLight.position.set(0, 1.0, 0.2);
  votiveStand.add(votiveLight);

  // ── Stained glass: lancet windows with saints, rose window ────────────────────────
  const palettes = [[0x1d3f9a, 0xb8262e], [0x7a1f8a, 0xd6a12f], [0x1f6f4a, 0x2f5bd6], [0xb8262e, 0x1d3f9a]];
  let i = 0;
  for (let z = -12; z <= 12; z += 4, i++) {
    for (const sx of [-1, 1]) {
      const tex = saintWindowTexture(palettes[(i + (sx > 0 ? 1 : 0)) % palettes.length]);
      const win = new THREE.Mesh(lancetGeometry(1.2, 3.2), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.0 }));
      win.position.set(sx * 7.77, 3.9, z + 2);
      win.rotation.y = -sx * Math.PI / 2;
      group.add(win);
    }
  }
  const rose = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: roseTexture(), emissiveIntensity: 0.9 }));
  rose.position.set(0, 9.9, BACK_Z + 0.03);
  group.add(rose);

  // ── Stations of the Cross (14), on both side walls ────────────────────────────────
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];
  for (let k = 0; k < 14; k++) {
    // Stations run from the front left, down the left wall, then back up the right wall
    const left = k < 7;
    const idx = left ? k : 13 - k;
    const z = -8 + idx * 3.1;
    const sx = left ? -1 : 1;
    const st = new THREE.Group();
    st.position.set(sx * 7.75, 2.3, z);
    st.rotation.y = -sx * Math.PI / 2;
    group.add(st);
    add(new THREE.BoxGeometry(0.62, 0.78, 0.06), darkWood, 0, 0, 0, st);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.64), new THREE.MeshStandardMaterial({ map: stationTexture(roman[k]), roughness: 0.8 }));
    plaque.position.z = 0.035;
    st.add(plaque);
    add(new THREE.BoxGeometry(0.04, 0.26, 0.04), darkWood, 0, 0.52, 0, st);
    add(new THREE.BoxGeometry(0.16, 0.04, 0.04), darkWood, 0, 0.56, 0, st);
  }

  // ── Kneelers, holy water fonts ─────────────────────────────────────────────────────
  const kneelers = new THREE.InstancedMesh(new THREE.BoxGeometry(3.9, 0.1, 0.2), M(0x6e1e22, 0.9), 26);
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (let z = -7.6; z <= 10.5; z += 1.45) for (const sx of [-1, 1]) { m4.makeTranslation(sx * 2.85, 0.13, z - 0.45); kneelers.setMatrixAt(n++, m4); }
  kneelers.count = n;
  kneelers.receiveShadow = true;
  group.add(kneelers);
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.06, 0.12, 0.9, 12), marble, sx * 1.7, 0.45, 15.6);
    add(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), marble, sx * 1.7, 1.05, 15.6);
    add(new THREE.CircleGeometry(0.18, 16), M(0x9fc3d8, 0.1, { metalness: 0.2 }), sx * 1.7, 1.04, 15.6).rotation.x = -Math.PI / 2;
  }

  return {
    update(t: number) {
      for (const f of flames) {
        const flick = 0.85 + 0.15 * Math.sin(t * 13 + f.seed) * Math.sin(t * 7.3 + f.seed * 2);
        f.mesh.scale.y = 1.6 + 0.4 * flick;
        if (f.light) f.light.intensity = f.base * flick;
      }
      redLight.intensity = 2.4 * (0.9 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 4.3));
    },
  };
}

// ── Figures ─────────────────────────────────────────────────────────────────────────

function makeCorpus(skin: THREE.Material, cloth: THREE.Material) {
  const g = new THREE.Group();
  g.position.set(0, 1.25, 0.13);
  const m = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0) => {
    const mesh = new THREE.Mesh(geo, mat); mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh;
  };
  m(new THREE.CylinderGeometry(0.15, 0.11, 0.62, 14), skin, 0, 0.2);                         // torso
  m(new THREE.CylinderGeometry(0.13, 0.15, 0.24, 14), cloth, 0, -0.17).scale.z = 0.8;         // loincloth
  const head = m(new THREE.SphereGeometry(0.1, 16, 12), skin, 0.05, 0.62, 0.03);              // head bowed to the right
  head.scale.set(0.9, 1.1, 0.95);
  m(new THREE.SphereGeometry(0.105, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: 0x3a2618 }), 0.05, 0.645, 0.01);
  const crown = m(new THREE.TorusGeometry(0.1, 0.018, 6, 18), new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 1 }), 0.05, 0.69, 0.02);
  crown.rotation.x = Math.PI / 2 - 0.2;
  for (const s of [-1, 1]) {
    const arm = m(new THREE.CylinderGeometry(0.04, 0.05, 0.95, 10), skin, s * 0.55, 0.55);
    arm.rotation.z = s * (Math.PI / 2 - 0.22);                                                // arms outstretched along the beam
    const leg = m(new THREE.CylinderGeometry(0.055, 0.045, 0.85, 10), skin, s * 0.05, -0.68);
    leg.rotation.z = s * 0.04;
  }
  return g;
}

interface StatueStyle { robe: number; mantle: number; veil?: number; skin: number; beard?: number; starsHalo?: boolean; child?: boolean; lily?: boolean }

function makeStatue(s: StatueStyle) {
  const g = new THREE.Group();
  const M = (c: number, r = 0.55) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const m = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0) => {
    const mesh = new THREE.Mesh(geo, mat); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh;
  };
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0bf4a, emissive: 0x6b5010, roughness: 0.3, metalness: 0.8 });
  m(new THREE.CylinderGeometry(0.42, 0.48, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0xd8d0c2, roughness: 0.4 }), 0, 0.5); // pedestal
  m(new THREE.CylinderGeometry(0.18, 0.3, 1.25, 18), M(s.robe), 0, 1.62);                          // robe
  const mantle = m(new THREE.CylinderGeometry(0.22, 0.36, 1.15, 18, 1, true, Math.PI * 0.14, Math.PI * 1.72), M(s.mantle), 0, 1.6);
  mantle.material.side = THREE.DoubleSide;
  m(new THREE.CylinderGeometry(0.15, 0.2, 0.18, 14), M(s.veil ?? s.robe), 0, 2.28);                // shoulders
  m(new THREE.SphereGeometry(0.11, 18, 14), M(s.skin, 0.5), 0, 2.48);                             // head
  if (s.veil) m(new THREE.SphereGeometry(0.125, 18, 10, Math.PI - 0.55, Math.PI + 1.1, 0, Math.PI * 0.7), M(s.veil), 0, 2.5, -0.015);
  for (const x of [-0.037, 0.037]) m(new THREE.SphereGeometry(0.012, 8, 6), M(0x2a1a10, 0.4), x, 2.5, 0.098);
  if (s.beard) {
    m(new THREE.SphereGeometry(0.115, 16, 8, Math.PI - 0.6, Math.PI + 1.2, 0, Math.PI * 0.55), M(s.beard), 0, 2.5, -0.01);
    m(new THREE.SphereGeometry(0.07, 12, 8), M(s.beard), 0, 2.4, 0.06).scale.set(1, 1.1, 0.7);
  }
  // halo
  const halo = m(new THREE.TorusGeometry(0.17, 0.012, 6, 32), gold, 0, 2.55, -0.08);
  halo.rotation.x = 0.1;
  if (s.starsHalo) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      m(new THREE.OctahedronGeometry(0.022), gold, Math.cos(a) * 0.2, 2.55 + Math.sin(a) * 0.2, -0.08);
    }
  }
  // hands joined in prayer (Mary) or holding the Child (Joseph)
  if (s.child) {
    m(new THREE.CylinderGeometry(0.07, 0.09, 0.28, 12), M(0xf6f3ec), 0.08, 2.0, 0.17).rotation.z = 0.5;
    m(new THREE.SphereGeometry(0.06, 12, 10), M(0xf2d6b8, 0.5), 0.17, 2.14, 0.17);
    m(new THREE.TorusGeometry(0.075, 0.006, 4, 20), gold, 0.17, 2.18, 0.13);
  } else {
    m(new THREE.SphereGeometry(0.045, 10, 8), M(s.skin, 0.5), 0, 2.05, 0.2).scale.set(0.7, 1.3, 0.6);
  }
  if (s.lily) {
    m(new THREE.CylinderGeometry(0.008, 0.008, 0.6, 6), M(0x3f7a3a), -0.14, 2.05, 0.2).rotation.z = -0.15;
    for (let k = 0; k < 3; k++) m(new THREE.ConeGeometry(0.035, 0.08, 6), M(0xffffff, 0.6), -0.1 + k * 0.02, 2.34 + k * 0.05, 0.2).rotation.z = Math.PI;
  }
  const spot = new THREE.SpotLight(0xfff0d8, 18, 6, 0.5, 0.6, 1.5);
  spot.position.set(0, 4.2, 1.6);
  spot.target.position.set(0, 2.0, 0);
  g.add(spot, spot.target);
  return g;
}

// ── Textures (canvas) ──────────────────────────────────────────────────────────────

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function bannerTexture() {
  return canvasTexture(2048, 192, c => {
    c.fillStyle = '#9e1420'; c.fillRect(0, 0, 2048, 192);
    c.strokeStyle = '#e8c25a'; c.lineWidth = 10; c.strokeRect(14, 14, 2020, 164);
    c.fillStyle = '#f5d77a';
    c.font = '600 64px "Noto Serif", Georgia, serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('VINH DANH THIÊN CHÚA TRÊN TRỜI · BÌNH AN DƯỚI THẾ CHO LOÀI NGƯỜI CHÚA THƯƠNG', 1024, 100, 1940);
  });
}

function ihsTexture() {
  return canvasTexture(512, 192, c => {
    c.fillStyle = '#fbf9f2'; c.fillRect(0, 0, 512, 192);
    c.strokeStyle = '#c9a23a'; c.lineWidth = 8; c.strokeRect(10, 10, 492, 172);
    c.fillStyle = '#c9a23a';
    c.font = 'bold 96px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('IHS', 256, 110);
    c.fillRect(250, 22, 12, 46); c.fillRect(234, 36, 44, 10); // cross over the H
  });
}

function stationTexture(numeral: string) {
  return canvasTexture(160, 208, c => {
    const g = c.createLinearGradient(0, 0, 0, 208);
    g.addColorStop(0, '#e9dfc8'); g.addColorStop(1, '#c9b48e');
    c.fillStyle = g; c.fillRect(0, 0, 160, 208);
    // Christ carrying the cross (simple relief silhouette)
    c.fillStyle = '#7a6448';
    c.save(); c.translate(80, 100); c.rotate(-0.5); c.fillRect(-6, -70, 12, 130); c.fillRect(-34, -40, 68, 10); c.restore();
    c.beginPath(); c.arc(70, 78, 13, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(56, 92); c.lineTo(88, 92); c.lineTo(98, 170); c.lineTo(46, 170); c.fill();
    c.fillStyle = '#5a3a1a'; c.font = 'bold 28px Georgia, serif'; c.textAlign = 'center';
    c.fillText(numeral, 80, 198);
  });
}

function saintWindowTexture([bg, robe]: number[]) {
  const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
  return canvasTexture(128, 340, c => {
    // leaded panes
    for (let y = 0; y < 340; y += 20) for (let x = 0; x < 128; x += 16) {
      const k = Math.random();
      c.fillStyle = k < 0.7 ? hex(bg) : k < 0.85 ? '#d6a12f' : '#2a8a5a';
      c.globalAlpha = 0.55 + Math.random() * 0.45;
      c.fillRect(x, y, 16, 20);
    }
    c.globalAlpha = 1;
    // saint: halo, head, robe
    c.fillStyle = '#f2d36a'; c.beginPath(); c.arc(64, 110, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f0d2b0'; c.beginPath(); c.arc(64, 112, 17, 0, Math.PI * 2); c.fill();
    c.fillStyle = hex(robe); c.beginPath(); c.moveTo(64, 130); c.lineTo(100, 300); c.lineTo(28, 300); c.fill();
    c.fillStyle = '#f5efe0'; c.fillRect(60, 140, 8, 120);
    // lead lines
    c.strokeStyle = '#111'; c.lineWidth = 2;
    for (let y = 0; y <= 340; y += 20) { c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke(); }
    for (let x = 0; x <= 128; x += 16) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 340); c.stroke(); }
  });
}

function roseTexture() {
  return canvasTexture(256, 256, c => {
    c.translate(128, 128);
    const colors = ['#1d3f9a', '#b8262e', '#d6a12f', '#7a1f8a', '#1f6f4a'];
    for (let ring = 5; ring >= 1; ring--) {
      for (let k = 0; k < 12; k++) {
        c.fillStyle = colors[(k + ring) % colors.length];
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, ring * 25, (k / 12) * Math.PI * 2, ((k + 1) / 12) * Math.PI * 2); c.fill();
      }
    }
    c.strokeStyle = '#111'; c.lineWidth = 3;
    for (let k = 0; k < 12; k++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(k * Math.PI / 6) * 128, Math.sin(k * Math.PI / 6) * 128); c.stroke(); }
    for (let r = 25; r <= 125; r += 25) { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    c.fillStyle = '#f2d36a'; c.beginPath(); c.arc(0, 0, 18, 0, Math.PI * 2); c.fill();
  });
}

/** A Gothic lancet: rectangle with a pointed top, UVs spanning the whole shape. */
function lancetGeometry(w: number, h: number) {
  const s = new THREE.Shape();
  const hw = w / 2, straight = h - w * 0.8;
  s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, straight);
  s.quadraticCurveTo(hw, straight + w * 0.55, 0, h);
  s.quadraticCurveTo(-hw, straight + w * 0.55, -hw, straight);
  s.lineTo(-hw, 0);
  const geo = new THREE.ShapeGeometry(s, 12);
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + hw) / w, pos.getY(i) / h);
  geo.translate(0, -h / 2, 0);
  return geo;
}
