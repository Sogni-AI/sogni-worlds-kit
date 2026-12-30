# Costs and plans

Your coding agent (Claude, Codex, Hermes) is billed by whoever provides it. This
page covers what you pay Sogni for the renders. `node world quote` always prints the
real price before anything is rendered. The figures here are from 2026-09.

## What a film costs

Every world film is native 2K MiniMax H3 (FastH3 first-and-last-frame,
two-stage). At pay-as-you-go rates that is **16 Spark per second of film**, and a
Spark is half a US cent:

| Film | Length | Spark | About |
| --- | --- | --- | --- |
| Short moment | 5.9 s (141 frames) | 94 | $0.47 |
| Loop | 8.0 s (192 frames) | 128 | $0.64 |
| Crossing | 12.3 s (294 frames) | 196 | $0.98 |
| Longest crossing | 15.1 s (362 frames) | 241 | $1.21 |

Object selection (SAM 3), narration and music cost cents each. A 3D figure for a
collectible is about 61 Spark ($0.30) plus its plate: Pixal3D 60, the BiRefNet cut-out 1, and one
edited picture; a close look is three edited candidates. FLUX 3 Image Klein paints both (about
2 Spark, $0.01, a picture); Krea 2 Identity Edit, for a close look with a person in it, about
6 Spark ($0.03); Dark Beast Krea 2 Identity Edit, in an 18+ world, about 8 Spark ($0.04); GPT
Image 2.5 Sunburst at high quality, with `edits: premium`, about 8 Spark ($0.04) a close look
and 14 ($0.07) a plate, paid from Premium Spark even on an Unlimited plan (`node world quote`
prices them at today's rates; as of 2026-11).

**Seedance 2.5**, the premium model a film can opt into for dialogue and fast
action (directing-films.md › Seedance 2.5), costs about **148 Spark per second**
(about $0.74; Seedance 2.5 Uncensored about 171, $0.85) at 1080p: a 5-second film is
739 Spark, about $3.70. Every take is first a **480p draft** at about 27 Spark a
second (about $0.13; Uncensored 31, $0.15): 134 Spark, about $0.67, for 5 seconds.
Only the draft the person approves is made at 1080p, billed as its own final. So a
5-second film that takes two drafts costs about $1.34 in drafts plus $3.70 for its
final (as of 2026-11; an Unlimited Pro account was charged about 10% less on the
kit's own test film: 96 Spark for a 4-second draft, 532 for its final). **No
Unlimited plan covers it**: those films are paid from the token balance even when
the plan pays for everything else, and `node world quote` lists each one's draft
and final on their own lines. Retake a draft only after its cause is fixed.

**Seedance 2.6 / 2.6 Flash** (`seedance-2-6`, `seedance-2-6-uncensored`,
`seedance-2-6-flash`, `seedance-2-6-flash-uncensored`, 4–30 s) and **HappyWan**
(`happywan`, `happywan-prime`, `happywan-uncensored`, `happywan-prime-uncensored`,
2–45 s) render directly at 1080p with no 480p draft step and are also paid from
Premium Spark (`node world quote` prices each film at live rates before anything
is submitted).

**A world**: plan on one loop plus one or two crossings or moments per place, so
about 2.5 films per place and around $2 of first takes per place. Retakes roughly
double that: the first version of *The Long White Cloud* rendered 120 takes for
its 57 films.

| World | Films | First takes | With retakes |
| --- | --- | --- | --- |
| 5-place canary world | ~12 | ~$10 | ~$20 |
| 10 places | ~25 | ~$21 | ~$40 |
| *The Long White Cloud* today, 22 places | 63 | ~$50 | ~$100 |

## Why the Unlimited plan

On a [Sogni Unlimited plan](https://docs.sogni.ai/pricing/unlimited-plan-details/),
MiniMax H3 (including FastH3 Reference, MiniMax H3 Control, Singularity V3 and Prism), LTX 2.5 &
LTX 2.3, the LLMs, MiniMax Music 3, Qwen3-TTS, SAM 3 / SAM 3.1 Video, RelayVSR,
Krea 2 (+ Krea 2 Edit V2), RTX VSR (`rtx_vsr_pro`), MOSS-Image (+ Steppe 2x),
Ming Image 0.2 Design & Design-Layer, and Kandinsky ImageSR 2.0 are covered
within fair use: covered renders spend no Spark. Partner/frontier models called
through the kit or `sogni-agent` (Seedance 2.5 / 2.6 / Flash, HappyWan, Wan 3,
GPT Image 2.5 / 2.6, Seedream 5.5 / 5.0 Pro, Seed TTS 3.0, Seed Audio 1.5) are
billed from Premium Spark.

| | Unlimited | Unlimited Pro |
| --- | --- | --- |
| Price | $20 / month ($199 / year) | $50 / month ($498 / year) |
| H3 films rendering at once | 2 (FastH3 Turbo) | 4 |
| H3 fair-use capacity | 1× | 2× |
| Queued videos | up to 8 | up to 24 |

**We recommend Unlimited Pro for building a world.** Four H3 films render at
once, which is how a 60-film world renders in an evening, and it has twice the
H3 fair-use capacity, so a big world rarely has to wait for tomorrow. Unlimited
works too, just more slowly. A new card subscription starts with a 3-day free
trial, which covers a canary (up to 6 H3 videos a day, with trial length limits).

[Subscribe in Wallet & Billing](https://app.sogni.ai/wallet). API keys created
under a subscribed account use the plan automatically.

### How the kit bills

- **No setting** (the default): if your account has an active Unlimited plan, the
  kit bills the plan (`subscription`). A job the plan can't cover stops with a clear
  message instead of quietly spending tokens. Without a plan, it bills your Spark
  balance (`tokens`) and refuses to spend more than `SOGNI_MAX_SPARK` in one run
  unless you pass `--yes`.
- `SOGNI_BILLING_MODE=tokens` pays with Premium Spark even when you have a plan. That
  puts the job in the fastest queue, and it keeps going after the plan's daily
  capacity is used up.
- `SOGNI_BILLING_MODE=auto`: the plan pays what it covers and tokens pay the rest.

Every render prints the account, the plan and the billing choice before it submits.

For what the project has actually consumed, run `node world spend`. Its durable
ledger separates used clips, all attempts, cash purchases, vendor credits and
subscription value. Quotes and missing historical charges stay separate:
[Project lifetime spending](project-spending.md).

### Fair use, plainly

"Unlimited" is fair-use scheduling, not unmetered compute. Each plan has a daily
fair-use capacity on the Fast network (reset 24 hours after your plan's daily
window starts) and a larger monthly one. When it's used up, the kit reports
**4087** (daily) or **4089** (monthly). Nothing is lost:

- `render` resumes where it stopped,
- your usage and reset times are at [app.sogni.ai/usage](https://app.sogni.ai/usage),
- or switch to Premium Spark for the rest.

## How long it takes

A 2K film takes a few minutes to about fifteen once it starts. *The Long White
Cloud*'s first version, 57 films, took a median of 12 minutes per crossing and 5 per loop,
all 57 in 2.5 hours across two Unlimited accounts rendering in parallel. The whole
first version, from "bring these photos alive" to live, took one night. A person
reviewed it the next morning.
