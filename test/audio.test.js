import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { ending } from '../cli/lib/audio.js';
import { ffmpeg } from '../cli/lib/media.js';
import { ANCHOR_SCRIPT, anchorFiles, anchorScript, designedAnchor, makeAnchor, narratePlace, voiceRequest } from '../cli/commands/narrate.js';
import { pathsAt, tempDir } from './helpers.js';

const RATE = 24000;
/** A 220 Hz tone whose level (dBFS) follows `levels`, one value per 10 ms step. */
function tone(levels) {
  const frame = RATE / 100;
  const pcm = new Int16Array(levels.length * frame);
  levels.forEach((db, step) => {
    const amp = db === null ? 0 : 32767 * 10 ** (db / 20) * Math.SQRT2;
    for (let i = 0; i < frame; i++) {
      const n = step * frame + i;
      pcm[n] = Math.round(Math.max(-32768, Math.min(32767, amp * Math.sin((2 * Math.PI * 220 * n) / RATE))));
    }
  });
  return pcm;
}
const speech = seconds => Array(seconds * 100).fill(-18);

test('a take whose voice fades away over ~150 ms ends cleanly, even with little silence after', () => {
  // The shape Qwen3-TTS gave both canary takes on 2026-09-29: -20 dB fading to -80 dB over 15 steps.
  const fade = [-20, -22, -24, -26, -29, -31, -34, -37, -39, -43, -46, -49, -52, -57, -64, -72, -80, -82];
  const result = ending(tone([...speech(2), ...fade, ...Array(2).fill(null)]));
  assert.equal(result.clean, true, JSON.stringify(result));
});

test('a voice that drops to nothing in one step is clipped', () => {
  const result = ending(tone([...speech(2), -18, -18, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null]));
  assert.equal(result.clean, false);
});

test('a take that ends while the voice is still sounding is clipped', () => {
  const result = ending(tone(speech(2)));
  assert.equal(result.clean, false);
});

test('a place whose lines change voice is a conversation: one run per speaker, joined on one timeline', async () => {
  const { joinParts, lineText, voiceRuns, TURN_GAP } = await import('../cli/commands/narrate.js');
  const place = { narration: { voice: 'caller', lines: ['You took the pill.', 'Listen to me.', { voice: 'hero', text: 'Who is this?' }, { voice: 'caller', text: 'A friend.' }] } };
  assert.deepEqual(voiceRuns(place), [
    { voice: 'caller', lines: ['You took the pill.', 'Listen to me.'] },
    { voice: 'hero', lines: ['Who is this?'] },
    { voice: 'caller', lines: ['A friend.'] },
  ]);
  assert.equal(voiceRuns({ narration: { voice: 'narrator', lines: ['One.', 'Two.'] } }).length, 1, 'a monologue stays one take');
  assert.equal(lineText({ voice: 'x', text: 'Hi.' }), 'Hi.');
  const timeline = joinParts([
    { speaker: 'Caller', seconds: 3, lines: [{ text: 'a', start: 0.1, end: 1.4 }, { text: 'b', start: 1.6, end: 2.9 }] },
    { speaker: 'Hero', seconds: 1, lines: [{ text: 'c', start: 0.05, end: 0.9 }] },
  ]);
  assert.deepEqual(timeline.lines.map(l => [l.speaker, l.start]), [['Caller', 0.1], ['Caller', 1.6], ['Hero', +(3 + TURN_GAP + 0.05).toFixed(3)]]);
  assert.equal(timeline.seconds, +(3 + TURN_GAP + 1).toFixed(3));
});

test('a designed voice is designed on its own sample; a voice without one keeps the passage it was designed on', async () => {
  const paths = pathsAt(tempDir('anchor'));
  mkdirSync(paths.voices, { recursive: true });
  const design = 'A man in his sixties, low and hoarse, close to the microphone.';
  const sample = 'You found the letter. Good. Now put it back where it was, and walk out the way you came in, slowly, before the lamp burns down.';
  // A voice designed before samples existed: its recording and the fixed passage it spoke.
  const files = anchorFiles(paths, 'keeper');
  writeFileSync(files.wav, 'wav');
  writeFileSync(files.json, JSON.stringify({ design, script: ANCHOR_SCRIPT }));
  assert.equal(anchorScript({ design }), ANCHOR_SCRIPT);
  assert.deepEqual(designedAnchor(paths, 'keeper', { design }), { file: files.wav, transcript: ANCHOR_SCRIPT }, 'an existing voice is never designed again');
  const plan = { voices: { keeper: { design } } };
  const place = { id: 'cellar', narration: { voice: 'keeper', lines: ['The door locks behind you.'] } };
  assert.equal(voiceRequest(plan, paths, place).request.referenceText, ANCHOR_SCRIPT);
  // Giving it a sample is the opt-in: the next narrate designs it again, on those words.
  assert.equal(anchorScript({ design, sample: `  ${sample}\n` }), sample);
  assert.equal(designedAnchor(paths, 'keeper', { design, sample }), null);
  writeFileSync(files.json, JSON.stringify({ design, script: sample }));
  assert.equal(designedAnchor(paths, 'keeper', { design, sample }).transcript, sample);
  assert.equal(voiceRequest({ voices: { keeper: { design, sample } } }, paths, place).request.referenceText, sample, 'every line is cloned from the in-character recording');
});

test('a designed voice keeps the name it has in the plan', { skip: sep === '\\' && 'Windows has no such names' }, async () => {
  const paths = pathsAt(tempDir('voice-name'));
  const voice = { design: 'A calm woman.' };
  const session = { username: 'you', billing: { mode: 'tokens', tokenType: 'spark' }, client: { projects: { create: async () => { throw new Error('stop here'); } } } };
  for (const name of ['Anna: old', 'sea\\side']) {
    await assert.rejects(makeAnchor({ session, paths, name, voice, language: 'auto' }), /stop here/);
    assert.ok(existsSync(join(paths.voices, `${name}.designed.receipt.json`)));
    const files = anchorFiles(paths, name);
    writeFileSync(files.wav, 'wav');
    writeFileSync(files.json, JSON.stringify({ design: voice.design, script: ANCHOR_SCRIPT }));
    assert.equal(designedAnchor(paths, name, voice).file, join(paths.voices, `${name}.designed.wav`));
  }
  assert.throws(() => anchorFiles(paths, '../../guide'), /outside worlds\/test\//);
});

test('solo, conversation and quote use recordings from this world', async () => {
  const paths = pathsAt(tempDir('voice-folder'));
  const other = tempDir('voice-source');
  mkdirSync(paths.voices);
  const voice = { design: 'A quiet voice.' };
  const meta = JSON.stringify({ design: voice.design, script: anchorScript(voice) });
  const plan = { voices: { guide: voice, second: { studio: 'serena' } } };
  const place = { id: 'road', narration: { voice: 'guide', lines: ['This way.'] } };
  const files = anchorFiles(paths, 'guide');
  writeFileSync(files.json, meta);
  writeFileSync(join(other, 'guide.wav'), 'sample');
  symlinkSync(join(other, 'guide.wav'), files.wav);
  assert.throws(() => voiceRequest(plan, paths, place, { quote: true }), /outside/);
  const dir = join(paths.audio, 'narration');
  await assert.rejects(narratePlace({ paths, plan, place, dir }), /outside/);
  place.narration.lines.push({ voice: 'second', text: 'Here?' });
  await assert.rejects(narratePlace({ paths, plan, place, dir }), /outside/);

  // A recording may sit anywhere in the world's folder.
  const recordings = join(paths.dir, 'recordings');
  mkdirSync(recordings);
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=440', '-t', '1', join(recordings, 'me.wav')]);
  symlinkSync(join(recordings, 'me.wav'), join(paths.voices, 'alias.wav'));
  const clone = { clone: 'recordings/me.wav', transcript: 'This way.' };
  plan.voices.alternate = clone;
  place.narration.voice = 'alternate';
  for (const file of ['recordings/me.wav', 'voices/alias.wav']) {
    clone.clone = file;
    assert.equal(voiceRequest(plan, paths, place).mode, 'clone');
  }
  clone.clone = 'voices/guide.designed.wav';
  assert.throws(() => voiceRequest(plan, paths, place), /outside/);
});

test('one voice needs a 3 to 30 second recording; a conversation takes any length of sound', async () => {
  const paths = pathsAt(tempDir('voice-length'));
  const dir = join(paths.audio, 'narration');
  mkdirSync(paths.voices, { recursive: true });
  const file = join(paths.voices, 'me.wav');
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=440', '-t', '1', file]);
  const plan = { voices: { me: { clone: 'voices/me.wav', transcript: 'Yes.' }, second: { studio: 'serena' } } };
  const place = { id: 'road', narration: { voice: 'me', lines: ['This way.'] } };
  const sent = [];
  const session = { username: 'you', billing: { mode: 'tokens', tokenType: 'spark' }, client: { projects: { create: async request => { sent.push(request); throw new Error('stop here'); } } } };
  await assert.rejects(narratePlace({ session, paths, plan, place, dir }), /cloning takes/);
  assert.equal(sent.length, 0);
  place.narration.lines.push({ voice: 'second', text: 'Here?' });
  await assert.rejects(narratePlace({ session, paths, plan, place, dir }), /stop here/);
  assert.ok(sent[0].referenceAudio.length > 0);
  writeFileSync(file, 'notes, not sound');
  await assert.rejects(narratePlace({ session, paths, plan, place: { ...place, id: 'gate' }, dir }));
  assert.equal(sent.length, 1);
});

test('speechEstimate uses client.projects.estimateAudioCost with billable characters, fast network, and billingMode', async () => {
  const { speechEstimate } = await import('../cli/commands/narrate.js');
  const calls = [];
  const session = {
    billing: { tokenType: 'spark', mode: 'subscription' },
    client: {
      projects: {
        estimateAudioCost: async params => {
          calls.push(params);
          return { usd: '0.012', token: '2.4' };
        },
      },
    },
  };
  const result = await speechEstimate(session, { modelId: 'qwen3_tts_customvoice', positivePrompt: 'Hello world!' });
  assert.deepEqual(result, { usd: 0.012, token: 2.4 });
  assert.deepEqual(calls, [{
    tokenType: 'spark',
    model: 'qwen3_tts_customvoice',
    duration: 30,
    steps: 1,
    numberOfMedia: 1,
    characters: 12,
    network: 'fast',
    billingMode: 'subscription',
  }]);
});
