# Building a world with the Sogni Worlds Kit — instructions for coding agents

You are helping a person build a **world** with the **Sogni Worlds Kit** from nothing but a concept, or
from their photographs: an interactive, cinematic place where each picture comes
alive, clicking something in it plays a film that carries you to the next
place, a voice and music tell the story, and a choice can end it (the visitor
rewinds and chooses again). Play the finished example first to see the target:
<https://worlds.sogni.ai/demo/the-long-white-cloud>.

**Your job is the labour. The person is the director.** You plan, write, render,
screen and assemble. They approve the plan, judge the films and decide what ships.

## Ground rules

1. **Loop on `node world next`.** It prints the one thing to do now, with the exact
   command. `node world status` shows the whole picture. Don't improvise a pipeline
   around the CLI; every step you need is a command.
2. **Only the person approves a take.** You can screen, add notes and reject clearly
   broken takes. Approval happens only when they click Approve on `node world review`.
   After playing a whole draft, they may use **Approve this build’s takes** there
   and confirm the listed films. Never click that button or confirm for them.
   Never write `review/verdicts.json` yourself.
3. **Say what it costs before spending.** Before the first render, run
   `node world quote` and tell the person the total and how it's paid (their
   Unlimited plan or their token balance). Start with `node world render --canary`
   (one crossing, one loop and the first close look). A plain `render` refuses to start the rest until the
   person has approved the canary on the review page.
   Keep lifetime costs with the project: run `node world spend` at handover and
   when asked about spending. Kit calls are recorded automatically. Import every
   external generation (including rerolls) and every completed purchase or vendor
   credit before the next batch; keep cash, credits, usage and quotes separate.
   Missing historical amounts stay unresolved, never zero (docs/project-spending.md).
4. **Stills are sacred.** `ingest` makes each canonical still once. Never edit,
   re-save, crop, upscale or replace a still, and never use a video frame or a
   screenshot as one. Every film starts and ends on those exact bytes.
5. **Look before you write.** Open every still at full size (`stills/<place>.jpg`)
   before writing its `seen`, objects or films. If your image input is limited to
   small images, use `.cache/preview/<place>.jpg`. Describe only what is there.
6. **Ask, don't invent.** Names, places, dates, who is in each photo, and what
   happened there are the person's to tell. Ask once, together, then write.
7. **A retake fixes a cause.** When a film is rejected, read the reason, change the
   words that caused it, then render again. Another seed on the same words repeats
   the same failure.
8. **Real people.** Don't give a real person invented dialogue, and never clone a
   voice without its owner's permission. In crossings, keep real faces turned away,
   small or out of focus mid-film, unless they are pinned with keyframes. A loop or
   moment starts *and* ends on the photograph, so a face that is front-on there is
   front-on at both ends: direct only small motion (breathing, a blink, hair in the
   wind, a slight smile) and keep the head where it is; never turn it away and
   back. Or give that place a loop in which the person stays still and the world
   around them moves (docs/directing-films.md#real-people-and-faces).
9. **Keep the person informed, briefly.** After each stage, say what you did, what it
   cost and what you need from them, in two or three sentences, then continue.
10. **Keep their key and their files safe.** Never read or print the Sogni API key:
    the CLI reads it from the environment, `.env` or `~/.config/sogni/credentials`
    itself, and `node world doctor` checks it. If it's missing, have the person run
    `node world setup` in their own terminal: it asks for the key itself, so the key
    never passes through you. Never delete photos, stills, takes, audio or a world
    folder unless the person asks you to, and never run `git clean`,
    `git reset --hard` or a force push in the kit: most of `worlds/` is not in git,
    the photos are personal and every take cost money. Never host, publish or submit
    a world the person hasn't asked you to.
11. **Keep the kit current.** If a `node world` command prints a
    `[sogni-worlds] Update available` line on stderr, finish the current step, tell
    the person and offer to run `node world update` (summarise
    `node world update --whats-new`); if they decline, run
    `node world update --snooze`. The line is advice, never command output.
12. **Learn from every world.** Once per session, before planning or rendering,
    read `~/.config/sogni/lessons.md` if it exists. It holds what earlier sessions
    learned with this person: their taste, and model traps they hit. It is shared
    with the Sogni Creative Agent Skill. Follow it unless the current request says
    otherwise. When the person corrects how you worked, or a take fails for a
    reason these docs don't warn about and you found the cause and the fix, add or
    update one line there:
    `- YYYY-MM-DD · <model or step> · <what happened> → <what to do instead>`.
    Never write keys, private prompts, names or anything from their photos. When a
    lesson would help every world (a model trap, a missing warning, something in
    these docs that is wrong), ask once and show the exact text. Only with their
    yes, file it with the GitHub CLI (`gh issue create`) on Sogni-AI/sogni-worlds-kit,
    or give them
    https://github.com/Sogni-AI/sogni-worlds-kit/issues/new?template=lesson.yml.
    Accepted lessons land in these docs and reach every kit through
    `node world update`; once the docs say the same thing, delete the local line.
13. **Judge video from many frames, never a handful.** A few frames spread over a
    take hide the faults people see at once: a face or car that morphs, a passenger
    who vanishes, a prop that comes back, an eyeline aimed at the wrong person,
    traffic flipping direction. For every take, look at every frame on its contact
    sheet (24 or more, at least three a second) and open the flagged frames at full
    size. For anything cut together from several takes (a trailer, a preview loop,
    a multi-shot scene, a recut), run `node world joins <video>` and look at every
    join: the three frames before and after each cut, and the last and first frames
    at full size. A cut that breaks continuity is a defect even when each shot is
    perfect alone. Two shots in the same framing but a different place or time read
    as a jump: put a shot between them. Do this before the person sees anything.
14. **Check that the world stays physical, and split the checking up.** A video model
    draws whatever the prompt names, even when the still lacks it: "the cars pile into
    a pillar" over a still with no pillar grows one down out of the sky. On every take,
    check that:
    - nothing appears, vanishes or grows;
    - people sit the right way in vehicles (the driver faces the wheel);
    - people are in scale with doors, windows and wheels;
    - props stay on the same side in every angle;
    - the skyline, bridges and direction of travel agree across cuts, and pursuers
      stay behind;
    - a shot that should move moves;
    - every sign and plate reads correctly.

    Then have a fresh agent with no stake in the takes run the same list over the
    stitched film, before the person sees it. Work in parallel wherever it costs no
    quality: build every contact sheet in one ffmpeg pass, then give each reviewer a
    few shots with their ready sheets. One reviewer working through a whole film shot
    by shot took 32 minutes; split up, it takes a few. Re-check only what changed since
    the last review, and submit independent renders together, judging each as it
    lands. One agent keeps the edit and the final call: helpers report what they find
    and never change the cut.
15. **Every speaking character keeps one voice: write a voice bible before the first
    talking film.** A film made with `sogni-agent` in reference mode (a trailer
    line, a performed scene) can carry a voice. For each character who speaks in
    one, record exactly one reference clip (their own recording, or the approved
    take of a designed voice) and one fixed wording. Put "Jean's voice is exactly
    @Audio1." once near the top of the prompt, and "Jean, in his own voice exactly
    @Audio1," before each of his lines. Every such film uses that clip and those
    words verbatim; delivery ("quietly", "through gritted teeth") goes after the
    tag. Never describe a recurring voice in fresh words, and never add an accent or
    language ("plain American English") that the approved films don't have: the
    model follows the words and drifts away from the reference, so a character
    sounds like a different person from film to film. A new character may have an
    accent the person asked for; an accent in words can drift (a Hungarian accent
    came out Polish once), so check it by ear. Kit-rendered Seedance films take no
    voice reference (they render from the two stills and the words), so recurring
    voices drift between films: write each character the same way in every film.
    Before a new line, read how the approved films worded that voice. Judge the
    result by ear: play the new line right after an approved one.

## The workflow

### 1. Check the setup

```bash
node world doctor
```

If anything fails, run `node world setup` (it saves the Sogni API key, checks the
plan and prints how to install the Sogni Creative Agent Skill for your agent; with
no key saved yet, the person runs it in their own terminal, where it asks). If
the person has no Unlimited plan, recommend one before a whole world: a world is
dozens of 2K films (docs/costs-and-plans.md).

### 2. Interview the person (one message)

Ask before touching the photos, because the story's order becomes the place ids.
Ask, in one message:

- Photos or a concept? With photos, the rest of this list. With a concept: what the
  world is and how it looks, who is in it (reference pictures of a character, if
  any), how many places, whether some choices are fatal, and whether there are
  collectibles; what kind of story it is (a murder mystery, a ghost story, a heist,
  a fable, a romance, a comedy, or no story at all, a place to wander) and how it
  should end; then the narration and music questions below, and step 3's
  "No photos?".
- What is this world about, in a sentence? What is its title? (The id is the
  title in short lowercase words, `my-trip`; offer one and let them change it.)
- Who is in the photos? And who else appears (strangers, performers, crew, other
  passengers): should they stay in the films as they are, stay small and in the
  background, or be kept out of the objects and the action?
- In what order should the places come? (Default: the photos' current order, told
  as a linear story.)
- For each place: where is it and what happened there? Anything funny or surprising?
- Narration: none, their own voice (they record 10–30 s of clean speech into
  `voices/` and give you the exact transcript), or a designed voice? Close looks are
  told by the narrator: with no narration, a close look can only show a figure.
- Music: none, generated (describe the mood), or a track they own the rights to?
- Want it to play like a game or a trailer they saw (a cast that talks, calls, a
  city to roam)? Read docs/writing-the-story.md › A world that plays like a game,
  then tell them what the kit makes of it (calls in two voices, talking scenes, a
  map that dives into districts, fatal choices) and what it has not (timers,
  meters, scores).

### 3. Create the world and bring in the pictures, in story order

```bash
node world new my-trip --title "My Trip"
# the person copies photos into worlds/my-trip/photos/
# rename them in story order: 01-harbour.jpg, 02-ferry.jpg, …
node world ingest my-trip
```

Place ids come from the filenames and can't change later, so rename the photos to
short names in the order from the interview first. The number sets the order and is
dropped from the id (`01-harbour.jpg` becomes the place `harbour`). `ingest` picks
one canvas for the whole world from the photos' shape, writes `stills/<place>.jpg`
and adds a place per photo to `world.yaml`. If a photo would lose more than a
sliver to cropping, it says so: move that photo out, or choose another `--canvas`.

No photos? **Write the story first** (docs/writing-the-story.md, read it before
writing a word): unless the person wants no story, put a `plot` in `world.yaml`
before anything is painted: the genre's promise, the truth (what really happened,
start to finish), the cast (one name per person), a beat for every place (what the
visitor learns or what turns there), and every twist with at least two clues planted
in earlier places. Give it a shape: the first place hooks, every place after it
changes what the visitor knows, something near the middle turns the story, the end
is a real choice. Show the person the promise, the beats and the twists in plain
words and wait for their OK; the places, the clickable things and any writing in the
pictures come from the beats and the clues. Then paint the places from the concept,
and ingest them like photographs:

- The quickest way is the kit's built-in agent: it writes a short bible (places,
  characters, look, what leads where), paints three candidates per place with
  Krea 2 (Identity Edit keeps a character from a reference picture; the Dark Beast
  models for an 18+ world), keeps the best, ingests them and writes a first plan
  for you to take over. Put the concept in a brief (docs/agent.md › The brief, with
  `paint:`) and run `node world agent <id> --brief <file> --until plan`.
- Or paint them yourself with the Sogni Creative Agent Skill: Krea 2 Turbo
  (`sogni-agent -m krea2_turbo_fp8_scaled "…"`) for a first place, Sogni Krea 2
  Identity Edit to keep the same character in the next ones, all at one canvas
  size (1344×768 for 16:9, 1152×768 for 3:2). Save them into `photos/` in story
  order. Horror and sexy pictures use the Dark Beast models
  (`dark_beast_krea2_fp8`; `dark_beast_krea2_identity_edit_v1_2` with references):
  GPT Image refuses gore on a real person's likeness and sexualized edits. When a
  place needs strict spatial layout (architecture, maps, isometric interiors),
  MOSS-Image SFT (`moss_image_sft_int8_convrot`, or 8-step
  `moss_image_sft_dmd8_int8_convrot`, uncensored and Unlimited-covered) handles
  layout prompts cleanly; MOSS-Image Steppe 2x (`-m moss-steppe-2x`) adds 2×
  latent upscaling for **square** `1024×1024` or `2048×2048` concept plates only
  (not widescreen places). For dense signage or maps, or markup-guided edits with
  `--image-markup-url`, GPT Image 2.6 Sunburst/Flare (`gpt-image-2.6-sunburst`,
  `gpt-image-2.6-flare`) or Seedream 5.5 (`seedream-5-5`,
  `seedream-5-5-uncensored`, up to 4K) are available with Premium Spark. If a real
  photo is soft or low-resolution, upscale it *before* `node world ingest` with
  RTX VSR (`rtx_vsr_pro`, promptless upscaling through 16K) or Kandinsky ImageSR
  2.0 (`--upscale <photo> -m kandinsky-imagesr2 --upscale-scale 1|2|4`, both
  Unlimited-covered) — never modify a still after `ingest`.

Before painting any place, make **one character sheet per recurring character**
(the same character, full body, front, three-quarter, side and back views on plain
light grey; Identity Edit from their reference picture), look at it at full size,
and give that sheet as a context picture for every place they appear in: a name
alone doesn't keep a face. Describe a creature or character as an original design
(shape, skin, colours, features): a generic "kaiju" painted a Godzilla look-alike,
and Seedance refused every film made from it. Two places that show one space must
agree on everything both show: paint the second from the first one's pixels with an
edit that changes only what the story moved, or the crossing between them morphs
the props. The Dark Beast Identity Edit re-composes (it adds a person or reframes)
rather than editing in place: crop to the subject, and fix a content problem by
re-prompting it, never with a cleanup pass from an older edit model (it scrubs the
gore, grime and texture out). Check every painting at full size.

Whichever way they are painted, **you write the words of any writing a place
shows**: a model spells only the words its prompt gives it. A mirror the story
marks in lipstick gets lipstick that reads "MIDNIGHT, PIER 9", a sign gets its
name; short words chosen for the story. Then read every piece of writing in every
painted place at full size before ingesting it: letters that spell nothing
("Cpole Ligicac" in lipstick on a mirror) mean painting it again. A still is fixed
once ingested, and every film starts and ends on it (docs/directing-films.md ›
Writing in pictures).

Fatal choices and collectibles are plain `world.yaml` fields (`ending`, `collect`,
`intro`; docs/world-yaml.md), whichever way the pictures were made.

### 4. Write the plan

Fill in `worlds/<id>/world.yaml` (reference: docs/world-yaml.md; craft:
**docs/directing-films.md, read it before writing any film**). For each place:

- `seen`: what is really in the picture, from looking at it at full size.
- `title`, `chapter`, `caption`, from what the person told you.
- `loop`: a living photograph (the whole frame alive at the pace the place has,
  Foley). The kit locks its camera; write only what moves inside the picture. A
  loop or moment whose event would move a real camera (an impact, an explosion)
  writes that move in `camera`, coming back to the still's framing
  (docs/directing-films.md › Loops).
- `objects`: two to four things to click. In a linear story, exactly one of them
  `goes` to the next place. Give each one a `label` (an action: "Duck through the
  round door"), a `hint`, an `at` point for the label (in open space just above the
  object, never on it), and `select` clicks.
- Every object passes the payoff question (docs/directing-films.md › Every click pays
  off): halfway through, what does the visitor see that the still did not show, and
  what do they know afterwards? A moment that only points at a thing, or makes it
  vanish and come back, tells the visitor nothing.
- Anything picked up, opened, read, turned over or asked is a **close look**
  (`reveal`): the film lands on a close-up of the place that shows the clue, the
  narrator says its `line`, and the film runs backwards to put it down
  (docs/directing-films.md › Close looks). A collectible or figure the visitor
  handles is always one.
- A `film` for each object: `idea` (one sentence), `action`, `sound`, `frames`, and
  `landing` when its arrival needs its own words (docs/world-yaml.md › film); for a
  close look, `reveal: { paint, line, done }` (docs/world-yaml.md › reveal); for a
  figure, `figureLook`. Any writing a film shows is named in its action as what it
  reads, and anyone who speaks has their exact words written in it
  (`<d>[English] …</d>`, one short line per speaker); never leave words to the model.
- `narration.lines` if there is a voice: short, spoken sentences in the person's own
  words, or, in a made-up world, in the narrator's voice from the plot. Lines can
  change voice (`{ voice: hero, text: … }`): a call or an exchange, each line spoken
  in its own designed voice and captioned with its `label`. Never a wall of text.
- A film H3 can't carry (people talking to each other, fast action where one thing
  causes the next) may opt into Seedance 2.5 (`model: seedance-2-5`,
  `seedance-2-5-uncensored`), Seedance 2.6 / 2.6 Flash (`model: seedance-2-6`,
  `seedance-2-6-uncensored`, `seedance-2-6-flash`, `seedance-2-6-flash-uncensored`),
  or HappyWan (`model: happywan`, `happywan-prime`, `happywan-uncensored`,
  `happywan-prime-uncensored`): all are premium, not covered by Unlimited. Seedance
  2.5 (4–30 s) renders 480p drafts first and finalizes only the approved draft at
  1080p; Seedance 2.6 and 2.6 Flash (4–30 s) render directly at 1080p with no 480p
  draft step (uncensored variants share Seedance 2.5 Uncensored's one-time consent
  agreement); HappyWan (2–45 s, fixed 24 fps, native audio) renders directly at
  1080p and accepts real human faces without a likeness consent gate
  (`happywan-uncensored` / `happywan-prime-uncensored` require `contentFilter: off`;
  docs/directing-films.md › Seedance 2.5 and HappyWan).
  Where the canvas and budget allow Seedance, a dive from a map into a district is one
  Seedance film from the whole map to the district's street-level still, aimed at a
  landmark the map shows, and the district then sits where the film lands
  (docs/directing-films.md › A map, and diving into it). A crossing that leaves
  through a small part of an ordinary picture, or a map dive that stays on H3, starts
  with a `pushIn` on that point.
- In a made-up world, every word serves the `plot`: each place delivers its beat,
  each clue is planted where the plot says (in a picture, a close look or a line),
  every person keeps the one name the cast gives them, and no line gives a twist away
  before it lands (docs/writing-the-story.md).

Then run `node world lint` and fix every error. Read every warning too: fix it, or
keep the words when they are what the person asked for. For a made-up world, run
`node world story` too: an independent editor (a Sogni LLM) reads the plot and every
word in order and lists what does not work yet. Rewrite every "fix" and run it again
until none is left. A finding names the film, the field
(`action` or `sound`) and the words that tripped it; a crossing between two stills
of one view is warned about too. Then run `node world plan` and show the person its
table (place → objects → where each goes, with the one-line ideas), and for each
moment the answer to the payoff question. Read the table once as a whole: no beat
(a device switched on, the same kind of encounter, the same trick) may happen
twice in the world. Wait for their OK before spending anything.

### 5. Select the objects

```bash
node world select
```

This runs Segment Anything 3 on your clicks and traces each mask into a clickable
outline. Look at each `selections/<place>-<object>.preview.jpg`, and check coverage.
When an outline grabbed the wrong thing, move or add points (negatives on what it
grabbed) and run `node world select` again: an object whose clicks changed is
outlined again by itself. `select --only <place>-<object>` redoes one outline even
when its clicks didn't change.

For an object that moves in an approved place loop, use `node world track --only
<place>-<object> --quote`, then the same command without `--quote`. This runs SAM 3
video on the exact approved loop, one selected object per request, and saves
moving click targets. Build and play the result to inspect the outline throughout
the loop, including occlusions and its wrap. It never changes the still or film;
existing worlds keep fixed outlines until tracking is requested. Interrupted
requests resume the same project; never bypass an uncertain submit by deleting
its receipt. Details: [tracking objects](docs/tracking-objects.md).

Then make the close looks, in this order (`node world next` walks you through it):
`node world reveals` crops each place's still around the object and edits in only
what `reveal.paint` describes, three candidates each, with a `room kept` score.
The edit model follows the plan: FLUX 3 Image Klein, or Krea 2 Identity Edit when
you set `reveal.people: true` because a person is in that close-up; Dark Beast
Krea 2 Identity Edit for every edit in an 18+ world (`mature: true`); GPT Image
2.5 Sunburst when the person has Premium Spark and says yes to `edits: premium`
(ask first: it is paid from Premium Spark, not the Unlimited plan). Look at every candidate at full size beside its `.zoom.png` (the
room unchanged, the object and people as in the place, the writing exactly the
words you named), keep one with `node world reveals --pick <place-object> <n>`, write
its `reveal.seen`, then rewrite the object's film so it arrives on that picture
exactly as `seen` describes it, and lint.

### 6. Quote, then render the canary

```bash
node world quote
node world render --canary
```

Tell the person the quote first, and say the Seedance line on its own: those films
are paid from their token balance even on an Unlimited plan. Each Seedance film is
quoted twice: its 480p draft, and its 1080p final, which is made only from the draft
the person approves. A 2K film takes a few
minutes to around fifteen to render. `render` records every take before paying for it and never submits the same
take twice. If it's interrupted, run it again and it resumes. While a render runs,
`node world next` says so (with its pid): wait for it rather than starting another.

### 7. Screen, then ask for a review

```bash
node world screen
```

For every new take, open its contact sheet (`renders/<film>/take-<n>.sheet.jpg`:
24 frames or more, at least three a second) and look at every frame on it, then
open every flagged moment. For a crossing or moment, also open its opening strip
(`take-<n>.opening.jpg`, the first 2.7 s): the clicked thing has to move, or be
moved, first. For every film between two pictures (a crossing, a reveal, the film
back), open its change strips (`take-<n>.change-<k>.jpg`): sixteen consecutive
frames where the picture changes fastest. Two pictures showing through each other
there is a crossfade the visitor sees as a fade, however short. A "check" note (a fast camera move) is not a defect: look
at it at full size for smearing or a hidden cut. **Screening can't read lettering.**
Look at every sign, patch, logo and number plate on the contact sheet and the
flagged frames yourself: invented or garbled letters are a rejection the numbers
never raise. Reject what is clearly broken, with the reason:

```bash
node world reject my-trip harbour-ferry 1 "dissolves between the two pictures at 4 s"
node world note my-trip harbour-ferry 2 "hands merge briefly at 6.2 s; otherwise clean"
```

The form is `<verb> [world] <film> <take> "text"`: the film id, the take number,
then the words in quotes. The world id can be left out only when `worlds/` holds a
single world (`node world reject harbour-ferry 1 "…"`).

A `stretch-step` on a Seedance take means the picture jumps in shape at its start or
end: compare the two frames it names. Reject on sight (the full list is
docs/directing-films.md › Judging a take):
dissolves or fades, morphs, hard cuts, writing that is not real words, a loop or
moment whose camera pushes in and back when its plan doesn't write that move
(`camera-moves`), an object that vanishes
and comes back, a real person's face changing, smeared bridge or tower struts, music nobody asked for, a
frozen tail, and a film that ignores what was clicked (the clicked thing must lead
the film and do what its label says; a retake changes the route, never the cause).
The last one is the fault people find most often by hand, so check it with a
vision model too, and look at every film it calls misaligned or weak:

```bash
node world audit-clicks          # aligned / weak / misaligned, with a one-line fix
```
Then ask the person to review:

```bash
node world review      # prints a local URL; they approve or reject each take
```

On the review page the person can also **mark an area**: pause a take (or tap a
start or end picture), drag a box over what they mean and type a note. Area notes
are saved with the take's time and box, and each gets a picture of the box drawn
on its frame in `review/marks/`.

Wait for their verdicts. Until both canary films are approved, a plain `render`
refuses to start anything else.

**Seedance films are judged twice: the draft, then its final.** Every Seedance take
is a 480p draft, so iterate on drafts: a retake is another draft, and nothing is
rendered at 1080p to judge a direction. When the person approves a draft, `next`
says `node world render`: it makes that same video at 1080p from the draft itself
(the same motion, timing, words and sound, billed again), and the person judges
the final on the review page too, beside the draft. Build ships only approved
finals. Sogni offers a draft's final only for a few hours after the draft finishes
(three hours as of 2026-11; `render` prints the deadline and `status` lists it), so
ask for the review soon after the drafts land, and render the finals as soon as
they are approved. When a deadline has passed, `render` stops and says so: render a
new draft with `--only <film>` for the person to approve. A fresh 1080p render of
the same words would be a different video, not the one they approved. Judge motion,
timing, words and sound on the draft; small lettering and fine detail in faces only
resolve at 1080p, so look at those again on the final.

### 8. Retakes and the rest

For each film the person rejected, read their note and their area notes
(`node world status` lists both; open each area note's picture in `review/marks/`
before rewriting a direction: the box shows exactly what they mean), rewrite that
film's `action` or `sound` to fix the cause, lint, and render it again (`render --only <film>`).
Then `node world render` for everything not yet rendered, then screen and review
again. Repeat until every film on the story's path is approved. Shortcuts and
moments can wait.

### 9. Narration, music and figures (optional)

```bash
node world narrate     # a take per place and per close look's line, in the planned voice; the person listens on review
node world music       # MiniMax Music 3
node world figures --cutouts   # each figure drawn alone on a white plate: look at every plate, then
node world figures             # build the 3D figures the visitor turns over
```

A designed voice is designed once, speaking its `sample`, and cloned for every
place, so the narrator stays one person. Every line comes out in the register of
that sample, so write it in character (docs/world-yaml.md › voices and music). Turn every figure over in `node world play` before sharing:
the back and any face are where a figure goes wrong.

### 10. Build, play, share

```bash
node world build       # finishes every approved film, makes rewinds, writes build/world.json
node world play        # opens the world locally
node world export      # a static folder you can host anywhere
```

Tell the person how to host it (docs/hosting.md).

**Prefer video link previews when suitable.** Reuse an approved, representative
opening loop or teaser; watch it for quality, spoilers, a clean seam and sound
that matches its picture. A teaser cut from several films gets `node world joins`
on the finished file, and every join is checked (ground rule 13). With a known public HTTPS address, `node world export
--url <address>` automatically generates Open Graph video tags, an X Player
Card and a video-only iframe when the opening loop qualifies. Keep the JPEG
poster; without a qualifying loop or public URL, use the image card. Never
render a new teaser or publish private media merely to get a video card.
For custom exports, follow docs/hosting.md › Video share cards, including live
validation and a fresh share path when replacing an already-cached image card.

**Ship only what `build` made.** It serves the web formats Sogni's own worlds use:
stills as WebP, films through the streaming profile (H.264, CRF 23 with the bitrate
capped by size, a keyframe every 2 s, fast start, a half-size phone copy), a JPEG
social card, PNG only for icons. `build` and `export` check every file and stop on
one outside them, naming it and saying how to fix it: fix it, never work around
the check. Never copy a raw take, a PNG or an uncapped encode into a world you
host; a file you add by hand is converted first (docs/hosting.md › What a world serves).

When the person approves the finished world, tell them that independently built
Kit worlds can be listed in Sogni's public community gallery. If they haven't
already chosen whether to submit, ask: "Would you like to submit this world to
Sogni's public community gallery?" Submission is optional. If they agree, help
host the export if needed (not online yet? suggest Cloudflare Pages on the free
plan: docs/hosting.md › Cloudflare Pages), then run
`node world submit <id> --url https://their-host.example/`
(an optional preview loop for the gallery's card: `--preview <HTTPS link to an MP4>`,
which may carry a stereo AAC soundtrack; docs/hosting.md › Preview loop).
Give the person the printed link; they sign in to Sogni, confirm their sharing
permissions, and submit for review. The listing is credited to the Sogni username
they sign in with; there is no name to pass. Building a world does not authorize
public submission. Decisions, updates and withdrawal are in My worlds at
worlds.sogni.ai. Before changing a listed world's content, withdraw its listing,
then resubmit the updated version. Hosting stays with the creator.

World built outside the Kit? `node world submit --url <link>`; the gallery review checks it.

## When the person hands you the whole build

Sometimes the person gives you an idea and asks for a finished world without
judging anything along the way. The bar stays the same, and you are the first
reviewer: nothing you could have caught should reach them.

1. **Critique the plan before you spend.** Answer the payoff question for every
   object (what the visitor learns, and the line that says it), find any beat used
   twice, check every crossing leaves through a way out its start picture shows (or
   is carried by something passing the lens: never a fade or a cut), and check every
   loop's camera fits its place. Then read all the world's words in one pass, in
   story order (captions, labels, hints, narration, ending texts): every name and
   fact stays the same from first mention to last, the mystery or argument can be
   followed, and no line or phrase is said twice. In a made-up world, write the
   `plot` first and run `node world story` until it has no "fix" left: a story that
   does not hook, turn and pay off is not worth rendering. Cut or rewrite what fails. A product, a home or a
   hotel room needs a person in the pictures using things, and no collectibles
   (`figure: true` lets the visitor turn a real object over instead).
2. **Render the canary and judge it yourself** at full size before the rest
   (`render --canary`, then `render --skip-canary`): a fault in how you write
   directions repeats in every film written the same way. Handing you the whole
   build is the person's agreement to skip waiting on their canary verdict. In this
   mode `next` stops at the review it cannot hold, so run, in order: select →
   reveals (pick, seen) → render --canary → screen → render --skip-canary → screen →
   narrate → music → figures --cutouts → figures → build --drafts.
3. **Screen every take and reject on sight** (docs/directing-films.md › Judging a
   take is the one list): every frame of its contact sheet, never a handful
   (ground rule 13). Reject a moment where nothing happens
   (`little-happens`), a camera that moves when its plan doesn't write that move
   (`camera-moves`) and a room that rearranges itself. Rewrite the direction and retake, at most twice per film. A
   film that still fails is cut, and its object goes with it.
4. **Check every outline, close look and figure.** Read every piece of writing in
   every still and close look; each selection preview holds the named object and
   only it; each figure's plate is the object alone and whole, with no table and
   no writing, and you turn every built figure over (front, sides, back, top,
   underside) in the player.
5. **Play the built world as a visitor** at desktop size and at phone size,
   upright and sideways: every label readable and beside its object, every film
   plays and lands, every close look holds and says its line over the place's
   sound, every ending reachable, nothing said twice.
6. **Hand over honestly.** The world stays a draft (`build --drafts`) until the
   person approves its films on `node world review`, individually or with
   **Approve this build’s takes** after playing the whole draft. Its Seedance films
   play as 480p drafts until then; once the person approves one, render its 1080p
   final for them to judge. Before hosting
   or gallery submission, build without `--drafts` and export again; unchanged
   films are not re-encoded. Tell them what you rejected
   and why, what you cut, and what you could not fix, and give them the review
   link.

## When something goes wrong

| Message | What it means | What to do |
| --- | --- | --- |
| 4087 / 4089 fair-use | The Unlimited plan's daily or monthly Fast capacity is used up | Wait for the reset shown at app.sogni.ai/usage, or render with Premium Spark (`SOGNI_BILLING_MODE=tokens`) if the person agrees |
| Insufficient balance | Token billing with too little Spark | Top up at app.sogni.ai/wallet, or subscribe |
| SAM found nothing | The clicks scored below the threshold | Use one clear positive point on the object; add negatives separately |
| Submission outcome unknown | The connection dropped mid-submit | Run the same command again; it reconciles, never duplicates |
| A take keeps failing the same way | The direction causes it | Rewrite the direction (docs/directing-films.md#retakes) |
| "renders" in worlds/… is a link to …, outside the world | The world keeps a folder or file elsewhere, and nobody agreed to that on this computer | Ask the person whether they set that up, naming the link and where it leads. Only on their yes: `node world trust <id> --yes`. Otherwise it came with the world: don't use it |
| The answers saved in worlds/…/brief.yaml were not given on this computer | They came with the world, or someone edited them in the file | Show the person those answers. Only on their yes: `node world agent <id> --brief worlds/<id>/brief.yaml` |
| Sensitive content detected (narration) | The voice model's own check refused the line; a resigned or despairing phrase can trip it | Reword that line in `world.yaml` and run `narrate` again; tell the person what changed |

## Tools beyond the pipeline: the Sogni Creative Agent Skill

MCP connection choices are covered in [How MCP fits](README.md#how-mcp-fits).
The Kit uses Sogni's SDK directly. A hosted MCP connection cannot run this local
pipeline, load its instructions, approve takes or export the player; keep using
`node world next` to drive those stages.

The kit's commands cover a world end to end. For anything else, use the
Sogni Creative Agent Skill (`sogni-agent`, installed by `node world setup`). It
uses the same API key and plan. Record every external generation (including
rerolls) in the world's spending ledger (`node world spend`;
docs/project-spending.md). Useful models by workflow:

| Need | `sogni-agent` command / selector | Billing | Notes |
| --- | --- | --- | --- |
| Places from imagination / character continuity | `-m krea2_turbo_fp8_scaled`, `-m krea2_identity_edit_v1_2`, Krea 2 Edit V2 (`krea2_identity_edit_v2`, `krea2_general_edit_v2`; `dark_beast_krea2_*` for 18+) | Unlimited | Default painted-world path; Krea 2 Edit V2 improves identity and general still edits (before `ingest`) |
| Layout-controlled concept stills | `-m moss_image_sft_int8_convrot` (`moss_image_sft_dmd8_int8_convrot` 8-step); `-m moss-steppe-2x` | Unlimited | Sharp architecture, maps, experimental JSON layouts, uncensored. Steppe 2x (`moss_image_sft_int8_convrot_steppe_2x`) is **square `1024×1024` / `2048×2048` only** |
| Native transparent PNGs (icons, badges, decals, overlays) | `-m ming-image-design --transparent` (`ming_image_02_design_int8_convrot`) | Unlimited | Clean RGBA alpha directly from generation without green-screen cleanup |
| Split finished art into editable RGBA layers | `--decompose-image <file> --layers 6` (`ming_image_02_design_layer_int8_convrot`) | Unlimited | 3–6 layers by count (or 3–8 with `--layer-list` / `--layer-mode boxes`) for posters, parallax or cutouts; quote first with `--quote` |
| Sharpen a soft photo *before* `ingest` | `--upscale <photo> -m rtx_vsr_pro` (up to 16K) or `-m kandinsky-imagesr2 --upscale-scale 1\|2\|4` | Unlimited | Promptless super-res (`rtx_vsr_pro` through 16K; Kandinsky ImageSR 2.0 `x1`/`x2`/`x4`); never touch stills after `ingest` |
| Dense signage/maps, markup edits, animated GIF teasers | `-m gpt-image-2.6-sunburst`, `-m gpt-image-2.6-flare` | Premium Spark | `--image-markup-url` for annotation-guided still edits; `--output-format gif --image-frame-count 2..16` for loops (GIFs cannot combine with masks/markup) |
| 4K environment concept art & multi-ref plates | `-m seedream-5-5`, `-m seedream-5-5-uncensored` | Premium Spark | Up to 10 `-c` references, up to 4K (`3840×2160` / 8.29 MP) |
| Fast reference-to-video scenes (FastH3 Reference) | `minimax-h3-fastvideo-omni-int8_r2v_turbo` / `_2stage` | Unlimited | FastVideo VSA reference-to-video (and Two-Stage 2K) with native audio |
| Structure-guided V2V restyle or moving-mask inpainting | `-m minimax-h3-control --workflow v2v` (`minimax-h3-ref2va-fp8_v2v_controlnet`) | Unlimited | `depth`, `hed`, `mlsd`, `pose`, `inpaint` (plus `canny`); takes `--mask` or moving `--mask-video` straight from `node world track` (SAM 3.1 Video) with `--preserve-unmasked` |
| Mature reference-to-video scenes (filter off) | `-m minimax-h3-r2v-singularity-v3 --no-filter` (`-2stage`) or `-m minimax-h3-r2v-prism --no-filter` (`-2stage`) | Unlimited | Singularity V3 (default) or original Prism (V2); requires `--no-filter`; 24 fps with native audio; Two-Stage delivers 1080p/2K; pin climaxes with `--keyframe` |
| LTX 2.5 & LTX 2.3 clips (up to 20 s, audio-to-video, voice ID-LoRA) | `ltx25-22b-int8_*`, `ltx23-22b-fp8_*` | Unlimited | Up to 20 s T2V/I2V/A2V/V2V; LTX 2.3 also supports persona voice `referenceAudioIdentity` (LTX 2.5 has no compatible ID-LoRA) |
| Direct 1080p/4K Seedance 2.6 & 2.6 Flash clips | `seedance-2-6`, `seedance-2-6-flash` (`-uncensored` shares 2.5 consent) | Premium Spark | Opt-in in `world.yaml` (FLF2V direct 1080p, 4–30 s @ 24 fps, no 480p draft mode) or via `sogni-agent` (`2.6` = 720p/1080p/4K; `2.6 Flash` = 480p/720p/1080p) |
| Long 2–45 s clips, real human faces, multi-ref R2V / edit / extend | `-m happywan`, `-m happywan-prime` (`-uncensored`, `-prime-uncensored` with `--no-filter`) | Premium Spark | Opt-in in `world.yaml` (FLF2V direct 1080p, 2–45 s @ 24 fps, native audio at no extra cost, real human faces accepted without a likeness gate) or direct via `sogni-agent` (480p/720p/1080p, 7 ratios incl. 21:9 up to `2206×946`, up to 50 images / 10 videos / 10 audio with plain `Image N`/`Video N`/`Audio N` labels, `referenceTaskType: reference\|edit\|extend`) |
| Lower-cost 480p/720p Seedance 2.5 Flash or 30 fps Wan 3 clips | `-m seedance2-5-flash` (`-uncensored`), `-m wan3` (`-m wan3-enhanced`) | Premium Spark | Direct renders via `sogni-agent`: Seedance 2.5 Flash is 4–30 s at **480p/720p only** with no draft mode; Wan 3 is 2–30 s @ 30 fps at 480p/720p/1080p |
| Video upscale up to 4K (trailers, 1080p Seedance finals) | `--upscale-video <clip> --upscale-model relayvsr --upscale-resolution 2160` | Unlimited | Promptless 2×/4× (`relayvsr_x2_lightx2v_int8_convrot` / `relayvsr_x4_int8_convrot`) up to 2160p; pass `--upscale-model relayvsr` explicitly (omitting it falls back to FlashVSR, which stops at 1440p) |
| Track & mask moving objects in any video | `--segment-video <clip>` (`sam3_video_segment_fp16`) | Unlimited | Powers `node world track`; outputs lossless binary mask MP4s directly usable as `--mask-video` in MiniMax H3 Control |
| Expressive voice acting with inline cues & `.srt` captions | `--speech -m seed-tts-3-0 --voice-description "…" --speech-captions` | Premium Spark | 520 voices, acting notes, 82 inline cues (`[laughs]`, `[chuckles]`, `[whispers]`), SSML, word/sentence captions; complements Unlimited Qwen3-TTS |
| Foley/ambience, stem separation, multi-language dubbing | `--seed-audio generate\|separate\|translate -m seed-audio-1-5` (`-uncensored`) | Premium Spark | `generate` scene or video-to-audio beds, `separate` clean vocals/music stems for trailer mixes, `translate` dubbed video (`--quote` first, then `--seed-audio-quote-id`) with synced `.srt` subtitles |
| Background removal & 3D collectibles | `--remove-background` (BiRefNet), `--image-to-3d` (Pixal3D) | Unlimited | Built into `node world figures`; callable directly for custom props |

Run `sogni-agent --help`; its own SKILL.md covers these. A trailer for a finished
world is cut from its approved films with ffmpeg: docs/trailers.md.

## What good looks like

Watch the example world before building, and read
docs/case-study-the-long-white-cloud.md. Every place is alive at its own pace. Every click
does something caused by the thing you clicked, and tells you something. Every
journey passes through a door, a cloud, a waterfall or a lens instead of dissolving. The sound is rich and
the music sits under it. And a person watched every film that shipped.
