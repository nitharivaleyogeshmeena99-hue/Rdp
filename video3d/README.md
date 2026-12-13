# video3d — Code se 3D Video (Three.js, bina Blender)

Professional 3D video pipeline: Three.js se scene code me banta hai,
headless Chromium (SwiftShader) har frame render karta hai, ffmpeg se MP4 banta hai.
Koi AI video generator / paid API nahi. **Blender use nahi hota.**

## Setup (is machine par verified)
- Node 24, Python 3.13, ffmpeg 7.1, Chromium (SwiftShader headless)
- three 0.170.0 (pinned), postprocessing, three-mesh-bvh, @gltf-transform/cli, sculta-3d, playwright-core
- Python venv (`.venv`): numpy, Pillow, faster-whisper (voice timing ke liye, local)
- Font: Noto Sans Devanagari (`assets/fonts/`) — Hindi overlay ke liye

## Ek video banane ka flow
1. `projects/<video>/script.txt` aur voice-over (`vo.mp3`/`vo.wav`) rakho.
2. Voice align: `.venv/bin/python scripts/align.py --script projects/<video>/script.txt --vo projects/<video>/vo.mp3 --out projects/<video>/sync.json`
3. `projects/<video>/shots.js` me har sentence = ek shot `{id,t0,t1,set,cam,focus,dist,text}`.
4. Pehle 5–15 sec ka silent preview: `node scripts/render.mjs --project <video> --seconds 10 --fps 30 --w 960 --h 540 --out preview.mp4`
5. QA: `.venv/bin/python scripts/contact_sheet.py --project <video>`
6. Approval ke baad final (VO mux ke saath):
   `node scripts/render.mjs --project <video> --seconds <duration> --fps 30 --w 1280 --h 720 --vo projects/<video>/vo.mp3 --out final.mp4`

## Engine
- `engine/main.js` — deterministic `renderAt(t)`: shot select, set visibility, camera move, Hindi caption fade, ACES + bloom + grain/vignette.
- 9 camera moves: crane-down, low-hero, top-down, macro-dolly-in, tracking-side, pull-back, slow-orbit, portrait-push, water-glide.
- Lighting: key sun (shadow) + hemisphere fill + rim, PMREM dusk environment, fog.
- `scripts/render.mjs` — resumable frames (`out/frames/`), existing frames reuse hote hain.

## Smoke test
`npm run smoke` → `projects/smoke001/out/smoke.mp4` (1s, 640×360, verified).
