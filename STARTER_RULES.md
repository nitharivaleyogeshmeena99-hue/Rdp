# STARTER RULES

1. Format: vertical 1080 × 1920, 30 fps, 25-45 seconds.
2. True stories only. Check every fact in two sources; save them with links in facts.md.
3. The first line shows the danger, the second asks the question. No background before the action.
4. The voice is one ElevenLabs take for the whole script, with emotion tags. Never speed up or stretch the voice.
5. Every shot starts on a word of the voice; the key action lands on its key word.
6. The camera moves slowly and has one job per shot. No spinning, no random zooms.
7. One main light, from the side. Nothing bright behind the subject.
8. Keep the subject big and near the centre; nothing important at the bottom or right edge (the app's buttons).
9. Before the final render, make a small preview, look at the frames, and fix what you see.
10. Captions big, in the middle of the frame, timed to the words. Music soft, under the voice.

## STARTER PROMPTS (in order)

0. Install FFmpeg, a speech-to-text tool and the free Blender MCP add-on (telemetry off). Connect it to Claude and check that Blender runs.
1. Research [your story]. Check every fact in two sources. Save it all in facts.md with the links.
2. Write a 28-second script from facts.md. The first line shows the danger, the second asks the question. Add ElevenLabs emotion tags like [tense] and [excited].
3. Make the voice with ElevenLabs, one take for the whole script. Then find the time of every word.
4. Split the voice into shots. One idea per shot, each starting on a word. Give every shot one job for the camera.
5. Build the [place] in Blender with Python. Vertical, 1080 by 1920. Sun from the side.
6. Build the [main objects] from simple shapes; use free models for anything hard. Keep any person small in the frame.
7. Animate it to the shot plan. The key moment lands on its word. The camera moves slowly with one job per shot.
8. Render a small preview of the whole film, look at the frames, and fix any problem you find.
9. Render the final frames at 1080 × 1920, 30 fps.
10. Put the video together with FFmpeg: the frames, the voice, sound effects, soft music, and big captions timed to the words.

## Engine note (from the downloaded realistic-3d-explainers.skill)

The reference videos in `reference/` were NOT made in Blender. The skill that
came with them is a Three.js pipeline (see `realistic-3d-explainers/SKILL.md`):

- Node + headless Chrome/Edge renders a single `shot.html` (Three.js) frame by frame -> MP4.
- `scripts/voice_in.py` + offline sherpa-onnx Parakeet model times every word (speech-to-text).
- `scripts/free_voice.py` (edge-tts) is the free-voice fallback; ElevenLabs is Option A for the voice.
- `engine/audio.mjs` mixes procedural SFX + soft music under the voice; `engine/render.mjs` renders.
- Vertical mode exists: `new_project.py <slug> --vertical` gives 1080x1920.

So prompt 0/5/6/7 above ("Blender MCP / build in Blender") are replaced by this
skill's setup (`scripts/setup.sh`) and scene building (`references/scene-building.md`).
Rules 1-10 above still apply word for word. One conflict to know: the skill asks
for 16:9 by default and a calm narration pace (~2.6 words/s, no emotion tags in
the spoken text, numbers spelled out). Rule 1/10 here override that: vertical
1080x1920, 30 fps, 25-45 s, danger first line, question second line.

Setup status and verification live in `SETUP.md`.
