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
    const sloganEl = document.getElementById('storeHeroSlogan');
    const titleEl = document.getElementById('storeHeroTitle');
    expect(sloganEl?.textContent).toContain('Chặn thì vượt. Lướt mượt như gió.');
    expect(titleEl?.tagName).toBe('H1');
    expect(titleEl?.textContent).toContain('Dịch Vụ VPN Tốc Độ Cao iOS, Android, PC – Kích Hoạt Tự Động, Không Cần Đợi Admin Duyệt');
    expect(titleEl?.innerHTML).toContain('text-indigo-600');
    expect(html.indexOf('id="storeHeroSlogan"')).toBeLessThan(html.indexOf('id="storeHeroTitle"'));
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

  it('_worker.js chặn fallback 404.html trên mọi SPA route, đọc đúng _articles, giữ DOM cho user & strip view cho bot', async () => {
    const rawIndex = readSrc('index.html');
    const raw404 = readSrc('public/404.html');
    // Giả lập đúng hành vi Cloudflare Pages ASSETS khi có public/404.html:
    // chỉ /index.html và /404.html là file tĩnh thật; mọi route SPA đều bị ASSETS trả 404 nếu _worker.js không rewrite về /index.html.
    const env = {
      ASSETS: {
        fetch: vi.fn(async (req) => {
          const u = new URL(typeof req === 'string' ? req : req.url);
          if (u.pathname === '/index.html' || u.pathname === '/') {
            return new Response(rawIndex, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
          }
          if (u.pathname === '/404.html') {
            return new Response(raw404, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
          }
          return new Response(raw404, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
        })
      }
    };

    // 1. True 404 cho URL rác
    const res404 = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/seo-audit-nonexistent-404-test'), env);
    expect(res404.status).toBe(404);
    expect(res404.headers.get('X-Robots-Tag')).toContain('noindex');

    // 2. Mock config thật của KV GUIDES: bài viết nằm trong _articles, còn guides[tabId] là legacy blocks {t,x}
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      ok: true,
      guides: {
        __tabs: [{ id: 'android', name: 'Android' }],
        android: [{ t: 'p', x: 'block cu' }],
        _articles: {
          android: [{ name: 'Cài đặt Hiddify Android', slug: 'cai-dat-hiddify', html: '<p>Tải Hiddify và dán link sub.</p>' }]
        }
      },
      footer: { terms: 'Điều khoản thử nghiệm.' }
    }), { status: 200, headers: { 'content-type': 'application/json' } }));

    const resSitemap = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/sitemap.xml'), env);
    expect(resSitemap.status).toBe(200);
    const xml = await resSitemap.text();
    expect(xml).toContain('https://vpntrinhhg3.pages.dev/portal/guide/android/cai-dat-hiddify');
    expect(xml).not.toContain('/portal/guide/android/bai-viet');
    expect(xml).toContain('https://vpntrinhhg3.pages.dev/policy/terms');

    // Danh sách hướng dẫn phải render đúng tên bài thật, KHÔNG sinh <li> "Bài viết" và giữ DOM cho browser người dùng
    const resGuideList = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/portal/guide'), env);
    expect(resGuideList.status).toBe(200);
    const guideListHtml = await resGuideList.text();
    expect(guideListHtml).toContain('Cài đặt Hiddify Android');
    expect(guideListHtml).not.toContain('/portal/guide/android/bai-viet');
    expect(guideListHtml).toContain('id="view-store"');

    // Khi User-Agent là Googlebot -> strip view ẩn cho HTML crawl sạch
    const resGuideBot = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/portal/guide/android/cai-dat-hiddify', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }
    }), env);
    expect(resGuideBot.status).toBe(200);
    const guideBotHtml = await resGuideBot.text();
    expect(guideBotHtml).toContain('<title>Cài đặt Hiddify Android – Hướng dẫn VPNTrinhHg</title>');
    expect(guideBotHtml).toContain('<h1 id="guideDetailTitle"');
    expect(guideBotHtml).toContain('Tải Hiddify và dán link sub.');
    expect(guideBotHtml).not.toContain('id="view-store"');

    const resPolicyBot = await worker.fetch(new Request('https://vpntrinhhg3.pages.dev/policy/terms', {
      headers: { 'User-Agent': 'Googlebot/2.1' }
    }), env);
    expect(resPolicyBot.status).toBe(200);
    const policyHtml = await resPolicyBot.text();
    expect(policyHtml).toContain('<h1 id="policyPageTitle"');
    expect(policyHtml).not.toContain('id="view-store"');
    expect(policyHtml).toContain('Điều khoản sử dụng');

    // Tất cả route SPA (Portal order tabs + /portal/packages + /packages) đều phải trả 200 khi F5, KHÔNG rơi vào 404.html
    for (const spaPath of [
      '/portal/order/DH47H06DUHTI',
      '/portal/order/DH47H06DUHTI/packages',
      '/portal/order/DH47H06DUHTI/guide',
      '/portal/order/DH47H06DUHTI/guide/android',
      '/portal/packages',
      '/packages'
    ]) {
      const resSpa = await worker.fetch(new Request(`https://vpntrinhhg3.pages.dev${spaPath}`), env);
      expect(resSpa.status, `Route ${spaPath} phải trả 200 khi F5`).toBe(200);
      const htmlSpa = await resSpa.text();
      expect(htmlSpa).toContain('id="view-portal"');
    }
  });

  it('admin.html Trang chủ bỏ ô text Link Sub & Làm mờ, gộp Bảo trì + Kiểm tra Email, nhóm Thời gian + Hiển thị (3 nút lưu) và chuyển Định tuyến Gốc sang Set Web', () => {
    const adminHtml = readSrc('admin.html');
    const adminJs = readSrc('src/admin.js');
    const wpaneStart = adminHtml.indexOf('<div id="wpane-ui"');
    const wpaneEnd = adminHtml.indexOf('<!-- 1B. SUB-TAB PHẲNG: FAQ & FOOTER PHÁP LÝ -->');
    const wpane = adminHtml.slice(wpaneStart, wpaneEnd);
    const setWebStart = adminHtml.indexOf('<div id="settings-view-setweb"');
    const setWebEnd = adminHtml.indexOf('<!-- 3. VIEW NHẬT KÝ & THIẾT BỊ');
    const setWebPane = adminHtml.slice(setWebStart, setWebEnd);

    // Không còn ô text Link Sub, Làm mờ & công tắc Bảo trì ở Trang chủ
    expect(wpane).not.toContain('id="toggleShowSubLinkInput"');
    expect(wpane).not.toContain('id="blurHiddenInputHint"');
    expect(wpane).not.toContain('Cấu hình Làm mờ / Bảo trì');

    // Card Kiểm tra Email, Thời gian 1 nút lưu, Hiển thị Portal & Footer (+ ẩn theo slug) 1 nút lưu
    expect(wpane).toContain('Kiểm tra Email (3 ô Link Sub · Web này)');
    expect(wpane).toContain('id="slotGuardRows"');
    expect(wpane).toContain('onclick="saveSlotSecurityConfig()"');
    expect(wpane).toContain('onclick="savePortalTimingConfig()"');
    expect(wpane).toContain('onclick="savePortalDisplayConfig()"');
    expect(wpane).toContain('id="toggleShowFullFooter"');
    expect(wpane).toContain('id="hideFooterCustomSlugs"');
    expect(wpane).toContain('id="toggleOneClickImport"');
    expect(wpane).toContain('id="toggleCollapseSubSlots"');

    // Định tuyến Gốc & Múi giờ VN/TQ nằm trong Set Web (đã xóa Giờ web đang chạy & Bảo trì nâng cao)
    expect(wpane).not.toContain('id="routeRows"');
    expect(setWebPane).toContain('id="routeRows"');
    expect(setWebPane).toContain('Chỉ web này');
    expect(setWebPane).toContain('id="tzCardVN"');
    expect(setWebPane).toContain('id="tzCardCN"');
    expect(setWebPane).not.toContain('id="clkWeb"');
    expect(setWebPane).not.toContain('id="advancedMaintDetails"');
    expect(adminJs).toContain('function syncRouteRowsLock()');

    // Chỉ còn 1 grid lg:grid-cols-2 cân bằng 2 cột trong Trang chủ
    const twoColMatches = wpane.match(/grid grid-cols-1 lg:grid-cols-2 gap-4 items-start/g) || [];
    expect(twoColMatches.length).toBe(1);

    // Ưu tiên: Kiểm tra Email + Thời gian ở trên, Icon Dock & Thanh Thông Báo Đầu Trang ở cuối
    const idxGuard = wpane.indexOf('Kiểm tra Email (3 ô Link Sub · Web này)');
    const idxQr = wpane.indexOf('id="qrExpireSecondsInp"');
    const idxEmailTtl = wpane.indexOf('id="emailVerifyTtlSecondsInp"');
    const idxDock = wpane.indexOf('Icon Dock Trang chủ');
    const idxNotice = wpane.indexOf('Thanh Thông Báo Đầu Trang');
    expect(idxGuard).toBeGreaterThan(-1);
    expect(idxQr).toBeGreaterThan(idxGuard);
    expect(idxEmailTtl - idxQr).toBeLessThan(1800);
    expect(idxDock).toBeGreaterThan(idxEmailTtl);
    expect(idxNotice).toBeGreaterThan(idxDock);

    // saveSlotSecurityConfig chỉ giữ Kiểm tra Email và luôn tắt lockOn/blurOn/showSubLinkInput
    expect(adminJs).toContain('async function saveSlotSecurityConfig()');
    expect(adminJs).toContain('function renderSlotSecurityRows()');
    expect(adminJs).toContain('<span>Kiểm tra Email</span>');

    // Nhật ký: cột Mức không bị xuống dòng
    const renderLogsBlock = adminJs.slice(adminJs.indexOf('function renderLogs()'), adminJs.indexOf('function renderDev()'));
    expect(renderLogsBlock).toContain('data-label="Mức" class="whitespace-nowrap"');
    expect(renderLogsBlock).toContain('whitespace-nowrap inline-flex items-center');

    // Chống nháy HTML thô (FOUC): index.html & admin.html có CSS critical inline dùng :where() và vite.config.js đưa CSS lên trước modulepreload
    const indexHtml = readSrc('index.html');
    const viteCfg = readSrc('vite.config.js');
    expect(indexHtml).toContain(':where(.hidden)');
    expect(indexHtml).toContain(':where(.view-section:not(.active))');
    expect(adminHtml).toContain(':where(.hidden)');
    expect(adminHtml).toContain('html.has-tok #loginWrap');
    expect(viteCfg).toContain('prioritizeStylesheetsInHead');

    // Admin tab Vốn: bảng desktop thuần HTML (bỏ Tabulator) + card redesign riêng mobile, Cấp link phân màu, Soạn mail bỏ cuộn lồng, Gói cước có bộ sửa features
    const revenueJs = readSrc('src/admin/revenue.js');
    expect(revenueJs).toContain('id="mobileCostList"');
    expect(revenueJs).toContain('id="tabCostBox" class="hidden md:block w-full overflow-x-auto');
    expect(revenueJs).toContain('createCostDesktopTable');
    expect(revenueJs).toContain('Worker chưa cập nhật bản hỗ trợ Excel (.xlsx)');
    expect(revenueJs).toContain('renderMobileCostCards');
    expect(adminJs).toContain('addPkgFeature');
    expect(adminJs).toContain('pkg-feat-input');
    expect(adminJs).toContain('border-l-4');
    expect(adminHtml).toContain('id="mcList" class="p-2 space-y-2 lg:max-h-[58vh] lg:overflow-y-auto"');
  });
});
