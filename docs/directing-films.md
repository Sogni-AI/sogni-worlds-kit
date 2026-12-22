# Directing films

This is the craft. The code only does what these rules describe. Every rule
below cost at least one rejected film to learn, most of them while we built the
three official worlds on [worlds.sogni.ai](https://worlds.sogni.ai).

## Contents

- The kinds of film — read first
- The recipe (why first-and-last-frame, why two-stage)
- Writing a direction — the `action` field, with a real example
- Writing sound — the `sound` field
- Crossings: how to get from one picture to another (and diving into a map)
- Loops: living photographs — read before writing a loop's or moment's `camera`
- Moments and surprises
- Close looks: reveals — read before writing any moment
- Writing in pictures
- Real people and faces
- Choosing objects and clicks
- Every click pays off — read before choosing objects
- Seedance 2.5: the films H3 can't carry — read before giving a film a `model`
- Lengths
- Judging a take — what to reject on sight
- Retakes
- What the linter checks

## The kinds of film

| Kind | Starts on | Ends on | Camera | What it is |
| --- | --- | --- | --- | --- |
| **loop** | this place's still | the same still | locked (the kit says so), unless `camera` writes a move that comes back | The photograph comes alive: water moves, people breathe and shift. Plays whenever you are here. |
| **crossing** | this place's still | the next place's still | moves | A journey caused by something in the picture: a door, a boat, a guitar, a breath on the lens. |
| **moment** | this place's still | the same still | locked (the kit says so), unless `camera` writes a move that comes back | Something happens here (a parrot lands on the car mirror) and the scene returns to rest. |
| **reveal** | this place's still | the object's close look | moves in | The object is picked up, turned over, opened, or the person turns to answer: the film lands on a close look and the world holds there. |
| **back** | the close look | this place's still | moves out | When the visitor is done looking, the object is put down and the place resumes. The kit makes it by playing the film in backwards, unless you write one. |

A place has one loop, and two to four objects. Each object either **goes**
somewhere (a crossing), makes a **moment**, or opens a **close look** (a reveal
and its film back).

## The recipe

Every film uses one model and one mode unless it asks for another: **MiniMax H3,
FastH3 first-and-last-frame, two-stage** (`minimax-h3-fastvideo-int8_flf2v_turbo_2stage`).
The kit sets this for you. A film H3 can't carry may opt into Seedance 2.5,
Seedance 2.6 / 2.6 Flash, or HappyWan, in the same first-and-last-frame mode
(below, › Seedance 2.5); no other model or mode is offered, on purpose.

- **First-and-last-frame (FLF)** pins frame 0 to the start picture and the final
  frame to the end picture. It is the only mode that guarantees a crossing starts
  exactly where you are and lands exactly where you arrive, so there is no jump
  when the film hands over to the next place. Reference-to-video modes treat
  pictures as suggestions. With two photographs as references plus pinned keyframes,
  they still opened on a stranger and landed on a different face.
- **Two-stage** renders a canvas (1152×768 for 3:2 photos) and delivers twice its
  width and height (2304×1536) in the same pass. That gives native 2K detail
  rather than an upscale afterwards.
- **One continuous shot.** First-and-last-frame interpolates a single path. A cut
  inside the film breaks that path, and the last frame then has to be reached
  from nowhere.

## Writing a direction (`action`)

Your agent writes two fields per film: `action` (what we see) and `sound` (what
we hear). The kit wraps them in the exact document MiniMax's model was trained
on: the alignment line, `[Shot 1]`, the landing sentence and
`non_diegetic_music: N/A`. Don't write those parts into the action; a film whose
arrival needs its own words says them in `landing` (below).

The shape of every `action`:

1. **The medium and the opening frame, as facts.** Start with the style as you can
   see it, then tie it to the first picture, then say what is in that picture:
   `Live-action, cinematic, a wide eye-level shot begins in the position and framing established by Picture 1: …`
   For illustrated worlds, name the medium you can see instead (for example
   "Hand-painted animation, …").
2. **The path.** Describe what physically happens, in order, in plain words: who
   moves, what the camera does, and what it passes through. Name the things it
   passes on the way that Picture 1 or Picture 2 shows, in order, and what grows
   larger as it nears them: that is the route the model follows from one picture to
   the other. A route through something neither picture shows (a stair, a corridor,
   a door) gets invented and crossfaded to (see Crossings).
3. **The arrival.** Describe the destination the way its still actually shows it:
   who is where, doing what, from which viewpoint. In a crossing that stays in one
   space (the same street, room or square), anyone or anything Picture 2 shows that
   Picture 1 lacks comes into view through the motion: the camera moves past an edge
   or a corner the pictures show, or they walk, drive or are carried in. Say which;
   left unsaid, they tend to fade or pop in where they stand. Between far-apart
   places, the boundary the camera passes through does that work. The kit then adds
   the landing sentence: "By the last frame the camera arrives on the framing of
   Picture 2, with everyone and everything in the places and poses Picture 2
   shows." (A loop or a moment gets "Everything keeps moving to the last frame and
   arrives back on the places and poses Picture 2 shows.") It says where the film
   arrives and asks nothing about speed. H3 still tends to ease into its last
   frame by itself: a same-seed test of one slow crossing slowed the same way
   with the old "settles into" sentence and with this one. When the arrival
   matters, write it in `landing`, one sentence that lands on Picture 2 ("Still
   at full speed, the car bursts out of the tunnel into the framing of
   Picture 2."); `landing: false` adds nothing, for an action that already says
   how it arrives. A direction written before `landing` existed that
   ends on the kit's old words ("… established by Picture 2 at the end of the
   shot") keeps exactly the prompt it had.

A real crossing from The Long White Cloud ("Into the sound hole", 294 frames):

> Live-action, cinematic, a low wide shot begins in the position and framing
> established by Picture 1: the curly-haired guitarist strums at the front of the
> dark carved stage, singers kneeling and standing behind him with sticks raised.
> He leans the guitar toward the camera as he strums, and the camera pushes in
> toward its round sound hole; the strings shiver across the frame and the dark
> mouth of the guitar fills the view. In the darkness a grey doorway of daylight
> grows ahead, and the camera glides out of a ship's cabin onto an open stern deck
> under a grey sky: a pale blue deck painted with a yellow circle and a yellow
> letter H, a white railing, and two people standing apart at the rail looking out
> at a misty fjord …

Rules that keep the model on your side:

- **Look before you write.** Open each still at full size before describing it.
  Write its contents into the place's `seen` field and write every direction
  against that. Never describe what you assume is there.
- **Describe the photograph's real framing.** If the photo is a full-length shot,
  don't call it "a medium shot": the model will jump to your words in two frames.
- **Only what can be seen or heard.** No notes to the model ("preserve anatomy",
  "no morphing", "keep it realistic"), no genre or mood labels ("a horror shot"),
  no words in ALL CAPITALS (proper nouns such as Māori or Te Pā Tū are fine), no
  clock times inside an H3 shot (a Seedance film may give time ranges: Seedance 2.5,
  below).
- **Positive facts only.** Write "her face stays turned toward the ice", not "we
  never see her face". Naming a thing, even to forbid it, puts it in the film.
- **Don't add what the pictures lack.** An object that must be used in the film has
  to be in the start picture already. A prop that appears mid-film to hide the
  change of place reads as a trick.
- **Living people keep moving.** In a crossing, every living person and animal the
  pictures show breathes, shifts their weight and carries on with what they are
  doing while the camera moves, and settles into the pose Picture 2 shows as the
  film lands. Video models often hold them frozen like a photograph until the last
  second and then jolt them to life (Mark, 2026-10-28), so write what they are doing
  on the way. Statues, mannequins, posters and the dead stay as they are.
- **Plain camera words.** Push in, pull out, pan, tilt, truck, pedestal (rise or
  sink), crane, tracking shot, static shot, POV, with "slowly" or "fast" only when
  it matters.

## Writing sound (`sound`)

One to four sentences of what is actually heard: ambience, physical sounds and
non-verbal human sounds. Sound is generated with the picture, so good Foley makes
a world.

- Describe sounds as events: "sheep bleat across the valley", "the ferry horn
  sounds twice", "crampons crunch on frozen snow".
- **No music**, unless music is the point of the idea (a guitarist playing, a
  jukebox). Asking for "a gentle score" gets you an orchestra over everything, and
  the world's own music then clashes with it. Keep music in `music:`.
- **Speech is written, never left to the model.** A model given someone who talks,
  whispers or answers but no words fills the sound with gibberish. When anyone in a
  film speaks, write the exact words in the `action` in the model's dialogue form,
  `<d>[English] the words</d>`, one short line per speaker, named by who they are
  (the cigarette girl leans in and whispers, `<d>[English] Room 304. She never
  checked out.</d>`), people taking turns, never all at once. The `sound` holds no
  words. A crowd's murmur stays a sound. A real person gets no invented words: give
  their story to the narration, in a voice they allowed.

## Crossings

A crossing has to feel like you moved, never like one picture turned into
another.

- **Pass through a physical boundary.** When the next place is far away (another
  town, another country, another world), make the jump where the camera passes
  through something that fills the view for a moment: a doorway, a cloud, a water
  surface, a waterfall's spray, a reflection in sunglasses, the dark sound hole of
  a guitar, a fogged lens wiped clean. Across open air the model blends the two
  pictures instead: a dissolve.
- **Never a fade, a dissolve, a cut or a morph**, unless the person asks for one (a
  flashback, a dream). When they do, say so in the plan before the first render:
  `allow: { transition: "requested: a dream dissolve" }`. A dark screen isn't a
  boundary either: "darkness fills the view" becomes a fade to black. Keep the
  occluding surface and its moving edge visible. When the start picture shows no way out, carry the change with something
  already in it passing close to the lens: a waiter who is in the room crossing in
  front of the camera, its curtain drawn across the frame, its door swinging shut, a
  character in it stepping past.
  A route the picture does not show (a stage with no stair in it, "up the stage
  stair") makes the model invent the stair and crossfade to it in a quarter of a
  second: the visitor sees a fade.
- **The clicked object causes it.** The label is a promise. "Duck through the
  round door" must start with the door, and "Follow the lanterns" must have the
  lanterns lead. The first thing that moves after the opening picture is the
  clicked thing doing what its label says. A film that starts with something else
  feels broken however good it looks; it is the most common fault in agent-built
  worlds, including ours. If the label and the film disagree, fix one of them, and
  `lint` warns when the clicked thing is missing from the film's first sentences
  (rule `cause`).
- **Keep the camera clear of lattices.** A camera route onto, along or through a
  bridge, a tower, pylons or anything made of struts has smeared into grey bands on
  H3 (one crossing, twice). Passing far below or far to one side is safer, and
  `lint` warns (rule `lattice`). A car or a person crossing a bridge is not the
  camera's route.
- **Geography first.** Show how you get there: through the door, over the ridge,
  down through the cloud. Spectacle doesn't replace a route.
- **The way out is in the start picture.** The door, the stairs or the window the
  camera leaves by must be visible in Picture 1. A fast pan to a part of the room
  the picture doesn't show makes the model invent it, and the room rearranges on
  the way (a wall vanishes, a door appears, the furniture swaps).
- **A crossing moves; it never changes a place.** Two pictures of one view (the
  same room at another hour, or with other furniture in it) have no route between
  them, so the model blends one into the other: furniture fades away, a ghost of
  the new piece fades in, the light dips through dark. It holds only when
  something physical sweeps the whole frame and carries the change, such as a
  blind dropping and rising again on the morning. Otherwise show the change as a
  moment, or paint the second place from another viewpoint. `lint` warns when a
  crossing's two stills share a view.
- **Two stills of one space agree.** A crossing between two stills that disagree
  on what both show (a picture on the wall, a lamp, who is in the room) morphs it on
  the way: a frame changes, a person appears. When a crossing stays in one space,
  paint the second still from the first one's pixels, with an edit that changes only
  what the story moved, so everything both show is the same. Two different rooms
  need a designed passage between them (a door, something passing the lens, a screen
  switched off and on again), never a blend.
- **Give it personality**, in the world's own tone, never just "the camera walks
  forward". Build a small setup, escalation and payoff around the object. Make
  sure two crossings in one world don't use the same trick.

### A map, and diving into it

A map place is a bird's-eye picture of the world (a city at night, an island, a
floor plan) whose objects are its districts, each a crossing that dives into one.
Where the world can use Seedance, make each dive **one Seedance 2.5 film from the
whole map to the district's own street-level still** (`model: seedance-2-5` or
`seedance-2-5-uncensored`, 8 s = `frames: 193`): the classic drone descent from a
bird's-eye view to eye level, with no `pushIn` and no second crossing. On Sogni Meme
World's city map (2026-10-27 and 28), every dive built the old way, a digital push on
the map cut or whipped into a separately rendered aerial, read as a sloppy transition:
that map holds its detail only to about 1.5× and goes to mush past it. Its single
fly-in from the whole map to Skid Row was judged flawless. For seven more districts,
11 such takes were rendered: four first takes were set aside (a swoop through
treetops, a dive through a roof hatch, a landing on another district's blocks and
garbled lettering, all described below), and the seven kept await review (as of
2026-10-28).

Seedance needs a 16:9, 4:3, 1:1, 3:4 or 9:16 canvas and is paid in tokens at about
nine times H3's price. A 3:2 world, or one that must stay on an Unlimited plan, keeps
the H3 dive: words can't put an H3 dive on its district (measured on one city map,
told to dive into "the upper left", the dives missed by 5% to 44% of the map), so give
each such crossing a `pushIn` on its district (`pushIn: { at: [0.72, 0.31], zoom: 2 }`).
The film is rendered from a crop of the map centred on that point, and build puts a
frame-exact digital push-in in front of it, so the finished film starts on the whole
map, moves onto the district in three quarters of a second and dives from there. Put
the object's `at` beside the same point. That film's end still is the district from
above or from a high angle; going on down to street level is a second crossing from
there. The bullets below are for the Seedance dive.

- **Aim at a landmark, then follow the take.** Name something the map shows that the
  drone can find (a pier, a hillside cemetery, the tallest spire, a freeway
  interchange with a loop ramp) and say what grows larger and sharper as it drops. A
  distinct landmark usually brings the flight close, but no wording pins the spot:
  a first take aimed at "the old low blocks" landed on another district's blocks in
  the middle of the map, a retake asked for the small upper pier and took the lower
  coast, and Skid Row's flawless take panned off the map's bottom edge.
- **The object goes where the film went.** Watch the take, find where the camera is
  over the map when it leaves the map's own picture, and move the object's `at`
  there; a fly-in that pans off the map's edge before it drops sits on that edge. Two
  districts never share a landing: if they would, re-shoot one with a different
  landmark.
- **Write the last two seconds.** Say how the drone comes down to eye level: down the
  gap between two buildings, along a lane between roofs, through open doors. Keep it
  out of trees (one take swooped through treetops in a green smear that read as a
  whip) and out of roofs and openings into open air (one dived into a roof hatch that
  opened onto an outdoor plaza like a portal). Name any lettering it passes as what it
  reads, or describe the surface as plain ("a plain polished gold canopy"): a canopy
  the action left unnamed came out reading "FEOEOD FOOWER", and the plain one still
  grew two small emblems with tiny unreadable text.
- **Living people keep moving as it arrives**: mid-action, breathing, shifting their
  weight, each ending on their pose in the still. Write that rather than "everyone
  stays where they are", which risks a crowd frozen until the cut.
- A take may tilt up to the skyline and fly in toward the horizon; it looks great, but
  it redraws the city as it tilts, so its landing can't be read off the map. Keep that
  object where the story needs it.

A map place suits `order: free`, and the player's Places panel stays as it is. `pushIn`
is for a crossing that leaves through a small part of an ordinary picture (a door
across a room), and for a map dive that has to stay on H3.

## Loops

A loop is the photograph breathing. It plays whenever the visitor is at that place.

- **The camera is the kit's to say.** A loop starts and ends on one still, so any
  move it makes has to be undone before it lands: a push-in becomes a push-in and a
  pull-back, a slow dolly yo-yo that reads as a mistake in a noir office, a hotel
  room or a portrait. The kit puts the camera sentence in front of every loop and
  moment and tells the model the two pictures are one photograph. Write only what
  moves inside the picture, opening on "a wide shot holds the position and framing
  established by Picture 1".
- **Locked unless the event moves it.** A push in, a pull back, a pan or a drift
  is never a loop: if a place needs one, it is a close look (the camera moves in
  and holds there). A slow look across a wide scene was tried on thirteen takes of
  one street on H3. Timed words ("out until 4 seconds, back by 8, easing in and
  out") made it ease well, but any pan shows street the still does not have, so the
  model painted it, and every gentle pan gave the new shopfronts signs in made-up
  letters; saying the signs were plain made the camera swing a quarter to a third
  of the frame to show them. A sweep needs real picture beyond the frame, so it is
  not offered. When what happens in a moment would move a real camera (an impact,
  an explosion, the ground heaving), write that in the film's `camera`: one
  sentence, said instead of the locked one, that comes back to the framing it left:
  "The camera shakes as if handheld at the impact, then settles back on the exact
  framing of Picture 1." Only a move that returns works here; a camera that travels
  belongs in a crossing or a close look.
- **Screening measures it.** `node world screen` maps the first frame onto every
  quarter second and flags `camera-moves` when a loop or moment zooms 4%, or slides
  3%, for a second; or when the picture stops matching
  its first frame at all for longer than that (a push-in that doubles the picture).
  Look at the frames it names. On a locked camera a yo-yo is rejected, and the
  retake keeps the camera; with a written `camera`, reject a move the sentence
  doesn't ask for, or one that doesn't come back.
- **The whole frame is alive**, not one waterfall, at the pace the place has
  (calm water laps; a storm thrashes). Grass combs in the wind, cloud shadows
  slide, people shift their weight, water moves. Too subtle reads as broken.
- **Everything returns to where it started.** The same still is at both ends, so any
  moved prop or person must be back in place by the end.
- **Foley on every loop.** 192 frames (8 s) is the standard length; a shorter
  loop repeats where the visitor sees it. The sound comes from something in or
  just beyond the picture (traffic far below the glass, a fridge's hum, water
  running); an empty room with nothing to hear gets a silent loop.

## Moments and surprises

A moment is an event caused by an object, at the size and intensity the world calls
for: the kea that lands on the red car's wing mirror, admires itself, and yanks the
rubber seal. The same still is at both ends, and the camera stays locked unless the
event moves it (`camera`, Loops above).

Plan a few surprises per world, and cause each one with something really in the
picture. Keep them rare enough to stay surprising.

A moment is for something the place does once and then is again: a kea, a wave, a
door blown open and swung shut. Anything the visitor picks up, opens, reads or asks
is a close look instead (next section): a moment has to put everything back inside
one film, and when the thing was moved, the model gets it back by cheating. A dress
lifted from a chair vanishes and is thrown back; a glove is pointed at by a hand that
leaves. Neither tells the visitor anything.

Give a moment an action that lasts, not an instant. A moment directed as a
lightning flash spends its first second flashing and then freezes for the rest
(two takes in a row, a clean-room build, 2026-10-09); the same object directed as
"steps to the window, wipes the glass with his sleeve and looks out as the beam
passes" moves the whole way. A flash or a flare can be part of a moment, never
the whole of it.

**A moment can't leave anything changed.** It ends on its own start picture, so a
device switched on in it is switched off again before the end, and a light that
glows for three seconds and goes out is all the visitor gets. Direct something
that runs its course instead: water pours, swirls and settles; a blanket unrolls
under someone's hands and is smoothed flat; a person steps into the red light and
it washes over them. A switch, a glow or a screen waking is never the whole of a
moment. The camera stays locked (the kit says so): a moment that pushes in to show
a small thing has to snap back to land. To show a small thing, use a close look.

## Close looks: reveals

The visitor clicked the glove. They want to see it, and the story wants them to
find something: the palm is stiff with dried blood, a laundry tag inside the cuff
reads "T. HALE". A reveal gives them that:

1. The object's `film` carries the visitor from the place into the **close look**:
   a hand turns the glove over on the desk as the camera moves in (`reveal`; the
   camera may move in, because it does not have to come back in the same film).
2. The world **holds** on the close look, perfectly still. The narrator says the
   object's `line` (what it is, what it means, what it costs someone), with
   subtitles, and a figure, if the object has one, is turned over in 3D over that
   picture. The place never moves behind it.
3. When the visitor presses the `done` button ("Set the glove down"), the **film
   back** puts it down and the place comes alive again. By default it is the film in
   played backwards, so the object lands exactly where it was, with the room's own
   sound under it.

The close look is the place's own still, cropped around the object and zoomed
(about two fifths of the width, at most 2×, or `reveal.zoom` up to 3×), with only
what changes painted in (`node world reveals`) by FLUX 3 Image Klein, or by Krea 2
Identity Edit when a person is in the close-up (`reveal.people: true`, so they stay
who they are); an 18+ world (`mature: true`) uses Dark Beast Krea 2 Identity Edit,
and `edits: premium` GPT Image 2.5 Sunburst, paid from Premium Spark. The room around
it keeps its geometry, so the film into it is a straight push-in: a repainted room,
where a lamp, a chair or a wall is not where the place has it, makes the film morph
the furniture on the way. `reveals` scores each candidate's room against the crop
(`room kept`, 1 is the same room) and warns under 0.8. Describe in `reveal.paint`
only what changes: the glove now lies palm up, the dried blood on its palm, the tag
that reads "T. HALE". Keep the change where it was: an object turned over, opened
or held up in its place, or a person turning to you, lands without moving the
room.

- **It moves the story.** Before an object goes in the plan, answer: what does the
  visitor know after this click that they did not know before? The answer is the
  close look's detail and its line. "Notice the glove on the chaise" with a hand
  pointing at it answers nothing; "Turn the glove over" with blood on the palm and
  "She didn't leave the club by the front door" moves a mystery on.
- **The line is said, not written on the picture.** One or two sentences in the
  narrator's voice: the clue, a name, what it means. The same voice as the place's
  narration (`narrate` speaks it). A close look with neither a line nor a figure is
  a warning: it shows a picture and tells nothing.
- **A person can be a close look too.** "Ask the cigarette girl": the film moves in to
  her as she leans close and answers, her words written in the film's dialogue form
  (Writing a direction › speech), and the close look holds on her face while the
  narrator says what her answer means. That is the push-in a loop must never make,
  used where it lands somewhere.
- **The film back runs the film in backwards** (picture reversed, the place's loop
  sound under it), so it puts the object exactly where it was: approving the film in
  approves it, and the review page shows the two side by side. Write your own `back`
  only when the film in holds something that cannot run backwards: a pour, a flame
  lit, someone walking or speaking. Then it is a film like any other, from the close
  look to the place's still.
- **Collectibles and figures.** A collectible with a reveal joins the collection when
  the close look arrives; its figure is turned over during the hold, and the collected
  card follows once it is put down.

## Writing in pictures

A model asked for a lipstick message on a mirror, a note, a sign or a label without
being told what it says writes letters that spell nothing ("Cpole Ligicac"), and
nothing breaks a world's spell faster.

- **A model spells only the words it is given, so write them.** Whenever a place, a
  close look or a film shows writing (a sign, a note, words in lipstick on a mirror,
  a label, a tag), you choose its words and name the writing as what it reads: a
  mirror with lipstick that reads "MIDNIGHT, PIER 9"; a laundry tag that reads
  "T. HALE". Short, one to four words, chosen for the story: the writing is a clue
  the visitor can read. Write the same words in every prompt that shows it (the
  still, the close look, the film's action). Writing you would not spell out is
  described as something else (a lipstick heart, a blank envelope, a sign seen
  edge-on).
- **A figure carries no writing.** Its 3D texture turns small lettering into
  scribble; its tag or label is plain, and the close look behind it is where the
  words are read.
- **Read every still before you use it.** At full size, read every piece of writing
  in every painted still and close look: signs, mirrors, notes, labels, posters,
  spines. Letters that do not spell the quoted words, or writing nobody asked for,
  mean painting it again (or an Identity Edit that replaces it with a plain
  surface) before any film is rendered from it: every film starts and ends on those
  pixels.
- **Films too.** Screening cannot read. Read lettering on the contact sheet and the
  change strips; writing that drifts into nonsense mid-film is rejected on sight.

## Real people and faces

The model can't guarantee a real person's face stays theirs in the middle of a
film. So in films:

- in a crossing, keep a real person's face turned away, small in the frame, behind
  hands or a hat, or out of focus until the landing frames, where the pinned
  photograph takes over;
- in a loop or a moment, the film starts **and** ends on the photograph, so a face
  that is front-on in the photo is front-on at both ends. Direct only small motion
  (breathing, a blink, hair in the wind, a slight smile) and keep the head where it
  is. Never turn the head away and back: the return is where a real face drifts.
  Or give that place a loop in which the person doesn't move and the world around
  them does. `lint` warns when a loop's or moment's action turns a head away;
- or pin their face with **keyframes**: extra stills placed inside the film at a
  frame you choose (`film.keyframes: [{ image: keyframes/x.jpg, frame: 48 }]`), made
  with an identity-preserving edit of their own neighbouring photographs. The Sogni
  Creative Agent Skill makes these with Sogni Krea 2 Identity Edit. A keyframe's
  face *is* the film's face at that moment, so check it at full size;
- describe people as they appear ("a 35-year-old woman with a round face and a black
  bob, in a navy jacket") so a mid-film glimpse stays close;
- treat cultural performances with dignity: show them as performed, with no comic
  business and no invented words in someone else's language.

## Choosing objects and clicks

- Two to four objects per place. In a linear story, one of them is the way to the
  next stop and the others are moments or shortcuts.
- **Click, don't describe.** `select.positive` points go on the object, and
  `select.negative` points go on what it keeps grabbing (the wall behind a door,
  the person next to the one you want). Ask for "the lantern" in words and you get
  every lantern as one blob.
- Choose objects someone would want to click: a door, a boat, a person, an animal,
  a lamp someone uses. Scenery the size of half the frame makes a poor button.
- Check the traced outline: `select` reports coverage. Above 60% of the frame the
  outline is too greedy. A small object is fine: its label is always clickable,
  and the player gives an outline under 0.4% of the frame a finger-sized margin.
  Below 0.2%, check the preview shows the whole object, not a speck of it.

## Every click pays off

A click is a promise of a film worth watching. Before an object goes in the plan,
answer one question for it: **halfway through its film, what does the visitor see
that the still did not show, and what do they know afterwards that they did not
before?** If the honest answer is "the same picture, and a light comes on", or
"nothing new", choose another object or another action. A crossing answers it by
where it goes; a moment and a close look by what they show and tell.
- **Anything handled is a close look.** An object picked up, opened, read, turned
  over or asked lands on a close look with its line (above), never on a moment that
  has to put it back within the same film.

- **Film what can be seen.** Clean air, warmth, cold, a charge, a signal or a
  setting can't be filmed. A device earns a click only through a visible
  consequence that lasts: mist rolls off the plunge and fogs the glass, the sauna
  door opens on a billow of steam.
- **Someone has to use it.** A world about using things (a hotel room, a home, a
  product) needs a person in the pictures doing it. In an empty room the only
  thing the model can animate is a light.
- **One beat, once.** Two objects in one world that do the same thing (a device
  switched on, a character who lets you closer) spend one surprise twice. Give
  every object its own verb, and every place something new. Narration and
  captions follow the same rule: say a thing once.
- **Fewer, better.** Two strong objects beat four thin ones. Cut an object whose
  film you can't make worth watching; a dead click is worse than no object.
- **Labels sit beside their objects.** Put `at` in open space just above the
  object (below it, near the top of the picture), never on it: a label is the
  size of a small object and hides the very thing it names.
- **The mechanics fit the world.** Collectibles ("Figures 2/5") are a game. A
  home, a hotel room or a product tour has none: give a real object `figure: true`
  so the visitor can turn it over, with no collection.
- **Figures are solid things, made again before they are made 3D.** A thing in a
  picture is small, lies on something and shows one side; a mesh built from that is
  a blob with the table fused under it. So `node world figures` first draws the
  object again, alone, whole and detailed on a white plate (FLUX 3 Image Klein, or
  the world's Dark Beast or premium edit model, from a crop of its picture, and from
  its close look when it has one), in the words of
  `figureLook` (what it is and how it looks, in its full shape: "a lady's light grey
  kid glove, its palm stained with dried blood"), and Pixal3D builds the mesh from
  that plate. A lamp, a boot, a statue or an animal turns over well; a photograph, a
  page, a screen, a painting or a sign becomes a slab. Look at every plate
  (`figures/<place>-<object>.plate.png`, `node world figures --cutouts`) before any
  mesh is made: the whole object, nothing else on the plate (no table, hand or
  stand), no writing on it, its colours as in the picture; then turn every figure
  over in the player, the back and the underside too.
- **A handled figure is a close look.** A figure the visitor picks up is lifted in
  its film into the close look and turned over there, then put down by the film
  running backwards: never a moment that lifts it and sets it down before the
  figure appears.

## Seedance 2.5: the films H3 can't carry

Seedance 2.5 is a premium model a film can opt into with `model: seedance-2-5`. It
renders in first-and-last-frame mode too, so the film starts and lands on the same
stills as any other, and it makes its own dialogue and sound.

- **Use it for what H3 does poorly:** people talking to each other, fast physical
  action where one thing causes the next, several named characters in one shot.
  Keep loops, quiet crossings and the rest on H3: it renders native 2K, an Unlimited
  plan covers it, and Seedance renders 1080p at about nine times the price per second
  (as of 2026-11: 148 Spark a second, about $0.74; Uncensored 171, about $0.85; no
  Unlimited plan covers either, so they are paid from the token balance). Its 480p
  drafts (below) cost about a fifth of that: 27 Spark a second, about $0.13
  (Uncensored 31, about $0.15).
- **Its fields.** The same `action` and `sound`, checked by the same rules. Its
  `frames` are whole seconds, seconds × 24 + 1: 121 is 5 s, 145 is 6 s (4 to 30 s).
  It takes no keyframes. The world's canvas must be within 2% of a shape Seedance
  renders (16:9, 4:3, 1:1, 3:4, 9:16), so a 3:2 or 2:3 world can't use it. The kit
  resizes each still to that shape (for a 16:9 world, a squeeze of 1.6%, never a
  crop). The film ships at its own 1080p size, never enlarged, and the player
  stretches it back onto the world's frame, so it lines up with the stills: on the
  kit's own test take the film's first and last frames lined up with their stills to
  within 0.03%.
- **Stills plus references.** One request can't both pin frames and take
  references: BytePlus refuses a pinned first or last frame beside any reference
  image, video or audio, which is why the kit's Seedance films carry none. A film
  that needs both (character sheets, or a source video to follow) states its still
  instead: the still goes in as a reference, and the action says "@ImageN is the
  first frame of this video: identical composition, framing and lighting, every
  person in the same place and outfit". On a Seedance 2.5 edit of a crowd shot
  (Sogni Recast, 2026-11-04) frame 1 came back with every named character in place,
  within 0.5% of the still's zoom. That is close, not pinned (FLF lands within
  0.03%), so every film that needs no reference stays in FLF.
- **Spell out the order and the cause.** Write events in the order they happen and
  say what causes what: "She says…, then the glass slips from his hand", "Only after
  he speaks, the lantern drifts down". Seedance swaps events left unordered (a line
  said after the action it should start). Time-coded beats hold the order, and in a
  film over 5 seconds they are the way to write it: "0–2 s: …, 2–4 s: …, 4–6 s: …",
  covering the whole film. Spoken lines use the dialogue form; the kit hands them to
  Seedance as quoted speech.
- **One primary camera move.** Give the shot one camera move (or a locked camera),
  separate from what the people and things in it do. A chain of actions is fine
  when each is written in order with what causes it; the camera keeps to its one
  move.
- **Write what the viewer sees and hears, not what they should conclude.** Seedance
  renders the evidence it's given, not the claim. A chase written "about 90 mph" played
  at about 19 (Sogni Meme World, 2026-11-03); faces came out huge because the reference
  pictures were close-ups; a "never smiling" note was spoken in the line. For each thing
  a film must land, such as speed, size, weight, danger or a joke, write what a camera
  and microphone would capture: the world rushing past, sag and impact, behaviour.
  Make every still agree with it, because poses, sizes and props in a still will
  happen. Pace is evidence too: a fast shot shows what rushes past the camera, the
  ground covered in each beat and the impacts with what they cause, because a
  stated speed or the word "fast" alone renders slower; a calm one moves slowly and
  evenly. Hold the plan to real-world common sense, and judge the take by watching
  it play against how the real thing would look, never by a paused frame.
- **Say what stays, not what mustn't happen.** "Both hands stay on the wheel", "the
  road ahead is empty", "every person, prop and colour stays as the first frame
  shows it": a negation names the thing, and Seedance can draw it.
- **One continuous shot, unless the person asks for a cut.** The film is pinned to
  its two stills; a cut inside it makes the last frame arrive from nowhere.
- **Words only in quotes, no spoken-sounding cues.** Seedance can read any sentence
  aloud and can switch language. Sogni Meme World shipped two such takes (fixed
  2026-10-25). A sound cue written as a sentence ("the latch snap echoes") was spoken
  by the trapped character, after a mumble. So write sound as plain nouns ("latch
  snap, pump clicks"), and put nothing in quotes the character shouldn't say.
  Before keeping a take, run it through speech-to-text and check every spoken line
  is the right words in the right language.
- **An accent in words can drift.** A line asked "in his gentle Hungarian accent"
  came out Polish-sounding (Sogni Meme World, 2026-10-25). A new character may have
  an accent the person asked for; check it by ear. A kit-rendered Seedance film takes
  no voice reference, so Seedance gives each speaker a voice per film, and a
  recurring voice drifts between films: listen to each new line beside the
  approved ones, and keep a character's description the same in every film they
  speak in.
- **Drafts first, then one final.** Every Seedance take is rendered as a 480p draft.
  Judge it, and retake only after changing the words, the stills or whatever caused
  the failure: each retake is another draft. When the person approves a draft,
  `render` makes that same video at 1080p (its final) from the draft itself: the
  same stills, words, length, seed and sound, never sent again. On the kit's test
  film the draft and its final matched frame for frame, the final sharp at 1080p
  (2026-11-04). The person judges the final too, and build ships only approved
  finals. Only a take rendered as a draft can be made at 1080p, only for a while
  after it finishes (three hours as of 2026-11: `render` prints the deadline and
  `node world status` lists it), and each final is billed. Past the deadline,
  `render` stops: render a new draft (`render --only <film>`). A fresh 1080p render
  of the same words would be a different video. Judge motion, timing, words and
  sound on the draft; small lettering and fine detail in faces only resolve at
  1080p, so look at those again on the final. The canary includes the world's first
  Seedance film, its draft and then its final, so both are judged before the rest
  are paid for.
- **Refusals.** The provider's content policy refuses some real faces and some
  content (code 5061, nothing charged), and standard Seedance's own check refuses
  some prompts. If the film is what the person asked for, render it on
  `seedance-2-5-uncensored` with the same words, never with softened ones. That
  model needs its one-time likeness and consent agreement accepted in a Sogni app
  first (code 4103). A face refused on both models can't be filmed with Seedance:
  keep that film on H3 or cut it. The rules for real people (below) still apply. A
  still that looks like famous IP (a generic "kaiju" painted Godzilla-like) had
  every Seedance film made from it refused at output (Sogni Meme World,
  2026-11): paint an original design, described explicitly, before rendering.
- **Both stills must agree on who stands where.** If a person is on the left in
  the first still and on the right in the last, Seedance dissolves see-through
  doubles between them (Sogni Meme World, 2026-10-31). Paint the stills with the
  same arrangement, or write the move into the direction ("he walks behind her
  from screen right to screen left").
- **Check the first frames.** A Seedance take can jump at frame 1: frame 0 is the
  still, frame 1 a different shot (a person missing, a giant prop in the wide).
  Screening flags it as a `hard-cut` at frame 1. Reject it.
- **Spell spoken words the way they sound.** "Rickrolled" was spoken as
  "Rick-wrapped"; "Rick-rolled" fixed it. Speech-to-text catches these.
- **The stretch step.** Now and then Seedance draws everything between the pinned
  ends about 1% wider than they are: the picture jumps in shape just after the first
  frame and just before the last, and a loop breathes at every wrap. `screen` measures
  it (`stretch-step`, from 0.5%; four such takes measured 0.8% to 1.2%, twenty clean
  Seedance takes and sixty-four H3 takes stayed at or under 0.31%). The words don't
  cause it, so if the person rejects it, the one retake keeps them
  (`render --only <film> --same-direction`).
- **Seedance 2.6 & 2.6 Flash (`model: seedance-2-6`, `seedance-2-6-uncensored`,
  `seedance-2-6-flash`, `seedance-2-6-flash-uncensored`).** Opt-in FLF2V partner
  models alongside Seedance 2.5 (4–30 s @ 24 fps, `frames` = seconds × 24 + 1,
  same 16:9 / 4:3 / 1:1 / 3:4 / 9:16 canvas shapes, native dialogue and sound,
  Premium Spark billing). Unlike Seedance 2.5, Seedance 2.6 and 2.6 Flash have
  **no 480p draft / finalize mode**: the kit renders takes directly at 1080p
  (and approves them in one step). Via `sogni-agent` outside `world.yaml`,
  Seedance 2.6 supports 720p / 1080p / 4K and Seedance 2.6 Flash supports
  480p / 720p / 1080p. `seedance-2-6-uncensored` and
  `seedance-2-6-flash-uncensored` share the same one-time likeness and consent
  agreement as `seedance-2-5-uncensored` (code 4103).
- **HappyWan (`model: happywan`, `happywan-prime`, `happywan-uncensored`, `happywan-prime-uncensored`).**
  A premium first-and-last-frame option alongside Seedance 2.5 (not covered by
  Unlimited; paid in Premium Spark) with three key advantages:
  - **2–45 s continuous takes at fixed 24 fps** (`frames` = seconds × 24 + 1, from `49`
    to `1081`) with native synchronized audio at the same cost.
  - **Accepts regular human faces without a likeness consent gate**, making it the clean
    choice when a real person's face is refused by Seedance.
  - **Direct 1080p renders** on the same 16:9 / 4:3 / 1:1 / 3:4 / 9:16 shapes (no 480p
    draft / finalize deadline). Use `happywan-prime` for faster completion;
    `happywan-uncensored` and `happywan-prime-uncensored` are 18+ opt-in and require
    `contentFilter: off` in `world.yaml`.
  - Via `sogni-agent` outside `world.yaml`, HappyWan also supports 480p/720p/1080p,
    7 ratios including 21:9 up to `2206×946`, up to 50 images / 10 videos / 10 audio
    (70 total) referenced with plain `Image N` / `Video N` / `Audio N` labels (never
    mix frame anchors with loose `referenceImageUrls`), and native `referenceTaskType:
    reference | edit | extend`.
- **Companion video models via `sogni-agent`.** Outside `world.yaml`'s first-and-last-frame
  pipeline, companion video models help with trailers, custom cuts and fixes
  (record every call in `node world spend`):
  - **FastH3 Reference** (`minimax-h3-fastvideo-omni-int8_r2v_turbo` / `_2stage`,
    covered by Unlimited): fast reference-to-video (and Two-Stage 2K) with native
    audio.
  - **LTX 2.5 & LTX 2.3** (`ltx25-22b-int8_*`, `ltx23-22b-fp8_*`, covered by
    Unlimited): up to 20 s T2V / I2V / A2V / V2V; LTX 2.3 also supports persona
    voice `referenceAudioIdentity`.
  - **Seedance 2.5 Flash** (`-m seedance2-5-flash`, `-m seedance2-5-flash-uncensored`;
    SDK IDs `seedance-2-5-flash`, `seedance-2-5-flash-uncensored`; Premium Spark):
    faster, lower-cost 4–30 s direct renders at **480p or 720p** (no 1080p/4K and
    no draft mode; for 1080p direct Flash in `world.yaml`, use `seedance-2-6-flash`
    or `seedance-2-6-flash-uncensored`).
  - **MiniMax H3 Control** (`-m minimax-h3-control --workflow v2v`, worker ID
    `minimax-h3-ref2va-fp8_v2v_controlnet`, covered by Unlimited): structure-guided
    V2V restyling (`depth`, `hed`, `mlsd`, `pose`, `canny`) and masked inpainting
    (`--control-type inpaint --preserve-unmasked`) using a still `--mask` or a
    moving `--mask-video` MP4 from `node world track` (SAM 3.1 Video).
  - **RelayVSR** (`--upscale-video <clip> --upscale-model relayvsr --upscale-resolution
    2160`, covered by Unlimited): promptless 2×/4× video upscaling up to 4K when a
    1080p Seedance final or trailer needs higher resolution (pass `--upscale-model
    relayvsr` explicitly; omitting it defaults to FlashVSR, which stops at 1440p).

## Lengths

Frames sit on H3's grid, 124 + 17n: **124** (5.2 s) up to **362** (15.1 s).

| Film | Frames |
| --- | --- |
| Loop | 192 (8 s) |
| Moment | 141–243 |
| Short hop (same area) | 158–209 |
| Long journey (a boundary to pass) | 243–362 |

Too short for the distance and the model rushes. Too long for a simple action and
it adds business you didn't ask for.

## Judging a take

`node world screen` flags likely problems automatically. Your agent should then
look at every frame of the contact sheet (24 or more, at least three a second;
never judge a take from a handful of frames) and at each flagged moment at full
size. A fast camera
move is only a "check" note: look at it for smearing or a hidden cut. Screening
can't read lettering, so read every sign, patch, logo and number plate on the
sheet yourself. **Reject on sight** (`node world reject [world] <film> <take> "reason"`):

- a dissolve or crossfade between two pictures, or a fade through black: open the
  change strips (`take-<n>.change-<k>.jpg`), sixteen consecutive frames where the
  picture changes fastest, because a crossfade often lasts a quarter of a second,
  less than the gap between two contact-sheet frames;
- in a loop or a moment, a camera that pushes in and back, pans or drifts when its
  `camera` doesn't ask for it, or a written move that doesn't come back (screening
  says `camera-moves`; look at the frames it names);
- in a close look's film, anything that would look wrong running backwards (rain or
  smoke rising, someone walking or speaking backwards), unless it has its own back;
- an object that vanishes, appears from nowhere, or is thrown back into place so the
  film can end where it began;
- a morph (a wall that becomes a sky, a person who becomes another person);
- a hard cut or a sudden jump in the middle;
- writing that is not real words, or not the words the direction names: on signs,
  mirrors, notes, labels, patches or number plates; speech that is not the written line;
- a real person's face drifting into someone else's;
- smeared struts from a bridge or tower route;
- music in the soundtrack when none was asked for;
- a whoosh, swish or sting that nothing on screen makes, often in a film's last
  second (on a cut it sounds cheap);
- a frozen tail (the last seconds don't move) or a flash at a loop's seam;
- a moment in which nothing happens: a light, a glow or a screen comes on and
  goes off again, or the picture barely changes (screening says `little-happens`);
- a room that rearranges itself on the way (a wall, a door or furniture that
  appears, vanishes or swaps), or a prop that changes in the middle of a film that
  lands cleanly on both of its stills: look inside the film, not only at its ends;
- a Seedance take whose picture jumps in shape at its start or end (screening says
  `stretch-step`; compare the two frames it names at full size);
- a film that ignores what was clicked: the clicked thing plays no part, or the
  film does something other than its label promises;
- in anything cut together from several takes (a trailer, a teaser, a multi-shot
  scene), a join that breaks continuity. Run `node world joins <video>` and, at
  every cut, compare the three frames on each side and the last and first frames
  at full size. Check that the same people are on the same sides, with the same
  props and wardrobe. A vehicle keeps its model, lights, mirrors on both doors,
  plate and passengers. Eyelines point at whoever is being spoken to, and motion
  keeps its screen direction. Characters are where the last shot left them, and
  traffic keeps to its lanes. Light and time of day hold. Two shots in the same
  framing but a different place or time read as a jump, so put a shot between
  them.

Everything else goes to the person on `node world review`. Only a person approves
a take.

## Retakes

A rejected film needs a **rewritten direction that fixes the observed cause**, not
another seed. For example: the dissolve came from a camera tilt that asked to see
two different cliffs, so the route now drives fully into the cloud first; the car
showed an invented number plate, so the direction now names the plate as it reads
("a number plate that reads "KZ 4417""). Write down why
the take failed, change the words that caused it, then render again.

**A retake keeps the clicked object.** Change *how* the clicked thing carries the
film (a different route through the door, a slower push past the lanterns), never
*what* carries it. When the lanterns' glow kept dissolving, the fix is a route in
which a lantern swings across the lens or the sloth climbs the lantern-lit steps,
not a new route through the stone hand. If no route through that object works,
change the object's label and hint to something it can do, and say so to the
person.

## What the linter checks

`node world lint` refuses a plan (an error; `render` won't start) only for what
would make the render wrong or wasted:

- frames off the 124 + 17n grid (a Seedance film: whole seconds, seconds × 24 + 1),
  or a prompt over 7,000 characters;
- more than one shot (`[Shot 2]`), spoken words outside `<d>[English] …</d>` or in
  the `sound`, a missing `sound`, a direction too short to carry motion, or text
  cut off mid-sentence;
- a fade, dissolve or morph in a crossing, unless the plan records that the person
  asked for it (`allow: { transition: "requested: …" }`);
- a `camera` that is neither `locked` nor a sentence, or a written one on anything
  but a loop or a moment; a `landing` that is neither `false` nor a sentence;
- a reveal on an object that goes somewhere, with neither a painted still nor a
  `paint` description, a `zoom` outside 1–3, or a place named like the close look
  (`<place>-<object>`);
- two films with one id;
- a `model` the kit does not render, a Seedance film with keyframes or on a canvas
  Seedance has no shape for, or a `pushIn` on anything but a crossing.

It warns, and still lets the plan through, about words that are often a mistake but
sometimes exactly what was asked: a direction missing the Picture 1 opening;
negations ("no", "never", "without"); words in capitals; a lower-case sentence
start; clock times in an H3 film; music words when the label, hint and idea aren't
about music; a fade, dissolve or morph in a loop, moment or close look; a prop that
"materializes"; darkness that "fills the view"; a camera routed through a bridge or
tower on H3; a written `camera` that never says it comes back to Picture 1; a loop
or moment that turns a head away ("turns her head", "looks away", "glances over his
shoulder"); and a film whose first sentences after the opening picture never name
the clicked thing (rule `cause`: the label and the object id are the words it looks
for). Read each one: fix it, or keep the words when they are what the person asked
for.

The linter catches words. It can't see the film, so the review still decides.
