// Makes the zip files for QA in release/. Secrets, backups, Git history and installed packages are never included.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { zipSync } from 'fflate';

const all = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean).sort();
const files = all.filter((f) => {
  try {
    readFileSync(f);
    return true;
  } catch {
    return false;
  }
});
const unsafe = files.filter((f) => /(^|\/)\.env(?!\.example$)|\.nqb$|\.pem$|\.key$/.test(f));
if (unsafe.length) throw new Error(`These must not be shared:\n${unsafe.join('\n')}`);
// Whatever is in the local settings must not be inside any file either.
const secrets = readFileSync('.env', 'utf8')
  .split('\n')
  .map((l) => l.slice(l.indexOf('=') + 1).trim())
  .filter((v) => /^[0-9a-f]{32,}$/i.test(v));
for (const f of files) {
  const text = readFileSync(f, 'latin1');
  if (secrets.some((s) => text.includes(s))) throw new Error(`A local secret is inside ${f}`);
}
const backend = (f: string) =>
  /^src\/(instrumentation\.ts|lottie-light\.d\.ts)$/.test(f) ||
  /^(src\/server|src\/lib|src\/config|src\/app\/api|db|scripts|deploy|tests|docs)\//.test(f) ||
  /^src\/app\/.*(actions\.ts|route\.ts)$/.test(f) ||
  /^[^/]+$/.test(f);
const frontend = (f: string) =>
  (/^(src\/app|src\/components|src\/config|src\/lib|public|docs)\//.test(f) && !/^src\/app\/(api\/|.*(actions\.ts|route\.ts)$)/.test(f)) ||
  /^(README\.md|package\.json|package-lock\.json|tsconfig\.json|next\.config\.ts|postcss\.config\.mjs|biome\.json)$/.test(f);

rmSync('release', { recursive: true, force: true });
mkdirSync('release');
const make = (name: string, keep: (f: string) => boolean) => {
  const list = files.filter(keep);
  const zip = zipSync(Object.fromEntries(list.map((f) => [`${name}/${f}`, new Uint8Array(readFileSync(f))])), { level: 9 });
  writeFileSync(`release/${name}.zip`, zip);
  console.log(`release/${name}.zip  ${list.length} files, ${(zip.length / 1_048_576).toFixed(1)} MB`);
};
make('nirostiq-full', () => true);
make('nirostiq-frontend', frontend);
make('nirostiq-backend', backend);
const missed = files.filter((f) => !frontend(f) && !backend(f));
if (missed.length) throw new Error(`Not in the frontend or the backend:\n${missed.join('\n')}`);
