'use strict';

// The mail a draft answers or forwards, and the attachments it takes along from one (since 1.20.1). Between writing and sending a mail
// may move, go or come back (another device, the sync, a planned send): its row here then is another one. So a draft notes what never
// changes about the mail and the attachment, and the send takes only what is the same and the person's own. A mail that moved is found
// again by its Message-ID. Without a match nothing is taken: the send says that an attachment is not there any more.

const store = require('./store');
const { parse } = require('./util');

const mailOf = (m) => ({ mid: m.message_id || null, date: m.date, from: m.from_email, subject: m.subject });
const fileOf = (x) => ({ name: x.name, mime: x.mime, size: Number(x.size) || 0, part: x.part_id || null, remote: x.remote_id || null, sum: x.checksum || null });

/** What a draft notes: of the mail (drafts.reply_ref), of the mail and its attachment (draft_atts.src_ref). */
const noteOf = (m, att) => JSON.stringify(att ? { ...mailOf(m), file: fileOf(att) } : mailOf(m));

function sameMail(ref, m) {
  if (ref.mid || m.message_id) return ref.mid === m.message_id;
  return ref.date === m.date && ref.from === m.from_email && ref.subject === m.subject;
}
/** The same attachment of a mail that is the same. Its size may have become exact since (the mail was loaded). */
function sameFile(ref, x) {
  if (ref.sum && x.checksum) return ref.sum === x.checksum;
  if (ref.name !== x.name || ref.mime !== x.mime) return false;
  return ref.size === (Number(x.size) || 0) || (!!ref.part && ref.part === x.part_id) || (!!ref.remote && ref.remote === x.remote_id);
}

/**
 * Mail `id` of draft `d` as the person has it now → the row, or null. `note`: reply_ref / src_ref; `at`: when it was noted at the latest,
 * for a draft from before: a mail that came later cannot be it.
 */
async function mail(gc, d, id, note, at) {
  const m = id ? await store.one(gc, 'SELECT * FROM messages WHERE id = ? AND user_id = ?', [id, d.user_id]) : null;
  const ref = parse(note, null);
  if (!ref) return m && m.created_at <= at ? m : null;
  if (m && sameMail(ref, m)) return m;
  if (!ref.mid) return null;
  return store.one(gc, 'SELECT * FROM messages WHERE user_id = ? AND message_id = ? ORDER BY (account_id = ?) DESC, id DESC LIMIT 1', [d.user_id, ref.mid, d.account_id]);
}

/** The mail draft `d` answers or forwards, or null. */
async function original(gc, d) {
  const m = await mail(gc, d, d.reply_msg, d.reply_ref, d.created_at);
  if (m && !d.reply_ref && d.in_reply_to && d.in_reply_to !== m.message_id) return null;
  return m;
}

/**
 * Attachment row `x` (kind 'message') of draft `d` → { m, att }, or null: it is not there any more. load(m): reads the attachments of a
 * mail whose own are not known yet.
 */
async function source(gc, d, x, load = null) {
  const m = await mail(gc, d, x.src_message, x.src_ref, d.updated_at);
  if (!m) return null;
  const all = () => store.all(gc, 'SELECT * FROM attachments WHERE message_id = ? ORDER BY id', [m.id]);
  let rows = await all();
  if (!rows.length && load) { await load(m); rows = await all(); }
  const ref = (parse(x.src_ref, null) || {}).file || null;
  const same = ref ? (r) => sameFile(ref, r) : (r) => r.id === x.src_att && r.name === x.name && r.mime === x.mime && (Number(r.size) || 0) === (Number(x.size) || 0);
  const att = rows.find((r) => r.id === x.src_att && same(r)) || rows.find(same) || null;
  return att ? { m, att } : null;
}

module.exports = { noteOf, original, source };
