// Fails the build when a surface's initial JavaScript grows past its budget
// (docs/standards/ui.md, Performance). "Initial" means the scripts and module
// preloads index.html references; lazily loaded chunks such as the theme files
// Atlaskit fetches on demand are reported but not counted.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGETS = {
  // 230 KiB at Milestone 0, before the panel had any control. The Clock Board
  // (F4.2) adds Atlaskit's Button, whose Tooltip brings Popper and top-layer;
  // dialogs stay lazy. F5 (250): the typed client validates every response, so
  // the Drafts contracts load up front; the Drafts tab, its copy and its
  // dialogs stay lazy. F6.2 (240): Atlaskit's Statsig feature-gate client
  // (about 29 KiB gzip) is stubbed out (config/featureGates.ts), leaving the
  // panel at 219 KiB; the budget drops to keep that headroom from creeping
  // away. Raise only with a reason recorded here.
  'packages/ui-panel/dist': 240 * 1024,
  // F4.4: the project page and the global page share one resource. Each page,
  // with its table, loads lazily; the shell, Atlaskit's Button and the theme
  // runtime are what every page needs first. F6.2 (200): the same feature-gate
  // stub leaves the pages at 183 KiB.
  'packages/ui-pages/dist': 200 * 1024,
};

const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
const gz = (file) => gzipSync(readFileSync(file)).length;

let failed = false;
for (const [dir, budget] of Object.entries(BUDGETS)) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const initial = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  const all = readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js'));
  const initialSize = initial.reduce((sum, f) => sum + gz(join(dir, f)), 0);
  const lazySize = all
    .filter((f) => !initial.includes(`assets/${f}`))
    .reduce((sum, f) => sum + gz(join(dir, 'assets', f)), 0);
  const line = `${dir}: initial ${kib(initialSize)} gzip of ${kib(budget)} budget (${Math.round((initialSize / budget) * 100)}%); lazy chunks ${kib(lazySize)}`;
  if (initial.length === 0 || initialSize > budget) {
    failed = true;
    console.error(`✖ ${line}`);
  } else {
    console.log(`✓ ${line}`);
  }
}
process.exit(failed ? 1 : 0);
