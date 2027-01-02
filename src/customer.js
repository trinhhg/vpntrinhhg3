// v4 — 2026-11-23 19:00 (UTC+7) — Bỏ USD (EN & ZH dùng CNY ¥, VI dùng VND), đồng bộ giảm giá Coupon & Flash Sale cho Alipay/Weixin, vá deadlock Nâng gói KEEP_EXISTING, sửa cuộn về đầu bài viết hướng dẫn
// v3 — 2026-11-21 19:05 (UTC+7) — Bắt buộc chọn phương án Link Sub khi có 2 lựa chọn (không chọn mặc định), sửa lỗi parseVnDateLimit Flash Sale, sửa khóa email input & kiểm tra Upgrade
// v2 — 2026-11-08 22:30 (UTC+7) — Nâng cấp Portal DH-only (/portal/order/:orderId), Bảo mật Link Sub 3 Toggles, Xác minh Email TTL & Tích hợp PWA
/**
 * src/customer.js — Toàn bộ nghiệp vụ cổng khách hàng (VPNTrinhHg)
 * Tách từ index.html theo kiến trúc Giai đoạn 3
 */

import { WORKER_URL, wpost, wpostRetry, setServerTestMode, isTestMode } from './api.js';
import {
  $,
  esc,
  normId,
  normSt,
  cp,
  toast,
  showToast,
  paintThemeIcon, 
  toggleTheme,
  initTheme,
  bindVaulDialog
} from './shared.js';
import {
  DICT,
  CMS_FALLBACK,
  normWs,
  normalizeTrString,
  t,
  resolveApiError,
  translateStaticDom
} from './i18n.js';
import Navigo from 'navigo';
import DOMPurify from 'dompurify';

let _qrLibPromise = null;
const loadQrCodeLib = () => {
  if (typeof window !== 'undefined' && window.QRCodeLib) return Promise.resolve(window.QRCodeLib);
  if (!_qrLibPromise) {
    _qrLibPromise = import('qrcode').then((m) => {
      const Q = m.default || m;
      if (typeof window !== 'undefined') window.QRCodeLib = Q;
      return Q;
    });
  }
  return _qrLibPromise;
};

// Drop-in compatible QRCode class for new QRCode(box, options)
class QRCode {
  constructor(el, opts = {}) {
    const box = typeof el === 'string' ? document.getElementById(el) : el;
    if (!box) return;
    const canvas = document.createElement('canvas');
    box.appendChild(canvas);
    const text = opts.text || '';
    loadQrCodeLib().then((QRCodeLib) => QRCodeLib.toCanvas(canvas, text, {
      width: opts.width || 188,
      margin: 1,
      color: {
        dark: opts.colorDark || '#0f172a',
        light: opts.colorLight || '#ffffff'
      },
      errorCorrectionLevel: 'H'
    })).catch(err => {
      console.error('Lỗi tạo QR:', err);
    });
  }
}
QRCode.CorrectLevel = { L: 'L', M: 'M', Q: 'Q', H: 'H' };

function openImageLightbox(src) {
  const m = $('imgLightboxModal'), t = $('imgLightboxTarget');
  if (!m || !t || !src) return;
  t.src = src;
  m.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}
function closeImageLightbox() {
  const m = $('imgLightboxModal'), t = $('imgLightboxTarget');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  if (t) t.src = '';
  document.body.style.overflow = '';
}
const _handleGuideDocClick = (e) => {
  const actionEl = e.target.closest('#guideText [data-guide-action]');
  if (actionEl) {
    e.preventDefault();
    const act = actionEl.getAttribute('data-guide-action');
    if (act === 'toggle-toc') {
      const box = actionEl.closest('.guide-toc-box');
      const body = box ? box.querySelector('.guide-toc-body') : null;
      if (body) {
        const willHide = !body.classList.contains('hidden');
        body.classList.toggle('hidden', willHide);
        actionEl.setAttribute('aria-expanded', willHide ? 'false' : 'true');
        const chev = actionEl.querySelector('.guide-toc-chevron');
        if (chev) chev.classList.toggle('rotate-180', willHide);
      }
      return;
    }
    if (act === 'scroll') guideScroll(actionEl.getAttribute('data-guide-id') || '');
    else if (act === 'anchor') pubScrollToHeadingText(actionEl.getAttribute('data-guide-anchor') || '');
    else if (act === 'gototab') pubGoto(actionEl.getAttribute('data-guide-tab') || '', actionEl.getAttribute('data-guide-art') || '', actionEl.getAttribute('data-guide-target') || '');
    else if (act === 'gotoart') pubGotoArt(actionEl.getAttribute('data-guide-tab') || '', actionEl.getAttribute('data-guide-art') || '');
    else if (act === 'openart') openGuideArticle('', actionEl.getAttribute('data-guide-slug') || '');
    return;
  }
  const img = e.target.closest('#guideText img, #guideContent img, .guide-content img');
  if (img && img.src) {
    e.preventDefault();
    openImageLightbox(img.src);
  }
};
const _handleGuideDocKey = (e) => {
  if (e.key === 'Escape') closeImageLightbox();
  if ((e.key === 'Enter' || e.key === ' ') && e.target?.closest) {
    const actionEl = e.target.closest('#guideText [data-guide-action]');
    if (actionEl) {
      e.preventDefault();
      actionEl.click();
    }
  }
};
if (typeof window !== 'undefined') {
  if (window.__guideDocClickHandler) document.removeEventListener('click', window.__guideDocClickHandler);
  if (window.__guideDocKeyHandler) document.removeEventListener('keydown', window.__guideDocKeyHandler);
  window.__guideDocClickHandler = _handleGuideDocClick;
  window.__guideDocKeyHandler = _handleGuideDocKey;
}
document.addEventListener('click', _handleGuideDocClick);
document.addEventListener('keydown', _handleGuideDocKey);

if (typeof window !== 'undefined') {
  window.openImageLightbox = openImageLightbox;
  window.closeImageLightbox = closeImageLightbox;
  window.openLightbox = openImageLightbox;
  window.Navigo = Navigo;
  window.DOMPurify = DOMPurify;
  window.QRCode = QRCode;
}

// ===== CẤU HÌNH: địa chỉ Worker của web này (gọi thẳng, không qua proxy Pages) =====
// WORKER_URL imported from ./api.js
const SESSION_KEY = 'vpn_portal_session_24h', CACHE_KEY = 'vpn_portal_last_order';
const currentTargetWeb = location.origin + "/";
let lang = 'vi', currentPackage = null, currentOrderId = '', currentMultiplier = 1, oCache = null, cfgCache = { guides: {}, dock: null };
const BANK_PAYMENT_CONFIG = {
  tinoBank: 'BIDV',
  vietqrSlug: 'bidv',
  bin: '970418',
  displayName: 'BIDV',
  cardBadge: 'BIDV · VIETQR',
  accountNumber: '963988TOCLYR',
  accountName: 'TRINH THI XUAN HUONG'
};
const DEFAULT_ROUTES = {
  order: '/portal/order',
  packages: '/portal/packages',
  guide: '/portal/guide',
  policy: '/policy'
};
let appRoutes = { ...DEFAULT_ROUTES };
try {
  const sR = JSON.parse(localStorage.getItem('vpn_routes_cache') || 'null');
  if (sR && typeof sR === 'object') appRoutes = { ...DEFAULT_ROUTES, ...sR };
} catch (e) {}
function normRoutePath(p, def) {
  if (!p || typeof p !== 'string') return def;
  let s = p.trim();
  if (!s) return def;
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/+$/, '');
  return s || def;
}
function updateAppRoutes(customRoutes) {
  if (!customRoutes || typeof customRoutes !== 'object') return;
  appRoutes.order = normRoutePath(customRoutes.order, DEFAULT_ROUTES.order);
  appRoutes.packages = normRoutePath(customRoutes.packages, DEFAULT_ROUTES.packages);
  appRoutes.guide = normRoutePath(customRoutes.guide, DEFAULT_ROUTES.guide);
  appRoutes.policy = normRoutePath(customRoutes.policy, DEFAULT_ROUTES.policy);
  try {
    localStorage.setItem('vpn_routes_cache', JSON.stringify(appRoutes));
  } catch (e) {}
}
let currentTotalVnd = 0, currentTotalCny = 0, currentDurationMode = 1;
let isUpgradeMode = false, isRenewMode = false, upgradeConfirmed = false, baseOrderPriceVnd = 0, baseOrderPriceCny = 0, preserveStoreModeOnRoute = false;
let lastScrollY = 0, pollT = null, tickT = null, skew = 0, lastSig = '';
let pendingChildOrder = null, childPollT = null;
let emailLookupState = 'idle', emailLookupSeq = 0, currentSubDecision = '', existingCustomerLinks = [], detectedRenewOf = '', lastCheckedEmail = '';
let curActivePolicySection = 'terms';
// $ imported from ./shared.js
// esc imported from ./shared.js

// paintThemeIcon & toggleTheme imported from ./shared.js
paintThemeIcon();

const i18n = DICT;
const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/;
const hasVi = s => VI_RE.test(String(s).toLowerCase());

/* ===== I18N TẦNG 2: GUIDES (#p-guide dùng protectEl/h53) + CMS ĐỘNG (trCms key VI thuần) ===== */
const h53 = str => {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0, c; i < str.length; i++) {
    c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};
const keyOf = s => 't' + h53(s).toString(36);
const G_ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
const G_SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'OPTION', 'SVG', 'CODE', 'PRE', 'HEAD', 'TEMPLATE', 'IFRAME']);
const G_INLINE = new Set(['A', 'B', 'I', 'U', 'S', 'EM', 'STRONG', 'SPAN', 'SMALL', 'MARK', 'SUB', 'SUP', 'BR', 'FONT', 'ABBR', 'IMG']);
const G_VOID = new Set(['BR', 'IMG']);
const tg = el => el.tagName.toUpperCase();
const skipEl = el => G_SKIP.has(tg(el)) || el.getAttribute('translate') === 'no';
const isInlineOnly = el => Array.prototype.every.call(el.children, c => !skipEl(c) && G_INLINE.has(tg(c)) && isInlineOnly(c));
const openTag = c => {
  const s = c.cloneNode(false).outerHTML;
  return G_VOID.has(tg(c)) ? s : s.slice(0, s.length - tg(c).length - 3);
};

function protectEl(el) {
  const parts = [], raw = [], kind = [], pair = {}, openOf = {};
  let n = 0;
  (function rec(node) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) parts.push(c.nodeValue);
      else if (c.nodeType === 1) {
        const o = ++n;
        raw[o] = openTag(c);
        parts.push({ id: o });
        if (G_VOID.has(tg(c))) kind[o] = 'v';
        else {
          kind[o] = 'o';
          rec(c);
          const k = ++n;
          raw[k] = '</' + c.tagName.toLowerCase() + '>';
          kind[k] = 'c';
          pair[o] = k;
          openOf[k] = o;
          parts.push({ id: k });
        }
      }
    }
  })(el);
  const lead = [], trail = [], isWs = p => typeof p === 'string' && !p.trim();
  for (let ch = true; ch;) {
    ch = false;
    while (parts.length && isWs(parts[0])) parts.shift();
    while (parts.length && isWs(parts[parts.length - 1])) parts.pop();
    const a = parts[0], z = parts[parts.length - 1];
    if (a && typeof a === 'object') {
      if (kind[a.id] === 'v') { lead.push(raw[a.id]); parts.shift(); ch = true; continue; }
      const b = parts[1];
      if (kind[a.id] === 'o' && b && typeof b === 'object' && b.id === pair[a.id]) {
        lead.push(raw[a.id], raw[b.id]); parts.splice(0, 2); ch = true; continue;
      }
      if (kind[a.id] === 'o' && parts.length > 1 && z && typeof z === 'object' && z.id === pair[a.id]) {
        lead.push(raw[a.id]); trail.unshift(raw[z.id]); parts.shift(); parts.pop(); ch = true; continue;
      }
    }
    if (z && typeof z === 'object') {
      if (kind[z.id] === 'v') { trail.unshift(raw[z.id]); parts.pop(); ch = true; continue; }
      const b = parts[parts.length - 2];
      if (kind[z.id] === 'c' && b && typeof b === 'object' && b.id === openOf[z.id]) {
        trail.unshift(raw[b.id], raw[z.id]); parts.splice(parts.length - 2, 2); ch = true; continue;
      }
    }
  }
  if (typeof parts[0] === 'string' && /^\s/.test(parts[0])) lead.push(' ');
  if (typeof parts[parts.length - 1] === 'string' && /\s$/.test(parts[parts.length - 1])) trail.unshift(' ');
  const tags = [];
  let text = '';
  for (const p of parts) {
    if (typeof p === 'string') text += p;
    else { tags.push(raw[p.id]); text += '[[' + tags.length + ']]'; }
  }
  return { text: normWs(text), tags, lead: lead.join(''), trail: trail.join('') };
}
const restoreHtml = (tr, tags) => String(tr).split(/(\[\[\d+\]\])/).map(p => {
  const m = p.match(/^\[\[(\d+)\]\]$/);
  return m ? (tags[+m[1] - 1] || '') : esc(p);
}).join('');
const mk = s => (String(s).match(/\[\[\d+\]\]/g) || []).sort().join(',');

let TR = { vi: {}, en: {}, zh: {}, version: '' };
const TR_KEY = 'vpn_tr_cache_v1';
const SEO_DEFAULT_TITLE = t('seo_default_title', 'vi');
const SEO_DEFAULT_DESC = t('seo_default_desc', 'vi');
const SEO_BASE_ORIGIN = 'https://vpntrinhhg3.pages.dev';
let lastSeoOpts = null;

function resolveSeoOrigin() {
  if (typeof location !== 'undefined' && /^https?:/i.test(location.origin) && !/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)) {
    return location.origin.replace(/\/+$/, '');
  }
  return SEO_BASE_ORIGIN;
}

function setMetaTag(attrName, attrVal, content) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector(`meta[${attrName}="${attrVal}"]`);
  if (!el && document.head) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrVal);
    document.head.appendChild(el);
  }
  if (el) el.setAttribute('content', content);
}

function updatePageSeoMeta(opts = {}) {
  if (typeof document === 'undefined') return;
  lastSeoOpts = { ...opts };
  const title = String(opts.title || t('seo_default_title', lang)).trim();
  const description = String(opts.description || t('seo_default_desc', lang)).trim();
  const rawPath = opts.canonicalPath !== undefined ? String(opts.canonicalPath) : (typeof location !== 'undefined' ? location.pathname : '/');
  const cleanPath = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
  const canonicalUrl = resolveSeoOrigin() + (cleanPath === '/' ? '/' : cleanPath.replace(/\/+$/, ''));
  const robots = String(opts.robots || 'index, follow');
  const ogType = String(opts.ogType || 'website');

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', robots);
  setMetaTag('property', 'og:type', ogType);
  setMetaTag('property', 'og:url', canonicalUrl);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);

  let canonEl = document.querySelector('link[rel="canonical"]');
  if (!canonEl && document.head) {
    canonEl = document.createElement('link');
    canonEl.setAttribute('rel', 'canonical');
    document.head.appendChild(canonEl);
  }
  if (canonEl) canonEl.setAttribute('href', canonicalUrl);
}

function syncActivePageH1(activeId) {
  if (typeof document === 'undefined') return;
  const H1_CANDIDATES = ['storeHeroTitle', 'guideListHeading', 'guideDetailTitle', 'policyPageTitle', 'notFoundHeading'];
  H1_CANDIDATES.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const targetTag = id === activeId ? 'H1' : 'H2';
    if (el.tagName === targetTag) return;
    const next = document.createElement(targetTag.toLowerCase());
    for (const attr of Array.from(el.attributes)) {
      next.setAttribute(attr.name, attr.value);
    }
    while (el.firstChild) next.appendChild(el.firstChild);
    el.replaceWith(next);
  });
}

// Chuẩn hóa format KV `translations`: { version, en: {...}, zh: {...} } (không bắt buộc `vi`)
function setTR(d) {
  if (!d || typeof d !== 'object') return false;
  const hasEn = d.en && typeof d.en === 'object' && Object.keys(d.en).length > 0;
  const hasZh = d.zh && typeof d.zh === 'object' && Object.keys(d.zh).length > 0;
  const hasVi = d.vi && typeof d.vi === 'object' && Object.keys(d.vi).length > 0;
  if (!hasEn && !hasZh && !hasVi) return false;
  TR = {
    vi: d.vi || {},
    en: d.en || {},
    zh: d.zh || {},
    version: d.version || ''
  };
  return true;
}

function fetchTR() {
  return fetch(WORKER_URL + '/api/public/translations?_t=' + Date.now(), { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(d => {
      if (d && (d.en || d.zh || d.vi)) {
        const nextVer = d.version || '';
        const ch = (TR.version || '') !== nextVer || !Object.keys(TR.en).length;
        if (setTR(d)) {
          try {
            localStorage.setItem(TR_KEY, JSON.stringify(d));
          } catch (e) {}
          return ch;
        }
      }
      return false;
    })
    .catch(() => false);
}

const TR_READY = (async () => {
  let cached = false;
  try {
    cached = setTR(JSON.parse(localStorage.getItem(TR_KEY) || 'null'));
  } catch (e) {}
  const net = fetchTR().then(ch => {
    if (ch && lang !== 'vi') {
      if (typeof renderDynamicFaqs === 'function') renderDynamicFaqs(cfgCache?.faqs);
      if (cfgCache?.footer && typeof renderDynamicFooter === 'function') renderDynamicFooter(cfgCache.footer);
      if (typeof renderTopNoticeBar === 'function') renderTopNoticeBar();
      if (typeof renderPackages === 'function') renderPackages(currentPackageFilter || 'all');
      if (typeof applyGuideLangSafe === 'function') applyGuideLangSafe(lang);
    }
  });
  if (!cached) await net;
})();

function formatPkgDataLabel(dataStr, targetLang = lang) {
  const raw = String(dataStr || '').trim();
  if (!raw) return '';
  if (targetLang === 'en') {
    return raw
      .replace(/\/th[aá]ng/gi, '/month')
      .replace(/\/ng[aà]y/gi, '/day')
      .replace(/\/n[aă]m/gi, '/year')
      .replace(/kh[oô]ng\s*gi[oớ]i\s*h[aạ]n/gi, 'Unlimited');
  }
  if (targetLang === 'zh') {
    return raw
      .replace(/\/th[aá]ng/gi, '/月')
      .replace(/\/ng[aà]y/gi, '/天')
      .replace(/\/n[aă]m/gi, '/年')
      .replace(/kh[oô]ng\s*gi[oớ]i\s*h[aạ]n/gi, '不限流量');
  }
  return raw;
}

// Tầng 2 (CMS động): chỉ tra key tiếng Việt thuần trong KV `translations`, fallback về CMS_FALLBACK
export function trCms(viText, targetLang = lang) {
  const raw = String(viText == null ? '' : viText);
  if (!raw || targetLang === 'vi') return raw;
  const norm = normWs(raw);
  const kvMap = TR[targetLang];
  if (kvMap && Object.prototype.hasOwnProperty.call(kvMap, norm) && kvMap[norm]) {
    return normalizeTrString(kvMap[norm]);
  }
  const fbMap = CMS_FALLBACK[targetLang];
  if (fbMap && Object.prototype.hasOwnProperty.call(fbMap, norm) && fbMap[norm]) {
    return normalizeTrString(fbMap[norm]);
  }
  return raw;
}

// Lookup riêng cho bài Guides (#p-guide): hỗ trợ cả key tiếng Việt thuần và key h53 từ tooltranslator
function lookupGuide(text, targetLang = lang) {
  if (!text || targetLang === 'vi') return null;
  const norm = normWs(text);
  const L = TR[targetLang];
  if (L) {
    if (Object.prototype.hasOwnProperty.call(L, norm) && L[norm]) return normalizeTrString(L[norm]);
    const k = keyOf(norm);
    if (Object.prototype.hasOwnProperty.call(L, k) && L[k]) return normalizeTrString(L[k]);
  }
  const fb = CMS_FALLBACK[targetLang];
  if (fb && Object.prototype.hasOwnProperty.call(fb, norm) && fb[norm]) return normalizeTrString(fb[norm]);
  return null;
}

function resolvePkgDisplayName(pkg, targetLang = lang) {
  if (!pkg) return trCms('Gói VPN', targetLang);
  const rawVi = String(pkg.vi?.name || pkg.name || 'Gói VPN').trim();
  const direct = pkg[targetLang]?.name ? normalizeTrString(pkg[targetLang].name) : '';
  if (direct) {
    return (targetLang !== 'vi' && hasVi(direct)) ? normalizeTrString(trCms(direct, targetLang)) : direct;
  }
  return normalizeTrString(trCms(rawVi, targetLang));
}

const tx = (s, targetLang = lang) => {
  s = String(s == null ? '' : s);
  if (targetLang === 'vi') return s;
  const norm = normWs(s);
  const cmsHit = trCms(norm, targetLang);
  if (cmsHit && cmsHit !== norm && !/\[\[\d+\]\]/.test(cmsHit)) return cmsHit;
  for (const [k, v] of Object.entries(DICT.vi)) {
    if (normWs(v) === norm && DICT[targetLang]?.[k]) return DICT[targetLang][k];
  }
  return s;
};

function applyGuideHtml(el, targetLang) {
  const u = protectEl(el);
  if (!hasVi(u.text)) return false;
  const tr = lookupGuide(u.text, targetLang);
  if (tr == null || mk(tr) !== mk(u.text)) return false;
  el.innerHTML = u.lead + restoreHtml(tr, u.tags) + u.trail;
  return true;
}
function applyGuideText(n, targetLang) {
  const raw = n.nodeValue, txt = normWs(raw);
  if (!txt || !hasVi(txt)) return;
  const tr = lookupGuide(txt, targetLang);
  if (tr == null || /\[\[\d+\]\]/.test(tr)) return;
  n.nodeValue = raw.match(/^\s*/)[0] + tr + raw.match(/\s*$/)[0];
}
function applyGuideAttr(el, a, targetLang) {
  const v = el.getAttribute(a);
  if (!v || !hasVi(v)) return;
  const tr = lookupGuide(normWs(v), targetLang);
  if (tr != null) el.setAttribute(a, tr);
}
function applyGuideInline(el, targetLang) {
  if (applyGuideHtml(el, targetLang)) return;
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 3) applyGuideText(c, targetLang);
    else if (c.nodeType === 1 && !skipEl(c) && hasVi(c.textContent)) applyGuideInline(c, targetLang);
  }
}
function walkGuideTr(el, targetLang) {
  if (skipEl(el)) return;
  if (isInlineOnly(el)) {
    if (hasVi(el.textContent)) applyGuideInline(el, targetLang);
    return;
  }
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 3) applyGuideText(c, targetLang);
    else if (c.nodeType === 1) walkGuideTr(c, targetLang);
  }
}
function translateGuideTree(root, targetLang = lang) {
  if (!root || root.nodeType !== 1 || targetLang === 'vi' || skipEl(root) || root.closest('[translate="no"]')) return;
  const targets = (root.id === 'guideCategoryList' || root.id === 'guideDetailView' || root.closest('#guideCategoryList, #guideDetailView'))
    ? [root]
    : Array.from(root.querySelectorAll('#guideCategoryList, #guideDetailView'));
  for (const target of targets) {
    if (skipEl(target) || target.closest('[translate="no"]')) continue;
    for (const el of [target, ...target.querySelectorAll('*')]) {
      if (skipEl(el)) continue;
      for (const a of G_ATTRS) if (el.hasAttribute(a)) applyGuideAttr(el, a, targetLang);
    }
    walkGuideTr(target, targetLang);
  }
}
async function applyGuideLangSafe(val) {
  if (val !== 'vi') {
    await TR_READY;
    if (!Object.keys(TR[val] || {}).length) await fetchTR();
  }
  if (val !== lang) return;
  if (val !== 'vi') {
    translateGuideTree($('guideCategoryList'), val);
    translateGuideTree($('guideDetailView'), val);
  }
}
/* ===== HẾT I18N TẦNG 2 ===== */

let pkgs = [{
  id: 't1',
  category: ['cycle', 'travel'],
  vi: { name: 'Gói 1 tháng', price: '60,000VND' },
  en: { name: '1 Month', price: '¥15.5' },
  zh: { name: '1个月', price: '¥15.5' },
  vnd: 60000,
  cny: 15.5,
  data: '100GB',
  dev: 1,
  time: 1,
  tag: { vi: '🔥 BÁN CHẠY', en: '🔥 BEST SELLER', zh: '🔥热销' },
  tag2: { vi: '✈️ Du lịch', en: '✈️ Travel', zh: '✈️ 旅游' }
}, {
  id: 't2',
  category: ['cycle', 'travel'],
  vi: { name: 'Gói 1 tháng', price: '70,000VND' },
  en: { name: '1 Month', price: '¥18' },
  zh: { name: '1个月', price: '¥18' },
  vnd: 70000,
  cny: 18,
  data: '500GB',
  dev: 3,
  time: 1,
  tag: { vi: '🔥 BÁN CHẠY', en: '🔥 BEST SELLER', zh: '🔥热销' },
  tag2: { vi: '✈️ Du lịch', en: '✈️ Travel', zh: '✈️ 旅游' }
}, {
  id: 'c1',
  category: ['cycle', 'travel'],
  vi: { name: 'Gói 1 tháng', price: '80,000VND' },
  en: { name: '1 Month', price: '¥20.5' },
  zh: { name: '1个月', price: '¥20.5' },
  vnd: 80000,
  cny: 20.5,
  data: '1000GB',
  dev: 'unlimited',
  time: 1,
  tag: { vi: '🔥 BÁN CHẠY', en: '🔥 BEST SELLER', zh: '🔥热销' },
  tag2: { vi: '✈️ Du lịch', en: '✈️ Travel', zh: '✈️ 旅游' }
}, {
  id: 'c2',
  category: ['cycle'],
  vi: { name: 'Gói Cao Cấp', price: '200,000VND' },
  en: { name: 'Premium', price: '¥50' },
  zh: { name: '高级套餐', price: '¥50' },
  vnd: 200000,
  cny: 50,
  data: '3000GB',
  dev: 'unlimited',
  time: 1
}, {
  id: 'c3',
  category: ['cycle'],
  vi: { name: 'Gói 1 Năm', price: '799,000VND' },
  en: { name: '1 Year', price: '¥199' },
  zh: { name: '包年', price: '¥199' },
  vnd: 799000,
  cny: 199,
  data: '300GB/tháng',
  dev: 'unlimited',
  time: 12,
  tag: { vi: 'Khuyên dùng', en: 'Recommended', zh: '推荐' }
}, {
  id: 'd1',
  category: ['usage'],
  vi: { name: 'Không Giới Hạn', price: '200,000VND' },
  en: { name: 'Unlimited', price: '¥52' },
  zh: { name: '不限时', price: '¥52' },
  vnd: 200000,
  cny: 52,
  data: '200GB',
  dev: 'unlimited',
  time: 'lifetime'
}, {
  id: 'd2',
  category: ['usage'],
  vi: { name: 'Không Giới Hạn', price: '399,000VND' },
  en: { name: 'Unlimited', price: '¥102' },
  zh: { name: '不限时', price: '¥102' },
  vnd: 399000,
  cny: 102,
  data: '1000GB',
  dev: 'unlimited',
  time: 'lifetime'
}, {
  id: 'd3',
  category: ['usage'],
  vi: { name: 'Không Giới Hạn', price: '999,000VND' },
  en: { name: 'Unlimited', price: '¥256' },
  zh: { name: '不限时', price: '¥256' },
  vnd: 999000,
  cny: 256,
  data: '5000GB',
  dev: 'unlimited',
  time: 'lifetime'
}, {
  id: 'custom',
  isCustom: true,
  category: ['travel', 'cycle', 'usage'],
  vi: { name: 'Gói Tùy Chọn', price: 'Liên hệ Admin' },
  en: { name: 'Custom', price: 'Contact Admin' },
  zh: { name: '自定义', price: '联系管理员' },
  vnd: 0,
  cny: 0,
  data: '100GB - 100,000GB',
  dev: 'custom',
  time: 1
}];
// Đồng bộ tức thì 0ms: Nạp ngay từ Cache LocalStorage khi tải trang
try {
  const cachedPkgsRaw = localStorage.getItem('vpn_dynamic_pkgs_cache');
  if (cachedPkgsRaw) {
    const parsedPkgs = JSON.parse(cachedPkgsRaw);
    if (Array.isArray(parsedPkgs) && parsedPkgs.length) pkgs = parsedPkgs;
  }
} catch (e) {}

const DOCK_DEFAULT = [
  ['https://www.facebook.com/', 'bg-fb', 'fab fa-facebook-f', 'Facebook'],
  ['https://messenger.com/', 'bg-mess', 'fab fa-facebook-messenger', 'Messenger'],
  ['https://telegram.org/', 'bg-tele', 'fab fa-telegram-plane', 'Telegram'],
  ['https://whatsapp.com/', 'bg-wa', 'fab fa-whatsapp', 'WhatsApp'],
  ['https://discord.com/', 'bg-discord', 'fab fa-discord', 'Discord'],
  ['https://tiktok.com/', 'bg-tiktok', 'fab fa-tiktok', 'TikTok'],
  ['https://instagram.com/', 'bg-insta', 'fab fa-instagram', 'Instagram'],
  ['https://twitter.com/', 'bg-x', 'fab fa-x-twitter', 'X'],
  ['https://threads.net/', 'bg-threads', 'fab fa-threads', 'Threads'],
  ['https://youtube.com/', 'bg-youtube', 'fab fa-youtube', 'YouTube'],
  ['https://reddit.com/', 'bg-reddit', 'fab fa-reddit-alien', 'Reddit'],
  ['https://soundcloud.com/', 'bg-sc', 'fab fa-soundcloud', 'SoundCloud'],
  ['https://locket.camera/', 'bg-locket', 'fas fa-heart', 'Locket'],
  ['https://netflix.com/', 'bg-netflix', 'IMG', 'Netflix'],
  ['https://spotify.com/', 'bg-spotify', 'fab fa-spotify', 'Spotify']
];
const DOCK_NF = 'https://images.ctfassets.net/4cd45et68cgf/Rx83JoRDMkYNlMC9MKzcB/2b14d5a59fc3937afd3f03191e19502d/Netflix-Symbol.png?w=700&h=456';
function renderDock() {
  const mq = $('dockMarquee');
  if (!mq) return;
  const custom = (Array.isArray(cfgCache.dock) ? cfgCache.dock : []);
  const list = [...DOCK_DEFAULT, ...custom];
  const buildDockNode = (it, isClone) => {
    const rawUrl = String((it.url !== undefined ? it.url : it[0]) || '').trim();
    const hasLink = /^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('/');
    const hasImg = !!it.img;
    const cls = it.cls || it[1] || (hasImg ? 'bg-white dark:bg-slate-800' : (it.bg ? '' : 'bg-fb'));
    const ic = it.icon || it[2] || 'fas fa-star';
    const img = it.img || (ic === 'IMG' ? DOCK_NF : '');
    const bgStyle = it.bg ? ` style="background:${esc(it.bg)}"` : '';
    const label = String(it.name || it[3] || (ic === 'IMG' ? 'Netflix' : 'App')).trim();
    const inner = img
      ? `<img src="${esc(img)}" alt="${isClone ? '' : esc('Icon ' + label)}" width="46" height="46" loading="lazy" class="w-full h-full object-cover">`
      : `<i class="${esc(ic)}" aria-hidden="true"></i>`;
    if (isClone) {
      return `<div class="dock-icon ${esc(cls)}" aria-hidden="true"${bgStyle}>${inner}</div>`;
    }
    if (!hasLink) {
      return `<span class="dock-icon ${esc(cls)}" aria-label="${esc(label)}" title="${esc(label)}"${bgStyle}>${inner}</span>`;
    }
    return `<a href="${esc(rawUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(label)}" title="${esc(label)}" class="dock-icon ${esc(cls)}"${bgStyle}>${inner}</a>`;
  };
  const primary = list.map(it => buildDockNode(it, false)).join('');
  const clone = list.map(it => buildDockNode(it, true)).join('');
  mq.innerHTML = primary + clone + clone + clone;
  setupDockDrag();
}

function setupDockDrag() {
  // Đã chuyển sang CSS Marquee tự nhiên, giải phóng hoàn toàn sự kiện kéo chuột
}

// ---------- Hướng dẫn cài đặt: Định danh hoàn toàn bằng Slug (xóa sạch tàn dư ID) ----------
const DEF_TABS = [{
  id: 'android',
  name: 'Android',
  ic: 'fab fa-android',
  col: 'text-green-500'
}, {
  id: 'windows',
  name: 'Windows',
  ic: 'fab fa-windows',
  col: 'text-blue-500'
}, {
  id: 'macos',
  name: 'MacOS',
  ic: 'fab fa-apple',
  col: 'text-slate-800'
}, {
  id: 'ios',
  name: 'iOS',
  ic: 'fab fa-app-store-ios',
  col: 'text-blue-400'
}];
const INDEX_SUBTAB_STORAGE_KEY = 'vpn_index_subtabs';
function loadIndexSubState() {
  try {
    const raw = JSON.parse(localStorage.getItem(INDEX_SUBTAB_STORAGE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}
function getIndexSubState(key, fallback) {
  const st = loadIndexSubState();
  return typeof st[key] === 'string' && st[key] ? st[key] : fallback;
}
function saveIndexSubState(key, val) {
  if (!key || !val) return;
  try {
    const st = loadIndexSubState();
    st[key] = String(val);
    localStorage.setItem(INDEX_SUBTAB_STORAGE_KEY, JSON.stringify(st));
  } catch (e) {}
}

let curGuide = getIndexSubState('guideCat', 'android'), curGuideSlug = '';
const toSlug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'bai-viet';
const guideTabList = () => {
  const t = cfgCache.guides && cfgCache.guides._tabs;
  return Array.isArray(t) && t.length ? t : DEF_TABS;
};
function shortcodeToBlocks(t) {
  return String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^\[(HEADER|SUB|STEP|NOTE|BTN|IMG|TOC)\]\s*(.*)$/i);
    if (!m) return { t: 'text', x: l };
    const T = m[1].toLowerCase();
    if (T === 'btn') {
      const p = m[2].split('|');
      return {
        t: 'btn',
        x: (p[0] || '').trim(),
        u: (p[1] || '').trim()
      };
    }
    if (T === 'img') return { t: 'img', u: m[2].trim(), x: '' };
    return { t: T, x: m[2] };
  });
}
const normGuide = g => Array.isArray(g) ? g : shortcodeToBlocks(g);
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '#';
const bAlign = b => b.al === 'c' ? 'center' : b.al === 'r' ? 'right' : 'left';
const bText = b => esc(b.x).replace(/\n/g, '<br>');

// Danh sách bài viết: Sử dụng slug, xóa sạch tàn dư _legacy
function guideArts(tabId) {
  const a = cfgCache.guides && cfgCache.guides._articles && cfgCache.guides._articles[tabId];
  if (Array.isArray(a) && a.length) return a.map(x => ({ ...x, slug: x.slug || toSlug(x.name || 'bai-viet') }));
  const bl = normGuide(cfgCache.guides && cfgCache.guides[tabId]);
  return bl.length ? [{ slug: toSlug(tabId), name: '', blocks: bl }] : [];
}
function findArt(tabId, slug) {
  const list = guideArts(tabId);
  const s = String(slug || '').toLowerCase();
  return list.find(a => String(a.slug || toSlug(a.name || '')).toLowerCase() === s) || list[0] || null;
}
function findArtByName(tabId, name) {
  return guideArts(tabId).find(a => String(a.name || '') === String(name || '')) || null;
}

function lockBodyScroll() {
  document.body.style.overflow = 'hidden';
}
function unlockBodyScroll() {
  const anyOpen = ['qrSubModal', 'guideAuthModal', 'wechatModal', 'emailVerifyModal', 'appImportModal', 'pwaInstallGuideModal'].some(id => {
    const el = $(id);
    return el && !el.classList.contains('hidden');
  }) || document.querySelector('.lb-overlay-active');
  if (!anyOpen) document.body.style.overflow = '';
}
function openWechatModal() {
  const m = $('wechatModal');
  if (!m) return;
  m.classList.remove('hidden');
  lockBodyScroll();
  pushOverlayState('wechat');
}
function closeWechatModal(fromPop) {
  const m = $('wechatModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'wechat') history.back();
}
function toggleMobileFab(force) {
  const menu = $('mobileFabMenu'), ic = $('mobileFabIcon');
  if (!menu) return;
  const open = typeof force === 'boolean' ? force : menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !open);
  menu.classList.toggle('flex', open);
  if (ic) ic.className = open ? 'fas fa-times' : 'fas fa-headset';
}
document.addEventListener('click', e => {
  const fs = $('floatingSocials'), mfw = $('mobileFabWrapper'), lmM = $('langMenuMobile'), lmD = $('langMenuDesktop');
  if ((!fs || !fs.contains(e.target)) && (!mfw || !mfw.contains(e.target))) toggleMobileFab(false);
  if (lmM && !lmM.parentElement.contains(e.target)) lmM.classList.add('hidden');
  if (lmD && !lmD.parentElement.contains(e.target)) lmD.classList.add('hidden');
});
const LANG_META = {
  vi: { flag: 'https://flagcdn.com/w40/vn.png', full: 'Tiếng Việt' },
  en: { flag: 'https://flagcdn.com/w40/gb.png', full: 'English' },
  zh: { flag: 'https://flagcdn.com/w40/cn.png', full: '中文' }
};
function paintLangButtons(val) {
  const m = LANG_META[val] || LANG_META.vi;
  const bm = $('langBtnMobile'), bd = $('langBtnDesktop');
  if (bm) bm.innerHTML = `<img src="${m.flag}" class="w-4 h-3 object-cover rounded-[2px] shadow-sm"><i class="fas fa-chevron-down text-[9px] opacity-70 ml-0.5"></i>`;
  if (bd) bd.innerHTML = `<img src="${m.flag}" class="w-5 h-3.5 object-cover rounded-[2px] shadow-sm"><span class="hidden xl:inline">${m.full}</span><i class="fas fa-chevron-down text-[10px] opacity-70 ml-0.5"></i>`;
}
function toggleLangMenu(kind, ev) {
  if (ev) ev.stopPropagation();
  const isMob = kind === 'mobile';
  const el = $(isMob ? 'langMenuMobile' : 'langMenuDesktop');
  const other = $(isMob ? 'langMenuDesktop' : 'langMenuMobile');
  if (other) other.classList.add('hidden');
  if (el) el.classList.toggle('hidden');
}
function pickLangOption(val) {
  $('langMenuMobile')?.classList.add('hidden');
  $('langMenuDesktop')?.classList.add('hidden');
  changeLanguage(val);
}

function videoEmbed(u) {
  u = String(u || '');
  let m;
  if (m = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{6,})/)) return `<div style="position:relative;width:100%;max-width:600px;margin:0 auto;aspect-ratio:16/9"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}?rel=0" referrerpolicy="strict-origin-when-cross-origin" title="Video" style="position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.12)" allowfullscreen loading="lazy"></iframe></div>`;
  if (m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/)) return `<div style="position:relative;width:100%;max-width:600px;margin:0 auto;aspect-ratio:16/9"><iframe src="https://player.vimeo.com/video/${m[1]}" style="position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.12)" allowfullscreen loading="lazy"></iframe></div>`;
  if (/^https?:\/\//i.test(u)) return `<div style="width:100%;max-width:600px;margin:0 auto;"><video src="${esc(u)}" controls playsinline class="w-full max-h-[420px] rounded-xl bg-black shadow-md"></video></div>`;
  return `<div class="p-3 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-400 text-center text-xs">${esc(t('guide_video_not_ready', lang))}</div>`;
}
let lightboxScrollY = 0;
function openLightbox(u) {
  lightboxScrollY = window.scrollY;
  const d = document.createElement('div');
  d.className = 'lb-overlay-active fixed inset-0 bg-black/90 z-[99950] flex items-center justify-center p-4 backdrop-blur-sm';
  lockBodyScroll();
  const closeLb = () => {
    if (!d.isConnected) return;
    d.remove();
    document.removeEventListener('keydown', onKey);
    unlockBodyScroll();
    window.scrollTo(0, lightboxScrollY);
  };
  const onKey = e => {
    if (e.key === 'Escape') closeLb();
  };
  document.addEventListener('keydown', onKey);
  d.__closeLb = closeLb;
  d.innerHTML = `<button type="button" title="${esc(t('close', lang))}" class="fixed top-4 right-4 z-[99960] w-10 h-10 rounded-full bg-slate-900/80 hover:bg-red-600 text-white border-2 border-white/30 flex items-center justify-center text-lg font-bold shadow-lg transition"><i class="fas fa-xmark"></i></button><img src="${esc(u)}" class="max-w-[92vw] max-h-[88vh] rounded-xl shadow-2xl object-contain" onclick="event.stopPropagation()">`;
  d.onclick = closeLb;
  d.querySelector('button').onclick = e => {
    e.stopPropagation();
    closeLb();
  };
  document.body.appendChild(d);
}

// Khớp 100% ký tự với nội dung 1 khối trong CÙNG bài viết (giống cơ chế của Admin)
const ANCH = new Set(['header', 'sub', 'step', 'note', 'text', 'btn', 'img', 'video']);
const findTarget = (bl, text) => {
  const s = String(text ?? '');
  if (s === '') return -1;
  return bl.findIndex(x => ANCH.has(x.t) && String(x.x ?? '') === s);
};

function renderBlocks(bl, gid) {
  let n = 1, h = '';
  const g = gid || 'g';
  bl.forEach((b, idx) => {
    const al = bAlign(b), aid = `g-${g}-${idx}`;
    const getSz = (def) => b.sz === 's' ? 'text-sm' : b.sz === 'm' ? 'text-base' : b.sz === 'xl' ? 'text-2xl md:text-3xl' : b.sz === 'l' ? 'text-lg md:text-xl' : def;
    const fw = b.b ? 'font-black' : 'font-medium';
    const it = b.i ? 'italic' : '';
    const ul = b.ul ? `underline decoration-2 ${b.ul==='red'?'decoration-red-500':'decoration-slate-800 dark:decoration-slate-200'} underline-offset-4` : '';
    const txtCls = `${getSz('text-lg md:text-xl')} ${fw} ${it} ${ul}`;

    if (b.t === 'header') {
      n = 1;
      h += `<div id="${aid}" class="mb-3 scroll-mt-24 text-${al}"><div class="inline-block bg-gradient-to-r from-indigo-500 to-purple-500 text-white px-4 py-2 rounded-lg ${getSz('text-2xl md:text-3xl')} font-extrabold shadow-md ${it} ${ul}"><i class="fas fa-star mr-2"></i>${bText(b)}</div></div>`;
    }
    else if (b.t === 'sub') {
      h += `<div id="${aid}" class="my-4 scroll-mt-24 text-${al}"><div class="inline-block bg-indigo-50 dark:bg-indigo-900/30 border-l-4 border-indigo-600 dark:border-indigo-500 px-3 py-1.5 rounded text-indigo-800 dark:text-indigo-300 ${txtCls}">${bText(b)}</div></div>`;
    }
    else if (b.t === 'step') {
      const lb = (b.n !== undefined && String(b.n).trim() !== '') ? esc(b.n) : n++;
      const jc = al === 'center' ? 'justify-center' : al === 'right' ? 'justify-end' : 'justify-start';
      h += `<div id="${aid}" class="flex gap-2 mb-2.5 items-start scroll-mt-24 ${jc}"><span class="bg-indigo-600 text-white min-w-[20px] h-[20px] px-1.5 flex items-center justify-center rounded-full text-[11px] font-bold shrink-0 mt-1">${lb}</span><p class="m-0 text-slate-700 dark:text-slate-300 leading-relaxed text-${al} ${txtCls}">${bText(b)}</p></div>`;
    }
    else if (b.t === 'note') {
      // Khung Note đổi màu linh hoạt: Vàng (amber), Đỏ (red), Xanh (blue), Tím (purple), Xanh lá (green)
      const theme = b.theme || 'amber';
      const themeStyles = {
        amber: 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/60 border-l-amber-500 text-amber-900 dark:text-amber-200',
        red: 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-700/60 border-l-red-500 text-red-900 dark:text-red-200',
        blue: 'bg-blue-50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-700/60 border-l-blue-500 text-blue-900 dark:text-blue-200',
        purple: 'bg-purple-50 dark:bg-purple-950/30 border-purple-300 dark:border-purple-700/60 border-l-purple-500 text-purple-900 dark:text-purple-200',
        green: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/60 border-l-emerald-500 text-emerald-900 dark:text-emerald-200'
      };
      const noteIcon = theme === 'red' ? t('guide_note_red', lang) : theme === 'blue' ? t('guide_note_blue', lang) : theme === 'purple' ? t('guide_note_purple', lang) : theme === 'green' ? t('guide_note_green', lang) : t('guide_note_warn', lang);
      h += `<div id="${aid}" class="my-3 scroll-mt-24 text-${al}"><div class="inline-block max-w-full ${themeStyles[theme] || themeStyles.amber} border border-l-4 px-4 py-2.5 rounded-xl text-left shadow-sm"><p class="m-0 leading-relaxed ${txtCls}"><b>${noteIcon}</b> ${bText(b)}</p></div></div>`;
    }
    else if (b.t === 'toc') {
      const items = bl.map((x, i) => ({ x, i })).filter(o => o.x.t === 'header' || o.x.t === 'sub');
      const listHtml = items.map(o => `<a href="#g-${esc(g)}-${o.i}" data-guide-action="scroll" data-guide-id="g-${esc(g)}-${o.i}" class="block cursor-pointer py-1 text-sm hover:text-indigo-500 dark:hover:text-white transition ${o.x.t === 'sub' ? 'pl-4 text-slate-600 dark:text-zinc-300 font-semibold' : 'text-indigo-800 dark:text-white font-extrabold'}"><i class="fas fa-angle-right mr-1.5 text-indigo-400"></i>${esc(o.x.x)}</a>`).join('') || `<span class="text-xs text-slate-400">${esc(t('guide_toc_empty', lang))}</span>`;
      h += buildQuickTocCard(b.x || t('guide_toc_default', lang), listHtml);
    }
    else if (b.t === 'btn') {
      const mt = Number(b.mt ?? 12), mb = Number(b.mb ?? 12), ml = Number(b.ml ?? 0), mr = Number(b.mr ?? 0);
      h += `<div id="${aid}" class="scroll-mt-24 text-${al}" style="margin:${mt}px ${mr}px ${mb}px ${ml}px"><a href="${esc(safeUrl(b.u))}" target="_blank" rel="noopener" class="inline-block bg-gradient-to-br from-purple-500 to-indigo-600 text-white px-6 py-3 rounded-xl font-bold shadow-md hover:scale-105 transition"><i class="fas fa-download mr-2"></i>${esc(b.x || t('guide_btn_download', lang))}</a></div>`;
    }
    else if (b.t === 'img') {
      // Ảnh luôn căn giữa màn hình, có caption bên dưới, click là zoom to, click cái nữa là đóng
      h += `<div id="${aid}" class="my-4 scroll-mt-24 text-center">
     <div class="inline-block max-w-full">
       <img src="${esc(safeUrl(b.u))}" referrerpolicy="no-referrer" loading="lazy" title="${esc(t('guide_img_zoom_title', lang))}" class="max-h-[380px] w-auto max-w-full object-contain rounded-2xl border border-slate-200 dark:border-slate-700 shadow-md cursor-zoom-in transition-transform duration-200 hover:scale-[1.01] mx-auto" />
       ${String(b.x||'').trim()!==''?`<div class="text-center text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-2 font-medium italic">${bText(b)}</div>`:''}
     </div>
   </div>`;
    }
    else if (b.t === 'video') {
      // Video căn giữa màn hình, có caption bên dưới
      h += `<div id="${aid}" class="my-4 scroll-mt-24 text-center">
     <div class="inline-block w-full max-w-2xl mx-auto">
       ${videoEmbed(b.u)}
       ${String(b.x||'').trim()!==''?`<div class="text-center text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-2 font-medium italic">${bText(b)}</div>`:''}
     </div>
   </div>`;
    }
    else if (b.t === 'qlink') {
      const ti = findTarget(bl, b.target);
      h += `<div class="my-2 text-${al}"><a ${ti>=0?`href="#g-${esc(g)}-${ti}" data-guide-action="scroll" data-guide-id="g-${esc(g)}-${ti}"`:''} class="word-link text-base ${ti>=0?'cursor-pointer':'cursor-not-allowed opacity-50'}">${esc(b.x || t('guide_link_quick', lang))}</a></div>`;
    }
    else if (b.t === 'qtab') {
      h += `<div class="my-2 text-${al}"><a href="#" data-guide-action="gototab" data-guide-tab="${esc(b.tab||'')}" data-guide-art="${esc(b.art||'')}" data-guide-target="${esc(b.target||'')}" class="word-link text-base cursor-pointer">${esc(b.x || t('guide_link_tab', lang))}</a></div>`;
    }
    else if (b.t === 'qart') {
      h += `<div class="my-2 text-${al}"><a href="#" data-guide-action="gotoart" data-guide-tab="${esc(b.tab||'')}" data-guide-art="${esc(b.art||'')}" class="word-link text-base cursor-pointer">${esc(b.x || t('guide_link_article', lang))}</a></div>`;
    }
    else if (b.t === 'spacer') h += `<div style="height:${Math.max(4,Math.min(200,parseInt(b.h)||16))}px"></div>`;
    else if (b.t === 'divider') h += `<hr class="border-0 border-t border-slate-200 dark:border-slate-700 my-4">`;
    else {
      h += `<p id="${aid}" class="m-0 mb-2.5 scroll-mt-24 text-slate-700 dark:text-slate-300 text-${al} ${txtCls}">${bText(b)}</p>`;
    }
  });
  return h;
}
function guideScroll(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderGuideCategories() {
  const container = $('guideCategoriesContainer');
  if (!container) return;
  const tabs = guideTabList();
  const hasDynamicGuides = Boolean(cfgCache && cfgCache.guides && ((cfgCache.guides._articles && Object.keys(cfgCache.guides._articles).length) || Object.keys(cfgCache.guides).length));
  if (!hasDynamicGuides && container.innerHTML.trim() && container.dataset.clientRendered !== '1') {
    return;
  }

  let html = '';
  tabs.forEach(tab => {
    const arts = [...guideArts(tab.id)].sort((a, b) => (b.updated || 0) - (a.updated || 0));
    if (!arts.length) return;
    const catName = trCms(tab.name, lang);
    const loc = lang === 'zh' ? 'zh-CN' : (lang === 'en' ? 'en-US' : 'vi-VN');

    html += `<div class="mb-8 last:mb-0 scroll-mt-24" id="guide-cat-${esc(tab.id)}">
      <h3 class="text-lg font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
        ${tab.img ? `<img src="${esc(safeUrl(tab.img))}" alt="${esc(catName || 'Icon')}" width="20" height="20" loading="lazy" class="w-5 h-5 rounded object-contain">` : `<i class="${esc(tab.ic || 'fas fa-book')} ${esc(tab.col || 'text-indigo-500')}" aria-hidden="true"></i>`}
        <span>${esc(catName)}</span>
      </h3>
      <div class="flex flex-col gap-3">
        ${arts.map(a => {
          const timeStr = a.updated ? new Date(a.updated).toLocaleDateString(loc) + ' ' + new Date(a.updated).toLocaleTimeString(loc, {hour: '2-digit', minute: '2-digit'}) : t('guide_time_new', lang);
          const sl = a.slug || toSlug(a.name || 'bai-viet');
          const artHref = `${appRoutes.guide}/${encodeURIComponent(tab.id)}/${encodeURIComponent(sl)}`;
          const artTitle = lookupGuide(a.name, lang) || trCms(a.name || t('guide_article_default_name', lang), lang);
          const metaTxt = t('guide_meta_line', lang, { author: a.author || 'Admin', time: timeStr });
          return `
          <a href="${esc(artHref)}" onclick="event.preventDefault();openGuideArticle('${esc(tab.id)}', '${esc(sl)}')" class="cursor-pointer bg-white dark:bg-[#0a0a0a] border-2 border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-2xl p-4 flex items-center justify-between gap-3 transition-transform duration-300 hover:-translate-y-1 shadow-sm">
            <div class="min-w-0">
              <div class="font-extrabold text-sm md:text-base text-slate-800 dark:text-white break-words leading-snug">${esc(artTitle)}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-1" translate="no">${esc(metaTxt)}</div>
            </div>
            <i class="fas fa-chevron-right text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true"></i>
          </a>
          `;
        }).join('')}
      </div>
    </div>`;
  });
  container.dataset.clientRendered = '1';
  container.innerHTML = html || t('guide_empty', lang);
  if (lang !== 'vi') translateGuideTree($('guideCategoryList'), lang);
}

async function openGuideArticle(tabId, slug, skipPush) {
  await loadConfig();
  const tabs = guideTabList();
  let foundTab = tabId, art = null;
  const targetSlug = String(slug || '').toLowerCase();
  if (foundTab) {
    const arts = guideArts(foundTab);
    art = arts.find(a => String(a.slug || toSlug(a.name)).toLowerCase() === targetSlug);
  }
  if (!art) {
    for (const t of tabs) {
      const f = guideArts(t.id).find(a => String(a.slug || toSlug(a.name)).toLowerCase() === targetSlug);
      if (f) {
        foundTab = t.id;
        art = f;
        break;
      }
    }
  }
  if (!art && foundTab) art = guideArts(foundTab)[0];
  if (!art) return;

  curGuide = foundTab;
  saveIndexSubState('guideCat', curGuide);
  curGuideSlug = art.slug || toSlug(art.name);
  if (!skipPush && typeof router !== 'undefined') {
    const targetOid = (oCache && oCache.id) || currentUrlOrderId || '';
    if (targetOid) {
      router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/guide/${encodeURIComponent(curGuide)}/${encodeURIComponent(curGuideSlug)}`);
    } else {
      router.navigate(`${appRoutes.guide}/${encodeURIComponent(curGuide)}/${encodeURIComponent(curGuideSlug)}`);
    }
  }

  $('guideCategoryList').classList.add('hidden');
  $('guideDetailView').classList.remove('hidden');
  syncActivePageH1('guideDetailTitle');
  const displayArtName = lookupGuide(art.name, lang) || trCms(art.name || t('guide_article_default_name', lang), lang);
  $('guideDetailTitle').innerText = displayArtName;
  const excerpt = typeof extractGuideExcerpt === 'function' ? extractGuideExcerpt(art, 150) : '';
  const artTitle = t('seo_guide_art_title', lang, { name: displayArtName || t('guide_default_title', lang) });
  const artDesc = excerpt || t('seo_guide_art_desc', lang, { name: displayArtName || t('guide_default_title', lang), dev: curGuide || 'device' });
  const artCanonical = `${appRoutes.guide}/${curGuide}/${curGuideSlug}`;
  updatePageSeoMeta({
    title: artTitle,
    description: artDesc,
    canonicalPath: artCanonical,
    robots: oCache ? 'noindex, nofollow' : 'index, follow',
    ogType: 'article'
  });
  const loc = lang === 'zh' ? 'zh-CN' : (lang === 'en' ? 'en-US' : 'vi-VN');
  const timeStr = art.updated ? new Date(art.updated).toLocaleDateString(loc) + ' ' + new Date(art.updated).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : t('guide_time_new', lang);
  $('guideDetailMeta').innerText = t('guide_meta_line', lang, { author: art.author || 'Admin', time: timeStr });

  if (art.watermark && art.watermark.trim()) {
    const wmEl = $('guideDetailWatermark');
    wmEl.classList.remove('hidden');
    const wmOpacityVal = (Number(art.wmOpacity) || 12) / 100;
    const wmRaw = art.watermark.trim(), wmW = Math.max(240, wmRaw.length * 15 + 90);
    const wmSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='${wmW}' height='170'><text x='${wmW/2}' y='85' text-anchor='middle' dominant-baseline='middle' transform='rotate(-30 ${wmW/2} 85)' font-family='Arial,sans-serif' font-size='24' font-weight='800' fill='#64748b' fill-opacity='${wmOpacityVal}'>${esc(wmRaw)}</text></svg>`;
    wmEl.innerHTML = '';
    wmEl.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(wmSvg)}")`;
    wmEl.style.backgroundRepeat = 'repeat';
  } else {
    $('guideDetailWatermark').classList.add('hidden');
    $('guideDetailWatermark').innerHTML = '';
    $('guideDetailWatermark').style.backgroundImage = 'none';
  }

  let mainBody = (typeof art.html === 'string' && art.html.trim() !== '') ? renderRichGuideHtml(art.html, art.showToc !== false, `${foundTab}-${curGuideSlug}`) : (art.blocks && art.blocks.length ? renderBlocks(art.blocks, `${foundTab}-${curGuideSlug}`) : t('guide_empty', lang));

  // 1. Render FAQ riêng của bài viết (hiển thị khi có câu hỏi và showFaqs không bị tắt)
  let faqBlockHtml = '';
  const hasFaqs = Array.isArray(art.faqs) && art.faqs.some(f => (f.q && f.q.trim()) || (f.a && f.a.trim()));
  if (hasFaqs && art.showFaqs !== false) {
    const validFaqs = art.faqs.filter(f => (f.q && f.q.trim()) || (f.a && f.a.trim()));
    faqBlockHtml = `
      <div class="mt-8 pt-6 border-t border-slate-200 dark:border-white/10">
        <h3 class="text-base font-extrabold text-slate-800 dark:text-white mb-3 flex items-center gap-2">
          <i class="fas fa-circle-question text-indigo-500"></i><span>${esc(t('guide_article_faqs_title', lang))}</span>
        </h3>
        <div class="space-y-2">
          ${validFaqs.map(f => `
            <details class="bg-slate-50 dark:bg-black/50 border border-slate-200 dark:border-white/10 rounded-xl p-3.5 group cursor-pointer">
              <summary class="font-bold text-xs md:text-sm text-indigo-700 dark:text-indigo-300 flex justify-between items-center select-none">
                <span>${esc(trCms(f.q, lang))}</span>
                <i class="fas fa-chevron-down text-slate-400 group-open:rotate-180 transition-transform"></i>
              </summary>
              <p class="text-xs text-slate-600 dark:text-slate-300 mt-2 font-medium leading-relaxed">${esc(trCms(f.a, lang))}</p>
            </details>
          `).join('')}
        </div>
      </div>
    `;
  }

  // 2. Render Mục bài viết liên quan khác (hiển thị dạng thẻ bài báo 1 cột kèm mô tả ngắn)
  let relBlockHtml = '';
  const hasRelated = Array.isArray(art.relatedArts) && art.relatedArts.length > 0;
  if (hasRelated && art.showRelated !== false) {
    const tabs = guideTabList();
    const otherEntries = tabs.flatMap(tb => guideArts(tb.id).map(item => ({ item, tabName: tb.name }))).filter(({ item }) => {
      const curSlug = String(item.slug || toSlug(item.name)).toLowerCase();
      return art.relatedArts.some(r => String(toSlug(r)).toLowerCase() === curSlug);
    });
    if (otherEntries.length) {
      relBlockHtml = buildRelatedArticlesHtml(otherEntries);
    }
  }

  $('guideText').innerHTML = mainBody + faqBlockHtml + relBlockHtml;
  if (lang !== 'vi') translateGuideTree($('guideDetailView'), lang);
  if (!skipPush) {
    if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else {
      $('view-portal').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

function extractGuideExcerpt(art, maxLen = 155) {
  if (!art || typeof art !== 'object') return '';
  let text = '';
  const rawHtml = typeof art.html === 'string' ? art.html.trim() : '';
  if (rawHtml && typeof document !== 'undefined') {
    const box = document.createElement('div');
    box.innerHTML = typeof DOMPurify?.sanitize === 'function' ? DOMPurify.sanitize(rawHtml, GUIDE_PURIFY_CONFIG) : rawHtml;
    const bodyTexts = Array.from(box.querySelectorAll('p, li, blockquote'))
      .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    text = bodyTexts[0] || (box.textContent || '').replace(/\s+/g, ' ').trim();
  } else if (Array.isArray(art.blocks) && art.blocks.length) {
    text = art.blocks
      .map(b => String(b?.text || b?.html || '').replace(/<[^>]+>/g, ' '))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (!text) return '';
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced).trim() + '...';
}

function buildRelatedArticlesHtml(entries) {
  if (!Array.isArray(entries) || !entries.length) return '';
  return `
    <div class="mt-8 pt-6 border-t border-slate-200 dark:border-white/10">
      <h4 class="text-sm md:text-base font-extrabold text-slate-800 dark:text-slate-100 mb-3.5 flex items-center gap-2">
        <i class="fas fa-newspaper text-indigo-500" aria-hidden="true"></i>
        <span>${esc(t('guide_related_title', lang))}</span>
      </h4>
      <div class="flex flex-col gap-3">
        ${entries.map(({ item, tabName }) => {
          const slug = item.slug || toSlug(item.name);
          const excerpt = extractGuideExcerpt(item, 155);
          const dispTab = trCms(tabName || '', lang);
          const dispName = trCms(item.name || item.slug, lang);
          return `
            <div role="button" tabindex="0" data-guide-action="openart" data-guide-slug="${esc(slug)}" class="group cursor-pointer bg-slate-50/90 dark:bg-[#111217] border border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-2xl p-4 flex items-center justify-between gap-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md shadow-xs">
              <div class="min-w-0 flex-1 space-y-1">
                ${dispTab ? `<div class="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">${esc(dispTab)}</div>` : ''}
                <div class="text-sm md:text-[15px] font-extrabold text-slate-800 dark:text-white leading-snug break-words group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">${esc(dispName)}</div>
                ${excerpt ? `<p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 font-medium m-0">${esc(excerpt)}</p>` : ''}
              </div>
              <span class="w-8 h-8 rounded-xl bg-white dark:bg-black/60 border border-slate-200 dark:border-white/10 text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 flex items-center justify-center shrink-0 transition-colors">
                <i class="fas fa-arrow-right text-xs" aria-hidden="true"></i>
              </span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function pubScrollToHeadingText(txt) {
  const container = $('guideText');
  if (!container) return;
  for (const el of container.querySelectorAll('h2, h3')) {
    if ((el.textContent || '').trim() === txt.trim()) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
  }
}

function buildQuickTocCard(title, itemsHtml) {
  return `<div class="guide-toc-box bg-[#f8faff] dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 rounded-2xl p-4 md:p-5 mb-5 shadow-sm"><div class="flex items-center justify-between gap-2"><div class="flex items-center gap-2 min-w-0"><i class="fas fa-list-ul text-indigo-600 text-sm shrink-0"></i><span class="font-extrabold text-indigo-700 dark:text-white text-sm md:text-base truncate">${esc(title || t('guide_toc_default', lang))}</span></div><button type="button" data-guide-action="toggle-toc" aria-expanded="true" aria-label="${esc(t('guide_toc_toggle_aria', lang))}" title="${esc(t('guide_toc_toggle_title', lang))}" class="guide-toc-toggle w-7 h-7 min-h-[28px] rounded-lg flex items-center justify-center text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10 transition shrink-0"><i class="fas fa-chevron-up text-xs guide-toc-chevron transition-transform duration-200" aria-hidden="true"></i></button></div><div class="guide-toc-body flex flex-col gap-2 mt-3">${itemsHtml}</div></div>`;
}

const GUIDE_PURIFY_CONFIG = {
  ALLOWED_TAGS: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'a', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'img', 'iframe', 'div', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'details', 'summary'],
  ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'class', 'style', 'id', 'target', 'rel', 'width', 'height', 'allow', 'allowfullscreen', 'frameborder', 'referrerpolicy', 'data-cta', 'data-guide-action', 'data-guide-id', 'data-guide-anchor', 'data-guide-tab', 'data-guide-art', 'data-guide-target', 'data-guide-slug'],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|#|\/)/i
};

function renderRichGuideHtml(rawHtml, showToc, gid) {
  const temp = document.createElement('div');
  const sanitizedHtml = typeof DOMPurify?.sanitize === 'function' ? DOMPurify.sanitize(rawHtml || '', GUIDE_PURIFY_CONFIG) : '';
  temp.innerHTML = sanitizedHtml;
  const headings = [];
  let h2Count = 0, h3Count = 0;
  temp.querySelectorAll('h2, h3').forEach((el, idx) => {
    const txt = (el.textContent || '').trim();
    if (!txt) return;
    const tag = el.tagName.toLowerCase();
    const hid = `toc-${gid}-${idx}`;
    el.id = hid;
    el.style.scrollMarginTop = '90px';
    let numLabel = '';
    if (tag === 'h2') {
      h2Count++;
      h3Count = 0;
      numLabel = `${h2Count}. `;
    }
    else {
      h3Count++;
      numLabel = h2Count > 0 ? `${h2Count}.${h3Count}. ` : `• `;
    }
    const cleanTxt = txt.replace(/^\d+(\.\d+)*\.?\s*/, '');
    headings.push({ id: hid, tag, label: numLabel + cleanTxt });
  });
  temp.querySelectorAll('img').forEach(img => {
    img.classList.add('cursor-zoom-in');
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('loading', 'lazy');
  });
  temp.querySelectorAll('iframe').forEach(ifr => {
    let src = ifr.getAttribute('src') || '';
    if (src.includes('youtube.com') || src.includes('youtu.be')) {
      const ytMatch = src.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/i);
      if (ytMatch && ytMatch[1]) {
        src = `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0`;
        ifr.setAttribute('src', src);
      }
    }
    const isAllowedEmbed = /^https:\/\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com|player\.vimeo\.com)\//i.test(src);
    if (!isAllowedEmbed) {
      ifr.remove();
      return;
    }
    ifr.setAttribute('frameborder', '0');
    ifr.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    ifr.setAttribute('allowfullscreen', 'true');
  });
  temp.querySelectorAll('a').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (!a.getAttribute('data-cta') && !a.classList.contains('guide-cta-btn')) a.classList.add('word-link');
    if (href.startsWith('#anchor:')) {
      let tgTxt = href.slice(8);
      try {
        tgTxt = decodeURIComponent(tgTxt);
      } catch (e) {}
      a.setAttribute('href', '#');
      a.setAttribute('data-guide-action', 'anchor');
      a.setAttribute('data-guide-anchor', tgTxt);
    } else if (href.startsWith('#gototab:')) {
      const parts = href.slice(9).split(':');
      let tb = parts[0] || '', ar = parts[1] || '';
      try {
        tb = decodeURIComponent(tb);
      } catch (e) {}
      try {
        ar = decodeURIComponent(ar);
      } catch (e) {}
      a.setAttribute('href', '#');
      a.setAttribute('data-guide-action', 'gototab');
      a.setAttribute('data-guide-tab', tb);
      a.setAttribute('data-guide-art', ar);
      a.setAttribute('data-guide-target', '');
    } else if (href.startsWith('#gotoart:')) {
      const parts = href.slice(9).split(':');
      let tb = parts[0] || '', ar = parts[1] || '';
      try {
        tb = decodeURIComponent(tb);
      } catch (e) {}
      try {
        ar = decodeURIComponent(ar);
      } catch (e) {}
      a.setAttribute('href', '#');
      a.setAttribute('data-guide-action', 'gotoart');
      a.setAttribute('data-guide-tab', tb);
      a.setAttribute('data-guide-art', ar);
    } else if (/^https?:\/\//i.test(href)) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    }
  });
  let tocHtml = '';
  if (showToc && headings.length > 0) {
    const itemsHtml = headings.map(h => {
      if (h.tag === 'h2') {
        return `<a href="#${esc(h.id)}" data-guide-action="scroll" data-guide-id="${esc(h.id)}" class="cursor-pointer text-indigo-950 dark:text-white hover:text-indigo-600 dark:hover:text-zinc-300 font-black text-xs md:text-sm flex items-start gap-2 leading-relaxed"><span class="text-indigo-600 font-bold text-sm shrink-0">❯</span><span>${esc(h.label)}</span></a>`;
      }
      return `<a href="#${esc(h.id)}" data-guide-action="scroll" data-guide-id="${esc(h.id)}" class="cursor-pointer text-slate-700 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white font-semibold text-xs md:text-[13px] pl-5 flex items-start gap-2 leading-relaxed"><span class="text-indigo-500 font-bold text-xs shrink-0">❯</span><span>${esc(h.label)}</span></a>`;
    }).join('');
    tocHtml = buildQuickTocCard(t('guide_toc_default', lang), itemsHtml);
  }
  return tocHtml + temp.innerHTML;
}

async function closeGuideArticle(skipPush) {
  curGuideSlug = '';
  if (!skipPush && typeof router !== 'undefined') {
    const targetOid = (oCache && oCache.id) || currentUrlOrderId || '';
    if (targetOid) {
      router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/guide/${encodeURIComponent(curGuide || 'android')}`);
    } else {
      router.navigate(`${appRoutes.guide}/${encodeURIComponent(curGuide || 'android')}`);
    }
  }
  await loadConfig();
  renderGuideCategories();
  $('guideDetailView').classList.add('hidden');
  $('guideCategoryList').classList.remove('hidden');
  $('guideText').innerHTML = '';
  if (!skipPush) window.scrollTo({ top: 0, behavior: 'instant' });
}

function showGuide(dev, slug) {
  renderGuideCategories();
  if (dev && slug) {
    openGuideArticle(dev, slug);
  } else {
    $('guideDetailView').classList.add('hidden');
    $('guideCategoryList').classList.remove('hidden');
    syncActivePageH1('guideListHeading');
    const devLabel = dev ? String(dev).toUpperCase() : (lang === 'en' ? 'all devices' : lang === 'zh' ? '多设备' : 'đa thiết bị');
    const guideCanonical = dev ? `${appRoutes.guide}/${encodeURIComponent(dev)}` : appRoutes.guide;
    updatePageSeoMeta({
      title: dev ? t('seo_guide_dev_title', lang, { dev: devLabel }) : t('seo_guide_all_title', lang),
      description: t('seo_guide_desc', lang, { dev: devLabel }),
      canonicalPath: guideCanonical,
      robots: oCache ? 'noindex, nofollow' : 'index, follow'
    });
  }
}

// Quick Tab Link: chuyển sang tab khác (+ chọn đúng bài nếu chỉ định, + cuộn tới mục nếu có)
function pubGoto(tab, slug, target) {
  if (!tab || !guideTabList().some(t => t.id === tab)) return;
  switchPortalTab('p-guide', true);
  if (slug) {
    openGuideArticle(tab, slug);
  } else {
    const arts = guideArts(tab);
    if (arts.length) openGuideArticle(tab, arts[0].slug || toSlug(arts[0].name));
  }
  if (target) {
    const bl = (slug ? findArt(tab, slug) : guideArts(tab)[0])?.blocks || [];
    const i = findTarget(bl, target);
    if (i >= 0) setTimeout(() => guideScroll('g-' + tab + '-' + curGuideSlug + '-' + i), 120);
  }
}
// Quick Article Link: mở đúng bài viết theo tên (khớp 100%), tự tìm đúng tab nếu cần
function pubGotoArt(tab, name) {
  let t = tab, a = findArtByName(t, name);
  if (!a) {
    for (const tt of guideTabList()) {
      const f = findArtByName(tt.id, name);
      if (f) {
        t = tt.id;
        a = f;
        break;
      }
    }
  }
  if (!a) return;
  pubGoto(t, a.slug || toSlug(a.name), '');
}

async function loadConfig() {
  try {
    const r = await fetch(WORKER_URL + '/api/public/config?_t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) {
      cfgCache = await r.json();
      if (typeof cfgCache.isTest === 'boolean') {
        setServerTestMode(cfgCache.isTest);
      }
      if (!Array.isArray(cfgCache.packages) || !cfgCache.packages.length) {
        const pkgRes = await fetch(WORKER_URL + '/api/packages?_t=' + Date.now(), { cache: 'no-store' }).catch(() => null);
        if (pkgRes && pkgRes.ok) {
          try {
            const extra = await pkgRes.json();
            if (extra.flashSale && !cfgCache.flashSale) cfgCache.flashSale = extra.flashSale;
            if (Array.isArray(extra.coupons) && !Array.isArray(cfgCache.coupons)) cfgCache.coupons = extra.coupons;
            if (extra.couponEnabled !== undefined && cfgCache.couponEnabled === undefined) cfgCache.couponEnabled = extra.couponEnabled;
            if (Array.isArray(extra.packages) && extra.packages.length) {
              cfgCache.packages = extra.packages;
            }
          } catch (e) {}
        }
      }
      if (cfgCache.headerDrawer) {
        if (cfgCache.headerDrawer.flashSale && !cfgCache.flashSale) cfgCache.flashSale = cfgCache.headerDrawer.flashSale;
        if (Array.isArray(cfgCache.headerDrawer.coupons) && (!cfgCache.coupons || !cfgCache.coupons.length)) cfgCache.coupons = cfgCache.headerDrawer.coupons;
        if (cfgCache.headerDrawer.couponEnabled !== undefined && cfgCache.couponEnabled === undefined) cfgCache.couponEnabled = cfgCache.headerDrawer.couponEnabled;
      }
      // Single Source of Truth từ Server (không khôi phục mã đã xóa từ localStorage)
      if (!Array.isArray(cfgCache.coupons)) cfgCache.coupons = [];
      if (cfgCache.couponEnabled === undefined) cfgCache.couponEnabled = true;
      renderDock();

      // Đồng bộ trạng thái hiển thị coupon ngay khi loadConfig() hoàn thành
      const cWrap = $('couponBlockWrap');
      if (cWrap) {
        cWrap.classList.toggle('hidden', cfgCache.couponEnabled === false);
      }
      // Nếu có danh sách gói động do Admin cấu hình từ tab Giá gói, thay thế mảng pkgs tĩnh
      if (Array.isArray(cfgCache.packages) && cfgCache.packages.length) {
        const mkTag = (on, val) => (on !== undefined ? (on && val) : val) ? (typeof val === 'object' ? val : { vi: val }) : null;
        pkgs = cfgCache.packages.map(p => {
          return {
            id: p.id,
            hidden: !!p.hidden,
            category: p.category || ['cycle'],
            vi: {
              name: p.vi?.name || p.name || 'Gói VPN',
              price: p.isCustom ? 'Liên hệ Admin' : (p.vnd ? Number(p.vnd).toLocaleString('en-US') + 'VND' : '0VND')
            },
            en: {
              name: p.en?.name || p.name || 'VPN Plan',
              price: p.isCustom ? 'Contact Admin' : ('¥' + (p.cny || 0))
            },
            zh: {
              name: p.zh?.name || p.name || 'VPN套餐',
              price: p.isCustom ? '联系管理员' : ('¥' + (p.cny || 0))
            },
            vnd: Number(p.vnd) || 0,
            cny: Number(p.cny) || 0,
            promo_sticker: p.promo_sticker || '',
            bonus_days: Number(p.bonus_days) || 0,
            bonus_text: p.bonus_text || '',
            data: p.data || '',
            dev: p.dev || 'unlimited',
            time: p.time !== undefined ? p.time : (p.m === 0 ? 'lifetime' : (p.m || 1)),
            isCustom: !!p.isCustom,
            tag1: mkTag(p.tag1On, p.tag1),
            tag: mkTag(p.tag1On, p.tag1),
            tag2: mkTag(p.tag2On, p.tag2),
            tag3: mkTag(p.tag3On, p.tag3),
            tag4: mkTag(p.tag4On, p.tag4),
            features: p.features || ['Băng thông lên đến 3Gbps']
          };
        });
        try {
          localStorage.setItem('vpn_dynamic_pkgs_cache', JSON.stringify(pkgs));
        } catch (e) {}
        renderPackages(currentPackageFilter || 'all');
      }
      if (Array.isArray(cfgCache.faqs) && cfgCache.faqs.length) {
        renderDynamicFaqs(cfgCache.faqs);
      }
      if (cfgCache.routes && typeof cfgCache.routes === 'object') {
        updateAppRoutes(cfgCache.routes);
      }
      renderDynamicFooter(cfgCache.footer && typeof cfgCache.footer === 'object' ? cfgCache.footer : {});
      if (Array.isArray(cfgCache.notices)) {
        noticesCache = cfgCache.notices.filter(n => n && n.hidden !== true);
        updateNoticeBadges();
        if ($('p-notice')?.classList.contains('active')) renderNoticesTab();
      }
      renderTopNoticeBar(cfgCache.headerDrawer || (cfgCache.settings && cfgCache.settings.headerDrawer));
      if (oCache && !isSwitchingPortalOrder && $('view-portal')?.classList.contains('active')) {
        let portalCfgChanged = false;
        if (cfgCache.oneClickImportEnabled !== undefined && oCache.oneClickImportEnabled !== cfgCache.oneClickImportEnabled) {
          oCache.oneClickImportEnabled = cfgCache.oneClickImportEnabled;
          portalCfgChanged = true;
        }
        if (cfgCache.collapseSubSlots !== undefined && oCache.collapseSubSlots !== cfgCache.collapseSubSlots) {
          oCache.collapseSubSlots = cfgCache.collapseSubSlots;
          portalCfgChanged = true;
        }
        if (Array.isArray(cfgCache.collapsedSubSlotList) && JSON.stringify(oCache.collapsedSubSlotList || []) !== JSON.stringify(cfgCache.collapsedSubSlotList)) {
          oCache.collapsedSubSlotList = cfgCache.collapsedSubSlotList;
          portalCfgChanged = true;
        }
        if (portalCfgChanged) updatePortalInfo(oCache);
      }
    }
  } catch (e) {}
}

function footerColsOf(ft) {
  if (Array.isArray(ft.columns)) return ft.columns;
  return [['Dịch vụ', ft.services], ['Hướng dẫn', ft.guides], ['Pháp lý', ft.legal]].filter(x => Array.isArray(x[1]) && x[1].length).map(x => ({ title: x[0], links: x[1] }));
}
function toRelativeAppUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    if (/^https?:\/\//i.test(rawUrl)) {
      const p = new URL(rawUrl);
      if (p.hostname === location.hostname || p.hostname.includes('pages.dev') || p.hostname.includes('vpntrinhhg')) {
        return p.pathname + p.search + p.hash;
      }
      return rawUrl;
    }
    return rawUrl;
  } catch (e) {
    return rawUrl;
  }
}

function footerLinkClick(e, a) {
  const raw = a.getAttribute('data-u') || '';
  const u = toRelativeAppUrl(raw);
  if (/^https?:\/\//i.test(u)) return true;
  e.preventDefault();
  if (u.startsWith('modal:')) {
    showPolicyPage(u.slice(6));
    return false;
  }
  if (u.startsWith('/policy') || u.startsWith(appRoutes.policy)) {
    const parts = u.split('/').filter(Boolean);
    showPolicyPage(parts[1] || 'terms');
    return false;
  }
  router.navigate(u);
  return false;
}
const FOOTER_BADGE_THEMES = {
  emerald: { wrap: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800', dot: 'bg-emerald-500' },
  indigo: { wrap: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800', dot: 'bg-indigo-500' },
  sky: { wrap: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800', dot: 'bg-sky-500' },
  amber: { wrap: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800', dot: 'bg-amber-500' },
  rose: { wrap: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800', dot: 'bg-rose-500' }
};
const FOOTER_SUPPORT_STYLE_CLS = {
  zalo: 'bg-[#0068ff]/10 text-[#0068ff] dark:bg-[#0068ff]/20 dark:text-[#66a3ff] hover:bg-[#0068ff]/20',
  messenger: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 hover:bg-blue-100',
  wechat: 'bg-green-50 text-[#07C160] dark:bg-green-900/30 dark:text-[#20d877] hover:bg-green-100',
  telegram: 'bg-sky-50 text-sky-600 dark:bg-sky-900/30 dark:text-sky-400 hover:bg-sky-100',
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300 hover:bg-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300 hover:bg-emerald-100',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300 hover:bg-amber-100',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300 hover:bg-rose-100',
  slate: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200 hover:bg-slate-200'
};
function wpSafeHref(raw) {
  const s = String(raw || '').trim();
  if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(s)) return s;
  return '';
}

function safeHexColor(v) {
  const s = String(v || '').trim();
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s : '';
}

function isDarkHexColor(hex) {
  const s = safeHexColor(hex).slice(1);
  if (s.length !== 3 && s.length !== 6) return false;
  const full = s.length === 3 ? s.replace(/(.)/g, '$1$1') : s;
  const r = parseInt(full.slice(0, 2), 16), g = parseInt(full.slice(2, 4), 16), b = parseInt(full.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) < 135;
}

function wpRenderSingleLink(l, isSub = false) {
  const raw = String(l.url || '');
  const rel = toRelativeAppUrl(raw);
  const ext = /^https?:\/\//i.test(rel) || !!l.newTab;
  const hrefVal = /^https?:\/\//i.test(rel) ? rel : (rel.startsWith('modal:') ? `${appRoutes.policy}/${rel.slice(6) || 'terms'}` : (wpSafeHref(rel) || '/'));
  const iconHtml = isSub ? '<span class="opacity-60">↳</span>' : '<span class="opacity-70">›</span>';
  return `<a href="${esc(hrefVal)}" ${ext ? 'target="_blank" rel="noopener noreferrer"' : ''} data-u="${esc(raw)}" onclick="return footerLinkClick(event,this)" class="hover:text-indigo-600 dark:hover:text-indigo-400 transition flex items-center gap-1.5 text-left">${iconHtml} <span>${esc(trCms(l.title || '', lang))}</span></a>`;
}

function wpRenderMenuLinkHtml(l) {
  const subs = Array.isArray(l.subLinks) ? l.subLinks.filter(s => s && s.title) : [];
  const subHtml = subs.length
    ? `<ul class="pl-3.5 mt-1 space-y-1 border-l border-slate-200 dark:border-white/15 text-[11px] opacity-90">${subs.map(s => `<li>${wpRenderSingleLink(s, true)}</li>`).join('')}</ul>`
    : '';
  return `<li>${wpRenderSingleLink(l, false)}${subHtml}</li>`;
}

function wpRenderSupportItemsHtml(items, layout) {
  const list = Array.isArray(items) && items.length ? items : [
    { label: 'Zalo Support', url: 'https://zalo.me/0917678211', type: 'link', icon: 'fas fa-phone', style: 'zalo' },
    { label: 'Mess Support', url: 'https://www.facebook.com/trinh.hg.57', type: 'link', icon: 'fab fa-facebook-messenger', style: 'messenger' },
    { label: 'WeChat', url: '', type: 'wechat_modal', icon: 'fab fa-weixin', style: 'wechat' },
    { label: 'Telegram', url: 'https://t.me/hoaian57', type: 'link', icon: 'fab fa-telegram-plane', style: 'telegram' }
  ];
  const wrapCls = layout === 'grid'
    ? 'grid grid-cols-2 gap-2'
    : (layout === 'list' ? 'flex flex-col gap-1.5' : 'flex flex-wrap gap-2');
  return `<div class="${wrapCls} footer-support-btns">${list.map(s => {
    const iconCls = /^fa[a-z]? fa-[a-z0-9-]+$/i.test(String(s.icon || '').trim()) ? s.icon.trim() : 'fas fa-headset';
    const styleCls = FOOTER_SUPPORT_STYLE_CLS[s.style] || FOOTER_SUPPORT_STYLE_CLS.indigo;
    const baseCls = `h-9 min-h-[36px] ${styleCls} px-3 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5 leading-none`;
    if (s.type === 'wechat_modal') {
      return `<button type="button" onclick="openWechatModal()" class="${baseCls}"><i class="${esc(iconCls)} text-xs"></i><span>${esc(trCms(s.label || 'WeChat', lang))}</span></button>`;
    }
    const safeHref = wpSafeHref(s.url) || '#';
    return `<a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="${baseCls}"><i class="${esc(iconCls)} text-xs"></i><span>${esc(trCms(s.label || 'Hỗ trợ', lang))}</span></a>`;
  }).join('')}</div>`;
}

const WP_CTA_THEMES = {
  indigo: 'bg-indigo-50/90 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-700/40 text-indigo-950 dark:text-indigo-100',
  emerald: 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-700/40 text-emerald-950 dark:text-emerald-100',
  amber: 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-700/40 text-amber-950 dark:text-amber-100',
  rose: 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-700/40 text-rose-950 dark:text-rose-100'
};
const WP_CTA_BTNS = {
  indigo: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  emerald: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  amber: 'bg-amber-600 hover:bg-amber-700 text-white',
  rose: 'bg-rose-600 hover:bg-rose-700 text-white'
};

function renderWpFooterWidget(w, ft) {
  if (!w || !w.type || w.hidden === true) return '';
  const d = w.data && typeof w.data === 'object' ? w.data : {};
  const titleHtml = d.title ? `<div class="font-extrabold text-[13px] text-slate-800 dark:text-white uppercase tracking-wider mb-2">${esc(trCms(d.title, lang))}</div>` : '';
  if (w.type === 'brand') {
    const theme = FOOTER_BADGE_THEMES[d.statusColor] || FOOTER_BADGE_THEMES.emerald;
    const logoSrc = wpSafeHref(d.logoUrl);
    const logoHtml = logoSrc ? `<img src="${esc(logoSrc)}" alt="" loading="lazy" class="w-7 h-7 rounded-lg object-contain bg-white border border-slate-200/80 p-0.5 shrink-0">` : '';
    const badgeHtml = d.showStatusBadge !== false && (d.statusText || '')
      ? `<div class="inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full border ${theme.wrap}"><span class="w-2 h-2 rounded-full ${theme.dot} animate-pulse"></span><span>${esc(trCms(d.statusText || '', lang))}</span></div>`
      : '';
    return `<div class="space-y-2.5">
      <div class="flex items-center gap-2">${logoHtml}<div class="font-extrabold text-lg text-indigo-700 dark:text-indigo-400">${esc(trCms(d.name || 'VPNTrinhHg', lang))}</div></div>
      ${d.desc ? `<p class="text-slate-500 dark:text-slate-400 leading-relaxed">${esc(trCms(d.desc, lang))}</p>` : ''}
      ${badgeHtml}
    </div>`;
  }
  if (w.type === 'menu') {
    const links = Array.isArray(d.links) ? d.links.filter(l => l && l.title) : [];
    return `<div class="space-y-2">${titleHtml}<ul class="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">${links.map(wpRenderMenuLinkHtml).join('')}</ul></div>`;
  }
  if (w.type === 'text_html') {
    const rawHtml = trCms(String(d.html || ''), lang);
    const safeHtml = typeof DOMPurify !== 'undefined' && DOMPurify.sanitize
      ? DOMPurify.sanitize(rawHtml, {
          ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'a', 'span', 'ul', 'ol', 'li'],
          ALLOWED_ATTR: ['href', 'target', 'rel']
        })
      : esc(rawHtml);
    const alignCls = d.align === 'center' ? 'text-center' : (d.align === 'right' ? 'text-right' : 'text-left');
    return `<div class="space-y-2 ${alignCls}">${titleHtml}<div class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium break-words">${safeHtml}</div></div>`;
  }
  if (w.type === 'image_qr') {
    const src = wpSafeHref(d.imageUrl || d.url);
    if (!src) return '';
    const szCls = d.size === 'lg' ? 'w-36 h-36' : (d.size === 'sm' ? 'w-20 h-20' : 'w-28 h-28');
    const roundCls = d.rounded !== false ? 'rounded-2xl' : 'rounded-none';
    const imgEl = `<img src="${esc(src)}" alt="${esc(d.caption || d.title || 'Footer Image')}" loading="lazy" class="${szCls} ${roundCls} object-contain border border-slate-200 dark:border-white/10 bg-white p-1 shadow-xs">`;
    const linkHref = wpSafeHref(d.linkUrl);
    const wrappedImg = linkHref ? `<a href="${esc(linkHref)}" target="_blank" rel="noopener noreferrer" class="inline-block hover:opacity-90 transition">${imgEl}</a>` : imgEl;
    return `<div class="space-y-2">${titleHtml}${wrappedImg}${d.caption ? `<div class="text-[11px] text-slate-500 dark:text-slate-400 font-medium">${esc(trCms(d.caption, lang))}</div>` : ''}</div>`;
  }
  if (w.type === 'cta_box') {
    const themeCls = WP_CTA_THEMES[d.theme] || WP_CTA_THEMES.indigo;
    const btnCls = WP_CTA_BTNS[d.theme] || WP_CTA_BTNS.indigo;
    const rawLink = String(d.btnUrl || '#packages').trim() || '#packages';
    const safeLink = wpSafeHref(rawLink) || '#packages';
    const isExt = /^https?:\/\//i.test(safeLink);
    return `<div class="rounded-2xl border p-3.5 space-y-2.5 ${themeCls}">
      ${d.title ? `<div class="font-extrabold text-sm leading-snug">${esc(trCms(d.title, lang))}</div>` : ''}
      ${d.desc ? `<p class="text-[11px] opacity-85 leading-relaxed">${esc(trCms(d.desc, lang))}</p>` : ''}
      ${d.btnText ? `<a href="${esc(safeLink)}" ${isExt ? 'target="_blank" rel="noopener noreferrer"' : `data-u="${esc(rawLink)}" onclick="return footerLinkClick(event,this)"`} class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-xs transition active:scale-95 ${btnCls}"><span>${esc(trCms(d.btnText, lang))}</span><i class="fas fa-arrow-right text-[10px]"></i></a>` : ''}
    </div>`;
  }
  if (w.type === 'support_btns') {
    const supItems = ft.supportButtons && Array.isArray(ft.supportButtons.items) ? ft.supportButtons.items : null;
    return `<div class="space-y-2">${titleHtml}${wpRenderSupportItemsHtml(supItems, d.layout || 'pills')}</div>`;
  }
  if (w.type === 'backups') {
    const bkSec = ft.backupsSection && typeof ft.backupsSection === 'object' ? ft.backupsSection : null;
    const bl = (bkSec && Array.isArray(bkSec.items) ? bkSec.items : (Array.isArray(ft.backups) ? ft.backups : [])).filter(b => b && b.url);
    if (!bl.length) return '';
    return `<div class="space-y-2">${titleHtml}<ul class="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">${bl.map(b => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer nofollow" class="hover:text-indigo-600 transition flex items-center gap-1.5 text-left"><span>›</span> ${esc(b.name || b.url)}</a></li>`).join('')}</ul></div>`;
  }
  return '';
}

function applyFooterSlugVisibility(explicitTabId = '') {
  const footerEl = $('footerArea');
  if (!footerEl) return;
  const ft = (cfgCache && cfgCache.footer && typeof cfgCache.footer === 'object') ? cfgCache.footer : {};
  const rawSlugs = Array.isArray(ft.hiddenSlugs) ? ft.hiddenSlugs : [];
  if (!rawSlugs.length) {
    footerEl.classList.remove('hidden');
    return;
  }
  const slugs = rawSlugs.map(s => {
    let x = String(s || '').trim().toLowerCase();
    if (!x) return '';
    if (!x.startsWith('/')) x = '/' + x;
    return x.replace(/\/+$/, '') || '/';
  }).filter(Boolean);
  const curPath = (String(typeof location !== 'undefined' ? location.pathname : '/').toLowerCase().replace(/\/+$/, '') || '/');
  const inPortal = !!$('view-portal')?.classList.contains('active');
  const activeTab = explicitTabId || (inPortal ? (['p-home', 'p-notice', 'p-store', 'p-guide'].find(id => $(id)?.classList.contains('active')) || '') : '');
  const tabSlugMap = { 'p-home': '/portal/order', 'p-notice': '/portal/notices', 'p-store': '/portal/packages', 'p-guide': '/portal/guide' };
  const curTabSlug = tabSlugMap[activeTab] || '';
  const shouldHide = slugs.some(s => {
    if (curTabSlug && s === curTabSlug) return true;
    if (s === '/portal/order' && inPortal && activeTab === 'p-home') return true;
    if (s === '/') return curPath === '/' && !inPortal;
    return curPath === s || curPath.startsWith(s + '/');
  });
  footerEl.classList.toggle('hidden', shouldHide);
}

function renderDynamicFooter(ft) {
  ft = ft || {};
  try {
    localStorage.setItem('vpn_footer_cache', JSON.stringify(ft));
  } catch (e) {}
  if (cfgCache && typeof cfgCache === 'object') cfgCache.footer = ft;
  const showFull = ft.showFullFooter !== false;
  const footerEl = $('footerArea');
  const fullColsWrap = $('footerFullColsWrap');
  if (fullColsWrap) fullColsWrap.classList.toggle('hidden', !showFull);
  applyFooterSlugVisibility();

  const wp = ft.wpBuilder && typeof ft.wpBuilder === 'object' ? ft.wpBuilder : null;
  const wpActive = !!(wp && wp.enabled && Array.isArray(wp.rows) && wp.rows.length);

  if (footerEl) {
    footerEl.classList.toggle('footer-compact', !showFull);
    footerEl.classList.remove('wp-ft-custom-text', 'pt-8', 'pb-4', 'pt-3', 'pb-3', 'pt-5', 'pt-12', 'pb-8', 'bg-white', 'dark:bg-black', 'bg-slate-50', 'dark:bg-[#080b16]', 'bg-slate-950', 'text-slate-200', 'border-t', 'border-slate-200', 'dark:border-white/10');
    footerEl.style.backgroundColor = '';
    footerEl.style.color = '';
    if (!showFull) {
      footerEl.classList.add('bg-white', 'dark:bg-black', 'border-t', 'border-slate-200', 'dark:border-white/10', 'pt-3', 'pb-3');
    } else if (wpActive) {
      const th = wp.theme || {};
      const bgHex = safeHexColor(th.bgColor);
      const txtHex = safeHexColor(th.textColor);
      const autoDarkBg = !!(bgHex && isDarkHexColor(bgHex));
      const effectiveTxtHex = txtHex || (autoDarkBg ? '#e2e8f0' : '');
      if (th.showTopBorder !== false) footerEl.classList.add('border-t', 'border-slate-200', 'dark:border-white/10');
      if (bgHex) {
        footerEl.style.backgroundColor = bgHex;
      } else if (th.style === 'tinted') {
        footerEl.classList.add('bg-slate-50', 'dark:bg-[#080b16]');
      } else if (th.style === 'dark_always') {
        footerEl.classList.add('bg-slate-950', 'text-slate-200');
      } else {
        footerEl.classList.add('bg-white', 'dark:bg-black');
      }
      if (effectiveTxtHex) {
        footerEl.style.color = effectiveTxtHex;
        footerEl.classList.add('wp-ft-custom-text');
      }
      if (th.paddingY === 'compact') footerEl.classList.add('pt-5', 'pb-3');
      else if (th.paddingY === 'spacious') footerEl.classList.add('pt-12', 'pb-8');
      else footerEl.classList.add('pt-8', 'pb-4');
    } else {
      footerEl.classList.add('bg-white', 'dark:bg-black', 'border-t', 'border-slate-200', 'dark:border-white/10', 'pt-8', 'pb-4');
    }
  }

  const wrap = $('footerDynCols');
  const brandCol = $('footerBrandCol');

  if (wpActive && showFull) {
    if (brandCol) brandCol.classList.add('hidden');
    const sizeCls = wp.theme?.fontSize === 'xs' ? 'text-[11px]' : (wp.theme?.fontSize === 'md' ? 'text-sm' : (wp.theme?.fontSize === 'sm' ? 'text-[13px]' : 'text-xs'));
    if (fullColsWrap) {
      fullColsWrap.classList.remove('lg:grid-cols-2', 'lg:grid-cols-3', 'lg:grid-cols-4', 'lg:grid-cols-5', 'lg:grid-cols-6', 'text-xs', 'text-[11px]', 'text-[13px]', 'text-sm');
      fullColsWrap.classList.add('lg:grid-cols-1', sizeCls);
    }
    if (wrap) {
      const visibleRows = wp.rows.filter(r => r && r.visible !== false);
      wrap.innerHTML = `<div class="col-span-full space-y-6">${visibleRows.map((row, rIdx) => {
        const cols = Array.isArray(row.columns) ? row.columns : [];
        const divCls = (rIdx > 0 && row.divider) ? 'pt-5 border-t border-slate-200/70 dark:border-white/10' : '';
        return `<div class="grid grid-cols-2 lg:grid-cols-12 gap-5 md:gap-6 items-start ${divCls}">${cols.map(col => {
          const span = Math.min(12, Math.max(1, Number(col?.span) || 3));
          const mobCls = (col?.mobileSpan === 'half' || col?.mobSpan === 'half') ? 'wp-ft-mob-half' : 'wp-ft-mob-full';
          const hideMobCls = col?.hideMobile ? 'hidden lg:block' : '';
          const widgetsHtml = (Array.isArray(col?.widgets) ? col.widgets : []).map(w => renderWpFooterWidget(w, ft)).filter(Boolean).join('<div class="h-4"></div>');
          return `<div class="wp-ft-span-${span} ${mobCls} ${hideMobCls} min-w-0 space-y-4">${widgetsHtml}</div>`;
        }).join('')}</div>`;
      }).join('')}</div>`;
    }
  } else {
    // Legacy Renderer (100% tương thích ngược)
    const br = ft.brand && typeof ft.brand === 'object' ? ft.brand : null;
    const brandVisible = br ? br.visible !== false : true;
    if (brandCol) brandCol.classList.toggle('hidden', !brandVisible);
    if (br) {
      if (br.name && $('footerBrandName')) $('footerBrandName').textContent = trCms(br.name, lang);
      if (br.desc !== undefined && $('footerBrandDesc')) $('footerBrandDesc').textContent = trCms(br.desc || '', lang);
      const badgeEl = $('footerBrandBadge');
      if (badgeEl) {
        badgeEl.classList.toggle('hidden', br.showStatusBadge === false);
        const theme = FOOTER_BADGE_THEMES[br.statusColor] || FOOTER_BADGE_THEMES.emerald;
        badgeEl.className = `inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full border ${theme.wrap}`;
        if ($('footerBrandBadgeDot')) $('footerBrandBadgeDot').className = `w-2 h-2 rounded-full ${theme.dot} animate-pulse`;
        if (br.statusText && $('footerBrandBadgeText')) $('footerBrandBadgeText').textContent = trCms(br.statusText, lang);
      }
    }

    let activeGridCols = brandVisible ? 1 : 0;
    if (wrap) {
      const visibleCols = footerColsOf(ft).filter(c => c && c.visible !== false && Array.isArray(c.links) && c.links.length);
      activeGridCols += visibleCols.length;
      let colsHtml = visibleCols.map(c => `<div class="space-y-2"><div class="font-extrabold text-sm text-slate-800 dark:text-white uppercase tracking-wider">${esc(trCms(c.title || '', lang))}</div><ul class="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">${c.links.map(wpRenderMenuLinkHtml).join('')}</ul></div>`).join('');

      const bkSec = ft.backupsSection && typeof ft.backupsSection === 'object' ? ft.backupsSection : null;
      const bkVisible = bkSec ? bkSec.visible !== false : true;
      const bl = (bkSec && Array.isArray(bkSec.items) ? bkSec.items : (Array.isArray(ft.backups) ? ft.backups : [])).filter(b => b && b.url);
      if (bkVisible && bl.length) {
        activeGridCols += 1;
        const bkTitle = (bkSec && bkSec.title) ? trCms(bkSec.title, lang) : t('footer_col_backups', lang);
        colsHtml += `<div class="space-y-2"><div class="font-extrabold text-sm text-slate-800 dark:text-white uppercase tracking-wider">${esc(bkTitle)}</div><ul class="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">${bl.map(b => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer nofollow" class="hover:text-indigo-600 transition flex items-center gap-1.5 text-left"><span>›</span> ${esc(b.name || b.url)}</a></li>`).join('')}</ul></div>`;
      }
      wrap.innerHTML = colsHtml;
    }
    if (fullColsWrap) {
      fullColsWrap.classList.remove('lg:grid-cols-1', 'lg:grid-cols-2', 'lg:grid-cols-3', 'lg:grid-cols-4', 'lg:grid-cols-5', 'lg:grid-cols-6');
      const colNum = Math.min(6, Math.max(2, activeGridCols || 5));
      fullColsWrap.classList.add(`lg:grid-cols-${colNum}`);
    }
  }

  // 3. Hàng utility dưới (4 nút hỗ trợ & copyright + hỗ trợ wpBuilder.bottomBar)
  const bottomRow = $('footerBottomRow');
  const bottomBarCfg = wpActive && wp.bottomBar && typeof wp.bottomBar === 'object' ? wp.bottomBar : null;
  if (bottomRow && bottomBarCfg) {
    bottomRow.className = bottomBarCfg.layout === 'centered'
      ? 'flex flex-col justify-center items-center gap-3 py-2 text-center'
      : 'flex flex-col md:flex-row justify-between items-center gap-3 py-2';
  } else if (bottomRow) {
    bottomRow.className = 'flex flex-col md:flex-row justify-between items-center gap-3 py-2';
  }

  const supWrap = $('footerSupportBtns');
  const supSec = ft.supportButtons && typeof ft.supportButtons === 'object' ? ft.supportButtons : null;
  if (supWrap) {
    const showSup = (supSec ? supSec.visible !== false : true) && (!bottomBarCfg || bottomBarCfg.showSupportBtns !== false);
    supWrap.classList.toggle('hidden', !showSup);
    if (supSec && Array.isArray(supSec.items)) {
      supWrap.innerHTML = supSec.items.map(s => {
        const iconCls = /^fa[a-z]? fa-[a-z0-9-]+$/i.test(String(s.icon || '').trim()) ? s.icon.trim() : 'fas fa-headset';
        const styleCls = FOOTER_SUPPORT_STYLE_CLS[s.style] || FOOTER_SUPPORT_STYLE_CLS.indigo;
        const baseCls = `h-9 min-h-[36px] ${styleCls} px-3 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5 leading-none`;
        if (s.type === 'wechat_modal') {
          return `<button type="button" onclick="openWechatModal()" class="${baseCls}"><i class="${esc(iconCls)} text-xs"></i><span>${esc(trCms(s.label || 'WeChat', lang))}</span></button>`;
        }
        const safeHref = wpSafeHref(s.url) || '#';
        return `<a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="${baseCls}"><i class="${esc(iconCls)} text-xs"></i><span>${esc(trCms(s.label || 'Hỗ trợ', lang))}</span></a>`;
      }).join('');
    }
  }

  // 4. Bản quyền & Ghi chú chân trang
  const copyEl = $('footerCopyright');
  if (copyEl) {
    copyEl.classList.toggle('hidden', !!(bottomBarCfg && bottomBarCfg.showCopyright === false));
    if (ft.copyright !== undefined && String(ft.copyright).trim()) {
      copyEl.textContent = trCms(ft.copyright, lang);
    }
  }
  const noteEl = $('footerBottomNote');
  if (noteEl) {
    const noteTxt = ft.bottomNote ? trCms(ft.bottomNote, lang).trim() : '';
    noteEl.textContent = noteTxt;
    noteEl.classList.toggle('hidden', !noteTxt);
  }

  const bc = $('footerBackupsContainer');
  if (bc) bc.style.display = 'none';
}

let topHeaderObserverBound = false;
let topNoticeCountdownTimer = null;

function clearTopNoticeCountdown() {
  if (topNoticeCountdownTimer) {
    clearInterval(topNoticeCountdownTimer);
    topNoticeCountdownTimer = null;
  }
}

function buildCountdownBoxesHtml(ms) {
  const secTotal = Math.max(0, Math.floor(ms / 1000));
  const totalHours = Math.floor(secTotal / 3600);
  const pad = n => String(n).padStart(2, '0');
  const box = ch => `<span class="tn-cd-digit">${ch}</span>`;
  const m = Math.floor((secTotal % 3600) / 60);
  const s = secTotal % 60;
  const msStr = pad(m), ssStr = pad(s);
  if (totalHours >= 100) {
    const d = Math.floor(secTotal / 86400);
    const h = Math.floor((secTotal % 86400) / 3600);
    const dStr = String(d);
    const hStr = pad(h);
    return `${dStr.split('').map(box).join('')}<span class="tn-cd-unit">D</span>${box(hStr[0])}${box(hStr[1])}<span class="tn-cd-sep">:</span>${box(msStr[0])}${box(msStr[1])}<span class="tn-cd-sep">:</span>${box(ssStr[0])}${box(ssStr[1])}`;
  }
  const hStr = pad(totalHours);
  return `${box(hStr[0])}${box(hStr[1])}<span class="tn-cd-sep">:</span>${box(msStr[0])}${box(msStr[1])}<span class="tn-cd-sep">:</span>${box(ssStr[0])}${box(ssStr[1])}`;
}

function renderTopNoticeFx(layerEl, effect) {
  if (!layerEl) return;
  const glyphMap = {
    christmas: ['❄', '❅', '•', '❄', '•', '❅', '❄'],
    tet: ['🌸', '🌼', '✨', '🌸', '🌼', '✨', '🌸'],
    luxury: ['✦', '·', '✦', '·', '✦'],
    flash: ['⚡', '✦', '⚡', '✦', '⚡']
  };
  const glyphs = glyphMap[effect];
  if (!glyphs) {
    layerEl.innerHTML = '';
    return;
  }
  layerEl.innerHTML = glyphs.map((g, idx) => {
    const left = Math.round(((idx + 0.5) / glyphs.length) * 96);
    const dur = (3.8 + (idx % 3) * 1.1).toFixed(1);
    const delay = (idx * 0.55).toFixed(2);
    return `<span class="tn-fx-dot" style="left:${left}%;animation-duration:${dur}s;animation-delay:${delay}s;">${g}</span>`;
  }).join('');
}

function updateBottomNoticeClearance(bar) {
  if (typeof document === 'undefined') return;
  const isBottom = !!(bar && !bar.classList.contains('hidden') && bar.classList.contains('top-notice-bottom'));
  document.body.classList.toggle('has-bottom-notice', isBottom);
  if (isBottom) {
    const rectH = bar.getBoundingClientRect ? bar.getBoundingClientRect().height : 0;
    const h = Math.max(44, Math.ceil(rectH || bar.offsetHeight || 68));
    document.documentElement.style.setProperty('--bottom-notice-h', h + 'px');
  } else {
    document.documentElement.style.removeProperty('--bottom-notice-h');
  }
}

function syncTopHeaderSpacer() {
  const hdr = $('siteTopHeader');
  const sp = $('topHeaderSpacer');
  if (!hdr || !sp) return;
  const h = hdr.offsetHeight;
  if (h > 0) sp.style.height = h + 'px';
  updateBottomNoticeClearance($('topNoticeBar'));
}

function getTopNoticeSig(cfg) {
  const t = String(cfg?.title || '').trim();
  const m = String(cfg?.marqueeItems || cfg?.text || '').trim();
  const tp = String(cfg?.style || cfg?.type || 'promo');
  return 'top_notice_closed_' + tp + '_' + t.slice(0, 40) + '_' + m.slice(0, 60);
}

function dismissTopNoticeBar() {
  const cfg = (cfgCache && (cfgCache.headerDrawer || (cfgCache.settings && cfgCache.settings.headerDrawer))) || {};
  try {
    sessionStorage.setItem(getTopNoticeSig(cfg), '1');
  } catch (e) {}
  clearTopNoticeCountdown();
  const bar = $('topNoticeBar');
  if (bar) {
    bar.classList.add('hidden');
    bar.classList.remove('top-notice-floating', 'top-notice-bottom');
  }
  syncTopHeaderSpacer();
}

const TOP_NOTICE_PALETTES = {
  aurora: {
    indigo: {
      bar: 'bg-gradient-to-r from-[#312e81] via-[#4f46e5] to-[#6d28d9] text-white border-white/15',
      badge: 'bg-white/18 text-white border border-white/28',
      cta: 'bg-white text-indigo-700 hover:bg-indigo-50 shadow-xs'
    },
    rose: {
      bar: 'bg-gradient-to-r from-[#881337] via-[#be123c] to-[#e11d48] text-white border-white/15',
      badge: 'bg-white/18 text-white border border-white/28',
      cta: 'bg-white text-rose-700 hover:bg-rose-50 shadow-xs'
    },
    emerald: {
      bar: 'bg-gradient-to-r from-[#064e3b] via-[#047857] to-[#0f766e] text-white border-white/15',
      badge: 'bg-white/18 text-white border border-white/28',
      cta: 'bg-white text-emerald-800 hover:bg-emerald-50 shadow-xs'
    },
    amber: {
      bar: 'bg-gradient-to-r from-[#78350f] via-[#b45309] to-[#d97706] text-amber-50 border-amber-200/30',
      badge: 'bg-white/18 text-white border border-white/28',
      cta: 'bg-white text-amber-900 hover:bg-amber-50 shadow-xs'
    },
    ocean: {
      bar: 'bg-gradient-to-r from-[#0c4a6e] via-[#0369a1] to-[#0e7490] text-sky-50 border-sky-200/25',
      badge: 'bg-white/18 text-white border border-white/28',
      cta: 'bg-white text-sky-900 hover:bg-sky-50 shadow-xs'
    },
    obsidian: {
      bar: 'bg-gradient-to-r from-[#09090b] via-[#18181b] to-[#1e1b4b] text-slate-50 border-white/15',
      badge: 'bg-white/12 text-amber-200 border border-amber-300/30',
      cta: 'bg-white text-slate-900 hover:bg-amber-50 shadow-xs'
    }
  },
  glass: {
    indigo: {
      bar: 'bg-white/92 dark:bg-[#0d1020]/95 text-slate-800 dark:text-slate-100 border-indigo-200/80 dark:border-indigo-400/25',
      badge: 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-400/30',
      cta: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs'
    },
    rose: {
      bar: 'bg-white/92 dark:bg-[#190c14]/95 text-slate-800 dark:text-slate-100 border-rose-200/80 dark:border-rose-400/25',
      badge: 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border border-rose-200 dark:border-rose-400/30',
      cta: 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs'
    },
    emerald: {
      bar: 'bg-white/92 dark:bg-[#081915]/95 text-slate-800 dark:text-slate-100 border-emerald-200/80 dark:border-emerald-400/25',
      badge: 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-400/30',
      cta: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
    },
    amber: {
      bar: 'bg-[#fffbeb]/95 dark:bg-[#1f1608]/95 text-amber-950 dark:text-amber-100 border-amber-300/80 dark:border-amber-500/30',
      badge: 'bg-amber-500 text-white border border-amber-600/20',
      cta: 'bg-amber-600 text-white hover:bg-amber-700 shadow-xs'
    },
    ocean: {
      bar: 'bg-white/92 dark:bg-[#081826]/95 text-slate-800 dark:text-sky-50 border-sky-200/80 dark:border-sky-400/25',
      badge: 'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 border border-sky-200 dark:border-sky-400/30',
      cta: 'bg-sky-600 text-white hover:bg-sky-700 shadow-xs'
    },
    obsidian: {
      bar: 'bg-slate-50/95 dark:bg-[#0e1017]/95 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-white/15',
      badge: 'bg-slate-900 dark:bg-white/15 text-white border border-slate-700 dark:border-white/20',
      cta: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 shadow-xs'
    }
  }
};

function resolveTopNoticeStyleAndAccent(cfg) {
  const type = cfg.type === 'warning' || cfg.type === 'info' ? cfg.type : 'promo';
  const validStyles = ['aurora', 'marquee', 'countdown', 'glass', 'floating', 'alert'];
  const style = validStyles.includes(cfg.style)
    ? cfg.style
    : (type === 'warning' ? 'alert' : (type === 'info' ? 'glass' : 'aurora'));
  const validAccents = ['indigo', 'rose', 'emerald', 'amber', 'ocean', 'obsidian', 'custom'];
  const rawAcc = cfg.accent === 'slate' ? 'obsidian' : cfg.accent;
  const accent = validAccents.includes(rawAcc)
    ? rawAcc
    : (style === 'alert' ? 'amber' : (style === 'countdown' ? 'rose' : (style === 'floating' || style === 'marquee' ? 'obsidian' : 'indigo')));
  const validEffects = ['basic', 'tet', 'christmas', 'luxury', 'ocean', 'flash'];
  const rawEff = cfg.effect === 'cyber' ? 'flash' : cfg.effect;
  const effect = validEffects.includes(rawEff) ? rawEff : 'basic';
  const groupKey = (style === 'glass' || style === 'alert') && effect === 'basic' && accent !== 'custom' ? 'glass' : 'aurora';
  const pal = (TOP_NOTICE_PALETTES[groupKey] && TOP_NOTICE_PALETTES[groupKey][accent === 'custom' ? 'obsidian' : accent]) || TOP_NOTICE_PALETTES.aurora.indigo;
  const isLightBar = groupKey === 'glass';
  const icon = effect === 'christmas'
    ? 'fas fa-snowflake text-[9.5px]'
    : (effect === 'tet' ? 'fas fa-fan text-[9.5px]' : (effect === 'luxury' ? 'fas fa-crown text-[9px]' : (style === 'alert' || type === 'warning'
      ? 'fas fa-triangle-exclamation text-[9px]'
      : (style === 'countdown' ? 'fas fa-stopwatch text-[9px]' : (style === 'glass' || type === 'info' ? 'fas fa-circle-info text-[9px]' : 'fas fa-bolt text-[9px]')))));
  const defaultLabel = style === 'alert' || type === 'warning'
    ? t('top_notice_badge_warning', lang)
    : (style === 'glass' || type === 'info' ? t('top_notice_badge_info', lang) : t('top_notice_badge_promo', lang));
  return { type, style, accent, effect, pal, isLightBar, icon, defaultLabel };
}

function bindTopNoticeCta(ctaEl, ctaTextEl, cfg, cls) {
  if (!ctaEl) return;
  const hasCta = cfg.showCta !== false && String(cfg.btnText || '').trim() !== '';
  if (!hasCta) {
    ctaEl.className = 'hidden';
    return;
  }
  const rawLink = String(cfg.link || '#packages').trim() || '#packages';
  ctaEl.className = cls;
  if (ctaTextEl) ctaTextEl.textContent = trCms(cfg.btnText.trim(), lang);
  ctaEl.href = rawLink;
  ctaEl.onclick = (e) => {
    if (rawLink.startsWith('#')) {
      e.preventDefault();
      $(rawLink.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    } else if (rawLink.startsWith('/')) {
      e.preventDefault();
      if (typeof router !== 'undefined') router.navigate(rawLink);
      else location.pathname = rawLink;
    } else {
      ctaEl.target = '_blank';
      ctaEl.rel = 'noopener noreferrer';
    }
  };
}

function renderTopNoticeBar(noticeCfg) {
  const bar = $('topNoticeBar');
  if (!bar) return;
  clearTopNoticeCountdown();

  if (!topHeaderObserverBound && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(syncTopHeaderSpacer);
    if ($('siteTopHeader')) ro.observe($('siteTopHeader'));
    ro.observe(bar);
    topHeaderObserverBound = true;
  }

  const cfg = noticeCfg || (cfgCache && (cfgCache.headerDrawer || (cfgCache.settings && cfgCache.settings.headerDrawer))) || {};
  const title = trCms(String(cfg.title || '').trim(), lang);
  const text = trCms(String(cfg.text || '').trim(), lang);
  const rawMarquee = String(cfg.marqueeItems || '').trim();
  const marqueeList = rawMarquee
    ? rawMarquee.split(/\r?\n|\s*\|\s*/).map(s => trCms(s.trim(), lang)).filter(Boolean)
    : ([title, text].filter(Boolean));
  let dismissed = false;
  try { dismissed = sessionStorage.getItem(getTopNoticeSig(cfg)) === '1'; } catch (e) {}

  if (!cfg.enabled || (!title && !text && !marqueeList.length) || dismissed) {
    bar.classList.add('hidden');
    bar.classList.remove('top-notice-floating', 'top-notice-bottom');
    bar.style.backgroundImage = '';
    bar.style.color = '';
    syncTopHeaderSpacer();
    return;
  }

  const endT = cfg.endTime ? new Date(cfg.endTime).getTime() : NaN;
  if (cfg.endTime && !isNaN(endT) && Date.now() > endT) {
    bar.classList.add('hidden');
    bar.classList.remove('top-notice-floating', 'top-notice-bottom');
    syncTopHeaderSpacer();
    return;
  }

  const { type, style, accent, effect, pal, isLightBar, icon, defaultLabel } = resolveTopNoticeStyleAndAccent(cfg);
  const placement = cfg.placement === 'bottom' ? 'bottom' : 'top';
  const floatingCls = placement === 'bottom' ? 'top-notice-bottom' : (style === 'floating' ? 'top-notice-floating' : '');

  bar.setAttribute('data-notice-type', type);
  bar.setAttribute('data-notice-style', style);
  bar.setAttribute('data-notice-effect', effect);
  bar.setAttribute('data-notice-placement', placement);
  bar.className = `top-notice-bar relative w-full overflow-hidden border-b transition-colors duration-200 ${floatingCls} ${pal.bar}`;

  if (effect === 'basic' && accent === 'custom' && /^#[0-9a-f]{6}$/i.test(String(cfg.c1 || '')) && /^#[0-9a-f]{6}$/i.test(String(cfg.c2 || ''))) {
    bar.style.backgroundImage = `linear-gradient(115deg, ${cfg.c1}, ${cfg.c2}, ${cfg.c1})`;
    bar.style.backgroundSize = '240% 240%';
    bar.style.color = '#ffffff';
  } else {
    bar.style.backgroundImage = '';
    bar.style.color = '';
  }

  renderTopNoticeFx($('topNoticeFxLayer'), effect);

  const isMarquee = style === 'marquee';
  const stdWrap = $('topNoticeStandardWrap');
  const mqWrap = $('topNoticeMarqueeWrap');
  if (stdWrap) stdWrap.classList.toggle('hidden', isMarquee);
  if (mqWrap) mqWrap.classList.toggle('hidden', !isMarquee);

  const effCtaCls = effect === 'luxury'
    ? 'bg-amber-300 text-slate-950 hover:bg-amber-200 shadow-sm'
    : ((effect !== 'basic' || accent === 'custom') ? 'bg-white text-slate-900 hover:bg-slate-50 shadow-sm' : pal.cta);
  const closeCls = isLightBar ? 'tn-close-light' : 'tn-close-dark';

  if (isMarquee) {
    const vp = $('topNoticeMarqueeViewport');
    if (vp) {
      const sep = String(cfg.marqueeSep || '✦').trim() || '✦';
      const dur = cfg.marqueeSpeed === 'slow' ? '34s' : (cfg.marqueeSpeed === 'fast' ? '14s' : '22s');
      const items = marqueeList.length ? marqueeList : ['VPNTrinhHg'];
      const repeatCount = items.length < 3 ? 3 : (items.length < 5 ? 2 : 1);
      const groupHtml = Array.from({ length: repeatCount }).map(() =>
        items.map(txt => `<span class="tn-marquee-item">${esc(txt)}</span><span class="tn-marquee-sep" aria-hidden="true">${esc(sep)}</span>`).join('')
      ).join('');
      vp.innerHTML = `<div class="tn-marquee-track" style="--tn-marquee-dur:${dur}"><div class="tn-marquee-group">${groupHtml}</div><div class="tn-marquee-group" aria-hidden="true">${groupHtml}</div></div>`;
    }
    bindTopNoticeCta($('topNoticeMarqueeCta'), $('topNoticeMarqueeCtaText'), cfg, `group inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11px] font-extrabold whitespace-nowrap transition active:scale-95 ${effCtaCls}`);
    const mqClose = $('topNoticeMarqueeCloseBtn');
    if (mqClose) {
      mqClose.className = `tn-close-btn ${closeCls}`;
      mqClose.classList.toggle('hidden', cfg.closeable === false);
    }
    bar.classList.remove('hidden');
    syncTopHeaderSpacer();
    requestAnimationFrame(syncTopHeaderSpacer);
    return;
  }

  const badgeEl = $('topNoticeBadge');
  const badgeIcon = $('topNoticeBadgeIcon');
  const badgeLabel = $('topNoticeBadgeLabel');
  const headlineEl = $('topNoticeHeadline');
  const countdownEl = $('topNoticeCountdown');
  const closeBtn = $('topNoticeCloseBtn');

  const customBadge = trCms(String(cfg.badgeText || '').trim(), lang);
  const effBadgeCls = effect === 'luxury'
    ? 'bg-amber-300/18 text-amber-200 border border-amber-300/45'
    : ((effect !== 'basic' || accent === 'custom') ? 'bg-white/20 text-white border border-white/32 shadow-xs' : pal.badge);
  if (badgeEl) badgeEl.className = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-[0.06em] shrink-0 leading-none ${effBadgeCls}`;
  if (badgeIcon) badgeIcon.className = icon;
  if (badgeLabel) badgeLabel.textContent = customBadge || defaultLabel;
  if (headlineEl) headlineEl.textContent = title || text;

  const wantsCountdown = (cfg.showCountdown === true || style === 'countdown') && !isNaN(endT) && endT > Date.now();
  if (countdownEl) {
    if (wantsCountdown) {
      countdownEl.className = 'tn-cd-wrap shrink-0';
      const updateTick = () => {
        const diff = endT - Date.now();
        if (diff <= 0) {
          clearTopNoticeCountdown();
          bar.classList.add('hidden');
          syncTopHeaderSpacer();
          return;
        }
        countdownEl.innerHTML = buildCountdownBoxesHtml(diff);
      };
      updateTick();
      topNoticeCountdownTimer = setInterval(updateTick, 1000);
    } else {
      countdownEl.className = 'hidden';
      countdownEl.innerHTML = '';
    }
  }

  bindTopNoticeCta($('topNoticeCta'), $('topNoticeCtaText'), cfg, `group inline-flex items-center gap-1.5 h-6 sm:h-7 px-2.5 sm:px-3 rounded-full text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap transition active:scale-95 ${effCtaCls}`);

  if (closeBtn) {
    closeBtn.className = `tn-close-btn ${closeCls} absolute top-1.5 right-2 sm:static`;
    closeBtn.classList.toggle('hidden', cfg.closeable === false);
  }
  bar.classList.remove('hidden');
  syncTopHeaderSpacer();
  requestAnimationFrame(syncTopHeaderSpacer);
}
window.addEventListener('resize', syncTopHeaderSpacer);
window.addEventListener('load', syncTopHeaderSpacer);
if (typeof document !== 'undefined' && document.fonts?.ready) document.fonts.ready.then(syncTopHeaderSpacer).catch(() => {});

// Network and toast helpers imported from ./api.js and ./shared.js

let indexScrollTimer = null;
let curActiveIndexTab = 'p-home';
let curActiveRouteKey = '/';
const routeScrollPositions = {};
let isRestoringScroll = false;
let isPopstateNav = false;

function getNormRouteKey(pathStr) {
  const raw = pathStr !== undefined ? String(pathStr || '/') : (typeof location !== 'undefined' ? (location.pathname || '/') : '/');
  const clean = raw.split('#')[0].split('?')[0].replace(/\/+$/, '');
  return clean || '/';
}

function recordRouteScroll(routeKey) {
  const k = getNormRouteKey(routeKey !== undefined ? routeKey : curActiveRouteKey);
  const y = typeof window !== 'undefined' ? (window.scrollY || 0) : 0;
  routeScrollPositions[k] = y;
  try {
    sessionStorage.setItem('idx_route_scroll_' + k, String(y));
  } catch (e) {}
}

function consumePopstateNav() {
  const flag = isPopstateNav;
  isPopstateNav = false;
  return flag;
}

function applyRouteScroll(routeKey, fromPopstate = false) {
  const nextKey = getNormRouteKey(routeKey);
  curActiveRouteKey = nextKey;
  let targetPos = 0;
  if (fromPopstate) {
    if (routeScrollPositions[nextKey] !== undefined) {
      targetPos = routeScrollPositions[nextKey];
    } else {
      try {
        const stored = Number(sessionStorage.getItem('idx_route_scroll_' + nextKey));
        if (!isNaN(stored) && stored > 0) targetPos = stored;
      } catch (e) {}
    }
  }
  isRestoringScroll = true;
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: targetPos, behavior: 'instant' });
    updateFloatingSupportVisibility();
    requestAnimationFrame(() => {
      window.scrollTo({ top: targetPos, behavior: 'instant' });
      setTimeout(() => {
        isRestoringScroll = false;
        updateFloatingSupportVisibility();
      }, 60);
    });
  } else {
    isRestoringScroll = false;
    updateFloatingSupportVisibility();
  }
}

// Quy tắc Phase 4: Khi F5 reload, ép buộc scroll về đỉnh trang (0, 0)
if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}
window.addEventListener('popstate', () => {
  isPopstateNav = true;
}, true);
window.addEventListener('DOMContentLoaded', () => {
  curActiveRouteKey = getNormRouteKey();
  const isReload = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]?.type === 'reload') || (performance.navigation && performance.navigation.type === 1);
  if (isReload) {
    window.scrollTo(0, 0);
  }
});

function updateFloatingSupportVisibility() {
  const co = $('checkoutSection');
  const fs = $('floatingSocials');
  const mbg = $('mobileBottomGroup');
  const mfw = $('mobileFabWrapper');
  const mnw = $('mobileNavWrapper');
  const footer = $('footerArea');

  let inCheckout = false;
  if (co && !co.classList.contains('hidden')) {
    const inActiveView = Boolean(
      co.closest('#view-store')?.classList.contains('active') ||
      (co.closest('#p-store')?.classList.contains('active') && $('view-portal')?.classList.contains('active'))
    );
    if (inActiveView) {
      const r = co.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top < window.innerHeight - 60 && r.bottom > 100) {
        inCheckout = true;
      }
    }
  }

  let inFooterVisible = false;
  if (footer && !footer.classList.contains('hidden') && !$('view-portal')?.classList.contains('active')) {
    const fr = footer.getBoundingClientRect();
    if (fr.top < window.innerHeight - 40 && fr.bottom > 0) inFooterVisible = true;
  }

  const hdr = $('siteTopHeader') || $('mainNav');
  if (hdr) {
    if (inCheckout) hdr.classList.add('nav-hidden');
    else hdr.classList.remove('nav-hidden');
  }

  const hideSupport = inCheckout || inFooterVisible;
  if (window.innerWidth < 768) {
    if (mfw) {
      mfw.style.opacity = hideSupport ? '0' : '1';
      mfw.style.pointerEvents = hideSupport ? 'none' : 'auto';
      mfw.style.transform = hideSupport ? 'translateY(24px)' : 'translateY(0)';
    }
    if (mbg) {
      if (inCheckout) {
        mbg.style.opacity = '0';
        mbg.style.pointerEvents = 'none';
        mbg.style.transform = 'translateY(24px)';
      } else {
        mbg.style.opacity = '1';
        mbg.style.pointerEvents = 'none';
        mbg.style.transform = 'translateY(0)';
      }
    } else if (mnw) {
      if (inCheckout) {
        mnw.style.opacity = '0';
        mnw.style.pointerEvents = 'none';
        mnw.style.transform = 'translate(-50%, 20px)';
      } else {
        mnw.style.opacity = '1';
        mnw.style.pointerEvents = 'auto';
        mnw.style.transform = 'translate(-50%, 0)';
      }
    }
  }
  if (fs) {
    fs.style.opacity = hideSupport ? '0' : '1';
    fs.style.pointerEvents = hideSupport ? 'none' : 'auto';
    fs.style.transform = hideSupport ? 'translateY(20px)' : 'translateY(0)';
  }
}

window.addEventListener('scroll', () => {
  if (isRestoringScroll) return;
  const sc = window.scrollY;
  updateFloatingSupportVisibility();
  lastScrollY = sc;

  clearTimeout(indexScrollTimer);
  indexScrollTimer = setTimeout(() => {
    if (!isRestoringScroll) {
      recordRouteScroll(curActiveRouteKey);
    }
  }, 120);
});

function saveAndSwitchTabScroll(newTabId) {
  recordRouteScroll(curActiveRouteKey);
  curActiveIndexTab = newTabId;
}

async function changeLanguage(val) {
  const nextLang = ['vi', 'en', 'zh'].includes(val) ? val : 'vi';
  const cy = window.scrollY;
  lang = nextLang;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = nextLang === 'zh' ? 'zh-CN' : nextLang;
  }
  try {
    localStorage.setItem('vpn_lang', nextLang);
  } catch (e) {}
  if ($('langSelectMobile')) $('langSelectMobile').value = nextLang;
  if ($('langSelectDesktop')) $('langSelectDesktop').value = nextLang;
  paintLangButtons(nextLang);
  if (typeof document !== 'undefined') translateStaticDom(document, nextLang);

  renderPackages(currentPackageFilter || 'all');
  renderDynamicFaqs(cfgCache && Array.isArray(cfgCache.faqs) && cfgCache.faqs.length ? cfgCache.faqs : null);
  if (cfgCache && cfgCache.footer && typeof cfgCache.footer === 'object') {
    renderDynamicFooter(cfgCache.footer);
  }
  renderTopNoticeBar();

  const coEl = $('checkoutSection');
  if (coEl && !coEl.classList.contains('hidden') && currentPackage) {
    const rawPkg = pkgs.find(p => p.id === currentPackage.id) || currentPackage;
    renderCheckoutPackageSummary(rawPkg, currentPackage);
    renderDurationSelector(currentPackage);
    selectDuration(currentDurationMode || 1);
    $('checkoutTitle').innerText = isUpgradeMode ? t('upgrade_confirm_title', nextLang) : (isRenewMode ? t('renew_confirm_title', nextLang) : t('checkout_title', nextLang));
  }
  if (oCache) updatePortalInfo(oCache);
  if ($('view-policy')?.classList.contains('active')) {
    showPolicyPage(curActivePolicySection || 'terms', true);
  } else if ($('view-notfound')?.classList.contains('active')) {
    updatePageSeoMeta({ title: t('seo_404_title', nextLang), description: t('seo_404_desc', nextLang), robots: 'noindex, nofollow' });
  } else if ($('p-guide')?.classList.contains('active')) {
    if (!($('guideDetailView') && !$('guideDetailView').classList.contains('hidden') && curGuide && curGuideSlug)) {
      showGuide(curGuide || 'android');
    }
  } else if ($('view-portal')?.classList.contains('active') && oCache?.id) {
    updatePageSeoMeta({ title: t('seo_portal_title', nextLang, { id: normOrderIdClean(oCache.id) }), description: t('seo_portal_desc', nextLang), canonicalPath: `/portal/order/${encodeURIComponent(normOrderIdClean(oCache.id))}`, robots: 'noindex, nofollow' });
  } else if ($('view-store')?.classList.contains('active')) {
    updatePageSeoMeta({ title: t('seo_default_title', nextLang), description: t('seo_default_desc', nextLang), canonicalPath: '/' });
  }

  window.scrollTo(0, cy);
  await TR_READY;
  if (nextLang !== 'vi' && !Object.keys(TR[nextLang] || {}).length) await fetchTR();
  if (nextLang !== lang) return;

  if ($('guideDetailView') && !$('guideDetailView').classList.contains('hidden') && curGuide && curGuideSlug) {
    await openGuideArticle(curGuide, curGuideSlug, true);
  } else if ($('p-guide')?.classList.contains('active')) {
    showGuide(curGuide || 'android');
  } else {
    renderGuideCategories();
  }
  if (nextLang !== 'vi') {
    renderDynamicFaqs(cfgCache && Array.isArray(cfgCache.faqs) && cfgCache.faqs.length ? cfgCache.faqs : null);
    if (cfgCache && cfgCache.footer && typeof cfgCache.footer === 'object') renderDynamicFooter(cfgCache.footer);
    renderTopNoticeBar();
    renderPackages(currentPackageFilter || 'all');
  }
  window.scrollTo(0, cy);
}

const DEFAULT_FAQS_STATIC = [{
  q: "Làm sao lấy Link cài đặt sau khi mua?",
  a: "Nhập Mã đơn hàng (DH...) vào thanh tìm kiếm trên cùng hoặc mở trực tiếp đường dẫn Cổng Đơn Hàng trong email kích hoạt được gửi sau khoảng 5 phút."
}, {
  q: "VPN này có dùng được ổn định ở Trung Quốc không?",
  a: "Có. Hệ thống dùng giao thức VLESS, Hysteria2 tối ưu riêng cho mạng 4G/5G và Wi-Fi tại Trung Quốc để truy cập TikTok, Facebook, Messenger, Instagram, Telegram, Zalo, YouTube mượt mà."
}, {
  q: "Có những phương thức thanh toán nào?",
  a: "Hỗ trợ chuyển khoản ngân hàng Việt Nam (VietQR tự động 24/24), Alipay và Weixin."
}, {
  q: "Đổi điện thoại hoặc máy tính mới có dùng tiếp được không?",
  a: "Có. Bạn chỉ cần tra cứu lại Mã đơn hàng trên website để lấy link hoặc quét mã QR cài đặt lại trên máy mới."
}, {
  q: "Hoàn tiền",
  a: "Website không áp dụng hoàn tiền cho đơn hàng đã mua, khách hàng vui lòng chú ý và cân nhắc khi thanh toán."
}];

function buildFaqHtmlList(faqsList) {
  return faqsList.map(item => `
    <details class="bg-white dark:bg-[#0a0a0a] rounded-2xl shadow-sm border border-slate-100 dark:border-white/10 group w-full transition-all">
      <summary class="font-bold text-indigo-700 dark:text-indigo-300 dark:drop-shadow-[0_0_8px_rgba(165,180,252,0.3)] text-sm flex justify-between items-center outline-none p-4 md:p-5 select-none cursor-pointer">
        <span>${esc(trCms(item.q || '', lang))}</span>
        <span class="transition group-open:rotate-180 text-slate-400 dark:text-slate-500"><i class="fas fa-chevron-down"></i></span>
      </summary>
      <div class="px-4 pb-4 md:px-5 md:pb-5">
        <p class="text-slate-600 dark:text-slate-200 text-xs font-medium leading-relaxed">${esc(trCms(item.a || '', lang))}</p>
      </div>
    </details>
  `).join('');
}

function renderDynamicFaqs(list) {
  const raw = Array.isArray(list) && list.length ? list : DEFAULT_FAQS_STATIC;
  const visible = raw.filter(item => item && item.hidden !== true);
  const html = buildFaqHtmlList(visible.length ? visible : DEFAULT_FAQS_STATIC);
  ['faqStoreContainer', 'faqPortalHomeContainer'].forEach(id => {
    const el = $(id);
    if (el) el.innerHTML = html;
  });
}
renderDynamicFaqs(DEFAULT_FAQS_STATIC);

function disableUpgradeMode() {
  isUpgradeMode = false;
  isRenewMode = false;
  upgradeConfirmed = false;
  baseOrderPriceVnd = baseOrderPriceCny = 0;
  renderPackages('all');
}

function parseVnDateLimit(str, isEnd = false) {
  if (!str) return isEnd ? Infinity : 0;
  const raw = String(str).trim();
  const mTime = raw.match(/[T\s](\d{1,2}):(\d{1,2})/);
  const mIso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const mDmy = !mIso && raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const m = mIso || mDmy;
  if (m) {
    const y = +(mIso ? m[1] : m[3]), mo = +m[2], d = +(mIso ? m[3] : m[1]);
    const hh = mTime ? +mTime[1] : (isEnd ? 23 : 0);
    const mm = mTime ? +mTime[2] : (isEnd ? 59 : 0);
    const ss = isEnd && !mTime ? 59 : 0;
    const ms = isEnd && !mTime ? 999 : 0;
    return Date.UTC(y, mo - 1, d, hh - 7, mm, ss, ms);
  }
  const t = new Date(raw).getTime();
  return isNaN(t) ? (isEnd ? Infinity : 0) : t;
}

function getActiveFlashSale() {
  const s = (cfgCache && (cfgCache.flashSale || (cfgCache.sales && cfgCache.sales.campaign))) || null;
  if (!s || !s.enabled) return null;
  const pct = Math.min(90, Math.max(0, Number(s.discountPercent) || 0));
  if (pct <= 0) return null;
  const now = Date.now();
  if (s.startDate) {
    const startT = parseVnDateLimit(s.startDate, false);
    if (!isNaN(startT) && now < startT) return null;
  }
  if (s.endDate) {
    const endT = parseVnDateLimit(s.endDate, true);
    if (!isNaN(endT) && now > endT) return null;
  }
  return {
    title: s.title || "Flash Sale Giờ Vàng",
    percent: pct,
    scope: s.scope || "all",
    pkgIds: Array.isArray(s.pkgIds) ? s.pkgIds : [],
    times: Array.isArray(s.times) ? s.times.map(String) : []
  };
}
// v1 — 2026-11-06 20:15 (UTC+7) — Đồng bộ kiểm tra scope Flash Sale (all, monthly/cycle, data/usage, pkg, time)
function doesFlashSaleApply(pkg, sale) {
  if (!sale || !pkg || pkg.isCustom) return false;
  if (sale.scope === "cycle" || sale.scope === "monthly") {
    return pkg.time !== "lifetime" && (!pkg.category || !pkg.category.includes("usage"));
  }
  if (sale.scope === "data" || sale.scope === "usage") {
    return pkg.time === "lifetime" || (pkg.category && pkg.category.includes("usage"));
  }
  if (sale.scope === "pkg") {
    return Array.isArray(sale.pkgIds) && sale.pkgIds.includes(pkg.id);
  }
  if (sale.scope === "time") {
    const pkgTime = pkg.time !== undefined ? String(pkg.time) : '1';
    return Array.isArray(sale.times) && sale.times.includes(pkgTime);
  }
  return true; // 'all'
}

function getActiveGiftRuleForPkg(pkg) {
  if (!pkg || pkg.isCustom || pkg.time === 'lifetime') return null;
  const giftRules = Array.isArray(cfgCache?.giftRules) ? cfgCache.giftRules : [];
  const nowMs = Date.now();
  return giftRules.find(r => {
    if (!r || r.enabled === false) return false;
    if (!Array.isArray(r.packageIds) || !r.packageIds.includes(pkg.id)) return false;
    const s = parseVnDateLimit(r.startDate, false);
    const e = parseVnDateLimit(r.endDate, true);
    return nowMs >= s && nowMs <= e;
  }) || null;
}

function calcCheckoutDaysAndExp(pkg, qty = 1) {
  if (!pkg || pkg.time === 'lifetime') return { baseDays: 0, bonusDays: 0, totalDays: 0, expText: t('lifetime_lbl', lang) };
  const mult = Math.max(1, Number(qty) || 1);
  const months = Number(pkg.time) || 1;
  const baseDays = (months === 12 ? 365 : 30 * months) * mult;
  const activeGift = getActiveGiftRuleForPkg(pkg);
  const bonusPerUnit = activeGift ? (Number(activeGift.bonusDays) || 0) : (Number(pkg.bonus_days || pkg.bonusDays || 0));
  const bonusDays = bonusPerUnit * mult;
  const totalDays = baseDays + bonusDays;

  const now = Date.now();
  const vnToday0 = (() => {
    const d = new Date(now + 7 * 36e5);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 36e5;
  })();
  let anchorMs = vnToday0;
  if (isRenewMode && oCache && oCache.expDate && !/vĩnh viễn|lifetime|永久/i.test(oCache.expDate)) {
    const m = String(oCache.expDate).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) {
      const curExp0 = Date.UTC(+m[3], +m[2] - 1, +m[1]) - 7 * 36e5;
      if (curExp0 >= vnToday0) anchorMs = curExp0;
    }
  }
  const expD = new Date(anchorMs + totalDays * 864e5 + 7 * 36e5);
  const expText = `${String(expD.getUTCDate()).padStart(2, '0')}/${String(expD.getUTCMonth() + 1).padStart(2, '0')}/${expD.getUTCFullYear()}`;
  return { baseDays, bonusDays, totalDays, expText };
}

function getVndCnyRate() {
  return Math.max(100, Number(cfgCache?.pkgRates?.vndCny || cfgCache?.rates?.vndCny) || 4000);
}

function formatPkgDisplayPrice(pkg, withUnitSpan = false, payMethodOverride = '') {
  if (!pkg) return '';
  if (pkg.isCustom) return pkg[lang]?.price || pkg.vi?.price || '';
  const useCny = payMethodOverride ? (payMethodOverride !== 'bank') : (lang === 'en' || lang === 'zh');
  if (useCny) return `¥${Number(pkg.cny || 0)}`;
  const vnd = Number(pkg.vnd || 0).toLocaleString('en-US');
  return withUnitSpan ? `${vnd}<span class="text-sm md:text-base font-bold ml-0.5">VND</span>` : `${vnd}VND`;
}

function renderCheckoutPackageSummary(rawPkg, effPkg) {
  if (!effPkg) return;
  const activeMethod = $('payMethod')?.value || 'bank';
  const pkgName = resolvePkgDisplayName(effPkg, lang);
  const pkgData = formatPkgDataLabel(effPkg.data || '', lang);
  const hasSale = !!effPkg.isFlashSale;
  const currPrice = formatPkgDisplayPrice(effPkg, false, activeMethod);
  const origPrice = formatPkgDisplayPrice(rawPkg || effPkg, false, activeMethod);
  const summaryEl = $('checkoutPackageCardSummary');
  if (summaryEl) {
    if (hasSale) {
      summaryEl.innerHTML = `
       <div class="flex flex-col gap-1.5 w-full">
         <div class="flex items-center justify-between gap-2">
           <span id="selectedPackageName" class="text-sm md:text-base font-black text-slate-800 dark:text-white uppercase truncate no-underline">${esc(pkgName)}</span>
           <span id="selectedPackagePrice" class="text-base md:text-lg font-black text-indigo-600 dark:text-indigo-300 shrink-0 whitespace-nowrap">${currPrice}</span>
         </div>
         <div class="flex items-center justify-between gap-2">
           <span id="selectedPackageData" class="text-xs font-bold text-slate-500 dark:text-slate-300 truncate">${esc(pkgData)}</span>
           <span class="text-xs md:text-sm font-semibold line-through text-slate-400 dark:text-slate-500 shrink-0 whitespace-nowrap">${origPrice}</span>
         </div>
       </div>
     `;
    } else {
      summaryEl.innerHTML = `
       <div class="flex justify-between items-center w-full">
         <div class="min-w-0 pr-2">
           <p id="selectedPackageName" class="text-sm md:text-base font-black text-slate-800 dark:text-white uppercase truncate no-underline">${esc(pkgName)}</p>
           <p id="selectedPackageData" class="text-xs font-bold text-slate-500 dark:text-slate-200 mt-0.5">${esc(pkgData)}</p>
         </div>
         <p id="selectedPackagePrice" class="text-lg md:text-xl font-black text-indigo-600 dark:text-indigo-300 dark:drop-shadow-[0_0_8px_rgba(165,180,252,0.8)] shrink-0 whitespace-nowrap">${currPrice}</p>
       </div>
     `;
    }
  } else {
    if ($('selectedPackageName')) $('selectedPackageName').innerText = pkgName;
    if ($('selectedPackageData')) $('selectedPackageData').innerText = pkgData;
    if ($('selectedPackagePrice')) {
      $('selectedPackagePrice').innerHTML = hasSale ? `<span class="text-indigo-600 dark:text-indigo-400 font-black">${currPrice}</span> <span class="text-xs line-through text-slate-400 font-normal ml-1.5">${origPrice}</span>` : currPrice;
    }
  }
}

function getEffectivePkg(pkg) {
  if (!pkg) return pkg;
  const sale = getActiveFlashSale();
  if (!doesFlashSaleApply(pkg, sale)) return pkg;
  const pct = sale.percent;
  const factor = (100 - pct) / 100;
  const discountedVnd = Math.max(2000, Math.round(Number(pkg.vnd || 0) * factor));
  const rawCny = Number(pkg.cny || 0);
  const discountedCny = rawCny > 0 ? Math.max(0.5, Math.round((rawCny * factor) * 10) / 10) : 0;
  return {
    ...pkg,
    isFlashSale: true,
    flashSaleTitle: sale.title,
    flashSalePercent: pct,
    vnd: discountedVnd,
    cny: discountedCny,
    originalVnd: Number(pkg.vnd || 0)
  };
}

function genHTML(rawPkg) {
  const pkg = getEffectivePkg(rawPkg);
  const p = pkg[lang] || pkg.vi;
  const pkgDisplayName = resolvePkgDisplayName(pkg, lang);
  const pkgDataDisplay = formatPkgDataLabel(pkg.data || '', lang);

  let displayTime = pkg.time === 'lifetime'
    ? t('lifetime_lbl', lang)
    : `${pkg.time} ${Number(pkg.time) > 1 ? t('months_lbl', lang) : t('month_lbl', lang)}`;
  if ((pkg.category || []).includes('usage') && !pkg.isCustom) displayTime = t('lifetime_lbl', lang);

  let devText = '';
  const devRaw = String(pkg.dev ?? '').trim();
  if (devRaw.toLowerCase().includes('unlimited') || devRaw.toLowerCase().includes('không giới hạn')) {
    devText = t('dev_unlimited_label', lang);
  } else if (devRaw.toLowerCase() === 'custom' || devRaw.toLowerCase().includes('tùy chọn')) {
    devText = t('dev_custom', lang);
  } else {
    const devNum = devRaw.replace(/\D/g, '');
    devText = devNum
      ? `${devNum} ${Number(devNum) === 1 ? t('dev_unit_one', lang) : t('dev_unit_many', lang)}`
      : trCms(devRaw, lang);
  }

  const isDisabled = isUpgradeMode && (pkg.vnd <= baseOrderPriceVnd || (oCache && pkg.id === oCache.pkgId)) && !pkg.isCustom;

  let realPriceDisplay = formatPkgDisplayPrice(pkg, true);

  // Nút hành động đăng ký / liên hệ
  const btn = isDisabled ? `<button disabled class="w-full bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500 font-bold py-3 rounded-xl text-sm cursor-not-allowed">${esc(t('unavailable', lang))}</button>` : pkg.isCustom ? `<a href="#footerArea" class="w-full block text-center bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 font-bold py-3 rounded-xl text-sm hover:bg-red-600 hover:text-white transition">${esc(t('btn_contact', lang))}</a>` : `<button onclick="openCheckout('${pkg.id}')" class="w-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-bold py-3 rounded-xl text-sm hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-500 dark:hover:text-white dark:hover:shadow-[0_0_15px_rgba(99,102,241,0.5)] transition">${esc(t('btn_buy', lang))}</button>`;

  const resolveTagText = tagObj => {
    if (!tagObj) return '';
    if (typeof tagObj === 'object') {
      const cand = tagObj[lang];
      if (cand && (lang === 'vi' || normWs(cand) !== normWs(tagObj.vi || ''))) return cand;
      return trCms(tagObj.vi || cand || '', lang);
    }
    return trCms(tagObj, lang);
  };

  // Bố cục các Tag góc thẻ: Góc Trái và Góc Phải độc lập
  const leftBadges = [pkg.tag2 ? `<span class="bg-blue-500 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(resolveTagText(pkg.tag2))}</span>` : '', pkg.tag4 ? `<span class="bg-purple-600 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(resolveTagText(pkg.tag4))}</span>` : ''].filter(Boolean).join('');

  const rightBadges = [pkg.tag1 ? `<span class="bg-red-500 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(resolveTagText(pkg.tag1))}</span>` : '', pkg.tag3 ? `<span class="bg-amber-500 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(resolveTagText(pkg.tag3))}</span>` : ''].filter(Boolean).join('');

  const hasCornerBadges = leftBadges || rightBadges;

  // Badge Flash Sale: Hiệu ứng heartbeat xung quanh, không nhấp nháy mờ rõ
  const flashSaleBadge = pkg.isFlashSale ? `<div class="inline-flex items-center gap-1 bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 text-white font-black text-[10px] md:text-[11px] px-2.5 py-0.5 rounded-full shadow-md btn-heartbeat shrink-0"><i class="fas fa-bolt text-[9px] text-yellow-300" aria-hidden="true"></i><span>${esc(trCms(pkg.flashSaleTitle || 'Flash Sale', lang))} -${pkg.flashSalePercent}%</span></div>` : '';

  // Tra cứu Gift Rule đang có hiệu lực cho gói này từ cfgCache (dùng chung parseVnDateLimit cấp module)
  const giftRules = Array.isArray(cfgCache?.giftRules) ? cfgCache.giftRules : [];
  const nowMs = Date.now();

  const matchedGift = giftRules.find(r => {
    if (!r || r.enabled === false) return false;
    if (!Array.isArray(r.packageIds) || !r.packageIds.includes(pkg.id)) return false;
    const s = parseVnDateLimit(r.startDate, false);
    const e = parseVnDateLimit(r.endDate, true);
    return nowMs >= s && nowMs <= e;
  });

  // Tem sticker quà tặng (Ưu tiên Gift Rule -> fallback dữ liệu cũ nếu có)
  const promoStickerText = matchedGift ? (matchedGift.sticker || matchedGift.name) : (pkg.promo_sticker || '');
  const promoStickerBadge = promoStickerText ? `<div class="inline-flex items-center gap-1 bg-gradient-to-r from-rose-500 to-pink-500 text-white font-black text-[10px] md:text-[11px] px-2.5 py-0.5 rounded-full shadow-sm shrink-0"><i class="fas fa-gift text-[9px]" aria-hidden="true"></i><span>${esc(trCms(promoStickerText, lang))}</span></div>` : '';

  const inlineBadges = (flashSaleBadge || promoStickerBadge) ? `<div class="flex items-center gap-1.5 flex-wrap justify-end mb-1">${flashSaleBadge}${promoStickerBadge}</div>` : '';

  let originalPriceDisplay = '';
  if (pkg.isFlashSale) {
    if (lang === 'zh' || lang === 'en') {
      originalPriceDisplay = `<span class="text-xs md:text-sm font-semibold line-through text-slate-400 dark:text-slate-500 ml-2">¥${rawPkg.cny || 0}</span>`;
    } else {
      originalPriceDisplay = `<span class="text-xs md:text-sm font-semibold line-through text-slate-400 dark:text-slate-500 ml-2">${Number(rawPkg.vnd || 0).toLocaleString('en-US')} VND</span>`;
    }
  }

  const priceHTML = pkg.isCustom ? `<div class="text-xl font-black text-red-600 dark:text-red-400 mb-4 border-b border-slate-100 dark:border-white/10 pb-4 mt-2">${esc(trCms(p.price || '', lang))}</div>` : `<div class="mb-4 border-b border-slate-100 dark:border-white/10 pb-3 mt-1.5 flex flex-wrap items-baseline"><span class="text-2xl md:text-3xl font-black text-indigo-600 dark:text-white price-glow">${realPriceDisplay}</span>${originalPriceDisplay}</div>`;

  // Chữ hiển thị cạnh thời hạn: Ưu tiên Gift Rule
  const fmtBonusDays = d => {
    const dayWord = Number(d) === 1 ? t('day_word_one', lang) : t('day_word_many', lang);
    return lang === 'zh' ? `(+${d}${dayWord})` : `(+${d} ${dayWord})`;
  };
  let bonusLabel = '';
  if (matchedGift) {
    if (matchedGift.bonusText) {
      bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">(${esc(trCms(matchedGift.bonusText, lang))})</span>`;
    } else if (Number(matchedGift.bonusDays) > 0) {
      bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">${fmtBonusDays(matchedGift.bonusDays)}</span>`;
    }
  } else if (pkg.bonus_text) {
    bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">(${esc(trCms(pkg.bonus_text, lang))})</span>`;
  } else if (Number(pkg.bonus_days) > 0 && !pkg.promo_sticker) {
    bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">${fmtBonusDays(pkg.bonus_days)}</span>`;
  }

  const extraFeats = Array.isArray(pkg.features) && pkg.features.length ? pkg.features : ['Băng thông lên đến 3Gbps'];
  const featsHtml = extraFeats.map(f => `
   <li class="flex items-center gap-2">
     <i class="fas fa-check-circle text-green-500 shrink-0"></i>
     <span class="feat-text">${esc(trCms(f, lang))}</span>
   </li>
 `).join('');

  return `
 <div class="bg-white dark:bg-[#0a0a0a] p-5 md:p-6 rounded-3xl border border-slate-100 dark:border-white/10 shadow-sm relative flex flex-col justify-between transition-all duration-300 transform hover:-translate-y-2 hover:scale-[1.02] neon-animated-card mt-4 md:mt-0 ${isDisabled ? 'pkg-disabled' : ''}">
   ${leftBadges ? `<div class="absolute -top-3 left-4 flex items-center gap-1.5 z-10">${leftBadges}</div>` : ''}
   ${rightBadges ? `<div class="absolute -top-3 right-4 flex items-center gap-1.5 z-10">${rightBadges}</div>` : ''}
   <div class="${hasCornerBadges ? 'pt-2' : ''}">
    <div class="flex items-center justify-between gap-2 mb-1">
      <h3 class="font-extrabold text-lg md:text-xl dark:text-white truncate leading-snug flex-1 no-underline">${esc(pkgDisplayName)}</h3>
      <div class="shrink-0 flex items-center justify-end min-h-[22px]">
        ${flashSaleBadge || ''}
      </div>
    </div>
    <div class="flex items-center justify-between gap-2 text-xs font-bold text-slate-500 dark:text-slate-300 leading-tight mb-2">
      <span class="truncate">${displayTime}${bonusLabel}</span>
      <div class="shrink-0 flex items-center justify-end min-h-[22px]">
        ${promoStickerBadge || ''}
      </div>
    </div>
    ${priceHTML}
     <ul class="text-xs md:text-sm space-y-2.5 mb-6 font-medium text-slate-600 dark:text-white">
       <!-- TÁCH RỜI NHÃN VÀ GIÁ TRỊ THÀNH 2 THẺ ĐỘC LẬP ĐỂ KHÔNG BỊ LỖI BĂM THẺ [[1]] -->
       <li class="flex items-center gap-2">
         <i class="fas fa-check-circle text-green-500 shrink-0"></i>
         <span>${esc(t('data_label', lang))}</span> <b class="dark:text-white font-black">${esc(pkgDataDisplay)}</b>
       </li>
       <li class="flex items-center gap-2">
         <i class="fas fa-check-circle text-green-500 shrink-0"></i>
         <span>${esc(t('dev_label', lang))}</span> <b class="dark:text-white font-black">${esc(devText)}</b>
       </li>
       ${featsHtml}
     </ul>
   </div>
   ${btn}
 </div>`;
}

let currentPackageFilter = getIndexSubState('pkgFilter', 'all');

function renderPackages(filter, opts = {}) {
  const nextFilter = filter || currentPackageFilter || 'all';
  currentPackageFilter = nextFilter;
  if (filter && !opts.skipPersist) saveIndexSubState('pkgFilter', nextFilter);
  ['htab', 'ptab'].forEach(p => ['all', 'travel', 'cycle', 'usage'].forEach(t => {
    const b = $(`${p}-${t}`);
    if (!b) return;
    if (t === nextFilter) {
      b.classList.add('active', 'bg-indigo-600', 'text-white');
      b.classList.remove('text-slate-600', 'dark:text-slate-300');
    } else {
      b.classList.remove('active', 'bg-indigo-600', 'text-white');
      b.classList.add('text-slate-600', 'dark:text-slate-300');
    }
  }));
  // Lọc bỏ toàn bộ gói có flag hidden để CSS grid tự động co dồn card lên hàng trên
  const visiblePkgs = pkgs.filter(p => !p.hidden && (nextFilter === 'all' || (p.category && p.category.includes(nextFilter))));
  const html = visiblePkgs.map(genHTML).join('');
  if ($('packagesContainerHome')) $('packagesContainerHome').innerHTML = html;
  if ($('packagesContainerPortal')) $('packagesContainerPortal').innerHTML = html;
}

function startUpgrade() {
  isUpgradeMode = true;
  isRenewMode = false;
  upgradeConfirmed = false;
  const cur = pkgs.find(p => p.id === oCache.pkgId) || pkgs.find(p => p.vi.name === oCache.pkgName && p.data === oCache.pkgData);
  baseOrderPriceVnd = cur ? cur.vnd : (Number(oCache.totalVnd) > 0 ? Number(oCache.totalVnd) / Math.max(1, Number(oCache.qty) || 1) : 0);
  baseOrderPriceCny = cur ? cur.cny : (Number(oCache.totalCny) > 0 ? Number(oCache.totalCny) / Math.max(1, Number(oCache.qty) || 1) : 0);
  switchPortalTab('p-store', true);
  renderPackages('all');
  showToast(t('select_higher', lang), 'info');
}

function startRenew() {
  disableUpgradeMode();
  isRenewMode = true;
  switchPortalTab('p-store', true);
  showToast(t('select_renew_pkg', lang), 'info');
}

function openCheckout(id, overridePkgs) {
  const pkgList = Array.isArray(overridePkgs) ? overridePkgs : pkgs;
  const raw = pkgList.find(p => p.id === id);
  currentPackage = getEffectivePkg(raw) || raw;
  const co = $('checkoutSection');
  if ($('view-portal')?.classList.contains('active')) $('p-store')?.appendChild(co);
  else $('view-store')?.appendChild(co);
  co?.classList.remove('hidden');
  co?.scrollIntoView({ behavior: 'smooth' });
  renderCheckoutPackageSummary(raw, currentPackage);

  const hideEmail = isUpgradeMode || isRenewMode;
  if (!hideEmail) {
    $('orderForm')?.reset();
    if ($('cusEmail')) $('cusEmail').value = '';
    if ($('cusZalo')) $('cusZalo').value = '';
    if ($('needSupport')) $('needSupport').checked = true;
    if ($('payMethod')) $('payMethod').value = 'bank';
    clearSubDecisionWarning();
  }
  $('emailBlock').classList.toggle('hidden', hideEmail);
  $('cusEmail').required = !hideEmail;
  $('checkoutTitle').innerText = isUpgradeMode ? t('upgrade_confirm_title', lang) : (isRenewMode ? t('renew_confirm_title', lang) : t('checkout_title', lang));
  $('upgradePriceNote').classList.toggle('hidden', !isUpgradeMode);
  currentOrderId = '';
  upgradeConfirmed = false;
  currentAppliedCoupon = null;
  if ($('couponInput')) $('couponInput').value = '';
  if ($('couponAppliedMsg')) $('couponAppliedMsg').classList.add('hidden');

  // Reset và thiết lập trạng thái khối lựa chọn vòng đời link sub
  emailLookupSeq++;
  emailLookupState = isRenewMode ? 'found' : 'idle';
  currentSubDecision = '';
  detectedRenewOf = (isRenewMode && oCache) ? oCache.id : '';
  existingCustomerLinks = [];
  lastCheckedEmail = '';
  document.querySelectorAll('input[name="subLinkDecisionRadio"]').forEach(r => {
    r.checked = false;
  });
  updateSubDecisionUI('');
  // v1 — 2026-11-06 20:15 (UTC+7) — Khi gia hạn từ Portal chỉ lấy đúng Link Sub thuộc schemaField của web hiện tại
  const subWrap = $('subLinkLifecycleWrap');
  if (subWrap) {
    subWrap.classList.remove('hidden');
    if ((isRenewMode || isUpgradeMode) && oCache) {
      const eff = getEffectiveSubLink(oCache);
      const links = [{
        index: eff.index,
        url: `ORDER_REF:${oCache.id}`,
        orderId: oCache.id,
        name: `Link Sub #${eff.index} (${t('sub_order_ref', lang, { id: oCache.id })})`
      }];
      existingCustomerLinks = links;
      populateTargetLinks(links);
      lockSubDecisionUI('KEEP_EXISTING', isUpgradeMode ? 'sub_lock_upgrade_msg' : 'sub_lock_renew_msg');
    } else {
      // Mặc định luôn hiện sẵn cả hai lựa chọn ở trạng thái KHÓA khi mới mở checkout
      lockSubDecisionUI('CREATE_NEW', 'sub_lock_enter_email');
      const multiWrap = $('multiLinkSelectorWrap');
      if (multiWrap) multiWrap.classList.add('hidden');
    }
  }

  // Bật/Tắt ô nhập mã giảm giá theo cài đặt từ admin (ẩn khi nâng cấp)
  const couponEnabled = (cfgCache && (cfgCache.couponEnabled !== undefined ? cfgCache.couponEnabled : (cfgCache.cms && cfgCache.cms.settings && cfgCache.cms.settings.couponEnabled))) !== false;
  const cWrap = $('couponBlockWrap');
  if (cWrap) cWrap.classList.toggle('hidden', !couponEnabled || isUpgradeMode);

  renderDurationSelector(currentPackage);
  selectDuration(1);
  if (!hideEmail) selectPayMethod('bank');
  toggleZalo();
  if (!hideEmail && $('cusEmail')) {
    // Luôn để trống ô email khi mua mới trong Portal (tránh dính email che dun***)
    $('cusEmail').value = '';
  }
  document.body.classList.add('checkout-active');
  renderPaymentBox();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => updateFloatingSupportVisibility());
  } else {
    updateFloatingSupportVisibility();
  }
}

function renderDurationSelector(pkg) {
  const block = $('durationBlock');
  if (!block) return;

  // 1. Gói Vĩnh viễn (lifetime)
  if (pkg.time === 'lifetime') {
    block.innerHTML = `
   <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2" data-i18n="pkg_duration_label">${esc(t('pkg_duration_label', lang))}</label>
   <div class="grid grid-cols-1 gap-2 text-center">
    <button type="button" id="dur-btn-1" class="dur-btn active !bg-indigo-600 !text-white font-bold py-2.5 rounded-xl text-sm shadow-md">
     <i class="fas fa-infinity mr-1.5" aria-hidden="true"></i><span data-i18n="pkg_duration_lifetime">${esc(t('pkg_duration_lifetime', lang))}</span>
    </button>
   </div>
   <div id="priceCalculation" class="mt-3 text-sm font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/30 p-2.5 rounded-lg text-center"></div>
  `;
    currentDurationMode = 1;
    return;
  }

  // 2. Gói 1 Năm (time: 12) - Gán ID chuẩn dur-btn-1 để luôn sáng viền tím / nền tím đúng chuẩn
  if (pkg.time === 12) {
    block.innerHTML = `
   <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2" data-i18n="pkg_duration_label">${esc(t('pkg_duration_label', lang))}</label>
   <div class="grid grid-cols-1 gap-2 text-center">
    <button type="button" id="dur-btn-1" class="dur-btn active !bg-indigo-600 !text-white font-bold py-2.5 rounded-xl text-sm shadow-md" data-i18n="pkg_duration_year">
     ${esc(t('pkg_duration_year', lang))}
    </button>
   </div>
   <div id="priceCalculation" class="mt-3 text-sm font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/30 p-2.5 rounded-lg text-center"></div>
  `;
    currentDurationMode = 1;
    return;
  }

  // 3. Gói chu kỳ 3 tháng (ví dụ Combo)
  if (pkg.time === 3) {
    const mUnit = lang === 'en' ? 'M' : (lang === 'zh' ? '月' : 'T');
    block.innerHTML = `
   <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2" data-i18n="choose_cycle">${esc(t('choose_cycle', lang))}</label>
   <div class="grid grid-cols-5 gap-1 sm:gap-2 text-center">
    <button type="button" onclick="selectDuration(1)" id="dur-btn-1" class="dur-btn min-w-0 px-0.5 active bg-indigo-600 text-white border border-indigo-600 font-bold py-2 rounded-lg text-xs md:text-sm">3${mUnit} <span class="text-[9px] font-normal block sm:inline leading-tight">(x1)</span></button>
    <button type="button" onclick="selectDuration(2)" id="dur-btn-2" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">6${mUnit} <span class="text-[9px] font-normal block sm:inline leading-tight">(x2)</span></button>
    <button type="button" onclick="selectDuration(3)" id="dur-btn-3" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">9${mUnit} <span class="text-[9px] font-normal block sm:inline leading-tight">(x3)</span></button>
    <button type="button" onclick="selectDuration(4)" id="dur-btn-4" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">12${mUnit} <span class="text-[9px] font-normal block sm:inline leading-tight">(x4)</span></button>
    <button type="button" onclick="selectDuration('custom')" id="dur-btn-custom" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">X${mUnit} <span class="text-[9px] font-normal block sm:inline leading-tight" data-i18n="cycle_custom_hint">${esc(t('cycle_custom_hint', lang))}</span></button>
   </div>
   <div id="customDurWrap" class="hidden mt-3"><div class="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded-lg border border-indigo-100 dark:border-indigo-500/30"><label class="text-xs font-bold text-indigo-800 dark:text-indigo-300 whitespace-nowrap pl-1" data-i18n="input_cycles_quarter">${esc(t('input_cycles_quarter', lang))}</label><input type="number" id="customDurInput" min="1" max="40" value="2" oninput="calculateTotal()" class="w-full p-2 text-sm border border-slate-300 dark:border-white/20 rounded outline-none font-bold bg-white dark:bg-black text-center text-slate-800 dark:text-white"></div></div>
   <div id="priceCalculation" class="mt-3 text-sm font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/30 p-2.5 rounded-lg text-center"></div>
  `;
    currentDurationMode = 1;
    return;
  }

  // 4. Gói 1 tháng thông thường (mặc định)
  block.innerHTML = `
  <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2" data-i18n="choose_dur">${esc(t('choose_dur', lang))}</label>
  <div class="grid grid-cols-5 gap-1.5 sm:gap-2 text-center">
    <button type="button" onclick="selectDuration(1)" id="dur-btn-1" class="dur-btn min-w-0 px-0.5 active bg-indigo-600 text-white border border-indigo-600 font-bold py-2 rounded-lg text-xs sm:text-sm">1 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">${esc(t('month_lbl', lang))}</span></button>
    <button type="button" onclick="selectDuration(3)" id="dur-btn-3" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">3 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="months_lbl">${esc(t('months_lbl', lang))}</span></button>
    <button type="button" onclick="selectDuration(6)" id="dur-btn-6" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">6 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="months_lbl">${esc(t('months_lbl', lang))}</span></button>
    <button type="button" onclick="selectDuration(12)" id="dur-btn-12" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">12 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="months_lbl">${esc(t('months_lbl', lang))}</span></button>
    <button type="button" onclick="selectDuration('custom')" id="dur-btn-custom" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">X <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">${esc(t('month_lbl', lang))}</span></button>
  </div>
  <div id="customDurWrap" class="hidden mt-3"><div class="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded-lg border border-indigo-100 dark:border-indigo-500/30"><label class="text-xs font-bold text-indigo-800 dark:text-indigo-300 whitespace-nowrap pl-1" data-i18n="input_months">${esc(t('input_months', lang))}</label><input type="number" id="customDurInput" min="1" max="120" value="2" oninput="calculateTotal()" class="w-full p-2 text-sm border border-slate-300 dark:border-white/20 rounded outline-none focus:border-indigo-500 font-bold bg-white dark:bg-black text-center text-slate-800 dark:text-white"></div></div>
  <div id="priceCalculation" class="mt-3 text-sm font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/30 p-2.5 rounded-lg text-center"></div>
 `;
  currentDurationMode = 1;
}

function selectDuration(m) {
  currentDurationMode = m;
  document.querySelectorAll('.dur-btn').forEach(b => {
    b.classList.remove('bg-indigo-600', 'border-indigo-600', 'text-white', 'active');
    b.classList.add('bg-white', 'dark:bg-[#0a0a0c]', 'text-slate-600', 'dark:text-zinc-300', 'border-slate-200', 'dark:border-white/15');
  });
  const ab = $('dur-btn-' + m);
  if (ab) {
    ab.classList.remove('bg-white', 'dark:bg-[#0a0a0c]', 'text-slate-600', 'dark:text-zinc-300', 'border-slate-200', 'dark:border-white/15');
    ab.classList.add('bg-indigo-600', 'border-indigo-600', 'text-white', 'active');
  }
  const wrap = $('customDurWrap');
  if (wrap) wrap.classList.toggle('hidden', m !== 'custom');
  const customInp = $('customDurInput');
  if (customInp) {
    customInp.disabled = m !== 'custom';
    if (m !== 'custom' && (parseInt(customInp.value, 10) || 0) < 1) customInp.value = '2';
  }
  calculateTotal();
}

function selectPayMethod(method) {
  if ($('payMethod')) $('payMethod').value = method;
  document.querySelectorAll('.pay-btn').forEach(b => {
    b.classList.remove('active', 'border-indigo-500', 'bg-indigo-50', 'text-indigo-700');
    b.classList.add('border-slate-200', 'text-slate-600');
  });
  const ab = $('pay-btn-' + method);
  if (ab) {
    ab.classList.remove('border-slate-200', 'text-slate-600');
    ab.classList.add('active', 'border-indigo-500', 'bg-indigo-50', 'text-indigo-700');
  }
  preloadStaticPaymentQrs();
  if (currentPackage) {
    const raw = pkgs.find(p => p.id === currentPackage.id) || currentPackage;
    renderCheckoutPackageSummary(raw, currentPackage);
  }
  calculateTotal();
}

let currentAppliedCoupon = null;

function applyCouponCode() {
  const inp = $('couponInput');
  const msg = $('couponAppliedMsg');
  if (!inp) return;
  if (isUpgradeMode) {
    currentAppliedCoupon = null;
    if (msg) msg.classList.add('hidden');
    return;
  }
  const code = inp.value.trim().toUpperCase();
  if (!code) {
    currentAppliedCoupon = null;
    if (msg) msg.classList.add('hidden');
    calculateTotal();
    return;
  }
  const coupons = (cfgCache && (cfgCache.coupons || (cfgCache.cms && cfgCache.cms.coupons))) || [];
  const c = coupons.find(x => x && String(x.code).toUpperCase() === code);
  if (!c || c.enabled === false) {
    currentAppliedCoupon = null;
    if (msg) {
      msg.textContent = t('coupon_not_found', lang);
      msg.className = 'mt-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1';
      msg.classList.remove('hidden');
    }
    showToast(t('coupon_not_found_toast', lang), 'error');
    calculateTotal();
    return;
  }

  const now = Date.now();
  if (c.startDate) {
    const sTs = parseVnDateLimit(c.startDate, false);
    if (!isNaN(sTs) && now < sTs) {
      currentAppliedCoupon = null;
      if (msg) {
        msg.textContent = t('coupon_not_started', lang);
        msg.className = 'mt-1.5 text-[11px] font-bold text-amber-600 flex items-center gap-1';
        msg.classList.remove('hidden');
      }
      showToast(t('coupon_not_started', lang), 'warn');
      calculateTotal();
      return;
    }
  }
  const expStr = c.expiry || c.endDate;
  if (expStr) {
    const eTs = parseVnDateLimit(expStr, true);
    if (!isNaN(eTs) && now > eTs) {
      currentAppliedCoupon = null;
      if (msg) {
        msg.textContent = t('coupon_expired', lang);
        msg.className = 'mt-1.5 text-[11px] font-bold text-rose-600 flex items-center gap-1';
        msg.classList.remove('hidden');
      }
      showToast(t('coupon_expired', lang), 'warn');
      calculateTotal();
      return;
    }
  }
  const limit = Number(c.maxUsage || c.usageLimit) || 0;
  if (limit > 0 && Number(c.usedCount || 0) >= limit) {
    currentAppliedCoupon = null;
    if (msg) {
      msg.textContent = t('coupon_exhausted', lang);
      msg.className = 'mt-1.5 text-[11px] font-bold text-rose-600 flex items-center gap-1';
      msg.classList.remove('hidden');
    }
    showToast(t('coupon_exhausted', lang), 'warn');
    calculateTotal();
    return;
  }
  const baseVnd = currentPackage ? (Number(currentPackage.vnd || 0) * (currentMultiplier || 1)) : (currentTotalVnd || 0);
  const minSpend = Number(c.minSpend || c.minOrder) || 0;
  if (minSpend > 0 && baseVnd < minSpend) {
    currentAppliedCoupon = null;
    const minStr = minSpend.toLocaleString('en-US');
    if (msg) {
      msg.textContent = t('coupon_min_spend', lang, { min: minStr });
      msg.className = 'mt-1.5 text-[11px] font-bold text-amber-600 flex items-center gap-1';
      msg.classList.remove('hidden');
    }
    showToast(t('coupon_min_spend', lang, { min: minStr }), 'warn');
    calculateTotal();
    return;
  }

  currentAppliedCoupon = c;
  calculateTotal();
  if (msg) {
    const isPct = c.type === 'percent';
    const valText = isPct ? `${c.value}%` : `${c.value.toLocaleString('en-US')}đ`;
    msg.innerHTML = t('coupon_applied_html', lang, { code: esc(c.code), val: esc(valText) });
    msg.className = 'mt-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1';
    msg.classList.remove('hidden');
  }
  showToast(t('coupon_applied_toast', lang, { code: c.code }));
}
window.applyCouponCode = applyCouponCode;

function calculateTotal() {
  if (!currentPackage) return;
  currentMultiplier = currentDurationMode === 'custom' ? Math.max(1, Math.min(120, parseInt($('customDurInput')?.value) || 1)) : currentDurationMode;
  const m = $('payMethod').value;
  const isCnyPay = m === 'alipay' || m === 'wechat' || m === 'weixin';
  const pCalc = $('priceCalculation');
  if (isUpgradeMode) {
    currentTotalVnd = Math.max(0, (currentPackage.vnd - baseOrderPriceVnd) * currentMultiplier);
    currentTotalCny = parseFloat((Math.max(0, currentPackage.cny - baseOrderPriceCny) * currentMultiplier).toFixed(2));
    const dpVnd = currentPackage.vnd - baseOrderPriceVnd;
    const dpCny = parseFloat((Math.max(0, currentPackage.cny - baseOrderPriceCny)).toFixed(2));
    const noteStr = isCnyPay ? `¥${dpCny}` : `${dpVnd.toLocaleString('en-US')}VND`;
    const calcStr = isCnyPay ? `¥${currentTotalCny}` : `${currentTotalVnd.toLocaleString('en-US')}VND`;
    const upNote = $('upgradePriceNote');
    if (upNote) upNote.innerHTML = t('upgrade_unit_note', lang, { rate: esc(noteStr) });
    if (pCalc) pCalc.textContent = t('upgrade_diff_calc', lang, { months: currentMultiplier, amount: calcStr });
  } else {
    currentTotalVnd = currentPackage.vnd * currentMultiplier;
    currentTotalCny = parseFloat((currentPackage.cny * currentMultiplier).toFixed(2));
    const isOneTime = currentPackage.time === 12 || currentPackage.time === 'lifetime';
    let calcStr = isCnyPay ? (isOneTime ? `¥${currentTotalCny}` : `¥${currentPackage.cny} × ${currentMultiplier} = ¥${currentTotalCny}`) : (isOneTime ? `${currentTotalVnd.toLocaleString('en-US')}VND` : `${currentPackage.vnd.toLocaleString('en-US')}VND × ${currentMultiplier} = ${currentTotalVnd.toLocaleString('en-US')}VND`);
    if (currentPackage.isFlashSale) {
      calcStr += ` <span class="text-[11px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800 ml-1.5 inline-flex items-center gap-1"><i class="fas fa-bolt text-[9px]"></i>-${currentPackage.flashSalePercent}%</span>`;
    }

    if (currentAppliedCoupon) {
      const minSpend = Number(currentAppliedCoupon.minSpend || currentAppliedCoupon.minOrder) || 0;
      if (minSpend > 0 && currentTotalVnd < minSpend) {
        currentAppliedCoupon = null;
        const msg = $('couponAppliedMsg');
        if (msg) msg.classList.add('hidden');
      }
    }

    const durInfo = calcCheckoutDaysAndExp(currentPackage, currentMultiplier);
    const durT = {
      total: t('calc_total_label', lang),
      day: t('calc_day_unit', lang),
      bonus: t('calc_bonus_unit', lang),
      couponPaid: t('calc_coupon_paid', lang)
    };
    const durSummaryHtml = durInfo.totalDays > 0
      ? `<div class="mt-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-center gap-1"><span>${durT.total} <b>${durInfo.baseDays} ${durT.day}</b>${durInfo.bonusDays > 0 ? ` <span class="text-rose-600 dark:text-rose-400 font-black">+ ${durInfo.bonusDays} ${durT.bonus} = ${durInfo.totalDays} ${durT.day}</span>` : ''}</span></div>`
      : '';

    if (currentAppliedCoupon) {
      const isPct = currentAppliedCoupon.type === 'percent';
      let disc = isPct ? Math.round((currentTotalVnd * currentAppliedCoupon.value) / 100) : currentAppliedCoupon.value;
      if (currentAppliedCoupon.maxDiscount && disc > currentAppliedCoupon.maxDiscount) disc = currentAppliedCoupon.maxDiscount;
      if (disc > currentTotalVnd - 2000) disc = Math.max(0, currentTotalVnd - 2000);
      currentTotalVnd = Math.max(2000, currentTotalVnd - disc);

      const vndCnyRate = getVndCnyRate();
      let discCny = 0;
      if (currentTotalCny > 0) {
        if (isPct) {
          discCny = Math.round((currentTotalCny * (Number(currentAppliedCoupon.value) || 0) / 100) * 100) / 100;
          if (Number(currentAppliedCoupon.maxDiscount) > 0) {
            const maxDiscCny = Math.round((Number(currentAppliedCoupon.maxDiscount) / vndCnyRate) * 100) / 100;
            if (discCny > maxDiscCny) discCny = maxDiscCny;
          }
        } else {
          const cappedFixedVnd = Number(currentAppliedCoupon.maxDiscount) > 0 ? Math.min(Number(currentAppliedCoupon.value) || 0, Number(currentAppliedCoupon.maxDiscount)) : (Number(currentAppliedCoupon.value) || 0);
          discCny = Math.round((cappedFixedVnd / vndCnyRate) * 100) / 100;
        }
        if (discCny > currentTotalCny - 0.5) discCny = Math.max(0, Math.round((currentTotalCny - 0.5) * 100) / 100);
        currentTotalCny = Math.max(0.5, Math.round((currentTotalCny - discCny) * 100) / 100);
      }

      if (pCalc) {
        if (isCnyPay) {
          pCalc.innerHTML = `${calcStr}<div class="text-emerald-600 dark:text-emerald-400 font-black text-xs mt-1">${esc(currentAppliedCoupon.code)} (-¥${discCny}) → ${durT.couponPaid} <b>¥${currentTotalCny}</b></div>${durSummaryHtml}`;
        } else {
          pCalc.innerHTML = `${calcStr}<div class="text-emerald-600 dark:text-emerald-400 font-black text-xs mt-1">${esc(currentAppliedCoupon.code)} (-${disc.toLocaleString('en-US')}đ) → ${durT.couponPaid} <b>${currentTotalVnd.toLocaleString('en-US')}VND</b></div>${durSummaryHtml}`;
        }
      }
    } else {
      if (pCalc) pCalc.innerHTML = `${calcStr}${durSummaryHtml}`;
    }
  }
  renderPaymentBox();
}

function toggleZalo() {
  const cb = $('needSupport');
  const z = $('cusZalo');
  if (!z) return;
  const showZalo = cb ? !!cb.checked : !z.classList.contains('hidden');
  z.classList.toggle('hidden', !showZalo);
  z.disabled = !showZalo;
  z.required = showZalo && !(isUpgradeMode || isRenewMode);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e2) {}
  }
  showToast(t('copy_success', lang));
}
const EMAIL_VERIFY_STORAGE_KEY = 'vpn_email_verify_tokens';
let pendingEmailVerifyAction = null; // { idx, mode: 'copy' | 'qr' | 'import', app?: 'hiddify' | 'flclash' | 'karing' }
const APP_IMPORT_META = {
  hiddify: { label: 'Hiddify', logo: '/assets/apps/hiddify.svg' },
  flclash: { label: 'FlClash', logo: '/assets/apps/flclash.png' },
  karing: { label: 'Karing', logo: '/assets/apps/karing.png' }
};
let portalExtraSlotsExpanded = false;
let portalExtraSlotsOrderId = '';

function isOneClickImportEnabled(o) {
  if (o && o.oneClickImportEnabled !== undefined) return o.oneClickImportEnabled !== false;
  if (cfgCache && cfgCache.oneClickImportEnabled === false) return false;
  return true;
}

function getCollapsedSubSlotsConfig(o) {
  const enabled = (o && o.collapseSubSlots !== undefined)
    ? (o.collapseSubSlots === true)
    : (cfgCache && cfgCache.collapseSubSlots === true);
  if (!enabled) return [];
  const raw = (o && Array.isArray(o.collapsedSubSlotList))
    ? o.collapsedSubSlotList
    : (cfgCache && Array.isArray(cfgCache.collapsedSubSlotList) ? cfgCache.collapsedSubSlotList : [2, 3]);
  return [1, 2, 3].filter(n => raw.map(Number).includes(n)).slice(0, 2);
}

function togglePortalExtraSlots() {
  portalExtraSlotsExpanded = !portalExtraSlotsExpanded;
  const body = $('portalExtraSlotsBody');
  const btn = $('portalExtraSlotsToggle');
  const chev = $('portalExtraSlotsChevron');
  if (body) body.classList.toggle('hidden', !portalExtraSlotsExpanded);
  if (btn) btn.setAttribute('aria-expanded', portalExtraSlotsExpanded ? 'true' : 'false');
  if (chev) chev.classList.toggle('rotate-180', portalExtraSlotsExpanded);
}

function buildAppImportUrl(app, rawSubUrl) {
  const cleanUrl = String(rawSubUrl || '').trim();
  const key = String(app || '').trim().toLowerCase();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return '';
  if (key === 'hiddify') {
    const baseUrl = cleanUrl.split('#')[0];
    return `hiddify://import/${baseUrl}#VPNTrinhHg`;
  }
  if (key === 'flclash') {
    return `flclash://install-config?url=${encodeURIComponent(cleanUrl)}&name=VPNTrinhHg`;
  }
  if (key === 'karing') {
    return `karing://install-config?url=${encodeURIComponent(cleanUrl)}&name=VPNTrinhHg`;
  }
  return '';
}

function triggerAppDeepLink(deepLink) {
  if (!deepLink || typeof document === 'undefined' || !document.body) return;
  try {
    const a = document.createElement('a');
    a.href = deepLink;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {}
}

function openAppImportModal(app, deepLink, ttlSec = 0) {
  const meta = APP_IMPORT_META[app];
  const m = $('appImportModal');
  if (!meta || !m || !deepLink) return;
  const titleEl = $('appImportModalTitle');
  const descEl = $('appImportModalDesc');
  const actionEl = $('appImportModalAction');
  if (titleEl) titleEl.textContent = t('app_import_title', lang);
  if (descEl) {
    const ttlPart = ttlSec > 0 ? t('app_import_ttl_part', lang, { sec: ttlSec }) : '';
    descEl.innerHTML = t('app_import_desc_ttl', lang, { ttl: ttlPart, app: esc(meta.label) });
  }
  if (actionEl) {
    actionEl.href = deepLink;
    actionEl.textContent = t('app_import_btn_app', lang, { app: meta.label });
  }
  m.classList.remove('hidden');
  lockBodyScroll();
  pushOverlayState('app_import');
}

function closeAppImportModal(fromPop) {
  const m = $('appImportModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  const actionEl = $('appImportModalAction');
  if (actionEl) actionEl.href = '#';
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'app_import') history.back();
}

function normOrderIdClean(v) {
  return String(v || '').trim().toUpperCase().replace(/[-_.\s]/g, '');
}

function getStoredEmailVerifyToken(orderId, idx) {
  try {
    const map = JSON.parse(localStorage.getItem(EMAIL_VERIFY_STORAGE_KEY) || '{}');
    const key = `${normOrderIdClean(orderId)}_${idx}`;
    const entry = map && map[key];
    if (!entry || !entry.token) return '';
    if (entry.expiresAt && Date.now() >= Number(entry.expiresAt)) {
      delete map[key];
      localStorage.setItem(EMAIL_VERIFY_STORAGE_KEY, JSON.stringify(map));
      return '';
    }
    return String(entry.token);
  } catch (e) {
    return '';
  }
}

function setStoredEmailVerifyToken(orderId, idx, token, expiresAt) {
  try {
    const map = JSON.parse(localStorage.getItem(EMAIL_VERIFY_STORAGE_KEY) || '{}');
    const now = Date.now();
    Object.keys(map).forEach(k => {
      if (!map[k] || (map[k].expiresAt && now >= Number(map[k].expiresAt))) delete map[k];
    });
    map[`${normOrderIdClean(orderId)}_${idx}`] = { token, expiresAt };
    localStorage.setItem(EMAIL_VERIFY_STORAGE_KEY, JSON.stringify(map));
  } catch (e) {}
}

function clearStoredEmailVerifyToken(orderId, idx) {
  try {
    const map = JSON.parse(localStorage.getItem(EMAIL_VERIFY_STORAGE_KEY) || '{}');
    delete map[`${normOrderIdClean(orderId)}_${idx}`];
    localStorage.setItem(EMAIL_VERIFY_STORAGE_KEY, JSON.stringify(map));
  } catch (e) {}
}

function resolveSlotIndex(id, idx) {
  if (idx && [1, 2, 3].includes(Number(idx))) return Number(idx);
  if (id === 1 || id === 2 || id === 3 || id === '1' || id === '2' || id === '3') return Number(id);
  if (typeof id === 'string') {
    const m = id.match(/subLink([1-3])/);
    if (m) return Number(m[1]);
  }
  if (oCache) {
    const eff = getEffectiveSubLink(oCache);
    return eff.index;
  }
  return 1;
}

function openEmailVerifyModal(idx, mode, app = '') {
  pendingEmailVerifyAction = { idx, mode, app: app || '' };
  const m = $('emailVerifyModal');
  const inp = $('emailVerifyInput');
  if (!m) return;
  if (inp) inp.value = '';
  m.classList.remove('hidden');
  lockBodyScroll();
  pushOverlayState('email_verify');
  setTimeout(() => inp?.focus(), 80);
}

function closeEmailVerifyModal(fromPop) {
  const m = $('emailVerifyModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'email_verify') history.back();
}

async function submitEmailVerifyModal(e) {
  e.preventDefault();
  if (!oCache || !oCache.id || !pendingEmailVerifyAction) return;
  const emailVal = ($('emailVerifyInput')?.value || '').trim();
  if (!emailVal) return;
  const btn = $('btnEmailVerifySubmit');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1.5" aria-hidden="true"></i>${esc(t('verifying_btn', lang))}`;
  }
  const { idx, mode, app } = pendingEmailVerifyAction;
  try {
    const res = await wpost('/api/public/verify_email', { orderId: oCache.id, infoIndex: idx, email: emailVal });
    if (!res || !res.ok || !res.data || !res.data.token) {
      showToast(resolveApiError(res, lang, 'ERR_EMAIL_MISMATCH'), 'error');
      return;
    }
    const token = res.data.token;
    const ttlSec = Number(res.data.ttlSeconds);
    const expiresAt = (Number.isFinite(ttlSec) && ttlSec > 0)
      ? (Date.now() + ttlSec * 1000)
      : (res.data.expiresAt || (Date.now() + 72 * 3600000));
    setStoredEmailVerifyToken(oCache.id, idx, token, expiresAt);
    pendingEmailVerifyAction = null;
    closeEmailVerifyModal(true);
    if (mode === 'qr') {
      await executeOpenQrWithToken(idx, token);
    } else if (mode === 'import') {
      await executeImportAppWithToken(idx, app, token, true, ttlSec);
    } else {
      await executeCopySubLinkWithToken(idx, token);
    }
  } catch (err) {
    showToast(t('req_err', lang), 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

async function executeImportAppWithToken(idx, app, verifyToken, justVerified = false, ttlSec = 0) {
  const meta = APP_IMPORT_META[app];
  if (!oCache || !oCache.id || !meta) return;
  try {
    const res = await wpost('/api/public/sub_link', {
      orderId: oCache.id,
      infoIndex: idx,
      verifyToken: verifyToken || ''
    });
    if (res && res.data && res.data.needEmailVerify) {
      clearStoredEmailVerifyToken(oCache.id, idx);
      openEmailVerifyModal(idx, 'import', app);
      return;
    }
    if (!res || !res.ok || !res.data || !res.data.url) {
      showToast(resolveApiError(res, lang, 'cannot_get_sub_link'), 'error');
      return;
    }
    const deepLink = buildAppImportUrl(app, res.data.url);
    if (!deepLink) {
      showToast(t('invalid_sub_for_import', lang), 'error');
      return;
    }
    triggerAppDeepLink(deepLink);
    if (justVerified) {
      openAppImportModal(app, deepLink, ttlSec);
    } else {
      showToast(t('opening_app_import', lang, { app: meta.label }));
    }
  } catch (err) {
    showToast(t('req_err', lang), 'error');
  }
}

async function importToApp(id, app) {
  if (!oCache || !oCache.id) return;
  const appKey = String(app || '').trim().toLowerCase();
  if (!APP_IMPORT_META[appKey]) return;
  const idx = resolveSlotIndex(id);
  const slotData = getEffectiveSubLink(oCache, idx);
  if (slotData.isLock) {
    showToast(t('web3_maintenance', lang), 'error');
    return;
  }
  if (!slotData.hasLink) {
    showToast(t('link_generating', lang), 'error');
    return;
  }
  let token = '';
  if (slotData.isVerify) {
    token = getStoredEmailVerifyToken(oCache.id, idx);
    if (!token) {
      openEmailVerifyModal(idx, 'import', appKey);
      return;
    }
  }
  await executeImportAppWithToken(idx, appKey, token, false, 0);
}

async function executeCopySubLinkWithToken(idx, verifyToken) {
  if (!oCache || !oCache.id) return;
  try {
    const res = await wpost('/api/public/sub_link', {
      orderId: oCache.id,
      infoIndex: idx,
      verifyToken: verifyToken || ''
    });
    if (res && res.data && res.data.needEmailVerify) {
      clearStoredEmailVerifyToken(oCache.id, idx);
      openEmailVerifyModal(idx, 'copy');
      return;
    }
    if (!res || !res.ok || !res.data || !res.data.url) {
      showToast(resolveApiError(res, lang, 'cannot_get_sub_link'), 'error');
      return;
    }
    await copyText(res.data.url);
  } catch (err) {
    showToast(t('req_err', lang), 'error');
  }
}

async function copyToClipboard(id) {
  if (!oCache || !oCache.id) return;
  const idx = resolveSlotIndex(id);
  const slotData = getEffectiveSubLink(oCache, idx);
  if (slotData.isLock) {
    showToast(t('web3_maintenance', lang), 'error');
    return;
  }
  if (!slotData.hasLink) {
    showToast(t('link_generating', lang), 'error');
    return;
  }
  let token = '';
  if (slotData.isVerify) {
    token = getStoredEmailVerifyToken(oCache.id, idx);
    if (!token) {
      openEmailVerifyModal(idx, 'copy');
      return;
    }
  }
  await executeCopySubLinkWithToken(idx, token);
}

function copyCurrentOrderId() {
  if (!oCache || !oCache.id) return;
  copyText(oCache.id);
}

let qrSubTimer = null;
let qrSubTimeLeft = 30;
let currentQrTicket = '';

function drawQrCenterLogo(box) {
  const canvas = box.querySelector('canvas');
  const img = box.querySelector('img');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const bw = 82, bh = 24;
  const bx = (w - bw) / 2, by = (h - bh) / 2;
  const radius = 6;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, radius);
  else ctx.rect(bx, by, bw, bh);
  ctx.fill();

  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#4f46e5';
  ctx.font = '900 11px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VPNTrinhHg', w / 2, h / 2 + 0.5);
  ctx.restore();

  if (img) {
    try {
      img.src = canvas.toDataURL('image/png');
    } catch (e) {}
  }
}

async function executeOpenQrWithToken(idx, verifyToken) {
  if (!oCache || !oCache.id) return;
  if (typeof QRCode === 'undefined') {
    showToast(t('qr_lib_missing', lang), 'error');
    return;
  }
  const box = $('qrCanvasBox');
  const modal = $('qrSubModal');
  if (!box || !modal) return;

  const totalSec = Math.max(5, Number(cfgCache.qrExpireSeconds) || 30);
  box.innerHTML = `<div class="text-xs font-bold text-slate-400"><i class="fas fa-spinner fa-spin mr-1" aria-hidden="true"></i>${esc(t('qr_generating', lang))}</div>`;
  $('qrSubModalTitle').innerText = t('qr_modal_title', lang, { idx: idx || 1 });
  $('qrCountdownText').innerText = totalSec + 's';
  $('qrProgressBar').style.width = '100%';
  modal.classList.remove('hidden');
  lockBodyScroll();
  pushOverlayState('qr');

  let qrPayload = '';
  let activeSec = totalSec;
  try {
    const res = await wpost('/api/public/qr_ticket', {
      orderId: oCache.id,
      infoIndex: idx,
      verifyToken: verifyToken || ''
    });
    if (res && res.data && res.data.needEmailVerify) {
      closeQrModal(true);
      clearStoredEmailVerifyToken(oCache.id, idx);
      openEmailVerifyModal(idx, 'qr');
      return;
    }
    if (!res || !res.ok || !res.data || !res.data.qrUrl) {
      closeQrModal(true);
      showToast(resolveApiError(res, lang, 'cannot_create_qr'), 'error');
      return;
    }
    qrPayload = res.data.qrUrl;
    activeSec = Number(res.data.expireSeconds) || totalSec;
    currentQrTicket = res.data.ticket || '';
  } catch (err) {
    closeQrModal(true);
    showToast(t('req_err', lang), 'error');
    return;
  }

  if (modal.classList.contains('hidden')) return;
  box.innerHTML = '';
  new QRCode(box, {
    text: qrPayload,
    width: 188,
    height: 188,
    colorDark: "#0f172a",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.H
  });

  setTimeout(() => drawQrCenterLogo(box), 30);

  clearInterval(qrSubTimer);
  qrSubTimeLeft = activeSec;
  $('qrCountdownText').innerText = qrSubTimeLeft + 's';
  $('qrProgressBar').style.width = '100%';

  qrSubTimer = setInterval(() => {
    qrSubTimeLeft--;
    if (qrSubTimeLeft <= 0) {
      clearInterval(qrSubTimer);
      qrSubTimer = null;
      showToast(t('qr_expired_toast', lang, { sec: activeSec }), 'info');
      closeQrModal();
      return;
    }
    $('qrCountdownText').innerText = qrSubTimeLeft + 's';
    $('qrProgressBar').style.width = Math.max(0, (qrSubTimeLeft / activeSec) * 100) + '%';
  }, 1000);
}

async function openQrModal(id, idx) {
  if (!oCache || !oCache.id) return;
  const slotIdx = resolveSlotIndex(id, idx);
  const slotData = getEffectiveSubLink(oCache, slotIdx);
  if (slotData.isLock) {
    showToast(t('web3_maintenance', lang), 'error');
    return;
  }
  if (!slotData.hasLink) {
    showToast(t('link_generating', lang), 'error');
    return;
  }
  let token = '';
  if (slotData.isVerify) {
    token = getStoredEmailVerifyToken(oCache.id, slotIdx);
    if (!token) {
      openEmailVerifyModal(slotIdx, 'qr');
      return;
    }
  }
  await executeOpenQrWithToken(slotIdx, token);
}

function closeQrModal(fromPop) {
  if (qrSubTimer) {
    clearInterval(qrSubTimer);
    qrSubTimer = null;
  }
  if (currentQrTicket) {
    wpost('/api/public/qr_cancel', { ticket: currentQrTicket }).catch(() => {});
    currentQrTicket = '';
  }
  const modal = $('qrSubModal');
  const box = $('qrCanvasBox');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  if (box) box.innerHTML = '';
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'qr') history.back();
}

// ==================== QUẢN LÝ CÀI ĐẶT ỨNG DỤNG PWA ====================
let deferredPwaPrompt = null;

function isPwaInstalled() {
  try {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.navigator && window.navigator.standalone === true) return true;
  } catch (e) {}
  return false;
}

function updatePwaVisibility() {
  const installed = isPwaInstalled();
  const inPortal = $('view-portal') && $('view-portal').classList.contains('active');
  const btnMob = $('pwaHeaderBtnMobile');
  const btnDesk = $('pwaHeaderBtnDesktop');
  const portalBox = $('pwaPortalInstallBox');
  const pwaPortalBtn = $('pwaPortalBtn');
  if (btnMob) btnMob.classList.toggle('hidden', installed || inPortal);
  if (btnDesk) btnDesk.classList.toggle('hidden', installed || inPortal);
  if (pwaPortalBtn) pwaPortalBtn.classList.toggle('hidden', installed);
  if (portalBox) portalBox.classList.toggle('hidden', !inPortal || installed);
}

function updatePwaManifest(orderId, isTest) {
  try {
    let link = document.querySelector('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    const clean = orderId ? normOrderIdClean(orderId) : '';
    const testActive = typeof isTest === 'boolean' ? isTest : isTestMode();
    const testQuery = testActive ? '&test=1' : '&test=0';
    if (clean && /^DH[A-Z0-9]{6,20}$/i.test(clean)) {
      link.href = `/manifest.json?order=${encodeURIComponent(clean)}${testQuery}`;
    } else {
      link.href = testActive ? '/manifest.json?test=1' : '/manifest.json?test=0';
    }
  } catch (e) {}
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPwaPrompt = e;
    try {
      localStorage.removeItem('vpn_pwa_installed');
    } catch (e) {}
    updatePwaVisibility();
  });
  window.addEventListener('appinstalled', () => {
    deferredPwaPrompt = null;
    try {
      localStorage.setItem('vpn_pwa_installed', '1');
    } catch (e) {}
    updatePwaVisibility();
  });
  window.addEventListener('focus', () => {
    if (!isPwaInstalled()) {
      try {
        localStorage.removeItem('vpn_pwa_installed');
      } catch (e) {}
    }
    updatePwaVisibility();
  });
}

async function triggerPwaInstall() {
  if (deferredPwaPrompt) {
    try {
      deferredPwaPrompt.prompt();
      const choice = await deferredPwaPrompt.userChoice;
      if (choice && choice.outcome === 'accepted') {
        deferredPwaPrompt = null;
        try {
          localStorage.setItem('vpn_pwa_installed', '1');
        } catch (e) {}
        updatePwaVisibility();
      }
      return;
    } catch (e) {}
  }
  const m = $('pwaInstallGuideModal');
  if (m) {
    m.classList.remove('hidden');
    lockBodyScroll();
    pushOverlayState('pwa_guide');
  }
}

function closePwaInstallGuideModal(fromPop) {
  const m = $('pwaInstallGuideModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'pwa_guide') history.back();
}

// ==================== PAYMENT RECEIPT CARD & QR CACHE ====================
let paymentCardCache = { key: '', blobUrl: '', generatingPromise: null };
const bankQrCache = new Map();
const bankQrPending = new Map();
const staticQrPreloaded = {};
let staticQrPreloadStarted = false;

function isLocalDevOrigin() {
  return typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname || '');
}

function preloadStaticPaymentQrs() {
  if (typeof window === 'undefined' || staticQrPreloadStarted) return;
  staticQrPreloadStarted = true;
  ['alipay', 'weixin'].forEach((m) => {
    const fileName = m === 'alipay' ? 'alipay.jpg' : 'weixin.jpg';
    const localUrl = `/assets/qr/${fileName}`;
    const pinUrl = m === 'alipay'
      ? 'https://i.pinimg.com/736x/44/57/9d/44579dfb5241614ddc897a21ce34e233.jpg'
      : 'https://i.pinimg.com/736x/28/b2/95/28b29577c6229ec943e8e13afe241db3.jpg';
    const candidates = isLocalDevOrigin()
      ? [localUrl, `https://vpntrinhhg3.pages.dev/assets/qr/${fileName}`, pinUrl]
      : [localUrl, pinUrl];
    let idx = 0;
    const probe = () => {
      if (idx >= candidates.length) return;
      const candidate = candidates[idx++];
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0) staticQrPreloaded[m] = candidate;
        else probe();
      };
      img.onerror = () => probe();
      img.src = candidate;
    };
    probe();
  });
}

function getBankQrCacheKey(amount, memo) {
  return `${Math.round(Number(amount) || 0)}|${String(memo || '').trim()}`;
}

async function fetchImageAsBlobUrl(url) {
  const res = await fetch(url, { mode: 'cors', cache: 'force-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('image/')) throw new Error('Invalid QR image content-type');
  const blob = await res.blob();
  if (!blob || !blob.size) throw new Error('Empty QR image blob');
  return URL.createObjectURL(blob);
}

function resolveBankVietQrUrl(amount, memo) {
  const amt = Math.round(Number(amount) || 0);
  const cleanMemo = String(memo || '').trim();
  const key = getBankQrCacheKey(amt, cleanMemo);
  if (bankQrCache.has(key)) return Promise.resolve(bankQrCache.get(key));
  if (bankQrPending.has(key)) return bankQrPending.get(key);

  const sameOriginQr = `/api/vietqr-image?amount=${amt}&addInfo=${encodeURIComponent(cleanMemo)}`;

  const promise = (async () => {
    // Luôn ưu tiên proxy cùng origin /api/vietqr-image (cả localhost qua Vite dev proxy lẫn production qua Pages _worker.js)
    // để giữ đúng khung VietQR compact BIDV VA 963988TOCLYR và không gặp lỗi CORS.
    try {
      const blobUrl = await fetchImageAsBlobUrl(sameOriginQr);
      bankQrCache.set(key, blobUrl);
      return blobUrl;
    } catch (_) {}
    try {
      const emv = buildVietQrEmvPayload(amt, cleanMemo);
      const QRCodeLib = await loadQrCodeLib();
      const dataUrl = await QRCodeLib.toDataURL(emv, {
        width: 420,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      if (dataUrl) {
        bankQrCache.set(key, dataUrl);
        return dataUrl;
      }
    } catch (_) {}
    return '';
  })().finally(() => {
    bankQrPending.delete(key);
  });

  bankQrPending.set(key, promise);
  return promise;
}

function buildVietQrEmvPayload(amount, addInfo) {
  const tlv = (id, val) => {
    const s = String(val ?? '');
    return id + String(s.length).padStart(2, '0') + s;
  };
  const crc16 = (str) => {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) & 0xff) << 8;
      for (let j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  };
  const bankInfo = tlv('00', BANK_PAYMENT_CONFIG.bin) + tlv('01', BANK_PAYMENT_CONFIG.accountNumber);
  const merchAcc = tlv('00', 'A000000727') + tlv('01', bankInfo) + tlv('02', 'QRIBFTTA');
  const amtNum = Math.round(Number(amount) || 0);
  const memoClean = String(addInfo || '').trim().slice(0, 50);
  const body =
    tlv('00', '01') +
    tlv('01', amtNum > 0 ? '12' : '11') +
    tlv('38', merchAcc) +
    tlv('53', '704') +
    (amtNum > 0 ? tlv('54', String(amtNum)) : '') +
    tlv('58', 'VN') +
    (memoClean ? tlv('62', tlv('08', memoClean)) : '') +
    '6304';
  return body + crc16(body);
}

function attachPaymentQrFallback(imgEl, { method, amount, memo, fallbacks }) {
  if (!imgEl) return;
  let step = 0;
  const list = Array.isArray(fallbacks) ? fallbacks.filter(Boolean) : [];
  const tryNext = async () => {
    if (step < list.length) {
      const next = list[step++];
      if (typeof next === 'object' && next.noCors) {
        imgEl.removeAttribute('crossorigin');
      }
      imgEl.src = typeof next === 'object' ? next.url : next;
      return;
    }
    if (method === 'bank' && step === list.length) {
      step++;
      try {
        const emv = buildVietQrEmvPayload(amount, memo);
        const QRCodeLib = await loadQrCodeLib();
        const dataUrl = await QRCodeLib.toDataURL(emv, {
          width: 420,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' }
        });
        if (dataUrl && imgEl.isConnected) {
          imgEl.removeAttribute('crossorigin');
          imgEl.src = dataUrl;
          return;
        }
      } catch (_) {}
    }
    imgEl.onerror = null;
  };
  imgEl.onerror = () => { void tryNext(); };
}

function getPaymentCardCacheKey() {
  const m = $('payMethod')?.value || '';
  const dispId = isUpgradeMode ? (oCache?.id || '') : (currentOrderId || '');
  const amt = m === 'bank' ? currentTotalVnd : currentTotalCny;
  const isDark = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  return `${dispId}_${m}_${amt}_${currentSubDecision || ''}_${lang}_${isDark}`;
}

function invalidatePaymentCardCache() {
  if (paymentCardCache.blobUrl) {
    try {
      URL.revokeObjectURL(paymentCardCache.blobUrl);
    } catch (_) {}
    paymentCardCache.blobUrl = '';
  }
  paymentCardCache.key = '';
  paymentCardCache.generatingPromise = null;
}

async function preparePaymentCardSnapshot(expectedKey) {
  if (!expectedKey) expectedKey = getPaymentCardCacheKey();
  if (paymentCardCache.key === expectedKey && paymentCardCache.blobUrl) {
    return paymentCardCache.blobUrl;
  }
  if (paymentCardCache.generatingPromise) {
    return paymentCardCache.generatingPromise;
  }

  paymentCardCache.generatingPromise = (async () => {
    try {
      const exportArea = document.getElementById('paymentExportArea');
      if (!exportArea) return null;
      const qrImg = exportArea.querySelector('#paymentQrImg');
      if (!qrImg || !qrImg.src) return null;

      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        try {
          await document.fonts.ready;
        } catch (_) {}
      }

      if (!qrImg.complete) {
        await new Promise((resolve) => {
          const onDone = () => {
            qrImg.removeEventListener('load', onDone);
            qrImg.removeEventListener('error', onDone);
            resolve();
          };
          qrImg.addEventListener('load', onDone, { once: true });
          qrImg.addEventListener('error', onDone, { once: true });
        });
      }

      if (typeof qrImg.decode === 'function') {
        try {
          await qrImg.decode();
        } catch (_) {}
      }

      if (!qrImg.naturalWidth || qrImg.naturalWidth <= 0) {
        throw new Error('Ảnh QR chưa tải xong hoặc không hiển thị');
      }

      if (getPaymentCardCacheKey() !== expectedKey) return null;

      const m = $('payMethod')?.value || 'bank';
      const dispId = isUpgradeMode ? (oCache?.id || '') : (currentOrderId || '');
      const fp = m === 'bank' ? `${currentTotalVnd.toLocaleString('en-US')}VND` : `¥${currentTotalCny}`;
      const isDark = document.documentElement.classList.contains('dark');
      const qrBoxBg = isDark ? '#ffffff' : (m === 'bank' ? '#eef2ff' : '#f8fafc');
      const qrBoxBorder = isDark ? '#6366f1' : (m === 'bank' ? '#e0e7ff' : '#e2e8f0');

      // Chuyển QR đã decode sang Data URL nội tuyến (giữ hiệu ứng nền tím nhạt giống web bằng multiply trong Light mode)
      let qrInlineSrc = qrImg.src;
      try {
        const tmpCanvas = document.createElement('canvas');
        const rw = qrImg.naturalWidth || 420;
        const rh = qrImg.naturalHeight || 420;
        tmpCanvas.width = Math.max(rw, 520);
        tmpCanvas.height = Math.max(1, Math.round(tmpCanvas.width * (rh / Math.max(1, rw))));
        const ctx2d = tmpCanvas.getContext('2d');
        if (ctx2d) {
          ctx2d.fillStyle = qrBoxBg;
          ctx2d.fillRect(0, 0, tmpCanvas.width, tmpCanvas.height);
          if (!isDark) ctx2d.globalCompositeOperation = 'multiply';
          ctx2d.drawImage(qrImg, 0, 0, tmpCanvas.width, tmpCanvas.height);
          ctx2d.globalCompositeOperation = 'source-over';
          const pngUrl = tmpCanvas.toDataURL('image/png');
          if (pngUrl && pngUrl.length > 200) qrInlineSrc = pngUrl;
        }
      } catch (_) {}

      const memoHint = m === 'bank' ? t('pay_bank_memo_warn', lang) : t('pay_card_memo_warn', lang);
      const dispMemoText = dispId;

      const bgCard = isDark ? '#242427' : '#ffffff';
      const bgRow = isDark ? '#323236' : '#ffffff';
      const borderCol = isDark ? 'rgba(245,245,247,0.14)' : '#e2e8f0';
      const cardOuterBorder = isDark ? 'rgba(245,245,247,0.16)' : '#e2e8f0';
      const txtMain = isDark ? '#f5f5f7' : '#0f172a';
      const txtMuted = isDark ? '#a1a1aa' : '#64748b';
      const memoBg = isDark ? 'rgba(99,102,241,0.16)' : '#fef08a';
      const memoBorder = isDark ? 'rgba(129,140,248,0.28)' : '#fde047';
      const memoCodeBorder = isDark ? 'rgba(129,140,248,0.42)' : '#facc15';
      const memoTitleCol = isDark ? '#c7d2fe' : '#854d0e';
      const memoCodeBg = isDark ? '#1c1c20' : '#ffffff';
      const memoNoteCol = isDark ? '#a5b4fc' : '#854d0e';

      const infoRowsHtml = [
        ...(m === 'bank'
          ? [
              [t('bank_name', lang), BANK_PAYMENT_CONFIG.displayName, txtMain],
              [t('bank_owner', lang), BANK_PAYMENT_CONFIG.accountName, txtMain],
              [t('bank_num', lang), BANK_PAYMENT_CONFIG.accountNumber, isDark ? '#a5b4fc' : '#4f46e5']
            ]
          : [
              [t('bank_owner', lang), BANK_PAYMENT_CONFIG.accountName, txtMain]
            ]),
        [t('copy_amount', lang), fp, isDark ? '#f87171' : '#ef4444']
      ].map(([kLbl, vVal, vCol]) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:12px;background:${bgRow};border:1px solid ${borderCol};box-sizing:border-box;width:100%;">
          <span style="font-size:12px;color:${txtMuted};font-weight:500;white-space:nowrap;">${esc(kLbl)}</span>
          <strong style="font-size:13px;color:${vCol};font-weight:800;text-align:right;word-break:break-word;">${esc(vVal)}</strong>
        </div>
      `).join('');

      const cardW = 420;
      const mockupCard = document.createElement('div');
      mockupCard.id = 'paymentMockupSnapshotHost';
      mockupCard.style.cssText = `position:fixed;left:-99999px;top:0;width:${cardW}px;box-sizing:border-box;background:${bgCard};color:${txtMain};font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;border-radius:20px;border:1px solid ${cardOuterBorder};padding:22px 22px 24px;display:flex;flex-direction:column;align-items:center;pointer-events:none;`;
      mockupCard.innerHTML = `
        <div style="width:100%;display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
          <span style="font-size:12px;font-weight:900;letter-spacing:0.5px;color:${isDark ? '#818cf8' : '#4f46e5'};">VPNTRINHHG</span>
          <span style="font-size:11px;font-weight:700;color:${txtMuted};">${m === 'bank' ? BANK_PAYMENT_CONFIG.cardBadge : (m === 'alipay' ? 'ALIPAY' : 'WECHAT PAY')}</span>
        </div>
        <div style="background:${qrBoxBg};padding:10px;border-radius:14px;border:1px solid ${qrBoxBorder};box-shadow:0 2px 8px rgba(15,23,42,0.04);margin-bottom:16px;display:inline-flex;align-items:center;justify-content:center;">
          <img src="${qrInlineSrc}" style="display:block;width:200px;height:auto;max-height:245px;object-fit:contain;border-radius:10px;" />
        </div>
        <div style="width:100%;display:flex;flex-direction:column;gap:8px;margin-bottom:16px;box-sizing:border-box;">
          ${infoRowsHtml}
        </div>
        <div style="width:100%;box-sizing:border-box;background:${memoBg};border:1px solid ${memoBorder};border-radius:14px;padding:14px 12px;text-align:center;">
          <div style="font-size:11px;font-weight:900;text-transform:uppercase;color:${memoTitleCol};margin-bottom:8px;">${esc(t('copy_memo', lang))}</div>
          <div style="background:${memoCodeBg};border:2px solid ${memoCodeBorder};border-radius:12px;padding:11px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:900;letter-spacing:0.8px;color:${memoTitleCol};">${esc(dispMemoText)}</div>
          <div style="font-size:10px;font-style:italic;font-weight:700;color:${memoNoteCol};opacity:0.85;margin-top:8px;">(${esc(memoHint)})</div>
        </div>
      `;

      document.body.appendChild(mockupCard);
      let dataUrl = '';
      try {
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const snapImg = mockupCard.querySelector('img');
        if (snapImg && typeof snapImg.decode === 'function') {
          try { await snapImg.decode(); } catch (_) {}
        }
        const exactH = Math.ceil(mockupCard.getBoundingClientRect().height || mockupCard.scrollHeight || 640);
        const { domToPng } = await import('modern-screenshot');
        dataUrl = await domToPng(mockupCard, {
          scale: 2,
          width: cardW,
          height: exactH,
          backgroundColor: bgCard
        });
      } finally {
        mockupCard.remove();
      }

      if (!dataUrl || dataUrl.length < 200) {
        throw new Error('Dữ liệu ảnh xuất ra không hợp lệ');
      }

      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const newBlobUrl = URL.createObjectURL(blob);

      if (getPaymentCardCacheKey() !== expectedKey) {
        URL.revokeObjectURL(newBlobUrl);
        return null;
      }

      if (paymentCardCache.blobUrl) {
        try {
          URL.revokeObjectURL(paymentCardCache.blobUrl);
        } catch (_) {}
      }

      paymentCardCache.blobUrl = newBlobUrl;
      paymentCardCache.key = expectedKey;
      return newBlobUrl;
    } catch (e) {
      console.warn('Lỗi chuẩn bị ảnh thanh toán nền:', e);
      return null;
    } finally {
      paymentCardCache.generatingPromise = null;
    }
  })();

  return paymentCardCache.generatingPromise;
}

if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  const themeObserver = new MutationObserver(() => {
    const col = $('checkoutRightCol');
    if (col && (currentOrderId || isUpgradeMode)) {
      invalidatePaymentCardCache();
      setTimeout(() => {
        if (currentOrderId || isUpgradeMode) {
          preparePaymentCardSnapshot(getPaymentCardCacheKey());
        }
      }, 150);
    }
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
}

function renderPaymentBox() {
  const col = $('checkoutRightCol'), m = $('payMethod').value, btn = $('btnConfirm');
  const fp = m === 'bank' ? `${currentTotalVnd.toLocaleString('en-US')}VND` : `¥${currentTotalCny}`;
  btn.innerHTML = t('btn_create_order', lang);

  let step3Html = '';
  if (isUpgradeMode) {
    step3Html = `<br><br><b>${esc(t('guide_step3_upgrade_title', lang))}</b><br>${t('guide_desc_upgrade', lang)}`;
  } else if (isRenewMode) {
    step3Html = `<br><br><b>${esc(t('guide_step3_title', lang))}</b><br>${t('guide_step3_renew_desc', lang)}`;
  } else if (emailLookupState === 'found' && existingCustomerLinks.length === 1 && !isRenewMode && !isUpgradeMode) {
    step3Html = `<br><br><b>${esc(t('guide_step3_choose_title', lang))}</b><br>${t('guide_step3_single_desc', lang)}`;
  } else if (emailLookupState === 'found' && existingCustomerLinks.length > 1) {
    step3Html = `<br><br><b>${esc(t('guide_step3_title', lang))}</b><br>${t('guide_step3_multi_desc', lang)}`;
  } else if (emailLookupState === 'none') {
    step3Html = `<br><br><b>${esc(t('guide_step3_title', lang))}</b><br>${t('guide_step3_none_desc', lang)}`;
  } else if (emailLookupState === 'found') {
    step3Html = `<br><br><b>${esc(t('guide_step3_title', lang))}</b><br>${t('guide_step3_expired_desc', lang)}`;
  } else {
    step3Html = `<br><br><b>${esc(t('guide_step3_choose_title', lang))}</b><br>${t('guide_step3_idle_desc', lang)}`;
  }

  let guideHtml = t('guide_desc', lang) + step3Html;

  const pName = resolvePkgDisplayName(currentPackage, lang);
  const pData = currentPackage ? formatPkgDataLabel(currentPackage.data || (currentPackage.vi && currentPackage.vi.data) || '', lang) : '';
  const pkgSummaryHtml = currentPackage ? `<div class="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-white/10 flex items-center justify-between text-xs"><div class="font-bold text-slate-700 dark:text-slate-200"><i class="fas fa-box text-indigo-500 mr-1.5"></i>${esc(pName)}${pData ? ' (' + esc(pData) + ')' : ''}</div><div class="font-extrabold text-indigo-600 dark:text-indigo-400 text-sm">${fp}</div></div>` : '';

  if (!currentOrderId && !(isUpgradeMode && upgradeConfirmed)) {
    col.classList.remove('relative');
    col.innerHTML = `<div><h4 class="font-extrabold text-base mb-2 text-indigo-700 dark:text-indigo-400 border-b dark:border-slate-700 pb-2"><i class="fas fa-info-circle mr-2" aria-hidden="true"></i>${esc(t('guide_title', lang))}</h4>${pkgSummaryHtml}<p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${guideHtml}</p></div>`;
    return;
  }
  col.classList.add('relative');
  const dispId = isUpgradeMode ? (oCache?.id || '') : (currentOrderId || '');
  const dlLabel = esc(t('download_qr', lang));
  const dlBtnHtml = `<button type="button" onclick="downloadPaymentCard()" title="${dlLabel}" aria-label="${dlLabel}" class="export-ignore absolute top-4 left-4 md:top-5 md:left-5 z-10 w-9 h-9 flex items-center justify-center rounded-xl bg-slate-100/90 hover:bg-slate-200 text-slate-500 hover:text-indigo-600 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-300 dark:hover:text-white transition-all duration-200 active:scale-90 shadow-sm"><svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V3" /></svg></button>`;
  const decisionText = currentSubDecision === 'KEEP_EXISTING' ? t('pay_link_keep', lang) : t('pay_link_new', lang);
  const decisionBadgeHtml = currentSubDecision ? `<div class="flex-1 flex items-center justify-center py-4 w-full"><div class="w-fit mx-auto py-2 px-3.5 rounded-xl bg-[#eef2ff] dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 text-center text-xs font-bold text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1.5 shadow-xs"><i class="fas fa-info-circle text-[#6366f1]" aria-hidden="true"></i>${esc(t('pay_link_mode_label', lang))} <span class="text-[#4f46e5] dark:text-indigo-400 font-extrabold">${esc(decisionText)}</span></div></div>` : '<div class="flex-1 min-h-[16px]"></div>';
  const paidBtnHtml = `<div class="w-full"><button type="button" onclick="confirmPaid()" id="btnPaidConfirm" class="w-full bg-green-600 hover:bg-green-700 text-white font-black py-3.5 md:py-4 rounded-xl text-sm uppercase transition shadow-md flex justify-center items-center btn-heartbeat"><i class="fas fa-check-circle mr-2" aria-hidden="true"></i>${esc(t('btn_paid', lang))}</button></div>`;
  const memo = (cls, extra, val, hintKey) => {
    const safeVal = String(val || '');
    return `<div class="highlight-copy w-full py-4 px-3 rounded-xl text-center cursor-pointer" onclick="copyText('${esc(safeVal)}')"><span class="block text-[11px] font-black mb-2 uppercase text-[#854d0e] dark:text-indigo-200">${esc(t('copy_memo', lang))}</span><strong class="block w-full bg-white dark:bg-black font-mono ${cls} py-3 rounded-xl shadow-inner border-2 border-yellow-400 dark:border-indigo-500 text-[#854d0e] dark:text-indigo-100 flex items-center justify-center gap-2">${esc(safeVal)} <i class="far fa-copy opacity-50"></i></strong><p class="text-[10px] mt-2 italic font-bold opacity-80 ${extra} text-[#854d0e] dark:text-indigo-300">${esc(extra ? t('input_manual', lang) : t(hintKey || 'click_copy', lang))}</p></div>`;
  };

  const transferMemo = dispId;
  preloadStaticPaymentQrs();
  const hideQrSpinner = (imgEl) => {
    if (!imgEl) return;
    imgEl.classList.remove('opacity-0');
    imgEl.classList.add('opacity-100');
    const wrap = imgEl.parentElement;
    const sp = wrap ? wrap.querySelector('.qr-loading-spinner') : null;
    if (sp) sp.classList.add('hidden');
  };

  if (m === 'bank') {
    const bankKey = getBankQrCacheKey(currentTotalVnd, transferMemo);
    const cachedQrUrl = bankQrCache.get(bankKey) || '';
    const sameOriginQr = `/api/vietqr-image?amount=${currentTotalVnd}&addInfo=${encodeURIComponent(transferMemo)}`;
    const directTinoQr = `https://api.tino.vn/vietqr/img?bank=${encodeURIComponent(BANK_PAYMENT_CONFIG.tinoBank)}&acc=${encodeURIComponent(BANK_PAYMENT_CONFIG.accountNumber)}&template=compact&amount=${currentTotalVnd}&des=${encodeURIComponent(transferMemo)}&fullacc=true&holder=${encodeURIComponent(BANK_PAYMENT_CONFIG.accountName)}`;
    const directFallbackQr = `https://img.vietqr.io/image/${BANK_PAYMENT_CONFIG.vietqrSlug}-${BANK_PAYMENT_CONFIG.accountNumber}-compact.png?amount=${currentTotalVnd}&addInfo=${encodeURIComponent(transferMemo)}&accountName=${encodeURIComponent(BANK_PAYMENT_CONFIG.accountName)}`;
    col.innerHTML = `${dlBtnHtml}<div class="text-center w-full flex flex-col flex-1 h-full"><div id="paymentExportArea" class="w-full"><div class="vietqr-frame bg-indigo-50 p-2 rounded-2xl inline-flex items-center justify-center relative overflow-hidden mb-4 border border-indigo-100 shadow-sm w-[184px] h-[184px] md:w-[224px] md:h-[224px]">${cachedQrUrl ? '' : '<div class="qr-loading-spinner absolute inset-0 flex items-center justify-center text-indigo-500 text-xs font-bold"><i class="fas fa-spinner fa-spin text-xl"></i></div>'}<img id="paymentQrImg" alt="VietQR BIDV" width="208" height="208" crossorigin="anonymous" ${cachedQrUrl ? `src="${cachedQrUrl}"` : ''} class="w-40 h-40 md:w-52 md:h-52 rounded-xl object-contain bg-white mix-blend-multiply dark:mix-blend-normal transition-opacity duration-150 ${cachedQrUrl ? 'opacity-100' : 'opacity-0'}"></div><div class="text-left text-xs space-y-2 mb-4 w-full"><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${esc(t('bank_name', lang))}</span><strong class="dark:text-white">${esc(BANK_PAYMENT_CONFIG.displayName)}</strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${esc(t('bank_owner', lang))}</span><strong class="dark:text-white">${esc(BANK_PAYMENT_CONFIG.accountName)}</strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${esc(t('bank_num', lang))}</span><strong class="text-indigo-600 dark:text-indigo-300 cursor-pointer" onclick="copyText('${BANK_PAYMENT_CONFIG.accountNumber}')">${esc(BANK_PAYMENT_CONFIG.accountNumber)} <i class="far fa-copy ml-1"></i></strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${esc(t('copy_amount', lang))}</span><strong class="text-red-500 dark:text-red-400 font-black text-base">${fp}</strong></div></div>${memo('text-2xl md:text-3xl', '', transferMemo, 'pay_bank_click_copy')}</div>${decisionBadgeHtml}${paidBtnHtml}</div>`;
    const imgEl = col.querySelector('#paymentQrImg');
    if (imgEl) {
      imgEl.dataset.qrKey = bankKey;
      if (cachedQrUrl) {
        if (imgEl.complete && imgEl.naturalWidth > 0) hideQrSpinner(imgEl);
        else imgEl.onload = () => hideQrSpinner(imgEl);
      } else {
        resolveBankVietQrUrl(currentTotalVnd, transferMemo).then((resolvedUrl) => {
          if (!imgEl.isConnected || imgEl.dataset.qrKey !== bankKey) return;
          if (resolvedUrl) {
            imgEl.onload = () => hideQrSpinner(imgEl);
            imgEl.onerror = () => {
              attachPaymentQrFallback(imgEl, {
                method: 'bank',
                amount: currentTotalVnd,
                memo: transferMemo,
                fallbacks: [sameOriginQr, { url: directFallbackQr, noCors: true }, { url: directTinoQr, noCors: true }]
              });
            };
            imgEl.src = resolvedUrl;
            if (imgEl.complete && imgEl.naturalWidth > 0) hideQrSpinner(imgEl);
          } else {
            imgEl.removeAttribute('crossorigin');
            imgEl.onload = () => hideQrSpinner(imgEl);
            attachPaymentQrFallback(imgEl, {
              method: 'bank',
              amount: currentTotalVnd,
              memo: transferMemo,
              fallbacks: [{ url: directFallbackQr, noCors: true }, { url: directTinoQr, noCors: true }]
            });
            imgEl.src = sameOriginQr;
          }
        });
      }
    }
  } else {
    const ali = m === 'alipay';
    const fileName = ali ? 'alipay.jpg' : 'weixin.jpg';
    const staticQrSrc = staticQrPreloaded[m] || `/assets/qr/${fileName}`;
    const devFallbackQr = `https://vpntrinhhg3.pages.dev/assets/qr/${fileName}`;
    const pinFallbackQr = ali
      ? 'https://i.pinimg.com/736x/44/57/9d/44579dfb5241614ddc897a21ce34e233.jpg'
      : 'https://i.pinimg.com/736x/28/b2/95/28b29577c6229ec943e8e13afe241db3.jpg';
    const alreadyReady = !!staticQrPreloaded[m];
    col.innerHTML = `${dlBtnHtml}<div class="text-center w-full flex flex-col flex-1 h-full"><div id="paymentExportArea" class="w-full"><div class="bg-white p-2 rounded-2xl inline-flex items-center justify-center relative overflow-hidden mb-4 border border-slate-200 dark:border-indigo-500/40 shadow-sm w-[192px] h-[272px] md:w-[224px] md:h-[316px]">${alreadyReady ? '' : '<div class="qr-loading-spinner absolute inset-0 flex items-center justify-center text-indigo-500 text-xs font-bold"><i class="fas fa-spinner fa-spin text-xl"></i></div>'}<img id="paymentQrImg" alt="${ali ? 'Alipay QR' : 'WeChat Pay QR'}" width="208" height="300" src="${staticQrSrc}" class="w-full h-full rounded-xl object-contain transition-opacity duration-150 ${alreadyReady ? 'opacity-100' : 'opacity-0'}"></div><div class="text-left text-xs space-y-2 mb-4 w-full"><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${esc(t('bank_owner', lang))}</span><strong class="dark:text-white">TRINH THI XUAN HUONG</strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${esc(t('copy_amount', lang))}</span><strong class="text-red-500 dark:text-red-400 font-black text-base">${fp}</strong></div></div>${memo('text-2xl md:text-3xl', '', transferMemo, 'pay_bank_click_copy')}</div>${decisionBadgeHtml}${paidBtnHtml}</div>`;
    const imgEl = col.querySelector('#paymentQrImg');
    if (imgEl) {
      imgEl.onload = () => hideQrSpinner(imgEl);
      if (imgEl.complete && imgEl.naturalWidth > 0) hideQrSpinner(imgEl);
      const staticFallbacks = isLocalDevOrigin()
        ? [devFallbackQr, { url: pinFallbackQr, noCors: true }]
        : [{ url: pinFallbackQr, noCors: true }];
      attachPaymentQrFallback(imgEl, {
        method: m,
        amount: currentTotalCny,
        memo: transferMemo,
        fallbacks: staticFallbacks
      });
    }
  }

  invalidatePaymentCardCache();
  const nextKey = getPaymentCardCacheKey();
  setTimeout(() => {
    if (getPaymentCardCacheKey() === nextKey) {
      preparePaymentCardSnapshot(nextKey);
    }
  }, 200);
}

async function downloadPaymentCard() {
  const exportArea = document.getElementById('paymentExportArea');
  if (!exportArea) {
    showToast(t('pay_card_no_card', lang), 'error');
    return;
  }
  const dispId = isUpgradeMode ? (oCache?.id || '') : (currentOrderId || '');
  const qrImg = exportArea.querySelector('#paymentQrImg');
  if (!qrImg || !qrImg.src) {
    showToast(t('pay_card_no_qr', lang), 'error');
    return;
  }

  const currentKey = getPaymentCardCacheKey();
  const filename = `${dispId || 'Payment'}_VPNTrinhHg.png`;

  const triggerDownload = (url) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(t('pay_card_saved', lang), 'ok');
  };

  if (paymentCardCache.key === currentKey && paymentCardCache.blobUrl) {
    triggerDownload(paymentCardCache.blobUrl);
    return;
  }

  showToast(t('pay_card_creating', lang), 'info');

  try {
    let url = null;
    if (paymentCardCache.generatingPromise) {
      url = await paymentCardCache.generatingPromise;
    }
    if (!url || paymentCardCache.key !== currentKey || !paymentCardCache.blobUrl) {
      url = await preparePaymentCardSnapshot(currentKey);
    }
    if (url) {
      triggerDownload(url);
    } else {
      throw new Error('Không thể tạo file ảnh thanh toán');
    }
  } catch (err) {
    console.error('Lỗi xuất ảnh thanh toán:', err);
    showToast(t('pay_card_export_err', lang), 'error');
  }
}

function updateSubDecisionUI(val) {
  const lblKeep = $('lblSubKeep');
  const lblNew = $('lblSubNew');
  if (lblKeep) {
    lblKeep.classList.toggle('border-indigo-600', val === 'KEEP_EXISTING');
    lblKeep.classList.toggle('bg-indigo-50/50', val === 'KEEP_EXISTING');
    lblKeep.classList.toggle('dark:bg-indigo-950/20', val === 'KEEP_EXISTING');
    lblKeep.classList.toggle('border-slate-200', val !== 'KEEP_EXISTING');
  }
  if (lblNew) {
    lblNew.classList.toggle('border-indigo-600', val === 'CREATE_NEW');
    lblNew.classList.toggle('bg-indigo-50/50', val === 'CREATE_NEW');
    lblNew.classList.toggle('dark:bg-indigo-950/20', val === 'CREATE_NEW');
    lblNew.classList.toggle('border-slate-200', val !== 'CREATE_NEW');
  }
}

function lockSubDecisionUI(selectedVal, reasonNotice = '', lockMode = 'all') {
  currentSubDecision = selectedVal;
  const rKeep = document.querySelector('input[name="subLinkDecisionRadio"][value="KEEP_EXISTING"]');
  const rNew = document.querySelector('input[name="subLinkDecisionRadio"][value="CREATE_NEW"]');
  if (rKeep) rKeep.checked = (selectedVal === 'KEEP_EXISTING');
  if (rNew) rNew.checked = (selectedVal === 'CREATE_NEW');

  const lockKeep = (lockMode === 'all' || lockMode === 'keep_only');
  const lockNew = (lockMode === 'all' || lockMode === 'new_only');

  if (rKeep) rKeep.disabled = lockKeep;
  if (rNew) rNew.disabled = lockNew;

  updateSubDecisionUI(selectedVal);

  const lblKeep = $('lblSubKeep');
  const lblNew = $('lblSubNew');
  if (lblKeep) {
    lblKeep.classList.toggle('pointer-events-none', lockKeep);
    lblKeep.classList.toggle('opacity-60', lockKeep);
    lblKeep.querySelectorAll('.sub-lock-icon').forEach(el => el.remove());
    if (lockKeep) {
      const sp = lblKeep.querySelector('span');
      if (sp) sp.insertAdjacentHTML('beforeend', ' <i class="fas fa-lock text-slate-400 text-xs ml-1 sub-lock-icon"></i>');
    }
  }
  if (lblNew) {
    lblNew.classList.toggle('pointer-events-none', lockNew);
    lblNew.classList.toggle('opacity-60', lockNew);
    lblNew.querySelectorAll('.sub-lock-icon').forEach(el => el.remove());
    if (lockNew) {
      const sp = lblNew.querySelector('span');
      if (sp) sp.insertAdjacentHTML('beforeend', ' <i class="fas fa-lock text-slate-400 text-xs ml-1 sub-lock-icon"></i>');
    }
  }
  let noticeEl = $('subDecisionLockNotice');
  if (!noticeEl) {
    noticeEl = document.createElement('div');
    noticeEl.id = 'subDecisionLockNotice';
    noticeEl.className = 'text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 p-2 rounded-lg border border-indigo-200 dark:border-indigo-900/40 mt-2 flex items-center justify-between gap-1.5';
    $('subLinkLifecycleWrap')?.appendChild(noticeEl);
  }
  const msgKey = reasonNotice && Object.prototype.hasOwnProperty.call(DICT.vi, reasonNotice) ? reasonNotice : '';
  const msgText = msgKey ? t(msgKey, lang) : reasonNotice;
  const retryBtnHtml = emailLookupState === 'error' ? `<button type="button" onclick="retryEmailCheck()" data-i18n="retry" class="shrink-0 underline text-xs font-bold text-rose-600 dark:text-rose-400 hover:opacity-80">${esc(t('retry', lang))}</button>` : '';
  const iconCls = emailLookupState === 'error' ? 'fa-circle-exclamation text-rose-500' : 'fa-info-circle text-indigo-500';
  noticeEl.innerHTML = `<div class="flex items-center gap-1.5 flex-1 min-w-0"><i class="fas ${iconCls} shrink-0"></i><span${msgKey ? ` data-i18n="${msgKey}"` : ''} class="break-words">${esc(msgText)}</span></div>${retryBtnHtml}`;
  noticeEl.classList.toggle('hidden', !msgText);
  clearSubDecisionWarning();
}

function clearSubDecisionWarning() {
  const subWrap = $('subLinkLifecycleWrap');
  if (subWrap) {
    subWrap.classList.remove('border-red-500', 'dark:border-red-500', 'ring-2', 'ring-red-200', 'dark:ring-red-900/40');
  }
  const valEl = $('subDecisionValidationAlert');
  if (valEl) valEl.classList.add('hidden');
}

function showSubDecisionWarning(msg) {
  const subWrap = $('subLinkLifecycleWrap');
  if (!subWrap) return;
  subWrap.classList.add('border-red-500', 'dark:border-red-500', 'ring-2', 'ring-red-200', 'dark:ring-red-900/40');
  let valEl = $('subDecisionValidationAlert');
  if (!valEl) {
    valEl = document.createElement('div');
    valEl.id = 'subDecisionValidationAlert';
    valEl.className = 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50 p-3 rounded-xl mt-2 flex items-start gap-2';
    subWrap.appendChild(valEl);
  }
  const msgKey = msg ? (Object.prototype.hasOwnProperty.call(DICT.vi, msg) ? msg : '') : 'sub_warn_choose_option';
  const text = msgKey ? t(msgKey, lang) : msg;
  valEl.innerHTML = `<i class="fas fa-exclamation-triangle text-red-500 mt-0.5 shrink-0"></i><p${msgKey ? ` data-i18n="${msgKey}"` : ''} class="text-[11px] md:text-xs text-red-700 dark:text-red-400 font-bold m-0">${esc(text)}</p>`;
  valEl.classList.remove('hidden');
  subWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function unlockSubDecisionUI(defaultVal = '') {
  currentSubDecision = defaultVal;
  const rKeep = document.querySelector('input[name="subLinkDecisionRadio"][value="KEEP_EXISTING"]');
  const rNew = document.querySelector('input[name="subLinkDecisionRadio"][value="CREATE_NEW"]');
  if (rKeep) {
    rKeep.disabled = false;
    rKeep.checked = (defaultVal === 'KEEP_EXISTING');
  }
  if (rNew) {
    rNew.disabled = false;
    rNew.checked = (defaultVal === 'CREATE_NEW');
  }
  updateSubDecisionUI(defaultVal);
  const lblKeep = $('lblSubKeep');
  const lblNew = $('lblSubNew');
  if (lblKeep) {
    lblKeep.classList.remove('pointer-events-none', 'opacity-60', 'opacity-70');
    lblKeep.querySelectorAll('.sub-lock-icon').forEach(el => el.remove());
  }
  if (lblNew) {
    lblNew.classList.remove('pointer-events-none', 'opacity-60', 'opacity-70');
    lblNew.querySelectorAll('.sub-lock-icon').forEach(el => el.remove());
  }
  const noticeEl = $('subDecisionLockNotice');
  if (noticeEl) noticeEl.classList.add('hidden');
  clearSubDecisionWarning();
}

function populateTargetLinks(links) {
  const sel = $('targetLinkSubSelect');
  if (!sel) return;
  sel.innerHTML = '';
  links.forEach((l, idx) => {
    const opt = document.createElement('option');
    opt.value = l.url;
    const isRef = String(l.url || '').startsWith('ORDER_REF:');
    const dispLabel = isRef ? t('sub_order_ref', lang, { id: l.orderId || l.url.slice(10) }) : (l.url.length > 40 ? l.url.slice(0, 35) + '...' : l.url);
    opt.textContent = `${l.name || ('Link ' + (idx + 1))} — ${dispLabel}`;
    sel.appendChild(opt);
  });
  if (links.length > 0 && !sel.value) {
    sel.value = links[0].url;
  }
  const multiWrap = $('multiLinkSelectorWrap');
  if (multiWrap) {
    multiWrap.classList.toggle('hidden', currentSubDecision !== 'KEEP_EXISTING' || links.length <= 1);
  }
}

function onSubDecisionChange(val) {
  if (val === 'KEEP_EXISTING' && existingCustomerLinks.length === 0) {
    val = 'CREATE_NEW';
    const rNew = document.querySelector('input[name="subLinkDecisionRadio"][value="CREATE_NEW"]');
    if (rNew) rNew.checked = true;
  }
  currentSubDecision = val;
  updateSubDecisionUI(val);
  clearSubDecisionWarning();
  const multiWrap = $('multiLinkSelectorWrap');
  if (multiWrap) {
    multiWrap.classList.toggle('hidden', val !== 'KEEP_EXISTING' || existingCustomerLinks.length <= 1);
  }
  renderPaymentBox();
}

async function checkEmailExistingLinks(email) {
  if (isUpgradeMode || isRenewMode) return;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    emailLookupState = 'idle';
    lastCheckedEmail = '';
    existingCustomerLinks = [];
    currentSubDecision = 'CREATE_NEW';
    detectedRenewOf = '';
    $('subLinkLifecycleWrap')?.classList.remove('hidden');
    $('multiLinkSelectorWrap')?.classList.add('hidden');
    lockSubDecisionUI('CREATE_NEW', 'sub_lock_enter_email', 'all');
    renderPaymentBox();
    return;
  }
  const targetEmail = email.trim();
  const seq = ++emailLookupSeq;
  emailLookupState = 'checking';
  $('subLinkLifecycleWrap')?.classList.remove('hidden');
  lockSubDecisionUI('CREATE_NEW', 'sub_lock_checking', 'all');
  renderPaymentBox();
  try {
    const res = await wpost('/api/public/lookup', { q: targetEmail });
    if (seq !== emailLookupSeq) return;
    const currentTypedEmail = $('cusEmail')?.value.trim();
    if (currentTypedEmail && currentTypedEmail.toLowerCase() !== targetEmail.toLowerCase()) {
      return;
    }
    if (res && res.ok && res.data && typeof res.data === 'object' && res.data.isJson !== false) {
      lastCheckedEmail = targetEmail.toLowerCase();
      const activeCount = Number(res.data.activeOrdersCount !== undefined ? res.data.activeOrdersCount : 0);
      const totalCount = Number(res.data.totalOrdersCount !== undefined ? res.data.totalOrdersCount : (res.data.found ? 1 : 0));

      if (res.data.found === false || totalCount === 0 || !res.data.order) {
        // Trường hợp D: Email mới chưa từng có đơn hàng -> Hiện cả 2, khóa riêng KEEP_EXISTING, CREATE_NEW mở
        existingCustomerLinks = [];
        detectedRenewOf = '';
        emailLookupState = 'none';
        $('subLinkLifecycleWrap')?.classList.remove('hidden');
        $('multiLinkSelectorWrap')?.classList.add('hidden');
        lockSubDecisionUI('CREATE_NEW', 'sub_lock_new_email', 'keep_only');
        renderPaymentBox();
        return;
      }

      // Chỉ nạp tham chiếu ORDER_REF từ existingLinks của Worker theo đúng schemaField của website hiện tại
      const links = [];
      if (res.data.existingLinks && Array.isArray(res.data.existingLinks)) {
        res.data.existingLinks.forEach((el, idx) => {
          if (el && el.url && !links.some(l => l.url === el.url)) {
            links.push({
              index: idx + 1,
              url: el.url,
              name: `Link (${el.pkgName || 'VPN'})`
            });
          }
        });
      }

      if (activeCount >= 2) {
        // Trường hợp C: Email có từ 2 đơn hoạt động -> Tự động CREATE_NEW, khóa cả 2 lựa chọn theo chính sách cấp link độc lập
        existingCustomerLinks = links;
        detectedRenewOf = '';
        currentSubDecision = 'CREATE_NEW';
        emailLookupState = 'found';
        $('subLinkLifecycleWrap')?.classList.remove('hidden');
        $('multiLinkSelectorWrap')?.classList.add('hidden');
        lockSubDecisionUI('CREATE_NEW', 'sub_lock_multi_active', 'all');
        renderPaymentBox();
        return;
      } else if (activeCount === 1) {
        existingCustomerLinks = links;
        detectedRenewOf = '';
        emailLookupState = 'found';
        $('subLinkLifecycleWrap')?.classList.remove('hidden');

        if (links.length >= 1) {
          // Trường hợp A: Có 1 đơn đang hoạt động VÀ website hiện tại có Link Sub -> Mở khóa cả 2 lựa chọn, KHÔNG chọn mặc định
          unlockSubDecisionUI('');
          populateTargetLinks(links);
          renderPaymentBox();
          return;
        } else {
          // Trường hợp B: Có 1 đơn đang hoạt động nhưng website hiện tại CHƯA có Link Sub -> Mặc định CREATE_NEW, khóa riêng KEEP_EXISTING
          $('multiLinkSelectorWrap')?.classList.add('hidden');
          lockSubDecisionUI('CREATE_NEW', 'sub_lock_no_old_link', 'keep_only');
          renderPaymentBox();
          return;
        }
      } else {
        // Trường hợp D: Email có đơn cũ nhưng tất cả đã hết hạn -> Mặc định CREATE_NEW, khóa riêng KEEP_EXISTING
        existingCustomerLinks = links;
        detectedRenewOf = '';
        currentSubDecision = 'CREATE_NEW';
        emailLookupState = 'found';
        $('subLinkLifecycleWrap')?.classList.remove('hidden');
        $('multiLinkSelectorWrap')?.classList.add('hidden');
        lockSubDecisionUI('CREATE_NEW', 'sub_lock_expired_email', 'keep_only');
        renderPaymentBox();
        return;
      }
    }
    // Tương thích ngược: chỉ coi là khách mới khi 404 trả JSON not_found chuẩn từ Worker
    if (res && res.status === 404 && res.data && res.data.error === 'not_found') {
      lastCheckedEmail = targetEmail.toLowerCase();
      existingCustomerLinks = [];
      detectedRenewOf = '';
      emailLookupState = 'none';
      $('subLinkLifecycleWrap')?.classList.remove('hidden');
      $('multiLinkSelectorWrap')?.classList.add('hidden');
      lockSubDecisionUI('CREATE_NEW', 'sub_lock_new_email', 'keep_only');
      renderPaymentBox();
      return;
    }
    // Trường hợp F: Lỗi mạng hoặc server không phản hồi hợp lệ (500, 503, status 0, v.v.)
    // Giữ nguyên 2 lựa chọn HIỆN VÀ KHÓA CẢ HAI, không coi là email mới, yêu cầu thử lại
    existingCustomerLinks = [];
    detectedRenewOf = '';
    emailLookupState = 'error';
    $('subLinkLifecycleWrap')?.classList.remove('hidden');
    $('multiLinkSelectorWrap')?.classList.add('hidden');
    lockSubDecisionUI('', 'sub_lock_lookup_err', 'all');
    renderPaymentBox();
  } catch (e) {
    if (seq !== emailLookupSeq) return;
    existingCustomerLinks = [];
    detectedRenewOf = '';
    emailLookupState = 'error';
    $('subLinkLifecycleWrap')?.classList.remove('hidden');
    $('multiLinkSelectorWrap')?.classList.add('hidden');
    lockSubDecisionUI('', 'sub_lock_lookup_err', 'all');
    renderPaymentBox();
  }
}

function retryEmailCheck() {
  const emInput = $('cusEmail');
  if (emInput && emInput.value) {
    lastCheckedEmail = '';
    checkEmailExistingLinks(emInput.value.trim());
  }
}

async function submitOrder(e) {
  e.preventDefault();
  if (!currentPackage) return;

  if (emailLookupState === 'checking') {
    showToast(t('sub_checking_history', lang), 'warn');
    return;
  }
  if (emailLookupState === 'error') {
    showToast(t('sub_history_err_retry', lang), 'error');
    return;
  }

  const subWrap = $('subLinkLifecycleWrap');
  const isSubWrapVisible = subWrap && !subWrap.classList.contains('hidden');
  if (isSubWrapVisible) {
    const checkedRadio = document.querySelector('input[name="subLinkDecisionRadio"]:checked');
    if (!checkedRadio || !checkedRadio.value) {
      showToast(t('sub_choose_before_pay', lang), 'error');
      showSubDecisionWarning();
      return;
    }
    currentSubDecision = checkedRadio.value;
    clearSubDecisionWarning();
    if (currentSubDecision === 'KEEP_EXISTING' && existingCustomerLinks.length === 0) {
      showToast(t('sub_no_old_choose_new', lang), 'error');
      showSubDecisionWarning('sub_warn_no_old_link');
      return;
    }
    if (currentSubDecision === 'KEEP_EXISTING' && existingCustomerLinks.length > 1) {
      const targetSel = $('targetLinkSubSelect');
      if (!targetSel || !targetSel.value) {
        showToast(t('sub_select_keep_list', lang), 'error');
        $('multiLinkSelectorWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
  }
  if (isUpgradeMode) {
    upgradeConfirmed = true;
  } else if (!currentOrderId) {
    const ch = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', a = new Uint8Array(10);
    crypto.getRandomValues(a);
    currentOrderId = 'DH' + [...a].map(x => ch[x % 36]).join('');
  }
  renderPaymentBox();
}

async function confirmPaid() {
  const btn = $('btnPaidConfirm');
  if (!btn || btn.disabled) return;

  if (!isUpgradeMode && !isRenewMode) {
    const emVal = ($('cusEmail')?.value || '').trim();
    if (!emVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emVal)) {
      showToast(t('enter_valid_email_pay', lang), 'error');
      $('cusEmail')?.focus();
      $('emailBlock')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (emailLookupState === 'checking') {
      showToast(t('sub_checking_history', lang), 'warn');
      return;
    }
    if (emailLookupState === 'error') {
      showToast(t('sub_history_err_retry', lang), 'error');
      $('subLinkLifecycleWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
  }

  const subWrap = $('subLinkLifecycleWrap');
  const isSubWrapVisible = subWrap && !subWrap.classList.contains('hidden');
  const checkedRadio = document.querySelector('input[name="subLinkDecisionRadio"]:checked');
  const decision = isSubWrapVisible ? (checkedRadio ? checkedRadio.value : '') : undefined;

  if (isSubWrapVisible) {
    if (!decision || (decision !== 'KEEP_EXISTING' && decision !== 'CREATE_NEW')) {
      showToast(t('sub_choose_before_pay', lang), 'error');
      showSubDecisionWarning();
      return;
    }
    clearSubDecisionWarning();
    if (decision === 'KEEP_EXISTING' && existingCustomerLinks.length === 0) {
      showToast(t('sub_no_old_choose_new', lang), 'error');
      showSubDecisionWarning('sub_warn_no_old_link');
      return;
    }
    if (decision === 'KEEP_EXISTING' && existingCustomerLinks.length > 1) {
      const targetSel = $('targetLinkSubSelect');
      if (!targetSel || !targetSel.value) {
        showToast(t('sub_select_keep_list', lang), 'error');
        $('multiLinkSelectorWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
  }

  let targetLink = undefined;
  if (decision === 'KEEP_EXISTING') {
    targetLink = $('targetLinkSubSelect')?.value || (existingCustomerLinks.length === 1 ? existingCustomerLinks[0].url : undefined);
  }
  const effectiveRenewOf = (isRenewMode && oCache && oCache.id) ? oCache.id : undefined;

  const orig = btn.innerHTML;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2" aria-hidden="true"></i>${esc(t('sending', lang))}`;
  btn.disabled = true;
  const mn = $('payMethod').value, mname = mn === 'bank' ? 'Ngân hàng VN' : mn === 'alipay' ? 'Alipay' : 'Weixin';

  let res;
  if (isUpgradeMode) res = await wpostRetry('/api/public/upgrade', {
    orderId: oCache.id,
    pkgId: currentPackage.id,
    qty: currentMultiplier,
    method: mname
  });
  else res = await wpostRetry('/api/public/order', {
    id: currentOrderId,
    email: $('cusEmail').value.trim(),
    zalo: $('cusZalo').value.trim(),
    pkgId: currentPackage.id,
    qty: currentMultiplier,
    method: mname,
    needSupport: $('needSupport').checked,
    sourceWeb: currentTargetWeb,
    renewOf: effectiveRenewOf,
    subLinkDecision: decision,
    targetLink: targetLink,
    coupon: currentAppliedCoupon ? currentAppliedCoupon.code : undefined,
    couponCode: currentAppliedCoupon ? currentAppliedCoupon.code : undefined
  });
  if (!res || !res.ok) {
    showToast(resolveApiError(res, lang, 'req_err'), 'error');
    btn.innerHTML = orig;
    btn.disabled = false;
    return;
  }
  const o = res.data.order;
  const wasInActiveSuccessPortal = !isUpgradeMode && oCache && normSt(oCache.status) === 'success' && $('view-portal')?.classList.contains('active');
  showToast(t('order_recorded_toast', lang, { id: o.id }));
  $('checkoutSection').classList.add('hidden');
  $('orderForm').reset();
  if ($('needSupport')) $('needSupport').checked = true;
  toggleZalo();
  document.body.classList.remove('checkout-active');
  updateFloatingSupportVisibility();
  isUpgradeMode = false;
  isRenewMode = false;
  upgradeConfirmed = false;
  currentOrderId = '';
  currentSubDecision = '';
  detectedRenewOf = '';
  existingCustomerLinks = [];
  emailLookupState = 'idle';
  if ($('subLinkLifecycleWrap')) lockSubDecisionUI('CREATE_NEW', 'sub_lock_enter_email');
  if (wasInActiveSuccessPortal) {
    btn.innerHTML = orig;
    btn.disabled = false;
    pendingChildOrder = o;
    switchPortalTab('p-home', false, true);
    updatePortalInfo(oCache);
    pollChildOrderLoop();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  $('loginInput').value = o.id;
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(CACHE_KEY);
  } catch (e) {}
  enterPortal(o, false);
  const testQuery = (o.isTest || isTestMode()) ? '?test=1' : '';
  router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(o.id))}${testQuery}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function ensurePortalStatusDom() {
  if (typeof document === 'undefined') return;
  const mount = $('portalStatusMount');
  if (!mount || $('portalContentPending')) return;
  mount.innerHTML = `
    <div id="portalContentPending" class="hidden bg-gradient-to-br from-indigo-50 via-white to-purple-50 dark:from-[#1E293B] dark:via-[#1E293B] dark:to-[#1E293B] border border-indigo-200 dark:border-indigo-500/50 p-5 md:p-7 rounded-2xl flex flex-col items-center text-center mb-5 shadow-sm dark:shadow-[0_0_15px_rgba(99,102,241,0.15)]">
      <div id="pendingActiveState" class="w-full">
        <div class="loader-ring"><i class="fas fa-shield-halved"></i></div>
        <h4 id="pendingTitleUI" class="font-extrabold text-indigo-800 dark:text-indigo-400 text-sm md:text-lg uppercase" data-i18n="checking_tx">${esc(t('checking_tx', lang))}</h4>
        <div class="countdown-wrap my-4">
          <span id="countdownTimer" class="font-mono text-4xl md:text-6xl font-black text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-900 px-6 py-2 md:py-3 rounded-2xl shadow-inner border-2 border-indigo-100 dark:border-slate-700">05:00</span>
          <div class="w-full max-w-xs mx-auto h-2 bg-indigo-100 dark:bg-slate-700 rounded-full overflow-hidden mt-3 mb-3">
            <div id="pendingBar" class="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-1000" style="width:100%"></div>
          </div>
        </div>
        <p id="pendingWaitText" class="text-indigo-700 dark:text-indigo-300 text-sm md:text-base font-bold mb-1" data-i18n="pending_wait">${esc(t('pending_wait', lang))}</p>
        <div id="pendingActiveOrderWrap" class="hidden mt-2 mb-2 inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/40 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer hover:border-indigo-400 transition" onclick="copyText(document.getElementById('pendingActiveOrderCode')?.textContent?.trim() || '')">
          <span data-i18n="pending_timeout_order_label">${esc(t('pending_timeout_order_label', lang))}</span>
          <strong id="pendingActiveOrderCode" class="font-mono text-indigo-600 dark:text-indigo-300 font-black"></strong>
          <i class="far fa-copy text-slate-400" aria-hidden="true"></i>
        </div>
        <div class="dots text-indigo-400 dark:text-indigo-500 text-xl leading-none"><span>•</span><span>•</span><span>•</span></div>
      </div>
      <div id="pendingTimeoutState" class="hidden w-full mb-2">
        <div class="flex flex-col items-center">
          <div class="relative w-16 h-16 flex items-center justify-center rounded-full bg-orange-100 dark:bg-orange-900/30 border-4 border-white dark:border-slate-800 shadow-sm mb-4 mx-auto"><i class="fas fa-clock-rotate-left text-3xl text-orange-500 dark:text-orange-400"></i> <span class="absolute -top-1 -right-1 flex h-4 w-4"> <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span> <span class="relative inline-flex rounded-full h-4 w-4 bg-orange-500 border-2 border-white dark:border-slate-800"></span> </span></div>
          <h4 id="pendingTimeoutTitle" class="font-extrabold text-orange-700 dark:text-orange-400 text-sm md:text-lg uppercase" data-i18n="pending_timeout">${esc(t('pending_timeout', lang))}</h4>
          <p id="pendingTimeoutDesc" class="text-orange-600 dark:text-orange-300 text-sm md:text-base font-bold mt-1 mb-3 max-w-lg md:max-w-2xl" data-i18n="pending_timeout_desc">${esc(t('pending_timeout_desc', lang))}</p>
          <div id="pendingTimeoutOrderWrap" class="hidden mb-3 inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-500/40 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer hover:border-orange-400 transition" onclick="copyText(document.getElementById('pendingTimeoutOrderCode')?.textContent?.trim() || '')">
            <span data-i18n="pending_timeout_order_label">${esc(t('pending_timeout_order_label', lang))}</span>
            <strong id="pendingTimeoutOrderCode" class="font-mono text-indigo-600 dark:text-indigo-300 font-black"></strong>
            <i class="far fa-copy text-slate-400" aria-hidden="true"></i>
          </div>
          <div class="w-full max-w-md md:max-w-2xl lg:max-w-3xl mx-auto bg-white/85 dark:bg-black border border-orange-200 dark:border-orange-500/50 rounded-2xl px-4 py-3 md:px-6 md:py-4 shadow-sm text-left mb-4">
            <div class="flex items-start gap-3">
              <i class="fas fa-circle-info text-orange-400 mt-0.5 shrink-0"></i>
              <p class="text-orange-800 dark:text-orange-300 text-xs md:text-sm font-medium leading-relaxed" data-i18n="pending_timeout_hint">${esc(t('pending_timeout_hint', lang))}</p>
            </div>
          </div>
          <button type="button" id="btnRecheckPendingOrder" onclick="recheckPendingOrderNow()" class="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-5 py-2.5 rounded-xl text-xs md:text-sm shadow-sm transition active:scale-95">
            <i class="fas fa-rotate-right" aria-hidden="true"></i>
            <span data-i18n="pending_recheck_btn">${esc(t('pending_recheck_btn', lang))}</span>
          </button>
        </div>
      </div>
      <div class="w-full flex flex-col items-center mt-3 border-t border-indigo-100 dark:border-slate-700 pt-4">
        <p id="pendingSupportText" class="text-slate-500 dark:text-slate-400 text-[11px] md:text-sm mb-3 font-medium px-4" data-i18n="pending_support_text">${esc(t('pending_support_text', lang))}</p>
        <a href="https://zalo.me/0917678211" target="_blank" id="pendingZaloBtn" class="mx-auto bg-[#0068ff]/85 dark:bg-[#0068ff]/30 text-white dark:text-[#66a3ff] font-bold py-3 px-8 rounded-xl flex items-center justify-center gap-2 text-sm w-fit hover:scale-105 transition shadow-md"> <i class="fas fa-comment-dots text-lg"></i><span id="pendingZaloBtnTxt" data-i18n="pending_zalo_btn">${esc(t('pending_zalo_btn', lang))}</span> </a>
      </div>
    </div>
    <div id="portalContentManual" class="hidden bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-black dark:via-black dark:to-black border border-amber-200 dark:border-amber-500/80 p-6 md:p-8 rounded-3xl flex flex-col items-center text-center mb-6 shadow-sm dark:shadow-[0_0_15px_rgba(245,158,11,0.2)]">
      <div class="loader-ring amber"><i class="fas fa-hourglass-half"></i></div>
      <h4 class="font-extrabold text-amber-800 dark:text-amber-400 text-sm md:text-lg uppercase" data-i18n="pending_manual_title">${esc(t('pending_manual_title', lang))}</h4>
      <p class="text-amber-700 dark:text-amber-300 text-xs md:text-sm font-bold mt-1 mb-3 max-w-md md:max-w-2xl" data-i18n="pending_manual_desc">${esc(t('pending_manual_desc', lang))}</p>
      <div id="manualPendingOrderWrap" class="hidden mb-4 inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/40 rounded-xl px-3.5 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer hover:border-amber-400 transition" onclick="copyText(document.getElementById('manualPendingOrderCode')?.textContent?.trim() || '')">
        <span data-i18n="pending_timeout_order_label">${esc(t('pending_timeout_order_label', lang))}</span>
        <strong id="manualPendingOrderCode" class="font-mono text-amber-700 dark:text-amber-300 font-black"></strong>
        <i class="far fa-copy text-slate-400" aria-hidden="true"></i>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full max-w-2xl lg:max-w-4xl mb-5">
        <div class="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-amber-800 dark:text-amber-400 text-left"><b class="bg-amber-500 text-white w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0">1</b><span data-i18n="manual_step_1">${esc(t('manual_step_1', lang))}</span></div>
        <div class="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-amber-800 dark:text-amber-400 text-left"><b class="bg-amber-500 text-white w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0">2</b><span data-i18n="manual_step_2">${esc(t('manual_step_2', lang))}</span></div>
        <div class="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-amber-800 dark:text-amber-400 text-left"><b class="bg-amber-500 text-white w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0">3</b><span data-i18n="manual_step_3">${esc(t('manual_step_3', lang))}</span></div>
      </div>
      <div class="flex gap-3 flex-wrap justify-center"><a href="https://zalo.me/0917678211" target="_blank" class="bg-[#0068ff]/85 dark:bg-[#0068ff]/30 text-white dark:text-[#66a3ff] font-bold py-2.5 px-6 rounded-xl flex items-center gap-2 text-sm shadow-md hover:scale-105 transition"><i class="fas fa-comment-dots"></i> Zalo Admin</a> <button type="button" onclick="openWechatModal()" class="bg-[#07C160]/85 dark:bg-[#07C160]/30 text-white dark:text-[#20d877] font-bold py-2.5 px-6 rounded-xl flex items-center gap-2 text-sm shadow-md hover:scale-105 transition"><i class="fab fa-weixin"></i> WeChat</button></div>
    </div>
    <div id="portalContentFailed" class="hidden relative overflow-hidden bg-gradient-to-br from-red-100 via-rose-50 to-red-100 dark:from-red-900/60 dark:via-red-800/40 dark:to-rose-900/60 border border-red-200 dark:border-red-500 p-6 md:p-8 rounded-3xl flex flex-col items-center text-center mb-6 shadow-lg dark:shadow-[0_0_20px_rgba(239,68,68,0.3)]">
      <div class="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-red-500 to-rose-500"></div>
      <div class="relative w-20 h-20 flex items-center justify-center rounded-2xl bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900/50 shadow-md mb-5 mx-auto transform rotate-3 hover:rotate-0 transition-transform duration-300"><i class="fas fa-file-circle-xmark text-4xl text-red-500"></i> <span class="absolute -top-2 -right-2 flex h-5 w-5"> <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span> <span class="relative inline-flex rounded-full h-5 w-5 bg-red-500 border-2 border-white dark:border-slate-800 items-center justify-center shadow-sm"> <i class="fas fa-exclamation text-[10px] text-white"></i> </span> </span></div>
      <h4 class="font-black text-red-800 dark:text-red-400 text-base md:text-xl uppercase tracking-wide" data-i18n="failed_title">${esc(t('failed_title', lang))}</h4>
      <p class="text-red-600 dark:text-red-400 text-sm md:text-base font-semibold mt-1 mb-5 max-w-lg md:max-w-2xl" data-i18n="failed_subtitle">${esc(t('failed_subtitle', lang))}</p>
      <div class="w-full max-w-md md:max-w-2xl lg:max-w-3xl mx-auto bg-white dark:bg-slate-900 border-2 border-red-100 dark:border-red-900/50 rounded-2xl p-5 md:p-6 shadow-inner mb-6 text-left relative mt-2">
        <div class="absolute -top-3.5 left-4 bg-gradient-to-r from-red-500 to-rose-500 text-white text-[11px] font-black uppercase px-3 py-1 rounded-lg shadow-sm tracking-wider flex items-center gap-1.5 border border-white dark:border-slate-900"><i class="fas fa-triangle-exclamation"></i> <span data-i18n="failed_reason_badge">${esc(t('failed_reason_badge', lang))}</span></div>
        <span id="failReasonText" class="font-mono text-slate-700 dark:text-slate-300 font-bold text-sm md:text-base block mt-2 whitespace-normal break-words" data-i18n="pending_timeout">${esc(t('pending_timeout', lang))}</span>
      </div>
      <div class="w-full flex flex-col items-center mt-2 pt-5 border-t border-red-200/60 dark:border-red-900/30">
        <p class="text-slate-600 dark:text-slate-400 text-xs md:text-sm mb-4 font-medium px-4" data-i18n="failed_support_hint">${esc(t('failed_support_hint', lang))}</p>
        <a href="https://zalo.me/0917678211" target="_blank" class="mx-auto bg-gradient-to-r from-[#0068ff] to-[#0055d4] dark:from-[#0068ff]/30 dark:to-[#0055d4]/30 text-white dark:text-[#66a3ff] font-bold py-3.5 px-8 rounded-xl flex items-center justify-center gap-2 text-sm w-fit hover:scale-105 transition-all shadow-lg shadow-blue-500/30 dark:shadow-none"> <i class="fas fa-comment-dots text-lg"></i> <span data-i18n="failed_zalo_now">${esc(t('failed_zalo_now', lang))}</span> </a>
      </div>
    </div>
    <div id="portalContentLoadError" class="hidden bg-slate-50 dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 p-6 md:p-8 rounded-3xl flex flex-col items-center text-center mb-5 shadow-sm">
      <div class="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center text-2xl mb-3"><i class="fas fa-wifi"></i></div>
      <h4 id="portalLoadErrorTitle" class="font-extrabold text-slate-800 dark:text-white text-base md:text-lg" data-i18n="portal_load_err_title">${esc(t('portal_load_err_title', lang))}</h4>
      <p id="portalLoadErrorDesc" class="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-1 mb-4 max-w-md md:max-w-2xl" data-i18n="portal_load_err_desc">${esc(t('portal_load_err_desc', lang))}</p>
      <button type="button" onclick="retryPortalOrderLoad()" class="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-6 py-2.5 rounded-xl text-xs md:text-sm shadow-sm transition flex items-center gap-2"> <i class="fas fa-rotate-right"></i><span data-i18n="retry_now">${esc(t('retry_now', lang))}</span> </button>
    </div>
  `;
}

function ensureNotFoundView() {
  if (typeof document === 'undefined') return null;
  let nf = $('view-notfound');
  if (nf) return nf;
  const main = $('mainContent');
  if (!main) return null;
  nf = document.createElement('div');
  nf.id = 'view-notfound';
  nf.className = 'view-section mb-24 md:mb-20 w-full';
  nf.innerHTML = `
    <div class="max-w-xl mx-auto bg-white dark:bg-[#0a0a0a] p-6 md:p-10 rounded-3xl border border-slate-200 dark:border-white/10 shadow-sm text-center space-y-4">
      <div class="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto text-3xl font-black">404</div>
      <h2 id="notFoundHeading" class="text-2xl md:text-3xl font-extrabold text-slate-800 dark:text-white" data-i18n="notfound_heading">${esc(t('notfound_heading', lang))}</h2>
      <p class="text-xs md:text-sm text-slate-500 dark:text-slate-400 leading-relaxed" data-i18n="notfound_desc">${esc(t('notfound_desc', lang))}</p>
      <div class="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <a href="/" onclick="if(window.router){event.preventDefault();window.router.navigate('/');}" class="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs md:text-sm transition shadow-sm" data-i18n="notfound_home">${esc(t('notfound_home', lang))}</a>
        <a href="/portal/guide" onclick="if(window.router){event.preventDefault();window.router.navigate('/portal/guide');}" class="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold px-5 py-2.5 rounded-xl text-xs md:text-sm transition" data-i18n="notfound_guides">${esc(t('notfound_guides', lang))}</a>
      </div>
    </div>`;
  main.appendChild(nf);
  return nf;
}

function updatePortalInfo(o) {
  ensurePortalStatusDom();
  oCache = o;
  skew = (o.serverTime || Date.now()) - Date.now();
  if (typeof document !== 'undefined') document.documentElement.classList.remove('portal-boot-route');
  ['portalContentPending', 'portalContentManual', 'pendingActiveState', 'pendingTimeoutState', 'portalContentSuccess', 'portalContentFailed', 'portalContentLoadError', 'portalContentLoading'].forEach(id => {
    const el = $(id);
    if (el) {
      el.classList.add('hidden');
      if (id === 'portalContentLoading') el.classList.remove('flex');
    }
  });
  $('upgradeSuccessBadge').classList.add('hidden');
  stopTick();
  const st = normSt(o.status);
  const manual = /alipay|weixin|wechat/i.test(o.method || ''), now = Date.now() + skew;
  if (st === 'failed') {
    $('portalContentFailed').classList.remove('hidden');
    const rText = o.reason === 'Chưa nhận được thanh toán' ? t('pending_timeout', lang) : (o.reason ? trCms(o.reason, lang) : t('admin_rejected', lang));
    $('failReasonText').innerText = rText;
    return;
  }
  if (st === 'pending') {
    if (manual) {
      $('portalContentManual').classList.remove('hidden');
      const mWrap = $('manualPendingOrderWrap');
      const mCode = $('manualPendingOrderCode');
      if (mWrap && mCode && o && o.id) {
        mCode.textContent = String(o.id).trim();
        mWrap.classList.remove('hidden');
      }
      return;
    }
    $('portalContentPending').classList.remove('hidden');
    $('pendingTitleUI').innerText = t('checking_tx', lang);
    const toWrap = $('pendingTimeoutOrderWrap');
    const toCode = $('pendingTimeoutOrderCode');
    const actWrap = $('pendingActiveOrderWrap');
    const actCode = $('pendingActiveOrderCode');
    if (o && o.id) {
      const ordText = String(o.id).trim();
      if (toWrap && toCode) { toCode.textContent = ordText; toWrap.classList.remove('hidden'); }
      if (actWrap && actCode) { actCode.textContent = ordText; actWrap.classList.remove('hidden'); }
    }
    let orderStartTs = Number(o.createdTs) || 0;
    if (!orderStartTs && o.date) {
      const dParts = String(o.date).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
      if (dParts) {
        orderStartTs = new Date(Number(dParts[3]), Number(dParts[2]) - 1, Number(dParts[1]), Number(dParts[4] || 0), Number(dParts[5] || 0), Number(dParts[6] || 0)).getTime();
      } else {
        const parsed = Date.parse(o.date);
        if (!isNaN(parsed)) orderStartTs = parsed;
      }
    }
    if (orderStartTs > 0) {
      const end = orderStartTs + 300000;
      if (now >= end) {
        $('pendingTimeoutState').classList.remove('hidden');
        syncRecheckBtnCooldownUI();
      } else {
        $('pendingActiveState').classList.remove('hidden');
        startTick(end, false);
      }
    } else {
      $('pendingActiveState').classList.remove('hidden');
    }
    return;
  }
  $('portalContentSuccess').classList.remove('hidden');
  updatePwaVisibility();
  fillDashboard(o);
  const up = o.pendingUpgrade;
  const activePendingOrder = pendingChildOrder && normId(pendingChildOrder.id) !== normId(o.id) ? pendingChildOrder : null;
  if (activePendingOrder) {
    renderPendingStatusBlock(activePendingOrder, now, false);
  } else if (up) {
    renderPendingStatusBlock({
      id: o.id,
      status: 'pending',
      method: up.method || o.method,
      createdTs: up.ts
    }, now, true);
  }
  if (o.upgradeStatus === 'success' && o.upgradedAt && now - o.upgradedAt < 864e5) $('upgradeSuccessBadge').classList.remove('hidden');
}

function renderPendingStatusBlock(targetOrd, now, isUpg) {
  const manual = /alipay|weixin|wechat/i.test(targetOrd.method || '');
  const st = normSt(targetOrd.status);
  if (st === 'failed') {
    $('portalContentFailed').classList.remove('hidden');
    const rText = targetOrd.reason === 'Chưa nhận được thanh toán' ? t('pending_timeout', lang) : (targetOrd.reason ? trCms(targetOrd.reason, lang) : t('admin_rejected', lang));
    $('failReasonText').innerText = rText;
    return;
  }
  if (manual) {
    $('portalContentManual').classList.remove('hidden');
    const mWrap = $('manualPendingOrderWrap');
    const mCode = $('manualPendingOrderCode');
    if (mWrap && mCode && targetOrd && targetOrd.id) {
      mCode.textContent = String(targetOrd.id).trim();
      mWrap.classList.remove('hidden');
    }
    return;
  }
  $('portalContentPending').classList.remove('hidden');
  $('pendingTitleUI').innerText = isUpg ? t('checking_upgrade', lang) : `${t('checking_tx', lang)} (#${targetOrd.id})`;
  const toWrap = $('pendingTimeoutOrderWrap');
  const toCode = $('pendingTimeoutOrderCode');
  const actWrap = $('pendingActiveOrderWrap');
  const actCode = $('pendingActiveOrderCode');
  if (targetOrd && targetOrd.id) {
    const ordText = String(targetOrd.id).trim();
    if (toWrap && toCode) { toCode.textContent = ordText; toWrap.classList.remove('hidden'); }
    if (actWrap && actCode) { actCode.textContent = ordText; actWrap.classList.remove('hidden'); }
  }
  const startTs = Number(targetOrd.createdTs) || Date.now();
  const end = startTs + 300000;
  if (now >= end) {
    if (!isUpg) {
      $('pendingTimeoutState').classList.remove('hidden');
      syncRecheckBtnCooldownUI();
    } else $('portalContentPending').classList.add('hidden');
  } else {
    $('pendingActiveState').classList.remove('hidden');
    startTick(end, isUpg);
  }
}

async function pollChildOrderLoop() {
  clearTimeout(childPollT);
  if (!pendingChildOrder || !oCache || isSwitchingPortalOrder) return;
  const seqAtStart = portalLookupSeq;
  const parentOrderId = normOrderIdClean(oCache.id);
  const childId = pendingChildOrder.id;
  try {
    if (!document.hidden) {
      const r = await wpost('/api/public/lookup', { q: childId, mode: 'portal' });
      if (seqAtStart !== portalLookupSeq || !oCache || normOrderIdClean(oCache.id) !== parentOrderId) return;
      if (r && r.ok && r.data && r.data.order) {
        const co = r.data.order;
        if (r.data.schemaField && !co.schemaField) co.schemaField = r.data.schemaField;
        const st = normSt(co.status);
        if (st === 'success') {
          pendingChildOrder = null;
          showToast(t('active', lang) + ` #${co.id} ✔`);
          enterPortal(co, false);
          const testQuery = (co.isTest || isTestMode()) ? '?test=1' : '';
          router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(co.id))}${testQuery}`);
          return;
        }
        pendingChildOrder = co;
        if (oCache) updatePortalInfo(oCache);
        if (st === 'failed') {
          pendingChildOrder = null;
          return;
        }
      }
    }
  } catch (e) {}
  if (seqAtStart === portalLookupSeq && pendingChildOrder && oCache && normOrderIdClean(oCache.id) === parentOrderId) {
    childPollT = setTimeout(pollChildOrderLoop, 3000);
  }
}

const sc = txt => txt ? txt.charAt(0) + txt.slice(1).toLowerCase() : '';
function pkgLine(o) {
  const p = pkgs.find(x => x.id === o.pkgId) || pkgs.find(x => x.vi.name === o.pkgName && x.data === o.pkgData);
  if (!p) return o.pkgName ? trCms(sc(o.pkgName), lang) : 'VPN';
  const priceStr = (lang === 'en' || lang === 'zh') ? `¥${p.cny || 0}` : `${Number(p.vnd || 0).toLocaleString('en-US')}VND`;
  return `${resolvePkgDisplayName(p, lang)} – ${priceStr}`;
}

function getEffectiveSubLink(o, optIndex) {
  if (!o) return {
    url: '',
    hasLink: false,
    isLock: false,
    isVerify: false,
    field: 'info3',
    index: 3
  };
  let idx = 3;
  if (optIndex && [1, 2, 3].includes(Number(optIndex))) {
    idx = Number(optIndex);
  } else if (o.schemaField && /^info[1-3]$/.test(o.schemaField)) {
    idx = Number(o.schemaField.replace('info', '')) || 3;
  } else if (typeof location !== 'undefined') {
    idx = location.hostname.includes('vpntrinhhg2') ? 2 : location.hostname.includes('vpntrinhhg3') ? 3 : 1;
  }
  const field = 'info' + idx;
  const collapsedSlots = getCollapsedSubSlotsConfig(o);
  const isLock = collapsedSlots.includes(idx) || !!(o['lock' + idx] === true);
  const isVerify = !!(o['verify' + idx] !== undefined ? o['verify' + idx] : (cfgCache && cfgCache.verify && cfgCache.verify[idx - 1]));
  const hasLink = !!(o['hasInfo' + idx] !== undefined ? o['hasInfo' + idx] : o[field]);
  return {
    url: '',
    hasLink,
    isLock,
    isVerify,
    field,
    index: idx
  };
}

function isPortalOrderExpired(o) {
  if (!o) return false;
  if (/vĩnh viễn|lifetime|永久/i.test(o.expDate || '')) return false;
  const mm = String(o.expDate || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!mm) return false;
  return Date.now() + skew >= Date.UTC(+mm[3], mm[2] - 1, +mm[1]) - 7 * 36e5;
}

function isPortalOrderQueued(o) {
  const mm = String(o?.startDate || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return mm ? Date.now() + skew < Date.UTC(+mm[3], mm[2] - 1, +mm[1]) - 7 * 36e5 : false;
}

function fillDashboard(o) {
  $('displayOrderId').innerText = o.id;
  $('displayEmail').innerText = o.email || '—';
  $('displayPkg').innerText = pkgLine(o);
  $('displayExp').innerText = /vĩnh viễn|lifetime|永久/i.test(o.expDate || '') ? t('lifetime_lbl', lang) : (o.expDate || t('unknown', lang));
  const exp = isPortalOrderExpired(o);
  const queued = !exp && isPortalOrderQueued(o);
  $('displayStatus').innerText = exp ? t('expired_lbl', lang) : queued ? 'CHỜ GỐI ĐẦU' : t('active', lang);
  $('displayStatus').className = 'text-[9px] md:text-[10px] font-black px-2 py-0.5 rounded uppercase whitespace-nowrap ' + (exp ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400' : queued ? 'bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300' : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400');
  let ut = t('upg_none', lang), uc = 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
  if (o.pendingUpgrade) {
    ut = t('upg_pending', lang);
    uc = 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400';
  } else if (o.upgradeStatus === 'failed') {
    ut = t('upg_failed', lang);
    uc = 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400';
  } else if (o.isUpgrade) {
    ut = t('upg_ok', lang);
    uc = 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400';
  }
  $('displayUpgradeStatus').innerText = ut;
  $('displayUpgradeStatus').className = 'text-[9px] md:text-[10px] font-black px-2 py-0.5 rounded uppercase whitespace-nowrap ' + uc;
  let fallbackNoticeHtml = '';
  if (queued) {
    fallbackNoticeHtml = `<div class="mb-3 p-3 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/50 rounded-xl text-violet-900 dark:text-violet-200 text-xs font-bold flex items-start gap-2.5"><i class="fas fa-hourglass-half text-violet-500 text-sm mt-0.5 shrink-0"></i><div>Gói gối đầu đã thanh toán — sẽ tự động kích hoạt từ <b>${esc(o.startDate)}</b> đến <b>${esc(o.expDate || '—')}</b>${o.queuedOf ? ` (nối sau đơn ${esc(o.queuedOf)})` : ''}.</div></div>`;
  } else if (o.fulfillResult === 'fallback_new' || o.fallbackNew) {
    fallbackNoticeHtml = `<div class="mb-3 p-3 bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700/50 rounded-xl text-amber-900 dark:text-amber-200 text-xs font-bold leading-relaxed flex items-start gap-2.5"><i class="fas fa-triangle-exclamation text-amber-500 text-sm mt-0.5 shrink-0"></i><div><div class="font-black text-amber-800 dark:text-amber-300">${esc(t('sub_fallback_title', lang))}</div><div>${esc(t('sub_fallback_desc', lang))}</div><div class="mt-1 font-semibold text-rose-600 dark:text-rose-400">${esc(t('sub_fallback_cta', lang))}</div></div></div>`;
  } else if (o.fulfillResult === 'multi_active_new') {
    fallbackNoticeHtml = `<div class="mb-3 p-2.5 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/40 rounded-xl text-sky-800 dark:text-sky-300 text-xs font-bold flex items-center gap-2"><i class="fas fa-info-circle text-sky-500"></i><span>${esc(t('sub_multi_active_notice', lang))}</span></div>`;
  }

  // Khối Link Subscription chuẩn cho cả 3 slot routing (#1, #2, #3)
  if (o.id && o.id !== portalExtraSlotsOrderId) {
    portalExtraSlotsOrderId = o.id;
    portalExtraSlotsExpanded = false;
  }
  const oneClickOn = isOneClickImportEnabled(o);
  const collapsedSlots = getCollapsedSubSlotsConfig(o);
  const primarySlots = [1, 2, 3].filter(i => !collapsedSlots.includes(i));

  const renderAppBtn = (i, key, name, logoSrc) => `
    <button type="button" id="btnImport${key}${i}" onclick="importToApp('subLink${i}', '${key.toLowerCase()}')" class="group flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2 sm:px-3 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#14161c] hover:border-indigo-300 dark:hover:border-indigo-500/50 hover:bg-slate-50/90 dark:hover:bg-[#1a1d26] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition active:scale-[0.98]">
      <img src="${logoSrc}" alt="" aria-hidden="true" class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg object-contain shrink-0 pointer-events-none select-none shadow-sm">
      <span class="flex flex-col items-center sm:items-start leading-tight text-center sm:text-left">
        <span class="text-[10px] font-semibold text-slate-400 dark:text-slate-500">${esc(t('import_into_prefix', lang))}</span>
        <span class="text-[11.5px] sm:text-xs font-extrabold text-slate-800 dark:text-slate-100">${name}</span>
      </span>
    </button>
  `;

  const renderSubSlotHtml = (i) => `
      <div id="subSlotCard${i}" class="w-full">
        <div class="flex items-center justify-between mb-1.5">
          <h3 class="text-green-700 dark:text-green-500 font-extrabold text-xs md:text-sm"><i class="fas fa-link mr-1" aria-hidden="true"></i>Subscription URL #${i}:</h3>
        </div>
        <div id="subSlotActionsWrap${i}" class="relative rounded-2xl">
          <div class="grid grid-cols-2 gap-2 w-full">
            <button type="button" id="btnCopySub${i}" onclick="copyToClipboard('subLink${i}')" class="bg-green-600 hover:bg-green-700 text-white font-extrabold px-3 py-2.5 rounded-2xl text-xs md:text-sm transition flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"><i class="fas fa-copy" aria-hidden="true"></i><span>COPY</span></button>
            <button type="button" id="btnQrSub${i}" onclick="openQrModal('subLink${i}', ${i})" class="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-3 py-2.5 rounded-2xl text-xs md:text-sm transition flex items-center justify-center shadow-sm active:scale-[0.98]"><i class="fas fa-qrcode mr-1.5" aria-hidden="true"></i>${esc(t('btn_qr_get', lang))}</button>
          </div>
          <div id="subOneClickWrap${i}" class="${oneClickOn ? '' : 'hidden '}mt-2 grid grid-cols-3 gap-2">
            ${renderAppBtn(i, 'Hiddify', 'Hiddify', APP_IMPORT_META.hiddify.logo)}
            ${renderAppBtn(i, 'Flclash', 'FlClash', APP_IMPORT_META.flclash.logo)}
            ${renderAppBtn(i, 'Karing', 'Karing', APP_IMPORT_META.karing.logo)}
          </div>
          <p id="subLockNotice${i}" class="hidden mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300/90 leading-snug">${esc(t('web3_maintenance', lang))}</p>
        </div>
      </div>
    `;

  const primaryHtml = primarySlots.map(renderSubSlotHtml).join('');
  const extraHtml = collapsedSlots.length ? `
    <div class="pt-1 border-t border-dashed border-slate-200 dark:border-white/10">
      <button type="button" id="portalExtraSlotsToggle" onclick="togglePortalExtraSlots()" aria-expanded="${portalExtraSlotsExpanded ? 'true' : 'false'}" aria-controls="portalExtraSlotsBody" class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 text-xs font-extrabold text-slate-700 dark:text-slate-200 transition active:scale-[0.99]">
        <span>${esc(t('extra_slots_toggle', lang, { slots: '#' + collapsedSlots.join(', #') }))}</span>
        <i id="portalExtraSlotsChevron" class="fas fa-chevron-down text-[11px] text-slate-400 transition-transform duration-200 ${portalExtraSlotsExpanded ? 'rotate-180' : ''}" aria-hidden="true"></i>
      </button>
      <div id="portalExtraSlotsBody" class="${portalExtraSlotsExpanded ? '' : 'hidden '}mt-3 space-y-4">
        ${collapsedSlots.map(renderSubSlotHtml).join('')}
      </div>
    </div>
  ` : '';

  $('linkBoxes').innerHTML = fallbackNoticeHtml + primaryHtml + extraHtml;

  // Đưa 2 nút Nâng gói và Gia hạn ra ngoài khối linkBoxes
  const actBtns = $('portalActionButtons');
  if (actBtns) {
    actBtns.innerHTML = `<button onclick="startUpgrade()" class="w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold py-3 rounded-xl text-xs md:text-sm transition flex items-center justify-center shadow-md active:scale-95"><i class="fas fa-arrow-up mr-1.5" aria-hidden="true"></i> ${esc(t('btn_upgrade', lang))}</button><button onclick="startRenew()" class="w-full bg-sky-500 hover:bg-sky-600 text-white font-extrabold py-3 rounded-xl text-xs md:text-sm transition flex items-center justify-center shadow-md active:scale-95"><i class="fas fa-redo-alt mr-1.5" aria-hidden="true"></i> ${esc(t('btn_renew', lang))}</button>`;
  }

  [1, 2, 3].forEach(i => {
    const slotData = getEffectiveSubLink(o, i);
    const lockNotice = $('subLockNotice' + i);
    const cardWrap = $('subSlotActionsWrap' + i);
    const btnCopy = $('btnCopySub' + i), btnQr = $('btnQrSub' + i);
    const slotBtns = [btnCopy, btnQr, $('btnImportHiddify' + i), $('btnImportFlclash' + i), $('btnImportKaring' + i)];

    // Bảo trì (Lock) hoặc chưa có link: làm xám và khóa bấm các nút, hiện 1 dòng thông báo bảo trì gọn bên dưới
    if (slotData.isLock) {
      if (lockNotice) lockNotice.classList.remove('hidden');
      if (cardWrap) cardWrap.dataset.locked = '1';
      slotBtns.forEach(btn => {
        if (btn) {
          btn.disabled = true;
          btn.classList.add('opacity-50', 'grayscale', 'cursor-not-allowed');
        }
      });
    } else {
      if (lockNotice) lockNotice.classList.add('hidden');
      if (cardWrap) cardWrap.dataset.locked = '';
      const disableNoLink = !slotData.hasLink;
      slotBtns.forEach(btn => {
        if (btn) {
          btn.disabled = disableNoLink;
          btn.classList.toggle('opacity-50', disableNoLink);
          btn.classList.toggle('grayscale', disableNoLink);
          btn.classList.toggle('cursor-not-allowed', disableNoLink);
        }
      });
    }
  });
  const cd = localStorage.getItem('data_req_' + o.id), btn = $('btnRequestData');
  updateNoticeBadges();
  if ($('p-notice')?.classList.contains('active')) renderNoticesTab();
  if (exp) {
    btn.innerHTML = `<i class="fas fa-chart-pie mr-1.5"></i><span>${esc(t('btn_check_data', lang))}</span>`;
    btn.disabled = true;
    btn.title = t('expired_lbl', lang);
    btn.classList.add('opacity-50', 'grayscale', 'cursor-not-allowed', 'btn-heartbeat');
  } else if (cd && Date.now() - parseInt(cd) < 300000) {
    btn.innerHTML = `<i class="fas fa-check-circle mr-1.5"></i> ${esc(t('req_sent_btn', lang))}`;
    btn.disabled = true;
    btn.title = '';
    btn.classList.remove('btn-heartbeat', 'opacity-50', 'grayscale', 'cursor-not-allowed');
  } else {
    btn.innerHTML = `<i class="fas fa-chart-pie mr-1.5"></i><span>${esc(t('btn_check_data', lang))}</span>`;
    btn.disabled = false;
    btn.title = '';
    btn.classList.remove('opacity-50', 'grayscale', 'cursor-not-allowed');
    btn.classList.add('btn-heartbeat');
  }
}

function startTick(end, isUpg) {
  const tick = () => {
    const left = Math.ceil((end - Date.now() - skew) / 1000);
    if (left <= 0) {
      stopTick();
      if (isUpg) $('portalContentPending').classList.add('hidden');
      else {
        $('pendingActiveState').classList.add('hidden');
        $('pendingTimeoutState').classList.remove('hidden');
      }
      return;
    }
    $('countdownTimer').innerText = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
    const bar = $('pendingBar');
    if (bar) bar.style.width = Math.max(0, Math.min(100, left / 3)) + '%';
  };
  tick();
  tickT = setInterval(tick, 1000);
}
function stopTick() {
  if (tickT) {
    clearInterval(tickT);
    tickT = null;
  }
}

let recheckCooldownTimer = null;
let recheckCooldownUntil = 0;
let recheckInFlight = false;
const RECHECK_COOLDOWN_MS = 5000;

function syncRecheckBtnCooldownUI() {
  const btn = $('btnRecheckPendingOrder');
  if (!btn) return;
  const label = esc(t('pending_recheck_btn', lang));
  if (recheckInFlight) {
    btn.disabled = true;
    btn.className = 'inline-flex items-center gap-2 bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-extrabold px-5 py-2.5 rounded-xl text-xs md:text-sm cursor-not-allowed transition';
    btn.innerHTML = `<i class="fas fa-spinner fa-spin" aria-hidden="true"></i><span>${esc(t('pending_rechecking', lang))}</span>`;
    return;
  }
  const remainMs = recheckCooldownUntil - Date.now();
  if (remainMs > 0) {
    const sec = Math.ceil(remainMs / 1000);
    btn.disabled = true;
    btn.className = 'inline-flex items-center gap-2 bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-extrabold px-5 py-2.5 rounded-xl text-xs md:text-sm cursor-not-allowed transition tabular-nums';
    btn.innerHTML = `<i class="fas fa-clock" aria-hidden="true"></i><span>${label} (${sec}s)</span>`;
    return;
  }
  btn.disabled = false;
  btn.className = 'inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-5 py-2.5 rounded-xl text-xs md:text-sm shadow-sm transition active:scale-95';
  btn.innerHTML = `<i class="fas fa-rotate-right" aria-hidden="true"></i><span data-i18n="pending_recheck_btn">${label}</span>`;
}

function startRecheckCooldown(ms = RECHECK_COOLDOWN_MS) {
  recheckCooldownUntil = Date.now() + ms;
  if (recheckCooldownTimer) clearInterval(recheckCooldownTimer);
  syncRecheckBtnCooldownUI();
  recheckCooldownTimer = setInterval(() => {
    if (Date.now() >= recheckCooldownUntil) {
      clearInterval(recheckCooldownTimer);
      recheckCooldownTimer = null;
      recheckCooldownUntil = 0;
    }
    syncRecheckBtnCooldownUI();
  }, 250);
}

async function recheckPendingOrderNow() {
  const btn = $('btnRecheckPendingOrder');
  if (!btn || btn.disabled || recheckInFlight || Date.now() < recheckCooldownUntil) return;
  recheckInFlight = true;
  syncRecheckBtnCooldownUI();
  try {
    if (pendingChildOrder) {
      await pollChildOrderLoop();
    } else {
      await refreshOrder();
    }
    const stillPending = (pendingChildOrder && normSt(pendingChildOrder.status) === 'pending')
      || (!pendingChildOrder && oCache && normSt(oCache.status) === 'pending');
    if (stillPending) {
      showToast(t('pending_recheck_still_waiting', lang), 'info');
    }
  } finally {
    recheckInFlight = false;
    startRecheckCooldown(RECHECK_COOLDOWN_MS);
  }
}

async function refreshOrder() {
  if (!oCache || isSwitchingPortalOrder) return;
  const targetOrderId = normOrderIdClean(oCache.id);
  const seqAtStart = portalLookupSeq;
  if (oCache.isTest) setServerTestMode(true);
  try {
    const r = await wpost('/api/public/lookup', { q: oCache.id, mode: 'portal' });
    if (seqAtStart !== portalLookupSeq || isSwitchingPortalOrder || !oCache || normOrderIdClean(oCache.id) !== targetOrderId) return;
    if (r.status === 404 && r.data && (r.data.error === 'not_found' || r.data.found === false)) {
      // Đơn hàng thực sự đã bị xóa khỏi cơ sở dữ liệu -> tự động thoát Portal về trang chủ
      logout();
      showToast(t('not_found', lang), 'error');
      return;
    }
    if (!r.ok || !r.data || !r.data.order) return;
    const o = r.data.order;
    if (normOrderIdClean(o.id) !== targetOrderId) return;
    if (r.data.schemaField && !o.schemaField) o.schemaField = r.data.schemaField;
    const sig = JSON.stringify({ ...o, serverTime: 0 });
    skew = (o.serverTime || Date.now()) - Date.now();
    if (sig !== lastSig) {
      lastSig = sig;
      const wasP = oCache.status === 'pending', up = !!oCache.pendingUpgrade;
      updatePortalInfo(o);
      if (wasP && o.status === 'success') showToast(t('active', lang) + ' ✔');
      else if (up && !o.pendingUpgrade && o.isUpgrade) showToast(t('upg_ok', lang) + ' ✔');
    }
  } catch (e) {}
}
function pollLoop() {
  clearTimeout(pollT);
  if (!oCache || isSwitchingPortalOrder) return;
  const targetOrderId = normOrderIdClean(oCache.id);
  const seqAtStart = portalLookupSeq;
  const nowServer = Date.now() + skew;
  const createdTs = Number(oCache.createdTs) || 0;
  const pendingWithin5m = oCache.status === 'pending' && (!createdTs || nowServer < createdTs + 300000);
  const fast = pendingWithin5m || oCache.pendingUpgrade || [1, 2, 3].some(i => oCache.status === 'success' && !oCache['hasInfo' + i] && !oCache['lock' + i]);
  pollT = setTimeout(async () => {
    if (seqAtStart !== portalLookupSeq || !oCache || normOrderIdClean(oCache.id) !== targetOrderId) return;
    if (!document.hidden) await refreshOrder();
    if (seqAtStart === portalLookupSeq && oCache && normOrderIdClean(oCache.id) === targetOrderId) {
      pollLoop();
    }
  }, fast ? 3000 : 10000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && oCache) refreshOrder();
});

// ===== HỆ THỐNG ĐỊNH TUYẾN CLEAN PATH ROUTER (NAVIGO) =====
const router = new Navigo('/', { hash: false });
const _origRouterNavigate = router.navigate.bind(router);
router.navigate = function (to, options) {
  if (!isRestoringScroll) recordRouteScroll(curActiveRouteKey);
  isPopstateNav = false;
  return _origRouterNavigate(to, options);
};
if (typeof window !== 'undefined') window.router = router;
let currentUrlOrderId = '';

function pushOverlayState(modalName) {
  try {
    history.pushState({ modal: modalName }, '', location.href);
  } catch (e) {}
}

function highlightNavBtns(tabId) {
  document.querySelectorAll('.desktop-tab-btn').forEach(el => {
    el.classList.remove('active', 'text-white', 'bg-indigo-600', 'hover:bg-indigo-700');
    el.classList.add('text-slate-600', 'dark:text-slate-300', 'hover:bg-white/70', 'dark:hover:bg-white/10');
  });
  document.querySelectorAll('.mobile-tab-btn').forEach(el => {
    el.classList.remove('active', 'text-indigo-600', 'bg-[#e0e7ff]', 'dark:text-[#818cf8]', 'dark:bg-[#312e81]');
    el.classList.add('text-slate-500', 'dark:text-slate-400');
  });
  document.querySelectorAll('.desktop-tab-btn.btn-nav-' + tabId).forEach(el => {
    el.classList.add('active', 'bg-indigo-600', 'hover:bg-indigo-700', 'text-white');
    el.classList.remove('text-slate-600', 'dark:text-slate-300', 'hover:bg-white/70', 'dark:hover:bg-white/10');
  });
  document.querySelectorAll('.mobile-tab-btn.btn-nav-' + tabId).forEach(el => {
    el.classList.add('active', 'text-indigo-600', 'bg-[#e0e7ff]', 'dark:text-[#818cf8]', 'dark:bg-[#312e81]');
    el.classList.remove('text-slate-500', 'dark:text-slate-400');
  });
}

let portalLookupSeq = 0;
let portalLookupAbort = null;
let isSwitchingPortalOrder = false;

function setSearchBtnLoading(loading) {
  const btn = $('loginSearchBtn');
  const icon = $('loginSearchIcon') || btn?.querySelector('i');
  if (btn) {
    btn.setAttribute('aria-busy', loading ? 'true' : 'false');
    btn.classList.toggle('opacity-85', !!loading);
  }
  if (icon) {
    icon.className = loading ? 'fas fa-spinner fa-spin text-xs' : 'fas fa-search text-xs';
  }
}

function setPortalLoadingVisible(show) {
  const loadingEl = $('portalContentLoading');
  if (show) {
    ['portalContentPending', 'portalContentManual', 'pendingActiveState', 'pendingTimeoutState', 'portalContentSuccess', 'portalContentFailed', 'portalContentLoadError'].forEach(id => $(id)?.classList.add('hidden'));
    if (loadingEl) {
      loadingEl.classList.remove('hidden');
      loadingEl.classList.add('flex');
    }
  } else if (loadingEl) {
    loadingEl.classList.add('hidden');
    loadingEl.classList.remove('flex');
  }
}

function enterPortal(o, auto) {
  const isOrderTest = !!(o && o.isTest);
  const nextCleanId = o && o.id ? normOrderIdClean(o.id) : '';
  if (pendingChildOrder && normOrderIdClean(pendingChildOrder.id) === nextCleanId) {
    pendingChildOrder = null;
  }
  setServerTestMode(isOrderTest);
  if (typeof document !== 'undefined') document.documentElement.classList.remove('portal-boot-route');
  if (nextCleanId) currentUrlOrderId = nextCleanId;
  updatePwaManifest(o && o.id, isOrderTest);
  $('view-store')?.classList.remove('active');
  $('view-policy')?.classList.remove('active');
  $('view-notfound')?.classList.remove('active');
  $('view-portal')?.classList.add('active');
  if (nextCleanId) {
    updatePageSeoMeta({
      title: t('seo_portal_title', lang, { id: nextCleanId }),
      description: t('seo_portal_desc', lang),
      canonicalPath: `/portal/order/${encodeURIComponent(nextCleanId)}`,
      robots: 'noindex, nofollow'
    });
  }
  $('userMenu')?.classList.remove('hidden');
  $('userMenuMobile')?.classList.remove('hidden');
  $('mobileNavWrapper')?.classList.remove('hidden');
  $('checkoutSection')?.classList.add('hidden');
  document.documentElement.classList.add('has-user-session');
  if ($('loginInput') && o && o.id) $('loginInput').value = o.id;
  lastSig = JSON.stringify({ ...o, serverTime: 0 });
  updatePortalInfo(o);
  if (!auto) {
    switchPortalTab('p-home', false, true);
  }
  renderPackages(currentPackageFilter || 'all', { skipPersist: true });
  pollLoop();
  document.body.classList.remove('checkout-active');
  updateFloatingSupportVisibility();
  updatePwaVisibility();
}

async function openPortalByOrderId(rawId, pushUrl = false) {
  ensurePortalStatusDom();
  const cleanId = normOrderIdClean(rawId);
  if (!cleanId || String(rawId || '').includes('@') || !/^DH[A-Z0-9]{6,20}$/i.test(cleanId)) {
    document.documentElement.classList.remove('portal-boot-route');
    setPortalLoadingVisible(false);
    showToast(t('order_id_only', lang), 'error');
    return false;
  }

  clearTimeout(pollT);
  clearTimeout(childPollT);
  stopTick();
  if (portalLookupAbort) {
    try { portalLookupAbort.abort(); } catch (e) {}
  }
  const mySeq = ++portalLookupSeq;
  portalLookupAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;

  const isPortalActive = $('view-portal')?.classList.contains('active') || document.documentElement.classList.contains('portal-boot-route');
  const prevCleanId = oCache && oCache.id ? normOrderIdClean(oCache.id) : '';
  const switchingDifferentOrder = !!(prevCleanId && prevCleanId !== cleanId);

  if (switchingDifferentOrder) {
    oCache = null;
    lastSig = '';
    pendingChildOrder = null;
    portalExtraSlotsExpanded = false;
    portalExtraSlotsOrderId = '';
  }

  currentUrlOrderId = cleanId;
  if ($('loginInput')) $('loginInput').value = cleanId;
  isSwitchingPortalOrder = true;
  setSearchBtnLoading(true);

  if (isPortalActive) {
    enablePortalFrame();
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-home')?.classList.add('active');
    highlightNavBtns('p-home');
    setPortalLoadingVisible(true);
  }

  let res = null;
  try {
    res = await wpost(
      '/api/public/lookup',
      { q: cleanId, mode: 'portal' },
      portalLookupAbort ? { signal: portalLookupAbort.signal } : {}
    );
  } catch (e) {
    res = null;
  } finally {
    if (mySeq === portalLookupSeq) {
      setSearchBtnLoading(false);
      isSwitchingPortalOrder = false;
    }
  }

  if (mySeq !== portalLookupSeq || (res && res.aborted)) {
    return false;
  }

  const isPortalPath = /^\/?DH[A-Za-z0-9_-]{6,25}/i.test(location.pathname.replace(/^\//, '')) || location.pathname.startsWith(appRoutes.order) || location.pathname.startsWith('/portal/order');

  if ((res && res.status === 404) || (res && res.ok && res.data && res.data.found === false && !res.data.order)) {
    document.documentElement.classList.remove('portal-boot-route');
    setPortalLoadingVisible(false);
    oCache = null;
    lastSig = '';
    pendingChildOrder = null;
    setServerTestMode(null);
    if ($('loginInput')) $('loginInput').value = '';
    currentUrlOrderId = '';
    if (isPortalPath || $('view-portal')?.classList.contains('active')) {
      showLandingPage();
      router.navigate('/');
    }
    showToast(t('not_found', lang), 'error');
    return false;
  }

  if (!res || !res.ok || !res.data || !res.data.order) {
    document.documentElement.classList.remove('portal-boot-route');
    setPortalLoadingVisible(false);
    // Khi mất mạng hoặc lỗi 5xx: nếu đang ở đường dẫn Portal thì giữ URL và hiện khung Thử lại
    if (isPortalPath || $('view-portal')?.classList.contains('active')) {
      enablePortalFrame();
      document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
      $('p-home')?.classList.add('active');
      highlightNavBtns('p-home');
      ['portalContentPending', 'portalContentManual', 'portalContentSuccess', 'portalContentFailed', 'portalContentLoading'].forEach(id => $(id)?.classList.add('hidden'));
      $('portalContentLoadError')?.classList.remove('hidden');
    }
    showToast(resolveApiError(res, lang, 'req_err'), 'error');
    return false;
  }

  const o = res.data.order;
  if (res.data.isTest !== undefined && o.isTest === undefined) o.isTest = !!res.data.isTest;
  if (res.data.schemaField && !o.schemaField) o.schemaField = res.data.schemaField;
  enterPortal(o, false);
  if (pushUrl) {
    const testQuery = o.isTest ? '?test=1' : '';
    router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(o.id))}${testQuery}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  return true;
}

async function retryPortalOrderLoad() {
  const targetId = currentUrlOrderId || normOrderIdClean($('loginInput')?.value || '');
  if (!targetId) {
    router.navigate('/');
    return;
  }
  await openPortalByOrderId(targetId, false);
}

async function login(auto = false) {
  if (auto && auto.type) auto = false;
  const input = ($('loginInput')?.value || '').trim();
  if (!input) return;
  const clean = normOrderIdClean(input);
  if (input.includes('@') || !/^DH[A-Z0-9]{6,20}$/i.test(clean)) {
    showToast(t('order_id_only', lang), 'error');
    return;
  }
  if (isSwitchingPortalOrder && clean === currentUrlOrderId) {
    return;
  }
  const ok = await openPortalByOrderId(input, true);
  if (ok && !auto) {
    showToast(t('login_success', lang), 'info');
  }
}

function openPortalAuthModal() {
  $('guideAuthArtTitle').innerText = t('guide_auth_subtitle', lang);
  $('guideAuthModal').classList.remove('hidden');
  lockBodyScroll();
  pushOverlayState('auth');
  setTimeout(() => $('guideAuthInput')?.focus(), 80);
}

function closeGuideAuthModal(fromPop) {
  const m = $('guideAuthModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  unlockBodyScroll();
  if (!oCache) router.navigate('/');
}

// Bật giao diện Portal thật sự (với 3 tab ở Header trên cả Desktop & Mobile)
function enablePortalFrame() {
  $('view-store')?.classList.remove('active');
  $('view-policy')?.classList.remove('active');
  $('view-notfound')?.classList.remove('active');
  $('view-portal')?.classList.add('active');
  $('desktopPortalNav')?.classList.remove('hidden');
  $('mobileNavWrapper')?.classList.remove('hidden');
  updatePwaVisibility();
}

// Bật giao diện Trang chủ gốc ngoài (Landing page với Hero Chặn thì vượt, Dock icon...)
function showLandingPage() {
  if (typeof document !== 'undefined') document.documentElement.classList.remove('portal-boot-route');
  setPortalLoadingVisible(false);
  updatePwaManifest('');
  $('view-portal')?.classList.remove('active');
  $('view-policy')?.classList.remove('active');
  $('view-notfound')?.classList.remove('active');
  $('view-store')?.classList.add('active');
  $('desktopPortalNav')?.classList.add('hidden');
  $('mobileNavWrapper')?.classList.add('hidden');
  syncActivePageH1('storeHeroTitle');
  updatePageSeoMeta({
    title: t('seo_default_title', lang),
    description: t('seo_default_desc', lang),
    canonicalPath: '/',
    robots: 'index, follow'
  });
  renderPackages(currentPackageFilter || 'all', { skipPersist: true });
  updateFloatingSupportVisibility();
  applyFooterSlugVisibility();
  updatePwaVisibility();
}

function scrollToPolicySection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showPolicyPage(targetSection, skipPush = false) {
  const sec = ['terms', 'disclaimer', 'refund'].includes(targetSection) ? targetSection : 'terms';
  curActivePolicySection = sec;
  const sub = targetSection ? `/${sec}` : '';
  if (!skipPush && typeof router !== 'undefined') {
    router.navigate(`${appRoutes.policy}${sub}`);
  }
  $('view-store')?.classList.remove('active');
  $('view-portal')?.classList.remove('active');
  $('view-notfound')?.classList.remove('active');
  $('view-policy')?.classList.add('active');
  $('desktopPortalNav')?.classList.add('hidden');
  $('mobileNavWrapper')?.classList.add('hidden');
  applyFooterSlugVisibility();
  updatePwaVisibility();
  syncActivePageH1('policyPageTitle');
  const policyTitleKeys = {
    terms: 'seo_policy_terms_title',
    disclaimer: 'seo_policy_disclaimer_title',
    refund: 'seo_policy_refund_title'
  };
  updatePageSeoMeta({
    title: t(policyTitleKeys[sec] || 'seo_policy_default_title', lang),
    description: t('seo_policy_desc', lang),
    canonicalPath: `${appRoutes.policy}/${sec}`,
    robots: 'index, follow'
  });

  const ft = cfgCache.footer || {};
  const termsText = ft.terms ? trCms(ft.terms, lang) : '';
  const discText = ft.disclaimer ? trCms(ft.disclaimer, lang) : '';
  const refundText = ft.refund ? trCms(ft.refund, lang) : '';
  if ($('policyBodyTerms')) $('policyBodyTerms').innerHTML = termsText ? `<p class="whitespace-pre-line leading-relaxed">${esc(termsText)}</p>` : `<p>${esc(t('policy_terms_default', lang))}</p>`;
  if ($('policyBodyDisclaimer')) $('policyBodyDisclaimer').innerHTML = discText ? `<p class="whitespace-pre-line leading-relaxed">${esc(discText)}</p>` : `<p>${esc(t('policy_disclaimer_default', lang))}</p>`;
  if ($('policyBodyRefund')) $('policyBodyRefund').innerHTML = refundText ? `<p class="whitespace-pre-line leading-relaxed">${esc(refundText)}</p>` : `<p>${esc(t('policy_refund_default', lang))}</p>`;
  if (!skipPush) {
    applyRouteScroll(`${appRoutes.policy}${sub || '/terms'}`, false);
  }
}

// ==================== TAB THÔNG BÁO (RIÊNG ĐƠN HÀNG + HỆ THỐNG) ====================
let noticesCache = [];
let curNoticeSubTab = getIndexSubState('noticeSubTab', 'order');
let curNoticeSlug = '';

function getNoticeReadSet(storageKey) {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (e) {
    return new Set();
  }
}

function saveNoticeReadSet(storageKey, set) {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...set].slice(-200)));
  } catch (e) {}
}

function getOrderNoticeStorageKey() {
  const oid = normOrderIdClean((oCache && oCache.id) || currentUrlOrderId || '');
  return oid ? `vpn_notice_read_ord_${oid}` : '';
}

function getUnreadNoticeCounts() {
  const ordList = Array.isArray(oCache?.orderNotices) ? oCache.orderNotices : [];
  const ordKey = getOrderNoticeStorageKey();
  const ordRead = ordKey ? getNoticeReadSet(ordKey) : new Set();
  const ordUnread = ordList.filter(n => n && n.id && !ordRead.has(String(n.id))).length;

  const sysList = Array.isArray(noticesCache) ? noticesCache.filter(n => n && n.hidden !== true) : [];
  const sysRead = getNoticeReadSet('vpn_notice_read_sys');
  const sysUnread = sysList.filter(n => n && (n.id || n.slug) && !sysRead.has(String(n.id || n.slug))).length;

  return { ordUnread, sysUnread, total: ordUnread + sysUnread };
}

function updateNoticeBadges() {
  const { ordUnread, sysUnread, total } = getUnreadNoticeCounts();
  ['desktopNoticeTotalBadge', 'mobileNoticeTotalBadge'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.textContent = total > 99 ? '99+' : String(total);
    el.classList.toggle('hidden', total <= 0);
  });
  const ob = $('noticeSubOrderBadge');
  if (ob) {
    ob.textContent = ordUnread > 99 ? '99+' : String(ordUnread);
    ob.classList.toggle('hidden', ordUnread <= 0);
  }
  const sb = $('noticeSubSystemBadge');
  if (sb) {
    sb.textContent = sysUnread > 99 ? '99+' : String(sysUnread);
    sb.classList.toggle('hidden', sysUnread <= 0);
  }
}

function fmtNoticeTime(ts) {
  const n = Number(ts) || 0;
  if (!n) return '';
  try {
    return new Date(n).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (e) {
    return '';
  }
}

function switchNoticeSubTab(sub, opts = {}) {
  curNoticeSubTab = sub === 'system' ? 'system' : 'order';
  if (opts.persist !== false) saveIndexSubState('noticeSubTab', curNoticeSubTab);
  const bOrd = $('btnNoticeSubOrder');
  const bSys = $('btnNoticeSubSystem');
  if (bOrd) {
    bOrd.classList.toggle('bg-white', curNoticeSubTab === 'order');
    bOrd.classList.toggle('dark:bg-[#171923]', curNoticeSubTab === 'order');
    bOrd.classList.toggle('text-indigo-600', curNoticeSubTab === 'order');
    bOrd.classList.toggle('dark:text-indigo-300', curNoticeSubTab === 'order');
    bOrd.classList.toggle('shadow-xs', curNoticeSubTab === 'order');
    bOrd.classList.toggle('text-slate-600', curNoticeSubTab !== 'order');
  }
  if (bSys) {
    bSys.classList.toggle('bg-white', curNoticeSubTab === 'system');
    bSys.classList.toggle('dark:bg-[#171923]', curNoticeSubTab === 'system');
    bSys.classList.toggle('text-indigo-600', curNoticeSubTab === 'system');
    bSys.classList.toggle('dark:text-indigo-300', curNoticeSubTab === 'system');
    bSys.classList.toggle('shadow-xs', curNoticeSubTab === 'system');
    bSys.classList.toggle('text-slate-600', curNoticeSubTab !== 'system');
  }
  if (!opts.skipClose) closeNoticeArticle(true, !!opts.skipPush);
  renderNoticesTab();
}

function markOrderNoticeRead(id) {
  const key = getOrderNoticeStorageKey();
  if (!key || !id) return;
  const set = getNoticeReadSet(key);
  set.add(String(id));
  saveNoticeReadSet(key, set);
  updateNoticeBadges();
  renderNoticesTab();
}

function getNoticeExcerpt(item) {
  const sum = String(item?.summary || '').trim();
  if (sum) return sum;
  const html = String(item?.html || '').trim();
  if (!html) return '';
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
}

function openNoticeArticle(slugOrId, skipPush = false) {
  const sysList = Array.isArray(noticesCache) ? noticesCache.filter(n => n && n.hidden !== true) : [];
  const item = sysList.find(n => String(n.slug || '') === String(slugOrId) || String(n.id || '') === String(slugOrId));
  if (!item) return;
  curNoticeSubTab = 'system';
  saveIndexSubState('noticeSubTab', 'system');
  const artSlug = String(item.slug || item.id || '');
  curNoticeSlug = artSlug;
  if (!skipPush && typeof router !== 'undefined' && artSlug) {
    const targetOid = (oCache && oCache.id) || currentUrlOrderId || (location.pathname.match(/\/(DH[A-Za-z0-9_-]+)/) || [])[1] || '';
    if (targetOid) {
      router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/notices/${encodeURIComponent(artSlug)}`);
    } else {
      router.navigate(`/portal/notices/${encodeURIComponent(artSlug)}`);
    }
  }
  const sysRead = getNoticeReadSet('vpn_notice_read_sys');
  sysRead.add(String(item.id || item.slug));
  saveNoticeReadSet('vpn_notice_read_sys', sysRead);
  updateNoticeBadges();
  $('noticeListPane')?.classList.add('hidden');
  $('noticeDetailView')?.classList.remove('hidden');
  applyFooterSlugVisibility('p-notice');
  if ($('noticeDetailTitle')) $('noticeDetailTitle').textContent = item.title || '';
  if ($('noticeDetailMeta')) {
    $('noticeDetailMeta').innerHTML = `
      <span class="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] whitespace-nowrap">${esc(item.tag || 'Thông báo')}</span>
      ${item.pinned ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"><i class="fas fa-thumbtack text-[10px] text-indigo-500" aria-hidden="true"></i>Ghim</span>' : ''}
      <span class="text-slate-400 dark:text-slate-500 font-medium tabular-nums">${esc(fmtNoticeTime(item.updatedTs || item.ts))}</span>
    `;
  }
  if ($('noticeDetailBody')) {
    const safeHtml = typeof DOMPurify !== 'undefined' && DOMPurify.sanitize
      ? DOMPurify.sanitize(item.html || `<p>${esc(item.summary || '')}</p>`)
      : `<p>${esc(item.summary || '')}</p>`;
    $('noticeDetailBody').innerHTML = safeHtml;
  }
}

function closeNoticeArticle(silent = false, skipPush = false) {
  const wasOpen = Boolean(curNoticeSlug) || !($('noticeDetailView')?.classList.contains('hidden'));
  curNoticeSlug = '';
  $('noticeDetailView')?.classList.add('hidden');
  $('noticeListPane')?.classList.remove('hidden');
  if (!silent && !skipPush && wasOpen && typeof router !== 'undefined') {
    const targetOid = (oCache && oCache.id) || currentUrlOrderId || (location.pathname.match(/\/(DH[A-Za-z0-9_-]+)/) || [])[1] || '';
    const baseNoticeUrl = targetOid ? `/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/notices` : '/portal/notices';
    if (location.pathname !== baseNoticeUrl && location.pathname.includes('/notices/')) {
      router.navigate(baseNoticeUrl);
    }
  }
  if (!silent) {
    applyFooterSlugVisibility('p-notice');
    renderNoticesTab();
  }
}

function markAllPortalNoticesRead() {
  const ordKey = getOrderNoticeStorageKey();
  if (ordKey && Array.isArray(oCache?.orderNotices)) {
    const s = getNoticeReadSet(ordKey);
    oCache.orderNotices.forEach(n => { if (n && n.id) s.add(String(n.id)); });
    saveNoticeReadSet(ordKey, s);
  }
  if (Array.isArray(noticesCache)) {
    const s = getNoticeReadSet('vpn_notice_read_sys');
    noticesCache.forEach(n => { if (n && (n.id || n.slug)) s.add(String(n.id || n.slug)); });
    saveNoticeReadSet('vpn_notice_read_sys', s);
  }
  updateNoticeBadges();
  renderNoticesTab();
}

function renderNoticesTab() {
  updateNoticeBadges();
  const wrap = $('noticeItemsWrap');
  if (!wrap) return;
  if (curNoticeSubTab === 'order') {
    const list = Array.isArray(oCache?.orderNotices) ? oCache.orderNotices : [];
    const ordKey = getOrderNoticeStorageKey();
    const readSet = ordKey ? getNoticeReadSet(ordKey) : new Set();
    if (!list.length) {
      wrap.innerHTML = `<div class="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#11131a] py-10 px-5 text-center space-y-2"><i class="far fa-bell-slash text-xl text-slate-300 dark:text-slate-600" aria-hidden="true"></i><div class="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 font-medium">${esc(t('notice_empty_order', lang))}</div></div>`;
      return;
    }
    wrap.innerHTML = `<div class="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#11131a] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden shadow-xs">${list.map(n => {
      const unread = n.id && !readSet.has(String(n.id));
      return `
        <div onclick="markOrderNoticeRead('${esc(n.id || '')}')" class="group cursor-pointer px-4 py-3.5 sm:px-5 sm:py-4 transition-colors ${unread ? 'bg-indigo-50/40 dark:bg-indigo-500/[0.07] hover:bg-indigo-50/70 dark:hover:bg-indigo-500/[0.11]' : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.03]'}">
          <div class="flex items-start gap-3">
            <span class="mt-1.5 w-2 h-2 rounded-full shrink-0 ${unread ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-slate-200 dark:bg-white/15'}" aria-hidden="true"></span>
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-baseline justify-between gap-2">
                <div class="font-bold text-[13.5px] sm:text-[14.5px] text-slate-900 dark:text-slate-100 leading-snug flex items-center gap-2 flex-wrap">
                  <span>${esc(n.title || 'Thông báo đơn hàng')}</span>
                  ${n.gb ? `<span class="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 whitespace-nowrap">${esc(n.gb)} GB</span>` : ''}
                </div>
                <span class="text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0 tabular-nums">${esc(fmtNoticeTime(n.ts))}</span>
              </div>
              ${n.body ? `<p class="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">${esc(n.body)}</p>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('')}</div>`;
    return;
  }

  const sysList = (Array.isArray(noticesCache) ? noticesCache.filter(n => n && n.hidden !== true) : [])
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (Number(b.ts) || 0) - (Number(a.ts) || 0));
  const sysRead = getNoticeReadSet('vpn_notice_read_sys');
  if (!sysList.length) {
    wrap.innerHTML = `<div class="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#11131a] py-10 px-5 text-center space-y-2"><i class="far fa-newspaper text-xl text-slate-300 dark:text-slate-600" aria-hidden="true"></i><div class="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 font-medium">${esc(t('notice_empty_system', lang))}</div></div>`;
    return;
  }
  const tagCls = {
    'Bảo trì': 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
    'Cập nhật': 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    'Khuyến mãi': 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    'Thông báo': 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300'
  };
  const viewDetailTxt = esc(t('notice_view_detail', lang) || 'Xem chi tiết');
  const targetOid = (oCache && oCache.id) || currentUrlOrderId || '';
  wrap.innerHTML = `<div class="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#11131a] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden shadow-xs">${sysList.map(n => {
    const key = String(n.id || n.slug || '');
    const slug = String(n.slug || n.id || '');
    const unread = key && !sysRead.has(key);
    const tc = tagCls[n.tag] || 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300';
    const excerpt = getNoticeExcerpt(n);
    const href = targetOid
      ? `/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/notices/${encodeURIComponent(slug)}`
      : `/portal/notices/${encodeURIComponent(slug)}`;
    return `
      <a href="${esc(href)}" onclick="event.preventDefault();openNoticeArticle('${esc(slug)}')" class="group block px-4 py-3.5 sm:px-5 sm:py-4 transition-colors ${unread ? 'bg-indigo-50/35 dark:bg-indigo-500/[0.06] hover:bg-indigo-50/65 dark:hover:bg-indigo-500/[0.11]' : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.03]'}">
        <div class="flex items-start gap-3">
          <span class="mt-1.5 w-2 h-2 rounded-full shrink-0 ${unread ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-slate-200 dark:bg-white/15'}" aria-hidden="true"></span>
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2 py-0.5 rounded-md font-bold text-[11px] leading-tight whitespace-nowrap ${tc}">${esc(n.tag || 'Thông báo')}</span>
                ${n.pinned ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"><i class="fas fa-thumbtack text-[10px] text-indigo-500" aria-hidden="true"></i>Ghim</span>' : ''}
              </div>
              <span class="text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0 tabular-nums">${esc(fmtNoticeTime(n.updatedTs || n.ts))}</span>
            </div>
            <h3 class="font-bold text-[14px] sm:text-[15.5px] text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-snug">${esc(n.title || '')}</h3>
            ${excerpt ? `<p class="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">${esc(excerpt)}</p>` : ''}
            <div class="pt-0.5 flex items-center justify-end">
              <span class="inline-flex items-center gap-1 text-[11.5px] font-semibold text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                <span>${viewDetailTxt}</span>
                <i class="fas fa-chevron-right text-[9px]" aria-hidden="true"></i>
              </span>
            </div>
          </div>
        </div>
      </a>
    `;
  }).join('')}</div>`;
}

function switchPortalTab(tabId, fromUpgrade = false, skipPush = false) {
  if (!fromUpgrade) {
    disableUpgradeMode();
    $('checkoutSection')?.classList.add('hidden');
    document.body.classList.remove('checkout-active');
  }

  saveAndSwitchTabScroll(tabId);
  enablePortalFrame();
  updateFloatingSupportVisibility();

  const targetOid = (oCache && oCache.id) || currentUrlOrderId || (location.pathname.match(/\/(DH[A-Za-z0-9_-]+)/) || [])[1] || '';

  // 1. Tab Quản lý Đơn hàng (Auth Guard)
  if (tabId === 'p-home') {
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-home')?.classList.add('active');
    highlightNavBtns('p-home');
    applyFooterSlugVisibility('p-home');
    if (!skipPush) {
      if (targetOid) {
        router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}`);
      } else {
        router.navigate('/');
      }
    }
    if (!oCache) {
      if (targetOid) {
        openPortalByOrderId(targetOid, false);
      } else {
        openPortalAuthModal();
      }
    }
    return;
  }

  // 1B. Tab Thông báo (Riêng đơn hàng + Hệ thống)
  if (tabId === 'p-notice') {
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-notice')?.classList.add('active');
    highlightNavBtns('p-notice');
    applyFooterSlugVisibility('p-notice');
    if (!skipPush) {
      if (targetOid) {
        router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/notices`);
      } else {
        router.navigate('/portal/notices');
      }
    }
    if (!oCache && !targetOid) curNoticeSubTab = 'system';
    switchNoticeSubTab(curNoticeSubTab, { persist: false, skipPush: true });
    loadConfig().then(() => renderNoticesTab());
    return;
  }

  // 2. Tab Cửa hàng Portal: Giữ tiền tố mã đơn DH trên URL
  if (tabId === 'p-store') {
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-store')?.classList.add('active');
    highlightNavBtns('p-store');
    applyFooterSlugVisibility('p-store');
    if (!skipPush) {
      preserveStoreModeOnRoute = !!(fromUpgrade && (isUpgradeMode || isRenewMode));
      try {
        if (targetOid) {
          router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/packages`);
        } else {
          router.navigate(appRoutes.packages);
        }
      } finally {
        preserveStoreModeOnRoute = false;
      }
    }
    renderPackages(fromUpgrade ? 'all' : (currentPackageFilter || 'all'), { skipPersist: true });
    return;
  }

  // 3. Tab Hướng dẫn Portal: Giữ tiền tố mã đơn DH trên URL
  if (tabId === 'p-guide') {
    curGuideSlug = '';
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-guide')?.classList.add('active');
    highlightNavBtns('p-guide');
    applyFooterSlugVisibility('p-guide');
    const targetCat = curGuide || (guideTabList()[0] || {}).id || 'android';
    if (!skipPush) {
      if (targetOid) {
        router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}/guide`);
      } else {
        router.navigate(appRoutes.guide);
      }
    }
    loadConfig().then(() => {
      showGuide(targetCat);
    });
    showGuide(targetCat);
    return;
  }
}

function logout() {
  ++portalLookupSeq;
  isSwitchingPortalOrder = false;
  if (portalLookupAbort) {
    try { portalLookupAbort.abort(); } catch (e) {}
    portalLookupAbort = null;
  }
  setSearchBtnLoading(false);
  setPortalLoadingVisible(false);
  if (typeof document !== 'undefined') document.documentElement.classList.remove('portal-boot-route');
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(CACHE_KEY);
  } catch (e) {}
  oCache = null;
  lastSig = '';
  pendingChildOrder = null;
  currentUrlOrderId = '';
  setServerTestMode(null);
  clearTimeout(pollT);
  clearTimeout(childPollT);
  stopTick();
  closeQrModal(true);
  closeEmailVerifyModal(true);
  closeAppImportModal(true);
  pendingEmailVerifyAction = null;
  portalExtraSlotsExpanded = false;
  portalExtraSlotsOrderId = '';
  disableUpgradeMode();
  $('userMenu')?.classList.add('hidden');
  $('userMenuMobile')?.classList.add('hidden');
  if ($('loginInput')) $('loginInput').value = '';
  document.documentElement.classList.remove('has-user-session');
  document.documentElement.removeAttribute('data-tab');
  document.body.classList.remove('checkout-active');
  updateFloatingSupportVisibility();
  if (!$('view-store')) {
    if (typeof location !== 'undefined') location.assign('/');
    return;
  }
  if (typeof router !== 'undefined') router.navigate('/');
  showLandingPage();
  window.scrollTo(0, 0);
}

function handleBrandLogoClick() {
  ['guideAuthModal', 'policyModal', 'emailVerifyModal', 'appImportModal', 'pwaInstallGuideModal', 'wechatModal', 'qrSubModal'].forEach(id => {
    const m = $(id);
    if (m && !m.classList.contains('hidden')) m.classList.add('hidden');
  });
  unlockBodyScroll();
  const curPath = typeof location !== 'undefined' ? (location.pathname || '/') : '/';
  const inPortal = !!(oCache || document.documentElement.classList.contains('has-user-session') || $('view-portal')?.classList.contains('active') || curPath.startsWith('/portal/') || /^\/DH[A-Za-z0-9_-]+/i.test(curPath));
  if (inPortal) {
    logout();
    return;
  }
  $('checkoutSection')?.classList.add('hidden');
  document.body.classList.remove('checkout-active');
  updateFloatingSupportVisibility();
  if (!$('view-store')) {
    if (typeof location !== 'undefined') location.assign('/');
    return;
  }
  if (typeof router !== 'undefined' && curPath !== '/') {
    router.navigate('/');
  }
  showLandingPage();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function submitGuideAuth(e) {
  e.preventDefault();
  const qVal = ($('guideAuthInput').value || '').trim();
  if (!qVal) return;
  if (qVal.includes('@') || !/^DH[A-Z0-9]{6,20}$/i.test(normOrderIdClean(qVal))) {
    showToast(t('order_id_only', lang), 'error');
    return;
  }
  const btn = $('btnGuideAuthSubmit'), orig = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1.5" aria-hidden="true"></i>${esc(t('checking_btn', lang))}`;
  try {
    const ok = await openPortalByOrderId(qVal, true);
    if (ok) {
      closeGuideAuthModal(true);
      showToast(t('login_success', lang), 'info');
    }
  } catch (err) {
    showToast(t('req_err', lang), 'error');
  }
  btn.disabled = false;
  btn.innerHTML = orig;
}

function closePolicyModal(fromPop) {
  const m = $('policyModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'policy') history.back();
}

// Lắng nghe nút Back chuột / Cử chỉ vuốt quay lại trên điện thoại
window.addEventListener('popstate', () => {
  const lb = document.querySelector('.lb-overlay-active');
  if (lb && lb.__closeLb) {
    isPopstateNav = false;
    lb.__closeLb();
    return;
  }
  if ($('appImportModal') && !$('appImportModal').classList.contains('hidden')) {
    isPopstateNav = false;
    closeAppImportModal(true);
    return;
  }
  if ($('emailVerifyModal') && !$('emailVerifyModal').classList.contains('hidden')) {
    isPopstateNav = false;
    closeEmailVerifyModal(true);
    return;
  }
  if ($('pwaInstallGuideModal') && !$('pwaInstallGuideModal').classList.contains('hidden')) {
    isPopstateNav = false;
    closePwaInstallGuideModal(true);
    return;
  }
  if (!$('qrSubModal').classList.contains('hidden')) {
    isPopstateNav = false;
    closeQrModal(true);
    return;
  }
  if (!$('wechatModal').classList.contains('hidden')) {
    isPopstateNav = false;
    closeWechatModal(true);
    return;
  }
  if (!$('guideAuthModal').classList.contains('hidden')) {
    isPopstateNav = false;
    closeGuideAuthModal(true);
    return;
  }
});

// KHAI BÁO CÁC ROUTE ĐỘNG TRÊN NAVIGO (ĐỊNH DANH ĐƠN BẰNG /portal/order/:orderId, BỎ SESSION 24H)
let appRoutesBound = false;
const boundCustomRouteKeys = new Set();
function setupAppRoutes(onlyCustom = false) {
  const bindPackagesRoute = (path) => {
    if (!path || boundCustomRouteKeys.has('pkg:' + path)) return;
    boundCustomRouteKeys.add('pkg:' + path);
    router.on(path, () => {
      const isPop = consumePopstateNav();
      switchPortalTab('p-store', false, true);
      applyRouteScroll(path, isPop);
    });
  };
  const bindGuideRoutes = (basePath) => {
    if (!basePath || boundCustomRouteKeys.has('guide:' + basePath)) return;
    boundCustomRouteKeys.add('guide:' + basePath);
    router.on(basePath, () => {
      const isPop = consumePopstateNav();
      curGuideSlug = '';
      switchPortalTab('p-guide', false, true);
      applyRouteScroll(basePath, isPop);
    });

    router.on(`${basePath}/:category`, (match) => {
      const isPop = consumePopstateNav();
      const cat = match && match.data && match.data.category;
      curGuide = cat || 'android';
      curGuideSlug = '';
      enablePortalFrame();
      document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
      $('p-guide')?.classList.add('active');
      highlightNavBtns('p-guide');
      showGuide(curGuide);
      loadConfig().then(() => {
        if (!curGuideSlug && $('p-guide')?.classList.contains('active')) showGuide(curGuide);
      });
      applyRouteScroll(`${basePath}/${curGuide}`, isPop);
    });

    router.on(`${basePath}/:category/:slug`, async (match) => {
      const isPop = consumePopstateNav();
      const cat = match && match.data && match.data.category;
      const sl = match && match.data && match.data.slug;
      enablePortalFrame();
      document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
      $('p-guide').classList.add('active');
      highlightNavBtns('p-guide');
      await openGuideArticle(cat, decodeURIComponent(sl), true);
      applyRouteScroll(`${basePath}/${cat}/${sl}`, isPop);
    });
  };
  const bindPolicyRoutes = (basePath) => {
    if (!basePath || boundCustomRouteKeys.has('policy:' + basePath)) return;
    boundCustomRouteKeys.add('policy:' + basePath);
    router.on(basePath, () => {
      const isPop = consumePopstateNav();
      showPolicyPage('terms', true);
      applyRouteScroll(basePath, isPop);
    });
    router.on(`${basePath}/:type`, (match) => {
      const isPop = consumePopstateNav();
      const tp = match && match.data && match.data.type;
      showPolicyPage(tp || 'terms', true);
      applyRouteScroll(`${basePath}/${tp || 'terms'}`, isPop);
    });
  };
  const bindOrderBaseRoute = (basePath) => {
    if (!basePath || boundCustomRouteKeys.has('order:' + basePath)) return;
    boundCustomRouteKeys.add('order:' + basePath);
    router.on(basePath, () => {
      const isPop = consumePopstateNav();
      const targetOid = (oCache && oCache.id) || currentUrlOrderId || '';
      if (targetOid) {
        router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(targetOid))}`);
        return;
      }
      showLandingPage();
      openPortalAuthModal();
      applyRouteScroll(basePath, isPop);
    });
  };

  if (onlyCustom) {
    bindPackagesRoute(appRoutes.packages);
    bindGuideRoutes(appRoutes.guide);
    bindPolicyRoutes(appRoutes.policy);
    bindOrderBaseRoute(appRoutes.order);
    return;
  }
  if (appRoutesBound) return;
  appRoutesBound = true;
  router.on('/', () => {
    const isPop = consumePopstateNav();
    showLandingPage();
    applyFooterSlugVisibility();
    applyRouteScroll('/', isPop);
  });

  router.on('/portal/notices', () => {
    const isPop = consumePopstateNav();
    switchPortalTab('p-notice', false, true);
    applyRouteScroll('/portal/notices', isPop);
  });
  router.on('/portal/notices/:slug', async (match) => {
    const isPop = consumePopstateNav();
    const slug = match && match.data && match.data.slug ? decodeURIComponent(match.data.slug) : '';
    switchPortalTab('p-notice', false, true);
    switchNoticeSubTab('system', { skipClose: true, skipPush: true });
    await loadConfig();
    if (slug) openNoticeArticle(slug, true);
    applyRouteScroll(`/portal/notices/${slug}`, isPop);
  });
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/notices\/([^/?#]+)\/?$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const slug = match && match.data && match.data[1] ? decodeURIComponent(match.data[1]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    const routeKey = `/portal/order/${cleanId}/notices/${slug}`;
    const openDetail = async () => {
      switchPortalTab('p-notice', false, true);
      switchNoticeSubTab('system', { skipClose: true, skipPush: true });
      await loadConfig();
      if (slug) openNoticeArticle(slug, true);
      applyRouteScroll(routeKey, isPop);
    };
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      enterPortal(oCache, true);
      await openDetail();
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) await openDetail();
  });
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/notices\/?$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    const routeKey = `/portal/order/${cleanId}/notices`;
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      enterPortal(oCache, true);
      switchPortalTab('p-notice', false, true);
      applyRouteScroll(routeKey, isPop);
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) {
      switchPortalTab('p-notice', false, true);
      applyRouteScroll(routeKey, isPop);
    }
  });

  // Tuyệt đối không dùng /packages lẻ bên ngoài -> Tự động chuyển về trang chủ /
  router.on('/packages', () => {
    router.navigate('/');
  });
  router.on('/portal/packages', () => {
    const isPop = consumePopstateNav();
    switchPortalTab('p-store', false, true);
    applyRouteScroll('/portal/packages', isPop);
  });

  // 1. Tuyến đường chuẩn: Cửa hàng /portal/order/DHXXXXXXXXXX/packages
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/packages\/?$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    const routeKey = `/portal/order/${cleanId}/packages`;
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      const keepMode = preserveStoreModeOnRoute;
      preserveStoreModeOnRoute = false;
      enterPortal(oCache, true);
      switchPortalTab('p-store', keepMode, true);
      applyRouteScroll(routeKey, isPop);
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) {
      switchPortalTab('p-store', false, true);
      applyRouteScroll(routeKey, isPop);
    }
  });

  // 2. Tuyến đường chuẩn: Bài viết hướng dẫn /portal/order/DHXXXXXXXXXX/guide/:category/:slug
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/guide\/([A-Za-z0-9_-]+)\/(.+)$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const cat = match && match.data && match.data[1] ? decodeURIComponent(match.data[1]) : '';
    const slug = match && match.data && match.data[2] ? decodeURIComponent(match.data[2]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    const routeKey = `/portal/order/${cleanId}/guide/${cat}/${slug}`;
    const setupArticleView = async () => {
      enablePortalFrame();
      document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
      $('p-guide').classList.add('active');
      highlightNavBtns('p-guide');
      await openGuideArticle(cat, slug, true);
      applyRouteScroll(routeKey, isPop);
    };
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      enterPortal(oCache, true);
      await setupArticleView();
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) await setupArticleView();
  });

  // 3. Tuyến đường chuẩn: Danh mục hướng dẫn /portal/order/DHXXXXXXXXXX/guide/:category
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/guide\/([A-Za-z0-9_-]+)$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const cat = match && match.data && match.data[1] ? decodeURIComponent(match.data[1]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    curGuide = cat || 'android';
    curGuideSlug = '';
    const routeKey = `/portal/order/${cleanId}/guide/${curGuide}`;
    const setupGuideView = () => {
      enablePortalFrame();
      document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
      $('p-guide').classList.add('active');
      highlightNavBtns('p-guide');
      showGuide(curGuide);
      applyRouteScroll(routeKey, isPop);
    };
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      enterPortal(oCache, true);
      setupGuideView();
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) setupGuideView();
  });

  // 4. Tuyến đường chuẩn: Hướng dẫn tổng quan /portal/order/DHXXXXXXXXXX/guide
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/guide\/?$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    const routeKey = `/portal/order/${cleanId}/guide`;
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      enterPortal(oCache, true);
      switchPortalTab('p-guide', false, true);
      applyRouteScroll(routeKey, isPop);
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) {
      switchPortalTab('p-guide', false, true);
      applyRouteScroll(routeKey, isPop);
    }
  });

  // 5. Tuyến đường chuẩn: Dashboard /portal/order/DHXXXXXXXXXX
  router.on(/^\/?portal\/order\/(DH[A-Za-z0-9_-]{6,25})\/?$/, async (match) => {
    const isPop = consumePopstateNav();
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const cleanId = normOrderIdClean(rawOid);
    if (!cleanId) return router.navigate('/');
    const routeKey = `/portal/order/${cleanId}`;
    if (oCache && normOrderIdClean(oCache.id) === cleanId) {
      enterPortal(oCache, true);
      switchPortalTab('p-home', false, true);
      applyRouteScroll(routeKey, isPop);
      return;
    }
    const ok = await openPortalByOrderId(cleanId, false);
    if (ok) {
      switchPortalTab('p-home', false, true);
      applyRouteScroll(routeKey, isPop);
    }
  });

  // Tuyến đường trung gian /DH...: Điều hướng nội bộ sang route Portal chuẩn /portal/order/DH...
  router.on(/^\/?(DH[A-Za-z0-9_-]{6,25})(.*)$/, (match) => {
    const rawOid = match && match.data && match.data[0] ? decodeURIComponent(match.data[0]) : '';
    const rest = match && match.data && match.data[1] ? match.data[1] : '';
    const cleanId = normOrderIdClean(rawOid);
    if (cleanId) router.navigate(`/portal/order/${encodeURIComponent(cleanId)}${rest}`);
    else router.navigate('/');
  });

  bindPackagesRoute(appRoutes.packages);
  if (appRoutes.packages !== DEFAULT_ROUTES.packages) bindPackagesRoute(DEFAULT_ROUTES.packages);
  bindGuideRoutes(appRoutes.guide);
  if (appRoutes.guide !== DEFAULT_ROUTES.guide) bindGuideRoutes(DEFAULT_ROUTES.guide);
  if (!appRoutes.guide.startsWith('/guide')) bindGuideRoutes('/guide');
  bindPolicyRoutes(appRoutes.policy);
  if (appRoutes.policy !== DEFAULT_ROUTES.policy) bindPolicyRoutes(DEFAULT_ROUTES.policy);
  if (!appRoutes.policy.startsWith('/policy')) bindPolicyRoutes('/policy');
  bindOrderBaseRoute('/portal');
  bindOrderBaseRoute(appRoutes.order);
  if (appRoutes.order !== DEFAULT_ROUTES.order) bindOrderBaseRoute(DEFAULT_ROUTES.order);

  router.notFound(() => {
    document.documentElement.classList.remove('portal-boot-route');
    setPortalLoadingVisible(false);
    const nf = ensureNotFoundView();
    $('view-store')?.classList.remove('active');
    $('view-portal')?.classList.remove('active');
    $('view-policy')?.classList.remove('active');
    nf?.classList.add('active');
    $('desktopPortalNav')?.classList.add('hidden');
    $('mobileNavWrapper')?.classList.add('hidden');
    syncActivePageH1('notFoundHeading');
    updatePageSeoMeta({
      title: t('seo_404_title', lang),
      description: t('seo_404_desc', lang),
      canonicalPath: typeof location !== 'undefined' ? location.pathname : '/404',
      robots: 'noindex, nofollow'
    });
  });
}

function bindCusEmailInputListener() {
  const emInput = $('cusEmail');
  if (!emInput || emInput.dataset.emailBound === '1') return;
  emInput.dataset.emailBound = '1';
  let emailDebounce = null;
  emInput.addEventListener('input', () => {
    const email = emInput.value.trim();
    if (email && email.toLowerCase() === lastCheckedEmail.toLowerCase() && emailLookupState !== 'error' && emailLookupState !== 'idle') {
      return;
    }
    currentSubDecision = '';
    detectedRenewOf = '';
    existingCustomerLinks = [];
    $('subLinkLifecycleWrap')?.classList.remove('hidden');
    $('multiLinkSelectorWrap')?.classList.add('hidden');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      lastCheckedEmail = '';
      emailLookupState = 'idle';
      lockSubDecisionUI('CREATE_NEW', 'sub_lock_enter_email', 'all');
      clearTimeout(emailDebounce);
      renderPaymentBox();
      return;
    }
    lockSubDecisionUI('CREATE_NEW', 'sub_lock_checking', 'all');
    emailLookupState = 'checking';
    renderPaymentBox();
    clearTimeout(emailDebounce);
    emailDebounce = setTimeout(() => {
      checkEmailExistingLinks(email);
    }, 450);
  });
  emInput.addEventListener('blur', () => {
    clearTimeout(emailDebounce);
    const email = emInput.value.trim();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (email.toLowerCase() !== lastCheckedEmail.toLowerCase() || emailLookupState === 'error') {
        checkEmailExistingLinks(email);
      }
    }
  });
}

let customerBootStarted = false;
async function bootCustomerApp() {
  if (customerBootStarted) return;
  customerBootStarted = true;
  ensurePortalStatusDom();
  bindCusEmailInputListener();
  let savedLang = 'vi';
  try {
    const storedLang = localStorage.getItem('vpn_lang');
    if (['vi', 'en', 'zh'].includes(storedLang)) savedLang = storedLang;
  } catch (e) {}
  paintLangButtons(savedLang);
  changeLanguage(savedLang);
  renderDock();

  // Dọn dẹp triệt để dữ liệu session 24h & cache đơn hàng cũ (không lưu Link Sub hay session 24h trong localStorage)
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(CACHE_KEY);
    document.documentElement.classList.remove('has-user-session');
  } catch (e) {}

  try {
    const fc = JSON.parse(localStorage.getItem('vpn_footer_cache') || 'null');
    if (fc) {
      cfgCache.footer = fc;
      renderDynamicFooter(fc);
    }
  } catch (e) {}

  const bootOid = (typeof window !== 'undefined' && window.__BOOT_PORTAL_OID__)
    || ((String(location.pathname || '').match(/^\/?(?:portal\/order\/)?(DH[A-Za-z0-9_-]{6,25})(?:\/|$)/i) || [])[1] || '');
  if (bootOid) {
    const cleanBootId = normOrderIdClean(bootOid);
    if (cleanBootId && $('loginInput') && !$('loginInput').value) {
      $('loginInput').value = cleanBootId;
    }
    enablePortalFrame();
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-home')?.classList.add('active');
    highlightNavBtns('p-home');
    setPortalLoadingVisible(true);
  }

  updatePwaVisibility();
  setupAppRoutes();
  const cfgPromise = loadConfig().then(() => {
    setupAppRoutes(true);
  });
  const routePromise = Promise.resolve(router.resolve());
  await Promise.allSettled([cfgPromise, routePromise]);
}

const IS_TEST_RUNTIME = typeof process !== 'undefined' && process.env && (process.env.VITEST || process.env.NODE_ENV === 'test');
window.onload = bootCustomerApp;
if (!IS_TEST_RUNTIME && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bootCustomerApp();
    }, { once: true });
  } else {
    bootCustomerApp();
  }
}

async function requestDataCheck() {
  if (!oCache) return;
  if (isPortalOrderExpired(oCache)) {
    showToast(t('data_check_expired', lang), 'info');
    return;
  }
  const key = 'data_req_' + oCache.id, last = localStorage.getItem(key);
  if (last && Date.now() - parseInt(last) < 300000) {
    showToast(t('req_wait', lang), 'info');
    return;
  }
  const btn = $('btnRequestData'), orig = btn.innerHTML;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1.5" aria-hidden="true"></i> ${esc(t('sending', lang))}`;
  btn.classList.remove('btn-heartbeat');
  btn.disabled = true;
  const r = await wpostRetry('/api/public/data_request', { orderId: oCache.id });
  if (r && r.ok) {
    localStorage.setItem(key, String(Date.now()));
    showToast(t('req_sent', lang));
    btn.innerHTML = `<i class="fas fa-check-circle mr-1.5" aria-hidden="true"></i> ${esc(t('req_sent_btn', lang))}`;
  }
  else {
    showToast(resolveApiError(r, lang, 'req_err'), 'error');
    btn.innerHTML = orig;
    btn.classList.add('btn-heartbeat');
    btn.disabled = false;
  }
}

function resetAndHardReload(e) {
  if (e) e.preventDefault();
  try {
    localStorage.clear();
    sessionStorage.clear();
    document.cookie.split(";").forEach(c => {
      document.cookie = c.replace(/^ +/, "").replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
    });
    if ('caches' in window) {
      caches.keys().then(names => {
        names.forEach(name => caches.delete(name));
      });
    }
  } catch (err) {}
  window.location.reload(true);
}

// Gán toàn bộ hàm cần gọi từ inline onclick/onchange trên HTML vào window
const EXPOSED_FNS = {
  calculateTotal: typeof calculateTotal !== 'undefined' ? calculateTotal : undefined,
  changeLanguage: typeof changeLanguage !== 'undefined' ? changeLanguage : undefined,
  closeGuideArticle: typeof closeGuideArticle !== 'undefined' ? closeGuideArticle : undefined,
  closeGuideAuthModal: typeof closeGuideAuthModal !== 'undefined' ? closeGuideAuthModal : undefined,
  dismissTopNoticeBar: typeof dismissTopNoticeBar !== 'undefined' ? dismissTopNoticeBar : undefined,
  closePolicyModal: typeof closePolicyModal !== 'undefined' ? closePolicyModal : undefined,
  applyCouponCode: typeof applyCouponCode !== 'undefined' ? applyCouponCode : undefined,
  closeQrModal: typeof closeQrModal !== 'undefined' ? closeQrModal : undefined,
  closeWechatModal: typeof closeWechatModal !== 'undefined' ? closeWechatModal : undefined,
  confirmPaid: typeof confirmPaid !== 'undefined' ? confirmPaid : undefined,
  downloadPaymentCard: typeof downloadPaymentCard !== 'undefined' ? downloadPaymentCard : undefined,
  copyText: typeof copyText !== 'undefined' ? copyText : undefined,
  copyToClipboard: typeof copyToClipboard !== 'undefined' ? copyToClipboard : undefined,
  importToApp: typeof importToApp !== 'undefined' ? importToApp : undefined,
  togglePortalExtraSlots: typeof togglePortalExtraSlots !== 'undefined' ? togglePortalExtraSlots : undefined,
  openAppImportModal: typeof openAppImportModal !== 'undefined' ? openAppImportModal : undefined,
  closeAppImportModal: typeof closeAppImportModal !== 'undefined' ? closeAppImportModal : undefined,
  footerLinkClick: typeof footerLinkClick !== 'undefined' ? footerLinkClick : undefined,
  guideScroll: typeof guideScroll !== 'undefined' ? guideScroll : undefined,
  login: typeof login !== 'undefined' ? login : undefined,
  logout: typeof logout !== 'undefined' ? logout : undefined,
  navigate: typeof navigate !== 'undefined' ? navigate : undefined,
  onSubDecisionChange: typeof onSubDecisionChange !== 'undefined' ? onSubDecisionChange : undefined,
  retryEmailCheck: typeof retryEmailCheck !== 'undefined' ? retryEmailCheck : undefined,
  openCheckout: typeof openCheckout !== 'undefined' ? openCheckout : undefined,
  openGuideArticle: typeof openGuideArticle !== 'undefined' ? openGuideArticle : undefined,
  openLightbox: typeof openLightbox !== 'undefined' ? openLightbox : undefined,
  openQrModal: typeof openQrModal !== 'undefined' ? openQrModal : undefined,
  openWechatModal: typeof openWechatModal !== 'undefined' ? openWechatModal : undefined,
  pickLangOption: typeof pickLangOption !== 'undefined' ? pickLangOption : undefined,
  pubGoto: typeof pubGoto !== 'undefined' ? pubGoto : undefined,
  pubGotoArt: typeof pubGotoArt !== 'undefined' ? pubGotoArt : undefined,
  renderPackages: typeof renderPackages !== 'undefined' ? renderPackages : undefined,
  requestDataCheck: typeof requestDataCheck !== 'undefined' ? requestDataCheck : undefined,
  scrollToPolicySection: typeof scrollToPolicySection !== 'undefined' ? scrollToPolicySection : undefined,
  selectDuration: typeof selectDuration !== 'undefined' ? selectDuration : undefined,
  selectPayMethod: typeof selectPayMethod !== 'undefined' ? selectPayMethod : undefined,
  startRenew: typeof startRenew !== 'undefined' ? startRenew : undefined,
  startUpgrade: typeof startUpgrade !== 'undefined' ? startUpgrade : undefined,
  submitGuideAuth: typeof submitGuideAuth !== 'undefined' ? submitGuideAuth : undefined,
  submitOrder: typeof submitOrder !== 'undefined' ? submitOrder : undefined,
  switchPortalTab: typeof switchPortalTab !== 'undefined' ? switchPortalTab : undefined,
  switchNoticeSubTab: typeof switchNoticeSubTab !== 'undefined' ? switchNoticeSubTab : undefined,
  openNoticeArticle: typeof openNoticeArticle !== 'undefined' ? openNoticeArticle : undefined,
  closeNoticeArticle: typeof closeNoticeArticle !== 'undefined' ? closeNoticeArticle : undefined,
  markAllPortalNoticesRead: typeof markAllPortalNoticesRead !== 'undefined' ? markAllPortalNoticesRead : undefined,
  markOrderNoticeRead: typeof markOrderNoticeRead !== 'undefined' ? markOrderNoticeRead : undefined,
  applyFooterSlugVisibility: typeof applyFooterSlugVisibility !== 'undefined' ? applyFooterSlugVisibility : undefined,
  toggleLangMenu: typeof toggleLangMenu !== 'undefined' ? toggleLangMenu : undefined,
  toggleMobileFab: typeof toggleMobileFab !== 'undefined' ? toggleMobileFab : undefined,
  toggleTheme: typeof toggleTheme !== 'undefined' ? toggleTheme : undefined,
  toggleZalo: typeof toggleZalo !== 'undefined' ? toggleZalo : undefined,
  paintThemeIcon: typeof paintThemeIcon !== 'undefined' ? paintThemeIcon : undefined,
  resetAndHardReload: typeof resetAndHardReload !== 'undefined' ? resetAndHardReload : undefined,
  openImageLightbox: typeof openImageLightbox !== 'undefined' ? openImageLightbox : undefined,
  closeImageLightbox: typeof closeImageLightbox !== 'undefined' ? closeImageLightbox : undefined,
  closeEmailVerifyModal: typeof closeEmailVerifyModal !== 'undefined' ? closeEmailVerifyModal : undefined,
  submitEmailVerifyModal: typeof submitEmailVerifyModal !== 'undefined' ? submitEmailVerifyModal : undefined,
  copyCurrentOrderId: typeof copyCurrentOrderId !== 'undefined' ? copyCurrentOrderId : undefined,
  retryPortalOrderLoad: typeof retryPortalOrderLoad !== 'undefined' ? retryPortalOrderLoad : undefined,
  recheckPendingOrderNow: typeof recheckPendingOrderNow !== 'undefined' ? recheckPendingOrderNow : undefined,
  triggerPwaInstall: typeof triggerPwaInstall !== 'undefined' ? triggerPwaInstall : undefined,
  closePwaInstallGuideModal: typeof closePwaInstallGuideModal !== 'undefined' ? closePwaInstallGuideModal : undefined,
  showPolicyPage: typeof showPolicyPage !== 'undefined' ? showPolicyPage : undefined,
  updatePortalInfo: typeof updatePortalInfo !== 'undefined' ? updatePortalInfo : undefined,
  tx: typeof tx !== 'undefined' ? tx : undefined,
  pkgLine: typeof pkgLine !== 'undefined' ? pkgLine : undefined,
  getEffectivePkg: typeof getEffectivePkg !== 'undefined' ? getEffectivePkg : undefined,
  handleBrandLogoClick: typeof handleBrandLogoClick !== 'undefined' ? handleBrandLogoClick : undefined,
  loadConfig: typeof loadConfig !== 'undefined' ? loadConfig : undefined,
  renderDynamicFooter: typeof renderDynamicFooter !== 'undefined' ? renderDynamicFooter : undefined,
  extractGuideExcerpt: typeof extractGuideExcerpt !== 'undefined' ? extractGuideExcerpt : undefined,
  buildRelatedArticlesHtml: typeof buildRelatedArticlesHtml !== 'undefined' ? buildRelatedArticlesHtml : undefined
};

if (typeof window !== 'undefined') {
  Object.entries(EXPOSED_FNS).forEach(([name, fn]) => {
    if (typeof fn === 'function') window[name] = fn;
  });
}

// Lắng nghe sự kiện đồng bộ từ Admin & Polling cấu hình đa thiết bị (Cập nhật tức thì không cần F5)
(function initAdminRealtimeSync() {
  let isSyncing = false;
  let lastSyncAt = 0;
  const safeStep = (name, fn) => {
    try {
      return fn();
    } catch (e) {
      console.warn('[Customer sync]', name, e && e.message || e);
    }
  };
  const syncHandler = async () => {
    if (isSyncing || isSwitchingPortalOrder) return;
    isSyncing = true;
    const seqAtSyncStart = portalLookupSeq;
    const orderIdAtSyncStart = oCache && oCache.id ? normOrderIdClean(oCache.id) : '';
    try {
      await loadConfig();
      if (seqAtSyncStart !== portalLookupSeq || isSwitchingPortalOrder) return;
      if (typeof renderPackages === 'function') safeStep('renderPackages', () => renderPackages(currentPackageFilter || 'all'));
      if (typeof renderDock === 'function') safeStep('renderDock', () => renderDock());
      if (typeof renderGiftSticker === 'function') safeStep('renderGiftSticker', () => renderGiftSticker());
      if (typeof renderTopNoticeBar === 'function') safeStep('renderTopNoticeBar', () => renderTopNoticeBar());
      safeStep('couponBlockWrap', () => {
        const cWrap = $('couponBlockWrap');
        if (cWrap) {
          const ce = (cfgCache && (cfgCache.couponEnabled !== undefined ? cfgCache.couponEnabled : (cfgCache.cms && cfgCache.cms.settings && cfgCache.cms.settings.couponEnabled))) !== false;
          cWrap.classList.toggle('hidden', !ce);
        }
      });
      // Bảo toàn mã coupon và thông tin checkout khi đồng bộ giá
      const checkoutEl = $('checkoutSection');
      if (checkoutEl && !checkoutEl.classList.contains('hidden') && typeof renderPaymentBox === 'function') {
        safeStep('renderPaymentBox', () => renderPaymentBox());
      }
      if (oCache && normOrderIdClean(oCache.id) === orderIdAtSyncStart && seqAtSyncStart === portalLookupSeq && !isSwitchingPortalOrder) {
        if (typeof fillDashboard === 'function') safeStep('fillDashboard', () => fillDashboard(oCache));
        if (typeof refreshOrder === 'function') {
          try {
            await refreshOrder();
          } catch (e) {
            console.warn('[Customer sync] refreshOrder', e && e.message || e);
          }
        }
      }
      lastSyncAt = Date.now();
    } catch (e) {
      console.warn('[Customer sync]', e && e.message || e);
    } finally {
      isSyncing = false;
    }
  };

  // 1. Đồng bộ giữa các tab cùng trình duyệt (bỏ qua cooldown để cập nhật tức thì)
  try {
    const ch = new BroadcastChannel('vpn_trinhhg_sync');
    ch.onmessage = () => syncHandler();
  } catch (e) {}
  window.addEventListener('storage', (e) => {
    if (e.key === 'vpn_last_config_sync') {
      syncHandler();
    }
  });

  // 2. Polling định kỳ mỗi 60 giây khi tab đang hiển thị (xử lý thiết bị di động/máy tính khác)
  setInterval(() => {
    if (!document.hidden) {
      syncHandler();
    }
  }, 60000);

  // 3. Làm mới khi quay lại tab hoặc focus (có cooldown 5s tránh bắn request liên tục)
  const syncWithCooldown = () => {
    if (Date.now() - lastSyncAt >= 5000) {
      syncHandler();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      syncWithCooldown();
    }
  });
  window.addEventListener('focus', syncWithCooldown);
})();

// Bind Vaul Bottom Sheet gestures + Escape-to-close + aria-modal across all Customer dialogs
(function initCustomerModalAccessibility() {
  if (typeof document === 'undefined') return;
  const MODAL_CLOSE_MAP = [['imgLightboxModal', () => closeImageLightbox()], ['qrSubModal', () => closeQrModal()], ['emailVerifyModal', () => closeEmailVerifyModal()], ['appImportModal', () => closeAppImportModal()], ['wechatModal', () => closeWechatModal()], ['guideAuthModal', () => closeGuideAuthModal()], ['pwaInstallGuideModal', () => closePwaInstallGuideModal()], ['policyModal', () => closePolicyModal()]];

  const bindAll = () => {
    bindVaulDialog('qrSubModal', { closeFn: () => closeQrModal() });
    bindVaulDialog('emailVerifyModal', { closeFn: () => closeEmailVerifyModal() });
    bindVaulDialog('appImportModal', { closeFn: () => closeAppImportModal() });
    bindVaulDialog('wechatModal', { closeFn: () => closeWechatModal() });
    bindVaulDialog('guideAuthModal', { closeFn: () => closeGuideAuthModal() });
    bindVaulDialog('pwaInstallGuideModal', { closeFn: () => closePwaInstallGuideModal() });
    bindVaulDialog('policyModal', {
      closeFn: () => closePolicyModal(),
      scrollableSelector: '#policyModalContent'
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindAll);
  } else {
    bindAll();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const [id, closeFn] of MODAL_CLOSE_MAP) {
      const el = $(id);
      if (el && !el.classList.contains('hidden')) {
        e.preventDefault();
        closeFn();
        return;
      }
    }
    const policyView = $('view-policy');
    if (policyView && policyView.classList.contains('active')) {
      e.preventDefault();
      router.navigate('/');
    }
  });
})();

export {
  normalizeTrString,
  formatPkgDataLabel,
  resolvePkgDisplayName,
  getNormRouteKey,
  recordRouteScroll,
  applyRouteScroll,
  changeLanguage,
  openCheckout,
  selectPayMethod,
  toggleZalo,
  renderCheckoutPackageSummary,
  genHTML,
  showPolicyPage,
  updatePortalInfo,
  tx,
  pkgLine,
  applyCouponCode,
  getEffectivePkg,
  calculateTotal,
  renderDynamicFooter,
  renderTopNoticeBar,
  dismissTopNoticeBar,
  extractGuideExcerpt,
  buildRelatedArticlesHtml,
  setTR,
  translateGuideTree,
  startUpgrade,
  startRenew,
  openPortalByOrderId,
  setupAppRoutes,
  loadConfig,
  bootCustomerApp,
  switchPortalTab,
  switchNoticeSubTab,
  openNoticeArticle,
  closeNoticeArticle,
  markAllPortalNoticesRead,
  markOrderNoticeRead,
  applyFooterSlugVisibility,
  updateNoticeBadges,
  buildAppImportUrl,
  importToApp,
  renderDock,
  updatePageSeoMeta,
  syncActivePageH1,
  selectDuration,
  renderRichGuideHtml,
  enablePortalFrame,
  updateFloatingSupportVisibility,
  recheckPendingOrderNow,
  logout,
  handleBrandLogoClick,
  EXPOSED_FNS
};
