import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile
} from 'node:fs/promises';

import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

interface EnvironmentCase {
  scenario: string;
  nodeEnv?: string;
}

const scriptsDirectory = fileURLToPath(new URL('../scripts/', import.meta.url));

const initializationScripts = (await readdir(join(scriptsDirectory, 'init')))
  .filter(name => name.endsWith('.mjs'));

const environmentCases: Array<EnvironmentCase> = [
  { scenario: 'production', nodeEnv: 'production' },
  { scenario: 'staging', nodeEnv: 'staging' },
  { scenario: 'test', nodeEnv: 'test' },
  { scenario: 'an unset NODE_ENV' }
];

const entrypointCases = ['bootstrap.mjs', ...initializationScripts.map(name => join('init', name))]
  .flatMap(entrypoint => environmentCases.map(input => ({ ...input, entrypoint })));

function environment(directory: string, input: EnvironmentCase): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(directory, 'bin')}${delimiter}${process.env.PATH ?? ''}`
  };

  delete env.NODE_ENV;

  if ('nodeEnv' in input) {
    env.NODE_ENV = input.nodeEnv;
  }

  return env;
}

async function withProject(run: (directory: string, log: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'development-init-'));
  const log = join(directory, 'initialization.log');

  try {
    await mkdir(join(directory, 'scripts', 'init'), { recursive: true });
    await mkdir(join(directory, 'bin'));
    await writeFile(join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
    await copyFile(join(scriptsDirectory, 'bootstrap.mjs'), join(directory, 'scripts', 'bootstrap.mjs'));

    await Promise.all(initializationScripts.map(name =>
      copyFile(join(scriptsDirectory, 'init', name), join(directory, 'scripts', 'init', name))
    ));

    await writeFile(join(directory, 'bin', 'npm'), `#!${process.execPath}
import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, 'build:' + process.env.NODE_ENV + '\\n');
`, { mode: 0o755 });

    await run(directory, log);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('Development-only initialization', () => {
  it.each(entrypointCases)('$entrypoint rejects $scenario before initialization', async input => {
    await withProject(async (directory, log) => {
      const result = spawnSync(process.execPath, [join(directory, 'scripts', input.entrypoint)], {
        cwd: directory,
        env: environment(directory, input),
        encoding: 'utf8',
        timeout: 5_000
      });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Initialization requires NODE_ENV=development.');
      expect(existsSync(log)).toBe(false);
    });
  });

  it('builds and runs initialization scripts in order while preserving the development environment', async () => {
    await withProject(async (directory, log) => {
      const init = join(directory, 'scripts', 'init');
      await rm(init, { recursive: true });
      await mkdir(init);

      await Promise.all(['050.second.mjs', '001.first.mjs'].map(name =>
        writeFile(join(init, name), `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, ${JSON.stringify(name)} + ':' + process.env.NODE_ENV + '\\n');
`)
      ));

      const result = spawnSync(process.execPath, [join(directory, 'scripts', 'bootstrap.mjs')], {
        cwd: directory,
        env: environment(directory, { scenario: 'development', nodeEnv: 'development' }),
        encoding: 'utf8',
        timeout: 5_000
      });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      expect((await readFile(log, 'utf8')).trim().split('\n')).toEqual([
        'build:development',
        '001.first.mjs:development',
        '050.second.mjs:development'
      ]);
    });
  });

  it('preserves an explicit production environment when the env file specifies development', async () => {
    await withProject(async (directory, log) => {
      await writeFile(join(directory, '.env'), 'NODE_ENV=development\n');

      const result = spawnSync(process.execPath, [
        '--env-file=.env',
        join(directory, 'scripts', 'bootstrap.mjs')
      ], {
        cwd: directory,
        env: environment(directory, { scenario: 'production', nodeEnv: 'production' }),
        encoding: 'utf8',
        timeout: 5_000
      });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Initialization requires NODE_ENV=development.');
      expect(existsSync(log)).toBe(false);
    });
  });

  it('allows importing the outbox lifecycle helper in the test environment without initializing resources', async () => {
    await withProject(async (directory, log) => {
      const script = pathToFileURL(join(directory, 'scripts', 'init', '015.outbox.mjs')).href;

      const result = spawnSync(process.execPath, [
        '--input-type=module',
        '--eval',
        `const { ensureOutboxConnector } = await import(${JSON.stringify(script)}); console.log(typeof ensureOutboxConnector);`
      ], {
        env: environment(directory, { scenario: 'test', nodeEnv: 'test' }),
        encoding: 'utf8',
        timeout: 5_000
      });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toBe('function');
      expect(result.stderr).toBe('');
      expect(existsSync(log)).toBe(false);
    });
  });
});
