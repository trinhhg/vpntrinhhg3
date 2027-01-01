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

  it('#12: Single Source of Truth — update_sub.py bỏ DNS/Rules/builders trùng lặp, worker.js render độc lập 3 nguồn từ body_b64', async () => {
    const pySrc = readText('update_sub.py');
    for (const sym of ['KITTY_RULES =', 'LIANGXIN_RULES =', 'DJJC_RULES =', 'def build_yaml(', 'def build_singbox_full(']) {
      expect(pySrc).not.toContain(sym);
    }

    const pinHex = '2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45';
    const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
    const lxB64 = b64(`hysteria2://pw@lx.example.com:60000?sni=apple.com&insecure=0&pinSHA256=${pinHex}#SG01`);
    const djB64 = b64(`hysteria2://pw@dj.example.com:60000?sni=bing.com&insecure=0&pinSHA256=${pinHex}#HK01`);
    const ktB64 = b64('vless://22222222-2222-2222-2222-222222222222@us1.example.com:443?type=tcp&security=reality&pbk=TESTPK&sid=abcd1234&sni=www.apple.com&fp=chrome&pq=1#US01');

    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        tokLx: { origTok: 'origLx', origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=origLx', provider: 'lx', protocol: 'v1', expDate: '31/12/2030' },
        tokDj: { origTok: 'origDj', origUrl: 'https://sub.djjc.top/api/v1/client/subscribe?token=origDj', provider: 'dj', protocol: 'v2', expDate: '31/12/2030' },
        tokKt: { origTok: 'origKt', origUrl: 'https://m1.tohno-2.top/oosaka/origKt', provider: 'kt', protocol: 'v3', expDate: '31/12/2030' },
      })],
      // GLOBAL_SUBS chỉ chứa body_b64 (không còn body_yaml / body_singbox dư thừa)
      ['GLOBAL_SUBS', JSON.stringify({
        origLx: { body_b64: lxB64, info: '', traffic: {} },
        origDj: { body_b64: djB64, info: '', traffic: {} },
        origKt: { body_b64: ktB64, info: '', traffic: {} },
      })],
    ]);
    const mockKV = {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => { kvStore.set(k, v); },
      delete: async (k) => { kvStore.delete(k); },
    };
    const env = { VPN_KV3: mockKV, ADMIN_PASSWORD: 'adm', WEB_API_SECRET2: 'sec2' };
    const ctx = { waitUntil: () => {} };

    // Liangxin Clash YAML
    const resLx = await workerDefault.fetch(new Request('https://worker.example/v1/VPNTrinhHg?OwO=tokLx', {
      headers: { 'User-Agent': 'FlClash/v0.9.3 clash-verge' },
    }), env, ctx);
    const yamlLx = await resLx.text();
    expect(yamlLx).toContain('lx.example.com');
    expect(yamlLx).not.toContain('IP-CIDR,17.0.0.0/8,DIRECT,no-resolve');
    expect(yamlLx).not.toContain('m1.tohno-2.top');

    // DJJC Clash YAML (giữ 3 dòng riêng + rules chung từ Liangxin)
    const resDj = await workerDefault.fetch(new Request('https://worker.example/v2/VPNTrinhHg?token=tokDj', {
      headers: { 'User-Agent': 'FlClash/v0.9.3 clash-verge' },
    }), env, ctx);
    const yamlDj = await resDj.text();
    expect(yamlDj).toContain('dj.example.com');
    expect(yamlDj).toContain('IP-CIDR,17.0.0.0/8,DIRECT,no-resolve');
    expect(yamlDj).toContain('DOMAIN,dns.google,VPN Trinh Hg');

    // Kitty Clash YAML (bộ DNS & Rules riêng hoàn toàn + pq=1)
    const resKt = await workerDefault.fetch(new Request('https://worker.example/v3/VPNTrinhHg?oos=tokKt', {
      headers: { 'User-Agent': 'FlClash/v0.9.3 clash-verge' },
    }), env, ctx);
    const yamlKt = await resKt.text();
    expect(yamlKt).toContain('us1.example.com');
    expect(yamlKt).toContain('sniffer:');
    expect(yamlKt).toContain('lazy: true');
    expect(yamlKt).toContain('DOMAIN,m1.tohno-2.top,DIRECT');
    expect(yamlKt).toContain('PROCESS-NAME,qbittorrent.exe,DIRECT');
    expect(yamlKt).toContain('"support-x25519mlkem768":true');

    // Sing-box Hiddify v5+ vs Karing (certificate_sha256 + P2P process_name)
    const resHid = await workerDefault.fetch(new Request('https://worker.example/v1/VPNTrinhHg?OwO=tokLx', {
      headers: { 'User-Agent': 'HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box' },
    }), env, ctx);
    const sbHid = JSON.parse(await resHid.text());
    const hyHid = sbHid.outbounds.find(o => o.server === 'lx.example.com');
    expect(hyHid.tls.insecure).toBe(false);
    expect(hyHid.tls.certificate_sha256).toHaveLength(1);
    expect(sbHid.route.rules.some(r => Array.isArray(r.process_name) && r.process_name.includes('qbittorrent.exe'))).toBe(true);

    const resKar = await workerDefault.fetch(new Request('https://worker.example/v1/VPNTrinhHg?OwO=tokLx', {
      headers: { 'User-Agent': 'Karing/1.2.1 sing-box' },
    }), env, ctx);
    const sbKar = JSON.parse(await resKar.text());
    const hyKar = sbKar.outbounds.find(o => o.server === 'lx.example.com');
    expect(hyKar.tls.certificate_sha256).toBeUndefined();
  });
});
