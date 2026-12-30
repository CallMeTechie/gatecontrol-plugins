'use strict';

// Dependency audit: npm audit over every package-lock.json of the repository — the tooling, what the bundles of the plugins are
// built from (test/vendor-build) and the libraries that lie as files in the plugins (tools/vendored, checked against the
// files by tools/test/vendored.test.js). A finding of severity high or critical fails; so does an audit that got no answer.
//
//   node tools/audit.js

const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
const locks = execFileSync('git', ['ls-files', '*package-lock.json'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
if (!locks.length) throw new Error('no package-lock.json found');

let failed = 0;
for (const lock of locks) {
  const dir = path.dirname(lock);
  console.log(`\n── ${dir}`);
  const r = spawnSync('npm', ['audit', '--package-lock-only', '--audit-level=high'], { cwd: path.join(root, dir), stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
if (failed) {
  console.error(`\n${failed} of ${locks.length} with findings (high or critical) or without an answer`);
  process.exit(1);
}
