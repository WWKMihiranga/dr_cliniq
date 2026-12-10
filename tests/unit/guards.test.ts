import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk('src/app');
const text = (f: string) => readFileSync(f, 'utf8');
const GUARD = /require(Clinic|Admin|Doctor)\(|pendingClinicUser\(/;

describe('every private door is locked', () => {
  it('pages and files for clinics, printing and the platform check who is asking', () => {
    const doors = files.filter((f) => /\/(page\.tsx|route\.ts)$/.test(f) && /src\/app\/(clinic|print|admin)\//.test(f));
    expect(doors.length).toBeGreaterThan(40);
    // These two are the way in, so they check the half-signed-in person instead.
    const open = ['src/app/admin/sign-in/page.tsx', 'src/app/admin/verify/page.tsx', 'src/app/admin/page.tsx'];
    expect(doors.filter((f) => !open.includes(f) && !GUARD.test(text(f)))).toEqual([]);
    for (const f of doors.filter((x) => x.startsWith('src/app/admin/(portal)') || x.includes('backup-file'))) expect(text(f), f).toMatch(/requireAdmin\(/);
    for (const f of doors.filter((x) => x.startsWith('src/app/clinic/') || x.startsWith('src/app/print/')))
      expect(text(f), f).toMatch(/requireClinic\(|requireDoctor\(/);
  });

  it('every action that can be called from a browser does too', () => {
    const actions = files.filter((f) => /^['"]use server['"]/.test(text(f)));
    expect(actions.length).toBeGreaterThanOrEqual(6);
    const missing: string[] = [];
    for (const f of actions) {
      if (f.endsWith('auth-actions.ts')) continue;
      const source = text(f);
      const helpers = [...source.matchAll(/async function (\w+)[\s\S]*?\n}/g)].filter((m) => GUARD.test(m[0]) || /clinicAction\(/.test(m[0])).map((m) => m[1]);
      for (const m of source.matchAll(/export async function (\w+)[\s\S]*?\n}/g))
        if (!GUARD.test(m[0]) && !/clinicAction\(/.test(m[0]) && !helpers.some((h) => m[0].includes(`${h}(`))) missing.push(`${f}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });

  it('no file outside the action files can be called from a browser', () => {
    expect(
      walk('src')
        .filter((f) => /\.tsx?$/.test(f) && /['"]use server['"]/.test(text(f)) && !f.startsWith('src/app/'))
        .map(String),
    ).toEqual([]);
  });

  it('Git keeps every source file', () => {
    if (!existsSync('.git')) return;
    expect(execFileSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', 'src', 'db', 'scripts', 'deploy']).toString().trim()).toBe('');
  });

  it('only known places write raw HTML', () => {
    expect(walk('src').filter((f) => /\.tsx$/.test(f) && text(f).includes('dangerouslySetInnerHTML'))).toEqual([
      'src/components/auth/forms.tsx',
      'src/components/landing/splash-script.tsx',
    ]);
  });

  it('server code never reaches the browser', () => {
    const bad = walk('src/components').filter((f) => /^['"]use client['"]/.test(text(f)) && /import (?!type)[^;]*from '@\/server/.test(text(f)));
    expect(bad).toEqual([]);
  });
});
