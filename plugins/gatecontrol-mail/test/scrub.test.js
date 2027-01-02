'use strict';

// server/scrub.js: what a draft's HTML loses (whatever runs) and what it keeps (everything else, to the letter).

const test = require('node:test');
const assert = require('node:assert/strict');
const { scrub } = require('../server/scrub');

test('text stays as it is, also where it looks like an attribute; ordinary HTML too', () => {
  for (const s of [
    '<p>Die Formel a="b" online=ja</p>', '<p>einstellung onclick = "x", onload=1</p>', '<p>Kurs online=ja, src="javascript:x"</p>',
    '<a href="https://example.com/online=1?a=b&amp;onx=2" title="online = neu">x</a>', "<a href='https://example.com/' target=_blank>x</a>",
    '<p style="color:red">a &lt;script&gt; b</p><br/><img src="data:image/png;base64,AAAA" alt="">', '<ul><li>eins</li></ul><blockquote>zwei</blockquote>', 'nur Text', '',
  ]) assert.equal(scrub(s), s);
  assert.equal(scrub('<p>3 < 4 und 5 > 2</p>'), '<p>3 &lt; 4 und 5 > 2</p>');
  assert.equal(scrub(null), '');
});

test('nothing that runs stays', () => {
  const X = [
    '<img src=x onerror=a()>', '<img/onerror=a() src=x>', '<img src="x"onerror=a()>', '<img b/onerror=a() src=x>', "<img src='x'/onerror='a()'>", '<IMG SRC=x OnError = "a()">', '<img src=x\nonerror\n=\na()>',
    '<svg/onload=a()>', '<svg><animate onbegin=a() attributeName=x></svg>', '<p title="a>b" onclick=a()>x</p>', '<p title=\'"\' onclick=a()>x</p>', '<p =x onclick=a()>x</p>',
    '<script>a()</script>', '<SCRIPT\n>a()</script\n>', '<script/x>a()</script>', '<style>a{}</style>', '<iframe srcdoc="<script>a()</script>"></iframe>', '<form action=x><input name=y><button>z</button></form>',
    '<object data=x></object>', '<embed src=x>', '<base href=x>', '<meta http-equiv=refresh content=0>', '<link rel=stylesheet href=x>',
    '<scr<script></script>ipt>a()</script>', '<scr<input>ipt>a()</script>', '<<script></script>script>a()</script>', '<<input>img src=x onerror=a()>', '<<!-- -->img src=x onerror=a()>', '</<input>script>',
    '<!--><img src=x onerror=a()>-->', '<!-- a --!><img src=x onerror=a()>', '<![CDATA[><img src=x onerror=a()>]]>', '<title><img alt="</title><img src=x onerror=a()>"></title>',
    '<textarea><p title="</textarea><img src=x onerror=a()>"></textarea>', '<a title="<img src=x onerror=a()>">x</a>', '<img src=x onerror="a()', '<p x="<img src=x onerror=a()>',
    '<a href="javascript:a()">x</a>', '<a href=javascript:a()>x</a>', "<a href=' java\nscript:a()'>x</a>", '<a href="&#106;avascript&colon;a()">x</a>', '<a href="&#x6A;ava&Tab;script:a()">x</a>',
    '<svg><a><animate attributeName="href" values="#;javascript:a()"></a></svg>', '<svg><a><animate attributeName="href" values="#;javascript:a()">', '<svg><set attributeName=href to=javascript:a()>',
    '<a href="&#x00000006a;avascript:a()">x</a>', `<a href="&#${'0'.repeat(3000)}106;avascript:a()">x</a>`, `<a href="${' '.repeat(3000)}javascript:a()">x</a>`, `<a href="java${'\n'.repeat(3000)}script:a()">x</a>`,
    '<math><a href="javascript:a()">x</a></math>', '<noscript><p title="</noscript><img src=x onerror=a()>"></noscript>', '<template><img src=x onerror=a()></template>', '<xmp><p title="</xmp><img src=x onerror=a()>"></xmp>',
    '<a href="\u0001javascript:a()">x</a>', '<svg><a xlink:href="javascript:a()">x</a></svg>', '<a href="data:text/html,x">x</a>',
  ];
  for (const s of X) {
    const o = scrub(s);
    // what a browser would find in it: no such tag, no such attribute, in whatever place the reading begins
    for (const m of o.matchAll(/<(\/?)([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi)) {
      assert.ok(!/^(script|style|iframe|object|embed|form|input|button|meta|link|base|svg|math|animate\w*|set|noscript|template|xmp|title|textarea|plaintext|noembed|noframes|frame|frameset)$/i.test(m[2]), s + ' → ' + o);
      assert.ok(!/(?:^|[\s/"'])on[a-z]+\s*=/i.test(m[3]) || /title="&lt;/.test(m[3]) || /(?:alt|title|x)="[^"]*&lt;/.test(m[3]), s + ' → ' + o);
      assert.ok(!/javascript|data:text/i.test(m[3]), s + ' → ' + o);
    }
    assert.ok(!/<[^>]*<|<img[^>]*\sonerror/i.test(o.replace(/&lt;/g, '')) || /="[^"]*&lt;/.test(o), s + ' → ' + o);
    assert.equal(scrub(o), o, 'done once is done: ' + s);
  }
  assert.equal(scrub('<img b/onerror=a() src=x>'), '<img b src="x">');
  assert.equal(scrub('<a href="&#106;avascript&colon;a()">x</a>'), '<a href="#">x</a>');
  assert.equal(scrub('<a title="<img src=x onerror=a()>">x</a>'), '<a title="&lt;img src=x onerror=a()&gt;">x</a>');
});

test('a form goes, what is written in it stays; an empty element takes nothing with it', () => {
  assert.equal(scrub('<form action=x><p>Mein ganzer <b>Text</b></p><input name=y></form>'), '<p>Mein ganzer <b>Text</b></p>');
  assert.equal(scrub('<p>eins<svg/>zwei</p><svg><path d=x /></svg>'), '<p>einszwei</p>');
});

test('the work grows with the length only, however the text is made', () => {
  const size = 400000;
  for (const s of ['<a ', '<a b="', '<script>', '<script></script ', '</script ', '<svg><svg>', '<svg></svg ', '<!--', '<form><', '<', '<a x=\'"', '="\'', '<a href="&#00', '<b<', '</']) {
    for (const head of ['', '<script>', '<svg>', '<a b="']) {
      for (const tail of ['', '>', '">', '-->']) {
        const text = (head + s.repeat(Math.ceil(size / s.length))).slice(0, size) + tail;
        const meter = { n: 0 };
        scrub(text, meter);
        assert.ok(meter.n <= 25 * size, `${head} ${s} ${tail}: ${meter.n}`);
      }
    }
  }
});
