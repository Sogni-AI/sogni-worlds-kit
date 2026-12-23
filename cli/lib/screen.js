// Automatic checks on a finished take, for the defects that get a film rejected
// on sight: a dissolve or crossfade between two pictures, a hard cut, a
// structure break (a fast camera move is only a note), a film that does not
// start or land on its stills, a frozen tail, a flash at a loop's seam,
// silence. The numbers are a screen, not a verdict — they say where to look.
// The detectors are the ones that screened The Long White Cloud's 57 films;
// each flag names the frame to inspect.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { worldFile } from './paths.js';
import sharp from 'sharp';
import { FFMPEG, run, probe } from './media.js';
import { FPS, ON_ONE_STILL } from './h3.js';
import { FILM_LUFS } from './finish.js';
import { isPartnerFilm, isSeedance } from './seedance.js';

export const W = 96;
/** Below this whole-film reach (mean grey change from the first frame, 0–255) a loop barely moves. */
export const LOOP_REACH = 3.5;
/** Below this, little happens in a moment. */
export const MOMENT_REACH = 5;
export const H = 64;
const PIXELS = W * H;

/** Every frame of a video as W×H greyscale bytes. */
export async function greyFrames(video, width = W, height = H) {
  const bytes = await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', video, '-vf', `scale=${width}:${height}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-']);
  const size = width * height;
  const count = Math.floor(bytes.length / size);
  return Array.from({ length: count }, (_, i) => bytes.subarray(i * size, (i + 1) * size));
}

/** A still as W×H greyscale bytes, squashed the same way as the frames. */
export async function greyStill(path, width = W, height = H) {
  return sharp(path).resize(width, height, { fit: 'fill', kernel: 'cubic' }).greyscale().raw().toBuffer();
}

export const mad = (a, b) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
};

/**
 * A picture's layout, whatever its lighting: edge strength (gradient
 * magnitude) of the picture squashed to 192×128 with its levels stretched.
 * Two photographs of one room by day and by night share it; two places do not.
 */
export async function layoutOf(path, width = 192, height = 128) {
  const grey = await sharp(path).resize(width, height, { fit: 'fill' }).greyscale().normalise().raw().toBuffer();
  const edges = new Float64Array(width * height);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    edges[i] = Math.hypot(grey[i + 1] - grey[i - 1], grey[i + width] - grey[i - width]);
  }
  return edges;
}

/**
 * Above this, two stills are one viewpoint (the same room at another hour, or
 * with other furniture). Measured on two one-shot worlds: such pairs scored
 * 0.60–0.73, every crossing between real places 0.11 or less.
 */
export const SAME_VIEW = 0.4;

/** Pearson correlation of two equally sized pictures (1 = the same picture). */
export function correlation(a, b) {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    num += x * y; da += x * x; db += y * y;
  }
  if (da === 0 || db === 0) return da === db ? 1 : 0;
  return num / Math.sqrt(da * db);
}

const mean = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s / a.length; };
const spread = a => { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2; return Math.sqrt(s / a.length); };
const sortedAt = (values, q) => { const s = [...values].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0; };
const time = frame => +(frame / FPS).toFixed(2);

/** 24×16 thumbnail from a W×H frame, by 4×4 box average. */
function thumb(frame) {
  const out = new Float64Array(384);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) {
    let s = 0;
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) s += frame[(y * 4 + dy) * W + x * 4 + dx];
    out[y * 24 + x] = s / 16;
  }
  return out;
}

function tile(frame, t) {
  const tx = t % 4, ty = (t - tx) / 4, out = new Float64Array(384);
  let o = 0;
  for (let y = ty * 16; y < ty * 16 + 16; y++) for (let x = tx * 24; x < tx * 24 + 24; x++) out[o++] = frame[y * W + x];
  return out;
}

/**
 * The motion checks, on W×H grey frames. `stills` (optional) are the grey
 * first and last stills, for the endpoint match and the two-picture blend.
 */
export function analyseFrames(frames, { kind = 'crossing', from = null, to = null } = {}) {
  const n = frames.length;
  const flags = [];
  const metrics = { frames: n };
  if (n < 8) {
    flags.push({ code: 'too-short', severity: 'error', message: `Only ${n} frames decoded` });
    return { flags, metrics };
  }

  // Step size between neighbouring frames.
  const step = [];
  for (let i = 1; i < n; i++) step.push(mad(frames[i - 1], frames[i]));
  const median = sortedAt(step, 0.5), p90 = sortedAt(step, 0.9);
  Object.assign(metrics, { medianStep: +median.toFixed(2), p90Step: +p90.toFixed(2), maxStep: +Math.max(...step).toFixed(2) });

  // Hard cut: one jump far above the clip's own motion and above its neighbourhood
  // (fast motion elsewhere — a bird's wings — raises the clip-wide level).
  const localMedian = i => sortedAt([...step.slice(Math.max(0, i - 6), i), ...step.slice(i + 1, i + 7)], 0.5) || median;
  for (let i = 0; i < step.length; i++) {
    const d = step[i], local = localMedian(i);
    if (d > 12 && (d > Math.max(6 * median, 3 * p90) || d > 4 * Math.max(local, 1))) {
      flags.push({ code: 'hard-cut', severity: 'warn', frame: i + 1, at: time(i + 1),
        message: `A jump between frames ${i} and ${i + 1} (${d.toFixed(1)} vs ${local.toFixed(1)} around it): a cut or a punch-in` });
    }
  }

  // Structure break: a frame's thumbnail stops correlating with the one before
  // while the frames around it flow (a cut hidden under motion), or drops far
  // below its neighbours. A fast pan or fly-through keeps the correlation low for
  // many frames in a row and changes smoothly: that is movement, so it is only
  // a note. Textureless thumbnails (sky, fog, black) have no structure to
  // compare; a sudden blank frame is a jump the hard-cut check sees.
  const thumbs = frames.map(thumb);
  const flow = [null];
  for (let i = 1; i < n; i++) flow.push(spread(thumbs[i - 1]) >= 4 && spread(thumbs[i]) >= 4 ? correlation(thumbs[i - 1], thumbs[i]) : null);
  const side = (a, b) => {
    const near = flow.slice(Math.max(1, a), Math.max(1, b)).filter(c => c !== null);
    return near.length ? [sortedAt(near, 0.5)] : [];
  };
  const breaks = [], fast = [];
  for (let i = 1; i < n; i++) {
    const c = flow[i];
    if (c === null || c >= 0.6) continue;
    const around = [...side(i - 3, i), ...side(i + 1, i + 4)];
    if (!around.length) continue;
    if (Math.min(...around) >= 0.75 || (c < 0.2 && c < Math.max(...around) - 0.4)) breaks.push({ frame: i, c });
    else fast.push(i);
  }
  for (const b of breaks.slice(0, 6)) {
    flags.push({ code: 'structure-break', severity: 'warn', frame: b.frame, at: time(b.frame),
      message: `The picture changes structure at frame ${b.frame} (correlation ${b.c.toFixed(2)}) while the frames around it flow: a cut or a punch-in` });
  }
  if (breaks.length > 6) flags.push({ code: 'structure-break', severity: 'warn', message: `${breaks.length - 6} more structure breaks` });
  // One note per stretch: moments of fast movement less than a second apart are one move.
  for (const [a, b] of mergeRanges(fast.map(i => [i, i + FPS]))) {
    const end = b - FPS;
    flags.push({ code: 'fast-motion', severity: 'note', frame: Math.round((a + end) / 2), at: time(Math.round((a + end) / 2)),
      message: `Fast movement from ${time(a)} s to ${time(end)} s: the picture changes a lot from frame to frame, but smoothly — a fast camera move, not a cut. Watch it at full size for smearing or a hidden cut.` });
  }

  // Dissolve, whole frame: over 24 frames the picture tracks the straight line
  // between the window's ends — a blend, not a move.
  const dissolves = [];
  for (let a = 0; a + 24 < n; a += 6) {
    const A = frames[a], B = frames[a + 24];
    const ends = mad(A, B);
    if (ends < 8) continue;
    let residual = 0, count = 0;
    for (let k = 4; k < 20; k += 4) {
      const f = frames[a + k], t = k / 24;
      let s = 0;
      for (let i = 0; i < PIXELS; i++) s += Math.abs(f[i] - ((1 - t) * A[i] + t * B[i]));
      residual += s / PIXELS; count++;
    }
    residual /= count;
    if (residual < 0.18 * ends && residual < 4) dissolves.push({ from: a, to: a + 24 });
  }
  // Crossfade by region: each of 16 tiles fitted as a blend of the window's end
  // frames; flag when 6+ changing tiles blend (a white-out into cloud also reads so).
  const blends = [];
  const tiles = frames.map(frame => Array.from({ length: 16 }, (_, t) => tile(frame, t)));
  for (const span of [16, 24, 36]) {
    for (let a = 0; a + span < n; a += 4) {
      let blended = 0, changing = 0;
      for (let t = 0; t < 16; t++) {
        const A = tiles[a][t], B = tiles[a + span][t];
        let ends = 0;
        for (let q = 0; q < 384; q++) ends += Math.abs(B[q] - A[q]);
        ends /= 384;
        if (ends <= 25) continue;
        changing++;
        let res = 0, c = 0;
        for (let k = 2; k < span - 1; k += 2) {
          const X = tiles[a + k][t];
          let num = 0, den = 0;
          for (let q = 0; q < 384; q++) { const d = B[q] - A[q]; num += (X[q] - A[q]) * d; den += d * d; }
          const alpha = Math.min(1, Math.max(0, num / (den + 1e-6)));
          let r = 0;
          for (let q = 0; q < 384; q++) r += Math.abs(X[q] - A[q] - alpha * (B[q] - A[q]));
          res += r / 384; c++;
        }
        if (res / c / ends < 0.07) blended++;
      }
      if (changing >= 3 && blended >= 6) blends.push({ from: a, to: a + span });
    }
  }
  // Two-picture blend (crossings, and a reveal and the film back from it): middle frames that are a mix of the first and
  // last stills, the mix sliding from one to the other.
  const stillBlend = [];
  if (!ON_ONE_STILL.has(kind) && from && to && mad(from, to) > 12) {
    let run = [];
    for (let i = Math.floor(n * 0.1); i < Math.ceil(n * 0.9); i++) {
      const f = frames[i];
      let num = 0, den = 0;
      for (let q = 0; q < PIXELS; q++) { const d = to[q] - from[q]; num += (f[q] - from[q]) * d; den += d * d; }
      const alpha = num / (den + 1e-6);
      let r = 0;
      for (let q = 0; q < PIXELS; q++) r += Math.abs(f[q] - from[q] - alpha * (to[q] - from[q]));
      r /= PIXELS;
      const blend = alpha > 0.15 && alpha < 0.85 && r < 0.25 * mad(from, to) && r < 6;
      if (blend) run.push(i);
      else { if (run.length >= 6) stillBlend.push([run[0], run.at(-1)]); run = []; }
    }
    if (run.length >= 6) stillBlend.push([run[0], run.at(-1)]);
  }
  const merged = mergeRanges([...dissolves.map(d => [d.from, d.to]), ...blends.map(b => [b.from, b.to]), ...stillBlend]);
  for (const [a, b] of merged) {
    flags.push({ code: 'dissolve', severity: 'warn', frame: Math.round((a + b) / 2), at: time(Math.round((a + b) / 2)),
      message: `Frames ${a}–${b} (${time(a)}–${time(b)} s) look like one picture blending into another: a dissolve or crossfade — or a white-out into cloud or spray. Look at them.` });
  }

  // Frozen tail: the last frames stop moving.
  let still = 0;
  for (let i = step.length - 1; i >= 0 && step[i] < 0.6; i--) still++;
  metrics.stillTailSeconds = time(still);
  // How far the picture ever gets from its first frame, over the whole film. A
  // single nudge (the landing on a pinned last frame, a jump at frame 1) resets
  // a count of still frames, but not this. Measured on two one-shot worlds:
  // loops judged dead stayed under 3, living ones reached 8 to 31; moments in
  // which a device only lit up stayed under 4.3, moments where something
  // happened reached 8 or more (a thin shower of rain reached only 3.1, so this
  // says where to look, never what to decide).
  const reach = frames.reduce((most, frame) => Math.max(most, mad(frame, frames[0])), 0);
  metrics.reach = +reach.toFixed(2);
  let littleHappens = false;
  if (kind === 'loop') {
    // A living photograph holds its camera still on purpose, so a still tail is
    // not a stall. What matters is whether the picture moves at all: loops were
    // rejected as "way too subtle" when only one small thing moved.
    if (still >= step.length - 1 || reach < LOOP_REACH) {
      flags.push({ code: 'barely-moves', severity: 'warn', frame: 0, at: 0,
        message: 'Almost nothing moves at screening size. Subtle motion (cloud, water, breath) can still be there: watch it at full size and check the whole picture feels alive.' });
    }
  } else if (kind === 'moment' && reach < MOMENT_REACH) {
    littleHappens = true;
    flags.push({ code: 'little-happens', severity: 'warn', frame: Math.round(n / 2), at: time(Math.round(n / 2)),
      message: `Across the whole film the picture stays close to its first frame (reach ${reach.toFixed(1)}): look at it at full size and ask what the visitor sees happen. A light, a screen or a glow coming on and going off again is not a payoff; a moment shows something take place (docs/directing-films.md › Every click pays off)` });
  }
  if (kind !== 'loop' && !littleHappens && still >= Math.round(1.5 * FPS)) {
    flags.push({ code: 'frozen-tail', severity: 'warn', frame: n - still, at: time(n - still),
      message: `The last ${time(still)} s barely move: the film stalls before it lands` });
  }

  // Brightness flash at a loop's seam: a jump in overall brightness in the
  // first or last half second that the rest of the clip does not have.
  const lum = frames.map(mean);
  const dl = lum.slice(1).map((v, i) => Math.abs(v - lum[i]));
  const typical = sortedAt(dl, 0.5);
  const edge = Math.min(12, Math.floor(dl.length / 4));
  const seam = [...dl.slice(0, edge).map((d, i) => [d, i + 1]), ...dl.slice(-edge).map((d, i) => [d, dl.length - edge + i + 1])];
  const [worst, at] = seam.reduce((best, x) => (x[0] > best[0] ? x : best), [0, 0]);
  metrics.seamBrightnessJump = +worst.toFixed(2);
  if (ON_ONE_STILL.has(kind) && worst > Math.max(3, 5 * typical)) {
    flags.push({ code: 'seam-flash', severity: 'warn', frame: at, at: time(at),
      message: `Brightness jumps by ${worst.toFixed(1)} at frame ${at}, near the loop's seam: it will flicker every time it loops` });
  }

  // Endpoints: the film must start on its first still and land on its last.
  if (from) {
    const c = correlation(frames[0], from);
    metrics.firstFrameMatch = +c.toFixed(3);
    if (c < 0.9) flags.push({ code: 'start-mismatch', severity: c < 0.7 ? 'error' : 'warn', frame: 0, at: 0,
      message: `The first frame matches its still at ${c.toFixed(2)} (expect > 0.9)` });
  }
  if (to) {
    const c = correlation(frames[n - 1], to);
    metrics.lastFrameMatch = +c.toFixed(3);
    if (c < 0.9) flags.push({ code: 'end-mismatch', severity: c < 0.7 ? 'error' : 'warn', frame: n - 1, at: time(n - 1),
      message: `The last frame matches its still at ${c.toFixed(2)} (expect > 0.9)` });
  }
  return { flags, metrics };
}

/**
 * How far a film that starts and ends on one still may zoom (a fraction of its
 * size) and slide (a fraction of the frame), for longer than a moment, by the
 * camera its plan chose. A zoom is never right there: whatever pushes in has
 * to pull back out to land, and that yo-yo is what gets such a film rejected.
 * Measured on real takes: the push-ins people rejected held 8–26% for 2 s or
 * more; 22 approved loops never held more than 3% past a single sample.
 */
export const CAMERA_LIMIT = Object.freeze({ zoom: 0.04, shift: 0.03 });
/** Frames between camera samples, and how many reliable samples in a row make a move rather than a wobble (a second). */
const CAMERA_STEP = 6, CAMERA_HOLD = 5;
/**
 * A sample counts only when the move it found matches the frame well and
 * clearly better than no move at all: a dark or featureless frame, or someone
 * walking past the lens, matches nothing well, and must not read as a move.
 */
const CAMERA_TRUST = 0.35, CAMERA_BETTER = 0.05;
/** Unsure samples in a row that mean the picture has left its own framing (1.5 s). */
const CAMERA_LOST = 6;

const edgesOf = (frame, width, height) => {
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    out[i] = Math.hypot(frame[i + 1] - frame[i - 1], frame[i + width] - frame[i - width]);
  }
  return out;
};

/** Correlation of `b` with `a` zoomed by `s` about the centre and slid by (dx, dy) pixels, over the middle of the frame. */
function warpedCorrelation(a, b, width, height, s, dx, dy) {
  const cx = (width - 1) / 2, cy = (height - 1) / 2;
  const x0 = Math.floor(width * 0.15), x1 = Math.ceil(width * 0.85), y0 = Math.floor(height * 0.15), y1 = Math.ceil(height * 0.85);
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let y = y0; y < y1; y++) {
    const sy = (y - cy - dy) / s + cy, iy = Math.floor(sy), fy = sy - iy;
    if (iy < 0 || iy >= height - 1) continue;
    for (let x = x0; x < x1; x++) {
      const sx = (x - cx - dx) / s + cx, ix = Math.floor(sx), fx = sx - ix;
      if (ix < 0 || ix >= width - 1) continue;
      const i = iy * width + ix;
      const p = (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + width] * (1 - fx) + a[i + width + 1] * fx) * fy;
      const q = b[y * width + x];
      n++; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
    }
  }
  const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return n && va > 1e-6 && vb > 1e-6 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
}

/** The best of a grid of warps; no move is always one of the candidates, and wins a tie. */
function bestWarp(a, b, width, height, scales, xs, ys) {
  let best = { r: warpedCorrelation(a, b, width, height, 1, 0, 0), s: 1, dx: 0, dy: 0 };
  for (const s of scales) for (const dx of xs) for (const dy of ys) {
    const r = warpedCorrelation(a, b, width, height, s, dx, dy);
    if (r > best.r) best = { r, s, dx, dy };
  }
  return best;
}
const steps = (from, to, by) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => +(from + i * by).toFixed(4));

/**
 * Where the camera is through the film: every quarter second, the zoom and
 * slide that best map the first frame's edges onto that frame's (edges, so a
 * lamp coming up or fog rolling in does not read as a move). Each sample's
 * search starts from the last one's answer, so a long move is followed past
 * the grid's reach; coarse on the small frames, refined on the large ones.
 * `small` is W×H, `large` 2W×2H. A move that matches no better
 * than standing still counts as no move; a sample nothing matches well
 * (darkness, someone filling the lens, a camera gone far from its framing) is
 * marked `unsure`.
 */
export function cameraPath(small, large) {
  const reach = 6; // small-frame pixels searched around the last answer
  const count = Math.min(small.length, large.length);
  if (count < 2) return [];
  const [w, h] = [W, H], [W2, H2] = [W * 2, H * 2];
  const s0 = edgesOf(small[0], w, h), l0 = edgesOf(large[0], W2, H2);
  const path = [];
  let from = { s: 1, dx: 0, dy: 0 };
  for (let t = CAMERA_STEP; t < count - 2; t += CAMERA_STEP) {
    const coarse = bestWarp(s0, edgesOf(small[t], w, h), w, h, steps(Math.max(0.5, from.s - 0.12), from.s + 0.12, 0.02),
      steps(from.dx - reach, from.dx + reach, 1), steps(from.dy - 6, from.dy + 6, 1));
    const target = edgesOf(large[t], W2, H2);
    const fine = bestWarp(l0, target, W2, H2, steps(coarse.s - 0.02, coarse.s + 0.02, 0.005),
      steps(2 * coarse.dx - 2, 2 * coarse.dx + 2, 1), steps(2 * coarse.dy - 2, 2 * coarse.dy + 2, 1));
    const still = warpedCorrelation(l0, target, W2, H2, 1, 0, 0);
    // A move that matches no better than standing still is no move; a frame nothing matches well is unsure.
    const moved = (fine.s !== 1 || fine.dx !== 0 || fine.dy !== 0) && fine.r >= still + CAMERA_BETTER;
    const r = moved ? fine.r : still;
    const sample = moved
      ? { frame: t, zoom: +(fine.s - 1).toFixed(3), shift: +Math.hypot(fine.dx / W2, fine.dy / H2).toFixed(3), r: +r.toFixed(2) }
      : { frame: t, zoom: 0, shift: 0, r: +r.toFixed(2) };
    if (r < CAMERA_TRUST) path.push({ ...sample, zoom: 0, shift: 0, unsure: true });
    else { path.push(sample); from = moved ? { s: fine.s, dx: Math.round(fine.dx / 2), dy: Math.round(fine.dy / 2) } : { s: 1, dx: 0, dy: 0 }; }
  }
  return path;
}

/**
 * A loop or a moment whose locked camera moves: a zoom of 4% or a slide of 3%, held for a second of samples the
 * measurement trusts (unsure ones neither count nor break a run). One flag
 * says what was measured and where to look; the eyes decide. `written` is the
 * film's own camera sentence, when its plan gives one instead of the locked camera.
 */
export function cameraMoves(path, { written = null } = {}) {
  const limit = CAMERA_LIMIT;
  const sure = path.filter(p => !p.unsure);
  // The longest run of trusted samples in a row that pass the test.
  const held = test => {
    let longest = [], current = [];
    for (const sample of sure) {
      current = test(sample) ? [...current, sample] : [];
      if (current.length > longest.length) longest = current;
    }
    return longest;
  };
  const zoomRun = held(p => Math.abs(p.zoom) >= limit.zoom);
  const shiftRun = held(p => p.shift >= limit.shift);
  const metrics = { cameraZoom: Math.max(0, ...sure.map(p => Math.abs(p.zoom))), cameraShift: Math.max(0, ...sure.map(p => p.shift)), cameraUnsure: path.length - sure.length };
  const zoomed = zoomRun.length >= CAMERA_HOLD, slid = shiftRun.length >= CAMERA_HOLD;
  if (!zoomed && !slid) {
    // Nothing matches the first frame for longer than a second: the camera went further than the search
    // can follow (a push-in that doubles the picture), or something fills the view. Approved loops never
    // went past 4 such samples in a row; the two rejected yo-yo moments reached 8 and 17.
    let lost = [], current = [];
    for (const sample of path) {
      current = sample.unsure ? [...current, sample] : [];
      if (current.length > lost.length) lost = current;
    }
    if (lost.length < CAMERA_LOST) return { flags: [], metrics };
    return {
      flags: [{ code: 'camera-moves', severity: 'warn', frame: lost[Math.floor(lost.length / 2)].frame, at: time(lost[Math.floor(lost.length / 2)].frame),
        message: `From ${time(lost[0].frame)} s to ${time(lost.at(-1).frame)} s the picture matches its first frame at no small zoom or slide: the camera has gone far from its framing (a big push-in), or something fills the view. Look at it at full size; ${written ? `its plan writes its own camera ("${written.slice(0, 80)}"), so check this is that move and that it is back on the still's framing by the end` : 'a locked camera keeps the frame of the still'}` }],
      metrics,
    };
  }
  const run = zoomed ? zoomRun : shiftRun;
  const peak = run.reduce((a, b) => (Math.abs(b.zoom) + b.shift > Math.abs(a.zoom) + a.shift ? b : a));
  const what = [zoomed ? `${peak.zoom > 0 ? 'pushes in' : 'pulls back'} about ${Math.round(Math.abs(peak.zoom) * 100)}%` : null,
    slid || peak.shift >= limit.shift ? `slides about ${Math.round(peak.shift * 100)}% of the frame` : null].filter(Boolean).join(' and ');
  return {
    flags: [{ code: 'camera-moves', severity: 'warn', frame: peak.frame, at: time(peak.frame),
      message: `The camera ${what} between ${time(run[0].frame)} s and ${time(run.at(-1).frame)} s and has to come back to land on the same still. Compare frame 0 with frame ${peak.frame} at full size: ${written ? `its plan writes its own camera ("${written.slice(0, 80)}"), so reject only a move that sentence does not ask for, or one that does not come back` : 'if the edges of the picture moved, it is the yo-yo a locked camera must not make'} (docs/directing-films.md › Loops)` }],
    metrics,
  };
}

/**
 * The stretches where the picture changes fastest (the structure of the frame
 * four frames before against four frames after), at least a second apart. A
 * dissolve, a fade or a hidden cut sits in one of these, often shorter than
 * the gap between contact-sheet frames: the screen shows them frame by frame.
 */
export function changeStretches(frames, count = 2) {
  const thumbs = frames.map(thumb);
  const score = frames.map((_, i) => (i < 4 || i + 4 >= frames.length ? -1 : 1 - correlation(thumbs[i - 4], thumbs[i + 4])));
  const picked = [];
  const order = score.map((value, frame) => ({ value, frame })).filter(x => x.value > 0.25).sort((a, b) => b.value - a.value);
  for (const candidate of order) {
    if (picked.length >= count) break;
    if (picked.every(p => Math.abs(p.frame - candidate.frame) >= FPS)) picked.push(candidate);
  }
  return picked.sort((a, b) => a.frame - b.frame).map(p => ({ frame: p.frame, at: time(p.frame), change: +p.value.toFixed(2) }));
}

function mergeRanges(ranges) {
  const sorted = ranges.map(r => [...r]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const range of sorted) {
    const last = out.at(-1);
    if (last && range[0] <= last[1] + 2) last[1] = Math.max(last[1], range[1]);
    else out.push(range);
  }
  return out;
}

/**
 * A first-and-last-frame Seedance film can draw everything between its pinned
 * ends a little wider than they are (about 1.3%): the picture then jumps in
 * shape right after its first frame and again just before its last, and a loop
 * breathes at every wrap. Its sign is a change of width that its height does not
 * share, which a camera move never makes. Measured on the frames next to each
 * end: four such takes stepped 0.8% to 1.2%; twenty clean Seedance takes and
 * sixty-four H3 takes stayed at or under 0.31%.
 */
export const STRETCH_STEP = 0.005;
const SW = 384, SH = 256;
const gradientOf = p => p.map((_, i) => (i === 0 ? p[1] - p[0] : i === p.length - 1 ? p[i] - p[i - 1] : (p[i + 1] - p[i - 1]) / 2));

/** The sub-pixel shift (−8 to 8 px, in 0.05 px steps) that best carries profile `a` onto `b`, by the correlation of their gradients. */
export function profileShift(a, b) {
  const ga = gradientOf(a), gb = gradientOf(b), n = ga.length;
  let best = -2, at = 0;
  for (let k = -160; k <= 160; k++) {
    const s = k / 20;
    let count = 0, sp = 0, sq = 0, spp = 0, sqq = 0, spq = 0;
    for (let x = 0; x < n; x++) {
      const src = x - s;
      if (src < 0 || src > n - 1) continue;
      const i = Math.min(n - 2, Math.floor(src)), f = src - i;
      const p = ga[i] * (1 - f) + ga[i + 1] * f, q = gb[x];
      count++; sp += p; sq += q; spp += p * p; sqq += q * q; spq += p * q;
    }
    if (count < n * 0.6) continue;
    const vp = spp - sp * sp / count, vq = sqq - sq * sq / count;
    const r = vp > 0 && vq > 0 ? (spq - sp * sq / count) / Math.sqrt(vp * vq) : -1;
    if (r > best) { best = r; at = s; }
  }
  return at;
}

/**
 * How much wider and taller frame `b` is than frame `a` (1 = the same), read
 * from where the edges in the left and right (top and bottom) quarters moved.
 * Each is read in two halves that must agree, so something moving in one part
 * of the picture is not taken for a change of size.
 */
export function frameScale(a, b, width = SW, height = SH) {
  const q = Math.floor(width / 4), qh = Math.floor(height / 4);
  const columns = (f, y0, y1, x0, x1) => { const out = new Array(x1 - x0).fill(0); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out[x - x0] += f[y * width + x]; return out; };
  const rows = (f, x0, x1, y0, y1) => { const out = new Array(y1 - y0).fill(0); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out[y - y0] += f[y * width + x]; return out; };
  const across = (y0, y1) => 1 + (profileShift(columns(a, y0, y1, width - q, width), columns(b, y0, y1, width - q, width)) - profileShift(columns(a, y0, y1, 0, q), columns(b, y0, y1, 0, q))) / (width - q);
  const down = (x0, x1) => 1 + (profileShift(rows(a, x0, x1, height - qh, height), rows(b, x0, x1, height - qh, height)) - profileShift(rows(a, x0, x1, 0, qh), rows(b, x0, x1, 0, qh))) / (height - qh);
  const agree = (p, r) => ((p - 1) * (r - 1) <= 0 ? 1 : Math.abs(p - 1) < Math.abs(r - 1) ? p : r);
  return { wider: agree(across(0, height / 2), across(height / 2, height)), taller: agree(down(0, width / 2), down(width / 2, width)) };
}

/** The change of shape between neighbouring frames at a film's two ends: the first two steps and the last six. */
export function edgeStretch(frames, width = SW, height = SH) {
  const n = frames.length;
  const pairs = [[0, 1], [1, 2], ...Array.from({ length: 6 }, (_, k) => [n - 7 + k, n - 6 + k])].filter(([i]) => i >= 0);
  const steps = pairs.map(([i, j]) => {
    const { wider, taller } = frameScale(frames[i], frames[j], width, height);
    return { frame: j, wider: +(wider - 1).toFixed(4), taller: +(taller - 1).toFixed(4), stretch: +Math.abs(wider - taller).toFixed(4) };
  });
  return { steps, worst: steps.reduce((most, step) => (step.stretch > most.stretch ? step : most), { stretch: 0 }) };
}

/** Below this a take's sound is nearly inaudible even after build levels it: worth a listen. */
export const QUIET_LUFS = -40;

/** Integrated loudness (LUFS) and true peak (dBFS) of a file's audio. */
export async function loudness(path) {
  // ffmpeg prints the ebur128 summary on stderr.
  const log = await stderrOf(FFMPEG, ['-hide_banner', '-nostats', '-nostdin', '-i', path, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-']);
  const lufs = [...log.matchAll(/I:\s+(-?[\d.]+|-inf) LUFS/g)].pop()?.[1];
  const peak = [...log.matchAll(/Peak:\s+(-?[\d.]+|-inf) dBFS/g)].pop()?.[1];
  const num = v => (v === undefined ? null : v === '-inf' ? -Infinity : Number(v));
  return { lufs: num(lufs), truePeak: num(peak) };
}

/** Run a tool and return what it wrote to stderr (where ffmpeg reports measurements). */
export function stderrOf(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', chunk => { err = (err + chunk).slice(-64000); });
    child.on('error', reject);
    child.on('close', code => (code === 0 ? resolve(err) : reject(new Error(`${command} failed (${code}): ${err.trim().split('\n').slice(-3).join(' | ')}`))));
  });
}

/**
 * A contact sheet with each frame's time. A whole take gets at least 24 frames, 6 across, and at least three a second
 * over a longer take (up to 72): eight frames hid morphs, swapped cars, missing passengers and jumps that a person saw at
 * once (Mark, 2026-11-02: "a major major major detriment to quality"). Frames given in `at` (a stretch shown frame by
 * frame, an opening strip; up to 16) keep 4 across.
 */
export const SHEET_MIN_FRAMES = 24;
export const SHEET_PER_SECOND = 3;
export function sheetFrames(count, fps = FPS) {
  const n = Math.min(count, 72, Math.max(SHEET_MIN_FRAMES, Math.ceil((count / (fps || FPS)) * SHEET_PER_SECOND)));
  return Array.from({ length: n }, (_, i) => Math.round(i * (count - 1) / Math.max(1, n - 1)));
}

export async function contactSheet(video, out, { frames, tileWidth = 480, at = null } = {}) {
  const info = await probe(video);
  const count = frames ?? info.frames;
  const picks = (at ? at.slice(0, 16) : sheetFrames(count, info.fps)).map(frame => Math.min(count - 1, Math.max(0, frame)));
  const columns = at ? 4 : 6;
  const rows = Math.ceil(picks.length / columns);
  const tileHeight = Math.round(tileWidth * info.height / Math.max(1, info.width) / 2) * 2;
  const decoded = await framesAt(video, picks, tileWidth, tileHeight);
  const images = picks.map(frame => decoded.get(frame));
  const label = (text) => Buffer.from(`<svg width="${tileWidth}" height="28" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="black" fill-opacity="0.6"/><text x="8" y="20" font-family="Helvetica, Arial, sans-serif" font-size="16" fill="white">${text}</text></svg>`);
  const composite = [];
  images.forEach((image, i) => {
    const left = (i % columns) * tileWidth, top = Math.floor(i / columns) * tileHeight;
    composite.push({ input: image, left, top });
    composite.push({ input: label(`${time(picks[i]).toFixed(2)} s · frame ${picks[i]}`), left, top });
  });
  try {
    await sharp({ create: { width: tileWidth * columns, height: tileHeight * rows, channels: 3, background: '#000' } }).composite(composite).jpeg({ quality: 85 }).toFile(out);
  } catch {
    // Text needs a font; without one, the sheet still shows the frames.
    await sharp({ create: { width: tileWidth * columns, height: tileHeight * rows, channels: 3, background: '#000' } })
      .composite(composite.filter((_, i) => i % 2 === 0)).jpeg({ quality: 85 }).toFile(out);
  }
  return picks;
}

/**
 * Several frames of a video as JPEGs, in one decode (a frame each would decode
 * the film from its start every time): a Map from frame number to image.
 */
export async function framesAt(video, frames, width, height) {
  const wanted = [...new Set(frames)].sort((a, b) => a - b);
  const scale = width ? `,scale=${width}:${height}:flags=lanczos` : '';
  const bytes = await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', video, '-vf', `select='${wanted.map(n => `eq(n\\,${n})`).join('+')}'${scale}`,
    '-fps_mode', 'vfr', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '2', '-']);
  // Split the stream at each JPEG's start-of-image marker (FF D8 FF).
  const starts = [];
  for (let i = 0; i + 2 < bytes.length; i++) if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) starts.push(i);
  const images = starts.map((start, i) => bytes.subarray(start, starts[i + 1] ?? bytes.length));
  return new Map(wanted.map((frame, i) => [frame, images[Math.min(i, images.length - 1)]]));
}

/** One frame of a video as an encoded image (JPEG), optionally resized. */
export async function frameImage(video, frame, width, height) {
  const scale = width ? `,scale=${width}:${height}:flags=lanczos` : '';
  const bytes = await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', video, '-vf', `select=eq(n\\,${frame})${scale}`, '-fps_mode', 'vfr', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '2', '-']);
  return bytes;
}

/**
 * Screen one take. `journal` is its render receipt; `fromStill`/`toStill` are
 * the canonical stills it must start and end on.
 */
export async function screenTake({ video, journal, fromStill, toStill, sheetPath, framesDir }) {
  const flags = [];
  const info = await probe(video);
  const seedance = isSeedance(journal.model);
  const partner = isPartnerFilm(journal.model);
  const expected = partner ? null : journal.width && journal.height ? { width: journal.width * 2, height: journal.height * 2 } : null;
  if (expected && (info.width !== expected.width || info.height !== expected.height)) {
    flags.push({ code: 'size', severity: 'error', message: `The film is ${info.width}×${info.height}; a two-stage render of a ${journal.width}×${journal.height} canvas arrives as ${expected.width}×${expected.height}` });
  }
  // A partner film (Seedance or HappyWan) is fitted to the world's frame by the player, so only its shape has to be the one asked for.
  if (partner && journal.width && journal.height && Math.abs(Math.log((info.width / info.height) / (journal.width / journal.height))) > 0.01) {
    flags.push({ code: 'size', severity: 'error', message: `The film is ${info.width}×${info.height}, another shape than the ${journal.width}×${journal.height} it was asked for: build would stretch it` });
  }
  if (journal.frames && Math.abs(info.frames - journal.frames) > 1) {
    flags.push({ code: 'frames', severity: 'error', message: `${info.frames} frames; ${journal.frames} were asked for` });
  }
  if (Math.abs(info.fps - FPS) > 0.05) flags.push({ code: 'fps', severity: 'error', message: `${info.fps.toFixed(2)} fps; films render at 24` });
  if (!info.audioChannels) flags.push({ code: 'no-audio', severity: 'error', message: 'The film has no sound track' });

  const frames = await greyFrames(video);
  const from = fromStill ? await greyStill(fromStill) : null;
  const to = toStill ? await greyStill(toStill) : null;
  const motion = analyseFrames(frames, { kind: journal.kind, from, to });
  flags.push(...motion.flags);
  // A film on one still: does its camera stay where its plan put it? (Takes from before the
  // kit recorded a camera were asked for a static one.)
  if (ON_ONE_STILL.has(journal.kind)) {
    const camera = cameraMoves(cameraPath(frames, await greyFrames(video, W * 2, H * 2)), { written: journal.camera && journal.camera !== 'locked' ? journal.camera : null });
    flags.push(...camera.flags);
    Object.assign(motion.metrics, camera.metrics);
  } else motion.metrics.changes = changeStretches(frames);
  if (seedance) {
    const { worst } = edgeStretch(await greyFrames(video, SW, SH));
    motion.metrics.edgeStretch = +(worst.stretch * 100).toFixed(2);
    if (worst.stretch >= STRETCH_STEP) {
      const end = worst.frame <= 2 ? 'start' : 'end';
      flags.push({ code: 'stretch-step', severity: 'warn', frame: worst.frame, at: time(worst.frame),
        message: `The picture ${worst.wider > worst.taller ? 'widens' : 'narrows'} by ${(worst.stretch * 100).toFixed(1)}% against its height between frames ${worst.frame - 1} and ${worst.frame}, at the film's ${end}: Seedance drew the film between its pinned stills at another width, so the picture jumps in shape there${ON_ONE_STILL.has(journal.kind) ? ' and breathes at every wrap of the loop' : ''}. Compare the two frames at full size. The words did not cause it, so a retake keeps them (render --only <film> --same-direction), once, if the person rejects it` });
    }
  }

  const audio = info.audioChannels ? await loudness(video) : { lufs: null, truePeak: null };
  if (info.audioChannels && (audio.lufs === null || audio.lufs < -50)) {
    flags.push({ code: 'silent', severity: 'error', message: `The sound track is silent (${audio.lufs} LUFS)` });
  } else if (audio.lufs !== null && audio.lufs < QUIET_LUFS) {
    flags.push({ code: 'quiet', severity: 'warn', message: `Very quiet (${audio.lufs} LUFS; after build a world's films and loops sit near ${FILM_LUFS}): listen for whether the sound is really there, or the direction's sound needs more to happen` });
  } else if (audio.lufs !== null && audio.lufs > -9) {
    flags.push({ code: 'loud', severity: 'warn', message: `Very loud (${audio.lufs} LUFS); build levels it, but listen for distortion` });
  }
  if (audio.truePeak !== null && audio.truePeak > -0.1) flags.push({ code: 'clipping', severity: 'warn', message: `True peak ${audio.truePeak} dBFS: listen for clipping` });

  let sheet = null;
  if (sheetPath) { await contactSheet(video, sheetPath, { frames: info.frames }); sheet = sheetPath; }
  // Full-size frames at every flagged moment, so they can be looked at natively.
  const flaggedFrames = [];
  if (framesDir) {
    const wanted = [...new Set(flags.filter(f => Number.isInteger(f.frame)).map(f => f.frame))].slice(0, 12);
    if (wanted.length) mkdirSync(framesDir, { recursive: true });
    for (const frame of wanted) {
      const path = worldFile({ dir: framesDir }, `frame-${String(frame).padStart(4, '0')}.jpg`);
      await sharp(await frameImage(video, frame)).jpeg({ quality: 92 }).toFile(path);
      flaggedFrames.push(path);
    }
  }
  return { probe: info, flags, metrics: { ...motion.metrics, loudness: audio }, sheet, flaggedFrames };
}
