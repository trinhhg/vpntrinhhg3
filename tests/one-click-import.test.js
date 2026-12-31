import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function setupBrowserEnv() {
  window.matchMedia = vi.fn().mockImplementation(q => ({
    matches: false,
    media: q,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn()
  }));
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    fillRect: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(),
    fill: vi.fn(), rect: vi.fn(), roundRect: vi.fn(), save: vi.fn(), restore: vi.fn(),
    fillText: vi.fn(), measureText: vi.fn(() => ({ width: 0 }))
  }));
}

describe('Portal 1-Click Import (Official Logos, Hidden Input, Collapsible Slots, Modal)', () => {
  let mod;
  let fetchMock;
  let verifyState;

  beforeEach(async () => {
    vi.resetModules();
    localStorage.clear();
    setupBrowserEnv();
    verifyState = { expired: false, verifyCalls: 0, subLinkCalls: 0 };

    const rawHtml = readSrc('index.html');
    const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    document.body.innerHTML = bodyMatch ? bodyMatch[1] : rawHtml;

    fetchMock = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.includes('/api/public/config')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            blur: [false, false, false],
            lock: [false, false, false],
            verify: [false, false, true],
            qrExpireSeconds: 30,
            emailVerifyTtlHours: 1,
            oneClickImportEnabled: true,
            showSubLinkInput: false,
            collapseSubSlots: false,
            collapsedSubSlotList: [2, 3]
          })
        };
      }
      if (u.includes('/api/public/translations')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, translations: {} }) };
      }
      if (u.includes('/api/public/verify_email')) {
        verifyState.verifyCalls++;
        const payload = JSON.parse(opts.body || '{}');
        if (String(payload.email || '').toLowerCase() !== 'khach@example.com') {
          return {
            ok: false,
            status: 403,
            json: async () => ({ ok: false, error: 'Email không khớp với đơn hàng này.' })
          };
        }
        verifyState.expired = false;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            token: 'abcdef1234567890abcdef1234567890',
            ttlSeconds: 30,
            expiresAt: Date.now() + 30000
          })
        };
      }
      if (u.includes('/api/public/sub_link')) {
        verifyState.subLinkCalls++;
        const payload = JSON.parse(opts.body || '{}');
        if (!payload.verifyToken || verifyState.expired) {
          return {
            ok: false,
            status: 401,
            json: async () => ({ ok: false, needEmailVerify: true, error: 'Cần xác minh email' })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            url: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=secretToken123#VPNTrinhHg'
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });

    globalThis.fetch = fetchMock;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    mod = await import('../src/customer.js');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('buildAppImportUrl tạo đúng deep link cho Hiddify (URL thô không percent-encode), FlClash, Karing và từ chối URL không hợp lệ', () => {
    const raw = 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=abc123#VPNTrinhHg';
    expect(mod.buildAppImportUrl('hiddify', raw)).toBe(
      'hiddify://import/https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=abc123#VPNTrinhHg'
    );
    expect(mod.buildAppImportUrl('flclash', raw)).toBe(
      `flclash://install-config?url=${encodeURIComponent(raw)}&name=VPNTrinhHg`
    );
    expect(mod.buildAppImportUrl('karing', raw)).toBe(
      `karing://install-config?url=${encodeURIComponent(raw)}&name=VPNTrinhHg`
    );
    expect(mod.buildAppImportUrl('hiddify', '')).toBe('');
    expect(mod.buildAppImportUrl('unknown', raw)).toBe('');
  });

  it('3 nút hiển thị logo thật từng app, mặc định ẩn ô <input>, khi khóa chỉ làm xám nút + hiện dòng thông báo dưới nút và bật lại được <input>', () => {
    mod.updatePortalInfo({
      id: 'DH123456',
      email: 'kha***************',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      oneClickImportEnabled: true,
      showSubLinkInput: false,
      hasInfo1: true, info1: 'https://vpntrinhhg.pages.dev/........................................',
      blur1: false, lock1: true, verify1: false,
      hasInfo2: false, info2: '', blur2: false, lock2: false, verify2: false,
      hasInfo3: true, info3: 'https://vpntrinhhg3.pages.dev/........................................',
      blur3: false, lock3: false, verify3: true
    });

    // Mặc định ẩn ô input text link sub
    expect(document.getElementById('subLink3')).toBeNull();

    // 3 nút có img logo thật & 2 dòng nhãn
    const bHid = document.getElementById('btnImportHiddify3');
    const bFlc = document.getElementById('btnImportFlclash3');
    const bKar = document.getElementById('btnImportKaring3');
    expect(bHid.querySelector('img').getAttribute('src')).toBe('/assets/apps/hiddify.svg');
    expect(bFlc.querySelector('img').getAttribute('src')).toBe('/assets/apps/flclash.png');
    expect(bKar.querySelector('img').getAttribute('src')).toBe('/assets/apps/karing.png');
    expect(bHid.textContent.replace(/\s+/g, ' ').trim()).toBe('Nhập vào Hiddify');
    expect(bFlc.textContent.replace(/\s+/g, ' ').trim()).toBe('Nhập vào FlClash');
    expect(bKar.textContent.replace(/\s+/g, ' ').trim()).toBe('Nhập vào Karing');

    // Slot #1 bị lock -> KHÔNG có hộp mờ phủ nút; các nút xám & disabled, 1 dòng thông báo hiện gọn dưới nút
    expect(document.getElementById('subActionLockOverlay1')).toBeNull();
    const lockNotice1 = document.getElementById('subLockNotice1');
    expect(lockNotice1).toBeTruthy();
    expect(lockNotice1.classList.contains('hidden')).toBe(false);
    expect(lockNotice1.textContent).toContain('Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!');
    expect(document.getElementById('btnCopySub1').disabled).toBe(true);
    expect(document.getElementById('btnCopySub1').classList.contains('grayscale')).toBe(true);
    expect(document.getElementById('btnQrSub1').disabled).toBe(true);
    expect(document.getElementById('btnImportHiddify1').disabled).toBe(true);

    // Slot #3 mở -> dòng thông báo khóa ẩn
    expect(document.getElementById('subLockNotice3').classList.contains('hidden')).toBe(true);

    // Kể cả khi payload cũ có showSubLinkInput: true -> Portal vẫn KHÔNG bao giờ vẽ ô <input> text Link Sub (chỉ giữ nút thao tác gọn)
    mod.updatePortalInfo({
      id: 'DH123456',
      email: 'kha***************',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      oneClickImportEnabled: true,
      showSubLinkInput: true,
      hasInfo3: true, info3: 'https://vpntrinhhg3.pages.dev/........................................',
      blur3: false, lock3: false, verify3: true
    });
    expect(document.getElementById('subLink3')).toBeNull();
    expect(document.getElementById('btnCopySub3')).toBeTruthy();
    expect(document.getElementById('btnQrSub3')).toBeTruthy();
  });

  it('Thu gọn các slot phụ tùy chỉnh (#1,#2 hoặc #2,#3) vào mũi tên và giữ trạng thái mở khi polling', () => {
    const baseOrder = {
      id: 'DH777888',
      email: 'kha***************',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      oneClickImportEnabled: true,
      showSubLinkInput: false,
      collapseSubSlots: true,
      collapsedSubSlotList: [1, 2],
      hasInfo1: true, info1: 'https://vpntrinhhg.pages.dev/........................................',
      blur1: false, lock1: false, verify1: false,
      hasInfo2: false, info2: '', blur2: false, lock2: false, verify2: false,
      hasInfo3: true, info3: 'https://vpntrinhhg3.pages.dev/........................................',
      blur3: false, lock3: false, verify3: true
    };

    mod.updatePortalInfo(baseOrder);
    const toggleBtn = document.getElementById('portalExtraSlotsToggle');
    const body = document.getElementById('portalExtraSlotsBody');
    expect(toggleBtn.textContent).toContain('#1, #2');
    expect(body.classList.contains('hidden')).toBe(true);
    expect(body.querySelector('#subSlotCard1')).toBeTruthy();
    expect(body.querySelector('#subSlotCard2')).toBeTruthy();
    expect(body.querySelector('#subSlotCard3')).toBeNull();

    // Bấm mở rộng -> mở ra, sau đó polling cập nhật vẫn giữ trạng thái mở
    window.togglePortalExtraSlots();
    expect(document.getElementById('portalExtraSlotsBody').classList.contains('hidden')).toBe(false);
    mod.updatePortalInfo({ ...baseOrder });
    expect(document.getElementById('portalExtraSlotsBody').classList.contains('hidden')).toBe(false);
  });

  it('Xác minh email xong mở Modal #appImportModal có nút bấm lại; trong TTL bấm tiếp không hỏi lại; hết TTL hỏi lại', async () => {
    mod.updatePortalInfo({
      id: 'DH998877',
      email: 'kha***************',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      oneClickImportEnabled: true,
      showSubLinkInput: false,
      hasInfo3: true,
      info3: 'https://vpntrinhhg3.pages.dev/........................................',
      blur3: false,
      lock3: false,
      verify3: true
    });

    await mod.importToApp('subLink3', 'hiddify');
    expect(document.getElementById('emailVerifyModal').classList.contains('hidden')).toBe(false);
    expect(verifyState.subLinkCalls).toBe(0);

    document.getElementById('emailVerifyInput').value = 'khach@example.com';
    await window.submitEmailVerifyModal({ preventDefault: () => {} });
    expect(verifyState.verifyCalls).toBe(1);
    expect(verifyState.subLinkCalls).toBe(1);
    expect(document.getElementById('emailVerifyModal').classList.contains('hidden')).toBe(true);

    const appModal = document.getElementById('appImportModal');
    const appAction = document.getElementById('appImportModalAction');
    expect(appModal.classList.contains('hidden')).toBe(false);
    expect(appAction.textContent.trim()).toBe('Nhập vào Hiddify ngay');
    expect(appAction.getAttribute('href')).toContain('hiddify://import/');

    window.closeAppImportModal();
    expect(appModal.classList.contains('hidden')).toBe(true);

    await mod.importToApp('subLink3', 'flclash');
    expect(verifyState.verifyCalls).toBe(1);
    expect(verifyState.subLinkCalls).toBe(2);
    expect(appModal.classList.contains('hidden')).toBe(true);

    verifyState.expired = true;
    await mod.importToApp('subLink3', 'karing');
    expect(document.getElementById('emailVerifyModal').classList.contains('hidden')).toBe(false);
  });

  it('Chuyển đơn liên tiếp hủy phản hồi cũ và kích hoạt đầy đủ nút COPY / LẤY QR / Nhập app của đơn mới', async () => {
    let resolveSlowA;
    const slowOrderA = {
      id: 'DHORDERAAA01',
      email: 'aaa***@gmail.com',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      showSubLinkInput: false,
      oneClickImportEnabled: true,
      hasInfo1: false, lock1: false,
      hasInfo2: false, lock2: false,
      hasInfo3: false, lock3: false
    };
    const fastOrderB = {
      id: 'DHORDERBBB02',
      email: 'bbb***@gmail.com',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      showSubLinkInput: false,
      oneClickImportEnabled: true,
      hasInfo1: false, lock1: false,
      hasInfo2: false, lock2: false,
      hasInfo3: true, info3: 'https://vpntrinhhg3.pages.dev/........................................',
      blur3: false, lock3: false, verify3: false
    };

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.includes('/api/public/lookup')) {
        const body = JSON.parse(opts.body || '{}');
        if (body.q === 'DHORDERAAA01') {
          await new Promise((resolve) => { resolveSlowA = resolve; });
          return { ok: true, status: 200, json: async () => ({ ok: true, found: true, order: slowOrderA, schemaField: 'info3' }) };
        }
        if (body.q === 'DHORDERBBB02') {
          return { ok: true, status: 200, json: async () => ({ ok: true, found: true, order: fastOrderB, schemaField: 'info3' }) };
        }
      }
      return origFetch(url, opts);
    });

    const pA = mod.openPortalByOrderId('DHORDERAAA01', true);
    const okB = await mod.openPortalByOrderId('DHORDERBBB02', true);
    expect(okB).toBe(true);
    if (resolveSlowA) resolveSlowA();
    await pA;

    expect(document.getElementById('displayOrderId').innerText).toBe('DHORDERBBB02');
    expect(document.getElementById('loginInput').value).toBe('DHORDERBBB02');
    expect(document.getElementById('btnCopySub3').disabled).toBe(false);
    expect(document.getElementById('btnQrSub3').disabled).toBe(false);
    expect(document.getElementById('btnImportHiddify3').disabled).toBe(false);
  });

  it('bootCustomerApp trên route /portal/order/DH... gọi lookup song song không bị /api/public/config chậm chặn', async () => {
    let resolveSlowConfig;
    const orderData = {
      id: 'DHORDERBBB02',
      email: 'bbb***@gmail.com',
      status: 'success',
      expDate: '31/12/2026',
      schemaField: 'info3',
      showSubLinkInput: false,
      oneClickImportEnabled: true,
      hasInfo3: true,
      info3: 'https://vpntrinhhg3.pages.dev/........................................',
      lock3: false
    };

    const lookupPromiseSeen = { calledBeforeConfigResolved: false };
    let configResolved = false;

    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.includes('/api/public/config')) {
        await new Promise((r) => { resolveSlowConfig = r; });
        configResolved = true;
        return { ok: true, status: 200, json: async () => ({ ok: true, oneClickImportEnabled: true, showSubLinkInput: false }) };
      }
      if (u.includes('/api/public/lookup')) {
        lookupPromiseSeen.calledBeforeConfigResolved = !configResolved;
        return { ok: true, status: 200, json: async () => ({ ok: true, found: true, order: orderData, schemaField: 'info3' }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, translations: {} }) };
    });

    window.__BOOT_PORTAL_OID__ = 'DHORDERBBB02';
    window.history.replaceState({}, '', '/portal/order/DHORDERBBB02');

    const bootPromise = mod.bootCustomerApp();
    await new Promise((r) => setTimeout(r, 30));

    expect(lookupPromiseSeen.calledBeforeConfigResolved).toBe(true);
    expect(document.getElementById('view-portal').classList.contains('active')).toBe(true);
    expect(document.getElementById('displayOrderId').innerText).toBe('DHORDERBBB02');

    if (resolveSlowConfig) resolveSlowConfig();
    await bootPromise;
    delete window.__BOOT_PORTAL_OID__;
    window.history.replaceState({}, '', '/');
  });
});
