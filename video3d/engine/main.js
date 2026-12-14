import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { createAviation, makeDaySky } from "./aviation.js";

// ---------------------------------------------------------------------------
// Deterministic helpers (seeded; no wall-clock, no Math.random)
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
const tickers = []; // fns(t) run inside renderAt (deterministic animation)

// ---------------------------------------------------------------------------
// Renderer / scene / camera
// ---------------------------------------------------------------------------
const q = new URLSearchParams(location.search);
const W = parseInt(q.get("w") || "1280", 10);
const H = parseInt(q.get("h") || "720", 10);
const FPS = parseInt(q.get("fps") || "24", 10);
const FAST = q.get("fast") === "1"; // long-render mode: single-pass render, no composer/bloom

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.38;
document.getElementById("app").appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9a7f8c, 0.0052);
const camera = new THREE.PerspectiveCamera(48, W / H, 0.1, 600);

// ---------------------------------------------------------------------------
// Canvas textures (procedural, seeded)
// ---------------------------------------------------------------------------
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
    const v = rng();
    g.fillStyle = v > 0.5 ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.55)";
    g.globalAlpha = alpha * rng();
    g.fillRect(rng() * w, rng() * h, size, size);
  }
  g.globalAlpha = 1;
}

// Golden-hour equirect sky (sun low in the west) -> PMREM + background
function skyTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, "#24355e");
    grad.addColorStop(0.34, "#4d5f92");
    grad.addColorStop(0.48, "#9a7a96");
    grad.addColorStop(0.575, "#f0a35e");
    grad.addColorStop(0.615, "#ffd9a0");
    grad.addColorStop(0.65, "#7a5540");
    grad.addColorStop(0.75, "#241d18");
    grad.addColorStop(1.0, "#120e0c");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // sun glow
    const sx = w * 0.70, sy = h * 0.612;
    const sun = g.createRadialGradient(sx, sy, 3, sx, sy, 230);
    sun.addColorStop(0, "rgba(255,230,180,1)");
    sun.addColorStop(0.18, "rgba(255,196,120,0.75)");
    sun.addColorStop(0.55, "rgba(255,160,90,0.28)");
    sun.addColorStop(1, "rgba(255,150,70,0)");
    g.fillStyle = sun; g.fillRect(0, 0, w, h);
    // soft cloud bands
    const rng = mulberry32(31);
    for (let i = 0; i < 26; i++) {
      const cx = rng() * w, cy = h * (0.30 + rng() * 0.27), cw = 90 + rng() * 240, ch = 6 + rng() * 13;
      const cg = g.createRadialGradient(cx, cy, 2, cx, cy, cw);
      const dark = rng() > 0.45;
      cg.addColorStop(0, dark ? "rgba(52,44,74,0.42)" : "rgba(255,190,150,0.30)");
      cg.addColorStop(1, "rgba(0,0,0,0)");
      g.save(); g.translate(cx, cy); g.scale(1, ch / cw); g.translate(-cx, -cy);
      g.fillStyle = cg; g.beginPath(); g.arc(cx, cy, cw, 0, 7); g.fill(); g.restore();
    }
    // faint early stars up top
    g.fillStyle = "#fff";
    for (let i = 0; i < 140; i++) {
      g.globalAlpha = 0.2 + rng() * 0.5;
      g.fillRect(rng() * w, rng() * h * 0.26, 1.3, 1.3);
    }
    g.globalAlpha = 1;
  });
}
const duskSky = skyTexture();
{
  const sky = duskSky;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.background = sky;
  scene.environmentIntensity = 0.85;
}
const SKIES = { dusk: duskSky, day: makeDaySky(), dark: new THREE.Color(0x0a0f18), diagram: new THREE.Color(0x0b1220) };

// --- Building facade: wall + spandrel + framed windows; aligned emissive ---
function facadeTextures(seed, base, litRatio) {
  const Wc = 512, Hc = 1024, cols = 10, rows = 22;
  const rng = mulberry32(seed);
  // decide every window first (map + emissive share this grid exactly)
  const grid = [];
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const lit = rng() < litRatio;
    const warm = rng() > 0.22;
    const bright = 0.45 + rng() * 0.55;
    const blinds = rng() < 0.30;
    const tone = rng();
    grid.push({ x, y, lit, warm, bright, blinds, tone });
  }
  const cw = Wc / cols, ch = Hc / rows;
  const win = (g, cell, fill) => {
    const x0 = cell.x * cw + cw * 0.16, y0 = cell.y * ch + ch * 0.20;
    const ww = cw * 0.68, wh = ch * 0.56;
    g.fillStyle = fill; g.fillRect(x0, y0, ww, wh);
    return [x0, y0, ww, wh];
  };
  const map = canvasTex(Wc, Hc, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, Wc, Hc);
    speckle(g, Wc, Hc, mulberry32(seed + 7), 5200, 0.15, 3);
    // vertical grime streaks
    const r3 = mulberry32(seed + 13);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = "rgba(0,0,0,0.10)";
      g.globalAlpha = 0.2 + r3() * 0.5;
      g.fillRect(r3() * Wc, r3() * Hc * 0.5, 2 + r3() * 5, 120 + r3() * 320);
    }
    g.globalAlpha = 1;
    for (const cell of grid) {
      // spandrel panel below window (slightly darker than wall)
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(cell.x * cw + cw * 0.10, cell.y * ch + ch * 0.78, cw * 0.80, ch * 0.16);
      // floor slab line
      g.fillStyle = "rgba(255,255,255,0.07)";
      g.fillRect(0, cell.y * ch, Wc, 2);
      // frame
      const x0 = cell.x * cw + cw * 0.13, y0 = cell.y * ch + ch * 0.17, ww = cw * 0.74, wh = ch * 0.62;
      g.fillStyle = "#12161e"; g.fillRect(x0, y0, ww, wh);
      // glass
      const gx = x0 + 3, gy = y0 + 3, gw = ww - 6, gh = wh - 6;
      if (cell.lit) {
        const colsWarm = ["#ffdfae", "#ffd08a", "#ffe9bf", "#f5cf8e"];
        const gc = cell.warm ? colsWarm[Math.floor(cell.tone * 4) % 4] : "#d7e6f5";
        const grad = g.createLinearGradient(gx, gy, gx, gy + gh);
        grad.addColorStop(0, gc);
        grad.addColorStop(1, cell.warm ? "#c98f4e" : "#8fa9c4");
        g.fillStyle = grad; g.fillRect(gx, gy, gw, gh);
        if (cell.blinds) { // half blinds shadow
          g.fillStyle = "rgba(60,40,20,0.45)";
          g.fillRect(gx, gy, gw, gh * 0.45);
        }
        // curtain / interior figure hints
        g.fillStyle = "rgba(70,45,20,0.35)";
        g.fillRect(gx + gw * (cell.tone * 0.6), gy + gh * 0.45, gw * 0.22, gh * 0.55);
      } else {
        const grad = g.createLinearGradient(gx, gy, gx + gw, gy + gh);
        grad.addColorStop(0, "#57677f");
        grad.addColorStop(0.45, "#2c3648");
        grad.addColorStop(1, "#1d2534");
        g.fillStyle = grad; g.fillRect(gx, gy, gw, gh);
        // sky reflection streak
        g.fillStyle = "rgba(200,215,240,0.18)";
        g.beginPath();
        g.moveTo(gx + gw * 0.15, gy); g.lineTo(gx + gw * 0.45, gy);
        g.lineTo(gx + gw * 0.25, gy + gh); g.lineTo(gx + gw * 0.02, gy + gh);
        g.closePath(); g.fill();
      }
      // centre mullion
      g.fillStyle = "#12161e";
      g.fillRect(gx + gw / 2 - 1.5, gy, 3, gh);
    }
  });
  const emissive = canvasTex(Wc, Hc, (g) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, Wc, Hc);
    for (const cell of grid) {
      if (!cell.lit) continue;
      const x0 = cell.x * cw + cw * 0.16 + 3, y0 = cell.y * ch + ch * 0.20 + 3;
      const ww = cw * 0.68 - 6, wh = ch * 0.56 - 6;
      const b = cell.bright;
      g.fillStyle = cell.warm
        ? `rgb(${Math.round(255 * b)},${Math.round(190 * b)},${Math.round(110 * b)})`
        : `rgb(${Math.round(190 * b)},${Math.round(215 * b)},${Math.round(255 * b)})`;
      g.fillRect(x0, y0, ww, wh * (cell.blinds ? 0.55 : 1));
    }
  });
  return { map, emissive };
}

// Warm glass lobby frontage
function lobbyTexture() {
  return canvasTex(512, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#e8b478"); grad.addColorStop(0.6, "#b57f45"); grad.addColorStop(1, "#6e4f2e");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const rng = mulberry32(88);
    // interior silhouettes: columns, desk, planters
    g.fillStyle = "rgba(40,26,14,0.75)";
    for (let i = 0; i < 7; i++) g.fillRect(30 + i * 70 + rng() * 10, 0, 10, h);
    g.fillRect(150, h * 0.66, 210, 16); g.fillRect(170, h * 0.66 + 16, 14, 40); g.fillRect(320, h * 0.66 + 16, 14, 40);
    g.fillStyle = "rgba(30,20,10,0.85)";
    g.beginPath(); g.arc(420, h * 0.55, 26, 0, 7); g.fill();
    g.fillRect(414, h * 0.55, 12, 60);
    // mullions + top beam
    g.fillStyle = "#1a1d24";
    for (let x = 0; x <= w; x += 64) g.fillRect(x - 3, 0, 6, h);
    g.fillRect(0, 0, w, 12); g.fillRect(0, h - 10, w, 10);
    g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(0, 14, w, 22);
  });
}

function pavementTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    const rng = mulberry32(17);
    g.fillStyle = "#7e7a74"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 7000, 0.30, 2);
    // slab joints (2x2 slabs per tile)
    g.fillStyle = "rgba(20,18,16,0.85)";
    g.fillRect(0, h / 2 - 2, w, 4); g.fillRect(w / 2 - 2, 0, 4, h);
    g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
    // stains
    for (let i = 0; i < 9; i++) {
      const cx = rng() * w, cy = rng() * h, r = 24 + rng() * 70;
      const rg = g.createRadialGradient(cx, cy, 2, cx, cy, r);
      rg.addColorStop(0, "rgba(30,28,26,0.20)"); rg.addColorStop(1, "rgba(30,28,26,0)");
      g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    }
    // slab tone variation
    g.fillStyle = "rgba(255,255,255,0.05)"; g.fillRect(0, 0, w / 2, h / 2);
    g.fillStyle = "rgba(0,0,0,0.05)"; g.fillRect(w / 2, h / 2, w / 2, h / 2);
  }, { repeat: [52, 52] });
}

function roadTextures() {
  const draw = (rough) => (g, w, h) => {
    const rng = mulberry32(23);
    g.fillStyle = rough ? "#b4b4b4" : "#34343b"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 4500, 0.16, 2);
    if (rough) {
      // wet patches = smoother (darker in roughness map) -> env/lamp sheen
      for (let i = 0; i < 12; i++) {
        const cx = rng() * w, cy = rng() * h, r = 30 + rng() * 90;
        const rg = g.createRadialGradient(cx, cy, 2, cx, cy, r);
        rg.addColorStop(0, "rgba(40,40,40,0.85)"); rg.addColorStop(1, "rgba(40,40,40,0)");
        g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      }
    } else {
      // worn lane markings: edge lines + centre dash (tile repeats along road)
      g.fillStyle = "rgba(225,225,220,0.85)"; g.fillRect(14, 0, 5, h); g.fillRect(w - 19, 0, 5, h);
      g.fillStyle = "rgba(212,175,85,0.9)"; g.fillRect(w / 2 - 4, h * 0.08, 8, h * 0.34);
      // wear: erase speckles over paint
      speckle(g, w, h, mulberry32(29), 2600, 0.5, 3);
    }
  };
  return {
    map: canvasTex(256, 512, draw(false), { repeat: [1, 26] }),
    roughnessMap: canvasTex(256, 512, draw(true), { linear: true, repeat: [1, 26] }),
  };
}

function glowSprite(scale = 1.7, opacity = 0.4) {
  const tex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,214,150,0.9)");
    gr.addColorStop(0.35, "rgba(255,185,105,0.30)");
    gr.addColorStop(1, "rgba(255,170,90,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, opacity, blending: THREE.AdditiveBlending,
  }));
  s.scale.set(scale, scale, 1);
  return s;
}
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

// ---------------------------------------------------------------------------
// Lighting: low warm sun (key, shadow) / sky-ground fill / cool east fill
// ---------------------------------------------------------------------------
const sun = new THREE.DirectionalLight(0xffbe82, 3.4);
sun.position.set(-42, 17, -16);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);
sun.target.position.set(0, 0, -6);

const hemiFill = new THREE.HemisphereLight(0x93a7d4, 0x4a3826, 0.95);
scene.add(hemiFill);
const eastFill = new THREE.DirectionalLight(0xa8bedd, 0.8);
eastFill.position.set(35, 14, 28);
scene.add(eastFill);

// ---------------------------------------------------------------------------
// Detailed car (local axes: width X, height Y, front -Z)
// ---------------------------------------------------------------------------
function buildCar(paintColor, headlightsOn) {
  const car = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: paintColor, metalness: 0.55, roughness: 0.32,
    clearcoat: 1.0, clearcoatRoughness: 0.12, envMapIntensity: 1.15,
  });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.7, metalness: 0.3 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2b3a4e, metalness: 0.65, roughness: 0.16, envMapIntensity: 1.5,
    emissive: 0x16222f, emissiveIntensity: 0.5,
  });

  const body = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.62, 4.5, 4, 0.17), paint));
  body.position.y = 0.62; car.add(body);
  const nose = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.42, 1.0, 4, 0.16), paint));
  nose.position.set(0, 0.55, -2.15); car.add(nose);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.16, 4.54), darkTrim);
  skirt.position.y = 0.27; car.add(skirt);
  // painted shoulder under the glasshouse so cabin/body read as one shell
  const shoulder = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.20, 2.38, 3, 0.08), paint));
  shoulder.position.set(0, 0.92, 0.18); car.add(shoulder);
  const cabin = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.58, 0.50, 2.16, 4, 0.13), glassMat));
  cabin.position.set(0, 1.16, 0.20); car.add(cabin);
  const roof = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.09, 1.38, 3, 0.04), paint));
  roof.position.set(0, 1.42, 0.22); car.add(roof);
  // door seams + handles on both flanks
  for (const sx of [-1, 1]) {
    for (const dz of [-0.62, 0.02, 0.68]) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.52, 0.035), darkTrim);
      seam.position.set(sx * 0.945, 0.66, dz); car.add(seam);
    }
    for (const dz of [-0.38, 0.28]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 0.24),
        new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.9, roughness: 0.3 }));
      h.position.set(sx * 0.95, 0.84, dz); car.add(h);
    }
  }
  const bumperF = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.84, 0.30, 0.38, 3, 0.10), paint));
  bumperF.position.set(0, 0.40, -2.42); car.add(bumperF);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.52), darkTrim);
  splitter.position.set(0, 0.20, -2.48); car.add(splitter);

  // grille + lights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.06), darkTrim);
  grille.position.set(0, 0.52, -2.64); car.add(grille);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x333026, emissive: headlightsOn ? 0xffe9bd : 0x555044,
    emissiveIntensity: headlightsOn ? 2.2 : 0.5, roughness: 0.3,
  });
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new RoundedBoxGeometry(0.40, 0.12, 0.07, 2, 0.03), headMat);
    hl.position.set(sx * 0.62, 0.72, -2.63); car.add(hl);
    const tail = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.13, 0.06, 2, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x2a0505, emissive: 0xff2a22, emissiveIntensity: headlightsOn ? 2.6 : 0.7 }));
    tail.position.set(sx * 0.6, 0.78, 2.26); car.add(tail);
    // mirror head tucked at the cabin front corner
    const mir = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.14, 0.22, 2, 0.04), paint));
    mir.position.set(sx * 0.94, 1.02, -0.92); car.add(mir);
    // spot pool on road when headlights on
    if (headlightsOn) {
      const spot = new THREE.SpotLight(0xffe2b0, 70, 26, 0.5, 0.7, 1.6);
      spot.position.set(sx * 0.62, 0.72, -2.6);
      spot.target.position.set(sx * 0.9, 0.1, -13);
      car.add(spot); car.add(spot.target);
    }
  }
  // rear plate
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.5 }));
  plate.position.set(0, 0.58, 2.27); car.add(plate);

  // wheels: tire + rim + spokes, dark arch discs behind
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.95, roughness: 0.28 });
  const archMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0c });
  const buildWheel = (x, z) => {
    const wg = new THREE.Group();
    const arch = new THREE.Mesh(new THREE.CircleGeometry(0.47, 24), archMat);
    arch.position.set(x > 0 ? 0.945 : -0.945, 0.42, z);
    if (x < 0) arch.rotation.y = Math.PI;
    car.add(arch);
    // hollow tyre (torus) so the rim face is actually visible from the side
    const tire = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.105, 14, 30), tireMat));
    tire.rotation.y = Math.PI / 2; wg.add(tire);
    const rimDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0x2c2f34, metalness: 0.7, roughness: 0.45 }));
    rimDisc.rotation.z = Math.PI / 2; wg.add(rimDisc);
    const spokeMat = new THREE.MeshStandardMaterial({ color: 0x8f959e, metalness: 0.85, roughness: 0.42 });
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.35, 0.055), spokeMat);
      spoke.rotation.x = (i / 3) * Math.PI + 0.3;
      wg.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 12), rimMat);
    hub.rotation.z = Math.PI / 2; wg.add(hub);
    wg.position.set(x, 0.37, z);
    car.add(wg);
  };
  buildWheel(0.88, -1.55); buildWheel(-0.88, -1.55);
  buildWheel(0.88, 1.55); buildWheel(-0.88, 1.55);
  return car;
}

// ---------------------------------------------------------------------------
// Tree (planter + tapered trunk + branches + displaced foliage blobs)
// ---------------------------------------------------------------------------
function buildTree(seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x77726c, roughness: 0.9 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x2e2118, roughness: 1 });
  const planter = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.55, 1.7, 2, 0.05), concrete));
  planter.position.y = 0.275; g.add(planter);
  const soilTop = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), soil);
  soilTop.rotation.x = -Math.PI / 2; soilTop.position.y = 0.556; g.add(soilTop);

  const bark = new THREE.MeshStandardMaterial({ color: 0x453322, roughness: 1 });
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.20, 2.9, 10), bark));
  trunk.position.y = 0.55 + 1.45; trunk.rotation.z = (rng() - 0.5) * 0.10; g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const br = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 1.7, 7), bark));
    const a = rng() * Math.PI * 2;
    br.position.set(Math.cos(a) * 0.5, 3.1 + rng() * 0.7, Math.sin(a) * 0.5);
    br.rotation.set(Math.sin(a) * 0.85, 0, Math.cos(a) * 0.85);
    g.add(br);
  }
  const leafMats = [0x2c3f22, 0x35482a, 0x24351e].map((c) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 }));
  for (let i = 0; i < 9; i++) {
    const geo = new THREE.SphereGeometry(0.45 + rng() * 0.35, 12, 9);
    const pos = geo.attributes.position;
    const jr = mulberry32(seed + i * 31);
    for (let v = 0; v < pos.count; v++) {
      const d = 1 + (jr() - 0.5) * 0.5;
      pos.setXYZ(v, pos.getX(v) * d, pos.getY(v) * d * 0.82, pos.getZ(v) * d);
    }
    geo.computeVertexNormals();
    const blob = shadowed(new THREE.Mesh(geo, leafMats[i % 3]));
    const a = rng() * Math.PI * 2, r = rng() * 0.9;
    blob.position.set(Math.cos(a) * r, 3.2 + rng() * 0.9, Math.sin(a) * r);
    blob.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    blob.scale.set(1 + (rng() - 0.5) * 0.4, 0.8 + (rng() - 0.5) * 0.3, 1 + (rng() - 0.5) * 0.4);
    g.add(blob);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Set: golden-hour city block with plaza, hero building, detailed cars
// ---------------------------------------------------------------------------
const CAR_POS = [2.7, 0, -3];
function buildCity() {
  const g = new THREE.Group();
  const rng = mulberry32(2026);

  // ground pavement
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ map: pavementTexture(), color: 0xffffff, roughness: 0.92, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  g.add(ground);

  // wet asphalt road
  const rt2 = roadTextures();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 220),
    new THREE.MeshStandardMaterial({ map: rt2.map, roughnessMap: rt2.roughnessMap, color: 0xffffff, roughness: 1.0, metalness: 0.08, envMapIntensity: 0.9 })
  );
  road.rotation.x = -Math.PI / 2; road.position.y = 0.015; road.receiveShadow = true;
  g.add(road);

  // raised sidewalks
  const walkMat = new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 0.95 });
  for (const sx of [-1, 1]) {
    const walk = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 160), walkMat));
    walk.position.set(sx * 5.9, 0.07, 0);
    g.add(walk);
  }

  // plaza slab + reflecting pool (west side, in front of hero building)
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(15, 0.12, 20),
    new THREE.MeshStandardMaterial({ color: 0xb5aea2, roughness: 0.85 }));
  plaza.position.set(-14.5, 0.06, -16); plaza.receiveShadow = true;
  g.add(plaza);
  const poolStone = new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.8 });
  for (const [bw, bd, bx, bz] of [[9.8, 0.35, -13.5, -11.75], [9.8, 0.35, -13.5, -7.25], [0.35, 4.8, -18.4, -9.5], [0.35, 4.8, -8.6, -9.5]]) {
    const edge = shadowed(new THREE.Mesh(new THREE.BoxGeometry(bw, 0.22, bd), poolStone));
    edge.position.set(bx, 0.17, bz); g.add(edge);
  }
  const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 4.3),
    new THREE.MeshStandardMaterial({ color: 0x3d5069, metalness: 0.92, roughness: 0.06, envMapIntensity: 2.1 }));
  poolWater.rotation.x = -Math.PI / 2; poolWater.position.set(-13.5, 0.17, -9.5);
  g.add(poolWater);

  // --- buildings ---
  const facades = [
    facadeTextures(11, "#6b655e", 0.34),
    facadeTextures(23, "#565e6c", 0.24),
    facadeTextures(37, "#716354", 0.40),
    facadeTextures(53, "#4b535f", 0.20),
  ];
  const facadeMats = facades.map((f) => new THREE.MeshStandardMaterial({
    map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.0,
    roughness: 0.85, metalness: 0.06,
  }));
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x23211e, roughness: 1 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x5d594f, roughness: 0.95 });
  const lobbyMat = new THREE.MeshStandardMaterial({
    map: lobbyTexture(), emissiveMap: lobbyTexture(), emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.4, metalness: 0.2,
  });
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  function addBuilding(x, z, w, d, hgt, fi) {
    const grp = new THREE.Group();
    const side = facadeMats[fi % facadeMats.length];
    const tower = shadowed(new THREE.Mesh(boxGeo, [side, side, roofMat, roofMat, side, side]));
    tower.scale.set(w, hgt, d); tower.position.y = hgt / 2;
    grp.add(tower);
    // parapet cap
    const cap = shadowed(new THREE.Mesh(boxGeo, concreteMat));
    cap.scale.set(w + 0.18, 0.22, d + 0.18); cap.position.y = hgt + 0.11;
    grp.add(cap);
    // setback for tall towers
    if (hgt > 15) {
      const sw = w * 0.68, sd = d * 0.68, sh = hgt * 0.22;
      const setback = shadowed(new THREE.Mesh(boxGeo, [side, side, roofMat, roofMat, side, side]));
      setback.scale.set(sw, sh, sd); setback.position.y = hgt + sh / 2 + 0.3;
      grp.add(setback);
      const cap2 = shadowed(new THREE.Mesh(boxGeo, concreteMat));
      cap2.scale.set(sw + 0.2, 0.3, sd + 0.2); cap2.position.y = hgt + sh + 0.45;
      grp.add(cap2);
    }
    // glowing lobby base (front face +z local; rotated by caller if needed)
    const lobby = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, 3.2), lobbyMat);
    lobby.position.set(0, 1.6, d / 2 + 0.03);
    grp.add(lobby);
    grp.position.set(x, 0, z);
    g.add(grp);
    return grp;
  }

  // hero tower with setback + rooftop props + canopy (plaza side)
  const hero = addBuilding(-15, -17, 12, 9, 21, 0);
  hero.rotation.y = Math.PI / 2; // lobby faces the plaza/road (east)
  const tank = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 14),
    new THREE.MeshStandardMaterial({ color: 0x5c564e, roughness: 0.9 })));
  tank.position.set(-17.5, 22.4, -19.5); g.add(tank);
  const warnMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff3524, emissiveIntensity: 0.4 });
  const warn = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), warnMat);
  warn.position.set(-15, 22.1, -17); g.add(warn);
  tickers.push((t) => { warnMat.emissiveIntensity = (Math.sin(t * 2.4) > 0.4) ? 3.2 : 0.15; });
  // canopy slab over lobby: horizontal slab on slim columns (east face x=-10.5)
  const colMat = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.45, metalness: 0.7 });
  for (const cz of [-20.4, -17, -13.6]) {
    const col = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.4, 10), colMat));
    col.position.set(-8.7, 1.7, cz); g.add(col);
  }
  const canopyTop = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 8.6), concreteMat));
  canopyTop.position.set(-9.4, 3.48, -17); g.add(canopyTop);
  const canopyGlow = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 8.2),
    new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: 0xffc98a, emissiveIntensity: 1.6 }));
  canopyGlow.position.set(-9.4, 3.38, -17); g.add(canopyGlow);

  // surrounding blocks (road corridor + plaza kept clear)
  for (let i = 0; i < 46; i++) {
    const sideSign = rng() > 0.5 ? 1 : -1;
    const x = sideSign * (10.5 + rng() * 52);
    const z = -75 + rng() * 140;
    if (x < -6 && x > -24 && z < -5 && z > -27) continue; // plaza/hero
    const w = 6 + rng() * 7, d = 6 + rng() * 7;
    const hgt = Math.max(6, (5 + rng() * 17) * (1 - Math.abs(z) / 220));
    const b = addBuilding(x, z, w, d, hgt, Math.floor(rng() * 4));
    if (rng() > 0.75) b.rotation.y = Math.PI / 2;
  }
  // distant skyline silhouettes (dim facades, haze does the rest)
  const silMat = new THREE.MeshStandardMaterial({
    emissiveMap: facades[3].emissive, emissive: 0xffe9c4, emissiveIntensity: 0.5,
    color: 0x77808f, roughness: 1,
  });
  for (let i = 0; i < 14; i++) {
    const x = -86 + i * 14 + (rng() - 0.5) * 5;
    const hgt = 10 + rng() * 17;
    const m = new THREE.Mesh(boxGeo, silMat);
    m.scale.set(9, hgt, 8); m.position.set(x, hgt / 2, -122 - rng() * 18);
    g.add(m);
  }
  // extra SW quadrant blocks so the foreground is never an empty void
  for (let i = 0; i < 7; i++) {
    const x = -16 - rng() * 26;
    const z = 4 + rng() * 30;
    addBuilding(x, z, 6 + rng() * 6, 6 + rng() * 6, Math.max(6, 6 + rng() * 11), Math.floor(rng() * 4));
  }

  // --- street lamps (tapered pole, arm, head, glow, 2 real point lights) ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.75 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffc27a, emissiveIntensity: 3.4 });
  const lampZ = [-32, -22, -12, -2, 8, 18, 28];
  lampZ.forEach((z, i) => {
    const sx = i % 2 ? 1 : -1;
    const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.10, 5.0, 10), poleMat));
    pole.position.set(sx * 6.9, 2.5 + 0.14, z); g.add(pole);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 8), poleMat);
    arm.rotation.z = Math.PI / 2 - 0.18;
    arm.position.set(sx * 6.15, 4.85, z); g.add(arm);
    const head = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.14, 0.26, 2, 0.05), poleMat);
    head.position.set(sx * 5.4, 4.95, z); g.add(head);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.18), bulbMat);
    bulb.position.set(sx * 5.4, 4.87, z); g.add(bulb);
    const glow = glowSprite(1.9, 0.34);
    glow.position.set(sx * 5.4, 4.8, z); g.add(glow);
    if (z === -12 || z === -2) {
      const pl = new THREE.PointLight(0xffb877, 26, 22, 2);
      pl.position.set(sx * 5.4, 4.7, z); g.add(pl);
    }
  });

  // --- trees in planters along sidewalk + plaza ---
  const treeSpots = [
    [7.4, -18], [-7.4, -6], [7.4, 13], [-7.4, 14], [7.4, 24],
    [-10.5, -24], [-19, -8.5], [-19.5, -25],
  ];
  treeSpots.forEach(([x, z], i) => {
    const tr = buildTree(400 + i * 17);
    tr.position.set(x, 0, z);
    tr.rotation.y = i * 1.3;
    g.add(tr);
  });

  // bollards along plaza edge
  const bollMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.35 });
  for (let i = 0; i < 7; i++) {
    const b = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.85, 12), bollMat));
    b.position.set(-6.2, 0.42, -24 + i * 2.6); g.add(b);
  }
  // benches facing the pool
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5638, roughness: 0.85 });
  for (const bz of [-12.5, -10.6]) {
    const bench = new THREE.Group();
    for (let s = 0; s < 3; s++) {
      const slat = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 2.2), woodMat));
      slat.position.set(-0.18 + s * 0.18, 0.46, 0); bench.add(slat);
    }
    for (const lx of [-0.2, 0.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 2.0), poleMat);
      leg.position.set(lx, 0.23, 0); bench.add(leg);
    }
    bench.position.set(-10.6, 0.12, bz);
    bench.rotation.y = Math.PI / 2;
    g.add(bench);
  }

  // traffic light (green) at NE corner
  const tl = new THREE.Group();
  const tlPole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 5.2, 10), poleMat));
  tlPole.position.y = 2.6; tl.add(tlPole);
  const tlArm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), poleMat);
  tlArm.rotation.z = Math.PI / 2; tlArm.position.set(-1.6, 5.1, 0); tl.add(tlArm);
  const tlBox = new THREE.Mesh(new RoundedBoxGeometry(0.34, 1.0, 0.3, 2, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.6 }));
  tlBox.position.set(-3.2, 4.55, 0); tl.add(tlBox);
  const lampCols = [0x551111, 0x554411, 0x2aff66];
  lampCols.forEach((c, i) => {
    const on = i === 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.105, 16),
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: on ? 3.2 : 0.25 }));
    disc.position.set(-3.2, 4.88 - i * 0.33, 0.16);
    tl.add(disc);
  });
  tl.position.set(6.4, 0.14, -15);
  tl.rotation.y = Math.PI; // arm reaches west over road, lights face south traffic
  g.add(tl);

  // blue road sign
  const signPole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 8), poleMat));
  signPole.position.set(6.9, 1.5, -10); g.add(signPole);
  const sign = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.7, 0.05, 2, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x1d4e9e, roughness: 0.4, metalness: 0.3, emissive: 0x0d2a55, emissiveIntensity: 0.7 }));
  sign.position.set(6.9, 2.7, -10); sign.rotation.y = -0.3; g.add(sign);

  // --- cars: detailed hero car (headlights on) + second car ---
  const heroCar = buildCar(0x6e231c, true);
  heroCar.position.set(CAR_POS[0], 0.02, CAR_POS[2]);
  heroCar.rotation.y = Math.PI + 0.10; // front (headlights) faces south, toward camera side
  g.add(heroCar);
  const car2 = buildCar(0x2e4a68, false);
  car2.position.set(-2.7, 0.02, 9);
  car2.rotation.y = Math.PI - 0.04;
  g.add(car2);
  const car3 = buildCar(0x3d434b, false);
  car3.position.set(2.7, 0.02, -26);
  g.add(car3);

  return g;
}

const sets = { city: buildCity() };
const aviation = createAviation();
Object.assign(sets, aviation.sets);
for (const k in sets) scene.add(sets[k]);
scene.add(aviation.jet);
const FOG_DEFAULTS = {
  city: [0.0052, 0x9a7f8c], mumbai: [0.0022, 0xcbb59d], sky: [0.0012, 0xc3cfdd],
  baramati: [0.0075, 0xcbb59d], ils: [0.0012, 0x0b1220], lab: [0.0012, 0x0a0f18], cheese: [0.0012, 0x0a0f18],
};
function renderFrame() {
  if (FAST) renderer.render(scene, camera);
  else composer.render();
}

// ---------------------------------------------------------------------------
// Post: restrained bloom -> OutputPass (ACES) -> subtle grain + vignette
// ---------------------------------------------------------------------------
const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.26, 0.5, 0.88));
composer.addPass(new OutputPass());
const grainPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uFrame: { value: 0 }, uAmt: { value: 0.018 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uFrame; uniform float uAmt; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uFrame * 17.31) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float n = hash(floor(vUv * vec2(640.0, 360.0))) - 0.5;
      c.rgb += n * uAmt;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - dot(d, d) * 0.34;
      gl_FragColor = c;
    }`,
});
composer.addPass(grainPass);

// ---------------------------------------------------------------------------
// Camera moves (9) — pure function of u in [0,1]
// ---------------------------------------------------------------------------
function camPose(move, u, focus, dist, t) {
  const f = new THREE.Vector3(focus[0], focus[1], focus[2]);
  const e = smooth(u);
  let pos, tgt = f.clone();
  switch (move) {
    case "crane-down":
      pos = new THREE.Vector3(f.x + dist * 0.55, lerp(dist * 0.85, dist * 0.22, e), f.z + dist * 0.95);
      break;
    case "low-hero":
      pos = new THREE.Vector3(f.x + lerp(dist * 0.72, dist * 0.48, e), 0.75, f.z + lerp(dist * 1.05, dist * 0.78, e));
      break;
    case "top-down":
      pos = new THREE.Vector3(f.x + dist * 0.25, lerp(dist * 1.45, dist * 1.1, e), f.z + dist * 0.45);
      break;
    case "macro-dolly-in":
      pos = new THREE.Vector3(f.x + dist * 0.3, f.y + 0.6, f.z + lerp(dist * 0.85, dist * 0.3, e));
      break;
    case "tracking-side":
      // Drive-by profile dolly: camera travels along Z beside the focus (road runs along Z).
      pos = new THREE.Vector3(f.x + dist * 0.88, f.y + 0.75, lerp(f.z + dist * 0.95, f.z - dist * 0.95, e));
      tgt.set(f.x - dist * 0.06, f.y, lerp(f.z + dist * 0.4, f.z - dist * 0.4, e));
      break;
    case "pull-back":
      pos = new THREE.Vector3(f.x + dist * 0.4, lerp(dist * 0.18, dist * 0.55, e), f.z + lerp(dist * 0.45, dist * 1.5, e));
      break;
    case "slow-orbit":
      { const a = 0.30 + 0.48 * e;
        pos = new THREE.Vector3(f.x + Math.sin(a) * dist, f.y + lerp(dist * 0.16, dist * 0.40, e), f.z + Math.cos(a) * dist); }
      break;
    case "portrait-push":
      pos = new THREE.Vector3(f.x + dist * 0.18, f.y + 0.4, f.z + lerp(dist * 0.62, dist * 0.34, e));
      break;
    case "water-glide":
      pos = new THREE.Vector3(f.x + Math.sin(t * 0.35) * 0.6, 0.55 + Math.sin(t * 1.4) * 0.05, f.z + lerp(dist * 1.1, dist * 0.35, e));
      tgt.y = 1.2;
      break;
    default:
      pos = new THREE.Vector3(f.x + dist * 0.55, lerp(dist * 0.85, dist * 0.22, e), f.z + dist * 0.95);
  }
  return { pos, tgt };
}

// ---------------------------------------------------------------------------
// Shots + deterministic renderAt(t)
// ---------------------------------------------------------------------------
const SHOTS = window.SHOTS || [];
const capEl = document.getElementById("caption");
const capMain = capEl.querySelector(".main");
const capSub = capEl.querySelector(".sub");
const dateEl = document.getElementById("date");

function renderAt(t) {
  if (!SHOTS.length) { renderFrame(); return; }
  let shot = SHOTS[SHOTS.length - 1];
  for (const s of SHOTS) { if (t >= s.t0 && t < s.t1) { shot = s; break; } }
  const dur = Math.max(0.0001, shot.t1 - shot.t0);
  const u = clamp01((t - shot.t0) / dur);

  for (const k in sets) sets[k].visible = (k === shot.set);
  for (const fn of tickers) fn(t);

  // aviation set animation + jet visibility + per-shot sky/fog/lighting mood
  if (shot.set && aviation.sets[shot.set]) aviation.animate(shot, u, t);
  aviation.jet.visible = !!shot.jet;
  const darkStage = shot.sky === "dark" || shot.sky === "diagram" || shot.set === "lab" || shot.set === "ils" || shot.set === "cheese";
  sun.intensity = darkStage ? 0.32 : 3.4;
  hemiFill.intensity = darkStage ? 0.58 : 0.95;
  eastFill.intensity = darkStage ? 0.22 : 0.8;
  const skyName = shot.sky || (darkStage ? "dark" : (shot.set === "mumbai" || shot.set === "sky") ? "day" : "dusk");
  const bg = SKIES[skyName];
  if (bg && scene.background !== bg) scene.background = bg;
  const fogDef = FOG_DEFAULTS[shot.set] || FOG_DEFAULTS.city;
  scene.fog.density = shot.fogD !== undefined ? shot.fogD : fogDef[0];
  scene.fog.color.setHex(shot.fogC !== undefined ? shot.fogC : fogDef[1]);

  const { pos, tgt } = camPose(shot.cam || "crane-down", u, shot.focus || [0, 2, 0], shot.dist || 24, t);
  camera.position.copy(pos);
  camera.lookAt(tgt);

  const fade = smooth(u / 0.12) * smooth((1 - u) / 0.12);
  if (shot.text || shot.sub) {
    if (capMain.textContent !== (shot.text || "")) capMain.textContent = shot.text || "";
    if (capSub.textContent !== (shot.sub || "")) capSub.textContent = shot.sub || "";
    capEl.style.opacity = String(fade);
  } else capEl.style.opacity = "0";
  if (shot.date) {
    if (dateEl.textContent !== shot.date) dateEl.textContent = shot.date;
    dateEl.style.opacity = String(fade);
  } else dateEl.style.opacity = "0";

  grainPass.uniforms.uFrame.value = Math.floor(t * FPS);
  renderFrame();
}
window.renderAt = renderAt;

document.fonts.ready.then(() => { renderAt(0); window.__ready = true; });
