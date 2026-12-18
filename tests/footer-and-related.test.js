import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function setupCustomerDom() {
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
  const html = readSrc('index.html');
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  document.body.innerHTML = (bodyMatch ? bodyMatch[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '');
  localStorage.clear();
  sessionStorage.clear();
}

describe('Phần 1.1: Admin & Index Footer Toggle', () => {
  beforeEach(() => {
    setupCustomerDom();
  });

  it('renderDynamicFooter ẩn khối 5 cột khi showFullFooter = false và giữ nguyên 4 nút hỗ trợ + dòng bản quyền', async () => {
    const mod = await import('../src/customer.js');
    expect(typeof mod.renderDynamicFooter).toBe('function');

    mod.renderDynamicFooter({
      showFullFooter: false,
      columns: [{ title: 'Dịch vụ', links: [{ title: 'Bảng giá', url: '/portal/packages' }] }]
    });

    const colsWrap = document.getElementById('footerFullColsWrap');
    const footerArea = document.getElementById('footerArea');
    expect(colsWrap).toBeTruthy();
    expect(colsWrap.classList.contains('hidden')).toBe(true);
    expect(footerArea.classList.contains('footer-compact')).toBe(true);

    const supportLinks = Array.from(footerArea.querySelectorAll('.footer-support-btns a, .footer-support-btns button'));
    expect(supportLinks.length).toBe(4);
    expect(footerArea.innerHTML).toContain('https://zalo.me/0917678211');
    expect(footerArea.innerHTML).toContain('https://www.facebook.com/trinh.hg.57');
    expect(footerArea.innerHTML).toContain('openWechatModal()');
    expect(footerArea.innerHTML).toContain('https://t.me/hoaian57');
    expect(footerArea.textContent).toContain('© 2026 VPN Trinh Hg. All rights reserved.');
  });

  it('renderDynamicFooter hiển thị đầy đủ khối cột khi showFullFooter = true hoặc mặc định chưa đặt', async () => {
    const mod = await import('../src/customer.js');
    mod.renderDynamicFooter({
      columns: [{ title: 'Hướng dẫn', links: [{ title: 'Android', url: '/portal/guide/android' }] }]
    });

    const colsWrap = document.getElementById('footerFullColsWrap');
    const footerArea = document.getElementById('footerArea');
    expect(colsWrap.classList.contains('hidden')).toBe(false);
    expect(footerArea.classList.contains('footer-compact')).toBe(false);
    expect(document.getElementById('footerDynCols').textContent).toContain('Hướng dẫn');
  });

  it('admin.html đặt block Bật/Tắt Footer trong lưới sau Cấu hình Làm mờ / Bảo trì và gắn saveFooterDisplayToggle', () => {
    const adminHtml = readSrc('admin.html');
    const blurIdx = adminHtml.indexOf('Cấu hình Làm mờ / Bảo trì (Web này)');
    const toggleIdx = adminHtml.indexOf('id="toggleShowFullFooter"');
    const saveIdx = adminHtml.indexOf('saveFooterDisplayToggle()');
    expect(blurIdx).toBeGreaterThan(-1);
    expect(toggleIdx).toBeGreaterThan(blurIdx);
    expect(saveIdx).toBeGreaterThan(toggleIdx);
  });

  it('src/admin/faq-footer.js bảo toàn showFullFooter khi lưu saveFooterConfig()', () => {
    const adminJs = readSrc('src/admin.js');
    const faqFooterJs = readSrc('src/admin/faq-footer.js');
    expect(adminJs).toContain('async function saveFooterDisplayToggle()');
    const saveFooterBlock = faqFooterJs.slice(faqFooterJs.indexOf('async function saveFooterConfig()'));
    expect(saveFooterBlock).toContain('showFullFooter');
    expect(saveFooterBlock).toContain('wpBuilder');
  });

  it('WordPress Footer Builder render lưới 12 cột (.wp-ft-span-*), đủ 7 loại Widget và lọc XSS qua DOMPurify', async () => {
    const mod = await import('../src/customer.js');
    mod.renderDynamicFooter({
      showFullFooter: true,
      supportButtons: { visible: true, items: [{ label: 'Zalo Test', url: 'https://zalo.me/0917678211', icon: 'fas fa-phone', style: 'zalo' }] },
      backupsSection: { visible: true, items: [{ name: 'Web Test 2', url: 'https://vpntrinhhg2.pages.dev' }] },
      wpBuilder: {
        enabled: true,
        theme: { style: 'tinted', paddingY: 'spacious', showTopBorder: true },
        bottomBar: { layout: 'centered', showSupportBtns: false, showCopyright: true },
        rows: [{
          id: 'r1',
          visible: true,
          columns: [
            { id: 'c1', span: 4, widgets: [{ id: 'w1', type: 'brand', data: { name: 'VPN WP Custom', desc: 'Tốc độ 10Gbps', statusText: 'Online', showStatusBadge: true } }] },
            { id: 'c2', span: 4, widgets: [{ id: 'w2', type: 'text_html', data: { title: 'Thông tin', html: '<p>An toàn <img src=x onerror="alert(1)"><script>window.__xss=1</script><b>24/7</b></p>' } }] },
            { id: 'c3', span: 4, widgets: [
              { id: 'w3', type: 'cta_box', data: { title: 'Hỗ trợ VIP', desc: 'Mở Portal ngay', btnText: 'Mở Portal', btnUrl: '/portal/order', theme: 'emerald' } },
              { id: 'w4', type: 'support_btns', data: { title: 'Liên hệ' } },
              { id: 'w5', type: 'backups', data: { title: 'Link dự phòng' } },
              { id: 'w6', type: 'image_qr', data: { title: 'QR Test', imageUrl: '/assets/qr/weixin.jpg', caption: 'Quét mã', size: 'sm' } }
            ] }
          ]
        }]
      }
    });

    const dyn = document.getElementById('footerDynCols');
    const footerArea = document.getElementById('footerArea');
    const supWrap = document.getElementById('footerSupportBtns');
    expect(dyn.querySelectorAll('.wp-ft-span-4').length).toBe(3);
    expect(dyn.textContent).toContain('VPN WP Custom');
    expect(dyn.textContent).toContain('Hỗ trợ VIP');
    expect(dyn.textContent).toContain('Zalo Test');
    expect(dyn.textContent).toContain('Web Test 2');
    expect(dyn.innerHTML).toContain('<b>24/7</b>');
    expect(dyn.innerHTML).not.toContain('<script');
    expect(dyn.innerHTML).not.toContain('onerror');
    expect(footerArea.classList.contains('pt-12')).toBe(true);
    expect(supWrap.classList.contains('hidden')).toBe(true);
  });

  it('Puck Footer Builder hỗ trợ màu nền/chữ hex, fontSize, row.divider, mobileSpan half/hideMobile, brand.logoUrl, menu đa cấp subLinks[] và w.hidden', async () => {
    const mod = await import('../src/customer.js');
    mod.renderDynamicFooter({
      showFullFooter: true,
      wpBuilder: {
        enabled: true,
        theme: { style: 'default', paddingY: 'normal', bgColor: '#111827', textColor: '#f8fafc', fontSize: 'md' },
        rows: [
          {
            id: 'r1',
            visible: true,
            divider: true,
            columns: [
              {
                id: 'c1',
                span: 4,
                mobileSpan: 'half',
                widgets: [{
                  id: 'w1',
                  type: 'brand',
                  data: { name: 'Brand Logo', logoUrl: '/assets/logo.png', desc: 'Mo ta' }
                }]
              },
              {
                id: 'c2',
                span: 4,
                mobileSpan: 'half',
                widgets: [{
                  id: 'w2',
                  type: 'menu',
                  data: {
                    title: 'Menu Cap 1',
                    links: [{
                      title: 'Cha A',
                      url: '/portal/guide',
                      subLinks: [{ title: 'Con A1', url: '/portal/guide/ios' }]
                    }]
                  }
                }, {
                  id: 'w_hid',
                  type: 'text_html',
                  hidden: true,
                  data: { title: 'HiddenBlock', html: '<p>ShouldNotAppear</p>' }
                }]
              },
              {
                id: 'c3',
                span: 4,
                hideMobile: true,
                widgets: [{ id: 'w3', type: 'text_html', data: { title: 'OnlyDesktop', html: '<script>evil()</script><span onclick="x()">SafeText</span>' } }]
              }
            ]
          }
        ]
      }
    });

    const footerArea = document.getElementById('footerArea');
    const dyn = document.getElementById('footerDynCols');
    expect(footerArea.style.backgroundColor).toBeTruthy();
    expect(footerArea.style.color).toBeTruthy();
    expect(dyn.querySelectorAll('.wp-ft-mob-half').length).toBe(2);
    expect(dyn.querySelectorAll('.hidden.lg\\:block').length).toBe(1);
    expect(dyn.innerHTML).toContain('/assets/logo.png');
    expect(dyn.textContent).toContain('Cha A');
    expect(dyn.textContent).toContain('Con A1');
    expect(dyn.textContent).not.toContain('ShouldNotAppear');
    expect(dyn.textContent).toContain('SafeText');
    expect(dyn.innerHTML).not.toContain('<script');
    expect(dyn.innerHTML).not.toContain('onclick="x()"');
  });
});

describe('Phần 1.2: Mục Bài viết liên quan kiểu danh sách 1 cột kèm mô tả ngắn', () => {
  beforeEach(() => {
    setupCustomerDom();
  });

  it('extractGuideExcerpt bỏ qua heading mở đầu, loại bỏ HTML và trích đoạn mô tả ngắn gọn từ nội dung bài viết', async () => {
    const mod = await import('../src/customer.js');
    expect(typeof mod.extractGuideExcerpt).toBe('function');

    const excerpt = mod.extractGuideExcerpt({
      html: '<h2>1. Giới thiệu chung</h2><p>Hướng dẫn cài đặt <strong>VPN Trinh Hg</strong> trên điện thoại Android bằng ứng dụng Hiddify, FlClash và Karing chỉ trong 2 phút.</p>'
    }, 95);

    expect(excerpt).not.toContain('<');
    expect(excerpt).not.toContain('Giới thiệu chung');
    expect(excerpt).toContain('Hướng dẫn cài đặt VPN Trinh Hg');
    expect(excerpt.length).toBeLessThanOrEqual(99);
  });

  it('extractGuideExcerpt xử lý an toàn khi nội dung rỗng hoặc chỉ có heading', async () => {
    const mod = await import('../src/customer.js');
    expect(mod.extractGuideExcerpt({ html: '' })).toBe('');
    expect(mod.extractGuideExcerpt({ html: '<h2>Chỉ có tiêu đề</h2>' })).toBe('Chỉ có tiêu đề');
  });

  it('buildRelatedArticlesHtml render danh sách 1 cột kiểu thẻ bài báo cho 4 bài liên quan, không chia grid 2:2', async () => {
    const mod = await import('../src/customer.js');
    expect(typeof mod.buildRelatedArticlesHtml).toBe('function');

    const entries = [1, 2, 3, 4].map(n => ({
      tabName: `Mục ${n}`,
      item: {
        slug: `bai-${n}`,
        name: `Tiêu đề bài viết hướng dẫn rất dài số ${n} để kiểm tra không bị cắt cụt`,
        html: `<h2>Bước 1</h2><p>Đoạn mô tả mở đầu chi tiết của bài viết số ${n} giúp người dùng nắm nhanh nội dung trước khi bấm xem.</p>`
      }
    }));

    const html = mod.buildRelatedArticlesHtml(entries);
    expect(html).not.toContain('sm:grid-cols-2');
    expect(html).toContain('flex flex-col gap-3');
    expect(html).not.toContain('truncate');
    expect(html).toContain('data-guide-action="openart"');
    expect(html).toContain('data-guide-slug="bai-4"');
    expect(html).toContain('Đoạn mô tả mở đầu chi tiết của bài viết số 4');
  });
});
