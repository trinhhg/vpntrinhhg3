import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function setupDom() {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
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
  const html = readSrc('index.html');
  document.documentElement.innerHTML = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  localStorage.clear();
  sessionStorage.clear();
}

describe('Task 1: Expired Data Check Button (keep heartbeat), Pill Filter & Dark White Spotlight', () => {
  beforeEach(() => {
    vi.resetModules();
    setupDom();
  });

  it('vô hiệu hóa & làm xám nút #btnRequestData khi đơn hết hạn nhưng vẫn giữ class btn-heartbeat và chặn gọi API', async () => {
    const mod = await import('../src/customer.js');
    mod.updatePortalInfo({
      id: 'DHEXPIRED01',
      status: 'success',
      email: 'test@example.com',
      pkgId: 't1',
      pkgName: 'Gói 1 tháng',
      pkgData: '100GB',
      expDate: '01/01/2020',
      serverTime: Date.now()
    });

    const btn = document.getElementById('btnRequestData');
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(true);
    expect(btn.classList.contains('opacity-50')).toBe(true);
    expect(btn.classList.contains('grayscale')).toBe(true);
    expect(btn.classList.contains('cursor-not-allowed')).toBe(true);
    expect(btn.classList.contains('btn-heartbeat')).toBe(true);

    const callsBefore = globalThis.fetch.mock.calls.length;
    await mod.EXPOSED_FNS.requestDataCheck();
    const callsAfter = globalThis.fetch.mock.calls.length;
    expect(callsAfter).toBe(callsBefore);
  });

  it('thanh lọc gói cước trong & ngoài Portal dùng nền hợp tông web, bo tròn rounded-full và chiều cao gọn', () => {
    const html = readSrc('index.html');
    const css = readSrc('src/customer.css');

    const pWrap = document.getElementById('ptab-all')?.parentElement;
    const hWrap = document.getElementById('htab-all')?.parentElement;
    expect(pWrap?.classList.contains('rounded-full')).toBe(true);
    expect(hWrap?.classList.contains('rounded-full')).toBe(true);
    expect(document.getElementById('ptab-all')?.classList.contains('rounded-full')).toBe(true);
    expect(document.getElementById('htab-all')?.classList.contains('rounded-full')).toBe(true);
    expect(css).not.toContain('rgba(241, 245, 249, 0.9)');
    expect(html).not.toContain('pkg-filters-wrap p-1.5 rounded-2xl');
  });

  it('Dark theme có luồng sáng trắng tỏa từ trên giữa sát header xuống trong customer.css', () => {
    const css = readSrc('src/customer.css');
    const darkBlock = css.slice(css.indexOf('.dark #view-store::before'));
    expect(darkBlock).toContain('rgba(255, 255, 255,');
    expect(darkBlock).not.toContain('rgba(129, 140, 248,');
  });

  it('Portal openCheckout để trống #cusEmail (không điền dun***), Xử lý link sub dùng justify-start, pill lọc gói fit chữ', async () => {
    const html = readSrc('index.html');
    const css = readSrc('src/customer.css');
    const mod = await import('../src/customer.js');

    // Mock Portal state với email che
    mod.updatePortalInfo({
      id: 'DHPORTAL9999',
      status: 'success',
      email: 'dun****************',
      pkgId: 't2',
      pkgName: 'Gói 1 tháng',
      pkgData: '1000GB',
      expDate: '31/12/2030',
      serverTime: Date.now()
    });
    mod.enablePortalFrame();

    mod.openCheckout('t2', [{ id: 't2', name: 'Gói 1 tháng', vnd: 80000, cny: 20, time: 1, data: '1000GB', dev: 'unlimited', category: ['cycle'] }]);
    expect(document.getElementById('cusEmail')?.value).toBe('');

    const keepCls = document.getElementById('lblSubKeep')?.className || '';
    const newCls = document.getElementById('lblSubNew')?.className || '';
    expect(keepCls).toContain('justify-start');
    expect(newCls).toContain('justify-start');
    expect(keepCls).not.toContain('justify-between');

    expect(document.getElementById('htab-all')?.className).toContain('py-1');
    expect(css).toContain(':not(.tab-btn)');
    expect(css).toContain('.pkg-filters .tab-btn');
    expect(css).toContain('min-height: 28px');
  });

  it('Dark theme Index dùng 4 tầng Prism UI (#111113 -> #242427 -> #323236 -> #414146, chữ #f5f5f7, VietQR/Nội dung CK tím khói)', async () => {
    const css = readSrc('src/customer.css');
    const js = readSrc('src/customer.js');

    // Design tokens 4 tầng bề mặt theo đặc tả prism_ui_design_and_theme_spec.md
    expect(css).toContain('--dm-bg-page: #111113;');
    expect(css).toContain('--dm-bg-card: #242427;');
    expect(css).toContain('--dm-bg-block: #323236;');
    expect(css).toContain('--dm-bg-inset: #414146;');
    expect(css).toContain('--dm-t1: #f5f5f7;');
    expect(css).toContain('--dm-accent-bg: #6366f1;');
    expect(css).toContain('--dm-accent-fg: #ffffff;');
    expect(css).not.toContain('box-shadow: 0 0 0 2px #0f172a');
    expect(css).not.toContain('background: #1e293b !important');

    // Viền card gói bình thường theo Prism surface fill
    expect(css).toContain('html.dark .neon-animated-card');
    expect(css).not.toContain('--dm-bd-neon');

    // Hiệu ứng đèn kính đầu trang mượt diện rộng
    const darkSpot = css.slice(css.indexOf('.dark #view-store::before'));
    expect(darkSpot).toContain('blur(80px)');
    expect(darkSpot).not.toContain('rgba(255, 255, 255, 0.44)');

    // VietQR & Nội dung CK cùng mã màu tím khói đầm đồng nhất
    expect(css).toContain('html.dark .vietqr-frame');
    expect(css).toContain('rgba(99, 102, 241, 0.16)');
    expect(css).toContain('--dm-memo-bg: var(--dm-qr-bg);');
    expect(css).toContain('--dm-memo-bd: var(--dm-qr-bd);');

    // Nút #mobileFabBtn giữ màu tím + fabHeartbeatPulse; nút #btnConfirm dùng tông Prism Indigo nổi bật
    expect(css).toContain('fabHeartbeatPulse');
    expect(css).toContain('html.dark #mobileFabBtn');
    expect(css).toContain('html.dark #btnConfirm');

    // Khung nút Kiểm tra dung lượng căn đều padding trên dưới (pt-3.5 === pb-3.5)
    const html = readSrc('index.html');
    expect(html).toContain('id="dataCheckFooterWrap"');
    expect(html).toContain('pb-3.5 md:px-5 md:pt-5 md:pb-3.5');
    expect(html).toContain('mt-0 pt-3.5 flex justify-center border-t');

    // selectDuration không gắn class xám xanh dark:bg-slate-800
    const mod = await import('../src/customer.js');
    mod.selectDuration(3);
    const dur3 = document.getElementById('dur-btn-3');
    expect(dur3?.className || '').not.toContain('dark:bg-slate-800');
    expect(dur3?.className || '').not.toContain('!bg-indigo-600');
    expect(js).toContain('inFooterVisible');
  });

  it('Bảng Xem nhanh có mũi tên thu gọn/mở rộng hoạt động ở Index và Portal', async () => {
    const mod = await import('../src/customer.js');
    const guideText = document.getElementById('guideText');
    guideText.innerHTML = mod.renderRichGuideHtml('<h2>Bước 1</h2><p>Nội dung</p><h3>Bước 1.1</h3><p>Chi tiết</p>', true, 'tk-1');

    const box = guideText.querySelector('.guide-toc-box');
    const toggleBtn = guideText.querySelector('[data-guide-action="toggle-toc"]');
    const body = guideText.querySelector('.guide-toc-body');
    expect(box).toBeTruthy();
    expect(toggleBtn).toBeTruthy();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(body.classList.contains('hidden')).toBe(false);

    toggleBtn.click();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(body.classList.contains('hidden')).toBe(true);

    toggleBtn.click();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(body.classList.contains('hidden')).toBe(false);
  });

  it('Admin Cấp link cột Gói, Đối soát Ghép vào chuẩn format Gói cước và Editor Hướng dẫn có Xem nhanh + bố cục gọn', async () => {
    const adminHtml = readSrc('admin.html');
    const adminJs = readSrc('src/admin.js');

    expect(adminHtml).toContain('<th>Gói</th>');
    expect(adminHtml).not.toContain('<th>Tên Gói & Dung Lượng</th>');
    expect(adminHtml).toContain('id="cmsLiveTocBox"');
    expect(adminHtml).toContain('id="cmsLiveTocBody"');
    expect(adminHtml).toContain('Xem nhanh');
    expect(adminJs).not.toContain('data-label="Gói & Dung lượng"');

    // Setup DOM giả lập Admin renderFulfillmentUI + renderExceptionsTab + cmsPrev
    document.documentElement.innerHTML = adminHtml.replace(/<script[\s\S]*?<\/script>/gi, '');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const adminMod = await import('../src/admin.js');

    window.adminPkgsList = [
      { id: 'c1', name: 'Gói 1 tháng', vnd: 80000, cny: 20.5, data: '1000GB', time: 1 },
      { id: 'custom', name: 'Gói Tùy Chọn', price: 'Liên hệ Admin', data: '100GB - 100,000GB', time: 1, isCustom: true }
    ];
    adminMod.renderFulfillmentUI();
    const fulfillBody = document.getElementById('fulfillMappingTableBody');
    expect(fulfillBody?.innerHTML).toContain('data-label="Gói"');
    expect(fulfillBody?.innerHTML).toContain('Gói 1 tháng – 80,000VND/¥20.5 (1000GB)');

    expect(adminMod.fmtPkgOptionFormat(window.adminPkgsList[0])).toBe('Gói 1 tháng – 80,000VND/¥20.5 (1000GB)');
    expect(adminMod.fmtPkgOptionFormat(window.adminPkgsList[1])).toBe('Gói Tùy Chọn – Liên hệ Admin (100GB - 100,000GB)');
    const reconcileJs = readSrc('src/admin/reconcile.js');
    expect(reconcileJs).toContain('${esc(o.id)} ${esc(o.email || "")} | ${esc(pkgText)}');

    const tocBody = document.getElementById('cmsLiveTocBody');
    const tocBtn = document.getElementById('cmsLiveTocToggleBtn');
    expect(tocBody?.classList.contains('hidden')).toBe(false);
    expect(tocBtn?.getAttribute('aria-expanded')).toBe('true');
    adminMod.toggleCmsLiveToc();
    expect(tocBody?.classList.contains('hidden')).toBe(true);
    expect(tocBtn?.getAttribute('aria-expanded')).toBe('false');
    adminMod.toggleCmsLiveToc();
    expect(tocBody?.classList.contains('hidden')).toBe(false);
  });
});
