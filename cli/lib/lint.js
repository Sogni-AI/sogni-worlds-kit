// What `node world lint` checks. Two kinds of findings:
//   error  the render would be wrong or wasted; `render` refuses until it is fixed
//   warn   worth a look; often a real problem, sometimes deliberate
//
// The direction rules follow MiniMax's own H3 Base prompt guide and the
// defects that got real takes rejected (docs/directing-films.md explains each).
// Only structure is an error: the frame grid, the markup the models read
// (one shot, dialogue), a field that is missing, cut off or the wrong type.
// A rule that reads the meaning of English words is a warning: it names the
// words and the reason, and the writer decides.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CANVASES, isValidFrames, ON_ONE_STILL, PROMPT_LIMIT, VALID_FRAMES, writtenCamera } from './h3.js';
import { filmPrompt, FILM_MODELS, HAPPYWAN_FRAMES, isHappywan, isHappywanFrames, isHappywanUncensored, isPartnerFilm, isSeedance, isSeedanceFrames, SEEDANCE_FRAMES, shapeFor } from './seedance.js';
import { pushInIssues } from './pushin.js';
import { filmsOf, matureWorld, placeById } from './plan.js';
import { isInsideWorld, voiceFile } from './paths.js';
import { correlation, layoutOf, SAME_VIEW } from './screen.js';
import { detailsIssues } from './worldjson.js';

const ID = /^[a-z0-9][a-z0-9-]*$/;
const NEGATION = /\b(no|not|never|without|nothing|none|nobody|neither|nor|don't|doesn't|didn't|isn't|aren't|won't|cannot|can't)\b/i;
const MUSIC = /\b(music|songs?|melod(?:y|ies|ic)|doo[- ]wop|soundtrack|instrumental|orchestral|singing|sings|musical|club bass|dance beats?|rock[- ]and[- ]roll|jazz|techno)\b/i;
/** A film about music may show and sound it: the label, hint or idea names singing, a song, dancing or an instrument. */
const MUSIC_CONCEPT = /\b(dance|dances|dancing|sing|sings|singing|singers?|song|songs|music|musical|musicians?|band|choir|concert|guitar|guitarist|piano|drums?|drummer|violin|fiddle|ukulele|trumpet|saxophone|waiata|busker)\b/i;
const TRANSITION_WORDS = /\b(cross[- ]?dissolv\w*|cross[- ]?fad\w*|dissolv(?:e|es|ing)|fad(?:e|es|ing) (?:in|out|to|from|into)|morph(?:s|ing)? (?:into|through))\b/i;
const MATERIALIZES = /\b(?:mirror|frame|door|doorway|portal)\b[^.!?\n]{0,40}\b(?:materializ\w*|appears? out of nowhere|pops? into existence)\b/i;
const DARK_SCREEN = /\b(?:black|dark(?:ness)?)\b[^.!?\n]{0,65}\b(?:fills?|covers?|conceals?|hides?)\b[^.!?\n]{0,30}\b(?:lens|screen|frame|view)\b|\b(?:lens|screen|frame|view)\b[^.!?\n]{0,40}\b(?:goes|turns|becomes) (?:black|dark)\b/i;

/**
 * Sentences in which the camera itself runs onto, along, over or through a
 * bridge, tower or any lattice of struts. H3 flew one such route through the
 * structure and the struts smeared across the lens (one crossing, twice). A
 * car or a person crossing a bridge is not the camera's route, and passing
 * beside a tower goes around it, so neither is flagged.
 */
const LATTICE = String.raw`(?:bridges?|towers?|struts?|girders?|gantry|gantries|scaffold(?:ing)?|pylons?|trusses|truss|mesh sides)`;
const CAMERA_MOVES = String.raw`(?:glides?|flies|fly|travels?|pass(?:es)?|moves?|swoops?|drifts?|cross(?:es)?|races?|rushes|dives?|sweeps?|descends?|rises?|climbs?|cranes?|pushes|push|tracks?|follows?)`;
const THROUGH = new RegExp(String.raw`\b(?:camera|drone)\b[^.!?]*?\b${CAMERA_MOVES}\b(?:\s+[\w’'-]+){0,3}?\s+(?:onto|along|over|across|through|between|under)\b[^.,;:]*\b${LATTICE}`, 'i');
const CLEAR = /\bfar (?:below|beneath|off|away|to (?:the|one) (?:left|right|side))\b|\bin the distance\b/i;
export const throughLattice = action => String(action).split(/(?<=[.!?])\s+/).filter(sentence => THROUGH.test(sentence) && !CLEAR.test(sentence));

const spoken = text => text.replace(/<d>[\s\S]*?<\/d>/g, '');
const unquoted = text => text.replace(/"[^"]*"|“[^”]*”/g, '');

/** A person's head or face turning away (and so, in a loop, back again). */
const FACE_TURN = /\b(?:turns?|turning|looks?|looking|glances?|glancing)\s+(?:\w+\s+){0,3}?(?:away|around|over (?:her|his|their) shoulder)\b|\bturns? (?:her|his|their) (?:head|face)\b|\bfaces? away\b/i;

/** Birdsong is ambience, not music: "a tūī sings", "skylarks singing". */
const BIRDSONG = /(?<!\p{L})(?:birds?|songbirds?|tūī|tui|skylarks?|larks?|bellbirds?|blackbirds?|thrush(?:es)?|robins?|magpies?|finch(?:es)?|wrens?|warblers?|nightingales?|cicadas?|frogs?|whales?)(?:[\s,]+[\p{L}’'-]+){0,4}?[\s,]+(?:sings?|singing)(?!\p{L})/giu;

/**
 * The direction rules, each with an id a film can `allow` (with a reason)
 * when a take made with it was approved anyway. An allowed error is printed
 * as a warning, so the exception stays visible.
 */
export const RULES = {
  frames: 'frames on the H3 grid (whole seconds on Seedance)',
  length: 'enough description',
  opening: 'opens on Picture 1 (a warning)',
  'one-shot': 'one continuous shot',
  negation: 'positive facts (a warning)',
  capitals: 'lettering named in quotes, not in capitals (a warning)',
  timestamps: 'an H3 film orders events with words (a warning)',
  sound: 'a soundscape',
  dialogue: 'dialogue markup',
  sentences: 'capitalised sentences (a warning)',
  music: 'music only when the film is about it (a warning)',
  transition: 'no fade, dissolve or morph from one place to another (a warning outside crossings)',
  materialize: 'no materializing props (a warning)',
  lattice: 'camera routes through bridges or towers (a warning)',
  'dark-screen': 'no dark-screen crossings',
  camera: 'a loop or moment keeps the locked camera, or writes its own',
  landing: 'how a film arrives: the kit\'s sentence, its own, or none',
  static: 'retired: the kit now writes the camera of loops and moments (see camera)',
  'face-turn': 'faces stay put in loops and moments',
  cause: 'the clicked object starts the film',
  unfinished: 'the text ends a sentence',
  keyframes: 'valid keyframes',
  'prompt-length': 'prompt within 7000 characters',
  model: 'a film model the kit renders',
};

/** Words too common to tell one clicked thing from another. */
const GENERIC = new Set(('the a an and or of to in on at by for from with into onto over under through past across along ' +
  'your his her their its this that these those there here it them him she he they we you me my our ' +
  'look see watch meet check peek take follow go goes walk step climb enter ride touch lift open pick wake find ' +
  'listen hear feel turn pull push lean read answer sit stand let get give make move come back way little small big ' +
  'out off up down inside outside around away again more something someone what when where who ' +
  'left right side behind front top bottom middle low high near far against beside').split(' '));
const stem = word => {
  const plain = word.toLowerCase().replace(/[^a-z]/g, '');
  return (plain.length > 5 ? plain.replace(/ing$/, '') : plain).replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
};
// A clicked word counts when the direction says it, or a word built on it ("falls" in "waterfall").
const says = (text, word) => text.some(w => w === word || (word.length >= 4 && w.length > word.length && w.includes(word)));

const PERSON = /\b(her|him|she|he|them|they|person|woman|man|girl|boy|guide|leader|warrior|singer|dancer|performer)\b/i;
const PERSON_WORDS = ['her', 'him', 'she', 'he', 'his', 'woman', 'man', 'girl', 'boy', 'person', 'figure', 'they', 'them'];

/** The words that name what was clicked: its target (when written), its label and its id; a person counts as any word for a person. */
export function clickedWords({ label = '', target = '', id = '' } = {}) {
  const source = `${target} ${label} ${String(id).replace(/-/g, ' ')}`;
  const words = source.split(/[^A-Za-z]+/).map(stem).filter(w => w.length >= 3 && !GENERIC.has(w));
  if (PERSON.test(source)) words.push(...PERSON_WORDS.map(stem));
  return [...new Set(words)];
}

/** The direction after its opening description: what actually happens. */
export function motionOf(action) {
  const sentences = String(action ?? '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/);
  const opening = sentences.findIndex(sentence => /established by Picture 1/.test(sentence));
  return sentences.slice(opening + 1);
}

/**
 * Does the film start with what was clicked? The visitor clicked a thing with
 * a label that promises something: the film's first motion has to be that
 * thing doing it. A film that starts somewhere else feels broken however good
 * it looks. Words only: a warning to read, not a proof.
 */
export function clickCauses(object, film, { sentences = 2 } = {}) {
  const words = clickedWords(object);
  if (!words.length) return null;
  // An object that is most of the picture (the cliff, the sky) is what any camera move acts on.
  const box = object.select?.box;
  if (Array.isArray(box) && box.length === 4 && Math.abs((box[2] - box[0]) * (box[3] - box[1])) >= 0.4) return null;
  const motion = motionOf(film.action);
  const early = motion.slice(0, sentences).join(' ').split(/[^A-Za-z]+/).map(stem);
  if (words.some(w => says(early, w))) return null;
  const anywhere = motion.join(' ').split(/[^A-Za-z]+/).map(stem);
  const late = words.some(w => says(anywhere, w));
  const named = words.filter(w => !PERSON_WORDS.map(stem).includes(w)).slice(0, 5).join(', ') || 'the person';
  // The opening description is one sentence; a longer one pushes the motion later than it is.
  const tip = ' (if the opening description runs over several sentences, make it one, so the motion starts right after it)';
  return late
    ? `the clicked thing (${named}) only comes in late; "${object.label}" should start the film${tip}`
    : `the film never brings in the clicked thing (${named}); "${object.label}" should start it${tip}`;
}

/**
 * Findings for one film's direction: `action` is the [Shot 1] body (what the
 * camera and the picture do, in one continuous shot), `sound` is the
 * soundscape. `concept` is the label, hint and idea, used to allow music in a
 * film that is about music. `film.allow` lists rule ids to downgrade.
 */
export function lintDirection(film, concept = '') {
  const issues = [];
  const allowed = new Set(Array.isArray(film.allow) ? film.allow : Object.keys(film.allow ?? {}));
  // Every finding names the field it is about, and quotes the words that set it off.
  const error = (rule, field, message) => issues.push(allowed.has(rule) ? { level: 'warn', rule, field, message: `allowed: ${message}` } : { level: 'error', rule, field, message });
  const warn = (rule, field, message) => issues.push({ level: 'warn', rule, field, message: allowed.has(rule) ? `allowed: ${message}` : message });
  const action = String(film.action ?? '').replace(/\s+/g, ' ').trim();
  const sound = String(film.sound ?? '').replace(/\s+/g, ' ').trim();
  const fields = { action, sound };
  const quote = match => `"${String(match).slice(0, 60)}"`;

  const seedance = isSeedance(film.model);
  const happywan = isHappywan(film.model);
  const partner = seedance || happywan;
  const crossing = !film.kind || film.kind === 'crossing';
  const camera = writtenCamera(film);
  const landing = typeof film.landing === 'string' ? film.landing.replace(/\s+/g, ' ').trim() : '';
  // The film's own camera and landing sentences go into the prompt too: the same words rules read them.
  if (camera) fields.camera = camera;
  if (landing) fields.landing = landing;
  if (film.model !== undefined && film.model !== null && !FILM_MODELS.includes(film.model)) error('model', 'model', `model is one of ${FILM_MODELS.join(', ')}; leave it out for MiniMax H3 (got ${JSON.stringify(film.model)})`);
  if (seedance && !isSeedanceFrames(film.frames)) error('frames', 'frames', `a Seedance film lasts whole seconds: frames is seconds × 24 + 1, from ${SEEDANCE_FRAMES[0]} (4 s) to ${SEEDANCE_FRAMES.at(-1)} (30 s), such as 121 (5 s) or 145 (6 s) (got ${film.frames})`);
  else if (happywan && !isHappywanFrames(film.frames)) error('frames', 'frames', `a HappyWan film lasts whole seconds: frames is seconds × 24 + 1, from ${HAPPYWAN_FRAMES[0]} (2 s) to ${HAPPYWAN_FRAMES.at(-1)} (45 s), such as 121 (5 s) or 1081 (45 s) (got ${film.frames})`);
  else if (!partner && !isValidFrames(film.frames)) error('frames', 'frames', `frames must be one of ${VALID_FRAMES.join(', ')} (got ${film.frames})`);
  if (action.length < 120) error('length', 'action', 'describe the motion in more detail (under 120 characters)');
  // A direction cut off mid-sentence (a writer's inner quote closed the string early) renders as half a film.
  for (const [field, text] of Object.entries(fields)) {
    if (!text || /[.!?…][”"’')\]]*$/.test(text)) continue;
    // An open quote, a comma or a word that cannot end a sentence means the text was cut off: half a film.
    const cut = /(["“(,:;]|\b(the|a|an|of|to|in|on|at|by|with|and|or|but|from|into|reading|says|said|as|that|its|his|her|their))$/i.test(text);
    (cut ? error : warn)('unfinished', field, `${quote(text.slice(-60))} — ${cut ? 'the text stops mid-sentence; finish it' : 'end the last sentence with a full stop'}`);
  }
  if (!/established by Picture 1/.test(action)) warn('opening', 'action', 'open on the first frame: "…, a wide shot begins in (or: holds) the position and framing established by Picture 1: …"');
  const shot = /\[Shot [2-9]\]/.exec(action);
  if (shot) error('one-shot', 'action', `${quote(shot[0])} — keep one continuous shot`);
  for (const [field, text] of Object.entries(fields)) {
    const plain = unquoted(spoken(text));
    const negation = NEGATION.exec(plain);
    if (negation) warn('negation', field, `${quote(negation[0])} — state only what is there; a negation names the thing you do not want, and the model may draw it`);
    const capitals = /\b[A-Z]{3,}\b/.exec(plain.replace(/\[English\]/g, ''));
    // Lettering in single quotes is the usual slip of a writer avoiding quotation marks inside JSON: say so.
    const single = capitals && new RegExp(`'[^'\\n]*\\b${capitals[0]}\\b[^'\\n]*'`).exec(plain);
    if (single) warn('capitals', field, `${quote(single[0])} — lettering goes in double quotation marks, never single ones: … that reads "${single[0].slice(1, -1)}"`);
    else if (capitals) warn('capitals', field, `${quote(capitals[0])} — writing the picture shows is named as what it reads, in double quotes (a sign that reads "EXIT"); an acronym or a name in capitals is fine`);
    const lowerStart = /[.!?]\s+[a-z][\w’'-]*/.exec(plain);
    if (lowerStart) warn('sentences', field, `${quote(lowerStart[0].replace(/^[.!?]\s+/, ''))} — start every sentence with a capital letter`);
    const musical = spoken(text).replace(BIRDSONG, '');
    const music = MUSIC.exec(musical);
    if (!MUSIC_CONCEPT.test(concept) && music) warn('music', field, `${quote(music[0])} — music in a film plays over the world's own score: keep it when music is part of what happens (the label, hint or idea can say so), else describe ambience and physical sounds`);
  }
  // H3 reads one continuous shot ordered in words; Seedance and HappyWan are helped by time ranges ("0–2 s: …"), so their films are not checked.
  const clock = partner ? null : /\b\d{1,2}:\d{2}(\.\d+)?\b/.exec(unquoted(spoken(action)));
  if (clock) warn('timestamps', 'action', `${quote(clock[0])} — an H3 film is one continuous shot: order its events with words ("as it clears the crest…")`);
  if (!sound) error('sound', 'sound', 'describe the soundscape: ambience, physical sounds, non-verbal human sounds');
  if (/<d>/.test(sound)) error('dialogue', 'sound', 'spoken words belong in the action, never in the sound');
  const badDialogue = /<d>(?!\[English\] )/.exec(`${action}\n${sound}`);
  if (badDialogue) error('dialogue', /<d>(?!\[English\] )/.test(action) ? 'action' : 'sound', 'write every spoken line as <d>[English] the words</d>');
  // What the picture does. A sound that "fades into the wind" is fine; a picture that fades or dissolves
  // into another place is not. Inside one place, a ghost fading into the fog may be exactly what was asked.
  const transition = TRANSITION_WORDS.exec(spoken(action));
  if (transition && crossing) error('transition', 'action', `${quote(transition[0])} — describe a physical crossing; a fade, dissolve or morph from one place to the next is rejected on sight. If the person asked for one (a dream, a flashback), record it: allow: { transition: "requested: …" }`);
  else if (transition) warn('transition', 'action', `${quote(transition[0])} — fine when it is what happens in the picture and the person asked for it (the man morphs into a wolf); a picture that dissolves into another picture is rejected on sight`);
  const materializes = MATERIALIZES.exec(spoken(action));
  if (materializes) warn('materialize', 'action', `${quote(materializes[0])} — the object that carries the crossing must already be in the picture; a prop that materializes reads as a trick`);
  for (const sentence of partner ? [] : throughLattice(action)) warn('lattice', 'action', `"${sentence.slice(0, 90)}…" — camera routes through a lattice of struts have smeared on H3 (one crossing, twice); passing far below or to one side is safer`);
  const dark = DARK_SCREEN.exec(spoken(action));
  if (dark) warn('dark-screen', 'action', `${quote(dark[0])} — a dark screen is not a physical crossing: keep the occluding surface and its moving edge visible`);
  // A loop or moment keeps the locked camera the kit writes, unless it says in `camera` what its camera does instead.
  if (film.camera !== undefined && film.camera !== null && film.camera !== 'locked') {
    if (!camera) error('camera', 'camera', `camera is locked (the default), or a sentence saying what the camera does and how it comes back to the framing of Picture 1; earlier keywords such as sweep and handheld are retired (got ${JSON.stringify(film.camera)})`);
    else if (!ON_ONE_STILL.has(film.kind)) error('camera', 'camera', `only a loop or a moment takes \`camera\`; a ${film.kind ?? 'film'}'s camera is written in its action`);
    else if (!/\bPicture 1\b/.test(camera)) warn('camera', 'camera', `a ${film.kind} starts and ends on one still, so its camera comes back: end the sentence on the exact framing of Picture 1 ("… and is back on the exact framing of Picture 1 by the last frame")`);
  }
  if (film.landing !== undefined && film.landing !== null && film.landing !== false && !landing) error('landing', 'landing', `landing is false (the action already says how the film arrives) or a sentence saying how it arrives on Picture 2 (got ${JSON.stringify(film.landing)})`);
  const faceTurn = ON_ONE_STILL.has(film.kind) ? FACE_TURN.exec(spoken(action)) : null;
  if (faceTurn) warn('face-turn', 'action', `${quote(faceTurn[0])} — a ${film.kind} starts and ends on the photograph, so a face seen there is seen at both ends; turning a head away and back is where a real face drifts. Keep the head where it is and animate small things (breathing, a blink, hair in the wind, a slight smile), or keep the person still`);
  const keyframes = film.keyframes ?? [];
  if (partner && keyframes.length) error('keyframes', 'keyframes', `${happywan ? 'HappyWan' : 'Seedance'} pins only the first and last frames; keyframes are a MiniMax H3 feature`);
  if (keyframes.length > 8) error('keyframes', 'keyframes', 'at most 8 keyframes');
  for (const keyframe of keyframes) {
    if (!Number.isInteger(keyframe?.frame) || keyframe.frame < 1 || keyframe.frame > film.frames - 2) error('keyframes', 'keyframes', `keyframe frame must be a whole number from 1 to ${film.frames - 2} (got ${keyframe?.frame})`);
    if (!keyframe?.image) error('keyframes', 'keyframes', 'each keyframe needs an image');
  }
  if (!issues.some(issue => issue.level === 'error')) {
    const prompt = filmPrompt(film);
    if (prompt.length > PROMPT_LIMIT) error('prompt-length', 'action', `the assembled prompt is ${prompt.length} characters; keep it within ${PROMPT_LIMIT}`);
  }
  for (const rule of allowed) if (!RULES[rule]) issues.push({ level: 'error', rule: 'allow', field: 'allow', message: `allow names an unknown rule "${rule}" (rules: ${Object.keys(RULES).join(', ')})` });
  return issues;
}

/**
 * Crossings between two stills taken from one viewpoint: the same room at
 * another hour, or with other furniture in it. There is no route to travel,
 * so first-and-last-frame blends one picture into the other (a dissolve, a
 * fade through dark, furniture that melts away) unless something physical
 * sweeps the whole frame on the way. Reads the stills, so it runs apart from
 * lintPlan; a still that is missing is skipped (lintPlan reports it).
 */
export async function lintViews(plan, paths) {
  const findings = [];
  const layouts = new Map();
  const layout = async place => {
    if (!place?.still) return null;
    const file = join(paths.dir, place.still);
    if (!isInsideWorld(paths.dir, place.still) || !existsSync(file)) return null;
    if (!layouts.has(place.id)) layouts.set(place.id, await layoutOf(file));
    return layouts.get(place.id);
  };
  for (const film of filmsOf(plan).filter(f => f.kind === 'crossing')) {
    const [a, b] = [await layout(placeById(plan, film.from)), await layout(placeById(plan, film.to))];
    if (!a || !b) continue;
    const alike = correlation(a, b);
    if (alike < SAME_VIEW) continue;
    findings.push({ level: 'warn', where: `films.${film.id}`, message: `"${film.from}" and "${film.to}" are the same view (layout ${alike.toFixed(2)} alike): a crossing between them has no route to travel, so the film will likely dissolve one picture into the other. It holds only when something physical sweeps across the whole frame and carries the change (a blind drops and rises). Otherwise make the change a moment, or give the second place another viewpoint (docs/directing-films.md › Crossings)` });
  }
  return findings;
}

/**
 * A reveal: the object's film lands on a close look (its own still, painted
 * from the place's), the world holds there while the narrator says what the
 * visitor has found or the figure is turned over, and a second film puts it
 * back. `paint` says what to paint until the still is chosen.
 */
function lintReveal(object, at, { plan, place, add, contained, checkFiles, file }) {
  const reveal = object.reveal;
  if (plan.places.some(p => p.id === `${place.id}-${object.id}`)) add('error', at, `a place is called "${place.id}-${object.id}", the name of this close look: rename the place or the object`);
  if (typeof reveal !== 'object' || Array.isArray(reveal)) return add('error', at, 'reveal is { paint, people, zoom, still, seen, line, voice, done, back }');
  for (const key of Object.keys(reveal)) if (!['paint', 'people', 'zoom', 'still', 'seen', 'line', 'voice', 'done', 'back'].includes(key)) add('error', at, `unknown field "${key}" (paint, people, zoom, still, seen, line, voice, done, back)`);
  if (reveal.people !== undefined && typeof reveal.people !== 'boolean') add('error', `${at}.people`, 'people is true when the close look shows a person (Krea 2 Identity Edit keeps who they are), else false');
  if (object.goes) add('error', at, 'a crossing goes somewhere else; only a moment holds on a close look (remove `goes` or the reveal)');
  if (!object.film) add('error', at, 'a reveal needs the object\'s `film`: the film from the place into the close look');
  if (!reveal.still) {
    if (!reveal.paint) add('error', at, 'say what the close look shows in `paint` (then `node world reveals` paints it), or give the `still`');
    else add('warn', at, 'not painted yet: `node world reveals` paints candidates from the place\'s still, then pick one');
  } else if (contained(at, 'reveal still', reveal.still) && checkFiles && !existsSync(file(reveal.still))) add('error', at, `${reveal.still} is missing`);
  if (reveal.still && !reveal.seen) add('warn', at, 'write `seen`: what is really in the close look, after looking at it at full size');
  if (reveal.back !== undefined && reveal.back !== null && (typeof reveal.back !== 'object' || Array.isArray(reveal.back))) add('error', at, '`back` is a film ({ frames, idea, action, sound }); leave it out and build plays the film in backwards');
  if (reveal.zoom !== undefined && !(typeof reveal.zoom === 'number' && reveal.zoom >= 1 && reveal.zoom <= 3)) add('error', at, '`zoom` is a number from 1 to 3 (how far the close look moves in on the object)');
  for (const key of ['line', 'done', 'seen', 'paint']) if (reveal[key] !== undefined && typeof reveal[key] !== 'string') add('error', at, `\`${key}\` is text`);
  if (!reveal.line && !object.figure && !object.collect) add('warn', at, 'a close look pays off with what it tells: give it a `line` for the narrator (the clue, the name, what it means), or a figure to turn over');
  // A line with no voice anywhere is spoken by a studio voice (narrate); a named one must exist.
  const voice = reveal.voice ?? place.narration?.voice;
  if (reveal.line && voice && !plan.voices[voice]) add('error', at, `voice "${voice}" is not defined under voices`);
}

const inUnit = point => Array.isArray(point) && point.length === 2 && point.every(v => typeof v === 'number' && v >= 0 && v <= 1);

/**
 * Every finding for a plan: [{ level, where, message }]. `checkFiles: false`
 * skips files that only exist on the machine that ingested the photos (used
 * for the examples, which ship without their photographs).
 */
export function lintPlan(plan, paths, { checkFiles = true } = {}) {
  const findings = [];
  const add = (level, where, message) => findings.push({ level, where, message });
  const file = relative => join(paths.dir, relative);
  // Paths come from the plan, which may come from someone else: never outside the world's folder.
  const contained = (where, label, relative) => {
    if (relative === undefined || relative === null || relative === '') return true;
    if (isInsideWorld(paths.dir, relative)) return true;
    add('error', where, `${label} "${relative}" is outside the world's folder: use a path inside it, such as stills/harbour.jpg`);
    return false;
  };

  if (!ID.test(String(plan.id ?? ''))) add('error', 'id', 'use lower-case letters, digits and dashes');
  if (!plan.title) add('warn', 'title', 'give the world a title');
  if (!plan.canvas) add('warn', 'canvas', 'not set yet: `node world ingest` picks it from your photos');
  else if (!CANVASES.some(c => `${c.width}x${c.height}` === plan.canvas || c.name === plan.canvas)) add('error', 'canvas', `use one of ${CANVASES.map(c => `${c.width}x${c.height}`).join(', ')}`);
  if (!['linear', 'free'].includes(plan.order)) add('error', 'order', 'use linear or free');
  if (plan.intro !== undefined && plan.intro !== null) {
    if (typeof plan.intro !== 'object' || Array.isArray(plan.intro)) add('error', 'intro', 'intro is { eyebrow, tagline, warning, begin }');
    else for (const [key, value] of Object.entries(plan.intro)) {
      if (!['eyebrow', 'tagline', 'warning', 'begin'].includes(key)) add('error', 'intro', `unknown field "${key}" (eyebrow, tagline, warning, begin)`);
      else if (typeof value !== 'string') add('error', `intro.${key}`, 'must be text');
    }
  }
  if (plan.map !== undefined && typeof plan.map !== 'boolean') add('error', 'map', 'map is true or false');
  if (plan.mature !== undefined && typeof plan.mature !== 'boolean') add('error', 'mature', 'mature is true for an 18+ world, else false');
  if (plan.edits !== undefined && plan.edits !== 'premium') add('error', 'edits', 'edits is premium (GPT Image 2.5 Sunburst paints close looks and plates, paid from Premium Spark), or left out');
  else if (plan.edits === 'premium' && matureWorld(plan)) add('warn', 'edits', 'an 18+ world\'s close looks and plates are painted by Dark Beast Krea 2 Identity Edit: GPT Image 2.5 refuses gore and sexual edits, so edits: premium does nothing here');
  if (!plan.places.length) add('warn', 'places', 'no places yet: put photos in photos/ and run `node world ingest`');

  const ids = new Set();
  for (const place of plan.places) {
    const where = `places.${place.id}`;
    if (!ID.test(String(place.id ?? ''))) add('error', where, 'place id: use lower-case letters, digits and dashes');
    if (ids.has(place.id)) add('error', where, 'two places share this id');
    ids.add(place.id);
    if (!place.still) add('error', where, 'no still: run `node world ingest`');
    else if (contained(where, 'still', place.still) && checkFiles && !existsSync(file(place.still))) add('error', where, `${place.still} is missing`);
    contained(where, 'photo', place.photo);
    if (!place.title) add('warn', where, 'give the place a title');
    if (place.ending !== undefined && place.ending !== null) {
      if (!['death', 'end'].includes(place.ending?.kind)) add('error', `${where}.ending`, 'kind is death (the visitor can rewind and choose again) or end');
      if (!place.ending?.title) add('error', `${where}.ending`, 'give the ending a title ("You leaned in")');
      if (place.objects.length) add('warn', `${where}.ending`, 'an ending stops the story, so its objects are never offered');
    }
    if (!place.seen) add('warn', where, 'write `seen`: what is really in the picture, after looking at it at full size');
    if (place.music !== undefined && place.music !== null) {
      if (!place.music.file) add('error', `${where}.music`, 'music on a place is a `file` you have the rights to (only the world\'s `music` can be generated)');
      else if (contained(`${where}.music`, 'music file', place.music.file) && checkFiles && !existsSync(file(place.music.file))) add('error', `${where}.music`, `${place.music.file} is missing`);
    }
    if (place.narration) {
      // lines: "text" in the narration's voice, or { voice, text } for another speaker.
      const voice = place.narration.voice;
      if (voice && !plan.voices[voice]) add('error', `${where}.narration`, `voice "${voice}" is not defined under voices`);
      const lines = place.narration.lines;
      if (!Array.isArray(lines) || !lines.length) add('error', `${where}.narration`, 'add at least one line');
      for (const line of Array.isArray(lines) ? lines : []) {
        const text = typeof line === 'string' ? line : line?.text;
        if (!text) add('error', `${where}.narration`, 'each line is "text" or { voice, text }');
        const lineVoice = typeof line === 'object' ? line?.voice : null;
        if (lineVoice && !plan.voices[lineVoice]) add('error', `${where}.narration`, `voice "${lineVoice}" is not defined under voices`);
        if (!voice && !lineVoice) add('error', `${where}.narration`, 'say which voice reads it: narration.voice, or voice on the line');
      }
    }
    const objectIds = new Set();
    for (const object of place.objects) {
      const at = `${where}.objects.${object.id}`;
      if (!ID.test(String(object.id ?? ''))) add('error', at, 'object id: use lower-case letters, digits and dashes');
      if (objectIds.has(object.id)) add('error', at, 'two objects in this place share this id');
      objectIds.add(object.id);
      if (object.id === 'loop') add('error', at, '"loop" is reserved for the living photograph');
      if (!object.label) add('error', at, 'give it a label: what happens, as an action ("Duck through the round door")');
      if (object.at !== undefined && !inUnit(object.at)) add('error', at, '`at` is [x, y] with each between 0 and 1');
      if (object.at === undefined && !object.select?.positive?.length) add('warn', at, 'add `at` (where the label sits)');
      if (object.select) {
        const { positive = [], negative = [], box, text } = object.select;
        if (!positive.length && !text) add('error', `${at}.select`, 'click at least one positive point on the object (or give `text`)');
        for (const point of [...positive, ...negative]) if (!inUnit(point)) add('error', `${at}.select`, `point ${JSON.stringify(point)} is outside 0..1`);
        if (box !== undefined && !(Array.isArray(box) && box.length === 4 && box.every(v => v >= 0 && v <= 1) && box[0] < box[2] && box[1] < box[3])) {
          add('error', `${at}.select`, 'box is [x0, y0, x1, y1] with x0 < x1 and y0 < y1, all within 0..1');
        }
      } else if (object.film) add('warn', at, 'no `select` clicks: it will have a label but no outline');
      if (object.collect !== undefined && typeof object.collect !== 'boolean') add('error', at, '`collect` is true or false');
      if (object.collect && object.goes) add('error', at, 'a collectible stays in its place: remove `goes` (its film is a moment)');
      if (object.figure !== undefined && typeof object.figure !== 'boolean') add('error', at, '`figure` is true or false');
      for (const key of ['figureName', 'figureNoun', 'figureLook']) if (object[key] !== undefined && typeof object[key] !== 'string') add('error', at, `\`${key}\` is text`);
      if (object.details !== undefined && object.details !== null) for (const issue of detailsIssues(object.details)) add('error', at, issue);
      if (object.goes !== undefined && object.goes !== null) {
        if (object.goes === place.id) add('error', at, 'a film that returns here is a moment: remove `goes`');
        else if (!plan.places.some(p => p.id === object.goes)) add('error', at, `goes to "${object.goes}", which is not a place`);
      }
      if (!object.film) add('warn', at, 'no film yet: nothing happens when it is clicked');
      if (object.reveal !== undefined && object.reveal !== null) lintReveal(object, `${at}.reveal`, { plan, place, add, contained, checkFiles, file });
      // A figure handled in a moment is lifted and set down in one film before it can be turned over.
      else if (!object.goes && object.film && (object.figure === true || (object.collect === true && object.figure !== false))) {
        add('warn', at, 'a figure the visitor picks up is a close look: give it a reveal (the film lifts it into the close look, the figure turns over there, and the film runs back to put it down), or no film at all');
      }
    }
  }
  if (plan.start && plan.places.length && !ids.has(plan.start)) add('error', 'start', `"${plan.start}" is not a place`);

  const filmIds = new Set();
  for (const film of filmsOf(plan)) {
    if (filmIds.has(film.id)) add('error', `films.${film.id}`, 'two films share this id: rename an object (a reveal\'s film back is <place>-<object>-back)');
    filmIds.add(film.id);
    const place = placeById(plan, film.from);
    const object = film.object ? place.objects.find(o => o.id === film.object) : null;
    const concept = [object?.label, object?.hint, film.idea].filter(Boolean).join(' ');
    for (const issue of lintDirection(film, concept)) add(issue.level, `films.${film.id}${issue.field ? `.${issue.field}` : ''}`, issue.message);
    if (object && film.kind !== 'back') {
      const cause = clickCauses(object, film);
      const allowed = Array.isArray(film.allow) ? film.allow.includes('cause') : Boolean(film.allow?.cause);
      if (cause) add('warn', `films.${film.id}.action`, `${allowed ? 'allowed: ' : ''}${cause}`);
    }
    for (const keyframe of film.keyframes ?? []) {
      if (keyframe?.image && contained(`films.${film.id}.keyframes`, 'keyframe image', keyframe.image) && checkFiles && !existsSync(file(keyframe.image))) add('error', `films.${film.id}.keyframes`, `keyframe ${keyframe.image} is missing`);
    }
    // Seedance and HappyWan render fixed shapes; a still is squeezed onto the nearest by at most 2%, never cropped.
    const canvas = CANVASES.find(c => `${c.width}x${c.height}` === plan.canvas || c.name === plan.canvas);
    if (isPartnerFilm(film.model) && canvas && !shapeFor(canvas)) {
      const label = isHappywan(film.model) ? 'HappyWan' : 'Seedance';
      add('error', `films.${film.id}.model`, `${label} renders 16:9, 4:3, 1:1, 3:4 and 9:16; this world's ${canvas.name} canvas is more than 2% from all of them, so its stills would be stretched. Leave this film on MiniMax H3 (remove model), or give the world a canvas ${label} fits when it is ingested`);
    }
    if (isHappywanUncensored(film.model) && ![false, 'off', 'no', 'false'].includes(plan.contentFilter)) {
      add('error', `films.${film.id}.model`, `${film.model} requires contentFilter: off in world.yaml (18+ opt-in with the Sensitive Content Filter off)`);
    }
    if (film.pushIn !== undefined && film.pushIn !== null) for (const issue of pushInIssues(film.pushIn, film.kind)) add('error', `films.${film.id}.pushIn`, issue);
  }

  for (const [name, voice] of Object.entries(plan.voices)) {
    if (voice?.clone) {
      if (!voice.transcript) add('error', `voices.${name}`, 'a cloned voice needs the exact transcript of its recording');
      if (contained(`voices.${name}`, 'recording', voice.clone)) {
        try {
          const recording = voiceFile(paths, voice.clone);
          if (checkFiles && !existsSync(recording)) add('error', `voices.${name}`, `${voice.clone} is missing`);
        } catch (error) {
          add('error', `voices.${name}`, error.message);
        }
      }
    } else if (!voice?.design) add('error', `voices.${name}`, 'give `clone` (a recording you own) or `design` (a description)');
    // A designed voice is designed once on its sample: what the character would say, in their own manner.
    if (voice?.sample !== undefined && voice?.sample !== null) {
      const sample = typeof voice.sample === 'string' ? voice.sample.trim() : '';
      if (!sample) add('error', `voices.${name}.sample`, 'sample is text: about 15 seconds the character would say, in their own manner');
      else if (!voice.design) add('warn', `voices.${name}.sample`, 'only a designed voice speaks a sample; a cloned or studio voice ignores it');
      // Cloning needs 3–30 s of speech (SPEECH_LIMITS). The fixed passage, 233 characters, speaks in about 15 s;
      // these bounds leave room for a slower or quicker voice either side.
      else if (sample.length < 60 || sample.length > 330) add('warn', `voices.${name}.sample`, `${sample.length} characters: every line is cloned from this recording, which has to last 3–30 s; about 15 s (two to four spoken sentences) is safest`);
    }
  }
  if (plan.music) {
    if (plan.music.file) {
      if (contained('music', 'music file', plan.music.file) && checkFiles && !existsSync(file(plan.music.file))) add('error', 'music', `${plan.music.file} is missing`);
    } else if (!plan.music.prompt) add('error', 'music', 'give a `prompt` to generate music, or a `file` you have the rights to');
  }

  // Can a visitor reach every place?
  if (plan.places.length > 1) {
    const start = plan.start || plan.places[0].id;
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const place = placeById(plan, queue.shift());
      for (const object of place?.objects ?? []) {
        if (object.goes && object.film && !seen.has(object.goes)) { seen.add(object.goes); queue.push(object.goes); }
      }
    }
    for (const place of plan.places) if (!seen.has(place.id)) add('warn', `places.${place.id}`, `no film leads here from "${start}"`);
    if (plan.order === 'linear') {
      plan.places.forEach((place, index) => {
        const next = plan.places[index + 1];
        if (next && !place.ending && !next.ending && !place.objects.some(o => o.goes === next.id)) add('warn', `places.${place.id}`, `a story told in order needs a way on to the next place, "${next.id}"`);
      });
    }
  }
  return [...findings, ...lintPlot(plan)];
}

const PLOT_FIELDS = ['promise', 'truth', 'cast', 'beats', 'twists'];

/**
 * A fictional world's `plot`: the story every picture, film and line serves
 * (docs/writing-the-story.md). Only its shape is checked here: the places it
 * names exist, each person has one name, and every twist is planted before it
 * lands. Whether the story is any good is `node world story`'s question.
 */
export function lintPlot(plan) {
  const findings = [];
  const add = (level, where, message) => findings.push({ level, where, message });
  const plot = plan.plot;
  if (plot === undefined || plot === null) return findings;
  if (typeof plot !== 'object' || Array.isArray(plot)) return [{ level: 'error', where: 'plot', message: `plot is { ${PLOT_FIELDS.join(', ')} }` }];
  for (const key of Object.keys(plot)) if (!PLOT_FIELDS.includes(key)) add('error', 'plot', `unknown field "${key}" (${PLOT_FIELDS.join(', ')})`);
  for (const key of ['promise', 'truth']) {
    if (plot[key] === undefined) add('warn', `plot.${key}`, key === 'truth' ? 'write what really happened, start to finish: the secret the visitor pieces together' : 'say what kind of story it is and what the visitor will feel');
    else if (typeof plot[key] !== 'string') add('error', `plot.${key}`, 'must be text');
  }
  const names = new Set();
  for (const [i, person] of (Array.isArray(plot.cast) ? plot.cast : []).entries()) {
    if (typeof person?.name !== 'string' || typeof person?.who !== 'string') { add('error', `plot.cast[${i}]`, 'each person is { name, who }'); continue; }
    if (names.has(person.name)) add('error', `plot.cast[${i}]`, `two people are called "${person.name}"`);
    names.add(person.name);
  }
  if (plot.cast !== undefined && !Array.isArray(plot.cast)) add('error', 'plot.cast', 'cast is a list of { name, who }');
  // The order a visitor meets the places: the plan's order for a linear story; none for a free one.
  const order = plan.order === 'linear' ? plan.places.filter(p => !p.ending).map(p => p.id) : null;
  const known = new Set(plan.places.map(p => p.id));
  const beats = plot.beats ?? {};
  if (typeof beats !== 'object' || Array.isArray(beats)) add('error', 'plot.beats', 'beats maps each place id to what the visitor learns or what turns there');
  else {
    for (const [id, beat] of Object.entries(beats)) {
      if (!known.has(id)) add('error', `plot.beats.${id}`, 'no place has this id');
      else if (typeof beat !== 'string') add('error', `plot.beats.${id}`, 'must be text');
    }
    for (const place of plan.places) if (!place.ending && plot.beats !== undefined && !(place.id in beats)) add('warn', `plot.beats`, `"${place.id}" has no beat: every place changes what the visitor knows or wants`);
  }
  for (const [i, twist] of (Array.isArray(plot.twists) ? plot.twists : []).entries()) {
    const where = `plot.twists[${i}]`;
    if (typeof twist?.twist !== 'string' || typeof twist?.at !== 'string') { add('error', where, 'each twist is { twist, at, clues: [{ at, clue }] }'); continue; }
    if (!known.has(twist.at)) { add('error', `${where}.at`, `no place has the id "${twist.at}"`); continue; }
    const clues = Array.isArray(twist.clues) ? twist.clues : [];
    if (clues.length < 2) add('warn', `${where}.clues`, 'plant at least two clues, seen or said, before the twist lands: one clue makes it a cheat, none makes it a coincidence');
    for (const [k, clue] of clues.entries()) {
      if (typeof clue?.at !== 'string' || typeof clue?.clue !== 'string') { add('error', `${where}.clues[${k}]`, 'each clue is { at, clue }'); continue; }
      if (!known.has(clue.at)) add('error', `${where}.clues[${k}]`, `no place has the id "${clue.at}"`);
      else if (order && order.includes(twist.at) && order.indexOf(clue.at) >= order.indexOf(twist.at)) add('error', `${where}.clues[${k}]`, `"${clue.at}" comes ${clue.at === twist.at ? 'at' : 'after'} "${twist.at}", where the twist lands: a clue is planted before`);
    }
  }
  if (plot.twists !== undefined && !Array.isArray(plot.twists)) add('error', 'plot.twists', 'twists is a list of { twist, at, clues }');
  return findings;
}
