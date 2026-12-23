// trust: agree once, on this computer, to the folders and files a world keeps outside its own folder.
import { isAbsolute } from 'node:path';
import { parse } from '../index.js';
import { ask, log } from '../lib/log.js';
import { outsideLinks, printable, resolveWorldId, shown, trustCommand, worldFolders, worldPaths } from '../lib/paths.js';
import { agree, agreed, forget } from '../lib/trust.js';

export const summary = 'Let a world use folders and files kept elsewhere, such as renders/ on another disk';
export const usage = `node world trust [world] [--yes] [--forget]

  A world can come from someone else, so a link in it that leads out of its folder
  counts only once you agreed to it on this computer. This lists those links and
  where they lead, and asks you once. [world] can also be the full path of a folder
  you use with \`node world spend --project\`.

  --yes      agree without the question; needed outside a terminal. Agents: ask the
             person first, and name every destination listed here
  --forget   take back everything agreed for this world, its saved answers included`;

export async function run(argv) {
  const { values, world } = parse(argv, { yes: { type: 'boolean' }, forget: { type: 'boolean' } });
  const elsewhere = world && isAbsolute(world);
  const id = elsewhere || worldFolders().includes(world) ? world : resolveWorldId(world); // a folder without a world.yaml counts too
  const dir = elsewhere ? world : worldPaths(id).dir;
  if (values.forget) {
    if (!forget(dir)) return 1;
    log.ok(`Nothing is agreed for ${shown(dir)}/ any more`);
    return 0;
  }
  const links = outsideLinks(dir), isNew = link => !agreed(dir, link.to);
  if (!links.length) {
    log.ok(`No link in ${shown(dir)}/ leads out of it`);
    return 0;
  }
  log.title(`Links that lead out of ${shown(dir)}/`);
  for (const link of links) log.info(printable(`${link.name} → ${link.to}`) + (isNew(link) ? '' : '  (agreed)'));
  if (!links.some(isNew)) return 0;
  if (!values.yes && !process.stdin.isTTY) {
    log.next(`ask the person whether they set these up, naming each destination. On their yes: ${trustCommand(dir)} --yes`);
    return 1;
  }
  if (!values.yes && !await ask('Did you set these up yourself, and may the kit read and write there?')) {
    log.info('Nothing was changed');
    return 1;
  }
  if (!agree(dir, { outside: links.map(link => link.to) })) return 1;
  log.ok(`Agreed. To undo: ${trustCommand(dir)} --forget`);
  return outsideLinks(dir).some(isNew) ? run([id]) : 0; // a link inside a folder that was just agreed to is asked about in turn
}
