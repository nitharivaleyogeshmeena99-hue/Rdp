import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// ---------------------------------------------------------------------------
// Deterministic helpers (seeded, no wall-clock, no Math.random)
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

// ---------------------------------------------------------------------------
// Renderer / scene / camera
// ---------------------------------------------------------------------------
const q = new URLSearchParams(location.search);
const W = parseInt(q.get("w") || "1280", 10);
const H = parseInt(q.get("h") || "720", 10);
const FPS = parseInt(q.get("fps") || "30", 10);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
document.getElementById("app").appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x232c44, 0.010);
const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 600);

// ---------------------------------------------------------------------------
// Procedural textures (canvas) — no external downloads required
// ---------------------------------------------------------------------------
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  t.anisotropy = 4;
  return t;
}

// Dusk equirect sky -> PMREM environment + background
function skyTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, "#101a38");
    grad.addColorStop(0.38, "#2b3a63");
    grad.addColorStop(0.52, "#6a5a78");
    grad.addColorStop(0.60, "#d98a4b");
    grad.addColorStop(0.64, "#8a5a44");
    grad.addColorStop(0.72, "#2a241f");
    grad.addColorStop(1.0, "#141210");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // sun glow (low on horizon, kept from blowing out)
    const sun = g.createRadialGradient(w * 0.72, h * 0.615, 4, w * 0.72, h * 0.615, 190);
    sun.addColorStop(0, "rgba(255,214,150,0.95)");
    sun.addColorStop(0.25, "rgba(255,170,90,0.55)");
    sun.addColorStop(1, "rgba(255,150,70,0)");
    g.fillStyle = sun; g.fillRect(0, 0, w, h);
    // faint stars up top
    const rng = mulberry32(77);
    g.fillStyle = "rgba(255,255,255,0.7)";
    for (let i = 0; i < 260; i++) {
      const y = rng() * h * 0.34;
      g.globalAlpha = 0.25 + rng() * 0.6;
      g.fillRect(rng() * w, y, 1.4, 1.4);
    }
    g.globalAlpha = 1;
  });
}
{
  const sky = skyTexture();
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.background = sky;
  scene.environmentIntensity = 0.8;
}

function asphaltTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    const rng = mulberry32(41);
    g.fillStyle = "#33333a"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 38 + rng() * 40;
      g.fillStyle = `rgb(${v},${v},${v + 6})`;
      g.globalAlpha = 0.25 + rng() * 0.5;
      g.fillRect(rng() * w, rng() * h, 2, 2);
    }
    g.globalAlpha = 1;
  }, { repeat: [24, 24] });
}
function roughnessFromNoise() {
  return canvasTex(256, 256, (g, w, h) => {
    const rng = mulberry32(9);
    for (let i = 0; i < 6000; i++) {
      const v = 170 + rng() * 85;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rng() * w, rng() * h, 3, 3);
    }
  }, { linear: true, repeat: [24, 24] });
}

// Facade with matching emissive windows (aligned canvases)
function facadeTextures(seed, base, litRatio) {
  const Wc = 256, Hc = 512, cols = 8, rows = 18;
  const rng = mulberry32(seed);
  const map = canvasTex(Wc, Hc, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, Wc, Hc);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.10)";
      g.fillRect(rng() * Wc, rng() * Hc, 3, 3);
    }
    const cw = Wc / cols, ch = Hc / rows;
    const r2 = mulberry32(seed + 1000);
    for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
      const lit = r2() < litRatio;
      g.fillStyle = lit ? "#ffd9a0" : "#1c2436";
      g.fillRect(x * cw + 5, y * ch + 6, cw - 10, ch - 12);
    }
  });
  const emissive = canvasTex(Wc, Hc, (g) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, Wc, Hc);
    const cw = Wc / cols, ch = Hc / rows;
    const r2 = mulberry32(seed + 1000); // same sequence as map -> aligned
    for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
      const lit = r2() < litRatio;
      if (lit) {
        const warm = r2() > 0.25;
        g.fillStyle = warm ? "#ffbe78" : "#cfe4ff";
        g.fillRect(x * cw + 5, y * ch + 6, cw - 10, ch - 12);
      }
    }
  });
  return { map, emissive };
}

function glowSprite() {
  const tex = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,205,140,0.85)");
    gr.addColorStop(0.4, "rgba(255,180,100,0.28)");
    gr.addColorStop(1, "rgba(255,170,90,0)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55, blending: THREE.AdditiveBlending });
  return new THREE.Sprite(m);
}

// ---------------------------------------------------------------------------
// Lighting: key (sun) / fill (hemisphere) / rim
// ---------------------------------------------------------------------------
const sun = new THREE.DirectionalLight(0xffc38a, 3.0);
sun.position.set(28, 14, -18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 120;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0x8fa3cc, 0x3a2c20, 0.85));
const rim = new THREE.DirectionalLight(0x9db8ff, 1.1);
rim.position.set(-25, 18, -30);
scene.add(rim);

// ---------------------------------------------------------------------------
// Set: dusk city (procedural hard-surface, PBR materials)
// ---------------------------------------------------------------------------
function buildCity() {
  const g = new THREE.Group();
  const rng = mulberry32(2024);

  // ground
  const groundMat = new THREE.MeshStandardMaterial({
    map: asphaltTexture(), roughnessMap: roughnessFromNoise(),
    color: 0x9a9aa2, roughness: 0.95, metalness: 0.0,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  g.add(ground);

  // road strip with centre dashes
  const roadTex = canvasTex(256, 256, (c2, w, h) => {
    c2.fillStyle = "#26262c"; c2.fillRect(0, 0, w, h);
    const r = mulberry32(5);
    for (let i = 0; i < 3000; i++) {
      const v = 30 + r() * 30;
      c2.fillStyle = `rgb(${v},${v},${v + 4})`;
      c2.fillRect(r() * w, r() * h, 2, 2);
    }
    c2.fillStyle = "#c8b96a"; c2.fillRect(w / 2 - 3, 0, 6, h * 0.45);
    c2.fillStyle = "#d8d8d8"; c2.fillRect(10, 0, 4, h); c2.fillRect(w - 14, 0, 4, h);
  }, { repeat: [1, 20] });
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 200),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9, metalness: 0.05 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, 0);
  road.receiveShadow = true;
  g.add(road);

  // buildings
  const facades = [
    facadeTextures(11, "#5a5560", 0.42),
    facadeTextures(23, "#4a505e", 0.30),
    facadeTextures(37, "#62584c", 0.50),
    facadeTextures(53, "#3d4450", 0.25),
  ];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2c2c33, roughness: 0.95 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const addBuilding = (x, z, w, d, hgt, fi, ry = 0) => {
    const f = facades[fi % facades.length];
    const side = new THREE.MeshStandardMaterial({
      map: f.map, emissiveMap: f.emissive, emissive: 0xffc98a, emissiveIntensity: 1.35,
      roughness: 0.82, metalness: 0.08,
    });
    const m = new THREE.Mesh(box, [side, side, roofMat, roofMat, side, side]);
    m.scale.set(w, hgt, d);
    m.position.set(x, hgt / 2, z);
    m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };

  // hero building, front-left of road
  const hero = addBuilding(-11, -14, 10, 8, 17, 0);
  hero.name = "hero";
  // glass annex on hero
  const glass = new THREE.MeshStandardMaterial({
    color: 0x8fb4d8, roughness: 0.12, metalness: 0.35,
    transparent: true, opacity: 0.55, emissive: 0x2a3c55, emissiveIntensity: 0.4,
  });
  const annex = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5, 5), glass);
  annex.position.set(-5.2, 2.5, -12.4);
  annex.castShadow = true; annex.receiveShadow = true;
  g.add(annex);
  // warm edge-light strip on hero roofline
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(10.3, 0.14, 8.3),
    new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: 0xffb066, emissiveIntensity: 2.4, roughness: 0.6 })
  );
  strip.position.set(-11, 17.1, -14);
  g.add(strip);

  // city blocks (keep road corridor clear: |x| > 9, avoid hero spot)
  for (let i = 0; i < 64; i++) {
    const sideSign = rng() > 0.5 ? 1 : -1;
    const x = sideSign * (9.5 + rng() * 55);
    const z = -70 + rng() * 130;
    if (Math.abs(x + 11) < 8 && Math.abs(z + 14) < 7) continue; // hero space
    const w = 4 + rng() * 6, d = 4 + rng() * 6, hgt = 4 + rng() * 15 * (1 - Math.abs(z) / 140);
    addBuilding(x, z, w, d, Math.max(3.5, hgt), Math.floor(rng() * 4));
  }
  // distant skyline silhouette
  const silMat = new THREE.MeshStandardMaterial({ color: 0x1e2434, roughness: 1 });
  for (let i = 0; i < 18; i++) {
    const x = -85 + i * 10 + (rng() - 0.5) * 4;
    const hgt = 14 + rng() * 22;
    const m = new THREE.Mesh(box, silMat);
    m.scale.set(7, hgt, 6);
    m.position.set(x, hgt / 2, -88 - rng() * 12);
    g.add(m);
  }

  // street lamps along road (emissive + glow; only 3 real point lights)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.55, metalness: 0.7 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffc27a, emissiveIntensity: 3.2 });
  let lights = 0;
  for (let i = 0; i < 10; i++) {
    const z = -40 + i * 9;
    const sideSign = i % 2 ? 1 : -1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.6, 10), poleMat);
    pole.position.set(sideSign * 5.4, 2.3, z);
    pole.castShadow = true;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.08), poleMat);
    arm.position.set(sideSign * 4.7, 4.55, z);
    g.add(arm);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), bulbMat);
    bulb.position.set(sideSign * 4.05, 4.45, z);
    g.add(bulb);
    const glow = glowSprite();
    glow.scale.set(2.4, 2.4, 1);
    glow.position.copy(bulb.position);
    g.add(glow);
    if (lights < 3) {
      const pl = new THREE.PointLight(0xffb877, 18, 20, 2);
      pl.position.copy(bulb.position);
      g.add(pl);
      lights++;
    }
  }

  // parked car silhouettes (rounded boxes) for scale grounding
  const carBody = new THREE.MeshStandardMaterial({ color: 0x7a2e2e, roughness: 0.35, metalness: 0.6 });
  const car2Body = new THREE.MeshStandardMaterial({ color: 0x2e4a7a, roughness: 0.35, metalness: 0.6 });
  const cabin = new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.15, metalness: 0.4 });
  const addCar = (x, z, ry, mat) => {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 4.3), mat);
    body.position.y = 0.55; body.castShadow = true; grp.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 2.2), cabin);
    cab.position.set(0, 1.05, -0.2); cab.castShadow = true; grp.add(cab);
    grp.position.set(x, 0, z); grp.rotation.y = ry;
    g.add(grp);
  };
  addCar(3.4, -6, 0, carBody);
  addCar(-3.4, 7, Math.PI, car2Body);

  return g;
}

const sets = { city: buildCity() };
for (const k in sets) scene.add(sets[k]);

// ---------------------------------------------------------------------------
// Post-processing: bloom (restrained) -> OutputPass (ACES) -> grain/vignette
// ---------------------------------------------------------------------------
const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.55, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grainPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uFrame: { value: 0 }, uAmt: { value: 0.028 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uFrame; uniform float uAmt; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uFrame * 17.31) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float n = hash(floor(vUv * vec2(640.0, 360.0))) - 0.5;
      c.rgb += n * uAmt;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - dot(d, d) * 0.42;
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
      pos = new THREE.Vector3(f.x + dist * 0.62, 0.7, f.z + lerp(dist * 1.05, dist * 0.8, e));
      break;
    case "top-down":
      pos = new THREE.Vector3(f.x + dist * 0.25, lerp(dist * 1.45, dist * 1.1, e), f.z + dist * 0.45);
      break;
    case "macro-dolly-in":
      pos = new THREE.Vector3(f.x + dist * 0.3, f.y + 0.6, f.z + lerp(dist * 0.85, dist * 0.3, e));
      break;
    case "tracking-side":
      pos = new THREE.Vector3(lerp(-dist, dist, e), f.y + 1.4, f.z + dist * 0.75);
      tgt.set(lerp(-dist * 0.6, dist * 0.6, e), f.y + 0.8, f.z);
      break;
    case "pull-back":
      pos = new THREE.Vector3(f.x + dist * 0.4, lerp(dist * 0.18, dist * 0.55, e), f.z + lerp(dist * 0.45, dist * 1.5, e));
      break;
    case "slow-orbit":
      { const a = 0.7 + 0.65 * e;
        pos = new THREE.Vector3(f.x + Math.sin(a) * dist, lerp(dist * 0.3, dist * 0.6, e), f.z + Math.cos(a) * dist); }
      break;
    case "portrait-push":
      pos = new THREE.Vector3(f.x + dist * 0.18, f.y + 0.4, f.z + lerp(dist * 0.62, dist * 0.34, e));
      break;
    case "water-glide":
      pos = new THREE.Vector3(f.x + Math.sin(t * 0.35) * 0.6, 0.5 + Math.sin(t * 1.4) * 0.05, f.z + lerp(dist * 1.1, dist * 0.35, e));
      tgt.y = 1.2;
      break;
    default: // crane-down fallback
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
  if (!SHOTS.length) { composer.render(); return; }
  let shot = SHOTS[SHOTS.length - 1];
  for (const s of SHOTS) { if (t >= s.t0 && t < s.t1) { shot = s; break; } }
  const dur = Math.max(0.0001, shot.t1 - shot.t0);
  const u = clamp01((t - shot.t0) / dur);

  for (const k in sets) sets[k].visible = (k === shot.set);

  const { pos, tgt } = camPose(shot.cam || "crane-down", u, shot.focus || [0, 2, 0], shot.dist || 24, t);
  camera.position.copy(pos);
  camera.lookAt(tgt);

  // overlay: max 1 caption (+ optional date), fade in/out at shot edges
  const fade = smooth(u / 0.12) * smooth((1 - u) / 0.12);
  const hasText = shot.text || shot.sub;
  if (hasText) {
    if (capMain.textContent !== (shot.text || "")) capMain.textContent = shot.text || "";
    if (capSub.textContent !== (shot.sub || "")) capSub.textContent = shot.sub || "";
    capEl.style.opacity = String(fade);
  } else capEl.style.opacity = "0";

  if (shot.date) {
    if (dateEl.textContent !== shot.date) dateEl.textContent = shot.date;
    dateEl.style.opacity = String(fade);
  } else dateEl.style.opacity = "0";

  grainPass.uniforms.uFrame.value = Math.floor(t * FPS);
  composer.render();
}
window.renderAt = renderAt;

document.fonts.ready.then(() => { renderAt(0); window.__ready = true; });
