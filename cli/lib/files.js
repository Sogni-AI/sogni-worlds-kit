// Small file helpers shared by every command: hashes, atomic JSON, journals.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { isInsideWorld } from './paths.js';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const sha256File = path => sha256(readFileSync(path));

/** Place the completed copy in the output folder in one rename. */
export function copyInto(root, source, target) {
  if (!isInsideWorld(root, relative(root, target))) throw new Error(`Copy destination outside ${root}: ${target}`);
  mkdirSync(dirname(target), { recursive: true });
  const tmp = join(dirname(target), `.${randomUUID()}.tmp`);
  copyFileSync(source, tmp, constants.COPYFILE_EXCL);
  try {
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}

export function readJson(path, fallback = undefined) {
  if (!existsSync(path)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

/**
 * Write JSON so a crash never leaves half a file: write a temporary file,
 * flush it to disk, then rename it over the target. With `exclusive`, fail if
 * the target already exists — that is how a render reserves its take before
 * anything is paid for, so two runs can never submit the same take twice.
 */
export function writeJson(path, value, { exclusive = false } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const target = exclusive ? path : `${path}.${process.pid}.${Date.now()}.tmp`;
  const fd = openSync(target, 'wx');
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  if (!exclusive) renameSync(target, path);
}
