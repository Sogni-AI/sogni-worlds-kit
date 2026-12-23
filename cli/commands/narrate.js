// narrate: each place's lines, spoken, with a time for every subtitle.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '../index.js';
import { log } from '../lib/log.js';
import { nextStep } from './status.js';
import { readPlan, revealSpeech } from '../lib/plan.js';
import { resolveWorldId, shown, worldFile, worldPath } from '../lib/paths.js';
import { readJson, writeJson, sha256, sha256File } from '../lib/files.js';
import { ffmpeg, probe } from '../lib/media.js';
import { connect, describeBilling } from '../lib/sogni.js';
import { levelAudio } from '../lib/finish.js';
import { loudness } from '../lib/screen.js';
import { SPEECH_MODELS, STUDIO_VOICES, SPEECH_LIMITS, renderAudio, samples, pauses, ending, lineTimes, writeBytes } from '../lib/audio.js';

export const NARRATION_LUFS = -16;

export const summary = 'Speak each place\'s narration (Qwen3-TTS: your cloned voice, a designed voice or a studio voice)';
export const usage = `node world narrate [world] [--only <place> ...] [--retake <place> ...]

  For every place with narration lines: renders all its lines as one take in
  the place's voice (world.yaml voices:), checks the ending is not clipped,
  times every line from the pauses, levels it to ${NARRATION_LUFS} LUFS and saves
  audio/narration/<place>.mp3 with its receipt. An object's reveal line (what
  the narrator says over the close look) is spoken the same way, in that
  place's voice, as audio/narration/reveals/<place>-<object>.mp3; name it as
  <place>-<object> for --only and --retake. Places already spoken are
  skipped; --retake renders a place again (the old take is kept beside it).
  A place whose lines change voice ({ voice: other, text }: a phone call, an
  exchange) is spoken one take per speaker, joined with a short pause, each
  line captioned with its speaker's label.

  Voices in world.yaml:
    narrator: { clone: voices/me.m4a, transcript: "exactly what the recording says" }
    guide:    { design: "<who speaks: age, gender, register and pace>", sample: "<about 15 s they would say>" }
    host:     { studio: serena, style: "<how this studio voice delivers the lines>" }
  Clone only a voice you own or have permission to use.

  A designed voice is designed ONCE: the first run speaks its sample (about 15
  seconds the character would say, in their own manner) from the description
  and keeps it as voices/<name>.designed.wav, and every place is then cloned
  from that recording, so the voice is the same person in every place and
  carries the register it was designed in. (Designing per place invents a new
  voice each time.) With no sample, it speaks a fixed, calm guide's passage.
  Listen to it first; change the description or the sample to design a new one.`;

/**
 * What a designed voice with no `sample` speaks once, to become the recording
 * every line is cloned from: about 15 seconds of plain, varied narration.
 * Every line is cloned in the register of this recording, so a voice that is
 * not a calm guide (a villain, a panicked caller) writes its own `sample`.
 * Voices designed from this passage keep it, so they are never designed again.
 */
export const ANCHOR_SCRIPT = 'Hello, and welcome. I will be your guide today. We will take our time, stop wherever something catches the eye, and I will tell you what happened there. Some of it is funny, some of it is quiet, and all of it is true.';

/** What a designed voice speaks once: its own `sample`, in character, or the fixed passage. */
export const anchorScript = voice => (typeof voice?.sample === 'string' && voice.sample.trim() ? voice.sample.replace(/\s+/g, ' ').trim() : ANCHOR_SCRIPT);

/** voices/<name>.designed.{wav,json}: the one sample a designed voice is cloned from. The name is the one in the plan. */
const anchorFile = (paths, name, type) => worldFile(paths, join('voices', `${name}.designed.${type}`), `voices.${name}`);
export const anchorFiles = (paths, name) => ({ wav: anchorFile(paths, name, 'wav'), json: anchorFile(paths, name, 'json') });

/** The anchor sample for a designed voice, if it exists and matches the description. */
export function designedAnchor(paths, name, voice) {
  const files = anchorFiles(paths, name);
  if (!existsSync(files.wav) || !existsSync(files.json)) return null;
  const meta = readJson(files.json);
  if (meta.design !== String(voice.design) || meta.script !== anchorScript(voice)) return null;
  return { file: files.wav, transcript: meta.script };
}

/** Speak the anchor sample for a designed voice once. Every place is cloned from it. */
export async function makeAnchor({ session, paths, name, voice, language }) {
  const files = anchorFiles(paths, name);
  mkdirSync(paths.voices, { recursive: true });
  const journalPath = anchorFile(paths, name, 'receipt.json');
  const script = anchorScript(voice);
  // A receipt for another description or another sample is kept aside; receipts from before samples spoke the fixed passage.
  const receipt = existsSync(journalPath) ? readJson(journalPath) : null;
  if (receipt && (receipt.design !== String(voice.design) || (receipt.script ?? ANCHOR_SCRIPT) !== script)) renameSync(journalPath, `${journalPath}.${Date.now()}.old`);
  log.step(`Designing the voice "${name}" once: ${String(voice.design).slice(0, 80)}${String(voice.design).length > 80 ? '…' : ''}`);
  const request = { positivePrompt: script, language, outputFormat: 'wav', modelId: SPEECH_MODELS.design, instruct: String(voice.design) };
  const { bytes } = await renderAudio({ session, journalPath, request, record: { voice: name, design: String(voice.design), script, anchor: true }, contentType: 'audio/wav', say: text => log.dim(text) });
  writeBytes(files.wav, bytes);
  const seconds = (await probe(files.wav)).seconds;
  const [min, max] = SPEECH_LIMITS.referenceSeconds;
  if (!(seconds >= min && seconds <= max)) throw new Error(`the designed sample is ${seconds.toFixed(1)} s; cloning needs ${min}–${max} s. ${voice.sample ? 'Make the voice\'s sample about 15 seconds of speech and run narrate again' : 'Run narrate again to design it again'}`);
  writeJson(files.json, { design: String(voice.design), script, sha256: sha256File(files.wav), seconds: +seconds.toFixed(2), madeAt: new Date().toISOString() });
  log.ok(`The voice "${name}" → ${shown(files.wav)} (${seconds.toFixed(1)} s). Every place is cloned from it; listen to it first.`);
}

export async function run(argv) {
  const { values, world } = parse(argv, { only: { type: 'string', multiple: true }, retake: { type: 'string', multiple: true } });
  const id = resolveWorldId(world);
  const { plan, paths } = readPlan(id);
  const base = worldPath(paths, paths.audio, 'narration');
  mkdirSync(base, { recursive: true });
  const wanted = new Set([...(values.only ?? []), ...(values.retake ?? [])]);
  const spoken = [...plan.places.filter(p => (p.narration?.lines ?? []).length), ...revealSpeech(plan)];
  const places = spoken.filter(p => !wanted.size || wanted.has(p.id));
  for (const name of wanted) if (!places.some(p => p.id === name)) throw new Error(`"${name}" is not a place with narration lines, or an object with a reveal line`);

  const todo = [];
  for (const place of places) {
    const dir = place.reveal ? worldPath(paths, base, 'reveals') : base;
    const journalPath = worldPath(paths, dir, `${place.id}.json`);
    if (values.retake?.includes(place.id) && existsSync(journalPath)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      // A conversation's parts (one take per speaker) are taken again with it.
      const parts = readdirSync(dir).map(name => /^(.+\.part-\d+)\.json$/.exec(name)?.[1]).filter(stem => stem?.startsWith(`${place.id}.part-`));
      for (const stem of [place.id, ...parts]) for (const ext of ['json', 'raw.wav', 'mp3']) {
        const file = worldPath(paths, dir, `${stem}.${ext}`);
        if (existsSync(file)) renameSync(file, worldPath(paths, dir, `${stem}.${stamp}.${ext === 'json' ? 'json.old' : ext}`));
      }
    }
    const journal = existsSync(journalPath) ? readJson(journalPath) : null;
    if (journal?.status === 'completed' && journal.mp3) continue;
    todo.push(place);
  }
  if (!todo.length) {
    log.ok('Every place with narration is already spoken.');
    log.next(nextStep(id));
    return 0;
  }
  // Check every existing recording before making any new samples.
  for (const place of todo) for (const run of voiceRuns(place)) voiceRequest(plan, paths, runPlace(place, run), { quote: true });
  const session = await connect({ worldDir: paths.dir });
  let failures = 0;
  try {
    log.info(`Signed in as ${session.username} · ${describeBilling(session.billing)}`);
    // A designed voice is designed once, then cloned in every place: the same narrator throughout.
    const designed = [...new Set(todo.flatMap(p => voiceRuns(p).map(run => run.voice)).filter(name => plan.voices?.[name]?.design))];
    for (const name of designed) {
      const voice = plan.voices[name];
      if (!designedAnchor(paths, name, voice)) await makeAnchor({ session, paths, name, voice, language: voice.language ?? plan.language ?? 'auto' });
    }
    for (const place of todo) {
      try {
        const dir = place.reveal ? worldPath(paths, base, 'reveals') : base;
        mkdirSync(dir, { recursive: true });
        await narratePlace({ session, plan, paths, place, dir });
      } catch (error) {
        failures++;
        log.fail(`${place.id}: ${error.message}`);
      }
    }
  } finally {
    session.close();
  }
  if (failures) return 1;
  log.info('Listen to each one before you build: the voice, the words, the ending.');
  log.next(nextStep(id));
  return 0;
}

/** What to send for this place's voice. Throws if the voice is not usable. */
/** `quote: true` prices a designed voice that has no sample yet (the sample itself is priced separately, once). */
export function voiceRequest(plan, paths, place, { quote = false } = {}) {
  const name = place.narration.voice;
  const voice = name ? plan.voices?.[name] : null;
  if (name && !voice) throw new Error(`${place.id}: voice "${name}" is not in voices:`);
  const lines = place.narration.lines.map(lineText);
  const script = lines.join(' ');
  if (script.length > SPEECH_LIMITS.script) throw new Error(`${place.id}: ${script.length} characters; one take holds ${SPEECH_LIMITS.script}`);
  const language = voice?.language ?? plan.language ?? 'auto';
  const base = { positivePrompt: script, language, outputFormat: 'wav' };
  if (!voice || voice.studio) {
    const speaker = voice?.studio ?? 'serena';
    if (!STUDIO_VOICES.includes(speaker)) throw new Error(`${place.id}: studio voice "${speaker}" is not one of ${STUDIO_VOICES.join(', ')}`);
    return { mode: 'studio', lines, request: { ...base, modelId: SPEECH_MODELS.studio, speaker, ...(voice?.style ? { instruct: String(voice.style).slice(0, SPEECH_LIMITS.instruct) } : {}) } };
  }
  if (voice.design) {
    if (String(voice.design).length > SPEECH_LIMITS.instruct) throw new Error(`${place.id}: the voice description is limited to ${SPEECH_LIMITS.instruct} characters`);
    const anchor = designedAnchor(paths, name, voice);
    if (!anchor && quote) return { mode: 'designed', lines, needsSample: name, request: { ...base, modelId: SPEECH_MODELS.clone } };
    if (!anchor) throw new Error(`${place.id}: the voice "${name}" has no designed sample yet (narrate makes it first)`);
    return { mode: 'designed', lines, reference: anchor.file, request: { ...base, modelId: SPEECH_MODELS.clone, referenceText: anchor.transcript } };
  }
  if (voice.clone) {
    const file = worldFile(paths, voice.clone, `voices.${name}.clone`);
    if (!existsSync(file)) throw new Error(`${place.id}: the recording ${voice.clone} is missing (put it in ${shown(paths.voices)}/)`);
    if (!voice.transcript) throw new Error(`${place.id}: voice "${name}" needs the transcript of its recording (what it says, word for word)`);
    if (String(voice.transcript).length > SPEECH_LIMITS.transcript) throw new Error(`${place.id}: the transcript is limited to ${SPEECH_LIMITS.transcript} characters`);
    return { mode: 'clone', lines, reference: file, request: { ...base, modelId: SPEECH_MODELS.clone, referenceText: String(voice.transcript) } };
  }
  throw new Error(`${place.id}: voice "${name}" needs clone + transcript, design, or studio`);
}

/** The recording a voice is cloned from. A conversation takes any length: the speech model trims a long one itself. */
async function attachRecording(request, reference, { anyLength = false } = {}) {
  if (!reference) return null;
  const { seconds, audioChannels } = await probe(reference);
  if (!audioChannels) throw new Error(`${shown(reference)} is not a sound recording`);
  const [min, max] = SPEECH_LIMITS.referenceSeconds;
  if (!anyLength && !(seconds >= min && seconds <= max)) throw new Error(`the recording is ${seconds.toFixed(1)} s; cloning takes ${min}–${max} s of clean speech`);
  request.referenceAudio = readFileSync(reference);
  return sha256(request.referenceAudio);
}

export async function narratePlace({ session, plan, paths, place, dir }) {
  const runs = voiceRuns(place);
  if (runs.length > 1) return narrateConversation({ session, plan, paths, place, dir, runs });
  const journalPath = worldPath(paths, dir, `${place.id}.json`);
  const { mode, lines, reference, request } = voiceRequest(plan, paths, place);
  const referenceSha256 = await attachRecording(request, reference);
  const quote = await speechQuote(session, request).catch(() => null);
  log.step(`${place.id}: ${mode} voice, ${request.positivePrompt.length} characters${quote ? ` · about ${quote}` : ''}`);
  const record = { place: place.id, voice: place.narration.voice ?? null, mode, text: request.positivePrompt, lines,
    language: request.language, ...(referenceSha256 ? { reference: shown(reference), referenceSha256 } : {}),
    account: session.username };
  const { journal, bytes } = await renderAudio({ session, journalPath, request, record, contentType: 'audio/wav', say: text => log.dim(text) });

  const raw = worldPath(paths, dir, `${place.id}.raw.wav`);
  writeBytes(raw, bytes);
  const pcm = await samples(raw);
  const seconds = pcm.length / 24000;
  const end = ending(pcm);
  const timing = lineTimes(lines, pauses(pcm), seconds);
  const speaker = place.narration.speaker ?? plan.voices?.[place.narration.voice]?.label;
  const mp3 = worldPath(paths, dir, `${place.id}.mp3`);
  await levelAudio(raw, mp3, { lufs: NARRATION_LUFS, truePeak: -1.5, bitrate: '96k', mono: true, sampleRate: 24000 });
  const heard = await loudness(mp3);
  writeJson(journalPath, {
    ...journal,
    mp3: `${place.id}.mp3`,
    sha256: sha256File(mp3),
    seconds: +seconds.toFixed(3),
    split: timing.split,
    lines: timing.lines.map(line => (speaker ? { ...line, speaker } : line)),
    ending: end,
    loudness: heard,
  });
  log.ok(`${place.id}: ${seconds.toFixed(1)} s, ${lines.length} line(s) timed by ${timing.split}, ${heard.lufs} LUFS → ${shown(mp3)}`);
  if (!end.clean) log.warn(`${place.id}: the ending may be clipped (${end.tailMs} ms of silence after the last sound). Listen; re-take with: node world narrate --retake ${place.id}`);
  if (timing.split === 'length') log.warn(`${place.id}: the pauses do not fall between the lines, so the subtitles are timed by length. Listen, or re-take.`);
}

/** A line's words: "text" in the place's voice, or { voice, text } in another. */
export const lineText = line => String(line !== null && typeof line === 'object' ? line.text ?? '' : line);

/**
 * A place's lines as runs of one voice each, in order: "text" lines in the
 * place's voice, { voice, text } lines in their own. One run is a monologue;
 * more are a conversation (a call, an exchange), spoken one take per run.
 */
export function voiceRuns(place) {
  const runs = [];
  for (const line of place.narration?.lines ?? []) {
    const voice = (line !== null && typeof line === 'object' && line.voice) || place.narration.voice;
    const last = runs.at(-1);
    if (last && last.voice === voice) last.lines.push(lineText(line));
    else runs.push({ voice, lines: [lineText(line)] });
  }
  return runs;
}

/** One run of a conversation as a place of its own, for voiceRequest. */
const runPlace = (place, run, part) => ({ ...place, ...(part ? { id: `${place.id}.part-${part}` } : {}), narration: { ...place.narration, voice: run.voice, lines: run.lines } });

/** The pause between two speakers in a conversation, in seconds. */
export const TURN_GAP = 0.35;

/**
 * The parts of a conversation on one timeline: each part's timed lines moved
 * to where it starts (the parts before it plus a TURN_GAP each), with its speaker.
 */
export function joinParts(parts, gap = TURN_GAP) {
  const lines = [];
  let at = 0;
  for (const [index, part] of parts.entries()) {
    for (const line of part.lines) lines.push({ ...line, start: +(line.start + at).toFixed(3), end: +(line.end + at).toFixed(3), ...(part.speaker ? { speaker: part.speaker } : {}) });
    at += part.seconds + (index < parts.length - 1 ? gap : 0);
  }
  return { lines, seconds: +at.toFixed(3) };
}

/**
 * A place whose lines change voice (a phone call, an exchange): each run of one
 * voice is spoken as its own take (in that voice, cloned or designed once, as
 * any place), then the takes are joined with a short pause between speakers
 * into the place's one narration, every line timed and captioned with its speaker.
 */
async function narrateConversation({ session, plan, paths, place, dir, runs }) {
  const parts = [];
  for (const [index, run] of runs.entries()) {
    const part = runPlace(place, run, index + 1);
    const journalPath = worldPath(paths, dir, `${part.id}.json`);
    const raw = worldPath(paths, dir, `${part.id}.raw.wav`);
    const done = existsSync(journalPath) ? readJson(journalPath) : null;
    if (!(done?.status === 'completed' && existsSync(raw) && sha256File(raw) === done.rawSha256)) {
      const { mode, lines, reference, request } = voiceRequest(plan, paths, part);
      const referenceSha256 = await attachRecording(request, reference, { anyLength: true });
      log.step(`${place.id}, part ${index + 1} of ${runs.length}: ${run.voice}, ${mode} voice, ${request.positivePrompt.length} characters`);
      const { bytes } = await renderAudio({ session, journalPath, request, contentType: 'audio/wav', say: text => log.dim(text),
        record: { place: place.id, part: index + 1, voice: run.voice, mode, text: request.positivePrompt, lines, language: request.language,
          ...(referenceSha256 ? { reference: shown(reference), referenceSha256 } : {}), account: session.username } });
      writeBytes(raw, bytes);
    }
    const pcm = await samples(raw);
    const seconds = pcm.length / 24000;
    const speaker = plan.voices?.[run.voice]?.label ?? (run.voice === place.narration.voice ? place.narration.speaker : undefined);
    parts.push({ voice: run.voice, speaker, raw, seconds, end: ending(pcm), ...lineTimes(run.lines, pauses(pcm), seconds) });
  }
  // One take: the parts in order, a breath between speakers.
  const joined = worldPath(paths, dir, `${place.id}.raw.wav`);
  const chain = parts.map((part, i) => `[${i}:a]aresample=24000,aformat=sample_fmts=s16:channel_layouts=mono${i < parts.length - 1 ? `,apad=pad_dur=${TURN_GAP}` : ''}[a${i}]`);
  await ffmpeg([...parts.flatMap(part => ['-i', part.raw]), '-filter_complex', `${chain.join(';')};${parts.map((_, i) => `[a${i}]`).join('')}concat=n=${parts.length}:v=0:a=1[out]`, '-map', '[out]', joined]);
  const timeline = joinParts(parts);
  const mp3 = worldPath(paths, dir, `${place.id}.mp3`);
  await levelAudio(joined, mp3, { lufs: NARRATION_LUFS, truePeak: -1.5, bitrate: '96k', mono: true, sampleRate: 24000 });
  const heard = await loudness(mp3);
  writeJson(worldPath(paths, dir, `${place.id}.json`), {
    place: place.id, mode: 'conversation', voices: runs.map(run => run.voice), status: 'completed', completedAt: new Date().toISOString(),
    parts: parts.map((part, i) => ({ voice: part.voice, journal: `${place.id}.part-${i + 1}.json`, seconds: +part.seconds.toFixed(3), split: part.split, ending: part.end })),
    mp3: `${place.id}.mp3`, sha256: sha256File(mp3), seconds: timeline.seconds,
    split: parts.every(part => part.split === 'pauses') ? 'pauses' : 'length', lines: timeline.lines, ending: parts.at(-1).end, loudness: heard,
  });
  log.ok(`${place.id}: a conversation in ${runs.length} parts, ${timeline.seconds.toFixed(1)} s, ${timeline.lines.length} line(s), ${heard.lufs} LUFS → ${shown(mp3)}`);
  for (const [i, part] of parts.entries()) {
    if (!part.end.clean) log.warn(`${place.id}, part ${i + 1} (${part.voice}): the ending may be clipped. Listen; re-take with: node world narrate --retake ${place.id}`);
    if (part.split === 'length') log.warn(`${place.id}, part ${i + 1} (${part.voice}): the pauses do not fall between the lines, so its subtitles are timed by length. Listen, or re-take.`);
  }
}

/** What one place's narration take costs: { usd, token }, priced by billable characters via the SDK. */
export async function speechEstimate(session, request) {
  const { client, billing } = session;
  const quote = await client.projects.estimateAudioCost({
    tokenType: billing.tokenType,
    model: request.modelId,
    duration: 30,
    steps: 1,
    numberOfMedia: 1,
    characters: Math.max(1, request.positivePrompt.length),
    network: 'fast',
    billingMode: billing.mode,
  });
  return { usd: Number(quote.usd), token: Number(quote.token ?? quote[billing.tokenType]) };
}

async function speechQuote(session, request) {
  const { usd, token } = await speechEstimate(session, request);
  return session.billing.mode === 'subscription' ? `$${usd.toFixed(3)} of plan value` : `$${usd.toFixed(3)} (${token.toFixed(2)} ${session.billing.tokenType})`;
}
