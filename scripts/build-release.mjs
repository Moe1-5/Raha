import { spawnSync } from 'node:child_process';
const result = spawnSync(process.env.npm_execpath?.endsWith('bun.exe') ? process.env.npm_execpath : 'bun', ['run', 'build'], {
  stdio: 'inherit', shell: false, env: { ...process.env, RAHA_PRODUCTION_RELEASE: 'true' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
