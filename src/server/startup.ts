/** Stops a live site from starting with settings that would put people's data at risk. */
export function settingsProblems(env: NodeJS.ProcessEnv): string[] {
  const wrong: string[] = [];
  const hex = (name: string) => {
    const v = env[name] ?? '';
    if (!/^[0-9a-f]{64}$/i.test(v) || /^(.)\1+$/.test(v)) wrong.push(`${name} must be 64 random hexadecimal characters`);
  };
  hex('SECRET_KEY');
  hex('BACKUP_KEY');
  if (env.SECRET_KEY && env.SECRET_KEY === env.BACKUP_KEY) wrong.push('SECRET_KEY and BACKUP_KEY must be different');
  const url = env.APP_URL ?? '';
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);
  if (!local && !/^https:\/\/[^/]+$/.test(url)) wrong.push('APP_URL must be https:// and the domain, with nothing after it');
  for (const name of ['DATABASE_URL', 'OWNER_DATABASE_URL']) if (!/^postgres(ql)?:\/\//.test(env[name] ?? '')) wrong.push(`${name} is missing`);
  const user = (name: string) => {
    try {
      return new URL(env[name] ?? '').username;
    } catch {
      return '';
    }
  };
  if (user('DATABASE_URL') && user('DATABASE_URL') === user('OWNER_DATABASE_URL')) wrong.push('DATABASE_URL must use the limited account, not the owner');
  if (/change-me/.test(`${env.DATABASE_URL}${env.OWNER_DATABASE_URL}`)) wrong.push('Change the example database passwords');
  if (Boolean(env.SMTP_URL) !== Boolean(env.MAIL_FROM)) wrong.push('SMTP_URL and MAIL_FROM go together');
  return wrong;
}

export function assertSettings() {
  if (process.env.NODE_ENV !== 'production') return;
  const wrong = settingsProblems(process.env);
  if (wrong.length) throw new Error(`Unsafe settings:\n  ${wrong.join('\n  ')}`);
}

export function stopIfUnsafe() {
  try {
    assertSettings();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
