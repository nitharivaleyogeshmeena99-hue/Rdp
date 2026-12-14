#!/usr/bin/env python3
"""Generate projects/<p>/shots.js from sync.json (one shot per sentence).

Section table maps sentence ranges to set/action/camera cycles. Short Hindi
labels only on key sentences; clock times (सुबह H:MM) become the date overlay
when the sentence mentions one. Deterministic, no external calls.

Usage: .venv/bin/python scripts/make_shots.py --project ajitpawar001
"""
import argparse, json, re

# (start, end_inclusive, set, action, sky, fogD, fogC, fogLevel, cams[(cam,focus,dist)], section_label)
DAY = "day"; DIA = "diagram"; DRK = "dark"
FOGC_DAY = 0xd8cfc2

MUM_TAKEOFF = [("crane-down", [0, 3, -5], 38), ("low-hero", [0, 2, 6], 30), ("slow-orbit", [0, 3, -2], 36)]
MUM_PARK = [("crane-down", [-16, 3, -16], 34), ("slow-orbit", [-14, 3, -16], 30), ("pull-back", [-14, 3, -16], 26)]
SKY_CRUISE = [("slow-orbit", [0, 30, 0], 30), ("crane-down", [0, 29, 0], 34), ("macro-dolly-in", [0, 30, 8], 17), ("pull-back", [0, 30, 0], 32)]
SKY_CLIMB = [("slow-orbit", [2, 24, -10], 32), ("pull-back", [2, 24, 0], 34), ("crane-down", [0, 25, 0], 36)]
BAR_APPROACH = [("crane-down", [0, 8, 78], 44), ("slow-orbit", [0, 10, 70], 42), ("pull-back", [0, 9, 72], 40)]
BAR_FINAL = [("crane-down", [0, 8, 68], 42), ("slow-orbit", [-4, 8, 62], 38), ("low-hero", [-6, 7, 58], 27)]
BAR_GOAROUND = [("crane-down", [-4, 11, 30], 47), ("slow-orbit", [-6, 12, 10], 44), ("pull-back", [-4, 10, 25], 42)]
BAR_CRASH = [("crane-down", [-14, 3, 32], 34), ("low-hero", [-15, 3, 31], 19), ("slow-orbit", [-14, 4, 30], 30)]
BAR_NONE = [("crane-down", [0, 7, 25], 50), ("slow-orbit", [0, 7, 15], 46), ("pull-back", [0, 7, 30], 44), ("low-hero", [8, 7, 42], 30)]
BAR_MACRO = [("macro-dolly-in", [0, 6.5, 55], 20), ("low-hero", [0, 6.5, 58], 16)]
ILS_AL = [("crane-down", [0, 9, 165], 44), ("tracking-side", [0, 10, 165], 20), ("slow-orbit", [0, 10, 155], 48)]
ILS_MIS = [("crane-down", [0, 9, 175], 42), ("tracking-side", [0, 10, 165], 20), ("slow-orbit", [0, 10, 160], 46)]
LAB_GEN = [("macro-dolly-in", [0, 1.6, 0], 7.5), ("low-hero", [-0.6, 1.4, 0.2], 6.5), ("portrait-push", [0.4, 1.5, 0.2], 6)]
LAB_FDR = [("macro-dolly-in", [-1.9, 1.45, -0.2], 4.6), ("low-hero", [-1.9, 1.4, -0.2], 4.2)]
LAB_CVR = [("macro-dolly-in", [1.9, 1.45, 0.4], 4.6), ("low-hero", [1.8, 1.4, 0.5], 4.2)]
CHEESE = [("low-hero", [0, 2.5, 0], 19), ("slow-orbit", [0, 2.5, 0], 21), ("crane-down", [0, 2, 0], 22)]

SECTIONS = [
    # Hook (flash-forward structure of the script opening)
    (0, 0, "mumbai", "takeoff", DAY, 0.0022, None, None, MUM_TAKEOFF, "मुंबई — सुबह 8:10"),
    (1, 1, "sky", "climb", DAY, 0.0012, None, None, SKY_CLIMB, "35–40 मिनट की उड़ान"),
    (2, 2, "mumbai", "parked", DAY, 0.0022, None, None, MUM_PARK, "उपमुख्यमंत्री अजित पवार"),
    (3, 3, "baramati", "crash", DAY, 0.0085, FOGC_DAY, 0.85, BAR_CRASH, "सुबह 8:46"),
    (4, 4, "baramati", "crash", DAY, 0.0085, FOGC_DAY, 0.85, BAR_CRASH, None),
    (5, 5, "baramati", "approach", DAY, 0.0080, FOGC_DAY, 0.8, BAR_APPROACH, "पूरे देश के सामने सवाल"),
    (6, 7, "sky", "cruise", DAY, 0.0012, None, None, SKY_CRUISE, "रनवे से सिर्फ़ 50 मीटर बगल"),
    (8, 8, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "AAIB जांच का विश्लेषण"),
    (9, 9, "sky", "climb", DAY, 0.0012, None, None, SKY_CLIMB, "विमान और लोग"),
    # Aircraft + people
    (10, 10, "mumbai", "parked", DAY, 0.0022, None, None, MUM_PARK, "लियरजेट 45 XR · VT-SSK"),
    (11, 11, "sky", "cruise", DAY, 0.0012, None, None, SKY_CRUISE, "सुपर-लाइट बिज़नेस जेट"),
    (12, 12, "sky", "cruise", DAY, 0.0012, None, None, SKY_CRUISE, "कैप्टन सुमित कपूर"),
    (13, 13, "sky", "cruise", DAY, 0.0012, None, None, SKY_CRUISE, "कैप्टन शांभवी पाठक"),
    (14, 14, "mumbai", "parked", DAY, 0.0022, None, None, MUM_PARK, "पिंकी माली"),
    (15, 15, "mumbai", "parked", DAY, 0.0022, None, None, MUM_PARK, "PSO विदीप जाधव"),
    # Takeoff + challenge ahead
    (16, 16, "mumbai", "takeoff", DAY, 0.0022, None, None, MUM_TAKEOFF, "टेकऑफ़ · सुबह 8:10"),
    (17, 17, "sky", "climb", DAY, 0.0012, None, None, SKY_CLIMB, "पुणे की ओर"),
    (18, 19, "baramati", "none", DAY, 0.0060, FOGC_DAY, 0.35, BAR_NONE, "बारामती इंतज़ार कर रहा था"),
    # Big airport vs Baramati
    (20, 20, "mumbai", "parked", DAY, 0.0022, None, None, MUM_PARK, "बड़े एयरपोर्ट"),
    (21, 21, "baramati", "none", DAY, 0.0060, FOGC_DAY, 0.4, BAR_NONE, "बारामती अलग है"),
    (22, 22, "baramati", "none", DAY, 0.0060, FOGC_DAY, 0.45, BAR_NONE, "अनकंट्रोल्ड एयरस्ट्रिप"),
    (23, 23, "baramati", "none", DAY, 0.0070, FOGC_DAY, 0.55, BAR_NONE, "न ATC · न मौसम स्टेशन · न ILS"),
    (24, 24, "baramati", "none", DAY, 0.0070, FOGC_DAY, 0.6, BAR_NONE, "अस्थायी ट्रैफिक सेटअप"),
    (25, 25, "baramati", "none", DAY, 0.0075, FOGC_DAY, 0.65, BAR_NONE, "सिर्फ़ VFR लैंडिंग"),
    # ILS science
    (26, 26, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "विज्ञान: ILS बनाम VFR"),
    (27, 27, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "दो रेडियो बीम"),
    (28, 28, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "लोकलाइज़र"),
    (29, 29, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "ग्लाइड स्लोप"),
    (30, 30, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "कोहरे में भी सही लैंडिंग"),
    (31, 32, "baramati", "approach", DAY, 0.0080, FOGC_DAY, 0.8, BAR_APPROACH, "यहाँ कोई बीम नहीं"),
    (33, 33, "ils", "ils-misaligned", DIA, 0.0012, None, None, ILS_MIS, "सिर्फ़ नंगी आँखों का अंदाज़ा"),
    (34, 34, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "न्यूनतम विज़िबिलिटी: 5,000 मीटर"),
    (35, 35, "baramati", "none", DAY, 0.0085, FOGC_DAY, 0.9, BAR_NONE, "5 किमी से कम = भ्रम"),
    # 8:18 contact + visibility numbers
    (36, 37, "sky", "cruise", DAY, 0.0012, None, None, SKY_CRUISE, "सुबह 8:18"),
    (38, 39, "baramati", "approach", DAY, 0.0075, FOGC_DAY, 0.65, BAR_APPROACH, "विज़िबिलिटी कितनी है?"),
    (40, 41, "baramati", "none", DAY, 0.0080, FOGC_DAY, 0.75, BAR_NONE, "3,000 मीटर"),
    (42, 43, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "असल: 2,000–2,500 मीटर"),
    (44, 45, "baramati", "none", DAY, 0.0090, FOGC_DAY, 0.9, BAR_NONE, "सीमा से आधा भी कम"),
    (46, 46, "baramati", "final", DAY, 0.0085, FOGC_DAY, 0.85, BAR_FINAL, "फिर भी उतरने की अनुमति"),
    # First approach + go-around
    (47, 48, "baramati", "approach", DAY, 0.0085, FOGC_DAY, 0.85, BAR_APPROACH, "सुबह 8:36 · पहला अप्रोच"),
    (49, 49, "baramati", "approach", DAY, 0.0090, FOGC_DAY, 0.92, BAR_APPROACH, "सामने सिर्फ़ सफ़ेद धुंध"),
    (50, 51, "baramati", "goaround", DAY, 0.0085, FOGC_DAY, 0.85, BAR_GOAROUND, "रनवे नज़र नहीं आ रहा"),
    (52, 52, "baramati", "none", DAY, 0.0075, FOGC_DAY, 0.7, BAR_NONE, "स्थिर न हो तो गो-अराउंड"),
    (53, 53, "sky", "climb", DAY, 0.0012, None, None, SKY_CLIMB, "गो-अराउंड"),
    (54, 55, "baramati", "goaround", DAY, 0.0080, FOGC_DAY, 0.8, BAR_GOAROUND, "सही निर्णय · उत्तर की ओर चक्कर"),
    # Second attempt + readback
    (56, 56, "baramati", "goaround", DAY, 0.0085, FOGC_DAY, 0.85, BAR_GOAROUND, None),
    (57, 59, "baramati", "approach", DAY, 0.0085, FOGC_DAY, 0.88, BAR_APPROACH, "ज़रूरत 5,000 · मिली 3,000"),
    (60, 62, "baramati", "final", DAY, 0.0085, FOGC_DAY, 0.88, BAR_FINAL, "अब रनवे दिख रहा है"),
    (63, 63, "baramati", "final", DAY, 0.0090, FOGC_DAY, 0.9, BAR_FINAL, "एक बात नोट की गई"),
    (64, 64, "ils", "ils-aligned", DIA, 0.0012, None, None, ILS_AL, "रीडबैक नियम"),
    (65, 66, "baramati", "final", DAY, 0.0090, FOGC_DAY, 0.9, BAR_FINAL, "कोई रीडबैक नहीं आया"),
    # Tabletop geography
    (67, 68, "baramati", "none", DAY, 0.0060, FOGC_DAY, 0.5, BAR_NONE, "रनवे 11 की बनावट"),
    (69, 69, "baramati", "none", DAY, 0.0065, FOGC_DAY, 0.55, BAR_NONE, "टेबलटॉप रनवे"),
    (70, 70, "baramati", "approach", DAY, 0.0085, FOGC_DAY, 0.85, BAR_APPROACH, "ऑप्टिकल इल्यूजन"),
    (71, 71, "ils", "ils-misaligned", DIA, 0.0012, None, None, ILS_MIS, "थोड़ा नीचे · थोड़ा बगल"),
    (72, 72, "baramati", "final", DAY, 0.0090, FOGC_DAY, 0.92, BAR_FINAL, "डर हकीकत बनने वाला था"),
    # Mystery minutes + runway condition
    (73, 74, "baramati", "final", DAY, 0.0090, FOGC_DAY, 0.9, BAR_FINAL, "आखिरी दो मिनट · सबसे बड़ा रहस्य"),
    (75, 75, "baramati", "none", DAY, 0.0065, FOGC_DAY, 0.6, BAR_NONE, "आखिरी री-कार्पेटिंग: मार्च 2016"),
    (76, 77, "baramati", "none", DAY, 0.0065, FOGC_DAY, 0.6, BAR_MACRO, "निशान फीके · बजरी बिखरी"),
    (78, 78, "baramati", "none", DAY, 0.0070, FOGC_DAY, 0.65, BAR_NONE, "विंडसॉक गायब · दीवार अधूरी"),
    (79, 79, "baramati", "final", DAY, 0.0090, FOGC_DAY, 0.92, BAR_FINAL, "200 किमी/घंटा + धुंध"),
    # Last seconds + impact
    (80, 80, "baramati", "final", DAY, 0.0095, FOGC_DAY, 0.95, BAR_FINAL, "8:45–8:46"),
    (81, 81, "lab", "none", DRK, 0.0012, None, None, LAB_CVR, "CVR में घबराहट भरी प्रतिक्रिया"),
    (82, 82, "baramati", "final", DAY, 0.0095, FOGC_DAY, 0.95, BAR_FINAL, "तब तक बहुत देर हो चुकी थी"),
    (83, 85, "baramati", "crash", DAY, 0.0085, FOGC_DAY, 0.85, BAR_CRASH, "रनवे से 50 मीटर बाईं ओर"),
    (86, 87, "baramati", "aftermath", DAY, 0.0070, FOGC_DAY, 0.6, BAR_CRASH, "सुबह 8:46 · सिग्नल बंद"),
    (88, 88, "baramati", "aftermath", DAY, 0.0060, FOGC_DAY, 0.5, BAR_CRASH, "पूरा महाराष्ट्र स्तब्ध"),
    # AAIB + black box intro
    (89, 90, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "AAIB · ICAO Annex 13"),
    (91, 92, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "ब्लैक बॉक्स की जांच"),
    # FDR
    (93, 94, "lab", "none", DRK, 0.0012, None, None, LAB_FDR, "FDR · L3 Communications"),
    (95, 95, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "आखिरी 25 घंटे का डेटा"),
    (96, 97, "lab", "none", DRK, 0.0012, None, None, LAB_FDR, "डेटा सुरक्षित निकला"),
    # CVR trouble
    (98, 99, "lab", "none", DRK, 0.0012, None, None, LAB_CVR, "Honeywell CVR · मई 2021"),
    (100, 101, "lab", "none", DRK, 0.0012, None, None, LAB_CVR, "थर्मल डैमेज"),
    (102, 103, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "चिप निकालना खतरनाक काम"),
    (104, 104, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "NTSB + Honeywell सहायता"),
    # Report + DGCA
    (105, 105, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "प्रारंभिक रिपोर्ट"),
    (106, 106, "baramati", "none", DAY, 0.0055, FOGC_DAY, 0.45, BAR_NONE, "बुनियादी ढांचे की कमी"),
    (107, 107, "baramati", "none", DAY, 0.0060, FOGC_DAY, 0.5, BAR_NONE, "SOP पालन पर सवाल"),
    (108, 109, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "DGCA सुरक्षा ऑडिट"),
    (110, 110, "baramati", "none", DAY, 0.0055, FOGC_DAY, 0.4, BAR_NONE, "कई विमान ग्राउंड"),
    # Political controversy (neutral labels; claims stay in the voice-over)
    (111, 112, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "जांच पर सवाल"),
    (113, 115, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "आरोप · जवाब · जांच जारी"),
    (116, 116, "lab", "none", DRK, 0.0012, None, None, LAB_GEN, "अंतिम रिपोर्ट का इंतज़ार"),
    # Swiss cheese + outro
    (117, 118, "cheese", "none", DRK, 0.0012, None, None, CHEESE, "स्विस चीज़ मॉडल"),
    (119, 121, "cheese", "none", DRK, 0.0012, None, None, CHEESE, "सुरक्षा की परतें"),
    (122, 123, "cheese", "none", DRK, 0.0012, None, None, CHEESE, "छेद एक लाइन में"),
    (124, 124, "baramati", "none", DAY, 0.0050, FOGC_DAY, 0.35, BAR_NONE, "आखिरी 180 सेकंड · अंतिम रिपोर्ट"),
    (125, 125, "sky", "cruise", DAY, 0.0012, None, None, SKY_CRUISE, "लाइक · सब्सक्राइब ज़रूर करें"),
]

TIME_RE = re.compile(r"(\d{1,2})\s*बजकर\s*(\d{1,2})\s*मिनट")
# User preference (14 Dec): captions only where truly important.
TEXT_WHITELIST = {0, 3, 34, 40, 43, 47, 83, 86, 89, 94, 98, 117, 122, 124, 125}
DATE_WHITELIST = {0, 3, 61, 80, 86}
DATE_OVERRIDE = {0: "28 जनवरी 2026 · सुबह 8:10", 3: "सुबह 8:46", 80: "सुबह 8:45–8:46", 86: "सुबह 8:46"}
LABELS = {
    0: "मुंबई — सुबह 8:10",
}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    a = ap.parse_args()
    sync = json.load(open(f"projects/{a.project}/sync.json", encoding="utf-8"))
    sents = sync["sentences"]
    by_idx = {}
    for (s0, s1, st, act, sky, fogD, fogC, fogL, cams, label) in SECTIONS:
        for i in range(s0, s1 + 1):
            cam, focus, dist = cams[(i - s0) % len(cams)]
            by_idx[i] = (st, act, sky, fogD, fogC, fogL, cam, focus, dist, label if i == s0 else None)
    missing = [s["i"] for s in sents if s["i"] not in by_idx]
    if missing:
        raise SystemExit(f"sentences without section: {missing}")

    lines = []
    lines.append("// Auto-generated by scripts/make_shots.py — one shot per voice-over sentence.")
    lines.append("window.SHOTS = [")
    for s in sents:
        i = s["i"]
        st, act, sky, fogD, fogC, fogL, cam, focus, dist, label = by_idx[i]
        date = None
        if i in DATE_WHITELIST:
            if i in DATE_OVERRIDE:
                date = DATE_OVERRIDE[i]
            else:
                m = TIME_RE.search(s["text"])
                if m:
                    date = f"सुबह {m.group(1)}:{int(m.group(2)):02d}"
        if i not in TEXT_WHITELIST:
            label = None
        parts = [f'id: {i + 1}', f't0: {s["start"]}', f't1: {s["end"]}',
                 f'set: "{st}"', f'cam: "{cam}"', f'focus: [{focus[0]}, {focus[1]}, {focus[2]}]', f'dist: {dist}']
        if act != "none":
            parts.append(f'jet: true'); parts.append(f'action: "{act}"')
        parts.append(f'sky: "{sky}"'); parts.append(f'fogD: {fogD}')
        if fogC is not None:
            parts.append(f'fogC: {fogC}')
        if fogL is not None:
            parts.append(f'fogLevel: {fogL}')
        if label:
            parts.append(f'text: "{label}"')
        if date:
            parts.append(f'date: "{date}"')
        lines.append("  { " + ", ".join(parts) + " },")
    lines.append("];\n")
    out = f"projects/{a.project}/shots.js"
    open(out, "w", encoding="utf-8").write("\n".join(lines))
    print(f"wrote {out}: {len(sents)} shots, duration {sync['duration']:.1f}s, approx={sync.get('approx')}")

if __name__ == "__main__":
    main()
