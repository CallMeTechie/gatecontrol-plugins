'use strict';

// What a person types into the live search → patterns for SQLite (LIKE / GLOB), for the full-text index and for JavaScript.
//
// The words of the input stand for themselves: a mail matches when it holds ALL of them, each anywhere (also in the
// middle of a word, so the last, unfinished word finds already), in any order and in different fields; "in quotes" a
// piece of text stays together. Upper and lower case are alike, and so are ä/ö/ü and a/o/u, ae/oe/ue, ß and ss:
// „muller“, „mueller“ and „MÜLLER“ all find „Müller“.
//
// A FORM is one way to write a word: a list of positions, each a string of the (lower case) characters allowed there —
// „muller“ → ['m', 'uü', 'l', 'l', 'e', 'r']. A word has one to a few forms (ue ↔ ü, ss ↔ ß change the length).

const WORDS_MAX = 10;    // more words are not looked at
const WORD_MAX = 80;     // characters of a word
const FORMS_MAX = 4;     // forms of a word
const PHRASES_MAX = 16;  // spellings of a word for the full-text index
const PAIR = { a: 'ä', o: 'ö', u: 'ü' };
const BASE = { ä: 'a', ö: 'o', ü: 'u' };

/** The input → its words (lower case, without repeats); `text in quotes` is one. */
function split(input) {
  const s = String(input == null ? '' : input).normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[„“”]/g, '"');
  const out = [];
  const add = (w) => {
    const v = [...w.toLowerCase().normalize('NFC')].slice(0, WORD_MAX).join('').trim();
    if (v && !out.includes(v) && out.length < WORDS_MAX) out.push(v);
  };
  // a quote that is not closed (still being typed) is none
  for (const m of s.matchAll(/"([^"]+)"|([^\s"]+)/g)) add(m[1] || m[2]);
  return out;
}

const classOf = (c) => (PAIR[c] ? c + PAIR[c] : BASE[c] ? c + BASE[c] : c);

/** The forms of one word. */
function formsOf(word) {
  const seen = new Map();
  const add = (list) => { const key = list.join('|'); if (list.length && !seen.has(key) && seen.size < FORMS_MAX) seen.set(key, list); };
  const sharp = (w) => [w, ...(w.includes('ß') ? [w.replace(/ß/g, 'ss')] : []), ...(w.includes('ss') ? [w.replace(/ss/g, 'ß')] : [])];
  // an „ue“ stands for „ue“ or for ü, never for a plain u: marked while the spellings are made
  const MARK = { ae: '\u0001', oe: '\u0002', ue: '\u0003' };
  const ONLY = { '\u0001': 'ä', '\u0002': 'ö', '\u0003': 'ü' };
  const spell = [word];
  if (/[äöü]/.test(word)) spell.push(word.replace(/[äöü]/g, (c) => BASE[c] + 'e'));
  if (/[aou]e/.test(word)) spell.push(word.replace(/[aou]e/g, (d) => MARK[d]));
  for (const s of spell) for (const w of sharp(s)) add([...w].map((c) => ONLY[c] || classOf(c)));
  return [...seen.values()];
}

const ascii = (c) => c.length === 1 && c.charCodeAt(0) < 128;
/** LIKE … ESCAPE '\' — what the form may be (LIKE knows upper and lower case of a–z only, the rest is „any character“). */
function likeOf(form) {
  return `%${form.map((c) => (ascii(c) ? c.replace(/[%_\\]/, '\\$&') : '_')).join('')}%`;
}
/** GLOB — exactly the form, upper and lower case; '*' (anything) where LIKE alone is exact already. */
function globOf(form) {
  if (form.every(ascii)) return '*';
  return `*${form.map((c) => {
    const set = new Set();
    for (const x of c) for (const y of [x, x.toUpperCase()]) if ([...y].length === 1) set.add(y);
    const all = [...set].join('');
    return set.size > 1 || /[*?[]/.test(all) ? `[${all}]` : all;
  }).join('')}*`;
}

/** The spellings of a form for the index (which knows upper and lower case itself), those with the fewest changes first. */
function phrasesOf(form) {
  let list = [{ s: '', n: 0 }];
  for (const c of form) {
    const next = [];
    for (const p of list) [...c].forEach((x, i) => next.push({ s: p.s + x, n: p.n + (i ? 1 : 0) }));
    list = next.length > PHRASES_MAX ? next.sort((a, b) => a.n - b.n).slice(0, PHRASES_MAX) : next;
  }
  return list.sort((a, b) => a.n - b.n).map((p) => p.s);
}

const esc = (s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
/** The forms of a word as one RegExp (for the place found in a text). */
function regexOf(forms) {
  return new RegExp(forms.map((f) => f.map((c) => ([...c].length > 1 ? `[${c}]` : esc(c))).join('')).join('|'), 'iu');
}

/** The part of `text` around the first place one of `regs` finds, about `len` characters, or null. Line breaks become blanks. */
function excerpt(text, regs, len = 140) {
  // without marks nobody sees (they could turn the order of the line around)
  const s = String(text || '').replace(/[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');
  let at = -1;
  for (const r of regs) { const m = r.exec(s); if (m && (at < 0 || m.index < at)) at = m.index; }
  if (at < 0) return null;
  let from = Math.max(0, at - 40);
  if (from > 0) { const gap = s.slice(from, at).search(/\s/); if (gap >= 0) from += gap + 1; }
  const part = s.slice(from, from + len).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '').replace(/\s+/g, ' ').trim();
  return `${from > 0 ? '… ' : ''}${part}${from + len < s.length ? ' …' : ''}`;
}

module.exports = { split, formsOf, likeOf, globOf, phrasesOf, regexOf, excerpt, WORDS_MAX, PHRASES_MAX };
