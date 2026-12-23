// review: your page for judging takes. Only a person approves.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { extname, relative, resolve, sep } from 'node:path';
import { parse } from '../index.js';
import { log } from '../lib/log.js';
import { endPictures, filmsOf, pictureById, placeById, readPlan } from '../lib/plan.js';
import { resolveContainedFile, resolveWorldId, shown, worldFile, worldPath } from '../lib/paths.js';
import { addNote, addStillNote, listTakes, marksDir, normalBox, recordVerdict, readVerdicts, readNotes, readStillNotes, VERDICTS } from '../lib/takes.js';
import { ffmpeg } from '../lib/media.js';
import { reviewPage } from '../lib/review-page.js';
import { readJson, sha256File } from '../lib/files.js';
import { mediaRefs } from '../lib/worldjson.js';
import { draftLapsed, isDraft, isPartnerFilm, when } from '../lib/seedance.js';
import { nextStep } from './status.js';

export const summary = 'Open your review page: approve, reject or pass each new take';
export const usage = `node world review [world] [--port 4700]

  Serves a page on http://127.0.0.1:<port>/ with only the takes waiting for your
  verdict: each film's takes side by side, playing together, the one you tap
  is the one you hear. Approve the one you want; reject with a note saying what
  to change; "Seen" for a take that is fine but not the one. Verdicts are saved
  to review/verdicts.json, pinned to each file's SHA-256.

  Played the whole draft? "Approve this build’s takes" lists and, after your
  confirmation, approves the exact takes used by build/world.json. It never
  chooses a newer retake for you. Then build without --drafts and export before
  hosting or submitting. Unchanged films are not re-encoded. Refresh the page
  to see newly rendered takes and changes to the plan; no server restart needed.

  "Mark an area" on a take (or on a film's start or end picture) pauses it, lets
  you drag a box over what you mean and type a note: "smoke from this house".
  Area notes are saved to review/notes.json (takes) and review/still-notes.json
  (pictures), each with a picture of the box drawn on its frame in review/marks/
  for the agent to open. Ctrl-C to stop.`;

const TYPES = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
const SERVABLE = ['renders', 'stills', 'keyframes', 'reveals'];

export async function run(argv) {
  const { values, world } = parse(argv, { port: { type: 'string', default: '4700' } });
  const id = resolveWorldId(world);
  const { plan, paths } = readPlan(id);
  const first = awaitingFilms(plan, paths);
  if (!first.length && !currentBuildTakes(plan, paths)?.pending) {
    log.ok('Nothing is waiting for your verdict.');
    log.next(nextStep(id));
    return 0;
  }
  const port = Number(values.port);
  const server = await startReviewServer({ plan, paths, port, title: plan.title || id, loadPlan: () => readPlan(id).plan });
  const count = first.reduce((n, film) => n + film.takes.length, 0);
  log.ok(`${count} take(s) of ${first.length} film(s) await you.`);
  log.info(`Open http://127.0.0.1:${port}/`);
  log.dim('Verdicts save as you click. Ctrl-C when you are done.');
  await new Promise(done => process.on('SIGINT', () => { server.close(); done(); }));
  log.next(nextStep(id));
  return 0;
}

/** Serve the review page for one world on 127.0.0.1. Resolves once listening. */
export async function startReviewServer({ plan, paths, port = 4700, title, loadPlan = () => plan }) {
  const token = randomBytes(16).toString('hex');
  const server = createServer((request, response) => handle(request, response, { loadPlan, paths, token, title })
    .catch(error => { response.writeHead(500, { 'content-type': 'text/plain' }); response.end(String(error.message)); }));
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done); });
  return server;
}

async function handle(request, response, context) {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (request.method === 'GET' && url.pathname === '/') {
    const plan = context.loadPlan();
    const films = awaitingFilms(plan, context.paths);
    const build = currentBuildTakes(plan, context.paths);
    const html = reviewPage({ title: plan.title || context.title, token: context.token, films, build });
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(html);
    return;
  }
  if (request.method === 'GET' && url.pathname.startsWith('/media/')) {
    let relativePath;
    try {
      relativePath = decodeURIComponent(url.pathname.slice('/media/'.length));
    } catch {
      response.writeHead(400, { 'content-type': 'text/plain' });
      response.end('Bad request');
      return;
    }
    return serveFile(request, response, context.paths, relativePath);
  }
  if (request.method === 'POST' && url.pathname === '/verdict') {
    if (request.headers['x-review-token'] !== context.token) { response.writeHead(403); response.end('This page is out of date; reload it.'); return; }
    const body = JSON.parse(await readBody(request));
    const message = applyVerdict(context.loadPlan(), context.paths, body);
    response.writeHead(message ? 400 : 200, { 'content-type': 'text/plain' });
    response.end(message ?? 'ok');
    return;
  }
  if (request.method === 'POST' && url.pathname === '/approve-build') {
    if (request.headers['x-review-token'] !== context.token) { response.writeHead(403); response.end('This page is out of date; reload it.'); return; }
    const body = JSON.parse(await readBody(request));
    const message = approveBuild(context.loadPlan(), context.paths, body);
    response.writeHead(message ? 400 : 200, { 'content-type': 'text/plain' });
    const drafts = !message && (body.takes ?? []).some(entry => isDraft(listTakes(context.paths, entry.film).find(t => t.sha === entry.sha)?.journal));
    response.end(message ?? (drafts
      ? 'Approved. The Seedance drafts among them are made at 1080p next (node world next in the terminal), and you judge those finals here. Then build again without --drafts, export and update your host.'
      : 'Approved. Build again without --drafts, then export and update your host. Unchanged films are not re-encoded.'));
    return;
  }
  if (request.method === 'POST' && url.pathname === '/mark') {
    if (request.headers['x-review-token'] !== context.token) { response.writeHead(403); response.end('This page is out of date; reload it.'); return; }
    const body = JSON.parse(await readBody(request));
    const result = await applyMark(context.loadPlan(), context.paths, body);
    if (typeof result === 'string') { response.writeHead(400, { 'content-type': 'text/plain' }); response.end(result); return; }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(result));
    return;
  }
  response.writeHead(404); response.end('Not found');
}

/** Approving a take settles only older waiting takes that still fit the film. */
export function applyVerdict(plan, paths, { sha, verdict, note }) {
  if (!VERDICTS.includes(verdict)) return `Unknown verdict "${verdict}"`;
  const film = filmsOf(plan).find(f => listTakes(paths, f.id).some(t => t.sha === sha));
  if (!film) return 'That take is not in this world';
  const takes = listTakes(paths, film.id, undefined, undefined, film);
  const take = takes.find(t => t.sha === sha);
  if (verdict === 'approved' && take.stale) return 'The pictures for this take have changed. Reload the page and review a current take.';
  recordVerdict(paths, sha, { film: film.id, take: take.take, verdict, note: String(note ?? '').slice(0, 2000), by: 'you' });
  if (verdict === 'approved') {
    for (const other of takes) {
      if (other.take < take.take && !other.stale && other.journal.status === 'completed' && other.sha && !other.verdict) {
        recordVerdict(paths, other.sha, { film: film.id, take: other.take, verdict: 'passed', note: `Take ${take.take} was approved`, by: 'you' });
      }
    }
  }
  return null;
}

/** Exact source takes used by the playable build, including older draft builds. */
export function currentBuildTakes(plan, paths) {
  const file = worldPath(paths, paths.build, 'world.json');
  if (!existsSync(file)) return null;
  const world = readJson(file);
  const refs = new Set(mediaRefs(world));
  const manifest = readJson(worldPath(paths, paths.build, '.manifest.json'), {});
  const selected = [];
  for (const film of filmsOf(plan)) {
    const ref = `films/${film.id}.mp4`;
    if (!refs.has(ref)) continue;
    const source = manifest[ref]?.source?.split('+')[0];
    const take = listTakes(paths, film.id, undefined, undefined, film).find(t => t.sha === source);
    if (!take || take.stale || take.journal.status !== 'completed' || take.verdict?.verdict === 'rejected' || !existsSync(take.files.video)) {
      return { error: `${film.id} has changed or is no longer available. Rebuild the draft before approving it.` };
    }
    selected.push({ film: film.id, take: take.take, sha: take.sha });
  }
  if (!selected.length) return null;
  // A changed plan must not silently approve just the subset it still names.
  const planned = new Set(filmsOf(plan).map(f => `films/${f.id}.mp4`));
  const generated = new Set();
  for (const place of world.places ?? []) for (const spot of place.hotspots ?? []) {
    if (spot.rewind?.src) generated.add(spot.rewind.src);
    if (spot.reveal?.back?.src && !planned.has(spot.reveal.back.src)) generated.add(spot.reveal.back.src);
  }
  const untracked = [...refs].find(ref => ref.startsWith('films/') && ref.endsWith('.mp4') && !ref.endsWith('-720.mp4') && !planned.has(ref) && !generated.has(ref));
  if (untracked) return { error: 'The build contains films no longer in the plan. Rebuild the draft before approving it.' };
  const verdicts = readVerdicts(paths);
  return { worldSha: sha256File(file), takes: selected, pending: selected.filter(t => verdicts[t.sha]?.verdict !== 'approved').length };
}

/** A person's explicit confirmation approves only the build snapshot they were shown. */
export function approveBuild(plan, paths, snapshot) {
  const current = currentBuildTakes(plan, paths);
  if (!current || current.error) return current?.error ?? 'Build a playable draft first.';
  if (snapshot?.confirmed !== true || snapshot.worldSha !== current.worldSha || JSON.stringify(snapshot.takes) !== JSON.stringify(current.takes)) {
    return 'The build has changed or was not confirmed. Reload the page and confirm its takes again.';
  }
  // Validate every source before writing any verdict; a replaced file cannot inherit approval.
  for (const entry of current.takes) {
    const take = listTakes(paths, entry.film).find(t => t.sha === entry.sha);
    if (sha256File(take.files.video) !== entry.sha) return `${entry.film} take ${entry.take} has changed. Rebuild the draft before approving it.`;
  }
  for (const entry of current.takes) {
    if (readVerdicts(paths)[entry.sha]?.verdict !== 'approved') recordVerdict(paths, entry.sha, { film: entry.film, take: entry.take, verdict: 'approved', note: 'Approved in the playable build', by: 'you' });
  }
  return null;
}

/**
 * Record an area note: a box drawn on a take at a moment, or on a place's still.
 * Body: { sha, time, box: [x, y, w, h], text } or { still: <place id>, box, text }.
 * Draws the box on that frame into review/marks/ for agents. Returns the note, or an error message.
 */
export async function applyMark(plan, paths, { sha, still, time, box, text }) {
  const area = normalBox(box);
  if (!area) return 'Drag a box over the area first';
  const words = String(text ?? '').trim().slice(0, 2000);
  if (!words) return 'Say what you see in the area';
  mkdirSync(marksDir(paths), { recursive: true });
  if (still) {
    const place = pictureById(plan, still);
    if (!place?.still) return 'That picture is not in this world';
    let stillPath;
    try { stillPath = worldFile(paths, place.still, `places.${place.id}.still`); } catch { return 'That picture is not in this world'; }
    if (!existsSync(stillPath)) return 'That picture is not in this world';
    const n = (readStillNotes(paths)[place.id] ?? []).filter(note => note.box).length + 1;
    const image = await drawMark(stillPath, null, area, worldPath(paths, marksDir(paths), `${place.id}-still-${n}.jpg`));
    return addStillNote(paths, place.id, 'you', words, { box: area, ...(image ? { image } : {}) });
  }
  const film = filmsOf(plan).find(f => listTakes(paths, f.id).some(t => t.sha === sha));
  if (!film) return 'That take is not in this world';
  const take = listTakes(paths, film.id).find(t => t.sha === sha);
  const seconds = Number.isFinite(Number(time)) ? Math.max(0, Math.round(Number(time) * 100) / 100) : null;
  const n = take.notes.filter(note => note.box).length + 1;
  const image = await drawMark(take.files.video, seconds, area, worldPath(paths, marksDir(paths), `${film.id}-take-${take.take}-${n}.jpg`));
  return addNote(paths, sha, 'you', words, { ...(seconds !== null ? { time: seconds } : {}), box: area, ...(image ? { image } : {}) });
}

/** The frame (or picture) with the box drawn on it, for an agent to open. Returns its shown path, or null. */
async function drawMark(input, seconds, [x, y, w, h], output) {
  const box = `drawbox=x=iw*${x}:y=ih*${y}:w=iw*${w}:h=ih*${h}:color=red@0.95:t=6`;
  try {
    await ffmpeg([...(seconds !== null ? ['-ss', String(seconds)] : []), '-i', input, '-frames:v', '1', '-vf', `${box},scale='min(1600,iw)':-2`, '-q:v', '3', output]);
    return shown(output);
  } catch (error) {
    log.warn(`Could not draw the area note's picture: ${error.message}`);
    return null;
  }
}

/** Films with at least one finished take and no verdict on it, as the page needs them. */
export function awaitingFilms(plan, paths) {
  const verdicts = readVerdicts(paths);
  const notes = readNotes(paths);
  const stillNotes = readStillNotes(paths);
  const media = path => `/media/${relative(paths.dir, path).split(sep).map(encodeURIComponent).join('/')}`;
  const still = id => {
    const picture = pictureById(plan, id);
    if (!picture?.still) return null;
    let path;
    try { path = worldFile(paths, picture.still, `places.${picture.id}.still`); } catch { return null; }
    return existsSync(path) ? media(path) : null;
  };
  const out = [];
  for (const film of filmsOf(plan)) {
    const takes = listTakes(paths, film.id, verdicts, notes, film);
    const approved = takes.filter(t => !t.stale && t.verdict?.verdict === 'approved' && existsSync(t.files.video)).at(-1);
    const waiting = takes.filter(t => !t.stale && t.journal.status === 'completed' && t.sha && (!t.verdict || (!approved && t.verdict.verdict === 'passed')) && existsSync(t.files.video));
    if (!waiting.length) continue;
    const from = placeById(plan, film.from), to = placeById(plan, film.to);
    const object = from?.objects?.find(o => o.id === film.object);
    const ends = endPictures(film);
    const kindText = {
      crossing: `crossing from ${from?.title || film.from} to ${to?.title || film.to}`,
      moment: `moment at ${from?.title || film.from}`,
      reveal: `into the close look at ${from?.title || film.from}`,
      back: `from the close look back to ${from?.title || film.from}`,
    }[film.kind] ?? `living photograph of ${from?.title || film.from}`;
    out.push({
      id: film.id,
      kind: film.kind,
      kindText,
      label: object?.label ?? (film.kind === 'loop' ? `${from?.title || film.from}, alive` : film.id),
      idea: film.idea ?? '',
      prompt: waiting.at(-1).journal.prompt ?? '',
      fromStill: still(ends.from),
      toStill: still(ends.to),
      fromPlace: ends.from,
      toPlace: ends.to,
      stillNotes: { [ends.from]: stillNotes[ends.from] ?? [], ...(ends.to ? { [ends.to]: stillNotes[ends.to] ?? [] } : {}) },
      ref: approved && existsSync(approved.files.video) ? { take: approved.take, url: media(approved.files.video) } : null,
      takes: waiting.map(t => ({
        take: t.take,
        sha: t.sha,
        url: media(t.files.video),
        sheet: existsSync(t.files.sheet) ? media(t.files.sheet) : null,
        back: existsSync(t.files.back) ? media(t.files.back) : null,
        screened: Boolean(t.screen),
        flags: t.screen?.flags ?? [],
        notes: t.notes,
        meta: describe(t.journal),
      })),
    });
  }
  return out;
}

function describe(journal) {
  const parts = [];
  // A Seedance take arrives at its own size (the player fits it to the world's frame); an H3 take at twice its canvas.
  if (journal.delivered) parts.push(`${journal.delivered.width}×${journal.delivered.height}`);
  else if (journal.width && journal.height) parts.push(`${journal.width * 2}×${journal.height * 2}`);
  if (/^(seedance-|happywan(?:-|$))/.test(journal.model ?? '')) parts.push(journal.model);
  // A Seedance take is a 480p draft; the one approved is made again at 1080p, its final.
  if (isDraft(journal)) {
    const lapsed = draftLapsed(journal);
    parts.push(lapsed ? `480p draft: ${lapsed}, so approving it means a new draft` : `480p draft: approve it to have it made at 1080p (until ${when(journal.draftExpiresAt)})`);
  }
  if (journal.finalizes) parts.push(`the 1080p final of draft take ${journal.finalizes}`);
  if (journal.pushIn) parts.push(`starts from a ${journal.pushIn.zoom}× crop; build adds the push-in onto it`);
  if (journal.frames) {
    const secs = isPartnerFilm(journal.model) ? (journal.frames - 1) / 24 : journal.frames / 24;
    parts.push(`${secs.toFixed(2)} s`);
  }
  if (journal.seed !== undefined && journal.seed !== null) parts.push(`seed ${journal.seed}`);
  if (journal.elapsedSeconds) parts.push(`made in ${(journal.elapsedSeconds / 60).toFixed(1)} min`);
  const spark = journal.quote?.spark ?? journal.estimatedTokenEquivalent;
  if (spark) parts.push(`${Math.round(Number(spark))} Spark${journal.billing?.mode === 'subscription' ? ' value, on your plan' : ''}`);
  return parts.join(' · ');
}

function serveFile(request, response, paths, relativePath) {
  const lexical = resolve(paths.dir, relativePath);
  const matched = SERVABLE.find(dir => lexical.startsWith(resolve(paths.dir, dir) + sep));
  let dirPath = null;
  try { if (matched) dirPath = worldPath(paths, resolve(paths.dir, matched)); } catch { /* not in this world */ }
  if (!dirPath) { response.writeHead(404); response.end(); return; }
  const checked = resolveContainedFile(dirPath, relative(dirPath, lexical));
  if (!checked.ok || !checked.stat.isFile()) { response.writeHead(404); response.end(); return; }
  const target = checked.path;
  const size = checked.stat.size;
  const type = TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  if (range) {
    let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(size - 1, end);
    if (start > end) { response.writeHead(416, { 'content-range': `bytes */${size}` }); response.end(); return; }
    response.writeHead(206, { 'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes' });
    streamTo(createReadStream(target, { start, end }), response);
    return;
  }
  response.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' });
  streamTo(createReadStream(target), response);
}

/** Pipe a file to the response; a file that vanishes or fails mid-stream ends the response, never the server. */
function streamTo(stream, response) {
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

function readBody(request) {
  return new Promise((done, fail) => {
    let body = '';
    request.on('data', chunk => { body += chunk; if (body.length > 64 * 1024) { fail(new Error('Too large')); request.destroy(); } });
    request.on('end', () => done(body));
    request.on('error', fail);
  });
}
