export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { stopIfUnsafe } = await import('./server/startup');
    stopIfUnsafe();
  }
}
