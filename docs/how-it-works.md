# How it works

A world is built in ten steps. Each step is a command, each command writes files
into `worlds/<id>/`, and `node world next` reads those files to tell you (or your
agent) what comes next.

## Contents

- The pipeline at a glance
- A world's folder
- Each step: what it does, which model, which files
- Why it's built this way

## The pipeline at a glance

| # | Command | Model / tool | Writes |
| --- | --- | --- | --- |
| 1 | `new` | — | `world.yaml` from the template, empty folders |
| 1b | *(paint, when there are no photos)* | Krea 2 Turbo (`krea2_turbo_fp8_scaled`) · Sogni Krea 2 Identity Edit, via the built-in agent or the Creative Agent Skill | `photos/<place>.png` |
| 2 | `ingest` | sharp | `stills/<place>.jpg`, `stills/index.json`, places in `world.yaml` |
| 3 | *(your agent)* | its own vision | `world.yaml`: story, objects, film directions |
| 4 | `lint` · `quote` | the SDK's cost estimate | nothing: problems and a price |
| 5 | `select` | Segment Anything 3 (`sam3_image_segment_bf16`) | `selections/<place>-<object>.{json,png,preview.jpg}` |
| 6 | `render` | MiniMax H3 FastH3 FLF two-stage (`minimax-h3-fastvideo-int8_flf2v_turbo_2stage`); Seedance 2.5 first-and-last-frame for a film that asks for it | `renders/<film>/take-<n>.{json,mp4}` |
| 7 | `screen` · `note` · `reject` | ffmpeg | `take-<n>.screen.json`, `take-<n>.sheet.jpg`, notes |
| 8 | `review` | a local page | `review/verdicts.json` (your decisions), `notes.json` and `still-notes.json` (your area notes), `marks/` (the frames you drew on) |
| 9 | `narrate` · `music` | Qwen3-TTS · MiniMax Music 3 | `audio/narration/<place>.*`, `audio/music/*` |
| 10 | `build` · `play` · `export` | ffmpeg · sharp · Vite | `build/world.json` + finished media in the web formats (WebP stills, films through the streaming profile, a JPEG social card) · a static site |

## A world's folder

```
worlds/my-trip/
  world.yaml            the plan (the only file written by hand, by your agent)
  photos/               your originals, never modified
  stills/               one canonical still per place, made once
  keyframes/            optional stills pinned inside a film
  voices/               optional recordings for a cloned narrator
  music/                optional music you own
  selections/           outlines of the clickable objects
  renders/<film>/       every take of every film, each with its receipt
  audio/                narration and music takes
  review/               verdicts.json, notes.json, still-notes.json and marks/
  build/                the finished world: world.json + stills/ (WebP) + films/ + audio/ + social.jpg
```

The plan, verdicts and receipts are small, and git keeps them. Photos, stills,
keyframes, voice recordings, the outline previews (a copy of your photo), the
area-note pictures (frames of your takes) and all rendered media are large and
personal, so `.gitignore` leaves them out. Two things
to know before you push a world to a public repository:

- **Receipts name your Sogni account.** Each take's receipt in `renders/` and
  `audio/` records the Sogni username it was rendered under, next to the job id, so
  a render can be traced. Leave `renders/` and `audio/` out too if that matters to you.
- **Your review stays on your machine.** The review page is served on 127.0.0.1
  only, and nothing on it is sent anywhere; only your verdicts and area notes are
  written, under `review/`.

### Folders you keep elsewhere

Any of these folders, one film's folder or a single photo can be a link to another
place, such as `renders/` on a big disk. A world can also come from someone else, so
a link that leads out of its folder counts only once you agreed to it on this computer:

```bash
node world trust my-trip            # lists each link and where it leads, then asks once
node world trust my-trip --forget   # takes that back, and the answers saved in brief.yaml
```

The kit keeps this in `~/.config/sogni/worlds-trust.json`, outside every world. A link
that leads somewhere else later is asked about again, and so is a new link inside a
linked folder. `build/` can be a link; the files in it can't. Your yes belongs to the
world's folder: another world put in its place may use the same links and the same
saved answers, and anything different is asked about.

Worlds that were there before the kit first kept this record go on as they were, also
in other copies of the kit you have used on this computer: the first command names
their links once. A copy on a disk that isn't connected at that moment follows when you
start it again. If your home folder can't be written, nothing is remembered: each
command says so, and the worlds that are there work as before.

## Each step

### 1–2. Stills

`ingest` chooses one **canvas** for the whole world: the H3 shape closest to most
of your photos (3:2 is 1152×768, 16:9 is 1344×768, and so on, up to H3's limit of
1,032,192 pixels). Each photo is then:

1. rotated upright
2. converted from its colour profile to sRGB
3. centre-cropped to the canvas shape
4. resized (Lanczos, never enlarged) to the delivered film size, twice the canvas
5. saved once as JPEG quality 95 with full colour resolution

That file is the place from then on. Masks are traced on it, and every film that
starts or ends there is pinned to it. It is never served as it is: `build` serves
a WebP copy of the same pixels.

### 3. The plan

Your agent looks at each still at full size, interviews you, and writes
`world.yaml`: what's in each picture (`seen`), what to click (`objects`), where each
click leads (`goes`), and a direction for every film. The craft is in
[directing-films.md](directing-films.md) and the format in
[world-yaml.md](world-yaml.md).

### 4. Checks before spending

`lint` refuses a plan whose structure would break a render (ids, destinations,
points, frame counts, dialogue markup) and warns about wording in film directions
that often goes wrong with the models; the writer decides each warning. `quote`
prices everything not yet rendered.

### 5. Objects

`select` sends your agent's clicks (positive points on the object, negative points
on its neighbours, an optional box) to Segment Anything 3 on a 1536-pixel copy of
the still. It traces the returned mask into an SVG outline and draws a preview so
the agent can check it grabbed the right thing.

### 6. Films

`render` assembles each film's prompt: MiniMax's alignment line, `[Shot 1]` with
your agent's direction, its sound, and `non_diegetic_music: N/A`. It then sends
the two stills as first and last frame, plus any keyframes, and asks for
first-and-last-frame two-stage at the world's canvas, 24 fps and 4 steps. Before
submitting, it writes a journal that reserves the take. If the connection drops,
running it again finds that journal and follows the same job rather than paying for
a second one. The returned file is checked against its SHA-256 and kept exactly as
delivered.

A film with `model: seedance-2-5` is sent to Seedance 2.5 instead, in the same
first-and-last-frame mode: each still resized (never cropped) to the Seedance shape
nearest the canvas, the direction with its spoken lines as quoted speech, whole
seconds, its own sound, paid in tokens. A crossing with a `pushIn` is rendered from
a crop of its first still around that point. Every Seedance take is a 480p draft
(`seedanceDraft`). Once the person approves one, `render` makes its final: the same
video at 1080p, which Sogni renders from the draft's own stills, words, length, seed
and sound (`seedanceDraftJobId`, nothing else sent). The final is a new take whose
receipt names its draft (`finalizes`); the person judges it, and build ships only
approved finals. A draft can be finalized only until the deadline Sogni reports with
it (its receipt's `draftExpiresAt`); after that `render` refuses and asks for a new
draft.

`--canary` renders just the first crossing, the first loop, the first close look and
the first Seedance film (its draft, then once approved its final), so you judge the
quality before paying for the rest.

### 7–8. Judging

`screen` checks each take:

- size, frame count and sound
- whether the first and last frames match the stills
- hard cuts, structure breaks and dissolves (a fast camera move is only a "check"
  note)
- frozen endings on crossings, loops where almost nothing moves, seam flashes and loudness

It also draws a contact sheet. Screening can't read lettering, so your agent looks
at the sheets (every sign, patch, logo and plate included), rejects what is
clearly broken, and notes anything doubtful. Then `review` opens a page where you
watch the remaining takes side by side, with sound, and approve or reject each.
Pause a take, drag a box and type a note to say exactly where something is wrong:
the note is saved with its time and box, and the frame with the box drawn on it
goes to `review/marks/` for your agent to open before it rewrites the direction.
Verdicts are pinned to the file's SHA-256, so a new file never inherits an old
approval.

### 9. Voice and music

`narrate` reads each place's lines in one take:

- a **clone** of a recording you own (Qwen3-TTS voice clone, from 10–30 seconds of
  clean speech and its exact transcript), or
- a **designed** voice.

It then checks the ending wasn't clipped, times every line for subtitles, and
normalises the loudness. `music` generates a score with MiniMax Music 3, or measures and
normalises a file you own.

### 10. Build and share

`build` takes the newest approved take of every film and:

- levels its sound to the world's one scene level (−22 LUFS, six under the narrator)
- keeps every film at the size it was rendered (a Seedance film stays 1080p, never
  enlarged; world.json marks it `fill` and the player stretches it onto the world's
  frame, undoing the squeeze its stills were sent with), and puts a crossing's
  push-in in front of it
- encodes a 2K file and an exact half-size copy for phones through Sogni's
  streaming profile: H.264, CRF 23 with the bitrate capped by size (12 Mbps at
  2K, 4.5 Mbps for the half-size copy of a 3:2 world), a keyframe every 2 s, fast start
- renders a reversed copy of every crossing, so Back plays the journey in reverse
- writes the stills as WebP, figure icons as WebP, and a 1200 × 630 JPEG social
  card from the opening still; copies narration and music (a place's own WAV
  track becomes MP3)
- checks every file the world serves against those formats, and stops if one is off
- writes `build/world.json` ([format](world-json.md))

Objects whose film isn't approved yet are left out, and `build` lists them.
`play` opens the world locally. `export` checks the formats again, then makes a
static folder you can put on any web host ([hosting.md](hosting.md), which lists
the formats under "What a world serves").

## Why it's built this way

- **A plan file, not a chat log.** Everything that matters is in `world.yaml`, so any
  agent (or you) can pick the world up tomorrow.
- **Journal before paying.** A lost connection mid-submit is the moment duplicate
  bills happen, so every paid job is written down before it is sent.
- **The person decides.** Automatic checks catch the obvious failures. Only a person
  can say a film is good.
- **The player only plays approved files.** `build` writes the world from verdicts,
  so an unreviewed film can't ship by accident.
