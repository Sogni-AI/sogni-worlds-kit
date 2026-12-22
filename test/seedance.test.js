import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { assembleSeedancePrompt, filmPrompt, isDraft, isSeedance, isSeedanceDraftModel, isSeedanceFrames, LAST, LOOP_LAST, SEEDANCE_DIRECT_MODELS, shapeFor } from '../cli/lib/seedance.js';
import createJobRequestMessage from '../node_modules/@sogni-ai/sogni-client/dist-esm/Projects/createJobRequestMessage.js';
import { premiumSummary } from '../cli/commands/quote.js';
import { awaitingFilms } from '../cli/commands/review.js';
import { assemblePrompt, canvasByName, CANVASES } from '../cli/lib/h3.js';
import { createRequest, filmBilling, takeSpec } from '../cli/commands/render.js';
import { lintDirection, lintPlan } from '../cli/lib/lint.js';
import { canaryFilms } from '../cli/lib/canary.js';
import { filmsOf } from '../cli/lib/plan.js';
import { quoteFilm } from '../cli/lib/sogni.js';
import { edgeStretch, STRETCH_STEP } from '../cli/lib/screen.js';
import { finishFilm } from '../cli/lib/finish.js';
import { buildWorld, finishingOf } from '../cli/commands/build.js';
import { validateWorld } from '../cli/lib/worldjson.js';
import { recordVerdict } from '../cli/lib/takes.js';
import { sha256File, writeJson } from '../cli/lib/files.js';
import { probe } from '../cli/lib/media.js';
import { tempDir, pathsAt, syntheticVideo } from './helpers.js';

const OPEN = 'Live-action, cinematic, a wide shot begins in the position and framing established by Picture 1: a woman at a bar counter, a barman polishing a glass. ';
const seedanceFilm = (extra = {}) => ({ kind: 'crossing', model: 'seedance-2-5', frames: 121,
  action: `${OPEN}She sets down her glass and says <d>[English] Room 304.</d> Then the barman drops the glass, and it shatters on the floor behind the counter.`,
  sound: 'Glass shatters on tiles; a low murmur fills the bar.', ...extra });

test('Seedance fits the canvases within 2% of its shapes; 3:2 and 2:3 are refused', () => {
  const shape = name => shapeFor(canvasByName(name))?.ratio ?? null;
  assert.deepEqual(CANVASES.map(c => [c.name, shape(c.name)]), [
    ['16:9', '16:9'], ['3:2', null], ['4:3', '4:3'], ['1:1', '1:1'], ['3:4', '3:4'], ['2:3', null], ['9:16', '9:16'],
  ]);
  assert.deepEqual(shapeFor(canvasByName('16:9')), { ratio: '16:9', width: 1920, height: 1080, draft: { width: 854, height: 480 } });
});

test('Seedance films last whole seconds, 4 to 30: seconds × 24 + 1 frames', () => {
  for (const frames of [97, 121, 145, 721]) assert.ok(isSeedanceFrames(frames), frames);
  for (const frames of [73, 120, 192, 745]) assert.ok(!isSeedanceFrames(frames), frames);
});

test('the Seedance prompt keeps the plan’s words and says the kit’s markup the way Seedance reads it', () => {
  const prompt = assembleSeedancePrompt(seedanceFilm());
  assert.ok(prompt.includes('established by the first frame: a woman at a bar counter'));
  assert.ok(prompt.includes('says "Room 304." Then the barman drops the glass'), 'spoken lines are quoted speech');
  assert.ok(!/Picture [12]|<d>/.test(prompt));
  assert.ok(prompt.endsWith('\n\nSound: Glass shatters on tiles; a low murmur fills the bar.'));
  assert.equal(prompt.split(LAST).length, 2, 'lands once');
  const loop = assembleSeedancePrompt({ kind: 'loop', action: 'A static shot holds the position and framing established by Picture 1: grass.', sound: 'Wind.' });
  assert.ok(loop.startsWith('The first frame and the last frame are the same photograph. The camera is locked off on a tripod'));
  assert.ok(!loop.includes('Picture 1'));
  // A film with no model is H3's, exactly as before.
  const h3 = { ...seedanceFilm(), model: undefined, frames: 141 };
  assert.equal(filmPrompt(h3), assemblePrompt(h3));
});

test('a Seedance film lands, and holds its camera, by the same fields as H3, in the words Seedance reads', () => {
  for (const sentence of [LAST, LOOP_LAST]) assert.doesNotMatch(sentence, /settl|slow|eas(e|ing)|gentl|Picture/i);
  const own = assembleSeedancePrompt(seedanceFilm({ landing: 'The glass is in pieces on the floor as the framing of Picture 2 arrives.' }));
  assert.ok(own.includes('behind the counter. The glass is in pieces on the floor as the framing of the last frame arrives.\n\nSound:'));
  assert.ok(!own.includes(LAST));
  assert.ok(assembleSeedancePrompt(seedanceFilm({ landing: false })).includes('behind the counter.\n\nSound:'));
  // A direction from before `landing` that ends on the old landing words keeps its prompt.
  const old = assembleSeedancePrompt(seedanceFilm({ action: `${OPEN}The glass shatters, settling into the pose, spacing and composition established by Picture 2 at the end of the shot.` }));
  assert.ok(old.includes('established by the last frame at the end of the shot.\n\nSound:') && !old.includes(LAST));
  const shaken = assembleSeedancePrompt({ kind: 'moment', camera: 'The camera jolts as the floor heaves, then is back on the framing of Picture 1.', action: `${OPEN}The floor heaves.`, sound: 'A rumble.' });
  assert.ok(shaken.startsWith('The first frame and the last frame are the same photograph. The camera jolts as the floor heaves, then is back on the framing of the first frame. Live-action'));
  assert.ok(shaken.includes(`The floor heaves. ${LOOP_LAST}`));
});

test('lint: a Seedance film needs its frame grid, no keyframes and a canvas it fits; an unknown model is an error', () => {
  const rules = film => lintDirection(film).filter(i => i.level === 'error').map(i => i.rule);
  assert.deepEqual(rules(seedanceFilm()), []);
  assert.deepEqual(rules(seedanceFilm({ frames: 192 })), ['frames']);
  assert.deepEqual(rules(seedanceFilm({ keyframes: [{ image: 'keyframes/x.jpg', frame: 40 }] })), ['keyframes']);
  assert.deepEqual(rules(seedanceFilm({ model: 'seedance-9' })), ['model', 'frames']);
  const plan = canvas => ({ id: 'w', title: 'W', canvas, order: 'free', voices: {}, places: [
    { id: 'bar', still: 'stills/bar.jpg', title: 'Bar', seen: 'x', objects: [{ id: 'glass', label: 'Drop the glass', at: [0.5, 0.4], film: seedanceFilm() }] },
  ] });
  const canvasErrors = canvas => lintPlan(plan(canvas), pathsAt(tempDir('lint-seedance')), { checkFiles: false }).filter(f => f.level === 'error' && f.where.endsWith('.model'));
  assert.equal(canvasErrors('1344x768').length, 0);
  assert.match(canvasErrors('1152x768')[0].message, /3:2 canvas is more than 2% from all of them/);
});

test('a Seedance loop with no length gets 5 s; an H3 loop keeps its 8 s', () => {
  const films = filmsOf({ places: [{ id: 'a', still: 's', objects: [], loop: { model: 'seedance-2-5', action: 'x', sound: 'y' } },
    { id: 'b', still: 's', objects: [], loop: { action: 'x', sound: 'y' } }] });
  assert.deepEqual(films.map(f => f.frames), [121, 192]);
});

test('the canary adds the first Seedance film, so one is judged before the rest are paid for', () => {
  const film = { frames: 192, action: 'x', sound: 'y' };
  const plan = { places: [
    { id: 'a', loop: film, objects: [{ id: 'door', goes: 'b', film }, { id: 'talk', film: { ...film, model: 'seedance-2-5', frames: 121 } }] },
    { id: 'b', loop: film, objects: [{ id: 'fight', film: { ...film, model: 'seedance-2-5', frames: 121 } }] },
  ] };
  assert.deepEqual(canaryFilms(plan).map(f => f.id), ['a-door', 'a-loop', 'a-talk']);
});

test('a Seedance take: a 480p draft of its stills resized (never cropped) to its 1080p shape, first-and-last-frame, its own sound, paid in tokens', async () => {
  const paths = pathsAt(tempDir('seedance-take'), 'bar');
  mkdirSync(paths.stills, { recursive: true });
  for (const [name, colour] of [['bar', '#335577'], ['street', '#aa7733']]) {
    await sharp({ create: { width: 2688, height: 1536, channels: 3, background: colour } }).jpeg().toFile(join(paths.stills, `${name}.jpg`));
  }
  const plan = { canvas: '1344x768', contentFilter: 'off', places: [] };
  const film = { id: 'bar-glass', from: 'bar', to: 'street', object: 'glass', first: 'stills/bar.jpg', last: 'stills/street.jpg', ...seedanceFilm(), seed: 7 };
  const spec = await takeSpec(plan, paths, film, 1);
  assert.equal(spec.journal.model, 'seedance-2-5');
  assert.deepEqual([spec.journal.width, spec.journal.height], [854, 480], 'rendered as a 480p draft');
  assert.equal(spec.journal.seedanceDraft, true);
  assert.deepEqual(spec.journal.fitsCanvas, { width: 2688, height: 1536 }, 'build sizes it back onto the canvas');
  assert.equal(spec.journal.steps, undefined);
  for (const ref of spec.refs) {
    const meta = await sharp(ref.send).metadata();
    assert.deepEqual([meta.width, meta.height], [1920, 1080], `${ref.role}: the final at 1080p is made from the draft's own pictures`);
  }
  const subscription = { mode: 'subscription', tokenType: 'spark', tier: 'unlimited_pro' };
  assert.deepEqual(filmBilling(film, subscription), { ...subscription, mode: 'tokens' }, 'no plan covers Seedance');
  assert.equal(filmBilling({ ...film, model: undefined }, subscription), subscription, 'an H3 film stays on the plan');
  const request = createRequest(spec, filmBilling(film, subscription));
  assert.equal(request.modelId, 'seedance-2-5');
  assert.equal(request.billingMode, 'tokens');
  assert.equal(request.duration, 5);
  assert.deepEqual([request.width, request.height, request.seedanceDraft], [854, 480, true]);
  assert.equal(request.generateAudio, true);
  assert.equal(request.seedanceTaskType, undefined, 'first-and-last-frame takes no task type');
  for (const key of ['referenceImageUrls', 'keyframes', 'steps', 'guidance', 'frames', 'sizePreset']) assert.equal(request[key], undefined, key);
  assert.ok(Buffer.isBuffer(request.referenceImage) && Buffer.isBuffer(request.referenceImageEnd));
  assert.equal(request.positivePrompt, assembleSeedancePrompt(film));

  // The same film without a model is an H3 take, exactly as the kit always sent it.
  const h3 = await takeSpec(plan, paths, { ...film, model: undefined, frames: 141 }, 1);
  const h3Request = createRequest(h3, subscription);
  assert.equal(h3Request.modelId, 'minimax-h3-fastvideo-int8_flf2v_turbo_2stage');
  assert.deepEqual([h3Request.width, h3Request.height, h3Request.frames, h3Request.steps, h3Request.sizePreset], [1344, 768, 141, 4, 'custom']);
  assert.equal(h3Request.referenceImage, h3.refs[0].bytes, 'H3 is sent the still itself');
});

test('a Seedance quote prices whole seconds; an H3 quote is asked for as before', async () => {
  const asked = [];
  const client = { projects: { estimateVideoCost: async params => { asked.push(params); return { spark: '739.2', usd: '3.696', sogni: '1' }; } } };
  await quoteFilm(client, { model: 'seedance-2-5', width: 1920, height: 1080, frames: 121, tokenType: 'spark', billingMode: 'tokens' });
  await quoteFilm(client, { model: 'minimax-h3-fastvideo-int8_flf2v_turbo_2stage', width: 1344, height: 768, frames: 192, keyframes: 1, tokenType: 'spark', billingMode: 'subscription' });
  assert.equal(asked[0].duration, 5);
  assert.equal(asked[0].steps, undefined);
  assert.deepEqual([asked[1].duration, asked[1].steps, asked[1].referenceImageCount, asked[1].keyframeCount], [8, 4, 2, 1]);
});

/** Textured grey frames: `widen` stretches a frame sideways by that fraction (a Seedance middle drawn wider), `zoom` scales both ways (a camera). */
function frames(count, { widen = () => 0, zoom = () => 0 } = {}) {
  const W = 384, H = 256;
  let img = new Float64Array(W * H);
  let seed = 7;
  for (let i = 0; i < img.length; i++) { seed = (seed * 16807) % 2147483647; img[i] = seed % 256; }
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float64Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) { s += img[(y + dy) * W + x + dx]; n++; }
      out[y * W + x] = s / n;
    }
    img = out;
  }
  return Array.from({ length: count }, (_, k) => {
    const sx = 1 + widen(k) + zoom(k), sy = 1 + zoom(k);
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = Math.min(W - 1.001, Math.max(0, (x - W / 2) / sx + W / 2)), v = Math.min(H - 1.001, Math.max(0, (y - H / 2) / sy + H / 2));
      const u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0, i = v0 * W + u0;
      out[y * W + x] = Math.round((img[i] * (1 - fu) + img[i + 1] * fu) * (1 - fv) + (img[i + W] * (1 - fu) + img[i + W + 1] * fu) * fv);
    }
    return out;
  });
}

test('screen: a film whose middle is drawn wider than its pinned ends is a stretch step; a camera push is not', () => {
  const n = 24;
  const wider = edgeStretch(frames(n, { widen: k => (k > 0 && k < n - 4 ? 0.013 : 0) }));
  assert.ok(wider.worst.stretch >= STRETCH_STEP, `stretch ${wider.worst.stretch}`);
  assert.ok([1, n - 4].includes(wider.worst.frame), `at ${wider.worst.frame}`);
  const push = edgeStretch(frames(n, { zoom: k => k * 0.004 }));
  assert.ok(push.worst.stretch < STRETCH_STEP, `a push in both directions reads ${push.worst.stretch}`);
  assert.ok(edgeStretch(frames(n)).worst.stretch < 0.001);
});

test('build ships a Seedance film at its own size, marked fill; an H3 film exactly as before', async () => {
  const dir = tempDir('seedance-native');
  const paths = pathsAt(dir, 'w');
  mkdirSync(paths.stills, { recursive: true });
  await sharp({ create: { width: 224, height: 128, channels: 3, background: '#335577' } }).jpeg().toFile(join(paths.stills, 'a.jpg'));
  await sharp({ create: { width: 224, height: 128, channels: 3, background: '#aa7733' } }).jpeg().toFile(join(paths.stills, 'b.jpg'));
  // A 16:9 world (1.75): an H3 film at the world's shape, a Seedance crossing at its own 16:9 (1.78).
  const plan = { id: 'w', title: 'W', canvas: '1344x768', order: 'linear', voices: {}, music: null, places: [
    { id: 'a', title: 'A', still: 'stills/a.jpg', loop: { frames: 124, action: 'x', sound: 'y' },
      objects: [{ id: 'door', label: 'Go', at: [0.5, 0.5], goes: 'b', film: { model: 'seedance-2-5', frames: 49, action: 'x', sound: 'y' } }] },
    { id: 'b', title: 'B', still: 'stills/b.jpg', objects: [] },
  ] };
  const take = async (film, size, journal) => {
    const video = join(paths.renders, film, 'take-1.mp4');
    await syntheticVideo(video, { source: 'testsrc2=size=SIZE:rate=24', seconds: 1, size });
    const sha = sha256File(video);
    writeJson(join(paths.renders, film, 'take-1.json'), { film, take: 1, status: 'completed', sha256: sha, ...journal });
    recordVerdict(paths, sha, { film, take: 1, verdict: 'approved', by: 'you' });
  };
  await take('a-loop', '224x128', { kind: 'loop' });
  await take('a-door', '192x108', { kind: 'crossing', model: 'seedance-2-5', finalizes: 1 });
  const quiet = { step() {}, ok() {}, warn() {}, info() {}, fail() {}, title() {}, next() {}, dim() {} };
  const { world, issues } = await buildWorld({ paths, plan, say: quiet });
  assert.deepEqual(issues, []);
  assert.deepEqual(world.aspect, { width: 2688, height: 1536 });
  const [a] = world.places;
  assert.equal(a.loop.fill, undefined, 'an H3 film at the world\'s shape is described as before');
  assert.deepEqual([a.hotspots[0].film.fill, a.hotspots[0].rewind.fill], [true, true]);
  const shipped = await probe(join(paths.build, a.hotspots[0].film.src));
  assert.deepEqual([shipped.width, shipped.height], [192, 108], 'never enlarged onto the canvas');
  const half = await probe(join(paths.build, a.hotspots[0].film.src720));
  assert.deepEqual([half.width, half.height], [96, 54]);
  // The finishing key is the take alone, as for H3; a push-in is still added to it.
  const film = { kind: 'crossing', first: 'stills/a.jpg', from: 'a' };
  assert.deepEqual(finishingOf(paths, plan, film, { sha: 'abc', journal: { model: 'seedance-2-5' } }), { finishing: {}, source: 'abc' });
  assert.match(finishingOf(paths, plan, film, { sha: 'abc', journal: { model: 'seedance-2-5', pushIn: { at: [0.5, 0.5], zoom: 2 } } }).source, /^abc\+push-in /);
  // world.json: `fill` is true or absent.
  assert.deepEqual(validateWorld({ ...world, places: [{ ...a, loop: { ...a.loop, fill: false } }, world.places[1]] }).filter(i => i.includes('fill')), ['places[a].loop.fill: true, or left out']);
});

test('a rejected film whose words did not change is still the same direction after the kit\'s landing sentence changed', async () => {
  const { directionWords } = await import('../cli/lib/seedance.js');
  const { EARLIER_LANDINGS } = await import('../cli/lib/h3.js');
  for (const film of [{ ...seedanceFilm(), model: undefined, frames: 141 }, seedanceFilm(), { ...seedanceFilm(), kind: 'moment', model: undefined, frames: 141 }]) {
    const now = filmPrompt(film);
    // What the take was rendered with before 2026-11: the same words, ending on the earlier landing sentence.
    const kit = film.kind === 'moment' ? EARLIER_LANDINGS[1] : EARLIER_LANDINGS[0];
    const before = now.replace(/(By the last frame|At the end of the shot|Everything keeps moving)[^\n]*?shows\./, film.model ? kit.replace('Picture 2', 'the last frame') : kit);
    assert.notEqual(before, now);
    assert.equal(directionWords(before), directionWords(now), film.kind);
    assert.notEqual(directionWords(filmPrompt({ ...film, sound: 'A different sound.' })), directionWords(now), 'new words are a new direction');
  }
});

test('Seedance 2.6 and 2.6 Flash render directly at 1080p without draft fields, pass sogni-client 5.112.0 validation, and show exact whole-second durations', async () => {
  const paths = pathsAt(tempDir('seedance-2-6'), 'bar');
  mkdirSync(paths.stills, { recursive: true });
  for (const [name, colour] of [['bar', '#335577'], ['street', '#aa7733']]) {
    await sharp({ create: { width: 2688, height: 1536, channels: 3, background: colour } }).jpeg().toFile(join(paths.stills, `${name}.jpg`));
  }
  const plan = { canvas: '1344x768', contentFilter: 'off', places: [{ id: 'bar', still: 'stills/bar.jpg', objects: [] }] };
  const tokens = { mode: 'tokens', tokenType: 'spark' };
  const sdkRequest = request => createJobRequestMessage('00000000-0000-4000-8000-000000000003', request, {
    type: 'video', width: { min: 480, max: 3840, step: 1, default: 1280 }, height: { min: 432, max: 2160, step: 1, default: 720 },
    sampler: { allowed: [], default: null }, scheduler: { allowed: [], default: null },
  });

  assert.equal(isSeedanceDraftModel('seedance-2-5'), true);
  assert.equal(isSeedanceDraftModel('seedance-2-5-uncensored'), true);

  for (const model of SEEDANCE_DIRECT_MODELS) {
    assert.equal(isSeedance(model), true);
    assert.equal(isSeedanceDraftModel(model), false);
    const film = { id: 'bar-glass', from: 'bar', to: 'street', object: 'glass', first: 'stills/bar.jpg', last: 'stills/street.jpg', ...seedanceFilm({ model, frames: 121 }), seed: 7 };
    assert.deepEqual(lintDirection(film).filter(i => i.level === 'error'), []);
    const spec = await takeSpec(plan, paths, film, 1);
    assert.deepEqual([spec.journal.width, spec.journal.height], [1920, 1080]);
    assert.equal(isDraft(spec.journal), false);
    assert.equal(spec.journal.seedanceDraft, undefined);

    const request = createRequest(spec, tokens);
    assert.equal(request.modelId, model);
    assert.equal(request.duration, 5);
    assert.equal('seedanceDraft' in request, false);
    assert.equal('seedanceDraftJobId' in request, false);
    const frame = sdkRequest(request).keyFrames[0];
    assert.equal(frame.modelID, model);
    assert.equal(frame.width, 1920);
    assert.equal(frame.height, 1080);
    assert.equal(frame.seedanceDraft, undefined);
    assert.equal(frame.seedanceDraftJobId, undefined);
  }

  // Review duration formatting uses (frames - 1) / 24 for partner films (121 frames -> 5.00 s, not 5.04 s).
  const dir = join(paths.renders, 'bar-loop');
  mkdirSync(dir, { recursive: true });
  const video = join(dir, 'take-1.mp4');
  await syntheticVideo(video, { source: 'testsrc2=size=SIZE:rate=24', seconds: 1, size: '192x108' });
  const sha = sha256File(video);
  writeJson(join(dir, 'take-1.json'), {
    film: 'bar-loop', take: 1, kind: 'loop', model: 'seedance-2-6-flash',
    width: 1920, height: 1080, delivered: { width: 1920, height: 1080 },
    frames: 121, status: 'completed', sha256: sha, projectId: 'S26F',
  });
  const [waiting] = awaitingFilms({ places: [{ id: 'bar', still: 'stills/bar.jpg', loop: { model: 'seedance-2-6-flash', frames: 121 }, objects: [] }] }, paths);
  assert.match(waiting.takes[0].meta, /1920×1080 · seedance-2-6-flash · 5\.00 s/);
  assert.doesNotMatch(waiting.takes[0].meta, /480p draft/);

  // quote premiumSummary reports Seedance 2.6 direct 1080p cleanly without draft/final breakdown.
  const summary = premiumSummary([
    { film: 'bar-loop', model: 'seedance-2-6', paidInTokens: true, spark: 400, usd: 2.0 },
  ], { covered: true });
  assert.deepEqual(summary.json, { paidInTokens: { spark: 400, usd: 2.0 }, seedance: { direct: { spark: 400, usd: 2.0 } } });
  assert.match(summary.lines[0], /1 Seedance 2\.6 film.*rendered directly at 1080p/);
});
