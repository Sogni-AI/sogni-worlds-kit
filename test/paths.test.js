import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isInsideWorld, worldFile } from '../cli/lib/paths.js';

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
