import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as workerMod from '../worker.js';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function setupDomFromFile(rel) {
  const html = readSrc(rel);
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  document.body.innerHTML = (bodyMatch ? bodyMatch[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '');
}

describe('Admin Packages "Ẩn DP" (Hide from Order Modal Dropdown)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('toggles hideDp on package cards, hides package in new order modal dropdown, and preserves existing orders using that package', { timeout: 15000 }, async () => {
    setupDomFromFile('admin.html');
    const pkgPayload = [
      { id: 't1', name: 'Gói 1 tháng', vnd: 60000, cny: 15.5, time: 1, data: '100GB', dev: '1 Thiết bị', category: ['cycle'] },
      { id: 't2', name: 'Gói 1 tháng', vnd: 70000, cny: 18, time: 1, data: '500GB', dev: '3 Thiết bị', category: ['cycle'], hideDp: false },
    ];
    globalThis.fetch = vi.fn().mockImplementation(async (url) => {
      if (String(url).includes('/api/packages')) {
        return { ok: true, json: async () => ({ ok: true, packages: pkgPayload }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });

    const mod = await import('../src/admin.js');
    await mod.loadAdminPkgs();
    const dpBtn = document.querySelector('[data-pkg-id="t2"] [data-action="toggle-hide-dp"]');
    expect(dpBtn).toBeTruthy();
    expect(dpBtn.textContent).toContain('Ẩn DP');
    expect(dpBtn.getAttribute('onclick')).toBe('toggleHideDpPkg(1)');
    expect(typeof window.toggleHideDpPkg).toBe('function');

    window.toggleHideDpPkg(1);
    const dpBtnAfter = document.querySelector('[data-pkg-id="t2"] [data-action="toggle-hide-dp"]');
    expect(dpBtnAfter.textContent).toContain('Hiện DP');
    expect(document.querySelector('[data-pkg-id="t2"]').textContent).toContain('ĐÃ ẨN DP');

    // New order modal dropdown MUST hide t2
    window.ordersDb = [
      { id: 'DHEXIST0001', email: 'exist@test.com', pkgId: 't2', pkg: 'Gói 1 tháng – 70.000VND/¥18 (500GB)', status: 'success', totalVnd: 70000, days: 30, expDate: '30/12/2026' },
    ];
    mod.openOrdModal(null);
    const newOpts = [...document.querySelectorAll('#mOPkg option')].map(o => o.value);
    expect(newOpts).toContain('t1');
    expect(newOpts).not.toContain('t2');

    // Editing an existing order that already uses t2 MUST still keep t2 visible and selected!
    mod.openOrdModal('DHEXIST0001');
    const editOpts = [...document.querySelectorAll('#mOPkg option')].map(o => o.value);
    expect(editOpts).toContain('t2');
    expect(document.getElementById('mOPkg').value).toBe('t2');
  });

  it('worker POST /api/packages persists hideDp flag in ALL_PACKAGES', async () => {
    const kvStore = new Map([
      ['ALL_CMS', JSON.stringify({ settings: {} })],
      ['ALL_PACKAGES', '[]'],
    ]);
    const mockKV = {
      get: async k => kvStore.get(k) ?? null,
      put: async (k, v) => { kvStore.set(k, v); },
      delete: async k => { kvStore.delete(k); },
    };
    const env = { VPN_KV3: mockKV, ADMIN_PASSWORD: 'adm', WEB_API_SECRET2: 'sec2' };
    const ctx = { waitUntil: () => {} };

    const loginRes = await workerMod.default.fetch(
      new Request('https://worker.example.com/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'adm', dev: { id: 'dev1', ua: 'test' } }),
      }),
      env,
      ctx
    );
    const { token } = await loginRes.json();
    expect(token).toBeTruthy();

    const saveRes = await workerMod.default.fetch(
      new Request('https://worker.example.com/api/packages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          packages: [
            { id: 't1', name: 'Gói 1 tháng', vnd: 60000, cny: 15.5, time: 1, data: '100GB', hideDp: true },
          ],
        }),
      }),
      env,
      ctx
    );
    expect(saveRes.status).toBe(200);
    const saved = JSON.parse(kvStore.get('ALL_PACKAGES'));
    expect(saved[0].hideDp).toBe(true);
  });

  it('saveAllPkgs broadcasts sync cleanly without broadcastAdminSync ReferenceError or error toast', async () => {
    setupDomFromFile('admin.html');
    const pkgPayload = [
      { id: 't1', name: 'Gói 1 tháng', vnd: 60000, cny: 15.5, time: 1, data: '100GB', dev: '1 Thiết bị', category: ['cycle'] },
    ];
    let savedPkgs = false;
    globalThis.fetch = vi.fn().mockImplementation(async (url, opts) => {
      if (String(url).includes('/api/packages') && opts?.method === 'POST') {
        savedPkgs = true;
        return { ok: true, json: async () => ({ ok: true }) };
      }
      if (String(url).includes('/api/packages')) {
        return { ok: true, json: async () => ({ ok: true, packages: pkgPayload }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });

    const mod = await import('../src/admin.js');
    await mod.loadAdminPkgs();
    await window.saveAllPkgs();

    expect(savedPkgs).toBe(true);
    const bodyText = document.body.textContent || '';
    expect(bodyText).toContain('Đã lưu 1 gói cước thành công');
    expect(bodyText).not.toContain('broadcastAdminSync');
    expect(bodyText).not.toContain('Lỗi lưu cửa hàng');
  });
});
