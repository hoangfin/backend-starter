import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_ENV !== 'development') {
  throw new Error('Initialization requires NODE_ENV=development.');
}

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const initDirectory = new URL('./init/', import.meta.url);
const entries = await readdir(initDirectory, { withFileTypes: true });

const scripts = entries
  .filter((entry) => entry.isFile() && entry.name.endsWith('.mjs'))
  .map((entry) => entry.name)
  .sort();

await run('npm', ['run', 'build']);

for (const script of scripts) {
  console.log(`Running initialization: ${script}`);
  // eslint-disable-next-line no-await-in-loop -- Debezium setup requires database initialization to finish.
  await run(process.execPath, [fileURLToPath(new URL(script, initDirectory))]);
}

async function run(command, args) {
  const child = spawn(command, args, {
    cwd: projectRoot,
    stdio: 'inherit'
  });

  const [code, signal] = await once(child, 'close');

  if (code !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${signal ?? `exit code ${code}`})`);
  }
}
