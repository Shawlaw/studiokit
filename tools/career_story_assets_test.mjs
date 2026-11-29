#!/usr/bin/env node
/** D09 asset gate: 28 local SVGs, manifest parity, no external references. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artDir = path.join(repo, 'apps/arcade/career/art');
const manifest = JSON.parse(fs.readFileSync(path.join(artDir, 'manifest.json'), 'utf8'));
assert.equal(manifest.length, 28, 'manifest must list 28 assets');
const files = fs.readdirSync(path.join(artDir, 'assets')).filter((name) => name.endsWith('.svg')).sort();
assert.equal(files.length, 28, 'runtime must include 28 SVGs');
assert.deepEqual(manifest.map((row) => path.basename(row.file)).sort(), files, 'manifest parity');

for (const name of files) {
  const source = fs.readFileSync(path.join(artDir, 'assets', name), 'utf8');
  assert.match(source, /<svg\b/, name + ' is not SVG');
  assert.ok(!/(?:href|src)\s*=\s*['"]https?:|url\(\s*['"]?https?:|@import/i.test(source), name + ' has external reference');
  assert.ok(!/<script\b/i.test(source), name + ' embeds script');
  assert.ok(/viewBox=/.test(source), name + ' missing viewBox');
}
const games = manifest.filter((row) => row.kind === 'profession-icon').map((row) => row.gameId);
assert.equal(new Set(games).size, 16, '16 profession icons');
console.log('PASS  D09 28 local SVGs / 16 icons / manifest parity / no external refs');
