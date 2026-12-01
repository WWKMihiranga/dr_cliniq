// Starts the website and the worker together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const run = (args: string[]) => spawn('npx', args, { stdio: 'inherit' });
const children = [
  run(['next', 'dev', '--port', '3000']),
  run(['tsx', 'watch', '--clear-screen=false', '--conditions=react-server', '--env-file=.env', 'scripts/worker.ts']),
];
const stop = () => {
  for (const c of children) c.kill('SIGTERM');
};
for (const c of children) c.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
