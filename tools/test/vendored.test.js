'use strict';

// tools/vendored: npm audit only knows the libraries that lie as files in the plugins when the list is right — every file under
// a vendor folder is listed, with the version of tools/vendored/package.json, and is the file the list was made for.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const files = require('../vendored/files.json');
const pinned = require('../vendored/package.json').dependencies;
const lock = require('../vendored/package-lock.json').packages;
// built from its own package-lock.json (test/vendor-build/build.sh)
const BUILT = { 'plugins/gatecontrol-vault/ui/vendor/noble.js': 'plugins/gatecontrol-vault/test/vendor-build/package-lock.json' };

function scripts(dir, inVendor = false) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === 'node_modules' || e.name === 'test' ? [] : scripts(p, inVendor || e.name === 'vendor');
    return inVendor && /\.(c|m)?js$/.test(e.name) ? [p] : [];
  });
}

test('every library file in a vendor folder is on the list of the audit, unchanged and in its version', () => {
  assert.deepEqual(scripts('plugins').sort(), [...Object.keys(files), ...Object.keys(BUILT)].sort(), 'tools/vendored/files.json');
  for (const l of Object.values(BUILT)) assert.ok(fs.existsSync(path.join(root, l)), l);
  for (const [p, f] of Object.entries(files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, p))).digest('hex'), f.sha256, `${p}: another file — update files.json and package.json in tools/vendored`);
    assert.equal(pinned[f.package], f.version, p);
    assert.equal(lock['node_modules/' + f.package].version, f.version, p);
  }
  assert.deepEqual([...new Set(Object.values(files).map((f) => f.package))].sort(), Object.keys(pinned).sort());
});
