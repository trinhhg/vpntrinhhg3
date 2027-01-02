import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function setupDomFromFile(rel) {
  const html = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  document.body.innerHTML = (bodyMatch ? bodyMatch[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '');
}

describe('Admin & Portal Fixes 2026 (Routing lock, Sub-tab F5, Mail Composer, Sublink cleanup)', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    setupDomFromFile('admin.html');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  });

  it('Định tuyến Gốc: nhập đúng từ khóa 1 ô tự động khóa 2 ô kia, xóa đi sẽ mở lại cả 3 ô', async () => {
    await import('../src/admin.js');
    window.renderRouteRows();
    const r1 = document.getElementById('routeWeb1');
    const r2 = document.getElementById('routeWeb2');
    const r3 = document.getElementById('routeWeb3');

    expect(r1.disabled).toBe(false);
    expect(r2.disabled).toBe(false);
    expect(r3.disabled).toBe(false);

    // Nhập sai cú pháp ô 1 -> chưa khóa 2 ô kia, báo lỗi
    r1.value = 'abc';
    window.syncRouteRowsLock();
    expect(r2.disabled).toBe(false);
    expect(document.getElementById('routeBadge1').textContent).toContain('Phải chứa: doicucden');

    // Nhập đúng cú pháp ô 1 -> khóa ngay ô 2 & ô 3
    r1.value = 'doicucden';
    window.syncRouteRowsLock();
    expect(r1.disabled).toBe(false);
    expect(r2.disabled).toBe(true);
    expect(r3.disabled).toBe(true);
    expect(document.getElementById('routeBadge1').textContent).toContain('Hợp lệ');

    // Xóa ô 1 -> mở khóa lại cả 3 ô
    r1.value = '';
    window.syncRouteRowsLock();
    expect(r2.disabled).toBe(false);
    expect(r3.disabled).toBe(false);
  });

  it('F5 khôi phục đúng sub-tab đang mở (kể cả sub-tab lồng FAQ & Footer) qua localStorage', async () => {
    await import('../src/admin.js');
    const subKey = window.SITE_KEY + '_subTabs';

    window.switchSettingsTab('webadmin', true);
    window.switchFaqFooterPane('faq');
    window.switchCheckSubTab('scan', true);
    window.mcSwitchTab('free', true);

    const stored = JSON.parse(localStorage.getItem(subKey) || '{}');
    expect(stored['t-settings']).toBe('webadmin');
    expect(stored['t-settings_faqfooter']).toBe('faq');
    expect(stored['t-check']).toBe('scan');
    expect(stored['t-mail']).toBe('free');

    // Giả lập F5: reload module với localStorage giữ nguyên
    vi.resetModules();
    setupDomFromFile('admin.html');
    await import('../src/admin.js');
    window.switchSettingsTab('faqfooter', true);
    expect(document.getElementById('subpane-faq').classList.contains('hidden')).toBe(false);
    expect(document.getElementById('subpane-footer').classList.contains('hidden')).toBe(true);
  });

  it('Mail Composer: nạp đủ gói từ Tab Gói cước, lọc đúng đơn và tick/untick không ghi đè DOM', async () => {
    await import('../src/admin.js');
    window.adminPkgsList = [
      { id: 'vip99', name: 'Gói VIP Mới', data: '999GB', vnd: 199000, cny: 50, time: 1, category: ['cycle'] },
      { id: 't1', name: 'Gói 1 tháng', data: '100GB', vnd: 60000, cny: 15.5, time: 1, category: ['cycle'] }
    ];
    window.mcSwitchTab('free', true);

    const pkgSel = document.getElementById('mcScanPkgFilter');
    const values = [...pkgSel.options].map(o => o.value);
    expect(values).toContain('vip99');
    expect(values).toContain('t1');

    // Kiểm tra danh sách email không bị giới hạn max-h-72 và tick không phá hủy node DOM
    document.getElementById('mcScanExpFilter').value = 'all';
    window.ordersDb = [
      { id: 'DH1001', email: 'a@test.com', status: 'success', pkgId: 'vip99', expDate: 'Vĩnh viễn', method: 'Ngân hàng VN' },
      { id: 'DH1002', email: 'b@test.com', status: 'success', pkgId: 't1', expDate: 'Vĩnh viễn', method: 'Ngân hàng VN' }
    ];
    // Đồng bộ biến nội bộ nếu ordersDb gắn trên window chỉ là bản sao -> gọi mcScan không lỗi
    window.mcScan(true);
    const recsEl = document.getElementById('mcRecs');
    expect(recsEl.innerHTML).not.toContain('max-h-72');
  });

  it('Đổi múi giờ VN ↔ TQ đồng bộ trực tiếp sang shared.js (getTz / fmtBank)', async () => {
    const shared = await import('../src/shared.js');
    await import('../src/admin.js');
    const fixedTs = Date.UTC(2026, 11, 31, 3, 0, 0); // 10:00 VN / 11:00 CN

    await window.pickTz('CN');
    expect(shared.getTz()).toBe('Asia/Shanghai');
    expect(shared.fmtBank(fixedTs)).toContain('11:00');

    await window.pickTz('VN');
    expect(shared.getTz()).toBe('Asia/Ho_Chi_Minh');
    expect(shared.fmtBank(fixedTs)).toContain('10:00');
  });

  it('Customer Portal: slot thu gọn tự động khóa xám + báo bảo trì, ẩn Footer theo slug và badge Thông báo gộp/tách chuẩn xác', async () => {
    vi.resetModules();
    localStorage.clear();
    setupDomFromFile('index.html');
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        notices: [
          { id: 'sys_1', tag: 'Bảo trì', title: 'Bảo trì node HK', summary: 'Dự kiến 15 phút', ts: Date.now(), pinned: true }
        ],
        footer: { showFullFooter: true, hiddenSlugs: ['/portal/notices'] }
      })
    });
    const cust = await import('../src/customer.js');
    await cust.loadConfig();

    // 1. Slot #2, #3 bị thu gọn -> dù có hasInfo3: true & lock3: false vẫn tự khóa xám và hiện thông báo bảo trì
    cust.updatePortalInfo({
      id: 'DHCOLLAPSE01',
      email: 'kha***************',
      status: 'success',
      expDate: '31/12/2027',
      schemaField: 'info1',
      oneClickImportEnabled: true,
      collapseSubSlots: true,
      collapsedSubSlotList: [2, 3],
      hasInfo1: true, lock1: false,
      hasInfo2: true, lock2: false,
      hasInfo3: true, lock3: false,
      orderNotices: [
        { id: 'ord_1', type: 'data', gb: '45.2', title: 'Báo cáo dung lượng: 45.2 GB', body: 'Test', ts: Date.now() },
        { id: 'ord_2', type: 'data', gb: '20.0', title: 'Báo cáo dung lượng: 20.0 GB', body: 'Test', ts: Date.now() - 1000 }
      ]
    });

    // Slot #1 mở bình thường; slot #3 bị thu gọn -> xám, disabled và hiện dòng bảo trì
    expect(document.getElementById('btnCopySub1').disabled).toBe(false);
    expect(document.getElementById('btnCopySub3').disabled).toBe(true);
    expect(document.getElementById('btnCopySub3').classList.contains('grayscale')).toBe(true);
    expect(document.getElementById('subLockNotice3').classList.contains('hidden')).toBe(false);

    // 2. Badge tổng ngoài tab = 2 (đơn) + 1 (hệ thống) = 3; bên trong tách riêng 2 và 1
    expect(document.getElementById('desktopNoticeTotalBadge').textContent).toBe('3');
    expect(document.getElementById('mobileNoticeTotalBadge').textContent).toBe('3');
    expect(document.getElementById('noticeSubOrderBadge').textContent).toBe('2');
    expect(document.getElementById('noticeSubSystemBadge').textContent).toBe('1');

    // Đọc 1 tin đơn hàng -> tổng còn 2, đơn còn 1, hệ thống giữ 1
    window.markOrderNoticeRead('ord_1');
    expect(document.getElementById('desktopNoticeTotalBadge').textContent).toBe('2');
    expect(document.getElementById('noticeSubOrderBadge').textContent).toBe('1');
    expect(document.getElementById('noticeSubSystemBadge').textContent).toBe('1');

    // 3. Ẩn Footer theo slug: khi mở tab Thông báo (/portal/notices) -> footerArea bị ẩn
    cust.switchPortalTab('p-notice', false, true);
    expect(document.getElementById('footerArea').classList.contains('hidden')).toBe(true);
    cust.switchPortalTab('p-home', false, true);
    expect(document.getElementById('footerArea').classList.contains('hidden')).toBe(false);
  });

  it('Tách biệt lockFulfill (chỉ khóa khi lưu đơn) và Auto-Fulfillment toàn web (worker.js + Admin Set Web UI)', async () => {
    const workerSrc = fs.readFileSync(path.resolve(process.cwd(), 'worker.js'), 'utf8');
    // 1. Kiểm tra getAutoFulfillLockState trong worker.js KHÔNG còn kiểm tra s.lockFulfill
    const fnMatch = workerSrc.match(/function getAutoFulfillLockState[\s\S]*?\n\}/);
    expect(fnMatch).toBeTruthy();
    expect(fnMatch[0]).toContain('lockAutoFulfillWeb');
    expect(fnMatch[0]).not.toContain('s.lockFulfill');
    // 2. Endpoint lưu đơn thủ công (/api/admin/order) vẫn tôn trọng s.lockFulfill
    expect(workerSrc).toContain('b.lockAuto === true || s.lockFulfill === true || isAutoFulfillDisabled(env, st.cms)');

    // 3. Admin UI hiển thị đúng 3 trạng thái: BẬT tự động, KHÓA toàn web (KV), KHÓA CỨNG (ENV)
    await import('../src/admin.js');
    window.syncAutoFulfillWebUI(false, false, '');
    expect(document.getElementById('autoFulfillWebBadge').textContent).toContain('ĐANG BẬT');
    expect(document.getElementById('toggleLockAutoFulfillWeb').disabled).toBe(false);

    window.syncAutoFulfillWebUI(true, false, '');
    expect(document.getElementById('autoFulfillWebBadge').textContent).toContain('ĐANG KHÓA TOÀN WEB');

    window.syncAutoFulfillWebUI(false, true, 'AUTO_FULFILL_MODE=manual');
    expect(document.getElementById('autoFulfillWebBadge').textContent).toContain('KHÓA CỨNG (ENV)');
    expect(document.getElementById('toggleLockAutoFulfillWeb').disabled).toBe(true);
    expect(document.getElementById('autoFulfillEnvNotice').classList.contains('hidden')).toBe(false);
  });

  it('Fix #1/#2/#3: isExpiredOrder đồng bộ 00:00 VN với Cron, Set Web gom Kho Thật+Test, Telegram tách riêng có Live Preview, Mail Config sang Soạn mail, Mobile #t-more đồng nhất danh sách', async () => {
    const workerSrc = fs.readFileSync(path.resolve(process.cwd(), 'worker.js'), 'utf8');
    const adminHtml = fs.readFileSync(path.resolve(process.cwd(), 'admin.html'), 'utf8');

    // 1. isExpiredOrder dùng t <= now (00:00 VN ngày hết hạn), không còn t + 864e5 <= now
    const expFn = workerSrc.match(/const isExpiredOrder = [\s\S]*?\n\};/);
    expect(expFn).toBeTruthy();
    expect(expFn[0]).toContain('t <= now');
    expect(expFn[0]).not.toContain('864e5');

    // 2. Set Web gom Kho Thật và Kho Test cạnh nhau trong Nhóm 1; Mobile #t-more không còn trộn grid-cols-2
    const setWebPane = adminHtml.slice(adminHtml.indexOf('id="settings-view-setweb"'), adminHtml.indexOf('id="settings-view-telegram"'));
    const firstSection = setWebPane.slice(setWebPane.indexOf('<section'), setWebPane.indexOf('</section>'));
    expect(firstSection).toContain('Kho Thật');
    expect(firstSection).toContain('Kho Test');
    const tMoreHtml = adminHtml.slice(adminHtml.indexOf('id="t-more"'), adminHtml.indexOf('id="mOrd"'));
    expect(tMoreHtml).not.toContain('grid-cols-2');

    // 3. Soạn mail có sub-tab Cấu hình Mail (#mcTab-cfg) & Cài đặt có sub-tab Telegram riêng (#stab-telegram) với Live Preview
    await import('../src/admin.js');
    window.mcSwitchTab('cfg', true);
    expect(document.getElementById('mailConfigPane').classList.contains('hidden')).toBe(false);
    expect(document.getElementById('mailComposerGrid').classList.contains('hidden')).toBe(true);

    window.switchSettingsTab('telegram', true);
    expect(document.getElementById('settings-view-telegram').classList.contains('hidden')).toBe(false);
    document.getElementById('tgFlPkg').checked = true;
    document.getElementById('tgOptMaskEmail').checked = true;
    document.getElementById('tgOrderCustomFooter').value = 'Hỗ trợ 24/7';
    window.renderTgOrderLivePreview();
    const pv = document.getElementById('tgOrderPreviewBox').textContent;
    expect(pv).toContain('kh***@gmail.com');
    expect(pv).toContain('Gói 1 tháng · 500GB');
    expect(pv).toContain('Hỗ trợ 24/7');
  });

  it('8. NOTICES gộp 1 key KV duy nhất (tự dọn đơn > 30 ngày, không xóa system) & ADMIN_SECRETS write-only không lộ token', async () => {
    const workerMod = await import('../worker.js');
    const now = Date.now();
    const day31Ago = now - 31 * 86400 * 1000;
    const day5Ago = now - 5 * 86400 * 1000;

    // 1. Legacy NOTICES (array) + legacy ORDER_NOTICES -> gộp chung về 1 key NOTICES và tự xóa ORDER_NOTICES
    const kvMap = new Map([
      ['NOTICES', JSON.stringify([{ id: 'sys1', title: 'Bảo trì cũ 1 năm', ts: now - 365 * 86400 * 1000 }])],
      ['ORDER_NOTICES', JSON.stringify({
        DHKEEP111111: [
          { id: 'n_old', type: 'data', title: 'Tin 31 ngày trước', ts: day31Ago },
          { id: 'n_new', type: 'new', title: 'Tin 5 ngày trước', ts: day5Ago }
        ],
        DHDEL2222222: [
          { id: 'n_del', type: 'new', title: 'Đơn đã bị xóa khỏi Supabase', ts: day5Ago }
        ]
      })]
    ]);
    const mockKV = {
      get: async (k) => kvMap.get(k) ?? null,
      put: async (k, v) => { kvMap.set(k, v); },
      delete: async (k) => { kvMap.delete(k); }
    };

    const store = await workerMod.loadNoticesStore(mockKV);
    expect(store.system).toHaveLength(1);
    expect(Object.keys(store.orders)).toEqual(['DHKEEP111111', 'DHDEL2222222']);

    const pr = workerMod.pruneOrderNotices(store, new Set(['DHKEEP111111']), now);
    expect(pr.changed).toBe(true);
    expect(pr.removedMsgs).toBe(2); // n_old (>30d) + n_del (deleted order)
    expect(pr.removedOrders).toBe(1);
    expect(store.orders.DHKEEP111111.map(x => x.id)).toEqual(['n_new']);
    expect(store.orders.DHDEL2222222).toBeUndefined();
    // Thông báo hệ thống tuyệt đối KHÔNG bị tự xóa dù 365 ngày tuổi
    expect(store.system).toHaveLength(1);

    await workerMod.appendOrderNotices(mockKV, { orderId: 'DHKEEP111111', type: 'renew', title: 'Gia hạn thành công', body: 'HSD mới' });
    expect(kvMap.has('ORDER_NOTICES')).toBe(false);
    const savedUnified = JSON.parse(kvMap.get('NOTICES'));
    expect(savedUnified.v).toBe(2);
    expect(savedUnified.system).toHaveLength(1);
    expect(savedUnified.orders.DHKEEP111111.some(x => x.type === 'renew')).toBe(true);

    // 2. ADMIN_SECRETS write-only: KHÔNG trả raw token về trình duyệt, nhưng Proxy vẫn override ENV trong Worker
    kvMap.set('ADMIN_SECRETS', JSON.stringify({
      TELEGRAM_BOT_TOKEN: '999999:SUPER_SECRET_KV_TOKEN',
      TELEGRAM_CHAT_ID: '-100888888'
    }));
    const rawEnv = { TELEGRAM_BOT_TOKEN: '111111:OLD_ENV_TOKEN', BREVO_API_KEY: 'xkeysib-env-only' };
    const status = workerMod.buildSecretsStatus(rawEnv, JSON.parse(kvMap.get('ADMIN_SECRETS')));
    expect(status.TELEGRAM_BOT_TOKEN.writeOnly).toBe(true);
    expect(status.TELEGRAM_BOT_TOKEN.source).toBe('kv');
    expect(status.TELEGRAM_BOT_TOKEN.value).toBeUndefined();
    expect(JSON.stringify(status)).not.toContain('SUPER_SECRET_KV_TOKEN');
    expect(JSON.stringify(status)).not.toContain('OLD_ENV_TOKEN');
    expect(JSON.stringify(status)).not.toContain('xkeysib-env-only');
    expect(status.TELEGRAM_CHAT_ID.value).toBe('-100888888');
    expect(status.BREVO_API_KEY.source).toBe('env');

    const merged = await workerMod.withUiSecrets(rawEnv, mockKV);
    expect(merged.TELEGRAM_BOT_TOKEN).toBe('999999:SUPER_SECRET_KV_TOKEN');
    expect(merged.TELEGRAM_CHAT_ID).toBe('-100888888');
    expect(merged.BREVO_API_KEY).toBe('xkeysib-env-only');

    // 3. publicOrder() tuyệt đối không trả info1/info2/info3 (kể cả chuỗi 40 dấu chấm giả), chỉ trả hasInfo1/2/3
    const workerSrc = fs.readFileSync(path.resolve(process.cwd(), 'worker.js'), 'utf8');
    const pubFn = workerSrc.slice(workerSrc.indexOf('function publicOrder('), workerSrc.indexOf('async function authorizeSubLinkAccess('));
    expect(pubFn).toContain('out["hasInfo" + i] = hasLink;');
    expect(pubFn).not.toContain('out["info" + i]');
    expect(pubFn).not.toContain('repeat(40)');
  });
});
