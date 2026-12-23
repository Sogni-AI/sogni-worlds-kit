// Folders and files a world keeps elsewhere, and the answers saved in it: `node world …` as people run it, in a small
// kit of its own with a home folder of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import sharp from 'sharp';
import { parse } from 'yaml';
import { ROOT } from '../cli/lib/paths.js';
import { sha256, writeJson } from '../cli/lib/files.js';
import { tempDir } from './helpers.js';

const LINE = '[sogni-worlds]';
const approvals = { plan: 'yes', spend: 'yes', canary: 'skip', review: 'drafts' };
const answered = 'approvals:\n  plan: yes\n  spend: yes\n  canary: skip\n  review: drafts\n';
const color = { create: { width: 1152, height: 768, channels: 3, background: '#335577' } };
const film = action => ({ frames: 124, idea: 'x', action: `${action} It takes its time, stays in view from beginning to end, and comes to rest exactly where it was when it began.`, sound: 'Water and gulls.' });

/** A kit with its own worlds/, and its own home folder or that of another kit. `record: false` is a computer where the kit has never run. */
function makeKit({ record = true, home } = {}) {
  const base = realpathSync(tempDir('kit')), root = join(base, 'kit'), disk = join(base, 'disk');
  home ??= join(base, 'home');
  for (const dir of [join(root, 'worlds'), home, disk]) mkdirSync(dir, { recursive: true });
  for (const name of ['cli', 'templates', 'world.js', 'package.json']) cpSync(join(ROOT, name), join(root, name), { recursive: true });
  symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'), 'junction');
  const file = join(home, '.config', 'sogni', 'worlds-trust.json');
  if (record) writeJson(file, {});
  const run = (args, { node = [], input = '', env = {} } = {}) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [...node, 'world.js', ...args, '--no-update-check'],
      { cwd: root, encoding: 'utf8', input, timeout: 60_000, env: { ...process.env, NO_COLOR: '1', HOME: home, USERPROFILE: home, ...env } });
    return { status, stdout, stderr, all: `${stdout}\n${stderr}`, lines: stderr.split('\n').filter(line => line.startsWith(LINE)) };
  };
  const world = id => join(root, 'worlds', id);
  /** Keep part of a world on the other disk and leave a link to it. Returns the place it leads to. */
  const move = (id, name, to = join(disk, `${id}-${name.replaceAll('/', '-')}`)) => {
    mkdirSync(dirname(join(world(id), name)), { recursive: true });
    if (existsSync(join(world(id), name))) { cpSync(join(world(id), name), to, { recursive: true }); rmSync(join(world(id), name), { recursive: true }); }
    symlinkSync(to, join(world(id), name));
    return to;
  };
  const makeWorld = id => {
    mkdirSync(join(world(id), 'stills'), { recursive: true });
    writeFileSync(join(world(id), 'stills', 'quay.jpg'), 'quay');
    writeFileSync(join(world(id), 'world.yaml'), `id: ${id}\ntitle: Harbour\ncanvas: 1152x768\norder: free\nplaces:\n  - id: quay\n    title: Quay\n    still: stills/quay.jpg\n    seen: A quay.\n    loop: { frames: 124, action: waves, sound: gulls }\n    objects: []\n`);
  };
  return { base, root, home, disk, file, run, world, move, makeWorld, record: () => JSON.parse(readFileSync(file, 'utf8')) };
}

test('the first start on a computer lets the worlds that are already here keep what they use', () => {
  const kit = makeKit({ record: false });
  for (const id of ['harbour', 'plain']) kit.makeWorld(id);
  const [stills, original] = [kit.move('harbour', 'stills'), join(kit.disk, 'quay.jpg')];
  writeFileSync(original, 'original');
  kit.move('harbour', 'photos/01-quay.jpg', original);
  const away = kit.move('harbour', 'renders', join(kit.disk, 'not-connected', 'renders'));
  writeFileSync(join(kit.world('harbour'), 'brief.yaml'), `about: A walk.\nphotos:\n  - file: ${original}\n${answered}`);
  const music = kit.move('unfinished', 'music'); // a folder that has no world.yaml yet

  const first = kit.run(['help']);
  assert.equal(first.status, 0);
  assert.deepEqual(first.lines, [
    `${LINE} Links that lead out of worlds/harbour/ keep working: renders → ${away}, stills → ${stills}, photos/01-quay.jpg → ${original}. To undo: node world trust harbour --forget`,
    `${LINE} Links that lead out of worlds/unfinished/ keep working: music → ${music}. To undo: node world trust unfinished --forget`]);
  assert.deepEqual(kit.record(), {
    [kit.world('harbour')]: { outside: [away, stills, original], answers: sha256(JSON.stringify(approvals)), files: sha256(JSON.stringify([original])) },
    [kit.world('plain')]: { outside: [] },
    [kit.world('unfinished')]: { outside: [music] },
  });
  const later = kit.run(['lint', 'harbour']);
  assert.deepEqual(later.lines, [], 'said once');
  assert.doesNotMatch(later.all, /outside the world/);

  // A world that comes later is asked about.
  kit.makeWorld('visitor');
  const place = kit.move('visitor', 'stills');
  assert.match(kit.run(['lint', 'visitor']).all, new RegExp(`"stills" in worlds/visitor/ is a link to ${place}, outside the world\\. If you set that up yourself, run once: node world trust visitor`));
});

/** The daily update check notes every copy of the kit in the home folder. */
const noted = (kit, ...roots) => writeJson(join(kit.home, '.config', 'sogni', 'worlds-kit-update.json'), Object.fromEntries(roots.map(root => [root, { checkedAt: 1 }])));

test('the first start covers every copy of the kit that was used on this computer', () => {
  const kit = makeKit({ record: false }), other = makeKit({ record: false, home: kit.home });
  const [gone, broken, empty] = ['gone', 'broken', 'empty'].map(name => join(kit.base, name));
  other.makeWorld('harbour');
  const stills = other.move('harbour', 'stills'), dir = other.world('harbour');
  writeFileSync(join(dir, 'brief.yaml'), `about: A walk.\n${answered}`);
  for (const root of [broken, empty]) mkdirSync(root);
  writeFileSync(join(broken, 'worlds'), 'not a folder');
  noted(kit, gone, broken, empty, other.root);
  const first = kit.run(['help']);
  assert.equal(first.status, 0, first.all);
  assert.deepEqual(first.lines, [`${LINE} Links that lead out of ${dir}/ keep working: stills → ${stills}. To undo: node world trust "${dir}" --forget`]);
  assert.deepEqual(kit.record(), { [dir]: { outside: [stills], answers: sha256(JSON.stringify(approvals)) }, later: [gone, broken] });
  assert.doesNotMatch(other.run(['lint', 'harbour']).all, /outside the world/);
  assert.equal(kit.run(['trust', dir, '--forget']).status, 0);
  assert.match(other.run(['lint', 'harbour']).all, /outside the world/);
});

test('a copy of the kit that could not be read at the first start goes on when it starts itself', async () => {
  const kit = makeKit({ record: false }), away = makeKit({ record: false, home: kit.home }), late = makeKit({ record: false, home: kit.home });
  const [agent, lateAgent] = await Promise.all([away, late].map(copy => plannedWorld(copy, 'harbour', { brief: `paint:\n  concept: A harbour.\n${answered}`, painted: true })));
  const renders = away.move('harbour', 'renders'), unplugged = `${away.root}-unplugged`;
  noted(kit, away.root);
  renameSync(away.root, unplugged); // its disk is not connected
  assert.deepEqual(kit.run(['help']).lines, []);
  assert.deepEqual(kit.record(), { later: [away.root] });
  noted(kit, away.root, late.root); // a copy that comes after the first start is not one of them
  assert.deepEqual(lateAgent().called, []);

  renameSync(unplugged, away.root);
  const run = agent();
  assert.deepEqual(run.lines, [`${LINE} Links that lead out of worlds/harbour/ keep working: renders → ${renders}. To undo: node world trust harbour --forget`]);
  assert.ok(run.called.includes(RENDERED), run.all);
  assert.deepEqual(kit.record(), { [away.world('harbour')]: { outside: [renders], answers: sha256(JSON.stringify(approvals)) } });

  // Once: a world that comes later is asked about.
  away.makeWorld('visitor');
  away.move('visitor', 'stills');
  const next = away.run(['lint', 'visitor']);
  assert.deepEqual(next.lines, []);
  assert.match(next.all, /"stills" in worlds\/visitor\/ is a link to .*, outside the world/);
});

test('worlds/ itself can be on a disk that is not connected at the first start', () => {
  const kit = makeKit({ record: false }), worlds = join(kit.root, 'worlds'), place = join(kit.disk, 'worlds');
  kit.makeWorld('harbour');
  kit.move('harbour', 'stills');
  renameSync(worlds, `${place}-unplugged`);
  symlinkSync(place, worlds, 'dir');
  for (let start = 1; start < 3; start++) {
    assert.deepEqual(kit.run(['help']).lines, []);
    assert.deepEqual(kit.record(), { later: [kit.root] });
  }
  renameSync(`${place}-unplugged`, place);
  const lint = kit.run(['lint', 'harbour']);
  assert.equal(lint.lines.length, 1);
  assert.doesNotMatch(lint.all, /outside the world/);
  assert.deepEqual(Object.keys(kit.record()), [join(place, 'harbour')]);
});

test('the record is made on the first start also when no world has links', () => {
  const kit = makeKit({ record: false });
  assert.deepEqual(kit.run(['help']).lines, []);
  assert.deepEqual(kit.record(), {});
});

test('a home folder that cannot be written is said once, and the worlds that are here work as before', () => {
  const kit = makeKit({ record: false });
  kit.makeWorld('harbour');
  kit.move('harbour', 'stills');
  writeFileSync(join(kit.home, '.config'), 'a file, so no folder can be made here');
  const run = kit.run(['lint', 'harbour']);
  assert.equal(run.lines.length, 1);
  assert.match(run.lines[0], /Could not write .*worlds-trust\.json \(E[A-Z]+\), so what you agree to counts for this command only\. The worlds that are already here work as before\.$/);
  assert.doesNotMatch(run.all, /outside the world/);
});

test('trust lists where the links lead, asks once, and can be undone', () => {
  const kit = makeKit();
  kit.makeWorld('harbour');
  const [stills, build] = [kit.move('harbour', 'stills'), kit.move('harbour', 'build', join(kit.disk, 'harbour-build'))];
  assert.match(kit.run(['lint', 'harbour']).all, /"stills" in worlds\/harbour\/ is a link to /);

  // Without a terminal it needs --yes, and says what to ask.
  const listed = kit.run(['trust', 'harbour']);
  assert.equal(listed.status, 1);
  for (const link of [`stills → ${stills}`, `build → ${build}`]) assert.ok(listed.stdout.includes(link), link);
  assert.match(listed.stdout, /ask the person whether they set these up, naming each destination\. On their yes: node world trust harbour --yes/);
  assert.deepEqual(kit.record(), {});

  // In a terminal: one question.
  const terminal = input => kit.run(['trust', 'harbour'], { node: ['--import', 'data:text/javascript,process.stdin.isTTY=true'], input });
  assert.equal(terminal('n\n').status, 1);
  assert.deepEqual(kit.record(), {});
  const yes = terminal('y\n');
  assert.equal(yes.status, 0);
  assert.equal(yes.stdout.split('[y/N]').length, 2);
  assert.deepEqual(kit.record()[kit.world('harbour')].outside.sort(), [build, stills].sort());
  assert.doesNotMatch(kit.run(['lint', 'harbour']).all, /outside the world/);
  const again = kit.run(['trust', 'harbour']);
  assert.equal(again.status, 0, 'nothing new to ask');
  assert.equal(again.stdout.split('(agreed)').length, 3);

  assert.equal(kit.run(['trust', 'harbour', '--forget']).status, 0);
  assert.deepEqual(kit.record(), {});
  assert.match(kit.run(['lint', 'harbour']).all, /"stills" in worlds\/harbour\/ is a link to /);
  assert.equal(kit.run(['trust', 'harbour', '--yes']).status, 0);
  assert.doesNotMatch(kit.run(['lint', 'harbour']).all, /outside the world/);

  // What the terminal shows is the name as it is.
  const odd = join(kit.world('harbour'), 'notes\u202e');
  symlinkSync(kit.disk, odd);
  assert.ok(kit.run(['trust', 'harbour']).stdout.includes(`notes\\u{202e} → ${kit.disk}\n`));
  rmSync(odd);

  // A linked folder is looked into only after it was agreed to: a link in it is asked about on its own.
  const more = join(kit.disk, 'more');
  mkdirSync(join(kit.disk, 'harbour-renders'));
  symlinkSync(more, join(kit.disk, 'harbour-renders', 'quay-loop'), 'dir');
  const renders = kit.move('harbour', 'renders');
  assert.doesNotMatch(kit.run(['trust', 'harbour']).stdout, /quay-loop/);
  const outer = kit.run(['trust', 'harbour', '--yes']);
  assert.equal(outer.status, 1);
  assert.match(outer.stdout.split('Agreed.')[1], new RegExp(`quay-loop → ${more}\\n[^]*naming each destination`));
  assert.ok(kit.record()[kit.world('harbour')].outside.includes(renders));
  assert.equal(kit.record()[kit.world('harbour')].outside.includes(more), false);
  assert.match(terminal('y\n').stdout, /quay-loop → .*\n[^]*Agreed\./);
  assert.equal(kit.run(['trust', 'harbour']).status, 0);
});

test('trust works before there is a world.yaml, for a folder used with spend --project, and says when it cannot be saved', () => {
  const kit = makeKit();
  kit.move('trip', 'photos', kit.disk);
  assert.match(kit.run(['new', 'trip']).stderr, /"photos" in worlds\/trip\/ is a link to .*: node world trust trip/);
  assert.equal(kit.run(['trust', 'trip', '--yes']).status, 0);
  assert.equal(kit.run(['new', 'trip']).status, 0);

  const project = join(kit.base, 'my film');
  mkdirSync(join(kit.disk, 'spending'));
  mkdirSync(project);
  symlinkSync(join(kit.disk, 'spending'), join(project, 'spending'), 'dir');
  assert.ok(kit.run(['spend', '--project', project]).stderr.includes(`: node world trust "${project}"`));
  assert.equal(kit.run(['trust', project, '--yes']).status, 0);
  assert.equal(kit.run(['spend', '--project', project]).status, 0);

  kit.move('trip', 'renders');
  rmSync(join(kit.home, '.config'), { recursive: true });
  mkdirSync(kit.file, { recursive: true }); // a folder where the record should be
  const unsaved = kit.run(['trust', 'trip', '--yes']);
  assert.equal(unsaved.status, 1);
  assert.match(unsaved.stderr, /Could not write /);
});

// Every folder of a world that people keep on another disk, one by one.
const FOLDERS = ['photos', 'stills', 'keyframes', 'reveals', 'voices', 'music', 'selections', 'renders', 'audio', 'review', 'build', '.cache', 'agent', 'spending', 'figures',
  'renders/harbour-door', 'audio/narration', 'audio/music', 'review/marks', 'agent/paint', 'selections/video', '.cache/preview', 'reveals/candidates'];

test('every folder of a world works from another disk after the first start, and after trust', () => {
  const check = "import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { worldPath, worldPaths, resolveContainedFile } from './cli/lib/paths.js';"
    + "for (const name of JSON.parse(process.argv[1])) { const paths = worldPaths(name.replace(/[^a-z]/g, '')), dir = join(paths.dir, name); let said = 'ok';"
    + "try { writeFileSync(worldPath(paths, dir, 'new.txt'), name); if (readFileSync(resolveContainedFile(paths.dir, `${name}/new.txt`).path, 'utf8') !== name) said = 'not read'; } catch (error) { said = error.message; } console.log(said); }";
  const idOf = name => name.replace(/[^a-z]/g, '');
  const all = kit => spawnSync(process.execPath, ['--input-type=module', '-e', check, JSON.stringify(FOLDERS)], { cwd: kit.root, encoding: 'utf8', env: { ...process.env, HOME: kit.home, USERPROFILE: kit.home } }).stdout.trim().split('\n');
  const works = FOLDERS.map(() => 'ok');
  const setUp = record => {
    const kit = makeKit({ record });
    for (const name of FOLDERS) { mkdirSync(join(kit.disk, idOf(name))); kit.move(idOf(name), name, join(kit.disk, idOf(name))); }
    return kit;
  };
  const before = setUp(false);
  assert.equal(before.run(['help']).lines.length, FOLDERS.length);
  assert.deepEqual(all(before), works);

  const later = setUp(true);
  for (const [i, said] of all(later).entries()) assert.ok(said.startsWith(`"${FOLDERS[i]}" in worlds/${idOf(FOLDERS[i])}/ is a link to ${join(later.disk, idOf(FOLDERS[i]))}, outside the world.`), said);
  assert.deepEqual(FOLDERS.flatMap(name => readdirSync(join(later.disk, idOf(name)))), [], 'nothing was written there');
  for (const name of FOLDERS) assert.equal(later.run(['trust', idOf(name), '--yes']).status, 0);
  assert.deepEqual(all(later), works);
});

test('folders that nobody agreed to stay as they are, whatever a link in a world leads to', () => {
  const kit = makeKit();
  const refused = (id, name, place, args = ['build', id]) => {
    const run = kit.run(args);
    assert.equal(run.status, 1);
    assert.ok(run.all.includes(`"${name}" in worlds/${id}/ is a link to ${place}, outside the world. If you set that up yourself, run once: node world trust ${id}`), run.all);
  };
  // build/ is a link to a home folder.
  const homeFolder = join(kit.base, 'person');
  mkdirSync(homeFolder);
  writeFileSync(join(homeFolder, '.zshrc'), 'export EDITOR=vi');
  kit.makeWorld('one');
  symlinkSync(homeFolder, join(kit.world('one'), 'build'), 'dir');
  for (const command of ['build', 'play', 'export']) refused('one', 'build', homeFolder, [command, 'one']);
  assert.deepEqual(readdirSync(homeFolder), ['.zshrc']);
  assert.equal(readFileSync(join(homeFolder, '.zshrc'), 'utf8'), 'export EDITOR=vi');

  // stills/ is a link to a folder of other pictures.
  const pictures = join(kit.base, 'pictures');
  mkdirSync(pictures);
  writeFileSync(join(pictures, 'quay.jpg'), 'another picture');
  kit.makeWorld('two');
  rmSync(join(kit.world('two'), 'stills'), { recursive: true });
  symlinkSync(pictures, join(kit.world('two'), 'stills'), 'dir');
  for (const command of ['build', 'lint']) refused('two', 'stills', pictures, [command, 'two']);
  assert.equal(existsSync(join(kit.world('two'), 'build', 'stills', 'quay.jpg')), false);

  // renders/ is agreed to; the folder of one film in it leads on to another place.
  kit.makeWorld('three');
  mkdirSync(join(kit.disk, 'three-renders'));
  kit.move('three', 'renders');
  assert.equal(kit.run(['trust', 'three', '--yes']).status, 0);
  symlinkSync(pictures, join(kit.disk, 'three-renders', 'quay-loop'), 'dir');
  refused('three', 'renders/quay-loop', pictures, ['status', 'three']);

  // The link that was agreed to leads somewhere else after an update of the world.
  rmSync(join(kit.world('three'), 'renders'));
  symlinkSync(homeFolder, join(kit.world('three'), 'renders'), 'dir');
  refused('three', 'renders', homeFolder, ['status', 'three']);

  // A link to a place that does not exist (yet).
  kit.makeWorld('four');
  symlinkSync(join(kit.base, 'later'), join(kit.world('four'), 'build'), 'dir');
  refused('four', 'build', join(kit.base, 'later'));
  assert.equal(existsSync(join(kit.base, 'later')), false);
});

/** A world planned earlier by `node world agent`; signing in and everything that costs money only notes that it was called. */
async function plannedWorld(kit, id, { brief = '', painted = false } = {}) {
  const stub = (file, name, body) => {
    const path = join(kit.root, 'cli', file), source = readFileSync(path, 'utf8'), changed = source.replace(`export async function ${name}(`, `export async function ${name}(...args) { ${body} }\nasync function unused(`);
    assert.notEqual(changed, source);
    writeFileSync(path, changed);
  };
  stub('lib/sogni.js', 'connect', "return { username: 'tester', tier: 'free', billing: { mode: 'tokens', tokenType: 'spark' }, client: {}, close() {} };");
  for (const name of ['render', 'quote', 'select', 'screen']) stub(`commands/${name}.js`, 'run', `(await import('node:fs')).appendFileSync(process.env.CALLED, '${name} ' + args[0].slice(1).join(' ') + '\\n'); return 0;`);
  const dir = kit.world(id), photo = `photos/01-quay.${painted ? 'png' : 'jpg'}`;
  for (const name of ['photos', 'stills', 'agent', 'selections']) mkdirSync(join(dir, name), { recursive: true });
  await sharp(color).toFile(join(dir, photo));
  await sharp(color).toFile(join(dir, 'stills', 'quay.jpg'));
  writeJson(join(dir, 'stills', 'index.json'), { quay: { photo, still: 'stills/quay.jpg' } });
  writeFileSync(join(dir, 'world.yaml'), `id: ${id}\ntitle: Harbour\ncanvas: 1152x768\norder: free\nstart: quay\nplaces:\n  - id: quay\n    photo: ${photo}\n    still: stills/quay.jpg\n    title: Quay\n    seen: A quay with a green door.\n`);
  const objects = [{ id: 'door', label: 'Open the door', hint: 'Look in', target: 'the green door', goes: '', film: film('The green door swings slowly open and shows a warmly lit room with a table and two chairs, then swings closed again.') }];
  const answer = { title: 'Quay', chapter: '', caption: 'A quay at dawn.', narration: [], loop: film('Small waves move against the stone wall while two moored boats rock slowly from side to side.'), objects };
  writeJson(join(dir, 'agent', 'state.json'), { look: { quay: { seen: 'A quay with a green door.', framing: '', people: '', clickable: [] } }, world: { title: 'Harbour', subtitle: '', story: 'A walk.' },
    places: { quay: { answer, review: [] } }, select: { 'quay-door': { attempts: [], done: true } },
    ...(painted ? { bible: { title: 'Harbour', subtitle: '', story: 'A walk.', style: '', places: [{ id: 'quay', title: 'Quay', ending: { kind: 'none' }, clickables: [], characters: [], collectible: '' }], characters: [], links: [] } } : {}) });
  writeFileSync(join(dir, 'brief.yaml'), `about: A walk by the harbour.\npeople: Nobody.\nnarration:\n  voice: none\nmusic: null\n${brief}`);
  const called = join(kit.base, 'called.txt');
  return (args = [], options = {}) => {
    writeFileSync(called, '');
    const run = kit.run(['agent', id, '--until', 'render', '--retakes', '0', ...args], { ...options, env: { CALLED: called } });
    return { ...run, called: readFileSync(called, 'utf8').trim().split('\n').filter(Boolean) };
  };
}
const RENDERED = 'render --skip-canary --only quay-loop --only quay-door --yes';

test('an unattended run goes on with saved answers only when they were given on this computer', async () => {
  const kit = makeKit();
  const photo = join(kit.disk, 'quay.jpg');
  await sharp(color).toFile(photo);
  const agent = await plannedWorld(kit, 'harbour', { brief: `photos:\n  - file: ${photo}\n    story: Early.\n${answered}` });
  const brief = 'worlds/harbour/brief.yaml';

  const unknown = agent();
  assert.equal(unknown.status, 0);
  assert.deepEqual(unknown.called, []);
  assert.ok(unknown.stdout.includes(`The answers saved in ${join('worlds', 'harbour', 'brief.yaml')} were not given on this computer, so they are not used. To use them: node world agent harbour --brief ${join('worlds', 'harbour', 'brief.yaml')}\nWaiting for your answer. Run in a terminal or pass --brief <file> with approvals.plan.`));
  assert.match(readFileSync(join(kit.root, brief), 'utf8'), /spend: yes/, 'the file keeps them');

  // In a terminal the questions are asked.
  const asked = agent([], { node: ['--import', 'data:text/javascript,process.stdin.isTTY=true'], input: 'n\n' });
  assert.match(asked.stdout, /were not given on this computer.*\n\nIs this the plan you want\? .*\[y\/N\]/);
  assert.deepEqual(asked.called, []);

  const given = agent(['--brief', brief]);
  assert.ok(given.called.includes(RENDERED), given.all);
  assert.ok(agent().called.includes(RENDERED), 'and in the next run');

  // The answers in the file change without this person.
  writeFileSync(join(kit.root, brief), readFileSync(join(kit.root, brief), 'utf8').replace('review: drafts', 'review: yes'));
  assert.deepEqual(agent().called, []);
});

test('a run planned before the first start goes on, and answers given now count when they cannot be saved', async () => {
  const kit = makeKit({ record: false });
  const agent = await plannedWorld(kit, 'harbour', { brief: `paint:\n  concept: A harbour.\n${answered}`, painted: true });
  assert.ok(agent().called.includes(RENDERED));

  const other = makeKit({ record: false });
  const unsaved = await plannedWorld(other, 'harbour', { brief: 'paint:\n  concept: A harbour.\n', painted: true });
  writeFileSync(join(other.home, '.config'), 'a file, so no folder can be made here');
  const own = join(other.base, 'own.yaml');
  writeFileSync(own, answered);
  const run = unsaved(['--brief', own]);
  assert.ok(run.called.includes(RENDERED), run.all);
  assert.equal(run.lines.length, 1, 'said once');
});

test('pictures a saved brief names elsewhere are read only when it was given here; pictures in photos/ need nothing', async () => {
  const kit = makeKit();
  const face = join(kit.base, 'face.jpg');
  await sharp(color).toFile(face);
  const painted = await plannedWorld(kit, 'painted', { brief: `paint:\n  concept: A harbour.\n  references:\n    - file: ${face}\n      who: Simon\n`, painted: true });
  assert.match(painted().stdout, /Waiting for your answer/, 'every place is painted: the reference is not needed');
  rmSync(join(kit.world('painted'), 'photos', '01-quay.png'));
  assert.ok(painted().stderr.includes(`${join('worlds', 'painted', 'brief.yaml')} names ${face}, outside this world, and was not given on this computer. If you want that picture in this world: node world agent painted --brief `));

  const album = makeKit();
  const photos = await plannedWorld(album, 'album', { brief: `photos:\n  - file: ${face}\n    id: quay\n    story: Early.\n  - file: ${face}\n    id: other\n    story: Late.\n` });
  assert.match(photos().stderr, /brief\.yaml names .*face\.jpg, outside this world/);
  assert.deepEqual(readdirSync(join(album.world('album'), 'photos')), ['01-quay.jpg']);
});

test('a numbered photo that is a link to the original keeps working, and its place is not printed', async () => {
  for (const known of [true, false]) {
    const kit = makeKit({ record: !known });
    const original = join(kit.disk, 'IMG 1.jpg');
    await sharp(color).toFile(original);
    const agent = await plannedWorld(kit, 'harbour', { brief: `photos:\n  - file: ${original}\n    id: quay\n    story: Early.\n` });
    rmSync(join(kit.world('harbour'), 'photos', '01-quay.jpg'));
    symlinkSync(original, join(kit.world('harbour'), 'photos', '01-quay.jpg'));
    if (!known) {
      assert.ok(agent().stderr.includes(`"${join('photos', '01-quay.jpg')}" in worlds/harbour/ is a link to ${original}, outside the world.`));
      assert.equal(kit.run(['trust', 'harbour', '--yes']).status, 0);
    }
    assert.match(agent().stdout, /The plan is written: 1 places, 2 films\. Lint is clean\./);
    const ingest = kit.run(['ingest', 'harbour', '--force', 'quay']);
    assert.equal(ingest.status, 0, ingest.all);
    assert.equal(ingest.all.includes(basename(kit.disk)) || ingest.all.includes('IMG 1'), false, ingest.all);
  }
});

const anyName = { skip: sep === '\\' && 'Windows has no such names' };
test('ingest takes a photo whatever it is called', anyName, async () => {
  for (const name of ['01-dawn 07:30.jpg', 'sea\\side.jpg', '01-..\\..\\x.jpg']) {
    const kit = makeKit();
    kit.makeWorld('harbour');
    mkdirSync(join(kit.world('harbour'), 'photos'));
    await sharp(color).toFile(join(kit.world('harbour'), 'photos', name));
    for (const more of [[], ['--force', 'quay']]) {
      const ingest = kit.run(['ingest', 'harbour', ...more]);
      assert.equal(ingest.status, 0, ingest.all);
    }
    const { places } = parse(readFileSync(join(kit.world('harbour'), 'world.yaml'), 'utf8'));
    assert.equal(places[1].photo, join('photos', name));
    assert.ok(existsSync(join(kit.world('harbour'), places[1].still)));
    assert.doesNotMatch(kit.run(['lint', 'harbour']).all, /outside/);
  }
});

test('a world works whatever its folder is called', anyName, () => {
  for (const name of ['dawn 07:30', 'sea\\side', '..\\..\\x', '"$HOME" at 7:30\\']) {
    const kit = makeKit();
    kit.makeWorld(name);
    writeFileSync(join(kit.world(name), 'world.yaml'), readFileSync(join(kit.world(name), 'world.yaml'), 'utf8').replace(/^id: .*/, 'id: harbour'));
    for (const args of [['status'], ['build'], ['ingest'], ['spend'], ['spend', name], ['trust', name]]) {
      const run = kit.run(args);
      assert.equal(run.status, 0, run.all);
    }
    // The command it prints can be pasted into a shell.
    kit.move(name, 'stills', join(kit.disk, 'stills'));
    const [, command] = /, outside the world\. If you set that up yourself, run once: (node world trust ".*")$/m.exec(kit.run(['lint', name]).all);
    const pasted = spawnSync('sh', ['-c', `${command} --yes`], { cwd: kit.root, encoding: 'utf8', env: { ...process.env, HOME: kit.home } });
    assert.equal(pasted.status, 0, `${command}\n${pasted.stderr}`);
    assert.doesNotMatch(kit.run(['lint', name]).all, /outside/);
  }
});
