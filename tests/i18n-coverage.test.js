import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUPPORTED_LANGS,
  DICT,
  CMS_FALLBACK,
  ERROR_CODE_MAP,
  ERROR_TEXT_TO_CODE,
  t,
  resolveApiError,
  translateStaticDom
} from '../src/i18n.js';

const readSrc = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
const VN_DIACRITIC_RE = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

function extractPlaceholders(str) {
  return [...String(str || '').matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]).sort();
}

function setupBasicDomFromIndex() {
  const html = readSrc('index.html');
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  document.body.innerHTML = bodyMatch ? bodyMatch[1] : html;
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
}

describe('Layer 1 i18n dictionary & Worker errorCode coverage', () => {
  it('enforces 100% key and placeholder parity across vi / en / zh in DICT', () => {
    const viKeys = Object.keys(DICT.vi).sort();
    for (const lang of SUPPORTED_LANGS) {
      const langKeys = Object.keys(DICT[lang]).sort();
      expect(langKeys, `DICT.${lang} key mismatch`).toEqual(viKeys);
      for (const k of viKeys) {
        expect(typeof DICT[lang][k]).toBe('string');
        expect(DICT[lang][k].length, `Empty value DICT.${lang}.${k}`).toBeGreaterThan(0);
        expect(extractPlaceholders(DICT[lang][k]), `Placeholder mismatch in ${lang}.${k}`).toEqual(
          extractPlaceholders(DICT.vi[k])
        );
      }
    }
  });

  it('enforces CMS_FALLBACK parity across en / zh', () => {
    const enKeys = Object.keys(CMS_FALLBACK.en).sort();
    const zhKeys = Object.keys(CMS_FALLBACK.zh).sort();
    expect(zhKeys).toEqual(enKeys);
    for (const k of enKeys) {
      expect(CMS_FALLBACK.en[k].length).toBeGreaterThan(0);
      expect(CMS_FALLBACK.zh[k].length).toBeGreaterThan(0);
    }
  });

  it('verifies every data-i18n* attribute in index.html & customer.js exists in DICT', () => {
    const sources = [readSrc('index.html'), readSrc('src/customer.js')];
    const attrRe = /\bdata-i18n(?:-(?:html|placeholder|title|aria|alt))?="([a-zA-Z0-9_]+)"/g;
    const found = new Set();
    for (const src of sources) {
      for (const m of src.matchAll(attrRe)) found.add(m[1]);
    }
    expect(found.size).toBeGreaterThan(30);
    for (const key of found) {
      for (const lang of SUPPORTED_LANGS) {
        expect(DICT[lang], `Missing DICT.${lang} for data-i18n="${key}"`).toHaveProperty(key);
      }
    }
  });

  it('verifies every ERROR_CODE_MAP target and every worker.js errorCode exists in DICT', () => {
    for (const [, dictKey] of Object.entries(ERROR_CODE_MAP)) {
      for (const lang of SUPPORTED_LANGS) {
        expect(DICT[lang], `Missing DICT.${lang}.${dictKey}`).toHaveProperty(dictKey);
      }
    }
    for (const [, dictKey] of Object.entries(ERROR_TEXT_TO_CODE)) {
      for (const lang of SUPPORTED_LANGS) {
        expect(DICT[lang], `Missing DICT.${lang}.${dictKey}`).toHaveProperty(dictKey);
      }
    }
    const workerSrc = readSrc('worker.js');
    const codes = new Set([...workerSrc.matchAll(/errorCode:\s*"(ERR_[A-Z0-9_]+)"/g)].map(m => m[1]));
    expect(codes.size).toBeGreaterThanOrEqual(10);
    for (const code of codes) {
      expect(ERROR_CODE_MAP, `Worker errorCode ${code} missing from ERROR_CODE_MAP`).toHaveProperty(code);
    }
  });

  it('translates API errorCode and legacy Vietnamese error strings via resolveApiError', () => {
    expect(resolveApiError({ data: { errorCode: 'ERR_EMAIL_MISMATCH', error: 'Email không khớp' } }, 'en')).toBe(
      DICT.en.ERR_EMAIL_MISMATCH
    );
    expect(resolveApiError({ data: { errorCode: 'ERR_EMAIL_MISMATCH' } }, 'zh')).toBe(
      DICT.zh.ERR_EMAIL_MISMATCH
    );
    expect(resolveApiError({ data: { error: 'Email không khớp với đơn hàng này. Vui lòng kiểm tra lại!' } }, 'en')).toBe(
      DICT.en.ERR_EMAIL_MISMATCH
    );
    expect(resolveApiError({ data: { code: 'ORDER_EXPIRED' } }, 'zh')).toBe(
      DICT.zh.ERR_ORDER_EXPIRED
    );
  });

  it('removes legacy 4-layer global DOM walker remnants from customer.js', () => {
    const cust = readSrc('src/customer.js');
    expect(cust).not.toMatch(/\bfunction\s+walkTr\b/);
    expect(cust).not.toMatch(/\bfunction\s+restoreAll\b/);
    expect(cust).not.toMatch(/\bfunction\s+phFallback\b/);
    expect(cust).not.toMatch(/\bFALLBACK_TR\b/);
    expect(cust).not.toMatch(/\bTRPAT\b/);
  });
});

describe('Static DOM & Layer 2 scoping behavior', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    setupBasicDomFromIndex();
  });

  it('translates all [data-i18n*] nodes in index.html to en/zh with zero leftover Vietnamese diacritics', () => {
    for (const lang of ['en', 'zh']) {
      setupBasicDomFromIndex();
      translateStaticDom(document, lang);

      const els = document.querySelectorAll('[data-i18n], [data-i18n-html], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria], [data-i18n-alt]');
      for (const el of els) {
        for (const attr of ['data-i18n-placeholder', 'data-i18n-title', 'data-i18n-aria', 'data-i18n-alt']) {
          if (el.hasAttribute(attr)) {
            const realAttr = attr.replace('data-i18n-', '').replace(/^aria$/, 'aria-label');
            const val = el.getAttribute(realAttr) || '';
            expect(val, `${lang} empty ${realAttr} on ${el.outerHTML.slice(0, 80)}`).not.toBe('');
            expect(VN_DIACRITIC_RE.test(val), `Leaked VN in ${lang} ${realAttr}: "${val}"`).toBe(false);
          }
        }
        if (el.hasAttribute('data-i18n') || el.hasAttribute('data-i18n-html')) {
          const txt = el.textContent || '';
          expect(VN_DIACRITIC_RE.test(txt), `Leaked VN in ${lang} textContent: "${txt}"`).toBe(false);
        }
      }
    }
  });

  it('uses plain Vietnamese keys in trCms without h53 fallback and accepts standardized KV format without vi', async () => {
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes('/api/public/translations')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            version: '2026-12-01',
            en: {
              'Gói Du Lịch Test': 'Travel Test Plan',
              t00000000000: 'ShouldNotBeUsedByTrCms'
            },
            zh: {
              'Gói Du Lịch Test': '旅游测试套餐'
            }
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });

    const mod = await import('../src/customer.js');
    expect(mod.setTR({
      version: '2026-12-01',
      en: { 'Gói Du Lịch Test': 'Travel Test Plan' },
      zh: { 'Gói Du Lịch Test': '旅游测试套餐' }
    })).toBe(true);

    expect(mod.trCms('Gói Du Lịch Test', 'en')).toBe('Travel Test Plan');
    expect(mod.trCms('Gói Du Lịch Test', 'zh')).toBe('旅游测试套餐');
    expect(mod.trCms('t00000000000', 'en')).toBe('t00000000000');
    expect(mod.tx('Lưu ý cho Tiktok', 'en')).toBe('TikTok Usage Notes');
    expect(mod.tx('Combo 3 tháng', 'en')).toBe('3 Month Combo');
    expect(mod.tx('🔥 BÁN CHẠY', 'zh')).toBe('🔥 热销');
    expect(mod.tx('Làm sao lấy Link cài đặt?', 'en')).toBe('How do I get the setup link?');
    expect(t('btn_buy', 'en')).toBe('Subscribe to This Plan');

    await mod.changeLanguage('en');
    const enCardHtml = mod.genHTML({
      id: 'c_badge_test',
      vi: { name: 'Combo 3 tháng' },
      vnd: 100000,
      cny: 25,
      data: '100GB',
      dev: 'unlimited',
      time: 3,
      tag1: { vi: '🔥 BÁN CHẠY', en: '🔥 BÁN CHẠY', zh: '🔥 BÁN CHẠY' },
      tag2: { vi: '✈️ Du lịch' },
      tag3: 'Khuyên dùng'
    });
    expect(enCardHtml).toContain('3 Month Combo');
    expect(enCardHtml).toContain('🔥 BEST SELLER');
    expect(enCardHtml).toContain('✈️ Travel');
    expect(enCardHtml).toContain('Recommended');
    expect(enCardHtml).not.toContain('BÁN CHẠY');
    expect(enCardHtml).not.toContain('Khuyên dùng');
  });

  it('contains zero Vietnamese diacritic UI strings in shared.js outside comments', () => {
    const sharedSrc = readSrc('src/shared.js')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    const hits = sharedSrc.match(/['"`][^'"`\n]*[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ][^'"`\n]*['"`]/gi) || [];
    expect(hits).toEqual([]);
  });

  it('scopes translateGuideTree strictly to #guideCategoryList and #guideDetailView', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ version: '1', en: {}, zh: {} })
    }));
    const mod = await import('../src/customer.js');
    mod.setTR({
      version: '1',
      en: {
        'Chào mừng bạn': 'Welcome you',
        'Hướng dẫn chi tiết': 'Detailed guide'
      },
      zh: {}
    });

    const storeDiv = document.getElementById('view-store');
    const storeMarker = document.createElement('p');
    storeMarker.id = 'storeUntouchedMarker';
    storeMarker.textContent = 'Chào mừng bạn';
    storeDiv.appendChild(storeMarker);

    const guideDetail = document.getElementById('guideDetailView');
    guideDetail.innerHTML = '<p>Hướng dẫn chi tiết</p>';

    mod.translateGuideTree(document.body, 'en');

    expect(document.getElementById('storeUntouchedMarker').textContent).toBe('Chào mừng bạn');
    expect(guideDetail.textContent).toBe('Detailed guide');
  });
});
