#!/usr/bin/env node
// Validates the desklet package the way the Cinnamon Spices repository does
// (validate-spice in linuxmint/cinnamon-spices-desklets), plus a few FLIP
// checks: every JavaScript file must parse, JSON must be valid, and only the
// files Cinnamon needs may be in the package.
//
//   node desklet/scripts/validate.mjs
//
// CI also runs the official validate-spice script against the same folder.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const UUID = 'flip-clock@amosguy';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', UUID);
const pkg = join(root, 'files', UUID);
const errors = [];
const fail = (msg) => errors.push(msg);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function pngSize(path) {
  const b = readFileSync(path);
  if (b.readUInt32BE(0) !== 0x89504e47 || b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    fail(`${relative(root, path)}: invalid JSON (${e.message})`);
    return null;
  }
}

// --- Spices rules -------------------------------------------------------
for (const f of ['info.json', 'screenshot.png', `files/${UUID}/metadata.json`, `files/${UUID}/icon.png`, `files/${UUID}/desklet.js`])
  if (!existsSync(join(root, f))) fail(`missing file: ${f}`);
if (existsSync(join(root, 'icon.png'))) fail('forbidden file: icon.png at the top level');
const top = existsSync(join(root, 'files')) ? readdirSync(join(root, 'files')) : [];
if (top.length !== 1 || top[0] !== UUID) fail(`files/ must contain only ${UUID}/`);
for (const f of readdirSync(root)) if (/\.pot?$/.test(f)) fail(`translation file in the wrong place: ${f}`);

const info = readJson(join(root, 'info.json'));
if (info && (!info.author || /\s/.test(info.author))) fail('info.json: "author" must be a GitHub user name without spaces');

const meta = readJson(join(pkg, 'metadata.json'));
if (meta) {
  for (const k of ['icon', 'dangerous', 'last-edited']) if (k in meta) fail(`metadata.json: forbidden field "${k}"`);
  for (const k of ['uuid', 'name', 'description']) if (!(k in meta)) fail(`metadata.json: missing "${k}"`);
  if (meta.uuid !== UUID) fail('metadata.json: wrong uuid');
  for (const [k, v] of Object.entries(meta))
    if (/[^\x00-\x7f]/.test(String(v))) fail(`metadata.json: non-ASCII characters in "${k}"`);
  if (!Array.isArray(meta['cinnamon-version']) || !meta['cinnamon-version'].length)
    fail('metadata.json: list the supported "cinnamon-version"s');
}

if (existsSync(join(pkg, 'icon.png'))) {
  const size = pngSize(join(pkg, 'icon.png'));
  if (!size) fail('icon.png is not a PNG');
  else if (size[0] !== size[1]) fail('icon.png has to be square');
}
if (existsSync(join(root, 'screenshot.png')) && !pngSize(join(root, 'screenshot.png')))
  fail('screenshot.png is not a PNG');

// --- FLIP rules ---------------------------------------------------------
const allowed = /^(metadata\.json|settings-schema\.json|desklet\.js|stylesheet\.css|icon\.png|lib\/[a-z]+\.js|po\/[^/]+\.pot?)$/;
for (const p of walk(pkg)) {
  const rel = relative(pkg, p).replace(/\\/g, '/');
  if (!allowed.test(rel)) fail(`unexpected file in the package: ${rel}`);
  if (rel.endsWith('.mo')) fail(`compiled translation in the package: ${rel}`);
  if (rel.endsWith('.js')) {
    try {
      new vm.Script(readFileSync(p, 'utf8'), { filename: rel });
    } catch (e) {
      fail(`${rel}: does not parse (${e.message})`);
    }
  }
  if (rel.endsWith('.json')) readJson(p);
}

const js = existsSync(join(pkg, 'desklet.js')) ? readFileSync(join(pkg, 'desklet.js'), 'utf8') : '';
if (!/^function main\(metadata, deskletId\)/m.test(js)) fail('desklet.js must define main(metadata, deskletId)');
if (!/on_desklet_removed\(/.test(js)) fail('desklet.js must clean up in on_desklet_removed()');
if (/GLib\.timeout_add_seconds?\([^)]*\)\s*;?\s*$/m.test(js) && !/source_remove/.test(js))
  fail('desklet.js adds timeouts but never removes them');

if (errors.length) {
  console.error(`Desklet validation failed:\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log(`${UUID}: package is valid.`);
