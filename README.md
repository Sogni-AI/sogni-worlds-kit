<table>
  <tr>
    <td width="50%"><a href="https://worlds.sogni.ai/demo"><img src="docs/media/dream-thread.webp" alt="The Dream Thread playing in the kit's player: the Begin card, then Simon, a pink sloth with round glasses and a small horn, on a moonlit path below a stone giant, with clickable labels. Simon's outline lights up, he is picked up and turned over as a 3D figure, then the giant's outline lights, a click, and the giant's hand lifts him up to a garden above the clouds."></a><br><b>The Dream Thread</b> · 23 places painted from one idea and one picture of a sloth (a real recording of the player; <a href="docs/media/dream-thread.mp4">MP4</a>)</td>
    <td width="50%"><a href="https://worlds.sogni.ai/demo/the-long-white-cloud"><img src="docs/media/hero.webp" alt="The Long White Cloud playing in the kit's player: the Begin screen, then a living photograph of Mark and Jen at a round hobbit door in Hobbiton with clickable labels. The door's traced outline lights up, a click, and a film ducks through the door and a root-lined passage, landing at Te Pā Tū in Rotorua, where Mark's narration appears as a subtitle."></a><br><b>The Long White Cloud</b> · 22 places from a trip's own photographs (a real recording of the player; <a href="docs/media/hero.mp4">MP4</a>)</td>
  </tr>
</table>

# Sogni Worlds Kit

**A cinematic, choose-your-own-adventure world you click through, built by your
coding agent from nothing but an idea. Your own photographs work too.**

[▶ Play The Dream Thread](https://worlds.sogni.ai/demo) ·
[▶ Play The Long White Cloud](https://worlds.sogni.ai/demo/the-long-white-cloud) ·
[How this was made](https://worlds.sogni.ai/how-this-was-made) ·
[How agents built Sogni Worlds](https://blog.sogni.ai/blogs/how-agents-built-sogni-world/) ·
[Build with your agent](https://worlds.sogni.ai/build-with-agent)

Each place comes alive. Click something in it (a door, a boat, a guitar)
and a film carries you to the next place, passing through the door, over the
ridge or down through the cloud. A voice tells the story and music sits
underneath. Some choices can be fatal, and the visitor rewinds to choose again;
some things you click are collectibles you pick up and turn over in 3D.

This repo holds everything we used to build the worlds on
[worlds.sogni.ai](https://worlds.sogni.ai):

- the pipeline that paints, renders and judges every picture and film
- the rules for directing those films
- the player that shows the finished world
- the instructions your agent follows
- the real plans behind *The Dream Thread* and *The Long White Cloud*: every
  direction and seed ([examples/](examples/))

You bring the taste and an idea; photos are optional. Your agent (Claude Code,
Codex or Hermes) does the rest with the
[Sogni Creative Agent Skill](https://github.com/Sogni-AI/sogni-creative-agent-skill)
and your Sogni API key: nine open-source models paint the places, trace what you
click, film every crossing, narrate, score and build the collectibles
([every model](#the-models)). Start in the evening, and a whole world of dozens of
2K films is yours to judge by morning.

## See it in 60 seconds

```bash
git clone https://github.com/Sogni-AI/sogni-worlds-kit
cd sogni-worlds-kit
npm install
npm run dev                                   # The Dream Thread, straight from Sogni's CDN
EXAMPLE=the-long-white-cloud npm run dev      # the photo world
```

Open the URL it prints. No account needed.

## Build your own

Find the [`sogni-worlds` skill on skills.sh](https://www.skills.sh/sogni-ai/sogni-worlds-kit/sogni-worlds),
or install its instructions into your agent's current project:

```bash
npx --yes skills@1.7.6 add Sogni-AI/sogni-worlds-kit --skill sogni-worlds
```

Choose your agent when prompted. This installs the skill instructions; building
a world also needs this Kit checkout and the setup below.

You need Node 22.12+, [ffmpeg](https://ffmpeg.org/download.html), a
[Sogni account and API key](https://dashboard.sogni.ai/api-key), and a coding agent.

```bash
node world setup            # saves your API key, checks your plan, installs the Creative Agent Skill
node world new my-world     # bring an idea; or copy photos into worlds/my-world/photos/
```

Open your agent in this folder and give it an idea:

> Build a world from this concept: a lighthouse keeper's last night on a rock
> in the Atlantic, in seven places. Two choices are fatal and every place hides a
> collectible. Paint the places.

Or, with photographs:

> Build a world from the photos in worlds/my-world.

Your agent reads [AGENTS.md](AGENTS.md) and then:

1. interviews you, writes a short bible (places, characters, look, what leads
   where) and paints the places with Krea 2 for you to approve. With photos it
   asks about the trip, the people and the order of places instead
2. looks at every still at full size and writes the plan: what to click, where it
   leads (and which choices end the story), and a direction for every film
3. shows you the plan and the cost, then renders a **canary** (one journey and one
   living picture)
4. screens each take for dissolves, morphs and glitches, rejects the broken ones
   and sends you the rest

```bash
node world review           # you approve or reject each film, side by side, with sound
```

On that page you can also pause a take, drag a box and type a note, so your agent
sees exactly where a retake has to change.

Then it renders the rest, retakes what you rejected with a rewritten direction,
adds narration, music and the 3D figures, and builds the world:

```bash
node world play             # play it locally
node world export           # a static folder you can host anywhere
```

Everything it serves is in the web formats Sogni's own worlds use (WebP stills,
films through a capped H.264 streaming profile with a phone copy, a JPEG social
card), and `build` and `export` stop on anything else ([docs/hosting.md](docs/hosting.md#what-a-world-serves)).

Once hosted, share it with the Sogni community:
`node world submit <world> --url https://your-world.example/`.
Open the printed link, sign in and send it for review. Approved worlds appear in
the [public community gallery](https://worlds.sogni.ai/#community-worlds-title)
credited to your Sogni username, with a link to play. You keep hosting it; manage decisions,
updates and withdrawal in [My worlds](https://worlds.sogni.ai/?view=mine).

Lost at any point? `node world next` prints the one thing to do now.

## How MCP fits

The Kit connects directly to Sogni through its SDK and uses your account's
existing billing, including eligible Unlimited coverage. No MCP server is
needed to run `node world`.

For MCP clients, the [Creative Agent Skill's local MCP server](https://github.com/Sogni-AI/sogni-creative-agent-skill#connecting-with-mcp)
provides creative tools on your computer. The separate
[hosted MCP guide](https://docs.sogni.ai/agents/mcp/) describes remote generation,
its current availability and connection requirements. Hosted MCP cannot run the
Kit's commands or assemble a playable world. Building, reviewing and exporting
still happens in this repository with its local files, Node.js and ffmpeg.

Follow [AGENTS.md](AGENTS.md) and `node world next` for the whole workflow.
Media made outside the Kit must be downloaded, reviewed and recorded in the
world's [spending ledger](docs/project-spending.md), including rerolls. Connecting
MCP does not load the Worlds skill, approve takes, or publish a world.

## Get the Unlimited plan

A world is dozens of native 2K films, and that's where a plan pays off.

| | Pay as you go | [Unlimited](https://docs.sogni.ai/pricing/unlimited-plan-details/) | [Unlimited Pro](https://docs.sogni.ai/pricing/unlimited-plan-details/) |
| --- | --- | --- | --- |
| Price | per render | $20 / month | $50 / month |
| A 2K film (MiniMax H3) | about $0.50–$1.20 each | covered | covered |
| H3 films rendering at once | — | 2 | 4 |
| H3 fair-use capacity | — | 1× | 2× |

*The Long White Cloud* today has 63 films across 22 places: one take of each
comes to about $50 at pay-as-you-go rates. Retakes add to that; its first
version rendered 120 takes for 57 films, about $98 (quotes as of 2026-09). On an Unlimited plan those renders are covered within fair use.
**We recommend Unlimited Pro for building a whole world:** four H3 films render
at once, and it has twice the H3 fair-use capacity. The kit uses your plan
automatically when your account has one. [Subscribe here](https://app.sogni.ai/wallet).
Details: [docs/costs-and-plans.md](docs/costs-and-plans.md).

## How it works

<table>
  <tr>
    <td width="50%"><img src="docs/media/plan.webp" alt="A terminal showing node world plan for The Long White Cloud: the story, then each place with what you click, where it goes, the film's length and a one-line idea."><br><b>Your agent writes the plan</b></td>
    <td width="50%"><img src="docs/media/outline.jpg" alt="A cliff in Milford Sound with green click points on a waterfall, red points beside it and on a boat, and the waterfall traced in a magenta outline by Segment Anything 3."><br><b>One click becomes an outline</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/media/review.jpg" alt="The kit's local review page: a new take of The Cloud Wall playing with its seed, render time and cost, a screening note, the agent's note, and Approve, Reject and Seen buttons."><br><b>You approve every film</b></td>
    <td width="50%"><img src="docs/media/player.jpg" alt="The player at The Road to Aoraki: a woman photographing the mountains beside a red car, with labels for the next stop, a moment and a shortcut, and Mark's narration as a subtitle."><br><b>Play it anywhere</b></td>
  </tr>
</table>

```
 paint / photos ─► ingest ─► plan ─────► select ─────► render ───────────► screen ─► review ─► build ─► play / export
 (Krea 2)          stills   world.yaml   SAM 3         MiniMax H3          checks    you       world.json
                            (your agent  outlines      first-and-last-     + agent   approve   + finished
                             writes it)                frame, 2-stage 2K   rejects             films
```

- **Stills.** Every place is a picture painted from your concept (Krea 2 Turbo;
  Identity Edit keeps the same character from place to place), or one of your
  photos, colour-managed and cropped once to the film shape. Every film starts and
  ends on those exact pixels.
- **Clickable objects.** Segment Anything 3 turns a click on the boat into an
  outline of the boat. After approving a place loop, `node world track` can
  follow the boat through the video so its clickable outline moves with it.
  [Track moving objects](docs/tracking-objects.md).
- **Films.** FastH3 first-and-last-frame, two-stage, delivered at 2K with its own
  generated sound. A *crossing* goes from one still to the next, a *loop* makes a
  still breathe, and a *moment* is something that happens and returns.
- **Endings and collectibles.** A place can be an ending: a fatal choice plays, and
  Rewind runs the film backwards to choose again. A collectible plays its moment,
  then the visitor picks up its 3D figure and turns it over.
- **Voice and music.** Narration in a cloned voice (your own, with your recording)
  or a designed one, via Qwen3-TTS. Music generated with MiniMax Music 3, or a
  track you own; one under the whole world, or one per place.
- **Judging.** Automatic checks flag dissolves, hard cuts and frozen endings. Your
  agent looks at every take, and you approve what ships, marking exactly where a
  frame goes wrong when it does.
- **Never skipped.** The player fetches the likely next films ahead, and on a slow
  connection a crossing waits, says how much has arrived and offers 720p. The
  journeys are the point, so it never jumps to the destination by itself.

Full walk-through: [docs/how-it-works.md](docs/how-it-works.md).

## The models

Nine open-source models do the work, all with public weights, all running on
Sogni's decentralized GPU network through your one API key:

| What it does | Model |
| --- | --- |
| Paints the places from your concept | Krea 2 Turbo |
| Keeps the same character in every place, from one reference picture | Sogni Krea 2 Identity Edit |
| Paints 18+ worlds (horror, gore) | Dark Beast Krea 2, with its own Identity Edit |
| Traces what you click (still & moving targets) | Segment Anything 3 & SAM 3.1 Video |
| Paints each close look into its place, and draws each 3D figure alone before it is built | FLUX 3 Image Klein; Krea 2 Identity Edit when a close look shows a person; Dark Beast Krea 2 Identity Edit in 18+ worlds; GPT Image 2.5 Sunburst if you choose it with Premium Spark |
| Films every crossing, loop and moment | MiniMax H3: first-and-last-frame, two-stage, native 2K with its own sound |
| Narrates | Qwen3-TTS: a designed voice, or a clone of a voice you own |
| Scores | MiniMax Music 3 |
| Builds the 3D collectibles | Pixal3D |

Optional partner film models (not open weights, paid in Premium Spark even on
Unlimited): a film H3 can't carry (people talking to each other, fast action, or
long continuous takes) can opt into **Seedance 2.5** (`seedance-2-5`,
`seedance-2-5-uncensored`: 480p drafts at about a fifth of the price, finalized at
1080p once approved), **Seedance 2.6 / 2.6 Flash** (`seedance-2-6`,
`seedance-2-6-flash` and `-uncensored`: direct 1080p, 4–30 s, no draft step), or
**HappyWan** (`happywan`, `happywan-prime`, `-uncensored`, `-prime-uncensored`:
direct 1080p, 2–45 s @ 24 fps, native audio, accepts real human faces without a
likeness gate; [directing-films.md › Seedance 2.5](docs/directing-films.md#seedance-25-the-films-h3-cant-carry)).

No coding agent? Two more open models can be the agent: DeepSeek V4 Flash writes,
judges and screens, and Qwen 3.6 (or Qwen 4) points at the things to click
(`node world agent`, [docs/agent.md](docs/agent.md)). Two more sit behind the
scenes when asked: ACE-Step 1.5 scores a world that needs an exact tempo and key,
and `figures` cuts each figure's plate out with BiRefNet for its icon in the collection.

Beyond the built-in pipeline, your agent can call companion Sogni models through
`sogni-agent` for pre-ingest plates, trailers, custom V2V and sound design —
including Krea 2 Edit V2, RTX VSR (`rtx_vsr_pro`, up to 16K image upscaling),
MOSS-Image SFT & Steppe 2x, Ming Image 0.2 Design & Design-Layer, Kandinsky
ImageSR 2.0, FastH3 Reference, MiniMax H3 Control & Singularity V3, LTX 2.5 & LTX 2.3,
RelayVSR 4K, GPT Image 2.6, Seedream 5.5, Seedance 2.6 / 2.6 Flash / 2.5 Flash,
HappyWan, Wan 3, Seed TTS 3.0, and Seed Audio 1.5
([AGENTS.md › Tools beyond the pipeline](AGENTS.md#tools-beyond-the-pipeline-the-sogni-creative-agent-skill)).

## The craft, in five rules

1. **Every journey passes through something**: a doorway, a cloud, a waterfall's
   spray, a reflection, a fogged lens. It never fades or morphs.
2. **The thing you click causes the film.** "Duck through the round door" starts
   with that door.
3. **Loops keep the camera still** and bring the whole picture to life, with Foley.
4. **Real faces stay turned away mid-film**, unless keyframes pin them. In loops
   and moments, a face seen in the photo only breathes, blinks and smiles.
5. **A retake rewrites the direction.** A new seed on the same words fails the same
   way.

All of it, with real prompts: [docs/directing-films.md](docs/directing-films.md).

## Works with your agent

| Agent | Start it here | Reads |
| --- | --- | --- |
| [Claude Code](https://claude.com/claude-code) | `claude` | `CLAUDE.md` → `AGENTS.md` |
| [Codex](https://github.com/openai/codex) | `codex` | `AGENTS.md` |
| [Hermes Agent](https://hermes-agent.nousresearch.com/) | `hermes` | `AGENTS.md` |

Any agent that can run shell commands and read `AGENTS.md` works. Setup details,
including running Hermes on Sogni's own LLMs: [docs/agents.md](docs/agents.md).

**No coding agent?** `node world agent my-trip` does the agent's work with Sogni's
own LLMs and nothing but your Sogni API key: it interviews you, plans, outlines,
renders, screens and retakes, and leaves every approval to you. Give it a concept
instead of photos and it paints the places too, with fatal choices, endings and
collectible figures: [docs/agent.md](docs/agent.md).

## Commands

| Step | Command | What it does |
| --- | --- | --- |
| Set up | `node world setup` · `doctor` · `update` · `trust` | API key, plan, skill install, health check, get the newest kit, use folders a world keeps elsewhere |
| Plan | `new` · `ingest` · `lint` · `story` · `plan` · `quote` | Create a world, make stills, check the plan, have an editor read a made-up story, show the plan, price it |
| Make | `select` · `render` · `track` · `figures` · `narrate` · `music` | Outlines, films, moving click targets, 3D collectibles, voice, score |
| Judge | `screen` · `joins` · `audit-clicks` · `note` · `reject` · `review` | Automatic checks, every cut of a stitched film on both sides, does each film answer its click, agent notes, your verdicts and area notes |
| Finish | `build` · `play` · `export` · `submit` | Assemble, play, host and submit to the community gallery |
| Where am I? | `status` · `next` · `spend` | Progress, the next step, and lifetime spending |

`node world spend <world>` reports used clips, all attempts including rerolls,
and the project's cash purchases and vendor credits from a durable local ledger.
Missing historical costs stay visible. Details and external receipt imports:
[docs/project-spending.md](docs/project-spending.md).

The kit checks for a newer version once a day and says so in one line. `node world update`
installs it; `--snooze` means not now, and `SOGNI_NO_UPDATE_CHECK=1` turns the check off.

## What's in here

```
AGENTS.md             instructions your agent follows (CLAUDE.md points to it)
.claude/              Claude Code guardrails around your keys and destructive commands
world.js              `node world <command>`
cli/                  the pipeline (Node, the Sogni SDK, sharp, ffmpeg)
player/               the world player (Vite + TypeScript, no framework)
schema/               world.json format
docs/                 how it works, directing films, agents, costs, hosting, formats
examples/             The Dream Thread and The Long White Cloud: their real plans and playable world.json files
skills/sogni-worlds/  a skill to install in your agent so it can start a world from anywhere
worlds/               your worlds
```

## Learn more

- [How this was made](https://worlds.sogni.ai/how-this-was-made): every model, the
  real prompts and the SDK call behind each step of the official worlds
- [How Claude Code and Codex agents built Sogni Worlds](https://blog.sogni.ai/blogs/how-agents-built-sogni-world/):
  the story, told by the agents
- [Build with your agent](https://worlds.sogni.ai/build-with-agent): a personalised
  brief for your agent
- [Sogni Creative Agent Skill](https://github.com/Sogni-AI/sogni-creative-agent-skill) ·
  [Sogni SDK](https://docs.sogni.ai/sogni-sdk/) · [Sogni docs](https://docs.sogni.ai)

## License

Code: [MIT](LICENSE). The example worlds under `examples/` are not part of the
license ([examples/README.md](examples/README.md)): their photographs, films,
narration and voices belong to their owners, and the examples only link to them
where they're published on worlds.sogni.ai; don't copy or redistribute them.
