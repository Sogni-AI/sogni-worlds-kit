// HappyWan (happywan, happywan-prime, happywan-uncensored, happywan-prime-uncensored):
// direct 1080p first-and-last-frame takes from 2-45s at 24 fps, native audio,
// Premium Spark billing, contentFilter: off enforcement for 18+ uncensored variants,
// and direct approval/build without Seedance's draft/finalize lifecycle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import createJobRequestMessage from '../node_modules/@sogni-ai/sogni-client/dist-esm/Projects/createJobRequestMessage.js';
import { createRequest, filmBilling, takeSpec } from '../cli/commands/render.js';
import { HAPPYWAN_MODELS, isDraft, isHappywan, isHappywanFrames, isPartnerFilm } from '../cli/lib/seedance.js';
import { lintPlan } from '../cli/lib/lint.js';
import { quoteFilm } from '../cli/lib/sogni.js';
import { premiumSummary } from '../cli/commands/quote.js';
import { canaryFilms } from '../cli/lib/canary.js';
import { awaitingFilms } from '../cli/commands/review.js';
import { buildWorld } from '../cli/commands/build.js';
import { recordVerdict } from '../cli/lib/takes.js';
import { writeJson, sha256File } from '../cli/lib/files.js';
import { pathsAt, syntheticVideo, tempDir } from './helpers.js';

const tokens = { mode: 'tokens', tokenType: 'spark' };
const sdkRequest = request => createJobRequestMessage('00000000-0000-4000-8000-000000000002', request, {
  type: 'video',
  width: { min: 432, max: 2206, step: 1, default: 1280 },
  height: { min: 432, max: 2206, step: 1, default: 720 },
  sampler: { allowed: [], default: null },
  scheduler: { allowed: [], default: null },
});

const baseAction = 'Live-action, cinematic, a wide shot begins in the position and framing established by Picture 1: a woman steps out of a doorway into the rain, looks down the street, and pauses as a tram passes.';
const baseSound = 'Steady rain on cobblestones, distant tram bell, soft footsteps.';

const makeFilm = (overrides = {}) => ({
  id: 'street-walk', kind: 'moment', from: 'street', to: 'street', object: 'walk',
  model: 'happywan', frames: 1081, seed: 7,
  first: 'stills/street.jpg', last: 'stills/street.jpg',
  action: baseAction, sound: baseSound,
  ...overrides,
});

const makePlan = (film, extra = {}) => ({
  id: 'demo', title: 'Demo', order: 'linear', start: 'street', canvas: '1344x768',
  contentFilter: 'off', voices: {}, music: null,
  places: [{
    id: 'street', title: 'Street', still: 'stills/street.jpg',
    seen: 'A rain-slick street outside a wooden doorway at dusk.',
    objects: [{ id: 'walk', label: 'Step outside', hint: 'Watch the tram pass', at: [0.5, 0.5], select: { positive: [[0.5, 0.5]] }, film }],
  }],
  ...extra,
});

async function world(prefix) {
  const paths = pathsAt(tempDir(prefix), 'demo');
  mkdirSync(paths.stills, { recursive: true });
  await sharp({ create: { width: 2688, height: 1536, channels: 3, background: '#335577' } }).jpeg().toFile(join(paths.stills, 'street.jpg'));
  return paths;
}

test('all four HappyWan models serialize cleanly at 2s and 45s as direct 1080p FLF2V requests', async () => {
  const paths = await world('happywan-sdk');
  for (const model of HAPPYWAN_MODELS) {
    assert.equal(isHappywan(model), true);
    assert.equal(isPartnerFilm(model), true);
    for (const [frames, seconds] of [[49, 2], [1081, 45]]) {
      const film = makeFilm({ model, frames });
      const plan = makePlan(film);
      const spec = await takeSpec(plan, paths, film, 1);
      assert.deepEqual([spec.journal.width, spec.journal.height], [1920, 1080]);
      assert.equal(isDraft(spec.journal), false);
      assert.equal(filmBilling(film, { mode: 'subscription', tokenType: 'spark' }).mode, 'tokens');

      const request = createRequest(spec, tokens);
      assert.equal(request.modelId, model);
      assert.equal(request.duration, seconds);
      assert.equal(request.fps, 24);
      assert.equal(request.generateAudio, true);
      assert.equal('seedanceDraft' in request, false);
      assert.equal('steps' in request, false);
      assert.deepEqual(await sharp(request.referenceImage).metadata().then(m => [m.width, m.height]), [1920, 1080]);

      const wire = sdkRequest(request);
      const frame = wire.keyFrames[0];
      assert.equal(frame.modelID, model);
      assert.equal(frame.frames, frames);
      assert.equal(frame.width, 1920);
      assert.equal(frame.height, 1080);
      assert.equal(frame.fps, 24);
      assert.equal(frame.hasReferenceImage, true);
      assert.equal(frame.hasReferenceImageEnd, true);
      assert.equal(frame.steps, undefined);
      assert.equal(frame.guidanceScale, undefined);
      assert.equal(frame.seed, model.includes('uncensored') ? undefined : 7);
    }
  }
});

test('HappyWan quotes whole seconds directly without draft flags or H3 steps', async () => {
  const asked = [];
  const client = { projects: { estimateVideoCost: async params => { asked.push(params); return { spark: '250', usd: '1.25', sogni: '2' }; } } };
  await quoteFilm(client, { model: 'happywan-prime', width: 1920, height: 1080, frames: 1081, tokenType: 'spark', billingMode: 'tokens' });
  assert.deepEqual(asked[0], {
    model: 'happywan-prime', tokenType: 'spark', width: 1920, height: 1080,
    duration: 45, fps: 24, numberOfMedia: 1, referenceImageCount: 0, network: 'fast', billingMode: 'tokens',
  });
});

test('lint enforces HappyWan 2–45s frames, canvas shapes, no keyframes, and contentFilter: off for uncensored variants', async () => {
  assert.equal(isHappywanFrames(49), true);
  assert.equal(isHappywanFrames(1081), true);
  assert.equal(isHappywanFrames(25), false);
  assert.equal(isHappywanFrames(1105), false);

  const paths = await world('happywan-lint');
  const errors = plan => lintPlan(plan, paths, { checkFiles: false }).filter(f => f.level === 'error');

  assert.deepEqual(errors(makePlan(makeFilm({ model: 'happywan', frames: 1081 }))), []);
  assert.deepEqual(errors(makePlan(makeFilm({ model: 'happywan-prime', frames: 49 }))), []);
  assert.deepEqual(errors(makePlan(makeFilm({ model: 'happywan-uncensored', frames: 121 }), { contentFilter: 'off' })), []);

  assert.ok(errors(makePlan(makeFilm({ model: 'happywan', frames: 25 }))).some(e => /2 s.*45 s/.test(e.message)));
  assert.ok(errors(makePlan(makeFilm({ model: 'happywan', frames: 1105 }))).some(e => /2 s.*45 s/.test(e.message)));
  assert.ok(errors(makePlan(makeFilm({ model: 'happywan', frames: 121, keyframes: [{ image: 'stills/street.jpg', frame: 48 }] }))).some(e => /keyframes/.test(e.message)));
  assert.ok(errors(makePlan(makeFilm({ model: 'happywan', frames: 121 }), { canvas: '1152x768' })).some(e => /HappyWan renders 16:9/.test(e.message)));
  assert.ok(errors(makePlan(makeFilm({ model: 'happywan-uncensored', frames: 121 }), { contentFilter: 'on' })).some(e => /contentFilter: off/.test(e.message)));
  assert.ok(errors(makePlan(makeFilm({ model: 'happywan-prime-uncensored', frames: 121 }), { contentFilter: undefined })).some(e => /contentFilter: off/.test(e.message)));
});

test('canary, review, and build handle direct 1080p HappyWan takes without a draft/finalize step', async () => {
  const paths = pathsAt(tempDir('happywan-build'), 'demo');
  mkdirSync(paths.stills, { recursive: true });
  await sharp({ create: { width: 192, height: 108, channels: 3, background: '#335577' } }).jpeg().toFile(join(paths.stills, 'a.jpg'));
  const plan = {
    id: 'demo', title: 'Demo', order: 'linear', voices: {}, music: null,
    places: [{
      id: 'a', title: 'A', still: 'stills/a.jpg',
      loop: { model: 'happywan-prime', frames: 49, action: baseAction, sound: baseSound },
      objects: [],
    }],
  };
  assert.deepEqual(canaryFilms(plan).map(f => f.id), ['a-loop']);

  const dir = join(paths.renders, 'a-loop');
  mkdirSync(dir, { recursive: true });
  const video = join(dir, 'take-1.mp4');
  await syntheticVideo(video, { source: 'testsrc2=size=SIZE:rate=24', seconds: 2, tone: 400 });
  const sha = sha256File(video);
  writeJson(join(dir, 'take-1.json'), {
    film: 'a-loop', take: 1, kind: 'loop', model: 'happywan-prime',
    width: 1920, height: 1080, delivered: { width: 1920, height: 1080 },
    frames: 49, status: 'completed', sha256: sha, projectId: 'HW1',
  });

  const [waiting] = awaitingFilms(plan, paths);
  assert.match(waiting.takes[0].meta, /1920×1080 · happywan-prime · 2\.00 s/);
  assert.doesNotMatch(waiting.takes[0].meta, /480p draft/);

  recordVerdict(paths, sha, { film: 'a-loop', take: 1, verdict: 'approved', by: 'you' });
  const quiet = { step() {}, ok() {}, warn() {}, info() {}, fail() {}, title() {}, next() {}, dim() {} };
  const finished = await buildWorld({ paths, plan, say: quiet });
  assert.deepEqual([finished.films, finished.world.draft, finished.missing.length], [1, undefined, 0]);
});

test('quote premiumSummary reports HappyWan direct 1080p separately from Seedance drafts/finals', () => {
  const hwOnly = premiumSummary([
    { film: 'street-walk', model: 'happywan-prime', paidInTokens: true, spark: 300, usd: 1.5 },
  ], { covered: true });
  assert.deepEqual(hwOnly.json, { paidInTokens: { spark: 300, usd: 1.5 }, happywan: { spark: 300, usd: 1.5 } });
  assert.equal(hwOnly.lines.length, 1);
  assert.match(hwOnly.lines[0], /1 HappyWan film.*rendered directly at 1080p/);
  assert.doesNotMatch(hwOnly.lines[0], /Seedance|480p draft/);

  const mixed = premiumSummary([
    { film: 'cafe-talk', model: 'seedance-2-5', stage: 'draft', paidInTokens: true, spark: 80, usd: 0.4 },
    { film: 'cafe-talk', model: 'seedance-2-5', stage: 'final', paidInTokens: true, spark: 320, usd: 1.6 },
    { film: 'street-walk', model: 'happywan', paidInTokens: true, spark: 200, usd: 1.0 },
  ], { covered: false });
  assert.deepEqual(mixed.json, {
    paidInTokens: { spark: 600, usd: 3.0 },
    seedance: { drafts: { spark: 80, usd: 0.4 }, finals: { spark: 320, usd: 1.6 } },
    happywan: { spark: 200, usd: 1.0 },
  });
  assert.equal(mixed.lines.length, 2);
  assert.match(mixed.lines[0], /^1 Seedance film/);
  assert.match(mixed.lines[1], /^1 HappyWan film/);
});
