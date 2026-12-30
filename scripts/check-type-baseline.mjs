#!/usr/bin/env node
// Compare counts per file and TS code. This command never rewrites the baseline.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseline = JSON.parse(readFileSync(new URL('./typecheck-baseline.json', import.meta.url), 'utf8'));
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const result = spawnSync(process.execPath, [tsc, '--project', 'tsconfig.json', '--noEmit', '--pretty', 'false', '--locale', 'en'], {
  cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true,
});
if (result.error) throw result.error;
// tsc reports ordinary diagnostics on stdout with exit status 1 or 2.
if (result.stderr) process.stderr.write(result.stderr);
if (result.signal || ![0, 1, 2].includes(result.status) || result.stderr.trim()) {
  throw new Error(`tsc failed (${result.signal ?? result.status})`);
}

const current = Object.create(null);
let total = 0;
for (const line of result.stdout.split(/\r?\n/)) {
  if (!line.trim() || (total && /^\s/.test(line))) continue; // Diagnostic continuations.
  const match = /^(.+)\(\d+,\d+\): error (TS\d+):/.exec(line);
  if (!match) throw new Error(`Unexpected tsc output: ${line}`);
  const [, path, code] = match;
  const file = relative(root, resolve(root, path)).replaceAll('\\', '/');
  const counts = current[file] ??= {};
  counts[code] = (counts[code] ?? 0) + 1;
  total++;
}
if ((result.status === 0) !== (total === 0)) {
  throw new Error(`tsc exited with status ${result.status} and reported ${total} diagnostics`);
}

let added = 0;
for (const [file, counts] of Object.entries(current)) {
  for (const [code, count] of Object.entries(counts)) {
    const allowed = baseline[file]?.[code] ?? 0;
    if (!Number.isSafeInteger(allowed) || allowed < 0) throw new Error(`Invalid baseline for ${file} ${code}`);
    if (count <= allowed) continue;
    added += count - allowed;
    console.error(`${file} ${code}  ${allowed} → ${count} (+${count - allowed})`);
  }
}
console.log(`TypeScript diagnostics: ${total} total, ${added} above baseline.`);
if (added) process.exitCode = 1;
