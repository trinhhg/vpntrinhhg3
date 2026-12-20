import { describe, it, expect, vi } from 'vitest';
import workerDefault, {
  DEFAULT_PUSH_CONFIG,
  isPushEventEnabled,
  renderPushTemplate,
  sendWebpushrNotification,
  runExpiryPushCron
} from '../worker.js';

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

describe('Webpushr REST API Integration', () => {
  it('sendWebpushrNotification gọi đúng endpoint, headers và body attribute', async () => {
    const mockFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    const res = await sendWebpushrNotification(
      { WEBPUSHR_KEY: 'k_test', WEBPUSHR_AUTH_TOKEN: 't_test' },
      {
        title: 'Đơn kích hoạt',
        message: 'Đã sẵn sàng',
        target_url: 'https://vpntrinhhg3.pages.dev/portal/order/DH123456',
        order_id: 'DH123456'
      },
      mockFetch
    );

    expect(res).toEqual({ ok: true, status: 200, data: null });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.webpushr.com/v1/notification/send/attribute');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      webpushrKey: 'k_test',
      webpushrAuthToken: 't_test'
    });
    expect(JSON.parse(init.body)).toEqual({
      title: 'Đơn kích hoạt',
      message: 'Đã sẵn sàng',
      target_url: 'https://vpntrinhhg3.pages.dev/portal/order/DH123456',
      attribute: { order_id: 'DH123456' }
    });
  });

  it('sendWebpushrNotification bỏ qua an toàn khi thiếu env key hoặc lỗi mạng', async () => {
    const mockFetch = vi.fn();
    expect(await sendWebpushrNotification({}, { order_id: 'DH123456' }, mockFetch)).toEqual({ ok: false, skipped: true });
    expect(await sendWebpushrNotification({ WEBPUSHR_KEY: 'only_key' }, { order_id: 'DH123456' }, mockFetch)).toEqual({ ok: false, skipped: true });
    expect(await sendWebpushrNotification({ WEBPUSHR_KEY: 'k', WEBPUSHR_AUTH_TOKEN: 't' }, {}, mockFetch)).toEqual({ ok: false, skipped: true });
    expect(mockFetch).not.toHaveBeenCalled();

    const failFetch = vi.fn(async () => { throw new Error('network down'); });
    const errRes = await sendWebpushrNotification(
      { WEBPUSHR_KEY: 'k', WEBPUSHR_AUTH_TOKEN: 't' },
      { title: 'T', message: 'M', target_url: '/', order_id: 'DH123456' },
      failFetch
    );
    expect(errRes).toEqual({ ok: false, error: 'network down' });
  });

  it('runExpiryPushCron chỉ gửi đơn còn 1..3 ngày qua Webpushr, chống trùng cùng expDate và bỏ qua khi thiếu key', async () => {
    const KV = createMemoryKv();
    const now = Date.UTC(2026, 11, 20, 12, 0, 0); // 20/12/2026 19:00 UTC+7
    const st = {
      orders: [
        { id: 'DHSOON000001', status: 'success', pkg: 'VIP1', expDate: '22/12/2026' },
        { id: 'DHLATER00002', status: 'success', pkg: 'VIP2', expDate: '30/12/2026' },
        { id: 'DHEXPIRED003', status: 'success', pkg: 'VIP1', expDate: '19/12/2026' },
        { id: 'DHLIFETIME04', status: 'success', pkg: 'LT', expDate: 'Vĩnh viễn' }
      ]
    };

    const mockFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    expect(await runExpiryPushCron(st, {}, KV, now, null, mockFetch)).toEqual({ sent: 0 });
    expect(mockFetch).not.toHaveBeenCalled();

    const env = { WEBPUSHR_KEY: 'k_cron', WEBPUSHR_AUTH_TOKEN: 't_cron' };
    const r1 = await runExpiryPushCron(st, env, KV, now, null, mockFetch, { PD: 'https://vpntrinhhg3.pages.dev' });
    expect(r1).toEqual({ sent: 1 });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body1 = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body1.attribute).toEqual({ order_id: 'DHSOON000001' });
    expect(body1.target_url).toBe('https://vpntrinhhg3.pages.dev/portal/order/DHSOON000001');

    // Chạy lại cùng kỳ -> chống gửi trùng
    const r2 = await runExpiryPushCron(st, env, KV, now + 3600 * 1000, null, mockFetch);
    expect(r2).toEqual({ sent: 0 });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Gia hạn sang expDate mới -> được gửi lại khi tới D-2
    st.orders[0].expDate = '25/01/2027';
    const r3 = await runExpiryPushCron(st, env, KV, Date.UTC(2027, 0, 23, 12, 0, 0), null, mockFetch);
    expect(r3).toEqual({ sent: 1 });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('GET /api/public/config không còn vapidPublicKey và các route /api/public/push/* cũ đã bị gỡ', async () => {
    const KV = createMemoryKv({
      ALL_CMS: JSON.stringify({ settings: {} }),
      GUIDES: JSON.stringify({})
    });
    const env = { VPN_KV: KV };

    const cfgRes = await workerDefault.fetch(new Request('https://test.local/api/public/config'), env, { waitUntil() {} });
    const cfgJson = await cfgRes.json();
    expect(cfgRes.status).toBe(200);
    expect('vapidPublicKey' in cfgJson).toBe(false);

    const subRes = await workerDefault.fetch(new Request('https://test.local/api/public/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'DH123456' })
    }), env, { waitUntil() {} });
    expect(await subRes.text()).toBe('API Online - /api/public/push/subscribe');

    const unsubRes = await workerDefault.fetch(new Request('https://test.local/api/public/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: 'https://example.com' })
    }), env, { waitUntil() {} });
    expect(await unsubRes.text()).toBe('API Online - /api/public/push/unsubscribe');
    expect(await KV.get('PUSH_SUBS')).toBeNull();
  });

  it('sendWebpushrNotification hỗ trợ mode=all và attribute tùy chỉnh (role=admin)', async () => {
    const mockFetch = vi.fn(async () => ({ ok: true, status: 200, text: async () => '{"status":"success"}' }));
    const env = { WEBPUSHR_KEY: 'k', WEBPUSHR_AUTH_TOKEN: 't' };

    const rAll = await sendWebpushrNotification(env, { title: 'Sale', message: 'Giam 20%', target_url: '/#packages', mode: 'all' }, mockFetch);
    expect(rAll.ok).toBe(true);
    expect(mockFetch.mock.calls[0][0]).toBe('https://api.webpushr.com/v1/notification/send/all');
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ title: 'Sale', message: 'Giam 20%', target_url: '/#packages' });

    const rAdmin = await sendWebpushrNotification(env, { title: 'Don moi', message: 'DH1', target_url: '/admin', attribute: { role: 'admin' } }, mockFetch);
    expect(rAdmin.ok).toBe(true);
    expect(mockFetch.mock.calls[1][0]).toBe('https://api.webpushr.com/v1/notification/send/attribute');
    expect(JSON.parse(mockFetch.mock.calls[1][1].body).attribute).toEqual({ role: 'admin' });
  });

  it('isPushEventEnabled và renderPushTemplate dùng đúng mặc định và override từ cms.pushConfig', () => {
    expect(DEFAULT_PUSH_CONFIG.events.new).toBe(true);
    expect(DEFAULT_PUSH_CONFIG.events.failed).toBe(false);
    expect(isPushEventEnabled({}, 'new')).toBe(true);
    expect(isPushEventEnabled({}, 'failed')).toBe(false);
    expect(isPushEventEnabled({ pushConfig: { enabled: false } }, 'new')).toBe(false);
    expect(isPushEventEnabled({ pushConfig: { enabled: true, events: { exp: false } } }, 'exp')).toBe(false);

    const rendered = renderPushTemplate(
      { pushConfig: { templates: { data_done: { title: 'Data {id}', message: 'Da dung {gb}GB goi {pkg}', target_url: '/portal/order/{id}' } } } },
      'data_done',
      { id: 'DH123456', gb: '88', pkg: 'VIP1' }
    );
    expect(rendered).toEqual({ title: 'Data DH123456', message: 'Da dung 88GB goi VIP1', target_url: '/portal/order/DH123456' });

    expect(DEFAULT_PUSH_CONFIG.events.support).toBe(true);
    expect(DEFAULT_PUSH_CONFIG.templates.support.target_url).toBe('/portal/order/{id}');
    const aliased = renderPushTemplate(
      { pushConfig: { templates: { support: { title: 'Ho tro {orderId}', message: '{pkgName} HSD {exp} ({reason})', target_url: '/portal/order/{orderId}' } } } },
      'support',
      { orderId: 'DH555666', pkgName: 'VIP2', exp: '30/12/2026', reason: 'Can huong dan' }
    );
    expect(aliased).toEqual({ title: 'Ho tro DH555666', message: 'VIP2 HSD 30/12/2026 (Can huong dan)', target_url: '/portal/order/DH555666' });
  });

  it('runExpiryPushCron tôn trọng công tắc pushConfig.events.exp === false và template tùy chỉnh', async () => {
    const KV = createMemoryKv();
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    const env = { WEBPUSHR_KEY: 'k', WEBPUSHR_AUTH_TOKEN: 't' };
    const mockFetch = vi.fn(async () => ({ ok: true, status: 200, text: async () => '{}' }));

    const stDisabled = {
      cms: { pushConfig: { enabled: true, events: { exp: false } } },
      orders: [{ id: 'DHSOON000001', status: 'success', pkg: 'VIP1', expDate: '22/12/2026' }]
    };
    expect(await runExpiryPushCron(stDisabled, env, KV, now, null, mockFetch)).toEqual({ sent: 0, disabled: true });
    expect(mockFetch).not.toHaveBeenCalled();

    const stCustom = {
      cms: { pushConfig: { enabled: true, events: { exp: true }, templates: { exp: { title: 'Nhac {id} ({daysLeft}d)', message: 'Het han {expDate}', target_url: '/portal/order/{id}' } } } },
      orders: [{ id: 'DHSOON000001', status: 'success', pkg: 'VIP1', expDate: '22/12/2026' }]
    };
    expect(await runExpiryPushCron(stCustom, env, KV, now, null, mockFetch)).toEqual({ sent: 1 });
    const sentBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(sentBody.title).toBe('Nhac DHSOON000001 (2d)');
    expect(sentBody.message).toBe('Het han 22/12/2026');
  });

  it('GET /api/admin/push/status và POST /api/admin/push/send yêu cầu auth Admin và gửi đúng Webpushr', async () => {
    const KV = createMemoryKv({
      ALL_CMS: JSON.stringify({ settings: {}, pushConfig: { enabled: true, events: { data_done: true }, templates: {} } })
    });
    const env = { VPN_KV: KV, ADMIN_PASSWORD: 'testpass_push', WEBPUSHR_KEY: 'wk', WEBPUSHR_AUTH_TOKEN: 'wt' };

    const unauth = await workerDefault.fetch(new Request('https://test.local/api/admin/push/status'), env, { waitUntil() {} });
    expect(unauth.status).toBe(401);

    const loginRes = await workerDefault.fetch(new Request('https://test.local/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'testpass_push' })
    }), env, { waitUntil() {} });
    expect(loginRes.status).toBe(200);
    const { token } = await loginRes.json();
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const stRes = await workerDefault.fetch(new Request('https://test.local/api/admin/push/status', { headers: authHeaders }), env, { waitUntil() {} });
    expect(stRes.status).toBe(200);
    expect(await stRes.json()).toEqual({ ok: true, configured: true, hasKey: true, hasToken: true });

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, text: async () => '{"status":"success"}' }));
    try {
      const evRes = await workerDefault.fetch(new Request('https://test.local/api/admin/push/send', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ eventKey: 'data_done', orderId: 'DH99990001', vars: { gb: '45', pkg: 'VIP1' } })
      }), env, { waitUntil() {} });
      expect(evRes.status).toBe(200);
      const evJson = await evRes.json();
      expect(evJson.ok).toBe(true);
      expect(JSON.parse(globalThis.fetch.mock.calls[0][1].body).attribute).toEqual({ order_id: 'DH99990001' });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
