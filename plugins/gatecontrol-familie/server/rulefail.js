'use strict';

// „Regel hat nicht geklappt“ (1.32.0): a step of a rule failed → its owner gets one notification
// (topic `rule_failed`, on by default). Called by presence.execute() after every run.
//
//   title  „Eine Regel hat nicht geklappt“ — never the rule's name: GateControl writes the title of a
//          plugin notification into its activity log
//   body   the rule's name (its trigger when it has none), then a line per failed step: „Verriegeln: <reason>“. The reason is the other
//          plugin's own message when it sent one, else a sentence per error code.
//
// Not a failure: a condition that was not met (execute() never gets here), a step with nothing to do
// (unchanged is ok: true) and a message whose only recipient is the person who set the rule off.
//
// Not twice: per rule, step and reason once (rule_failures), until the step works again; the same one
// again after a day. Several failed steps of a run are one notification.
// Except locking a car or a door: every run that fails is told, for each time it stands open. The
// collapseKey replaces the notification of before.
//
// Quiet hours and the switch: priority `high` for a lock, else `normal`. In quiet hours GateControl delivers
// both without a sound. `critical` would ring, but GateControl also sends it past the person's topic
// switch — the topic could no longer be switched off.

const store = require('./store');
const push = require('./push');
const texts = require('./texts.json');

const DAY = 86400000;
// „after a day“ with an hour to spare: a daily rule never starts to the second
const REPEAT_MS = 23 * 3600000;
const REASON_MAX = 160;

const isLock = (a) => a.type === 'quick_action' && (a.plugin === 'gatecontrol-door' || /(?:^|:)(?:un)?lock(?::|$)/.test(a.id));
/** A step that locks („<n>:toggle“: the lock switch of Tür & Kamera) — also one without a target, never one that unlocks. */
const isLocking = (a) => isLock(a) && a.state !== 'off' && /(?:^|:)(?:lock|toggle)(?::|$)/.test(a.id);

/** What the step is, for rule_failures. */
function stepOf(a) {
  if (a.type === 'quick_action') return `quick_action:${a.plugin}/${a.id}:${a.state || ''}`;
  if (a.type === 'internet') return `internet:${a.op}:${a.userId}`;
  return `${a.type}:${Array.isArray(a.to) ? a.to.join(',') : a.to}`;
}

/** What the step does, in the notification — without the device's or a person's name (the log has them). */
function labelOf(a, lang) {
  if (a.type === 'internet') return push.t(lang, a.op === 'resume' ? 'rulefail.internet_resume' : 'rulefail.internet_pause');
  if (a.type !== 'quick_action') return push.t(lang, `rulefail.${a.type}`);
  if (a.verb && isLock(a)) return a.verb;
  // stored as „<device> – <action>“ (ui/rules.js labelOf)
  const what = String(a.title || '').split(' – ').pop().trim();
  if (!what) return a.verb || push.t(lang, 'rulefail.quick_action');
  return a.verb && !a.verb.includes(what) ? `${what} – ${a.verb}` : (a.verb || what);
}

function reasonText(a, res, lang) {
  if (typeof res.message === 'string' && res.message.trim()) return res.message.trim();
  const code = res.error || 'failed';
  for (const key of [`rulefail.err.${a.type}.${code}`, `rulefail.err.${code}`]) if (push.TEXTS.de[key]) return push.t(lang, key);
  return push.t(lang, 'rulefail.err.failed');
}

/** The reason to compare: numbers (an HTTP status, minutes left) do not make it another one. */
function reasonKey(res) {
  const m = typeof res.message === 'string' ? res.message.trim() : '';
  if (!m) return res.error || 'failed';
  // Fahrzeuge says it in two ways: when Škoda refuses the S-PIN, and at every later try
  if (/S-PIN/.test(m) && /abgelehnt|refused/i.test(m)) return 'spin_refused';
  return m.replace(/\d+/g, '#').slice(0, REASON_MAX);
}

/**
 * After a run: steps = [{ action, result }], one per step that ran or should have. Queues the notification into
 * `pushes`. Never throws (a rule's run must not end here).
 */
async function report(gc, fam, cfg, now, run, steps, pushes) {
  const { rule } = run;
  try {
    const waiting = new Set(steps.filter((x) => x.result.pending).map((x) => stepOf(x.action))); // 1.33.0: neither worked nor failed yet
    const failed = new Map(); // step → { step, reason, line, lock, always }
    for (const { action, result } of steps) {
      const step = stepOf(action);
      if (result.ok || failed.has(step)) continue;
      failed.set(step, { step, reason: reasonKey(result), line: `${labelOf(action, cfg.lang)}: ${reasonText(action, result, cfg.lang)}`, lock: isLock(action), always: isLocking(action) });
    }
    const told = await store.all(gc, 'SELECT step, reason, told_at FROM rule_failures WHERE rule_id = ?', [rule.id]);
    const works = [...new Set(told.map((x) => x.step))].filter((s) => !failed.has(s) && !waiting.has(s));
    const fresh = [...failed.values()].filter((f) => f.always || !told.some((x) => x.step === f.step && x.reason === f.reason && now - x.told_at < REPEAT_MS));
    const tell = fresh.length > 0 && fam.users.has(rule.ownerId);
    if (!works.length && !tell) return;
    await store.tx(gc, async () => {
      for (const s of works) await store.run(gc, 'DELETE FROM rule_failures WHERE rule_id = ? AND step = ?', [rule.id, s]);
      if (tell) for (const f of fresh) await store.run(gc, 'INSERT OR REPLACE INTO rule_failures (rule_id, step, reason, told_at) VALUES (?, ?, ?, ?)', [rule.id, f.step, f.reason, now]);
    });
    if (!tell) return;
    // a rule without a name: its trigger („Person geht weg“)
    const name = rule.title || texts[cfg.lang === 'en' ? 'en' : 'de'][`rr.trig_${rule.trigger}`];
    pushes.push({
      topic: 'rule_failed', users: [rule.ownerId], priority: fresh.some((f) => f.lock) ? 'high' : 'normal', collapseKey: `rulefail:${rule.id}`, ttl: DAY / 1000,
      title: push.t(cfg.lang, 'rulefail.title'), body: [...(name ? [name] : []), ...fresh.map((f) => f.line)].join('\n'),
      data: {
        // the type the apps know: a tap opens „Anwesenheit“; failed / ruleId for an app that opens the rule
        familie: { type: 'presence_rule', ruleId: rule.id, trigger: run.trigger, userId: null, failed: true },
        actions: [{ type: 'open_portal', id: 'log', label: push.t(cfg.lang, 'rulefail.open'), target: '/portal#plg-gatecontrol-familie' }],
      },
      // not sent (GateControl refused, the hourly budget is used up): the next run tells it
      unsent: () => store.tx(gc, async () => {
        for (const f of fresh) await store.run(gc, 'DELETE FROM rule_failures WHERE rule_id = ? AND step = ? AND reason = ? AND told_at = ?', [rule.id, f.step, f.reason, now]);
      }),
    });
  } catch (e) { gc.log.warn('rule failure not reported', rule.id, (e && (e.code || e.message)) || 'error'); }
}

/** Rows that hold nothing back any more (and those of deleted rules). */
async function purge(gc, now) {
  await store.run(gc, 'DELETE FROM rule_failures WHERE told_at < ?', [now - DAY]);
}

module.exports = { REPEAT_MS, isLocking, stepOf, report, purge };
