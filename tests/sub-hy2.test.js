import { describe, it, expect } from 'vitest';
import * as workerMod from '../worker.js';

const {
  parseURI,
  normalizeHexFingerprint,
  hexToBase64,
  detectSingboxPinMode,
  processB64,
  buildYaml,
  buildSingboxFull,
  proxyToInline,
  proxyToSingbox,
  proxyToUri,
  mergeSubscriptionRules,
  buildGlobalRouter,
  normalizeRegionFlags,
  cleanLiangxinNode,
  cleanDjjcNode,
  cleanKittyNode,
  cleanUniversalNode,
} = workerMod;

describe('Hidden Subscription & Hysteria2 (hy2) Technical Audit (TDD)', () => {
  const infoNames = [
    '⏰ HSD: 25/12/2026',
    '🌐 Website: vpntrinhhg.pages.dev',
    '📞 Zalo hỗ trợ: 0917678211',
  ];
  const VP = 'vless://00000000-0000-0000-0000-000000000000@127.0.0.1:1?type=tcp#';

  it('TC-S01: Exports subscription helpers and parses/round-trips hy2 TLS & port-hopping faithfully', () => {
    expect(typeof parseURI).toBe('function');
    expect(typeof proxyToUri).toBe('function');
    expect(typeof proxyToInline).toBe('function');
    expect(typeof proxyToSingbox).toBe('function');

    const hy2Secure = parseURI(
      'hysteria2://p%40ss%3Aw%23rd@edge.example.com:60000?sni=www.bing.com&alpn=h3&insecure=0&pinSHA256=abcdef123456&obfs=salamander&obfs-password=obf%211&mport=60000-65530#HY2_Secure'
    );
    expect(hy2Secure).toBeTruthy();
    expect(hy2Secure.password).toBe('p@ss:w#rd');
    expect(hy2Secure['skip-cert-verify']).toBe(false);
    expect(hy2Secure.sni).toBe('www.bing.com');
    expect(hy2Secure.fingerprint).toBe('abcdef123456');
    expect(hy2Secure.alpn).toEqual(['h3']);
    expect(hy2Secure.obfs).toBe('salamander');
    expect(hy2Secure['obfs-password']).toBe('obf!1');
    expect(hy2Secure.mport).toBe('60000-65530');
    expect(hy2Secure.ports).toBe('60000-65530');

    const roundUri = proxyToUri(hy2Secure);
    expect(roundUri).toContain('p%40ss%3Aw%23rd@');
    expect(roundUri).toContain('insecure=0');
    expect(roundUri).toContain('pinSHA256=abcdef123456');
    expect(roundUri).toContain('alpn=h3');
    expect(roundUri).toContain('obfs=salamander');
    expect(roundUri).toContain('mport=60000-65530');

    const inlineLine = proxyToInline(hy2Secure);
    const inlineObj = JSON.parse(inlineLine.replace(/^\s*-\s*/, ''));
    expect(inlineObj.fingerprint).toBe('abcdef123456');
    expect(inlineObj.alpn).toEqual(['h3']);
    expect(inlineObj['skip-cert-verify']).toBe(false);

    const sbObj = proxyToSingbox(hy2Secure);
    expect(sbObj.tls.enabled).toBe(true);
    expect(sbObj.tls.server_name).toBe('www.bing.com');
    expect(sbObj.tls.insecure).toBe(false);
    expect(sbObj.tls.alpn).toEqual(['h3']);
    expect(sbObj.server_ports).toEqual(['60000:65530']);
  });

  it('TC-S02: Unquoted inline YAML (Liangxin/DJJC hy2 + VLESS) preserves fingerprint, TLS & params in Base64, YAML, and Sing-box', () => {
    const sampleYaml = [
      'mixed-port: 7890',
      'proxies:',
      '  - {name: "\\U0001F1F8\\U0001F1EC新加坡专线01|BGP|流媒体", server: aws-linkhy9.lxyun.xyz, port: 60000, ports: 60000-65530, mport: 60000-65530, udp: true, skip-cert-verify: true, sni: iosapps.itunes.apple.com, type: hysteria2, password: 85dc1ebd-f9d5-4096-a687-0d9913a074a6, fingerprint: 2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45}',
      '  - {name: "\\U0001F1ED\\U0001F1F0香港高速01|BGP|CMCU", type: vless, server: aws-link1.lxyun.xyz, port: 443, uuid: 85dc1ebd-f9d5-4096-a687-0d9913a074a6, udp: true, tls: true, skip-cert-verify: false, flow: xtls-rprx-vision, client-fingerprint: safari, servername: fastcdn.hoyoverse.com, reality-opts: {public-key: TF960L2RQcljFhnd6GKHRO82TGpefFLT25BY-KSuwxA, short-id: c8660f6e}}',
    ].join('\n');

    const { newB64, yamlStr, singboxStr, error } = processB64(sampleYaml, infoNames, VP, 'liangxin');
    expect(error).toBeUndefined();
    expect(yamlStr).toContain('🇸🇬');
    expect(yamlStr).toContain('2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45');
    expect(yamlStr).toContain('"ports":"60000-65530"');
    expect(yamlStr).toContain('"skip-cert-verify":false');

    const decoded = Buffer.from(newB64, 'base64').toString('utf8');
    expect(decoded).not.toContain('%5CU0001F1F8');
    expect(decoded).toContain('insecure=0');
    expect(decoded).toContain('pinSHA256=2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45');
    expect(decoded).toContain('sni=iosapps.itunes.apple.com');
    expect(decoded).toContain('mport=60000-65530');
    expect(decoded).toContain('pbk=TF960L2RQcljFhnd6GKHRO82TGpefFLT25BY-KSuwxA');
    expect(decoded).toContain('sid=c8660f6e');
    expect(decoded).toContain('fp=safari');
    expect(decoded).toContain('flow=xtls-rprx-vision');

    const sb = JSON.parse(singboxStr);
    const hy2Out = sb.outbounds.find(o => o.type === 'hysteria2');
    expect(hy2Out.tls.insecure).toBe(true);
    expect(hy2Out.tls.certificate_sha256).toBeUndefined();
    expect(hy2Out.tls.server_name).toBe('iosapps.itunes.apple.com');
    expect(hy2Out.server_ports).toEqual(['60000:65530']);

    const resV15 = processB64(sampleYaml, infoNames, VP, 'liangxin', 'v15');
    const sbV15 = JSON.parse(resV15.singboxStr);
    const hy2OutV15 = sbV15.outbounds.find(o => o.type === 'hysteria2');
    expect(hy2OutV15.tls.insecure).toBe(false);
    expect(hy2OutV15.tls.certificate_sha256).toEqual([
      Buffer.from('2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45', 'hex').toString('base64'),
    ]);
  });

  it('TC-S03: Multi-line block Clash YAML (Kitty) parses completely without returning error', () => {
    const kittyYaml = [
      'proxies:',
      '  - client-fingerprint: chrome',
      '    encryption: none',
      '    flow: xtls-rprx-vision',
      '    name: "🇺🇸United States 01"',
      '    network: tcp',
      '    port: 443',
      '    reality-opts:',
      '      public-key: 0_UOGGSOr0NZqCA-nQo-Ct0MjQPfghmBL_sh6XU5pW8',
      '      short-id: 68306404e9ece429',
      '    server: us1.oh-node.com',
      '    servername: download-porter.hoyoverse.com',
      '    skip-cert-verify: false',
      '    tls: true',
      '    type: vless',
      '    udp: true',
      '    uuid: e2af293f-c5b0-47f2-9c4d-b41ff9346d61',
      'proxy-groups:',
      '  - name: select',
    ].join('\n');

    const res = processB64(kittyYaml, infoNames, VP, 'kitty');
    expect(res.error).toBeUndefined();
    expect(res.yamlStr).toContain('🇺🇸 VIP 美国 01 - VPNTrinhHg');
    expect(res.yamlStr).toContain('0_UOGGSOr0NZqCA-nQo-Ct0MjQPfghmBL_sh6XU5pW8');
    const sb = JSON.parse(res.singboxStr);
    expect(sb.outbounds.some(o => o.tag === '🇺🇸 VIP 美国 01 - VPNTrinhHg')).toBe(true);
  });

  it('TC-S04 & S05 & S06: Rule hygiene, zero mid-MATCH, no conflict, Kitty DNS & decoy SNI cleanup, 2- & 3-source combos', () => {
    const proxies = [{
      name: 'Node 1 - VPNTrinhHg',
      type: 'vless',
      server: 'example.com',
      port: 443,
      uuid: '11111111-1111-1111-1111-111111111111',
      tls: true,
    }];

    for (const mode of ['kitty', 'liangxin', 'djjc', 'combo_liki', 'combo_kidj', 'combo_lidj', 'combo_all']) {
      const y = buildYaml(proxies, infoNames, mode);
      const rulesIdx = y.indexOf('\nrules:');
      expect(rulesIdx).toBeGreaterThan(-1);
      const rulesBlock = y.slice(rulesIdx).split('\n').slice(1).map(l => l.trim().replace(/^- "/, '').replace(/"$/, ''));

      // Single final MATCH at exact bottom
      const matchIndices = rulesBlock.map((r, i) => (r.startsWith('MATCH,') ? i : -1)).filter(i => i >= 0);
      expect(matchIndices).toEqual([rulesBlock.length - 1]);
      expect(rulesBlock[rulesBlock.length - 1]).toBe('MATCH,VPN Trinh Hg');

      // No duplicate (type, value) keys and no conflicting actions
      const seen = new Map();
      for (const r of rulesBlock) {
        const parts = r.split(',');
        const key = parts[0] === 'MATCH' ? 'MATCH' : `${parts[0]},${parts[1]}`;
        expect(seen.has(key)).toBe(false);
        seen.set(key, parts[2] || parts[1]);
      }

      // Specific Apple proxy rules must appear BEFORE apple.com,DIRECT and GEOIP,CN
      if (rulesBlock.some(r => r.startsWith('DOMAIN,developer.apple.com,'))) {
        const idxDevApple = rulesBlock.findIndex(r => r.startsWith('DOMAIN,developer.apple.com,'));
        const idxAppleDir = rulesBlock.findIndex(r => r.startsWith('DOMAIN-SUFFIX,apple.com,'));
        if (idxAppleDir >= 0) expect(idxDevApple).toBeLessThan(idxAppleDir);
      }

      // Decoy SNI consumer domains must not be forced DIRECT
      expect(y).not.toContain('DOMAIN-SUFFIX,hoyoverse.com,DIRECT');
      expect(y).not.toContain('DOMAIN-SUFFIX,susercontent.com,DIRECT');
      expect(y).not.toContain('DOMAIN-SUFFIX,hsbc.com.hk,DIRECT');
    }

    // Kitty DNS sanity: domestic nameservers + fallback without invalid space fragments
    const ktYaml = buildYaml(proxies, infoNames, 'kitty');
    expect(ktYaml).toContain('223.5.5.5');
    expect(ktYaml).toContain('fallback:');
    expect(ktYaml).not.toContain('#VPN Trinh Hg');
    expect(ktYaml).toContain('DOMAIN,dns.cloudflare.com,VPN Trinh Hg');

    // DJJC essential rules restored
    const djYaml = buildYaml(proxies, infoNames, 'djjc');
    expect(djYaml).toContain('IP-CIDR,1.1.1.1/32,VPN Trinh Hg,no-resolve');
    expect(djYaml).toContain('DOMAIN,cn.bing.com,DIRECT');
    expect(djYaml).toContain('IP-CIDR,17.0.0.0/8,DIRECT');

    // Sing-box route order: proxy domain rules precede geoip cn
    const sb = JSON.parse(buildSingboxFull(proxies, infoNames, 'combo_all'));
    const cnGeoIdx = sb.route.rules.findIndex(r => Array.isArray(r.geoip) && r.geoip.includes('cn'));
    const proxyRuleIdx = sb.route.rules.findIndex(r => r.outbound === '节点选择');
    expect(proxyRuleIdx).toBeGreaterThan(-1);
    expect(proxyRuleIdx).toBeLessThan(cnGeoIdx);
  });

  it('TC-S07 & S08: buildGlobalRouter supports 3-source combos, /v1 cache-miss returns config, /api/push_data_batch guards empty', async () => {
    const router = buildGlobalRouter([
      {
        masked: 'https://vpntrinhhg3.pages.dev/v4/VPNTrinhHg?liki=tok123',
        isCombo: true,
        orig: 'https://sub1.7777699.xyz/api/v1/owo?OwO=aaa111222333',
        orig2: 'https://m1.tohno-1.top/oosaka/bbb111222333',
        orig3: 'https://sub.djjc.top/api/v1/client/subscribe?token=ccc111222333',
        provider: 'lx',
        provider2: 'kt',
        provider3: 'dj',
        expDate: '30/12/2026',
      },
    ]);
    expect(router.tok123).toBeTruthy();
    expect(router.tok123.tokens).toEqual(['aaa111222333', 'bbb111222333', 'ccc111222333']);
    expect(router.tok123.providers).toEqual(['lx', 'kt', 'dj']);

    // Mock KV & fetch for /api/push_data_batch & /v1 cache miss
    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        miss123456: {
          origTok: 'origMiss123',
          origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=origMiss123',
          provider: 'lx',
          protocol: 'v1',
          expDate: '30/12/2026',
        },
      })],
      ['GLOBAL_SUBS', '{}'],
    ]);
    const mockKV = {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => { kvStore.set(k, v); },
      delete: async (k) => { kvStore.delete(k); },
    };
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (u) => {
      if (String(u).includes('origMiss123')) {
        return new Response(
          'hysteria2://pw@s1.example.com:60000?sni=apple.com&insecure=1&pinSHA256=deadbeef#HK01',
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    };
    try {
      const req = new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=miss123456', {
        headers: { 'User-Agent': 'FlClash/v0.9.3' },
      });
      const res = await workerMod.default.fetch(
        req,
        { VPN_KV3: mockKV, ADMIN_PASSWORD: 'adm', WEB_API_SECRET2: 'sec2' },
        { waitUntil: () => {} }
      );
      const bodyText = await res.text();
      expect(bodyText).not.toContain('Gói cước không tồn tại');
      expect(bodyText).toContain('s1.example.com');
      expect(bodyText).toContain('deadbeef');

      const badPush = await workerMod.default.fetch(
        new Request('https://worker.example.com/api/push_data_batch', {
          method: 'POST',
          headers: { Authorization: 'Bearer sec2' },
          body: '{}',
        }),
        { VPN_KV3: mockKV, WEB_API_SECRET2: 'sec2' },
        { waitUntil: () => {} }
      );
      expect(badPush.status).toBe(400);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('TC-S09: Subscription response drops X-Profile-Update-Interval, detects Karing as Sing-box, and prepends #profile-update-interval to YAML & Base64', async () => {
    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        subtok123: {
          origTok: 'origSub123',
          origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=origSub123',
          provider: 'lx',
          protocol: 'v1',
          expDate: '30/12/2026',
        },
        locktok123: {
          origTok: 'origSub123',
          origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=origSub123',
          provider: 'lx',
          protocol: 'v1',
          expDate: '30/12/2026',
          isLocked: true,
        },
      })],
      ['GLOBAL_SUBS', '{}'],
    ]);
    const mockKV = {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => { kvStore.set(k, v); },
      delete: async (k) => { kvStore.delete(k); },
    };
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (u) => {
      if (String(u).includes('origSub123')) {
        return new Response(
          'hysteria2://pw@s1.example.com:60000?sni=apple.com&insecure=1&pinSHA256=deadbeef#HK01',
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    };
    try {
      const env = { VPN_KV3: mockKV, ADMIN_PASSWORD: 'adm', WEB_API_SECRET2: 'sec2' };
      const ctx = { waitUntil: () => {} };

      // 1. Clash YAML (FlClash)
      const resClash = await workerMod.default.fetch(
        new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=subtok123', {
          headers: { 'User-Agent': 'FlClash/v0.9.5' },
        }),
        env,
        ctx
      );
      expect(resClash.headers.get('profile-update-interval')).toBe('1');
      expect(resClash.headers.get('x-profile-update-interval')).toBeNull();
      const yamlBody = await resClash.text();
      expect(yamlBody.startsWith('#profile-update-interval: 1\n')).toBe(true);
      expect(yamlBody).toContain('s1.example.com');

      // 2. Base64 (Shadowrocket)
      const resB64 = await workerMod.default.fetch(
        new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=subtok123', {
          headers: { 'User-Agent': 'Shadowrocket/2100' },
        }),
        env,
        ctx
      );
      expect(resB64.headers.get('profile-update-interval')).toBe('1');
      expect(resB64.headers.get('x-profile-update-interval')).toBeNull();
      const b64Decoded = Buffer.from(await resB64.text(), 'base64').toString('utf8');
      expect(b64Decoded.startsWith('#profile-update-interval: 1\n')).toBe(true);
      expect(b64Decoded).toContain('s1.example.com');

      // 3. Karing -> Sing-box JSON (not base64, not inline browser)
      const resKaring = await workerMod.default.fetch(
        new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=subtok123', {
          headers: { 'User-Agent': 'Mozilla/5.0 Karing/1.1.0' },
        }),
        env,
        ctx
      );
      expect(resKaring.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(resKaring.headers.get('content-disposition')).toBe('attachment; filename="VPNTrinhHg"');
      expect(resKaring.headers.get('profile-update-interval')).toBe('1');
      expect(resKaring.headers.get('x-profile-update-interval')).toBeNull();
      const karingJson = JSON.parse(await resKaring.text());
      expect(Array.isArray(karingJson.outbounds)).toBe(true);
      expect(karingJson.outbounds.some(o => o.server === 's1.example.com')).toBe(true);

      // 4. Locked response keeps #profile-update-interval directive in YAML & Base64
      const resLockedB64 = await workerMod.default.fetch(
        new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=locktok123', {
          headers: { 'User-Agent': 'v2rayN/6.23' },
        }),
        env,
        ctx
      );
      const lockedDecoded = Buffer.from(await resLockedB64.text(), 'base64').toString('utf8');
      expect(lockedDecoded.startsWith('#profile-update-interval: 1\n')).toBe(true);
      expect(decodeURIComponent(lockedDecoded)).toContain('Gói cước đã hết hạn');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('TC-S10: normalizeHexFingerprint, hexToBase64, and detectSingboxPinMode gate pinning safely by client capability', () => {
    const sampleHex = '2B:6C:9B:75:B2:EF:90:3F:BE:66:EE:91:D1:80:19:41:DE:A0:DD:B5:42:95:05:AE:3B:CE:65:E2:FB:17:AD:45';
    const expectedNorm = '2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45';
    expect(normalizeHexFingerprint(sampleHex)).toBe(expectedNorm);
    expect(normalizeHexFingerprint('abcdef123456')).toBe('');
    expect(normalizeHexFingerprint('zzzz')).toBe('');
    expect(hexToBase64(sampleHex)).toBe(Buffer.from(expectedNorm, 'hex').toString('base64'));
    expect(hexToBase64('abcdef123456')).toBe('');

    expect(detectSingboxPinMode('HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box')).toBe('v15');
    expect(detectSingboxPinMode('Hiddify/5.0.0')).toBe('v15');
    expect(detectSingboxPinMode('sing-box/1.15.0')).toBe('v15');
    expect(detectSingboxPinMode('Karing/1.1.0', new URL('https://worker.example.com/v1?sb_pin=1'))).toBe('v15');

    expect(detectSingboxPinMode('Karing/1.1.0')).toBe('none');
    expect(detectSingboxPinMode('NekoBox/1.0.0')).toBe('none');
    expect(detectSingboxPinMode('sing-box/1.12.0')).toBe('none');
    expect(detectSingboxPinMode('HiddifyNext/2.5.7 (windows)')).toBe('none');
  });

  it('TC-S11: Worker /v1 single and /v4 combo emit certificate_sha256 for Hiddify v5+ while protecting Karing/old clients and keeping YAML/URI pins', async () => {
    const pinnedHex = '2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45';
    const expectedB64 = Buffer.from(pinnedHex, 'hex').toString('base64');

    const b64Leg1 = Buffer.from([
      `hysteria2://pw1@hy-pinned.example.com:60000?sni=apple.com&insecure=1&pinSHA256=${pinnedHex}#SG01_Pinned`,
      'vless://11111111-1111-1111-1111-111111111111@vless.example.com:443?type=tcp&security=reality&pbk=pubk123&sid=01ab&sni=hoyoverse.com&fp=chrome#HK01_Reality',
    ].join('\n'), 'utf8').toString('base64');
    const b64Leg2 = Buffer.from([
      'hysteria2://pw2@hy-unpinned.example.com:443?sni=bing.com&insecure=1#JP02_Unpinned',
    ].join('\n'), 'utf8').toString('base64');

    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        singleTok1: {
          origTok: 'origLeg1',
          origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=origLeg1',
          provider: 'lx',
          protocol: 'v1',
          expDate: '30/12/2026',
        },
        comboTok1: {
          isCombo: true,
          tokens: ['origLeg1', 'origLeg2'],
          origUrls: [
            'https://sub1.7777699.xyz/api/v1/owo?OwO=origLeg1',
            'https://sub.djjc.top/api/v1/client/subscribe?token=origLeg2',
          ],
          providers: ['lx', 'dj'],
          expDate: '30/12/2026',
        },
      })],
      ['GLOBAL_SUBS', JSON.stringify({
        origLeg1: { body_b64: b64Leg1 },
        origLeg2: { body_b64: b64Leg2 },
      })],
    ]);
    const mockKV = {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => { kvStore.set(k, v); },
      delete: async (k) => { kvStore.delete(k); },
    };
    const env = { VPN_KV3: mockKV, ADMIN_PASSWORD: 'adm', WEB_API_SECRET2: 'sec2' };
    const ctx = { waitUntil: () => {} };

    // 1. Hiddify v5+ on /v4 combo
    const resHiddify = await workerMod.default.fetch(
      new Request('https://worker.example.com/v4/VPNTrinhHg?lidj=comboTok1', {
        headers: { 'User-Agent': 'HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box' },
      }),
      env,
      ctx
    );
    expect(resHiddify.headers.get('subscription-userinfo')).toMatch(/^expire=\d+$/);
    const sbHiddify = JSON.parse(await resHiddify.text());
    const pinnedOut = sbHiddify.outbounds.find(o => o.server === 'hy-pinned.example.com');
    const unpinnedOut = sbHiddify.outbounds.find(o => o.server === 'hy-unpinned.example.com');
    const realityOut = sbHiddify.outbounds.find(o => o.server === 'vless.example.com');
    expect(pinnedOut.tls.insecure).toBe(false);
    expect(pinnedOut.tls.certificate_sha256).toEqual([expectedB64]);
    expect(unpinnedOut.tls.insecure).toBe(true);
    expect(unpinnedOut.tls.certificate_sha256).toBeUndefined();
    expect(realityOut.tls.reality.public_key).toBe('pubk123');

    // 2. Karing & legacy HiddifyNext/2.x must NOT receive certificate_sha256
    for (const legacyUa of ['Mozilla/5.0 Karing/1.1.0', 'HiddifyNext/2.5.7 (windows) like ClashMeta v2ray sing-box']) {
      const resLegacy = await workerMod.default.fetch(
        new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=singleTok1', {
          headers: { 'User-Agent': legacyUa },
        }),
        env,
        ctx
      );
      const sbLegacy = JSON.parse(await resLegacy.text());
      const hyLegacy = sbLegacy.outbounds.find(o => o.type === 'hysteria2');
      expect(hyLegacy.tls.insecure).toBe(true);
      expect(hyLegacy.tls.certificate_sha256).toBeUndefined();
    }

    // 3. FlClash YAML
    const resClash = await workerMod.default.fetch(
      new Request('https://worker.example.com/v4/VPNTrinhHg?lidj=comboTok1', {
        headers: { 'User-Agent': 'FlClash/v0.9.5' },
      }),
      env,
      ctx
    );
    const clashYaml = await resClash.text();
    expect(clashYaml).toContain(`"skip-cert-verify":false,"fingerprint":"${pinnedHex}"`);
    expect(clashYaml).toContain('"server":"hy-unpinned.example.com","port":443,"password":"pw2","udp":true,"sni":"bing.com","skip-cert-verify":true');

    // 4. Shadowrocket Base64 URI
    const resUri = await workerMod.default.fetch(
      new Request('https://worker.example.com/v4/VPNTrinhHg?lidj=comboTok1', {
        headers: { 'User-Agent': 'Shadowrocket/2100' },
      }),
      env,
      ctx
    );
    const uriText = Buffer.from(await resUri.text(), 'base64').toString('utf8');
    expect(uriText).toContain(`hy-pinned.example.com:60000?sni=apple.com&insecure=0&pinSHA256=${pinnedHex}`);
    expect(uriText).toContain('hy-unpinned.example.com:443?sni=bing.com&insecure=1');
  });

  it('TC-S12: Info nodes (Sing-box, YAML, Base64, locked/dead) include TLS so Hiddify never marks them Not Secure', async () => {
    const sb = JSON.parse(buildSingboxFull([], infoNames, 'liangxin', 'v15'));
    const infoOutbounds = sb.outbounds.filter(o => o.server === '127.0.0.1');
    expect(infoOutbounds.length).toBe(infoNames.length);
    for (const io of infoOutbounds) {
      expect(io.tls).toEqual({ enabled: true, server_name: 'vpntrinhhg.pages.dev' });
    }

    const yaml = buildYaml([], infoNames, 'liangxin');
    expect(yaml).toContain('"tls":true');
    expect(yaml).toContain('"servername":"vpntrinhhg.pages.dev"');

    const { newB64 } = processB64('vless://11111111-1111-1111-1111-111111111111@vless.example.com:443?type=tcp&security=reality&pbk=pk1&sid=01#Node1', infoNames, 'vless://00000000-0000-0000-0000-000000000000@127.0.0.1:1?type=tcp&security=tls&sni=vpntrinhhg.pages.dev#', 'liangxin', 'v15');
    const b64Lines = Buffer.from(newB64, 'base64').toString('utf8').split('\n');
    expect(b64Lines[0]).toContain('security=tls&sni=vpntrinhhg.pages.dev#');

    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        locktok: { origTok: 'o1', origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=o1', provider: 'lx', protocol: 'v1', expDate: '30/12/2026', isLocked: true },
      })],
      ['GLOBAL_SUBS', '{}'],
    ]);
    const mockKV = { get: async k => kvStore.get(k) ?? null, put: async () => {}, delete: async () => {} };
    const env = { VPN_KV3: mockKV };
    const resLockedSb = await workerMod.default.fetch(
      new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=locktok', {
        headers: { 'User-Agent': 'HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box' },
      }),
      env,
      { waitUntil: () => {} }
    );
    const lockedSb = JSON.parse(await resLockedSb.text());
    for (const io of lockedSb.outbounds.filter(o => o.server === '127.0.0.1')) {
      expect(io.tls).toEqual({ enabled: true, server_name: 'vpntrinhhg.pages.dev' });
    }
  });

  it('TC-S13: HK and TW node names strictly use 🇭🇰 and 🇹🇼 flags across all cleaners without 🇨🇳', () => {
    const hkCases = ['🇨🇳香港 01|CMCU', '🇨🇳 香港专线02', '中国香港 BGP 03', '香港 04', '🇨🇳Hong Kong 05'];
    for (const raw of hkCases) {
      for (const fn of [cleanLiangxinNode, cleanDjjcNode, cleanUniversalNode]) {
        const out = fn(raw);
        expect(out).not.toContain('🇨🇳');
        expect(out).not.toContain('中国');
        expect(out).toContain('🇭🇰');
      }
    }
    const twCases = ['🇨🇳台湾 01|CTCU', '🇨🇳 台灣专线02', '中国台湾 03', '台湾 04', '台北 05', '🇨🇳Taiwan 06'];
    for (const raw of twCases) {
      for (const fn of [cleanLiangxinNode, cleanDjjcNode, cleanUniversalNode]) {
        const out = fn(raw);
        expect(out).not.toContain('🇨🇳');
        expect(out).not.toContain('中国');
        expect(out).toContain('🇹🇼');
      }
    }
    expect(cleanKittyNode('🇨🇳Hong Kong 01')).toBe('🇭🇰 VIP 香港 01 - VPNTrinhHg');
    expect(cleanKittyNode('🇨🇳Taiwan 02')).toBe('🇹🇼 VIP 台湾 02 - VPNTrinhHg');
    expect(normalizeRegionFlags('🇨🇳回国 01')).toBe('🇨🇳回国 01');
  });

  it('TC-S14: Cached Custom V7/V8 Sing-box patches legacy 127.0.0.1 info nodes with TLS for both Hiddify v5+ and legacy Sing-box while keeping certificate_sha256 gated to Hiddify v5+', async () => {
    const legacyCustomSb = JSON.stringify({
      log: { level: 'info' },
      outbounds: [
        { type: 'selector', tag: '节点选择', outbounds: ['🌐 Website: vpntrinhhg.pages.dev § 0', 'HK 01'] },
        { type: 'vless', tag: '🌐 Website: vpntrinhhg.pages.dev § 0', server: '127.0.0.1', server_port: 1, uuid: '00000000-0000-0000-0000-000000000000' },
        { type: 'hysteria2', tag: 'HK 01', server: 'hy.example.com', server_port: 443, tls: { enabled: true, server_name: 'sni.example.com', insecure: true, fingerprint: 'aabbccdd'.repeat(8) } },
      ],
    });
    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        custok1: { origTok: 'custorig1', origUrl: 'https://custom.example/sub?token=custorig1', provider: 'custom_v7', protocol: 'v7', expDate: '30/12/2026' },
      })],
      ['GLOBAL_SUBS', JSON.stringify({
        custorig1: {
          body_b64: Buffer.from('hysteria2://pw@hy.example.com:443?sni=sni.example.com&insecure=1&pinSHA256=' + 'aabbccdd'.repeat(8) + '#HK%2001').toString('base64'),
          body_singbox: legacyCustomSb,
        },
      })],
    ]);
    const mockKV = { get: async k => kvStore.get(k) ?? null, put: async () => {}, delete: async () => {} };
    const env = { VPN_KV3: mockKV };

    const resHiddify5 = await workerMod.default.fetch(
      new Request('https://worker.example.com/v7/VPNTrinhHg?OwO=custok1', {
        headers: { 'User-Agent': 'HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box' },
      }),
      env,
      { waitUntil: () => {} }
    );
    const j5 = JSON.parse(await resHiddify5.text());
    const info5 = j5.outbounds.find(o => o.server === '127.0.0.1');
    expect(info5.tls).toEqual({ enabled: true, server_name: 'vpntrinhhg.pages.dev' });
    const hy5 = j5.outbounds.find(o => o.type === 'hysteria2');
    expect(hy5.tls.insecure).toBe(false);
    expect(hy5.tls.certificate_sha256).toHaveLength(1);

    const resKaring = await workerMod.default.fetch(
      new Request('https://worker.example.com/v7/VPNTrinhHg?OwO=custok1', {
        headers: { 'User-Agent': 'Karing/1.0.29 sing-box' },
      }),
      env,
      { waitUntil: () => {} }
    );
    const jKaring = JSON.parse(await resKaring.text());
    const infoK = jKaring.outbounds.find(o => o.server === '127.0.0.1');
    expect(infoK.tls).toEqual({ enabled: true, server_name: 'vpntrinhhg.pages.dev' });
    const hyK = jKaring.outbounds.find(o => o.type === 'hysteria2');
    expect(hyK.tls.insecure).toBe(true);
    expect(hyK.tls.certificate_sha256).toBeUndefined();
  });

  it('TC-S15: Flags (TW/JP), Liangxin SG/JP multiplier removal & 0-padding, and serve-time cache re-normalization', async () => {
    expect(normalizeRegionFlags('🇨🇳TW01')).toBe('🇹🇼TW01');
    expect(normalizeRegionFlags('中国-台湾 02')).toBe('🇹🇼 台湾 02');
    expect(normalizeRegionFlags('🇨🇳台中 03')).toBe('🇹🇼台中 03');
    expect(normalizeRegionFlags('🇧🇩日本 01')).toBe('🇯🇵日本 01');
    expect(normalizeRegionFlags('🇨🇳JP02')).toBe('🇯🇵JP02');
    expect(normalizeRegionFlags('东京 03')).toBe('🇯🇵 东京 03');
    expect(cleanKittyNode('🇧🇩Japan 01')).toBe('🇯🇵 VIP 日本 01 - VPNTrinhHg');

    const sg1 = cleanLiangxinNode('🇸🇬新加坡专线03|BGP|0.5x');
    expect(sg1).toBe('🇸🇬 新加坡专线 003 - VPNTrinhHg');
    expect(cleanLiangxinNode(sg1)).toBe(sg1);

    const jp1 = cleanLiangxinNode('🇧🇩日本高速02 1.5x|CUCM');
    expect(jp1).toBe('🇯🇵 日本高速 002 - VPNTrinhHg');
    expect(cleanLiangxinNode(jp1)).toBe(jp1);

    expect(cleanLiangxinNode('🇯🇵东京[2x] 4')).toBe('🇯🇵 日本 004 - VPNTrinhHg');
    expect(cleanLiangxinNode('🇸🇬SG05|2倍|流媒体')).toBe('🇸🇬 新加坡 005 🎬 - VPNTrinhHg');

    const hk1 = cleanLiangxinNode('🇨🇳香港专线03|0.5x|CMCU');
    expect(hk1).toBe('🇭🇰 香港专线 003 0.5x - VPNTrinhHg');
    expect(cleanLiangxinNode(hk1)).toBe(hk1);
    expect(cleanLiangxinNode('🇨🇳台湾高速03|BGP|流媒体|2x|CTCU')).toBe('🇹🇼 台湾高速 003 🎬 2x - VPNTrinhHg');
    expect(cleanLiangxinNode('🇺🇸美国洛杉矶01|流媒体|0.01x')).toBe('🇺🇸 美国 001 🎬 0.01x - VPNTrinhHg');
    expect(cleanLiangxinNode('🇬🇧英国伦敦02|流媒体|0.1x')).toBe('🇬🇧 英国 002 🎬 0.1x - VPNTrinhHg');

    // Verify stale GLOBAL_SUBS cache is re-normalized at serve time for single /v1, combo /v4, and custom /v7
    const staleLxB64 = Buffer.from([
      'vless://11111111-1111-1111-1111-111111111111@tw.example.com:443?type=tcp&security=tls#' + encodeURIComponent('🇨🇳台湾03|CTCU - VPNTrinhHg'),
      'vless://11111111-1111-1111-1111-111111111111@jp.example.com:443?type=tcp&security=tls#' + encodeURIComponent('🇧🇩日本02|1.5x - VPNTrinhHg'),
      'vless://11111111-1111-1111-1111-111111111111@sg.example.com:443?type=tcp&security=tls#' + encodeURIComponent('🇸🇬新加坡专线01|0.5x - VPNTrinhHg'),
    ].join('\n'), 'utf8').toString('base64');
    const staleDjB64 = Buffer.from(
      'vless://22222222-2222-2222-2222-222222222222@djjp.example.com:443?type=tcp&security=tls#' + encodeURIComponent('🇧🇩日本专线005 - VPNTrinhHg'),
      'utf8'
    ).toString('base64');
    const staleCustomSb = JSON.stringify({
      log: { level: 'info' },
      outbounds: [
        { type: 'selector', tag: '节点选择', outbounds: ['🇨🇳台湾01', '🇧🇩日本02'] },
        { type: 'vless', tag: '🇨🇳台湾01', server: 'twc.example.com', server_port: 443, uuid: '33333333-3333-3333-3333-333333333333' },
        { type: 'vless', tag: '🇧🇩日本02', server: 'jpc.example.com', server_port: 443, uuid: '33333333-3333-3333-3333-333333333333' },
      ],
    });

    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        lxFresh1: { origTok: 'lxOrig1', origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=lxOrig1', provider: 'lx', protocol: 'v1', expDate: '30/12/2030' },
        cbFresh1: { isCombo: true, tokens: ['lxOrig1', 'djOrig1'], origUrls: ['https://sub1.7777699.xyz/api/v1/owo?OwO=lxOrig1', 'https://sub.djjc.top/api/v1/client/subscribe?token=djOrig1'], providers: ['lx', 'dj'], expDate: '30/12/2030' },
        cuFresh1: { origTok: 'cuOrig1', origUrl: 'https://custom.example/sub?token=cuOrig1', provider: 'custom_v7', protocol: 'v7', expDate: '30/12/2030' },
      })],
      ['GLOBAL_SUBS', JSON.stringify({
        lxOrig1: { body_b64: staleLxB64 },
        djOrig1: { body_b64: staleDjB64 },
        cuOrig1: { body_b64: staleDjB64, body_singbox: staleCustomSb },
      })],
    ]);
    const mockKV = { get: async k => kvStore.get(k) ?? null, put: async () => {}, delete: async () => {} };
    const env = { VPN_KV3: mockKV };

    // 1. Single /v1 (FlClash YAML)
    const rSingle = await workerMod.default.fetch(
      new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=lxFresh1', {
        headers: { 'User-Agent': 'FlClash/v0.9.5' },
      }),
      env,
      { waitUntil: () => {} }
    );
    const ySingle = await rSingle.text();
    expect(ySingle).toContain('🇹🇼 台湾 001 - VPNTrinhHg');
    expect(ySingle).toContain('🇯🇵 日本 001 - VPNTrinhHg');
    expect(ySingle).toContain('🇸🇬 新加坡专线 001 - VPNTrinhHg');
    expect(ySingle).not.toContain('🇨🇳台湾');
    expect(ySingle).not.toContain('🇧🇩日本');
    expect(ySingle).not.toContain('1.5x');
    expect(ySingle).not.toContain('0.5x');

    // 2. Combo /v4 (Hiddify Sing-box)
    const rCombo = await workerMod.default.fetch(
      new Request('https://worker.example.com/v4/VPNTrinhHg?lidj=cbFresh1', {
        headers: { 'User-Agent': 'HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box' },
      }),
      env,
      { waitUntil: () => {} }
    );
    const sbCombo = await rCombo.text();
    expect(sbCombo).toContain('🇹🇼 台湾 001 - VPNTrinhHg');
    expect(sbCombo).toContain('🇯🇵 日本 001 - VPNTrinhHg');
    expect(sbCombo).toContain('🇯🇵日本专线005 - VPNTrinhHg');
    expect(sbCombo).not.toContain('🇨🇳台湾');
    expect(sbCombo).not.toContain('🇧🇩日本');

    // 3. Custom /v7 (Sing-box tags + selector refs updated)
    const rCustom = await workerMod.default.fetch(
      new Request('https://worker.example.com/v7/VPNTrinhHg?OwO=cuFresh1', {
        headers: { 'User-Agent': 'HiddifyNext/5.9.15 (android) like ClashMeta v2ray sing-box' },
      }),
      env,
      { waitUntil: () => {} }
    );
    const jCustom = JSON.parse(await rCustom.text());
    expect(jCustom.outbounds.find(o => o.server === 'twc.example.com').tag).toBe('🇹🇼台湾01');
    expect(jCustom.outbounds.find(o => o.server === 'jpc.example.com').tag).toBe('🇯🇵日本02');
    expect(jCustom.outbounds.find(o => o.type === 'selector').outbounds).toEqual(['🇹🇼台湾01', '🇯🇵日本02']);
  });

  it('TC-S16: Liangxin dynamic node list keeps tiers, uses 🎬, avoids (2) collisions, handles unknown/unusual nodes, and is idempotent', async () => {
    const rawNames = [
      '🇯🇵日本高速01',
      '🇯🇵日本高速02',
      '🇯🇵日本高速01|BGP',
      '🇯🇵日本专线01|BGP|流媒体|1.5x',
      '🇸🇬新加坡专线01|BGP|流媒体|0.5x',
      '🇹🇼台湾高速01|BGP|流媒体',
      '🇺🇸美国高速01|0.1x',
      '🇺🇸美国洛杉矶01|流媒体|0.01x',
      '🇬🇧英国伦敦01|0.1x',
      '🇬🇧英国伦敦01|流媒体|0.1x',
      '🇰🇷韩国IEPL01|BGP|CMCU',
      '🇫🇷法国专线02|BGP|流媒体',
      '🇧🇷巴西高速01|BGP',
      '🇿🇦南非03|流媒体|0.5x',
      'Special Edge Relay',
    ];
    const expected = [
      '🇯🇵 日本高速 001 - VPNTrinhHg',
      '🇯🇵 日本高速 002 - VPNTrinhHg',
      '🇯🇵 日本高速 003 - VPNTrinhHg',
      '🇯🇵 日本专线 001 🎬 - VPNTrinhHg',
      '🇸🇬 新加坡专线 001 🎬 - VPNTrinhHg',
      '🇹🇼 台湾高速 001 🎬 - VPNTrinhHg',
      '🇺🇸 美国高速 001 0.1x - VPNTrinhHg',
      '🇺🇸 美国 001 🎬 0.01x - VPNTrinhHg',
      '🇬🇧 英国 001 0.1x - VPNTrinhHg',
      '🇬🇧 英国 001 🎬 0.1x - VPNTrinhHg',
      '🇰🇷 韩国IEPL 001 - VPNTrinhHg',
      '🇫🇷 法国专线 001 🎬 - VPNTrinhHg',
      '🇧🇷 巴西高速 001 - VPNTrinhHg',
      '🇿🇦 南非 001 🎬 0.5x - VPNTrinhHg',
      'Special Edge Relay - VPNTrinhHg',
    ];

    const rawUris = rawNames
      .map((n, i) => `vless://11111111-1111-1111-1111-111111111111@s${i}.example.com:443?type=tcp&security=tls#${encodeURIComponent(n)}`)
      .join('\n');
    const { newB64, yamlStr, singboxStr, error } = processB64(rawUris, infoNames, VP, 'liangxin');
    expect(error).toBeUndefined();
    const outNames = Buffer.from(newB64, 'base64').toString('utf8')
      .split('\n')
      .filter(l => l.includes('://') && !l.includes('127.0.0.1'))
      .map(l => decodeURIComponent(l.slice(l.lastIndexOf('#') + 1)));

    expect(outNames).toEqual(expected);
    expect(new Set(outNames).size).toBe(outNames.length);
    expect(outNames.some(n => /\(2\)$/.test(n))).toBe(false);
    expect(yamlStr).toContain('s14.example.com');
    const sb = JSON.parse(singboxStr);
    expect(sb.outbounds.some(o => o.server === 's14.example.com' && o.tag === 'Special Edge Relay - VPNTrinhHg')).toBe(true);

    // Idempotent second pass through processB64 (same as cache re-clean)
    const cleanUris = outNames
      .map((n, i) => `vless://11111111-1111-1111-1111-111111111111@s${i}.example.com:443?type=tcp&security=tls#${encodeURIComponent(n)}`)
      .join('\n');
    const second = processB64(cleanUris, infoNames, VP, 'liangxin');
    const outNames2 = Buffer.from(second.newB64, 'base64').toString('utf8')
      .split('\n')
      .filter(l => l.includes('://') && !l.includes('127.0.0.1'))
      .map(l => decodeURIComponent(l.slice(l.lastIndexOf('#') + 1)));
    expect(outNames2).toEqual(expected);

    // Verify dynamic growth/shrink works cleanly via serve-time KV cache re-clean
    const shrunkB64 = Buffer.from(
      ['🇯🇵日本高速01|BGP', '🇯🇵日本高速09|BGP', '🇰🇷韩国IEPL04|BGP']
        .map((n, i) => `vless://11111111-1111-1111-1111-111111111111@d${i}.example.com:443?type=tcp&security=tls#${encodeURIComponent(n)}`)
        .join('\n'),
      'utf8'
    ).toString('base64');
    const kvStore = new Map([
      ['GLOBAL_ROUTER', JSON.stringify({
        lxDyn1: { origTok: 'lxDynOrig', origUrl: 'https://sub1.7777699.xyz/api/v1/owo?OwO=lxDynOrig', provider: 'lx', protocol: 'v1', expDate: '30/12/2030' },
      })],
      ['GLOBAL_SUBS', JSON.stringify({ lxDynOrig: { body_b64: shrunkB64 } })],
    ]);
    const resDyn = await workerMod.default.fetch(
      new Request('https://worker.example.com/v1/VPNTrinhHg?OwO=lxDyn1', {
        headers: { 'User-Agent': 'FlClash/v0.9.5' },
      }),
      { VPN_KV3: { get: async k => kvStore.get(k) ?? null, put: async () => {}, delete: async () => {} } },
      { waitUntil: () => {} }
    );
    const yDyn = await resDyn.text();
    expect(yDyn).toContain('🇯🇵 日本高速 001 - VPNTrinhHg');
    expect(yDyn).toContain('🇯🇵 日本高速 002 - VPNTrinhHg');
    expect(yDyn).toContain('🇰🇷 韩国IEPL 001 - VPNTrinhHg');
  });

  it('TC-S17: Nested 3-level YAML ws-opts.headers.Host, Kitty support-x25519mlkem768, tohno-2.top, sniffer, lazy, and P2P DIRECT rules (YAML + Sing-box)', () => {
    // 1. 3-level nested ws-opts.headers.Host in Liangxin YAML survives parseYamlProxiesBlock -> processB64 -> YAML & Sing-box
    const lxYaml = [
      'proxies:',
      '  - name: 🇯🇵日本高速01|BGP',
      '    type: vless',
      '    server: edge.example.com',
      '    port: 443',
      '    uuid: 11111111-1111-1111-1111-111111111111',
      '    tls: true',
      '    servername: jp1-lx.example.com',
      '    network: ws',
      '    ws-opts:',
      '      path: /ws-path',
      '      headers:',
      '        Host: jp1-lx.example.com',
      'proxy-groups:',
      '  - name: Proxy',
      '    type: select',
    ].join('\n');

    const parsedLx = workerMod.parseYamlProxiesBlock(lxYaml);
    expect(parsedLx).toHaveLength(1);
    expect(parsedLx[0]['ws-opts']).toEqual({ path: '/ws-path', headers: { Host: 'jp1-lx.example.com' } });

    const lxRes = processB64(lxYaml, infoNames, VP, 'liangxin');
    expect(lxRes.error).toBeUndefined();
    const lxDec = Buffer.from(lxRes.newB64, 'base64').toString('utf8');
    expect(lxDec).toContain('host=jp1-lx.example.com');
    expect(lxRes.yamlStr).toContain('"Host":"jp1-lx.example.com"');
    const lxSb = JSON.parse(lxRes.singboxStr);
    const wsOut = lxSb.outbounds.find(o => o.server === 'edge.example.com');
    expect(wsOut.transport?.headers?.Host).toBe('jp1-lx.example.com');

    // 2. Kitty YAML with support-x25519mlkem768: true + tohno-2.top detection + sniffer + keep-alive + lazy + P2P DIRECT
    const ktYaml = [
      'proxies:',
      '  - name: "🇺🇸 美国 01"',
      '    type: vless',
      '    server: us1.example.com',
      '    port: 443',
      '    uuid: 22222222-2222-2222-2222-222222222222',
      '    tls: true',
      '    flow: xtls-rprx-vision',
      '    servername: www.apple.com',
      '    client-fingerprint: chrome',
      '    reality-opts:',
      '      public-key: TEST_PUB_KEY_123',
      '      short-id: abcd1234',
      '      support-x25519mlkem768: true',
    ].join('\n');

    const ktRes = processB64(ktYaml, infoNames, VP, 'https://m1.tohno-2.top/oosaka/demo12345');
    expect(ktRes.error).toBeUndefined();
    const ktDec = Buffer.from(ktRes.newB64, 'base64').toString('utf8');
    expect(ktDec).toContain('pq=1');
    expect(ktRes.yamlStr).toContain('"support-x25519mlkem768":true');
    expect(ktRes.yamlStr).toContain('ipv6: false');
    expect(ktRes.yamlStr).toContain('keep-alive-idle: 15');
    expect(ktRes.yamlStr).toContain('keep-alive-interval: 30');
    expect(ktRes.yamlStr).toContain('sniffer:');
    expect(ktRes.yamlStr).toContain('lazy: true');
    expect(ktRes.yamlStr).toContain('DOMAIN,m1.tohno-2.top,DIRECT');
    expect(ktRes.yamlStr).toContain('DOMAIN-SUFFIX,tohno-2.top,DIRECT');
    expect(ktRes.yamlStr).toContain('PROCESS-NAME,qbittorrent.exe,DIRECT');

    // Sing-box includes process_name DIRECT rule for P2P apps
    const ktSb = JSON.parse(ktRes.singboxStr);
    const procRule = ktSb.route.rules.find(r => Array.isArray(r.process_name));
    expect(procRule).toBeTruthy();
    expect(procRule.outbound).toBe('direct');
    expect(procRule.process_name).toContain('qbittorrent.exe');
    expect(procRule.process_name).toContain('tailscaled');

    // Second pass from cached b64 preserves support-x25519mlkem768
    const ktRes2 = processB64(ktDec, infoNames, VP, 'kitty');
    expect(ktRes2.yamlStr).toContain('"support-x25519mlkem768":true');
  });
});
