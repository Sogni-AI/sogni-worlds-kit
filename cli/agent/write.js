// Looking and writing: what is in each still (`seen`), then each place's
// title, narration, loop and objects with their films. Every film is checked
// with the same linter `node world lint` runs, inside the model's own retry
// loop, and then reviewed once against the craft rules the linter can't see.
import { worldFile } from '../lib/paths.js';
import { clickCauses, lintDirection } from '../lib/lint.js';
import { imagePart, MODELS, studyParts } from '../lib/llm.js';
import { examplePlace, FRAME_GRID, writerSystem } from './prompts.js';

const str = (min, max) => ({ type: 'string', ...(min ? { minLength: min } : {}), ...(max ? { maxLength: max } : {}) });
const strict = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, required, properties });

// ─── seen ───────────────────────────────────────────────────────────────────

const SEEN_SCHEMA = strict({
  seen: str(200, 1600),
  people: { type: 'array', items: strict({ who: str(3), where: str(3), facing: { type: 'string', enum: ['camera', 'away', 'side', 'small or distant'] } }) },
  clickable: { type: 'array', minItems: 3, maxItems: 10, items: strict({ thing: str(3), where: str(3) }) },
  framing: str(10, 200),
});

/** Describe a still the way the kit asks: at full size, only what is there. */
export async function lookAt(llm, { stillPath, story, about }) {
  const user = [
    { type: 'text', text: [
      'Study this picture closely. You get the whole picture, then its four quarters close up (they overlap a little).',
      about ? `The world is about: ${about}` : null,
      story ? `What the person said about this place: ${story}` : null,
      'Reply with JSON:',
      '- "seen": one dense paragraph (80–200 words) of what is really in the picture, as facts: the framing and viewpoint first ("Wide eye-level shot of …"), then every person (apparent age, hair, clothes, pose, where they are in the frame, where they look), then every notable object with its position (left, centre, right, foreground, background), the light and the weather. Only what you can see; never guess what is outside the frame.',
      '- "people": each person or creature, where they are, and which way they face.',
      '- "clickable": 3 to 10 distinct things a visitor might want to click (a door, a boat, a person, an animal, a lantern, a sign), with where each is.',
      '- "framing": the shot size and camera angle in a few words, exactly as the picture shows it (for example "wide eye-level shot", "low-angle full-length shot", "extreme close-up").',
    ].filter(Boolean).join('\n') },
    ...await studyParts(stillPath),
  ];
  return llm.json({ system: 'You describe photographs and paintings precisely and literally, for a film crew who cannot see them.', user, schema: SEEN_SCHEMA, purpose: 'seen', maxTokens: 4096 });
}

// ─── a place's plan ─────────────────────────────────────────────────────────

const FILM = strict({
  frames: { type: 'integer', enum: FRAME_GRID },
  idea: str(10, 400),
  action: str(150, 4500),
  sound: str(20, 700),
});
const LOOP = strict({ idea: str(10, 300), action: str(150, 3000), sound: str(20, 500) });

function placeSchema({ minObjects, maxObjects }) {
  return strict({
    title: str(2, 60),
    chapter: str(0, 80),
    caption: str(5, 160),
    narration: { type: 'array', maxItems: 4, items: str(2, 220) },
    loop: LOOP,
    objects: {
      type: 'array', minItems: minObjects, maxItems: maxObjects,
      items: strict({
        id: str(2, 24),
        target: str(5, 200),
        label: str(3, 48),
        hint: str(3, 90),
        goes: { type: 'string' },
        shortcut: { type: 'boolean' },
        collect: { type: 'boolean' },
        film: FILM,
        // A close look: "" everywhere for any other object.
        reveal: strict({ paint: str(0, 700), people: { type: 'boolean' }, line: str(0, 260), done: str(0, 40) }),
      }),
    },
  });
}

/** The routes this place must offer, and the places it may reach. */
export function routesFor(placeId, context) {
  const { order, places, links = [] } = context;
  const index = places.findIndex(p => p.id === placeId);
  const required = links.filter(l => l.from === placeId);
  if (!required.length && order === 'linear') {
    const next = places[index + 1] ?? null;
    if (next && !next.ending) required.push({ from: placeId, to: next.id, why: 'the next place in the story' });
  }
  return required;
}

function placeBrief({ place, index, context, required }) {
  const lines = [];
  const { brief, places } = context;
  lines.push('# The world');
  if (context.title) lines.push(`Title: ${context.title}`);
  lines.push(`About (from the person): ${brief.about}`);
  if (context.story) lines.push(`The story: ${context.story}`);
  if (brief.people) lines.push(`Who is in it (from the person): ${brief.people}`);
  if (brief.others) lines.push(`Everyone else (from the person): ${brief.others}`);
  if (context.style) lines.push(`Visual style of the pictures: ${context.style}`);
  lines.push(`Places, in order: ${places.map(p => `${p.id}${p.ending ? ` (an ending: ${p.ending.kind})` : ''}`).join(', ')}`);
  const narration = brief.narration ?? { voice: 'none' };
  if (narration.voice === 'none') lines.push('Narration: none. Reply with "narration": [].');
  else lines.push(`Narration: 1 to 3 short spoken lines for this place, ${narration.style ?? 'spoken by a narrator who tells the story'}, in plain spoken English, each line under 20 words. Use only facts the person gave${context.plot ? ', the plot gives' : ''} or that are visible. ${narration.notes ?? ''}`.trim());
  if (context.plot) lines.push(...plotBrief(context.plot, place, places));

  const done = places.filter(p => p.id !== place.id && p.beats?.length);
  if (done.length) lines.push('', '# What the other places already do', 'Each beat happens once in a world: give this place\'s objects their own actions, never another switch-on, encounter or trick already listed here.', ...done.map(p => `- ${p.id}: ${p.beats.join(' | ')}`));

  lines.push('', `# This place: "${place.id}" (place ${index + 1} of ${places.length})`);
  if (place.story) lines.push(`What the person said about it: ${place.story}`);
  if (place.idea) lines.push(`What this place is for: ${place.idea}`);
  lines.push(`Framing of the picture: ${place.framing}`);
  lines.push(`What is in the picture (seen): ${place.seen}`);
  if (place.people?.length) lines.push(`People and creatures: ${place.people.map(p => `${p.who} (${p.where}; facing ${p.facing})`).join('; ')}`);
  lines.push(`Things a visitor might click: ${place.clickable.map(c => `${c.thing} (${c.where})`).join('; ')}`);
  if (place.must?.length) lines.push(`The person asked for these objects here: ${place.must.join('; ')}`);

  lines.push('', '# Where this place\'s objects lead');
  if (place.ending) {
    lines.push(`This place is an ending (${place.ending.kind}: "${place.ending.title}"). Visitors arrive here and the story stops; write its loop and give it no objects ("objects": []).`);
  } else {
    for (const route of required) {
      const to = places.find(p => p.id === route.to);
      lines.push(`- REQUIRED: one object with "goes": "${to.id}"${route.via ? `, and it must be ${route.via}` : ''} (${route.why ?? 'a way on'}). ${to.ending ? `This is a ${to.ending.kind}: the visitor's choice kills them or ends the story ("${to.ending.title}"), so the film shows what happens to them, ending on that picture.` : ''} Its picture is shown below. Its framing: ${to.framing}. Its seen: ${to.seen}`);
    }
    const others = places.filter(p => p.id !== place.id && !required.some(r => r.to === p.id) && !p.ending);
    if (context.order === 'linear' && others.length) lines.push(`- Optional: at most one shortcut ("shortcut": true) to another place in the story: ${others.map(p => `${p.id} ("${p.title ?? p.id}")`).join(', ')}. Only if a clickable thing here really suggests it.`);
    if (context.order === 'linear' && index === places.length - 1 && places.length > 1 && !place.ending) lines.push(`- This is the last place in the story: one object should lead back to the start ("goes": "${places[0].id}") so the journey can begin again.`);
    lines.push('- An object the visitor would pick up, open, read, turn over or ask is a close look: "goes": "" and a "reveal": "paint" says only what changes in a close-up of this same picture around it (it now lies turned over, its page open, she has turned to you), with any writing on it named as what it reads; "people" is true when a person or a character is in that close-up (their likeness must hold), else false; "line" is what the narrator says over it, one or two short sentences that tell the visitor something new (a clue, a name, what it means); "done" is the button that ends it ("Set the glove down"). Its "film" moves in from this picture to that close look as the change happens (a hand turns the glove over), and is played backwards to put it back. Any other object has "reveal": {"paint": "", "people": false, "line": "", "done": ""}.');
    lines.push('- Every other object is a moment: "goes": "" — a surprising event with a clear cause and a payoff, at the size and intensity the world calls for, caused by that object (a kea lands on the mirror and tugs its rubber seal; a lantern\'s flame leans toward the visitor), and the picture returns to rest. It moves the story: after it the visitor knows or feels something new about this world. Never a moment in which someone only breathes, shifts or sways: the loop already does that. Never a device switched on: the moment ends on its start picture, so the device is off again by the end and the visitor saw a light come and go. Never a hand that only points at a thing, and never a thing lifted away that vanishes and is thrown back: the film must end where it began, so choose an event that runs its course in place.');
    if (context.mechanics?.collectibles && place.collectible) lines.push(`- Collectible: one object must be "${place.collectible}", with "collect": true and "goes": "" — finding it adds a figure to the visitor's collection. Its moment film shows it coming to life briefly and returning to rest. Its label names it ("${place.collectible}") and its hint teases it.`);
    else lines.push('- Set "collect": false on every object.');
  }

  lines.push('', '# What to write', [
    'Reply with JSON only:',
    '{ "title", "chapter", "caption", "narration": [lines], "loop": { "idea", "action", "sound" }, "objects": [ { "id", "target", "label", "hint", "goes", "shortcut", "collect", "film": { "frames", "idea", "action", "sound" }, "reveal": { "paint", "people", "line", "done" } } ] }',
    `- ${place.ending ? 'No objects.' : `${required.length > 1 ? required.length : 2} to 4 objects, each a distinct thing really in the picture, each causing its own film.`}`,
    '- "id": a short lower-case id with dashes ("door", "red-lantern").',
    '- "target": the exact thing to click, described so someone could point at it in the picture ("the open red round door behind the couple"). It must be a single object, not a group or a region.',
    '- "label": what happens, as a short action ("Duck through the round door"). "hint": a short tease. "chapter": a short location line.',
    '- "frames": on the grid 124 + 17n. Loops are always 192 (not written: the loop has no frames field). Moments 141–243; a short hop 158–209; a long journey through a boundary 243–362.',
    '- Every "action" starts with the medium and "… begins in the position and framing established by Picture 1: …" (crossings and moments) or "… a wide shot holds the position and framing established by Picture 1: …" (loops), then describes the opening picture using the seen, then the motion in order, then (crossings) the arrival described exactly as the destination\'s seen shows it. Use the real framing words from "Framing" above.',
    '- Words are written, never left to the model: a video model spells only the words it is given and turns unworded speech into gibberish. Any writing a film shows (a sign, a note, a label, words on a mirror) is named in its action as what it reads, with the same words its picture shows. Anyone in a film who speaks has their exact words in the action as <d>[English] the words</d>, one short line per speaker, named by who they are, people taking turns; a crowd\'s murmur stays a sound. Real people in photographs get no invented words.',
    '- Loops and moments: the kit locks the camera in fixed words, so the action says only what moves inside the picture, and everything returns to where it started. Never a push in, pull back, pan or drift: a film that starts and ends on one picture has to undo any move, and the camera yo-yos.',
    '- Crossings must pass through a physical boundary the camera moves through when the places are far apart, and each crossing in the world uses a different trick. Name what the camera passes on the way, in order, among the things Picture 1 or Picture 2 shows; a route through anything neither picture shows gets invented and crossfaded to.',
    '- In a crossing, every living person and animal in the pictures keeps moving the whole film: they breathe, shift their weight and carry on with what they are doing while the camera moves, and settle into the poses of Picture 2 as it lands (statues, mannequins, posters and the dead stay as they are). In a crossing within one space (the same street, room or square), anyone or anything Picture 2 shows that Picture 1 lacks comes into view through the motion (the camera passes an edge or a corner the pictures show, or they walk, drive or are carried in), and the action says which.',
    '- "sound": one to four sentences of ambience and physical sounds. Never music unless the object is about music. Spoken words go in the action, never in the sound.',
    '- Real people\'s faces: in crossings keep them turned away, small or out of focus mid-film; in loops and moments only small motion and the head stays where it is.',
  ].join('\n'));

  const example = examplePlace();
  lines.push('', '# A worked example from a different world (for the quality bar; do not copy its content)',
    `Its seen: ${example.seen}`, `Its next place's seen: ${example.nextSeen}`, `Its answer: ${JSON.stringify(example.answer)}`);
  return lines.join('\n');
}

/** Problems with one place's answer, in words the model can fix. */
export function placeProblems(answer, { place, context, required }) {
  const problems = [];
  const ids = new Set();
  const placeIds = new Set(context.places.map(p => p.id));
  for (const object of answer.objects ?? []) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(object.id)) problems.push(`object id "${object.id}" must be lower-case letters, digits and dashes`);
    if (object.id === 'loop') problems.push('"loop" is a reserved id; pick another');
    if (ids.has(object.id)) problems.push(`two objects share the id "${object.id}"`);
    ids.add(object.id);
    if (object.goes && !placeIds.has(object.goes)) problems.push(`object "${object.id}" goes to "${object.goes}", which is not a place (places: ${[...placeIds].join(', ')}; use "" for a moment)`);
    if (object.goes === place.id) problems.push(`object "${object.id}" goes to this same place; use "" for a moment`);
    if (object.collect && object.goes) problems.push(`object "${object.id}" is a collectible, so its "goes" must be ""`);
    if (object.goes && object.reveal?.paint) problems.push(`object "${object.id}" goes somewhere, so it has no close look: its "reveal" fields are ""`);
    const kind = object.goes ? 'crossing' : object.reveal?.paint ? 'reveal' : 'moment';
    const cause = object.film ? clickCauses(object, object.film) : null;
    if (cause) problems.push(`object "${object.id}" film action: ${cause}. Its first motion after the opening description must be ${object.target || object.label} doing what the label promises`);
    // Errors must be fixed; warnings go back as "(warning)": worth another look, never a reason to stop.
    for (const f of lintDirection({ ...object.film, kind }, `${object.label} ${object.hint} ${object.film?.idea}`)) {
      problems.push(`${f.level === 'error' ? '' : '(warning) '}object "${object.id}" film ${f.field}: ${f.message}`);
    }
  }
  for (const route of required) {
    if (!answer.objects?.some(o => o.goes === route.to)) problems.push(`one object must have "goes": "${route.to}" (${route.why ?? 'required'})`);
  }
  const titleTaken = [context.title, ...context.places.filter(p => p.id !== place.id && p.titleWritten).map(p => p.titleWritten)].filter(Boolean).map(t => t.trim().toLowerCase());
  if (titleTaken.includes(String(answer.title ?? '').trim().toLowerCase())) problems.push(`the title "${answer.title}" is already the world's or another place's title; give this place its own title, named for what is here`);
  const words = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && w !== 'the');
  if (answer.chapter && words(answer.chapter).length && words(answer.chapter).every(w => words(answer.title).includes(w))) problems.push(`the chapter "${answer.chapter}" only repeats the title; make it the where or when (for example "Hobbiton · Matamata" or "Night one"), or leave it ""`);
  if (context.mechanics?.collectibles && place.collectible && !place.ending && !answer.objects?.some(o => o.collect)) problems.push(`one object must be the collectible "${place.collectible}" with "collect": true`);
  for (const f of lintDirection({ ...answer.loop, frames: 192, kind: 'loop' }, answer.loop?.idea ?? '')) {
    problems.push(`${f.level === 'error' ? '' : '(warning) '}loop ${f.field}: ${f.message}`);
  }
  return problems;
}

const REVIEW_SCHEMA = strict({
  clicks: { type: 'array', items: strict({ object: str(1), firstMotion: str(5), startsWithClicked: { type: 'boolean' }, doesWhatLabelSays: { type: 'boolean' } }) },
  checks: { type: 'array', items: strict({ question: { type: 'integer' }, finding: str(2, 400) }) },
  problems: { type: 'array', items: strict({ film: str(2), rule: str(3), fix: str(5) }) },
});

/** What the plot asks of one place: its beat, the clues it plants, what it must not give away. */
function plotBrief(plot, place, places) {
  const order = places.filter(p => !p.ending).map(p => p.id);
  const before = order.slice(0, Math.max(0, order.indexOf(place.id)));
  const lines = ['', '# The plot (visitors never see it; every word you write serves it)', `Promise: ${plot.promise}`, `What really happened: ${plot.truth}`];
  if (plot.cast.length) lines.push(`Cast, with the one name each person goes by everywhere: ${plot.cast.map(p => `${p.name}: ${p.who}`).join('; ')}`);
  const known = plot.beats.filter(b => before.includes(b.place));
  if (known.length) lines.push(`What the visitor already knows, place by place: ${known.map(b => `${b.place}: ${b.beat}`).join(' | ')}`);
  const beat = plot.beats.find(b => b.place === place.id);
  if (beat) lines.push(`This place's beat, which its narration and objects deliver: ${beat.beat}`);
  const clues = plot.twists.flatMap(t => t.clues.filter(c => c.at === place.id).map(c => c.clue));
  if (clues.length) lines.push(`Clues to plant here, plainly but with an innocent reason to be there (seen through a close look or a moment, or said in a narrated line): ${clues.join(' | ')}`);
  const lands = plot.twists.filter(t => t.at === place.id);
  if (lands.length) lines.push(`The twist that lands here, revealed by a close look or the narration: ${lands.map(t => t.twist).join(' | ')}`);
  const later = plot.twists.filter(t => t.at !== place.id && !before.includes(t.at));
  if (later.length) lines.push(`Twists still to come, which nothing here may give away (no label, hint or line that names them): ${later.map(t => t.twist).join(' | ')}`);
  return lines;
}

/** Asked of a place in a world with a plot. */
const STORY_CHECK = 'Does this place deliver its plot beat and plant its clues (seen in the picture, a close look or a moment, or said in a line), call every person by exactly the name the cast gives them, and give no later twist away in a label, hint or line? Does every object move the story (a clue, a caught lie, a cost, who someone really is, or the way on)?';

/** The craft rules a linter can't see, checked by the model against its own answer. */
const REVIEW_CHECKLIST = [
  'Does each crossing begin with the clicked object causing the motion (the label and the film agree)?',
  'Does each crossing between far-apart places pass through a physical boundary that fills the view (a doorway, cloud, water, spray, a reflection, a lens) rather than across open air, and is each crossing\'s trick different?',
  'Does each crossing\'s arrival describe the destination exactly as its seen describes it, with the same people in the same places?',
  'Does every action describe the opening picture with its real framing, consistent with the seen (no "medium shot" for a full-length picture)?',
  'Are there props, people or objects that appear mid-film but are not in the start picture? In a crossing within one space, does everyone and everything Picture 2 shows that Picture 1 lacks come into view through the motion (past an edge or a corner the pictures show, or walking in), as the action says?',
  'In each crossing, do the living people keep moving from its first frame (breathing, shifting, carrying on with what they are doing) rather than holding still until the camera arrives?',
  'Does no loop or moment ask the camera to push in, pull back, pan or drift, is the whole frame alive at the pace the place has, and does everything return to where it started?',
  'Are real people\'s faces kept turned away, small or out of focus in crossings, and kept still (small motion only) in loops and moments?',
  'Are there notes to the model, mood or genre labels, or anything that cannot be seen or heard?',
  'Is each film\'s length right for what happens (a long journey 243–362 frames, a moment 141–243)?',
  'Does every label describe what really happens in its film and fit what the picture shows (nothing asks to light what is already lit, open what is already open)?',
  'Is every moment a surprising event with a payoff, at the size and intensity the world calls for, caused by its object, rather than someone breathing, shifting or swaying (which the loop already shows)? Are the objects things someone would want to click?',
  'Halfway through each moment, what can the visitor see that the still did not show them, and what do they know afterwards that they did not before? A light, glow or screen that comes on and goes off again is not a payoff, nor is an effect nobody can see (clean air, warmth, cold, a signal), nor a hand that only points at something, nor a thing that vanishes and is thrown back into place.',
  'Does any direction show writing (a sign, a note, words on a mirror) or have anyone speak? Then the writing is named as what it reads and every spoken line is written out as <d>[English] …</d>, short, one speaker at a time.',
  'Is the way out of each crossing (the door, stairs or window it leaves by) visible in this picture, and does each crossing move to another view rather than turning this picture into another version of itself (another hour, other furniture)?',
  'Does any object here repeat a beat another place already uses (listed under "What the other places already do")?',
];

/** Write one place's plan. Returns the checked answer. */
export async function writePlace(llm, { place, index, context, stillPath, destinationStills }) {
  const required = place.ending ? [] : routesFor(place.id, context);
  const minObjects = place.ending ? 0 : Math.max(required.length, 2);
  const maxObjects = place.ending ? 0 : 4;
  const schema = placeSchema({ minObjects, maxObjects });
  const text = placeBrief({ place, index, context, required });
  const user = [
    { type: 'text', text },
    { type: 'text', text: `This place's picture ("${place.id}"):` },
    await imagePart(stillPath),
    ...(await Promise.all(required.map(async route => [
      { type: 'text', text: `The picture of "${route.to}", where the required crossing lands:` },
      await imagePart(destinationStills[route.to]),
    ]))).flat(),
  ];
  const check = answer => placeProblems(answer, { place, context, required });
  const system = writerSystem({ mature: context.mature });
  let answer = await llm.json({ system, user, schema, check, rounds: 4, purpose: `write-${place.id}`, maxTokens: 12000, temperature: 0.7 });

  // One review pass against the rules the linter can't check.
  const review = await llm.json({
    system,
    user: [
      { type: 'text', text: `${text}\n\n# Your answer\n${JSON.stringify(answer)}\n\n# Review it\nFirst, in "clicks", for EVERY object: copy the first sentence of its film that comes after the opening description ("firstMotion"), then say whether that sentence starts with the clicked thing (its target) causing the motion ("startsWithClicked") and whether the film does what the label promises ("doesWhatLabelSays"). A visitor who clicks "Follow the lanterns" must see the lanterns lead; a film that starts with something else feels broken. Then check your answer against each numbered question below, looking at the picture again. In "checks", answer each question in one short sentence (what you found). Then list in "problems" only the real problems, each with the film ("loop" or an object id), the rule it breaks and the concrete fix. A label that contradicts the picture or its film counts. Reply with "problems": [] if there are none.\n${(context.plot ? [...REVIEW_CHECKLIST, STORY_CHECK] : REVIEW_CHECKLIST).map((q, i) => `${i + 1}. ${q}`).join('\n')}` },
      await imagePart(stillPath),
    ],
    schema: REVIEW_SCHEMA,
    purpose: `review-${place.id}`,
    maxTokens: 6000,
    temperature: 0.2,
  });
  // A click the film does not honour is a problem whether or not the model listed it.
  for (const click of review.clicks ?? []) {
    if (click.startsWithClicked && click.doesWhatLabelSays) continue;
    const object = answer.objects.find(o => o.id === click.object);
    if (!object || review.problems.some(p => p.film === click.object && /click|label|cause/i.test(p.rule))) continue;
    review.problems.push({ film: click.object, rule: 'the clicked object causes the film', fix: `Rewrite the film so it opens with ${object.target} doing what "${object.label}" promises (now it opens: "${click.firstMotion}"), or rewrite the label and hint to promise what ${object.target} really does in it` });
  }
  if (review.problems.length) answer = await revise(llm, { text, answer, problems: review.problems, stillPath, required, destinationStills, schema, check, system, purpose: `revise-${place.id}` });
  return { answer, review: review.problems };
}

/** Rewrite an answer for the problems found in it, changing nothing else. */
async function revise(llm, { text, answer, problems, stillPath, required, destinationStills, schema, check, system, purpose }) {
  return llm.json({
    system,
    user: [
      { type: 'text', text: `${text}\n\n# Your answer\n${JSON.stringify(answer)}\n\n# Fix these problems found in review, and change nothing else\n${problems.map(p => `- ${p.film} (${p.rule}): ${p.fix}`).join('\n')}\n\nReply with the whole corrected JSON object.` },
      await imagePart(stillPath),
      ...(await Promise.all(required.map(async route => [
        { type: 'text', text: `The picture of "${route.to}":` },
        await imagePart(destinationStills[route.to]),
      ]))).flat(),
    ],
    schema,
    check,
    rounds: 4,
    purpose,
    maxTokens: 12000,
    temperature: 0.5,
  });
}

/** Rewrite one written place for problems found later (the story editor's), changing nothing else. */
export async function revisePlace(llm, { place, index, context, stillPath, destinationStills, answer, problems }) {
  const required = place.ending ? [] : routesFor(place.id, context);
  const schema = placeSchema({ minObjects: place.ending ? 0 : Math.max(required.length, 2), maxObjects: place.ending ? 0 : 4 });
  const text = placeBrief({ place, index, context, required });
  const check = candidate => placeProblems(candidate, { place, context, required });
  return revise(llm, { text, answer, problems, stillPath, required, destinationStills, schema, check, system: writerSystem({ mature: context.mature }), purpose: `story-revise-${place.id}` });
}

// ─── the world's own fields ─────────────────────────────────────────────────

const WORLD_SCHEMA = strict({
  title: str(2, 60),
  subtitle: str(2, 120),
  story: str(60, 900),
  narrator: str(0, 300),
  narratorSample: str(0, 330),
  music: str(0, 500),
});

/** Title, subtitle, story, narrator voice and music prompt, from the brief and the places. */
export async function writeWorld(llm, { brief, places, given = {} }) {
  const user = [
    `The person's brief: ${JSON.stringify({ about: brief.about, people: brief.people, others: brief.others, title: brief.title, narration: brief.narration, music: brief.music, concept: brief.paint?.concept })}`,
    `The places, in order: ${places.map(p => `${p.id}: ${p.seen?.slice(0, 300)}`).join('\n')}`,
    'Reply with JSON:',
    `- "title": ${brief.title ? `exactly "${brief.title}"` : 'a short evocative title'}; "subtitle": one line for the title card.`,
    '- "story": one paragraph (at most 900 characters) for the people who will make its films: what the world is, its tone and look, and who is in it. Films carry the visitor between places by moving through something physical in each picture (a doorway, water, a cloud, a lens); say so plainly, and never describe crossings as fades, music or voice-overs.',
    `- "narrator": ${brief.narration?.voice === 'design' ? `a voice description for a text-to-speech voice designer, from the person's request: "${brief.narration.description}". Describe age, gender, tone and pace in one or two sentences, and an accent only when the person asked for one.` : '""'}`,
    `- "narratorSample": ${brief.narration?.voice === 'design' ? 'two to four sentences (about 15 seconds aloud, at most 330 characters) this narrator would say in this world, in their own register and pace: the voice is designed once on these words and every line is cloned from that recording, so the sample sets the register every line will have.' : '""'}`,
    `- "music": ${brief.music ? `a prompt for a music generator (instruments, tempo, mood, texture, "loops cleanly"), from the person's request: "${brief.music.mood}". No lyrics.` : '""'}`,
  ].join('\n');
  const answer = await llm.json({ system: 'You write the framing text for an interactive cinematic world, faithfully to what its owner asked for.', user, schema: WORLD_SCHEMA, purpose: 'world', maxTokens: 3000 });
  return { ...answer, ...given };
}

export const stillFile = (paths, place) => worldFile(paths, place.still, `places.${place.id}.still`);
