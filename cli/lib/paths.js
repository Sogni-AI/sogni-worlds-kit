// Where everything lives. One world = one folder under worlds/<id>/.
import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const WORLDS = join(ROOT, 'worlds');
export const EXAMPLES = join(ROOT, 'examples');

/** Every path inside one world's folder. Only world.yaml is written by hand. */
export function worldPaths(id) {
  const dir = join(WORLDS, fileName(id));
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`Expected a world folder at worlds/${id}`);
  return {
    id,
    dir,
    plan: worldFile({ dir, id }, 'world.yaml'), // the plan: places, objects, films, voices, music
    photos: join(dir, 'photos'),         // your originals, never modified
    stills: join(dir, 'stills'),         // canonical stills made once by `ingest`, immutable
    keyframes: join(dir, 'keyframes'),   // optional extra stills pinned inside a film
    reveals: join(dir, 'reveals'),       // the close look an object's film lands on, painted from its place's still
    voices: join(dir, 'voices'),         // optional voice recordings you own, for cloning
    music: join(dir, 'music'),           // optional music you own
    selections: join(dir, 'selections'), // SAM 3 masks and traced outlines
    renders: join(dir, 'renders'),       // every take of every film, with its receipt
    audio: join(dir, 'audio'),           // narration and generated music, with receipts
    review: join(dir, 'review'),         // verdicts, notes, area notes and their marks/ pictures
    build: join(dir, 'build'),           // the finished world: world.json + media, ready to play
    cache: join(dir, '.cache'),          // derived scratch files, safe to delete
  };
}

export function listWorlds() {
  if (!existsSync(WORLDS)) return [];
  return readdirSync(WORLDS, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(WORLDS, entry.name, 'world.yaml')))
    .map(entry => entry.name)
    .sort();
}

/**
 * The world a command acts on: the id given, or the only world there is.
 * Commands take the id as their first positional argument.
 */
export function resolveWorldId(given) {
  const worlds = listWorlds();
  if (given) {
    if (!worlds.includes(given)) {
      throw new Error(`No world "${given}" in worlds/. ${worlds.length ? `Worlds here: ${worlds.join(', ')}` : 'Create one with: node world new <id>'}`);
    }
    return given;
  }
  if (worlds.length === 1) return worlds[0];
  if (worlds.length === 0) throw new Error('There is no world yet. Create one with: node world new <id>');
  throw new Error(`Say which world: ${worlds.join(', ')}`);
}

/** A path shown to people and agents: relative to the repo root when inside it, absolute otherwise. */
export const shown = path => {
  const rel = relative(ROOT, path);
  if (!rel) return '.';
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? resolve(path) : rel;
};

function isStrictlyInside(root, target) {
  const rel = relative(root, target);
  return Boolean(rel) && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

// Check both the requested name and the nearest existing entry. A missing
// leaf can be created, but a dangling link is still an existing entry.
function locate(rootDir, name) {
  if (typeof name !== 'string' || !name || name.includes('\0') || win32.parse(name).root ||
      win32.normalize(name).split('\\')[0] === '..' || (sep === '\\' && name.includes(':'))) return null;
  const root = resolve(rootDir);
  const target = resolve(root, name);
  if (!isStrictlyInside(root, target)) return null;
  try {
    if (!lstatSync(root, { throwIfNoEntry: false })) return { target };
    const realRoot = realpathSync.native(root);
    let entry = target;
    while (entry !== root && !lstatSync(entry, { throwIfNoEntry: false })) entry = dirname(entry);
    const actual = realpathSync.native(entry);
    if (entry !== target && actual === realRoot) return { target };
    if (!isStrictlyInside(realRoot, actual)) return null;
    return entry === target ? { target, actual } : { target };
  } catch {
    return null;
  }
}

export function isInsideWorld(worldDir, relativePath) {
  return Boolean(locate(worldDir, relativePath));
}

/** Resolve an existing entry, distinguishing missing files from invalid paths. */
export function resolveContainedFile(rootDir, relativePath) {
  const file = locate(rootDir, relativePath);
  if (!file) return { ok: false, reason: 'outside' };
  if (!file.actual) return { ok: false, reason: 'missing' };
  try {
    return { ok: true, path: file.actual, stat: statSync(file.actual) };
  } catch {
    return { ok: false, reason: 'outside' };
  }
}

/** A generated name is one component on every platform. */
export function fileName(name) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/:\0]/.test(name)) {
    throw new Error(`Expected a single file name: ${name}`);
  }
  return name;
}

/** Keep generated files relative to the world even when a subfolder is linked. */
export function worldPath(paths, dir, ...names) {
  return worldFile(paths, join(relative(paths.dir, dir), ...names.map(fileName)));
}

/** Recordings, samples and their descriptions belong together in voices/. */
export function voiceFile(paths, name, what = 'Voice file') {
  const dir = worldFile(paths, 'voices');
  const path = worldFile(paths, name, what);
  const file = locate(dir, relative(dir, path));
  if (!file) throw new Error(`${what} "${name}" is outside voices/. Put the recording in voices/.`);
  return file.target;
}

/** Only the build folder and its own files go to the player. */
export function buildFile(paths, name) {
  const dir = worldPath(paths, paths.build);
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Expected build/ to be a regular folder');
  const file = locate(dir, name);
  if (!file) throw new Error(`Build file "${name}" is outside build/`);
  return file.actual ?? file.target;
}

/** The absolute path of a file named in world.yaml; throws when it points outside the world. */
export function worldFile(paths, relativePath, what = 'a file') {
  const file = locate(paths.dir, relativePath);
  if (!file) {
    if (!paths.id) throw new Error(`${what} "${relativePath}" is outside the project folder`);
    throw new Error(`${what} "${relativePath}" is outside worlds/${paths.id}/: paths in world.yaml are relative to the world's folder (e.g. stills/harbour.jpg)`);
  }
  return file.target;
}

/** The id of a film, derived from where it starts and what causes it. */
export const filmId = (placeId, objectId) => `${placeId}-${objectId}`;
export const loopId = placeId => `${placeId}-loop`;
/** The film that leaves a reveal and lands back on the place. */
export const backId = (placeId, objectId) => `${placeId}-${objectId}-back`;
