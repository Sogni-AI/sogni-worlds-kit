import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFile, isInsideWorld, resolveContainedFile, worldFile, worldPath } from '../cli/lib/paths.js';
import { selectionResult } from '../cli/agent/point.js';
import { deliveryIssues } from '../cli/lib/delivery.js';
import { previewLoop } from '../cli/lib/preview.js';
import { exportWorld } from '../cli/commands/export.js';
import { listTakes, personsMarks } from '../cli/lib/takes.js';
import { writeJson } from '../cli/lib/files.js';

function makeTempPair(t) {
  const base = mkdtempSync(join(tmpdir(), 'worlds-paths-test-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const worldDir = join(base, 'world');
  const outsideDir = join(base, 'outside');
  mkdirSync(join(worldDir, 'stills'), { recursive: true });
  mkdirSync(outsideDir, { recursive: true });
  const secret = join(outsideDir, 'credentials');
  writeFileSync(secret, 'SOGNI_API_KEY=secret\n');
  const validStill = join(worldDir, 'stills', 'harbour.jpg');
  writeFileSync(validStill, 'jpg-bytes');
  return { base, worldDir, outsideDir, secret, validStill };
}

test('isInsideWorld and worldFile admit real in-world files and reject traversal', (t) => {
  const { worldDir } = makeTempPair(t);
  const paths = { id: 'demo', dir: worldDir };

  assert.equal(isInsideWorld(worldDir, 'stills/harbour.jpg'), true);
  assert.equal(worldFile(paths, 'stills/harbour.jpg', 'still'), join(worldDir, 'stills', 'harbour.jpg'));
  assert.equal(isInsideWorld(worldDir, 'stills/not-created-yet.jpg'), true);

  assert.equal(isInsideWorld(worldDir, '../outside/credentials'), false);
  assert.equal(isInsideWorld(worldDir, '/etc/passwd'), false);
  assert.equal(isInsideWorld(worldDir, ''), false);
  assert.throws(() => worldFile(paths, '../outside/credentials', 'still'), /outside worlds\/demo\//);
});

test('new paths use the same folder rules across platforms and through missing parents', t => {
  const { worldDir, outsideDir } = makeTempPair(t);
  symlinkSync(join(outsideDir, 'later'), join(worldDir, 'later'), 'dir');
  for (const file of ['later/sub/file.jpg', 'C:\\Pictures\\photo.jpg', 'C:photo.jpg', '..\\photo.jpg', '\\\\share\\photos\\file.jpg']) {
    assert.equal(isInsideWorld(worldDir, file), false, file);
  }
  assert.equal(isInsideWorld(worldDir, 'stills/new/place.jpg'), true);
});

test('the player reads linked files within build and leaves source photos in the world', t => {
  const { worldDir, validStill } = makeTempPair(t);
  const paths = { dir: worldDir, build: join(worldDir, 'build') };
  mkdirSync(paths.build);
  writeFileSync(join(paths.build, 'frame.webp'), 'frame');
  symlinkSync('frame.webp', join(paths.build, 'alias.webp'));
  symlinkSync(validStill, join(paths.build, 'source.jpg'));
  assert.equal(buildFile(paths, 'alias.webp'), buildFile(paths, 'frame.webp'));
  assert.throws(() => buildFile(paths, 'source.jpg'), /outside/);
});

test('folders of the world can be kept on another disk, and their files stay in them', t => {
  const { worldDir, outsideDir, secret } = makeTempPair(t);
  const paths = { id: 'demo', dir: worldDir, renders: join(worldDir, 'renders'), build: join(worldDir, 'build') };
  const disk = join(outsideDir, 'renders');
  mkdirSync(join(disk, 'a-loop'), { recursive: true });
  writeFileSync(join(disk, 'a-loop', 'take-1.mp4'), 'film');
  symlinkSync(disk, paths.renders, 'dir');
  assert.equal(worldPath(paths, paths.renders), paths.renders);
  assert.equal(worldPath(paths, paths.renders, 'a-loop', 'take-1.mp4'), join(paths.renders, 'a-loop', 'take-1.mp4'));
  assert.equal(worldPath(paths, paths.renders, 'b-loop', 'take-1.mp4'), join(paths.renders, 'b-loop', 'take-1.mp4'));
  symlinkSync(secret, join(disk, 'a-loop', 'take-2.mp4'));
  assert.throws(() => worldPath(paths, paths.renders, 'a-loop', 'take-2.mp4'), /take-2\.mp4" leads outside its folder/);
  // One film's folder can be on yet another disk.
  mkdirSync(join(outsideDir, 'more'));
  symlinkSync(join(outsideDir, 'more'), join(disk, 'c-loop'), 'dir');
  assert.equal(worldPath(paths, paths.renders, 'c-loop', 'take-1.mp4'), join(paths.renders, 'c-loop', 'take-1.mp4'));
  assert.throws(() => worldPath(paths, join(worldDir, '..'), 'other.json'), /outside/);
  // The disk is not connected: the files are missing, as for a folder that is not there yet.
  symlinkSync(join(outsideDir, 'not-connected'), paths.build, 'dir');
  assert.equal(existsSync(buildFile(paths, 'world.json')), false);
});

test('selection previews and marked frames are read from the same world', t => {
  const { worldDir, outsideDir, validStill } = makeTempPair(t);
  const paths = { dir: worldDir, selections: join(worldDir, 'selections') };
  const preview = join(paths.selections, 'view.jpg');
  writeJson(join(paths.selections, 'a-b.json'), { preview: 'view.jpg' });
  const outside = join(outsideDir, 'frame.jpg');
  writeFileSync(outside, 'frame');
  symlinkSync(outside, preview);
  assert.throws(() => selectionResult(paths, 'a-b'), /outside/);
  const take = { files: { video: join(worldDir, 'renders', 'a-b', 'take-1.mp4') }, notes: [{ box: [0, 0, 1, 1], image: outside }] };
  assert.equal(personsMarks(take)[0].image, null, 'a picture from another folder is left out, as after a rename');
  take.notes[0].image = validStill;
  assert.equal(personsMarks(take)[0].image, validStill);
});

test('isInsideWorld and worldFile reject a file symlink pointing outside the world', (t) => {
  const { worldDir, secret } = makeTempPair(t);
  const paths = { id: 'demo', dir: worldDir };
  symlinkSync(secret, join(worldDir, 'stills', 'escaped.jpg'));

  assert.equal(isInsideWorld(worldDir, 'stills/escaped.jpg'), false);
  assert.throws(() => worldFile(paths, 'stills/escaped.jpg', 'places.a.still'), /outside worlds\/demo\//);
});

test('isInsideWorld rejects a symlinked directory pointing outside the world', (t) => {
  const { worldDir, outsideDir } = makeTempPair(t);
  const paths = { id: 'demo', dir: worldDir };
  symlinkSync(outsideDir, join(worldDir, 'voices'));

  assert.equal(isInsideWorld(worldDir, 'voices/credentials'), false);
  assert.equal(isInsideWorld(worldDir, 'voices/nonexistent.wav'), false);
  assert.throws(() => worldFile(paths, 'voices/credentials', 'voices.narrator.clone'), /outside worlds\/demo\//);
});

test('isInsideWorld rejects a dangling symlink and admits an in-world symlink', (t) => {
  const { worldDir, outsideDir, validStill } = makeTempPair(t);
  symlinkSync(join(outsideDir, 'missing-target'), join(worldDir, 'stills', 'dangling.jpg'));
  symlinkSync(validStill, join(worldDir, 'stills', 'alias.jpg'));

  assert.equal(isInsideWorld(worldDir, 'stills/dangling.jpg'), false);
  assert.equal(isInsideWorld(worldDir, 'stills/alias.jpg'), true);
});

test('resolveContainedFile, deliveryIssues, previewLoop, exportWorld, and listTakes reject escaping and dangling symlinks', async (t) => {
  const { worldDir, outsideDir, secret } = makeTempPair(t);
  const buildDir = join(worldDir, 'build');
  mkdirSync(join(buildDir, 'stills'), { recursive: true });
  mkdirSync(join(buildDir, 'films'), { recursive: true });
  symlinkSync(secret, join(buildDir, 'stills', 'escaped.webp'));
  symlinkSync(join(outsideDir, 'missing.mp4'), join(buildDir, 'films', 'dangling.mp4'));

  assert.deepEqual(resolveContainedFile(buildDir, 'stills/escaped.webp'), { ok: false, reason: 'outside' });
  assert.deepEqual(resolveContainedFile(buildDir, 'films/dangling.mp4'), { ok: false, reason: 'outside' });
  assert.deepEqual(resolveContainedFile(buildDir, 'stills/not-there.webp'), { ok: false, reason: 'missing' });

  const world = {
    format: 'sogni-world@1', id: 'demo', title: 'Demo', aspect: { width: 192, height: 128 }, start: 'a',
    places: [{ id: 'a', title: 'A', still: 'stills/escaped.webp', loop: { src: 'films/dangling.mp4' }, hotspots: [] }],
  };
  const { issues } = await deliveryIssues(world, buildDir);
  assert.ok(issues.some(i => i.includes('stills/escaped.webp') && /outside/.test(i)), issues.join('; '));
  assert.ok(issues.some(i => i.includes('films/dangling.mp4') && /outside/.test(i)), issues.join('; '));

  const preview = await previewLoop(world, buildDir);
  assert.equal(preview.preview, null);
  assert.match(preview.why, /outside/);

  writeJson(join(buildDir, 'world.json'), world);
  const out = join(worldDir, 'dist-out');
  await assert.rejects(exportWorld({ paths: { id: 'demo', dir: worldDir, build: buildDir }, out }), /outside/);

  // listTakes rejects a film whose still is a symlink escaping the world folder.
  symlinkSync(secret, join(worldDir, 'stills', 'evil.jpg'));
  mkdirSync(join(worldDir, 'renders', 'a-loop'), { recursive: true });
  writeJson(join(worldDir, 'renders', 'a-loop', 'take-1.json'), { status: 'completed', sha256: 'abc' });
  assert.throws(() => listTakes({ id: 'demo', dir: worldDir, renders: join(worldDir, 'renders'), review: join(worldDir, 'review') }, 'a-loop', {}, {}, { id: 'a-loop', first: 'stills/evil.jpg', last: 'stills/evil.jpg' }), /outside worlds\/demo\//);
});
