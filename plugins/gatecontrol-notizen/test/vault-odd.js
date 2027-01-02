'use strict';

// Names and contents of a Tresor notebook sealed with a key given here, for the tests of what the portal does not confirm.

const MAGIC = [0x47, 0x43, 0x44, 0x56];
/** Test data: a name / a content in the format, under another key. */
const S = globalThis.crypto.subtle;
async function rawKey(tk, salt, info) {
  const ikm = await S.importKey('raw', tk, 'HKDF', false, ['deriveBits']);
  return S.importKey('raw', await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from(info) }, ikm, 256), 'AES-GCM', false, ['encrypt']);
}
const seal = async (key, iv, aad, pt) => Buffer.from(await S.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, pt));
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
async function oddName(tk, vaultId, kv, name) {
  const head = Buffer.concat([Buffer.from([1]), u32(kv)]);
  const iv = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(12)));
  const pad = Buffer.alloc(Math.ceil((Buffer.byteLength(name) + 1) / 32) * 32);
  pad[pad.write(name)] = 0x80;
  return Buffer.concat([head, iv, await seal(await rawKey(tk, new Uint8Array(0), `gcnotes-v1:name:${vaultId}`), iv, head, pad)]).toString('base64url');
}
async function oddContent(tk, vaultId, kv, text) {
  const salt = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  const head = Buffer.concat([Buffer.from(MAGIC), Buffer.from([1]), u32(kv), u32(1048576), salt]);
  return Buffer.concat([head, await seal(await rawKey(tk, salt, `gcnotes-v1:content:${vaultId}`), Buffer.alloc(12), Buffer.concat([head, u32(0), Buffer.from([1])]), Buffer.from(text))]);
}

module.exports = { oddName, oddContent };
