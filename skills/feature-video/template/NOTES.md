# <Video title>

Output: `~/Videos/<dir>.mp4`, <length>, recorded <date> on <machine>, branch `<branch>` at `<commit>`.

## Setup

- Backend: <which stack, port, how it was started, which login>.
- Data: <signals and the time window that has data>; `now` in `video.mjs` is <value or unset> because <reason>.
- Dev servers: <command for each, with the env vars it needs>.
- Other state: <installs, feature flags, seeded rows>.

## Scenes

| Scene | Caption | What happens | Selectors that matter |
| --- | --- | --- | --- |
| `name` | text | clicks, typing, navigation | test ids, text, roles |

## Changing one part

1. Edit the scene in `video.mjs`, or the card in `cards.html`.
2. Check it alone: `SCENES=<name> SHOTS=1 node video.mjs`, then look at `~/.cache/feature-video/<dir>/shots`.
3. Record everything: `node video.mjs`. A partial run is for checking only; the final video comes from a full run.
4. `node lib/cards.mjs && ./build.sh`, then review the result with the skill's `scripts/review.sh`.

## Decisions and quirks

- <what was tried and dropped, selectors that needed scoping, timing that matters>
