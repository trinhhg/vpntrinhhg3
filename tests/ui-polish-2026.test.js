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
});
