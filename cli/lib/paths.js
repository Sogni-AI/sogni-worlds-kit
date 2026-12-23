// Where everything lives. One world = one folder under worlds/<id>/.
import { existsSync, lstatSync, readdirSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agreed } from './trust.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const WORLDS = join(ROOT, 'worlds');
export const EXAMPLES = join(ROOT, 'examples');

/** Every path inside one world's folder. Only world.yaml is written by hand. */
export function worldPaths(id) {
  const dir = join(WORLDS, worldFolders().includes(id) ? id : fileName(id)); // a folder that is there keeps the name it has
  return {
    id,
    dir,
    plan: join(dir, 'world.yaml'),       // the plan: places, objects, films, voices, music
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

/** Every folder in worlds/, also one that has no world.yaml yet. */
export const worldFolders = (worlds = WORLDS) => (existsSync(worlds) ? readdirSync(worlds, { withFileTypes: true }) : [])
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
export const listWorlds = () => worldFolders().filter(id => existsSync(join(WORLDS, id, 'world.yaml')));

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
export const within = (place, path) => path === place || isStrictlyInside(place, path);

/** Where a path leads through every link in it, also while the disk it leads to is not connected. */
function destination(path) {
  try {
    return realpathSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let at = parse(path).root, links = 0;
  const parts = path.slice(at.length).split(sep);
  while (parts.length) {
    at = join(at, parts.shift()); // no link is left in it, so ".." is the folder it is in
    if (!lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) continue;
    if (++links > 40) throw new Error(`Too many links in ${path}`);
    const link = readlinkSync(at), { root } = parse(link);
    at = root || dirname(at);
    parts.unshift(...link.slice(root.length).split(sep));
  }
  return at;
}

/**
 * The links that lead out of a world's folder: [{ name, to }]. A folder one of them leads to is looked into only when it
 * may be entered, and as deep as the kit's own files go there (renders/<film>/<take>). build/ takes no links inside.
 */
export function outsideLinks(worldDir, mayEnter = to => agreed(worldDir, to)) {
  const root = realpathSync(worldDir), links = [], seen = new Set([root]), folders = [[root, '', root]];
  for (const [folder, at, place] of folders) {
    let entries = [];
    try { entries = readdirSync(folder, { withFileTypes: true }); } catch { /* a file, or a disk that is not connected */ }
    for (const entry of entries) {
      const name = join(at, entry.name), link = entry.isSymbolicLink();
      let to = join(folder, entry.name);
      if (link) {
        try { to = destination(to); } catch { continue; }
        if (within(root, to) || within(place, to)) continue;
        links.push({ name, to });
      }
      const from = link ? to : place, enter = link ? mayEnter(to) : entry.isDirectory();
      if (!enter || seen.has(to) || name === 'build' || (from !== root && name.split(sep).length > 2)) continue;
      seen.add(to);
      folders.push([to, name, from]);
    }
  }
  return links;
}

// Follows a name into a folder: { target } when it is not there yet, { target, actual } when it is. A link may lead out
// only to a place agreed to on this computer (trust.js), connected or not; { link, to } names one that was not. Null: any
// other path that is not in the folder.
function locate(rootDir, name) {
  if (typeof name !== 'string' || !name || name.includes('\0') || isAbsolute(name) || (sep === '\\' && name.includes(':'))) return null;
  const root = resolve(rootDir);
  const target = resolve(root, name);
  if (!isStrictlyInside(root, target)) return null;
  // What Windows reads as a path to elsewhere is refused everywhere, unless a file here is really called that.
  if ((win32.parse(name).root || win32.normalize(name).split('\\')[0] === '..') && !existsSync(target)) return null;
  try {
    if (!existsSync(root)) return { target };
    const realRoot = realpathSync(root);
    let actual = realRoot, link = '';
    for (const part of relative(root, target).split(sep)) {
      actual = join(actual, part);
      link = join(link, part);
      const entry = lstatSync(actual, { throwIfNoEntry: false });
      if (!entry) return { target };
      if (!entry.isSymbolicLink()) continue;
      actual = destination(actual);
      const found = existsSync(actual);
      if (found && isStrictlyInside(realRoot, actual)) continue;
      if (within(realRoot, actual)) return null;
      if (!agreed(root, actual)) return { link, to: actual };
      if (!found) return { target };
    }
    return { target, actual };
  } catch {
    return null;
  }
}

/** Text with names from a world in it: control characters can't change what the terminal shows. */
export const printable = text => text.replace(/[\p{Cc}\p{Cf}]/gu, character => `\\u{${character.codePointAt(0).toString(16)}}`);

/** The command for what a world may use elsewhere, to paste: with its id, or the whole path of a folder that is not in worlds/. */
export function trustCommand(dir) {
  const world = dirname(resolve(dir)) === WORLDS ? basename(dir) : resolve(dir);
  if (/^[\w.-]+$/.test(world)) return `node world trust ${world}`;
  return `node world trust "${sep === '/' ? world.replace(/["$`\\]/g, '\\$&') : world}"`;
}

/** What to say about a link nobody agreed to on this computer, and the command that settles it; null for any other path. */
export function leadsOut({ dir }, name) {
  const { link, to } = locate(dir, name) ?? {};
  if (!link || !outsideLinks(dir).some(found => found.to === to)) return null; // `trust` would not list it
  return printable(`"${link}" in ${shown(dir)}/ is a link to ${to}, outside the world. If you set that up yourself, run once: ${trustCommand(dir)}`);
}

export function isInsideWorld(worldDir, relativePath) {
  return Boolean(locate(worldDir, relativePath)?.target);
}

/** Resolve an existing entry, distinguishing missing files from invalid paths. */
export function resolveContainedFile(rootDir, relativePath) {
  const file = locate(rootDir, relativePath);
  if (!file?.target) return { ok: false, reason: 'outside' };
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

/** A file or folder the kit keeps in a world (photos/, renders/<film>/, build/ ...). */
export function worldPath(paths, dir, ...names) {
  const name = join(relative(paths.dir, dir), ...names.map(fileName));
  const file = locate(paths.dir, name);
  if (!file?.target) throw new Error(leadsOut(paths, name) ?? `"${name}" leads outside its folder: put the file itself there instead of a link`);
  return file.target;
}

/** Only the build folder and its own files go to the player. */
export function buildFile(paths, name) {
  const dir = worldPath(paths, paths.build);
  const file = locate(dir, name);
  if (!file?.target) throw new Error(`Build file "${name}" is outside build/`);
  return file.actual ?? file.target;
}

/** The absolute path of a file named in world.yaml; throws when it points outside the world. */
export function worldFile(paths, relativePath, what = 'a file') {
  const file = locate(paths.dir, relativePath);
  if (!file?.target) {
    if (!paths.id) throw new Error(`${what} "${relativePath}" is outside the project folder`);
    throw new Error(leadsOut(paths, relativePath) ?? `${what} "${relativePath}" is outside worlds/${paths.id}/: paths in world.yaml are relative to the world's folder (e.g. stills/harbour.jpg)`);
  }
  return file.target;
}

/** The id of a film, derived from where it starts and what causes it. */
export const filmId = (placeId, objectId) => `${placeId}-${objectId}`;
export const loopId = placeId => `${placeId}-loop`;
/** The film that leaves a reveal and lands back on the place. */
export const backId = (placeId, objectId) => `${placeId}-${objectId}-back`;
