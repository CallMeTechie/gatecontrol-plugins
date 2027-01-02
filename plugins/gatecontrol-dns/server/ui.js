'use strict';

// The settings page (one page with the tabs Übersicht, Listen & Ausnahmen, Profile, Geräte, Protokoll,
// Einstellungen) and the portal tab. The host shows plugin HTML only in a sandboxed frame (opaque origin, inline
// scripts and styles, no network of its own): the pages talk to this plugin's API through window.GC.call.

const fs = require('node:fs');
const path = require('node:path');
const texts = require('./texts.json');

const UI = path.join(__dirname, '..', 'ui');
const read = (f) => fs.readFileSync(path.join(UI, f), 'utf8');
const FILES = {
  css: read('style.css'),
  icons: read('icons.html'),
  common: read('common.js'),
  admin: { html: read('admin.html'), js: read('home-admin.js') + '</script><script>' + read('admin.js') },
  portal: { html: read('portal.html'), js: read('portal-pages.js') + '</script><script>' + read('portal.js') },
};

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** JSON for an inline <script>: no "</script>", no "<!--". */
function island(v) {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** {{t:key}} → the escaped text in the viewer's language. */
function fill(html, t, lang) {
  return html.replace(/\{\{t:([a-z0-9_.-]+)\}\}/g, (_, k) => esc(t(lang, k)));
}

function render(view, t) {
  const v = view || {};
  const lang = v.lang === 'en' ? 'en' : 'de';
  const portal = v.view === 'portal';
  const page = portal ? FILES.portal : FILES.admin;
  const ctx = { lang, view: portal ? 'portal' : 'page', texts: texts[lang] };
  return '<style>' + FILES.css + '</style>'
    + FILES.icons
    + fill(page.html, t, lang)
    + '<script>window.DNS_CTX=' + island(ctx) + ';</script>'
    + '<script>' + FILES.common + '</script>'
    + '<script>' + page.js + '</script>';
}

module.exports = { render, esc, island };
