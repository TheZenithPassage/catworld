// Temporary bridge for sibling 1.3 worktrees that predate gallery integration.
// Run from the target frontend. Never replace a different or extended QA suite.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const common = (cwd) => git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
if (common(here) !== common(process.cwd())) throw Error('Use a linked CatWorld checkout');
for (const file of ['layout-fixtures.mjs', 'design-qa.spec.mjs', 'playwright.config.mjs']) {
  const expected = git(
    here,
    'rev-parse',
    '8778e3fc4c04f0b356701085c8ca9d23efc13e39:frontend/' + file,
  );
  if (git(process.cwd(), 'hash-object', file) !== expected) {
    throw Error('Different journey definitions. Use the checkout’s own npm run test:design.');
  }
}
const result = spawnSync(
  process.execPath,
  [
    resolve(here, 'node_modules/@playwright/test/cli.js'),
    'test',
    '--config',
    resolve(here, 'playwright.config.mjs'),
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit', env: { ...process.env, REVIEW_GALLERY_FROM_CWD: '1' } },
);
process.exitCode = result.status ?? 1;
