import { describe, it, expect, vi } from 'vitest';
import workerDefault, {
  createVapidJwt,
  encryptWebPushPayload,
  sendWebPush,
  runExpiryPushCron
} from '../worker.js';

function b64uEncode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64uDecode(str) {
  const norm = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function generateTestVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  return {
    publicKey: b64uEncode(rawPub),
    privateKey: jwk.d,
    cryptoPublicKey: kp.publicKey
  };
}

async function generateSubscriberKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    p256dh: b64uEncode(rawPub),
    auth: b64uEncode(auth)
  };
}

function createMemoryKv(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    store,
    async get(k) {
      return store.has(k) ? store.get(k) : null;
    },
    async put(k, v) {
      store.set(k, String(v));
    },
    async delete(k) {
      store.delete(k);
    },
    async list() {
      return { keys: Array.from(store.keys()).map(name => ({ name })) };
    }
  };
}

describe('Web Push MVP (VAPID + RFC 8291 + Subscribe API + Targeted Expiry Cron)', () => {
  it('createVapidJwt tạo JWT ES256 hợp lệ và verify được bằng VAPID public key', async () => {
    const vapid = await generateTestVapidKeys();
    const jwt = await createVapidJwt(
      'https://fcm.googleapis.com',
      'mailto:test@vpntrinhhg.local',
      vapid.publicKey,
      vapid.privateKey
    );

    const parts = jwt.split('.');
    expect(parts.length).toBe(3);

    const header = JSON.parse(new TextDecoder().decode(b64uDecode(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(b64uDecode(parts[1])));
    expect(header).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(payload.aud).toBe('https://fcm.googleapis.com');
    expect(payload.sub).toBe('mailto:test@vpntrinhhg.local');
    expect(typeof payload.exp).toBe('number');

    const sigBytes = b64uDecode(parts[2]);
    expect(sigBytes.length).toBe(64);
    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapid.cryptoPublicKey,
      sigBytes,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    expect(verified).toBe(true);
  });

  it('encryptWebPushPayload tạo gói tin RFC 8291 aes128gcm đúng header 86 byte + ciphertext', async () => {
    const subKeys = await generateSubscriberKeys();
    const plain = JSON.stringify({ title: 'Test Push', body: 'Sap het han', url: '/portal/order/DH123456' });
    const body = await encryptWebPushPayload(plain, subKeys.p256dh, subKeys.auth);

    expect(body).toBeInstanceOf(Uint8Array);
    expect(body.length).toBeGreaterThan(86 + plain.length);
    const rs = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(16, false);
    const idLen = body[20];
    expect(rs).toBe(4096);
    expect(idLen).toBe(65);
    expect(body[21]).toBe(0x04);
  });

  it('/api/public/config, /push/subscribe và /push/unsubscribe quản lý KV PUSH_SUBS chuẩn xác', async () => {
    const vapid = await generateTestVapidKeys();
    const subKeys = await generateSubscriberKeys();
    const KV = createMemoryKv({
      ALL_CMS: JSON.stringify({ settings: {} }),
      GUIDES: JSON.stringify({})
    });
    const env = {
      VPN_KV: KV,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey
    };

    const cfgRes = await workerDefault.fetch(new Request('https://test.local/api/public/config'), env, { waitUntil() {} });
    const cfgJson = await cfgRes.json();
    expect(cfgRes.status).toBe(200);
    expect(cfgJson.vapidPublicKey).toBe(vapid.publicKey);

    const badRes = await workerDefault.fetch(new Request('https://test.local/api/public/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: { endpoint: 'http://insecure.example/1' } })
    }), env, { waitUntil() {} });
    expect(badRes.status).toBe(400);

    const ep = 'https://fcm.googleapis.com/fcm/send/test-endpoint-abc';
    const subRes1 = await workerDefault.fetch(new Request('https://test.local/api/public/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: { endpoint: ep, keys: subKeys },
        orderId: 'dhorder00001',
        email: '  Buyer@Example.com '
      })
    }), env, { waitUntil() {} });
    expect(subRes1.status).toBe(200);

    const subRes2 = await workerDefault.fetch(new Request('https://test.local/api/public/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: { endpoint: ep, keys: subKeys },
        orderId: 'DHORDER00002'
      })
    }), env, { waitUntil() {} });
    expect(subRes2.status).toBe(200);

    const saved = JSON.parse(await KV.get('PUSH_SUBS'));
    const entries = Object.values(saved);
    expect(entries.length).toBe(1);
    expect(entries[0].email).toBe('buyer@example.com');
    expect(entries[0].orderIds).toEqual(['DHORDER00002', 'DHORDER00001']);

    const unsubRes = await workerDefault.fetch(new Request('https://test.local/api/public/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: ep })
    }), env, { waitUntil() {} });
    expect(unsubRes.status).toBe(200);
    expect(JSON.parse(await KV.get('PUSH_SUBS'))).toEqual({});
  });

  it('runExpiryPushCron chỉ gửi đúng đơn 1..3 ngày, chống gửi trùng cùng expDate, gửi lại sau gia hạn và xóa sub 410', async () => {
    const vapid = await generateTestVapidKeys();
    const subAKeys = await generateSubscriberKeys();
    const subBKeys = await generateSubscriberKeys();
    const subGoneKeys = await generateSubscriberKeys();

    const KV = createMemoryKv({
      PUSH_SUBS: JSON.stringify({
        hash_a: {
          endpoint: 'https://push.test.local/a',
          keys: subAKeys,
          email: 'a@test.com',
          orderIds: ['DH_EXP_SOON']
        },
        hash_b: {
          endpoint: 'https://push.test.local/b',
          keys: subBKeys,
          email: 'b@test.com',
          orderIds: ['DH_LONG_TERM']
        },
        hash_gone: {
          endpoint: 'https://push.test.local/gone',
          keys: subGoneKeys,
          email: 'gone@test.com',
          orderIds: ['DH_GONE_SUB']
        }
      })
    });

    const env = {
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey
    };
    const now = Date.UTC(2026, 11, 20, 12, 0, 0); // 20/12/2026 19:00 UTC+7

    const st = {
      orders: [
        { id: 'DH_EXP_SOON', status: 'success', pkg: 'VIP1', email: 'a@test.com', expDate: '22/12/2026' },   // dl = 2 -> push!
        { id: 'DH_LONG_TERM', status: 'success', pkg: 'VIP2', email: 'b@test.com', expDate: '30/12/2026' },  // dl = 10 -> skip
        { id: 'DH_ALREADY_EXP', status: 'success', pkg: 'VIP1', email: 'a@test.com', expDate: '19/12/2026' },// dl = -1 -> skip
        { id: 'DH_LIFETIME', status: 'success', pkg: 'LT', email: 'b@test.com', expDate: 'Vĩnh viễn' },      // skip
        { id: 'DH_GONE_SUB', status: 'success', pkg: 'VIP1', email: 'gone@test.com', expDate: '21/12/2026' } // 410 Gone -> prune!
      ]
    };

    const calls = [];
    const mockFetch = vi.fn(async (url, init) => {
      calls.push({ url, auth: init.headers.Authorization, encoding: init.headers['Content-Encoding'] });
      if (url.endsWith('/gone')) return { ok: false, status: 410 };
      return { ok: true, status: 201 };
    });

    const res1 = await runExpiryPushCron(st, env, KV, now, null, mockFetch);
    expect(res1).toEqual({ sent: 1, pruned: 1 });
    expect(calls.map(c => c.url)).toEqual(['https://push.test.local/a', 'https://push.test.local/gone']);
    expect(calls[0].encoding).toBe('aes128gcm');
    expect(calls[0].auth).toMatch(/^vapid t=.+, k=.+$/);

    // Sub 410 phải bị xóa khỏi KV PUSH_SUBS
    const subsAfter = JSON.parse(await KV.get('PUSH_SUBS'));
    expect(subsAfter.hash_gone).toBeUndefined();
    expect(subsAfter.hash_a).toBeTruthy();
    expect(subsAfter.hash_b).toBeTruthy();

    // Chạy lại cùng kỳ -> chống gửi trùng hoàn toàn
    calls.length = 0;
    const res2 = await runExpiryPushCron(st, env, KV, now + 3600 * 1000, null, mockFetch);
    expect(res2).toEqual({ sent: 0, pruned: 0 });
    expect(calls.length).toBe(0);

    // Khi đơn được gia hạn sang expDate mới (25/01/2027) và tới hạn D-2 -> cho phép gửi lại bình thường
    st.orders[0].expDate = '25/01/2027';
    const laterNow = Date.UTC(2027, 0, 23, 12, 0, 0);
    const res3 = await runExpiryPushCron(st, env, KV, laterNow, null, mockFetch);
    expect(res3).toEqual({ sent: 1, pruned: 0 });
    expect(calls.length).toBe(1);
    expect(calls[0].url).toBe('https://push.test.local/a');
  });

  it('sendWebPush trả gone=true khi push service phản hồi 404', async () => {
    const vapid = await generateTestVapidKeys();
    const subKeys = await generateSubscriberKeys();
    const res = await sendWebPush(
      { endpoint: 'https://push.test.local/missing', keys: subKeys },
      { title: 'Ping' },
      { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey },
      async () => ({ ok: false, status: 404 })
    );
    expect(res).toEqual({ ok: false, status: 404, gone: true });
  });
});
