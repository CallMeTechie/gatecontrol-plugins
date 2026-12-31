'use strict';

// 1.14 (gc.remote version 15): the files of an SSH device — GateControl's file area, beside its terminal or as a page of its
// own (docs/feature-ssh-files.md of GateControl). The plugin decides who may; GateControl holds the ticket to it.
//
//   main switch   „Dateien im Fernzugriff erlauben“ (settings, files): off after the update. While it is off nobody has files,
//                 administrators neither.
//   right         files off | view | control and „Darf sudo in Dateien“ per person and group (rights.js). It comes on top of
//                 „SSH nutzen“ and the access of the device, never instead of them. Administrators have both.
//   devices       SSH devices in GateControl's terminal with a stored login. A gateway has them beside its terminal only
//                 (gateways.js), and only while GateControl itself allows files on gateways. Not a session somebody at the
//                 device allowed with a code: they were asked for a terminal, not for files.
//
// What is taken away ends at once: recheck.js.
//
// 1.16 (gc.remote version 16): in the GateControl apps as well, with the same switch, the same rights and the same devices
// („Im Browser verbinden“ does not matter there). GateControl is told which app asks: the ticket is that app's alone. Never a
// gateway (its terminal is in the browser only), never beside a terminal of an app that did not ask for files.

const devices = require('./devices');
const rights = require('./rights');

const v15 = (gc) => !!(gc.remote && gc.remote.version >= 15);
const v16 = (gc) => !!(gc.remote && gc.remote.version >= 16);

/** What a person may do with files → { mode: view | control, sudo } | null. r: rights.of of this person. */
function allowed(gc, cfg, r) {
  if (!v15(gc) || !cfg || cfg.files !== true || !r || !r.ssh || (r.files !== 'view' && r.files !== 'control')) return null;
  return { mode: r.files, sudo: r.filesSudo === true };
}

/** Is there anything to open the files of this device with? via: 'browser' | 'app' */
function fits(gc, d, via = 'browser') {
  if (via === 'app' ? !v16(gc) : !(d && d.config.browser_enabled)) return false;
  if (!d || d.enabled === false || d.kind === 'gateway' || devices.engineOf(d, gc) !== 'term' || !d.credential) return false;
  return d.kind !== 'host' || (devices.isLinux(d) && devices.sshOffered(d) && devices.connectMode(d) === 'open');
}

/** Files of this device for this person now, for the pages and (via 'app') the apps → { mode, sudo } | null */
async function forDevice(gc, cfg, user, d, r, via = 'browser') {
  if (!v15(gc) || !cfg || cfg.files !== true || !fits(gc, d, via)) return null;
  return allowed(gc, cfg, r || await rights.of(gc, user));
}

/** What a ticket was made with is more than what is allowed now. */
function less(row, now) {
  return !now || (row.files === 'control' && now.mode !== 'control') || (!!row.files_sudo && !now.sudo);
}

module.exports = { v15, v16, allowed, fits, forDevice, less };
