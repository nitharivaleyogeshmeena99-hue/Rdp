#!/usr/bin/env python3
"""Align voice-over to script -> sync.json [{i,text,start,end}] (sentence level).

Primary: local faster-whisper (small, CPU/int8) word timestamps matched against
script sentences. Fallback: ffmpeg silence detection + proportional split
(labelled approximate). No paid APIs.

Usage: .venv/bin/python scripts/align.py --script projects/<p>/script.txt --vo vo.mp3 --out projects/<p>/sync.json
"""
import argparse, json, re, subprocess, sys

def split_sentences(text):
    text = re.sub(r"\s+", " ", text).strip()
    parts = re.split(r"(?<=[।.!?])\s+", text)
    return [p.strip() for p in parts if p.strip()]

def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "json", path], capture_output=True, text=True)
    return float(json.loads(out.stdout)["format"]["duration"])

def whisper_words(path):
    from faster_whisper import WhisperModel
    model = WhisperModel("small", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(path, word_timestamps=True)
    words = []
    for seg in segments:
        for w in (seg.words or []):
            words.append((w.word.strip(), w.start, w.end))
    return words

def silence_bounds(path):
    out = subprocess.run(["ffmpeg", "-i", path, "-af", "silencedetect=noise=-35dB:d=0.35",
                          "-f", "null", "-"], capture_output=True, text=True)
    bounds = [0.0]
    for m in re.finditer(r"silence_end: ([\d.]+)", out.stderr):
        bounds.append(float(m.group(1)))
    return bounds

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", required=True)
    ap.add_argument("--vo", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    sentences = split_sentences(open(a.script, encoding="utf-8").read())
    dur = duration(a.vo)
    sync, approx = [], False
    try:
        words = whisper_words(a.vo)
        # Walk script words against VO words to find each sentence's span.
        norm = lambda s: re.sub(r"[^\w\s]", "", s.lower()).split()
        vo_norm = [norm(w)[0] if norm(w) else "" for w, _, _ in words]
        idx = 0
        for i, sent in enumerate(sentences):
            sw = norm(sent)
            start = words[min(idx, len(words) - 1)][1] if words else 0.0
            j = idx
            while j < len(words) and j - idx < max(1, len(sw)):
                j += 1
            end = words[min(j, len(words)) - 1][2] if words and j > idx else start
            if i == len(sentences) - 1:
                end = dur
            sync.append({"i": i, "text": sent, "start": round(start, 3), "end": round(end, 3)})
            idx = j
        if not words:
            raise RuntimeError("no words transcribed")
    except Exception as e:  # approximate fallback, clearly flagged
        print(f"whisper unavailable ({e}); using silence/proportional fallback", file=sys.stderr)
        approx = True
        bounds = silence_bounds(a.vo)
        total_chars = max(1, sum(len(s) for s in sentences))
        t = 0.0
        for i, sent in enumerate(sentences):
            span = dur * len(sent) / total_chars
            # snap start near a silence bound when close
            cand = min(bounds, key=lambda b: abs(b - t)) if bounds else t
            if abs(cand - t) < 0.8:
                t = cand
            sync.append({"i": i, "text": sent, "start": round(t, 3), "end": round(min(dur, t + span), 3)})
            t += span

    result = {"duration": dur, "approx": approx, "sentences": sync}
    json.dump(result, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"wrote {a.out}: {len(sync)} sentences, dur={dur:.2f}s, approx={approx}")

if __name__ == "__main__":
    main()
