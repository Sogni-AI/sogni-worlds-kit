// What a person agreed to on this computer, for each world: the places outside its folder that its links may lead to, and
// the brief whose answers and pictures count. A world can come from someone else, so this is kept outside every world.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { sha256, writeJson } from './files.js';
import { outsideLinks, printable, ROOT, shown, trustCommand, within, worldFolders } from './paths.js';
import { readState } from './update-check.js';

const recordFile = () => join(homedir(), '.config', 'sogni', 'worlds-trust.json');
/** Records that could not be written, by file: they count until this process ends. */
const unsaved = new Map();

/** { "<world folder>": { outside: [places], answers: hash, files: hash } } */
export function trustRecord() {
  const file = recordFile();
  if (unsaved.has(file)) return unsaved.get(file);
  if (!existsSync(file)) return firstRecord();
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {}; // damaged: nothing is agreed until `node world trust` writes it anew
  }
}

/** No record yet: the worlds that are here now keep working as they are, in every copy of the kit used on this computer. */
function firstRecord() {
  const record = {}, lines = [];
  for (const root of new Set([ROOT, ...Object.keys(readState())])) { // the update check knows the copies
    let ids = [];
    try { ids = worldFolders(join(root, 'worlds')); } catch { /* a copy that can't be read from here */ }
    for (const dir of ids.map(id => join(root, 'worlds', id))) {
      const links = outsideLinks(dir, () => true);
      let given = {};
      try { given = partsOf(parse(readFileSync(join(dir, 'brief.yaml'), 'utf8'))); } catch { /* no brief, or not one the agent can read */ }
      record[realpathSync(dir)] = { outside: links.map(link => link.to), ...given };
      if (!links.length) continue;
      const some = links.slice(0, 5).map(link => `${link.name} → ${link.to}`).join(', ');
      lines.push(`[sogni-worlds] Links that lead out of ${shown(dir)}/ keep working: ${some}${links.length > 5 ? ` and ${links.length - 5} more` : ''}. To undo: ${trustCommand(dir)} --forget`);
    }
  }
  if (save(record)) for (const line of lines) console.error(printable(line));
  return record;
}

function save(record) {
  const file = recordFile();
  try {
    writeJson(file, record);
    unsaved.delete(file);
    return true;
  } catch (error) {
    if (!unsaved.has(file)) console.error(`[sogni-worlds] Could not write ${file} (${error.code}), so what you agree to counts for this command only. The worlds that are already here work as before.`);
    unsaved.set(file, record);
    return false;
  }
}

const entryOf = dir => trustRecord()[realpathSync(dir)] ?? {};

/** May a link in this world's folder lead to this path? */
export const agreed = (dir, path) => (entryOf(dir).outside ?? []).some(place => within(place, path));

/** Keep what the person agreed to: more places, or the brief they gave. False when it counts in this run only. */
export function agree(dir, { outside = [], ...given }) {
  const before = entryOf(dir);
  return save({ ...trustRecord(), [realpathSync(dir)]: { ...before, ...given, outside: [...new Set([...before.outside ?? [], ...outside])] } });
}

export function forget(dir) {
  const { [realpathSync(dir)]: _, ...others } = trustRecord();
  return save(others);
}

const hash = value => (value === undefined ? undefined : sha256(JSON.stringify(value)));

/** What a brief lets a run do on its own: its standing answers, and the pictures it has the run read. */
export function partsOf(brief) {
  const pictures = brief?.photos?.length ? brief.photos : brief?.paint?.references;
  return { answers: hash(brief?.approvals), files: hash(pictures?.map(picture => picture.file)) };
}

/** Were these answers, or the pictures this brief names, given on this computer? A brief without any needs nothing. */
export const givenHere = (dir, brief, part) => [undefined, entryOf(dir)[part]].includes(partsOf(brief)[part]);
