import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { ended, start, targetOf } from './tools';
import { lock, unlock } from './vault';

/**
 * PostgreSQL can hold only so many table locks at once, so clinics are dumped a few at a time.
 * Every group reads the same moment, so the whole file still agrees with itself.
 */
const GROUP = 10;
const PART = 1;
const DATA = 2;
const END = 3;
const DONE = 4;

const frame = (kind: number, body: Buffer = Buffer.alloc(0)) => {
  const head = Buffer.alloc(5);
  head.writeUInt8(kind, 0);
  head.writeUInt32BE(body.length, 1);
  return Buffer.concat([head, body]);
};

async function* dump(ownerUrl: string, seen: { clinics: number }): AsyncGenerator<Buffer> {
  const c = new pg.Client({ connectionString: ownerUrl, keepAlive: true });
  await c.connect();
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const snapshot: string = (await c.query('SELECT pg_export_snapshot() AS s')).rows[0].s;
    // Counted at the same moment as the copy, so a clinic opened during the backup is not missed by mistake.
    seen.clinics = Number((await c.query(`SELECT count(*) AS n FROM platform.tenants WHERE status IN ('ACTIVE', 'SUSPENDED')`)).rows[0].n);
    const clinics: string[] = (await c.query(`SELECT nspname FROM pg_namespace WHERE nspname ~ '^clinic_' ORDER BY nspname`)).rows.map((r) => r.nspname);
    const groups = [['platform'], ...Array.from({ length: Math.ceil(clinics.length / GROUP) }, (_, i) => clinics.slice(i * GROUP, (i + 1) * GROUP))];
    for (const schemas of groups) {
      const child = await start(
        'pg_dump',
        targetOf(ownerUrl),
        ['-Fc', '-Z6', '--no-comments', `--snapshot=${snapshot}`, ...schemas.flatMap((s) => ['-n', s])],
        false,
      );
      const end = ended(child);
      end.catch(() => {});
      try {
        yield frame(PART, Buffer.from(JSON.stringify(schemas)));
        for await (const data of child.stdout as Readable) yield frame(DATA, data as Buffer);
        // A dump that stops early looks like a short, complete one, so how it ended matters.
        await end;
        yield frame(END);
      } finally {
        child.kill();
      }
    }
    yield frame(DONE);
  } finally {
    await c.end().catch(() => {});
  }
}

/** One moment of the whole database: platform and every clinic. Nobody has to stop working. */
export async function makeBackup(ownerUrl: string, path: string): Promise<{ size: number; sha256: string; clinics: number }> {
  const seen = { clinics: 0 };
  const made = await lock(Readable.from(dump(ownerUrl, seen)), path);
  return { ...made, clinics: seen.clinics };
}

export type Part = { schemas: string[]; data: AsyncGenerator<Buffer> };

/** The groups inside a file, one after the other. Each one must be read to its end before the next. */
export async function* parts(path: string): AsyncGenerator<Part> {
  const source = (await unlock(path))[Symbol.asyncIterator]();
  let held: Buffer = Buffer.alloc(0);
  const take = async (n: number): Promise<Buffer> => {
    const list = [held];
    let have = held.length;
    while (have < n) {
      const next = await source.next();
      if (next.done) throw new Error('The backup file is not complete.');
      list.push(next.value as Buffer);
      have += (next.value as Buffer).length;
    }
    const all = list.length === 1 ? held : Buffer.concat(list);
    held = all.subarray(n);
    return all.subarray(0, n);
  };
  const next = async () => {
    const head = await take(5);
    return { kind: head.readUInt8(0), body: await take(head.readUInt32BE(1)) };
  };
  for (;;) {
    const f = await next();
    if (f.kind === DONE) break;
    if (f.kind !== PART) throw new Error('The backup file is damaged.');
    let over = false;
    const data = (async function* () {
      while (!over) {
        const d = await next();
        if (d.kind === END) over = true;
        else if (d.kind === DATA) yield d.body;
        else throw new Error('The backup file is damaged.');
      }
    })();
    yield { schemas: JSON.parse(f.body.toString()), data };
    for await (const _ of data) {
      // Skips what the reader did not want.
    }
    if (!over) throw new Error('The backup file was not read to the end.');
  }
  // Reading on to the very end is what checks the seal.
  const rest = await source.next();
  if (!rest.done || held.length) throw new Error('The backup file is damaged.');
}

export type Contents = { tables: Map<string, number>; clinics: number; rows: number };

/** Opens the finished file and reads every row in it, so a backup is called good only after it was really read back. */
export async function readBack(ownerUrl: string, path: string): Promise<Contents> {
  const tables = new Map<string, number>();
  for await (const part of parts(path)) {
    const child = await start('pg_restore', targetOf(ownerUrl), ['--offline', '-f', '-'], true);
    const end = ended(child);
    end.catch(() => {});
    if (!child.stdin || !child.stdout) throw new Error('No output');
    let at: string | null = null;
    const reading = (async () => {
      for await (const line of createInterface({ input: child.stdout as Readable, crlfDelay: Number.POSITIVE_INFINITY })) {
        if (at === null) {
          const m = /^COPY (?:"?)([\w]+)(?:"?)\.(?:"?)([\w]+)(?:"?) \(/.exec(line);
          if (m) {
            at = `${m[1]}.${m[2]}`;
            tables.set(at, 0);
          }
        } else if (line === '\\.') at = null;
        else tables.set(at, (tables.get(at) ?? 0) + 1);
      }
    })();
    await Promise.all([feed(part, child.stdin, end), reading, end]);
  }
  const clinics = [...tables.keys()].filter((t) => t.endsWith('.patients')).length;
  return { tables, clinics, rows: [...tables.values()].reduce((a, b) => a + b, 0) };
}

/** When the program stops early, its own message says why; the broken pipe does not. */
export async function feed(part: Part, stdin: NodeJS.WritableStream, end: Promise<void>) {
  try {
    await pipeline(part.data, stdin);
  } catch (error) {
    if ((error as { code?: string }).code !== 'EPIPE') throw error;
    // Asked for one clinic, the program stops reading once it has it. Its own ending says whether that is all right.
    await end;
  }
}
