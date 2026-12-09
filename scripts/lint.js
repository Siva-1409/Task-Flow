import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function collectJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

const files = [
  path.join(ROOT, 'server.js'),
  ...collectJsFiles(path.join(ROOT, 'backend')),
  ...collectJsFiles(path.join(ROOT, 'frontend', 'js')),
  ...collectJsFiles(path.join(ROOT, 'scripts')),
].filter((f) => fs.existsSync(f));

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`Syntax error in ${path.relative(ROOT, file)}:`);
    console.error(err.stderr?.toString() || err.message);
  }
}

if (failed > 0) {
  console.error(`\nLint failed: ${failed} file(s) had syntax errors.`);
  process.exit(1);
}

console.log(`Lint passed: ${files.length} JavaScript ES module files checked cleanly.`);
