'use strict';

// A draft's HTML without anything that runs: no script, style, frame, form, event handler or javascript: address. It reads the tags as a
// browser does (the HTML standard's tokenizer) and looks only there — a text like „online=ja“ is text. One pass, and whatever stays is
// either a whole tag or has its < written as &lt;, so that nothing put together from what is left becomes a tag.

const WHOLE = new Set(['script', 'style', 'iframe', 'object', 'svg', 'math', 'noscript', 'template', 'xmp', 'noembed', 'noframes']); // with what is in them
const TAGS = new Set([...WHOLE, 'form', 'embed', 'input', 'button', 'meta', 'link', 'base', 'animate', 'animatemotion', 'animatetransform', 'set', 'title', 'textarea', 'plaintext', 'frameset', 'frame']); // the tag only
const SPACE = /[\t\n\f\r ]/;
const NAMED = { colon: ':', tab: '\t', newline: '\n', amp: '&', sol: '/', lpar: '(', rpar: ')' };

/** An attribute's value as the browser has it (enough to see its scheme). */
function decoded(v) {
  return v.replace(/&(?:#x0*([0-9a-f]{1,7})|#0*([0-9]{1,8})|(colon|tab|newline|amp|sol|lpar|rpar));?/gi, (all, hex, dec, name) => {
    if (name) return NAMED[name.toLowerCase()];
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}
// eslint-disable-next-line no-control-regex
const runs = (v) => /^(?:javascript|vbscript|data:text\/html)/i.test(decoded(v).replace(/[\u0000-\u0020]/g, ''));

/** The tag that starts at s[i] ('<' and a letter, or '</' and one) → { name, close, attrs, end }, or null: it never ends. */
function tagAt(s, i) {
  const close = s[i + 1] === '/';
  let k = i + (close ? 2 : 1);
  let from = k;
  while (k < s.length && !SPACE.test(s[k]) && s[k] !== '/' && s[k] !== '>' && s[k] !== '<') k++;
  if (s[k] === '<') return { name: null, end: k }; // (<a<b: no tag worth keeping, read on behind its <)
  const name = s.slice(from, k).toLowerCase();
  const attrs = [];
  for (;;) {
    while (k < s.length && (SPACE.test(s[k]) || s[k] === '/')) k++;
    if (k >= s.length) return null;
    if (s[k] === '>') return { name, close, attrs, end: k + 1 };
    from = k++; // (a name may begin with =)
    while (k < s.length && !SPACE.test(s[k]) && s[k] !== '/' && s[k] !== '>' && s[k] !== '=') k++;
    const a = { name: s.slice(from, k), value: null };
    attrs.push(a);
    let v = k;
    while (v < s.length && SPACE.test(s[v])) v++;
    if (s[v] !== '=') continue;
    v++;
    while (v < s.length && SPACE.test(s[v])) v++;
    if (s[v] === '"' || s[v] === "'") {
      const to = s.indexOf(s[v], v + 1);
      if (to < 0) return null;
      a.value = s.slice(v + 1, to);
      k = to + 1;
    } else {
      k = v;
      while (k < s.length && !SPACE.test(s[k]) && s[k] !== '>') k++;
      a.value = s.slice(v, k);
    }
  }
}

/** `meter` (tests): { n } counts the characters read — every one a few times at most, however the text is made. */
function scrub(html, meter = { n: 0 }) {
  const s = String(html || '');
  const out = [];
  const none = new Set(); // elements that have no end any more from here on
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { out.push(s.slice(i)); break; }
    out.push(s.slice(i, lt));
    i = lt;
    if (s[i + 1] === '!' || s[i + 1] === '?') { // a comment and the like: nobody sees it
      const end = s.startsWith('<!--', i) ? /--!?>/g : />/g;
      end.lastIndex = i + 2;
      const m = end.exec(s);
      meter.n += (m ? end.lastIndex : s.length) - i;
      if (!m) { out.push(s.slice(i).replace(/</g, '&lt;')); break; }
      i = end.lastIndex;
      continue;
    }
    if (!/^<\/?[a-z]/i.test(s.slice(i, i + 3))) { out.push('&lt;'); i++; continue; }
    const tag = tagAt(s, i);
    meter.n += (tag ? tag.end : s.length) - i;
    if (!tag) { out.push(s.slice(i).replace(/</g, '&lt;')); break; } // (a browser shows nothing of it)
    if (tag.name === null) { out.push('&lt;'); i++; continue; }
    const from = i;
    i = tag.end;
    if (TAGS.has(tag.name)) {
      if (tag.close || !WHOLE.has(tag.name) || none.has(tag.name)) continue;
      if (/^(?:svg|math)$/.test(tag.name) && s[i - 2] === '/') continue; // (<svg/>: nothing is in it)
      const end = new RegExp(`</${tag.name}(?=[\\s/>])`, 'gi');
      end.lastIndex = i;
      const gt = end.exec(s) ? s.indexOf('>', end.lastIndex) : -1;
      meter.n += (gt >= 0 ? gt : s.length) - i;
      if (gt >= 0) i = gt + 1; else none.add(tag.name);
      continue;
    }
    if (tag.close) { out.push(`</${tag.name}>`); continue; }
    const bad = (a) => /^on/i.test(a.name) || /^(?:srcdoc|values|from|to|by)$/i.test(a.name) || /[<"']/.test(a.name);
    if (!tag.attrs.some((a) => bad(a) || (a.value !== null && (/[<>]/.test(a.value) || runs(a.value))))) { out.push(s.slice(from, i)); continue; }
    const kept = tag.attrs.filter((a) => !bad(a)).map((a) => (a.value === null ? a.name
      : `${a.name}="${runs(a.value) ? '#' : a.value.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`));
    out.push(`<${[tag.name, ...kept].join(' ')}>`);
  }
  return out.join('');
}

module.exports = { scrub };
