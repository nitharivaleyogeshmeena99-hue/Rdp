#!/usr/bin/env bash
# Encode rendered frames + VO to a master MP4, then split into standalone
# parts (each < 50 MiB for artifact storage) by stream copy.
# Usage: bash scripts/package_final.sh <project> [crf] [part_seconds]
set -euo pipefail
PROJECT="${1:?project required}"
CRF="${2:-20}"
PART="${3:-120}"
DIR="projects/$PROJECT/out"
FRAMES="$DIR/frames"
MASTER="$DIR/final-master.mp4"

ffmpeg -y -v error -framerate 24 -i "$FRAMES/f_%05d.png" \
  -i "projects/$PROJECT/vo.wav" \
  -c:v libx264 -pix_fmt yuv420p -crf "$CRF" -preset medium -g 48 \
  -c:a aac -b:a 160k -map 0:v:0 -map 1:a:0 -shortest \
  -movflags +faststart "$MASTER"
echo "master: $MASTER"
ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$MASTER"

mkdir -p "$DIR/parts"
ffmpeg -y -v error -i "$MASTER" -c copy -map 0 \
  -f segment -segment_time "$PART" -reset_timestamps 1 \
  -segment_format mp4 "$DIR/parts/part_%03d.mp4"
echo "parts:"
ls -lh "$DIR/parts"
for p in "$DIR"/parts/part_*.mp4; do
  echo "$p $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$p")s $(stat -c%s "$p") bytes"
done
