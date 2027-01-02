import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function setupDomFromFile(rel) {
  const html = readSrc(rel);
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  document.body.innerHTML = (bodyMatch ? bodyMatch[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '');
}

function makeMockKV(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    store,
    async get(k) { return store.has(k) ? store.get(k) : null; },
    async put(k, v) { store.set(k, String(v)); },
    async delete(k) { store.delete(k); },
    async list() { return { keys: [...store.keys()].map(name => ({ name })) }; },
  };
}

describe('Admin Upgrade 2026: Link Sub Smart Sync, Kho Thật Export, Prism UI & Cleanup', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Đã xóa sạch các file deploy.ps1 thừa và giữ nguyên index.html', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'deploy.ps1'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'payment-webhook/deploy.ps1'))).toBe(false);
    const adminHtml = readSrc('admin.html');
    expect(adminHtml).not.toContain('fa-calendar-lock');
    expect(adminHtml).not.toContain('id="mLEExpSyncHint"');
    expect(adminHtml).toContain('id="mLPortalLink"');
    expect(adminHtml).toMatch(/id="mLIdx"[\s\S]*?<\/div>\s*<\/div>\s*<div id="mLOrderSyncBox"/);
  });

  it('2. Link Sub smart modal: Gỡ liên kết / Sửa tay HSD / Gán mã đơn mới giữ nguyên token và không bị đơn cũ ghi đè', async () => {
    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const mod = await import('../src/admin.js');

    const maskedUrl = 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=keep_token_123';
    window.ordersDb = [
      { id: 'DHOLD0000001', email: 'old@test.com', expDate: '17/01/2027', status: 'success', info3: maskedUrl },
      { id: 'DHNEW0000002', email: 'new@test.com', expDate: '31/12/2027', status: 'success' },
    ];
    window.linksDb = [
      {
        id: 'LNK-1',
        orig: 'https://sub.liangxin.test/api/v1/client/subscribe?token=abc',
        provider: 'lx',
        protocol: 'v1',
        masked: maskedUrl,
        email: 'old@test.com',
        expDate: '17/01/2027',
        orderId: 'DHOLD0000001',
        linkIndex: '1',
        isLocked: true,
      },
    ];

    // Mở modal trên link đang đồng bộ -> HSD readonly theo đơn cũ
    mod.openLnkModal('LNK-1');
    const expInp = document.getElementById('mLEExp');
    expect(expInp.readOnly).toBe(true);
    expect(expInp.value).toBe('17/01/2027');

    // Bấm Gỡ liên kết -> giữ nguyên link cũ, mở khóa ô HSD ngay lập tức
    window.unlinkOrderFromLinkModal();
    expect(document.getElementById('mLOrderId').value).toBe('');
    expect(document.getElementById('mLManualExp').checked).toBe(true);
    expect(expInp.readOnly).toBe(false);

    // Nhập HSD tay mới trong tương lai và Lưu -> giữ nguyên masked token, tự mở khóa isLocked, gắn manualExp=true
    expInp.value = '28/02/2028';
    await window.saveLnkEdit();
    expect(window.linksDb[0].masked).toBe(maskedUrl);
    expect(window.linksDb[0].orderId).toBeUndefined();
    expect(window.linksDb[0].manualExp).toBe(true);
    expect(window.linksDb[0].expDate).toBe('28/02/2028');
    expect(window.linksDb[0].isLocked).toBe(false);

    // linkBottom phải hiển thị HSD tay (28/02/2028) chứ không bị info3 của đơn cũ (17/01/2027) ghi đè!
    expect(window.linkBottom(window.linksDb[0])).toContain('28/02/2028');

    // Gán lại sang đơn mới DHNEW0000002 -> nạp HSD mới và bỏ manualExp
    mod.openLnkModal('LNK-1');
    document.getElementById('mLOrderId').value = 'DHNEW0000002';
    window.applyOrderToLinkModal();
    expect(expInp.value).toBe('31/12/2027');
    expect(document.getElementById('mLManualExp').checked).toBe(false);
    await window.saveLnkEdit();
    expect(window.linksDb[0].orderId).toBe('DHNEW0000002');
    expect(window.linksDb[0].manualExp).toBeUndefined();
    expect(window.linksDb[0].expDate).toBe('31/12/2027');
  });

  it('3. saveRootEdit() không ghi đè expDate của link khách thật, chỉ cập nhật badge 1 chân / 2 chân', async () => {
    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const mod = await import('../src/admin.js');

    const origUrl = 'https://sub.liangxin.test/api/v1/client/subscribe?token=node999';
    window.linkPoolDb = [{ id: 'POOL-1', url: origUrl, provider: 'lx', protocol: 'v1', verified: true, exp: '01/05/2027' }];
    window.linksDb = [
      { id: 'LNK-CUST', orig: origUrl, provider: 'lx', protocol: 'v1', masked: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=cust', email: 'vip@test.com', orderId: 'DHVIP001', expDate: '20/12/2027', linkIndex: '2' },
    ];

    window.openRootEditModal(origUrl);
    expect(document.getElementById('mRELegBadge').textContent).toBe('Link Đơn (1 chân)');
    document.getElementById('mREExp').value = '15/06/2027';
    await window.saveRootEdit();
    expect(window.linksDb[0].expDate).toBe('20/12/2027');
  });

  it('4. Worker runCron() không ghi đè expDate của link có manualExp=true', async () => {
    const workerMod = await import('../worker.js');
    const workerDefault = workerMod.default;
    const maskedUrl = 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=manualexp1';
    const kv = makeMockKV({
      ALL_LINKS: [
        {
          id: 'LNK-MAN',
          orig: 'https://sub.liangxin.test/api/v1/client/subscribe?token=abc',
          masked: maskedUrl,
          email: 'manual@test.com',
          orderId: 'DHOLD99',
          expDate: '25/12/2028',
          manualExp: true,
          isLocked: false,
        },
      ],
      LINK_POOL: [],
      ALL_CMS: { settings: { autoMigrateNode: false, autoMail: false } },
    });
    const env = {
      VPN_KV3: kv,
      ADMIN_PASSWORD: 'pw',
      SUPABASE_URL: 'https://supabase.test',
      SUPABASE_KEY: 'sk',
      WEB_INDEX: '3',
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
      if (String(u).includes('/ALL_ORDERS')) {
        return new Response(JSON.stringify([{ id: 'DHOLD99', email: 'manual@test.com', expDate: '01/01/2026', status: 'success', info3: maskedUrl }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    });

    const loginRes = await workerDefault.fetch(new Request('https://worker.test/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'pw' }),
    }), env, { waitUntil: () => {} });
    const { token } = await loginRes.json();

    const cronRes = await workerDefault.fetch(new Request('https://worker.test/api/admin/cron', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ force: true }),
    }), env, { waitUntil: () => {} });
    expect(cronRes.status).toBe(200);
    const savedLinks = JSON.parse(await kv.get('ALL_LINKS'));
    expect(savedLinks[0].expDate).toBe('25/12/2028');
    expect(savedLinks[0].isLocked).toBe(false);
  });

  it('5. exportProdToJson() luôn gọi Kho Thật (isTest=false), làm sạch cột thừa và đạt chuẩn evaluateOrdersImportJson()', async () => {
    setupDomFromFile('admin.html');
    const mod = await import('../src/admin.js');
    window.adminPkgsList = window.getDefaultAdminPkgs();
    window.isTestModeActive = true; // Dù đang ở Test Mode vẫn phải xuất Kho Thật!

    const prodRowWithLegacy = {
      id: 'DHPRODEXP001',
      email: 'prod@test.com',
      method: 'Ngân hàng VN',
      pkgId: 't1',
      qty: 1,
      pkg: 'Gói 1 tháng - 60,000VND / ¥15.5 (100GB)',
      pkgName: 'Gói 1 tháng',
      pkgData: '100GB',
      totalVnd: 60000,
      days: 30,
      expDate: '20/12/2027',
      status: 'success',
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, table: 'ALL_ORDERS', count: 1, orders: [prodRowWithLegacy] }),
    });
    globalThis.fetch = fetchMock;
    URL.createObjectURL = vi.fn(() => 'blob:mock-prod');
    URL.revokeObjectURL = vi.fn();

    const res = await mod.exportProdToJson();
    expect(res.ok).toBe(true);
    expect(res.count).toBe(1);
    expect(res.fileName).toMatch(/^Backup_Orders_PROD_\d{4}_\d{2}_\d{2}\.json$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/admin/prod/export');
    expect(String(fetchMock.mock.calls[0][0])).toContain('test=0');
    expect(res.orders[0].pkgName).toBeUndefined();
    expect(res.orders[0].pkgData).toBeUndefined();

    const evalRep = mod.evaluateOrdersImportJson(res.orders);
    expect(evalRep.okToOverwrite).toBe(true);
    expect(evalRep.legacyColsFound).toEqual([]);
  });

  it('6. Worker GET /api/admin/prod/export yêu cầu auth Admin và chỉ đọc bảng ALL_ORDERS', async () => {
    const workerMod = await import('../worker.js');
    const workerDefault = workerMod.default;
    const kv = makeMockKV({ ALL_LINKS: [], LINK_POOL: [], ALL_CMS: {} });
    const env = {
      VPN_KV3: kv,
      ADMIN_PASSWORD: 'pw',
      SUPABASE_URL: 'https://supabase.test',
      SUPABASE_KEY: 'sk',
      WEB_INDEX: '3',
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
      const urlStr = String(u);
      if (urlStr.includes('/ALL_ORDERS_TEST')) {
        throw new Error('Must NOT read ALL_ORDERS_TEST on prod export');
      }
      if (urlStr.includes('/ALL_ORDERS')) {
        return new Response(JSON.stringify([{ id: 'DHPROD1', email: 'a@b.com', pkg: 'Gói 1 tháng - 60,000VND / ¥15.5 (100GB)', pkgName: 'old', status: 'success' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    });

    const unauth = await workerDefault.fetch(new Request('https://worker.test/api/admin/prod/export?test=1'), env, { waitUntil: () => {} });
    expect(unauth.status).toBe(401);

    const loginRes = await workerDefault.fetch(new Request('https://worker.test/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'pw' }),
    }), env, { waitUntil: () => {} });
    const { token } = await loginRes.json();

    const okRes = await workerDefault.fetch(new Request('https://worker.test/api/admin/prod/export?test=1', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, 'X-Test-Mode': '1' },
    }), env, { waitUntil: () => {} });
    expect(okRes.status).toBe(200);
    const data = await okRes.json();
    expect(data.ok).toBe(true);
    expect(data.table).toBe('ALL_ORDERS');
    expect(data.orders[0].pkgName).toBeUndefined();
  });

  it('7. Prism UI Theme Engine & Settings UI: Dark, Pure Black, Color Styles, Liquid Glass, Docked/Floating & Text Scale', async () => {
    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const mod = await import('../src/admin.js');

    mod.switchSettingsTab('theme');
    const themeView = document.getElementById('settings-view-theme');
    expect(themeView.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('prismThemeSettingsRoot').textContent).toContain('Chế độ đen thuần');

    window.updatePrismSetting('themeMode', 'dark');
    window.updatePrismSetting('pureBlack', true);
    window.updatePrismSetting('colorStyle', 'tinted');
    window.updatePrismSetting('liquidGlass', 'ultra');
    window.updatePrismSetting('floatingNavigationBar', false);
    window.setPrismTextScaleValue('1.2');

    const root = document.documentElement;
    expect(root.getAttribute('data-prism-theme')).toBe('dark');
    expect(root.getAttribute('data-prism-pure-black')).toBe('true');
    expect(root.getAttribute('data-prism-style')).toBe('tinted');
    expect(root.getAttribute('data-prism-glass')).toBe('ultra');
    expect(root.getAttribute('data-prism-nav')).toBe('docked');
    expect(root.style.getPropertyValue('--prism-text-scale')).toBe('1.2');

    const persisted = JSON.parse(localStorage.getItem('vpn_admin_prism_theme_v1'));
    expect(persisted.themeMode).toBe('dark');
    expect(persisted.pureBlack).toBe(true);
    expect(persisted.floatingNavigationBar).toBe(false);
  });

  it('8. Round 2 Polish: Tím #4F46E5 mặc định, 9 tab gọn trên #tabBar, thẻ Đơn hàng tách rời & nút Gửi mail nhanh đồng bộ', async () => {
    const adminCss = readSrc('src/admin.css');
    const adminHtml = readSrc('admin.html');
    expect(adminCss).toContain('--prism-seed: #4F46E5;');
    expect(adminCss).toContain('#ordBody > div:not(.month-header) > div');
    expect(adminHtml).toContain('id="ordQuickMailOnSave"');
    expect(adminHtml).toContain('id="lnkCreateDetails"');
    expect(adminHtml).toContain('id="tzCardVN"');

    setupDomFromFile('admin.html');
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    globalThis.fetch = fetchMock;
    const mod = await import('../src/admin.js');

    // Mặc định Prism UI phải trả về màu tím #4F46E5
    localStorage.removeItem('vpn_admin_prism_theme_v1');
    mod.applyPrismTheme();
    expect(document.documentElement.style.getPropertyValue('--prism-seed').toUpperCase()).toBe('#4F46E5');
    expect(document.documentElement.style.getPropertyValue('--prism-primary').toUpperCase()).toBe('#4F46E5');

    // Desktop tabBar chỉ render 9 tab gọn một hàng, ẩn t-func & t-dead khỏi hàng chính
    window.buildTabs();
    const btns = [...document.querySelectorAll('#tabBar > button')];
    expect(btns).toHaveLength(9);
    expect(document.getElementById('btn-t-func')).toBeNull();
    expect(document.getElementById('btn-t-dead')).toBeNull();
    expect(document.getElementById('btn-t-settings')).not.toBeNull();

    mod.go('t-dead');
    expect(document.getElementById('btn-t-lnk').classList.contains('active')).toBe(true);

    // Gửi mail khi lưu đơn ngay trên tab Đơn hàng (đã bỏ #t-func trùng lặp, #t-more mở thẳng Bảo vệ đơn)
    expect(document.getElementById('t-func')).toBeNull();
    window.cmsDb = window.cmsDb || { settings: {} };
    window.cmsDb.settings = { mailOnSave: false, lockFulfill: false, manualEdit: false, lockExpiry: false };
    await mod.quickToggleOrdSetting('mailOnSave', true);
    expect(document.getElementById('ordQuickMailOnSave').checked).toBe(true);
    expect(document.getElementById('ordQuickMailBadge').textContent).toBe('BẬT');
    expect(localStorage.getItem(window.SITE_KEY + '_mailOnSave')).toBe('1');
    mod.openOrdSafeguardsQuick();
    expect(document.getElementById('ordSafeguardsDetails').open).toBe(true);
  });

  it('9. Round 3 UX & CSS: Nền sáng #f8fafc/#ffffff, #ordBody hết cộng dồn gap, #STT trên mọi drag list, dồn gói ẩn xuống cuối, Set Web/Time 2 cột & bỏ mOIdNote', async () => {
    const adminCss = readSrc('src/admin.css');
    const adminHtml = readSrc('admin.html');
    const adminJsSrc = readSrc('src/admin.js');

    // 1. Nền sáng trắng sạch & không cộng dồn margin-top của .space-y-3 trên #ordBody
    expect(adminCss).toContain('--surface-page: #f8fafc;');
    expect(adminCss).toContain('--surface-card: #ffffff;');
    expect(adminCss).toContain('margin-top: 0 !important;');
    expect(adminCss).toContain('.prism-stt-input');

    // 2. Xóa mOIdNote khỏi modal Đơn hàng và Cài đặt Set Web / Thời gian không bó hẹp max-w-3xl
    expect(adminHtml).not.toContain('id="mOIdNote"');
    expect(adminJsSrc).not.toContain('ĐỔI ID của chính đơn này');
    const timeViewHtml = adminHtml.slice(adminHtml.indexOf('id="settings-view-time"'), adminHtml.indexOf('id="settings-view-theme"'));
    expect(timeViewHtml).not.toContain('max-w-3xl');
    const setWebHtml = adminHtml.slice(adminHtml.indexOf('id="settings-view-setweb"'), adminHtml.indexOf('id="settings-view-log"'));
    expect(setWebHtml).toContain('grid grid-cols-1 lg:grid-cols-2 gap-4 items-start');
    expect(setWebHtml).not.toContain('flex flex-col justify-between');

    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const mod = await import('../src/admin.js');

    // 3. Gói ẩn tự động dồn xuống cuối + movePkgToPosition giữ gói ẩn ở đáy & dồn gói hiện lên đầu
    window.adminPkgsList = [
      { id: 't1', name: 'Gói 1', vnd: 60000, cny: 15.5, time: 1, hidden: false, category: ['cycle'], features: [] },
      { id: 't2', name: 'Gói 2 (Ẩn)', vnd: 70000, cny: 18, time: 1, hidden: true, category: ['cycle'], features: [] },
      { id: 'c1', name: 'Gói 3', vnd: 80000, cny: 20.5, time: 1, hidden: false, category: ['cycle'], features: [] },
    ];
    window.renderPkgAdmin();
    expect(window.adminPkgsList.map(p => p.id)).toEqual(['t1', 'c1', 't2']);
    expect(document.querySelectorAll('#pkgCardsList .prism-stt-input')).toHaveLength(3);

    // Đổi STT gói c1 (#2) về #1
    window.movePkgToPosition(1, '1');
    expect(window.adminPkgsList.map(p => p.id)).toEqual(['c1', 't1', 't2']);

    // Cố nhập STT 1 cho gói ẩn t2 -> vẫn phải giữ ở vùng gói ẩn cuối danh sách (#3)
    window.movePkgToPosition(2, '1');
    expect(window.adminPkgsList.map(p => p.id)).toEqual(['c1', 't1', 't2']);

    // FAQ & Footer & H.Dẫn hỗ trợ nhập #STT nhanh
    window.loadAdminFaqs();
    window.renderFaqAdmin();
    const faqCount = window.adminFaqsList.length;
    expect(faqCount).toBeGreaterThanOrEqual(3);
    expect(document.querySelectorAll('#faqAdminRows .prism-stt-input')).toHaveLength(faqCount);
    const lastFaqId = window.adminFaqsList[faqCount - 1].id;
    window.moveFaqToPosition(faqCount - 1, '1');
    expect(window.adminFaqsList[0].id).toBe(lastFaqId);

    window.loadFooterConfigUI();
    expect(window.ftCols).toHaveLength(3);
    expect(document.querySelectorAll('#footerColsWrap .prism-stt-input').length).toBeGreaterThanOrEqual(10);
    const lastColTitle = window.ftCols[2].title;
    window.moveFtColToPosition(2, '1');
    expect(window.ftCols[0].title).toBe(lastColTitle);
    const firstColLastLinkTitle = window.ftCols[0].links[window.ftCols[0].links.length - 1].title;
    window.moveFtLinkToPosition(0, window.ftCols[0].links.length - 1, '1');
    expect(window.ftCols[0].links[0].title).toBe(firstColLastLinkTitle);

    window.renderGuideCategoriesTree();
    expect(document.querySelectorAll('#cmsCategoriesTree .prism-stt-input').length).toBeGreaterThanOrEqual(2);
    const catsBefore = [...document.querySelectorAll('#cmsCategoriesTree .cms-cat-box')].map(el => el.dataset.tabid);
    await window.moveGuideCatToPosition(catsBefore.length - 1, '1');
    const catsAfter = [...document.querySelectorAll('#cmsCategoriesTree .cms-cat-box')].map(el => el.dataset.tabid);
    expect(catsAfter[0]).toBe(catsBefore[catsBefore.length - 1]);

    // rebuildAllMAP() giữ nguyên manualExp === true
    window.ordersDb = [{ id: 'DHM1', email: 'm@test.com', expDate: '01/01/2026', status: 'success' }];
    window.linksDb = [{ id: 'LNK-M1', orig: 'https://sub.liangxin.test/a', masked: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=m1', email: 'm@test.com', orderId: 'DHM1', expDate: '31/12/2028', manualExp: true }];
    await window.rebuildAllMAP();
    expect(window.linksDb[0].expDate).toBe('31/12/2028');
  });

  it('10. Round 4 Fixes: Icon solid fas, thẻ hết hạn sạch tag/gạch ngang, hover nút rõ chữ, đáy Kho Thật gọn, 4 cleanup & H.Dẫn editor 2 cột', async () => {
    const adminCss = readSrc('src/admin.css');
    const adminHtml = readSrc('admin.html');
    const adminJsSrc = readSrc('src/admin.js');

    const revenueJsSrc = readSrc('src/admin/revenue.js');
    const cmsGuidesJsSrc = readSrc('src/admin/cms-guides.js');

    // 1. Không còn far fa- bị ô vuông trên tháng/đồng hồ; đơn hết hạn không gắn badge ĐÃ HẾT HẠN hay line-through
    expect(adminJsSrc).not.toContain('far fa-calendar-alt');
    expect(adminJsSrc).not.toContain('far fa-clock');
    expect(adminJsSrc).not.toContain('ĐÃ HẾT HẠN');
    expect(adminCss).not.toContain('text-decoration: line-through');

    // 2. Quy tắc bảo vệ màu chữ nút khi hover/active
    expect(adminCss).toContain('.hover\\:text-white:is(:hover, :active)');
    expect(adminCss).toContain('.hover\\:bg-indigo-600:is(:hover, :active)');

    // 3. Đáy card Kho Thật / Kho Test dùng empty:hidden, không chừa padding trống min-h-[18px]
    expect(adminHtml).toContain('id="prodActionLog" class="text-[11px] text-emerald-900 font-medium italic break-words empty:hidden"');
    expect(adminHtml).toContain('id="testActionLog" class="text-[11px] text-amber-900 font-medium italic break-words empty:hidden"');

    // 4. Dọn trùng lặp: không còn #t-func, GC về advancedMaintDetails, bỏ pkgRateDetails/syncRatesToPackages, bỏ renderCmsTabBtns
    expect(adminHtml).not.toContain('id="t-func"');
    expect(adminHtml).not.toContain('id="pkgRateDetails"');
    expect(adminHtml).not.toContain('id="pkgRateVndCny"');
    expect(revenueJsSrc).not.toContain('syncRatesToPackages');
    expect(revenueJsSrc).not.toContain('savePkgRates');
    expect(adminJsSrc).not.toContain('syncRatesToPackages');
    expect(cmsGuidesJsSrc).not.toContain('function renderCmsTabBtns');
    expect(cmsGuidesJsSrc).not.toContain('function renderArtList');

    // 5. Tab Hướng dẫn & Trình soạn thảo 2 cột
    expect(adminHtml).toContain('xl:grid-cols-12');
    expect(adminHtml).toContain('id="cmsLiveTocBox"');
    expect(adminHtml).toContain('id="cmsArtOptionsWrap"');

    // 6. Không còn emoji trong select #mRootEdit / #t-lnk / Thời gian
    expect(adminHtml).not.toContain('🔍 Tự động');
    expect(adminHtml).not.toContain('⚙️ Tự động');
    expect(adminHtml).not.toContain('🇻🇳');
    expect(adminHtml).not.toContain('🇨🇳');
  });

  it('11. Round 5 Modularize & Mobile Flatten: bỏ Bảo vệ đơn khỏi Thêm, #ordQuickOpsBar 1 hàng, Cài đặt phẳng 1 tầng & tách src/admin/*.js', async () => {
    const adminHtml = readSrc('admin.html');
    const adminCss = readSrc('src/admin.css');
    const adminJsSrc = readSrc('src/admin.js');

    // 1. #t-more không còn ô Bảo vệ đơn trùng lặp; #ordQuickOpsBar 1 hàng flex-nowrap + prism-toggle-sm
    const tMoreHtml = adminHtml.slice(adminHtml.indexOf('id="t-more"'), adminHtml.indexOf('id="mOrd"'));
    expect(tMoreHtml).not.toContain('openOrdSafeguardsQuick()');
    const opsHtml = adminHtml.slice(adminHtml.indexOf('id="ordQuickOpsBar"'), adminHtml.indexOf('id="ordSafeguardsDetails"'));
    expect(opsHtml).toContain('flex-nowrap');
    expect(opsHtml).toContain('prism-toggle-sm');
    expect(adminCss).toContain('.toggle-wrap.prism-toggle-sm');

    // 2. Cài đặt gồm 8 sub-tab phẳng độc lập (Set Web, Telegram, Kết nối & API, Trang chủ, FAQ & Footer, Giao diện, Nhật ký, Thiết bị)
    const setHeader = adminHtml.slice(adminHtml.indexOf('id="t-settings"'), adminHtml.indexOf('id="settings-view-webadmin"'));
    const setBtns = [...setHeader.matchAll(/id="stab-([a-z]+)"/g)].map(m => m[1]);
    expect(setBtns).toEqual(['setweb', 'telegram', 'secrets', 'webadmin', 'faqfooter', 'theme', 'log', 'dev']);
    expect(adminHtml).not.toContain('id="wtab-footer"');
    expect(adminHtml).not.toContain('id="btn-sub-faq"');
    expect(adminHtml).toContain('id="settings-view-faqfooter"');

    // 3. Tách module src/admin/*.js sạch và không còn định nghĩa inline PRISM_THEME_KEY / renderFlashSaleAdmin trong src/admin.js
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/admin/prism-theme.js'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/admin/sales.js'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/admin/payment-notes.js'))).toBe(false);
    expect(adminJsSrc).not.toContain('const PRISM_THEME_KEY =');
    expect(adminJsSrc).not.toContain('function renderFlashSaleAdmin(');

    setupDomFromFile('admin.html');
    const mod = await import('../src/admin.js');
    expect(typeof mod.loadPrismTheme).toBe('function');
    expect(typeof mod.renderFlashSaleAdmin).toBe('function');
    expect(typeof mod.renderCouponAdmin).toBe('function');
    expect(typeof mod.renderGiftRulesAdmin).toBe('function');

    // Chuyển sang Studio Footer & FAQ phẳng hoạt động mượt (mặc định Footer, bấm sang FAQ mở FAQ)
    mod.switchSettingsTab('faqfooter');
    expect(document.getElementById('settings-view-faqfooter').classList.contains('hidden')).toBe(false);
    expect(document.getElementById('subpane-footer').classList.contains('hidden')).toBe(false);
    window.switchFaqFooterPane('faq');
    expect(document.getElementById('subpane-faq').classList.contains('hidden')).toBe(false);
    expect(document.getElementById('subpane-footer').classList.contains('hidden')).toBe(true);
  });

  it('12. Round 6 Modularize & 7 Bugfixes: GC dryRun preview, t-dead tách khỏi Thêm, DH trên hàng 1 Link Sub & Studio Footer không hardcode', async () => {
    const adminHtml = readSrc('admin.html');
    const adminJsSrc = readSrc('src/admin.js');
    const workerSrc = readSrc('worker.js');
    const customerJsSrc = readSrc('src/customer.js');

    // 1. Worker /api/gc vẫn giữ dryRun: true ở backend để tương thích tool ngoài (đã dọn nút thừa khỏi UI Set Web)
    const gcBlock = workerSrc.slice(workerSrc.indexOf('if (p === "/api/gc"'), workerSrc.indexOf('if (p === "/api/deadlinks"'));
    expect(gcBlock).toContain('dryRun');
    expect(gcBlock).toContain('counts');
    expect(adminHtml).not.toContain('id="advancedMaintDetails"');

    // 2. Xóa Đã xóa & Kho nguồn khỏi #t-more & MORE_SUB_TABS; bỏ #tx-raw khỏi Đối soát
    const mod = await import('../src/admin.js');
    expect(mod.MORE_SUB_TABS).not.toContain('t-dead');
    const tMoreHtml = adminHtml.slice(adminHtml.indexOf('id="t-more"'), adminHtml.indexOf('id="mOrd"'));
    expect(tMoreHtml).not.toContain("go('t-dead')");
    expect(adminHtml).not.toContain('id="tx-raw"');

    // 3. Link Sub đưa DH (không icon) lên hàng 1 phía trên HSD
    const syncTagMatch = adminJsSrc.match(/const orderTag = l\.orderId[\s\S]{0,900}const syncTag =[\s\S]{0,200};/);
    expect(syncTagMatch).toBeTruthy();
    expect(syncTagMatch[0]).not.toContain('fa-link');
    const bottomBlock = adminJsSrc.match(/<div class="flex flex-col justify-center gap-0\.5 min-w-0 leading-tight">[\s\S]{0,300}<\/div>/);
    expect(bottomBlock).toBeTruthy();
    expect(bottomBlock[0].indexOf('${syncTag}')).toBeLessThan(bottomBlock[0].indexOf('${bottom}'));

    // 4. Studio Footer & Customer hỗ trợ Brand, unlimited Backups, Support Buttons, Copyright & bottomNote
    for (const file of ['revenue.js', 'cms-guides.js', 'mail-composer.js', 'reconcile.js', 'dead-sources.js', 'faq-footer.js']) {
      expect(fs.existsSync(path.resolve(process.cwd(), 'src/admin/' + file))).toBe(true);
    }
    expect(adminHtml).toContain('id="ftBrandName"');
    expect(adminHtml).toContain('id="ftSupportBtnsWrap"');
    expect(adminHtml).toContain('id="ftBackupsWrap"');
    expect(adminHtml).toContain('id="ftCopyright"');
    expect(customerJsSrc).toContain('footerSupportBtns');
    expect(customerJsSrc).toContain('footerBottomNote');
  });

  it('13. Round 7 Bugfixes: Link Sub mobile gap, Đối soát dedupe/isolation, #mOAmount auto-fill & Index QR cache/form', async () => {
    const adminHtml = readSrc('admin.html');
    const adminCss = readSrc('src/admin.css');
    const reconcileSrc = readSrc('src/admin/reconcile.js');
    const customerJsSrc = readSrc('src/customer.js');
    const pagesWorkerSrc = readSrc('public/_worker.js');

    // 1. Link Sub: bỏ rule .space-y-* > .prism-disclosure:not([open]) { margin-top: 0 }
    expect(adminCss).not.toContain('.space-y-3 > .prism-disclosure:not([open])');

    // 2. Đối soát: dedupe txInFlight, loading/error trên mobile & switchTxTab ép cả .hidden property
    expect(reconcileSrc).toContain('txInFlight');
    expect(reconcileSrc).toContain('listPanel.hidden = isExc');
    expect(reconcileSrc).toContain('excWrap.hidden = !isExc');
    expect(reconcileSrc).toContain('min-w-0 max-w-full w-full truncate');

    // 3. #mOrd: nhãn "Số tiền thu" và auto-fill theo Gói + PTTT cả Tạo mới & Sửa đơn
    setupDomFromFile('admin.html');
    expect(document.getElementById('mOAmountLbl').textContent.trim()).toBe('Số tiền thu');
    await import('../src/admin.js');
    // Tạo mới đơn với gói t1 (70,000VND / ¥18)
    window.openOrdModal();
    const pkgSel = document.getElementById('mOPkg');
    pkgSel.innerHTML = '<option value="t1_500">Gói 1 tháng – 70,000VND/¥18 (500GB)</option>';
    pkgSel.value = 't1_500';
    document.getElementById('mODays').value = '30';
    document.getElementById('mOMethod').value = 'Ngân hàng VN';
    window.onMethodChange();
    expect(document.getElementById('mOAmount').value).toBe('70000');
    expect(document.getElementById('mOAmountLbl').textContent.trim()).toBe('Số tiền thu');

    document.getElementById('mOMethod').value = 'Alipay';
    window.onMethodChange();
    expect(document.getElementById('mOAmount').value).toBe('18');
    expect(document.getElementById('mOAmountLbl').textContent.trim()).toBe('Số tiền thu');

    document.getElementById('mOMethod').value = 'Weixin';
    window.onMethodChange();
    expect(document.getElementById('mOAmount').value).toBe('18');

    // Sửa đơn đang có: giữ nguyên giá cũ khi vừa mở, đổi PTTT thì tự fill đúng VND <-> CNY
    window.ordersDb.push({
      id: 'DHEDITTEST01',
      email: 'test@example.com',
      status: 'success',
      method: 'Ngân hàng VN',
      pkg: 'Gói 1 tháng – 70,000VND/¥18 (500GB)',
      totalVnd: 75000,
      days: 30,
      createdTs: Date.now()
    });
    window.openOrdModal('DHEDITTEST01');
    expect(document.getElementById('mOAmount').value).toBe('75000');
    document.getElementById('mOMethod').value = 'Alipay';
    window.onMethodChange();
    expect(document.getElementById('mOAmount').value).toBe('18');
    document.getElementById('mOMethod').value = 'Ngân hàng VN';
    window.onMethodChange();
    expect(document.getElementById('mOAmount').value).toBe('70000');

    // 4. Checkout QR: preload, cache & khung cố định chống mất form (TinoPay BIDV dùng mã đơn DH... trực tiếp)
    expect(customerJsSrc).toContain('bankQrCache');
    expect(customerJsSrc).toContain('preloadStaticPaymentQrs');
    expect(customerJsSrc).toContain('w-[184px] h-[184px]');
    expect(customerJsSrc).toContain('w-[192px] h-[272px]');
    expect(customerJsSrc).toContain('const transferMemo = dispId;');
    expect(pagesWorkerSrc).toContain('"Cache-Control": "public, max-age=3600"');
    expect(pagesWorkerSrc).toContain('${WORKER_API_ORIGIN}/api/packages');
  });

  it('12. Link Sub Portal checkbox: gắn nhiều link chung 1 đơn, tick làm link Portal giữ badge tím & đồng bộ info, link phụ đổi badge khác, bỏ tick không lỗi', async () => {
    setupDomFromFile('admin.html');
    const orderPosts = [];
    globalThis.fetch = vi.fn().mockImplementation(async (url, opts) => {
      if (String(url).includes('/api/admin/order') && opts?.method === 'POST') {
        const b = JSON.parse(opts.body || '{}');
        orderPosts.push(b);
        return { ok: true, json: async () => ({ ok: true, order: { id: b.id, email: 'multi@test.com', expDate: '31/12/2027', status: 'success', info3: b.info3 } }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    const mod = await import('../src/admin.js');

    const linkA = 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=linkA111';
    const linkB = 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=linkB222';
    window.ordersDb = [
      { id: 'DHMULTI00001', email: 'multi@test.com', expDate: '31/12/2027', status: 'success', info3: linkA },
    ];
    window.linkPoolDb = [
      { id: 'P1', url: 'https://sub.liangxin.test/api/v1/client/subscribe?token=aa', provider: 'lx', protocol: 'v1' },
    ];
    window.linksDb = [
      { id: 'LNK-A', orig: 'https://sub.liangxin.test/api/v1/client/subscribe?token=aa', provider: 'lx', protocol: 'v1', masked: linkA, email: 'multi@test.com', expDate: '31/12/2027', orderId: 'DHMULTI00001', linkIndex: '1' },
      { id: 'LNK-B', orig: 'https://sub.liangxin.test/api/v1/client/subscribe?token=aa', provider: 'lx', protocol: 'v1', masked: linkB, email: 'multi@test.com', expDate: '31/12/2027', orderId: 'DHMULTI00001', linkIndex: '2' },
    ];

    mod.renderLinks();
    const badgesInit = [...document.querySelectorAll('[data-portal-badge]')].map(el => ({
      v: el.getAttribute('data-portal-badge'),
      cls: el.className,
    }));
    expect(badgesInit.map(b => b.v)).toEqual(['1', '0']);
    expect(badgesInit[0].cls).toContain('bg-indigo-50');
    expect(badgesInit[0].cls).toContain('text-indigo-700');
    expect(badgesInit[1].cls).toContain('bg-slate-100');
    expect(badgesInit[1].cls).toContain('text-slate-600');

    mod.openLnkModal('LNK-B');
    const portalChk = document.getElementById('mLPortalLink');
    expect(portalChk.checked).toBe(false);
    portalChk.checked = true;
    await window.saveLnkEdit();

    expect(window.linksDb.find(x => x.id === 'LNK-B').isPortal).toBe(true);
    expect(window.linksDb.find(x => x.id === 'LNK-A').isPortal).toBe(false);
    expect(orderPosts.some(p => p.id === 'DHMULTI00001' && p.info3 === linkB)).toBe(true);
    const badgesAfterPick = [...document.querySelectorAll('[data-portal-badge]')].map(el => el.getAttribute('data-portal-badge'));
    expect(badgesAfterPick).toEqual(['0', '1']);

    mod.openLnkModal('LNK-B');
    expect(document.getElementById('mLPortalLink').checked).toBe(true);
    document.getElementById('mLPortalLink').checked = false;
    const prevPostCount = orderPosts.length;
    await window.saveLnkEdit();

    expect(window.linksDb.find(x => x.id === 'LNK-B').isPortal).toBe(false);
    expect(orderPosts.length).toBe(prevPostCount);
    const badgesNone = [...document.querySelectorAll('[data-portal-badge]')].map(el => el.getAttribute('data-portal-badge'));
    expect(badgesNone).toEqual(['0', '0']);
  });

  it('15. Tách riêng HSD và Số ngày SD/Tặng; khi bật Khóa đổi HSD đơn vẫn sửa được Số ngày mà không đổi HSD (UI + Worker)', async () => {
    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const mod = await import('../src/admin.js');
    window.cmsDb = window.cmsDb || { settings: {} };
    await mod.quickToggleOrdSetting('lockExpiry', false);
    window.ordersDb = [
      { id: 'DHUNLOCK0001', email: 'u1@test.com', status: 'success', pkgId: 't1', days: 30, bonusDays: 0, expDate: '31/01/2027', createdTs: Date.UTC(2026, 11, 1, 0, 0, 0) },
    ];

    // 1. Khi TẮT Khóa đổi HSD đơn: sửa HSD KHÔNG đổi Số ngày; sửa Số ngày vẫn cập nhật HSD
    mod.openOrdModal('DHUNLOCK0001');
    expect(document.getElementById('mOExp').disabled).toBe(false);
    expect(document.getElementById('mODays').disabled).toBe(false);
    expect(document.getElementById('mOBonusDays').disabled).toBe(false);

    document.getElementById('mODays').value = '30';
    document.getElementById('mOBonusDays').value = '5';
    document.getElementById('mOExp').value = '20/02/2027';
    window.recalcDaysFromExp();
    expect(document.getElementById('mODays').value).toBe('30');
    expect(document.getElementById('mOBonusDays').value).toBe('5');

    document.getElementById('mODays').value = '60';
    window.recalcExpFromDays();
    expect(document.getElementById('mOExp').value).not.toBe('20/02/2027');

    // 2. Khi BẬT Khóa đổi HSD đơn (sửa đơn cũ): HSD bị khóa nhưng Số ngày & Tặng mở và không làm đổi HSD
    await mod.quickToggleOrdSetting('lockExpiry', true);
    mod.openOrdModal('DHUNLOCK0001');
    expect(document.getElementById('mOExp').disabled).toBe(true);
    expect(document.getElementById('mODays').disabled).toBe(false);
    expect(document.getElementById('mOBonusDays').disabled).toBe(false);

    document.getElementById('mODays').value = '45';
    document.getElementById('mOBonusDays').value = '7';
    window.recalcExpFromDays();
    expect(document.getElementById('mOExp').value).toBe('31/01/2027');

    // 3. Khi BẬT Khóa đổi HSD đơn (tạo đơn mới): sửa Số ngày vẫn KHÔNG làm đổi HSD đã nhập
    mod.openOrdModal(null);
    document.getElementById('mOExp').value = '15/03/2027';
    document.getElementById('mODays').value = '90';
    window.recalcExpFromDays();
    expect(document.getElementById('mOExp').value).toBe('15/03/2027');

    // 4. Kiểm tra Worker /api/admin/order giữ nguyên expDate nhưng cho phép lưu days/bonusDays mới khi lockExpiry bật
    const workerSrc = readSrc('worker.js');
    expect(workerSrc).toContain('if (lockExp && k === "expDate") continue;');
    expect(workerSrc).not.toContain('if (hadPrevDays) o.days = prevDays;');
  });

  it('16. Đơn gối đầu (startDate + queuedOf + groupId): 0 cột SQL mới (lưu lockInfo._wf), UI modal tính HSD từ startDate, không báo thiếu link & Portal hiện Chờ gối đầu', async () => {
    // 1. Worker helpers: cleanOrderForSupabase đóng gói vào lockInfo._wf & bỏ cột rời
    const workerMod = await import('../worker.js');
    const cleaned = workerMod.cleanOrderForSupabase({
      id: 'DHQUEUE00002',
      email: 'q@test.com',
      status: 'success',
      startDate: '31/01/2030',
      queuedOf: 'dhqueue00001',
      groupId: 'GRP01',
    });
    expect(cleaned.startDate).toBeUndefined();
    expect(cleaned.queuedOf).toBeUndefined();
    expect(cleaned.groupId).toBeUndefined();
    const lockParsed = JSON.parse(cleaned.lockInfo);
    expect(lockParsed._wf.startDate).toBe('31/01/2030');
    expect(lockParsed._wf.queuedOf).toBe('DHQUEUE00001');
    expect(lockParsed._wf.groupId).toBe('GRP01');

    // Khi xóa startDate/queuedOf/groupId -> xóa sạch khỏi _wf
    const cleared = workerMod.cleanOrderForSupabase({
      id: 'DHQUEUE00002',
      lockInfo: cleaned.lockInfo,
      startDate: '',
      queuedOf: '',
      groupId: '',
    });
    expect(cleared.lockInfo).toBeNull();
    expect(workerMod.isOrderQueued({ startDate: '31/01/2030' }, Date.UTC(2026, 11, 30))).toBe(true);
    expect(workerMod.isOrderQueued({ startDate: '01/01/2025' }, Date.UTC(2026, 11, 30))).toBe(false);

    // 2. Admin UI modal + card + Tab Kiểm tra bù link
    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const mod = await import('../src/admin.js');
    window.cmsDb = window.cmsDb || { settings: {} };
    await mod.quickToggleOrdSetting('lockExpiry', false);
    window.ordersDb = [
      { id: 'DHQUEUE00001', email: 'q@test.com', status: 'success', pkgId: 't1', pkgName: 'Gói 1 tháng', days: 30, expDate: '31/01/2030', info3: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=act1' },
      { id: 'DHQUEUE00002', email: 'q@test.com', status: 'success', pkgId: 't2', pkgName: 'Gói 3 tháng', days: 90, startDate: '31/01/2030', queuedOf: 'DHQUEUE00001', groupId: 'GRP01', expDate: '01/05/2030', info3: '' },
    ];

    // Đơn gối đầu không bị báo thiếu link ở Tab Kiểm tra
    expect(window.getMissingOrders().map(x => x.id)).toEqual([]);

    // Card hiển thị badge Gối đầu, mã nhóm và nút Bật ngay
    const html = window.ordCard(window.ordersDb[1], false);
    expect(html).toContain('Gối đầu · 31/01/2030 · sau DHQUEUE00001');
    expect(html).toContain('#GRP01');
    expect(html).toContain('Bật ngay');

    // Tạo đơn mới + nhập email có đơn đang hoạt động (onOrdEmailBlur xóa trống số ngày) -> tích Đơn gối đầu phải tự khôi phục số ngày theo gói & tính HSD nối tiếp
    mod.openOrdModal(null);
    document.getElementById('mOEmail').value = 'q@test.com';
    window.onOrdEmailBlur();
    expect(document.getElementById('mODays').value).toBe('');
    document.getElementById('mOQueued').checked = true;
    window.toggleOrdQueued();
    expect(document.getElementById('mOQueuedOf').value).toBe('DHQUEUE00001');
    expect(document.getElementById('mOStartDate').value).toBe('31/01/2030');
    expect(document.getElementById('mODays').value).toBe('30');
    expect(document.getElementById('mOExp').value).toBe('02/03/2030');

    // 3. Customer Portal hiển thị trạng thái CHỜ GỐI ĐẦU
    const customerSrc = readSrc('src/customer.js');
    expect(customerSrc).toContain('isPortalOrderQueued');
    expect(customerSrc).toContain('CHỜ GỐI ĐẦU');
  });
});
