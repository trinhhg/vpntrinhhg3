import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import worker from '../public/_worker.js';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function setupBrowserEnv(file = 'index.html') {
  if (!globalThis.fetch) {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
  }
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
  const html = readSrc(file);
  document.documentElement.innerHTML = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  localStorage.clear();
  sessionStorage.clear();
  return html;
}

describe('SEO Audit Fixes (P0–P2) & Edge Worker (Step 3)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('index.html có đầy đủ thẻ SEO, Open Graph, Twitter, Favicon, JSON-LD mở rộng và cấu trúc Heading chuẩn', () => {
    const html = setupBrowserEnv('index.html');
    expect(html).toContain('<html lang="vi"');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://vpntrinhhg3.pages.dev/');
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    expect(document.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/favicon.ico');
    expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://vpntrinhhg3.pages.dev/og-cover.png');
    expect(document.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');

    const ldRaw = html.match(/<script id="seoJsonLd" type="application\/ld\+json">([\s\S]*?)<\/script>/i)?.[1];
    expect(ldRaw).toBeTruthy();
    const ld = JSON.parse(ldRaw);
    const types = ld['@graph'].map(n => n['@type']);
    expect(types).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'Product', 'FAQPage']));

    expect(document.querySelectorAll('h1').length).toBe(1);
    expect(document.getElementById('storeHeroTitle')?.textContent).toContain('Dịch Vụ VPN Tốc Độ Cao iOS, Android, PC – Kích Hoạt Tự Động');
    expect(document.getElementById('storeHeroSlogan')?.textContent).toContain('Chặn thì vượt. Lướt mượt như gió.');
    expect(document.querySelectorAll('#view-store h2').length).toBeGreaterThanOrEqual(4);
    expect(document.querySelectorAll('#faqStoreContainer details').length).toBeGreaterThanOrEqual(4);

    expect(html).not.toContain('404 Không tìm thấy trang');
    expect(html).not.toContain('Giao dịch bị từ chối');
    expect(html).not.toContain('Chưa nhận được thanh toán');
    expect(html).not.toContain('vpntrinhhg.pages.dev');
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/404.html'))).toBe(true);
    const notFoundHtml = readSrc('public/404.html');
    expect(notFoundHtml).toContain('noindex, nofollow');

    const seoInfo = document.getElementById('seoStoreInfoSection');
    expect(seoInfo?.textContent).toContain('VLESS');
    expect(seoInfo?.textContent).toContain('Hysteria2');
    expect(seoInfo?.textContent).toContain('tại Trung Quốc');
    expect(seoInfo?.textContent).toContain('Alipay và Weixin linh hoạt');
    const guideLinksRow = document.getElementById('seoDeviceGuideLinks');
    expect(guideLinksRow?.className).toContain('md:flex-nowrap');
    const rowLinks = Array.from(guideLinksRow?.querySelectorAll('a') || []).map(a => a.textContent.trim());
    expect(rowLinks).toEqual(['Hướng dẫn Android', 'Hướng dẫn iOS', 'Hướng dẫn Windows', 'Hướng dẫn macOS']);

    const imgs = Array.from(document.querySelectorAll('img'));
    imgs.forEach(img => {
      expect(img.getAttribute('alt')?.trim().length).toBeGreaterThan(0);
    });
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/favicon.ico'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/og-cover.png'))).toBe(true);
  });

  it('renderDock không tạo <a href=""> hay lặp link ở các track nhân bản, renderDynamicFooter dùng URL thật', async () => {
    setupBrowserEnv('index.html');
    const mod = await import('../src/customer.js');

    mod.renderDock();
    const mq = document.getElementById('dockMarquee');
    const links = Array.from(mq.querySelectorAll('a'));
    expect(links.length).toBe(15);
    links.forEach(a => {
      expect(a.getAttribute('href')).toMatch(/^https?:\/\//);
      expect(a.getAttribute('aria-label')?.length).toBeGreaterThan(0);
    });
    const imgs = Array.from(mq.querySelectorAll('img'));
    expect(imgs[0].getAttribute('alt')).toBe('Icon Netflix');
    expect(mq.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(45);

    mod.renderDynamicFooter({
      columns: [
        { title: 'Hướng dẫn', links: [{ title: 'Android', url: '/portal/guide/android' }, { title: 'Điều khoản', url: 'modal:terms' }] }
      ],
      backups: [{ name: 'Web 2', url: 'https://vpntrinhhg2.pages.dev' }]
    });
    const footerLinks = Array.from(document.querySelectorAll('#footerDynCols a'));
    expect(footerLinks.some(a => a.getAttribute('href') === '#')).toBe(false);
    expect(footerLinks.some(a => a.getAttribute('href') === '/portal/guide/android')).toBe(true);
    expect(footerLinks.some(a => a.getAttribute('href') === '/policy/terms')).toBe(true);
    const backupLink = footerLinks.find(a => a.getAttribute('href') === 'https://vpntrinhhg2.pages.dev');
    expect(backupLink?.getAttribute('rel')).toContain('nofollow');
  });

  it('updatePageSeoMeta & syncActivePageH1 cập nhật đúng title, canonical, noindex và giữ đúng 1 thẻ H1', async () => {
    setupBrowserEnv('index.html');
    const mod = await import('../src/customer.js');

    mod.syncActivePageH1('guideDetailTitle');
    expect(document.querySelectorAll('h1').length).toBe(1);
    expect(document.getElementById('guideDetailTitle')?.tagName).toBe('H1');
    expect(document.getElementById('storeHeroTitle')?.tagName).toBe('H2');

    mod.updatePageSeoMeta({
      title: 'Hướng dẫn Shadowrocket iOS – VPNTrinhHg',
      description: 'Cài đặt Shadowrocket chi tiết.',
      canonicalPath: '/portal/guide/ios/shadowrocket',
      robots: 'index, follow'
    });
    expect(document.title).toBe('Hướng dẫn Shadowrocket iOS – VPNTrinhHg');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://vpntrinhhg3.pages.dev/portal/guide/ios/shadowrocket');

    mod.updatePageSeoMeta({
      title: 'Cổng Đơn Hàng DH123456 – VPNTrinhHg',
      canonicalPath: '/portal/order/DH123456',
      robots: 'noindex, nofollow'
    });
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
  });

  it('_worker.js trả 404 thật cho đường dẫn rác, tạo sitemap động và inject HTML cho bài hướng dẫn / chính sách / portal', async () => {
    const rawIndex = readSrc('index.html');
    const env = {
      ASSETS: {
        fetch: vi.fn(async () => new Response(rawIndex, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }))
      }
    };

    // 1. True 404
    const res404 = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/seo-audit-nonexistent-404-test'), env);
    expect(res404.status).toBe(404);
    expect(res404.headers.get('X-Robots-Tag')).toContain('noindex');

    // 2. Mock config từ worker backend cho sitemap & guide injection
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      ok: true,
      guides: {
        __tabs: [{ id: 'android', name: 'Android' }],
        android: [{ name: 'Cài đặt Hiddify Android', slug: 'cai-dat-hiddify', html: '<p>Tải Hiddify và dán link sub.</p>' }]
      },
      footer: { terms: 'Điều khoản thử nghiệm.' }
    }), { status: 200, headers: { 'content-type': 'application/json' } }));

    const resSitemap = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/sitemap.xml'), env);
    expect(resSitemap.status).toBe(200);
    const xml = await resSitemap.text();
    expect(xml).toContain('https://vpntrinhhg3.pages.dev/portal/guide/android/cai-dat-hiddify');
    expect(xml).toContain('https://vpntrinhhg3.pages.dev/policy/terms');

    const resGuide = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/portal/guide/android/cai-dat-hiddify'), env);
    expect(resGuide.status).toBe(200);
    const guideHtml = await resGuide.text();
    expect(guideHtml).toContain('<title>Cài đặt Hiddify Android – Hướng dẫn VPNTrinhHg</title>');
    expect(guideHtml).toContain('https://vpntrinhhg3.pages.dev/portal/guide/android/cai-dat-hiddify');
    expect(guideHtml).toContain('<h1 id="guideDetailTitle"');
    expect(guideHtml).toContain('Tải Hiddify và dán link sub.');
    expect(guideHtml).not.toContain('id="view-store"');

    const resPolicy = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/policy/terms'), env);
    expect(resPolicy.status).toBe(200);
    const policyHtml = await resPolicy.text();
    expect(policyHtml).toContain('<h1 id="policyPageTitle"');
    expect(policyHtml).not.toContain('id="view-store"');
    expect(policyHtml).toContain('Điều khoản sử dụng');

    const resPortal = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/portal/order/DH47H06DUHTI'), env);
    expect(resPortal.status).toBe(200);
    expect(resPortal.headers.get('X-Robots-Tag')).toContain('noindex');
    const portalHtml = await resPortal.text();
    expect(portalHtml).toContain('content="noindex, nofollow"');
  });

  it('admin.html Quản trị Web tách Kiểm tra Email riêng, đổi Khóa -> Bảo trì, nhóm Thời gian QR + Xác minh và đẩy Thanh Thông Báo xuống cuối', () => {
    const adminHtml = readSrc('admin.html');
    const adminJs = readSrc('src/admin.js');
    const wpaneStart = adminHtml.indexOf('<div id="wpane-ui"');
    const wpaneEnd = adminHtml.indexOf('<!-- PANE 2: FAQ & FOOTER PHÁP LÝ -->');
    const wpane = adminHtml.slice(wpaneStart, wpaneEnd);

    expect(wpane).toContain('id="blurHiddenInputHint"');
    expect(wpane).toContain('Cấu hình Làm mờ / Bảo trì (Web này)');
    expect(wpane).toContain('Cấu hình Kiểm tra Email (Web này)');
    expect(wpane).toContain('id="verifyRows"');
    expect(wpane).toContain('onclick="saveVerifyConfig()"');
    expect(wpane).toContain('id="toggleShowFullFooter"');
    expect(wpane).toContain('id="toggleShowSubLinkInput"');
    expect(wpane).toContain('id="toggleOneClickImport"');
    expect(wpane).toContain('id="toggleCollapseSubSlots"');

    // Chỉ còn 1 grid lg:grid-cols-2 cân bằng 2 cột
    const twoColMatches = wpane.match(/grid grid-cols-1 lg:grid-cols-2 gap-4 items-start/g) || [];
    expect(twoColMatches.length).toBe(1);

    // Ưu tiên: Làm mờ / Bảo trì & Kiểm tra Email ở trên, Icon Dock & Thanh Thông Báo Đầu Trang ở cuối
    const idxBlur = wpane.indexOf('Cấu hình Làm mờ / Bảo trì (Web này)');
    const idxVerify = wpane.indexOf('Cấu hình Kiểm tra Email (Web này)');
    const idxQr = wpane.indexOf('id="qrExpireSecondsInp"');
    const idxEmailTtl = wpane.indexOf('id="emailVerifyTtlSecondsInp"');
    const idxDock = wpane.indexOf('Icon Dock Trang chủ');
    const idxNotice = wpane.indexOf('Thanh Thông Báo Đầu Trang');
    expect(idxBlur).toBeGreaterThan(-1);
    expect(idxVerify).toBeGreaterThan(idxBlur);
    expect(idxEmailTtl - idxQr).toBeLessThan(1800);
    expect(idxDock).toBeGreaterThan(idxVerify);
    expect(idxNotice).toBeGreaterThan(idxDock);

    // saveBlur chỉ lưu blur/lock, không ghi đè verifyOn; saveVerifyConfig lưu verifyOn riêng
    const saveBlurBlock = adminJs.slice(adminJs.indexOf('async function saveBlur()'), adminJs.indexOf('async function saveVerifyConfig()'));
    expect(saveBlurBlock).not.toContain('verifyOn');
    expect(adminJs).toContain('<span>Bảo trì</span>');
    expect(adminJs).toContain('async function saveVerifyConfig()');
    expect(adminJs).toContain('function renderVerifyRows()');

    // Nhật ký: cột Mức không bị xuống dòng
    const renderLogsBlock = adminJs.slice(adminJs.indexOf('function renderLogs()'), adminJs.indexOf('function renderDev()'));
    expect(renderLogsBlock).toContain('data-label="Mức" class="whitespace-nowrap"');
    expect(renderLogsBlock).toContain('whitespace-nowrap inline-flex items-center');
  });
});
