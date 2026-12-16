"""Build build/words.json: faster-whisper (hi) word times, warped to detected speech
segments (silence gaps), then mapped 1:1 onto script.txt tokens (Roman captions).
Run after transcribe step; segments JSON must exist at build/hi_segments.json.
"""
import json, pathlib
proj = pathlib.Path(__file__).resolve().parent
lines = [l.strip() for l in (proj/"script.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
segs = json.load(open(proj/"build"/"hi_segments.json", encoding="utf-8"))
# speech segments from ffmpeg silencedetect (noise=-40dB:d=0.3) on the raw voice
EFF = [(0.00,3.417),(3.997,7.316),(7.639,11.443),(11.818,15.297),(15.873,18.742),(19.050,22.637),(23.245,26.797),(27.252,30.12)]
assert len(segs) == len(lines) == len(EFF)
def warp(t, a, b, c, d):
    return c + (t-a)*(d-c)/max(1e-6,(b-a))
def map_time(frac, ws):
    n=len(ws)
    if frac<=0: return ws[0][0]
    if frac>=1: return ws[-1][1]
    x=frac*n; k=int(x); f=x-k
    return ws[k][0] + f*(ws[k][1]-ws[k][0])
words=[]
for li,(line,seg,(es,ee)) in enumerate(zip(lines,segs,EFF)):
    toks=line.split()
    raw=[(w["t0"],w["t1"]) for w in seg["words"]]
    a,b = raw[0][0], raw[-1][1]
    ws=[(warp(t0,a,b,es,ee), warp(t1,a,b,es,ee)) for t0,t1 in raw]
    print(f"line {li}: script {len(toks)} vs whisper {len(ws)}  speech {es:.2f}-{ee:.2f}")
    for j,tok in enumerate(toks):
        if len(ws)==len(toks): t0,t1 = ws[j]
        else: t0,t1 = map_time(j/len(toks),ws), map_time((j+1)/len(toks),ws)
        words.append({"w":tok,"t0":round(float(t0),3),"t1":round(float(t1),3)})
out={"lines":lines,"words":words,"source":"faster-whisper-hi-small, warped to silence segments, mapped 1:1 to script.txt","matched":1.0,"duration":30.18}
(proj/"build"/"words.json").write_text(json.dumps(out,ensure_ascii=False,indent=1),encoding="utf-8")
k=0
for i,ln in enumerate(lines):
    nw=len(ln.split()); w=words[k:k+nw]; k+=nw
    print(f"{i:4d} {w[0]['t0']:6.2f} {w[-1]['t1']:6.2f}  {nw:4d}  {ln[:72]}")
print("last word ends", words[-1]["t1"])
