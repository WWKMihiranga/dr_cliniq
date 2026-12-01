import argon2 from 'argon2';

const OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
let dummy: Promise<string> | null = null;

export const hashPassword = (plain: string) => argon2.hash(plain, OPTIONS);

/** Always does the hashing work, so a missing account takes as long as a wrong password. */
export async function verifyPassword(hash: string | null | undefined, plain: string): Promise<boolean> {
  dummy ??= hashPassword('not-a-real-password');
  const ok = await argon2.verify(hash ?? (await dummy), plain).catch(() => false);
  return Boolean(hash) && ok;
}
