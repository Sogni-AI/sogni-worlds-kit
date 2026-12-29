import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import sharp from 'sharp';
import { checkShape, extractJson, grammarOf } from '../cli/lib/llm.js';
import { placeProblems, routesFor } from '../cli/agent/write.js';
import { buildWorld } from '../cli/commands/build.js';
import { approveBuild, currentBuildTakes } from '../cli/commands/review.js';
import { submissionUrl } from '../cli/commands/submit.js';
import { writeJson, sha256File } from '../cli/lib/files.js';
import { recordVerdict } from '../cli/lib/takes.js';
import { lintPlan } from '../cli/lib/lint.js';
import { validateWorld, mediaRefs, FORMAT } from '../cli/lib/worldjson.js';
import { tempDir, pathsAt, syntheticVideo } from './helpers.js';
import { briefFile, confirm, keepGiven, loadBriefFile, ownAnswers, pictureFile, placePhotos, readBrief, writeBrief } from '../cli/agent/brief.js';

const quiet = { step() {}, ok() {}, warn() {}, info() {}, fail() {}, title() {}, next() {}, dim() {} };

test('saved answers count in later runs when they were given on this computer', async t => {
  const lines = [];
  t.mock.method(console, 'log', line => lines.push(line));
  const paths = pathsAt(tempDir('brief')), other = pathsAt(tempDir('brief-other'));
  const approvals = { plan: 'yes', spend: 'yes', canary: 'skip', review: 'drafts' };
  for (const world of [paths, other]) writeBrief(world, { about: 'A walk', approvals });
  const saved = readBrief(paths);
  assert.deepEqual(saved, { about: 'A walk', approvals });

  // A run without --brief: nobody here gave these.
  keepGiven(paths, { ...saved }, saved);
  const unknown = ownAnswers(paths, saved);
  assert.equal(await confirm(unknown, 'plan', 'This plan?'), false);
  assert.equal(await confirm(unknown, 'spend', 'Render?'), false);
  assert.match(lines[0], /^The answers saved in .*brief\.yaml were not given on this computer, so they are not used\. To use them: node world agent test --brief .*brief\.yaml$/);
  assert.deepEqual(lines.slice(1), ['plan', 'spend'].map(key => `Waiting for your answer. Run in a terminal or pass --brief <file> with approvals.${key}.`));

  // Given with --brief: they count in that run and in the next ones, for this world and as they are.
  keepGiven(paths, { ...saved, ...loadBriefFile(briefFile(paths)) }, saved);
  assert.equal(await confirm(ownAnswers(paths, readBrief(paths)), 'spend', 'Render?'), true);
  assert.equal(ownAnswers(paths, { ...saved, approvals: { ...approvals, review: 'yes' } }).approvals, undefined);
  assert.equal(ownAnswers(other, readBrief(other)).approvals, undefined);
  const without = { about: 'A walk' };
  assert.equal(ownAnswers(paths, without), without, 'the answers were taken out of the file: nothing to explain');
});

test('a picture outside the world is read when the brief that names it was given on this computer', () => {
  const paths = pathsAt(tempDir('picture-brief'));
  const file = join(tempDir('pictures'), 'hill.jpg');
  writeFileSync(file, 'hill');
  mkdirSync(paths.photos, { recursive: true });
  writeFileSync(join(paths.photos, '01-hill.jpg'), 'copied before');
  writeBrief(paths, { photos: [{ file }] });
  const saved = readBrief(paths);
  assert.doesNotThrow(() => placePhotos(paths, saved), 'a picture that is already in photos/ needs nothing');
  const more = { photos: [{ file }, { file: join(paths.dir, 'own', 'lake.jpg') }, { file: file.replace('hill', 'sea') }] };
  mkdirSync(join(paths.dir, 'own'));
  writeFileSync(more.photos[1].file, 'lake');
  writeFileSync(more.photos[2].file, 'sea');
  // Added to brief.yaml, but not on this computer.
  keepGiven(paths, more, more);
  assert.throws(() => placePhotos(paths, more), /brief\.yaml names .*sea\.jpg, outside this world, and was not given on this computer\. If you want that picture in this world: node world agent test --brief /);
  assert.equal(readFileSync(join(paths.photos, '02-lake.jpg'), 'utf8'), 'lake', 'one inside the world needs nothing');
  assert.equal(existsSync(join(paths.photos, '03-sea.jpg')), false);
  assert.throws(() => pictureFile(paths, { paint: { references: [{ file }] } }, file), /was not given on this computer/);
  assert.throws(() => pictureFile(paths, more, '/pictures/\u001b[2Khill.jpg'), /names \/pictures\/\\u\{1b\}\[2Khill\.jpg, outside this world/, 'the name is shown as it is');
  keepGiven(paths, more, saved);
  placePhotos(paths, more);
  assert.equal(readFileSync(join(paths.photos, '03-sea.jpg'), 'utf8'), 'sea');
});

test('photos named in the brief are copied in once, and only into this world', () => {
  const paths = pathsAt(tempDir('photo-brief'));
  const other = tempDir('original');
  const file = join(other, 'hill.jpg');
  writeFileSync(file, 'hill');
  const brief = { photos: [{ file }] };
  mkdirSync(paths.photos, { recursive: true });
  keepGiven(paths, brief, {});
  symlinkSync(join(other, 'later.jpg'), join(paths.photos, '01-hill.jpg'));
  assert.throws(() => placePhotos(paths, brief), /outside/);
  assert.equal(existsSync(join(other, 'later.jpg')), false);
  const fresh = pathsAt(tempDir('photo-import'));
  mkdirSync(fresh.photos);
  keepGiven(fresh, brief, {});
  placePhotos(fresh, brief);
  assert.equal(readFileSync(join(fresh.photos, '01-hill.jpg'), 'utf8'), 'hill');
  assert.doesNotThrow(() => placePhotos(fresh, brief));
});

test('a photo keeps the id the brief gives it', { skip: sep === '\\' && 'Windows has no such names' }, () => {
  const paths = pathsAt(tempDir('photo-id')), file = join(tempDir('original'), 'ferry.jpg');
  writeFileSync(file, 'ferry');
  for (const id of ['7:30 ferry', 'sea\\side']) {
    const brief = { photos: [{ file, id }] };
    keepGiven(paths, brief, {});
    placePhotos(paths, brief);
    assert.equal(readFileSync(join(paths.photos, `01-${id}.jpg`), 'utf8'), 'ferry');
  }
  assert.throws(() => placePhotos(paths, { photos: [{ file, id: '../../../../ferry' }] }), /outside worlds\/test\//);
});

test('extractJson finds the object in fenced, wrapped or thinking replies', () => {
  assert.deepEqual(extractJson('```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('<think>maybe {"no": 1}</think>Here it is: {"a": [1, "}"]} done'), { a: [1, '}'] });
  assert.throws(() => extractJson('no json here'), /no JSON/);
});

test('checkShape reports missing keys, wrong types, enums and sizes in words', () => {
  const schema = { type: 'object', required: ['title', 'frames', 'objects'], properties: {
    title: { type: 'string', minLength: 3 }, frames: { type: 'integer', enum: [124, 141] },
    objects: { type: 'array', minItems: 2, items: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } } } };
  assert.deepEqual(checkShape({ title: 'Door', frames: 124, objects: [{ id: 'a' }, { id: 'b' }] }, schema), []);
  const problems = checkShape({ title: 'Do', frames: 130, objects: [{}] }, schema);
  assert.ok(problems.some(p => /title is too short/.test(p)));
  assert.ok(problems.some(p => /frames must be one of 124, 141/.test(p)));
  assert.ok(problems.some(p => /objects needs at least 2/.test(p)));
  assert.ok(problems.some(p => /objects\[0\]\.id is missing/.test(p)));
});

test('the grammar sent to the server leaves out text lengths, so no sentence is cut off', () => {
  const grammar = grammarOf({ type: 'object', properties: { story: { type: 'string', minLength: 60, maxLength: 900 }, n: { type: 'integer', minimum: 0, maximum: 3 } } });
  assert.deepEqual(grammar, { type: 'object', properties: { story: { type: 'string' }, n: { type: 'integer' } } });
});

const film = (over = {}) => ({ frames: 243, idea: 'Through the door.', sound: 'The door creaks and boots scuff on stone.',
  action: 'Live-action, cinematic, a wide shot begins in the position and framing established by Picture 1: a red door in a grassy hill. The camera glides through the doorway into a passage and out into a rainforest clearing.', ...over });
const loop = { idea: 'Wind.', sound: 'Wind in the grass.', action: 'Live-action, cinematic, a static wide shot holds the position and framing established by Picture 1: a red door in a grassy hill; the grass ripples and the lantern flickers in the breeze.' };

test('a place answer must take its required route, use real places and its own title', () => {
  const context = { title: 'My Trip', order: 'linear', places: [{ id: 'door' }, { id: 'forest' }, { id: 'haka' }] };
  const place = context.places[0];
  const required = routesFor('door', context);
  assert.deepEqual(required.map(r => r.to), ['forest']);
  const answer = { title: 'My Trip', loop, objects: [
    { id: 'door', label: 'Duck through', hint: 'x', goes: 'moon', film: film() },
    { id: 'door', label: 'Again', hint: 'x', goes: 'door', film: film() },
  ] };
  const problems = placeProblems(answer, { place, context, required });
  assert.ok(problems.some(p => /goes to "moon", which is not a place/.test(p)));
  assert.ok(problems.some(p => /two objects share the id "door"/.test(p)));
  assert.ok(problems.some(p => /goes to this same place/.test(p)));
  assert.ok(problems.some(p => /must have "goes": "forest"/.test(p)));
  assert.ok(problems.some(p => /already the world's or another place's title/.test(p)));
});

test('lint warnings come back as "(warning)" problems; errors stay plain', () => {
  const context = { title: 'T', order: 'free', places: [{ id: 'a' }, { id: 'b' }] };
  const place = context.places[0];
  const dark = film({ action: `${film().action} Darkness fills the view as it passes the door.` });
  const negation = film({ sound: 'Nothing but wind.' });
  const markup = film({ action: `${film().action} The keeper says <d>Welcome.</d>` });
  const problems = placeProblems({ title: 'A', loop, objects: [{ id: 'x', label: 'Go', hint: 'h', goes: 'b', film: dark }, { id: 'y', label: 'Go', hint: 'h', goes: '', film: negation }, { id: 'z', label: 'Go', hint: 'h', goes: '', film: markup }] }, { place, context, required: [] });
  assert.ok(problems.some(p => p.startsWith('(warning)') && /dark screen/.test(p)));
  // A rule that reads English words is the writer's to weigh: it comes back, and never stops the answer.
  assert.ok(problems.some(p => p.startsWith('(warning)') && /state only what is there/.test(p)));
  assert.ok(problems.some(p => !p.startsWith('(warning)') && /<d>\[English\] the words<\/d>/.test(p)));
});

test('lint accepts endings, collectibles and intro; flags their misuse', () => {
  const paths = pathsAt(tempDir('lint-ending'), 'w');
  const plan = {
    id: 'w', title: 'W', order: 'free', canvas: '1344x768', voices: {}, start: 'room', intro: { tagline: 'Hi', warning: '18+' }, map: false,
    places: [
      { id: 'room', title: 'Room', still: 'stills/room.jpg', seen: 's', objects: [
        { id: 'bed', label: 'Lean in', at: [0.5, 0.5], goes: 'dead', film: film() },
        { id: 'toy', label: 'A figure', at: [0.2, 0.5], collect: true, film: film({ frames: 141 }) },
        { id: 'bad', label: 'Bad', at: [0.2, 0.5], collect: true, goes: 'dead', film: film() },
      ] },
      { id: 'dead', title: 'Dead', still: 'stills/dead.jpg', seen: 's', ending: { kind: 'death', title: 'You leaned in' }, objects: [] },
    ],
  };
  const findings = lintPlan(plan, paths, { checkFiles: false });
  assert.ok(!findings.some(f => f.where.startsWith('places.dead') && f.level === 'error'), 'a death ending is fine');
  assert.ok(findings.some(f => f.where === 'places.room.objects.bad' && /collectible stays in its place/.test(f.message)));
  plan.places[1].ending = { kind: 'boom' };
  plan.intro.colour = 'red';
  const worse = lintPlan(plan, paths, { checkFiles: false });
  assert.ok(worse.some(f => f.where === 'places.dead.ending' && /kind is death/.test(f.message)));
  assert.ok(worse.some(f => f.where === 'places.dead.ending' && /title/.test(f.message)));
  assert.ok(worse.some(f => f.where === 'intro' && /unknown field "colour"/.test(f.message)));
});

test('world.json carries intro, map, draft, endings and collectibles, and rejects their misuse', () => {
  const world = {
    format: FORMAT, id: 'w', title: 'W', aspect: { width: 2688, height: 1536 }, start: 'room', order: null,
    intro: { eyebrow: 'A ride', tagline: 'Hi', warning: '18+', begin: 'Begin the ride' }, map: false, draft: true,
    places: [
      { id: 'room', title: 'Room', still: 's.jpg', hotspots: [
        { id: 'bed', label: 'Lean in', at: [0.5, 0.5], to: 'dead', film: { src: 'a.mp4' } },
        { id: 'toy', label: 'A figure', at: [0.2, 0.5], collect: true, film: { src: 'b.mp4' } },
      ] },
      { id: 'dead', title: 'Dead', still: 'd.jpg', ending: { kind: 'death', title: 'You leaned in', text: 'He told you.' }, hotspots: [] },
    ],
  };
  assert.deepEqual(validateWorld(world), []);
  world.places[0].hotspots[1].to = 'dead';
  world.places[1].ending = { kind: 'win' };
  world.intro.colour = 'red';
  const issues = validateWorld(world);
  assert.ok(issues.some(i => /a collectible stays in its place/.test(i)));
  assert.ok(issues.some(i => /ending: \{ kind/.test(i)));
  assert.ok(issues.some(i => /unknown field "colour"/.test(i)));
});

test('build --drafts plays unjudged takes, never rejected ones, and marks the world a draft', async () => {
  const paths = pathsAt(tempDir('drafts'), 'mini');
  mkdirSync(paths.stills, { recursive: true });
  await sharp({ create: { width: 192, height: 128, channels: 3, background: '#335577' } }).jpeg().toFile(join(paths.stills, 'a.jpg'));
  await sharp({ create: { width: 192, height: 128, channels: 3, background: '#aa3333' } }).jpeg().toFile(join(paths.stills, 'end.jpg'));
  const plan = {
    id: 'mini', title: 'Mini', order: 'free', voices: {}, music: null, intro: { tagline: 'Careful.' }, map: false,
    places: [
      { id: 'a', title: 'A', still: 'stills/a.jpg', loop: { frames: 124 }, objects: [
        { id: 'door', label: 'Lean in', at: [0.4, 0.5], goes: 'end', film: { frames: 124 } },
        { id: 'toy', label: 'A tin soldier', at: [0.7, 0.5], collect: true, film: { frames: 124 } },
      ] },
      { id: 'end', title: 'The End', still: 'stills/end.jpg', ending: { kind: 'death', title: 'You leaned in', text: 'He told you how to leave.' }, objects: [] },
    ],
  };
  const make = async (film, n, verdict, tone) => {
    const video = join(paths.renders, film, `take-${n}.mp4`);
    await syntheticVideo(video, { source: 'testsrc2=size=SIZE:rate=24', seconds: 2, tone });
    const sha = sha256File(video);
    writeJson(join(paths.renders, film, `take-${n}.json`), { film, take: n, width: 96, height: 64, frames: 48, status: 'completed', sha256: sha });
    if (verdict) recordVerdict(paths, sha, { film, take: n, verdict, note: '', by: 'agent' });
  };
  await make('a-loop', 1, null, 300);
  await make('a-door', 1, null, 400);
  await make('a-door', 2, 'rejected', 500);
  await make('a-toy', 1, null, 600);

  const plain = await buildWorld({ paths, plan, say: quiet });
  assert.equal(plain.films, 0, 'without --drafts nothing unapproved is used');

  const result = await buildWorld({ paths, plan, drafts: true, say: quiet });
  assert.deepEqual(result.issues, []);
  const world = JSON.parse(readFileSync(join(paths.build, 'world.json'), 'utf8'));
  assert.equal(world.draft, true);
  assert.equal(world.map, false);
  assert.deepEqual(world.intro, { tagline: 'Careful.' });
  assert.deepEqual(world.places[1].ending, { kind: 'death', title: 'You leaned in', text: 'He told you how to leave.' });
  const [door, toy] = world.places[0].hotspots;
  assert.equal(door.to, 'end');
  assert.ok(door.rewind?.src, 'a fatal crossing gets a rewind');
  assert.equal(toy.collect, true);
  assert.ok(result.unapproved.includes('a-door take 1'), 'the rejected take 2 is never used; take 1 is');
  assert.deepEqual(result.deadEnds, ['end'], 'buildWorld still lists it; the report leaves endings out');

  assert.throws(() => submissionUrl(world, 'https://example.com/world/'), /draft/);
  const films = mediaRefs(world).filter(ref => ref.endsWith('.mp4'));
  const before = films.map(ref => ({ sha: sha256File(join(paths.build, ref)), mtime: statSync(join(paths.build, ref)).mtimeMs }));
  const snapshot = currentBuildTakes(plan, paths);
  assert.equal(snapshot.takes.length, 3, 'generated rewinds are not separate takes to approve');
  assert.equal(approveBuild(plan, paths, { ...snapshot, confirmed: true }), null);
  const finished = await buildWorld({ paths, plan, say: quiet });
  assert.equal(finished.world.draft, undefined, 'approval and a cached rebuild remove the draft badge');
  assert.deepEqual(films.map(ref => ({ sha: sha256File(join(paths.build, ref)), mtime: statSync(join(paths.build, ref)).mtimeMs })), before, 'approval never re-encodes unchanged films');
  assert.doesNotThrow(() => submissionUrl(finished.world, 'https://example.com/world/'), 'the approved build can be submitted');
});

test('writer calls use V4.1 by default and respect saved model overrides at the same rate', async t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original };
  delete process.env.SOGNI_AGENT_WRITER_URL;
  delete process.env.SOGNI_AGENT_MODEL;
  delete process.env.SOGNI_AGENT_POINTER_MODEL;
  const sent = [];
  const client = { chat: { completions: { create: async request => {
    sent.push(request.model);
    return {
      async *[Symbol.asyncIterator]() { yield { content: '{"name":"Lake"}' }; },
      finalResult: { usage: { prompt_tokens: 10000, completion_tokens: 2000 } },
    };
  } } } };
  const current = 'deepseek-v4.1-flash-1214-exl3-2.9bpw-1m';
  const legacy = 'deepseek-v4-flash-vision-exp-dspark-1m';
  for (const writer of [current, legacy]) {
    if (writer === legacy) process.env.SOGNI_AGENT_MODEL = legacy;
    const { Llm, MODELS } = await import('../cli/lib/llm.js?writer=' + writer);
    assert.equal(MODELS.pointer, 'qwen3.6-35b-a3b-gguf-iq4xs');
    const llm = new Llm({ client, billing: { mode: 'tokens', tokenType: 'spark' } });
    assert.equal(llm.writerModel, writer);
    await llm.json({ user: 'Name this place', purpose: 'write', schema: { type: 'object', properties: { name: { type: 'string' } } } });
    assert.equal(llm.totals.usd, 0.009);
  }
  assert.deepEqual(sent, [current, legacy]);
});

test('only the writer uses an evaluation endpoint when its ID matches the pointer', async t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  const id = 'deepseek-v4.1-flash-1214-exl3-2.9bpw-1m';
  process.env = { ...original, SOGNI_AGENT_POINTER_MODEL: id, SOGNI_AGENT_WRITER_URL: 'https://example.invalid/v1',
    SOGNI_AGENT_WRITER_MODEL: 'candidate', SOGNI_AGENT_WRITER_KEY: '' };
  delete process.env.SOGNI_AGENT_MODEL;
  const { Llm, MODELS } = await import('../cli/lib/llm.js?matching-roles');
  const { locate } = await import('../cli/agent/point.js');
  assert.equal(MODELS.writer, MODELS.pointer);
  const external = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => ({ choices: [{ message: { content: '{"title":"Lake"}' }, finish_reason: 'stop' }] }),
  }));
  const calls = [];
  const client = { chat: { completions: { create: async request => {
    calls.push(request);
    return { async *[Symbol.asyncIterator]() {
      yield { content: '{"found":true,"box":[0,0,200,200],"positive":[[100,100]],"negative":[]}' };
    } };
  } } } };
  const llm = new Llm({ client, billing: { mode: 'tokens', tokenType: 'spark' } });
  const stillPath = await sharp({ create: { width: 32, height: 32, channels: 3, background: 'red' } }).png().toBuffer();
  assert.equal((await locate(llm, { stillPath, target: 'red square' })).found, true);
  assert.equal(external.mock.callCount(), 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, id);
  assert.equal(calls[0].messages.at(-1).content[0].type, 'image_url');
  await llm.json({ user: 'Title', purpose: 'write', schema: { type: 'object', properties: { title: { type: 'string' } } } });
  assert.equal(external.mock.callCount(), 1);
  const body = JSON.parse(external.mock.calls[0].arguments[1].body);
  assert.equal(llm.writerModel, 'candidate');
  assert.equal(body.model, llm.writerModel);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'Title' }]);
  const logFile = join(tempDir('failed-writer'), 'llm.jsonl');
  const failed = new Llm({ client, billing: llm.billing, logFile });
  external.mock.mockImplementation(async () => ({ ok: false, status: 402, text: async () => 'insufficient balance' }));
  await assert.rejects(failed.complete({ model: id, messages: [] }), /insufficient balance/);
  assert.equal(JSON.parse(readFileSync(logFile, 'utf8')).model, 'candidate');
});

test('partner LLMs bill Premium Spark tokens by default, respect explicit subscription-only mode, and track partner USD rates', async t => {
  const { Llm, isPartnerLlm, llmBilling } = await import('../cli/lib/llm.js?partner-billing');
  assert.equal(isPartnerLlm('claude-opus-5.6'), true);
  assert.equal(isPartnerLlm('gpt-6.3-astra'), true);
  assert.equal(isPartnerLlm('gemini-4-neon'), true);
  assert.equal(isPartnerLlm('deepseek-v4.1-flash-1214-exl3-2.9bpw-1m'), false);

  // Default active Unlimited plan pays partner LLMs in Premium Spark tokens while keeping open-weight models on subscription.
  const unlimitedDefault = { mode: 'subscription', tokenType: 'sogni', tier: 'unlimited_pro', why: 'active Unlimited plan' };
  assert.deepEqual(llmBilling('claude-opus-5.6', unlimitedDefault), { ...unlimitedDefault, mode: 'tokens', tokenType: 'spark' });
  assert.deepEqual(llmBilling('deepseek-v4.1-flash-1214-exl3-2.9bpw-1m', unlimitedDefault), unlimitedDefault);

  // Explicit SOGNI_BILLING_MODE=subscription is preserved so Sogni can refuse rather than silently spending Premium Spark.
  const explicitSub = { mode: 'subscription', tokenType: 'spark', tier: 'unlimited_pro', why: 'SOGNI_BILLING_MODE' };
  assert.deepEqual(llmBilling('claude-opus-5.6', explicitSub), explicitSub);

  const sent = [];
  const client = { chat: { completions: { create: async request => {
    sent.push(request);
    return {
      async *[Symbol.asyncIterator]() { yield { content: '{"title":"Murano"}' }; },
      finalResult: { usage: { prompt_tokens: 10000, completion_tokens: 2000 }, cost: { costInUSD: '0.112' } },
    };
  } } } };
  const llm = new Llm({ client, billing: unlimitedDefault });
  await llm.json({ model: 'claude-opus-5.6', user: 'Name this place', purpose: 'write', schema: { type: 'object', properties: { title: { type: 'string' } } } });
  assert.equal(sent[0].billingMode, 'tokens');
  assert.equal(sent[0].tokenType, 'spark');
  assert.equal(llm.totals.usd, 0.112);

  // External Sogni API writer passes sogni_tools/sogni_contracts=false and partner token billing.
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, SOGNI_AGENT_WRITER_URL: 'https://api-staging.sogni.ai/v1', SOGNI_AGENT_WRITER_MODEL: 'claude-opus-5.6', SOGNI_AGENT_WRITER_KEY: 'test-key' };
  const { Llm: SogniExtLlm } = await import('../cli/lib/llm.js?sogni-ext');
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      id: 'chatcmpl-test',
      choices: [{ message: { content: '{"title":"Murano"}' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1000, completion_tokens: 500 },
    }),
  }));
  const extLlm = new SogniExtLlm({ client, billing: unlimitedDefault });
  await extLlm.json({ user: 'Title', purpose: 'write', schema: { type: 'object', properties: { title: { type: 'string' } } } });
  const [, init] = fetchMock.mock.calls[0].arguments;
  assert.equal(init.headers['X-Sogni-Tools'], 'none');
  assert.equal(init.headers['X-Sogni-Contracts'], 'none');
  const body = JSON.parse(init.body);
  assert.equal(body.sogni_tools, false);
  assert.equal(body.sogni_contracts, false);
  assert.equal(body.sogni_tool_execution, false);
  assert.equal(body.billing_mode, 'tokens');
  assert.equal(body.token_type, 'spark');
  assert.equal(Number(extLlm.totals.usd.toFixed(6)), 0.0196);
});
