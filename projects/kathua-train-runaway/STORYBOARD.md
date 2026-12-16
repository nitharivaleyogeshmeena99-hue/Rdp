# Storyboard — Kathua bekaabu train (APPROVAL ke liye)

**Status: DRAFT. Final video abhi nahi bana hai.** Ye sheet dekh ke tum approve karoge,
tabhi full render hoga. Sheet file: `build/storyboard_sheet.jpg` (8 shots, har shot ka ek key frame).

## Voice check (tumhari file)

- File: `Generated Audio December 16, 2026 - 11_58AM.wav` — 30.18 s, saaf 8 lines, script se match karti hai (8/8 lines, Hindi STT se cross-check).
- Word timing: faster-whisper (Hindi) se har shabd ka time nikala, voice ke silence gaps pe align kiya. Key words:
  `daud` 0:02.9 · `sau kilometer` 0:06.3 · `kaise bhaag nikla` 0:11.0 · `handbrake` 0:14.4 · `hawa` 0:16.6 · `brake khule` 0:17.4 · `dhakka` 0:18.3 · `sattar kilometer` 0:20.2 · `phaatak band` 0:24.1 · `ret` 0:25.7 · `lakdiyan` 0:26.2 · `ulti chadhai` 0:27.7 · `rok diya` 0:29.8
- Voice bilkul edit nahi hogi (Rule 4) — sirf start/end ki khamoshi trim hoti hai, video ~32 s ka hoga (0.4 s lead + voice + tail).

## Shot list (ek line = ek shot, camera ka ek hi kaam)

| Shot | Time | Line | Kya dikhega | Camera |
|---|---|---|---|---|
| 1 | 0:00-0:04 | Kathua se tirepan dibbon ki malgaadi bina driver ke daud padi. | Kathua platform, sign board, loco khada hai; **"daud" pe train dheere se ladkhadake chal padti hai** | Slow push-in |
| 2 | 0:04-0:07 | Pachchees February do hazaar chaubees ko raftaar kareeb sau kilometer chhu gayi. | Train speed pakadti hai, poles/sleepers peeche bhagte hain | Side tracking (train ke saath) |
| 3 | 0:07-0:11 | Par band engine ke baawajood hazaaron ton wazan kaise bhaag nikla? | Loco ka front bada frame me, exhaust bilkul band (dhuan nahi) | Slow crane up |
| 4 | 0:12-0:15 | Crew badalte waqt dhalaan par pahiyon ke handbrake theek nahi lage. | Khaali cab ke andar laal handbrake wheel dheela latka hai | Cab ke andar push-in, focus wheel pe |
| 5 | 0:17-0:19 | Pipe ki hawa nikalte hi brake khule aur dhalaan ne dhakka diya. | Neeche pipe se hawa ka fawwara, laal brake shoes pahiyon se hat-te hain, train jhatka leti hai | Low close-up, focus pipe → shoes |
| 6 | 0:19-0:23 | Kam gharshan se train sattar kilometer se aage daudti chali gayi. | Unchi se pull-back: poori lambi rake dhalaan pe bhagti dikhti hai | Crane/pull-back reveal |
| 7 | 0:23-0:27 | Aage phaatak band kar Ucchi Bassi me patri par ret aur lakdiyan rakhin. | Aage track pe ret ke bore + lakdiyan pade hain, right side phaatak band hota hai, train door se aati dikhti hai | Static trackside, sand pe focus |
| 8 | 0:28-0:32 | Aur ulti chadhai ne is bekaabu train ko surakshit rok diya. | Train ulti chadhai chadhti hai, ret/lakdiyon se takrati hai, **"rok diya" pe ruk jaati hai** | Slow push-in to the stop |

Har shot me upar-left corner me label bhi aayega (e.g. "UCCHI BASSI AHEAD", "STOPPED SAFELY · NO INJURIES").

## Approve karte time ye 4 cheezein khaas dekh lena

1. **Captions Roman Hinglish me hain** (jaise tumhare reference videos #29/#30 me) — tumhari script Devanagari me thi, voice waisi hi hai. Agar captions Devanagari me chahiye to batao, font badalna padega.
2. **Captions frame ke neeche wale hisse me hain** (train ko dhakne se bachane ke liye). Tumhare Rule #10 me "beech me" likha hai — agar beech me chahiye to shot 3/8 me loco ke upar aa jayenge, bata do.
3. **Do lines facts se takraati hain** (details `facts.md` me):
   - Line 2 "sau kilometer" — early reports ne ~100 km/h kaha tha, baad ki probe ne **70-75 km/h** kaha. Sheet ke shot 2 pe label isiliye "EARLY REPORTS SAID NEAR 100 KM/H" likha hai.
   - Line 5 "pipe ki hawa" — probe kehta hai brake lagaye hi nahi gaye the; pipe-air wala mechanism kisi report me nahi mila.
   Voice already record ho chuki hai, isliye video me shabdon ke hisaab se visuals hain. Agar sachai wala version chahiye to ye 2 lines dobara record karni padengi — tum decide karo.
4. **Koi insaan nahi dikhega** (crew change = khaali cab + dheela handbrake). Brake shoes camera ko dikhne ke liye bogie frame ke bahar dikhaye hain (asal me andar hote hain) — ye sirf readability ke liye chhota sa cheat hai.

## Draft ki seemayein (final me sudhregi)

- Ye stills half-size (540x960) aur cloud ke software renderer se hain — final render full 1080x1920, GPU pe saaf hoga.
- Ped-paudhe aur loco thode simplified hain (generic loco, koi number/logo nahi banaya kyunki kisi source me loco number nahi mila).
- Dhalan aur speed jaan-bujh ke camera ke liye thodi exaggerated/slow hai — labels me honestly likha hai ("SPEED SHOWN SLOWED FOR CAMERA").
- Awaaz/mix abhi check nahi hua (sound final stage pe banta hai — train ki awaaz, brake ki hawa, gate band, music neeche).

## Approve ke baad kya hoga

1. Draft video render karke motion/timing check (har key action sahi shabd pe hai ya nahi).
2. Full render 1080x1920 @ 30fps.
3. Sound mix: tumhari voice upar, neeche train/SFX + halki music, -14 LUFS.
4. Final MP4 tumhe bheja jayega (`final.mp4`, bada ho to chhoti copy bhi).

**Reply karo: "APPROVE" — ya shot number ke hisaab se changes batao (e.g. "Shot 5 change karo").**
