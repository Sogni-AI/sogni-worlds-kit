// Judging takes and fixing directions. The agent may reject a take that is
// clearly broken (the reject-on-sight list) and must say why; it never
// approves one. A rejected film gets a rewritten direction that removes the
// cause, never just another seed.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { worldFile } from '../lib/paths.js';
import { takeImage } from '../lib/takes.js';
import { LOOP_FRAMES, ON_ONE_STILL, writtenCamera } from '../lib/h3.js';
import { HAPPYWAN_FRAMES, isHappywan, isPartnerFilm, isSeedance, SEEDANCE_FRAMES } from '../lib/seedance.js';
import sharp from 'sharp';
import { frameImage } from '../lib/screen.js';
import { clickCauses, lintDirection } from '../lib/lint.js';
import { imagePart } from '../lib/llm.js';
import { FRAME_GRID, writerSystem } from './prompts.js';

const REJECT_ON_SIGHT = [
  'a dissolve or crossfade between two pictures (both show through each other for a few frames), or a fade through black: look hardest at the strips of consecutive frames where the picture changes fastest',
  'in a loop or a moment, a camera that pushes in, pulls back, pans or drifts and then returns to the starting framing, when its direction gives it no camera move of its own',
  'a morph (a wall that becomes a sky, a person who becomes another person)',
  'a hard cut or a sudden jump in the middle',
  'writing that is not real words, or not the words the direction quotes: on signs, mirrors, notes, labels, patches or number plates',
  'an object that vanishes, appears from nowhere, or is thrown back into place so the film can end where it started',
  'a real person\'s face drifting into someone else\'s',
  'smeared struts from a bridge or tower route',
  'a frozen tail (the last seconds don\'t move) or a flash at a loop\'s seam',
  'a moment in which nothing happens: a light, a glow or a screen comes on and goes off again, or the picture barely changes',
  'a room that rearranges itself on the way (a wall, a door or furniture appears, vanishes or swaps)',
  'the film plainly ignores its direction (the camera goes somewhere else)',
  'the film ignores what the visitor clicked: the clicked thing plays no part, or the film does something other than its label promises',
];

const JUDGE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['verdict', 'clickedThingLeads', 'defects', 'summary'],
  properties: {
    verdict: { type: 'string', enum: ['keep', 'reject'] },
    clickedThingLeads: { type: 'boolean' },
    defects: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['what', 'when', 'cause'], properties: { what: { type: 'string' }, when: { type: 'string' }, cause: { type: 'string' } } } },
    summary: { type: 'string', minLength: 10 },
  },
};

/**
 * Up to eight pictures of the take: the screen's strips of where the picture
 * changes fastest (frame by frame, where a dissolve hides), flagged frames,
 * the opening at fixed times, then the rest spread out.
 */
async function takeFrames(take, cacheDir) {
  const total = take.screen?.probe?.frames ?? take.journal.frames;
  const strips = (take.screen?.changes ?? []).map(path => takeImage(take, path)).filter(path => path && existsSync(path)).slice(0, 2);
  const flagged = (take.screen?.flags ?? []).filter(f => Number.isInteger(f.frame)).map(f => f.frame);
  // The opening at fixed times (whether the clicked thing leads shows in the first seconds), then the rest spread out.
  const early = [12, 36].map(f => Math.min(total - 1, f));
  const spread = [0, 0.35, 0.7, 1].map(t => Math.min(total - 1, Math.round(t * (total - 1))));
  // The start and the landing always; then the opening, the flagged frames and the middle, in that order, as room allows.
  const ends = [0, total - 1];
  const wanted = [...new Set([...ends, ...early, ...flagged.slice(0, 2), ...spread])].slice(0, 8 - strips.length).sort((a, b) => a - b);
  mkdirSync(cacheDir, { recursive: true });
  const parts = [];
  for (const strip of strips) {
    parts.push({ type: 'text', text: 'Sixteen consecutive frames where the picture changes fastest or the screen flagged something, left to right, top to bottom (each is labelled with its time):' }, await imagePart(strip));
  }
  for (const frame of wanted) {
    const path = worldFile({ dir: cacheDir }, `${take.film}-t${take.take}-f${frame}.jpg`);
    writeFileSync(path, await sharp(await frameImage(take.files.video, frame)).resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 85 }).toBuffer());
    parts.push({ type: 'text', text: `Frame ${frame} of ${total} (${(frame / 24).toFixed(1)} s):` }, await imagePart(path));
  }
  return parts;
}

/** Look at one finished take. Returns { verdict: keep|reject, defects, summary }. */
export async function judgeTake(llm, { take, film, object = null, fromSeen, toSeen, cacheDir, mature = false }) {
  const flags = (take.screen?.flags ?? []).map(f => `${f.severity}: ${f.message}${Number.isInteger(f.frame) ? ` (frame ${f.frame})` : ''}`);
  const text = [
    `A ${film.kind} film, take ${take.take} of "${film.id}". It should start on the picture described as: ${fromSeen}`,
    object ? `The visitor clicked: ${object.target || object.label}, labelled "${object.label}"${object.hint ? ` (${object.hint})` : ''}. That thing must lead the film and the film must do what the label promises; "clickedThingLeads" says whether it does, judged from the frames.` : 'It is the place\'s living picture (nothing was clicked).',
    !ON_ONE_STILL.has(film.kind) ? `and end on the picture described as: ${toSeen}`
      : writtenCamera(film) ? `and end back on the same picture. Its camera does what this says, and comes back to the same framing: ${writtenCamera(film)}`
        : 'and end back on the same picture, its camera locked (the frame does not move at all).',
    film.kind === 'reveal' ? 'It lands on a close look the world holds on; then, unless it has its own film back, it is played backwards to put the object down. Reject it if anything in it would look plainly wrong running backwards (rain or smoke rising, someone walking or speaking backwards, a pour going up).' : null,
    `Its direction: ${film.action}`,
    `Its sound: ${film.sound}`,
    flags.length ? `The automatic screen flagged: ${flags.join(' | ')}` : 'The automatic screen flagged nothing.',
    '',
    'Look at the frames below, in order. Reject the take only for one of these defects, which nobody should have to watch:',
    ...REJECT_ON_SIGHT.map(d => `- ${d}`),
    'Anything else (a slightly different motion, a small detail) is for the person to judge: keep it. Two frames that differ a lot are normal in a crossing that travels.',
    'Reply with JSON {"verdict": "keep" | "reject", "clickedThingLeads": true | false (true for a living picture), "defects": [{"what", "when" (frame numbers or seconds), "cause" (which words of the direction most likely caused it)}], "summary": "one or two sentences for the person: what happens in this take and anything worth checking"}. A film whose clicked thing plays no part is rejected.',
  ].filter(Boolean).join('\n');
  return llm.json({
    system: `You screen short generated films for a person who will make the final call. You are careful and literal: you report what the frames show.${mature ? ' The world is an 18+ horror world; gore and frightening imagery are intended, not defects.' : ''}`,
    user: [{ type: 'text', text }, ...await takeFrames(take, cacheDir)],
    schema: JUDGE_SCHEMA,
    purpose: `judge-${film.id}-t${take.take}`,
    maxTokens: 3000,
    temperature: 0.1,
  });
}

/** The answer to a retake. Its frames are the film's model's own: H3's grid, or Seedance's whole seconds. */
const retakeSchema = film => ({
  type: 'object', additionalProperties: false, required: ['diagnosis', 'film'],
  properties: {
    diagnosis: { type: 'string', minLength: 10 },
    film: {
      type: 'object', additionalProperties: false, required: ['frames', 'idea', 'action', 'sound'],
      properties: { frames: { type: 'integer', enum: isHappywan(film.model) ? HAPPYWAN_FRAMES : isSeedance(film.model) ? SEEDANCE_FRAMES : FRAME_GRID }, idea: { type: 'string' }, action: { type: 'string', minLength: 150 }, sound: { type: 'string', minLength: 20 } },
    },
  },
});

/** A loop keeps its length through a retake: 192 frames on H3, its own whole seconds on Seedance or HappyWan. */
export const loopFrames = film => (isPartnerFilm(film.model) ? film.frames : LOOP_FRAMES);

/** Rewrite a rejected film's direction so the observed defect has no cause left in the words. */
export async function rewriteFilm(llm, { film, label, hint, target = '', objectId = '', reasons, marks = [], fromStill, toStill, fromSeen, toSeen, mature }) {
  const kind = film.kind;
  // The person's area notes: the frame they paused on, with the red box they drew. The writer keeps
  // a request's last eight pictures, so after the two stills there is room for six of them.
  const drawn = marks.filter(m => m.image).slice(-6);
  const text = [
    `This ${kind} film was rejected. Rewrite its direction so the defect cannot happen again. Another seed on the same words repeats the same failure: change the words that caused it (the route, the camera move, what passes through the frame, the length), and keep everything that was right.`,
    `Why it was rejected: ${reasons.join(' | ')}`,
    drawn.length ? `The person drew a red box on ${drawn.length === 1 ? 'a frame' : `${drawn.length} frames`} of the rejected take to show exactly where (each picture below comes with their words). Fix what is inside the box and keep what was right outside it.` : null,
    label ? `What the visitor clicked: "${label}" (${hint ?? ''}). That object must still cause the film and lead it: keep the route through it, and change how it happens, never what it is.` : 'It is the place\'s loop.',
    `Start picture (seen): ${fromSeen}`,
    ON_ONE_STILL.has(kind) ? `It ends back on the start picture, and its camera ${writtenCamera(film) ? `does what its camera sentence says (it is kept as written): ${writtenCamera(film)}` : 'stays where it is.'}` : `End picture (seen): ${toSeen}`,
    isPartnerFilm(film.model) ? `It is rendered by ${film.model} (${isHappywan(film.model) ? 'HappyWan, 2–45 s' : 'the Seedance 2.5 / 2.6 section of the craft rules, 4–30 s'}): its frames are whole seconds, seconds × 24 + 1.` : null,
    `The rejected direction: ${JSON.stringify({ frames: film.frames, idea: film.idea, action: film.action, sound: film.sound })}`,
    `Reply with JSON {"diagnosis": "which words caused the defect and what you changed", "film": {"frames", "idea", "action", "sound"}}.${kind === 'loop' ? ` This loop is always ${loopFrames(film)} frames.` : ''}`,
  ].filter(Boolean).join('\n');
  const drift = answer => (label ? clickCauses({ label, target, id: objectId }, answer.film) : null);
  // The rewrite is linted as the film it replaces: the same model, camera and landing, which it does not change.
  const check = answer => lintDirection({ model: film.model, camera: film.camera, landing: film.landing, ...answer.film, kind }, `${label ?? ''} ${hint ?? ''} ${answer.film.idea}`)
    .map(f => `${f.level === 'error' ? '' : '(warning) '}film ${f.field}: ${f.message}`)
    // A retake changes how the clicked thing does it, never what was clicked: drifting off it is an error here.
    .concat(drift(answer) ? [`film action: ${drift(answer)}. Keep the route through ${target || label}`] : [])
    .concat(kind === 'loop' && answer.film.frames !== loopFrames(film) ? [`this loop is ${loopFrames(film)} frames`] : [])
    // The same words render the same failure: a rewrite has to change the action or the sound.
    .concat(answer.film.action.trim() === String(film.action).trim() && answer.film.sound.trim() === String(film.sound).trim() ? ['film: the direction is unchanged; change the words that caused the rejection'] : []);
  return llm.json({
    system: writerSystem({ mature }),
    user: [
      { type: 'text', text },
      { type: 'text', text: 'The start picture:' }, await imagePart(fromStill),
      ...(ON_ONE_STILL.has(kind) ? [] : [{ type: 'text', text: 'The end picture:' }, await imagePart(toStill)]),
      ...(await Promise.all(drawn.map(async m => [{ type: 'text', text: `Take ${m.take}${m.time != null ? ` at ${Number(m.time).toFixed(1)} s` : ''}, the red box: "${m.text}"` }, await imagePart(m.image)]))).flat(),
    ],
    schema: retakeSchema(film),
    check,
    rounds: 4,
    purpose: `retake-${film.id}`,
    maxTokens: 8000,
  });
}
