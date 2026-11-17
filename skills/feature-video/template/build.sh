#!/usr/bin/env bash
# Encodes the recording (frames.txt from video.mjs) and the title cards (lib/cards.mjs) into one mp4:
# intro card, walkthrough, outro card, joined with crossfades. A missing card is left out.
# JOIN=cut joins the parts without crossfades (the cards fade from black instead): the walkthrough is then encoded
# once instead of twice, which halves the build time of a long video. PRESET overrides the x264 preset (slow).
set -euo pipefail
cd "$(dirname "$0")"
name=$(basename "$PWD")
cache="$HOME/.cache/feature-video/$name"
out=${OUT:-$(node -p "require('./video.config.json').output ?? '~/Videos/$name.mp4'")}
out=${out/#\~/$HOME}
intro_s=${INTRO_SECONDS:-4.5}
outro_s=${OUTRO_SECONDS:-6}
x=0.7
enc=(-c:v libx264 -preset "${PRESET:-slow}" -crf 18 -pix_fmt yuv420p -r 30)

ffmpeg -v error -y -f concat -safe 0 -i "$cache/frames.txt" -vf "scale=1920:1080:flags=lanczos,fps=30" "${enc[@]}" "$cache/main.mp4"
parts=()
[ -f "$cache/intro.png" ] && {
	ffmpeg -v error -y -loop 1 -t "$intro_s" -i "$cache/intro.png" -vf "scale=1920:1080,fps=30,fade=in:st=0:d=0.6" "${enc[@]}" "$cache/intro.mp4"
	parts+=("$cache/intro.mp4")
}
parts+=("$cache/main.mp4")
[ -f "$cache/outro.png" ] && {
	fade_at=$(awk "BEGIN{print $outro_s - 0.8}")
	fade_in=""
	[ "${JOIN:-}" = cut ] && fade_in="fade=in:st=0:d=0.5,"
	ffmpeg -v error -y -loop 1 -t "$outro_s" -i "$cache/outro.png" -vf "scale=1920:1080,fps=30,${fade_in}fade=out:st=$fade_at:d=0.8" "${enc[@]}" "$cache/outro.mp4"
	parts+=("$cache/outro.mp4")
}

mkdir -p "$(dirname "$out")"
if [ "${JOIN:-}" = cut ]; then
	printf "file '%s'\n" "${parts[@]}" > "$cache/parts.txt"
	ffmpeg -v error -y -f concat -safe 0 -i "$cache/parts.txt" -c copy -movflags +faststart "$out"
	echo "$out"
	ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$out"
	exit 0
fi

inputs=()
for part in "${parts[@]}"; do inputs+=(-i "$part"); done
filter="" label="[0]" offset=0
for i in $(seq 1 $((${#parts[@]} - 1))); do
	prev=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "${parts[$((i - 1))]}")
	offset=$(awk "BEGIN{print $offset + $prev - $x}")
	filter+="${label}[$i]xfade=transition=fade:duration=$x:offset=$offset[v$i];"
	label="[v$i]"
done
mkdir -p "$(dirname "$out")"
if [ ${#parts[@]} -eq 1 ]; then
	cp "$cache/main.mp4" "$out"
else
	ffmpeg -v error -y "${inputs[@]}" -filter_complex "${filter%;}" -map "$label" "${enc[@]}" -movflags +faststart "$out"
fi
echo "$out"
ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$out"
