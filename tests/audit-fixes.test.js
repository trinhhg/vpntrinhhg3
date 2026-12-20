import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Audit & Redesign Fixes Verification', () => {
  it('xóa sạch toàn bộ code thông báo header cũ và dùng Top Notice Bar mới', () => {
    const indexHtml = readSrc('index.html');
    const adminHtml = readSrc('admin.html');
    const customerJs = readSrc('src/customer.js');
    const adminJs = readSrc('src/admin.js');

    const legacyTokens = [
      'headerAnnouncementDrawer',
      'siteAnnouncementBanner',
      'updateDrawerOffsets',
      'renderHeaderDrawer',
      'renderAnnouncementBanner',
      'dismissAnnouncement',
      'headerDrawerPreviewBox',
      'updateHeaderDrawerPreview'
    ];
    for (const tok of legacyTokens) {
      expect(indexHtml).not.toContain(tok);
      expect(adminHtml).not.toContain(tok);
      expect(customerJs).not.toContain(tok);
      expect(adminJs).not.toContain(tok);
    }

    expect(indexHtml).toContain('id="siteTopHeader"');
    expect(indexHtml).toContain('id="topNoticeBar"');
    expect(adminHtml).toContain('id="topNoticePreviewBox"');
    expect(customerJs).toContain('function renderTopNoticeBar(');
    expect(adminJs).toContain('function renderTopNoticeAdminPreview()');
  });

  it('4 công tắc bảo vệ đơn hàng đọc và lưu đồng bộ lên server KV qua cmsDb.settings', () => {
    const adminHtml = readSrc('admin.html');
    const adminJs = readSrc('src/admin.js');
    expect(adminHtml).toContain('id="ordQuickOpsBar"');
    expect(adminHtml).toContain("quickToggleOrdSetting('mailOnSave'");
    expect(adminHtml).toContain("quickToggleOrdSetting('lockFulfill'");
    expect(adminHtml).toContain("quickToggleOrdSetting('manualEdit'");
    expect(adminHtml).toContain("quickToggleOrdSetting('lockExpiry'");
    expect(adminJs).toContain('cmsDb.settings.mailOnSave');
    expect(adminJs).toContain('cmsDb.settings.manualEdit');
    expect(adminJs).toContain('lockFulfill:');
    expect(adminJs).toContain('mailOnSave:');
    expect(adminJs).toContain('manualEdit:');
    expect(adminJs).toContain('lockExpiry:');
    expect(adminJs).toContain('await saveCmsDb({ settings: { [key]: nextVal } })');
  });

  it('Tab Link Sub bỏ HSD ở header cụm và dùng icon tick xanh gọn cho Auto Ready', () => {
    const adminJs = readSrc('src/admin.js');
    expect(adminJs).not.toContain('${expBadgeHtml}');
    expect(adminJs).not.toContain('✔ Auto Ready');
    expect(adminJs).toContain('title="Auto Ready — Sẵn sàng cấp tự động"');
  });

  it('Đối soát D1 mobile dùng màu xanh cho thành công và đỏ cho trạng thái khác', () => {
    const reconcileJs = readSrc('src/admin/reconcile.js');
    expect(reconcileJs).toContain('const isOkNote = /^(success|paid)$/i.test(String(m.s || ""));');
    expect(reconcileJs).toContain('text-emerald-700 bg-emerald-50 border-emerald-200');
    expect(reconcileJs).toContain('text-rose-700 bg-rose-50 border-rose-200');
  });

  it('Tab Đã xóa mobile giữ nút Khôi phục không tràn màn hình (min-w-0 + shrink-0)', () => {
    const deadSourcesJs = readSrc('src/admin/dead-sources.js');
    expect(deadSourcesJs).toContain('flex items-center gap-2 min-w-0 flex-1');
    expect(deadSourcesJs).toContain('min-h-[36px] shrink-0 whitespace-nowrap bg-white hover:bg-slate-50 text-slate-700');
  });

  it('Bottom Nav Admin mobile giữ cố định Đơn hàng và Link Sub trong 5 slot chuẩn iOS', () => {
    const adminHtml = readSrc('admin.html');
    const matches = [...adminHtml.matchAll(/id="bnav-(t-[a-z]+)"/g)].map(m => m[1]);
    expect(matches).toEqual(['t-ord', 't-lnk', 't-check', 't-trans', 't-more']);
  });

  it('Checkout reset toàn bộ form khi đổi gói trước thanh toán & cập nhật cột phải theo phương thức thanh toán', () => {
    const customerJs = readSrc('src/customer.js');
    expect(customerJs).toContain("$('orderForm')?.reset()");
    expect(customerJs).toContain('pendingChildOrder');
    expect(customerJs).toContain('wasInActiveSuccessPortal');
  });

  it('3 nút Link Sub (Rebuild MAP / Sắp xếp / Đồng bộ GH) chia đều 3 cột trên desktop và fit theo chữ trên mobile', () => {
    const adminHtml = readSrc('admin.html');
    expect(adminHtml).toContain('class="flex sm:grid sm:grid-cols-3 items-center gap-1.5 sm:gap-2 w-full"');
    expect(adminHtml).toContain('id="btnRebuildAll" onclick="rebuildAllMAP()" class="flex-auto sm:w-full min-w-0');
    expect(adminHtml).toContain('id="btnSortLinks" onclick="sortAllLinks()" class="flex-auto sm:w-full min-w-0');
    expect(adminHtml).toContain('id="btnTriggerGH" onclick="triggerGitHub()" class="flex-auto sm:w-full min-w-0');
  });

  it('Cài đặt Thời gian #advancedMaintDetails xếp khít thành 2 cột dọc độc lập (không còn khoảng trống ngang)', () => {
    const adminHtml = readSrc('admin.html');
    const secStart = adminHtml.indexOf('id="advancedMaintDetails"');
    expect(secStart).toBeGreaterThan(-1);
    const secSlice = adminHtml.slice(secStart, secStart + 3200);
    const stacks = secSlice.match(/<div class="space-y-3 min-w-0">/g) || [];
    expect(stacks.length).toBe(2);
    expect(secSlice.indexOf('Giờ tùy chỉnh')).toBeLessThan(secSlice.indexOf('Chuẩn hóa hiển thị gói VPN'));
    expect(secSlice.indexOf('Chuẩn hóa định dạng thời gian dữ liệu KV')).toBeLessThan(secSlice.indexOf('Dọn key KV cũ (Legacy GC)'));
  });

  it('Quota Supabase Cơ chế 2 bỏ hẳn khối Egress / Xem Dashboard và chỉ hiển thị số liệu Request thật', () => {
    const adminJs = readSrc('src/admin.js');
    expect(adminJs).not.toContain('Xem Dashboard');
    expect(adminJs).not.toContain('Egress (API v1 không trả)');
    expect(adminJs).toContain('Tổng API Requests (${winLabel})');
    expect(adminJs).toContain('REST DB Requests (${winLabel})');
  });

  it('Expose đầy đủ mọi hàm/biến Admin inline-handler và hỗ trợ Top Notice Studio Sáng/Tối', () => {
    const adminJs = readSrc('src/admin.js');
    const adminHtml = readSrc('admin.html');
    const customerCss = readSrc('src/customer.css');
    const requiredGlobalRefs = [
      'mcSetField', 'mcRequestStop', 'mcToggleAllRecs', 'mcToggleRec',
      'cmsUpdateTabField', 'cmsDelTabById', 'artDelInTab', 'renderFtSupportBtns',
      'selectTopNoticeEffect', 'setTopNoticePreviewTheme',
      'curCms', 'curArt', 'ftBackups', 'ftSupportBtns'
    ];
    for (const sym of requiredGlobalRefs) {
      expect(adminJs).toContain(sym);
    }
    expect(adminHtml).toContain('setTopNoticePreviewTheme(');
    expect(adminHtml).toContain('selectTopNoticeStyle(');
    expect(customerCss).toContain(':not(#topNoticeBar button)');
    expect(customerCss).toContain('.top-notice-bar');
    expect(customerCss).toContain('.top-notice-bottom');
    expect(customerCss).toContain('.wp-ft-span-12');
  });

  it('Announcement Bar đa phong cách (5 style, countdown sống, vị trí bottom, badge tuỳ chỉnh)', async () => {
    const html = readSrc('index.html');
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    document.body.innerHTML = (bodyMatch ? bodyMatch[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '');
    sessionStorage.clear();

    const mod = await import('../src/customer.js');
    const future = new Date(Date.now() + 7200 * 1000).toISOString();
    mod.renderTopNoticeBar({
      enabled: true,
      type: 'promo',
      style: 'countdown',
      placement: 'bottom',
      accent: 'rose',
      badgeText: 'FLASH SALE',
      title: 'Giảm 20%',
      showCountdown: true,
      endTime: future,
      btnText: 'Mua ngay',
      link: '#packages',
      closeable: true
    });

    const bar = document.getElementById('topNoticeBar');
    const badge = document.getElementById('topNoticeBadgeLabel');
    const cd = document.getElementById('topNoticeCountdown');
    expect(bar.classList.contains('hidden')).toBe(false);
    expect(bar.getAttribute('data-notice-style')).toBe('countdown');
    expect(bar.getAttribute('data-notice-placement')).toBe('bottom');
    expect(bar.classList.contains('top-notice-bottom')).toBe(true);
    expect(badge.textContent).toBe('FLASH SALE');
    expect(cd.classList.contains('hidden')).toBe(false);
    expect(cd.querySelectorAll('.tn-cd-digit').length).toBeGreaterThanOrEqual(6);
    expect(cd.textContent).toMatch(/\d{2}:\d{2}:\d{2}/);

    // Clear interval & dismiss
    mod.dismissTopNoticeBar();
    expect(bar.classList.contains('hidden')).toBe(true);

    // Floating + Glass styles
    sessionStorage.clear();
    mod.renderTopNoticeBar({ enabled: true, type: 'info', style: 'floating', placement: 'top', title: 'Cập nhật mới' });
    expect(bar.getAttribute('data-notice-style')).toBe('floating');
    expect(bar.classList.contains('top-notice-floating')).toBe(true);
    mod.dismissTopNoticeBar();

    // Full-bleed Marquee style
    sessionStorage.clear();
    mod.renderTopNoticeBar({
      enabled: true,
      type: 'promo',
      style: 'marquee',
      placement: 'top',
      accent: 'obsidian',
      marqueeItems: 'Giảm 20% gói năm\nTặng 7 ngày khi gia hạn',
      marqueeSep: '✦',
      marqueeSpeed: 'fast',
      btnText: 'Xem ngay',
      link: '#packages',
      closeable: true
    });
    expect(bar.getAttribute('data-notice-style')).toBe('marquee');
    expect(document.getElementById('topNoticeMarqueeWrap').classList.contains('hidden')).toBe(false);
    expect(document.getElementById('topNoticeStandardWrap').classList.contains('hidden')).toBe(true);
    expect(document.getElementById('topNoticeMarqueeViewport').querySelectorAll('.tn-marquee-group').length).toBe(2);
    expect(document.getElementById('topNoticeMarqueeViewport').textContent).toContain('Giảm 20% gói năm');
    mod.dismissTopNoticeBar();
  });

  it('Gỡ sạch Web Push/Webpushr, lưu trữ archive doc, khôi phục PWA banner ở đầu Portal và nâng cấp Notice Studio', () => {
    const indexHtml = readSrc('index.html');
    const adminHtml = readSrc('admin.html');
    const workerJs = readSrc('worker.js');
    const customerCss = readSrc('src/customer.css');
    const customerJs = readSrc('src/customer.js');
    const adminJs = readSrc('src/admin.js');

    // Archive doc & removed files
    expect(fs.existsSync(path.resolve(process.cwd(), 'docs/WEB_PUSH_ARCHIVE.md'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/webpushr-sw.js'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'tests/webpushr.test.js'))).toBe(false);

    // Zero Web Push remnants
    for (const tok of ['webpushr', 'pushHeaderBtnMobile', 'pushHeaderBtnDesktop', 'pushPortalBtn', 'pushOptinBanner', 'pushOptinModal', 'pwaPushIosTip', 'btn-push-heartbeat', 'mcPushBox', 'mcSendChannel']) {
      expect(indexHtml).not.toContain(tok);
      expect(adminHtml).not.toContain(tok);
      expect(workerJs).not.toContain(tok);
      expect(customerJs).not.toContain(tok);
      expect(adminJs).not.toContain(tok);
    }

    // PWA install banner back at top of Portal (above Security Alert)
    const pwaPos = indexHtml.indexOf('id="pwaPortalInstallBox"');
    const secPos = indexHtml.indexOf('id="securityAlertTitle"');
    expect(pwaPos).toBeGreaterThan(-1);
    expect(secPos).toBeGreaterThan(-1);
    expect(pwaPos).toBeLessThan(secPos);

    // Full-bleed marquee, framed close, uppercase D countdown, mobile bottom clearance
    expect(indexHtml).toContain('id="topNoticeFxLayer"');
    expect(indexHtml).toContain('id="topNoticeStandardWrap"');
    expect(indexHtml).toContain('id="topNoticeMarqueeWrap"');
    expect(indexHtml).toContain('id="topNoticeMarqueeViewport"');
    expect(indexHtml).toContain('id="topNoticeMarqueeCta"');
    expect(indexHtml).toContain('id="topNoticeMarqueeCloseBtn"');
    expect(indexHtml).toContain('sm:justify-between gap-1.5 sm:gap-4');
    expect(indexHtml).not.toContain('id="topNoticeDetail"');
    expect(indexHtml).not.toContain('id="topNoticeExpandBtn"');

    expect(customerCss).toContain('.tn-marquee-track');
    expect(customerCss).toContain('.tn-close-btn');
    expect(customerCss).toContain('.tn-cd-unit');
    expect(customerCss).toContain('text-transform: uppercase');
    expect(customerCss).toContain('body.has-bottom-notice #mobileBottomGroup');
    expect(customerCss).toContain('body.has-bottom-notice #floatingSocials');
    expect(customerJs).toContain('updateBottomNoticeClearance(');

    // Puck 3-Pane Footer Builder & Announcement Studio controls
    expect(adminHtml).toContain('id="ftWpLeftPane"');
    expect(adminHtml).toContain('id="ftWpCenterPane"');
    expect(adminHtml).toContain('id="ftWpRightPane"');
    expect(adminHtml).toContain('id="ftWpInspector"');
    expect(adminHtml).toContain('id="btnFtPvTablet"');
    expect(adminHtml).toContain('id="topNoticePlacementPills"');
    expect(adminHtml).toContain('id="topNoticeEffectPills"');
    expect(adminHtml).toContain('id="topNoticeMarqueeBox"');
    expect(adminHtml).toContain('id="topNoticeC1"');
    expect(adminHtml).toContain('id="topNoticeC2"');
    expect(adminHtml).not.toContain('id="mcTab-push"');
    expect(adminHtml).not.toContain('id="mailPushStudioPane"');
  });
});
