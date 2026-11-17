#!/usr/bin/env bash
# Contact sheets of a video, or one full-size frame, for checking it as images.
#   review.sh <video.mp4> [every-seconds=3]   sheets of 20 frames (4x5), one frame every N seconds
#   review.sh <video.mp4> at <seconds>        one 1920x1080 frame
set -euo pipefail

video=${1:?usage: review.sh <video.mp4> [every-seconds] | review.sh <video.mp4> at <seconds>}
out="$HOME/.cache/feature-video/review/$(basename "${video%.*}")"
mkdir -p "$out"

if [ "${2:-}" = "at" ]; then
	t=${3:?seconds}
	ffmpeg -v error -y -ss "$t" -i "$video" -frames:v 1 "$out/at-$t.jpg"
	echo "$out/at-$t.jpg"
	exit 0
fi

every=${2:-3}
find "$out" -maxdepth 1 -name 'sheet-*.jpg' -delete
ffmpeg -v error -y -i "$video" -vf "fps=1/$every,scale=960:-1,tile=4x5" "$out/sheet-%02d.jpg"
duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$video")
echo "duration ${duration}s, a tile every ${every}s, 20 tiles per sheet, left to right then down:"
ls "$out"/sheet-*.jpg
