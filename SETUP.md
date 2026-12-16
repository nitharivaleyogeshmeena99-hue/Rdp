# SETUP STATUS — Realistic 3D Explainers (MOMENT ZERO style)

Date: 16 Dec 2026. Ye setup is cloud sandbox (Debian 13) me kiya gaya hai aur verify bhi kiya gaya hai.

## 1. Download (fileport.io/xd7C3SBwRus7) — DONE, byte-exact

| File | Size (bytes) | Format check (ffprobe) |
|---|---|---|
| `Cooker Ki Whistle Timer Nahi Hai! 121C Ka Asli Kaam _ MOMENT ZERO 30.mp4` | 5,551,226 | 720x1280, 30 fps, h264+aac, 38.0s |
| `h Tak Ka Spray _ MOMENT ZERO 29.mp4` (naam upload me adhoora hai) | 4,255,649 | 720x1280, 30 fps, h264+aac, 31.4s |
| `realistic-3d-explainers.skill` (zip) | 132,205 | andar: SKILL.md + engine/ + scripts/ + templates/ + examples/ |

Teeno files `reference/` aur workspace root me hain. Skill `realistic-3d-explainers/` folder me install hai.

Reference videos se jo style mila: vertical, Hinglish voice, neeche chhote captions,
cooker ke andar ki cutaway (valve/steam), pyaaz ki cells ke andar chemicals, beech beech me ek 3D ladki character.
**Dhyaan do — 3 cheezein STARTER_RULES / skill se takraati hain:**
1. References me captions neeche hain; STARTER_RULES #8/#10 kehte hain captions beech me, bade, aur neeche/right edge khaali rakho.
2. References me ladki character hai; skill explicitly kehta hai "no realistic human characters" (sirf object + unka andar ka mechanism).
3. References Hindi/Hinglish hain; skill ka STT model English hai (neeche dekho).

## 2. Install — DONE (jo skill ko chahiye wahi)

| Cheez | Version | Kaise |
|---|---|---|
| Python | 3.13.5 | apt |
| FFmpeg / ffprobe | 7.1.6 | apt |
| Chromium (rendering) | 156.0.8078.149 | apt; root sandbox ke liye wrapper `/usr/local/bin/r3d-chromium` (--no-sandbox) |
| Node | v24.24.0 | pehle se tha |
| three.js / puppeteer-core / montserrat | engine `npm install` (65 MB) | `realistic-3d-explainers/engine/node_modules/` |
| edge-tts, sherpa-onnx, numpy 2.5.5 | pip | speech-to-text + free voice ke liye |
| Parakeet word-timing model | 631 MB extracted | `~/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/` (setup.sh wali jagah) |

`bash realistic-3d-explainers/scripts/setup.sh` dobara chala ke confirm kiya: sab checks PASS
("browser ok, engine packages ok, python packages ok, word-timing model ok, Setup done").

## 3. Blender MCP kyun install NAHI kiya

Tumhare STARTER PROMPTS step 0 me Blender MCP tha, lekin jo `.skill` file tumne bheji uska
engine Three.js hai, Blender nahi (`realistic-3d-explainers/SKILL.md:11-12` — ek `shot.html`
jo headless Chrome se frame-by-frame render hota hai). References bhi isi style ke hain.
Is cloud me na GUI Blender chalega, na Claude Desktop MCP connection. Blender install karna
~1 GB dead weight hota, pipeline use hi nahi karegi.
Agar local machine pe Blender wala raasta chahiye to: Blender install karo, free blender-mcp
add-on (telemetry off) lagao, Claude/Kilo se connect karo — lekin ye skill uske bina hi chalti hai.
STARTER_RULES.md me ye engine-note likh diya hai.

## 4. Verification — kya test kiya, kya mila

- **Vertical template**: `new_project.py --vertical` se project banaya -> `width: 1080, height: 1920, fps: 30` confirm. Rule #1 match.
- **Render test**: wifi example ka still render kiya (0.5 scale) — photo-real room, phone, caption "How does Wi-Fi reach your phone?" sahi aaya. Stills: `projects/_test_wifi/build/still_verify_*.jpg`, copies in `/artifacts/setup-checks/`.
- **GPU warning**: cloud me GPU nahi hai, Chromium SwiftShader (software) pe chal raha hai — full render slow hoga (skill kehta hai GPU pe 4-5 min/30s). Local machine / GPU wali jagah pe tez chalega.
- **Speech-to-text test**: cooker video ki audio pe `voice_in.py` chalaya — word-by-word timing sahi bani (37.99s voice, har word ka t0/t1). **Lekin English Parakeet model Hinglish ko mangal karta hai**: "ek sau ekyaees degree" -> "eko ekki degre", "cross" -> "coat". Iska matlab: Hindi script pehle `script.txt` me sahi likh ke do, to `voice_in.py` script ke words align karega aur captions sahi rahenge — transcript apne aap mat banwao.
- **Free voice (edge-tts) test**: is sandbox me `speech.platform.bing.com` pe SSL certificate error aaya (sandbox proxy ka self-signed cert) — ye is cloud ki bandish hai, code ki galti nahi. Local machine pe chal jana chahiye.

## 5. Zaroori baat — ye setup kahan tike ga

Ye install **isi cloud container** me hua hai. Session khatam hone pe container ud jayega
(sirf repo files aur `/artifacts` bachenge). Apni asal machine pe wahi setup chalana hai:

```bash
# macOS / Linux
bash realistic-3d-explainers/scripts/setup.sh
# chahiye: node 18+, python 3.9+, ffmpeg, Chrome/Edge
```
```powershell
# Windows
powershell -ExecutionPolicy Bypass -File "realistic-3d-explainers\scripts\setup.ps1"
```
Iske baad har video ke liye: `python realistic-3d-explainers/scripts/new_project.py projects/<slug> --vertical`

Repo me `node_modules/` gitignore kiya hai (65 MB, `npm install` se wapas aa jayega);
Parakeet model (~631 MB) `~/models/` me rehta hai, repo me nahi.

## 6. Ab mujhe tumse kya chahiye (next video ke liye)

1. **Topic** batao (koi ek "how it works" cheez — cooker, spray, fridge, kuch bhi).
2. Main facts 2 sources se check karke `facts.md` banaunga (Rule #2).
3. 28-38 second ki script dunga (pehli line danger, dusri sawaal — Rule #3).
4. Voice teen tareekon se: ElevenLabs (best, ek take poori script) / khud record / free voice.
   Voice file upload karte hi main Stage 4 chalaunga: word timing -> shot plan -> 3D scene -> preview stills -> final render (1080x1920, 30fps) -> captions + music ke saath final MP4.
