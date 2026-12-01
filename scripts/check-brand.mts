// Fails when a name from the retired product appears. Names are encoded so this file stays clean.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const names = ['aGVsbG9kb2M=', 'ZGFydGNvZGVz', 'c3RyYWlnaHRsaW5lLmNsb3Vk', 'aGVsbG8gbWVkaSBoZWxw', 'Y2hhbWkncyBwbGFjZQ==', 'YmV5bWF4', 'YmF5bWF4'].map((v) =>
  Buffer.from(v, 'base64').toString(),
);
const files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' }).trim().split('\n');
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
