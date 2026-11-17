---
name: feature-video
description: Record a showcase or walkthrough video (1080p mp4) of a web app feature by driving the real UI with Playwright, with an on-screen cursor, click ripples, captions, keyboard shortcut badges, an editor-style code panel, intro and outro title cards, and data loading cut out. Works for any web app with a login. Use when the user asks for a video, demo, screencast, showcase, walkthrough or recording of a feature, page or flow, wants another video like an earlier one, or wants to change a scene, caption or card of an existing video.
---

# Feature video

A short video that shows one feature working in the real app, with real data.
Captions carry the explanation, so it needs no voice-over. Each video is a
directory with a scene script, title cards and notes, so any part can be changed
and re-recorded later.

Scripts live in `scripts/` next to this file, the starting video in `template/`.

```
scripts/scaffold.sh <video-dir> [repo]       copy the template, find the repo's Playwright
scripts/review.sh <video.mp4> [every]        contact sheets, one tile every N seconds
scripts/review.sh <video.mp4> at <seconds>   one full-size frame
```

In the video directory:

```
node video.mjs                  record every scene (SCENES=a,b for some, SHOTS=1 for a screenshot per scene)
node lib/cards.mjs              render the title cards in cards.html
./build.sh                      encode intro, walkthrough and outro into ~/Videos/<dir>.mp4
```

Faster runs: `FAST=1` skips the waiting part of each `hold` (only for pages
that stay still between actions, such as slide decks); `JOIN=cut ./build.sh`
joins the parts without crossfades and encodes the walkthrough once instead
of twice; `PRESET=medium` overrides x264's `slow`. `vtime()` on the recorder
is the video clock, for placing narration on the finished video.

Frames, cards and intermediate files go to `~/.cache/feature-video/<dir>/`,
never into the repo or a synced folder: a full recording is a few thousand JPEGs.

## Procedure

1. **Existing video?** Read its `NOTES.md` first. It lists the setup, every scene
   with its caption and selectors, and how to change one part. Skip to step 6.

2. **Pick the backend and the data.** The video needs a login you have and data
   for the feature. Find out which stacks exist,
   where their credentials are, and the time range each kind of data covers.
   If the data stopped in the past, set `now` in
   `video.mjs` to just before its end. It shifts the browser `Date` only.
   When the login is the user's own, never type their password: run
   `node lib/auth.mjs <base>/login auth.json` from the video directory (step 3)
   in the background. It opens a visible browser, the user signs in, and it
   saves the session (mode 0600) for `createRecorder({ storageState })`.
   Delete the file once the video is built.

3. **Scaffold** in a directory git ignores, such as `<repo>/.videos/<name>` with
   `/.videos` in `.git/info/exclude`: `scripts/scaffold.sh <video-dir> <repo>`. It writes
   `video.config.json` with the repo path and the Playwright module to import.

4. **Explore before scripting.** Start a dev server of your own (never reuse the
   user's), open each page in a short Playwright script and screenshot it. Find
   test ids, the order of things on screen, and how long queries take. Read the
   page source for test ids rather than guessing.

5. **Write the story, then the scenes** in `video.mjs`:
   - Show what the feature lets people do, not the examples built with it.
     For a platform feature (plugins, an API, a builder), each scene proves one
     capability and the examples appear as evidence. A short showcase of
     finished results right after the intro works as a hook.
   - Intro card, then 4 to 8 scenes, then an outro card with where to start.
     About 2 minutes in total.
   - One caption per claim, one sentence, at most about 15 words and 80
     characters, so it stays on one line. Show the claim on screen while the
     caption is up. `<code>` works inside captions.
   - When the claim is how something is built, show the code next to the
     result with `code(snippet(file, from, to), { mark, side })`. Read snippets
     from the real files so the video shows code that exists. Put the panel on
     the side away from what the cursor points at.
   - Hold 2.5 to 3.5 s on each new screen. Move the cursor to what the caption
     names. Cursor moves take 500 to 900 ms, typing 40 to 70 ms per key.
   - Wrap every action that loads data in `loading()`. It keeps the first
     moment of the transition, cuts the wait, and resumes once the network is
     quiet and no loader is visible. Use `grace: 150` for row clicks and
     `grace: 0` for a `goto`: it pauses before the action, so the blank page
     between two documents never reaches the video.
   - Show shortcuts with `chord(keys, label)` after `blur()`, so the keys reach
     the page and not an input.
   - Prefer real navigation (sidebar, rows, shortcuts) to `goto`, so the video
     shows how a user gets there.
   - Put the state that skipped scenes would have created in `setup`, so
     `SCENES=x` runs work on their own.

6. **Record scene by scene.** `SCENES=<one> SHOTS=1 node video.mjs` and read the
   screenshot in `~/.cache/feature-video/<dir>/shots`. A failing scene saves
   `fail-<scene>.png` there and stops the run. Then record everything once.

7. **Build and review as images.** `node lib/cards.mjs && ./build.sh`, then
   `scripts/review.sh ~/Videos/<dir>.mp4` and read every sheet. Look for loading
   spinners or skeletons left in, captions that cover what they describe, a
   cursor pointing at the wrong thing, and text cut off at the bottom. Check
   details with `review.sh <mp4> at <s>`. Fix, re-record, rebuild.

8. **Write `NOTES.md`** in the video directory from the template: setup, data
   window, every scene with caption and selectors, decisions and quirks.

9. **Report** the mp4 path, its length, the scenes, which backend and data
   window it shows, and anything left that a viewer could notice. Do not upload
   or publish the video unless asked.

## Recorder helpers

`createRecorder` returns these, and each scene receives them as its argument.

| Helper | Does |
| --- | --- |
| `caption(html)` | Shows or swaps the caption; `''` hides it |
| `code(source, { file, start, mark, side, width })` | Editor-style panel with highlighted TS, TSX or JSON; `start` numbers the first line, `mark` lists lines to highlight, `side` is `right` or `left`, `width` defaults to 600; `code(null)` hides it |
| `markCode(lines)` | Moves the highlight inside the panel on screen |
| `keys(labels, ms)` | Key badge only, for a key press done another way (a paste with `fill`) |
| `hold(ms)` | Waits while recording |
| `moveTo(x, y, ms)` | Eased cursor move in CSS pixels of the 1440x810 viewport |
| `pointAt(locator, { dx, dy, ms })` | Scrolls the element into view and moves to it |
| `clickOn(locator, options)` | `pointAt`, then a click with a ripple |
| `scroll(dy, ms)` | Wheel scroll in steps under the cursor |
| `loading(action, { grace, settle })` | Cuts the data loading after `action` |
| `chord(keys, label)` | Key badge, then the keys pressed together |
| `blur()` | Moves focus out of inputs |
| `panel(title)`, `rows(title)` | Table panel by its visible title, and its rows |
| `pause()`, `resume()`, `waitIdle()` | Manual control when `loading` does not fit |
| `shot(name)` | Screenshot to the cache, not into the video |

`snippet(file, from, to)` is exported by `lib/recorder.mjs`: lines `from` to
`to` of a file, dedented, tabs as two spaces. At width 600 a line of about 60
characters fits; start below a long doc comment or pass a larger `width`.

## Gotchas

- Playwright's `clock` freezes `requestAnimationFrame`, so dialogs that animate
  in stay at opacity 0. Use `now`, which only shifts `Date`.
- `waitForLoadState('networkidle')` returns at once after a client-side
  navigation. The recorder counts requests itself.
- A test id that repeats (a card in a list) fails strict mode. Scope it to its
  container: `getByTestId('preview-card').getByTestId('capabilities')`.
- Hover-only controls exist twice in the DOM. Select the visible one:
  `page.locator('text="Only" >> visible=true')`.
- A fresh browser context has empty local storage, so anything the app keeps
  there (installs, dismissed banners) must be done in a scene or in `setup`.
- Screencast frames arrive only when pixels change. A paused stretch shows the
  last frame from before it, then jumps to the newest one on resume.
- `run_in_background` jobs stop after at most 2 hours. Check the dev servers are
  up before a long recording.
- `fill` on a textarea leaves it scrolled to the end. Set
  `el.setSelectionRange(0, 0); el.scrollTop = 0` to show the top.
- A toast in a corner sits under the caption. Hide the caption when the toast
  is the point of the shot.
- `bc` is not installed; `build.sh` uses `awk` for arithmetic.
- `cd dir && rm -rf relative/*` is blocked by a safety check. Remove by
  absolute path.
