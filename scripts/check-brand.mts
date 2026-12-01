// Fails when a name from the retired product appears. Names are encoded so this file stays clean.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const names = ['aGVsbG9kb2M=', 'ZGFydGNvZGVz', 'c3RyYWlnaHRsaW5lLmNsb3Vk', 'aGVsbG8gbWVkaSBoZWxw', 'Y2hhbWkncyBwbGFjZQ==', 'YmV5bWF4', 'YmF5bWF4'].map((v) =>
  Buffer.from(v, 'base64').toString(),
);
const skip = /(^|\/)(node_modules|\.next|\.git|backups|release|test-results|playwright-report)$/;
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const path = dir === '.' ? f : `${dir}/${f}`;
    if (skip.test(path) || /^\.env|tsbuildinfo$/.test(f)) return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
let files: string[];
try {
  files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .trim()
    .split('\n');
} catch {
  // A copy without Git, such as the one for QA.
  files = walk('.');
}
files = files.filter((file) => existsSync(file));
const hits = files.filter((file) => {
  if (/\.(png|jpe?g|webp|avif|ico)$/.test(file)) return false;
  const text = `${file}\n${readFileSync(file, 'utf8')}`.toLowerCase();
  return names.some((name) => text.includes(name));
});
if (hits.length) {
  console.error(`Retired brand names found in:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`No retired brand names in ${files.length} files.`);
