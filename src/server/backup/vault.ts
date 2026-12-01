import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open as openFile, rename, rm, stat } from 'node:fs/promises';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// File: "NQB1", 12-byte nonce, AES-256-GCM body, 16-byte tag. Any change to the file makes it unreadable.
const MAGIC = Buffer.from('NQB1');
const HEAD = MAGIC.length + 12;
const TAG = 16;

export function backupKey(): Buffer {
  const raw = process.env.BACKUP_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(raw)) throw new Error('BACKUP_KEY is missing. Run: npm run setup');
  return Buffer.from(raw, 'hex');
}

/** Writes beside the final name first, so a half-made backup is never mistaken for a good one. */
export async function lock(source: Readable, path: string): Promise<{ size: number; sha256: string }> {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', backupKey(), nonce);
  cipher.setAAD(MAGIC);
  const hash = createHash('sha256');
  const part = `${path}.part`;
  const head = Buffer.concat([MAGIC, nonce]);
  hash.update(head);
  let started = false;
  const frame = new Transform({
    transform(chunk, _encoding, done) {
      if (!started) this.push(head);
      started = true;
      hash.update(chunk);
      done(null, chunk);
    },
    flush(done) {
      if (!started) this.push(head);
      const tag = cipher.getAuthTag();
      hash.update(tag);
      this.push(tag);
      done();
    },
  });
  try {
    await pipeline(source, cipher, frame, createWriteStream(part, { mode: 0o600 }));
    const file = await openFile(part, 'r+');
    await file.sync();
    await file.close();
    await rename(part, path);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
  return { size: (await stat(path)).size, sha256: hash.digest('hex') };
}

/** Reads the contents. The tag is checked at the very end, so nothing read may be trusted until the stream finishes. */
export async function unlock(path: string): Promise<Readable> {
  const { size } = await stat(path);
  if (size < HEAD + TAG) throw new Error('This is not a backup file.');
  const file = await openFile(path, 'r');
  const head = Buffer.alloc(HEAD);
  const tag = Buffer.alloc(TAG);
  try {
    await file.read(head, 0, HEAD, 0);
    await file.read(tag, 0, TAG, size - TAG);
  } finally {
    await file.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('This is not a backup file.');
  const decipher = createDecipheriv('aes-256-gcm', backupKey(), head.subarray(MAGIC.length));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);
  if (size === HEAD + TAG) {
    decipher.end();
    return decipher;
  }
  const body = createReadStream(path, { start: HEAD, end: size - TAG - 1 });
  body.on('error', (error) => decipher.destroy(error));
  return body.pipe(decipher);
}
