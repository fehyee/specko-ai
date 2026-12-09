import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(command, cwd = root) {
  console.log(`\n> ${command}  (${cwd})`);
  execSync(command, { cwd, stdio: 'inherit', env: process.env });
}

const targets = [
  '.',
  'packages/types',
  'packages/utils',
  'packages/prompts',
  'packages/sdk',
  'packages/ui',
  'apps/api',
  'apps/web',
  'apps/admin',
];

for (const target of targets) {
  run('npm install --no-fund --no-audit', path.join(root, target));
}

console.log('\nBuilding shared packages...');
for (const pkg of ['types', 'utils', 'prompts', 'sdk', 'ui']) {
  run('npm run build', path.join(root, 'packages', pkg));
}

console.log('\nBuilding apps...');
for (const app of ['api', 'web', 'admin']) {
  run('npm run build', path.join(root, 'apps', app));
}

console.log('\nSetup complete.');
