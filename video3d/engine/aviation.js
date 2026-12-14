import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// ---------------------------------------------------------------------------
// Aviation documentary sets + Learjet + deterministic shot animation.
// All textures are procedural canvas (seeded). Jet nose faces +Z (lookAt-safe).
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, u) => a + (b - a) * u;
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const std = (o) => new THREE.MeshStandardMaterial(o);
const lam = (o) => new THREE.MeshLambertMaterial(o);

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, rng, n, alpha, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.6)";
    g.globalAlpha = alpha * rng();
    g.fillRect(rng() * w, rng() * h, size, size);
  }
  g.globalAlpha = 1;
}
function makeLabel(text, color = "#bfe3ff", size = 12) {
  const tex = canvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = "700 58px Arial, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,0.8)"; g.shadowBlur = 10;
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(size, size / 4, 1);
  return s;
}
function glowSprite(color, scale, opacity) {
  const tex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, color); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, opacity, blending: THREE.AdditiveBlending,
  }));
  s.scale.set(scale, scale, 1);
  return s;
}

// Day sky (morning) equirect texture
export function makeDaySky() {
  const tex = canvasTex(1024, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, "#5f8fce");
    grad.addColorStop(0.35, "#93b4dd");
    grad.addColorStop(0.52, "#cfd9e2");
    grad.addColorStop(0.60, "#f6c98a");
    grad.addColorStop(0.635, "#ffdca8");
    grad.addColorStop(0.68, "#8a7a63");
    grad.addColorStop(0.78, "#4c463c");
    grad.addColorStop(1.0, "#2e2a24");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const sx = w * 0.30, sy = h * 0.618;
    const sun = g.createRadialGradient(sx, sy, 3, sx, sy, 200);
    sun.addColorStop(0, "rgba(255,240,200,0.95)");
    sun.addColorStop(0.3, "rgba(255,205,140,0.5)");
    sun.addColorStop(1, "rgba(255,190,120,0)");
    g.fillStyle = sun; g.fillRect(0, 0, w, h);
    const rng = mulberry32(41);
    for (let i = 0; i < 18; i++) {
      const cx = rng() * w, cy = h * (0.18 + rng() * 0.3), cw = 120 + rng() * 260;
      const cg = g.createRadialGradient(cx, cy, 2, cx, cy, cw);
      cg.addColorStop(0, "rgba(255,255,255,0.35)"); cg.addColorStop(1, "rgba(255,255,255,0)");
      g.save(); g.translate(cx, cy); g.scale(1, 0.16); g.translate(-cx, -cy);
      g.fillStyle = cg; g.beginPath(); g.arc(cx, cy, cw, 0, 7); g.fill(); g.restore();
    }
  });
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

function scrubTexture(base, seed, repeat) {
  return canvasTex(512, 512, (g, w, h) => {
    const rng = mulberry32(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const cx = rng() * w, cy = rng() * h, r = 20 + rng() * 80;
      const rg = g.createRadialGradient(cx, cy, 2, cx, cy, r);
      const c = rng() > 0.5 ? "rgba(90,100,55,0.20)" : "rgba(140,120,80,0.18)";
      rg.addColorStop(0, c); rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    }
    speckle(g, w, h, rng, 6000, 0.22, 2);
  }, { repeat });
}

function runwayTexture(numbers, worn) {
  return canvasTex(512, 1024, (g, w, h) => {
    const rng = mulberry32(63);
    g.fillStyle = "#3b3d42"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 9000, worn ? 0.30 : 0.18, 2);
    // patches / repairs
    for (let i = 0; i < 8; i++) {
      g.fillStyle = rng() > 0.5 ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.05)";
      g.fillRect(rng() * w, rng() * h, 40 + rng() * 90, 26 + rng() * 60);
    }
    const paintA = worn ? 0.42 : 0.92;
    g.fillStyle = `rgba(225,225,220,${paintA})`;
    g.fillRect(18, 0, 7, h); g.fillRect(w - 25, 0, 7, h); // edge lines
    // centreline dashes
    for (let y = 0; y < h; y += 128) g.fillRect(w / 2 - 5, y + 14, 10, 62);
    // threshold piano keys (near top of canvas)
    for (let i = 0; i < 6; i++) g.fillRect(52 + i * 68, 26, 34, 110);
    // touchdown zone marks
    g.fillRect(w / 2 - 120, 300, 44, 90); g.fillRect(w / 2 + 76, 300, 44, 90);
    // numbers (faded when worn)
    g.save();
    g.globalAlpha = worn ? 0.5 : 0.95;
    g.fillStyle = "#e8e8e2";
    g.font = "700 150px Arial, sans-serif";
    g.textAlign = "center";
    g.fillText(numbers, w / 2, 300);
    g.restore();
    if (worn) {
      // rubber deposits + gravel speckle over paint
      const rg = g.createRadialGradient(w / 2, 420, 10, w / 2, 420, 220);
      rg.addColorStop(0, "rgba(12,12,12,0.5)"); rg.addColorStop(1, "rgba(12,12,12,0)");
      g.fillStyle = rg; g.fillRect(0, 200, w, 440);
      speckle(g, w, h, mulberry32(71), 5200, 0.5, 3);
      g.fillStyle = "rgba(150,130,96,0.5)";
      const r2 = mulberry32(79);
      for (let i = 0; i < 700; i++) g.fillRect(r2() * w, r2() * h, 3, 2);
    }
  });
}

function terminalTexture() {
  return canvasTex(1024, 256, (g, w, h) => {
    const rng = mulberry32(19);
    g.fillStyle = "#a9b2bc"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 42) for (let y = 18; y < h - 30; y += 52) {
      const grad = g.createLinearGradient(x, y, x + 34, y + 42);
      grad.addColorStop(0, "#d9e7f2"); grad.addColorStop(0.5, "#7d94ac"); grad.addColorStop(1, "#4a6178");
      g.fillStyle = grad; g.fillRect(x + 3, y, 36, 44);
    }
    g.fillStyle = "rgba(40,44,52,0.9)"; g.fillRect(0, h - 26, w, 26);
    speckle(g, w, h, rng, 1500, 0.12, 2);
  }, { repeat: [3, 1] });
}

// ---------------------------------------------------------------------------
// Learjet-style business jet (nose +Z)
// ---------------------------------------------------------------------------
function buildJet() {
  const jet = new THREE.Group();
  const white = std({ color: 0xf2f3f5, roughness: 0.32, metalness: 0.25, envMapIntensity: 1.0 });
  const cheat = std({ color: 0x2c5f9e, roughness: 0.35, metalness: 0.4 });
  const darkMetal = std({ color: 0x3a3f46, roughness: 0.45, metalness: 0.8 });
  const glassMat = std({ color: 0x1a2735, roughness: 0.12, metalness: 0.7, envMapIntensity: 1.5 });

  // fuselage tube (axis -> Z)
  const fusGeo = new THREE.CylinderGeometry(0.95, 0.95, 9.2, 28);
  fusGeo.rotateX(Math.PI / 2);
  const fus = shadowed(new THREE.Mesh(fusGeo, white));
  jet.add(fus);
  // nose
  const nose = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 18), white));
  nose.scale.set(1, 0.98, 1.85); nose.position.z = 4.6;
  jet.add(nose);
  // cockpit windows band (front upper arc)
  const cockGeo = new THREE.CylinderGeometry(0.975, 0.975, 1.7, 24, 1, true, -0.62, 1.24);
  cockGeo.rotateX(Math.PI / 2); cockGeo.rotateZ(Math.PI); // face up-front (+Y after rotations)
  const cock = new THREE.Mesh(cockGeo, glassMat);
  cock.position.set(0, 0.16, 4.05); cock.rotation.x = 0.35;
  jet.add(cock);
  // tail cone
  const tailGeo = new THREE.CylinderGeometry(0.45, 0.95, 2.4, 24);
  tailGeo.rotateX(Math.PI / 2);
  const tail = shadowed(new THREE.Mesh(tailGeo, white));
  tail.position.z = -5.7; tail.rotation.x = 0; // radiusTop now faces +Z after rotation? caps hidden by fuselage overlap
  jet.add(tail);
  // cheatline stripe along fuselage (thin long boxes hugging sides)
  for (const sx of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 8.6), cheat);
    stripe.position.set(sx * 0.94, -0.18, -0.2);
    jet.add(stripe);
    // window band: dark arc with lit windows texture
    const bandTex = canvasTex(1024, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let x = 18; x < w - 30; x += 64) {
        g.fillStyle = "#22303f";
        g.beginPath(); g.roundRect(x, 12, 40, 34, 12); g.fill();
        g.fillStyle = "rgba(190,215,240,0.55)";
        g.beginPath(); g.roundRect(x + 4, 15, 32, 12, 8); g.fill();
      }
    });
    const bandMat = std({ map: bandTex, transparent: true, roughness: 0.25, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -1 });
    const bandGeo = new THREE.CylinderGeometry(0.975, 0.975, 7.6, 20, 1, true, Math.PI / 2 - 0.34, 0.68);
    bandGeo.rotateX(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, bandMat);
    if (sx < 0) { band.geometry = bandGeo.clone(); band.rotation.z = Math.PI; }
    band.position.set(0, 0.18, 0.4);
    jet.add(band);
  }
  // wings (swept, extruded planform)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(-6.9, -0.5); wingShape.lineTo(-1.0, 0.95); wingShape.lineTo(1.0, 0.95);
  wingShape.lineTo(6.9, -0.5); wingShape.lineTo(1.0, -0.85); wingShape.lineTo(-1.0, -0.85); wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.14, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const wing = shadowed(new THREE.Mesh(wingGeo, white));
  wing.position.set(0, -0.28, 0.7);
  jet.add(wing);
  // winglets
  for (const sx of [-1, 1]) {
    const wl = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.85, 0.7, 2, 0.03), cheat));
    wl.position.set(sx * 6.75, 0.15, 0.05); wl.rotation.z = sx * -0.18;
    jet.add(wl);
  }
  // vertical fin
  const finShape = new THREE.Shape();
  finShape.moveTo(1.7, 0); finShape.lineTo(0.45, 2.5); finShape.lineTo(-0.85, 2.55); finShape.lineTo(-1.9, 0.15); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.13, bevelEnabled: false });
  finGeo.rotateY(-Math.PI / 2);
  const fin = shadowed(new THREE.Mesh(finGeo, white));
  fin.position.set(0.07, 0.55, -4.9);
  jet.add(fin);
  const finStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 1.9), cheat);
  finStripe.position.set(0, 1.15, -5.15); finStripe.rotation.x = 0.12;
  jet.add(finStripe);
  // horizontal stabilizer
  const stabShape = new THREE.Shape();
  stabShape.moveTo(-3.1, -0.3); stabShape.lineTo(-0.5, 0.5); stabShape.lineTo(0.5, 0.5);
  stabShape.lineTo(3.1, -0.3); stabShape.lineTo(0.5, -0.5); stabShape.lineTo(-0.5, -0.5); stabShape.closePath();
  const stabGeo = new THREE.ExtrudeGeometry(stabShape, { depth: 0.1, bevelEnabled: false });
  stabGeo.rotateX(Math.PI / 2);
  const stab = shadowed(new THREE.Mesh(stabGeo, white));
  stab.position.set(0, 0.78, -5.6);
  jet.add(stab);
  // rear engines (Learjet signature)
  for (const sx of [-1, 1]) {
    const engGeo = new THREE.CylinderGeometry(0.37, 0.41, 1.9, 20);
    engGeo.rotateX(Math.PI / 2);
    const eng = shadowed(new THREE.Mesh(engGeo, white));
    eng.position.set(sx * 0.98, 0.34, -4.55);
    jet.add(eng);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(0.30, 20),
      new THREE.MeshBasicMaterial({ color: 0x0c0e11 }));
    intake.position.set(sx * 0.98, 0.34, -3.58);
    jet.add(intake);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 1.1), white);
    pylon.position.set(sx * 0.82, 0.28, -4.6);
    jet.add(pylon);
  }
  // landing gear
  const gear = new THREE.Group();
  const strutMat = darkMetal;
  const wheelMat = std({ color: 0x151517, roughness: 0.9 });
  const addGear = (x, y, z, r) => {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 8), strutMat);
    s.position.set(x, y - 0.4, z); gear.add(s);
    for (const wx of [-0.11, 0.11]) {
      const wgeo = new THREE.CylinderGeometry(r, r, 0.09, 16);
      wgeo.rotateZ(Math.PI / 2);
      const w = new THREE.Mesh(wgeo, wheelMat);
      w.position.set(x + (x === 0 ? wx : 0), y - 0.85, z);
      gear.add(w);
      if (x !== 0) break;
    }
  };
  addGear(0, -0.95, 3.6, 0.17);
  addGear(-0.8, -0.95, 0.9, 0.24);
  addGear(0.8, -0.95, 0.9, 0.24);
  jet.add(gear);
  // contrails (hidden unless animator enables)
  const contrails = [];
  for (const sx of [-1, 1]) {
    const cgeo = new THREE.ConeGeometry(0.55, 11, 14, 1, true);
    cgeo.rotateX(-Math.PI / 2); // apex toward -Z (rear)
    const c = new THREE.Mesh(cgeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    }));
    c.position.set(sx * 0.98, 0.34, -11.2);
    c.visible = false;
    jet.add(c); contrails.push(c);
  }
  // soft key light riding with the jet (keeps it readable in fog / diagram shots)
  const jetLight = new THREE.PointLight(0xfff2dd, 14, 42, 1.8);
  jetLight.position.set(0, 3.5, 3);
  jet.add(jetLight);
  jet.userData = { gear, contrails };
  return jet;
}

function miniTree(seed, s = 1) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.10 * s, 0.17 * s, 2.6 * s, 8),
    lam({ color: 0x4b3826 })));
  trunk.position.y = 1.3 * s; g.add(trunk);
  const mats = [lam({ color: 0x2f4524 }), lam({ color: 0x3a5227 }), lam({ color: 0x27391d })];
  for (let i = 0; i < 4; i++) {
    const geo = new THREE.SphereGeometry((0.7 + rng() * 0.45) * s, 10, 8);
    const pos = geo.attributes.position; const jr = mulberry32(seed + i * 13);
    for (let v = 0; v < pos.count; v++) {
      const d = 1 + (jr() - 0.5) * 0.45;
      pos.setXYZ(v, pos.getX(v) * d, pos.getY(v) * d * 0.85, pos.getZ(v) * d);
    }
    geo.computeVertexNormals();
    const b = shadowed(new THREE.Mesh(geo, mats[i % 3]));
    const a = rng() * Math.PI * 2;
    b.position.set(Math.cos(a) * 0.55 * s, (3.0 + rng() * 0.8) * s, Math.sin(a) * 0.55 * s);
    g.add(b);
  }
  return g;
}

function windsock(withSock) {
  const g = new THREE.Group();
  const poleMat = lam({ color: 0xb9bdc2 });
  const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5, 8), poleMat));
  pole.position.y = 2.5; g.add(pole);
  if (withSock) {
    const sockGeo = new THREE.CylinderGeometry(0.10, 0.30, 2.4, 12, 1, true);
    sockGeo.rotateZ(Math.PI / 2 - 0.12);
    const sock = new THREE.Mesh(sockGeo, lam({ color: 0xe07b26, side: THREE.DoubleSide }));
    sock.position.set(1.2, 4.75, 0);
    g.add(sock);
    g.userData.sock = sock;
  } else {
    // limp sock lying on the ground beside the pole (storytelling detail)
    const sockGeo = new THREE.CylinderGeometry(0.10, 0.28, 2.2, 12, 1, true);
    sockGeo.rotateZ(Math.PI / 2);
    const sock = new THREE.Mesh(sockGeo, lam({ color: 0xc9a06a, side: THREE.DoubleSide }));
    sock.position.set(1.1, 0.18, 0.4); sock.rotation.y = 0.7;
    g.add(sock);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------
function buildMumbai() {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500),
    lam({ map: scrubTexture("#6d7a52", 101, [40, 40]) }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  g.add(ground);
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(20, 210),
    lam({ map: runwayTexture("27", false) }));
  runway.rotation.x = -Math.PI / 2; runway.rotation.z = Math.PI; runway.position.y = 0.03;
  runway.receiveShadow = true;
  g.add(runway);
  const taxi = new THREE.Mesh(new THREE.PlaneGeometry(60, 10), lam({ color: 0x4a4c50 }));
  taxi.rotation.x = -Math.PI / 2; taxi.position.set(-32, 0.025, -30); taxi.receiveShadow = true;
  g.add(taxi);
  const taxiLineMat = lam({ color: 0xd8b93a });
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.5), taxiLineMat);
    seg.rotation.x = -Math.PI / 2; seg.position.set(-55 + i * 7, 0.04, -30);
    g.add(seg);
  }
  // terminal
  const termMat = lam({ map: terminalTexture() });
  const term = shadowed(new THREE.Mesh(new THREE.BoxGeometry(66, 11, 15), termMat));
  term.position.set(-42, 5.5, -8); term.rotation.y = 0.12;
  g.add(term);
  const termRoof = shadowed(new THREE.Mesh(new THREE.BoxGeometry(68, 0.8, 17), lam({ color: 0x565b63 })));
  termRoof.position.set(-42, 11.4, -8); termRoof.rotation.y = 0.12;
  g.add(termRoof);
  // ATC tower
  const shaft = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, 19, 14), lam({ color: 0x9aa0a8 })));
  shaft.position.set(-34, 9.5, -38); g.add(shaft);
  const cab = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.2, 2.8, 8),
    std({ color: 0x22303f, roughness: 0.15, metalness: 0.6 })));
  cab.position.set(-34, 20.4, -38); g.add(cab);
  const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 0.4, 8), lam({ color: 0x4c525a }));
  cabRoof.position.set(-34, 22, -38); g.add(cabRoof);
  // hangars east
  for (const [hx, hz] of [[38, -22], [40, 6]]) {
    const hang = shadowed(new THREE.Mesh(new THREE.BoxGeometry(22, 8, 16), lam({ color: 0x8f959d })));
    hang.position.set(hx, 4, hz); g.add(hang);
    const roofGeo = new THREE.CylinderGeometry(8.4, 8.4, 22, 16, 1, false, 0, Math.PI);
    roofGeo.rotateZ(Math.PI / 2); roofGeo.rotateY(Math.PI / 2);
    const roof = shadowed(new THREE.Mesh(roofGeo, lam({ color: 0x6d747d })));
    roof.position.set(hx, 8, hz); roof.scale.set(1, 0.55, 1);
    g.add(roof);
  }
  const ws = windsock(true);
  ws.position.set(14, 0, 55); ws.rotation.y = -0.5;
  g.add(ws);
  g.userData.sock = ws.userData.sock;
  // distant city skyline north + west
  const silMat = new THREE.MeshBasicMaterial({ color: 0x93a8bf });
  const rng = mulberry32(7);
  for (let i = 0; i < 16; i++) {
    const hgt = 12 + rng() * 26;
    const m = new THREE.Mesh(new THREE.BoxGeometry(8 + rng() * 6, hgt, 8), silMat);
    m.position.set(-110 + i * 15 + (rng() - 0.5) * 6, hgt / 2, -135 - rng() * 20);
    g.add(m);
  }
  return g;
}

function buildSky() {
  const g = new THREE.Group();
  const cloudTex = canvasTex(512, 512, (c, w, h) => {
    const rng = mulberry32(55);
    c.fillStyle = "#aebbd0"; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const cx = rng() * w, cy = rng() * h, r = 18 + rng() * 60;
      const rg = c.createRadialGradient(cx, cy, 2, cx, cy, r);
      rg.addColorStop(0, "rgba(255,255,255,0.85)");
      rg.addColorStop(0.7, "rgba(240,244,250,0.35)");
      rg.addColorStop(1, "rgba(240,244,250,0)");
      c.fillStyle = rg; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
    }
  }, { repeat: [7, 7] });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(900, 900),
    lam({ map: cloudTex, color: 0xdfe6f0 }));
  clouds.rotation.x = -Math.PI / 2; clouds.position.y = -16;
  g.add(clouds);
  return g;
}

function fogBankTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.35, "rgba(255,252,248,0.9)");
    grad.addColorStop(0.7, "rgba(252,250,246,0.95)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-in";
    const hg = g.createLinearGradient(0, 0, w, 0);
    hg.addColorStop(0, "rgba(0,0,0,0)"); hg.addColorStop(0.25, "rgba(0,0,0,1)");
    hg.addColorStop(0.75, "rgba(0,0,0,1)"); hg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = hg; g.fillRect(0, 0, w, h);
  });
}

function buildBaramati() {
  const g = new THREE.Group();
  const PLATEAU_Y = 6;
  // surrounding scrubland
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520),
    lam({ map: scrubTexture("#77683f", 202, [42, 42]) }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  g.add(ground);
  // tabletop plateau + sloped sides
  const platMat = lam({ map: scrubTexture("#84744a", 303, [10, 22]) });
  const plateau = shadowed(new THREE.Mesh(new THREE.BoxGeometry(78, PLATEAU_Y, 190), platMat));
  plateau.position.set(0, PLATEAU_Y / 2, -5);
  g.add(plateau);
  const slopeMat = lam({ map: scrubTexture("#77683f", 404, [6, 20]) });
  for (const sx of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(11, 0.4, 190), slopeMat);
    slope.position.set(sx * 42.5, PLATEAU_Y / 2 - 0.4, -5);
    slope.rotation.z = sx * -0.62;
    slope.receiveShadow = true;
    g.add(slope);
  }
  const endSlope = new THREE.Mesh(new THREE.BoxGeometry(78, 0.4, 12), slopeMat);
  endSlope.position.set(0, PLATEAU_Y / 2 - 0.4, 93);
  endSlope.rotation.x = 0.62; endSlope.receiveShadow = true;
  g.add(endSlope);
  // runway on the plateau (threshold "11" at south end z=+65)
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(13, 152),
    lam({ map: runwayTexture("11", true) }));
  runway.rotation.x = -Math.PI / 2; runway.position.set(0, PLATEAU_Y + 0.04, -5);
  runway.receiveShadow = true;
  g.add(runway);
  // apron patch east
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(20, 34), lam({ color: 0x55534e }));
  apron.rotation.x = -Math.PI / 2; apron.position.set(20, PLATEAU_Y + 0.03, 22);
  apron.receiveShadow = true;
  g.add(apron);
  // training school building + hangar (small, functional look)
  const school = shadowed(new THREE.Mesh(new THREE.BoxGeometry(18, 5, 8), lam({ color: 0xd8d2c4 })));
  school.position.set(26, PLATEAU_Y + 2.5, 8); g.add(school);
  const schoolRoof = shadowed(new THREE.Mesh(new THREE.BoxGeometry(19, 0.5, 9), lam({ color: 0x3f6ea5 })));
  schoolRoof.position.set(26, PLATEAU_Y + 5.2, 8); g.add(schoolRoof);
  const hangar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(16, 6, 13), lam({ color: 0x9aa0a6 })));
  hangar.position.set(28, PLATEAU_Y + 3, -18); g.add(hangar);
  const hRoofGeo = new THREE.CylinderGeometry(6.6, 6.6, 16, 14, 1, false, 0, Math.PI);
  hRoofGeo.rotateZ(Math.PI / 2); hRoofGeo.rotateY(Math.PI / 2);
  const hRoof = shadowed(new THREE.Mesh(hRoofGeo, lam({ color: 0x747c85 })));
  hRoof.position.set(28, PLATEAU_Y + 6, -18); hRoof.scale.set(1, 0.5, 1);
  g.add(hRoof);
  // parked trainer aircraft (simple, distant)
  const trainer = (x, z, ry, color) => {
    const t = new THREE.Group();
    const bodyGeo = new THREE.CapsuleGeometry(0.65, 2.6, 4, 10);
    bodyGeo.rotateX(Math.PI / 2);
    const body = shadowed(new THREE.Mesh(bodyGeo, lam({ color })));
    body.position.y = 1.15; t.add(body);
    const wingT = shadowed(new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.12, 1.1), lam({ color })));
    wingT.position.set(0, 1.15, 0.5); t.add(wingT);
    const tailT = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.8), lam({ color }));
    tailT.position.set(0, 1.35, -2.1); t.add(tailT);
    const finT = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.9), lam({ color }));
    finT.position.set(0, 1.8, -2.1); t.add(finT);
    const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), lam({ color: 0x222222 }));
    prop.rotation.x = Math.PI / 2; prop.position.set(0, 1.15, 2.55); t.add(prop);
    t.position.set(x, PLATEAU_Y, z); t.rotation.y = ry;
    g.add(t);
  };
  trainer(20, 30, 0.4, 0xf0ede6);
  trainer(24, 38, -0.2, 0xc23b2e);
  // incomplete perimeter wall (gaps on west side)
  const wallMat = lam({ color: 0xa39a8a });
  let wi = 0;
  for (const sx of [-1, 1]) {
    for (let z = -72; z <= 66; z += 11.5) {
      wi++;
      if (sx < 0 && (wi % 7 === 3 || wi % 7 === 5)) continue; // missing sections
      const seg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.15, 10.6), wallMat));
      seg.position.set(sx * 17.5, PLATEAU_Y + 0.57, z);
      g.add(seg);
    }
  }
  wi = 0;
  for (let x = -17; x <= 17; x += 11.5) {
    wi++;
    if (wi === 2) continue;
    const seg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.15, 0.35), wallMat));
    seg.position.set(x, PLATEAU_Y + 0.57, 72);
    g.add(seg);
  }
  // windsock pole at threshold — sock missing (on the ground)
  const ws = windsock(false);
  ws.position.set(9.5, PLATEAU_Y, 56); ws.rotation.y = 0.4;
  g.add(ws);
  // small shack (temporary traffic-handling setup) near threshold east
  const shack = shadowed(new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.6, 3), lam({ color: 0xb5a888 })));
  shack.position.set(13, PLATEAU_Y + 1.3, 44); g.add(shack);
  const shackRoof = new THREE.Mesh(new THREE.BoxGeometry(5, 0.15, 3.6), lam({ color: 0x6e6250 }));
  shackRoof.position.set(13, PLATEAU_Y + 2.7, 44); g.add(shackRoof);
  // trees below the plateau on the west (impact-side cluster) + scattered
  const treePositions = [
    [-17, 34], [-20, 42], [-15, 48], [-22, 55], [-18, 62], [-25, 38], [-14, 26],
    [24, -40], [30, 30], [-30, -20], [18, 80], [-28, 85],
  ];
  treePositions.forEach(([x, z], i) => {
    const tr = miniTree(900 + i * 29, 1.15);
    tr.position.set(x, 0, z);
    tr.rotation.y = i * 1.7;
    g.add(tr);
  });
  // a few trees ON the plateau margins (pilot eye-level reference)
  [[-13, 20], [13, -30], [-13, -45]].forEach(([x, z], i) => {
    const tr = miniTree(1200 + i * 31, 1.0);
    tr.position.set(x, PLATEAU_Y, z);
    g.add(tr);
  });
  // fog banks south of the threshold (approach path flies through these)
  const fogTex = fogBankTexture();
  const fogMats = [];
  [155, 122, 94, 68, 40, 12].forEach((z, i) => {
    const m = new THREE.MeshBasicMaterial({
      map: fogTex, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide,
    });
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(170, 15), m);
    bank.position.set(0, PLATEAU_Y + 6.5, z);
    bank.renderOrder = 6 + i;
    g.add(bank);
    fogMats.push(m);
  });
  // low mist layer over the south plateau
  const mistMat = new THREE.MeshBasicMaterial({
    map: fogTex, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
  });
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(110, 130), mistMat);
  mist.rotation.x = -Math.PI / 2; mist.position.set(0, PLATEAU_Y + 1.1, 35);
  mist.renderOrder = 5;
  g.add(mist);
  fogMats.push(mistMat);
  // crash FX (fire glow + smoke sprites, animated only in crash shots)
  const fx = new THREE.Group();
  fx.position.set(-16, 0, 30);
  const fireSprites = [];
  for (let i = 0; i < 5; i++) {
    const s = glowSprite("rgba(255,150,60,0.95)", 6, 0);
    s.position.set((i - 2) * 1.6, 2.2 + (i % 2) * 1.2, (i % 3 - 1) * 1.8);
    fx.add(s); fireSprites.push(s);
  }
  const smokeSprites = [];
  const smokeTex = canvasTex(128, 128, (c) => {
    const rg = c.createRadialGradient(64, 64, 4, 64, 64, 62);
    rg.addColorStop(0, "rgba(38,36,38,0.85)"); rg.addColorStop(1, "rgba(30,28,30,0)");
    c.fillStyle = rg; c.fillRect(0, 0, 128, 128);
  });
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0, depthWrite: false,
    }));
    s.scale.set(7, 7, 1);
    s.position.set((i - 3) * 1.3, 4, (i % 2) * 2 - 1);
    fx.add(s); smokeSprites.push(s);
  }
  const fireLight = new THREE.PointLight(0xff8a3d, 0, 60, 1.8);
  fireLight.position.set(0, 4, 0);
  fx.add(fireLight);
  fx.visible = false;
  g.add(fx);
  g.userData = { fogMats, fx, fireSprites, smokeSprites, fireLight, plateauY: PLATEAU_Y };
  return g;
}

function buildILS() {
  const g = new THREE.Group();
  const gridTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = "#0d1420"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(110,170,220,0.20)"; c.lineWidth = 2;
    c.strokeRect(1, 1, w - 2, h - 2);
  }, { repeat: [36, 36] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(500, 500),
    new THREE.MeshBasicMaterial({ map: gridTex, color: 0xbdd2e6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.05;
  g.add(floor);
  const slab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(17, 0.5, 175),
    new THREE.MeshBasicMaterial({ color: 0x454c56 })));
  slab.position.set(0, 0.25, -15);
  g.add(slab);
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(13, 152),
    new THREE.MeshBasicMaterial({ map: runwayTexture("11", false) }));
  rw.rotation.x = -Math.PI / 2; rw.position.set(0, 0.53, -15); rw.receiveShadow = true;
  g.add(rw);
  // approach light row (centerline extension, south of threshold)
  const appMat = std({ color: 0x111111, emissive: 0xbfffd9, emissiveIntensity: 2.4 });
  for (let z = 72; z <= 172; z += 10) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), appMat);
    s.position.set(0, 0.75, z);
    g.add(s);
  }
  // localizer fan (horizontal wedge from threshold widening south)
  const locGeo = new THREE.BufferGeometry();
  locGeo.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 5.6, 62, -30, 13, 235, 30, 13, 235,
  ], 3));
  locGeo.computeVertexNormals();
  const loc = new THREE.Mesh(locGeo, new THREE.MeshBasicMaterial({
    color: 0x37c8e8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false,
  }));
  loc.renderOrder = 4;
  g.add(loc);
  // glideslope sheet (vertical triangle along centerline)
  const gsGeo = new THREE.BufferGeometry();
  gsGeo.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 5.6, 62, 0, 5.6, 235, 0, 15.2, 235,
  ], 3));
  gsGeo.computeVertexNormals();
  const gs = new THREE.Mesh(gsGeo, new THREE.MeshBasicMaterial({
    color: 0xffb84d, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false,
  }));
  gs.renderOrder = 4;
  g.add(gs);
  // glide path line
  const lineGeo = new THREE.CylinderGeometry(0.09, 0.09, 176, 6);
  const glideLine = new THREE.Mesh(lineGeo, std({ color: 0x221100, emissive: 0xffb84d, emissiveIntensity: 2.2 }));
  const a = new THREE.Vector3(0, 5.9, 62), b = new THREE.Vector3(0, 15.2, 235);
  glideLine.position.copy(a).add(b).multiplyScalar(0.5);
  glideLine.lookAt(b); glideLine.rotateX(Math.PI / 2);
  g.add(glideLine);
  const locLine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 173),
    std({ color: 0x001118, emissive: 0x37c8e8, emissiveIntensity: 2.0 }));
  locLine.position.set(0, 5.65, 148);
  g.add(locLine);
  const l1 = makeLabel("LOCALIZER", "#7fe0ff", 17); l1.position.set(26, 15, 205); g.add(l1);
  const l2 = makeLabel("GLIDE SLOPE", "#ffd28a", 17); l2.position.set(7, 19, 190); g.add(l2);
  const l3 = makeLabel("RUNWAY 11", "#ffffff", 13); l3.position.set(0, 10, 45); g.add(l3);
  g.userData = { locMat: loc.material, gsMat: gs.material };
  return g;
}

function screenTexture(kind) {
  return canvasTex(512, 288, (g, w, h) => {
    g.fillStyle = "#08131e"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(90,160,210,0.25)"; g.lineWidth = 1;
    for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    if (kind === 0) {
      // altitude profile descent
      g.strokeStyle = "#54e0ff"; g.lineWidth = 4; g.beginPath();
      g.moveTo(20, 60);
      g.bezierCurveTo(200, 80, 320, 170, 490, 225);
      g.stroke();
      g.strokeStyle = "#ffb84d"; g.lineWidth = 3; g.beginPath();
      g.moveTo(20, 60); g.lineTo(490, 225); g.stroke();
      g.fillStyle = "#bfe6ff"; g.font = "700 26px Arial";
      g.fillText("ALTITUDE / TIME", 24, 38);
      g.fillStyle = "#ffb84d"; g.font = "700 22px Arial";
      g.fillText("LAST 180 SEC", 320, 262);
    } else {
      // waveform
      g.strokeStyle = "#7dff9a"; g.lineWidth = 3; g.beginPath();
      const rng = mulberry32(5);
      for (let x = 0; x < w; x += 6) {
        const y = h / 2 + Math.sin(x * 0.05) * 30 + (rng() - 0.5) * 46;
        x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = "#bfe6ff"; g.font = "700 26px Arial";
      g.fillText("CVR AUDIO WAVEFORM", 24, 38);
      g.fillStyle = "#ff7d6b"; g.fillText("THERMAL DAMAGE", 270, 262);
    }
  });
}

function buildLab() {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 60), lam({ color: 0x1b1f26 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  g.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(70, 22), lam({ color: 0x232a35 }));
  wall.position.set(0, 11, -16);
  g.add(wall);
  // table
  const top = shadowed(new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.18, 3.0),
    std({ color: 0x2e333b, roughness: 0.5, metalness: 0.6 })));
  top.position.set(0, 1.05, 0); g.add(top);
  for (const [lx, lz] of [[-3.8, -1.2], [3.8, -1.2], [-3.8, 1.2], [3.8, 1.2]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), lam({ color: 0x14171c }));
    leg.position.set(lx, 0.52, lz); g.add(leg);
  }
  // FDR (bright orange, real recorders are internationally orange)
  const fdrLabel = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = "#e86a17"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#141414"; c.font = "700 44px Arial"; c.textAlign = "center";
    c.fillText("FLIGHT DATA", w / 2, 96);
    c.fillText("RECORDER", w / 2, 150);
    c.font = "700 30px Arial"; c.fillText("L3 COMMUNICATIONS", w / 2, 205);
    c.strokeStyle = "#141414"; c.lineWidth = 6; c.strokeRect(12, 12, w - 24, h - 24);
  });
  const fdrSide = std({ color: 0xe86a17, roughness: 0.55, metalness: 0.2 });
  const fdrFront = std({ map: fdrLabel, roughness: 0.55, metalness: 0.2 });
  const fdr = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.58, 1.15, 2, 0.05),
    [fdrSide, fdrSide, fdrSide, fdrSide, fdrFront, fdrSide]));
  fdr.position.set(-1.9, 1.43, -0.2); fdr.rotation.y = 0.35;
  g.add(fdr);
  // CVR (scorched)
  const cvrTex = canvasTex(512, 256, (c, w, h) => {
    const rng = mulberry32(31);
    c.fillStyle = "#2b2118"; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      c.fillStyle = rng() > 0.4 ? "rgba(10,8,6,0.5)" : "rgba(120,80,40,0.25)";
      c.beginPath(); c.arc(rng() * w, rng() * h, 8 + rng() * 30, 0, 7); c.fill();
    }
    c.fillStyle = "#c8b490"; c.font = "700 34px Arial"; c.textAlign = "center";
    c.globalAlpha = 0.75;
    c.fillText("COCKPIT VOICE RECORDER", w / 2, 118);
    c.font = "700 28px Arial"; c.fillText("HONEYWELL", w / 2, 168);
    c.globalAlpha = 1;
  });
  const cvr = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.52, 1.05, 2, 0.05),
    std({ map: cvrTex, roughness: 0.9, metalness: 0.1 })));
  cvr.position.set(1.5, 1.40, 0.25); cvr.rotation.y = -0.3;
  g.add(cvr);
  // exposed memory chip on a stand beside CVR
  const chip = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, 0.4),
    std({ color: 0x11151c, roughness: 0.35, metalness: 0.6 }));
  chip.position.set(2.6, 1.30, 0.9); chip.rotation.y = 0.4;
  g.add(chip);
  const chipStand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.22, 10), lam({ color: 0x555c64 }));
  chipStand.position.set(2.6, 1.17, 0.9);
  g.add(chipStand);
  // microscope over the chip
  const scopeMat = std({ color: 0x30363f, roughness: 0.4, metalness: 0.8 });
  const sBase = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.6), scopeMat));
  sBase.position.set(3.4, 1.21, 0.5); g.add(sBase);
  const sArm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.15, 10), scopeMat);
  sArm.position.set(3.62, 1.85, 0.35); sArm.rotation.z = 0.35; g.add(sArm);
  const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.85, 12), scopeMat);
  sTube.position.set(3.05, 2.0, 0.72); sTube.rotation.x = 0.85; sTube.rotation.z = 0.3;
  g.add(sTube);
  const sStage = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.55), scopeMat);
  sStage.position.set(2.72, 1.32, 0.88); g.add(sStage);
  // monitors
  const mkMonitor = (x, kind) => {
    const grp = new THREE.Group();
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.42),
      new THREE.MeshBasicMaterial({ map: screenTexture(kind) }));
    scr.position.set(0, 1.35, 0); grp.add(scr);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.62, 1.54, 0.08), lam({ color: 0x14171c }));
    frame.position.set(0, 1.35, -0.05); grp.add(frame);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.75, 0.16), lam({ color: 0x14171c }));
    stand.position.set(0, 0.45, -0.05); grp.add(stand);
    grp.position.set(x, 1.14, -2.6);
    grp.rotation.x = -0.16;
    g.add(grp);
  };
  mkMonitor(-1.9, 0);
  mkMonitor(1.7, 1);
  // desk lamp + warm point light
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8), scopeMat);
  lampArm.position.set(-3.5, 1.9, 0.9); lampArm.rotation.z = -0.5; g.add(lampArm);
  const lampHead = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.4, 16, 1, true),
    std({ color: 0x22262c, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide,
      emissive: 0xffc98a, emissiveIntensity: 0.9 }));
  lampHead.position.set(-3.05, 2.45, 0.9); lampHead.rotation.x = 0.7;
  g.add(lampHead);
  const lampLight = new THREE.PointLight(0xffd9a8, 30, 16, 1.9);
  lampLight.position.set(-2.9, 2.3, 1.0);
  g.add(lampLight);
  const lg = glowSprite("rgba(255,205,140,0.9)", 1.6, 0.5);
  lg.position.copy(lampLight.position);
  g.add(lg);
  // red warning beacon on FDR
  const beaconMat = std({ color: 0x330000, emissive: 0xff3524, emissiveIntensity: 0.4 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), beaconMat);
  beacon.position.set(-1.9, 1.82, -0.2);
  g.add(beacon);
  g.userData = { beaconMat, lampLight };
  return g;
}

function buildCheese() {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 40), lam({ color: 0x1a1d23 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.02; floor.receiveShadow = true;
  g.add(floor);
  const labels = ["मौसम", "अनकंट्रोल्ड एयरफील्ड", "टेबलटॉप रनवे", "दोबारा कोशिश"];
  const slabs = [];
  const offsets = [0.55, -0.4, 0.5, -0.35];
  labels.forEach((label, i) => {
    const tex = canvasTex(512, 512, (c, w, h) => {
      const rng = mulberry32(500 + i * 37);
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#f2d67c"); grad.addColorStop(1, "#e3ba55");
      c.fillStyle = grad; c.fillRect(0, 0, w, h);
      for (let k = 0; k < 15; k++) {
        const cx = 50 + rng() * (w - 100), cy = 50 + rng() * (h - 160), r = 18 + rng() * 42;
        c.fillStyle = "#bd9435";
        c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
        c.fillStyle = "rgba(120,85,20,0.55)";
        c.beginPath(); c.arc(cx, cy - r * 0.25, r * 0.72, 0, 7); c.fill();
        c.strokeStyle = "rgba(255,240,190,0.7)"; c.lineWidth = 4;
        c.beginPath(); c.arc(cx, cy, r, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
      }
      speckle(c, w, h, rng, 1200, 0.10, 2);
      c.fillStyle = "#5a3d16";
      c.font = "700 46px 'Noto Sans Devanagari', Arial";
      c.textAlign = "center";
      c.fillText(label, w / 2, h - 42);
    });
    const slab = shadowed(new THREE.Mesh(new RoundedBoxGeometry(6.6, 4.6, 0.55, 3, 0.12),
      std({ map: tex, roughness: 0.75, metalness: 0.0 })));
    slab.position.set(-6.3 + i * 4.2, 2.45, 0);
    slab.rotation.y = offsets[i];
    g.add(slab);
    slabs.push(slab);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 0.7), lam({ color: 0x2c3038 }));
    stand.position.set(slab.position.x, 0.15, 0);
    g.add(stand);
  });
  // laser line through the holes
  const laserMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.15 });
  const laserGeo = new THREE.CylinderGeometry(0.045, 0.045, 24, 8);
  laserGeo.rotateZ(Math.PI / 2);
  const laser = new THREE.Mesh(laserGeo, laserMat);
  laser.position.set(0, 2.7, 0.5);
  g.add(laser);
  const laserGlow = glowSprite("rgba(255,80,60,0.9)", 2.2, 0.12);
  laserGlow.position.set(0, 2.7, 0.5);
  g.add(laserGlow);
  g.userData = { slabs, offsets, laserMat, laserGlowMat: laserGlow.material };
  return g;
}

// ---------------------------------------------------------------------------
// Jet path animation
// ---------------------------------------------------------------------------
function curveFrom(pts) {
  return new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.1);
}
const PATHS = {
  takeoff: curveFrom([[0, 1.7, -62], [0, 1.7, -5], [0, 2.6, 40], [0, 8, 85], [0, 20, 130]]),
  climb: curveFrom([[0, 12, -95], [0, 22, -25], [5, 29, 55], [9, 32, 110]]),
  cruise: curveFrom([[-9, 31, -90], [0, 32, 0], [9, 31, 90]]),
  approach: curveFrom([[0, 32, 240], [0, 17, 165], [0, 10.5, 108], [0, 8.0, 72], [0, 7.6, 34], [0, 7.6, 2]]),
  goaround: curveFrom([[0, 17, 175], [0, 8.6, 98], [0, 7.8, 62], [-3, 8.4, 22], [-13, 13, -32], [-15, 21, -82], [-4, 27, -128]]),
  final: curveFrom([[3, 25, 212], [1, 15.5, 152], [-2, 10.2, 106], [-7, 8.2, 76], [-12, 6.4, 54], [-16, 3.4, 32]]),
};
function poseOnCurve(jet, curve, u, bank = 0) {
  const uu = clamp01(u);
  const pos = curve.getPointAt(uu);
  const ahead = curve.getPointAt(Math.min(1, uu + 0.025));
  jet.position.copy(pos);
  if (ahead.distanceToSquared(pos) > 1e-6) jet.lookAt(ahead);
  if (bank) jet.rotateZ(bank);
}

export function createAviation() {
  const jet = buildJet();
  jet.visible = false;
  scene_addJetHack(jet);
  const sets = {
    mumbai: buildMumbai(),
    sky: buildSky(),
    baramati: buildBaramati(),
    ils: buildILS(),
    lab: buildLab(),
    cheese: buildCheese(),
  };
  // placeholder replaced by main (jet must live in main scene)
  function scene_addJetHack() {}

  const bar = sets.baramati.userData;
  const cheeseU = sets.cheese.userData;
  const labU = sets.lab.userData;
  const ilsU = sets.ils.userData;
  const V = new THREE.Vector3();

  function animate(shot, u, t) {
    const act = shot.action || "none";
    const gear = jet.userData.gear;
    const contrails = jet.userData.contrails;
    contrails.forEach((c) => { c.visible = false; });
    // crash FX off by default
    bar.fx.visible = false;
    bar.fireLight.intensity = 0;

    switch (act) {
      case "parked": {
        gear.visible = true;
        jet.position.set(15, 1.65, -26);
        jet.lookAt(-28, 1.4, -12);
        break;
      }
      case "aftermath": {
        gear.visible = false;
        jet.position.set(-16.5, 2.0, 29);
        jet.lookAt(-17.5, 0.4, 12);
        jet.rotateZ(0.65);
        bar.fx.visible = true;
        bar.fireSprites.forEach((s, i) => {
          const sc = 3.2 + i * 0.8;
          s.scale.set(sc, sc * 1.25, 1);
          s.material.opacity = 0.55;
        });
        bar.smokeSprites.forEach((s, i) => {
          const cyc = (u * 1.6 + i * 0.17) % 1;
          s.position.y = 3.5 + cyc * 9;
          s.position.x = (i - 3) * 1.2 + cyc * 3;
          const sc = 6 + cyc * 7;
          s.scale.set(sc, sc, 1);
          s.material.opacity = 0.42 * (1 - cyc);
        });
        bar.fireLight.intensity = 170;
        break;
      }
      case "takeoff": {
        gear.visible = u < 0.75;
        poseOnCurve(jet, PATHS.takeoff, Math.pow(u, 1.3));
        break;
      }
      case "climb": {
        gear.visible = false;
        poseOnCurve(jet, PATHS.climb, u, Math.sin(u * Math.PI) * 0.10);
        contrails.forEach((c) => { c.visible = u > 0.35; });
        break;
      }
      case "cruise": {
        gear.visible = false;
        poseOnCurve(jet, PATHS.cruise, u, Math.sin(u * Math.PI) * 0.20);
        contrails.forEach((c) => { c.visible = true; });
        break;
      }
      case "approach": {
        gear.visible = true;
        poseOnCurve(jet, PATHS.approach, u);
        break;
      }
      case "goaround": {
        gear.visible = u < 0.4;
        const bank = -0.55 * smooth((u - 0.35) / 0.3) * (1 - smooth((u - 0.82) / 0.18) * 0.6);
        poseOnCurve(jet, PATHS.goaround, u, bank);
        break;
      }
      case "final": {
        gear.visible = true;
        poseOnCurve(jet, PATHS.final, u);
        break;
      }
      case "crash": {
        gear.visible = true;
        if (u < 0.3) {
          poseOnCurve(jet, PATHS.final, (u / 0.3) * 0.72);
        } else {
          const k = smooth((u - 0.3) / 0.18);
          const p0 = PATHS.final.getPointAt(0.72);
          V.set(-16.5, 2.0, 29);
          jet.position.lerpVectors(p0, V, k);
          jet.lookAt(-17.5, 0.4, 12);
          jet.rotateZ(0.65 * k);
          gear.visible = k < 0.5;
        }
        // fire + smoke after impact
        const fk = smooth((u - 0.32) / 0.45);
        if (fk > 0) {
          bar.fx.visible = true;
          bar.fireSprites.forEach((s, i) => {
            const sc = (3.5 + i * 0.9) * fk * (1 + 0.12 * Math.sin(t * 7 + i * 2.1));
            s.scale.set(sc, sc * 1.25, 1);
            s.material.opacity = 0.75 * fk;
          });
          bar.smokeSprites.forEach((s, i) => {
            const cyc = (u * 2.2 + i * 0.17) % 1;
            s.position.y = 3.5 + cyc * 9;
            s.position.x = (i - 3) * 1.2 + cyc * 3;
            const sc = 6 + cyc * 7;
            s.scale.set(sc, sc, 1);
            s.material.opacity = 0.5 * fk * (1 - cyc);
          });
          bar.fireLight.intensity = 260 * fk * (1 + 0.15 * Math.sin(t * 9));
        }
        break;
      }
      case "ils-aligned":
      case "ils-misaligned": {
        gear.visible = true;
        const z = lerp(218, 112, u);
        const y = 5.9 + (z - 62) * 0.0524 + 1.2;
        const x = act === "ils-misaligned" ? -17 * smooth((u - 0.3) / 0.7) : 0;
        jet.position.set(x, y, z);
        jet.lookAt(x * 0.85, y - 1.6, z - 40);
        if (act === "ils-misaligned") jet.rotateZ(0.18 * smooth((u - 0.3) / 0.7));
        break;
      }
      default:
        break;
    }

    // set-specific ambient animation
    if (shot.set === "baramati") {
      const level = shot.fogLevel !== undefined ? shot.fogLevel : 0.6;
      bar.fogMats.forEach((m, i) => {
        m.opacity = Math.min(0.92, (0.10 + 0.62 * level) * (0.92 + 0.08 * Math.sin(t * 0.6 + i * 1.7)));
      });
    }
    if (shot.set === "mumbai" && sets.mumbai.userData.sock) {
      sets.mumbai.userData.sock.rotation.z = Math.sin(t * 1.7) * 0.06;
    }
    if (shot.set === "ils") {
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2);
      ilsU.locMat.opacity = 0.16 * pulse;
      ilsU.gsMat.opacity = 0.20 * pulse;
    }
    if (shot.set === "lab") {
      labU.beaconMat.emissiveIntensity = Math.sin(t * 3.2) > 0.3 ? 3.4 : 0.25;
    }
    if (shot.set === "cheese") {
      const k = smooth(u);
      cheeseU.slabs.forEach((s, i) => {
        s.rotation.y = cheeseU.offsets[i] * (1 - k);
      });
      cheeseU.laserMat.opacity = 0.12 + 0.8 * k;
      cheeseU.laserGlowMat.opacity = 0.08 + 0.55 * k;
    }
  }

  return { sets, jet, animate };
}
