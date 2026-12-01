import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export type Target = { user: string; password: string; host: string; port: string; database: string; ssl: string | null };

export function targetOf(url: string): Target {
  const u = new URL(url);
  return {
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    host: u.hostname,
    port: u.port || '5432',
    database: decodeURIComponent(u.pathname.slice(1)),
    ssl: u.searchParams.get('sslmode'),
  };
}

type Tool = { command: string; before: string[]; docker: boolean };
const found = new Map<string, Tool>();

/** The server's own tool when new enough, otherwise the one inside the local database container. */
async function find(name: 'pg_dump' | 'pg_restore', t: Target): Promise<Tool> {
  const known = found.get(name);
  if (known) return known;
  const places = [
    process.env.PG_BIN ? join(process.env.PG_BIN, name) : null,
    name,
    `/opt/homebrew/opt/postgresql@17/bin/${name}`,
    `/opt/homebrew/opt/libpq/bin/${name}`,
  ];
  for (const command of places) {
    if (!command) continue;
    try {
      const { stdout } = await run(command, ['--version']);
      if (Number(/(\d+)(\.\d+)?/.exec(stdout)?.[1]) >= 17) {
        const tool = { command, before: [], docker: false };
        found.set(name, tool);
        return tool;
      }
    } catch {}
  }
  if (t.host === '127.0.0.1' || t.host === 'localhost') {
    try {
      const before = ['compose', 'exec', '-T', 'db', name];
      await run('docker', [...before, '--version']);
      const tool = { command: 'docker', before, docker: true };
      found.set(name, tool);
      return tool;
    } catch {}
  }
  throw new Error(`${name} 17 or newer was not found on this server.`);
}

// Parallel work needs shared memory that a small server may not have. Slower and certain is better here.
const CALM = '-c max_parallel_workers_per_gather=0 -c max_parallel_maintenance_workers=0';

export async function start(name: 'pg_dump' | 'pg_restore', t: Target, args: string[], stdin: boolean): Promise<ChildProcess> {
  const tool = await find(name, t);
  // Inside the container the database is on its usual port, and that connection is already trusted.
  const at = tool.docker ? ['-h', '127.0.0.1', '-p', '5432'] : ['-h', t.host, '-p', t.port];
  const quoted = t.database.replace(/[\\']/g, '\\$&');
  const connect = args.includes('--offline') ? [] : [...at, '-U', t.user, '-d', `dbname='${quoted}' options='${CALM}'`, '-w'];
  return spawn(tool.command, [...tool.before, ...connect, ...args.filter((a) => a !== '--offline')], {
    stdio: [stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PGPASSWORD: t.password, ...(t.ssl ? { PGSSLMODE: t.ssl } : {}) } as unknown as NodeJS.ProcessEnv,
  });
}

/** Settles when the program ends, with the last thing it complained about. */
export function ended(child: ChildProcess): Promise<void> {
  let said = '';
  child.stderr?.on('data', (d) => {
    if (said.length < 4000) said += d;
  });
  const why = () => (said.split('\n').find((l) => /error:/i.test(l)) ?? said.trim().split('\n')[0] ?? '').slice(0, 300);
  return new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', (code) => (code === 0 ? done() : fail(new Error(why() || `Stopped with code ${code}`))));
  });
}
