import * as THREE from 'three';
import { PEG } from './config.js';
import { frontPoint, frontNormal } from './terrain.js';

function stripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const ctx = cv.getContext('2d');
  const gores = 16;
  const gw = cv.width / gores;
  for (let i = 0; i < gores; i++) {
    ctx.fillStyle = i % 2 ? '#f2e6cf' : '#c8544a';
    ctx.fillRect(i * gw, 0, gw + 1, cv.height);
  }
  // seams
  ctx.strokeStyle = 'rgba(90,40,30,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= gores; i++) { ctx.beginPath(); ctx.moveTo(i * gw, 0); ctx.lineTo(i * gw, cv.height); ctx.stroke(); }
  // horizontal load tapes
  for (const y of [0.18, 0.42, 0.66]) {
    ctx.beginPath(); ctx.moveTo(0, cv.height * (1 - y)); ctx.lineTo(cv.width, cv.height * (1 - y)); ctx.stroke();
  }
  // skirt band near the throat
  ctx.fillStyle = '#a8433b';
  ctx.fillRect(0, cv.height * 0.9, cv.width, cv.height * 0.1);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function envelope() {
  const prof = [
    [0.075, 0.0], [0.11, 0.08], [0.22, 0.24], [0.37, 0.44], [0.47, 0.64], [0.515, 0.84],
    [0.5, 1.0], [0.43, 1.14], [0.3, 1.25], [0.14, 1.31], [0.0, 1.33],
  ];
  const curve = new THREE.CatmullRomCurve3(prof.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const pts = curve.getPoints(48).map((v) => new THREE.Vector2(Math.max(v.x, 0), v.y));
  return new THREE.LatheGeometry(pts, 64);
}

// Builds the balloon in a local Y-up frame, then stands it on the card's
// front face (card +Z is "up" for the little meadow world).
export function buildBalloon() {
  const holder = new THREE.Group();          // card-local, Z-up
  const rig = new THREE.Group();             // Y-up balloon frame
  rig.rotation.x = Math.PI / 2;              // local +Y -> card +Z
  holder.add(rig);

  const balloon = new THREE.Group();
  rig.add(balloon);

  const env = new THREE.Mesh(
    envelope(),
    new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.75, metalness: 0, side: THREE.DoubleSide }),
  );
  env.name = 'balloon';
  balloon.add(env);

  // basket
  const basket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.07, 0.11, 14),
    new THREE.MeshLambertMaterial({ color: 0x9a6c3c }),
  );
  basket.position.y = -0.3;
  basket.name = 'balloon';
  balloon.add(basket);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.087, 0.012, 6, 20), new THREE.MeshLambertMaterial({ color: 0x6e4826 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.245;
  balloon.add(rim);
  // suspension lines
  const lines = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    lines.push(Math.cos(a) * 0.08, 0.02, Math.sin(a) * 0.08, Math.cos(a) * 0.075, -0.245, Math.sin(a) * 0.075);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  balloon.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x5a3c22 })));
  // warm burner glow
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
  glow.position.y = -0.04;
  balloon.add(glow);

  const scale = 0.62;
  balloon.scale.setScalar(scale);

  // tether peg on the meadow
  const pegPos = frontPoint(PEG.x, PEG.y);
  const pegN = frontNormal(PEG.x, PEG.y);
  const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.01, 0.16, 6), new THREE.MeshLambertMaterial({ color: 0x7a5432 }));
  peg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pegN);
  peg.position.copy(pegPos).addScaledVector(pegN, 0.05);
  holder.add(peg);
  const anchor = pegPos.clone().addScaledVector(pegN, 0.11);

  // rope (rebuilt each frame — cheap)
  const ropeMat = new THREE.MeshLambertMaterial({ color: 0xe9dcc0 });
  let rope = null;

  // rest position: above and slightly downwind of the peg (card-local Z-up)
  const rest = new THREE.Vector3(PEG.x + 0.45, PEG.y + 0.35, pegPos.z + 2.0);
  const basketLocal = new THREE.Vector3(0, -0.36 * scale, 0);

  const tmp = new THREE.Vector3();
  function update(t) {
    const sx = Math.sin(t * 0.45) * 0.12 + Math.sin(t * 1.1) * 0.03;
    const sy = Math.cos(t * 0.37) * 0.08;
    const sz = Math.sin(t * 0.8) * 0.05;
    // position the balloon (rig is rotated so local y = card z)
    balloon.position.set(rest.x + sx, rest.z + sz, -(rest.y + sy));
    balloon.rotation.z = -sx * 0.6;
    balloon.rotation.x = sy * 0.5;
    // basket in card-local coords
    balloon.updateMatrix();
    tmp.copy(basketLocal).applyMatrix4(balloon.matrix);
    const b = new THREE.Vector3(tmp.x, -tmp.z, tmp.y);
    const mid = b.clone().lerp(anchor, 0.5);
    mid.x += 0.08; mid.z -= 0.06;
    const curve = new THREE.QuadraticBezierCurve3(b, mid, anchor);
    if (rope) { rope.geometry.dispose(); holder.remove(rope); }
    rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0065, 5, false), ropeMat);
    holder.add(rope);
  }
  update(0);

  return { group: holder, update, pickables: [env, basket] };
}

// soft cream clouds drifting near the balloon
export function buildClouds() {
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xfbf1e2, emissive: 0x4a3a30, emissiveIntensity: 0.35 });
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const defs = [
    { x: 1.35, y: 1.55, z: 2.05, s: 0.55 },
    { x: 2.75, y: 0.9, z: 1.75, s: 0.48 },
    { x: 0.55, y: 2.05, z: 1.6, s: 0.38 },
  ];
  const clouds = defs.map((d, ci) => {
    const c = new THREE.Group();
    const puffs = [[0, 0, 0, 1], [0.8, -0.1, 0.05, 0.75], [-0.75, -0.15, 0, 0.7], [0.35, 0.1, 0.35, 0.65], [-0.3, 0.05, 0.3, 0.6], [1.35, -0.2, 0, 0.45], [-1.25, -0.25, 0, 0.42]];
    for (const [x, y, z, s] of puffs) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y * 0.5, z * 0.6 + (ci % 2) * 0.05);
      m.scale.set(s, s * 0.8, s * 0.62);
      c.add(m);
    }
    c.scale.setScalar(d.s * 0.45);
    c.position.set(d.x, d.y, d.z);
    group.add(c);
    return { c, d };
  });
  const update = (t) => {
    clouds.forEach(({ c, d }, i) => {
      c.position.x = d.x + Math.sin(t * 0.07 + i * 2) * 0.25;
      c.position.y = d.y + Math.cos(t * 0.05 + i) * 0.08;
    });
  };
  return { group, update };
}
