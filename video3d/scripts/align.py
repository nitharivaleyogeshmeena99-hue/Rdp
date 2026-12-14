#!/usr/bin/env python3
"""Align voice-over to script -> sync.json {duration, approx, sentences:[{i,text,start,end}]}.

Method: local faster-whisper (small, int8, CPU) word timestamps, then greedy
token matching of script words against VO words (lookahead window). Falls back
to word-index proportional mapping if matching looks broken. No paid APIs.

Usage: .venv/bin/python scripts/align.py --script projects/<p>/script.txt --vo vo.wav --out projects/<p>/sync.json
"""
import argparse, json, re, subprocess, sys, unicodedata

def split_sentences(text):
    text = re.sub(r"\s+", " ", text).strip()
    return [p.strip() for p in re.split(r"(?<=[।.!?])\s+", text) if p.strip()]

def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "json", path], capture_output=True, text=True)
    return float(json.loads(out.stdout)["format"]["duration"])

def norm_token(tok):
    tok = unicodedata.normalize("NFC", tok.lower())
    tok = re.sub(r"[^\w]", "", tok, flags=re.UNICODE)
    tok = tok.replace("\u200c", "").replace("\u200d", "")
    return tok

def whisper_words(path):
    from faster_whisper import WhisperModel
    model = WhisperModel("small", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(path, word_timestamps=True, language="hi", vad_filter=False)
    words = []
    for seg in segments:
        for w in (seg.words or []):
            t = w.word.strip()
            if t:
                words.append((t, w.start, w.end))
    return words

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", required=True)
    ap.add_argument("--vo", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    sentences = split_sentences(open(a.script, encoding="utf-8").read())
    dur = duration(a.vo)
    sent_words = [[norm_token(w) for w in re.findall(r"\S+", s)] for s in sentences]
    sent_words = [[w for w in sw if w] for sw in sent_words]

    sync = None
    approx = False
    try:
        words = whisper_words(a.vo)
        vo_norm = [norm_token(w) for w, _, _ in words]
        print(f"whisper words: {len(words)}, script words: {sum(len(s) for s in sent_words)}", file=sys.stderr)
        # Fuzzy greedy match (small-model Hindi ASR makes phonetic errors):
        # walk script words, take the most similar VO token in a lookahead window.
        import difflib
        starts = []
        j = 0
        matched = 0
        total = sum(len(s) for s in sent_words)
        for si, sw in enumerate(sent_words):
            starts.append(words[min(j, len(words) - 1)][1] if words else 0.0)
            for tok in sw:
                best_k, best_r = None, 0.58
                for k in range(j, min(len(vo_norm), j + 12)):
                    cand = vo_norm[k]
                    if not cand:
                        continue
                    if cand == tok:
                        best_k, best_r = k, 1.0
                        break
                    r = difflib.SequenceMatcher(None, tok, cand).quick_ratio()
                    if r >= best_r:
                        r = difflib.SequenceMatcher(None, tok, cand).ratio()
                        if r >= best_r:
                            best_k, best_r = k, r
                if best_k is not None:
                    j = best_k + 1
                    matched += 1
                else:
                    j = min(len(vo_norm), j + 1)
            if si == 0:
                starts[0] = words[0][1] if words else 0.0
        ratio = matched / max(1, total)
        print(f"fuzzy token match ratio: {ratio:.3f}", file=sys.stderr)
        if ratio < 0.35 or len(words) < 100:
            # Fall back to whisper word-index proportional mapping (uses real pacing/pauses).
            print("fuzzy match weak; word-index proportional mapping", file=sys.stderr)
            approx = True
            cum = [0]
            for sw in sent_words:
                cum.append(cum[-1] + len(sw))
            total_w = max(1, cum[-1])
            sync = []
            for i, sent in enumerate(sentences):
                wi = int(round(cum[i] / total_w * (len(words) - 1)))
                wj = int(round(cum[i + 1] / total_w * (len(words) - 1)))
                start = words[wi][1] if words else 0.0
                end = words[wj][1] if i + 1 < len(sentences) else dur
                if end <= start:
                    end = min(dur, start + 0.5)
                sync.append({"i": i, "text": sent, "start": round(float(start), 3), "end": round(float(end), 3)})
            result = {"duration": dur, "approx": True, "method": "whisper-word-proportional", "sentences": sync}
            json.dump(result, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            print(f"wrote {a.out}: {len(sync)} sentences (word-proportional), approx=True")
            return
        sync = []
        for i, sent in enumerate(sentences):
            start = starts[i]
            end = starts[i + 1] if i + 1 < len(sentences) else dur
            if end <= start:
                end = min(dur, start + 0.5)
            sync.append({"i": i, "text": sent, "start": round(float(start), 3), "end": round(float(end), 3)})
    except Exception as e:
        print(f"whisper/match failed ({e}); proportional fallback", file=sys.stderr)
        approx = True
        total_chars = max(1, sum(len(s) for s in sentences))
        t = 0.0
        sync = []
        for i, sent in enumerate(sentences):
            span = dur * len(sent) / total_chars
            sync.append({"i": i, "text": sent, "start": round(t, 3), "end": round(min(dur, t + span), 3)})
            t += span

    result = {"duration": dur, "approx": approx, "method": "whisper-fuzzy" if not approx else "char-proportional", "sentences": sync}
    json.dump(result, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"wrote {a.out}: {len(sync)} sentences, dur={dur:.2f}s, approx={approx}")

if __name__ == "__main__":
    main()
