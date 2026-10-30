// Installs the versioned hooks into this repository's own .git/hooks.
// Uses --git-dir rather than --git-path hooks: the latter honours a global
// core.hooksPath and would overwrite hooks shared by every repository.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const gitDir = resolve(
  execFileSync('git', ['rev-parse', '--git-dir'], { encoding: 'utf8' }).trim(),
);
const target = join(gitDir, 'hooks');
mkdirSync(target, { recursive: true });
for (const hook of readdirSync('scripts/git-hooks')) {
  copyFileSync(join('scripts/git-hooks', hook), join(target, hook));
  chmodSync(join(target, hook), 0o755);
  console.log(`installed ${hook} → ${join(target, hook)}`);
}
