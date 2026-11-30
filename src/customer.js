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
import Navigo from 'navigo';
import Swal from 'sweetalert2';
import DOMPurify from 'dompurify';
import QRCodeLib from 'qrcode';
import { domToPng } from 'modern-screenshot';

// Drop-in compatible QRCode class for new QRCode(box, options)
class QRCode {
  constructor(el, opts = {}) {
    const box = typeof el === 'string' ? document.getElementById(el) : el;
    if (!box) return;
    const canvas = document.createElement('canvas');
    box.appendChild(canvas);
    const text = opts.text || '';
    QRCodeLib.toCanvas(canvas, text, {
      width: opts.width || 188,
      margin: 1,
      color: {
        dark: opts.colorDark || '#0f172a',
        light: opts.colorLight || '#ffffff'
      },
      errorCorrectionLevel: 'H'
    }).catch(err => {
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
  window.Swal = Swal;
  window.DOMPurify = DOMPurify;
  window.QRCode = QRCode;
  window.QRCodeLib = QRCodeLib;
}

// ===== CẤU HÌNH: địa chỉ Worker của web này (gọi thẳng, không qua proxy Pages) =====
// WORKER_URL imported from ./api.js
const SESSION_KEY = 'vpn_portal_session_24h', CACHE_KEY = 'vpn_portal_last_order';
const currentTargetWeb = location.origin + "/";
let lang = 'vi', currentPackage = null, currentOrderId = '', currentMultiplier = 1, oCache = null, cfgCache = { guides: {}, blur: [false, false, false], dock: null };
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
// $ imported from ./shared.js
// esc imported from ./shared.js

// paintThemeIcon & toggleTheme imported from ./shared.js
paintThemeIcon();

const i18n = {
  vi: {
    brand: "VPNTrinhHg",
    search_placeholder: "Nhập Mã đơn hàng (DH...)...",
    btn_logout: "Thoát",
    tab_p_home: "Bảng điều khiển",
    tab_p_store: "Cửa hàng",
    tab_p_guide: "Hướng dẫn",
    btn_install_app: "Cài App",
    hero_slogan: "Chặn thì vượt. Lướt mượt như gió.",
    hero_title: "<span class='text-indigo-600 dark:text-indigo-400'>Dịch Vụ VPN Tốc Độ Cao</span> iOS, Android, PC – <span class='text-indigo-600 dark:text-indigo-400'>Kích Hoạt Tự Động</span>, Không Cần Đợi Admin Duyệt",
    hero_desc: "Hệ thống VPN tự động hóa 100%. Nhận Link VPN chỉ trong <b class='text-indigo-600 dark:text-indigo-400 font-black'>5 phút</b> không cần đợi Admin duyệt.",
    feat_1: "Mở khóa mọi nền tảng",
    feat_1_desc: "Truy cập mượt mà Facebook, TikTok, Netflix xuyên quốc gia mà không gặp rào cản địa lý.",
    feat_2: "Tốc độ cực cao",
    feat_2_desc: "Đường truyền ổn định, tối ưu mượt mà cho mạng xã hội & Stream video chuẩn 4K.",
    feat_3: "Không lưu Nhật ký",
    feat_3_desc: "Bảo mật tuyệt đối thông tin dữ liệu, ẩn danh hoàn toàn trên Internet.",
    tab_all: "Tất cả",
    tab_travel: "Du lịch",
    tab_cycle: "Chu kỳ",
    tab_usage: "Dung lượng",
    checkout_title: "Thanh toán Đơn hàng",
    email_placeholder: "Nhập Email nhận đơn",
    btn_create_order: "TẠO MÃ QR CHUYỂN KHOẢN",
    btn_paid: "TÔI ĐÃ CHUYỂN KHOẢN",
    month_lbl: "Tháng",
    choose_dur: "Chọn thời gian:",
    input_months: "Nhập số tháng:",
    choose_method: "Phương thức thanh toán:",
    auto_badge: "Tự động 24/24",
    email_warning: "Vui lòng nhập đúng Email — mail kích hoạt sẽ gửi về đây.",
    guide_title: "Hướng dẫn Thanh toán",
    guide_desc: "1. Điền Email, chọn thời gian & phương thức, sau đó tạo đơn để lấy mã QR.<br><br>2. Không áp dụng hoàn tiền, khách hàng vui lòng đọc kỹ điều kiện này khi mua hàng.",
    guide_desc_upgrade: "Nâng gói chỉ nâng số GB và giới hạn thiết bị, không kéo dài hạn sử dụng.",
    guide_empty: "<p class='text-center py-8 text-slate-400'>Đang cập nhật hướng dẫn...</p>",
    promo_title: "🚀 Kết Nối Mượt Mà, Lướt Web Thoải Mái!",
    promo_desc: "Hỗ trợ: <b class='text-yellow-300'>Facebook, Messenger, Instagram, Threads, Telegram, Zalo, YouTube...</b>",
    data_label: "Dung lượng: ",
    dev_label: "Giới hạn thiết bị: ",
    dev_unlimited_label: "Không giới hạn thiết bị",
    speed_label: "Băng thông lên đến 3Gbps",
    btn_buy: "Đăng ký Gói Này",
    btn_contact: "Liên hệ Admin",
    copy_memo: "Nội dung chuyển khoản:",
    copy_amount: "Số tiền:",
    need_support: "Cần Hỗ trợ Cài đặt (Zalo/Tele)",
    faq_title: "Câu hỏi thường gặp (FAQ)",
    faq_1_q: "Làm sao lấy Link cài đặt?",
    faq_1_a: "Nhập Mã đơn hàng (DH...) vào thanh tìm kiếm trên cùng hoặc mở trực tiếp đường dẫn /portal/order/DH... trong email kích hoạt.",
    faq_2_q: "VPN hỗ trợ những app nào?",
    faq_2_a: "TikTok, Facebook, Messenger, Instagram, Telegram, Zalo, YouTube... Nhắn Admin để test.",
    faq_3_q: "Có những phương thức thanh toán nào?",
    faq_3_a: "Ngân hàng VN (VietQR), Alipay, Weixin.",
    faq_4_q: "Đổi máy có dùng tiếp được không?",
    faq_4_a: "Có. Tra cứu lại Mã Đơn trên web.",
    refund_q: "Hoàn tiền",
    refund_a: "Website không áp dụng hoàn tiền cho đơn hàng đã mua, khách hàng vui lòng chú ý và cân nhắc khi thanh toán.",
    status_pending: "Chờ duyệt",
    status_success: "Thành công",
    status_failed: "Từ chối",
    lifetime_lbl: "Vĩnh viễn",
    days_lbl: " Ngày",
    expired_lbl: "Đã hết hạn",
    btn_check_data: "Kiểm tra dung lượng",
    security_alert: "Cảnh báo bảo mật",
    security_desc: "Bắt buộc giữ bí mật <strong class='font-bold text-red-600 dark:text-red-500'>Email</strong> và <strong class='font-bold text-red-600 dark:text-red-500'>Mã đơn hàng</strong> để tránh bị lộ Link VPN.",
    pending_wait: "Hệ thống xử lý tự động, vui lòng đợi trong ít phút.",
    pending_timeout: "Chưa nhận được thanh toán",
    pending_timeout_desc: "Đã quá thời gian tự động duyệt. Bạn đã chuyển khoản chưa?",
    pending_support_text: "Cần hỗ trợ? Hãy nhắn cho Admin.",
    pending_zalo_btn: "Nhắn Zalo Admin",
    pending_manual_wait_title: "Đợi Admin duyệt",
    pending_manual_title: "Đơn hàng đang chờ Admin duyệt",
    pending_manual_desc: "Vui lòng nhắn tin cho Admin cùng với biên lai để được kích hoạt sớm nhất.",
    failed_title: "Đơn hàng bị từ chối",
    bank_owner: "Chủ TK:",
    bank_name: "Ngân hàng:",
    bank_num: "Số TK:",
    click_copy: "(NHẤP VÀO MÃ ĐỂ COPY - BẮT BUỘC)",
    input_manual: "Vui lòng tự nhập nội dung chuyển khoản!",
    upgrade_confirm_title: "Xác nhận nâng gói",
    upgrade_confirm_desc: "Vui lòng kiểm tra số tiền chênh lệch và thông tin gói mới. Bấm <b>TẠO MÃ QR CHUYỂN KHOẢN</b> để tạo mã.",
    req_wait: "Yêu cầu đang chờ xử lý. Vui lòng quay lại sau!",
    req_sent: "Đã gửi yêu cầu! Vui lòng chờ Email báo cáo.",
    req_err: "Có lỗi xảy ra, vui lòng thử lại!",
    select_higher: "Vui lòng chọn gói cao hơn gói hiện tại để nâng cấp",
    copy_success: "Đã sao chép",
    not_found: "Không tìm thấy mã đơn hàng này!",
    order_id_only: "Vui lòng nhập Mã đơn hàng (bắt đầu bằng DH...) để mở Cổng Đơn Hàng!",
    login_success: "Vào cổng thành công!",
    sending: "Đang gửi...",
    checking_upgrade: "ĐANG KIỂM TRA GIAO DỊCH NÂNG GÓI...",
    checking_tx: "ĐANG KIỂM TRA GIAO DỊCH...",
    admin_rejected: "Admin từ chối giao dịch",
    unknown: "Chưa xác định",
    active: "Đã kích hoạt",
    web3_maintenance: "Link dự phòng sẽ được Admin mở khi web bảo trì",
    badge_upgrade_success: "🎉 NÂNG GÓI THÀNH CÔNG",
    select_renew_pkg: "Vui lòng chọn gói để gia hạn",
    dev_label_suffix: "Thiết bị",
    dev_custom: "Tùy chọn",
    link_generating: "Đang tạo link, vui lòng chờ...",
    unavailable: "Không khả dụng",
    upg_none: "Không",
    upg_pending: "Đang xác minh nâng gói",
    upg_failed: "Từ chối nâng gói",
    upg_ok: "Nâng gói thành công",
    req_sent_btn: "Đã gửi yêu cầu",
    btn_renew: "GIA HẠN"
  }
};

i18n.en = i18n.vi;
i18n.zh = i18n.vi; // JS luôn sinh chữ Việt, engine bên dưới tự dịch DOM
/* ===== I18N CORE v1 — KHÔNG SỬA: phải GIỐNG HỆT trong index.html và translator.html ===== */
const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/;
const hasVi = s => VI_RE.test(String(s).toLowerCase());
const normWs = s => String(s).replace(/\s+/g, ' ').trim();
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
const I_ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
const I_SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'OPTION', 'SVG', 'CODE', 'PRE', 'HEAD', 'TEMPLATE', 'IFRAME']);
const I_INLINE = new Set(['A', 'B', 'I', 'U', 'S', 'EM', 'STRONG', 'SPAN', 'SMALL', 'MARK', 'SUB', 'SUP', 'BR', 'FONT', 'ABBR', 'IMG']);
const I_VOID = new Set(['BR', 'IMG']);
const tg = el => el.tagName.toUpperCase();
const skipEl = el => I_SKIP.has(tg(el)) || el.getAttribute('translate') === 'no';
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));
const isInlineOnly = el => Array.prototype.every.call(el.children, c => !skipEl(c) && I_INLINE.has(tg(c)) && isInlineOnly(c));
const openTag = c => {
  const s = c.cloneNode(false).outerHTML;
  return I_VOID.has(tg(c)) ? s : s.slice(0, s.length - tg(c).length - 3);
};
/* Biến nội dung 1 phần tử "chỉ chứa chữ + thẻ inline" thành chuỗi dịch được: thẻ -> [[1]] [[2]]..., bỏ thẻ rỗng/bao ngoài ở 2 đầu */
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
        if (I_VOID.has(tg(c))) kind[o] = 'v';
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
      if (kind[a.id] === 'v') {
        lead.push(raw[a.id]);
        parts.shift();
        ch = true;
        continue;
      }
      const b = parts[1];
      if (kind[a.id] === 'o' && b && typeof b === 'object' && b.id === pair[a.id]) {
        lead.push(raw[a.id], raw[b.id]);
        parts.splice(0, 2);
        ch = true;
        continue;
      }
      if (kind[a.id] === 'o' && parts.length > 1 && z && typeof z === 'object' && z.id === pair[a.id]) {
        lead.push(raw[a.id]);
        trail.unshift(raw[z.id]);
        parts.shift();
        parts.pop();
        ch = true;
        continue;
      }
    }
    if (z && typeof z === 'object') {
      if (kind[z.id] === 'v') {
        trail.unshift(raw[z.id]);
        parts.pop();
        ch = true;
        continue;
      }
      const b = parts[parts.length - 2];
      if (kind[z.id] === 'c' && b && typeof b === 'object' && b.id === openOf[z.id]) {
        trail.unshift(raw[b.id], raw[z.id]);
        parts.splice(parts.length - 2, 2);
        ch = true;
        continue;
      }
    }
  }
  if (typeof parts[0] === 'string' && /^\s/.test(parts[0])) lead.push(' ');
  if (typeof parts[parts.length - 1] === 'string' && /\s$/.test(parts[parts.length - 1])) trail.unshift(' ');
  const tags = [];
  let text = '';
  for (const p of parts) {
    if (typeof p === 'string') text += p;
    else {
      tags.push(raw[p.id]);
      text += '[[' + tags.length + ']]';
    }
  }
  return {
    text: normWs(text),
    tags,
    lead: lead.join(''),
    trail: trail.join('')
  };
}
const restoreHtml = (tr, tags) => String(tr).split(/(\[\[\d+\]\])/).map(p => {
  const m = p.match(/^\[\[(\d+)\]\]$/);
  return m ? (tags[+m[1] - 1] || '') : escHtml(p);
}).join('');
const mk = s => (String(s).match(/\[\[\d+\]\]/g) || []).sort().join(',');
/* ===== HẾT I18N CORE ===== */
/* ===== I18N RUNTIME: đọc bản dịch (vi+en+zh) từ KV qua Worker, dịch DOM tự động, không cần sửa từng chữ ===== */
let TR = { vi: {}, en: {}, zh: {} }, TRPAT = {};
const TR_KEY = 'vpn_tr_cache_v1', TITLE_VI = document.title || 'VPNTrinhHg – Dịch vụ VPN tốc độ cao iOS, Android, PC', REG = new Set();
const SEO_DEFAULT_TITLE = 'VPNTrinhHg – Dịch vụ VPN tốc độ cao iOS, Android, PC';
const SEO_DEFAULT_DESC = 'VPNTrinhHg cung cấp kết nối VPN tốc độ cao, ổn định cho iOS, Android, Windows, macOS. Hỗ trợ Shadowrocket, Hiddify, FlClash, v2rayN, tối ưu TikTok mượt mà.';
const SEO_BASE_ORIGIN = 'https://vpntrinhhg3.pages.dev';
let currentRouteTitleVi = SEO_DEFAULT_TITLE;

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
  const title = String(opts.title || SEO_DEFAULT_TITLE).trim();
  const description = String(opts.description || SEO_DEFAULT_DESC).trim();
  const rawPath = opts.canonicalPath !== undefined ? String(opts.canonicalPath) : (typeof location !== 'undefined' ? location.pathname : '/');
  const cleanPath = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
  const canonicalUrl = resolveSeoOrigin() + (cleanPath === '/' ? '/' : cleanPath.replace(/\/+$/, ''));
  const robots = String(opts.robots || 'index, follow');
  const ogType = String(opts.ogType || 'website');

  currentRouteTitleVi = title;
  document.title = lang !== 'vi' ? (lookup(normWs(title)) || title) : title;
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
function setTR(d) {
  if (!d || !d.vi) return false;
  TR = {
    vi: d.vi || {},
    en: d.en || {},
    zh: d.zh || {},
    version: d.version || ''
  };
  TRPAT = {};
  return true;
}
function fetchTR() {
  return fetch(WORKER_URL + '/api/public/translations?_t=' + Date.now(), { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(d => {
    if (d && d.vi && Object.keys(d.vi).length) {
      const ch = (TR.version || '') !== (d.version || '') || !Object.keys(TR.en).length;
      setTR(d);
      try {
        localStorage.setItem(TR_KEY, JSON.stringify(d));
      } catch (e) {}
      return ch;
    }
    return false;
  })
    .catch(() => false);
}
/* Tải NGAY khi trang mở: có cache localStorage thì dùng liền (nhanh), đồng thời hỏi Worker bản mới nhất */
const TR_READY = (async () => {
  let cached = false;
  try {
    cached = setTR(JSON.parse(localStorage.getItem(TR_KEY) || 'null'));
  } catch (e) {}
  const net = fetchTR().then(ch => {
    if (ch && lang !== 'vi') applyLang(lang);
  });
  if (!cached) await net;
})();
function buildPat(l) {
  const a = [];
  for (const k in TR.vi) {
    const v = TR.vi[k], t = TR[l] && TR[l][k];
    if (!t || !/\{\d+\}/.test(v)) continue;
    const idx = [];
    const re = '^' + v.split(/(\{\d+\})/).map(p => {
      const m = p.match(/^\{(\d+)\}$/);
      if (m) {
        idx.push(+m[1]);
        return '([\\s\\S]*?)';
      }
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('') + '$';
    a.push({ re: new RegExp(re), idx, t });
  }
  TRPAT[l] = a;
}
const FALLBACK_TR = {
  en: {
    [keyOf('Gói 1 Tháng')]: '1 Month Plan',
    [keyOf('Gói 1 tháng')]: '1 Month Plan',
    [keyOf('Gói 3 Tháng')]: '3 Months Plan',
    [keyOf('Gói 3 tháng')]: '3 Months Plan',
    [keyOf('Gói 6 Tháng')]: '6 Months Plan',
    [keyOf('Gói 6 tháng')]: '6 Months Plan',
    [keyOf('Gói 1 Năm')]: '1 Year Plan',
    [keyOf('Gói 1 năm')]: '1 Year Plan',
    [keyOf('Gói Vĩnh Viễn')]: 'Lifetime Plan',
    [keyOf('Tốc độ cao')]: 'High Speed',
    [keyOf('Băng thông lên đến 3Gbps')]: 'Bandwidth up to 3Gbps',
    [keyOf('Đường truyền ổn định, tối ưu mượt mà cho mạng xã hội & Stream video chuẩn 4K.')]: 'Stable high-speed connection smoothly optimized for social media and 4K video streaming.',
    [keyOf('Đa dạng máy chủ tối ưu mượt')]: 'Multiple optimized high-speed servers',
    [keyOf('Việt Nam mượt mọi nền tảng')]: 'Optimized for Vietnam across all platforms',
    [keyOf('Mọi quốc gia khác')]: 'All other countries',
    [keyOf('Dùng quốc tế siêu mượt')]: 'Ultra-smooth international use',
    [keyOf('1000GB/tháng')]: '1000GB/month',
    [keyOf('Không giới hạn')]: 'Unlimited',
    [keyOf('Đăng ký Gói Này')]: 'Subscribe to This Plan',
    [keyOf('Không khả dụng')]: 'Unavailable',
    [keyOf('Liên hệ Admin')]: 'Contact Admin',
    [keyOf('Dung lượng:')]: 'Data:',
    [keyOf('Giới hạn thiết bị:')]: 'Device limit:',
    [keyOf('Dịch vụ')]: 'Services',
    [keyOf('Hướng dẫn')]: 'Guides',
    [keyOf('Pháp lý')]: 'Legal',
    [keyOf('Web dự phòng')]: 'Mirror Sites',
    [keyOf('Cài đặt iOS & Android')]: 'iOS & Android Setup',
    [keyOf('Cài đặt iOS (iPhone/iPad)')]: 'iOS Setup (iPhone/iPad)',
    [keyOf('Lưu ý cho Tiktok')]: 'TikTok Usage Notes',
    [keyOf('Cài đặt Android')]: 'Android Setup',
    [keyOf('Cài đặt Windows')]: 'Windows Setup',
    [keyOf('Cài đặt MacOS')]: 'macOS Setup',
    [keyOf('Cài đặt iPhone & MacBook')]: 'iPhone & MacBook Setup',
    [keyOf('Quay lại trang chủ')]: 'Back to Home',
    [keyOf('Mục lục xem nhanh')]: 'Quick Table of Contents',
    [keyOf('Chính sách sử dụng dịch vụ')]: 'Terms of Service',
    [keyOf('Chính sách sử dụng')]: 'Terms of Service',
    [keyOf('Miễn trừ trách nhiệm pháp lý')]: 'Legal Disclaimer',
    [keyOf('Miễn trừ trách nhiệm')]: 'Legal Disclaimer',
    [keyOf('Quy định hoàn tiền')]: 'Refund Policy',
    [keyOf('Chính sách hoàn tiền')]: 'Refund Policy',
    [keyOf('Chính Sách & Pháp Lý')]: 'Policies & Legal',
    [keyOf('Các điều khoản, quy định sử dụng và chính sách hoàn tiền chính thức của VPN Trinh Hg.')]: 'Official terms, usage policies and refund rules of VPN Trinh Hg.',
    [keyOf('Xử lý link sub')]: 'Sub Link Option',
    [keyOf('Giữ link cũ')]: 'Keep existing link',
    [keyOf('Cấp link mới')]: 'Issue new link',
    [keyOf('3. Chọn phương án Link Sub (nếu khả dụng)')]: '3. Choose Sub Link option (if available)',
    [keyOf('Vui lòng nhập Email để hệ thống kiểm tra lịch sử và hiển thị phương án Link Sub phù hợp.')]: 'Please enter your Email so the system can check your history and display the suitable Sub Link option.',
    [keyOf('Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.')]: 'Please enter your email so the system can check your sub link history.',
    [keyOf('Giải thích lựa chọn xử lý link sub')]: 'Sub link option guide',
    [keyOf('Giữ link sub cũ từ gói trước.')]: 'Keep your previous plan sub link.',
    [keyOf('Cấp link mới độc lập (khuyên dùng nếu chưa rõ).')]: 'Issue a new standalone sub link (recommended if unsure).',
    [keyOf('Chọn giữ link sub cũ hoặc nhận link sub mới.')]: 'Choose to keep your old sub link or receive a new one.',
    [keyOf('Chọn link đích cần giữ:')]: 'Select target link to keep:',
    [keyOf('Hoàn tiền:')]: 'Refunds:',
    [keyOf('Website không hỗ trợ hoàn tiền sau khi mua.')]: 'No refunds apply after purchase.',
    [keyOf('1. Điền Email, chọn thời gian & phương thức, sau đó tạo đơn để lấy mã QR.')]: '1. Enter your Email, choose duration & payment method, then create an order to get the QR code.',
    [keyOf('2. Không áp dụng hoàn tiền, khách hàng vui lòng đọc kỹ điều kiện này khi mua hàng.')]: '2. No refunds apply; please review this policy carefully before purchasing.',
    [keyOf('Phương án link:')]: 'Sub link:',
    [keyOf('Cấp Link mới')]: 'New Link',
    [keyOf('Gia hạn Link cũ')]: 'Keep Existing Link'
  },
  zh: {
    [keyOf('Gói 1 Tháng')]: '1个月套餐',
    [keyOf('Gói 1 tháng')]: '1个月套餐',
    [keyOf('Gói 3 Tháng')]: '3个月套餐',
    [keyOf('Gói 3 tháng')]: '3个月套餐',
    [keyOf('Gói 6 Tháng')]: '6个月套餐',
    [keyOf('Gói 6 tháng')]: '6个月套餐',
    [keyOf('Gói 1 Năm')]: '1年套餐',
    [keyOf('Gói 1 năm')]: '1年套餐',
    [keyOf('Gói Vĩnh Viễn')]: '永久套餐',
    [keyOf('Tốc độ cao')]: '高速节点',
    [keyOf('Băng thông lên đến 3Gbps')]: '带宽高达 3Gbps',
    [keyOf('Đường truyền ổn định, tối ưu mượt mà cho mạng xã hội & Stream video chuẩn 4K.')]: '线路高速稳定，针对社交平台与 4K 超清视频流畅优化。',
    [keyOf('Đa dạng máy chủ tối ưu mượt')]: '多线优化高速服务器',
    [keyOf('Việt Nam mượt mọi nền tảng')]: '越南全平台流畅',
    [keyOf('Mọi quốc gia khác')]: '其他所有国家',
    [keyOf('Dùng quốc tế siêu mượt')]: '国际网络超流畅',
    [keyOf('1000GB/tháng')]: '1000GB/月',
    [keyOf('Không giới hạn')]: '不限流量',
    [keyOf('Đăng ký Gói Này')]: '立即订阅此套餐',
    [keyOf('Không khả dụng')]: '暂不可用',
    [keyOf('Liên hệ Admin')]: '联系管理员',
    [keyOf('Dung lượng:')]: '流量：',
    [keyOf('Giới hạn thiết bị:')]: '设备限制：',
    [keyOf('Dịch vụ')]: '服务项目',
    [keyOf('Hướng dẫn')]: '使用教程',
    [keyOf('Pháp lý')]: '法律条款',
    [keyOf('Web dự phòng')]: '备用网址',
    [keyOf('Cài đặt iOS & Android')]: 'iOS 与 Android 教程',
    [keyOf('Cài đặt iOS (iPhone/iPad)')]: 'iOS (iPhone/iPad) 教程',
    [keyOf('Lưu ý cho Tiktok')]: 'TikTok 注意事项',
    [keyOf('Cài đặt Android')]: 'Android 安装教程',
    [keyOf('Cài đặt Windows')]: 'Windows 安装教程',
    [keyOf('Cài đặt MacOS')]: 'macOS 安装教程',
    [keyOf('Cài đặt iPhone & MacBook')]: 'iPhone 与 MacBook 教程',
    [keyOf('Quay lại trang chủ')]: '返回首页',
    [keyOf('Mục lục xem nhanh')]: '快速目录',
    [keyOf('Chính sách sử dụng dịch vụ')]: '服务条款',
    [keyOf('Chính sách sử dụng')]: '服务条款',
    [keyOf('Miễn trừ trách nhiệm pháp lý')]: '免责声明',
    [keyOf('Miễn trừ trách nhiệm')]: '免责声明',
    [keyOf('Quy định hoàn tiền')]: '退款政策',
    [keyOf('Chính sách hoàn tiền')]: '退款政策',
    [keyOf('Chính Sách & Pháp Lý')]: '政策与法律条款',
    [keyOf('Các điều khoản, quy định sử dụng và chính sách hoàn tiền chính thức của VPN Trinh Hg.')]: 'VPN Trinh Hg 官方服务条款、免责声明与退款政策。',
    [keyOf('Xử lý link sub')]: '订阅链接处理方式',
    [keyOf('Giữ link cũ')]: '保留旧链接',
    [keyOf('Cấp link mới')]: '生成新链接',
    [keyOf('3. Chọn phương án Link Sub (nếu khả dụng)')]: '3. 选择订阅链接方式（如可用）',
    [keyOf('Vui lòng nhập Email để hệ thống kiểm tra lịch sử và hiển thị phương án Link Sub phù hợp.')]: '请输入邮箱，系统将自动查询历史订单并显示合适的订阅链接选项。',
    [keyOf('Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.')]: '请输入邮箱，以便系统查询您的订阅链接历史记录。',
    [keyOf('Giải thích lựa chọn xử lý link sub')]: '订阅链接处理说明',
    [keyOf('Giữ link sub cũ từ gói trước.')]: '保留此前套餐的订阅链接。',
    [keyOf('Cấp link mới độc lập (khuyên dùng nếu chưa rõ).')]: '获取全新独立订阅链接（不确定时推荐）。',
    [keyOf('Chọn giữ link sub cũ hoặc nhận link sub mới.')]: '选择保留旧链接或获取新链接。',
    [keyOf('Chọn link đích cần giữ:')]: '选择要保留的目标链接：',
    [keyOf('Hoàn tiền:')]: '退款说明：',
    [keyOf('Website không hỗ trợ hoàn tiền sau khi mua.')]: '购买后不支持退款。',
    [keyOf('1. Điền Email, chọn thời gian & phương thức, sau đó tạo đơn để lấy mã QR.')]: '1. 填写邮箱并选择时长和支付方式，然后生成订单二维码。',
    [keyOf('2. Không áp dụng hoàn tiền, khách hàng vui lòng đọc kỹ điều kiện này khi mua hàng.')]: '2. 本服务不支持退款，购买前请仔细阅读相关条款。',
    [keyOf('Phương án link:')]: '订阅方式：',
    [keyOf('Cấp Link mới')]: '生成新链接',
    [keyOf('Gia hạn Link cũ')]: '保留旧链接'
  }
};

function normalizeTrString(s) {
  if (s == null) return '';
  return String(s)
    .replace(/<\/?(?:s|del|strike)\b[^>]*>/gi, '')
    .replace(/(\d)\s*[-\u2010-\u2015\u2212]\s*(Month|Months|Year|Years|Day|Days|Week|Weeks)\b/gi, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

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

function resolvePkgDisplayName(pkg, targetLang = lang) {
  if (!pkg) return 'Gói VPN';
  const rawVi = String(pkg.vi?.name || pkg.name || 'Gói VPN').trim();
  const direct = pkg[targetLang]?.name ? normalizeTrString(pkg[targetLang].name) : '';
  if (direct) {
    return (targetLang !== 'vi' && hasVi(direct)) ? normalizeTrString(tx(direct)) : direct;
  }
  return normalizeTrString(tx(rawVi));
}

function lookup(text, targetLang = lang) {
  const L = TR[targetLang];
  const k = keyOf(text);
  if (L && Object.prototype.hasOwnProperty.call(L, k) && L[k]) return normalizeTrString(L[k]);
  if (L) {
    if (!TRPAT[targetLang]) buildPat(targetLang);
    for (const p of TRPAT[targetLang]) {
      const m = text.match(p.re);
      if (m) {
        return normalizeTrString(p.t.replace(/\{(\d+)\}/g, (_, i) => {
          const q = p.idx.indexOf(+i);
          return q < 0 ? '' : (m[q + 1] || '');
        }));
      }
    }
  }
  const fbMap = FALLBACK_TR[targetLang];
  const fb = fbMap && Object.prototype.hasOwnProperty.call(fbMap, k) ? fbMap[k] : null;
  return fb ? normalizeTrString(fb) : null;
}
/* tx('chữ tiếng Việt') -> chữ theo ngôn ngữ hiện tại (dùng cho input.value, alert... nơi DOM không tự dịch được) */
const tx = (s, targetLang = lang) => {
  s = String(s == null ? '' : s);
  if (targetLang === 'vi') return s;
  const r = lookup(normWs(s), targetLang);
  return (r != null && !/\[\[\d+\]\]/.test(r)) ? r : s;
};
const regHtml = (el, o) => {
  el.__io = o;
  el.__it = el.innerHTML;
  REG.add(el);
};
const regText = (n, o) => {
  n.__io = o;
  n.__it = n.nodeValue;
  REG.add(n);
};
const regAttr = (el, a, o) => {
  (el.__ia = el.__ia || {})[a] = { o, t: el.getAttribute(a) };
  REG.add(el);
};
function restoreAll() {
  for (const x of REG) {
    if (x.isConnected) {
      if (x.nodeType === 3) {
        if (x.nodeValue === x.__it) x.nodeValue = x.__io;
      }
      else {
        if (x.__io !== undefined && x.innerHTML === x.__it) x.innerHTML = x.__io;
        if (x.__ia) for (const a in x.__ia) {
          if (x.getAttribute(a) === x.__ia[a].t) x.setAttribute(a, x.__ia[a].o);
        }
      }
    }
    delete x.__io;
    delete x.__it;
    delete x.__ia;
  }
  REG.clear();
}
function applyHtml(el) {
  const u = protectEl(el);
  if (!hasVi(u.text)) return false;
  const tr = lookup(u.text);
  if (tr == null || mk(tr) !== mk(u.text)) return false;
  const o = el.innerHTML;
  el.innerHTML = u.lead + restoreHtml(tr, u.tags) + u.trail;
  regHtml(el, o);
  return true;
}
function applyText(n) {
  const raw = n.nodeValue, t = normWs(raw);
  if (!t || !hasVi(t)) return;
  const tr = lookup(t);
  if (tr == null || /\[\[\d+\]\]/.test(tr)) return;
  n.nodeValue = raw.match(/^\s*/)[0] + tr + raw.match(/\s*$/)[0];
  regText(n, raw);
}
function applyAttr(el, a) {
  const v = el.getAttribute(a);
  if (!v || !hasVi(v)) return;
  const tr = lookup(normWs(v));
  if (tr == null) return;
  el.setAttribute(a, tr);
  regAttr(el, a, v);
}
function applyInline(el) {
  if (applyHtml(el)) return;
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 3) applyText(c);
    else if (c.nodeType === 1 && !skipEl(c) && hasVi(c.textContent)) applyInline(c);
  }
}
function walkTr(el) {
  if (skipEl(el)) return;
  if (isInlineOnly(el)) {
    if (hasVi(el.textContent)) applyInline(el);
    return;
  }
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 3) applyText(c);
    else if (c.nodeType === 1) walkTr(c);
  }
}
function translateTree(root) {
  if (!root || root.nodeType !== 1 || skipEl(root) || root.closest('[translate="no"]')) return;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (skipEl(el)) continue;
    for (const a of I_ATTRS) if (el.hasAttribute(a)) applyAttr(el, a);
  }
  walkTr(root);
}
function containerOf(node) {
  let e = node.nodeType === 3 ? node.parentElement : node;
  while (e && e !== document.body && I_INLINE.has(tg(e)) && e.parentElement) e = e.parentElement;
  return e;
}
/* JS render lại nội dung (toast, thẻ gói, link...) -> tự dịch ngay khi đang ở EN/ZH */
const OBS = new MutationObserver(recs => {
  if (lang === 'vi') return;
  const roots = new Set(), attrs = [];
  for (const r of recs) {
    if (r.type === 'attributes') {
      attrs.push([r.target, r.attributeName]);
      continue;
    }
    if (!r.target.isConnected) continue;
    const c = containerOf(r.target);
    if (c) roots.add(c);
  }
  for (const [el, a] of attrs) applyAttr(el, a);
  for (const c of roots) translateTree(c);
  OBS.takeRecords();
});
function applyLang(L) {
  restoreAll();
  document.documentElement.lang = L === 'zh' ? 'zh-CN' : L;
  const baseTitle = currentRouteTitleVi || TITLE_VI;
  document.title = baseTitle;
  if (L !== 'vi') {
    translateTree(document.body);
    const t = lookup(normWs(baseTitle));
    if (t != null) document.title = t;
  }
  OBS.takeRecords();
}
async function applyLangSafe(val) {
  if (val !== 'vi') {
    await TR_READY;
    if (!Object.keys(TR[val] || {}).length) await fetchTR();
  }
  if (val !== lang) return;
  applyLang(val);
  if (val !== 'vi' && typeof oCache !== 'undefined' && oCache) updatePortalInfo(oCache);
}
OBS.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: I_ATTRS
});
/* ===== HẾT I18N RUNTIME ===== */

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
    const label = String(it.name || it[3] || (ic === 'IMG' ? 'Netflix' : 'Ứng dụng hỗ trợ')).trim();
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
let curGuide = 'android', curGuideSlug = '';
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
const dAlign = b => b.dal === 'l' ? 'left' : b.dal === 'r' ? 'right' : 'center';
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
  if (bd) bd.innerHTML = `<img src="${m.flag}" class="w-5 h-3.5 object-cover rounded-[2px] shadow-sm"><span>${m.full}</span><i class="fas fa-chevron-down text-[10px] opacity-70 ml-0.5"></i>`;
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
  return `<div class="p-3 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-400 text-center text-xs">Video chưa sẵn sàng</div>`;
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
  d.innerHTML = `<button type="button" title="Đóng ảnh" class="fixed top-4 right-4 z-[99960] w-10 h-10 rounded-full bg-slate-900/80 hover:bg-red-600 text-white border-2 border-white/30 flex items-center justify-center text-lg font-bold shadow-lg transition"><i class="fas fa-xmark"></i></button><img src="${esc(u)}" class="max-w-[92vw] max-h-[88vh] rounded-xl shadow-2xl object-contain" onclick="event.stopPropagation()">`;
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
      const noteIcon = theme === 'red' ? '⛔ CHÚ Ý:' : theme === 'blue' ? '💡 HƯỚNG DẪN:' : theme === 'purple' ? '✨ GHI CHÚ:' : theme === 'green' ? '✔ MẸO HAY:' : '⚠️ LƯU Ý:';
      h += `<div id="${aid}" class="my-3 scroll-mt-24 text-${al}"><div class="inline-block max-w-full ${themeStyles[theme] || themeStyles.amber} border border-l-4 px-4 py-2.5 rounded-xl text-left shadow-sm"><p class="m-0 leading-relaxed ${txtCls}"><b>${noteIcon}</b> ${bText(b)}</p></div></div>`;
    }
    else if (b.t === 'toc') {
      const items = bl.map((x, i) => ({ x, i })).filter(o => o.x.t === 'header' || o.x.t === 'sub');
      const listHtml = items.map(o => `<a href="#g-${esc(g)}-${o.i}" data-guide-action="scroll" data-guide-id="g-${esc(g)}-${o.i}" class="block cursor-pointer py-1 text-sm hover:text-indigo-500 dark:hover:text-white transition ${o.x.t === 'sub' ? 'pl-4 text-slate-600 dark:text-zinc-300 font-semibold' : 'text-indigo-800 dark:text-white font-extrabold'}"><i class="fas fa-angle-right mr-1.5 text-indigo-400"></i>${esc(o.x.x)}</a>`).join('') || '<span class="text-xs text-slate-400">Chưa có mục nào</span>';
      h += buildQuickTocCard(b.x || 'Xem nhanh', listHtml);
    }
    else if (b.t === 'btn') {
      const mt = Number(b.mt ?? 12), mb = Number(b.mb ?? 12), ml = Number(b.ml ?? 0), mr = Number(b.mr ?? 0);
      h += `<div id="${aid}" class="scroll-mt-24 text-${al}" style="margin:${mt}px ${mr}px ${mb}px ${ml}px"><a href="${esc(safeUrl(b.u))}" target="_blank" rel="noopener" class="inline-block bg-gradient-to-br from-purple-500 to-indigo-600 text-white px-6 py-3 rounded-xl font-bold shadow-md hover:scale-105 transition"><i class="fas fa-download mr-2"></i>${esc(b.x||'TẢI VỀ')}</a></div>`;
    }
    else if (b.t === 'img') {
      // Ảnh luôn căn giữa màn hình, có caption bên dưới, click là zoom to, click cái nữa là đóng
      h += `<div id="${aid}" class="my-4 scroll-mt-24 text-center">
     <div class="inline-block max-w-full">
       <img src="${esc(safeUrl(b.u))}" referrerpolicy="no-referrer" loading="lazy" title="Bấm để phóng to ảnh" class="max-h-[380px] w-auto max-w-full object-contain rounded-2xl border border-slate-200 dark:border-slate-700 shadow-md cursor-zoom-in transition-transform duration-200 hover:scale-[1.01] mx-auto" />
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
      h += `<div class="my-2 text-${al}"><a ${ti>=0?`href="#g-${esc(g)}-${ti}" data-guide-action="scroll" data-guide-id="g-${esc(g)}-${ti}"`:''} class="word-link text-base ${ti>=0?'cursor-pointer':'cursor-not-allowed opacity-50'}">${esc(b.x||'Liên kết nhanh')}</a></div>`;
    }
    else if (b.t === 'qtab') {
      h += `<div class="my-2 text-${al}"><a href="#" data-guide-action="gototab" data-guide-tab="${esc(b.tab||'')}" data-guide-art="${esc(b.art||'')}" data-guide-target="${esc(b.target||'')}" class="word-link text-base cursor-pointer">${esc(b.x||'Chuyển tab')}</a></div>`;
    }
    else if (b.t === 'qart') {
      h += `<div class="my-2 text-${al}"><a href="#" data-guide-action="gotoart" data-guide-tab="${esc(b.tab||'')}" data-guide-art="${esc(b.art||'')}" class="word-link text-base cursor-pointer">${esc(b.x||'Mở bài viết')}</a></div>`;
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

    html += `<div class="mb-8 last:mb-0 scroll-mt-24" id="guide-cat-${esc(tab.id)}">
      <h3 class="text-lg font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
        ${tab.img ? `<img src="${esc(safeUrl(tab.img))}" alt="${esc(tab.name || 'Icon')}" width="20" height="20" loading="lazy" class="w-5 h-5 rounded object-contain">` : `<i class="${esc(tab.ic || 'fas fa-book')} ${esc(tab.col || 'text-indigo-500')}" aria-hidden="true"></i>`}
        ${esc(tab.name)}
      </h3>
      <div class="flex flex-col gap-3">
        ${arts.map(a => {
          const timeStr = a.updated ? new Date(a.updated).toLocaleDateString('vi-VN') + ' ' + new Date(a.updated).toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'}) : 'Mới';
          const sl = a.slug || toSlug(a.name || 'bai-viet');
          const artHref = `${appRoutes.guide}/${encodeURIComponent(tab.id)}/${encodeURIComponent(sl)}`;
          return `
          <a href="${esc(artHref)}" onclick="event.preventDefault();openGuideArticle('${esc(tab.id)}', '${esc(sl)}')" class="cursor-pointer bg-white dark:bg-[#0a0a0a] border-2 border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-2xl p-4 flex items-center justify-between gap-3 transition-transform duration-300 hover:-translate-y-1 shadow-sm">
            <div class="min-w-0">
              <div class="font-extrabold text-sm md:text-base text-slate-800 dark:text-white break-words leading-snug">${esc(a.name || 'Bài viết')}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Được viết bởi: ${esc(a.author || "Admin")} · Cập nhật lần cuối: ${timeStr}</div>
            </div>
            <i class="fas fa-chevron-right text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true"></i>
          </a>
          `;
        }).join('')}
      </div>
    </div>`;
  });
  container.dataset.clientRendered = '1';
  container.innerHTML = html || i18n[lang].guide_empty;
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
  $('guideDetailTitle').innerText = art.name || 'Bài viết';
  const excerpt = typeof extractGuideExcerpt === 'function' ? extractGuideExcerpt(art, 150) : '';
  const artTitle = `${art.name || 'Hướng dẫn cài đặt'} – Hướng dẫn VPNTrinhHg`;
  const artDesc = excerpt || `Hướng dẫn chi tiết ${art.name || 'cài đặt VPNTrinhHg'} cho ${curGuide || 'thiết bị'} nhanh chóng, dễ hiểu.`;
  const artCanonical = `${appRoutes.guide}/${curGuide}/${curGuideSlug}`;
  updatePageSeoMeta({
    title: artTitle,
    description: artDesc,
    canonicalPath: artCanonical,
    robots: oCache ? 'noindex, nofollow' : 'index, follow',
    ogType: 'article'
  });
  const timeStr = art.updated ? new Date(art.updated).toLocaleDateString('vi-VN') + ' ' + new Date(art.updated).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : 'Mới';
  $('guideDetailMeta').innerText = `Được viết bởi: ${art.author || "Admin"} · Cập nhật lần cuối: ${timeStr}`;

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

  let mainBody = (typeof art.html === 'string' && art.html.trim() !== '') ? renderRichGuideHtml(art.html, art.showToc !== false, `${foundTab}-${curGuideSlug}`) : (art.blocks && art.blocks.length ? renderBlocks(art.blocks, `${foundTab}-${curGuideSlug}`) : i18n[lang].guide_empty);

  // 1. Render FAQ riêng của bài viết (hiển thị khi có câu hỏi và showFaqs không bị tắt)
  let faqBlockHtml = '';
  const hasFaqs = Array.isArray(art.faqs) && art.faqs.some(f => (f.q && f.q.trim()) || (f.a && f.a.trim()));
  if (hasFaqs && art.showFaqs !== false) {
    const validFaqs = art.faqs.filter(f => (f.q && f.q.trim()) || (f.a && f.a.trim()));
    faqBlockHtml = `
      <div class="mt-8 pt-6 border-t border-slate-200 dark:border-white/10">
        <h3 class="text-base font-extrabold text-slate-800 dark:text-white mb-3 flex items-center gap-2">
          <i class="fas fa-circle-question text-indigo-500"></i>Câu hỏi thường gặp về bài viết này
        </h3>
        <div class="space-y-2">
          ${validFaqs.map(f => `
            <details class="bg-slate-50 dark:bg-black/50 border border-slate-200 dark:border-white/10 rounded-xl p-3.5 group cursor-pointer">
              <summary class="font-bold text-xs md:text-sm text-indigo-700 dark:text-indigo-300 flex justify-between items-center select-none">
                <span>${esc(f.q)}</span>
                <i class="fas fa-chevron-down text-slate-400 group-open:rotate-180 transition-transform"></i>
              </summary>
              <p class="text-xs text-slate-600 dark:text-slate-300 mt-2 font-medium leading-relaxed">${esc(f.a)}</p>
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
    const otherEntries = tabs.flatMap(t => guideArts(t.id).map(item => ({ item, tabName: t.name }))).filter(({ item }) => {
      const curSlug = String(item.slug || toSlug(item.name)).toLowerCase();
      return art.relatedArts.some(r => String(toSlug(r)).toLowerCase() === curSlug);
    });
    if (otherEntries.length) {
      relBlockHtml = buildRelatedArticlesHtml(otherEntries);
    }
  }

  $('guideText').innerHTML = mainBody + faqBlockHtml + relBlockHtml;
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
        <span>Bài viết khác có thể bạn quan tâm:</span>
      </h4>
      <div class="flex flex-col gap-3">
        ${entries.map(({ item, tabName }) => {
          const slug = item.slug || toSlug(item.name);
          const excerpt = extractGuideExcerpt(item, 155);
          return `
            <div role="button" tabindex="0" data-guide-action="openart" data-guide-slug="${esc(slug)}" class="group cursor-pointer bg-slate-50/90 dark:bg-[#111217] border border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-2xl p-4 flex items-center justify-between gap-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md shadow-xs">
              <div class="min-w-0 flex-1 space-y-1">
                ${tabName ? `<div class="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">${esc(tabName)}</div>` : ''}
                <div class="text-sm md:text-[15px] font-extrabold text-slate-800 dark:text-white leading-snug break-words group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">${esc(item.name || item.slug)}</div>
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
  return `<div class="guide-toc-box bg-[#f8faff] dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 rounded-2xl p-4 md:p-5 mb-5 shadow-sm"><div class="flex items-center justify-between gap-2"><div class="flex items-center gap-2 min-w-0"><i class="fas fa-list-ul text-indigo-600 text-sm shrink-0"></i><span class="font-extrabold text-indigo-700 dark:text-white text-sm md:text-base truncate">${esc(title || 'Xem nhanh')}</span></div><button type="button" data-guide-action="toggle-toc" aria-expanded="true" aria-label="Thu gọn hoặc mở rộng mục lục" title="Thu gọn / Mở rộng mục lục" class="guide-toc-toggle w-7 h-7 min-h-[28px] rounded-lg flex items-center justify-center text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10 transition shrink-0"><i class="fas fa-chevron-up text-xs guide-toc-chevron transition-transform duration-200" aria-hidden="true"></i></button></div><div class="guide-toc-body flex flex-col gap-2 mt-3">${itemsHtml}</div></div>`;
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
    tocHtml = buildQuickTocCard('Xem nhanh', itemsHtml);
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
    const devLabel = dev ? String(dev).toUpperCase() : 'đa thiết bị';
    const guideCanonical = dev ? `${appRoutes.guide}/${encodeURIComponent(dev)}` : appRoutes.guide;
    updatePageSeoMeta({
      title: dev ? `Hướng dẫn cài đặt VPN cho ${devLabel} – VPNTrinhHg` : 'Hướng dẫn cài đặt VPN iOS, Android, Windows, macOS – VPNTrinhHg',
      description: `Hướng dẫn cài đặt và nhập Link Sub VPNTrinhHg cho ${devLabel} qua Shadowrocket, Hiddify, FlClash, Karing, v2rayN chỉ trong 2 phút.`,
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
            tag1: (p.tag1On !== undefined ? (p.tag1On && p.tag1) : p.tag1) ? { vi: p.tag1, en: p.tag1, zh: p.tag1 } : null,
            tag: (p.tag1On !== undefined ? (p.tag1On && p.tag1) : p.tag1) ? { vi: p.tag1, en: p.tag1, zh: p.tag1 } : null,
            tag2: (p.tag2On !== undefined ? (p.tag2On && p.tag2) : p.tag2) ? { vi: p.tag2, en: p.tag2, zh: p.tag2 } : null,
            tag3: (p.tag3On !== undefined ? (p.tag3On && p.tag3) : p.tag3) ? { vi: p.tag3, en: p.tag3, zh: p.tag3 } : null,
            tag4: (p.tag4On !== undefined ? (p.tag4On && p.tag4) : p.tag4) ? { vi: p.tag4, en: p.tag4, zh: p.tag4 } : null,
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
      renderTopNoticeBar(cfgCache.headerDrawer || (cfgCache.settings && cfgCache.settings.headerDrawer));
      if (oCache && !isSwitchingPortalOrder && $('view-portal')?.classList.contains('active')) {
        let portalCfgChanged = false;
        if (cfgCache.oneClickImportEnabled !== undefined && oCache.oneClickImportEnabled !== cfgCache.oneClickImportEnabled) {
          oCache.oneClickImportEnabled = cfgCache.oneClickImportEnabled;
          portalCfgChanged = true;
        }
        if (cfgCache.showSubLinkInput !== undefined && oCache.showSubLinkInput !== cfgCache.showSubLinkInput) {
          oCache.showSubLinkInput = cfgCache.showSubLinkInput;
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
function renderDynamicFooter(ft) {
  ft = ft || {};
  try {
    localStorage.setItem('vpn_footer_cache', JSON.stringify(ft));
  } catch (e) {}
  const showFull = ft.showFullFooter !== false;
  const footerEl = $('footerArea');
  const fullColsWrap = $('footerFullColsWrap');
  if (fullColsWrap) fullColsWrap.classList.toggle('hidden', !showFull);
  if (footerEl) {
    footerEl.classList.toggle('footer-compact', !showFull);
    footerEl.classList.toggle('pt-8', showFull);
    footerEl.classList.toggle('pb-4', showFull);
    footerEl.classList.toggle('pt-3', !showFull);
    footerEl.classList.toggle('pb-3', !showFull);
  }
  const wrap = $('footerDynCols');
  if (wrap) {
    let colsHtml = footerColsOf(ft).filter(c => c && Array.isArray(c.links) && c.links.length).map(c => `<div class="space-y-2"><div class="font-extrabold text-sm text-slate-800 dark:text-white uppercase tracking-wider">${esc(c.title||'')}</div><ul class="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">${c.links.map(l=>{
        const raw=String(l.url||''), rel=toRelativeAppUrl(raw), ext=/^https?:\/\//i.test(rel);
        const hrefVal = ext ? rel : (rel.startsWith('modal:') ? `${appRoutes.policy}/${rel.slice(6) || 'terms'}` : (rel || '/'));
        return `<li><a href="${esc(hrefVal)}" ${ext?'target="_blank" rel="noopener noreferrer"':''} data-u="${esc(raw)}" onclick="return footerLinkClick(event,this)" class="hover:text-indigo-600 transition flex items-center gap-1.5 text-left"><span>›</span> ${esc(l.title||'')}</a></li>`;
      }).join('')}</ul></div>`).join('');

    // Đưa danh sách Web dự phòng thành cột danh mục liên kết thứ 4 trong footer
    if (Array.isArray(ft.backups)) {
      const bl = ft.backups.filter(b => b && b.url);
      if (bl.length) {
        colsHtml += `<div class="space-y-2"><div class="font-extrabold text-sm text-slate-800 dark:text-white uppercase tracking-wider">Web dự phòng</div><ul class="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">${bl.map(b=>`<li><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer nofollow" class="hover:text-indigo-600 transition flex items-center gap-1.5 text-left"><span>›</span> ${esc(b.name||b.url)}</a></li>`).join('')}</ul></div>`;
      }
    }
    wrap.innerHTML = colsHtml;
  }
  const bc = $('footerBackupsContainer');
  if (bc) bc.style.display = 'none';
}

let topNoticeDetailOpen = false;
let topHeaderObserverBound = false;

function syncTopHeaderSpacer() {
  const hdr = $('siteTopHeader');
  const sp = $('topHeaderSpacer');
  if (!hdr || !sp) return;
  const h = hdr.offsetHeight;
  if (h > 0) sp.style.height = h + 'px';
}

function getTopNoticeSig(cfg) {
  const t = String(cfg?.title || '').trim();
  const m = String(cfg?.text || '').trim();
  const tp = String(cfg?.type || 'promo');
  return 'top_notice_closed_' + tp + '_' + t.slice(0, 40) + '_' + m.slice(0, 60);
}

function dismissTopNoticeBar() {
  const cfg = (cfgCache && (cfgCache.headerDrawer || (cfgCache.settings && cfgCache.settings.headerDrawer))) || {};
  try {
    sessionStorage.setItem(getTopNoticeSig(cfg), '1');
  } catch (e) {}
  topNoticeDetailOpen = false;
  $('topNoticeBar')?.classList.add('hidden');
  $('topNoticeDetail')?.classList.add('hidden');
  syncTopHeaderSpacer();
}

function toggleTopNoticeDetail() {
  const det = $('topNoticeDetail');
  const btn = $('topNoticeExpandBtn');
  if (!det) return;
  topNoticeDetailOpen = !topNoticeDetailOpen;
  det.classList.toggle('hidden', !topNoticeDetailOpen);
  if (btn) {
    btn.setAttribute('aria-expanded', topNoticeDetailOpen ? 'true' : 'false');
    btn.textContent = topNoticeDetailOpen ? 'Thu gọn' : 'Chi tiết';
  }
  requestAnimationFrame(syncTopHeaderSpacer);
}

function renderTopNoticeBar(noticeCfg) {
  const bar = $('topNoticeBar');
  if (!bar) return;

  if (!topHeaderObserverBound && typeof ResizeObserver !== 'undefined' && $('siteTopHeader')) {
    topHeaderObserverBound = true;
    new ResizeObserver(syncTopHeaderSpacer).observe($('siteTopHeader'));
  }

  const cfg = noticeCfg || (cfgCache && (cfgCache.headerDrawer || (cfgCache.settings && cfgCache.settings.headerDrawer))) || {};
  const title = String(cfg.title || '').trim();
  const text = String(cfg.text || '').trim();
  let dismissed = false;
  try {
    dismissed = sessionStorage.getItem(getTopNoticeSig(cfg)) === '1';
  } catch (e) {}

  if (!cfg.enabled || (!title && !text) || dismissed) {
    bar.classList.add('hidden');
    syncTopHeaderSpacer();
    return;
  }

  if (cfg.endTime) {
    const endT = new Date(cfg.endTime).getTime();
    if (!isNaN(endT) && Date.now() > endT) {
      bar.classList.add('hidden');
      syncTopHeaderSpacer();
      return;
    }
  }

  const type = cfg.type === 'warning' || cfg.type === 'info' ? cfg.type : 'promo';
  const palette = {
    promo: {
      bar: 'bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 text-white border-indigo-400/30',
      badge: 'bg-white/20 text-white border border-white/25',
      icon: 'fas fa-bolt text-[9px]',
      label: 'Ưu đãi',
      cta: 'bg-white text-indigo-700 hover:bg-indigo-50 shadow-xs'
    },
    info: {
      bar: 'bg-indigo-50/95 dark:bg-[#0d1124]/95 text-indigo-950 dark:text-indigo-100 border-indigo-200/80 dark:border-white/10 backdrop-blur-md',
      badge: 'bg-indigo-600 text-white',
      icon: 'fas fa-circle-info text-[9px]',
      label: 'Thông báo',
      cta: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs'
    },
    warning: {
      bar: 'bg-amber-50/95 dark:bg-amber-950/95 text-amber-950 dark:text-amber-100 border-amber-200/80 dark:border-amber-700/40 backdrop-blur-md',
      badge: 'bg-amber-500 text-white',
      icon: 'fas fa-triangle-exclamation text-[9px]',
      label: 'Lưu ý',
      cta: 'bg-amber-600 text-white hover:bg-amber-700 shadow-xs'
    }
  }[type];

  bar.className = `w-full border-b transition-colors duration-200 ${palette.bar}`;
  const badgeEl = $('topNoticeBadge');
  const badgeIcon = $('topNoticeBadgeIcon');
  const badgeLabel = $('topNoticeBadgeLabel');
  const headlineEl = $('topNoticeHeadline');
  const detailEl = $('topNoticeDetail');
  const expandBtn = $('topNoticeExpandBtn');
  const ctaEl = $('topNoticeCta');
  const ctaTextEl = $('topNoticeCtaText');
  const closeBtn = $('topNoticeCloseBtn');

  if (badgeEl) badgeEl.className = `inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${palette.badge}`;
  if (badgeIcon) badgeIcon.className = palette.icon;
  if (badgeLabel) badgeLabel.textContent = palette.label;

  const hasSeparateDetail = !!(title && text && title !== text);
  if (headlineEl) headlineEl.textContent = title || text;
  if (detailEl) {
    detailEl.textContent = hasSeparateDetail ? text : '';
    if (!hasSeparateDetail) {
      topNoticeDetailOpen = false;
      detailEl.classList.add('hidden');
    } else {
      detailEl.classList.toggle('hidden', !topNoticeDetailOpen);
    }
  }
  if (expandBtn) {
    expandBtn.classList.toggle('hidden', !hasSeparateDetail);
    expandBtn.setAttribute('aria-expanded', topNoticeDetailOpen ? 'true' : 'false');
    expandBtn.textContent = topNoticeDetailOpen ? 'Thu gọn' : 'Chi tiết';
  }

  const hasCta = cfg.showCta !== false && String(cfg.btnText || '').trim() !== '';
  if (ctaEl) {
    if (hasCta) {
      const rawLink = String(cfg.link || '#packages').trim() || '#packages';
      ctaEl.className = `inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap transition active:scale-95 ${palette.cta}`;
      if (ctaTextEl) ctaTextEl.textContent = cfg.btnText.trim();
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
    } else {
      ctaEl.className = 'hidden';
    }
  }

  if (closeBtn) closeBtn.classList.toggle('hidden', cfg.closeable === false);
  bar.classList.remove('hidden');
  requestAnimationFrame(syncTopHeaderSpacer);
}
window.addEventListener('resize', syncTopHeaderSpacer);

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
    requestAnimationFrame(() => {
      window.scrollTo({ top: targetPos, behavior: 'instant' });
      setTimeout(() => {
        isRestoringScroll = false;
      }, 60);
    });
  } else {
    isRestoringScroll = false;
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
    const r = co.getBoundingClientRect();
    if (r.top < window.innerHeight - 60 && r.bottom > 100) inCheckout = true;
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

function restoreIndexScroll() {
  applyRouteScroll(curActiveRouteKey, false);
}

async function changeLanguage(val) {
  const nextLang = ['vi', 'en', 'zh'].includes(val) ? val : 'vi';
  const cy = window.scrollY;
  lang = nextLang;
  try {
    localStorage.setItem('vpn_lang', nextLang);
  } catch (e) {}
  if ($('langSelectMobile')) $('langSelectMobile').value = nextLang;
  if ($('langSelectDesktop')) $('langSelectDesktop').value = nextLang;
  paintLangButtons(nextLang);
  document.querySelectorAll('[data-i18n]').forEach(el => el.innerHTML = i18n[lang][el.getAttribute('data-i18n')] || el.innerHTML);
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => el.placeholder = i18n[lang][el.getAttribute('data-i18n-placeholder')] || el.placeholder);
  renderPackages(currentPackageFilter || 'all');
  if (cfgCache && cfgCache.footer && typeof cfgCache.footer === 'object') {
    renderDynamicFooter(cfgCache.footer);
  }
  const coEl = $('checkoutSection');
  if (coEl && !coEl.classList.contains('hidden') && currentPackage) {
    const rawPkg = pkgs.find(p => p.id === currentPackage.id) || currentPackage;
    renderCheckoutPackageSummary(rawPkg, currentPackage);
    calculateTotal();
  }
  if ($('pendingWaitText')) $('pendingWaitText').innerText = i18n[lang].pending_wait;
  if ($('pendingTimeoutTitle')) $('pendingTimeoutTitle').innerText = i18n[lang].pending_timeout;
  if ($('pendingTimeoutDesc')) $('pendingTimeoutDesc').innerText = i18n[lang].pending_timeout_desc;
  if ($('pendingSupportText')) $('pendingSupportText').innerText = i18n[lang].pending_support_text;
  if ($('pendingZaloBtnTxt')) $('pendingZaloBtnTxt').innerText = i18n[lang].pending_zalo_btn;
  if ($('securityAlertTitle')) $('securityAlertTitle').innerText = i18n[lang].security_alert;
  if ($('securityAlertDesc')) $('securityAlertDesc').innerHTML = i18n[lang].security_desc;
  if (oCache) updatePortalInfo(oCache);
  window.scrollTo(0, cy);
  await applyLangSafe(nextLang);
  const coElAfter = $('checkoutSection');
  if (coElAfter && !coElAfter.classList.contains('hidden') && currentPackage) {
    const rawPkg = pkgs.find(p => p.id === currentPackage.id) || currentPackage;
    renderCheckoutPackageSummary(rawPkg, currentPackage);
    calculateTotal();
  }
  if (nextLang !== 'vi') {
    const phFallback = {
      en: { search_placeholder: 'Enter Order ID (DH...)...', btn_install_app: 'Install App' },
      zh: { search_placeholder: '输入订单号 (DH...)...', btn_install_app: '安装应用' }
    }[nextLang];
    if (phFallback) {
      const li = $('loginInput');
      if (li && hasVi(li.placeholder)) li.placeholder = phFallback.search_placeholder;
      const pwaSpan = document.querySelector('#pwaHeaderBtnDesktop [data-i18n="btn_install_app"]');
      if (pwaSpan && hasVi(pwaSpan.textContent)) pwaSpan.textContent = phFallback.btn_install_app;
    }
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
        <span>${esc(item.q || '')}</span>
        <span class="transition group-open:rotate-180 text-slate-400 dark:text-slate-500"><i class="fas fa-chevron-down"></i></span>
      </summary>
      <div class="px-4 pb-4 md:px-5 md:pb-5">
        <p class="text-slate-600 dark:text-slate-200 text-xs font-medium leading-relaxed">${esc(item.a || '')}</p>
      </div>
    </details>
  `).join('');
}

function renderDynamicFaqs(list) {
  const data = Array.isArray(list) && list.length ? list : DEFAULT_FAQS_STATIC;
  const html = buildFaqHtmlList(data);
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
  if (!pkg || pkg.time === 'lifetime') return { baseDays: 0, bonusDays: 0, totalDays: 0, expText: 'Vĩnh viễn' };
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
  const l = i18n[lang], p = pkg[lang] || pkg.vi;
  const pkgDisplayName = resolvePkgDisplayName(pkg, lang);
  const pkgDataDisplay = formatPkgDataLabel(pkg.data || '', lang);

  let displayTime = pkg.time === 'lifetime'
    ? tx('Vĩnh viễn')
    : `${pkg.time} ${lang === 'en' ? (Number(pkg.time) > 1 ? 'Months' : 'Month') : tx('Tháng')}`;
  if ((pkg.category || []).includes('usage') && !pkg.isCustom) displayTime = tx('Vĩnh viễn');

  let devText = '';
  const devRaw = String(pkg.dev ?? '').trim();
  if (devRaw.toLowerCase().includes('unlimited') || devRaw.toLowerCase().includes('không giới hạn')) {
    devText = tx('Không giới hạn thiết bị');
  } else if (devRaw.toLowerCase() === 'custom' || devRaw.toLowerCase().includes('tùy chọn')) {
    devText = tx('Tùy chọn');
  } else {
    const devNum = devRaw.replace(/\D/g, '');
    devText = devNum
      ? `${devNum} ${lang === 'en' ? (Number(devNum) > 1 ? 'Devices' : 'Device') : tx('Thiết bị')}`
      : tx(devRaw);
  }

  const isDisabled = isUpgradeMode && (pkg.vnd <= baseOrderPriceVnd || (oCache && pkg.id === oCache.pkgId)) && !pkg.isCustom;

  let realPriceDisplay = formatPkgDisplayPrice(pkg, true);

  // Nút hành động đăng ký / liên hệ
  const btn = isDisabled ? `<button disabled class="w-full bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500 font-bold py-3 rounded-xl text-sm cursor-not-allowed">Không khả dụng</button>` : pkg.isCustom ? `<a href="#footerArea" class="w-full block text-center bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 font-bold py-3 rounded-xl text-sm hover:bg-red-600 hover:text-white transition">Liên hệ Admin</a>` : `<button onclick="openCheckout('${pkg.id}')" class="w-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-bold py-3 rounded-xl text-sm hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-500 dark:hover:text-white dark:hover:shadow-[0_0_15px_rgba(99,102,241,0.5)] transition">Đăng ký Gói Này</button>`;

  // Bố cục các Tag góc thẻ: Góc Trái và Góc Phải độc lập
  const leftBadges = [pkg.tag2 ? `<span class="bg-blue-500 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(pkg.tag2[lang] || pkg.tag2.vi || pkg.tag2)}</span>` : '', pkg.tag4 ? `<span class="bg-purple-600 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(pkg.tag4[lang] || pkg.tag4.vi || pkg.tag4)}</span>` : ''].filter(Boolean).join('');

  const rightBadges = [pkg.tag1 ? `<span class="bg-red-500 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(pkg.tag1[lang] || pkg.tag1.vi || pkg.tag1)}</span>` : '', pkg.tag3 ? `<span class="bg-amber-500 text-white text-[10px] px-2.5 py-0.5 rounded-full font-black shadow-sm">${esc(pkg.tag3[lang] || pkg.tag3.vi || pkg.tag3)}</span>` : ''].filter(Boolean).join('');

  const hasCornerBadges = leftBadges || rightBadges;

  // Badge Flash Sale: Hiệu ứng heartbeat xung quanh, không nhấp nháy mờ rõ
  const flashSaleBadge = pkg.isFlashSale ? `<div class="inline-flex items-center gap-1 bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 text-white font-black text-[10px] md:text-[11px] px-2.5 py-0.5 rounded-full shadow-md btn-heartbeat shrink-0"><i class="fas fa-bolt text-[9px] text-yellow-300" aria-hidden="true"></i><span>${esc(pkg.flashSaleTitle || 'Flash Sale')} -${pkg.flashSalePercent}%</span></div>` : '';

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
  const promoStickerBadge = promoStickerText ? `<div class="inline-flex items-center gap-1 bg-gradient-to-r from-rose-500 to-pink-500 text-white font-black text-[10px] md:text-[11px] px-2.5 py-0.5 rounded-full shadow-sm shrink-0"><i class="fas fa-gift text-[9px]" aria-hidden="true"></i><span>${esc(promoStickerText)}</span></div>` : '';

  const inlineBadges = (flashSaleBadge || promoStickerBadge) ? `<div class="flex items-center gap-1.5 flex-wrap justify-end mb-1">${flashSaleBadge}${promoStickerBadge}</div>` : '';

  let originalPriceDisplay = '';
  if (pkg.isFlashSale) {
    if (lang === 'zh' || lang === 'en') {
      originalPriceDisplay = `<span class="text-xs md:text-sm font-semibold line-through text-slate-400 dark:text-slate-500 ml-2">¥${rawPkg.cny || 0}</span>`;
    } else {
      originalPriceDisplay = `<span class="text-xs md:text-sm font-semibold line-through text-slate-400 dark:text-slate-500 ml-2">${Number(rawPkg.vnd || 0).toLocaleString('en-US')} VND</span>`;
    }
  }

  const priceHTML = pkg.isCustom ? `<div class="text-xl font-black text-red-600 dark:text-red-400 mb-4 border-b border-slate-100 dark:border-white/10 pb-4 mt-2">${p.price || ''}</div>` : `<div class="mb-4 border-b border-slate-100 dark:border-white/10 pb-3 mt-1.5 flex flex-wrap items-baseline"><span class="text-2xl md:text-3xl font-black text-indigo-600 dark:text-white price-glow">${realPriceDisplay}</span>${originalPriceDisplay}</div>`;

  // Chữ hiển thị cạnh thời hạn: Ưu tiên Gift Rule
  const fmtBonusDays = d => `(+${d} ${lang === 'en' ? (Number(d) === 1 ? 'day' : 'days') : lang === 'zh' ? '天' : 'ngày'})`;
  let bonusLabel = '';
  if (matchedGift) {
    if (matchedGift.bonusText) {
      bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">(${esc(matchedGift.bonusText)})</span>`;
    } else if (Number(matchedGift.bonusDays) > 0) {
      bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">${fmtBonusDays(matchedGift.bonusDays)}</span>`;
    }
  } else if (pkg.bonus_text) {
    bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">(${esc(pkg.bonus_text)})</span>`;
  } else if (Number(pkg.bonus_days) > 0 && !pkg.promo_sticker) {
    bonusLabel = ` <span class="text-rose-500 dark:text-rose-400 font-extrabold text-xs">${fmtBonusDays(pkg.bonus_days)}</span>`;
  }

  const extraFeats = Array.isArray(pkg.features) && pkg.features.length ? pkg.features : ['Băng thông lên đến 3Gbps'];
  const featsHtml = extraFeats.map(f => `
   <li class="flex items-center gap-2">
     <i class="fas fa-check-circle text-green-500 shrink-0"></i>
     <span class="feat-text">${esc(tx(f))}</span>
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
         <span>Dung lượng:</span> <b class="dark:text-white font-black">${esc(pkgDataDisplay)}</b>
       </li>
       <li class="flex items-center gap-2">
         <i class="fas fa-check-circle text-green-500 shrink-0"></i>
         <span>Giới hạn thiết bị:</span> <b class="dark:text-white font-black">${esc(devText)}</b>
       </li>
       ${featsHtml}
     </ul>
   </div>
   ${btn}
 </div>`;
}

let currentPackageFilter = 'all';

function renderPackages(filter) {
  const nextFilter = filter || currentPackageFilter || 'all';
  currentPackageFilter = nextFilter;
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
  showToast(i18n[lang].select_higher, 'info');
}

function startRenew() {
  disableUpgradeMode();
  isRenewMode = true;
  switchPortalTab('p-store', true);
  showToast(i18n[lang].select_renew_pkg, 'info');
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
  $('checkoutTitle').innerText = isUpgradeMode ? i18n[lang].upgrade_confirm_title : (isRenewMode ? (i18n[lang].renew_confirm_title || 'Xác nhận gia hạn') : i18n[lang].checkout_title);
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
        name: `Link Sub #${eff.index} (Đơn ${oCache.id})`
      }];
      existingCustomerLinks = links;
      populateTargetLinks(links);
      lockSubDecisionUI('KEEP_EXISTING', isUpgradeMode ? 'Nâng cấp dung lượng trên cùng link sub hiện tại (Không đổi link)' : 'Gia hạn chính gói cước và link sub này trong portal (Tự động giữ link cũ)');
    } else {
      // Mặc định luôn hiện sẵn cả hai lựa chọn ở trạng thái KHÓA khi mới mở checkout
      lockSubDecisionUI('CREATE_NEW', 'Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.');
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
}

function renderDurationSelector(pkg) {
  const block = $('durationBlock');
  if (!block) return;

  // 1. Gói Vĩnh viễn (lifetime)
  if (pkg.time === 'lifetime') {
    block.innerHTML = `
   <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2">Thời hạn gói:</label>
   <div class="grid grid-cols-1 gap-2 text-center">
    <button type="button" id="dur-btn-1" class="dur-btn active !bg-indigo-600 !text-white font-bold py-2.5 rounded-xl text-sm shadow-md">
     <i class="fas fa-infinity mr-1.5"></i>Thời hạn: Vĩnh viễn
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
   <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2">Thời hạn gói:</label>
   <div class="grid grid-cols-1 gap-2 text-center">
    <button type="button" id="dur-btn-1" class="dur-btn active !bg-indigo-600 !text-white font-bold py-2.5 rounded-xl text-sm shadow-md">
     12 Tháng (1 Năm)
    </button>
   </div>
   <div id="priceCalculation" class="mt-3 text-sm font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/30 p-2.5 rounded-lg text-center"></div>
  `;
    currentDurationMode = 1;
    return;
  }

  // 3. Gói chu kỳ 3 tháng (ví dụ Combo)
  if (pkg.time === 3) {
    block.innerHTML = `
   <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2">Chọn chu kỳ thanh toán:</label>
   <div class="grid grid-cols-5 gap-1 sm:gap-2 text-center">
    <button type="button" onclick="selectDuration(1)" id="dur-btn-1" class="dur-btn min-w-0 px-0.5 active bg-indigo-600 text-white border border-indigo-600 font-bold py-2 rounded-lg text-xs md:text-sm">3T <span class="text-[9px] font-normal block sm:inline leading-tight">(x1)</span></button>
    <button type="button" onclick="selectDuration(2)" id="dur-btn-2" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">6T <span class="text-[9px] font-normal block sm:inline leading-tight">(x2)</span></button>
    <button type="button" onclick="selectDuration(3)" id="dur-btn-3" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">9T <span class="text-[9px] font-normal block sm:inline leading-tight">(x3)</span></button>
    <button type="button" onclick="selectDuration(4)" id="dur-btn-4" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">12T <span class="text-[9px] font-normal block sm:inline leading-tight">(x4)</span></button>
    <button type="button" onclick="selectDuration('custom')" id="dur-btn-custom" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs md:text-sm">XT <span class="text-[9px] font-normal block sm:inline leading-tight">(Tùy chọn)</span></button>
   </div>
   <div id="customDurWrap" class="hidden mt-3"><div class="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded-lg border border-indigo-100 dark:border-indigo-500/30"><label class="text-xs font-bold text-indigo-800 dark:text-indigo-300 whitespace-nowrap pl-1">Nhập số chu kỳ (mỗi chu kỳ 3 tháng):</label><input type="number" id="customDurInput" min="1" max="40" value="2" oninput="calculateTotal()" class="w-full p-2 text-sm border border-slate-300 dark:border-white/20 rounded outline-none font-bold bg-white dark:bg-black text-center text-slate-800 dark:text-white"></div></div>
   <div id="priceCalculation" class="mt-3 text-sm font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/30 p-2.5 rounded-lg text-center"></div>
  `;
    currentDurationMode = 1;
    return;
  }

  // 4. Gói 1 tháng thông thường (mặc định)
  block.innerHTML = `
  <label class="block font-bold text-xs text-slate-700 dark:text-slate-200 mb-2" data-i18n="choose_dur">Chọn thời gian:</label>
  <div class="grid grid-cols-5 gap-1.5 sm:gap-2 text-center">
    <button type="button" onclick="selectDuration(1)" id="dur-btn-1" class="dur-btn min-w-0 px-0.5 active bg-indigo-600 text-white border border-indigo-600 font-bold py-2 rounded-lg text-xs sm:text-sm">1 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">Tháng</span></button>
    <button type="button" onclick="selectDuration(3)" id="dur-btn-3" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">3 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">Tháng</span></button>
    <button type="button" onclick="selectDuration(6)" id="dur-btn-6" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">6 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">Tháng</span></button>
    <button type="button" onclick="selectDuration(12)" id="dur-btn-12" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">12 <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">Tháng</span></button>
    <button type="button" onclick="selectDuration('custom')" id="dur-btn-custom" class="dur-btn min-w-0 px-0.5 bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-zinc-300 font-bold py-2 rounded-lg text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/10">X <span class="block sm:inline text-[9px] font-normal leading-tight" data-i18n="month_lbl">Tháng</span></button>
  </div>
  <div id="customDurWrap" class="hidden mt-3"><div class="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded-lg border border-indigo-100 dark:border-indigo-500/30"><label class="text-xs font-bold text-indigo-800 dark:text-indigo-300 whitespace-nowrap pl-1" data-i18n="input_months">Nhập số tháng:</label><input type="number" id="customDurInput" min="1" max="120" value="2" oninput="calculateTotal()" class="w-full p-2 text-sm border border-slate-300 dark:border-white/20 rounded outline-none focus:border-indigo-500 font-bold bg-white dark:bg-black text-center text-slate-800 dark:text-white"></div></div>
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
      msg.textContent = 'Mã giảm giá không tồn tại hoặc đã bị tắt!';
      msg.className = 'mt-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1';
      msg.classList.remove('hidden');
    }
    showToast('Mã giảm giá không tồn tại!', 'error');
    calculateTotal();
    return;
  }

  const now = Date.now();
  if (c.startDate) {
    const sTs = parseVnDateLimit(c.startDate, false);
    if (!isNaN(sTs) && now < sTs) {
      currentAppliedCoupon = null;
      if (msg) {
        msg.textContent = 'Mã giảm giá chưa đến thời gian áp dụng!';
        msg.className = 'mt-1.5 text-[11px] font-bold text-amber-600 flex items-center gap-1';
        msg.classList.remove('hidden');
      }
      showToast('Mã giảm giá chưa đến thời gian áp dụng!', 'warn');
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
        msg.textContent = 'Mã giảm giá đã hết hạn sử dụng!';
        msg.className = 'mt-1.5 text-[11px] font-bold text-rose-600 flex items-center gap-1';
        msg.classList.remove('hidden');
      }
      showToast('Mã giảm giá đã hết hạn sử dụng!', 'warn');
      calculateTotal();
      return;
    }
  }
  const limit = Number(c.maxUsage || c.usageLimit) || 0;
  if (limit > 0 && Number(c.usedCount || 0) >= limit) {
    currentAppliedCoupon = null;
    if (msg) {
      msg.textContent = 'Mã giảm giá đã hết lượt sử dụng!';
      msg.className = 'mt-1.5 text-[11px] font-bold text-rose-600 flex items-center gap-1';
      msg.classList.remove('hidden');
    }
    showToast('Mã giảm giá đã hết lượt sử dụng!', 'warn');
    calculateTotal();
    return;
  }
  const baseVnd = currentPackage ? (Number(currentPackage.vnd || 0) * (currentMultiplier || 1)) : (currentTotalVnd || 0);
  const minSpend = Number(c.minSpend || c.minOrder) || 0;
  if (minSpend > 0 && baseVnd < minSpend) {
    currentAppliedCoupon = null;
    if (msg) {
      msg.textContent = `Đơn hàng tối thiểu phải từ ${minSpend.toLocaleString('en-US')}đ!`;
      msg.className = 'mt-1.5 text-[11px] font-bold text-amber-600 flex items-center gap-1';
      msg.classList.remove('hidden');
    }
    showToast(`Đơn hàng tối thiểu phải từ ${minSpend.toLocaleString('en-US')}đ!`, 'warn');
    calculateTotal();
    return;
  }

  currentAppliedCoupon = c;
  calculateTotal();
  if (msg) {
    const isPct = c.type === 'percent';
    const valText = isPct ? `${c.value}%` : `${c.value.toLocaleString('en-US')}đ`;
    msg.innerHTML = `<i class="fas fa-check-circle"></i>Đã áp dụng mã <b>${esc(c.code)}</b>: Giảm ${valText}!`;
    msg.className = 'mt-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1';
    msg.classList.remove('hidden');
  }
  showToast(`Áp dụng mã ${c.code} thành công!`);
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
    if (upNote) upNote.innerHTML = `Đơn giá nâng cấp: <b>${noteStr} / Tháng</b>`;
    if (pCalc) pCalc.textContent = `Thanh toán chênh lệch (${currentMultiplier} tháng): ${calcStr}`;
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
    const durT = lang === 'en'
      ? { total: 'Total:', day: 'days', bonus: 'bonus days', couponPaid: 'Payable:' }
      : (lang === 'zh'
        ? { total: '总计：', day: '天', bonus: '天赠送', couponPaid: '实付：' }
        : { total: 'Tổng:', day: 'ngày', bonus: 'ngày tặng', couponPaid: 'Thực thu:' });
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

async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e2) {}
  }
  showToast(i18n[lang].copy_success);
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

function isSubLinkInputVisible(o) {
  if (o && o.showSubLinkInput !== undefined) return o.showSubLinkInput === true;
  if (cfgCache && cfgCache.showSubLinkInput !== undefined) return cfgCache.showSubLinkInput === true;
  return false;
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
  if (titleEl) titleEl.textContent = `Xác minh thành công!`;
  if (descEl) {
    descEl.innerHTML = `Đã mở quyền nhập 1 chạm${ttlSec > 0 ? ` trong <b>${ttlSec} giây</b>` : ''}. Bấm nút bên dưới để mở <b>${esc(meta.label)}</b> và tự động nạp link VPN:`;
  }
  if (actionEl) {
    actionEl.href = deepLink;
    actionEl.textContent = `Nhập vào ${meta.label} ngay`;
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
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i>ĐANG XÁC MINH...';
  }
  const { idx, mode, app } = pendingEmailVerifyAction;
  try {
    const res = await wpost('/api/public/verify_email', { orderId: oCache.id, infoIndex: idx, email: emailVal });
    if (!res || !res.ok || !res.data || !res.data.token) {
      showToast((res && res.data && res.data.error) || 'Email không khớp với đơn hàng này!', 'error');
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
    showToast(i18n[lang].req_err, 'error');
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
      showToast((res && res.data && res.data.error) || 'Không thể lấy Link Sub, vui lòng thử lại!', 'error');
      return;
    }
    const deepLink = buildAppImportUrl(app, res.data.url);
    if (!deepLink) {
      showToast('Link Sub không hợp lệ để nhập vào ứng dụng!', 'error');
      return;
    }
    triggerAppDeepLink(deepLink);
    if (justVerified) {
      openAppImportModal(app, deepLink, ttlSec);
    } else {
      showToast(`Đang mở ${meta.label} để nhập link...`);
    }
  } catch (err) {
    showToast(i18n[lang].req_err, 'error');
  }
}

async function importToApp(id, app) {
  if (!oCache || !oCache.id) return;
  const appKey = String(app || '').trim().toLowerCase();
  if (!APP_IMPORT_META[appKey]) return;
  const idx = resolveSlotIndex(id);
  const slotData = getEffectiveSubLink(oCache, idx);
  if (slotData.isLock) {
    showToast("Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!", "error");
    return;
  }
  if (!slotData.hasLink) {
    showToast("Link chưa được khởi tạo hoặc đang chờ cấp, vui lòng thử lại sau!", "error");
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
      showToast((res && res.data && res.data.error) || 'Không thể lấy Link Sub, vui lòng thử lại!', 'error');
      return;
    }
    await copyText(res.data.url);
  } catch (err) {
    showToast(i18n[lang].req_err, 'error');
  }
}

async function copyToClipboard(id) {
  if (!oCache || !oCache.id) return;
  const idx = resolveSlotIndex(id);
  const slotData = getEffectiveSubLink(oCache, idx);
  if (slotData.isLock) {
    showToast("Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!", "error");
    return;
  }
  if (!slotData.hasLink) {
    showToast("Link chưa được khởi tạo hoặc đang chờ cấp, vui lòng thử lại sau!", "error");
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
    showToast("Không tải được bộ tạo mã QR, vui lòng thử lại!", "error");
    return;
  }
  const box = $('qrCanvasBox');
  const modal = $('qrSubModal');
  if (!box || !modal) return;

  const totalSec = Math.max(5, Number(cfgCache.qrExpireSeconds) || 30);
  box.innerHTML = '<div class="text-xs font-bold text-slate-400"><i class="fas fa-spinner fa-spin mr-1"></i>Đang tạo mã QR bảo mật...</div>';
  $('qrSubModalTitle').innerText = idx ? `Mã QR Link Sub #${idx}` : 'Mã QR Link Sub #1';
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
      showToast((res && res.data && res.data.error) || 'Không thể tạo mã QR, vui lòng thử lại!', 'error');
      return;
    }
    qrPayload = res.data.qrUrl;
    activeSec = Number(res.data.expireSeconds) || totalSec;
    currentQrTicket = res.data.ticket || '';
  } catch (err) {
    closeQrModal(true);
    showToast(i18n[lang].req_err, 'error');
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
      showToast(`Mã QR đã tự hủy sau ${activeSec}s!`, 'info');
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
    showToast("Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!", "error");
    return;
  }
  if (!slotData.hasLink) {
    showToast("Link chưa được khởi tạo hoặc đang chờ cấp, vui lòng thử lại sau!", "error");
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

  if (btnMob) btnMob.classList.toggle('hidden', installed || inPortal);
  if (btnDesk) btnDesk.classList.toggle('hidden', installed || inPortal);
  if (portalBox) portalBox.classList.toggle('hidden', installed || !inPortal);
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

// ==================== PAYMENT RECEIPT CARD CACHE ====================
let paymentCardCache = { key: '', blobUrl: '', generatingPromise: null };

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

      const l = i18n[lang] || i18n.vi;
      const memoHint = lang === 'en'
        ? 'Please enter the exact order code as transfer note'
        : (lang === 'zh' ? '请务必填写正确订单号作为转账备注' : 'VUI LÒNG NHẬP ĐÚNG MÃ ĐƠN VÀO NỘI DUNG CHUYỂN KHOẢN');

      const bgCard = isDark ? '#0a0a0a' : '#ffffff';
      const bgRow = isDark ? '#000000' : '#ffffff';
      const borderCol = isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
      const cardOuterBorder = isDark ? 'rgba(255,255,255,0.16)' : '#e2e8f0';
      const txtMain = isDark ? '#ffffff' : '#0f172a';
      const txtMuted = isDark ? '#94a3b8' : '#64748b';
      const memoBg = isDark ? 'rgba(255,255,255,0.06)' : '#fef08a';
      const memoBorder = isDark ? 'rgba(255,255,255,0.22)' : '#fde047';
      const memoCodeBorder = isDark ? '#6366f1' : '#facc15';
      const memoTitleCol = isDark ? '#c7d2fe' : '#854d0e';
      const memoCodeBg = isDark ? '#000000' : '#ffffff';
      const memoNoteCol = isDark ? '#a5b4fc' : '#854d0e';

      const infoRowsHtml = [
        [l.bank_owner || 'Chủ TK:', 'TRINH THI XUAN HUONG', txtMain],
        ...(m === 'bank'
          ? [
              [l.bank_name || 'Ngân hàng:', 'MB BANK', txtMain],
              [l.bank_num || 'Số TK:', '0917678211', isDark ? '#a5b4fc' : '#4f46e5']
            ]
          : []),
        [l.copy_amount || 'Số tiền:', fp, isDark ? '#f87171' : '#ef4444']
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
          <span style="font-size:12px;font-weight:900;letter-spacing:0.5px;color:${isDark ? '#818cf8' : '#4f46e5'};">VPN TRINH HG</span>
          <span style="font-size:11px;font-weight:700;color:${txtMuted};">${m === 'bank' ? 'MB BANK · VIETQR' : (m === 'alipay' ? 'ALIPAY' : 'WECHAT PAY')}</span>
        </div>
        <div style="background:${qrBoxBg};padding:10px;border-radius:14px;border:1px solid ${qrBoxBorder};box-shadow:0 2px 8px rgba(15,23,42,0.04);margin-bottom:16px;display:inline-flex;align-items:center;justify-content:center;">
          <img src="${qrInlineSrc}" style="display:block;width:200px;height:auto;max-height:245px;object-fit:contain;border-radius:10px;" />
        </div>
        <div style="width:100%;display:flex;flex-direction:column;gap:8px;margin-bottom:16px;box-sizing:border-box;">
          ${infoRowsHtml}
        </div>
        <div style="width:100%;box-sizing:border-box;background:${memoBg};border:1px solid ${memoBorder};border-radius:14px;padding:14px 12px;text-align:center;">
          <div style="font-size:11px;font-weight:900;text-transform:uppercase;color:${memoTitleCol};margin-bottom:8px;">${esc(l.copy_memo || 'NỘI DUNG CHUYỂN KHOẢN:')}</div>
          <div style="background:${memoCodeBg};border:2px solid ${memoCodeBorder};border-radius:12px;padding:11px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:900;letter-spacing:0.8px;color:${memoTitleCol};">${esc(dispId || '')}</div>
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
  const col = $('checkoutRightCol'), m = $('payMethod').value, btn = $('btnConfirm'), l = i18n[lang];
  const fp = m === 'bank' ? `${currentTotalVnd.toLocaleString('en-US')}VND` : `¥${currentTotalCny}`;
  btn.innerHTML = l.btn_create_order;

  // Mục 3 hướng dẫn thanh toán: chuẩn hóa theo chính sách nghiệp vụ, loại bỏ hoàn toàn nội dung trùng lặp với cột trái
  let step3Html = '';
  if (isUpgradeMode) {
    step3Html = `<br><br><b>3. Nâng cấp gói cước:</b><br>${l.guide_desc_upgrade || 'Nâng gói chỉ nâng số GB và giới hạn thiết bị trên cùng Link Sub hiện tại, không kéo dài hạn sử dụng và không đổi link.'}`;
  } else if (isRenewMode) {
    step3Html = `<br><br><b>3. Phương án Link Sub:</b><br>Gia hạn chính gói cước và Link Sub hiện tại trong portal (Hệ thống tự động giữ link cũ, không đổi link).`;
  } else if (emailLookupState === 'found' && existingCustomerLinks.length === 1 && !isRenewMode && !isUpgradeMode) {
    step3Html = `<br><br><b>3. Chọn phương án Link Sub (nếu khả dụng)</b><br>Nếu hệ thống cho phép lựa chọn, hãy chọn một trong hai phương án ở cột bên trái trước khi tạo mã QR:<br>• <b>Lựa chọn 1 — Giữ link cũ:</b> Tiếp tục sử dụng Link Sub hiện tại.<br>• <b>Lựa chọn 2 — Cấp link mới:</b> Sử dụng Link Sub mới sau khi thanh toán và kích hoạt thành công.`;
  } else if (emailLookupState === 'found' && existingCustomerLinks.length > 1) {
    step3Html = `<br><br><b>3. Phương án Link Sub:</b><br>Email có nhiều gói cước đang hoạt động cùng lúc. Hệ thống tự động cấp một Link Sub mới độc lập để không ảnh hưởng các link hiện tại.`;
  } else if (emailLookupState === 'none') {
    step3Html = `<br><br><b>3. Phương án Link Sub:</b><br>Email mới chưa từng có đơn hàng trên hệ thống. Hệ thống sẽ tự động cấp Link Sub mới sau khi thanh toán và kích hoạt thành công.`;
  } else if (emailLookupState === 'found') {
    step3Html = `<br><br><b>3. Phương án Link Sub:</b><br>Tất cả gói cước trước đây của email này đã hết hạn. Hệ thống sẽ tự động cấp Link Sub mới sau khi thanh toán và kích hoạt thành công.`;
  } else {
    step3Html = `<br><br><b>3. Chọn phương án Link Sub (nếu khả dụng)</b><br>Vui lòng nhập Email để hệ thống kiểm tra lịch sử và hiển thị phương án Link Sub phù hợp.`;
  }

  let guideHtml = l.guide_desc + step3Html;

  const pName = resolvePkgDisplayName(currentPackage, lang);
  const pData = currentPackage ? formatPkgDataLabel(currentPackage.data || (currentPackage.vi && currentPackage.vi.data) || '', lang) : '';
  const pkgSummaryHtml = currentPackage ? `<div class="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-white/10 flex items-center justify-between text-xs"><div class="font-bold text-slate-700 dark:text-slate-200"><i class="fas fa-box text-indigo-500 mr-1.5"></i>${esc(pName)}${pData ? ' (' + esc(pData) + ')' : ''}</div><div class="font-extrabold text-indigo-600 dark:text-indigo-400 text-sm">${fp}</div></div>` : '';

  if (!currentOrderId && !(isUpgradeMode && upgradeConfirmed)) {
    col.classList.remove('relative');
    col.innerHTML = `<div><h4 class="font-extrabold text-base mb-2 text-indigo-700 dark:text-indigo-400 border-b dark:border-slate-700 pb-2"><i class="fas fa-info-circle mr-2"></i>${l.guide_title}</h4>${pkgSummaryHtml}<p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${guideHtml}</p></div>`;
    if (lang !== 'vi' && typeof walkTr === 'function') walkTr(col);
    return;
  }
  col.classList.add('relative');
  const dispId = isUpgradeMode ? (oCache?.id || '') : (currentOrderId || '');
  const dlBtnHtml = `<button type="button" onclick="downloadPaymentCard()" title="${l.download_qr || 'Tải ảnh thanh toán'}" aria-label="${l.download_qr || 'Tải ảnh thanh toán'}" class="export-ignore absolute top-4 left-4 md:top-5 md:left-5 z-10 w-9 h-9 flex items-center justify-center rounded-xl bg-slate-100/90 hover:bg-slate-200 text-slate-500 hover:text-indigo-600 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-300 dark:hover:text-white transition-all duration-200 active:scale-90 shadow-sm"><svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V3" /></svg></button>`;
  const decisionBadgeHtml = currentSubDecision ? `<div class="flex-1 flex items-center justify-center py-4 w-full"><div class="w-fit mx-auto py-2 px-3.5 rounded-xl bg-[#eef2ff] dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 text-center text-xs font-bold text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1.5 shadow-xs"><i class="fas fa-info-circle text-[#6366f1]"></i>Phương án link: <span class="text-[#4f46e5] dark:text-indigo-400 font-extrabold">${currentSubDecision === 'KEEP_EXISTING' ? 'Gia hạn Link cũ' : 'Cấp Link mới'}</span></div></div>` : '<div class="flex-1 min-h-[16px]"></div>';
  const paidBtnHtml = `<div class="w-full"><button type="button" onclick="confirmPaid()" id="btnPaidConfirm" class="w-full bg-green-600 hover:bg-green-700 text-white font-black py-3.5 md:py-4 rounded-xl text-sm uppercase transition shadow-md flex justify-center items-center btn-heartbeat"><i class="fas fa-check-circle mr-2"></i>${l.btn_paid}</button></div>`;
  const memo = (cls, extra) => `<div class="highlight-copy w-full py-4 px-3 rounded-xl text-center cursor-pointer" onclick="copyText('${dispId}')"><span class="block text-[11px] font-black mb-2 uppercase text-[#854d0e] dark:text-indigo-200">${l.copy_memo}</span><strong class="block w-full bg-white dark:bg-black font-mono ${cls} py-3 rounded-xl shadow-inner border-2 border-yellow-400 dark:border-indigo-500 text-[#854d0e] dark:text-indigo-100 flex items-center justify-center gap-2">${dispId} <i class="far fa-copy opacity-50"></i></strong><p class="text-[10px] mt-2 italic font-bold opacity-80 ${extra} text-[#854d0e] dark:text-indigo-300">${extra ? l.input_manual : l.click_copy}</p></div>`;

  if (m === 'bank') {
    const isLocalHost = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname || '');
    const sameOriginQr = `/api/vietqr-image?amount=${currentTotalVnd}&addInfo=${encodeURIComponent(dispId)}`;
    const prodProxyQr = `https://vpntrinhhg3.pages.dev/api/vietqr-image?amount=${currentTotalVnd}&addInfo=${encodeURIComponent(dispId)}`;
    const directFallbackQr = `https://img.vietqr.io/image/mbbank-0917678211-compact.png?amount=${currentTotalVnd}&addInfo=${encodeURIComponent(dispId)}&accountName=${encodeURIComponent('TRINH THI XUAN HUONG')}`;
    const vietQrSrc = isLocalHost ? prodProxyQr : sameOriginQr;
    col.innerHTML = `${dlBtnHtml}<div class="text-center w-full flex flex-col flex-1 h-full"><div id="paymentExportArea" class="w-full"><div class="vietqr-frame bg-indigo-50 p-2 rounded-2xl inline-block mb-4 border border-indigo-100 shadow-sm"><img id="paymentQrImg" src="${vietQrSrc}" crossorigin="anonymous" data-fallback-src="${directFallbackQr}" onerror="if(!this.dataset.fbTried){this.dataset.fbTried='1';this.src=this.dataset.fallbackSrc;}" class="w-40 h-40 md:w-52 md:h-52 rounded-xl mx-auto object-contain bg-white mix-blend-multiply dark:mix-blend-normal"></div><div class="text-left text-xs space-y-2 mb-4 w-full"><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${l.bank_owner}</span><strong class="dark:text-white">TRINH THI XUAN HUONG</strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${l.bank_name}</span><strong class="dark:text-white">MB BANK</strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${l.bank_num}</span><strong class="text-indigo-600 dark:text-indigo-300 cursor-pointer" onclick="copyText('0917678211')">0917678211 <i class="far fa-copy ml-1"></i></strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${l.copy_amount}</span><strong class="text-red-500 dark:text-red-400 font-black text-base">${fp}</strong></div></div>${memo('text-2xl md:text-3xl', '')}</div>${decisionBadgeHtml}${paidBtnHtml}</div>`;
  } else {
    const ali = m === 'alipay';
    const staticQrSrc = ali ? '/assets/qr/alipay.jpg' : '/assets/qr/weixin.jpg';
    col.innerHTML = `${dlBtnHtml}<div class="text-center w-full flex flex-col flex-1 h-full"><div id="paymentExportArea" class="w-full"><div class="bg-slate-50 dark:bg-white p-2 rounded-xl inline-block mb-4 border border-slate-100 dark:border-indigo-500/40 shadow-sm"><img id="paymentQrImg" src="${staticQrSrc}" class="w-44 md:w-52 max-w-full h-auto mx-auto rounded-lg object-contain mix-blend-multiply dark:mix-blend-normal"></div><div class="text-left text-xs space-y-2 mb-4 w-full"><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${l.bank_owner}</span><strong class="dark:text-white">TRINH THI XUAN HUONG</strong></div><div class="flex justify-between bg-white dark:bg-black p-2.5 rounded-xl border border-slate-200 dark:border-white/10"><span class="text-slate-500 dark:text-slate-400">${l.copy_amount}</span><strong class="text-red-500 dark:text-red-400 font-black text-base">${fp}</strong></div></div>${memo('text-2xl', 'uppercase')}</div>${decisionBadgeHtml}${paidBtnHtml}</div>`;
  }
  if (lang !== 'vi' && typeof walkTr === 'function') walkTr(col);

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
    showToast('Chưa có thẻ thanh toán để tải ảnh!', 'error');
    return;
  }
  const dispId = isUpgradeMode ? (oCache?.id || '') : (currentOrderId || '');
  const qrImg = exportArea.querySelector('#paymentQrImg');
  if (!qrImg || !qrImg.src) {
    showToast('Chưa có mã QR để tải ảnh!', 'error');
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
    showToast('Đã tải ảnh thanh toán thành công!', 'ok');
  };

  if (paymentCardCache.key === currentKey && paymentCardCache.blobUrl) {
    triggerDownload(paymentCardCache.blobUrl);
    return;
  }

  showToast('Đang tạo ảnh thanh toán...', 'info');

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
    showToast('Không thể xuất ảnh tự động. Vui lòng chụp màn hình hoặc lưu ảnh QR!', 'error');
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
  const retryBtnHtml = emailLookupState === 'error' ? `<button type="button" onclick="retryEmailCheck()" class="shrink-0 underline text-xs font-bold text-rose-600 dark:text-rose-400 hover:opacity-80">Thử lại</button>` : '';
  const iconCls = emailLookupState === 'error' ? 'fa-circle-exclamation text-rose-500' : 'fa-info-circle text-indigo-500';
  noticeEl.innerHTML = `<div class="flex items-center gap-1.5 flex-1 min-w-0"><i class="fas ${iconCls} shrink-0"></i><span class="break-words">${esc(reasonNotice)}</span></div>${retryBtnHtml}`;
  noticeEl.classList.toggle('hidden', !reasonNotice);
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
  const text = msg || (lang === 'vi' ? 'Vui lòng chọn 1 trong 2 phương án (Giữ link cũ hoặc Cấp link mới) trước khi tiếp tục thanh toán.' : 'Please select one of the two options (Keep existing link or Create new link) before continuing.');
  valEl.innerHTML = `<i class="fas fa-exclamation-triangle text-red-500 mt-0.5 shrink-0"></i><p class="text-[11px] md:text-xs text-red-700 dark:text-red-400 font-bold m-0">${esc(text)}</p>`;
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
    const dispLabel = isRef ? `Đơn #${l.orderId || l.url.slice(10)}` : (l.url.length > 40 ? l.url.slice(0, 35) + '...' : l.url);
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
    lockSubDecisionUI('CREATE_NEW', 'Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.', 'all');
    renderPaymentBox();
    return;
  }
  const targetEmail = email.trim();
  const seq = ++emailLookupSeq;
  emailLookupState = 'checking';
  $('subLinkLifecycleWrap')?.classList.remove('hidden');
  lockSubDecisionUI('CREATE_NEW', 'Đang kiểm tra lịch sử đơn hàng và link sub của email...', 'all');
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
        lockSubDecisionUI('CREATE_NEW', 'Email mới chưa từng có đơn hàng trên hệ thống. Tự động chọn Cấp link mới.', 'keep_only');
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
        lockSubDecisionUI('CREATE_NEW', 'Email có nhiều gói cước đang hoạt động cùng lúc. Hệ thống tự động cấp link mới độc lập.', 'all');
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
          lockSubDecisionUI('CREATE_NEW', 'Website hiện tại chưa có Link Sub cũ để giữ. Tự động chọn Cấp link mới.', 'keep_only');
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
        lockSubDecisionUI('CREATE_NEW', 'Email chưa có gói cước còn hạn. Không có link cũ để giữ.', 'keep_only');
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
      lockSubDecisionUI('CREATE_NEW', 'Email mới chưa từng có đơn hàng trên hệ thống. Tự động chọn Cấp link mới.', 'keep_only');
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
    lockSubDecisionUI('', 'Không thể xác minh lịch sử đơn hàng và Link Sub của email này. Hai lựa chọn đang khóa để tránh cấp nhầm link.', 'all');
    renderPaymentBox();
  } catch (e) {
    if (seq !== emailLookupSeq) return;
    existingCustomerLinks = [];
    detectedRenewOf = '';
    emailLookupState = 'error';
    $('subLinkLifecycleWrap')?.classList.remove('hidden');
    $('multiLinkSelectorWrap')?.classList.add('hidden');
    lockSubDecisionUI('', 'Không thể xác minh lịch sử đơn hàng và Link Sub của email này. Hai lựa chọn đang khóa để tránh cấp nhầm link.', 'all');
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

function submitOrder(e) {
  e.preventDefault();
  if (!currentPackage) return;

  if (emailLookupState === 'checking') {
    showToast(lang === 'vi' ? 'Đang kiểm tra lịch sử link của email, vui lòng đợi trong giây lát...' : 'Checking email link history, please wait a moment...', 'warn');
    return;
  }
  if (emailLookupState === 'error') {
    showToast(lang === 'vi' ? 'Không thể kiểm tra lịch sử email. Vui lòng bấm Thử lại để đảm bảo không bị cấp nhầm link!' : 'Cannot verify email link history. Please click Retry!', 'error');
    return;
  }

  const subWrap = $('subLinkLifecycleWrap');
  const isSubWrapVisible = subWrap && !subWrap.classList.contains('hidden');
  if (isSubWrapVisible) {
    const checkedRadio = document.querySelector('input[name="subLinkDecisionRadio"]:checked');
    if (!checkedRadio || !checkedRadio.value) {
      showToast(lang === 'vi' ? 'Vui lòng chọn Giữ link cũ hoặc Cấp link mới trước khi thanh toán!' : 'Please select Keep existing link or Create new link before paying!', 'error');
      showSubDecisionWarning();
      return;
    }
    currentSubDecision = checkedRadio.value;
    clearSubDecisionWarning();
    if (currentSubDecision === 'KEEP_EXISTING' && existingCustomerLinks.length === 0) {
      showToast(lang === 'vi' ? 'Website hiện tại chưa có Link Sub cũ để giữ. Vui lòng chọn Cấp link mới!' : 'No existing subscription link found. Please choose Create new link!', 'error');
      showSubDecisionWarning('Website hiện tại chưa có Link Sub cũ để giữ. Vui lòng chọn Cấp link mới.');
      return;
    }
    if (currentSubDecision === 'KEEP_EXISTING' && existingCustomerLinks.length > 1) {
      const targetSel = $('targetLinkSubSelect');
      if (!targetSel || !targetSel.value) {
        showToast(lang === 'vi' ? 'Vui lòng chọn link sub cần giữ từ danh sách!' : 'Please select the subscription link to keep!', 'error');
        $('multiLinkSelectorWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
  }
  if (isUpgradeMode) {
    upgradeConfirmed = true;
  }
  else if (!currentOrderId) {
    const ch = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', a = new Uint8Array(10);
    crypto.getRandomValues(a);
    currentOrderId = 'DH' + [...a].map(x => ch[x % 36]).join('');
  }
  renderPaymentBox();
}

async function confirmPaid() {
  const btn = $('btnPaidConfirm');
  if (!btn || btn.disabled) return;
  const l = i18n[lang];

  if (!isUpgradeMode && !isRenewMode) {
    const emVal = ($('cusEmail')?.value || '').trim();
    if (!emVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emVal)) {
      showToast(lang === 'vi' ? 'Vui lòng nhập Email hợp lệ trước khi thanh toán!' : 'Please enter a valid email before paying!', 'error');
      $('cusEmail')?.focus();
      $('emailBlock')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (emailLookupState === 'checking') {
      showToast(lang === 'vi' ? 'Đang kiểm tra lịch sử link của email, vui lòng đợi trong giây lát...' : 'Checking email link history, please wait...', 'warn');
      return;
    }
    if (emailLookupState === 'error') {
      showToast(lang === 'vi' ? 'Không thể kiểm tra lịch sử email. Vui lòng bấm Thử lại!' : 'Cannot verify email history. Please click Retry!', 'error');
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
      showToast(lang === 'vi' ? 'Vui lòng chọn Giữ link cũ hoặc Cấp link mới trước khi thanh toán!' : 'Please select Keep existing link or Create new link before paying!', 'error');
      showSubDecisionWarning();
      return;
    }
    clearSubDecisionWarning();
    if (decision === 'KEEP_EXISTING' && existingCustomerLinks.length === 0) {
      showToast(lang === 'vi' ? 'Website hiện tại chưa có Link Sub cũ để giữ. Vui lòng chọn Cấp link mới!' : 'No existing subscription link found. Please choose Create new link!', 'error');
      showSubDecisionWarning('Website hiện tại chưa có Link Sub cũ để giữ. Vui lòng chọn Cấp link mới.');
      return;
    }
    if (decision === 'KEEP_EXISTING' && existingCustomerLinks.length > 1) {
      const targetSel = $('targetLinkSubSelect');
      if (!targetSel || !targetSel.value) {
        showToast(lang === 'vi' ? 'Vui lòng chọn link sub cần giữ từ danh sách!' : 'Please select the subscription link to keep!', 'error');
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
  btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2"></i>${l.sending}`;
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
    showToast((res && res.data && res.data.error) || l.req_err, 'error');
    btn.innerHTML = orig;
    btn.disabled = false;
    return;
  }
  const o = res.data.order;
  const wasInActiveSuccessPortal = !isUpgradeMode && oCache && normSt(oCache.status) === 'success' && $('view-portal')?.classList.contains('active');
  showToast(lang === 'vi' ? `Đã ghi nhận đơn hàng #${o.id}! Vui lòng lưu lại Mã đơn hàng này.` : `Order #${o.id} recorded!`);
  $('checkoutSection').classList.add('hidden');
  $('orderForm').reset();
  if ($('needSupport')) $('needSupport').checked = true;
  toggleZalo();
  document.body.classList.remove('checkout-active');
  isUpgradeMode = false;
  isRenewMode = false;
  upgradeConfirmed = false;
  currentOrderId = '';
  currentSubDecision = '';
  detectedRenewOf = '';
  existingCustomerLinks = [];
  emailLookupState = 'idle';
  if ($('subLinkLifecycleWrap')) lockSubDecisionUI('CREATE_NEW', 'Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.');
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
  router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(o.id))}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function maskLink(v) {
  return v;
}

function ensurePortalStatusDom() {
  if (typeof document === 'undefined') return;
  const mount = $('portalStatusMount');
  if (!mount || $('portalContentPending')) return;
  mount.innerHTML = `
    <div id="portalContentPending" class="hidden bg-gradient-to-br from-indigo-50 via-white to-purple-50 dark:from-[#1E293B] dark:via-[#1E293B] dark:to-[#1E293B] border border-indigo-200 dark:border-indigo-500/50 p-5 md:p-7 rounded-2xl flex flex-col items-center text-center mb-5 shadow-sm dark:shadow-[0_0_15px_rgba(99,102,241,0.15)]">
      <div id="pendingActiveState" class="w-full">
        <div class="loader-ring"><i class="fas fa-shield-halved"></i></div>
        <h4 id="pendingTitleUI" class="font-extrabold text-indigo-800 dark:text-indigo-400 text-sm md:text-lg uppercase">Đang kiểm tra giao dịch...</h4>
        <div class="countdown-wrap my-4">
          <span id="countdownTimer" class="font-mono text-4xl md:text-6xl font-black text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-900 px-6 py-2 md:py-3 rounded-2xl shadow-inner border-2 border-indigo-100 dark:border-slate-700">05:00</span>
          <div class="w-full max-w-xs mx-auto h-2 bg-indigo-100 dark:bg-slate-700 rounded-full overflow-hidden mt-3 mb-3">
            <div id="pendingBar" class="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-1000" style="width:100%"></div>
          </div>
        </div>
        <p id="pendingWaitText" class="text-indigo-700 dark:text-indigo-300 text-sm md:text-base font-bold mb-1">Hệ thống xử lý tự động, vui lòng đợi trong ít phút.</p>
        <div class="dots text-indigo-400 dark:text-indigo-500 text-xl leading-none"><span>•</span><span>•</span><span>•</span></div>
      </div>
      <div id="pendingTimeoutState" class="hidden w-full mb-2">
        <div class="flex flex-col items-center">
          <div class="relative w-16 h-16 flex items-center justify-center rounded-full bg-orange-100 dark:bg-orange-900/30 border-4 border-white dark:border-slate-800 shadow-sm mb-4 mx-auto"><i class="fas fa-clock-rotate-left text-3xl text-orange-500 dark:text-orange-400"></i> <span class="absolute -top-1 -right-1 flex h-4 w-4"> <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span> <span class="relative inline-flex rounded-full h-4 w-4 bg-orange-500 border-2 border-white dark:border-slate-800"></span> </span></div>
          <h4 id="pendingTimeoutTitle" class="font-extrabold text-orange-700 dark:text-orange-400 text-sm md:text-lg uppercase">Chưa nhận được thanh toán</h4>
          <p id="pendingTimeoutDesc" class="text-orange-600 dark:text-orange-300 text-sm md:text-base font-bold mt-1 mb-4">Đã quá thời gian tự động duyệt. Bạn đã chuyển khoản chưa?</p>
          <div class="w-full max-w-md mx-auto bg-white/80 dark:bg-black border border-orange-200 dark:border-orange-500/50 rounded-2xl px-4 py-3 shadow-sm text-left">
            <div class="flex items-start gap-3">
              <i class="fas fa-circle-info text-orange-400 mt-0.5"></i>
              <p class="text-orange-800 dark:text-orange-300 text-xs md:text-sm font-medium">Nếu bạn đã chuyển khoản, hệ thống có thể đang xử lý chậm. Vui lòng gửi biên lai cho Admin để được duyệt tay nhanh chóng.</p>
            </div>
          </div>
        </div>
      </div>
      <div class="w-full flex flex-col items-center mt-3 border-t border-indigo-100 dark:border-slate-700 pt-4">
        <p id="pendingSupportText" class="text-slate-500 dark:text-slate-400 text-[11px] md:text-sm mb-3 font-medium px-4">Cần hỗ trợ? Hãy nhắn cho Admin.</p>
        <a href="https://zalo.me/0917678211" target="_blank" id="pendingZaloBtn" class="mx-auto bg-[#0068ff]/85 dark:bg-[#0068ff]/30 text-white dark:text-[#66a3ff] font-bold py-3 px-8 rounded-xl flex items-center justify-center gap-2 text-sm w-fit hover:scale-105 transition shadow-md"> <i class="fas fa-comment-dots text-lg"></i><span id="pendingZaloBtnTxt">Nhắn Zalo Admin</span> </a>
      </div>
    </div>
    <div id="portalContentManual" class="hidden bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-black dark:via-black dark:to-black border border-amber-200 dark:border-amber-500/80 p-6 md:p-8 rounded-3xl flex flex-col items-center text-center mb-6 shadow-sm dark:shadow-[0_0_15px_rgba(245,158,11,0.2)]">
      <div class="loader-ring amber"><i class="fas fa-hourglass-half"></i></div>
      <h4 class="font-extrabold text-amber-800 dark:text-amber-400 text-sm md:text-lg uppercase" data-i18n="pending_manual_title">Đơn hàng đang chờ Admin duyệt</h4>
      <p class="text-amber-700 dark:text-amber-300 text-xs md:text-sm font-bold mt-1 mb-4 max-w-md" data-i18n="pending_manual_desc">Vui lòng nhắn tin cho Admin cùng với biên lai để được kích hoạt sớm nhất.</p>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-2xl mb-5">
        <div class="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-400 text-left"><b class="bg-amber-500 text-white w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0">1</b><span>Gửi biên lai cho Admin</span></div>
        <div class="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-400 text-left"><b class="bg-amber-500 text-white w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0">2</b><span>Admin kiểm tra & duyệt</span></div>
        <div class="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-400 text-left"><b class="bg-amber-500 text-white w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0">3</b><span>Nhận link, tự cập nhật</span></div>
      </div>
      <div class="flex gap-3 flex-wrap justify-center"><a href="https://zalo.me/0917678211" target="_blank" class="bg-[#0068ff]/85 dark:bg-[#0068ff]/30 text-white dark:text-[#66a3ff] font-bold py-2.5 px-6 rounded-xl flex items-center gap-2 text-sm shadow-md hover:scale-105 transition"><i class="fas fa-comment-dots"></i> Zalo Admin</a> <button type="button" onclick="openWechatModal()" class="bg-[#07C160]/85 dark:bg-[#07C160]/30 text-white dark:text-[#20d877] font-bold py-2.5 px-6 rounded-xl flex items-center gap-2 text-sm shadow-md hover:scale-105 transition"><i class="fab fa-weixin"></i> WeChat</button></div>
    </div>
    <div id="portalContentFailed" class="hidden relative overflow-hidden bg-gradient-to-br from-red-100 via-rose-50 to-red-100 dark:from-red-900/60 dark:via-red-800/40 dark:to-rose-900/60 border border-red-200 dark:border-red-500 p-6 md:p-8 rounded-3xl flex flex-col items-center text-center mb-6 shadow-lg dark:shadow-[0_0_20px_rgba(239,68,68,0.3)]">
      <div class="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-red-500 to-rose-500"></div>
      <div class="relative w-20 h-20 flex items-center justify-center rounded-2xl bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900/50 shadow-md mb-5 mx-auto transform rotate-3 hover:rotate-0 transition-transform duration-300"><i class="fas fa-file-circle-xmark text-4xl text-red-500"></i> <span class="absolute -top-2 -right-2 flex h-5 w-5"> <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span> <span class="relative inline-flex rounded-full h-5 w-5 bg-red-500 border-2 border-white dark:border-slate-800 items-center justify-center shadow-sm"> <i class="fas fa-exclamation text-[10px] text-white"></i> </span> </span></div>
      <h4 class="font-black text-red-800 dark:text-red-400 text-base md:text-xl uppercase tracking-wide" data-i18n="failed_title">Giao dịch bị từ chối</h4>
      <p class="text-red-600 dark:text-red-400 text-sm md:text-base font-semibold mt-1 mb-5">Hệ thống không thể xác minh thanh toán của bạn.</p>
      <div class="w-full max-w-sm mx-auto bg-white dark:bg-slate-900 border-2 border-red-100 dark:border-red-900/50 rounded-2xl p-5 shadow-inner mb-6 text-left relative mt-2">
        <div class="absolute -top-3.5 left-4 bg-gradient-to-r from-red-500 to-rose-500 text-white text-[11px] font-black uppercase px-3 py-1 rounded-lg shadow-sm tracking-wider flex items-center gap-1.5 border border-white dark:border-slate-900"><i class="fas fa-triangle-exclamation"></i> Lý do</div>
        <span id="failReasonText" class="font-mono text-slate-700 dark:text-slate-300 font-bold text-sm md:text-base block mt-2 whitespace-normal break-words">Chưa nhận được thanh toán</span>
      </div>
      <div class="w-full flex flex-col items-center mt-2 pt-5 border-t border-red-200/60 dark:border-red-900/30">
        <p class="text-slate-600 dark:text-slate-400 text-xs md:text-sm mb-4 font-medium px-4">Đừng lo lắng! Hãy nhắn cho Admin kèm ảnh chụp giao dịch để được hỗ trợ kiểm tra tay.</p>
        <a href="https://zalo.me/0917678211" target="_blank" class="mx-auto bg-gradient-to-r from-[#0068ff] to-[#0055d4] dark:from-[#0068ff]/30 dark:to-[#0055d4]/30 text-white dark:text-[#66a3ff] font-bold py-3.5 px-8 rounded-xl flex items-center justify-center gap-2 text-sm w-fit hover:scale-105 transition-all shadow-lg shadow-blue-500/30 dark:shadow-none"> <i class="fas fa-comment-dots text-lg"></i> Nhắn Zalo Admin ngay </a>
      </div>
    </div>
    <div id="portalContentLoadError" class="hidden bg-slate-50 dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 p-6 md:p-8 rounded-3xl flex flex-col items-center text-center mb-5 shadow-sm">
      <div class="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center text-2xl mb-3"><i class="fas fa-wifi"></i></div>
      <h4 id="portalLoadErrorTitle" class="font-extrabold text-slate-800 dark:text-white text-base md:text-lg">Không thể tải thông tin đơn hàng</h4>
      <p id="portalLoadErrorDesc" class="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-1 mb-4 max-w-md">Kết nối mạng bị gián đoạn hoặc máy chủ đang bận. Đường dẫn đơn hàng của bạn vẫn được giữ nguyên.</p>
      <button type="button" onclick="retryPortalOrderLoad()" class="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-6 py-2.5 rounded-xl text-xs md:text-sm shadow-sm transition flex items-center gap-2"> <i class="fas fa-rotate-right"></i><span>Thử lại ngay</span> </button>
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
      <h2 id="notFoundHeading" class="text-2xl md:text-3xl font-extrabold text-slate-800 dark:text-white">Không tìm thấy trang</h2>
      <p class="text-xs md:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển. Vui lòng quay lại trang chủ để xem bảng giá gói VPN hoặc tra cứu đơn hàng.</p>
      <div class="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <a href="/" onclick="if(window.router){event.preventDefault();window.router.navigate('/');}" class="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs md:text-sm transition shadow-sm">Về trang chủ</a>
        <a href="/portal/guide" onclick="if(window.router){event.preventDefault();window.router.navigate('/portal/guide');}" class="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold px-5 py-2.5 rounded-xl text-xs md:text-sm transition">Xem hướng dẫn</a>
      </div>
    </div>`;
  main.appendChild(nf);
  return nf;
}

function updatePortalInfo(o) {
  ensurePortalStatusDom();
  oCache = o;
  skew = (o.serverTime || Date.now()) - Date.now();
  const L = i18n[lang];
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
    $('failReasonText').innerText = o.reason || L.admin_rejected;
    return;
  }
  if (st === 'pending') {
    if (manual) {
      $('portalContentManual').classList.remove('hidden');
      return;
    }
    $('portalContentPending').classList.remove('hidden');
    $('pendingTitleUI').innerText = L.checking_tx;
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
      if (now >= end) $('pendingTimeoutState').classList.remove('hidden');
      else {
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
    renderPendingStatusBlock(activePendingOrder, now, L, false);
  } else if (up) {
    renderPendingStatusBlock({
      id: o.id,
      status: 'pending',
      method: up.method || o.method,
      createdTs: up.ts
    }, now, L, true);
  }
  if (o.upgradeStatus === 'success' && o.upgradedAt && now - o.upgradedAt < 864e5) $('upgradeSuccessBadge').classList.remove('hidden');
}

function renderPendingStatusBlock(targetOrd, now, L, isUpg) {
  const manual = /alipay|weixin|wechat/i.test(targetOrd.method || '');
  const st = normSt(targetOrd.status);
  if (st === 'failed') {
    $('portalContentFailed').classList.remove('hidden');
    $('failReasonText').innerText = targetOrd.reason || L.admin_rejected;
    return;
  }
  if (manual) {
    $('portalContentManual').classList.remove('hidden');
    return;
  }
  $('portalContentPending').classList.remove('hidden');
  $('pendingTitleUI').innerText = isUpg ? L.checking_upgrade : `${L.checking_tx} (#${targetOrd.id})`;
  const startTs = Number(targetOrd.createdTs) || Date.now();
  const end = startTs + 300000;
  if (now >= end) {
    if (!isUpg) $('pendingTimeoutState').classList.remove('hidden');
    else $('portalContentPending').classList.add('hidden');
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
          showToast(i18n[lang].active + ` #${co.id} ✔`);
          enterPortal(co, false);
          router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(co.id))}`);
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

const sc = t => t ? t.charAt(0) + t.slice(1).toLowerCase() : '';
function pkgLine(o) {
  const p = pkgs.find(x => x.id === o.pkgId) || pkgs.find(x => x.vi.name === o.pkgName && x.data === o.pkgData);
  if (!p) return o.pkgName ? tx(sc(o.pkgName)) : tx('Gói VPN');
  const priceStr = (lang === 'en' || lang === 'zh') ? `¥${p.cny || 0}` : `${Number(p.vnd || 0).toLocaleString('en-US')}VND`;
  return `${resolvePkgDisplayName(p, lang)} – ${priceStr}`;
}

function getEffectiveSubLink(o, optIndex) {
  if (!o) return {
    url: '',
    hasLink: false,
    isBlur: false,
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
  const isBlur = !!(o['blur' + idx] !== undefined ? o['blur' + idx] : (cfgCache && cfgCache.blur && cfgCache.blur[idx - 1]));
  const isLock = !!(o['lock' + idx] !== undefined ? o['lock' + idx] : (cfgCache && cfgCache.lock && cfgCache.lock[idx - 1]));
  const isVerify = !!(o['verify' + idx] !== undefined ? o['verify' + idx] : (cfgCache && cfgCache.verify && cfgCache.verify[idx - 1]));
  const hasLink = !!(o['hasInfo' + idx] !== undefined ? o['hasInfo' + idx] : o[field]);
  const maskedDisplay = hasLink ? `https://vpntrinhhg${idx === 1 ? '' : idx}.pages.dev/v${idx}/••••••••••••••••••••••••` : '';
  return {
    url: maskedDisplay,
    hasLink,
    isBlur,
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

function fillDashboard(o) {
  const L = i18n[lang];
  $('displayOrderId').innerText = o.id;
  $('displayEmail').innerText = o.email || '—';
  $('displayPkg').innerText = pkgLine(o);
  $('displayExp').innerText = o.expDate || L.unknown;
  const exp = isPortalOrderExpired(o);
  $('displayStatus').innerText = exp ? L.expired_lbl : L.active;
  $('displayStatus').className = 'text-[9px] md:text-[10px] font-black px-2 py-0.5 rounded uppercase whitespace-nowrap ' + (exp ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400' : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400');
  let ut = L.upg_none, uc = 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
  if (o.pendingUpgrade) {
    ut = L.upg_pending;
    uc = 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400';
  } else if (o.upgradeStatus === 'failed') {
    ut = L.upg_failed;
    uc = 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400';
  } else if (o.isUpgrade) {
    ut = L.upg_ok;
    uc = 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400';
  }
  $('displayUpgradeStatus').innerText = ut;
  $('displayUpgradeStatus').className = 'text-[9px] md:text-[10px] font-black px-2 py-0.5 rounded uppercase whitespace-nowrap ' + uc;
  let fallbackNoticeHtml = '';
  if (o.fulfillResult === 'fallback_new' || o.fallbackNew) {
    fallbackNoticeHtml = `<div class="mb-3 p-3 bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700/50 rounded-xl text-amber-900 dark:text-amber-200 text-xs font-bold leading-relaxed flex items-start gap-2.5"><i class="fas fa-triangle-exclamation text-amber-500 text-sm mt-0.5 shrink-0"></i><div><div class="font-black text-amber-800 dark:text-amber-300">Thông báo đổi Link Sub:</div><div>Không thể giữ link cũ theo yêu cầu do link cũ đã hết hiệu lực hoặc đã bị xóa. Hệ thống đã tự động cấp link sub mới.</div><div class="mt-1 font-semibold text-rose-600 dark:text-rose-400">👉 Quý khách vui lòng COPY hoặc quét mã QR bên dưới để thêm lại link mới vào ứng dụng VPN để tiếp tục sử dụng.</div></div></div>`;
  } else if (o.fulfillResult === 'multi_active_new') {
    fallbackNoticeHtml = `<div class="mb-3 p-2.5 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/40 rounded-xl text-sky-800 dark:text-sky-300 text-xs font-bold flex items-center gap-2"><i class="fas fa-info-circle text-sky-500"></i><span>Email có nhiều đơn hàng cùng hoạt động. Hệ thống đã cấp một Link Sub mới độc lập.</span></div>`;
  }

  // Khối Link Subscription chuẩn cho cả 3 slot routing (#1, #2, #3)
  if (o.id && o.id !== portalExtraSlotsOrderId) {
    portalExtraSlotsOrderId = o.id;
    portalExtraSlotsExpanded = false;
  }
  const oneClickOn = isOneClickImportEnabled(o);
  const showInput = isSubLinkInputVisible(o);
  const collapsedSlots = getCollapsedSubSlotsConfig(o);
  const primarySlots = [1, 2, 3].filter(i => !collapsedSlots.includes(i));

  const renderAppBtn = (i, key, name, logoSrc) => `
    <button type="button" id="btnImport${key}${i}" onclick="importToApp('subLink${i}', '${key.toLowerCase()}')" class="group flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2 sm:px-3 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#14161c] hover:border-indigo-300 dark:hover:border-indigo-500/50 hover:bg-slate-50/90 dark:hover:bg-[#1a1d26] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition active:scale-[0.98]">
      <img src="${logoSrc}" alt="" aria-hidden="true" class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg object-contain shrink-0 pointer-events-none select-none shadow-sm">
      <span class="flex flex-col items-center sm:items-start leading-tight text-center sm:text-left">
        <span class="text-[10px] font-semibold text-slate-400 dark:text-slate-500">Nhập vào</span>
        <span class="text-[11.5px] sm:text-xs font-extrabold text-slate-800 dark:text-slate-100">${name}</span>
      </span>
    </button>
  `;

  const renderSubSlotHtml = (i) => {
    const inputBlock = showInput ? `
      <div class="flex flex-col sm:flex-row gap-2 w-full items-stretch">
        <div class="relative w-full sm:flex-1 flex items-center overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0a0a0a]">
          <input type="text" id="subLink${i}" aria-label="Subscription URL #${i}" readonly placeholder="" class="w-full bg-transparent text-green-600 dark:text-green-400 p-2.5 md:p-3 font-mono font-bold text-[10px] md:text-sm outline-none rounded-xl select-none">
          <div id="subBlurOverlay${i}" onclick="copyToClipboard('subLink${i}')" class="hidden absolute inset-0 z-10 flex items-center justify-start pl-3.5 pr-3 bg-white/65 dark:bg-black/65 backdrop-blur-[2px] cursor-not-allowed select-none">
            <span class="text-amber-800 dark:text-amber-200 font-bold text-[11px] md:text-xs text-left leading-tight">Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!</span>
          </div>
        </div>
        <div class="flex gap-2 shrink-0 w-full sm:w-auto">
          <button type="button" id="btnCopySub${i}" onclick="copyToClipboard('subLink${i}')" class="flex-1 sm:flex-none sm:w-[105px] bg-green-600 hover:bg-green-700 text-white font-extrabold px-2.5 sm:px-3 py-2 rounded-2xl text-xs md:text-sm transition flex items-center justify-center gap-1.5 z-10 shadow-sm"><i class="fas fa-copy" aria-hidden="true"></i><span>COPY</span></button>
          <button type="button" id="btnQrSub${i}" onclick="openQrModal('subLink${i}', ${i})" class="flex-1 sm:flex-none sm:w-[105px] bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-2.5 sm:px-3 py-2 rounded-2xl text-xs md:text-sm transition flex items-center justify-center z-10 shadow-sm"><i class="fas fa-qrcode mr-1" aria-hidden="true"></i>LẤY QR</button>
        </div>
      </div>
    ` : `
      <div class="grid grid-cols-2 gap-2 w-full">
        <button type="button" id="btnCopySub${i}" onclick="copyToClipboard('subLink${i}')" class="bg-green-600 hover:bg-green-700 text-white font-extrabold px-3 py-2.5 rounded-2xl text-xs md:text-sm transition flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"><i class="fas fa-copy" aria-hidden="true"></i><span>COPY</span></button>
        <button type="button" id="btnQrSub${i}" onclick="openQrModal('subLink${i}', ${i})" class="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-3 py-2.5 rounded-2xl text-xs md:text-sm transition flex items-center justify-center shadow-sm active:scale-[0.98]"><i class="fas fa-qrcode mr-1.5" aria-hidden="true"></i>LẤY QR</button>
      </div>
    `;

    return `
      <div id="subSlotCard${i}" class="w-full">
        <div class="flex items-center justify-between mb-1.5">
          <h3 class="text-green-700 dark:text-green-500 font-extrabold text-xs md:text-sm"><i class="fas fa-link mr-1" aria-hidden="true"></i>Subscription URL #${i}:</h3>
        </div>
        <div id="subSlotActionsWrap${i}" class="relative rounded-2xl">
          ${inputBlock}
          <div id="subOneClickWrap${i}" class="${oneClickOn ? '' : 'hidden '}mt-2 grid grid-cols-3 gap-2">
            ${renderAppBtn(i, 'Hiddify', 'Hiddify', APP_IMPORT_META.hiddify.logo)}
            ${renderAppBtn(i, 'Flclash', 'FlClash', APP_IMPORT_META.flclash.logo)}
            ${renderAppBtn(i, 'Karing', 'Karing', APP_IMPORT_META.karing.logo)}
          </div>
          ${showInput ? '' : `
            <p id="subLockNotice${i}" class="hidden mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300/90 leading-snug">Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!</p>
          `}
        </div>
      </div>
    `;
  };

  const primaryHtml = primarySlots.map(renderSubSlotHtml).join('');
  const extraHtml = collapsedSlots.length ? `
    <div class="pt-1 border-t border-dashed border-slate-200 dark:border-white/10">
      <button type="button" id="portalExtraSlotsToggle" onclick="togglePortalExtraSlots()" aria-expanded="${portalExtraSlotsExpanded ? 'true' : 'false'}" aria-controls="portalExtraSlotsBody" class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 text-xs font-extrabold text-slate-700 dark:text-slate-200 transition active:scale-[0.99]">
        <span>Xem thêm Link dự phòng (#${collapsedSlots.join(', #')})</span>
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
    actBtns.innerHTML = `<button onclick="startUpgrade()" class="w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold py-3 rounded-xl text-xs md:text-sm transition flex items-center justify-center shadow-md active:scale-95"><i class="fas fa-arrow-up mr-1.5" aria-hidden="true"></i> NÂNG GÓI</button><button onclick="startRenew()" class="w-full bg-sky-500 hover:bg-sky-600 text-white font-extrabold py-3 rounded-xl text-xs md:text-sm transition flex items-center justify-center shadow-md active:scale-95"><i class="fas fa-redo-alt mr-1.5" aria-hidden="true"></i> ${L.btn_renew||'GIA HẠN'}</button>`;
  }

  [1, 2, 3].forEach(i => {
    const slotData = getEffectiveSubLink(o, i);
    const inp = $('subLink' + i), ov = $('subBlurOverlay' + i), lockNotice = $('subLockNotice' + i);
    const cardWrap = $('subSlotActionsWrap' + i);
    const btnCopy = $('btnCopySub' + i), btnQr = $('btnQrSub' + i);
    const slotBtns = [btnCopy, btnQr, $('btnImportHiddify' + i), $('btnImportFlclash' + i), $('btnImportKaring' + i)];

    // 1. Khi hiển thị ô input: gán giá trị đại diện và trạng thái blur
    if (inp) {
      inp.value = slotData.hasLink ? slotData.url : '';
      if (slotData.isBlur) {
        inp.classList.add('blur-link', 'select-none', 'pointer-events-none');
        inp.dataset.blurred = '1';
      } else {
        inp.classList.remove('blur-link', 'select-none', 'pointer-events-none');
        inp.dataset.blurred = '';
      }
      inp.dataset.locked = (slotData.isLock || !slotData.hasLink) ? '1' : '';
    }

    // 2. Khóa (Lock) hoặc chưa có link: chỉ làm mờ xám và khóa bấm các nút, đặt 1 dòng thông báo bảo trì gọn bên dưới
    if (slotData.isLock) {
      if (ov) ov.classList.remove('hidden');
      if (lockNotice) lockNotice.classList.remove('hidden');
      if (cardWrap) cardWrap.dataset.locked = '1';
      slotBtns.forEach(btn => {
        if (btn) {
          btn.disabled = true;
          btn.classList.add('opacity-50', 'grayscale', 'cursor-not-allowed');
        }
      });
    } else {
      if (ov) ov.classList.add('hidden');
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
  if (exp) {
    btn.innerHTML = `<i class="fas fa-chart-pie mr-1.5"></i><span>${L.btn_check_data}</span>`;
    btn.disabled = true;
    btn.title = L.expired_lbl || 'Hết hạn';
    btn.classList.add('opacity-50', 'grayscale', 'cursor-not-allowed', 'btn-heartbeat');
  } else if (cd && Date.now() - parseInt(cd) < 300000) {
    btn.innerHTML = `<i class="fas fa-check-circle mr-1.5"></i> ${L.req_sent_btn}`;
    btn.disabled = true;
    btn.title = '';
    btn.classList.remove('btn-heartbeat', 'opacity-50', 'grayscale', 'cursor-not-allowed');
  } else {
    btn.innerHTML = `<i class="fas fa-chart-pie mr-1.5"></i><span>${L.btn_check_data}</span>`;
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
      showToast(i18n[lang].not_found || 'Đơn hàng không tồn tại hoặc đã bị xóa!', 'error');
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
      if (wasP && o.status === 'success') showToast(i18n[lang].active + ' ✔');
      else if (up && !o.pendingUpgrade && o.isUpgrade) showToast(i18n[lang].upg_ok + ' ✔');
    }
  } catch (e) {}
}
function pollLoop() {
  clearTimeout(pollT);
  if (!oCache || isSwitchingPortalOrder) return;
  const targetOrderId = normOrderIdClean(oCache.id);
  const seqAtStart = portalLookupSeq;
  const fast = oCache.status === 'pending' || oCache.pendingUpgrade || [1, 2, 3].some(i => oCache.status === 'success' && !oCache['hasInfo' + i] && !oCache['info' + i] && !oCache['lock' + i]);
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
    el.classList.remove('active', 'text-white', 'bg-indigo-600');
    el.classList.add('text-slate-600', 'dark:text-slate-300', 'hover:bg-slate-100', 'dark:hover:bg-slate-800');
  });
  document.querySelectorAll('.mobile-tab-btn').forEach(el => {
    el.classList.remove('active', 'text-indigo-600', 'bg-[#e0e7ff]', 'dark:text-[#818cf8]', 'dark:bg-[#312e81]');
    el.classList.add('text-slate-500', 'dark:text-slate-400');
  });
  document.querySelectorAll('.desktop-tab-btn.btn-nav-' + tabId).forEach(el => {
    el.classList.add('active', 'bg-indigo-600', 'text-white');
    el.classList.remove('text-slate-600', 'dark:text-slate-300', 'hover:bg-slate-100', 'dark:hover:bg-slate-800');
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
      title: `Cổng Đơn Hàng ${nextCleanId} – VPNTrinhHg`,
      description: 'Tra cứu thông tin gói VPN và Link Subscription của đơn hàng trên VPNTrinhHg.',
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
  renderPackages('all');
  pollLoop();
  document.body.classList.remove('checkout-active');
  updatePwaVisibility();
}

async function openPortalByOrderId(rawId, pushUrl = false) {
  ensurePortalStatusDom();
  const cleanId = normOrderIdClean(rawId);
  if (!cleanId || String(rawId || '').includes('@') || !/^DH[A-Z0-9]{6,20}$/i.test(cleanId)) {
    document.documentElement.classList.remove('portal-boot-route');
    setPortalLoadingVisible(false);
    showToast(i18n[lang].order_id_only || 'Vui lòng nhập Mã đơn hàng (bắt đầu bằng DH...) để mở Cổng Đơn Hàng!', 'error');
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
    showToast(i18n[lang].not_found || 'Không tìm thấy thông tin đơn hàng này!', 'error');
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
    showToast((res && res.data && res.data.error) || i18n[lang].req_err, 'error');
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
    showToast(i18n[lang].order_id_only || 'Vui lòng nhập Mã đơn hàng (bắt đầu bằng DH...) để mở Cổng Đơn Hàng!', 'error');
    return;
  }
  if (isSwitchingPortalOrder && clean === currentUrlOrderId) {
    return;
  }
  const ok = await openPortalByOrderId(input, true);
  if (ok && !auto) {
    showToast(i18n[lang].login_success, 'info');
  }
}

function openPortalAuthModal() {
  $('guideAuthArtTitle').innerText = '🔒 Khu vực quản lý đơn hàng & Link Sub';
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
    title: SEO_DEFAULT_TITLE,
    description: SEO_DEFAULT_DESC,
    canonicalPath: '/',
    robots: 'index, follow'
  });
  renderPackages('all');
  updatePwaVisibility();
}

function scrollToPolicySection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showPolicyPage(targetSection, skipPush = false) {
  const sec = ['terms', 'disclaimer', 'refund'].includes(targetSection) ? targetSection : 'terms';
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
  updatePwaVisibility();
  syncActivePageH1('policyPageTitle');
  const policyTitles = {
    terms: 'Điều khoản sử dụng – Chính sách VPNTrinhHg',
    disclaimer: 'Miễn trừ trách nhiệm – Chính sách VPNTrinhHg',
    refund: 'Quy định hoàn tiền – Chính sách VPNTrinhHg'
  };
  updatePageSeoMeta({
    title: policyTitles[sec] || 'Chính sách & Pháp lý – VPNTrinhHg',
    description: 'Điều khoản sử dụng, miễn trừ trách nhiệm và quy định hoàn tiền chính thức của dịch vụ VPNTrinhHg.',
    canonicalPath: `${appRoutes.policy}/${sec}`,
    robots: 'index, follow'
  });

  const ft = cfgCache.footer || {};
  if ($('policyBodyTerms')) $('policyBodyTerms').innerHTML = ft.terms ? `<p class="whitespace-pre-line leading-relaxed">${esc(ft.terms)}</p>` : "<p>Quý khách sử dụng dịch vụ VPN vui lòng tuân thủ quy định pháp luật nước sở tại, không sử dụng dịch vụ vào các mục đích vi phạm pháp luật.</p>";
  if ($('policyBodyDisclaimer')) $('policyBodyDisclaimer').innerHTML = ft.disclaimer ? `<p class="whitespace-pre-line leading-relaxed">${esc(ft.disclaimer)}</p>` : "<p>Chúng tôi chỉ cung cấp giải pháp mạng kỹ thuật. Khách hàng chịu toàn bộ trách nhiệm về các hoạt động và nội dung truy cập cá nhân.</p>";
  if ($('policyBodyRefund')) $('policyBodyRefund').innerHTML = ft.refund ? `<p class="whitespace-pre-line leading-relaxed">${esc(ft.refund)}</p>` : "<p>Website không áp dụng chính sách hoàn tiền cho các đơn hàng đã thanh toán và kích hoạt thành công. Quý khách vui lòng lưu ý và cân nhắc trước khi thanh toán.</p>";
  if (!skipPush) {
    applyRouteScroll(`${appRoutes.policy}${sub || '/terms'}`, false);
  }
}

function switchPortalTab(tabId, fromUpgrade = false, skipPush = false) {
  if (!fromUpgrade) {
    disableUpgradeMode();
    $('checkoutSection')?.classList.add('hidden');
    document.body.classList.remove('checkout-active');
  }

  saveAndSwitchTabScroll(tabId);
  enablePortalFrame();

  const targetOid = (oCache && oCache.id) || currentUrlOrderId || (location.pathname.match(/\/(DH[A-Za-z0-9_-]+)/) || [])[1] || '';

  // 1. Tab Quản lý Đơn hàng (Auth Guard)
  if (tabId === 'p-home') {
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-home')?.classList.add('active');
    highlightNavBtns('p-home');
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

  // 2. Tab Cửa hàng Portal: Giữ tiền tố mã đơn DH trên URL
  if (tabId === 'p-store') {
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-store')?.classList.add('active');
    highlightNavBtns('p-store');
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
    renderPackages('all');
    return;
  }

  // 3. Tab Hướng dẫn Portal: Giữ tiền tố mã đơn DH trên URL
  if (tabId === 'p-guide') {
    curGuideSlug = '';
    document.querySelectorAll('.portal-tab-content').forEach(el => el.classList.remove('active'));
    $('p-guide')?.classList.add('active');
    highlightNavBtns('p-guide');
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

function resetToGuest() {
  ['guideAuthModal', 'policyModal', 'emailVerifyModal', 'pwaInstallGuideModal'].forEach(id => {
    const m = $(id);
    if (m && !m.classList.contains('hidden')) m.classList.add('hidden');
  });
  unlockBodyScroll();
  oCache = null;
  currentUrlOrderId = '';
  setServerTestMode(null);
  if ($('guideAuthInput')) $('guideAuthInput').value = '';
  logout();
}

async function submitGuideAuth(e) {
  e.preventDefault();
  const qVal = ($('guideAuthInput').value || '').trim();
  if (!qVal) return;
  if (qVal.includes('@') || !/^DH[A-Z0-9]{6,20}$/i.test(normOrderIdClean(qVal))) {
    showToast(i18n[lang].order_id_only || 'Vui lòng nhập Mã đơn hàng (bắt đầu bằng DH...) để mở Cổng Đơn Hàng!', 'error');
    return;
  }
  const btn = $('btnGuideAuthSubmit'), orig = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1.5"></i>ĐANG KIỂM TRA...`;
  try {
    const ok = await openPortalByOrderId(qVal, true);
    if (ok) {
      closeGuideAuthModal(true);
      showToast(i18n[lang].login_success, 'info');
    }
  } catch (err) {
    showToast(i18n[lang].req_err, 'error');
  }
  btn.disabled = false;
  btn.innerHTML = orig;
}

function openPolicyModal(kind) {
  const m = $('policyModal'), t = $('policyModalTitle'), c = $('policyModalContent');
  if (!m || !t || !c) return;
  const ft = cfgCache.footer || {};
  if (kind === 'terms') {
    t.innerText = "Chính sách sử dụng";
    c.innerHTML = ft.terms ? `<p class="whitespace-pre-line">${esc(ft.terms)}</p>` : "<p>Quý khách sử dụng dịch vụ VPN vui lòng tuân thủ quy định pháp luật nước sở tại, không sử dụng dịch vụ vào các mục đích vi phạm pháp luật.</p>";
  } else if (kind === 'disclaimer') {
    t.innerText = "Miễn trừ trách nhiệm pháp lý";
    c.innerHTML = ft.disclaimer ? `<p class="whitespace-pre-line">${esc(ft.disclaimer)}</p>` : "<p>Chúng tôi chỉ cung cấp giải pháp mạng kỹ thuật. Khách hàng chịu toàn bộ trách nhiệm về các hoạt động và nội dung truy cập cá nhân.</p>";
  } else {
    t.innerText = "Quy định hoàn tiền";
    c.innerHTML = ft.refund ? `<p class="whitespace-pre-line">${esc(ft.refund)}</p>` : "<p>Website không áp dụng chính sách hoàn tiền cho các đơn hàng đã thanh toán và kích hoạt thành công. Quý khách vui lòng lưu ý và cân nhắc trước khi thanh toán.</p>";
  }
  m.classList.remove('hidden');
  lockBodyScroll();
  pushOverlayState('policy');
}

function closePolicyModal(fromPop) {
  const m = $('policyModal');
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  unlockBodyScroll();
  if (!fromPop && history.state && history.state.modal === 'policy') history.back();
}

function clickFooterServiceLink(type) {
  if (type === 'pricing') {
    if ($('view-store').classList.contains('active')) {
      const target = ($('htab-all') && $('htab-all').parentElement) || $('packagesContainerHome');
      if (target) target.style.scrollMarginTop = '90px';
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      router.navigate(appRoutes.packages);
    }
    return;
  }
  if (type === 'data') {
    if (oCache && oCache.id) {
      router.navigate(`/portal/order/${encodeURIComponent(normOrderIdClean(oCache.id))}`);
      requestDataCheck();
    } else {
      showToast('Vui lòng nhập Mã đơn hàng để kiểm tra dung lượng!', 'info');
      $('loginInput')?.focus();
    }
    return;
  }
}

function clickFooterGuideLink(tabName) {
  router.navigate(`${appRoutes.guide}/${encodeURIComponent(tabName)}`);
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

  if (onlyCustom) {
    bindPackagesRoute(appRoutes.packages);
    bindGuideRoutes(appRoutes.guide);
    bindPolicyRoutes(appRoutes.policy);
    return;
  }
  if (appRoutesBound) return;
  appRoutesBound = true;
  router.on('/', () => {
    const isPop = consumePopstateNav();
    showLandingPage();
    applyRouteScroll('/', isPop);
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
      title: '404 – Không tìm thấy trang | VPNTrinhHg',
      description: 'Đường dẫn bạn truy cập không tồn tại trên hệ thống VPNTrinhHg.',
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
      lockSubDecisionUI('CREATE_NEW', 'Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.', 'all');
      clearTimeout(emailDebounce);
      renderPaymentBox();
      return;
    }
    lockSubDecisionUI('CREATE_NEW', 'Đang nhập email...', 'all');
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
    showToast('Đơn hàng đã hết hạn, không thể kiểm tra dung lượng!', 'info');
    return;
  }
  const L = i18n[lang], key = 'data_req_' + oCache.id, last = localStorage.getItem(key);
  if (last && Date.now() - parseInt(last) < 300000) {
    showToast(L.req_wait, 'info');
    return;
  }
  const btn = $('btnRequestData'), orig = btn.innerHTML;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1.5"></i> ${L.sending}`;
  btn.classList.remove('btn-heartbeat');
  btn.disabled = true;
  const r = await wpostRetry('/api/public/data_request', { orderId: oCache.id });
  if (r && r.ok) {
    localStorage.setItem(key, String(Date.now()));
    showToast(L.req_sent);
    btn.innerHTML = `<i class="fas fa-check-circle mr-1.5"></i> ${L.req_sent_btn}`;
  }
  else {
    showToast(L.req_err, 'error');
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
  toggleTopNoticeDetail: typeof toggleTopNoticeDetail !== 'undefined' ? toggleTopNoticeDetail : undefined,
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
  triggerPwaInstall: typeof triggerPwaInstall !== 'undefined' ? triggerPwaInstall : undefined,
  closePwaInstallGuideModal: typeof closePwaInstallGuideModal !== 'undefined' ? closePwaInstallGuideModal : undefined,
  showPolicyPage: typeof showPolicyPage !== 'undefined' ? showPolicyPage : undefined,
  updatePortalInfo: typeof updatePortalInfo !== 'undefined' ? updatePortalInfo : undefined,
  tx: typeof tx !== 'undefined' ? tx : undefined,
  pkgLine: typeof pkgLine !== 'undefined' ? pkgLine : undefined,
  getEffectivePkg: typeof getEffectivePkg !== 'undefined' ? getEffectivePkg : undefined,
  calculateTotal: typeof calculateTotal !== 'undefined' ? calculateTotal : undefined,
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
  extractGuideExcerpt,
  buildRelatedArticlesHtml,
  startUpgrade,
  startRenew,
  openPortalByOrderId,
  setupAppRoutes,
  loadConfig,
  bootCustomerApp,
  switchPortalTab,
  buildAppImportUrl,
  importToApp,
  renderDock,
  updatePageSeoMeta,
  syncActivePageH1,
  selectDuration,
  renderRichGuideHtml,
  enablePortalFrame,
  logout,
  handleBrandLogoClick,
  EXPOSED_FNS
};
