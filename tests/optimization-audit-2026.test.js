import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import workerDefault from '../worker.js';

const readText = (rel) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Optimization Audit 2026 — Regression & Lean Bundle Checks', () => {
  it('#1: Admin startApp/toLogin chặn bão 401 và toast hết phiên trùng lặp', () => {
    const adminJs = readText('src/admin.js');
    expect(adminJs).toContain('let unauthorizedHandled = false;');
    expect(adminJs).toContain('const alreadyAtLogin = unauthorizedHandled && !TOKEN');
    expect(adminJs).toContain('const sessionOk = await checkTestModeStatus();');
    expect(adminJs).toContain('if (!sessionOk || !TOKEN) return;');
    expect(adminJs).toContain('if (!TOKEN) return null;');
    const startBlock = adminJs.slice(adminJs.indexOf('async function startApp(fresh)'), adminJs.indexOf('let adminScrollTimer = null;'));
    expect(startBlock.indexOf('setOnUnauthorized(')).toBeLessThan(startBlock.indexOf('checkTestModeStatus()'));
  });

  it('#2 & #5: revenue.js bỏ tabulator-tables & currency.js, lazy-load chart.js và dùng oninput không leak listener', () => {
    const revenueJs = readText('src/admin/revenue.js');
    expect(revenueJs).not.toMatch(/from\s+['"]tabulator-tables['"]/);
    expect(revenueJs).not.toMatch(/tabulator_simple\.min\.css/);
    expect(revenueJs).not.toMatch(/from\s+['"]currency\.js['"]/);
    expect(revenueJs).not.toMatch(/^import\s+Chart\s+from\s+['"]chart\.js\/auto['"]/m);
    expect(revenueJs).toContain("import('chart.js/auto')");
    expect(revenueJs).toContain('createCostDesktopTable');
    expect(revenueJs).toContain('searchEl.oninput =');
    expect(revenueJs).toContain('commSearchEl.oninput =');
    expect(revenueJs).not.toContain("searchEl.addEventListener('input'");
    expect(revenueJs).not.toContain("commSearchEl.addEventListener('input'");
  });

  it('#5: cms-guides.js lazy-load quill và sweetalert2 thay vì import tĩnh', () => {
    const cmsJs = readText('src/admin/cms-guides.js');
    expect(cmsJs).not.toMatch(/^import\s+Quill\s+from\s+['"]quill['"]/m);
    expect(cmsJs).not.toMatch(/^import\s+['"]quill\/dist\/quill\.snow\.css['"]/m);
    expect(cmsJs).not.toMatch(/^import\s+Swal\s+from\s+['"]sweetalert2['"]/m);
    expect(cmsJs).toContain("import('quill')");
    expect(cmsJs).toContain("import('quill/dist/quill.snow.css')");
    expect(cmsJs).toContain("import('sweetalert2')");
  });

  it('#3, #4, #7, #14: customer.js & customer.css bỏ sweetalert2, lazy-load qrcode/modern-screenshot, giữ ?test=1 và thêm pill mã đơn chờ', () => {
    const customerJs = readText('src/customer.js');
    const customerCss = readText('src/customer.css');
    expect(customerJs).not.toMatch(/sweetalert2|window\.Swal/);
    expect(customerCss).not.toMatch(/\.swal2-/);
    expect(customerJs).not.toMatch(/^import\s+QRCodeLib\s+from\s+['"]qrcode['"]/m);
    expect(customerJs).not.toMatch(/^import\s+\{\s*domToPng\s*\}\s+from\s+['"]modern-screenshot['"]/m);
    expect(customerJs).toContain("import('qrcode')");
    expect(customerJs).toContain("import('modern-screenshot')");
    expect(customerJs).toContain('id="pendingActiveOrderWrap"');
    expect(customerJs).toContain('id="manualPendingOrderWrap"');
    expect(customerJs).toContain("const testQuery = (o.isTest || isTestMode()) ? '?test=1' : '';");
    expect(customerJs).toContain("const testQuery = (co.isTest || isTestMode()) ? '?test=1' : '';");
  });

  it('#6 & #9: worker.js gộp trùng lặp DJJC_RULES_RAW và gỡ bỏ xuất paymentNote cũ', () => {
    const workerSrc = readText('worker.js');
    expect(workerSrc).toContain('${LIANGXIN_RULES_RAW}');
    expect(workerSrc).toContain('DOMAIN,dns.google,VPN Trinh Hg');
    expect(workerSrc).toContain('DOMAIN,dns.cloudflare.com,VPN Trinh Hg');
    expect(workerSrc).toContain('IP-CIDR,17.0.0.0/8,DIRECT,no-resolve');
    expect(workerSrc).not.toMatch(/ord\.paymentNote\s*=|ord\.paymentExpiresAt\s*=|paymentNote:\s*o\.paymentNote|paymentNote:\s*o\.pendingUpgrade/);
  });

  it('#11: worker.js hỗ trợ ADMIN_ALLOWED_ORIGINS cho /api/admin/* và tương thích ngược wildcard khi chưa đặt', async () => {
    const reqAllow = new Request('https://worker.example/api/admin/status', {
      method: 'OPTIONS',
      headers: { Origin: 'https://vpntrinhhg3.pages.dev' }
    });
    const resDefault = await workerDefault.fetch(reqAllow, { VPN_KV: {} }, { waitUntil() {} });
    expect(resDefault.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const envStrict = { VPN_KV: {}, ADMIN_ALLOWED_ORIGINS: 'https://vpntrinhhg3.pages.dev,http://localhost:4173' };
    const resAllowed = await workerDefault.fetch(reqAllow, envStrict, { waitUntil() {} });
    expect(resAllowed.headers.get('Access-Control-Allow-Origin')).toBe('https://vpntrinhhg3.pages.dev');
    expect(resAllowed.headers.get('Vary')).toBe('Origin');

    const reqEvil = new Request('https://worker.example/api/admin/status', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' }
    });
    const resDenied = await workerDefault.fetch(reqEvil, envStrict, { waitUntil() {} });
    expect(resDenied.headers.get('Access-Control-Allow-Origin')).toBe('null');
  });

  it('#8 & #10: package.json gọn dependency và vite.config.js có plugin bỏ .ttf FontAwesome', () => {
    const pkg = JSON.parse(readText('package.json'));
    expect(pkg.dependencies['currency.js']).toBeUndefined();
    expect(pkg.dependencies['tabulator-tables']).toBeUndefined();
    expect(pkg.dependencies['zod']).toBeUndefined();
    expect(pkg.devDependencies['zod']).toBeDefined();
    expect(pkg.devDependencies['@playwright/test']).toBeUndefined();
    expect(pkg.scripts['test:e2e']).toBeUndefined();
    const viteCfg = readText('vite.config.js');
    expect(viteCfg).toContain('stripFontAwesomeTtf');
    expect(viteCfg).not.toContain('vendor-tabulator');
  });
});
