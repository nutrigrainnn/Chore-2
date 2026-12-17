import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createHmac, createDecipheriv, createPublicKey, verify } from 'node:crypto';
import { encrypt, generateVapidKeys, vapidHeader, isPushEndpoint, sendPush } from '../server/webpush.js';

// RFC 8291, Appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  senderPrivateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

// What a browser does on receipt, written independently of encrypt().
function decrypt(body, uaPrivate, authSecret) {
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ecdh = createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(uaPrivate, 'base64url'));
  const shared = ecdh.computeSecret(asPublic);
  const h = (s, k, info, n) => createHmac('sha256', createHmac('sha256', s).update(k).digest()).update(Buffer.concat([info, Buffer.from([1])])).digest().subarray(0, n);
  const ikm = h(Buffer.from(authSecret, 'base64url'), shared, Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), asPublic]), 32);
  const d = createDecipheriv('aes-128-gcm', h(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), h(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(out[out.length - 1], 2, 'last-record delimiter');
  return out.subarray(0, -1).toString();
}

test('encryption matches the RFC 8291 worked example byte for byte', () => {
  const body = encrypt(RFC.plaintext, { p256dh: RFC.p256dh, auth: RFC.auth }, { senderPrivateKey: RFC.senderPrivateKey, salt: RFC.salt });
  assert.equal(body.toString('base64url'), RFC.body);
});

test('a fresh encryption decrypts back to the message', () => {
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const auth = Buffer.from('0123456789abcdef').toString('base64url');
  const body = encrypt('{"body":"Sam just took the lead."}', { p256dh: ua.getPublicKey().toString('base64url'), auth });
  assert.equal(decrypt(body, ua.getPrivateKey().toString('base64url'), auth), '{"body":"Sam just took the lead."}');
});

test('the VAPID header is a valid ES256 token for the push service', () => {
  const keys = generateVapidKeys();
  const h = vapidHeader('https://fcm.googleapis.com/fcm/send/abc', { ...keys, subject: 'https://example.app' }, 1_000_000_000_000);
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, keys.publicKey);
  const [head, claims, sig] = t.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(claims, 'base64url')), { aud: 'https://fcm.googleapis.com', exp: 1_000_000_000 + 43200, sub: 'https://example.app' });
  const pub = Buffer.from(keys.publicKey, 'base64url');
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});

test('only real push services are ever contacted', async () => {
  assert.ok(isPushEndpoint('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(isPushEndpoint('https://web.push.apple.com/abc'));
  assert.ok(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'));
  for (const bad of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x', 'nonsense']) assert.ok(!isPushEndpoint(bad), bad);
  let called = false;
  assert.equal(await sendPush({ endpoint: 'https://internal.railway/', keys: {} }, {}, {}, () => { called = true; }), 400);
  assert.equal(called, false);
});
