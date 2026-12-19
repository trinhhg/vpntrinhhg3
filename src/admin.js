// v3 — 2026-11-23 19:05 (UTC+7) — Bỏ USD khỏi tỷ giá/bảng giá (chỉ VND & CNY), dùng _partial payload cho saveCmsDb & tách trùng guides/packages khỏi ALL_CMS, sửa curArt* ReferenceError, vá popstate #mGiftRuleModal & modal history stack, sửa wrap nút Lưu bài viết mobile 20:9, đồng bộ loadAdminFaqs trong fetchAll & cuộn đầu tab Cài đặt
// v2 — 2026-11-21 20:42 (UTC+7) — Vá chuyển kho Thật/Test theo warehouseEpoch, tuần tự hóa startApp, thêm toggle Backup trước thao tác, chuyển bảng Coupon/Gift Rule sang card dọc (hỗ trợ Sửa + Badge VIP), sửa live getters trên window
// v1 — 2026-11-21 19:05 (UTC+7) — Sửa Tab Kiểm tra bù link độc lập (chống bấm đúp, khớp mốc hết hạn, lockAuto), vá crash dmy/t-mail/t-cms/FAQ/Footer, chống xóa headerDrawer, sửa biểu đồ Doanh thu, sửa Đối soát D1, bảo vệ nguồn #1, gắn 401 redirect
/**
 * src/admin.js — Toàn bộ nghiệp vụ quản trị VPNTrinhHg3 Admin Panel
 * Tách từ admin.html theo kiến trúc Giai đoạn 3
 */

import {
  WORKER_URL,
  getSiteKey,
  getAdminToken, 
  setAdminToken,
  clearAdminToken,
  setOnUnauthorized,
  setServerTestMode,
  api,
  aj
} from './api.js';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import Sortable from 'sortablejs';

dayjs.extend(customParseFormat);
dayjs.extend(utc);
dayjs.extend(timezone);

if (typeof window !== 'undefined') {
  window.dayjs = dayjs;
  window.Sortable = Sortable;
}

import {
  $,
  arr,
  esc,
  q,
  cm,
  genId,
  genHex,
  normId,
  isLife,
  normSt,
  trimNum,
  VND_SEP,
  fmtVnd,
  toast,
  cp,
  sleep,
  autoGrow,
  parseAny,
  fmtBank,
  oTs,
  bindVaulDialog
} from './shared.js';
import {
  NEUTRAL_PAYMENT_NOTES,
  extractOrderPaymentNote,
  renderPaymentNoteBadge
} from './admin/payment-notes.js';
import {
  PRISM_THEME_KEY,
  PRISM_DEFAULT_SEED,
  PRISM_DEFAULT_COLORS,
  PRISM_FONT_OPTIONS,
  PRISM_DEFAULT_STATE,
  configurePrismHost,
  loadPrismTheme,
  applyPrismTheme,
  savePrismTheme,
  updatePrismSetting,
  setPrismTextScaleEnabled,
  setPrismTextScaleValue,
  resetPrismThemeColors,
  resetPrismTextScale,
  openPrismThemeQuick,
  renderPrismThemeSettings,
  setPrismPreviewTab,
  renderPrismColorSheet,
  openPrismColorSheet,
  prismSetColorSheetMode,
  prismUpdateSheetHex,
  prismUpdateFromHsl,
  savePrismCustomColor,
  deletePrismCustomColor
} from './admin/prism-theme.js';
import { createSalesModule } from './admin/sales.js';
import { createRevenueModule } from './admin/revenue.js';
import { createMailComposerModule } from './admin/mail-composer.js';
import { createReconcileModule } from './admin/reconcile.js';
import { createDeadSourcesModule } from './admin/dead-sources.js';
import { createCmsGuidesModule } from './admin/cms-guides.js';
import { createFaqFooterModule } from './admin/faq-footer.js';

// ===================== CẤU HÌNH =====================
const SITE_KEY = getSiteKey();
const API = WORKER_URL;
const PDS = {
  1: "https://vpntrinhhg.pages.dev",
  2: "https://vpntrinhhg2.pages.dev",
  3: "https://vpntrinhhg3.pages.dev"
};
let PD = /pages\.dev$/.test(location.hostname) ? location.origin : PDS[3];
const GH_REPO = "trinhhg/vpntrinhhg3";
const PKG_LIST = [["t1", "Gói 1 tháng - 60,000VND / ¥15.5 (100GB)", 30], ["t2", "Gói 1 tháng - 70,000VND / ¥18 (500GB)", 30], ["c1", "Gói 1 tháng - 80,000VND / ¥20.5 (1000GB)", 30], ["c2", "Gói Cao Cấp - 200,000VND / ¥50 (3000GB)", 30], ["c3", "Gói 1 Năm - 799,000VND / ¥199 (300GB/tháng)", 365], ["d1", "Không Giới Hạn - 200,000VND / ¥52 (200GB)", 0], ["d2", "Không Giới Hạn - 399,000VND / ¥102 (1000GB)", 0], ["d3", "Không Giới Hạn - 999,000VND / ¥256 (5000GB)", 0], ["o1", "[Giá cũ] Gói 1 tháng - 50,000VND / ¥12.5 (100GB)", 30], ["o2", "[Giá cũ] Gói 1 tháng - 60,000VND / ¥15 (500GB)", 30], ["o3", "[Giá cũ] Gói 1 tháng - 70,000VND / ¥17.5 (1000GB)", 30]];
const TABS = [["t-ord", "fa-box", "Đơn hàng"], ["t-pkg", "fa-tags", "Bán hàng"], ["t-rev", "fa-chart-pie", "Doanh thu"], ["t-trans", "fa-file-invoice-dollar", "Đối soát"], ["t-check", "fa-clipboard-check", "Kiểm tra"], ["t-lnk", "fa-link", "Link Sub"], ["t-dead", "fa-ban", "Đã xóa"], ["t-mail", "fa-envelope", "Soạn mail"], ["t-cms", "fa-book", "H.Dẫn"], ["t-settings", "fa-cog", "Cài đặt"], ["t-more", "fa-ellipsis-h", "Thêm"]];
// PKG_DB: giá hiện tại + giá cũ (o1/o2/o3) để nhận diện dữ liệu lịch sử — TUYỆT ĐỐI không quy đổi totalVnd của đơn cũ sang giá mới.
const PKG_DB = {
  t1: { n: "Gói 1 tháng", d: "100GB", vnd: 60000, cny: 15.5, m: 1 },
  t2: { n: "Gói 1 tháng", d: "500GB", vnd: 70000, cny: 18, m: 1 },
  c1: { n: "Gói 1 tháng", d: "1000GB", vnd: 80000, cny: 20.5, m: 1 },
  c2: { n: "Gói Cao Cấp", d: "3000GB", vnd: 200000, cny: 50, m: 1 },
  c3: {
    n: "Gói 1 Năm",
    d: "300GB/tháng",
    vnd: 799000,
    cny: 199,
    m: 12
  },
  d1: {
    n: "Không Giới Hạn",
    d: "200GB",
    vnd: 200000,
    cny: 52,
    m: 0
  },
  d2: {
    n: "Không Giới Hạn",
    d: "1000GB",
    vnd: 399000,
    cny: 102,
    m: 0
  },
  d3: {
    n: "Không Giới Hạn",
    d: "5000GB",
    vnd: 999000,
    cny: 256,
    m: 0
  },
  o1: {
    n: "Gói 1 tháng",
    d: "100GB",
    vnd: 50000,
    cny: 12.5,
    m: 1,
    old: true
  },
  o2: {
    n: "Gói 1 tháng",
    d: "500GB",
    vnd: 60000,
    cny: 15,
    m: 1,
    old: true
  },
  o3: {
    n: "Gói 1 tháng",
    d: "1000GB",
    vnd: 70000,
    cny: 17.5,
    m: 1,
    old: true
  }
};

// ===================== TIỆN ÍCH =====================
// $ from shared.js
// arr from shared.js
// esc from shared.js
// q from shared.js   // dùng trong onclick="fn(${q(x)})"
// cm from shared.js
// genId from shared.js
// genHex from shared.js
// normId from shared.js
// isLife from shared.js
// normSt from shared.js
const getT = m => {
  try {
    const u = new URL(m);
    return u.searchParams.get("top") || u.searchParams.get("liki") || u.searchParams.get("lidj") || u.searchParams.get("kidj") || u.searchParams.get("OwO") || u.searchParams.get("token") || u.searchParams.get("oos") || u.searchParams.get("hg") || "";
  } catch { return "";
  }
};
// trimNum from shared.js
// VND_SEP from shared.js
// fmtVnd from shared.js
// Toast & toast from shared.js
// cp from shared.js
// sleep from shared.js
// autoGrow from shared.js

// ---- thời gian: thuần Day.js chuẩn xác 100% DD/MM/YYYY HH:mm
// dayjs already extended
const off = () => (cmsDb.settings && cmsDb.settings.tz) === "CN" ? 8 : 7;
const TZN = () => off() === 8 ? "Asia/Shanghai" : "Asia/Ho_Chi_Minh";
const nowMs = () => Date.now() + ((cmsDb.settings && cmsDb.settings.simMode) ? Number(cmsDb.settings.simOffset) || 0 : 0);

// parseAny from shared.js
// fmtBank from shared.js
// oTs from shared.js
const dmyOf = ts => dayjs(ts).tz(TZN()).format("DD/MM/YYYY");
const parseDmy = s => {
  const m = String(s || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? dayjs.tz(`${m[3]}-${m[2]}-${m[1]} 00:00:00`, TZN()).valueOf() : 0;
};
const expEnd = e => {
  const m = String(e || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? dayjs.tz(`${m[3]}-${m[2]}-${m[1]} 23:59:59`, TZN()).valueOf() : 0;
};
const monthInfo = ts => {
  if (!ts) return { key: "000000", label: "Không rõ tháng" };
  const d = dayjs(ts).tz(TZN());
  return {
    key: d.format("YYYYMM"),
    label: `Tháng ${d.format("M")} năm ${d.format("YYYY")}`
  };
};
const fmtFull = (ms, tz) => dayjs(ms).tz(tz).format("HH:mm:ss DD/MM/YYYY");
function tickClocks() {
  const a = $("clkVN");
  if (!a) return;
  a.textContent = fmtFull(Date.now(), "Asia/Ho_Chi_Minh");
  $("clkCN").textContent = fmtFull(Date.now(), "Asia/Shanghai");
  $("clkWeb").textContent = fmtFull(nowMs(), TZN());
}
function paintTimeUI() {
  const s = cmsDb.settings, tz = s.tz || "VN", sim = !!s.simMode;
  ["VN", "CN"].forEach(k => {
    const el = $("tzCard" + k);
    if (!el) return;
    const on = tz === k;
    el.classList.toggle("border-indigo-500", on);
    el.classList.toggle("bg-indigo-50", on);
    el.classList.toggle("border-slate-200", !on);
  });
  const b = $("simBadge");
  if (b) {
    b.className = "text-[11px] font-black px-2 py-1 rounded " + (sim ? "bg-purple-100 text-purple-700" : "bg-emerald-100 text-emerald-700");
    b.textContent = sim ? "ĐANG CHẠY GIỜ TÙY CHỈNH" : "ĐANG CHẠY GIỜ THỰC";
  }
  const i = $("simInput");
  if (i && !i.value) i.value = new Date(nowMs() + off() * 36e5).toISOString().slice(0, 16);
  tickClocks();
}
async function pickTz(k) {
  cmsDb.settings.tz = k;
  paintTimeUI();
  try {
    await saveCmsDb({ settings: { tz: k } });
    renderOrd();
    renderLinks();
    toast("Đã chọn múi giờ " + (k === "CN" ? "Trung Quốc (UTC+8)" : "Việt Nam (UTC+7)"));
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}
async function applySim() {
  const m = String($("simInput").value || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return toast("Chọn ngày giờ trước!", "err");
  const target = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) - off() * 36e5, s = cmsDb.settings;
  s.simMode = true;
  s.simOffset = target - Date.now();
  try {
    await saveCmsDb({ settings: { simMode: true, simOffset: s.simOffset } });
    paintTimeUI();
    renderOrd();
    renderLinks();
    toast("Web đang chạy theo giờ tùy chỉnh");
    logEvent("warn", "Giờ hệ thống", "Bật giờ tùy chỉnh: " + fmtBank(target));
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}
async function clearSim() {
  const s = cmsDb.settings;
  s.simMode = false;
  s.simOffset = 0;
  try {
    await saveCmsDb({ settings: { simMode: false, simOffset: 0 } });
    $("simInput").value = "";
    paintTimeUI();
    renderOrd();
    renderLinks();
    toast("Đã về giờ thực");
    logEvent("ok", "Giờ hệ thống", "Tắt giờ tùy chỉnh");
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}

// ===================== GÓI / GIÁ =====================
const OLD_BY_DATA = { "100GB": "o1", "500GB": "o2", "1000GB": "o3" };
function normalizeModalPkg(p) {
  if (!p || typeof p !== "object") return null;
  const rawM = p.m !== undefined ? Number(p.m) : (p.time === "lifetime" ? 0 : (Number(p.time) || 1));
  const m = isNaN(rawM) ? 1 : rawM;
  const days = m === 0 ? 0 : (m === 12 ? 365 : m * 30);
  return {
    id: p.id || "",
    n: String(p.n ?? p.name ?? p.id ?? "").trim(),
    d: String(p.d ?? p.data ?? "").trim(),
    vnd: Number(p.vnd) || 0,
    cny: Number(p.cny) || 0,
    m,
    days,
    old: !!p.old,
    hideDp: !!p.hideDp
  };
}
function fmtModalPkgLabel(p) {
  const np = normalizeModalPkg(p);
  if (!np) return "";
  const prefix = np.old ? "[Giá cũ] " : "";
  const cnyPart = np.cny > 0 ? ` / ¥${trimNum(np.cny)}` : "";
  const dataPart = np.d ? ` (${np.d})` : "";
  return `${prefix}${np.n} - ${fmtVnd(np.vnd)}VND${cnyPart}${dataPart}`;
}
// Format chuẩn theo subtab Gói cước: tên gói – vnd/cny (dung lượng hiển thị)
function fmtPkgOptionFormat(p) {
  if (!p || typeof p !== "object") return "";
  const np = normalizeModalPkg(p);
  if (!np) return "";
  const prefix = np.old ? "[Giá cũ] " : "";
  const isCustom = !!(p.isCustom || p.id === "custom");
  const priceStr = isCustom
    ? String(p.price || "Liên hệ Admin").trim()
    : `${fmtVnd(np.vnd)}VND${np.cny > 0 ? `/¥${trimNum(np.cny)}` : ""}`;
  const dataPart = np.d ? ` (${np.d})` : "";
  return `${prefix}${np.n} – ${priceStr}${dataPart}`;
}
function getOrdPkgEntries() {
  const src = (Array.isArray(adminPkgsList) && adminPkgsList.length)
    ? adminPkgsList
    : (typeof getDefaultAdminPkgs === "function" ? getDefaultAdminPkgs() : []);
  const entries = [];
  const seen = new Set();
  src.forEach(dp => {
    if (!dp || !dp.id || dp.id === "custom" || dp.isCustom || seen.has(dp.id)) return;
    seen.add(dp.id);
    const np = normalizeModalPkg(dp);
    if (np) entries.push([np.id, fmtModalPkgLabel(np), np.days, np]);
  });
  Object.entries(PKG_DB).forEach(([k, v]) => {
    if (!v || seen.has(k) || !v.old) return;
    seen.add(k);
    const np = normalizeModalPkg({ id: k, ...v });
    if (np) entries.push([k, fmtModalPkgLabel(np), np.days, np]);
  });
  return entries;
}
function findModalPkgById(pid) {
  if (!pid || pid === "-1") return null;
  if (PKG_DB[pid]?.old) return normalizeModalPkg({ id: pid, ...PKG_DB[pid] });
  if (Array.isArray(adminPkgsList) && adminPkgsList.length) {
    const dp = adminPkgsList.find(x => x && x.id === pid && x.id !== "custom" && !x.isCustom);
    if (dp) return normalizeModalPkg(dp);
  }
  return PKG_DB[pid] ? normalizeModalPkg({ id: pid, ...PKG_DB[pid] }) : null;
}
function pkgOf(o) {
  if (!o) return null;
  if (o.pkgId) {
    const byId = findModalPkgById(o.pkgId);
    if (byId) return byId;
  }
  const total = Number(o.totalVnd) || 0;
  let data = String(o.pkgData || "").toUpperCase();
  const pkgTxt = String(o.pkg || "");
  if (!data && pkgTxt) {
    const gm = pkgTxt.match(/(\d+(?:\/\w+)?\s*GB(?:\s*\/\s*tháng)?)/i);
    if (gm) data = gm[1].replace(/\s+/g, "");
  }
  const isPkgOld = /\[Giá cũ\]|\(giá cũ\)/i.test(pkgTxt);
  const allEntries = getOrdPkgEntries().map(e => e[3]);
  if (pkgTxt) {
    const exactLblMatch = getOrdPkgEntries().find(e => e[1] === pkgTxt);
    if (exactLblMatch) return exactLblMatch[3];
    const matched = allEntries.find(p =>
      (!!p.old === isPkgOld) &&
      (!data || p.d.toUpperCase() === data.toUpperCase()) &&
      pkgTxt.toLowerCase().includes(String(p.n || "").toLowerCase())
    ) || Object.entries(PKG_DB).map(([id, v]) => ({ id, ...v })).find(p =>
      (!!p.old === isPkgOld) &&
      (!data || p.d.toUpperCase() === data.toUpperCase()) &&
      pkgTxt.toLowerCase().includes(String(p.n || "").toLowerCase())
    );
    if (matched) return matched;
  }
  if (total > 0 && OLD_BY_DATA[data.toUpperCase()]) {
    const op = normalizeModalPkg({ id: OLD_BY_DATA[data.toUpperCase()], ...PKG_DB[OLD_BY_DATA[data.toUpperCase()]] });
    const np = allEntries.find(p => !p.old && p.d.toUpperCase() === data.toUpperCase());
    if (isPkgOld && op) return op;
    if (op && total % op.vnd === 0 && total / op.vnd <= 36) return op;
    if (np && total % np.vnd === 0 && total / np.vnd <= 36) return np;
  }
  const found = allEntries.find(p => !p.old && p.n === o.pkgName && p.d === (o.pkgData || data))
    || allEntries.find(p => p.n === o.pkgName && p.d === (o.pkgData || data));
  if (found) return found;
  return null;
}
const pkgLabel = o => {
  const p = pkgOf(o);
  return p ? `${p.old ? "[Giá cũ] " : ""}${p.n} - ${fmtVnd(p.vnd)}VND${p.d ? ` (${p.d})` : ""}` : (o?.pkg || [o?.pkgName, o?.pkgData].filter(Boolean).join(" - ") || "—");
};
// Số tháng: days/30; doanh thu chỉ tính phần nguyên (6.5 tháng => 6). Không làm tròn lên.
const fmtMonths = d => {
  d = Number(d) || 0;
  return d > 0 ? String(Math.floor(d / 30)) : "";
};
function ordMonths(o) {
  const p = pkgOf(o);
  if (p && p.m === 0) return 0;
  const d = Number(o.days);
  if (d > 0) return Math.floor(d / 30);
  return (p ? p.m : 1) * (Number(o.qty) || 1);
}
function webLabel(v, wu) {
  const t = String(v || "") + " " + String(wu || "");
  if (/vpntrinhhg3|lucastanora/i.test(t)) return "Web 3";
  if (/vpntrinhhg2|onepiece/i.test(t)) return "Web 2";
  if (/vpntrinhhg\.|doicucden/i.test(t)) return "Web 1";
  return v ? String(v).replace(/^https?:\/\//, "").replace(/\/$/, "") : "—";
}
let myWebIndex = /vpntrinhhg2|onepiece/i.test(location.hostname) ? 2 : /vpntrinhhg\.|doicucden/i.test(location.hostname) ? 1 : 3;
function getMe() {
  const n = myWebIndex || 3;
  return { n, field: "info" + n, PD: PDS[n] || PDS[3] };
}
function linkBottom(l) {
  if (!l) return '<span class="text-purple-600 font-bold">Vĩnh viễn</span>';
  let exp = "";
  if (l.manualExp === true) {
    exp = l.expDate || "";
  } else {
    if (l.orderId) {
      const od = ordersDb.find(o => normId(o.id) === normId(l.orderId));
      if (od && od.expDate) exp = od.expDate;
    }
    if (!exp && l.masked) {
      const od = ordersDb.find(o => o.info1 === l.masked || o.info2 === l.masked || o.info3 === l.masked);
      if (od && od.expDate) exp = od.expDate;
    }
    if (!exp) exp = l.expDate || "";
  }

  if (!exp) {
    return '<span class="text-slate-400 font-medium">Chưa xác định</span>';
  }
  if (isLife(exp)) {
    return '<span class="text-purple-600 font-bold">Vĩnh viễn</span>';
  }

  // Chuẩn hóa xóa bỏ giờ HH:mm, chỉ lấy ngày DD/MM/YYYY
  const cleanDmy = String(exp).trim().split(/\s+/)[0];
  try {
    if (typeof dayjs !== "undefined") {
      const ms = parseAny(cleanDmy);
      if (ms > 0) {
        const target = dayjs(ms).tz(TZN()).startOf('day');
        const now = dayjs(nowMs()).tz(TZN()).startOf('day');
        const daysLeft = target.diff(now, 'day');
        if (daysLeft >= 0 && daysLeft <= 3) {
          return `<span class="text-orange-500 font-bold">${esc(cleanDmy)}</span>`;
        }
        if (daysLeft < 0) {
          return `<span class="text-red-600 font-bold">${esc(cleanDmy)}</span>`;
        }
      }
    }
  } catch (e) {}

  return `<span class="text-slate-500 font-medium">${esc(cleanDmy)}</span>`;
}
const payOf = o => /alipay/i.test(o.method || "") ? "Alipay" : /weixin|wechat/i.test(o.method || "") ? "Weixin" : "Bank";

// ===================== API + ĐĂNG NHẬP =====================
let TOKEN = localStorage.getItem(SITE_KEY + "_tok") || "";
let myDev = localStorage.getItem(SITE_KEY + "_dev") || "";
if (!myDev) {
  myDev = "DEV-" + genHex(9).toUpperCase();
  localStorage.setItem(SITE_KEY + "_dev", myDev);
}
// api from ./api.js
// aj from api.js
const logEvent = (lvl, act, msg, ref) => api("/api/admin/log", { method: "POST", body: { lvl, act, msg, ref } }).catch(() => {});
let adminPollTimer = null, adminStatusTimer = null, adminClockTimer = null, adminVisibilityBound = false;
function clearAdminIntervals() {
  if (adminPollTimer) { clearInterval(adminPollTimer); adminPollTimer = null; }
  if (adminStatusTimer) { clearInterval(adminStatusTimer); adminStatusTimer = null; }
  if (adminClockTimer) { clearInterval(adminClockTimer); adminClockTimer = null; }
}
function toLogin(msg) {
  TOKEN = "";
  clearAdminIntervals();
  if (typeof clearTxPoll === "function") clearTxPoll();
  if (typeof adminSessionSubTabs === "object") {
    for (const k of Object.keys(adminSessionSubTabs)) delete adminSessionSubTabs[k];
  }
  localStorage.removeItem(SITE_KEY + "_tok");
  document.documentElement.classList.remove("has-tok");
  $("main").classList.add("hidden");
  $("hdr").classList.add("hidden");
  $("hdr").style.display = "none";
  $("loginWrap").classList.remove("hidden");
  if (msg) toast(msg, "warn");
}
async function doLogin() {
  const pwEl = $("pwInput");
  if (!pwEl || !pwEl.value) {
    toast("Vui lòng nhập mật khẩu quản trị", "warn");
    pwEl?.focus();
    return;
  }
  const btn = $("loginBtn");
  btn.disabled = true;
  try {
    const r = await api("/api/admin/login", {
      method: "POST",
      body: {
        password: $("pwInput").value,
        dev: { id: myDev, ua: navigator.userAgent.slice(0, 70) }
      },
      noRedirect: true
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.token) {
      TOKEN = j.token;
      localStorage.setItem(SITE_KEY + "_tok", TOKEN);
      $("pwInput").value = "";
      startApp(true);
    } else toast(j.error || "Đăng nhập thất bại", "err");
  } catch (e) {
    toast("Không kết nối được Worker: " + e.message, "err");
  }
  btn.disabled = false;
}
function doLogout() {
  localStorage.removeItem(SITE_KEY + "_tok");
  location.reload();
}
function resetAndHardReload() {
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
  } catch (e) {}
  window.location.reload(true);
}

// ===================== DỮ LIỆU =====================
let ordersDb = [], linksDb = [], linkPoolDb = [], dataReqDb = [], deadDb = [], devicesDb = [], cmsDb = { settings: {}, link_origins: {} }, guides = {}, txData = [], lastTxError = "";
let curOrdTab = "success", curTxTab = "giamsat", logsData = { worker: [], d1: [] }, lastSig = {}, modalInit = {}, modalNew = false, modalOldId = "", upgInit = "";
const isMailMaster = () => cmsDb.settings.emailRole === "master";
const expLocked = () => !!(cmsDb.settings && cmsDb.settings.lockExpiry);
const lockFulfillOn = () => !!(cmsDb.settings && cmsDb.settings.lockFulfill);
const mailOnSaveOn = () => {
  if (cmsDb && cmsDb.settings && cmsDb.settings.mailOnSave !== undefined) {
    return !!cmsDb.settings.mailOnSave;
  }
  try {
    return localStorage.getItem(SITE_KEY + "_mailOnSave") !== "0";
  } catch {
    return true;
  }
};
const manualEditOn = () => {
  if (cmsDb && cmsDb.settings && cmsDb.settings.manualEdit !== undefined) {
    return !!cmsDb.settings.manualEdit;
  }
  try {
    return localStorage.getItem(SITE_KEY + "_manualEdit") === "1";
  } catch {
    return false;
  }
};

// Link đã xóa KHÔNG được quay lại: mọi link có id nằm trong "Đã xóa" (server) hoặc trong tombstone cục bộ đều bị loại khỏi danh sách active
// trước khi hiển thị / trước khi ghi ngược lên ALL_LINKS (tự chữa nếu Worker/Cron/nguồn cũ ghi đè lại).
const tombGet = () => {
  try {
    return JSON.parse(localStorage.getItem(SITE_KEY + "_delLinks") || "[]");
  } catch { return [];
  }
};
const tombSet = a => {
  try {
    localStorage.setItem(SITE_KEY + "_delLinks", JSON.stringify(a.slice(-600)));
  } catch {}
};
const addTomb = l => {
  const a = tombGet();
  if (!a.some(t => t.id === l.id)) a.push({ id: l.id, ts: Date.now() });
  tombSet(a);
};
const rmTomb = id => tombSet(tombGet().filter(t => t.id !== id));
const isDeleted = l => !!l && (deadDb.some(d => d.id === l.id) || tombGet().some(t => t.id === l.id));
function healLinks() {
  const n = linksDb.length;
  linksDb = linksDb.filter(l => !isDeleted(l));
  return n - linksDb.length;
}

let lastSbError = null;
let warehouseEpoch = 0;
let switchingWarehouse = false;
let relinkApplying = false;

function getRelinkBackupEnabled() {
  try {
    return localStorage.getItem(SITE_KEY + "_relinkBackup") !== "0";
  } catch (e) {
    return true;
  }
}

function syncRelinkBackupUI() {
  const on = getRelinkBackupEnabled();
  const tog = $("toggleRelinkBackup");
  const lbl = $("relinkBackupStatusLabel");
  if (tog) tog.checked = on;
  if (lbl) {
    lbl.className = on ? "text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0" : "text-[11px] font-black px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600 shrink-0";
    lbl.textContent = on ? "BẬT" : "TẮT";
  }
}

function toggleRelinkBackup(checked) {
  try {
    localStorage.setItem(SITE_KEY + "_relinkBackup", checked ? "1" : "0");
  } catch (e) {}
  syncRelinkBackupUI();
  toast(checked ? "Đã BẬT gửi backup Telegram trước khi Quét/Map lại" : "Đã TẮT backup trước khi Quét/Map lại", checked ? "info" : "warn");
}

function resetWarehouseScopedState(nextIsTest) {
  warehouseEpoch++;
  const active = !!nextIsTest;
  isTestModeActive = active;
  setServerTestMode(active);
  try {
    localStorage.setItem(SITE_KEY + "_testMode", active ? "1" : "0");
    const url = new URL(window.location.href);
    if (active) url.searchParams.set("test", "1");
    else url.searchParams.delete("test");
    window.history.replaceState(window.history.state || {}, "", url.toString());
  } catch (e) {}
  if ($("toggleTestMode")) $("toggleTestMode").checked = active;
  updateTestModeUI();
  ordersDb = [];
  lastSig.o = "";
  if (typeof healingOrderIds !== "undefined") healingOrderIds.clear();
  if (typeof rsItems !== "undefined") rsItems = [];
  if (typeof rmItems !== "undefined") rmItems = [];
  if (typeof rsLastBody !== "undefined") rsLastBody = null;
  if (typeof rmLastBody !== "undefined") rmLastBody = null;
  if ($("rsResult")) $("rsResult").innerHTML = '<div class="text-xs text-slate-400 italic">Đã chuyển kho. Bấm nút phía trên để kiểm tra ô info của kho hiện tại.</div>';
  if ($("rmResult")) $("rmResult").innerHTML = '<div class="text-xs text-slate-400 italic">Đã chuyển kho. Bấm nút phía trên để tìm link map lại ở kho hiện tại.</div>';
  if ($("rsApply")) $("rsApply").classList.add("hidden");
  if ($("rmApply")) $("rmApply").classList.add("hidden");
  if ($("checkProgressBox")) $("checkProgressBox").classList.add("hidden");
  renderOrd();
  renderCheckTab();
}

function applyPoll(j, expectedEpoch = null, expectedIsTest = null) {
  if (!j) return false;
  if (expectedEpoch !== null && expectedEpoch !== warehouseEpoch) return false;
  if (expectedIsTest !== null && j.isTest !== undefined && Boolean(j.isTest) !== Boolean(expectedIsTest)) return false;
  if (expectedEpoch === null && switchingWarehouse) return false;
  lastSbError = (j.sbOk === false || j.sbError) ? (j.sbError || "Không thể kết nối Supabase") : null;
  ordersDb = arr(j.orders);
  linksDb = arr(j.links);
  healLinks();
  linkPoolDb = arr(j.pool);
  dataReqDb = arr(j.data_requests);
  if (j.isTest !== undefined && typeof isTestModeActive !== "undefined") {
    isTestModeActive = !!j.isTest;
    setServerTestMode(isTestModeActive);
    try {
      localStorage.setItem(SITE_KEY + "_testMode", isTestModeActive ? "1" : "0");
      const url = new URL(window.location.href);
      if (isTestModeActive) url.searchParams.set("test", "1");
      else url.searchParams.delete("test");
      window.history.replaceState(window.history.state || {}, "", url.toString());
    } catch (e) {}
    if ($("toggleTestMode")) $("toggleTestMode").checked = isTestModeActive;
    updateTestModeUI();
  }
  return true;
}
function safeRun(label, fn) {
  try {
    return fn();
  } catch (e) {
    console.warn("[Admin UI]", label, e);
  }
}

async function fetchAll(msg, throwOnError = false, explicitIsTest = undefined) {
  const reqTest = explicitIsTest !== undefined ? !!explicitIsTest : isTestModeActive;
  const myEpoch = warehouseEpoch;
  try {
    const [pollRes, cmsRes, deadRes, devsRes, gRes, pkgsRes] = await Promise.allSettled([aj("/api/admin/poll", { isTest: reqTest }), aj("/api/cms", { isTest: reqTest }), aj("/api/deadlinks", { isTest: reqTest }), aj("/api/devices", { isTest: reqTest }), aj("/api/guides", { isTest: reqTest }), aj("/api/packages", { isTest: reqTest })]);
    if (myEpoch !== warehouseEpoch) return null;
    if (pollRes.status !== "fulfilled") {
      throw pollRes.reason || new Error("Không tải được dữ liệu chính (/api/admin/poll)");
    }
    const poll = pollRes.value;
    if (poll && poll.isTest !== undefined && Boolean(poll.isTest) !== reqTest) return null;

    const failedParts = [];
    if (pkgsRes?.status === "fulfilled") {
      const pj = pkgsRes.value;
      if (Array.isArray(pj?.packages) && pj.packages.length) {
        adminPkgsList = pj.packages;
        window.adminPkgsList = adminPkgsList;
      } else if (Array.isArray(pj) && pj.length) {
        adminPkgsList = pj;
        window.adminPkgsList = adminPkgsList;
      }
    }
    if (deadRes.status === "fulfilled") {
      deadDb = arr(deadRes.value);
    } else {
      failedParts.push("deadlinks");
      console.warn("[fetchAll] deadlinks failed:", deadRes.reason);
    }

    if (!applyPoll(poll, myEpoch, reqTest)) return null;

    if (cmsRes.status === "fulfilled") {
      const cms = cmsRes.value;
      cmsDb = cms && typeof cms === "object" && !Array.isArray(cms) ? cms : {};
      cmsDb.settings = cmsDb.settings || {};
      cmsDb.link_origins = cmsDb.link_origins || {};
      if (typeof loadAdminFaqs === "function") loadAdminFaqs();
    } else {
      failedParts.push("cms");
      cmsDb = cmsDb && typeof cmsDb === "object" ? cmsDb : {};
      cmsDb.settings = cmsDb.settings || {};
      cmsDb.link_origins = cmsDb.link_origins || {};
      console.warn("[fetchAll] cms failed:", cmsRes.reason);
    }

    if (devsRes.status === "fulfilled") {
      devicesDb = arr(devsRes.value);
    } else {
      failedParts.push("devices");
      console.warn("[fetchAll] devices failed:", devsRes.reason);
    }

    if (gRes.status === "fulfilled") {
      const g = gRes.value;
      guides = g && typeof g === "object" ? g : {};
    } else {
      failedParts.push("guides");
      console.warn("[fetchAll] guides failed:", gRes.reason);
    }

    // AGENTS.md Quy tắc 40 & 44: fetchAll chỉ đọc dữ liệu hiển thị, không tự ý ghi KV khi vừa tải trang
    linksDb.forEach(l => {
      if (l.orig && !isLockedPoolUrl(l.orig) && !linkPoolDb.find(p => p.url === l.orig)) {
        linkPoolDb.push({
          id: "POOL-" + Date.now() + Math.floor(Math.random() * 100),
          url: l.orig,
          gb: "",
          remainGb: "",
          exp: l.expDate || "",
          max: ""
        });
      }
    });
    lastSig = {
      o: JSON.stringify(ordersDb),
      l: JSON.stringify(linksDb),
      p: JSON.stringify(linkPoolDb),
      d: JSON.stringify(dataReqDb)
    };
    safeRun("renderOrd", renderOrd);
    safeRun("renderCheckTab", renderCheckTab);
    safeRun("renderDataRequests", renderDataRequests);
    safeRun("renderLinks", renderLinks);
    safeRun("renderDead", renderDead);
    safeRun("renderDev", renderDev);
    safeRun("loadSettingsUI", loadSettingsUI);
    safeRun("renderCouponAdmin", renderCouponAdmin);
    safeRun("renderFlashSaleAdmin", renderFlashSaleAdmin);
    safeRun("renderGiftRulesAdmin", renderGiftRulesAdmin);
    if (!cmsMod.getMeta("curArtsReady") && gRes.status === "fulfilled") safeRun("initGuides", initGuides);
    safeRun("loadStatus", loadStatus);
    if (failedParts.length) toast("Một số mục tải lỗi: " + failedParts.join(", "), "warn");
    else if (msg) toast("Đã làm mới dữ liệu!");
    return poll;
  } catch (e) {
    if (e.message !== "401") toast("Lỗi tải dữ liệu: " + e.message, "err");
    if (throwOnError) throw e;
    return null;
  }
}
const LOCK_ORIG = "dabikhoa";
const isLockedPoolUrl = u => {
  const s = String(u || "").trim().toLowerCase();
  return s === "dabikhoa" || s === "da_bi_khoa";
};
let isPolling = false;
let linksMutationSeq = 0;
async function pollMain() {
  const anyModalOpen = document.querySelector('#mOrd:not(.hidden), #mRootEdit:not(.hidden), #mLnk:not(.hidden), #mCouponModal:not(.hidden), #mGiftRuleModal:not(.hidden)');
  if (isPolling || document.hidden || !TOKEN || switchingWarehouse || anyModalOpen) return;
  isPolling = true;
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;
  const seqSnap = linksMutationSeq;
  try {
    const j = await aj("/api/admin/poll", { isTest: reqTest });
    if (myEpoch !== warehouseEpoch || switchingWarehouse || seqSnap !== linksMutationSeq) return;
    if (document.querySelector('#mOrd:not(.hidden), #mRootEdit:not(.hidden), #mLnk:not(.hidden), #mCouponModal:not(.hidden), #mGiftRuleModal:not(.hidden)')) return;
    if (j && j.isTest !== undefined && Boolean(j.isTest) !== reqTest) return;
    const s = {
      o: JSON.stringify(arr(j.orders)),
      l: JSON.stringify(arr(j.links)),
      p: JSON.stringify(arr(j.pool)),
      d: JSON.stringify(arr(j.data_requests))
    };
    const oldPending = dataReqDb.filter(r => r.status === "pending").length;
    if (!applyPoll(j, myEpoch, reqTest)) return;
    if (s.o !== lastSig.o) {
      safeRun("poll:renderOrd", renderOrd);
      safeRun("poll:renderCheckTab", renderCheckTab);
      if ($("t-rev") && !$("t-rev").classList.contains("hidden")) safeRun("poll:renderRevenue", renderRevenue);
    }
    if (s.l !== lastSig.l || s.p !== lastSig.p) safeRun("poll:renderLinks", renderLinks);
    if (s.d !== lastSig.d) {
      safeRun("poll:renderDataRequests", renderDataRequests);
      if (dataReqDb.filter(r => r.status === "pending").length > oldPending) toast("Có yêu cầu dung lượng mới!", "warn");
    }
    lastSig = s;
  } catch (e) {
    if (e && e.message !== "401") console.warn("[pollMain]", e.message || e);
  } finally {
    isPolling = false;
  }
}

// ===================== TAB NAVIGATION =====================
const MOBILE_MAIN_TABS = ['t-ord', 't-lnk', 't-check', 't-trans', 't-more'];
const MORE_SUB_TABS = ['t-pkg', 't-rev', 't-mail', 't-cms', 't-settings', 't-more'];
let curSettingsTab = "setweb";
let curWebSubTab = "ui";
let adminEntryWasMore = false;

const adminSessionSubTabs = {};
function saveAdminSubTab(tabId, val) {
  if (tabId && val !== undefined) adminSessionSubTabs[tabId] = String(val);
}
function getAdminSubTab(tabId, fallback = "") {
  return adminSessionSubTabs[tabId] || fallback;
}
function getAdminSwipeTargetTab(curTabId, dir) {
  const idx = MOBILE_MAIN_TABS.indexOf(curTabId);
  if (idx < 0) return null;
  if (dir === 'left' && idx < MOBILE_MAIN_TABS.length - 1) return MOBILE_MAIN_TABS[idx + 1];
  if (dir === 'right' && idx > 0) return MOBILE_MAIN_TABS[idx - 1];
  return null;
}
function buildAdminHistoryState(tabId) {
  const st = { tab: tabId || getCurrentAdminTab() };
  st.checkSub = curCheckSubTab;
  st.txSub = curTxTab;
  st.revTab = typeof revMod !== 'undefined' ? revMod.getRevTab() : getAdminSubTab('t-rev', 'over');
  if (typeof revMod !== 'undefined') st.revMonth = revMod.getRevMonth();
  if (typeof revMod !== 'undefined' && revMod.getRevPayView() !== undefined) st.revPayView = revMod.getRevPayView();
  st.pkgSub = getAdminSubTab('t-pkg', 'cards');
  st.deadSub = typeof deadMod !== 'undefined' ? deadMod.getCurDeadTab() : 'links';
  st.mailSub = typeof mailMod !== 'undefined' ? mailMod.getMcTab() : 'sys';
  st.settingsSub = getAdminSubTab('t-settings', curSettingsTab || 'setweb');
  st.webSub = getAdminSubTab('t-settings_web', curWebSubTab || 'ui');
  if (st.tab === 't-cms' && typeof cmsMod !== 'undefined') {
    const _curArt = cmsMod.getMeta('curArt');
    st.cmsTab = cmsMod.getMeta('curCms');
    st.inEditor = !!(_curArt && $("cmsEditorWrap") && !$("cmsEditorWrap").classList.contains("hidden"));
    st.cmsArt = st.inEditor ? (_curArt || '') : '';
  }
  return st;
}
function replaceCurrentAdminNav(tabId) {
  if (isNavigatingFromHistory || typeof window === 'undefined' || !history?.replaceState) return;
  try {
    history.replaceState(buildAdminHistoryState(tabId), '', location.href);
  } catch (e) {}
}
function getCurrentAdminTab() {
  const active = TABS.find(([t]) => $(t) && !$(t).classList.contains("hidden"));
  return active ? active[0] : (localStorage.getItem(SITE_KEY + "_lastTab") || "t-ord");
}
function adminBackFromDeepTab() {
  const inCmsEditor = $("cmsEditorWrap") && !$("cmsEditorWrap").classList.contains("hidden");
  if (adminEntryWasMore && !inCmsEditor && !history.state?.inEditor && typeof window !== 'undefined' && history.length > 1) {
    history.back();
    return;
  }
  go('t-more');
}
window.adminBackFromDeepTab = adminBackFromDeepTab;

let adminSwipeBound = false;
function initAdminMobileSwipe() {
  if (adminSwipeBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  const host = $('main');
  if (!host) return;
  adminSwipeBound = true;
  let sx = 0, sy = 0, st = 0, ignore = false;
  host.addEventListener('touchstart', (e) => {
    ignore = true;
    if (window.innerWidth >= 768 || e.touches.length !== 1) return;
    if (document.querySelector('#mOrd:not(.hidden), #mRootEdit:not(.hidden), #mLnk:not(.hidden), #mCouponModal:not(.hidden), #mGiftRuleModal:not(.hidden)')) return;
    const t0 = e.touches[0];
    if (t0.clientX < 24 || t0.clientX > window.innerWidth - 24) return;
    const tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('input, textarea, select, [contenteditable="true"], .ql-editor, .ql-toolbar, .overflow-x-auto, table, .grip, .grip-cat, .grip-pkg, .grip-faq, .grip-ft-col, .grip-ft-link')) return;
    sx = t0.clientX;
    sy = t0.clientY;
    st = Date.now();
    ignore = false;
  }, { passive: true });
  host.addEventListener('touchend', (e) => {
    if (ignore || !e.changedTouches || !e.changedTouches.length) return;
    ignore = true;
    if (Date.now() - st > 650) return;
    const t1 = e.changedTouches[0];
    const dx = t1.clientX - sx;
    const dy = t1.clientY - sy;
    if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    const nextTab = getAdminSwipeTargetTab(getCurrentAdminTab(), dx < 0 ? 'left' : 'right');
    if (nextTab) go(nextTab);
  }, { passive: true });
}

function switchPkgSubTab(tab, fromHistory = false) {
  saveAdminSubTab("t-pkg", tab);
  $("pane-pkg-cards").classList.toggle("hidden", tab !== "cards");
  if ($("pane-pkg-salecoupon")) $("pane-pkg-salecoupon").classList.toggle("hidden", tab !== "salecoupon" && tab !== "sale" && tab !== "coupon");
  if ($("pane-pkg-sale")) $("pane-pkg-sale").classList.toggle("hidden", tab !== "salecoupon" && tab !== "sale");
  if ($("pane-pkg-coupon")) $("pane-pkg-coupon").classList.toggle("hidden", tab !== "salecoupon" && tab !== "coupon");
  $("pane-pkg-fulfill").classList.toggle("hidden", tab !== "fulfill");

  $("btn-pkg-cards").classList.toggle("active", tab === "cards");
  if ($("btn-pkg-salecoupon")) $("btn-pkg-salecoupon").classList.toggle("active", tab === "salecoupon" || tab === "sale" || tab === "coupon");
  if ($("btn-pkg-sale")) $("btn-pkg-sale").classList.toggle("active", tab === "sale");
  if ($("btn-pkg-coupon")) $("btn-pkg-coupon").classList.toggle("active", tab === "coupon");
  $("btn-pkg-fulfill").classList.toggle("active", tab === "fulfill");

  if (tab === "salecoupon" || tab === "sale" || tab === "coupon") {
    renderFlashSaleAdmin();
    renderCouponAdmin();
    renderGiftRulesAdmin();
  }
  if (tab === "fulfill") loadFulfillmentConfig();
  if (!fromHistory) replaceCurrentAdminNav("t-pkg");
}
window.switchPkgSubTab = switchPkgSubTab;

const DESKTOP_TAB_ORDER = ["t-ord", "t-lnk", "t-check", "t-trans", "t-pkg", "t-rev", "t-mail", "t-cms", "t-settings"];
const DESKTOP_TAB_ALIAS = { "t-dead": "t-lnk" };

function buildTabs() {
  const byId = new Map(TABS.map(t => [t[0], t]));
  const desktopTabs = DESKTOP_TAB_ORDER.map(id => byId.get(id)).filter(Boolean);
  $("tabBar").innerHTML = desktopTabs.map(([id, ic, lb]) => `
    <button onclick="go('${id}')" id="btn-${id}" class="tab-btn inline-flex items-center px-2.5 lg:px-3 py-1.5 rounded-xl font-bold text-xs xl:text-[13px] justify-center gap-1.5 whitespace-nowrap shrink-0 relative">
      <i class="fas ${ic}"></i>
      <span>${lb}</span>
      ${id==='t-trans'?'<span id="transBadge" class="hidden inline-flex items-center justify-center bg-red-500 text-white text-[10px] min-w-[18px] h-[18px] px-1.5 rounded-full font-black leading-none">!</span>':''}
      ${id==='t-check'?'<span id="checkBadge" class="hidden inline-flex items-center justify-center bg-purple-600 text-white text-[10px] min-w-[18px] h-[18px] px-1.5 rounded-full font-black leading-none">0</span>':''}
    </button>
  `).join("");
}

function go(id, fromHistory) {
  if (id === "t-sales") id = "t-pkg";
  if (id === "t-func") id = "t-ord";
  if (!TABS.some(t => t[0] === id)) id = "t-ord";
  const prevTab = getCurrentAdminTab();
  if (!fromHistory && prevTab !== id) {
    adminEntryWasMore = prevTab === 't-more' && MORE_SUB_TABS.includes(id) && id !== 't-more';
  }
  TABS.forEach(([t]) => {
    const el = $(t);
    if (el) {
      el.classList.add("hidden");
      el.classList.remove("prism-tab-enter-slide", "prism-tab-enter-fade");
    }
    const b = $("btn-" + t);
    if (b) {
      b.classList.remove("active");
    }
  });
  const target = $(id);
  const isLinkSubPeerSwitch = (prevTab === "t-lnk" && id === "t-dead") || (prevTab === "t-dead" && id === "t-lnk");
  if (target) {
    target.classList.remove("hidden");
    const animKind = (typeof loadPrismTheme === "function" ? loadPrismTheme().tabAnimation : "slide") === "fade" ? "prism-tab-enter-fade" : "prism-tab-enter-slide";
    if (!fromHistory && prevTab !== id && !isLinkSubPeerSwitch) target.classList.add(animKind);
  }
  const desktopId = DESKTOP_TAB_ALIAS[id] || id;
  const a = $("btn-" + desktopId);
  if (a) {
    a.classList.add("active");
  }

  // Đồng bộ thanh điều hướng đáy Mobile (4 tab chính + 1 tab Thêm ngang hàng) & nút Back ngữ cảnh trên header
  const activeSlot = id === "t-dead" ? "t-lnk" : (MORE_SUB_TABS.includes(id) ? "t-more" : id);
  MOBILE_MAIN_TABS.forEach(k => {
    const btn = $('bnav-' + k);
    if (!btn) return;
    btn.classList.remove('text-indigo-700', 'text-indigo-600', 'active');
    btn.classList.add('text-slate-400');
  });
  const activeBtn = $('bnav-' + activeSlot);
  if (activeBtn) {
    activeBtn.classList.add('text-indigo-600', 'active');
    activeBtn.classList.remove('text-slate-400', 'text-slate-600');
  }

  const backBtn = $('hdrBackBtn');
  const brandWrap = $('hdrBrandWrap');
  const subTitle = $('hdrSubTitle');
  const isDeepSubPage = MORE_SUB_TABS.includes(id) && id !== 't-more';
  if (backBtn) {
    backBtn.classList.toggle('hidden', !isDeepSubPage);
    backBtn.classList.toggle('inline-flex', isDeepSubPage);
  }
  if (brandWrap) {
    brandWrap.classList.toggle('hidden', isDeepSubPage);
    brandWrap.classList.add('md:block');
  }
  if (subTitle) {
    const tabMeta = TABS.find(t => t[0] === id);
    subTitle.textContent = isDeepSubPage && tabMeta ? tabMeta[2] : '';
    subTitle.classList.toggle('hidden', !isDeepSubPage);
  }

  localStorage.setItem(SITE_KEY + "_lastTab", id);

  try {
    if (id === "t-ord") {
      updateOrderTogglesUI();
    }
    if (id === "t-pkg") {
      loadAdminPkgs();
      loadFulfillmentConfig();
      const savedSub = getAdminSubTab("t-pkg", "cards");
      switchPkgSubTab(savedSub, true);
    }
    if (id === "t-check") {
      renderCheckTab();
      const savedSub = getAdminSubTab("t-check", "data");
      switchCheckSubTab(savedSub, true);
    }
    if (id === "t-dead") {
      const savedDead = getAdminSubTab("t-dead", deadMod.getCurDeadTab() || "links");
      switchDeadSubTab(savedDead, true);
    }
    if (id === "t-lnk") renderLinks();
    if (id === "t-settings") {
      loadSettingsUI();
      loadStatus();
      loadQuota();
      const savedSub = getAdminSubTab("t-settings", "setweb");
      switchSettingsTab(savedSub, true);
    }
    if (id === "t-rev") {
      const savedRev = getAdminSubTab("t-rev", revMod.getRevTab() || "over");
      if (REV_TABS.some(x => x[0] === savedRev)) revMod.setRevTabState(savedRev);
      renderRevenue();
    }
    if (id === "t-trans") {
      localStorage.setItem(SITE_KEY + "_txSeen", Date.now());
      const exCntNow = txData.filter(t => /unmatched|review|mismatch/.test(t.status)).length;
      const tb = $("transBadge");
      if (tb) { tb.innerText = exCntNow; tb.classList.toggle("hidden", exCntNow === 0); }
      const tbm = $("transBadgeMobile");
      if (tbm) { tbm.innerText = exCntNow; tbm.classList.toggle("hidden", exCntNow === 0); }
      const savedTx = getAdminSubTab("t-trans", curTxTab || "giamsat");
      switchTxTab(savedTx, true);
      if (!txData.length) loadTx(true);
    }
    if (id === "t-mail") renderMailComposer();
    if (id === "t-cms" && cmsMod.getMeta("curArtsReady")) renderGuideAll();
  } catch (e) {
    console.error("go(" + id + ") lỗi:", e);
    toast("Lỗi mở tab: " + e.message, "err");
  }

  if (!fromHistory && typeof history !== 'undefined' && history.pushState) {
    const hName = '#' + id.replace('t-', '');
    const st = buildAdminHistoryState(id);
    if (location.hash !== hName || !history.state || history.state.tab !== id) {
      history.pushState(st, '', hName);
    } else {
      history.replaceState(st, '', hName);
    }
  }
  restoreAdminScroll(id, !!fromHistory);
}

let isNavigatingFromHistory = false;
let skipModalPop = false;
function recordAdminNav(state) {
  if (isNavigatingFromHistory || typeof window === 'undefined') return;
  try {
    const cur = history.state || {};
    if (JSON.stringify(cur) === JSON.stringify(state)) return;
    history.pushState(state, '', location.href);
  } catch (e) {}
}
window.recordAdminNav = recordAdminNav;

function syncAdminModalScrollLock() {
  if (typeof document === 'undefined') return;
  const anyOpen = document.querySelector('#mOrd:not(.hidden), #mRootEdit:not(.hidden), #mLnk:not(.hidden), #mCouponModal:not(.hidden), #mGiftRuleModal:not(.hidden)');
  document.body.style.overflow = anyOpen ? 'hidden' : '';
}

function pushAdminModalState(modalId) {
  syncAdminModalScrollLock();
  if (isNavigatingFromHistory || typeof window === 'undefined') return;
  try {
    const cur = history.state && typeof history.state === 'object' ? history.state : { tab: localStorage.getItem(SITE_KEY + "_lastTab") || "t-ord" };
    if (cur.modal === modalId) return;
    history.pushState({ ...cur, modal: modalId }, '', location.href);
  } catch (e) {}
}

function closeAdminModal(id) {
  const el = $(id);
  if (el) {
    el.classList.add("hidden");
    const sheet = el.querySelector('.glass-card') || el.querySelector('[id$="Handle"]')?.parentElement;
    if (sheet) sheet.style.transform = '';
  }
  syncAdminModalScrollLock();
  if (!isNavigatingFromHistory && typeof window !== 'undefined' && history.state && history.state.modal === id) {
    skipModalPop = true;
    try {
      history.back();
    } catch (e) {
      skipModalPop = false;
    }
  }
}

window.addEventListener('popstate', (event) => {
  if (skipModalPop) {
    skipModalPop = false;
    return;
  }
  // Khi vuốt quay lại hoặc bấm back: Ưu tiên đóng Modal đang mở trước
  const openModal = document.querySelector('#mOrd:not(.hidden), #mRootEdit:not(.hidden), #mLnk:not(.hidden), #mCouponModal:not(.hidden), #mGiftRuleModal:not(.hidden)');
  if (openModal) {
    openModal.classList.add('hidden');
    const sheet = openModal.querySelector('.glass-card') || openModal.querySelector('[id$="Handle"]')?.parentElement;
    if (sheet) sheet.style.transform = '';
    syncAdminModalScrollLock();
    return;
  }

  const s = event.state;
  if (!s || !s.tab) {
    const cmsEditor = $("cmsEditorWrap");
    if (cmsEditor && !cmsEditor.classList.contains("hidden")) {
      closeCmsEditor(true);
      return;
    }
    const hash = location.hash.replace('#', '');
    const tabId = hash ? 't-' + hash : 't-ord';
    if (TABS.some(t => t[0] === tabId)) {
      go(tabId, true);
    }
    return;
  }
  isNavigatingFromHistory = true;
  try {
    if (s.tab) {
      if (s.checkSub) saveAdminSubTab('t-check', s.checkSub);
      if (s.txSub) saveAdminSubTab('t-trans', s.txSub);
      if (s.revTab) saveAdminSubTab('t-rev', s.revTab);
      if (s.pkgSub) saveAdminSubTab('t-pkg', s.pkgSub);
      if (s.deadSub) saveAdminSubTab('t-dead', s.deadSub);
      if (s.mailSub) saveAdminSubTab('t-mail', s.mailSub);
      if (s.settingsSub) saveAdminSubTab('t-settings', s.settingsSub);
      if (s.webSub) saveAdminSubTab('t-settings_web', s.webSub);
      go(s.tab, true);
      if (s.tab === 't-rev') {
        if (s.revTab) setRevTab(s.revTab, true);
        if (s.revMonth) {
          revMod.setRevMonthState(s.revMonth);
          renderRevenue();
        }
        if (s.revPayView !== undefined) {
          revMod.setRevPayViewState(s.revPayView);
          renderRevenue();
        }
      }
      if (s.tab === 't-mail' && s.mailSub) mcSwitchTab(s.mailSub, true);
      if (s.tab === 't-settings') {
        if (s.settingsSub) switchSettingsTab(s.settingsSub, true);
        if (s.webSub) switchWebAdminTab(s.webSub, true);
        if (s.faqSub) switchFaqSubTab(s.faqSub, true);
      }
      if (s.tab === 't-cms' || s.tab === 't-guide') {
        if (s.inEditor && s.cmsArt) {
          openCmsEditorForArt(s.cmsTab || cmsMod.getMeta('curCms'), s.cmsArt, true);
        } else {
          closeCmsEditor(true);
        }
      }
    }
  } finally {
    isNavigatingFromHistory = false;
  }
});

// ===================== ĐƠN HÀNG =====================
const VALID_ORD_TABS = ["success", "pending", "failed"];
function syncOrdTabButtons() {
  if (!VALID_ORD_TABS.includes(curOrdTab)) curOrdTab = "success";
  VALID_ORD_TABS.forEach(x => {
    const el = $("otab-" + x);
    if (el) {
      const isAct = x === curOrdTab;
      el.classList.toggle("active", isAct);
      el.setAttribute("aria-selected", isAct ? "true" : "false");
    }
  });
}
function switchOrdTab(t) {
  curOrdTab = VALID_ORD_TABS.includes(t) ? t : "success";
  try {
    localStorage.setItem(SITE_KEY + "_curOrdTab", curOrdTab);
  } catch (e) {}
  syncOrdTabButtons();
  renderOrd();
}
const ordAmountTxt = o => {
  const pay = payOf(o), p = pkgOf(o);
  if (pay === "Bank") return Number(o.totalVnd) > 0 ? fmtVnd(o.totalVnd) + "vnd" : "—";
  const c = Number(o.totalCny) > 0 ? Number(o.totalCny) : 0;
  if (c) return "¥" + trimNum(c);
  return p && p.cny ? "¥" + trimNum(p.cny * (Number(o.qty) || 1)) + " (theo gói)" : "—";
};
function ordCard(o, ro) {
  const now = nowMs(), st = normSt(o.status);
  let daysLeft = null, expiring = false, expired = false;
  if (st === "success" && o.expDate && !isLife(o.expDate)) {
    const lockTs = parseDmy(o.expDate); // 00:00:00 ngày hết hạn theo chuẩn Worker
    if (lockTs) {
      if (now >= lockTs) {
        // Chạm 00:00:00 ngày hết hạn -> Khóa link & làm xám thẻ đơn
        expired = true;
        daysLeft = -1;
      } else {
        // Đang trong hạn: đếm lùi số ngày nguyên còn lại (mua hôm nay 27/10 gói 30 ngày -> còn 29n)
        expired = false;
        daysLeft = Math.floor((lockTs - now) / 864e5);
        expiring = daysLeft <= 3;
      }
    }
  }
  const dot = expired ? '<div class="dot-gray"></div>' : st === "success" ? '<div class="dot-green"></div>' : st === "pending" ? '<div class="dot-yellow"></div>' : '<div class="dot-red"></div>';
  const card = expired ? 'card-expired-done border border-slate-300' : expiring ? 'card-expiring' : 'bg-white border border-slate-200';
  let bu = "";
  if (o.pendingUpgrade) bu = `<span class="bg-yellow-100 text-yellow-800 border border-yellow-200 text-[9px] font-black px-1.5 py-0.5 rounded ml-1 uppercase">Xác minh Nâng gói</span>`;
  else if (o.upgradeStatus === "failed") bu = `<span class="bg-red-100 text-red-800 border border-red-200 text-[9px] font-black px-1.5 py-0.5 rounded ml-1 uppercase">Từ chối Nâng gói</span>`;
  else if (o.isUpgrade) bu = `<span class="bg-green-100 text-green-800 border border-green-200 text-[9px] font-black px-1.5 py-0.5 rounded ml-1 uppercase">Nâng gói Thành công</span>`;
  const kind = o.orderType === "renew" ? `<span class="bg-sky-100 text-sky-700 text-[9px] font-black px-1.5 py-0.5 rounded ml-1 uppercase">Gia hạn</span>` : "";
  const nick = o.nickname ? `<span class="text-[10px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded ml-1"><i class="fas fa-user-tag mr-0.5"></i>${esc(o.nickname)}</span>` : "";
  let lockObj = {};
  if (typeof o.lockInfo === "string") {
    try {
      lockObj = JSON.parse(o.lockInfo) || {};
    } catch { lockObj = {};
    }
  } else if (typeof o.lockInfo === "object" && o.lockInfo !== null) {
    lockObj = o.lockInfo;
  }
  const lk = Object.keys(lockObj).filter(k => !k.startsWith("_") && lockObj[k]);
  const lkb = lk.length ? `<span title="Ô đã khóa (sửa tay): ${esc(lk.join(", "))}" class="text-[9px] font-black bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded ml-1 max-w-[120px] truncate inline-block align-middle"><i class="fas fa-lock mr-0.5"></i>${lk.map(k=>k.replace("info","")).join("/")}</span>` : "";

  // Hàng 3: Zalo chiếm cố định ~140px (đủ 15 số điện thoại), HSD nhận trọn 65% đất còn lại không bị cắt ngày
  const zaloPart = `Zalo: <span class="font-bold text-slate-700 cp" onclick="cp(${q(o.zalo)})">${esc(o.zalo||"")}</span>`;
  const hsdPart = `| HSD: <span class="font-bold text-slate-700">${esc(o.expDate||"—")}</span>${daysLeft!==null&&daysLeft>=0?` <span class="font-black ${daysLeft<=1?"text-red-600":"text-orange-500"}">(còn ${daysLeft}n)</span>`:""}`;

  // Hàng 4: 3 Badge riêng biệt + badge nội dung CK trung tính (nếu đơn Bank VN đang chờ)
  const pay = payOf(o);
  const methodBadge = pay === "Alipay" ? '<span class="bg-sky-100 text-sky-700 px-2 py-0.5 rounded text-[10px] font-black">Alipay</span>' : pay === "Weixin" ? '<span class="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded text-[10px] font-black">Weixin</span>' : '<span class="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[10px] font-black">Bank VN</span>';
  const payNote = extractOrderPaymentNote(o);
  const payNoteBadge = (st === "pending" && payNote) ? renderPaymentNoteBadge(payNote, esc) : "";
  const amtBadge = `<span class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[10px] font-bold">Thực nhận: ${esc(ordAmountTxt(o))}</span>`;
  const mBadge = `<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded text-[10px] font-bold">${pkgOf(o)&&pkgOf(o).m===0?"Vĩnh viễn":ordMonths(o)+" tháng"}</span>`;

  const acts = ro ? "" : `<div class="flex gap-1.5">${st==="success"&&o.expDate&&!expired&&!isLife(o.expDate)?`<button type="button" onclick="sendExpMail(${q(o.id)})" title="Nhắc hết hạn" aria-label="Nhắc hết hạn đơn ${esc(o.id)}" class="text-amber-500 font-bold h-7 min-w-[34px] px-2 py-1 bg-amber-50 border border-amber-100 rounded-lg text-[11px] hover:bg-amber-500 hover:text-white inline-flex items-center justify-center transition"><i class="fas fa-clock" aria-hidden="true"></i></button>`:""}<button type="button" onclick="sendZaloMail(${q(o.id)})" title="Nhắc hỗ trợ cài đặt (Zalo)" aria-label="Nhắc hỗ trợ Zalo đơn ${esc(o.id)}" class="text-blue-500 font-bold h-7 min-w-[34px] px-2 py-1 bg-blue-50 border border-blue-100 rounded-lg text-[11px] hover:bg-blue-500 hover:text-white inline-flex items-center justify-center transition"><i class="fas fa-comment-dots" aria-hidden="true"></i></button><button type="button" onclick="openOrdModal(${q(o.id)})" title="Sửa" aria-label="Sửa đơn ${esc(o.id)}" class="text-indigo-600 font-bold h-7 min-w-[34px] px-2.5 py-1 bg-indigo-50 border border-indigo-100 rounded-lg text-[11px] hover:bg-indigo-600 hover:text-white inline-flex items-center justify-center transition"><i class="fas fa-pen md:mr-1" aria-hidden="true"></i><span class="hidden md:inline">Sửa</span></button><button type="button" onclick="delOrd(${q(o.id)})" title="Xóa" aria-label="Xóa đơn ${esc(o.id)}" class="text-red-500 font-bold h-7 min-w-[34px] px-2 py-1 bg-red-50 border border-red-100 rounded-lg text-[11px] hover:bg-red-500 hover:text-white inline-flex items-center justify-center transition"><i class="fas fa-trash" aria-hidden="true"></i></button></div>`;

  return `<div class="${card} rounded-xl p-3 shadow-sm flex flex-col md:flex-row md:items-stretch justify-between gap-2 md:gap-3 w-full min-w-0"><div class="flex-1 min-w-0">
  <div class="flex items-center gap-2 mb-1 flex-wrap">${dot}<span class="font-bold text-[10px] text-slate-400">#${ordersDb.indexOf(o)+1}</span><span class="font-mono font-extrabold text-indigo-600 text-xs md:text-base cp order-id-text" onclick="cp(${q(o.id)})">${esc(o.id)}</span>${nick}${kind}${st==="pending"?`<span class="bg-yellow-100 text-yellow-800 text-[10px] font-bold px-1.5 py-0.5 rounded ml-1">Chưa xác nhận CK</span>`:""}${bu}${lkb}</div>
  <div class="font-bold text-slate-800 text-xs md:text-sm cp truncate pl-5 order-email-text" onclick="cp(${q(o.email)})">${esc(o.email||"—")}</div>
  <div class="text-[11px] md:text-sm text-slate-500 mt-1 pl-5 order-meta-text flex items-center gap-2 w-full"><div class="shrink-0 whitespace-nowrap">${zaloPart}</div><div class="flex-1 min-w-0 truncate">${hsdPart}</div></div>
  <div class="pl-5 mt-2 flex flex-wrap items-center gap-1.5">${methodBadge}${payNoteBadge}${amtBadge}${mBadge}</div></div>
  <div class="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0 border-t border-slate-100 md:border-0 pt-1.5 md:pt-0"><span class="text-[10px] md:text-xs text-slate-400 font-semibold whitespace-nowrap">${esc(o.date || fmtBank(o.createdTs || 0))}</span>${acts}</div></div>`;
}
function renderOrd() {
  syncOrdTabButtons();
  const counts = { success: 0, pending: 0, failed: 0 };
  ordersDb.forEach(o => {
    const s = normSt(o.status);
    if (counts[s] !== undefined) counts[s]++;
  });
  ["success", "pending", "failed"].forEach(t => $("cnt-" + t).textContent = counts[t]);
  const list = ordersDb.filter(o => normSt(o.status) === curOrdTab), tb = $("ordBody");
  if (!list.length) {
    if (lastSbError) {
      tb.innerHTML = `<div class="p-6 text-center text-rose-600 bg-rose-50 rounded-xl border border-rose-200 shadow-sm font-bold space-y-1"><div><i class="fas fa-triangle-exclamation mr-1.5"></i>Lỗi kết nối kho đơn hàng Supabase</div><div class="text-xs text-rose-500 font-medium">${esc(lastSbError)}</div></div>`;
    } else {
      tb.innerHTML = `<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-slate-200 shadow-sm font-bold">Không có đơn nào</div>`;
    }
    return;
  }
  const groups = {};
  list.forEach(o => {
    const mi = monthInfo(oTs(o));
    (groups[mi.key] = groups[mi.key] || { label: mi.label, orders: [] }).orders.push(o);
  });
  let html = "";
  for (const key of Object.keys(groups).sort((a, b) => b.localeCompare(a))) {
    const g = groups[key];
    g.orders.sort((a, b) => oTs(b) - oTs(a));
    html += `<div class="month-header"><i class="fas fa-calendar-alt text-indigo-500"></i><span>${g.label}</span><span class="month-count">${g.orders.length} đơn</span></div><div class="space-y-3 mb-5">${g.orders.map(o=>ordCard(o,false)).join("")}</div>`;
  }
  tb.innerHTML = html;
  updateOrderTogglesUI();
}
function loadFuncSettingsUI() {
  const fFulfill = lockFulfillOn();
  const fMail = mailOnSaveOn();
  const fManual = manualEditOn();
  const fExp = expLocked();

  if ($("ordQuickMailOnSave")) $("ordQuickMailOnSave").checked = fMail;
  const mailBadge = $("ordQuickMailBadge");
  if (mailBadge) {
    mailBadge.textContent = fMail ? "BẬT" : "TẮT";
    mailBadge.className = fMail
      ? "text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700"
      : "text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600";
  }
  if ($("ordQuickLockFulfill")) $("ordQuickLockFulfill").checked = fFulfill;
  if ($("ordQuickManualEdit")) $("ordQuickManualEdit").checked = fManual;
  if ($("ordQuickLockExpiry")) $("ordQuickLockExpiry").checked = fExp;
  const sgCount = $("ordSafeguardsCount");
  if (sgCount) {
    const activeLocks = [fFulfill, fManual, fExp].filter(Boolean).length;
    sgCount.textContent = String(activeLocks);
    sgCount.classList.toggle("hidden", activeLocks === 0);
  }
}

function openOrdSafeguardsQuick() {
  go("t-ord");
  const det = $("ordSafeguardsDetails");
  if (det) det.open = true;
}

function updateOrderTogglesUI() {
  loadFuncSettingsUI();
}

const ORD_QUICK_SETTING_LABELS = {
  mailOnSave: "Gửi mail khi lưu đơn",
  lockFulfill: "Khóa tự cấp link",
  manualEdit: "Sửa tay link Sub",
  lockExpiry: "Khóa đổi HSD đơn"
};

async function quickToggleOrdSetting(key, checked) {
  if (!ORD_QUICK_SETTING_LABELS[key]) return;
  if (!cmsDb.settings || typeof cmsDb.settings !== "object") cmsDb.settings = {};
  const prev = cmsDb.settings[key];
  const nextVal = !!checked;
  cmsDb.settings[key] = nextVal;
  loadFuncSettingsUI();
  try {
    await saveCmsDb({ settings: { [key]: nextVal } });
    if (key === "mailOnSave") localStorage.setItem(SITE_KEY + "_mailOnSave", nextVal ? "1" : "0");
    if (key === "manualEdit") localStorage.setItem(SITE_KEY + "_manualEdit", nextVal ? "1" : "0");
    toast(`${ORD_QUICK_SETTING_LABELS[key]}: ${nextVal ? "ĐÃ BẬT" : "ĐÃ TẮT"}`);
    logEvent("ok", "admin", `Bật/tắt nhanh ${ORD_QUICK_SETTING_LABELS[key]}`, nextVal ? "BẬT" : "TẮT");
  } catch (e) {
    cmsDb.settings[key] = prev;
    loadFuncSettingsUI();
    toast("Lỗi lưu cấu hình: " + e.message, "err");
  }
}

function autoFillNickname() {
  const e = $("mOEmail").value.trim().toLowerCase();
  if (!e || $("mONickname").value) return;
  const x = ordersDb.find(o => String(o.email || "").toLowerCase() === e && o.nickname);
  if (x) $("mONickname").value = x.nickname;
}
function updMonths() {
  $("mOMonths").value = fmtMonths($("mODays").value);
}
function updAmountUi() {
  const bank = !/alipay|weixin/i.test($("mOMethod").value);
  if ($("mOAmountLbl")) $("mOAmountLbl").textContent = "Số tiền thu";
  if ($("mOAmount")) $("mOAmount").placeholder = bank ? "VD: 70000" : "VD: 18";
  if ($("mOAmountNote")) {
    $("mOAmountNote").textContent = "";
    $("mOAmountNote").classList.add("hidden");
  }
}
function parsePkgPricesFromOptionText(text) {
  const raw = String(text || "");
  const vndMatch = raw.match(/([\d.,]+)\s*VND/i);
  const cnyMatch = raw.match(/(?:¥|RMB|CNY)\s*([\d.,]+)/i) || raw.match(/([\d.,]+)\s*(?:¥|CNY|RMB)/i);
  const vnd = vndMatch ? Number(vndMatch[1].replace(/[,.]/g, "")) : 0;
  const cny = cnyMatch ? Number(cnyMatch[1].replace(/,/g, "")) : 0;
  return { vnd: Number.isFinite(vnd) ? vnd : 0, cny: Number.isFinite(cny) ? cny : 0 };
}
function fillAmount() {
  const sel = $("mOPkg");
  const pk = findModalPkgById(sel ? sel.value : "");
  const optText = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].textContent : "";
  const parsed = parsePkgPricesFromOptionText(optText);
  const unitVnd = (pk && Number(pk.vnd) > 0) ? Number(pk.vnd) : parsed.vnd;
  const unitCny = (pk && Number(pk.cny) > 0) ? Number(pk.cny) : parsed.cny;
  if (!unitVnd && !unitCny) {
    updAmountUi();
    return;
  }
  const bank = !/alipay|weixin/i.test($("mOMethod").value), d = parseInt($("mODays").value) || 0;
  const unitDays = pk ? (pk.m === 12 ? 365 : 30 * (pk.m || 1)) : 30;
  const qty = pk && pk.m > 0 && d > 0 ? Math.max(1, Math.floor(d / unitDays)) : 1;
  const v = bank ? (unitVnd > 0 ? unitVnd * qty : 0) : (unitCny > 0 ? unitCny * qty : 0);
  $("mOAmount").value = v ? trimNum(v) : "";
  updAmountUi();
}
// Tính ngày 2 chiều tức thì, mỏ neo createdTs cố định, 1 tháng = 30 ngày, 1 năm = 365 ngày
function getOrderAnchorTs() {
  const curDateStr = $("mODate")?.value || "";
  const parsed = parseAny(curDateStr);
  return parsed || Number(modalInit.createdTs) || nowMs();
}

function autoFillDays() {
  const p = getOrdPkgEntries().find(x => x[0] === $("mOPkg").value);
  if (!p) return;
  if (!modalNew && expLocked()) {
    updMonths();
    return;
  }

  if (modalNew) {
    const em = $("mOEmail").value.trim().toLowerCase();
    if (em) {
      const pastOrders = ordersDb.filter(o => o && normSt(o.status) === "success" && String(o.email || "").toLowerCase() === em && o.id !== $("mOId").value);
      if (pastOrders.length > 0) {
        const now = nowMs();
        // Kiểm tra xem có đơn cũ nào còn hạn (qua 00:00:00 UTC+7 hôm nay) hay không
        const hasActiveOrder = pastOrders.some(o => {
          if (!o.expDate) return false;
          if (isLife(o.expDate)) return true;
          return parseDmy(o.expDate) > now;
        });
        if (hasActiveOrder) {
          // Email cũ còn đơn còn hạn: Để trống ô HSD và số ngày để Admin tự nhập
          $("mODays").value = "";
          $("mOExp").value = "";
          updMonths();
          return;
        }
        // Nếu tất cả các đơn cũ đều đã hết hạn: Tính như đơn mới từ ngày mua hiện tại
      }
    }
  }

  const anchor = getOrderAnchorTs();
  if (p[2] > 0) {
    const days = p[2];
    $("mODays").value = days;
    if ($("mOBonusDays")) $("mOBonusDays").value = 0;
    $("mOExp").value = dmyOf(anchor + days * 864e5);
  } else {
    $("mODays").value = "";
    if ($("mOBonusDays")) $("mOBonusDays").value = 0;
    $("mOExp").value = "Vĩnh viễn";
  }
  updMonths();
}

function onPkgChange() {
  autoFillDays();
  fillAmount();
}
function onMethodChange() {
  fillAmount();
}

// Khi người dùng sửa ô "Số ngày SD" hoặc ô "Tặng"
function recalcExpFromDays() {
  updMonths();
  if (!modalNew && expLocked()) return;
  const baseDays = parseInt($("mODays").value) || 0;
  const bonusDays = Math.max(0, parseInt($("mOBonusDays")?.value) || 0);
  const totalDays = baseDays > 0 ? (baseDays + bonusDays) : 0;
  const anchor = getOrderAnchorTs();
  if (totalDays > 0) {
    $("mOExp").value = dmyOf(anchor + totalDays * 864e5);
  }
  if (modalNew) fillAmount();
}

// Khi người dùng sửa trực tiếp ô "HSD" (mOExp)
function recalcDaysFromExp() {
  const expStr = $("mOExp").value.trim();
  if (isLife(expStr)) {
    $("mODays").value = "";
    if ($("mOBonusDays")) $("mOBonusDays").value = 0;
    updMonths();
    return;
  }
  const expTs = parseDmy(expStr);
  const anchor = getOrderAnchorTs();
  if (expTs && expTs > anchor) {
    const diffDays = Math.round((expTs - anchor) / 864e5);
    const bonusDays = Math.max(0, parseInt($("mOBonusDays")?.value) || 0);
    $("mODays").value = Math.max(0, diffDays - bonusDays);
    updMonths();
  }
}
function togSF() {
  const s = $("mOStatus").value;
  $("fSuc").classList.toggle("hidden", s !== "success");
  $("fFail").classList.toggle("hidden", s !== "failed");
}
function syncUpg(t) {
  const ids = {
    verify: "mOUpgVerify",
    success: "mOUpgSuccess",
    reject: "mOUpgReject"
  };
  if ($(ids[t]).checked) for (const k in ids) if (k !== t) $(ids[k]).checked = false;
}
const curUpg = () => $("mOUpgVerify").checked ? "verify" : $("mOUpgSuccess").checked ? "success" : $("mOUpgReject").checked ? "reject" : "none";
function readModal() {
  const baseDays = parseInt($("mODays").value) || 0;
  const bonusDays = Math.max(0, parseInt($("mOBonusDays")?.value) || 0);
  const totalDays = (baseDays > 0 || bonusDays > 0) ? (baseDays + bonusDays) : "";
  return {
    email: $("mOEmail").value.trim(),
    nickname: $("mONickname").value.trim(),
    zalo: $("mOZalo").value.trim(),
    method: $("mOMethod").value,
    status: $("mOStatus").value,
    expDate: $("mOExp").value.trim(),
    days: totalDays,
    bonusDays: bonusDays,
    baseDays: baseDays,
    reason: $("mOReason").value.trim(),
    info1: $("mOLink1").value.trim(),
    info2: $("mOLink2").value.trim(),
    info3: $("mOLink3").value.trim(),
    pkgId: $("mOPkg").value,
    amount: $("mOAmount").value.trim()
  };
}
function openOrdModal(id) {
  const o = id ? ordersDb.find(x => x.id === id) : null;
  if (id && !o) return;
  modalNew = !o;
  modalOldId = o ? o.id : "";
  const upgStyles = {
    verify: 'bg-yellow-50 text-yellow-800 border-yellow-200 accent-yellow-600',
    success: 'bg-green-50 text-green-800 border-green-200 accent-green-600',
    reject: 'bg-red-50 text-red-800 border-red-200 accent-red-600'
  };
  $("upgChecks").innerHTML = [["Verify", "verify", "Đang xác minh"], ["Success", "success", "Thành công"], ["Reject", "reject", "Từ chối"]].map(([n, k, l]) => `<label class="flex items-center justify-center ${upgStyles[k]} px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-full cursor-pointer border whitespace-nowrap text-center"><input type="checkbox" id="mOUpg${n}" onchange="syncUpg('${k}')" class="w-3.5 h-3.5 mr-1 shrink-0"><span class="text-[10px] font-bold whitespace-nowrap">${l}</span></label>`).join("");
  $("mOrdTtl").textContent = o ? "Sửa đơn" : "Tạo thủ công";
  $("mOId").value = o ? o.id : genId();
  $("mOEmail").value = o?.email || "";
  $("mONickname").value = o?.nickname || "";
  $("mOZalo").value = o?.zalo || "";
  $("mOExp").value = o?.expDate || "";

  const totalSavedDays = parseInt(o?.days) || 0;
  const savedBonusDays = Math.max(0, parseInt(o?.bonusDays || o?.bonus_days) || 0);
  const baseDays = Math.max(0, totalSavedDays - savedBonusDays);
  $("mODays").value = (totalSavedDays > 0 || baseDays > 0) ? (savedBonusDays > 0 ? baseDays : totalSavedDays) : (o?.days || "");
  if ($("mOBonusDays")) $("mOBonusDays").value = savedBonusDays > 0 ? savedBonusDays : 0;
  $("mOUpgVerify").checked = !!o?.pendingUpgrade;
  $("mOUpgSuccess").checked = !!(o?.isUpgrade && !o.pendingUpgrade && o.upgradeStatus !== "failed");
  $("mOUpgReject").checked = o?.upgradeStatus === "failed";
  $("mOLink1").value = o?.info1 || o?.info || "";
  $("mOLink2").value = o?.info2 || "";
  $("mOLink3").value = o?.info3 || "";
  $("mOReason").value = o?.reason || "";
  $("mOStatus").value = o ? normSt(o.status) : "pending";
  $("mOMethod").value = /alipay/i.test(o?.method || "") ? "Alipay" : /weixin|wechat/i.test(o?.method || "") ? "Weixin" : "Ngân hàng VN";
  const sel = $("mOPkg");
  const dynamicList = getOrdPkgEntries();
  let pid = "";
  if (o) {
    pid = dynamicList.find(p => p[0] === o.pkgId)?.[0] || "";
    if (!pid) pid = dynamicList.find(p => o.pkg && p[1] === o.pkg)?.[0] || "";
    if (!pid) {
      const pp = pkgOf(o);
      if (pp?.id) pid = dynamicList.find(p => p[0] === pp.id)?.[0] || "";
    }
    if (!pid) pid = dynamicList.find(p => o.pkgName && o.pkgData && p[1].startsWith(o.pkgName) && p[1].includes("(" + o.pkgData + ")"))?.[0] || "";
  }
  const dropdownList = dynamicList.filter(p => !p[3]?.hideDp || (pid && p[0] === pid));
  sel.innerHTML = dropdownList.map(p => `<option value="${esc(p[0])}">${esc(p[1])}</option>`).join("");
  if (o) {
    if (pid) sel.value = pid;
    else {
      sel.innerHTML += `<option value="-1" selected>${esc(o.pkg||o.pkgName||"Gói custom")}</option>`;
      sel.value = "-1";
    }
    const bank = !/alipay|weixin/i.test($("mOMethod").value);
    $("mOAmount").value = bank ? (o.totalVnd || "") : (o.totalCny || o.totalVnd || "");
  }
  else {
    sel.value = dropdownList.some(p => p[0] === "t1") ? "t1" : (dropdownList[0]?.[0] || "");
    $("mOAmount").value = "";
  }
  const pnRow = $("mOPaymentNoteRow");
  if (pnRow) {
    const pNote = o ? extractOrderPaymentNote(o) : "";
    if (pNote) {
      pnRow.innerHTML = `<span class="flex items-center gap-1.5"><i class="fas fa-comment-dollar"></i>Nội dung chuyển khoản QR:</span><code class="font-mono font-black bg-white px-2 py-0.5 rounded border border-emerald-200 cp" onclick="cp(${q(pNote)})">${esc(pNote)}</code>`;
      pnRow.classList.remove("hidden");
    } else {
      pnRow.innerHTML = "";
      pnRow.classList.add("hidden");
    }
  }

  // Quản lý 3 ô Link theo quyền Routing và công tắc "Sửa tay":
  const canEditManual = manualEditOn();
  const me = getMe(); // Sử dụng hàm chuẩn có sẵn của admin.js để lấy info1/info2/info3
  const currentWebField = me.field;
  ["1", "2", "3"].forEach(i => {
    const fieldKey = "info" + i;
    const isOwner = (fieldKey === currentWebField);
    const inp = $("mOLink" + i);
    // Chỉ cho phép nhập khi: Đang bật Sửa tay VÀ ô này thuộc quyền sở hữu của Website hiện tại
    inp.readOnly = !(canEditManual && isOwner);
    if (canEditManual && isOwner) {
      inp.classList.remove("bg-slate-100", "cursor-not-allowed", "text-slate-500");
      inp.classList.add("bg-white", "cursor-text");
      inp.placeholder = `Dán link sub cho ${fieldKey} (sau khi lưu sẽ được khóa)`;
    } else if (!isOwner) {
      inp.classList.add("bg-slate-100", "cursor-not-allowed", "text-slate-500");
      inp.classList.remove("bg-white", "cursor-text");
      inp.placeholder = `Do Web ${i} quản lý (chỉ đọc)`;
    } else {
      inp.classList.add("bg-slate-100", "cursor-not-allowed", "text-slate-500");
      inp.classList.remove("bg-white", "cursor-text");
      inp.placeholder = "Đang tắt Sửa tay (chỉ đọc) — bật công tắc Sửa tay ngoài tab để sửa";
    }
    $("mOUnl" + i).checked = false;
    const lk = !!(o && o.lockInfo && o.lockInfo[fieldKey]);
    $("mOUnlW" + i).classList.toggle("hidden", !lk || !isOwner);
    $("mOLkTag" + i).innerHTML = lk ? '<span class="text-purple-600 font-bold"><i class="fas fa-lock"></i> đã khóa (sửa tay)</span>' : (!isOwner ? `<span class="text-slate-400 text-[10px]"><i class="fas fa-shield-alt"></i> Web ${i}</span>` : "");
  });

  const lockOn = !modalNew && expLocked();
  $("mOExp").disabled = lockOn;
  $("mODays").disabled = lockOn;
  if ($("mOBonusDays")) $("mOBonusDays").disabled = lockOn;
  const ln = $("mOLockNote");
  ln.classList.toggle("hidden", !(lockOn || lockFulfillOn() || canEditManual));
  ln.innerHTML = (lockOn ? '<i class="fas fa-lock mr-1"></i>Đang bật <b>Khóa thông tin hết hạn</b>: HSD &amp; số ngày sẽ KHÔNG đổi. ' : "")
    + (lockFulfillOn() ? '<i class="fas fa-lock mr-1"></i>Đang bật <b>Khóa fulfillment</b>: lưu đơn sẽ không cấp link / gửi mail tự động. ' : "")
    + (canEditManual ? '<i class="fas fa-pen-to-square text-purple-600 mr-1"></i>Đang bật <b>Sửa tay</b>: bạn có thể sửa 3 ô Link, lưu xong sẽ khóa không bị ghi đè.' : "");
  if (modalNew) {
    autoFillDays();
    fillAmount();
  }
  updMonths();
  updAmountUi();
  togSF();
  modalInit = readModal();
  upgInit = curUpg();
  $("mOrd").classList.remove("hidden");
  pushAdminModalState("mOrd");
}

async function saveOrd() {
  const oldId = modalOldId, id = normId($("mOId").value);
  if (!/^DH[A-Z0-9]{10}$/.test(id)) return toast("Mã đơn phải dạng DH + 10 ký tự chữ/số", "err");
  if ((!oldId || id !== oldId) && ordersDb.some(x => normId(x.id) === id)) return toast("Mã đơn " + id + " đã tồn tại", "err");
  const cur = readModal(), body = { id: oldId || id };
  if (oldId && id !== oldId) body.newId = id;
  const me = getMe();
  for (const k in cur) {
    if (k === "amount" || k === "baseDays") continue;
    // BẢO VỆ ROUTING: Tuyệt đối không gửi các ô link ngoài quyền sở hữu của website này
    if (/^info[123]$/.test(k) && k !== me.field) continue;
    if (modalNew ? (cur[k] !== "" && cur[k] !== "-1") : cur[k] !== modalInit[k]) {
      if (k === "pkgId" && cur[k] === "-1") continue;
      body[k] = cur[k];
    }
  }
  const selPkgEl = $("mOPkg");
  const selPkgLbl = selPkgEl && selPkgEl.selectedIndex >= 0 ? selPkgEl.options[selPkgEl.selectedIndex].textContent.trim() : "";
  if (oldId && cur.pkgId && cur.pkgId !== "-1" && !body.pkgId) {
    const origOrd = ordersDb.find(x => x.id === oldId);
    if (origOrd && (!origOrd.pkgId || origOrd.pkgId !== cur.pkgId || (selPkgLbl && origOrd.pkg !== selPkgLbl))) {
      body.pkgId = cur.pkgId;
    }
  }
  const bank = !/alipay|weixin/i.test(cur.method), amt = Number(String(cur.amount).replace(/[,\s]/g, "")) || 0;
  if (modalNew) {
    body.totalVnd = bank && amt ? amt : "";
    body.totalCny = !bank && amt ? amt : "";
  }
  else if (cur.amount !== modalInit.amount || cur.method !== modalInit.method) {
    body.totalVnd = bank && amt ? amt : "";
    body.totalCny = !bank && amt ? amt : "";
  }
  const pk = findModalPkgById(cur.pkgId);
  if (pk && (modalNew || cur.days !== modalInit.days || cur.pkgId !== modalInit.pkgId)) {
    const unitDays = pk.m === 12 ? 365 : 30 * (pk.m || 1);
    body.qty = pk.m > 0 ? Math.max(1, Math.floor((parseInt(cur.baseDays || $("mODays").value) || 0) / unitDays)) : 1;
  }
  if (!modalNew && expLocked()) {
    delete body.expDate;
    delete body.days;
    delete body.bonusDays;
  }
  if (lockFulfillOn()) body.lockAuto = true;
  if (expLocked()) body.lockExpiry = true;
  if (manualEditOn()) body.manualEdit = true; // Báo cho server biết đang bật chế độ Sửa tay
  const un = ["1", "2", "3"].filter(i => $("mOUnl" + i).checked).map(i => "info" + i).filter(f => f === me.field);
  if (un.length) body.unlockInfo = un;
  if (modalNew || curUpg() !== upgInit) body.upg = curUpg();
  if (modalNew && !body.status) body.status = "pending";
  const btn = $("btnSaveOrd");
  btn.disabled = true;
  try {
    const j = await aj("/api/admin/order", { method: "POST", body });
    const o = j.order;
    if (body.newId && o.id !== body.newId) toast("Worker chưa hỗ trợ đổi Mã đơn — mã đơn giữ nguyên " + o.id, "warn");
    let i = ordersDb.findIndex(x => x.id === (oldId || o.id));
    if (i < 0) i = ordersDb.findIndex(x => x.id === o.id);
    if (i >= 0) ordersDb[i] = o;
    else ordersDb.unshift(o);
    lastSig.o = JSON.stringify(ordersDb);
    renderOrd();
    closeAdminModal("mOrd");
    toast("Đã lưu" + ((j.kind === "new" || j.kind === "renew") && !lockFulfillOn() ? " & đã cấp link" : ""));
    if (modalNew) {
      triggerTelegramBackupNow(`Đơn hàng mới #${o.id} (${o.email || "Khách"})`);
    }
    const st = normSt(o.status);
    if (mailOnSaveOn() && !lockFulfillOn() && o.email && (body.status === "success" || body.status === "failed") && (st === "success" || st === "failed")) {
      if (!isMailMaster()) toast("Web đang ở chế độ SLAVE, bỏ qua gửi mail", "warn");
      else {
        const key = st === "success" ? mailKeyOf(o) : "failed";
        sendMailClient(o.email, subjVars(getTpl(key).subject, orderVars(o)), st === "success" ? mailSuccess(o) : mailFailed(o));
        logEvent("ok", "Gửi mail", (st === "success" ? "Kích hoạt thành công → " : "Kích hoạt thất bại → ") + o.email, o.id);
      }
    }
  } catch (e) {
    if (e.message !== "401") toast("Lỗi lưu đơn: " + e.message, "err");
  } finally {
    btn.disabled = false;
  }
}
function onOrdEmailBlur() {
  autoFillNickname();
  if (modalNew) autoFillDays();
}
window.onOrdEmailBlur = onOrdEmailBlur;

async function delOrd(id) {
  if (!confirm("Xóa đơn " + id + "? Toàn bộ Link Sub của đơn này sẽ được khóa và chuyển sang tab Đã Xóa.")) return;
  try {
    await aj("/api/admin/order?id=" + encodeURIComponent(id), { method: "DELETE" });
    ordersDb = ordersDb.filter(x => x.id !== id);
    lastSig.o = JSON.stringify(ordersDb);
    renderOrd();
    renderCheckTab();
    fetchAll();
    toast("Đã xóa đơn & thu hồi toàn bộ link sub liên quan");
    triggerTelegramBackupNow(`Xóa đơn hàng #${id}`);
  } catch (e) {
    toast("Lỗi xóa đơn: " + (e.message || String(e)), "err");
  }
}
// ===================== TAB KIỂM TRA ĐƠN THIẾU LINK CỤC BỘ =====================
const healingOrderIds = new Set();

function isOrderStillActiveForHeal(o, now) {
  if (!o.expDate || isLife(o.expDate)) return true;
  const startOfExpDay = parseDmy(o.expDate);
  if (!startOfExpDay) return expEnd(o.expDate) >= now;
  return now < startOfExpDay;
}

function getMissingOrders() {
  const now = nowMs();
  const me = getMe();
  return ordersDb.filter(o => o && normSt(o.status) === "success" && isOrderStillActiveForHeal(o, now) && !String(o[me.field] || "").trim());
}

function updateCheckBadge() {
  const list = getMissingOrders();
  const b = $("checkBadge"), cnt = $("checkBadgeCount"), bm = $("checkBadgeMobile");
  if (b) {
    b.textContent = list.length;
    b.classList.toggle("hidden", list.length === 0);
  }
  if (bm) {
    bm.textContent = list.length;
    bm.classList.toggle("hidden", list.length === 0);
  }
  if (cnt) cnt.textContent = list.length;
  updateMoreBadge();
}

function updateMoreBadge() {
  const bm = $("moreBadgeMobile");
  if (!bm) return;
  let count = 0;
  // Chỉ đếm các thông báo/yêu cầu thực sự chưa xử lý từ các tab con nằm trong mục Thêm
  // Tuyệt đối không đếm deadDb.length (danh sách link trong thùng rác không phải thông báo chưa đọc)
  if (count > 0) {
    bm.textContent = count > 99 ? "99+" : count;
    bm.classList.remove("hidden");
  } else {
    bm.classList.add("hidden");
  }
}
window.updateMoreBadge = updateMoreBadge;

function renderCheckTab() {
  const me = getMe();
  const list = getMissingOrders();
  if ($("checkHeaderTitle")) $("checkHeaderTitle").innerHTML = `<i class="fas fa-clipboard-check text-indigo-600"></i>Kiểm tra bù link (${me.field.toUpperCase()}) <span id="checkBadgeCount" class="bg-indigo-100 text-indigo-700 text-xs font-black px-2 py-0.5 rounded-full">${list.length}</span>`;
  if ($("scanRoutingFieldTxt")) $("scanRoutingFieldTxt").textContent = me.field.toUpperCase();
  updateCheckBadge();
  const tb = $("checkBody");
  if (!tb) return;

  if (!list.length) {
    tb.innerHTML = `<div class="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200 shadow-sm font-bold">
     <i class="fas fa-circle-check text-emerald-500 text-3xl mb-2 block"></i>
     Tuyệt vời! Tất cả đơn hàng còn hạn đều đã có link ${me.field.toUpperCase()} của web này.
   </div>`;
    return;
  }

  tb.innerHTML = list.map((o, idx) => {
    const isBusy = healingOrderIds.has(normId(o.id));
    const hasVal = !!o[me.field];
    return `
   <div class="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-2.5">
     <div class="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
       <div class="min-w-0 flex-1 space-y-0.5">
         <div class="flex items-center gap-1.5 flex-wrap">
           <span class="text-[11px] font-bold text-slate-400">#${idx + 1}</span>
           <span class="font-mono font-black text-indigo-600 text-xs sm:text-sm cp" onclick="cp(${q(o.id)})">${esc(o.id)}</span>
           ${o.nickname ? `<span class="bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold px-1.5 py-0.5 rounded-md">${esc(o.nickname)}</span>` : ""}
         </div>
         <div class="font-bold text-slate-800 text-xs break-all">${esc(o.email || "—")}</div>
         <div class="text-[11px] text-slate-500">${esc(pkgLabel(o))} · HSD <b>${esc(o.expDate || "Vĩnh viễn")}</b></div>
       </div>
       <span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${hasVal ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}">${hasVal ? 'Đã có tay' : `Thiếu ${me.field.toUpperCase()}`}</span>
     </div>

     <div>
       <input type="text" id="chkLink_${esc(o.id)}" value="${esc(o[me.field] || '')}" aria-label="Link ${me.field.toUpperCase()} của đơn ${esc(o.id)}" placeholder="Dán link ${me.field.toUpperCase()} vào đây..." class="w-full p-2 text-xs border ${hasVal ? 'border-slate-200 bg-slate-50' : 'border-rose-200 bg-rose-50/30'} rounded-xl font-mono outline-none focus:border-indigo-500 focus:bg-white">
     </div>

     <div class="grid grid-cols-2 sm:flex sm:justify-end gap-2">
       <button id="btnHeal_${esc(o.id)}" ${isBusy ? "disabled" : ""} onclick="healSingleOrder(${q(o.id)})" class="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold px-3 py-2 rounded-xl text-xs shadow-sm transition active:scale-95 flex items-center justify-center gap-1.5 whitespace-nowrap">
         <i class="fas ${isBusy ? "fa-spinner fa-spin" : "fa-bolt"}"></i><span>${isBusy ? "Đang xử lý..." : "Bù tự động"}</span>
       </button>
       <button id="btnSaveChk_${esc(o.id)}" ${isBusy ? "disabled" : ""} onclick="saveCheckManual(${q(o.id)})" class="bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-700 border border-emerald-200 font-bold px-3 py-2 rounded-xl text-xs transition active:scale-95 flex items-center justify-center gap-1.5 whitespace-nowrap">
         <i class="fas fa-save"></i><span>Lưu link tay</span>
       </button>
     </div>
   </div>`;
  }).join("");
}

// Lưu sửa tay trực tiếp ô link cục bộ từ tab Kiểm tra
async function saveCheckManual(orderId) {
  const o = ordersDb.find(x => x.id === orderId);
  if (!o) return;
  const key = normId(orderId);
  if (healingOrderIds.has(key)) return;
  const me = getMe();
  const lk = ($("chkLink_" + orderId)?.value || "").trim();
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;

  healingOrderIds.add(key);
  const btn = $("btnSaveChk_" + orderId);
  if (btn) btn.disabled = true;
  toast("Đang lưu link sửa tay...");
  try {
    const body = {
      id: o.id,
      [me.field]: lk,
      manualEdit: true,
      lockAuto: true
    };
    const j = await aj("/api/admin/order", { method: "POST", body, isTest: reqTest });
    if (myEpoch !== warehouseEpoch) return;
    const idx = ordersDb.findIndex(x => x.id === o.id);
    if (idx >= 0) ordersDb[idx] = j.order;
    lastSig.o = JSON.stringify(ordersDb);
    renderCheckTab();
    renderOrd();
    toast(`Đã lưu link ${me.field.toUpperCase()} cho đơn ${o.id}!`);
  } catch (e) {
    if (myEpoch === warehouseEpoch) toast("Lỗi lưu link: " + e.message, "err");
  } finally {
    healingOrderIds.delete(key);
    if (myEpoch === warehouseEpoch) renderCheckTab();
  }
}

// Bù link cục bộ cho 1 đơn cụ thể (chống double-click / xử lý trùng)
async function healSingleOrder(orderId) {
  const key = normId(orderId);
  if (healingOrderIds.has(key)) return;
  const me = getMe();
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;
  healingOrderIds.add(key);
  const btn = $("btnHeal_" + orderId);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Đang xử lý...';
  }
  toast(`Đang cấp bù link ${me.field.toUpperCase()} cho đơn ${orderId}...`);
  try {
    const res = await aj("/api/admin/heal", {
      method: "POST",
      body: { orderIds: [orderId] },
      isTest: reqTest
    });
    if (myEpoch !== warehouseEpoch || (res && res.isTest !== undefined && Boolean(res.isTest) !== reqTest)) return;
    const item = res && res.details && res.details[0];
    if (item && item.success && item.link) {
      const targetOrder = ordersDb.find(o => normId(o.id) === normId(item.id));
      if (targetOrder) targetOrder[item.field || me.field] = item.link;
      lastSig.o = JSON.stringify(ordersDb);
      toast(`Đã cấp bù link ${me.field.toUpperCase()} thành công!`);
    } else {
      toast((item && item.error) || "Không thể cấp bù link (hết nguồn trống trong kho)!", "warn");
    }
  } catch (e) {
    if (myEpoch === warehouseEpoch) toast("Lỗi: " + e.message, "err");
  } finally {
    healingOrderIds.delete(key);
    if (myEpoch === warehouseEpoch) {
      renderCheckTab();
      renderOrd();
    }
  }
}

// Bù link cục bộ toàn bộ danh sách (1 request batching)
async function healAllMissingWithProgress() {
  const list = getMissingOrders();
  const me = getMe();
  if (!list.length) return toast(`Tất cả đơn đã đủ link ${me.field.toUpperCase()}!`, "info");
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;
  const btn = $("btnHealAll");
  btn.disabled = true;
  const box = $("checkProgressBox"), bar = $("checkProgressBar"), pTxt = $("checkProgressPercent"), sTxt = $("checkProgressStatus"), logEl = $("checkLogTerminal");
  box.classList.remove("hidden");
  bar.style.width = "20%";
  pTxt.textContent = "20%";
  $("statTotal").textContent = list.length;
  $("statSuccess").textContent = "0";
  $("statFailed").textContent = "0";
  logEl.innerHTML = `<div class="text-indigo-300">[CỤC BỘ] Đang xử lý cấp bù link ${me.field.toUpperCase()} cho ${list.length} đơn...</div>`;
  sTxt.innerHTML = `<i class="fas fa-spinner fa-spin mr-1"></i>Đang cấp bù link từ kho cục bộ...`;

  try {
    const allIds = list.map(o => o.id);
    const res = await aj("/api/admin/heal", { method: "POST", body: { orderIds: allIds }, isTest: reqTest });
    if (myEpoch !== warehouseEpoch || (res && res.isTest !== undefined && Boolean(res.isTest) !== reqTest)) return;
    bar.style.width = "75%";
    pTxt.textContent = "75%";

    const details = arr(res.details);
    let successCount = 0, failCount = 0;

    logEl.innerHTML += `<div class="text-slate-400 mt-1">// === KẾT QUẢ CẤP BÙ CỤC BỘ ===</div>`;

    for (const item of details) {
      const targetOrder = ordersDb.find(o => normId(o.id) === normId(item.id));
      if (targetOrder && item.success && item.link) {
        targetOrder[item.field || me.field] = item.link;
      }
      const logLine = document.createElement("div");
      if (item.success) {
        successCount++;
        logLine.className = "text-emerald-300 font-bold";
        logLine.textContent = `✔ [THÀNH CÔNG] Đơn ${item.id} (${item.email}): Đã gán link ${item.field.toUpperCase()}`;
      } else {
        failCount++;
        logLine.className = "text-rose-400 font-bold";
        logLine.textContent = `✘ [THẤT BẠI] Đơn ${item.id} (${item.email}): Hết node trống trong kho`;
      }
      logEl.appendChild(logLine);
    }

    lastSig.o = JSON.stringify(ordersDb);
    renderCheckTab();
    renderOrd();

    $("statSuccess").textContent = successCount;
    $("statFailed").textContent = failCount;

    bar.style.width = "100%";
    pTxt.textContent = "100%";
    sTxt.innerHTML = `<i class="fas fa-circle-check text-emerald-400 mr-1"></i>Hoàn tất! ${successCount} đơn thành công, ${failCount} đơn lỗi.`;
    toast(`Đã xử lý xong: ${successCount} đơn thành công, ${failCount} thất bại.`);
  } catch (e) {
    bar.style.width = "100%";
    sTxt.innerHTML = `<i class="fas fa-circle-xmark text-rose-400 mr-1"></i>Lỗi trong quá trình bù link!`;
    const logLine = document.createElement("div");
    logLine.className = "text-rose-400 font-bold";
    logLine.textContent = `✘ [LỖI HỆ THỐNG]: ${e.message || "Không phản hồi"}`;
    logEl.appendChild(logLine);
    toast("Lỗi bù link: " + e.message, "err");
  } finally {
    btn.disabled = false;
  }
}
const healAllMissing = healAllMissingWithProgress;

// ===================== MAIL: LÕI TEMPLATE (giống hệt Worker để preview = gửi thật) =====================
const htmlEscape = esc;
const sendMailClient = (to, subject, html) => api("/api/admin/send_mail", { method: "POST", body: { to, subject, html } }).catch(e => {
  console.warn("[sendMailClient]", e?.message || e);
  toast("Gửi email thất bại: " + (e?.message || "Lỗi kết nối"), "warn");
  return null;
});
const mailGrad = (c1, c2, ang, stop) => {
  const s2 = Math.max(5, Math.min(100, Number(stop) || 100));
  const s1 = Math.max(0, Math.min(80, s2 - 55));
  return `linear-gradient(${Number(ang) || 135}deg,${c1} ${s1}%,${c2} ${s2}%)`;
};
const mailShell = (c1, c2, title, inner, ang, stop) => `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;width:100%;max-width:480px;margin:auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden"><div style="background:${c1};background-image:${mailGrad(c1,c2,ang,stop)};padding:22px 16px;text-align:center"><h2 style="color:#ffffff;margin:0;font-size:18px;font-weight:700;line-height:1.4;text-transform:uppercase;letter-spacing:normal;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">${title}</h2></div><div style="padding:20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">${inner}</div></div>`;
const mailIdBox = (label, id, color) => `<div style="background:#f1f5f9;border-left:4px solid ${color};padding:15px;border-radius:8px;margin:18px 0;text-align:center"><p style="margin:0;font-size:11px;color:#64748b;font-weight:bold;text-transform:uppercase">${label}</p><p style="margin:8px 0 0;font-size:22px;font-weight:900;color:${color};letter-spacing:1px;word-break:break-word">${htmlEscape(id)}</p></div>`;
const mailPortal = (PDx, label, orderId) => {
  const base = String(PDx || PD).replace(/\/$/, "");
  const cleanId = normId(orderId || "");
  const targetHref = cleanId && /^DH[A-Z0-9]{6,20}$/i.test(cleanId) ? `${base}/portal/order/${encodeURIComponent(cleanId)}` : base;
  return `<div style="text-align:center;margin:24px 0 6px"><a href="${htmlEscape(targetHref)}" style="display:block;background:#1e293b;color:#ffffff;padding:13px 15px;border-radius:10px;text-decoration:none;font-weight:900;font-size:14px">${label}</a></div><p style="margin:10px 0 0;font-size:12px;color:#64748b;text-align:center;line-height:1.5">👉 <i>Lưu lại <b>Mã Đơn Hàng (${htmlEscape(cleanId || "DH...")})</b> hoặc bấm nút trên để mở thẳng Cổng Đơn Hàng</i></p>`;
};
const mailBtn = (href, bg, label) => `<td width="50%" style="padding:4px"><a href="${htmlEscape(href)}" style="display:block;background:${bg};color:#ffffff;padding:10px 0;border-radius:8px;text-decoration:none;font-weight:bold;font-size:12px;text-align:center">${label}</a></td>`;
const mailSupport = PDx => `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-top:22px;text-align:center"><p style="margin:0 0 12px;color:#475569;font-size:13px;line-height:1.5">Cần hỗ trợ? Đội ngũ của chúng tôi luôn sẵn sàng 24/7 để hỗ trợ bạn ❤️</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse"><tr>${mailBtn("https://zalo.me/0917678211","#0068ff","Chat Zalo")}${mailBtn("https://www.facebook.com/trinh.hg.57","#0668E1","Messenger")}</tr><tr>${mailBtn("https://t.me/hoaian57","#0088cc","Telegram")}${mailBtn(String(PDx).replace(/\/$/,"")+"/#wechat","#07C160","WeChat")}</tr></table></div>`;
const TPL_THEME = {
  red: ["#fef2f2", "#fca5a5", "#991b1b", "#b91c1c"],
  amber: ["#fefce8", "#facc15", "#a16207", "#ca8a04"],
  purple: ["#f5f3ff", "#a78bfa", "#6d28d9", "#7c3aed"],
  blue: ["#eff6ff", "#93c5fd", "#1e40af", "#2563eb"],
  green: ["#f0fdf4", "#86efac", "#166534", "#16a34a"]
};
const P0 = { t: "portal", x: "TRUY CẬP CỔNG KHÁCH HÀNG" }, S0 = { t: "support" };
// Mẫu hệ thống: bản sao đúng cấu trúc SYS_TPL của Worker. UI chỉ cho sửa 5 mẫu; renew/upgrade giữ mặc định của Worker.
const SYS_TPL = {
  success: {
    subject: "VPN Trinh Hg - Kích hoạt thành công",
    title: "KÍCH HOẠT THÀNH CÔNG",
    c1: "#4f46e5",
    c2: "#8b5cf6",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn đã sẵn sàng."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN" }, P0, S0]
  },
  renew: {
    subject: "VPN Trinh Hg - Gia hạn thành công",
    title: "GIA HẠN THÀNH CÔNG",
    c1: "#4f46e5",
    c2: "#8b5cf6",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn đã được gia hạn thành công."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN" }, P0, S0]
  },
  upgrade: {
    subject: "VPN Trinh Hg - Nâng cấp thành công",
    title: "NÂNG CẤP THÀNH CÔNG",
    c1: "#4f46e5",
    c2: "#8b5cf6",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn đã được nâng cấp thành công."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN" }, P0, S0]
  },
  failed: {
    subject: "VPN Trinh Hg - Kích hoạt thất bại",
    title: "KÍCH HOẠT THẤT BẠI",
    c1: "#ef4444",
    c2: "#b91c1c",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn không thể kích hoạt."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN", color: "#4f46e5" }, {
      t: "box",
      label: "LÝ DO TỪ CHỐI",
      x: "{reason}",
      theme: "red"
    }, P0, S0]
  },
  exp: {
    subject: "VPN Trinh Hg - Gói VPN sắp hết hạn",
    title: "GÓI VPN SẮP HẾT HẠN",
    c1: "#f59e0b",
    c2: "#d97706",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn {expText}.",
      al: "c"
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG HIỆN TẠI", color: "#d97706" }, {
      t: "text",
      x: "Gia hạn ngay để không bị gián đoạn dịch vụ.",
      al: "c",
      sz: "m"
    }, { t: "portal", x: "GIA HẠN NGAY TẠI WEBSITE" }, S0]
  },
  support: {
    subject: "VPN Trinh Hg - Hỗ trợ cài đặt",
    title: "HỖ TRỢ CÀI ĐẶT",
    c1: "#2563eb",
    c2: "#1d4ed8",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Vui lòng liên hệ Admin qua Zalo để được hỗ trợ gói VPN mã đơn **{orderId}** nhé!",
      al: "c"
    }, {
      t: "box",
      label: "ZALO ADMIN",
      x: "0917678211",
      theme: "amber"
    }, P0, S0]
  },
  data: {
    subject: "VPN Trinh Hg - Báo cáo dung lượng {orderId}",
    title: "KẾT QUẢ TRA CỨU\nDUNG LƯỢNG",
    c1: "#8b5cf6",
    c2: "#6d28d9",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Đây là dung lượng của đơn hàng **{orderId}**.",
      al: "c"
    }, {
      t: "box",
      label: "DUNG LƯỢNG CÒN LẠI",
      x: "{gb} GB",
      theme: "purple"
    }, {
      t: "text",
      x: "Nếu tốc độ chậm, có thể gói đã dùng hết dung lượng.",
      al: "c",
      sz: "m"
    }, P0, S0]
  }
};
const getTpl = k => ({
  ...SYS_TPL[k],
  ...((((cmsDb && cmsDb.mailSys) || {})[k]) || {})
});
const subjVars = (t, v) => String(t ?? "").replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined && v[k] !== null ? String(v[k]) : m));
function mailRender(tpl, v, PDx) {
  const rp = t => subjVars(t, v), tx = t => htmlEscape(rp(t)).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
  const al = b => (b.al === "c" ? "center" : b.al === "r" ? "right" : "left"), fs = { s: "12px", m: "14px", l: "17px", xl: "22px" };
  const inner = arr(tpl.blocks).map(b => {
    if (b.t === "text") return `<p style="margin:0 0 12px;font-size:${fs[b.sz]||"15px"};line-height:1.6;color:#334155;text-align:${al(b)};white-space:pre-wrap;${b.b?"font-weight:bold;":""}${b.i?"font-style:italic;":""}${b.ul?"text-decoration:underline;":""}">${tx(b.x)}</p>`;
    if (b.t === "orderid") return mailIdBox(htmlEscape(rp(b.label || "MÃ ĐƠN HÀNG CỦA BẠN")), v.orderId || "", b.color || tpl.c1);
    if (b.t === "box") {
      const t = TPL_THEME[b.theme] || TPL_THEME.amber;
      return `<div style="background:${t[0]};border:2px dashed ${t[1]};padding:18px;border-radius:12px;text-align:center;margin:14px 0"><p style="margin:0;font-size:12px;color:${t[2]};font-weight:bold;text-transform:uppercase">${htmlEscape(rp(b.label))}</p><p style="margin:10px 0 0;font-size:${fs[b.sz]||"26px"};font-weight:900;color:${t[3]};word-break:break-word">${tx(b.x)}</p></div>`;
    }
    if (b.t === "info") return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:10px 0">${[["✉️","Email",v.email],["#️⃣","Mã đơn",v.orderId],["📦","Gói VPN",v.pkg],["⏰","HSD",v.exp]].map(([ic,lb,val])=>`<tr><td style="padding:9px 6px;border-bottom:1px solid #f1f5f9;width:34%;font-size:13px;color:#64748b">${ic} ${lb}</td><td style="padding:9px 6px;border-bottom:1px solid #f1f5f9;font-size:14px;font-weight:bold;color:#0f172a;word-break:break-word">${htmlEscape(val||"—")}</td></tr>`).join("")}</table>`;
    if (b.t === "portal") return mailPortal(PDx, htmlEscape(rp(b.x || "TRUY CẬP CỔNG KHÁCH HÀNG")), v.orderId);
    if (b.t === "support") return mailSupport(PDx);
    if (b.t === "img") return /^https?:\/\//i.test(b.u || "") ? `<div style="text-align:${al(b)};margin:10px 0"><img src="${htmlEscape(b.u)}" style="max-width:100%;border-radius:8px"></div>` : "";
    if (b.t === "divider") return '<hr style="border:0;border-top:1px solid #e2e8f0;margin:16px 0">';
    if (b.t === "spacer") return `<div style="height:${Math.max(4,Math.min(200,parseInt(b.h)||16))}px"></div>`;
    return "";
  }).join("");
  return mailShell(tpl.c1, tpl.c2, htmlEscape(rp(tpl.title)).replace(/\n/g, "<br>"), inner, tpl.ang, tpl.stop);
}
function orderVars(o, extra) {
  const pk = pkgOf(o), lockTs = parseDmy(o.expDate), dl = o.expDate && !isLife(o.expDate) && lockTs > nowMs() ? Math.floor((lockTs - nowMs()) / 864e5) : "";
  return {
    email: o.email || "",
    orderId: o.id || "",
    pkgName: o.pkgName || "",
    pkg: pk ? pkgLabel(o) : (o.pkgName || ""),
    exp: o.expDate || "",
    daysLeft: dl,
    nickname: o.nickname || "",
    zalo: o.zalo || "",
    reason: o.reason || "Vui lòng liên hệ Admin",
    ...(extra || {})
  };
}
const mailKeyOf = o => o.orderType === "renew" ? "renew" : "success";
const mailSuccess = o => mailRender(getTpl(mailKeyOf(o)), orderVars(o), PD);
const mailFailed = o => mailRender(getTpl("failed"), orderVars(o), PD);
const mailExp = (o, expText) => mailRender(getTpl("exp"), orderVars(o, { expText }), PD);
const mailZalo = o => mailRender(getTpl("support"), orderVars(o), PD);
const dataVars = (r, gb) => {
  const oi = ordersDb.find(o => normId(o.id) === normId(r.orderId));
  return {
    ...(oi ? orderVars(oi) : {
      email: r.email || "",
      orderId: r.orderId || "",
      pkgName: r.pkgName || "",
      pkg: r.pkgName || "",
      exp: "",
      daysLeft: "",
      nickname: "",
      zalo: "",
      reason: ""
    }),
    email: r.email || "",
    orderId: r.orderId || "",
    gb
  };
};
const mailData = (r, gb) => mailRender(getTpl("data"), dataVars(r, gb), PD);
function sendExpMail(id) {
  if (!isMailMaster()) return toast("Đang ở chế độ SLAVE Email", "err");
  const o = ordersDb.find(x => x.id === id);
  if (!o?.email) return toast("Chưa có email", "err");
  const lockTs = parseDmy(o.expDate), dl = lockTs > nowMs() ? Math.floor((lockTs - nowMs()) / 864e5) : 0;
  const msg = dl <= 1 ? "**ngày mai hết hạn**" : `còn **${dl} ngày** (hết hạn **${o.expDate}**)`;
  sendMailClient(o.email, subjVars(getTpl("exp").subject, orderVars(o, { expText: msg.replace(/\*\*/g, "") })), mailExp(o, msg));
  logEvent("ok", "Gửi mail", "Nhắc hết hạn (thủ công) → " + o.email, o.id);
  toast("Đã gửi mail nhắc hết hạn");
}
function sendZaloMail(id) {
  if (!isMailMaster()) return toast("Đang ở chế độ SLAVE Email", "err");
  const o = ordersDb.find(x => x.id === id);
  if (!o?.email) return toast("Chưa có email", "err");
  sendMailClient(o.email, subjVars(getTpl("support").subject, orderVars(o)), mailZalo(o));
  logEvent("ok", "Gửi mail", "Hỗ trợ cài đặt → " + o.email, o.id);
  toast("Đã gửi mail nhắc hỗ trợ cài đặt");
}


// ===================== DUNG LƯỢNG =====================
// Lấy nguyên tên gói từ Order theo chuẩn pkgLabel (so khớp orderId và email)
function dataPriceLabel(r) {
  const oi = ordersDb.find(o => normId(o.id) === normId(r.orderId) && String(o.email || "").toLowerCase() === String(r.email || "").toLowerCase());
  return oi ? pkgLabel(oi) : (r.pkgName || "—");
}

function renderDataRequests() {
  const tb = $("dataReqBody");
  if (!tb) return;
  if (!dataReqDb.length) {
    tb.innerHTML = `<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-slate-200 shadow-sm font-bold">Không có yêu cầu nào</div>`;
    return;
  }
  const groups = {};
  dataReqDb.forEach((r, i) => {
    const mi = monthInfo(Number(r.ts) || parseAny(r.date));
    (groups[mi.key] = groups[mi.key] || { label: mi.label, items: [] }).items.push({ r, i });
  });

  let html = "";
  for (const key of Object.keys(groups).sort((a, b) => b.localeCompare(a))) {
    const g = groups[key];
    html += `<div class="month-header"><i class="fas fa-calendar-alt text-indigo-400"></i><span>${g.label}</span><span class="month-count">${g.items.length} yêu cầu</span></div><div class="space-y-3 mb-6">`;
    html += g.items.map(({ r, i }) => {
      const isDone = r.seen || r.status === "success";
      const hasReplied = r.status === "success";
      return `
        <div class="${isDone ? 'bg-slate-50 border-slate-200 opacity-70' : 'bg-white border-2 border-dashed border-indigo-400'} rounded-xl p-3 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 transition">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 mb-1 flex-wrap">
              ${hasReplied ? '<div class="dot-green" title="Đã gửi kết quả cho khách"></div>' : (r.seen ? '<div class="dot-gray" title="Đã xem yêu cầu"></div>' : '<div class="dot-yellow" title="Yêu cầu mới chưa xử lý"></div>')}
              <span class="font-mono font-extrabold text-indigo-600 text-sm cp" onclick="cp(${q(r.orderId)})">${esc(r.orderId)}</span>
              ${r.seen ? '<span class="text-[9px] font-black bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">ĐÃ XEM</span>' : ''}
              ${hasReplied ? '<span class="text-[9px] font-black bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">ĐÃ TRẢ LỜI</span>' : ''}
            </div>
            <div class="font-bold text-slate-800 text-xs cp truncate pl-5" onclick="cp(${q(r.email)})">${esc(r.email)}</div>
            <div class="text-[11px] text-slate-500 mt-1 pl-5"><b>${esc(dataPriceLabel(r))}</b> - ${fmtBank(r.ts || r.date)}</div>
          </div>
          <div class="flex gap-2 items-center flex-wrap">
            <div class="relative w-28">
              <input type="number" step="0.1" id="gb-input-${i}" value="${esc(r.lastGb || '')}" placeholder="Số GB..." class="w-full p-2 text-xs border border-slate-300 rounded-lg outline-none font-bold bg-white text-center pr-8 focus:border-indigo-500">
              <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">GB</span>
            </div>
            <button type="button" onclick="sendDataReport(${i})" class="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-2 rounded-lg text-xs shadow-md transition active:scale-95 flex items-center gap-1.5">
              <i class="fas ${hasReplied ? 'fa-rotate-right' : 'fa-paper-plane'}"></i>${hasReplied ? 'Gửi Lại' : 'Gửi Khách'}
            </button>
            <button type="button" onclick="toggleDataRequestSeen(${i})" class="${r.seen ? 'text-indigo-600 bg-indigo-50 border-indigo-200' : 'text-slate-400 hover:text-slate-600 bg-white border-slate-200'} border px-2.5 py-2 rounded-lg text-xs transition shadow-sm" title="${r.seen ? 'Bỏ đánh dấu đã xem' : 'Đánh dấu đã xem'}">
              <i class="fas ${r.seen ? 'fa-eye' : 'fa-eye-slash'}"></i>
            </button>
            <button type="button" onclick="delDataRequest(${i})" class="text-red-500 bg-red-50 border border-red-100 hover:bg-red-500 hover:text-white px-3 py-2 rounded-lg text-xs transition" title="Xóa yêu cầu">
              <i class="fas fa-trash"></i>
            </button>
          </div>
        </div>
      `;
    }).join("");
    html += `</div>`;
  }
  tb.innerHTML = html;
}

async function sendDataReport(i) {
  const r = dataReqDb[i], gb = $("gb-input-" + i).value.trim();
  if (!gb) return toast("Nhập số GB!", "err");
  let mailSent = false;
  if (isMailMaster()) {
    sendMailClient(r.email, subjVars(getTpl("data").subject, dataVars(r, gb)), mailData(r, gb));
    mailSent = true;
  }
  let pushSent = false;
  try {
    const pRes = await aj("/api/admin/push/send", {
      method: "POST",
      soft: true,
      body: {
        eventKey: "data_done",
        orderId: r.orderId,
        vars: { id: r.orderId, gb, pkg: r.pkgName || "VPN", email: r.email || "" }
      }
    });
    pushSent = !!(pRes && pRes.ok);
  } catch (e) {}
  r.status = "success";
  r.seen = true;
  r.lastGb = gb;
  renderDataRequests();
  await aj("/api/data_requests", { method: "POST", body: dataReqDb });
  lastSig.d = JSON.stringify(dataReqDb);
  const chanTxt = mailSent && pushSent ? "Mail + Push" : (pushSent ? "Push" : (mailSent ? "Mail" : "Đã ghi nhận"));
  logEvent("ok", "Báo cáo data", `${gb} GB (${chanTxt}) → ${r.email}`, r.orderId);
  toast(`Đã báo cáo ${gb} GB cho khách (${chanTxt})`);
}

async function toggleDataRequestSeen(i) {
  dataReqDb[i].seen = !dataReqDb[i].seen;
  renderDataRequests();
  await aj("/api/data_requests", { method: "POST", body: dataReqDb });
  lastSig.d = JSON.stringify(dataReqDb);
}
window.toggleDataRequestSeen = toggleDataRequestSeen;

async function markAllDataRequestsSeen() {
  dataReqDb.forEach(r => r.seen = true);
  renderDataRequests();
  await aj("/api/data_requests", { method: "POST", body: dataReqDb });
  lastSig.d = JSON.stringify(dataReqDb);
  toast("Đã đánh dấu tất cả yêu cầu là đã đọc (hiện xám)");
}
window.markAllDataRequestsSeen = markAllDataRequestsSeen;

async function delDataRequest(i) {
  dataReqDb.splice(i, 1);
  renderDataRequests();
  await aj("/api/data_requests", { method: "POST", body: dataReqDb });
  lastSig.d = JSON.stringify(dataReqDb);
}

async function clearDataRequests() {
  dataReqDb = [];
  renderDataRequests();
  await aj("/api/data_requests", { method: "POST", body: [] });
  lastSig.d = "[]";
  toast("Đã dọn sạch");
}
// ===================== LINK SUB =====================
// v1 — 2026-11-06 20:15 (UTC+7) — Nâng cấp nhận diện nguồn Hybrid (Auto + Manual + Fail-Closed) và hỗ trợ V7/V8
const PROTO_BY_PROV = {
  lx: "v1",
  dj: "v2",
  kt: "v3",
  custom_v7: "v7",
  custom_v8: "v8"
};
const PROV_LABELS = {
  lx: "Liangxin",
  dj: "DJJC",
  kt: "Kitty",
  custom_v7: "Custom V7",
  custom_v8: "Custom V8",
  other: "Chưa phân loại"
};

// v2 — 2026-11-06 22:00 (UTC+7) — Trích xuất token không phân biệt hoa/thường, giải mã URL-encoded và path token
function extractOriginTokenAdmin(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || isLockedPoolUrl(s)) return "";
  const dec = (val) => {
    try {
      return decodeURIComponent(String(val || ""));
    } catch { return String(val || "");
    }
  };
  try {
    const mKt = s.match(/\/oosaka\/([a-zA-Z0-9_%-]{8,})/i);
    if (mKt) {
      const ktTok = dec(mKt[1]).trim();
      if (ktTok.length >= 6) return ktTok;
    }
    const u = new URL(s);
    const keysLow = ["owo", "token", "top", "oos", "hg", "liki", "lidj", "kidj", "sub", "key", "auth", "id"];
    const entries = [...u.searchParams.entries()];
    for (const k of keysLow) {
      const found = entries.find(([ek]) => String(ek).toLowerCase() === k);
      if (found && found[1]) {
        const v = dec(found[1]).trim();
        if (v.length >= 6) return v;
      }
    }
    for (const [, v] of entries) {
      const decV = dec(v).trim();
      if (decV && /^[a-zA-Z0-9_-]{12,}$/.test(decV)) return decV;
    }
    const segs = u.pathname.split("/").filter(Boolean);
    const last = dec(segs[segs.length - 1] || "").trim();
    if (/^[a-zA-Z0-9_-]{16,}$/.test(last) && !/^(subscribe|liangxin|owo|v1|api|client)$/i.test(last)) return last;
    return "";
  } catch { return "";
  }
}

function analyzeSourceUrl(rawUrl, manualProv = "auto", manualProto = "auto", savedMeta = null) {
  const s = String(rawUrl || "").trim();
  if (!s || isLockedPoolUrl(s)) {
    return {
      provider: "other",
      protocol: "",
      token: "",
      confidence: "none",
      detectMode: "auto",
      verified: false,
      status: "locked",
      reason: "Node khóa"
    };
  }
  let parsed = null;
  try {
    parsed = new URL(s);
  } catch {
    return {
      provider: "other",
      protocol: "",
      token: "",
      confidence: "invalid",
      detectMode: "auto",
      verified: false,
      status: "needs_check",
      reason: "URL sai cú pháp"
    };
  }
  const host = parsed.hostname.toLowerCase();
  const pathLow = parsed.pathname.toLowerCase();
  const paramKeysLow = new Set([...parsed.searchParams.keys()].map(k => String(k).toLowerCase()));
  const hasOwO = paramKeysLow.has("owo");
  const hasToken = paramKeysLow.has("token");
  const hasTop = paramKeysLow.has("top") || paramKeysLow.has("oos");
  const hasHg = paramKeysLow.has("hg");
  const isOosakaPath = /\/oosaka\/[a-zA-Z0-9_%-]{8,}/i.test(parsed.pathname);
  const tok = extractOriginTokenAdmin(s);

  let autoProv = "other";
  let autoProto = "";
  let confidence = "none";

  // 1. Nhận diện Kitty
  if (isOosakaPath || hasTop || host.includes("tohno-1.top") || host.includes("kitty")) {
    autoProv = "kt";
    autoProto = "v3";
    confidence = tok ? "high" : "low";
  }
  // 2. Nhận diện Liangxin (cả domain cũ liangxin.xyz/api/v1/liangxin?OwO= lẫn domain mới 7777699.xyz/api/v1/owo?OwO=)
  else if (hasOwO || host.includes("liangxin") || host.includes("7777699.xyz") || /\/api\/v1\/(liangxin|owo)\b/i.test(pathLow)) {
    autoProv = "lx";
    autoProto = "v1";
    confidence = (tok && hasOwO) ? "high" : "low";
  }
  // 3. Nhận diện DJJC
  else if (host.includes("djjc") || (hasToken && pathLow.includes("/api/v1/client/subscribe"))) {
    autoProv = "dj";
    autoProto = "v2";
    confidence = tok ? "high" : "low";
  }
  // 4. Nhận diện Custom có sẵn ?hg=
  else if (hasHg) {
    autoProv = "custom_v7";
    autoProto = "v7";
    confidence = tok ? "medium" : "low";
  }

  // Ưu tiên 1: Nếu người dùng đang chọn thủ công trên UI
  const effManualProv = (manualProv && manualProv !== "auto") ? manualProv : (savedMeta && savedMeta.detectMode === "manual" && savedMeta.provider ? savedMeta.provider : "auto");
  const effManualProto = (manualProto && manualProto !== "auto") ? manualProto : (savedMeta && savedMeta.detectMode === "manual" && savedMeta.protocol ? savedMeta.protocol : "auto");

  if (effManualProv !== "auto") {
    const finalProv = effManualProv;
    const finalProto = effManualProto !== "auto" ? effManualProto : (PROTO_BY_PROV[finalProv] || "v7");
    const isConflict = confidence === "high" && autoProv !== "other" && autoProv !== finalProv;
    if (!tok) {
      return {
        provider: finalProv,
        protocol: finalProto,
        token: "",
        confidence: "low",
        detectMode: "manual",
        verified: false,
        status: "needs_check",
        conflict: isConflict,
        autoProv,
        reason: "Thiếu token trong URL nguồn"
      };
    }
    return {
      provider: finalProv,
      protocol: finalProto,
      token: tok,
      confidence: isConflict ? "conflict" : "manual",
      detectMode: "manual",
      verified: true,
      status: "active",
      conflict: isConflict,
      autoProv,
      reason: isConflict ? `Đang ghi đè thủ công (${PROV_LABELS[finalProv]}) lên nhận diện tự động (${PROV_LABELS[autoProv]})` : `Đã xác minh thủ công (${PROV_LABELS[finalProv]} · /${finalProto})`
    };
  }

  // Ưu tiên 2: Đọc từ metadata đã lưu trong LINK_POOL (nếu URL khớp)
  if (savedMeta && savedMeta.provider && savedMeta.provider !== "other" && savedMeta.verified) {
    const p = savedMeta.provider;
    const pr = savedMeta.protocol || PROTO_BY_PROV[p] || "v1";
    return {
      provider: p,
      protocol: pr,
      token: tok,
      confidence: "saved",
      detectMode: savedMeta.detectMode || "auto",
      verified: !!tok,
      status: tok ? (savedMeta.status || "active") : "needs_check",
      conflict: false,
      autoProv,
      reason: tok ? `Đã lưu (${PROV_LABELS[p]} · /${pr})` : "Thiếu token trong URL nguồn"
    };
  }

  // Ưu tiên 3: Kết quả nhận diện tự động
  if (autoProv !== "other" && confidence === "high" && tok) {
    const finalProto = effManualProto !== "auto" ? effManualProto : autoProto;
    return {
      provider: autoProv,
      protocol: finalProto,
      token: tok,
      confidence: "high",
      detectMode: "auto",
      verified: true,
      status: "active",
      conflict: false,
      autoProv,
      reason: `Tự động nhận diện: ${PROV_LABELS[autoProv]} (/ ${finalProto})`
    };
  }

  if (autoProv !== "other" && !tok) {
    return {
      provider: autoProv,
      protocol: autoProto,
      token: "",
      confidence: "low",
      detectMode: "auto",
      verified: false,
      status: "needs_check",
      conflict: false,
      autoProv,
      reason: `Nhận diện ${PROV_LABELS[autoProv]} nhưng thiếu tham số Token (?OwO= / ?token=)`
    };
  }

  return {
    provider: "other",
    protocol: effManualProto !== "auto" ? effManualProto : "",
    token: tok,
    confidence: "none",
    detectMode: "auto",
    verified: false,
    status: "unclassified",
    conflict: false,
    autoProv: "other",
    reason: tok ? "Nguồn lạ chưa xác định nhà mạng — vui lòng chọn Nhà mạng & Giao thức" : "Nguồn lạ và không tìm thấy token hợp lệ"
  };
}

function findPoolMetaForUrl(u) {
  if (!u || !Array.isArray(linkPoolDb)) return null;
  for (const p of linkPoolDb) {
    if (!p) continue;
    if (p.url === u && p.provider) {
      return {
        provider: p.provider,
        protocol: p.protocol,
        detectMode: p.detectMode,
        verified: p.verified,
        status: p.status
      };
    }
    if (p.isCombo && p.url2 === u && p.provider2) {
      return {
        provider: p.provider2,
        protocol: p.protocol2,
        detectMode: p.detectMode2,
        verified: p.verified2,
        status: p.status2
      };
    }
  }
  return null;
}

// 1. Hàm nhận diện nhà mạng (Khai báo dạng function chuẩn để hoist lên đầu phạm vi)
function detectProvider(u, manualProv = "auto", savedMeta = null) {
  const info = analyzeSourceUrl(u, manualProv, "auto", savedMeta || findPoolMetaForUrl(u));
  return info.provider || "other";
}

function onOrigUrlInput(leg = 1) {
  const inp = $(leg === 1 ? "lkOrig" : "lkOrig2");
  const provSel = $(leg === 1 ? "lkProv1" : "lkProv2");
  const protoSel = $(leg === 1 ? "lkProto1" : "lkProto2");
  const badge = $(leg === 1 ? "lkDetectBadge1" : "lkDetectBadge2");
  if (!inp || !badge) return;
  const val = inp.value.trim();
  if (!val) {
    badge.className = "text-[10px] text-slate-400 font-bold";
    badge.textContent = leg === 1 ? "Nhập 1 ô = Link Đơn · Nhập 2 ô = Link Trộn" : "";
    return;
  }
  const info = analyzeSourceUrl(val, provSel ? provSel.value : "auto", protoSel ? protoSel.value : "auto");
  if (info.verified) {
    badge.className = info.conflict ? "text-[10px] text-amber-600 font-black" : "text-[10px] text-emerald-600 font-black";
    badge.textContent = (info.conflict ? "Cảnh báo: " : "") + info.reason;
  } else {
    badge.className = "text-[10px] text-rose-600 font-black";
    badge.textContent = "Chưa hợp lệ: " + info.reason;
  }
}
window.onOrigUrlInput = onOrigUrlInput;

function onManualProviderSelect(leg = 1) {
  const provSel = $(leg === 1 ? "lkProv1" : "lkProv2");
  const protoSel = $(leg === 1 ? "lkProto1" : "lkProto2");
  if (provSel && protoSel && provSel.value !== "auto" && PROTO_BY_PROV[provSel.value]) {
    protoSel.value = PROTO_BY_PROV[provSel.value];
  } else if (provSel && protoSel && provSel.value === "auto") {
    protoSel.value = "auto";
  }
  onOrigUrlInput(leg);
}
window.onManualProviderSelect = onManualProviderSelect;

function onManualProtocolSelect(leg = 1) {
  onOrigUrlInput(leg);
}
window.onManualProtocolSelect = onManualProtocolSelect;

function onModalOrigInput(leg = 1) {
  const inp = $(leg === 1 ? "mREOrig1" : "mREOrig2");
  const provSel = $(leg === 1 ? "mREProv1" : "mREProv2");
  const protoSel = $(leg === 1 ? "mREProto1" : "mREProto2");
  const badge = $(leg === 1 ? "mREBadge1" : "mREBadge2");
  if (!inp || !badge) return;
  const val = inp.value.trim();
  if (!val) {
    badge.textContent = leg === 1 ? "Chân 1" : "Chân 2 (Trống)";
    return;
  }
  const info = analyzeSourceUrl(val, provSel ? provSel.value : "auto", protoSel ? protoSel.value : "auto");
  badge.textContent = `${PROV_LABELS[info.provider] || "Chưa rõ"}${info.protocol ? " (" + info.protocol + ")" : ""}`;
}
window.onModalOrigInput = onModalOrigInput;

function onModalProvChange(leg = 1) {
  const provSel = $(leg === 1 ? "mREProv1" : "mREProv2");
  const protoSel = $(leg === 1 ? "mREProto1" : "mREProto2");
  if (provSel && protoSel && provSel.value !== "auto" && PROTO_BY_PROV[provSel.value]) {
    protoSel.value = PROTO_BY_PROV[provSel.value];
  } else if (provSel && protoSel && provSel.value === "auto") {
    protoSel.value = "auto";
  }
  onModalOrigInput(leg);
}
window.onModalProvChange = onModalProvChange;

// v2 — 2026-11-06 22:00 (UTC+7) — Chỉ tạo masked link Combo cho V4 (lx+kt), V5 (lx+dj), V6 (kt+dj); tuyệt đối không tạo masked link V5/V6 giả cho Combo Custom
function isSupportedComboPair(p1, p2) {
  if (!p1 || !p2 || p1 === p2) return false;
  const s = new Set([p1, p2]);
  return (s.has("lx") && s.has("kt")) || (s.has("lx") && s.has("dj")) || (s.has("kt") && s.has("dj"));
}

function buildMasked(orig, fresh, orig2, optMeta1 = null, optMeta2 = null) {
  const tok = genHex(32);
  const info1 = analyzeSourceUrl(orig, optMeta1?.provider || "auto", optMeta1?.protocol || "auto", optMeta1 || findPoolMetaForUrl(orig));
  const p1 = info1.provider;
  const proto1 = info1.protocol || PROTO_BY_PROV[p1] || "v1";
  const info2 = orig2 ? analyzeSourceUrl(orig2, optMeta2?.provider || "auto", optMeta2?.protocol || "auto", optMeta2 || findPoolMetaForUrl(orig2)) : null;
  const p2 = info2 ? info2.provider : null;
  if (p2) {
    const s = new Set([p1, p2]);
    if (s.has("lx") && s.has("kt")) return PD + "/v4/VPNTrinhHg?liki=" + tok + "#VPNTrinhHg";
    if (s.has("lx") && s.has("dj")) return PD + "/v5/VPNTrinhHg?lidj=" + tok + "#VPNTrinhHg";
    if (s.has("kt") && s.has("dj")) return PD + "/v6/VPNTrinhHg?kidj=" + tok + "#VPNTrinhHg";
    return "";
  }
  if (proto1 === "v7" || p1 === "custom_v7") return PD + "/v7/VPNTrinhHg?hg=" + tok + "#VPNTrinhHg";
  if (proto1 === "v8" || p1 === "custom_v8") return PD + "/v8/VPNTrinhHg?hg=" + tok + "#VPNTrinhHg";
  if (proto1 === "v3" || p1 === "kt") return PD + "/v3/VPNTrinhHg?top=" + tok + "#VPNTrinhHg";
  if (proto1 === "v2" || p1 === "dj") return PD + "/v2/VPNTrinhHg?token=" + tok + "#VPNTrinhHg";
  return PD + "/v1/VPNTrinhHg?OwO=" + tok + "#VPNTrinhHg";
}

// Hàm mở Modal Sửa Nguồn Cấp Cụm (Cây bút chì sửa cụm link)
function openRootEditModal(groupKey) {
  const parts = groupKey.split("|");
  const isCombo = (parts[0] === "COMBO");
  const o1 = isCombo ? parts[1] : groupKey;
  const o2 = isCombo ? parts[2] : "";

  if ($("mRELegBadge")) {
    $("mRELegBadge").textContent = isCombo ? "Đầy đủ 2 chân" : "Link Đơn (1 chân)";
  }
  $("mREGroupKey").value = groupKey;
  $("mREOrig1").value = o1;
  $("mREOrig2").value = o2;

  // Nạp thông số hiện tại từ Kho sang Modal để sửa
  const p = linkPoolDb.find(x => isCombo ? (x.isCombo && x.url === o1 && x.url2 === o2) : (!x.isCombo && x.url === o1)) || {};

  // Thông số Chân 1
  $("mREGb").value = p.gb || "";
  $("mRERemain").value = p.remainGb || "";
  $("mREExp").value = p.exp || "";
  $("mREMax").value = (p.max !== undefined && p.max !== null && p.max !== "") ? p.max : "";
  if ($("mREProv1")) $("mREProv1").value = (p.detectMode === "manual" && p.provider) ? p.provider : "auto";
  if ($("mREProto1")) $("mREProto1").value = (p.detectMode === "manual" && p.protocol) ? p.protocol : "auto";

  // Thông số Chân 2
  $("mREGb2").value = p.gb2 || "";
  $("mRERemain2").value = p.remainGb2 || "";
  $("mREExp2").value = p.exp2 || "";
  $("mREMax2").value = (p.max2 !== undefined && p.max2 !== null && p.max2 !== "") ? p.max2 : "";
  if ($("mREProv2")) $("mREProv2").value = (p.detectMode2 === "manual" && p.provider2) ? p.provider2 : "auto";
  if ($("mREProto2")) $("mREProto2").value = (p.detectMode2 === "manual" && p.protocol2) ? p.protocol2 : "auto";

  onModalOrigInput(1);
  onModalOrigInput(2);

  $("mRootEdit").classList.remove("hidden");
  pushAdminModalState("mRootEdit");
}

const saveLinks = () => {
  healLinks();
  linksMutationSeq++;
  return aj("/api/links", { method: "POST", body: linksDb }).then(() => {
    linksMutationSeq++;
    lastSig.l = JSON.stringify(linksDb);
  });
};

// Hàm chuyển đổi ẩn/hiện bảng thông số chi tiết (Icon con mắt) của từng cụm
function toggleClusterSpecs(idx) {
  const el = $("cluster-specs-" + idx);
  const icon = $("eye-icon-" + idx);
  if (!el) return;
  const isHidden = el.classList.toggle("hidden");
  if (icon) {
    icon.className = isHidden ? "fas fa-eye text-xs" : "fas fa-eye-slash text-xs text-indigo-600";
  }
}

function isPortalLinkRec(l, ord, field) {
  if (!l || !l.orderId) return false;
  if (l.isPortal === true) return true;
  if (l.isPortal === false) return false;
  return !!(ord && field && String(ord[field] || "").trim() === String(l.masked || "").trim());
}

// 3. Render Danh sách Link Sub (Duy nhất 1 giao diện Cây Link - Thiết kế lại Header chuẩn)
function renderLinks() {
  const meField = getMe().field;
  const c = $("linksViewContainer");
  if (!linksDb.length && !linkPoolDb.length) {
    c.innerHTML = `<div class="border border-dashed border-slate-300 p-8 rounded-2xl text-center text-slate-400 font-bold bg-white">Hệ thống chưa có Link nào</div>`;
    return;
  }

  // Gom nhóm các link con theo từng cụm nguồn
  const grps = {};
  linksDb.forEach(l => {
    const k = l.isCombo ? `COMBO|${l.orig}|${l.orig2}` : (l.orig || "?");
    if (!grps[k]) {
      grps[k] = {
        key: k,
        isCombo: !!l.isCombo,
        orig: l.orig || "",
        orig2: l.orig2 || "",
        ch: []
      };
    }
    grps[k].ch.push(l);
  });

  let clusterIndex = 0;
  // Cụm dabikhoa luôn luôn bị ghim ở CUỐI BẢNG dù có link mới chuyển vào
  const sortedGroups = Object.values(grps).sort((a, b) => {
    const aLocked = isLockedPoolUrl(a.orig) || /da_bi_khoa|dabikhoa/i.test(a.key || "");
    const bLocked = isLockedPoolUrl(b.orig) || /da_bi_khoa|dabikhoa/i.test(b.key || "");
    if (aLocked && !bLocked) return 1;
    if (!aLocked && bLocked) return -1;
    return 0;
  });

  c.innerHTML = sortedGroups.map(g => {
    clusterIndex++;
    const idxId = clusterIndex;

    // Lấy thông số từ LINK_POOL
    const pItem = linkPoolDb.find(p => g.isCombo ? (p.isCombo && p.url === g.orig && p.url2 === g.orig2) : (!p.isCombo && p.url === g.orig)) || {};
    const info1 = analyzeSourceUrl(g.orig, "auto", "auto", {
      provider: pItem.provider || g.ch[0]?.provider,
      protocol: pItem.protocol || g.ch[0]?.protocol,
      detectMode: pItem.detectMode,
      verified: pItem.verified
    });
    const info2 = g.isCombo ? analyzeSourceUrl(g.orig2, "auto", "auto", {
      provider: pItem.provider2 || g.ch[0]?.provider2,
      protocol: pItem.protocol2 || g.ch[0]?.protocol2,
      detectMode: pItem.detectMode2,
      verified: pItem.verified2
    }) : null;

    let networkBadge = "";
    if (g.isCombo) {
      const p1 = info1.provider, p2 = info2 ? info2.provider : "other";
      const s = new Set([p1, p2]);
      let cLabel = `${PROV_LABELS[p1] || p1} + ${PROV_LABELS[p2] || p2}`;
      if (s.has("lx") && s.has("kt")) cLabel = "Liangxin + Kitty (v4)";
      else if (s.has("lx") && s.has("dj")) cLabel = "Liangxin + DJJC (v5)";
      else if (s.has("kt") && s.has("dj")) cLabel = "Kitty + DJJC (v6)";
      networkBadge = `<span class="inline-flex items-center gap-1.5 text-xs font-black text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200"><span class="w-2.5 h-2.5 rounded-full bg-purple-600 shrink-0"></span>${esc(cLabel)}</span>`;
    } else {
      const p = info1.provider;
      networkBadge = p === "kt" ? `<span class="badge-kt">Kitty (v3)</span>` : (p === "lx" ? `<span class="badge-lx">Liangxin (v1)</span>` : (p === "dj" ? `<span class="badge-dj">DJJC (v2)</span>` : (p === "custom_v7" ? `<span class="badge-ot !bg-indigo-100 !text-indigo-800">Custom V7</span>` : (p === "custom_v8" ? `<span class="badge-ot !bg-teal-100 !text-teal-800">Custom V8</span>` : `<span class="badge-ot">Chưa phân loại</span>`))));
    }

    const isLockedCluster = isLockedPoolUrl(g.orig) || /da_bi_khoa|dabikhoa/i.test(g.key || "");
    let verifyBadge = "";
    if (!isLockedCluster) {
      const allVerified = g.isCombo ? (info1.verified && info2 && info2.verified) : info1.verified;
      const isManualMode = (pItem.detectMode === "manual" || pItem.detectMode2 === "manual");
      if (!allVerified) {
        verifyBadge = `<span class="inline-flex items-center gap-1 bg-rose-100 text-rose-700 border border-rose-300 text-[10px] font-black px-2 py-0.5 rounded-full whitespace-nowrap" title="Nguồn chưa xác minh hoặc thiếu token — đã khóa cấp tự động"><i class="fas fa-triangle-exclamation text-[9px]" aria-hidden="true"></i>Needs Check</span>`;
      } else if (isManualMode) {
        verifyBadge = `<span class="inline-flex items-center justify-center w-5 h-5 rounded-full bg-sky-100 text-sky-700 border border-sky-300 shrink-0" title="Đã xác minh thủ công — Sẵn sàng cấp tự động" aria-label="Manual Verified"><i class="fas fa-wrench text-[9px]" aria-hidden="true"></i></span>`;
      } else {
        verifyBadge = `<span class="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300 shrink-0" title="Auto Ready — Sẵn sàng cấp tự động" aria-label="Auto Ready"><i class="fas fa-check text-[10px]" aria-hidden="true"></i></span>`;
      }
    }

    // Render các link con trong cụm
    const rows = [...g.ch].sort((a, b) => (parseInt(a.linkIndex || 1)) - (parseInt(b.linkIndex || 1))).map(l => {
      if (!l.masked) {
        const built = buildMasked(l.orig, true, l.orig2, info1, info2);
        if (built) l.masked = built;
      }
      const tok = getT(l.masked), locked = !!l.isLocked, idx = parseInt(l.linkIndex || 1);
      const bottom = linkBottom(l);
      const nameDisplay = esc(l.email || "Khách");
      const linkedOrdForTag = l.orderId ? ordersDb.find(o => o && normId(o.id) === normId(l.orderId)) : null;
      const isPortalBadge = isPortalLinkRec(l, linkedOrdForTag, meField);
      const manualChip = l.manualExp === true
        ? `<span class="inline-flex items-center w-fit text-[10px] font-mono font-bold leading-tight px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 whitespace-nowrap" title="HSD sửa tay (không tự đồng bộ theo đơn)">HSD tay</span>`
        : "";
      const orderTag = l.orderId
        ? (isPortalBadge
          ? `<span class="inline-flex items-center w-fit text-[10px] font-mono font-bold leading-tight px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 whitespace-nowrap cp" data-portal-badge="1" onclick="cp(${q(l.orderId)})" title="Link Portal · Đồng bộ theo đơn ${esc(l.orderId)}">${esc(l.orderId)}</span>`
          : `<span class="inline-flex items-center w-fit text-[10px] font-mono font-bold leading-tight px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap cp" data-portal-badge="0" onclick="cp(${q(l.orderId)})" title="Link phụ gắn đơn ${esc(l.orderId)} (không tick làm link Portal)">${esc(l.orderId)}</span>`)
        : "";
      const syncTag = (orderTag || manualChip)
        ? `<div class="flex flex-wrap items-center gap-1">${orderTag}${manualChip}</div>`
        : "";

      return `
   <div class="prism-link-child py-2.5 px-3 border rounded-xl mb-2 ${locked ? "prism-link-locked bg-red-50/70 border-red-200" : "hover:bg-slate-50 border-slate-100 bg-white"} flex flex-col gap-2 w-full min-w-0">
     <div class="flex items-center justify-between gap-2 min-w-0">
       <div class="flex items-center gap-2 min-w-0 flex-1">
         ${locked ? '<div class="dot-red" title="Đã khóa"></div>' : '<div class="dot-green" title="Hoạt động"></div>'}
         <span class="text-indigo-600 font-mono text-xs font-black cp shrink-0" onclick="cp('${idx}')">#${idx}</span>
         <span class="font-bold text-xs text-slate-800 cp truncate" onclick="cp(${q(l.email)})">${nameDisplay}</span>
       </div>
     </div>

     <div class="font-mono text-[10px] md:text-xs text-slate-500 cp break-all select-all" onclick="cp(${q(l.masked)})">${esc(l.masked)}</div>

     <div class="flex items-center justify-between mt-0.5 pt-1.5 border-t border-slate-100 gap-2">
       <div class="flex flex-col justify-center gap-0.5 min-w-0 leading-tight">
         ${syncTag}
         <div class="text-[11px] font-bold text-slate-600 leading-tight truncate">${bottom}</div>
       </div>
       <div class="flex gap-1.5 shrink-0 items-center">
         <button onclick="openLnkModal(${q(l.id)})" title="Sửa link con" class="text-indigo-600 hover:text-white w-8 h-7 flex items-center justify-center bg-indigo-50 border border-indigo-100 rounded-lg hover:bg-indigo-600 transition"><i class="fas fa-pen text-[11px]"></i></button>
         <button onclick="toggleLock(${q(tok)},${locked})" title="${locked ? "Mở khóa" : "Khóa link"}" class="${locked ? "text-white bg-green-500 hover:bg-green-600" : "text-orange-500 bg-orange-50 border-orange-100 border hover:bg-orange-500 hover:text-white"} w-8 h-7 flex items-center justify-center rounded-lg transition"><i class="fas ${locked ? "fa-lock-open" : "fa-lock"} text-[11px]"></i></button>
         <button onclick="delLink(${q(l.id)})" title="Xóa link" class="text-red-500 hover:text-white w-8 h-7 flex items-center justify-center bg-red-50 border border-red-100 rounded-lg hover:bg-red-500 transition"><i class="fas fa-trash text-[11px]"></i></button>
       </div>
     </div>
   </div>`;
    }).join("");

    return `
  <div class="bg-white border ${g.isCombo ? 'border-purple-200' : 'border-slate-200'} rounded-2xl overflow-hidden mb-4 shadow-sm">
    <div class="${g.isCombo ? 'bg-purple-50/40 border-purple-200' : 'bg-slate-50 border-slate-200'} p-3 border-b space-y-2">
      <!-- HEADER CỤM: LUÔN HIỂN THỊ CỐ ĐỊNH -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 flex-wrap min-w-0">
          ${networkBadge}
          ${verifyBadge}
          <span class="text-[10px] font-black bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-full whitespace-nowrap">${g.ch.length} LINK</span>
        </div>
        <!-- GÓC PHẢI: Nút Con Mắt (Ẩn/Hiện thông số) + Cây Bút Chì sửa cụm -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button onclick="toggleClusterSpecs(${idxId})" title="Ẩn/Hiện thông số chi tiết (GB, Tải máy)" class="text-slate-600 hover:text-indigo-600 bg-white border border-slate-200 hover:border-indigo-300 w-8 h-7 flex items-center justify-center rounded-lg shadow-sm transition">
            <i id="eye-icon-${idxId}" class="fas fa-eye text-[11px]"></i>
          </button>
          <button onclick="openRootEditModal(${q(g.key)})" title="Sửa nguồn cụm" class="text-indigo-600 hover:bg-indigo-600 hover:text-white bg-white border border-indigo-200 w-8 h-7 flex items-center justify-center rounded-lg shadow-sm transition">
            <i class="fas fa-pen text-[11px]"></i>
          </button>
        </div>
      </div>

      <!-- URL LINK GỐC: ĐỒNG BỘ MÀU NỀN SÁNG NHƯ KHO NGUỒN -->
      <div class="dead-url-box space-y-1.5">
        <div class="font-mono text-[11px] font-semibold text-emerald-700 break-all cp flex items-start gap-2" onclick="cp(${q(g.orig)})">
          <span class="bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black px-1.5 py-0.5 rounded shrink-0">[1]</span>
          <span class="hover:underline flex-1">${esc(g.orig)}</span>
        </div>
        ${g.orig2 ? `
        <div class="font-mono text-[11px] font-semibold text-sky-700 break-all cp flex items-start gap-2 pt-1.5 border-t border-slate-200" onclick="cp(${q(g.orig2)})">
          <span class="bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-black px-1.5 py-0.5 rounded shrink-0">[2]</span>
          <span class="hover:underline flex-1">${esc(g.orig2)}</span>
        </div>` : ''}
      </div>
      
      <!-- BẢNG THÔNG SỐ CHI TIẾT (MẶC ĐỊNH ẨN - BẤM CON MẮT ĐỂ MỞ) -->
      <div id="cluster-specs-${idxId}" class="hidden bg-slate-50 border border-slate-200 p-2.5 rounded-xl space-y-2 transition-all">
        <div class="text-[10px] font-bold text-slate-500 uppercase">Thông số chi tiết Node gốc (Kho):</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div class="bg-white p-2 rounded-lg border border-slate-100">
            <div class="text-[10px] font-bold text-emerald-700">Chân 1 (${esc(PROV_LABELS[info1.provider] || info1.provider)} · /${esc(info1.protocol || "v1")}):</div>
            <div class="text-[11px] text-slate-600 mt-0.5">Dung lượng: <b>${pItem.gb ? `${esc(pItem.remainGb || "—")}/${esc(pItem.gb)} GB` : "Chưa xác định"}</b></div>
            <div class="text-[11px] text-slate-600">Tải trọng: <b>${pItem.used || g.ch.length}/${(pItem.max !== undefined && pItem.max !== null && pItem.max !== "") ? `${pItem.max} thiết bị` : "Chưa xác định"}</b></div>
          </div>
          ${g.isCombo ? `
          <div class="bg-white p-2 rounded-lg border border-slate-100">
            <div class="text-[10px] font-bold text-blue-700">Chân 2 (${esc(PROV_LABELS[info2?.provider] || info2?.provider || "")} · /${esc(info2?.protocol || "v2")}):</div>
            <div class="text-[11px] text-slate-600 mt-0.5">Dung lượng: <b>${pItem.gb2 ? `${esc(pItem.remainGb2 || "—")}/${esc(pItem.gb2)} GB` : "Chưa xác định"}</b></div>
            <div class="text-[11px] text-slate-600">Tải trọng: <b>${pItem.used || g.ch.length}/${(pItem.max2 !== undefined && pItem.max2 !== null && pItem.max2 !== "") ? `${pItem.max2} thiết bị` : "Chưa xác định"}</b></div>
          </div>` : ''}
        </div>
      </div>
    </div>

    <!-- DANH SÁCH LINK CON -->
    <div class="p-2 lg:p-3">${rows}</div>
  </div>`;
  }).join("");
}

// 4. Bút chì sửa Nguồn cấp Cụm (Gộp lưu Link và Kho bằng 1 request)
async function saveRootEdit() {
  const gKey = $("mREGroupKey").value;
  const newO1 = $("mREOrig1").value.trim(), newO2 = $("mREOrig2").value.trim();
  if (!newO1 && !newO2) return toast("Vui lòng nhập ít nhất 1 link gốc!", "err");

  const parts = gKey.split("|");
  const oldIsCombo = (parts[0] === "COMBO");
  const oldO1 = oldIsCombo ? parts[1] : gKey;
  const oldO2 = oldIsCombo ? parts[2] : "";
  const poolItem = linkPoolDb.find(x => oldIsCombo ? (x.isCombo && x.url === oldO1 && x.url2 === oldO2) : (!x.isCombo && x.url === oldO1));

  const selProv1 = $("mREProv1") ? $("mREProv1").value : "auto";
  const selProto1 = $("mREProto1") ? $("mREProto1").value : "auto";
  const selProv2 = $("mREProv2") ? $("mREProv2").value : "auto";
  const selProto2 = $("mREProto2") ? $("mREProto2").value : "auto";

  const savedMeta1 = poolItem && (poolItem.detectMode === "manual" || newO1 === oldO1) ? {
    provider: poolItem.provider,
    protocol: poolItem.protocol,
    detectMode: poolItem.detectMode,
    verified: poolItem.verified,
    status: poolItem.status
  } : findPoolMetaForUrl(newO1);
  const savedMeta2 = poolItem && (poolItem.detectMode2 === "manual" || newO2 === oldO2) ? {
    provider: poolItem.provider2,
    protocol: poolItem.protocol2,
    detectMode: poolItem.detectMode2,
    verified: poolItem.verified2,
    status: poolItem.status2
  } : findPoolMetaForUrl(newO2);

  let info1 = newO1 ? analyzeSourceUrl(newO1, selProv1, selProto1, savedMeta1) : null;
  let info2 = newO2 ? analyzeSourceUrl(newO2, selProv2, selProto2, savedMeta2) : null;

  if (info1 && (!info1.verified || info1.provider === "other")) {
    return toast("Chân 1: " + (info1.reason || "Vui lòng chọn Nhà mạng & đảm bảo URL có đủ Token!"), "err");
  }
  if (info2 && (!info2.verified || info2.provider === "other")) {
    return toast("Chân 2: " + (info2.reason || "Vui lòng chọn Nhà mạng & đảm bảo URL có đủ Token!"), "err");
  }
  if ((info1 && info1.conflict) || (info2 && info2.conflict)) {
    const msg = [info1?.conflict ? `Chân 1: ${info1.reason}` : "", info2?.conflict ? `Chân 2: ${info2.reason}` : ""].filter(Boolean).join("\n");
    if (!confirm(`CẢNH BÁO XUNG ĐỘT NHẬN DIỆN:\n${msg}\n\nBạn có chắc chắn muốn áp dụng cấu hình thủ công này không?`)) return;
  }

  let isNowCombo = false, finalO1 = newO1, finalO2 = "", finalInfo1 = info1, finalInfo2 = info2;
  if (newO1 && newO2) {
    const p1 = info1.provider, p2 = info2.provider;
    if (p1 === p2 && p1 !== "other") {
      return toast("Không thể chuyển cụm sang Combo với 2 link cùng nhà mạng (" + (PROV_LABELS[p1] || p1) + ")!", "err");
    }
    isNowCombo = true;
    const supportedPair = isSupportedComboPair(p1, p2);
    if (supportedPair && (p2 === "lx" || p1 === "dj")) {
      finalO1 = newO2;
      finalO2 = newO1;
      finalInfo1 = info2;
      finalInfo2 = info1;
    } else {
      finalO1 = newO1;
      finalO2 = newO2;
      finalInfo1 = info1;
      finalInfo2 = info2;
    }
  } else {
    finalO1 = newO1 || newO2;
    finalInfo1 = info1 || info2;
    finalInfo2 = null;
  }

  const isSupportedCombo = !isNowCombo || isSupportedComboPair(finalInfo1.provider, finalInfo2?.provider);
  const newExp1 = $("mREExp").value.trim();
  const newExp2 = $("mREExp2").value.trim();
  const expToApply = newExp1 || (isNowCombo ? newExp2 : "");

  if (isSupportedCombo) {
    linksDb.forEach(l => {
      const match = oldIsCombo ? (l.isCombo && l.orig === oldO1 && l.orig2 === oldO2) : (!l.isCombo && l.orig === oldO1);
      if (match) {
        l.orig = finalO1;
        l.isCombo = isNowCombo;
        l.provider = finalInfo1.provider;
        l.protocol = finalInfo1.protocol;
        if (isNowCombo && finalInfo2) {
          l.orig2 = finalO2;
          l.provider2 = finalInfo2.provider;
          l.protocol2 = finalInfo2.protocol;
        } else {
          delete l.orig2;
          delete l.provider2;
          delete l.protocol2;
        }
        if (expToApply && !l.orderId && String(l.email || "").trim().toLowerCase() === "auto") l.expDate = expToApply;
      }
    });
  }

  const m1Val = $("mREMax").value.trim();
  const newSpecs = {
    url: finalO1,
    orig: finalO1,
    isCombo: isNowCombo,
    provider: finalInfo1.provider,
    protocol: finalInfo1.protocol,
    detectMode: finalInfo1.detectMode,
    verified: finalInfo1.verified,
    status: finalInfo1.status,
    gb: $("mREGb").value.trim(),
    remainGb: $("mRERemain").value.trim(),
    exp: $("mREExp").value.trim(),
    max: m1Val === "" ? "" : (isNaN(parseInt(m1Val)) ? "" : parseInt(m1Val))
  };
  if (isNowCombo && finalInfo2) {
    const m2Val = $("mREMax2").value.trim();
    newSpecs.url2 = finalO2;
    newSpecs.provider2 = finalInfo2.provider;
    newSpecs.protocol2 = finalInfo2.protocol;
    newSpecs.detectMode2 = finalInfo2.detectMode;
    newSpecs.verified2 = finalInfo2.verified;
    newSpecs.status2 = finalInfo2.status;
    newSpecs.gb2 = $("mREGb2").value.trim();
    newSpecs.remainGb2 = $("mRERemain2").value.trim();
    newSpecs.exp2 = $("mREExp2").value.trim();
    newSpecs.max2 = m2Val === "" ? "" : (isNaN(parseInt(m2Val)) ? "" : parseInt(m2Val));
  }

  if (poolItem) {
    if (!isNowCombo) {
      delete poolItem.url2;
      delete poolItem.provider2;
      delete poolItem.protocol2;
      delete poolItem.detectMode2;
      delete poolItem.verified2;
      delete poolItem.status2;
      delete poolItem.gb2;
      delete poolItem.remainGb2;
      delete poolItem.exp2;
      delete poolItem.max2;
    }
    Object.assign(poolItem, newSpecs);
  } else {
    linkPoolDb.unshift({
      id: (isNowCombo ? "POOL-COMBO-" : "POOL-") + Date.now(),
      ...newSpecs
    });
  }

  linksMutationSeq++;
  await aj("/api/admin/save_links_and_pool", { method: "POST", body: { links: linksDb, pool: linkPoolDb } });
  linksMutationSeq++;
  lastSig.l = JSON.stringify(linksDb);
  lastSig.p = JSON.stringify(linkPoolDb);
  closeAdminModal("mRootEdit");
  renderLinks();
  if (!isSupportedCombo) {
    toast("Đã lưu metadata Combo Custom vào Kho dự phòng (không đổi các Link Sub sang V5/V6 giả vì tổ hợp chưa hỗ trợ routing)!");
  } else {
    toast("Đã cập nhật cả cụm link & đồng bộ metadata nguồn sang Kho thành công!");
  }
}

// 6. Tạo Link Thủ Công (Tự động nạp vào Kho nguồn ngầm nếu có thông số khai báo)
async function createLink() {
  const orig1 = $("lkOrig").value.trim(), orig2 = $("lkOrig2") ? $("lkOrig2").value.trim() : "";
  const email = $("lkEmail").value.trim(), expDate = $("lkExp").value.trim(), idxInput = $("lkIdx").value.trim();
  if (!orig1 && !orig2) return toast("Chưa nhập link gốc!", "err");

  const selProv1 = $("lkProv1") ? $("lkProv1").value : "auto";
  const selProto1 = $("lkProto1") ? $("lkProto1").value : "auto";
  const selProv2 = $("lkProv2") ? $("lkProv2").value : "auto";
  const selProto2 = $("lkProto2") ? $("lkProto2").value : "auto";

  let info1 = orig1 ? analyzeSourceUrl(orig1, selProv1, selProto1, findPoolMetaForUrl(orig1)) : null;
  let info2 = orig2 ? analyzeSourceUrl(orig2, selProv2, selProto2, findPoolMetaForUrl(orig2)) : null;

  if (info1 && (!info1.verified || info1.provider === "other")) {
    return toast("Nguồn 1: " + (info1.reason || "Chưa xác định được nhà mạng hoặc thiếu token! Hãy chọn Nhà mạng thủ công."), "err");
  }
  if (info2 && (!info2.verified || info2.provider === "other")) {
    return toast("Nguồn 2: " + (info2.reason || "Chưa xác định được nhà mạng hoặc thiếu token! Hãy chọn Nhà mạng thủ công."), "err");
  }
  if ((info1 && info1.conflict) || (info2 && info2.conflict)) {
    const msg = [info1?.conflict ? `Nguồn 1: ${info1.reason}` : "", info2?.conflict ? `Nguồn 2: ${info2.reason}` : ""].filter(Boolean).join("\n");
    if (!confirm(`CẢNH BÁO XUNG ĐỘT NHẬN DIỆN:\n${msg}\n\nBạn có chắc chắn muốn tạo link theo cấu hình thủ công này không?`)) return;
  }

  let isCombo = false, finalOrig1 = orig1, finalOrig2 = "", finalInfo1 = info1, finalInfo2 = info2;
  if (orig1 && orig2) {
    const p1 = info1.provider, p2 = info2.provider;
    if (p1 === p2 && p1 !== "other") {
      return toast("Không thể tạo Link Trộn với 2 link cùng nhà mạng (" + (PROV_LABELS[p1] || p1) + ")!", "err");
    }
    isCombo = true;
    const supportedPair = isSupportedComboPair(p1, p2);
    if (supportedPair && (p2 === "lx" || p1 === "dj")) {
      finalOrig1 = orig2;
      finalOrig2 = orig1;
      finalInfo1 = info2;
      finalInfo2 = info1;
    } else {
      finalOrig1 = orig1;
      finalOrig2 = orig2;
      finalInfo1 = info1;
      finalInfo2 = info2;
    }
  } else {
    finalOrig1 = orig1 || orig2;
    finalInfo1 = info1 || info2;
    finalInfo2 = null;
  }

  try {
    new URL(finalOrig1);
    if (finalOrig2) new URL(finalOrig2);
  } catch { return toast("Link không hợp lệ!", "err");
  }

  // Lấy thông số khai báo ngầm từ nút mở rộng (nếu có)
  const gb1 = $("lkGb1")?.value.trim() || "", remainGb1 = $("lkRemainGb1")?.value.trim() || "";
  const lk1Raw = $("lkMax1")?.value.trim();
  const max1 = (lk1Raw === "" || lk1Raw === undefined) ? "" : (isNaN(parseInt(lk1Raw)) ? "" : parseInt(lk1Raw));
  const poolExp1 = $("lkPoolExp1")?.value.trim() || expDate;
  const gb2 = $("lkGb2")?.value.trim() || "", remainGb2 = $("lkRemainGb2")?.value.trim() || "";
  const lk2Raw = $("lkMax2")?.value.trim();
  const max2 = (lk2Raw === "" || lk2Raw === undefined) ? "" : (isNaN(parseInt(lk2Raw)) ? "" : parseInt(lk2Raw));
  const poolExp2 = $("lkPoolExp2")?.value.trim() || expDate;

  if (isCombo && finalInfo2) {
    let pFound = linkPoolDb.find(p => p.isCombo && p.url === finalOrig1 && p.url2 === finalOrig2);
    if (!pFound) {
      linkPoolDb.unshift({
        id: "POOL-COMBO-" + Date.now(),
        isCombo: true,
        url: finalOrig1,
        provider: finalInfo1.provider,
        protocol: finalInfo1.protocol,
        detectMode: finalInfo1.detectMode,
        verified: finalInfo1.verified,
        status: finalInfo1.status,
        gb: gb1,
        remainGb: remainGb1,
        exp: poolExp1,
        max: max1,
        url2: finalOrig2,
        provider2: finalInfo2.provider,
        protocol2: finalInfo2.protocol,
        detectMode2: finalInfo2.detectMode,
        verified2: finalInfo2.verified,
        status2: finalInfo2.status,
        gb2: gb2,
        remainGb2: remainGb2,
        exp2: poolExp2,
        max2: max2
      });
    } else {
      Object.assign(pFound, {
        provider: finalInfo1.provider,
        protocol: finalInfo1.protocol,
        detectMode: finalInfo1.detectMode,
        verified: finalInfo1.verified,
        status: finalInfo1.status,
        provider2: finalInfo2.provider,
        protocol2: finalInfo2.protocol,
        detectMode2: finalInfo2.detectMode,
        verified2: finalInfo2.verified,
        status2: finalInfo2.status
      });
    }
  } else {
    let pFound = linkPoolDb.find(p => !p.isCombo && p.url === finalOrig1);
    if (!pFound) {
      linkPoolDb.unshift({
        id: "POOL-" + Date.now(),
        isCombo: false,
        url: finalOrig1,
        provider: finalInfo1.provider,
        protocol: finalInfo1.protocol,
        detectMode: finalInfo1.detectMode,
        verified: finalInfo1.verified,
        status: finalInfo1.status,
        gb: gb1,
        remainGb: remainGb1,
        exp: poolExp1,
        max: max1
      });
    } else {
      Object.assign(pFound, {
        provider: finalInfo1.provider,
        protocol: finalInfo1.protocol,
        detectMode: finalInfo1.detectMode,
        verified: finalInfo1.verified,
        status: finalInfo1.status
      });
    }
  }

  // Nếu là Combo Custom chưa có route V4/V5/V6: chỉ lưu vào LINK_POOL làm nguồn dự phòng, KHÔNG tạo masked link V5/V6 giả
  if (isCombo && finalInfo2 && !isSupportedComboPair(finalInfo1.provider, finalInfo2.provider)) {
    try {
      await aj("/api/admin/save_links_and_pool", { method: "POST", body: { links: linksDb, pool: linkPoolDb } });
      toast("Đã lưu Combo Custom vào Kho nguồn dự phòng (không tạo Link Sub V5/V6 giả vì tổ hợp chưa hỗ trợ routing)!");
      ["lkOrig", "lkOrig2", "lkEmail", "lkExp", "lkIdx", "lkGb1", "lkRemainGb1", "lkPoolExp1", "lkGb2", "lkRemainGb2", "lkPoolExp2"].forEach(f => {
        if ($(f)) $(f).value = "";
      });
      ["lkProv1", "lkProto1", "lkProv2", "lkProto2"].forEach(f => {
        if ($(f)) $(f).value = "auto";
      });
      onOrigUrlInput(1);
      onOrigUrlInput(2);
      renderLinks();
    } catch (e) {
      toast("Lỗi: " + e.message, "err");
    }
    return;
  }

  let finalIdx = idxInput;
  if (!finalIdx || parseInt(finalIdx) < 1) {
    const existingIndices = linksDb
      .filter(x => isCombo ? (x.isCombo && x.orig === finalOrig1 && x.orig2 === finalOrig2) : (!x.isCombo && x.orig === finalOrig1))
      .map(x => parseInt(x.linkIndex) || 0);
    const maxIdx = existingIndices.length ? Math.max(...existingIndices) : 0;
    finalIdx = String(maxIdx + 1);
  }

  const masked = isCombo ? buildMasked(finalOrig1, true, finalOrig2, finalInfo1, finalInfo2) : buildMasked(finalOrig1, true, "", finalInfo1);
  if (!masked) {
    return toast("Không thể tạo masked link cho tổ hợp nguồn này!", "err");
  }

  linksDb.unshift({
    id: "LNK-" + Date.now() + "-" + genHex(4),
    isCombo,
    orig: finalOrig1,
    orig2: finalOrig2 || undefined,
    provider: finalInfo1.provider,
    protocol: finalInfo1.protocol,
    provider2: isCombo && finalInfo2 ? finalInfo2.provider : undefined,
    protocol2: isCombo && finalInfo2 ? finalInfo2.protocol : undefined,
    masked,
    email: email || "Khách",
    expDate,
    linkIndex: finalIdx,
    isLocked: false,
    createdTs: nowMs(),
    date: fmtBank(nowMs())
  });

  try {
    linksMutationSeq++;
    // Gộp lưu cả Link và Pool trong 1 lượt ghi duy nhất
    await aj("/api/admin/save_links_and_pool", { method: "POST", body: { links: linksDb, pool: linkPoolDb } });
    linksMutationSeq++;
    lastSig.l = JSON.stringify(linksDb);
    lastSig.p = JSON.stringify(linkPoolDb);
    toast((isCombo ? "Đã tạo Link Trộn #" + finalIdx : "Đã tạo Link Đơn #" + finalIdx) + "! Nhớ Đồng bộ GitHub.");
    ["lkOrig", "lkOrig2", "lkEmail", "lkExp", "lkIdx", "lkGb1", "lkRemainGb1", "lkPoolExp1", "lkGb2", "lkRemainGb2", "lkPoolExp2"].forEach(f => {
      if ($(f)) $(f).value = "";
    });
    ["lkProv1", "lkProto1", "lkProv2", "lkProto2"].forEach(f => {
      if ($(f)) $(f).value = "auto";
    });
    onOrigUrlInput(1);
    onOrigUrlInput(2);
    renderLinks();
  } catch (e) {
    toast("Lỗi: " + e.message, "err");
  }
}

let curModalLinkPrevOrderId = "";

function populateLinkOrderSuggestions() {
  const dl = $("mLOrderSuggestions");
  if (!dl) return;
  const recent = (Array.isArray(ordersDb) ? ordersDb : [])
    .filter(o => o && o.id)
    .slice(0, 120);
  dl.innerHTML = recent.map(o => `<option value="${esc(o.id)}">${esc(o.email || "Khách")} · ${esc(o.expDate || "—")}</option>`).join("");
}

function onLinkModalSyncChange() {
  const oidEl = $("mLOrderId");
  const manualEl = $("mLManualExp");
  const expEl = $("mLEExp") || $("mLExp");
  const portalWrap = $("mLPortalLinkWrap");
  const portalEl = $("mLPortalLink");
  const curOid = normId(oidEl ? oidEl.value : "");
  const manualChecked = !!(manualEl && manualEl.checked);
  const ord = curOid ? ordersDb.find(o => normId(o.id) === curOid) : null;
  const isAutoSynced = !!(ord && !manualChecked);

  if (expEl) {
    expEl.readOnly = isAutoSynced;
    expEl.classList.toggle("bg-slate-100", isAutoSynced);
    expEl.classList.toggle("text-slate-500", isAutoSynced);
    if (isAutoSynced && ord.expDate) {
      expEl.value = isLife(ord.expDate) ? "Vĩnh viễn" : ord.expDate;
    }
  }
  if (portalEl) {
    portalEl.disabled = !curOid;
    if (!curOid) portalEl.checked = false;
  }
  if (portalWrap) {
    portalWrap.classList.toggle("opacity-50", !curOid);
  }
}

function applyOrderToLinkModal() {
  const curOid = normId($("mLOrderId")?.value || "");
  if (!curOid) return toast("Nhập mã đơn hàng (DH...) trước khi lấy thông tin!", "warn");
  const ord = ordersDb.find(o => normId(o.id) === curOid);
  if (!ord) return toast("Không tìm thấy đơn " + curOid + " trong kho hiện tại", "warn");
  if (ord.email && $("mLEmail")) $("mLEmail").value = ord.email;
  const expEl = $("mLEExp") || $("mLExp");
  if (expEl && ord.expDate) expEl.value = isLife(ord.expDate) ? "Vĩnh viễn" : ord.expDate;
  if ($("mLManualExp")) $("mLManualExp").checked = false;
  onLinkModalSyncChange();
  toast("Đã nạp HSD & Email từ đơn " + ord.id);
}

function unlinkOrderFromLinkModal() {
  if ($("mLOrderId")) $("mLOrderId").value = "";
  if ($("mLManualExp")) $("mLManualExp").checked = true;
  if ($("mLPortalLink")) $("mLPortalLink").checked = false;
  onLinkModalSyncChange();
  const expEl = $("mLEExp") || $("mLExp");
  if (expEl) {
    expEl.readOnly = false;
    expEl.focus();
  }
  toast("Đã gỡ liên kết đơn cũ — giữ nguyên link ẩn & có thể nhập HSD tự do!");
}

function openLnkModal(id) {
  const l = linksDb.find(x => x.id === id);
  if (!l) return;
  curModalLinkPrevOrderId = l.orderId || "";
  populateLinkOrderSuggestions();
  const ord = l.orderId ? ordersDb.find(o => normId(o.id) === normId(l.orderId)) : null;
  const effectiveExp = (l.manualExp !== true && ord && ord.expDate) ? (isLife(ord.expDate) ? "Vĩnh viễn" : ord.expDate) : (l.expDate || "");
  const expEl = $("mLEExp") || $("mLExp");
  if (expEl) expEl.value = effectiveExp;
  if ($("mLOrderId")) $("mLOrderId").value = l.orderId || "";
  if ($("mLManualExp")) $("mLManualExp").checked = !!l.manualExp;
  const meField = getMe().field;
  if ($("mLPortalLink")) $("mLPortalLink").checked = isPortalLinkRec(l, ord, meField);
  $("mLId").value = id;
  $("mLOrig").value = l.orig || "";
  if ($("mLOrig2")) $("mLOrig2").value = l.orig2 || "";
  $("mLEmail").value = l.email || "";
  $("mLIdx").value = l.linkIndex || l.machine || "";
  onLinkModalSyncChange();
  $("mLnk").classList.remove("hidden");
  pushAdminModalState("mLnk");
}

// 7. Bút chì con: Sửa Email, HSD, OrderId, Index VÀ SỬA LINK GỐC / CHUYỂN ĐƠN <-> COMBO cho riêng link đó (bảo toàn manual metadata)
async function saveLnkEdit() {
  const l = linksDb.find(x => x.id === $("mLId").value);
  if (!l) return;
  const o1 = $("mLOrig").value.trim(), o2 = $("mLOrig2") ? $("mLOrig2").value.trim() : "";
  if (!o1 && !o2) return toast("Link gốc không được rỗng!", "err");

  const fallbackMeta1 = (o1 === l.orig && l.provider && l.provider !== "other") ? {
    provider: l.provider,
    protocol: l.protocol,
    detectMode: "manual",
    verified: true
  } : null;
  const fallbackMeta2 = (o2 === l.orig2 && l.provider2 && l.provider2 !== "other") ? {
    provider: l.provider2,
    protocol: l.protocol2,
    detectMode: "manual",
    verified: true
  } : null;

  const info1 = o1 ? analyzeSourceUrl(o1, "auto", "auto", findPoolMetaForUrl(o1) || fallbackMeta1) : null;
  const info2 = o2 ? analyzeSourceUrl(o2, "auto", "auto", findPoolMetaForUrl(o2) || fallbackMeta2) : null;

  let isCombo = false, finalOrig1 = o1, finalOrig2 = "", finalInfo1 = info1, finalInfo2 = info2;
  if (o1 && o2) {
    const p1 = info1.provider, p2 = info2.provider;
    if (p1 === p2 && p1 !== "other") {
      return toast("Không thể sửa thành Combo với 2 link cùng nhà mạng!", "err");
    }
    if (!isSupportedComboPair(p1, p2)) {
      return toast("Tổ hợp Combo Custom này chưa có route V4/V5/V6 cho Link Sub khách hàng!", "err");
    }
    isCombo = true;
    if (p1 === "lx" || p2 === "dj") {
      finalOrig1 = o1;
      finalOrig2 = o2;
      finalInfo1 = info1;
      finalInfo2 = info2;
    } else {
      finalOrig1 = o2;
      finalOrig2 = o1;
      finalInfo1 = info2;
      finalInfo2 = info1;
    }
  } else {
    finalOrig1 = o1 || o2;
    finalInfo1 = info1 || info2;
    finalInfo2 = null;
  }

  const expEl = $("mLEExp") || $("mLExp");
  const hasOrderInput = !!$("mLOrderId");
  const newOrderId = hasOrderInput ? normId($("mLOrderId").value) : (l.orderId || "");
  const manualChecked = !!($("mLManualExp") && $("mLManualExp").checked);
  const linkedOrd = newOrderId ? ordersDb.find(o => normId(o.id) === normId(newOrderId)) : null;
  const referencedByOldOrd = hasOrderInput && !newOrderId && ordersDb.some(o => o.info1 === l.masked || o.info2 === l.masked || o.info3 === l.masked);
  const useManualExp = manualChecked || referencedByOldOrd;
  const rawExpInput = expEl ? expEl.value.trim() : (l.expDate || "");
  const effectiveExpDate = (!useManualExp && linkedOrd && linkedOrd.expDate) ? (isLife(linkedOrd.expDate) ? "Vĩnh viễn" : linkedOrd.expDate) : rawExpInput;

  Object.assign(l, {
    email: $("mLEmail").value.trim(),
    expDate: effectiveExpDate,
    linkIndex: $("mLIdx").value.trim(),
    orig: finalOrig1,
    isCombo: isCombo,
    provider: finalInfo1 ? finalInfo1.provider : l.provider,
    protocol: finalInfo1 ? finalInfo1.protocol : l.protocol
  });
  const portalChecked = !!(newOrderId && $("mLPortalLink")?.checked);
  if (newOrderId) {
    l.orderId = newOrderId;
    l.isPortal = portalChecked;
    if (portalChecked) {
      linksDb.forEach(x => {
        if (x && x !== l && x.orderId && normId(x.orderId) === normId(newOrderId)) {
          x.isPortal = false;
        }
      });
    }
  } else {
    delete l.orderId;
    delete l.isPortal;
  }
  if (useManualExp) l.manualExp = true;
  else delete l.manualExp;

  let autoUnlocked = false;
  if (l.isLocked && effectiveExpDate && (isLife(effectiveExpDate) || expEnd(effectiveExpDate) > nowMs())) {
    l.isLocked = false;
    autoUnlocked = true;
  }

  if (isCombo) {
    l.orig2 = finalOrig2;
    if (finalInfo2) {
      l.provider2 = finalInfo2.provider;
      l.protocol2 = finalInfo2.protocol;
    }
  } else {
    delete l.orig2;
    delete l.provider2;
    delete l.protocol2;
  }
  delete l.machine;

  try {
    await saveLinks();
    if (portalChecked && linkedOrd && l.masked) {
      const me = getMe();
      const orderPatch = {
        id: linkedOrd.id,
        [me.field]: l.masked,
        lockAuto: true,
        manualEdit: true
      };
      try {
        const resOrd = await aj("/api/admin/order", { method: "POST", body: orderPatch, soft: true });
        if (resOrd && resOrd.order) {
          const idxOrd = ordersDb.findIndex(o => normId(o.id) === normId(linkedOrd.id));
          if (idxOrd >= 0) ordersDb[idxOrd] = resOrd.order;
        }
      } catch (_) {}
    }
    closeAdminModal("mLnk");
    renderLinks();
    toast(autoUnlocked ? "Đã cập nhật & tự mở khóa link! Token khách giữ nguyên." : "Đã cập nhật link con thành công! Token khách giữ nguyên.");
  } catch (e) {
    toast("Lỗi: " + e.message, "err");
  }
}

async function toggleLock(tok, locked) {
  if (!tok) return;
  linksDb.forEach(l => {
    if (getT(l.masked) === tok) l.isLocked = !locked;
  });
  renderLinks();
  try {
    await saveLinks();
    toast(locked ? "Đã mở khóa" : "Đã khóa");
  } catch (e) {
    if (e && e.message !== "401") toast("Lỗi lưu khóa link: " + e.message, "err");
  }
}

async function delLink(id) {
  const l = linksDb.find(x => x.id === id || x.masked === id);
  if (!l || !confirm("Xóa link này? Link sẽ vào tab Đã xóa và KHÔNG BAO GIỜ tự quay lại.")) return;
  const dead = {
    ...l,
    deadTs: nowMs(),
    deadDate: new Date(nowMs()).toISOString()
  };
  addTomb(l);
  deadDb.unshift(dead);
  linksDb = linksDb.filter(x => x.id !== l.id && x.masked !== l.masked);
  renderLinks();
  renderDead();
  try {
    const j = await aj("/api/admin/link/delete", {
      method: "POST",
      body: { id: l.id, masked: l.masked, link: dead },
      soft: true
    });
    if (!(j && j.ok)) {
      await aj("/api/deadlinks", { method: "POST", body: deadDb });
      await saveLinks();
    }
    lastSig.l = JSON.stringify(linksDb);
    toast("Đã xóa link vĩnh viễn khỏi Link Sub");
    logEvent("info", "Link Sub", "Xóa link " + (l.email || ""), l.id || l.masked);
  } catch (e) {
    toast("Lỗi xóa link: " + e.message, "err");
  }
}

async function sortAllLinks() {
  const b = $("btnSortLinks");
  b.disabled = true;
  // Lấy HSD chuẩn để so sánh (tôn trọng HSD sửa tay nếu manualExp === true)
  const getOrderExp = l => {
    if (l.manualExp === true) return l.expDate || "";
    if (l.orderId) {
      const od = ordersDb.find(o => normId(o.id) === normId(l.orderId));
      if (od && od.expDate) return od.expDate;
    }
    return l.expDate || "";
  };
  const pe = s => {
    if (!s || isLife(s)) return 9999999999999;
    return expEnd(s) || 0;
  };

  const g = {};
  linksDb.forEach(l => {
    const k = l.isCombo ? `COMBO|${l.orig}|${l.orig2}` : (l.orig || "?");
    (g[k] = g[k] || []).push(l);
  });

  for (const k in g) {
    const cluster = g[k];
    const isLockedCluster = isLockedPoolUrl(k) || /da_bi_khoa|dabikhoa/i.test(k || "");

    // Tìm node kỹ thuật (nếu có)
    let techNode = null;
    const clientLinks = [];
    cluster.forEach(l => {
      if (isLockedCluster && !l.orderId && (isLockedPoolUrl(l.orig) || l.id === "POOL-179017008791528" || String(l.email).toLowerCase() === "auto")) {
        techNode = l;
      } else {
        clientLinks.push(l);
      }
    });

    // Sắp xếp link khách: gần hết hạn nhất lên đầu (#1), lâu hết hạn hơn xếp sau
    clientLinks.sort((a, b) => pe(getOrderExp(a)) - pe(getOrderExp(b)));

    if (techNode) {
      techNode.linkIndex = "1";
      let n = 2;
      clientLinks.forEach(l => {
        l.linkIndex = String(n++);
      });
    } else {
      let n = 1;
      clientLinks.forEach(l => {
        l.linkIndex = String(n++);
      });
    }
  }
  renderLinks();
  try {
    await saveLinks();
    toast("Đã sắp xếp lại Index từ gần nhất (#1) đến xa nhất");
  } catch (e) {
    if (e && e.message !== "401") toast("Lỗi lưu thứ tự link: " + e.message, "err");
  } finally {
    b.disabled = false;
  }
}

async function triggerGitHub() {
  const b = $("btnTriggerGH");
  b.disabled = true;
  try {
    await aj("/api/trigger_github", {
      method: "POST",
      body: { repo: GH_REPO, workflow: "update.yml" }
    });
    toast("Đã gửi lệnh Đồng bộ sang GitHub!");
  } catch (e) {
    toast("Lỗi GH: " + e.message, "err");
  }
  b.disabled = false;
}

async function runGC(dryRun = false) {
  const bRun = $("btnRunGC");
  const bScan = $("btnScanGC");
  const report = $("gcReport");
  if (!dryRun) {
    if (!confirm("Xóa vĩnh viễn toàn bộ các key KV legacy (MAP_, SUB_DATA_, ORIG_URL_, LOCK_) không còn sử dụng?")) return;
  }
  if (bRun) bRun.disabled = true;
  if (bScan) bScan.disabled = true;
  if (report) {
    report.innerHTML = `<div class="text-slate-500 font-semibold py-1"><i class="fas fa-spinner fa-spin mr-1.5"></i>${dryRun ? "Đang quét thử các key KV cũ..." : "Đang dọn dẹp key KV cũ..."}</div>`;
  }
  try {
    const r = await aj("/api/gc", { method: "POST", body: { dryRun: !!dryRun } });
    if (dryRun) {
      const counts = r.counts || {};
      const keys = Array.isArray(r.keys) ? r.keys : [];
      const total = Number(r.total !== undefined ? r.total : keys.length);
      if (report) {
        if (!total) {
          report.innerHTML = `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold"><i class="fas fa-check-circle mr-1"></i>KV sạch sẽ! Không có key rác cũ nào cần dọn.</div>`;
        } else {
          const pills = Object.entries(counts)
            .filter(([, n]) => Number(n) > 0)
            .map(([pfx, n]) => `<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-mono font-bold text-[10px]">${esc(pfx)}: ${n}</span>`)
            .join(" ");
          const listHtml = keys.map(k => `<div class="font-mono text-[10px] text-slate-600 truncate">${esc(k)}</div>`).join("");
          report.innerHTML = `
            <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
              <div class="font-bold text-amber-900">Phát hiện <b>${total}</b> key KV cũ chuẩn bị xóa:</div>
              ${pills ? `<div class="flex flex-wrap gap-1">${pills}</div>` : ""}
              ${keys.length ? `<div class="max-h-28 overflow-y-auto bg-white border border-amber-200/80 rounded-lg p-2 space-y-0.5">${listHtml}${r.truncated ? `<div class="text-[10px] text-amber-700 font-bold pt-1">...và còn thêm key khác</div>` : ""}</div>` : ""}
            </div>`;
        }
      }
      toast(total ? `Quét thấy ${total} key cũ cần dọn` : "Không có key cũ nào trong KV");
    } else {
      const delCnt = Number(r.deleted !== undefined ? r.deleted : 0);
      if (report) {
        report.innerHTML = `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold"><i class="fas fa-broom mr-1"></i>Đã xóa sạch <b>${delCnt}</b> key rác KV cũ.</div>`;
      }
      toast(`Dọn xong! Đã xóa ${delCnt} key rác cũ.`);
    }
  } catch (e) {
    if (report) {
      report.innerHTML = `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 font-bold">${esc(e.message)}</div>`;
    }
    toast("Lỗi GC: " + e.message, "err");
  } finally {
    if (bRun) bRun.disabled = false;
    if (bScan) bScan.disabled = false;
  }
}

async function rebuildAllMAP() {
  const b = $("btnRebuildAll");
  b.disabled = true;
  try {
    // 1. Thanh lọc link ảo / neo Index #1 Auto cũ
    const initialCount = linksDb.length;
    linksDb = linksDb.filter(l => !(l && (String(l.email).toLowerCase() === "auto" || (l.id && l.id.includes("-ANC")))));
    const purged = initialCount - linksDb.length;

    // 2. Đồng bộ HSD chuẩn từ ordersDb (orderId hoặc fallback info1/info2/info3) và tái tạo masked nếu thiếu
    const orderMap = new Map();
    const orderByMask = new Map();
    ordersDb.forEach(o => {
      if (o && o.id) orderMap.set(normId(o.id), o);
      if (o) {
        ["info1", "info2", "info3"].forEach(kf => {
          if (o[kf]) orderByMask.set(String(o[kf]).trim(), o);
        });
      }
    });

    let syncedExp = 0;
    linksDb.forEach(l => {
      if (!l) return;
      const od = (l.orderId && orderMap.get(normId(l.orderId))) || (l.masked && orderByMask.get(String(l.masked).trim()));
      if (od && od.expDate !== undefined && l.manualExp !== true) {
        const odExp = isLife(od.expDate) ? "Vĩnh viễn" : String(od.expDate || "").trim();
        if (odExp && l.expDate !== odExp) {
          l.expDate = odExp;
          syncedExp++;
        }
      }
      if (!l.masked && l.orig && !isLockedPoolUrl(l.orig)) {
        const built = buildMasked(l.orig, true, l.orig2 || "");
        if (built) l.masked = built;
      }
    });

    await saveLinks();
    renderLinks();
    const notes = [];
    if (purged > 0) notes.push(`dọn ${purged} neo ảo`);
    if (syncedExp > 0) notes.push(`đồng bộ HSD ${syncedExp} link`);
    toast("Đã Rebuild MAP thành công" + (notes.length ? ` (${notes.join(", ")})` : ""));
  } catch (e) {
    toast("Lỗi: " + e.message, "err");
  }
  b.disabled = false;
}

// ===================== LOGIC TAB GÓI CƯỚC & CỬA HÀNG PRO (SORTABLEJS) =====================
const FIXED_PKG_IDS = new Set(["t1", "t2", "c1", "c2", "c3", "d1", "d2", "d3", "custom"]);
let adminPkgsList = [];
window.adminPkgsList = adminPkgsList;
let sortablePkgsInstance = null;

function getDefaultAdminPkgs() {
  return [{
    id: "t1",
    name: "Gói 1 tháng",
    time: 1,
    vnd: 60000,
    cny: 15.5,
    promo_sticker: "+3 NGÀY",
    bonus_days: 3,
    data: "100GB",
    dev: "1 Thiết bị",
    tag1: "🔥 BÁN CHẠY",
    tag2: "✈️ Du lịch",
    tag3: "",
    tag4: "",
    tag1On: true,
    tag2On: true,
    tag3On: false,
    tag4On: false,
    category: ["cycle", "travel"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "t2",
    name: "Gói 1 tháng",
    time: 1,
    vnd: 70000,
    cny: 18.0,
    promo_sticker: "",
    bonus_days: 0,
    data: "500GB",
    dev: "3 Thiết bị",
    tag1: "🔥 BÁN CHẠY",
    tag2: "✈️ Du lịch",
    tag3: "",
    tag4: "",
    tag1On: true,
    tag2On: true,
    tag3On: false,
    tag4On: false,
    category: ["cycle", "travel"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "c1",
    name: "Gói 1 tháng",
    time: 1,
    vnd: 80000,
    cny: 20.5,
    promo_sticker: "",
    bonus_days: 0,
    data: "1000GB",
    dev: "Không giới hạn thiết bị",
    tag1: "🔥 BÁN CHẠY",
    tag2: "✈️ Du lịch",
    tag3: "",
    tag4: "",
    tag1On: true,
    tag2On: true,
    tag3On: false,
    tag4On: false,
    category: ["cycle", "travel"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "c2",
    name: "Gói Cao Cấp",
    time: 1,
    vnd: 200000,
    cny: 50.0,
    promo_sticker: "",
    bonus_days: 0,
    data: "3000GB",
    dev: "Không giới hạn thiết bị",
    tag1: "",
    tag2: "",
    tag3: "",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: false,
    tag4On: false,
    category: ["cycle"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "c3",
    name: "Gói 1 Năm",
    time: 12,
    vnd: 799000,
    cny: 199.0,
    promo_sticker: "",
    bonus_days: 0,
    data: "300GB/tháng",
    dev: "Không giới hạn thiết bị",
    tag1: "",
    tag2: "",
    tag3: "Khuyên dùng",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: true,
    tag4On: false,
    category: ["cycle"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "d1",
    name: "Không Giới Hạn",
    time: "lifetime",
    vnd: 200000,
    cny: 52.0,
    promo_sticker: "",
    bonus_days: 0,
    data: "200GB",
    dev: "Không giới hạn thiết bị",
    tag1: "",
    tag2: "",
    tag3: "",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: false,
    tag4On: false,
    category: ["usage"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "d2",
    name: "Không Giới Hạn",
    time: "lifetime",
    vnd: 399000,
    cny: 102.0,
    promo_sticker: "",
    bonus_days: 0,
    data: "1000GB",
    dev: "Không giới hạn thiết bị",
    tag1: "",
    tag2: "",
    tag3: "",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: false,
    tag4On: false,
    category: ["usage"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "d3",
    name: "Không Giới Hạn",
    time: "lifetime",
    vnd: 999000,
    cny: 256.0,
    promo_sticker: "",
    bonus_days: 0,
    data: "5000GB",
    dev: "Không giới hạn thiết bị",
    tag1: "",
    tag2: "",
    tag3: "",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: false,
    tag4On: false,
    category: ["usage"],
    features: ["Băng thông lên đến 3Gbps"]
  }, {
    id: "custom",
    name: "Gói Tùy Chọn",
    time: 1,
    vnd: 0,
    cny: 0,
    isCustom: true,
    data: "100GB - 100,000GB",
    dev: "Tùy chọn",
    promo_sticker: "",
    bonus_days: 0,
    tag1: "",
    tag2: "",
    tag3: "",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: false,
    tag4On: false,
    category: ["travel", "cycle", "usage"],
    features: ["Băng thông lên đến 3Gbps"]
  }];
}

let topNoticePreviewTheme = "light";
let topNoticePreviewDevice = "desktop";

function setTopNoticePreviewTheme(theme) {
  topNoticePreviewTheme = theme === "dark" ? "dark" : "light";
  const bLight = $("btnTnPvLight");
  const bDark = $("btnTnPvDark");
  if (bLight && bDark) {
    if (topNoticePreviewTheme === "dark") {
      bLight.className = "px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-800 transition";
      bDark.className = "px-2.5 py-1 rounded-md bg-slate-900 text-white transition";
    } else {
      bLight.className = "px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 transition";
      bDark.className = "px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-800 transition";
    }
  }
  renderTopNoticeAdminPreview();
}

function setTopNoticePreviewDevice(dev) {
  topNoticePreviewDevice = dev === "mobile" ? "mobile" : "desktop";
  const bDesk = $("btnTnDevDesktop");
  const bMob = $("btnTnDevMobile");
  if (bDesk && bMob) {
    bDesk.className = topNoticePreviewDevice === "desktop"
      ? "px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 transition"
      : "px-2 py-1 rounded-md text-slate-500 hover:text-slate-800 transition";
    bMob.className = topNoticePreviewDevice === "mobile"
      ? "px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 transition"
      : "px-2 py-1 rounded-md text-slate-500 hover:text-slate-800 transition";
  }
  renderTopNoticeAdminPreview();
}

function selectTopNoticeType(type) {
  const sel = $("topNoticeType");
  const clean = type === "warning" || type === "info" ? type : "promo";
  if (sel) sel.value = clean;
  renderTopNoticeAdminPreview();
}

function selectTopNoticeStyle(style) {
  const valid = ["aurora", "countdown", "glass", "floating", "alert"];
  const clean = valid.includes(style) ? style : "aurora";
  if ($("topNoticeStyle")) $("topNoticeStyle").value = clean;
  if (clean === "countdown" && $("topNoticeShowCountdown")) $("topNoticeShowCountdown").checked = true;
  if (clean === "alert" && $("topNoticeType")) $("topNoticeType").value = "warning";
  if (clean === "glass" && $("topNoticeType")) $("topNoticeType").value = "info";
  if ((clean === "aurora" || clean === "countdown") && $("topNoticeType")) $("topNoticeType").value = "promo";
  renderTopNoticeAdminPreview();
}

function selectTopNoticePlacement(place) {
  const clean = place === "bottom" ? "bottom" : "top";
  if ($("topNoticePlacement")) $("topNoticePlacement").value = clean;
  renderTopNoticeAdminPreview();
}

function selectTopNoticeAccent(accent) {
  const valid = ["auto", "indigo", "rose", "emerald", "amber", "slate"];
  const clean = valid.includes(accent) ? accent : "auto";
  if ($("topNoticeAccent")) $("topNoticeAccent").value = clean;
  renderTopNoticeAdminPreview();
}

function applyTopNoticePreset(preset) {
  const fmtLocal = (msAhead) => {
    const d = new Date(Date.now() + msAhead);
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const presets = {
    flash_sale: {
      enabled: true, type: "promo", style: "countdown", placement: "top", accent: "rose",
      badgeText: "FLASH SALE", title: "Giảm đến 20% toàn bộ gói VIP · Kết thúc sau",
      text: "Áp dụng tự động khi đặt đơn qua VietQR hôm nay.", showCountdown: true,
      endTime: fmtLocal(3 * 864e5), showCta: true, btnText: "Săn ngay", link: "#packages", closeable: true
    },
    feature_new: {
      enabled: true, type: "info", style: "glass", placement: "top", accent: "indigo",
      badgeText: "NEW", title: "Hỗ trợ nhập 1 chạm Hiddify v5+ không cảnh báo TLS",
      text: "Toàn bộ node HK/TW và thông tin gói đã được tối ưu bảo mật tự động.", showCountdown: false,
      endTime: "", showCta: true, btnText: "Xem hướng dẫn", link: "/portal/guide", closeable: true
    },
    maintenance: {
      enabled: true, type: "warning", style: "alert", placement: "top", accent: "amber",
      badgeText: "LƯU Ý", title: "Bảo trì nâng cấp cụm máy chủ 02:00 – 02:15 đêm nay",
      text: "Kết nối có thể gián đoạn 1-2 phút trong khung giờ nâng cấp định kỳ.", showCountdown: false,
      endTime: "", showCta: true, btnText: "Kiểm tra đơn", link: "/portal", closeable: false
    },
    floating_promo: {
      enabled: true, type: "promo", style: "floating", placement: "bottom", accent: "slate",
      badgeText: "VIP", title: "Tặng +3 ngày cho đơn gia hạn từ 3 tháng",
      text: "Áp dụng cả trong Portal đơn hàng hiện tại.", showCountdown: false,
      endTime: "", showCta: true, btnText: "Gia hạn ngay", link: "/portal", closeable: true
    }
  };
  const p = presets[preset];
  if (!p) return;
  if ($("topNoticeOn")) $("topNoticeOn").checked = p.enabled;
  if ($("topNoticeType")) $("topNoticeType").value = p.type;
  if ($("topNoticeStyle")) $("topNoticeStyle").value = p.style;
  if ($("topNoticePlacement")) $("topNoticePlacement").value = p.placement;
  if ($("topNoticeAccent")) $("topNoticeAccent").value = p.accent;
  if ($("topNoticeBadgeText")) $("topNoticeBadgeText").value = p.badgeText;
  if ($("topNoticeTitle")) $("topNoticeTitle").value = p.title;
  if ($("topNoticeText")) $("topNoticeText").value = p.text;
  if ($("topNoticeShowCountdown")) $("topNoticeShowCountdown").checked = p.showCountdown;
  if ($("topNoticeEndTime")) $("topNoticeEndTime").value = p.endTime;
  if ($("topNoticeShowCta")) $("topNoticeShowCta").checked = p.showCta;
  if ($("topNoticeBtnText")) $("topNoticeBtnText").value = p.btnText;
  if ($("topNoticeLink")) $("topNoticeLink").value = p.link;
  if ($("topNoticeCloseable")) $("topNoticeCloseable").checked = p.closeable;
  renderTopNoticeAdminPreview();
}

function syncTopNoticeStudioButtons(type, style, placement, accent) {
  const activeTypeCls = {
    promo: "bg-indigo-50 border-indigo-400 text-indigo-800 shadow-xs",
    info: "bg-sky-50 border-sky-400 text-sky-800 shadow-xs",
    warning: "bg-amber-50 border-amber-400 text-amber-800 shadow-xs"
  };
  document.querySelectorAll("#topNoticeThemePills .tn-theme-pill").forEach(btn => {
    const t = btn.getAttribute("data-tn-theme");
    btn.className = "tn-theme-pill px-2 py-2 rounded-xl border text-center transition font-bold " +
      (t === type ? (activeTypeCls[t] || activeTypeCls.promo) : "border-slate-200 bg-white text-slate-600 hover:border-slate-300");
  });
  document.querySelectorAll("#topNoticeStylePills .tn-style-pill").forEach(btn => {
    const s = btn.getAttribute("data-tn-style");
    btn.className = "tn-style-pill px-2 py-2 rounded-xl border text-center transition font-bold " +
      (s === style ? "border-indigo-500 bg-indigo-50 text-indigo-800 shadow-xs" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300");
  });
  document.querySelectorAll("#topNoticePlacementPills .tn-place-pill").forEach(btn => {
    const p = btn.getAttribute("data-tn-place");
    btn.className = "tn-place-pill px-2.5 py-2 rounded-xl border text-center transition font-bold " +
      (p === placement ? "border-indigo-500 bg-indigo-50 text-indigo-800 shadow-xs" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300");
  });
  document.querySelectorAll("#topNoticeAccentDots .tn-accent-dot").forEach(btn => {
    const a = btn.getAttribute("data-tn-accent");
    if (a === "auto") {
      btn.className = "tn-accent-dot px-2 py-1.5 rounded-lg border text-[10px] font-extrabold transition " +
        (a === accent ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600");
    } else {
      const bgMap = { indigo: "bg-indigo-600", rose: "bg-rose-600", emerald: "bg-emerald-600", amber: "bg-amber-500", slate: "bg-slate-800" };
      btn.className = `tn-accent-dot w-7 h-7 rounded-full ${bgMap[a] || "bg-indigo-600"} border-2 border-white transition ` +
        (a === accent ? "ring-2 ring-indigo-600 scale-110" : "ring-1 ring-slate-200 opacity-80 hover:opacity-100");
    }
  });
}

function renderTopNoticeAdminPreview() {
  const box = $("topNoticePreviewBox");
  if (!box) return;
  const on = $("topNoticeOn") ? $("topNoticeOn").checked : false;
  const rawType = $("topNoticeType") ? $("topNoticeType").value : "promo";
  const type = rawType === "warning" || rawType === "info" ? rawType : "promo";
  const validStyles = ["aurora", "countdown", "glass", "floating", "alert"];
  const rawStyle = $("topNoticeStyle") ? $("topNoticeStyle").value : "";
  const style = validStyles.includes(rawStyle) ? rawStyle : (type === "warning" ? "alert" : (type === "info" ? "glass" : "aurora"));
  const placement = $("topNoticePlacement") && $("topNoticePlacement").value === "bottom" ? "bottom" : "top";
  const validAccents = ["auto", "indigo", "rose", "emerald", "amber", "slate"];
  const rawAccent = $("topNoticeAccent") ? $("topNoticeAccent").value : "auto";
  const accent = validAccents.includes(rawAccent) ? rawAccent : "auto";
  syncTopNoticeStudioButtons(type, style, placement, accent);

  const badgeText = $("topNoticeBadgeText") ? $("topNoticeBadgeText").value.trim() : "";
  const title = $("topNoticeTitle") ? $("topNoticeTitle").value.trim() : "";
  const text = $("topNoticeText") ? $("topNoticeText").value.trim() : "";
  const btnText = $("topNoticeBtnText") ? $("topNoticeBtnText").value.trim() : "";
  const endTime = $("topNoticeEndTime") ? $("topNoticeEndTime").value : "";
  const showCountdown = $("topNoticeShowCountdown") ? $("topNoticeShowCountdown").checked : false;
  const closeable = $("topNoticeCloseable") ? $("topNoticeCloseable").checked : true;
  const showCta = $("topNoticeShowCta") ? $("topNoticeShowCta").checked : true;
  const isDark = topNoticePreviewTheme === "dark";
  const isMob = topNoticePreviewDevice === "mobile";

  box.className = isDark
    ? "rounded-xl overflow-hidden border border-slate-800 bg-slate-950 p-2.5 transition-colors"
    : "rounded-xl overflow-hidden border border-slate-200 bg-slate-100/70 p-2.5 transition-colors";

  if (!title && !text) {
    box.innerHTML = `<div class="text-center py-3 text-xs ${isDark ? "text-slate-400" : "text-slate-500"} italic">Nhập tiêu đề hoặc nội dung ở bên dưới (hoặc chọn Mẫu nhanh) để xem trước trực tiếp...</div>`;
    return;
  }

  const effAccent = accent !== "auto"
    ? accent
    : (style === "alert" ? "amber" : (style === "countdown" ? "rose" : (style === "floating" ? "slate" : "indigo")));
  const isGlass = style === "glass" || style === "alert";
  const gradMap = {
    indigo: isDark ? "from-indigo-950 via-violet-950 to-slate-900 text-indigo-50 border-indigo-500/35" : "from-indigo-600 via-violet-600 to-fuchsia-600 text-white border-white/20",
    rose: isDark ? "from-rose-950 via-pink-950 to-slate-900 text-rose-50 border-rose-500/35" : "from-rose-600 via-pink-600 to-fuchsia-600 text-white border-white/20",
    emerald: isDark ? "from-emerald-950 via-teal-950 to-slate-900 text-emerald-50 border-emerald-500/35" : "from-emerald-600 via-teal-600 to-cyan-600 text-white border-white/20",
    amber: isDark ? "from-amber-950 via-orange-950 to-slate-900 text-amber-50 border-amber-500/35" : "from-amber-500 via-orange-500 to-rose-500 text-white border-white/20",
    slate: "from-slate-800 via-slate-900 to-indigo-950 text-white border-white/15"
  };
  const glassMap = {
    indigo: isDark ? "bg-slate-900 text-slate-100 border-indigo-500/30" : "bg-white text-slate-800 border-indigo-200",
    rose: isDark ? "bg-slate-900 text-slate-100 border-rose-500/30" : "bg-white text-slate-800 border-rose-200",
    emerald: isDark ? "bg-slate-900 text-slate-100 border-emerald-500/30" : "bg-white text-slate-800 border-emerald-200",
    amber: isDark ? "bg-amber-950/90 text-amber-100 border-amber-500/35" : "bg-gradient-to-r from-amber-50 to-orange-50 text-amber-950 border-amber-300",
    slate: isDark ? "bg-slate-900 text-slate-100 border-white/15" : "bg-slate-50 text-slate-800 border-slate-200"
  };
  const barCls = isGlass ? glassMap[effAccent] : `bg-gradient-to-r ${gradMap[effAccent]}`;
  const badgeCls = isGlass
    ? (isDark ? "bg-white/10 text-white border border-white/20" : (effAccent === "amber" ? "bg-amber-500 text-white" : "bg-indigo-50 text-indigo-700 border border-indigo-200"))
    : "bg-white/20 text-white border border-white/30";
  const ctaCls = isGlass
    ? (effAccent === "amber" ? "bg-amber-600 text-white" : "bg-indigo-600 text-white")
    : "bg-white text-slate-900 shadow-sm";
  const iconCls = style === "alert" ? "fas fa-triangle-exclamation text-[9px]" : (style === "countdown" ? "fas fa-stopwatch text-[9px]" : (style === "glass" ? "fas fa-circle-info text-[9px]" : "fas fa-bolt text-[9px]"));
  const labelTxt = badgeText || (style === "alert" ? "Lưu ý" : (style === "glass" ? "Thông báo" : "Ưu đãi"));
  const endT = endTime ? new Date(endTime).getTime() : NaN;
  let timerStr = "";
  if ((showCountdown || style === "countdown") && !isNaN(endT) && endT > Date.now()) {
    const sec = Math.floor((endT - Date.now()) / 1000);
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const pad = n => String(n).padStart(2, "0");
    timerStr = d > 0 ? `${d}d ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
  } else if (showCountdown || style === "countdown") {
    timerStr = "02d 14:35:00";
  }

  const hasDetail = !!(title && text && title !== text);
  const hasCta = showCta && btnText !== "";
  const isIsland = style === "floating" || placement === "bottom";

  const barHtml = `
    <div class="${isIsland ? "mx-2 my-1.5 rounded-xl border shadow-md" : "w-full border-b"} px-3 py-2 flex items-center ${isMob ? "justify-between" : "justify-center relative"} gap-2.5 ${barCls}">
      <div class="flex items-center ${isMob ? "flex-1 min-w-0" : "justify-center max-w-[85%]"} gap-2">
        <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${badgeCls}">
          <span class="w-1.5 h-1.5 rounded-full bg-current opacity-85"></span>
          <span>${esc(labelTxt)}</span>
        </span>
        <span class="text-[12px] font-semibold leading-snug ${isMob ? "truncate" : "text-center line-clamp-1"}">${esc(title || text)}</span>
        ${timerStr ? `<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-black/20 text-[10px] font-mono font-bold tabular-nums shrink-0">${timerStr}</span>` : ""}
        ${hasDetail ? `<span class="text-[11px] font-semibold underline underline-offset-4 decoration-current/45 shrink-0">Chi tiết</span>` : ""}
        ${hasCta ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 ${ctaCls}">${esc(btnText)} <i class="fas fa-arrow-right text-[9px]"></i></span>` : ""}
      </div>
      ${closeable ? `<span class="${isMob ? "" : "absolute right-2.5"} w-6 h-6 rounded-full inline-flex items-center justify-center opacity-75 shrink-0"><i class="fas fa-xmark text-xs"></i></span>` : ""}
    </div>`;

  const navHtml = `
    <div class="px-3.5 py-2 flex items-center justify-between text-[11px] ${isDark ? "text-slate-300" : "text-slate-500"}">
      <div class="flex items-center gap-2 font-extrabold ${isDark ? "text-white" : "text-slate-900"}">
        <span class="w-5 h-5 rounded-md bg-indigo-600 text-white inline-flex items-center justify-center text-[9px]"><i class="fas fa-shield-halved"></i></span>
        <span>VPN Trinh Hg</span>
      </div>
      <div class="flex items-center gap-2 opacity-60 text-[10px] font-bold">
        <span>Gói cước</span><span>·</span><span>Tra cứu</span>${isMob ? "" : "<span>·</span><span>Hỗ trợ</span>"}
      </div>
    </div>`;

  box.innerHTML = `
    <div class="${isMob ? "max-w-[360px] mx-auto" : "w-full"} rounded-xl overflow-hidden border ${isDark ? "border-slate-800 bg-slate-900" : "border-slate-200/90 bg-white"} shadow-xs">
      ${placement === "bottom" ? `${navHtml}<div class="px-3 py-2 text-[10px] text-center opacity-50 ${isDark ? "text-slate-400" : "text-slate-500"}">... Nội dung trang chủ ...</div>${barHtml}` : `${barHtml}${navHtml}`}
    </div>
    ${!on ? `<div class="mt-2 text-[11px] ${isDark ? "text-amber-300" : "text-amber-700"} font-bold flex items-center gap-1.5"><i class="fas fa-eye-slash"></i><span>Thông báo đang TẮT — bật công tắc "Hiển thị" và lưu để hiện lên trang chủ.</span></div>` : ""}
  `;
}

function readTopNoticeForm() {
  const cur = (cmsDb && cmsDb.settings && cmsDb.settings.headerDrawer) || {};
  if (!$("topNoticeText") && !$("topNoticeTitle")) return cur;
  return {
    enabled: $("topNoticeOn") ? $("topNoticeOn").checked : false,
    type: $("topNoticeType") ? $("topNoticeType").value : "promo",
    style: $("topNoticeStyle") ? $("topNoticeStyle").value : "aurora",
    placement: $("topNoticePlacement") && $("topNoticePlacement").value === "bottom" ? "bottom" : "top",
    accent: $("topNoticeAccent") ? $("topNoticeAccent").value : "auto",
    badgeText: $("topNoticeBadgeText") ? $("topNoticeBadgeText").value.trim() : "",
    showCountdown: $("topNoticeShowCountdown") ? $("topNoticeShowCountdown").checked : false,
    title: $("topNoticeTitle") ? $("topNoticeTitle").value.trim() : "",
    showCta: $("topNoticeShowCta") ? $("topNoticeShowCta").checked : true,
    text: $("topNoticeText") ? $("topNoticeText").value.trim() : "",
    btnText: $("topNoticeBtnText") ? $("topNoticeBtnText").value.trim() : "",
    link: $("topNoticeLink") ? $("topNoticeLink").value.trim() : "",
    endTime: $("topNoticeEndTime") ? $("topNoticeEndTime").value : "",
    closeable: $("topNoticeCloseable") ? $("topNoticeCloseable").checked : true
  };
}

function hydrateTopNoticeForm() {
  const d = (cmsDb && cmsDb.settings && cmsDb.settings.headerDrawer) || {};
  const type = d.type === "warning" || d.type === "info" ? d.type : "promo";
  const validStyles = ["aurora", "countdown", "glass", "floating", "alert"];
  const style = validStyles.includes(d.style) ? d.style : (type === "warning" ? "alert" : (type === "info" ? "glass" : "aurora"));
  if ($("topNoticeOn")) $("topNoticeOn").checked = !!d.enabled;
  if ($("topNoticeType")) $("topNoticeType").value = type;
  if ($("topNoticeStyle")) $("topNoticeStyle").value = style;
  if ($("topNoticePlacement")) $("topNoticePlacement").value = d.placement === "bottom" ? "bottom" : "top";
  if ($("topNoticeAccent")) $("topNoticeAccent").value = d.accent || "auto";
  if ($("topNoticeBadgeText")) $("topNoticeBadgeText").value = d.badgeText || "";
  if ($("topNoticeShowCountdown")) $("topNoticeShowCountdown").checked = !!d.showCountdown;
  if ($("topNoticeTitle")) $("topNoticeTitle").value = d.title || "";
  if ($("topNoticeText")) $("topNoticeText").value = d.text || "";
  if ($("topNoticeBtnText")) $("topNoticeBtnText").value = d.btnText || "";
  if ($("topNoticeLink")) $("topNoticeLink").value = d.link || "";
  if ($("topNoticeEndTime")) $("topNoticeEndTime").value = d.endTime || "";
  if ($("topNoticeCloseable")) $("topNoticeCloseable").checked = d.closeable !== false;
  if ($("topNoticeShowCta")) $("topNoticeShowCta").checked = d.showCta !== false;
  renderTopNoticeAdminPreview();
}

function onTopNoticeToggle(checked) {
  cmsDb.settings = cmsDb.settings || {};
  cmsDb.settings.headerDrawer = cmsDb.settings.headerDrawer || {};
  cmsDb.settings.headerDrawer.enabled = checked;
  renderTopNoticeAdminPreview();
}

async function saveTopNotice() {
  cmsDb.settings = cmsDb.settings || {};
  cmsDb.settings.headerDrawer = readTopNoticeForm();
  try {
    await saveCmsDb({ settings: { headerDrawer: cmsDb.settings.headerDrawer } });
    broadcastAdminSync('header_drawer_update', { headerDrawer: cmsDb.settings.headerDrawer });
    toast("Đã lưu cấu hình Thanh Thông Báo Đầu Trang!");
    logEvent("ok", "admin", "Lưu thông báo đầu trang mới");
    renderTopNoticeAdminPreview();
  } catch (e) {
    toast("Lỗi lưu thông báo: " + e.message, "err");
  }
}

function normalizePkgOrder() {
  if (!Array.isArray(adminPkgsList) || !adminPkgsList.length) return [];
  const visible = [];
  const hidden = [];
  for (const p of adminPkgsList) {
    if (!p) continue;
    if (p.hidden) hidden.push(p);
    else visible.push(p);
  }
  adminPkgsList = [...visible, ...hidden];
  window.adminPkgsList = adminPkgsList;
  return adminPkgsList;
}

async function loadAdminPkgs() {
  try {
    const j = await aj("/api/packages").catch(() => null);
    if (Array.isArray(j?.packages) && j.packages.length) {
      adminPkgsList = j.packages;
      window.adminPkgsList = adminPkgsList;
    } else if (Array.isArray(j) && j.length) {
      adminPkgsList = j;
      window.adminPkgsList = adminPkgsList;
    } else if (Array.isArray(cmsDb?.packages) && cmsDb.packages.length) {
      adminPkgsList = cmsDb.packages;
      window.adminPkgsList = adminPkgsList;
    } else {
      adminPkgsList = getDefaultAdminPkgs();
      window.adminPkgsList = adminPkgsList;
    }
  } catch { adminPkgsList = getDefaultAdminPkgs();
  }
  normalizePkgOrder();
  renderPkgAdmin();
  renderFlashSaleAdmin();
  renderCouponAdmin();
}

async function toggleHidePkg(idx) {
  if (!adminPkgsList[idx]) return;
  const target = adminPkgsList[idx];
  target.hidden = !target.hidden;
  normalizePkgOrder();
  renderPkgAdmin();
  renderFulfillmentUI();
  toast(target.hidden ? `Đã ẩn gói ${target.name || target.id} và dồn xuống cuối` : `Đã hiện lại gói ${target.name || target.id} lên nhóm hiển thị`);
}

function toggleHideDpPkg(idx) {
  if (!adminPkgsList[idx]) return;
  const target = adminPkgsList[idx];
  target.hideDp = !target.hideDp;
  window.adminPkgsList = adminPkgsList;
  renderPkgAdmin();
  toast(target.hideDp
    ? `Đã ẩn gói ${target.name || target.id} khỏi dropdown đơn hàng (hãy bấm Lưu Toàn Bộ Cửa Hàng)`
    : `Đã hiện lại gói ${target.name || target.id} trong dropdown đơn hàng (hãy bấm Lưu Toàn Bộ Cửa Hàng)`);
}
window.toggleHideDpPkg = toggleHideDpPkg;

function movePkgToPosition(fromIdx, rawPos) {
  normalizePkgOrder();
  const total = adminPkgsList.length;
  if (fromIdx < 0 || fromIdx >= total) return;
  const parsed = parseInt(String(rawPos || "").trim(), 10);
  if (isNaN(parsed)) {
    renderPkgAdmin();
    return;
  }
  const visibleCount = adminPkgsList.filter(p => !p.hidden).length;
  const item = adminPkgsList[fromIdx];
  const minPos = item.hidden ? visibleCount + 1 : 1;
  const maxPos = item.hidden ? total : visibleCount;
  const clampedPos = Math.min(Math.max(parsed, minPos), Math.max(minPos, maxPos));
  const targetIdx = clampedPos - 1;
  if (targetIdx !== fromIdx) {
    const [moved] = adminPkgsList.splice(fromIdx, 1);
    adminPkgsList.splice(targetIdx, 0, moved);
    normalizePkgOrder();
  }
  renderPkgAdmin();
  renderFulfillmentUI();
}

window.updatePkgField = function (idx, field, val) {
  if (Array.isArray(adminPkgsList) && adminPkgsList[idx]) {
    adminPkgsList[idx][field] = val;
  }
  if (window.adminPkgsList && window.adminPkgsList[idx]) {
    window.adminPkgsList[idx][field] = val;
  }
};

function addPkgFeature(idx) {
  if (!adminPkgsList[idx]) return;
  const list = Array.isArray(adminPkgsList[idx].features) ? adminPkgsList[idx].features : ["Băng thông lên đến 3Gbps"];
  list.push("");
  adminPkgsList[idx].features = list;
  renderPkgAdmin(idx);
}
window.addPkgFeature = addPkgFeature;

function updatePkgFeature(idx, fIdx, val) {
  if (!adminPkgsList[idx]) return;
  const list = Array.isArray(adminPkgsList[idx].features) ? [...adminPkgsList[idx].features] : ["Băng thông lên đến 3Gbps"];
  list[fIdx] = val;
  adminPkgsList[idx].features = list;
}
window.updatePkgFeature = updatePkgFeature;

function delPkgFeature(idx, fIdx) {
  if (!adminPkgsList[idx]) return;
  const list = Array.isArray(adminPkgsList[idx].features) ? [...adminPkgsList[idx].features] : ["Băng thông lên đến 3Gbps"];
  list.splice(fIdx, 1);
  adminPkgsList[idx].features = list;
  renderPkgAdmin(idx);
}
window.delPkgFeature = delPkgFeature;

function renderPkgAdmin(openFeatIdx = null) {
  const container = $("pkgCardsList");
  if (!container) return;
  if (!adminPkgsList.length) adminPkgsList = getDefaultAdminPkgs();
  normalizePkgOrder();
  const visibleCount = adminPkgsList.filter(x => !x.hidden).length;

  container.innerHTML = adminPkgsList.map((p, idx) => {
    const isFixed = FIXED_PKG_IDS.has(p.id);
    const feats = Array.isArray(p.features) ? p.features : ["Băng thông lên đến 3Gbps"];
    const isHidden = !!p.hidden;
    const isHideDp = !!p.hideDp;
    const catCount = (p.category || []).length;
    const tagCount = [1, 2, 3, 4].filter(n => p[`tag${n}On`]).length;
    const featPreview = feats.filter(Boolean)[0] || "Chưa có dòng bổ sung";
    const sttMin = isHidden ? visibleCount + 1 : 1;
    const sttMax = isHidden ? adminPkgsList.length : Math.max(1, visibleCount);

    return `
    <div data-pkg-id="${esc(p.id)}" class="pkg-sort-item bg-white border-2 ${isHidden ? 'border-amber-300 bg-amber-50/20 opacity-85' : 'border-slate-200'} rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col gap-3 transition hover:border-indigo-300">
      <!-- HÀNG 1: TÊN GÓI & GRIP KÉO THẢ -->
      <div class="flex items-center gap-2 border-b border-slate-100 pb-2">
        <span class="grip-pkg cursor-grab text-slate-400 hover:text-indigo-600 px-1" title="Kéo để đổi thứ tự hiển thị"><i class="fas fa-grip-vertical text-base"></i></span>
        <input type="text" value="${esc(p.name || '')}" oninput="updatePkgField(${idx}, 'name', this.value)" placeholder="Tên gói cước..." class="p-1.5 text-xs font-extrabold text-slate-800 border border-slate-200 rounded-lg outline-none focus:border-indigo-500 bg-white flex-1 min-w-0">
      </div>

      <!-- HÀNG 2: Ô #STT NHẬP NHANH + BADGE MÃ GÓI & NÚT ẨN/XÓA -->
      <div class="flex items-center justify-between flex-wrap gap-1.5">
        <div class="flex items-center gap-1.5 flex-wrap">
          <label class="prism-stt-wrap" title="Nhập số thứ tự (${sttMin}–${sttMax}) rồi Enter để đổi vị trí">#<input type="number" min="${sttMin}" max="${sttMax}" value="${idx + 1}" aria-label="Thứ tự gói ${esc(p.name || p.id)}" class="prism-stt-input" onchange="movePkgToPosition(${idx}, this.value)" onkeydown="if(event.key==='Enter'){this.blur()}"></label>
          <span class="bg-indigo-100 text-indigo-700 font-mono font-black text-[10px] px-2 py-0.5 rounded border border-indigo-200">
            ${esc(p.id)}
          </span>
          ${isHidden ? '<span class="bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black px-1.5 py-0.5 rounded uppercase">ĐÃ ẨN INDEX</span>' : ''}
          ${isHideDp ? '<span class="bg-purple-100 text-purple-800 border border-purple-300 text-[9px] font-black px-1.5 py-0.5 rounded uppercase">ĐÃ ẨN DP</span>' : ''}
        </div>
        <div class="flex items-center gap-1.5 ml-auto">
          <button type="button" onclick="toggleHideDpPkg(${idx})" data-action="toggle-hide-dp" title="Ẩn/hiện gói này trong dropdown modal đơn hàng (không ảnh hưởng đơn đã chọn)" class="font-bold text-[11px] px-2.5 py-1 rounded-lg border transition ${isHideDp ? 'bg-purple-600 text-white border-purple-600 hover:bg-purple-700' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'}">
            <i class="fas ${isHideDp ? 'fa-eye' : 'fa-filter'} mr-1" aria-hidden="true"></i>${isHideDp ? 'Hiện DP' : 'Ẩn DP'}
          </button>
          <button type="button" onclick="toggleHidePkg(${idx})" class="font-bold text-[11px] px-2.5 py-1 rounded-lg border transition ${isHidden ? 'bg-amber-500 text-white border-amber-500 hover:bg-amber-600' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'}">
            <i class="fas ${isHidden ? 'fa-eye' : 'fa-eye-slash'} mr-1" aria-hidden="true"></i>${isHidden ? 'Hiện gói' : 'Ẩn gói'}
          </button>
          <button type="button" onclick="delPkg(${idx})" class="text-red-500 hover:text-red-700 font-bold text-[11px] bg-red-50 hover:bg-red-100 px-2 py-1 rounded-lg border border-red-200 transition">
            <i class="fas fa-trash mr-1" aria-hidden="true"></i>Xóa
          </button>
        </div>
      </div>

      <!-- HÀNG 3: GIÁ BÁN THỰC THU -->
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="bg-emerald-50/40 p-2 rounded-xl border border-emerald-200">
          <label class="block text-[10px] font-bold text-emerald-700 mb-0.5">VND Thực Thu</label>
          <input type="number" step="1000" value="${p.vnd || 0}" ${p.isCustom ? 'disabled' : ''} class="inp-vnd w-full p-1.5 border border-emerald-300 rounded-lg font-black text-emerald-700 bg-white text-xs" oninput="adminPkgsList[${idx}].vnd = Number(this.value)||0">
        </div>
        <div class="bg-blue-50/40 p-2 rounded-xl border border-blue-200">
          <label class="block text-[10px] font-bold text-blue-700 mb-0.5">CNY (¥) · Quốc tế</label>
          <input type="number" step="0.5" value="${p.cny || 0}" ${p.isCustom ? 'disabled' : ''} class="inp-cny w-full p-1.5 border border-blue-300 rounded-lg font-black text-blue-700 bg-white text-xs" oninput="adminPkgsList[${idx}].cny = Number(this.value)||0">
        </div>
      </div>

      <!-- HÀNG 4: THÔNG SỐ CƠ BẢN -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Dung lượng</label>
          <input type="text" value="${esc(p.data || '')}" oninput="updatePkgField(${idx}, 'data', this.value)" placeholder="VD: 100GB..." class="w-full p-1.5 border border-slate-200 rounded-lg font-bold bg-white outline-none focus:border-indigo-500">
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Thiết bị</label>
          <input type="text" value="${esc(p.dev || '')}" oninput="updatePkgField(${idx}, 'dev', this.value)" placeholder="VD: Không giới hạn..." class="w-full p-1.5 border border-slate-200 rounded-lg font-bold bg-white outline-none focus:border-indigo-500">
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Thời hạn</label>
          <div class="flex items-center gap-2">
            <input type="number" min="1" max="120" value="${p.time === 'lifetime' ? '' : (p.time || 1)}" ${p.time === 'lifetime' ? 'disabled' : ''} id="pkg_time_val_${idx}" oninput="updatePkgField(${idx}, 'time', Number(this.value)||1)" class="w-16 p-1.5 border border-slate-200 rounded-lg text-center font-bold bg-white">
            <label class="flex items-center gap-1 font-bold text-slate-700 cursor-pointer text-xs whitespace-nowrap">
              <input type="checkbox" ${p.time === 'lifetime' ? 'checked' : ''} onchange="toggleLifetimePkg(${idx}, this.checked)" class="accent-indigo-600"> Vĩnh viễn
            </label>
          </div>
        </div>
      </div>

      <!-- MỤC THU GỌN 1: THÔNG TIN BỔ SUNG TRÊN CARD (3GBPS / TÙY CHỈNH) -->
      <details ${openFeatIdx === idx ? 'open' : ''} class="group bg-indigo-50/40 border border-indigo-100 rounded-xl p-2.5">
        <summary class="flex items-center justify-between gap-2 cursor-pointer select-none text-xs font-bold text-indigo-900 list-none">
          <span class="flex items-center gap-1.5 min-w-0">
            <i class="fas fa-chevron-right text-[10px] text-indigo-500 transition-transform group-open:rotate-90 shrink-0" aria-hidden="true"></i>
            <span>Thông số card Index (3Gbps / Tùy chỉnh)</span>
          </span>
          <span class="text-[10px] font-semibold text-indigo-700 bg-white px-2 py-0.5 rounded-full border border-indigo-200 shrink-0">${feats.length} dòng · ${esc(featPreview).slice(0, 22)}${featPreview.length > 22 ? '…' : ''}</span>
        </summary>
        <div class="mt-2.5 pt-2.5 border-t border-indigo-100 space-y-2">
          <div class="space-y-1.5">
            ${feats.map((ft, fIdx) => `
              <div class="flex items-center gap-1.5">
                <span class="text-[10px] font-bold text-indigo-400 w-4 text-center shrink-0">${fIdx + 1}</span>
                <input type="text" value="${esc(ft)}" oninput="updatePkgFeature(${idx}, ${fIdx}, this.value)" placeholder="VD: Băng thông lên đến 3Gbps" class="pkg-feat-input flex-1 min-w-0 p-1.5 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-800 outline-none focus:border-indigo-500">
                <button type="button" onclick="delPkgFeature(${idx}, ${fIdx})" title="Xóa dòng này" aria-label="Xóa dòng thông số ${fIdx + 1}" class="px-2 py-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 text-xs shrink-0"><i class="fas fa-times" aria-hidden="true"></i></button>
              </div>
            `).join('')}
          </div>
          <button type="button" onclick="addPkgFeature(${idx})" class="w-full py-1.5 px-2.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-dashed border-indigo-300 text-xs font-bold flex items-center justify-center gap-1 transition">
            <i class="fas fa-plus text-[10px]" aria-hidden="true"></i><span>Thêm dòng thông tin card</span>
          </button>
        </div>
      </details>

      <!-- MỤC THU GỌN 2: BỘ LỌC & 4 BADGE TAG GÓC THẺ -->
      <details class="group bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
        <summary class="flex items-center justify-between gap-2 cursor-pointer select-none text-xs font-bold text-slate-700 list-none">
          <span class="flex items-center gap-1.5">
            <i class="fas fa-chevron-right text-[10px] text-slate-400 transition-transform group-open:rotate-90 shrink-0" aria-hidden="true"></i>
            <span>Bộ lọc &amp; 4 Badge Tag góc thẻ</span>
          </span>
          <span class="text-[10px] font-semibold text-slate-600 bg-white px-2 py-0.5 rounded-full border border-slate-200 shrink-0">${catCount} bộ lọc · ${tagCount} tag</span>
        </summary>
        <div class="mt-2.5 pt-2.5 border-t border-slate-200/70 space-y-2.5">
          <div class="flex items-center flex-wrap gap-3">
            <span class="text-[10px] font-bold text-slate-500 uppercase">Bộ lọc:</span>
            <label class="text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"><input type="checkbox" ${(p.category || []).includes('travel') ? 'checked' : ''} onchange="togglePkgCat(${idx}, 'travel', this.checked)" class="pkg-cat-travel accent-indigo-600"> Du lịch</label>
            <label class="text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"><input type="checkbox" ${(p.category || []).includes('cycle') ? 'checked' : ''} onchange="togglePkgCat(${idx}, 'cycle', this.checked)" class="pkg-cat-cycle accent-indigo-600"> Chu kỳ</label>
            <label class="text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"><input type="checkbox" ${(p.category || []).includes('usage') ? 'checked' : ''} onchange="togglePkgCat(${idx}, 'usage', this.checked)" class="pkg-cat-usage accent-indigo-600"> Dung lượng</label>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div class="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border"><input type="checkbox" ${p.tag1On ? 'checked' : ''} onchange="updatePkgField(${idx}, 'tag1On', this.checked)" class="pkg-tag1-on w-4 h-4 accent-red-600 shrink-0"><input type="text" value="${esc(p.tag1 || '🔥 BÁN CHẠY')}" oninput="updatePkgField(${idx}, 'tag1', this.value)" placeholder="Tag 1 (Đỏ phải)" class="pkg-tag1-val w-full text-xs font-bold text-red-600 outline-none"></div>
            <div class="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border"><input type="checkbox" ${p.tag2On ? 'checked' : ''} onchange="updatePkgField(${idx}, 'tag2On', this.checked)" class="pkg-tag2-on w-4 h-4 accent-blue-600 shrink-0"><input type="text" value="${esc(p.tag2 || '✈️ Du lịch')}" oninput="updatePkgField(${idx}, 'tag2', this.value)" placeholder="Tag 2 (Xanh trái)" class="pkg-tag2-val w-full text-xs font-bold text-blue-600 outline-none"></div>
            <div class="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border"><input type="checkbox" ${p.tag3On ? 'checked' : ''} onchange="updatePkgField(${idx}, 'tag3On', this.checked)" class="pkg-tag3-on w-4 h-4 accent-amber-600 shrink-0"><input type="text" value="${esc(p.tag3 || 'Khuyên dùng')}" oninput="updatePkgField(${idx}, 'tag3', this.value)" placeholder="Tag 3 (Vàng phải)" class="pkg-tag3-val w-full text-xs font-bold text-amber-600 outline-none"></div>
            <div class="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border"><input type="checkbox" ${p.tag4On ? 'checked' : ''} onchange="updatePkgField(${idx}, 'tag4On', this.checked)" class="pkg-tag4-on w-4 h-4 accent-purple-600 shrink-0"><input type="text" value="${esc(p.tag4 || '')}" oninput="updatePkgField(${idx}, 'tag4', this.value)" placeholder="Tag 4 (Tím trái)" class="pkg-tag4-val w-full text-xs font-bold text-purple-600 outline-none"></div>
          </div>
        </div>
      </details>
    </div>
    `;
  }).join("");

  setupSortablePkgs();
}
window.renderPkgAdmin = renderPkgAdmin;

function setupSortablePkgs() {
  const container = $("pkgCardsList");
  if (!container || typeof Sortable === "undefined") return;
  if (sortablePkgsInstance) sortablePkgsInstance.destroy();
  sortablePkgsInstance = new Sortable(container, {
    handle: ".grip-pkg",
    animation: 150,
    delay: 80,
    delayOnTouchOnly: true,
    touchStartThreshold: 4,
    onEnd: () => {
      const items = [...container.querySelectorAll(".pkg-sort-item")];
      const newOrderedList = [];
      items.forEach(el => {
        const id = el.dataset.pkgId;
        const found = adminPkgsList.find(p => p.id === id);
        if (found) newOrderedList.push(found);
      });
      adminPkgsList = newOrderedList;
      normalizePkgOrder();
      setTimeout(() => renderPkgAdmin(), 0);
    }
  });
}

function toggleLifetimePkg(idx, isLifetime) {
  if (isLifetime) {
    adminPkgsList[idx].time = "lifetime";
    if (!adminPkgsList[idx].category.includes("usage")) adminPkgsList[idx].category.push("usage");
  } else {
    adminPkgsList[idx].time = 1;
    adminPkgsList[idx].category = adminPkgsList[idx].category.filter(c => c !== "usage");
  }
  renderPkgAdmin();
}
window.toggleLifetimePkg = toggleLifetimePkg;

function togglePkgCat(idx, cat, checked) {
  adminPkgsList[idx].category = adminPkgsList[idx].category || [];
  if (checked) {
    if (!adminPkgsList[idx].category.includes(cat)) adminPkgsList[idx].category.push(cat);
  } else {
    adminPkgsList[idx].category = adminPkgsList[idx].category.filter(c => c !== cat);
  }
}
window.togglePkgCat = togglePkgCat;

function delPkg(idx) {
  const p = adminPkgsList[idx];
  if (!p) return;
  if (FIXED_PKG_IDS.has(p.id)) {
    return toast(`Gói cước ${p.name} (${p.id}) là gói mặc định của hệ thống. Bạn có thể bấm "Ẩn gói" nếu không muốn hiển thị ra trang chủ.`, "warn");
  }
  if (!confirm(`Xác nhận xóa gói cước "${p.name}" khỏi hệ thống?`)) return;
  adminPkgsList.splice(idx, 1);
  renderPkgAdmin();
  toast("Đã xóa gói cước!");
}
window.delPkg = delPkg;

function addCustomPkg() {
  const newId = "pkg_" + Date.now().toString(36);
  adminPkgsList.push({
    id: newId,
    name: "Gói Mới",
    time: 1,
    vnd: 50000,
    cny: 15,
    promo_sticker: "",
    bonus_days: 0,
    bonus_text: "",
    data: "200GB",
    dev: "1 Thiết bị",
    tag1: "",
    tag2: "",
    tag3: "",
    tag4: "",
    tag1On: false,
    tag2On: false,
    tag3On: false,
    tag4On: false,
    category: ["cycle"],
    features: ["Băng thông lên đến 3Gbps"],
    hideDp: false
  });
  // v1 — 2026-11-06 20:15 (UTC+7) — Gán alias addNewCustomPkg đồng bộ với nút + Thêm gói trong admin.html
  normalizePkgOrder();
  renderPkgAdmin();
  toast("Đã thêm gói mới! Hãy điều chỉnh thông số và bấm Lưu Toàn Bộ Cửa Hàng.");
}
const addNewCustomPkg = addCustomPkg;
window.addCustomPkg = addCustomPkg;
window.addNewCustomPkg = addCustomPkg;

async function saveAllPkgs() {
  const btn = $("btnSaveAllPkgs");
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i>ĐANG LƯU...';

  // Quét trực tiếp các trường input trên DOM để đảm bảo giá trị chuẩn xác 100%
  const pkgCards = document.querySelectorAll(".pkg-sort-item");
  pkgCards.forEach((card, idx) => {
    const pkgId = card.dataset.pkgId;
    const targetPkg = adminPkgsList.find(p => p && p.id === pkgId) || adminPkgsList[idx];
    if (!targetPkg) return;
    const nameInp = card.querySelector("input[placeholder='Tên gói cước...']");
    if (nameInp) targetPkg.name = nameInp.value.trim();
    delete targetPkg.original_vnd;
    delete targetPkg.original_cny;
    delete targetPkg.original_usd;
    const vndInp = card.querySelector(".inp-vnd");
    if (vndInp) targetPkg.vnd = Number(vndInp.value) || 0;
    const cnyInp = card.querySelector(".inp-cny");
    if (cnyInp) targetPkg.cny = Number(cnyInp.value) || 0;
    // Không đọc promo_sticker / bonus_days / bonus_text từ card gói nữa (đã chuyển sang Gift Rules)

    // Quét trực tiếp các checkbox Category (Bộ lọc)
    const catTravel = card.querySelector(".pkg-cat-travel");
    const catCycle = card.querySelector(".pkg-cat-cycle");
    const catUsage = card.querySelector(".pkg-cat-usage");
    const cats = [];
    if (catTravel && catTravel.checked) cats.push("travel");
    if (catCycle && catCycle.checked) cats.push("cycle");
    if (catUsage && catUsage.checked) cats.push("usage");
    targetPkg.category = cats;

    // Quét danh sách dòng tính năng hiển thị trên Card Index (VD: Băng thông lên đến 3Gbps)
    const featInputs = [...card.querySelectorAll(".pkg-feat-input")];
    targetPkg.features = featInputs.map(el => el.value.trim()).filter(Boolean);

    // Quét trực tiếp 4 Tag góc thẻ
    for (let t = 1; t <= 4; t++) {
      const tOn = card.querySelector(`.pkg-tag${t}-on`);
      if (tOn) targetPkg[`tag${t}On`] = tOn.checked;
      const tVal = card.querySelector(`.pkg-tag${t}-val`);
      if (tVal) targetPkg[`tag${t}`] = tVal.value.trim();
    }
  });

  delete cmsDb.packages;
  normalizePkgOrder();

  try {
    await aj("/api/packages", { method: "POST", body: { packages: adminPkgsList } });
    broadcastAdminSync('packages_update', { ts: Date.now() });
    toast(`Đã lưu ${adminPkgsList.length} gói cước thành công!`);
    renderPkgAdmin();
  } catch (e) {
    toast("Lỗi lưu cửa hàng: " + e.message, "err");
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-save mr-1.5"></i>LƯU TOÀN BỘ CỬA HÀNG';
  }
}
window.saveAllPkgs = saveAllPkgs;

// ===================== RÀ QUÉT & MAP LẠI (2 bảng, chỉ chạy khi bấm) =====================
let rsItems = [], rmItems = [], rsLastBody = null, rmLastBody = null;
const rlPicks = cls => [...document.querySelectorAll("." + cls + ":checked")].map(el => ({ id: el.dataset.id, field: el.dataset.field }));
const rlAll = (cls, on) => document.querySelectorAll("." + cls).forEach(el => el.checked = on);
async function relinkScanRun() {
  const me = getMe();
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;
  const body = {
    action: "scan",
    mode: "scan",
    scope: $("rsLink").value,
    expired: $("rsStatus").value,
    fields: [me.n],
    includeManual: $("rsManual").checked
  };
  $("rsResult").innerHTML = '<div class="text-xs text-slate-400"><i class="fas fa-spinner fa-spin mr-1"></i>Đang rà quét trên web này...</div>';
  $("rsApply").classList.add("hidden");
  try {
    const j = await aj("/api/admin/relink", { method: "POST", body, isTest: reqTest });
    if (myEpoch !== warehouseEpoch || (j && j.isTest !== undefined && Boolean(j.isTest) !== reqTest)) return;
    rsLastBody = body;
    rsItems = arr(j.items);
    if (!rsItems.length) {
      $("rsResult").innerHTML = '<div class="text-xs text-slate-400 italic">Không tìm thấy ô nào khớp bộ lọc.</div>';
      return;
    }
    $("rsResult").innerHTML = `<div class="text-[11px] font-bold text-slate-500 mb-1.5 flex items-center justify-between gap-2 flex-wrap"><span>${rsItems.length} mục khớp — bỏ chọn mục không muốn làm sạch</span><label class="flex items-center gap-1 font-bold text-indigo-700 cursor-pointer shrink-0"><input type="checkbox" checked onchange="rlAll('rs-pick',this.checked)" class="accent-indigo-600">Tất cả</label></div><div class="border border-slate-200 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100 bg-white">${rsItems.map(it=>`<label class="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 px-2.5 py-2 text-[11px] cursor-pointer hover:bg-slate-50 min-w-0"><input type="checkbox" class="rs-pick w-3.5 h-3.5 accent-indigo-600 shrink-0" data-id="${esc(it.id)}" data-field="${esc(it.field)}" checked><span class="font-mono font-bold text-indigo-600 shrink-0">${esc(it.id)}</span><span class="font-bold text-slate-500 shrink-0">${esc(it.field.toUpperCase())}</span><span class="text-slate-600 truncate min-w-0 flex-1 basis-full sm:basis-auto" title="${esc(it.link)}">${esc(it.email||"")} · ${esc(String(it.link||"").slice(0,48))}</span><span class="flex items-center gap-1 shrink-0">${it.dead?'<span class="bg-red-100 text-red-700 text-[9px] font-black px-1.5 py-0.5 rounded">CHẾT / KHÓA</span>':'<span class="bg-emerald-100 text-emerald-700 text-[9px] font-black px-1.5 py-0.5 rounded">SỐNG</span>'}${it.expired?'<span class="bg-slate-200 text-slate-600 text-[9px] font-black px-1.5 py-0.5 rounded">HẾT HẠN</span>':""}${it.manual?'<span class="bg-purple-100 text-purple-700 text-[9px] font-black px-1.5 py-0.5 rounded">SỬA TAY</span>':""}</span></label>`).join("")}</div>`;
    $("rsApply").classList.remove("hidden");
  } catch (e) {
    if (myEpoch === warehouseEpoch) $("rsResult").innerHTML = `<span class="text-red-600 text-xs">Lỗi: ${esc(e.message)}</span>`;
  }
}

async function relinkMapRun() {
  const me = getMe();
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;
  const body = {
    action: "remap",
    mode: "scan",
    fields: [me.n],
    includeManual: $("rmManual").checked
  };
  $("rmResult").innerHTML = '<div class="text-xs text-slate-400"><i class="fas fa-spinner fa-spin mr-1"></i>Đang quét link còn sống trên web này...</div>';
  $("rmApply").classList.add("hidden");
  try {
    const j = await aj("/api/admin/relink", { method: "POST", body, isTest: reqTest });
    if (myEpoch !== warehouseEpoch || (j && j.isTest !== undefined && Boolean(j.isTest) !== reqTest)) return;
    rmLastBody = body;
    rmItems = arr(j.items);
    if (!rmItems.length) {
      $("rmResult").innerHTML = '<div class="text-xs text-slate-400 italic">Không có đơn còn hạn nào cần map lại trên web này.</div>';
      return;
    }
    $("rmResult").innerHTML = `<div class="text-[11px] font-bold text-slate-500 mb-1.5 flex items-center justify-between gap-2 flex-wrap"><span>${rmItems.length} ô sẽ được map lại</span><label class="flex items-center gap-1 font-bold text-indigo-700 cursor-pointer shrink-0"><input type="checkbox" checked onchange="rlAll('rm-pick',this.checked)" class="accent-indigo-600">Tất cả</label></div><div class="border border-slate-200 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100 bg-white">${rmItems.map(it=>{const od=ordersDb.find(o=>normId(o.id)===normId(it.id));return `<label class="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 px-2.5 py-2 text-[11px] cursor-pointer hover:bg-slate-50 min-w-0"><input type="checkbox" class="rm-pick w-3.5 h-3.5 accent-indigo-600 shrink-0" data-id="${esc(it.id)}" data-field="${esc(it.field)}" checked><span class="font-mono font-bold text-indigo-600 shrink-0">${esc(it.id)}</span><span class="text-slate-700 font-semibold truncate min-w-0 flex-1">${esc(it.email||"")}${od&&od.expDate?" · HSD "+esc(od.expDate):""}</span><span class="text-emerald-600 font-mono text-[10px] truncate max-w-full sm:max-w-[45%] basis-full sm:basis-auto pl-5 sm:pl-0" title="${esc(it.to||"")}">→ ${esc(String(it.to||"").slice(0,48))}</span></label>`;}).join("")}</div>`;
    $("rmApply").classList.remove("hidden");
  } catch (e) {
    if (myEpoch === warehouseEpoch) $("rmResult").innerHTML = `<span class="text-red-600 text-xs">Lỗi: ${esc(e.message)}</span>`;
  }
}

async function relinkApply(mode) {
  if (relinkApplying) return;
  const picks = rlPicks(mode === "scan" ? "rs-pick" : "rm-pick");
  if (!picks.length) return toast("Chưa chọn mục nào", "err");
  if (!confirm(mode === "scan" ? `Làm sạch ${picks.length} ô Info? (chỉ xóa URL khỏi đơn, không xóa Link Sub / đơn / hạn)` : `Map lại ${picks.length} ô Info?`)) return;
  const base = mode === "scan" ? rsLastBody : rmLastBody;
  const myEpoch = warehouseEpoch;
  const reqTest = isTestModeActive;
  const needBackup = getRelinkBackupEnabled();
  const btn = $(mode === "scan" ? "rsApply" : "rmApply");
  relinkApplying = true;
  if (btn) btn.disabled = true;
  try {
    const j = await aj("/api/admin/relink", {
      method: "POST",
      isTest: reqTest,
      body: {
        ...base,
        action: mode === "scan" ? "scan" : "remap",
        mode: "apply",
        backupBeforeAction: needBackup,
        picks
      }
    });
    if (myEpoch !== warehouseEpoch || (j && j.isTest !== undefined && Boolean(j.isTest) !== reqTest)) return;
    toast(`Đã xử lý ${j.applied} mục${needBackup ? " (đã backup Telegram)" : ""}`);
    logEvent("ok", "admin", mode === "scan" ? "Rà quét: làm sạch Info" : "Map lại link", "áp dụng " + j.applied + " mục");

    // Cập nhật ngay vào RAM ordersDb để Modal Đơn hàng có dữ liệu tức thì
    if (Array.isArray(j.items)) {
      for (const it of j.items) {
        const targetOrder = ordersDb.find(o => normId(o.id) === normId(it.id));
        if (targetOrder) {
          targetOrder[it.field] = it.to || "";
          if (targetOrder.lockInfo) delete targetOrder.lockInfo[it.field];
        }
      }
      lastSig.o = JSON.stringify(ordersDb);
      renderCheckTab();
      renderOrd();
    }

    if (mode === "scan") {
      rsItems = [];
      $("rsResult").innerHTML = '<div class="text-xs text-slate-400 italic">Đã làm sạch. Quét lại để kiểm tra.</div>';
      $("rsApply").classList.add("hidden");
    } else {
      rmItems = [];
      $("rmResult").innerHTML = '<div class="text-xs text-slate-400 italic">Đã map lại thành công. Chuyển sang Tab Đơn hàng mở Modal đã có link!</div>';
      $("rmApply").classList.add("hidden");
    }
    setTimeout(() => {
      if (myEpoch === warehouseEpoch) fetchAll(false, false, reqTest);
    }, 2000);
  } catch (e) {
    if (myEpoch === warehouseEpoch) toast("Lỗi: " + e.message, "err");
  } finally {
    relinkApplying = false;
    if (btn) btn.disabled = false;
  }
}


// ===================== CÀI ĐẶT =====================
function prepareCmsDbSync() {
  if (!cmsDb || typeof cmsDb !== 'object') return;
  cmsDb.settings = cmsDb.settings || {};
  delete cmsDb.guides;
  delete cmsDb.packages;
}
const saveCmsDb = async (patch = null) => {
  prepareCmsDbSync();
  const body = (patch && typeof patch === 'object') ? { _partial: true, ...patch } : cmsDb;
  const res = await aj("/api/cms", { method: "POST", body });
  try {
    broadcastAdminSync('cms_update', { ts: Date.now() });
  } catch (e) {}
  return res;
};
// Điều hướng 2 sub-tab bên trong Tab Kiểm tra (Kiểm tra bù link vs Rà quét & Map lại)
let curCheckSubTab = 'data';
function renderHealTab() {
  renderCheckTab();
}
window.renderHealTab = renderHealTab;

function renderScanTab() {
  const me = getMe();
  if ($("scanRoutingFieldTxt")) $("scanRoutingFieldTxt").textContent = me.field.toUpperCase();
  syncRelinkBackupUI();
}
window.renderScanTab = renderScanTab;

function switchCheckSubTab(tab, fromHistory = false) {
  curCheckSubTab = tab;
  saveAdminSubTab("t-check", tab);
  ['data', 'heal', 'scan'].forEach(t => {
    const btn = $('btn-chk-' + t);
    const pane = $('check-pane-' + t);
    if (btn) btn.classList.toggle('active', t === tab);
    if (pane) pane.classList.toggle('hidden', t !== tab);
  });
  if (tab === 'data') renderDataRequests();
  else if (tab === 'heal') renderHealTab();
  else if (tab === 'scan') renderScanTab();
  if (!fromHistory) replaceCurrentAdminNav("t-check");
}
window.switchCheckSubTab = switchCheckSubTab;

// Điều hướng đúng chuẩn 7 Sub-tab phẳng trong Cài đặt - bao gồm FAQ & Footer và Prism UI Giao diện
function switchSettingsTab(t, fromHistory = false) {
  curSettingsTab = t;
  saveAdminSubTab("t-settings", t);
  const tabs = ["webadmin", "faqfooter", "setweb", "theme", "log", "dev", "time"];
  tabs.forEach(x => {
    const view = $("settings-view-" + x);
    const btn = $("stab-" + x);
    if (view) view.classList.toggle("hidden", x !== t);
    if (btn) {
      btn.classList.toggle("active", x === t);
      btn.setAttribute("aria-selected", x === t ? "true" : "false");
      if (x === t) {
        try { btn.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" }); } catch (_) {}
      }
    }
  });
  if (t === "webadmin") loadWebAdminUI();
  if (t === "faqfooter") {
    renderFaqAdmin();
    loadFooterConfigUI();
  }
  if (t === "setweb") loadSettingsUI();
  if (t === "theme" && typeof renderPrismThemeSettings === "function") renderPrismThemeSettings();
  if (t === "log") loadLogs();
  if (t === "dev") renderDev();
  if (t === "time") paintTimeUI();
  if (!fromHistory) replaceCurrentAdminNav("t-settings");
}
function showCronLog() {
  switchSettingsTab("log");
  $("logSrc").value = "cron";
  $("logLvl").value = "";
  loadLogs();
}
// Khối 1: Render & Lưu Định tuyến Gốc (Chỉ phục vụ gán ô dán link)
function renderRouteRows() {
  const s = cmsDb.settings;
  $("routeRows").innerHTML = [1, 2, 3].map(i => `
    <div class="bg-slate-50 border border-slate-200 p-2 rounded-xl">
      <label class="block font-bold text-[10px] text-slate-600 mb-1">Web ${i} → Ô Link ${i} (từ khoá domain)</label>
      <input id="routeWeb${i}" type="text" value="${esc(s["routeWeb" + i] || "")}" placeholder="${["doicucden", "onepiece", "lucastanora"][i - 1]}" class="w-full p-1.5 border border-slate-200 rounded-lg outline-none font-mono text-[11px] bg-white">
    </div>
  `).join("");
}

async function saveRouting() {
  const s = cmsDb.settings;
  const routePatch = {};
  [1, 2, 3].forEach(i => {
    const val = $("routeWeb" + i).value.trim();
    s["routeWeb" + i] = val;
    routePatch["routeWeb" + i] = val;
  });
  try {
    await saveCmsDb({ settings: routePatch });
    toast("Đã lưu Định tuyến Gốc");
    logEvent("ok", "Lưu cấu hình", "Định tuyến Gốc");
    renderRouteRows();
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}

// Khối 2: Render & Lưu Làm mờ (Quy định cứng: doicucden / onepiecechapter / lucastanora)
const BLUR_RULES = { 1: "doicucden", 2: "onepiecechapter", 3: "lucastanora" };

function syncVerifyValidity(i, valStr) {
  const s = (cmsDb && cmsDb.settings) || {};
  const raw = valStr !== undefined ? valStr : ($("blurRoute" + i) ? $("blurRoute" + i).value : s["blurRoute" + i]);
  const val = String(raw || "").trim().toLowerCase();
  const req = BLUR_RULES[i];
  const isValid = !!val && val.includes(req);
  const chkVerify = $("verifyOn" + i);
  if (chkVerify) {
    chkVerify.disabled = !isValid;
    if (!isValid) chkVerify.checked = false;
  }
  const vBadge = $("verifyBadge" + i);
  if (vBadge) {
    if (!val) {
      vBadge.className = "text-[9px] font-bold text-slate-400";
      vBadge.textContent = "Chưa nhập domain (" + req + ")";
    } else if (isValid) {
      vBadge.className = "text-[9px] font-black text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200";
      vBadge.textContent = "✔ Hợp lệ (" + req + ")";
    } else {
      vBadge.className = "text-[9px] font-black text-red-600 bg-red-50 px-1.5 py-0.5 rounded border border-red-200";
      vBadge.textContent = "✘ Thiếu từ khóa: " + req;
    }
  }
}

function checkBlurValidity(i) {
  const val = String($("blurRoute" + i)?.value || "").trim().toLowerCase();
  const req = BLUR_RULES[i];
  const isValid = !!val && val.includes(req);
  const chkBlur = $("blurOn" + i);
  const chkLock = $("lockOn" + i);
  [chkBlur, chkLock].forEach(chk => {
    if (chk) {
      chk.disabled = !isValid;
      if (!isValid) chk.checked = false;
    }
  });
  const badge = $("blurBadge" + i);
  if (badge) {
    if (!val) {
      badge.className = "text-[9px] font-bold text-slate-400";
      badge.textContent = "Chưa nhập";
    } else if (isValid) {
      badge.className = "text-[9px] font-black text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200";
      badge.textContent = "✔ Hợp lệ (" + req + ")";
    } else {
      badge.className = "text-[9px] font-black text-red-600 bg-red-50 px-1.5 py-0.5 rounded border border-red-200";
      badge.textContent = "✘ Phải nhập: " + req;
    }
  }
  syncVerifyValidity(i, val);
}

function renderBlurRows() {
  const s = (cmsDb && cmsDb.settings) || {};
  $("blurRows").innerHTML = [1, 2, 3].map(i => {
    const routeVal = s["blurRoute" + i] !== undefined ? s["blurRoute" + i] : "";
    const isValid = String(routeVal).trim().toLowerCase().includes(BLUR_RULES[i]);
    const blurChecked = isValid && !!s["blurOn" + i];
    const lockChecked = isValid && !!s["lockOn" + i];
    return `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-purple-50/50 border border-purple-100 p-3 rounded-xl">
        <div class="w-full sm:flex-1 min-w-0">
          <div class="flex items-center justify-between mb-1">
            <label class="block font-bold text-[10px] text-purple-900">Ô ${i} → Link Sub ${i}</label>
            <span id="blurBadge${i}"></span>
          </div>
          <input id="blurRoute${i}" type="text" oninput="checkBlurValidity(${i})" value="${esc(routeVal)}" placeholder="Bắt buộc nhập: ${BLUR_RULES[i]}" class="w-full p-2 border border-purple-200 rounded-lg outline-none font-mono text-xs bg-white font-bold text-purple-950">
        </div>
        <div class="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0 w-full sm:w-auto pt-1 sm:pt-0 border-t border-purple-100/60 sm:border-0">
          <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer select-none text-indigo-700">
            <div class="toggle-wrap"><input type="checkbox" id="blurOn${i}" ${blurChecked ? "checked" : ""} ${!isValid ? "disabled" : ""}><span class="toggle-slider"></span></div>
            <span>Làm mờ</span>
          </label>
          <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer select-none text-rose-700">
            <div class="toggle-wrap"><input type="checkbox" id="lockOn${i}" ${lockChecked ? "checked" : ""} ${!isValid ? "disabled" : ""}><span class="toggle-slider"></span></div>
            <span>Bảo trì</span>
          </label>
        </div>
      </div>
    `;
  }).join("");
  [1, 2, 3].forEach(checkBlurValidity);
}

function renderVerifyRows() {
  const el = $("verifyRows");
  if (!el) return;
  const s = (cmsDb && cmsDb.settings) || {};
  el.innerHTML = [1, 2, 3].map(i => {
    const routeVal = $("blurRoute" + i) ? $("blurRoute" + i).value : (s["blurRoute" + i] !== undefined ? s["blurRoute" + i] : "");
    const isValid = String(routeVal).trim().toLowerCase().includes(BLUR_RULES[i]);
    const verifyChecked = isValid && !!s["verifyOn" + i];
    return `
      <div class="flex items-center justify-between gap-3 bg-amber-50/50 border border-amber-100 p-3 rounded-xl">
        <div class="min-w-0">
          <div class="font-bold text-xs text-amber-950">Ô ${i} → Link Sub ${i}</div>
          <span id="verifyBadge${i}"></span>
        </div>
        <label class="flex items-center gap-2 text-xs font-bold cursor-pointer select-none text-amber-800 shrink-0">
          <div class="toggle-wrap"><input type="checkbox" id="verifyOn${i}" ${verifyChecked ? "checked" : ""} ${!isValid ? "disabled" : ""}><span class="toggle-slider"></span></div>
          <span>Kiểm tra Email</span>
        </label>
      </div>
    `;
  }).join("");
  [1, 2, 3].forEach(i => syncVerifyValidity(i));
}

async function saveBlur() {
  const s = cmsDb.settings;
  const blurPatch = {};
  [1, 2, 3].forEach(i => {
    const val = String($("blurRoute" + i)?.value || "").trim();
    const isValid = val.toLowerCase().includes(BLUR_RULES[i]);
    s["blurRoute" + i] = val;
    s["blurOn" + i] = isValid ? !!$("blurOn" + i)?.checked : false;
    s["lockOn" + i] = isValid ? !!$("lockOn" + i)?.checked : false;
    blurPatch["blurRoute" + i] = s["blurRoute" + i];
    blurPatch["blurOn" + i] = s["blurOn" + i];
    blurPatch["lockOn" + i] = s["lockOn" + i];
  });
  try {
    // Chỉ lưu Làm mờ / Bảo trì vào KV của web này, không đụng vào Kiểm tra Email hay đồng bộ sang web khác.
    await saveCmsDb({ settings: blurPatch });
    toast("Đã lưu cấu hình Làm mờ / Bảo trì cho web này");
    logEvent("ok", "Lưu cấu hình", "Làm mờ / Bảo trì cục bộ");
    renderBlurRows();
    renderOrd();
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}

async function saveVerifyConfig() {
  const s = (cmsDb.settings = cmsDb.settings && typeof cmsDb.settings === "object" ? cmsDb.settings : {});
  const verifyPatch = {};
  [1, 2, 3].forEach(i => {
    const val = String($("blurRoute" + i)?.value ?? s["blurRoute" + i] ?? "").trim();
    const isValid = val.toLowerCase().includes(BLUR_RULES[i]);
    s["verifyOn" + i] = isValid ? !!$("verifyOn" + i)?.checked : false;
    verifyPatch["verifyOn" + i] = s["verifyOn" + i];
  });
  try {
    await saveCmsDb({ settings: verifyPatch });
    toast("Đã lưu cấu hình Kiểm tra Email cho web này");
    logEvent("ok", "Lưu cấu hình", "Kiểm tra Email cục bộ");
    renderVerifyRows();
    renderOrd();
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}
// Đã loại bỏ hoàn toàn các hàm đồng bộ Worker Vệ Tinh (Hệ thống chạy độc lập 100% qua Supabase)
// Icon Dock: KHÔNG dùng FontAwesome, KHÔNG màu nền. Icon mặc định chỉ hiện trạng thái; icon tùy chỉnh = tên + URL ảnh (preview ngay) [+ link mở khi bấm, tùy chọn]
function renderDockRows() {
  const list = arr(cmsDb.settings.dock);
  $("dockRows").innerHTML = `<div class="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-2.5"><div class="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-300"><i class="fas fa-layer-group"></i></div><div class="min-w-0"><div class="text-xs font-bold text-slate-700">Icon mặc định của Trang chủ</div><div class="text-[10px] text-emerald-600 font-bold">Đang bật — dùng danh sách có sẵn, không cần URL</div></div></div>` + (list.map((it, i) => {
    const legacy = !it.img && it.icon;
    return `<div class="flex items-center gap-2 border ${legacy?"border-amber-300 bg-amber-50":"border-slate-200 bg-white"} rounded-xl p-2"><div class="w-10 h-10 shrink-0 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center"><img id="dockPv_${i}" src="${esc(it.img||"")}" class="w-full h-full object-contain ${it.img?"":"hidden"}" onerror="this.classList.add('hidden')" onload="this.classList.remove('hidden')"></div><div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5 flex-1 min-w-0"><input id="dockName_${i}" type="text" value="${esc(it.name||"")}" placeholder="Tên icon" class="p-1.5 border border-slate-200 rounded-lg text-[11px] bg-white outline-none"><input id="dockImg_${i}" type="text" value="${esc(it.img||"")}" oninput="dockPv(${i},this.value)" placeholder="URL ảnh icon https://..." class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono bg-white outline-none"><input id="dockUrl_${i}" type="text" value="${esc(it.url||"")}" placeholder="Link mở khi bấm (tùy chọn)" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono bg-white outline-none"></div><button onclick="removeDockIcon(${i})" class="shrink-0 bg-red-50 text-red-500 rounded-lg p-2 hover:bg-red-500 hover:text-white"><i class="fas fa-trash text-[11px]"></i></button>${legacy?'<div class="text-[9px] text-amber-700 font-bold w-full">Icon kiểu cũ (FontAwesome) — nhập URL ảnh mới, nếu không sẽ bị bỏ khi lưu</div>':""}</div>`;
  }).join(""));
}
function dockPv(i, v) {
  const im = $("dockPv_" + i);
  if (!im) return;
  im.classList.add("hidden");
  im.src = /^https?:\/\//i.test(v) ? v : "";
}
function readDockRows() {
  const a = arr(cmsDb.settings.dock);
  a.forEach((it, i) => {
    if ($("dockImg_" + i)) {
      it.name = $("dockName_" + i).value.trim();
      it.img = $("dockImg_" + i).value.trim();
      it.url = $("dockUrl_" + i).value.trim();
      delete it.icon;
      delete it.bg;
    }
  });
  return a;
}
function addDockIcon() {
  const a = readDockRows();
  a.push({ name: "", img: "", url: "" });
  cmsDb.settings.dock = a;
  renderDockRows();
}
function removeDockIcon(i) {
  const a = readDockRows();
  a.splice(i, 1);
  cmsDb.settings.dock = a;
  renderDockRows();
}
async function saveDock() {
  const a = readDockRows().filter(it => /^https?:\/\//i.test(it.img || ""));
  cmsDb.settings.dock = a;
  try {
    await saveCmsDb({ settings: { dock: a } });
    toast("Đã lưu Icon Dock (" + a.length + " icon tùy chỉnh)");
    logEvent("ok", "Lưu cấu hình", "Icon Dock");
    renderDockRows();
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}
async function saveQrExpireSeconds() {
  const val = Math.max(5, Math.min(3600, parseInt($("qrExpireSecondsInp")?.value) || 30));
  cmsDb.settings = cmsDb.settings || {};
  cmsDb.settings.qrExpireSeconds = val;
  if ($("qrExpireSecondsInp")) $("qrExpireSecondsInp").value = val;
  try {
    await saveCmsDb({ settings: { qrExpireSeconds: val } });
    toast(`Đã lưu thời gian tự hủy mã QR: ${val} giây!`);
    logEvent("ok", "Lưu cấu hình", `Thời gian tự hủy QR: ${val}s`);
  } catch (e) {
    toast("Lỗi lưu thời gian QR: " + e.message, "err");
  }
}
async function saveEmailVerifyTtl() {
  const raw = parseInt($("emailVerifyTtlSecondsInp")?.value || $("emailVerifyTtlHoursInp")?.value);
  if (!raw || raw < 1) {
    return toast("Vui lòng nhập thời gian hiệu lực là số nguyên dương (>= 1 giây)", "warn");
  }
  const val = Math.max(1, Math.min(31536000, raw));
  cmsDb.settings = cmsDb.settings || {};
  cmsDb.settings.emailVerifyTtlSeconds = val;
  cmsDb.settings.emailVerifyTtlHours = Math.round(val / 3600);
  if ($("emailVerifyTtlSecondsInp")) $("emailVerifyTtlSecondsInp").value = val;
  try {
    await saveCmsDb({
      settings: {
        emailVerifyTtlSeconds: val,
        emailVerifyTtlHours: cmsDb.settings.emailVerifyTtlHours
      }
    });
    toast(`Đã lưu thời gian hiệu lực xác minh email: ${val} giây!`);
  } catch (e) {
    toast("Lỗi lưu thời gian hiệu lực: " + e.message, "err");
  }
}
window.saveEmailVerifyTtl = saveEmailVerifyTtl;
function switchWebAdminTab(tab, fromHistory = false) {
  curWebSubTab = tab;
  saveAdminSubTab("t-settings_web", tab);
  if (tab === "footer" || tab === "faq") {
    switchSettingsTab("faqfooter", fromHistory);
    return;
  }
  switchSettingsTab("webadmin", fromHistory);
}
window.switchWebAdminTab = switchWebAdminTab;

function updateFooterDisplayBadge(showFull) {
  const badge = $("footerDisplayStatusBadge");
  if (!badge) return;
  const on = showFull !== false;
  badge.textContent = on ? "BẬT" : "TẮT";
  badge.className = on
    ? "text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700"
    : "text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600";
}

function hydrateFooterDisplayToggleUI() {
  const showFull = cmsDb?.footer?.showFullFooter !== false;
  const chk = $("toggleShowFullFooter");
  if (chk) chk.checked = showFull;
  updateFooterDisplayBadge(showFull);
}

async function saveFooterDisplayToggle() {
  const showFull = !!$("toggleShowFullFooter")?.checked;
  cmsDb.footer = cmsDb.footer && typeof cmsDb.footer === "object" ? cmsDb.footer : {};
  cmsDb.footer.showFullFooter = showFull;
  updateFooterDisplayBadge(showFull);
  try {
    await saveCmsDb({ footer: { showFullFooter: showFull } });
    toast(showFull ? "Đã BẬT hiển thị Footer đầy đủ trên Trang chủ!" : "Đã TẮT Footer đầy đủ (chỉ giữ 4 nút hỗ trợ & bản quyền)!");
    logEvent("ok", "Footer", showFull ? "Bật Footer đầy đủ trên Index" : "Thu gọn Footer trên Index");
  } catch (e) {
    toast("Lỗi lưu hiển thị Footer: " + e.message, "err");
  }
}

function updateOneClickImportBadge(enabled) {
  const badge = $("oneClickImportStatusBadge");
  if (!badge) return;
  const on = enabled !== false;
  badge.textContent = on ? "BẬT" : "TẮT";
  badge.className = on
    ? "text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700"
    : "text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600";
}

function hydrateOneClickImportToggleUI() {
  const enabled = cmsDb?.settings?.oneClickImportEnabled !== false;
  const chk = $("toggleOneClickImport");
  if (chk) chk.checked = enabled;
  updateOneClickImportBadge(enabled);
}

async function saveOneClickImportToggle() {
  const enabled = !!$("toggleOneClickImport")?.checked;
  cmsDb.settings = cmsDb.settings && typeof cmsDb.settings === "object" ? cmsDb.settings : {};
  cmsDb.settings.oneClickImportEnabled = enabled;
  updateOneClickImportBadge(enabled);
  try {
    await saveCmsDb({ settings: { oneClickImportEnabled: enabled } });
    toast(enabled ? "Đã BẬT hiển thị nút Nhập 1 chạm ở Portal!" : "Đã TẮT hiển thị nút Nhập 1 chạm ở Portal!");
    logEvent("ok", "Portal 1-Click", enabled ? "Bật hiển thị Nhập 1 chạm" : "Tắt hiển thị Nhập 1 chạm");
  } catch (e) {
    toast("Lỗi lưu chế độ Nhập 1 chạm: " + e.message, "err");
  }
}

function syncBlurHiddenInputHint(showInputEnabled) {
  const hint = $("blurHiddenInputHint");
  if (!hint) return;
  if (showInputEnabled) {
    hint.className = "text-[11px] font-semibold px-3 py-2 rounded-xl border bg-emerald-50/70 border-emerald-200 text-emerald-800 leading-snug";
    hint.innerHTML = `<i class="fas fa-circle-check mr-1"></i>Hiện ô text Link Sub đang <b>BẬT</b>: cả <b>Làm mờ</b>, <b>Bảo trì</b> và <b>Kiểm tra Email</b> đều áp dụng đầy đủ trên Portal.`;
  } else {
    hint.className = "text-[11px] font-semibold px-3 py-2 rounded-xl border bg-amber-50/70 border-amber-200 text-amber-800 leading-snug";
    hint.innerHTML = `<i class="fas fa-circle-info mr-1"></i>Hiện ô text Link Sub đang <b>TẮT</b> (mặc định): nút Copy / Lấy QR / Nhập 1 chạm không bị làm mờ thị giác; chỉ <b>Bảo trì</b> và <b>Kiểm tra Email</b> tác động trực tiếp lên các nút này.`;
  }
}

function updateShowSubLinkInputBadge(enabled) {
  const badge = $("showSubLinkInputBadge");
  const on = enabled === true;
  if (badge) {
    badge.textContent = on ? "BẬT" : "TẮT";
    badge.className = on
      ? "text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700"
      : "text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600";
  }
  syncBlurHiddenInputHint(on);
}

function hydrateShowSubLinkInputToggleUI() {
  const enabled = cmsDb?.settings?.showSubLinkInput === true;
  const chk = $("toggleShowSubLinkInput");
  if (chk) chk.checked = enabled;
  updateShowSubLinkInputBadge(enabled);
}

async function saveShowSubLinkInputToggle() {
  const enabled = !!$("toggleShowSubLinkInput")?.checked;
  cmsDb.settings = cmsDb.settings && typeof cmsDb.settings === "object" ? cmsDb.settings : {};
  cmsDb.settings.showSubLinkInput = enabled;
  updateShowSubLinkInputBadge(enabled);
  try {
    await saveCmsDb({ settings: { showSubLinkInput: enabled } });
    toast(enabled ? "Đã BẬT hiển thị ô text Link Sub ở Portal!" : "Đã TẮT ô text Link Sub ở Portal (chỉ hiện nút thao tác)!");
    logEvent("ok", "Portal Link Box", enabled ? "Bật ô text Link Sub" : "Ẩn ô text Link Sub");
  } catch (e) {
    toast("Lỗi lưu hiển thị ô Link Sub: " + e.message, "err");
  }
}

function updateCollapseSubSlotsUI() {
  const enabled = !!$("toggleCollapseSubSlots")?.checked;
  const badge = $("collapseSubSlotsBadge");
  if (badge) {
    badge.textContent = enabled ? "BẬT" : "TẮT";
    badge.className = enabled
      ? "text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700"
      : "text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600";
  }
  const wrap = $("collapseSlotChecksWrap");
  if (wrap) wrap.classList.toggle("opacity-60", !enabled);
}

function hydrateCollapseSubSlotsUI() {
  const s = (cmsDb && cmsDb.settings) || {};
  const enabled = s.collapseSubSlots === true;
  const rawList = Array.isArray(s.collapsedSubSlotList) ? s.collapsedSubSlotList.map(Number) : [2, 3];
  const chkMain = $("toggleCollapseSubSlots");
  if (chkMain) chkMain.checked = enabled;
  [1, 2, 3].forEach(i => {
    const el = $("chkCollapseSlot" + i);
    if (el) el.checked = rawList.includes(i);
  });
  updateCollapseSubSlotsUI();
}

async function saveCollapseSubSlotsSetting() {
  const enabled = !!$("toggleCollapseSubSlots")?.checked;
  const picked = [1, 2, 3].filter(i => !!$("chkCollapseSlot" + i)?.checked);
  if (enabled && picked.length >= 3) {
    return toast("Vui lòng chừa ít nhất 1 mục Subscription URL hiển thị chính (tối đa chọn thu gọn 2 mục)!", "warn");
  }
  cmsDb.settings = cmsDb.settings && typeof cmsDb.settings === "object" ? cmsDb.settings : {};
  cmsDb.settings.collapseSubSlots = enabled;
  cmsDb.settings.collapsedSubSlotList = picked;
  updateCollapseSubSlotsUI();
  try {
    await saveCmsDb({ settings: { collapseSubSlots: enabled, collapsedSubSlotList: picked } });
    toast(enabled && picked.length
      ? `Đã BẬT thu gọn Subscription URL #${picked.join(", #")} vào nút mũi tên!`
      : "Đã lưu chế độ hiển thị đầy đủ các mục Subscription URL!");
    logEvent("ok", "Portal Collapse Slots", enabled ? `Thu gọn #${picked.join(", #")}` : "Hiển thị đủ 3 slot");
  } catch (e) {
    toast("Lỗi lưu chế độ thu gọn slot: " + e.message, "err");
  }
}

function loadWebAdminUI() {
  hydrateTopNoticeForm();
  hydrateFooterDisplayToggleUI();
  hydrateOneClickImportToggleUI();
  hydrateShowSubLinkInputToggleUI();
  hydrateCollapseSubSlotsUI();
  const s = (cmsDb && cmsDb.settings) || {};
  if ($("qrExpireSecondsInp")) $("qrExpireSecondsInp").value = Number(s.qrExpireSeconds) || 30;
  const ttlSec = s.emailVerifyTtlSeconds !== undefined ? Number(s.emailVerifyTtlSeconds) : (Number(s.emailVerifyTtlHours) ? Number(s.emailVerifyTtlHours) * 3600 : 259200);
  if ($("emailVerifyTtlSecondsInp")) $("emailVerifyTtlSecondsInp").value = ttlSec;
  if ($("emailVerifyTtlHoursInp")) $("emailVerifyTtlHoursInp").value = Math.round(ttlSec / 3600);
  renderBlurRows();
  renderVerifyRows();
  renderRouteRows();
  renderDockRows();
}

function loadSettingsUI() {
  const s = (cmsDb && cmsDb.settings) || {};
  hydrateTopNoticeForm();
  hydrateFooterDisplayToggleUI();
  hydrateOneClickImportToggleUI();
  hydrateShowSubLinkInputToggleUI();
  hydrateCollapseSubSlotsUI();
  loadFuncSettingsUI();
  renderRouteRows();
  renderBlurRows();
  renderVerifyRows();
  renderDockRows();
  renderMailProvCards();
  renderFaqAdmin();
  loadFooterConfigUI();
  if ($("qrExpireSecondsInp")) $("qrExpireSecondsInp").value = Number(s.qrExpireSeconds) || 30;
  const rr = document.querySelector(`input[name=emailRoleRad][value=${s.emailRole==="master"?"master":"slave"}]`);
  if (rr) rr.checked = true;
  if ($("toggleAutoMail")) $("toggleAutoMail").checked = !!s.autoMailEnabled;
  if ($("toggleAutoMigrate")) $("toggleAutoMigrate").checked = s.autoMigrateNode !== false;
  if ($("toggleLockExpiry")) $("toggleLockExpiry").checked = !!s.lockExpiry;
  if ($("toggleTgOrderAlert")) $("toggleTgOrderAlert").checked = s.tgOrderAlert !== false;
  const defField = ["info1", "info2", "info3"].includes(s.telegramOrderLinkField) ? s.telegramOrderLinkField : (getMe ? getMe().field : "info1");
  document.querySelectorAll('input[name="tgOrderLinkFieldRadio"]').forEach(r => {
    r.checked = (r.value === defField);
  });
  const savedLbl = $("tgOrderNotifySavedFieldText");
  if (savedLbl) {
    savedLbl.innerHTML = s.telegramOrderLinkField ? `Nguồn Link Sub đã lưu: <span class="text-emerald-700 font-mono font-black">${esc(s.telegramOrderLinkField)}</span>` : `Nguồn Link Sub mặc định: <span class="text-indigo-600 font-mono font-bold">${esc(defField)} (Bấm Lưu cấu hình để chốt)</span>`;
  }
  const selDomain = $("tgOrderPortalDomainSelect");
  if (selDomain) {
    const curDomain = s.telegramOrderPortalDomain || PDS[myWebIndex || 3] || "https://vpntrinhhg3.pages.dev";
    selDomain.value = ["https://vpntrinhhg.pages.dev", "https://vpntrinhhg2.pages.dev", "https://vpntrinhhg3.pages.dev"].includes(curDomain) ? curDomain : "https://vpntrinhhg3.pages.dev";
  }
  updateOrderTogglesUI();
  paintTimeUI();
  initAdminNotifyUI();
}
async function saveEmailPerm() {
  const s = cmsDb.settings;
  s.emailRole = document.querySelector("input[name=emailRoleRad]:checked")?.value || "slave";
  s.autoMailEnabled = $("toggleAutoMail").checked;
  if (s.autoMailEnabled && s.emailRole !== "master") {
    s.autoMailEnabled = false;
    $("toggleAutoMail").checked = false;
    toast("Slave không gửi mail — đã tắt Auto Mail", "warn");
  }
  try {
    await saveCmsDb({
      settings: { emailRole: s.emailRole, autoMailEnabled: s.autoMailEnabled }
    });
    const be = await aj("/api/cms"), bs = (be && be.settings) || {};
    if (bs.emailRole !== s.emailRole || !!bs.autoMailEnabled !== !!s.autoMailEnabled) toast("Backend chưa nhận đúng cấu hình — thử lưu lại", "err");
    else toast("Đã lưu — Worker xác nhận: " + (s.emailRole === "master" ? "Master" : "Slave"));
    logEvent("ok", "Lưu cấu hình", "Quyền Email: " + s.emailRole + " · auto nhắc hạn " + (s.autoMailEnabled ? "bật" : "tắt"));
    loadStatus();
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}

// ===================== THÔNG BÁO MAIL ADMIN TỪ INDEX =====================
function initAdminNotifyUI() {
  const s = (cmsDb && cmsDb.settings) || {};
  const role = s.adminNotifyRole || "master";
  const rr = document.querySelector(`input[name=adminNotifyRoleRad][value=${role==="slave"?"slave":"master"}]`);
  if (rr) rr.checked = true;
  const ev = s.adminNotifyEvents || { new: true, renew: true, upgrade: true, data: true };
  ["new", "renew", "upgrade", "data"].forEach(k => {
    const el = $("an-" + k);
    if (el) el.checked = (ev[k] !== false);
  });
  updateAdminNotifyStatusUI();
}

function updateAdminNotifyStatusUI() {
  const role = document.querySelector("input[name=adminNotifyRoleRad]:checked")?.value || "master";
  const badge = $("adminNotifyRoleBadge");
  const be = $("beAdminNotify");
  const wrap = $("adminNotifyCheckboxes");
  if (role === "master") {
    if (badge) {
      badge.textContent = "Master";
      badge.className = "text-[10px] px-2 py-0.5 rounded font-black bg-indigo-50 text-indigo-600";
    }
    if (wrap) wrap.style.opacity = "0.5";
    if (be) be.innerHTML = '<i class="fas fa-server mr-1"></i>Backend đang áp dụng: <b>Master</b> (Báo tất cả: Đơn mới, Gia hạn, Nâng gói, Tra cứu)';
  } else {
    if (badge) {
      badge.textContent = "Slave";
      badge.className = "text-[10px] px-2 py-0.5 rounded font-black bg-amber-50 text-amber-700";
    }
    if (wrap) wrap.style.opacity = "1";
    const ev = ["new", "renew", "upgrade", "data"].filter(k => $(`an-${k}`)?.checked);
    const evNames = {
      new: "Đơn mới",
      renew: "Gia hạn",
      upgrade: "Nâng gói",
      data: "Tra cứu"
    };
    const listTxt = ev.length ? ev.map(k => evNames[k]).join(", ") : "Tắt sạch (Không báo gì)";
    if (be) be.innerHTML = `<i class="fas fa-server mr-1"></i>Backend đang áp dụng: <b>Slave</b> · Chỉ báo: <b class="text-indigo-600">${listTxt}</b>`;
  }
}

async function saveAdminNotifyPerm() {
  const role = document.querySelector("input[name=adminNotifyRoleRad]:checked")?.value || "master";
  const events = {
    new: !!$("an-new")?.checked,
    renew: !!$("an-renew")?.checked,
    upgrade: !!$("an-upgrade")?.checked,
    data: !!$("an-data")?.checked
  };
  cmsDb.settings = cmsDb.settings || {};
  cmsDb.settings.adminNotifyRole = role;
  cmsDb.settings.adminNotifyEvents = events;
  try {
    await saveCmsDb({ settings: { adminNotifyRole: role, adminNotifyEvents: events } });
    updateAdminNotifyStatusUI();
    toast("Đã lưu cấu hình Báo Mail Admin: " + (role === "master" ? "Master" : "Slave"));
    logEvent("ok", "Lưu cấu hình", `Báo Mail Admin: ${role.toUpperCase()}`);
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}
async function saveCronCfg() {
  cmsDb.settings.autoMigrateNode = $("toggleAutoMigrate").checked;
  try {
    await saveCmsDb({ settings: { autoMigrateNode: cmsDb.settings.autoMigrateNode } });
    toast("Đã lưu cấu hình Cron");
    logEvent("ok", "Lưu cấu hình", "Auto Migrate " + (cmsDb.settings.autoMigrateNode ? "bật" : "tắt"));
    loadStatus();
  } catch (e) {
    toast("Lỗi lưu: " + e.message, "err");
  }
}
async function runCronNow() {
  toast("Đang chạy Cron...");
  const s = cmsDb.settings || {};
  try {
    const j = await aj("/api/admin/cron", {
      method: "POST",
      body: {
        force: true,
        simMode: !!s.simMode,
        simOffset: Number(s.simOffset) || 0
      }
    });
    const d = j.details || {};
    toast(`Xong: khóa ${d.locked||0} · luân chuyển ${d.migrated||0} · xóa node ${d.delNodes||0} · mail ${d.mails||0}`);
    loadStatus();
    fetchAll();
  } catch (e) {
    toast("Lỗi: " + e.message, "err");
  }
}
const yn = (v, okTxt, noTxt) => v ? `<b class="text-emerald-700">${okTxt}</b>` : `<b class="text-red-600">${noTxt}</b>`;
async function loadStatus() {
  if (!TOKEN) return;
  let j;
  try {
    j = await aj("/api/admin/status");
  } catch (e) {
    const tgBadge = $("tgOrderNotifyEnvBadge");
    if (tgBadge) {
      tgBadge.className = "text-[10px] font-black px-2.5 py-1 rounded-full bg-red-100 text-red-700 border border-red-200";
      tgBadge.innerHTML = `<i class="fas fa-triangle-exclamation mr-1"></i>Lỗi kết nối Worker (${esc(e.message || "500")})`;
    }
    const cb = $("cronBox");
    if (cb) {
      cb.className = "text-xs rounded-xl border p-3 bg-red-50 border-red-200 text-red-700";
      cb.innerHTML = `<div><i class="fas fa-triangle-exclamation mr-1"></i><b>Lỗi tải trạng thái Cron:</b> ${esc(e.message || "Không thể kết nối Worker")}</div>`;
    }
    const sb = $("statusBox");
    if (sb) {
      sb.className = "text-xs rounded-xl border p-3 bg-red-50 border-red-200 text-red-700";
      sb.innerHTML = `<div><i class="fas fa-circle-xmark text-red-600 mr-1"></i><b>Lỗi kết nối Worker:</b> ${esc(e.message || "HTTP 500")}</div>`;
    }
    return;
  }
  const prevWebIndex = myWebIndex;
  if (j.web) {
    myWebIndex = j.web;
    if (PDS[j.web]) PD = PDS[j.web];
    if (prevWebIndex !== myWebIndex) {
      renderCheckTab();
      renderScanTab();
      renderOrd();
    }
  }
  let bs = {};
  try {
    const be = await aj("/api/cms");
    bs = (be && be.settings) || {};
  } catch (e) {
    console.warn("[loadStatus] /api/cms:", e && e.message || e);
  }
  const tgBadge = $("tgOrderNotifyEnvBadge");
  if (tgBadge) {
    if (j.hasTgOrderBot) {
      tgBadge.className = "text-[10px] font-black px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200";
      tgBadge.innerHTML = '<i class="fas fa-check-circle mr-1"></i>Đã cấu hình Bot & Chat ID';
    } else {
      tgBadge.className = "text-[10px] font-black px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200";
      tgBadge.innerHTML = '<i class="fas fa-triangle-exclamation mr-1"></i>Chưa cấu hình TELEGRAM_ORDER_BOT_TOKEN / CHAT_ID';
    }
  }
  const c = j.cron, age = c ? nowMs() - c.ts : null, ok = c && age < 90 * 60000, cb = $("cronBox"), sb = $("statusBox");
  if (cb) {
    cb.className = "text-xs rounded-xl border p-3 space-y-1 " + (ok ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-700");
    cb.innerHTML = c ? `<div><i class="fas ${ok?"fa-circle-check":"fa-triangle-exclamation"} mr-1"></i><b>Lần chạy cuối:</b> ${fmtBank(c.ts)} (${Math.round(age/60000)} phút trước)${c.sim?" · GIỜ TÙY CHỈNH":""}</div><div class="grid grid-cols-2 gap-x-3"><div>Khóa link: <b>${c.locked||0}</b></div><div>Luân chuyển node: <b>${c.migrated||0}</b></div><div>Xóa node rỗng: <b>${c.delNodes||0}</b></div><div>Mail nhắc hạn: <b>${c.mails||0}</b></div><div>Dọn "Đã xóa": <b>${c.deadDel||0}</b></div><div>Thử lại D1: <b>${c.d1Retry||0}</b></div></div><div>Auto Migrate (backend): ${yn(bs.autoMigrateNode!==false,"BẬT","TẮT")} · chu kỳ 15 phút</div>` : `<div><i class="fas fa-triangle-exclamation mr-1"></i><b>Cron CHƯA từng chạy</b> — kiểm tra Cron Trigger của Worker (*/15 * * * *)</div>`;
  }
  if (sb) {
    const good = j.d1 && j.hasPassword && j.hasSecret2;
    sb.className = "text-xs rounded-xl border p-3 space-y-1 " + (good ? "bg-emerald-50 border-emerald-200 text-slate-700" : "bg-amber-50 border-amber-200 text-slate-700");
    sb.innerHTML = `<div><i class="fas ${j.d1?"fa-circle-check text-emerald-600":"fa-circle-xmark text-red-600"} mr-1"></i><b>D1:</b> ${j.d1?'<b class="text-emerald-700">Connected</b>':`<b class="text-red-600">Disconnected</b> <span class="text-[10px]">(${esc(j.d1Error||"lỗi")})</span>`}</div><div><b>Web số:</b> ${esc(j.web)}</div><div><b>ADMIN_PASSWORD:</b> ${yn(j.hasPassword,"Có","Không")}</div><div><b>WEB_API_SECRET2:</b> ${yn(j.hasSecret2,"Có","Không")}</div>`;
  }
  const be = $("beEmail");
  if (be) be.innerHTML = `<i class="fas fa-server mr-1"></i>Backend đang áp dụng: <b>${bs.emailRole==="master"?"Master (gửi)":"Slave (tắt)"}</b> · nhắc hết hạn tự động: <b>${bs.autoMailEnabled&&bs.emailRole==="master"?"Bật (19:00 VN, D-2 / D-1)":"Tắt"}</b>`;
}

// ---- System Quota: chỉ hiển thị dữ liệu thật do Worker lấy được; nguồn không cung cấp thì báo rõ, không giả số
const QL = {
  kvW: 1000,
  kvR: 100000,
  kvD: 1000,
  wReq: 100000,
  d1R: 5e6,
  d1W: 1e5
};
function qBar(used, total, label, unit, reset) {
  const pct = total ? Math.min(100, Math.round(used / total * 100)) : 0, rem = Math.max(0, total - used), c = pct >= 90 ? ["red", "text-red-600", "bg-red-500"] : pct >= 80 ? ["amber", "text-amber-600", "bg-amber-500"] : ["emerald", "text-emerald-600", "bg-emerald-500"];
  return `<div><div class="flex justify-between text-[11px] font-bold mb-1"><span class="text-slate-600">${label}</span><span class="${c[1]}">${pct}%</span></div><div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${c[2]} rounded-full" style="width:${pct}%"></div></div><div class="text-[10px] text-slate-500 mt-1">Đã dùng <b>${Number(used).toLocaleString("en-US")}</b> / ${Number(total).toLocaleString("en-US")} ${unit} · còn <b>${rem.toLocaleString("en-US")}</b>${reset?" · reset sau ~"+reset:""}</div></div>`;
}
const MAIL_PROV_META = {
  google: {
    name: "Google Apps Script",
    sub: "Gửi qua Gmail — miễn phí",
    logo: '<svg viewBox="0 0 48 48" class="w-7 h-7 shrink-0"><path fill="#4285F4" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13 17.7 9.5 24 9.5z"/><path fill="#34A853" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.6c-.5 2.9-2.2 5.4-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 19.3c-.5 1.5-.8 3.1-.8 4.7s.3 3.2.8 4.7l-7.9 6.1C1 31.4 0 27.8 0 24s1-7.4 2.6-10.8z"/><path fill="#EA4335" d="M24 48c6.3 0 11.9-2.1 15.9-5.6l-7.4-5.7c-2.1 1.4-4.9 2.3-8.5 2.3-6.3 0-11.6-3.5-13.5-9.3l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>'
  },
  brevo: {
    name: "Brevo",
    sub: "(Sendinblue) — 300 mail/ngày free",
    logo: '<img src="https://ps.w.org/mailin/assets/icon-256x256.png" class="w-7 h-7 shrink-0 rounded-lg shadow-sm object-contain bg-white">'
  },
  sendpulse: {
    name: "SendPulse",
    sub: "SMTP theo gói / balance",
    logo: '<svg viewBox="0 0 32 32" class="w-7 h-7 shrink-0 rounded-lg shadow-sm bg-white p-0.5"><rect width="32" height="32" rx="6" fill="#007CF0"/><path d="M7 16h3.5l2.5-6 4 13 3-9 2 4H25" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  }
};
let mailProvQuota = {}, mailProvCfg = {}, mailProvErr = {}, selectedMailProv = null;

// Thẻ hiển thị: click trực tiếp vào thẻ để chọn (sáng viền tím)
function mailProvCard(id) {
  const m = MAIL_PROV_META[id] || { name: id, sub: "", logo: "" };
  const saved = (cmsDb && cmsDb.settings && cmsDb.settings.mailProvider) || localStorage.getItem(SITE_KEY + "_mailProv") || "google";
  const active = selectedMailProv || saved;
  const isSelected = (active === id);
  const isSaved = (saved === id);
  const ready = id === "google" ? true : !!mailProvCfg[id];
  const err = mailProvErr[id];
  const q = mailProvQuota[id];

  let body = '<div class="text-[10px] text-slate-400">Bấm "Làm mới quota"</div>';
  if (!ready) {
    body = '<div class="text-[10px] text-rose-500 font-bold"><i class="fas fa-circle-exclamation mr-1"></i>Chưa cấu hình biến trên Worker</div>';
  } else if (err) {
    body = `<div class="text-[10px] text-rose-500 font-semibold">${esc(err)}</div>`;
  } else if (id === "google" && q) {
    body = `<div class="text-[11px] text-slate-600">Còn <b class="text-emerald-600">${q.remaining}</b>/${q.limit} người nhận (24h)</div>`;
  } else if (id === "brevo" && q) {
    body = `<div class="text-[11px] text-slate-600">Credits còn: <b class="text-emerald-600">${q.credits ?? "—"}</b>${q.creditsType ? " (" + esc(q.creditsType) + ")" : ""}</div>`;
  } else if (id === "sendpulse" && q) {
    const hSent = Number(q.hourSent) || 0;
    const hLimit = Number(q.hourLimit) || 50;
    const hPct = Math.min(100, Math.round(hSent / hLimit * 100));

    // Quy chuẩn đổi 3 màu cảnh báo hạn mức 1 giờ
    let hColorClass = "bg-emerald-500", hTextClass = "text-emerald-600 font-bold", alertBox = "";
    if (hSent >= 46) {
      hColorClass = "bg-red-600 animate-pulse";
      hTextClass = "text-red-600 font-black";
      alertBox = `
      <div class="mt-2.5 p-2.5 bg-red-50 border-2 border-red-500 rounded-xl text-[11px] text-red-700 leading-snug">
        <div class="font-black flex items-center gap-1 mb-1"><i class="fas fa-triangle-exclamation text-red-600"></i>CẢNH BÁO GẦN NGƯỠNG SENDPULSE!</div>
        Đã gửi <b>${hSent}/50 email</b> trong 1 giờ qua. Hệ thống sẽ tự động chuyển ngay sang <b>Brevo</b> (hoặc <b>Google Apps Script</b>) từ mốc 48/50 mail/giờ để không mất email khách.
      </div>`;
    } else if (hSent >= 35) {
      hColorClass = "bg-amber-500";
      hTextClass = "text-orange-500 font-bold";
    }

    const hourBarHtml = `
      <div class="mt-2 pt-2 border-t border-slate-100">
        <div class="flex justify-between text-[11px] mb-1">
          <span class="font-bold text-slate-700">Hạn mức 1 Giờ: <b class="${hTextClass}">${hSent} / ${hLimit} mail</b></span>
          <span class="${hTextClass}">${hPct}%</span>
        </div>
        <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full ${hColorClass} rounded-full transition-all duration-300" style="width:${hPct}%"></div>
        </div>
        <div class="text-[10px] text-slate-400 mt-1 flex justify-between">
          <span>Còn lại: <b>${Math.max(0, hLimit - hSent)}</b> mail</span>
          <span class="italic">Tự dọn sạch sau 60p</span>
        </div>
        ${alertBox}
      </div>
    `;

    if (q.monthTotal !== undefined && q.monthTotal !== null) {
      const usedMonth = q.monthLeft !== undefined && q.monthLeft !== null ? Math.max(0, q.monthTotal - q.monthLeft) : (q.totalSent || 0);
      body = `<div class="text-[11px] text-slate-600 mb-1.5 font-bold flex justify-between items-center"><span>${esc(q.tariff || "SMTP Free")}</span></div>`
        + qBar(usedMonth, q.monthTotal, "Tháng", "email", "")
        + hourBarHtml;
    } else {
      body = `<div class="text-[11px] text-slate-600">Email tháng: <b class="text-emerald-600">${q.emailsLeftFallback ?? (q.totalSent != null ? q.totalSent + " đã gửi" : "—")}</b></div>`
        + hourBarHtml;
    }
  }

  // Badge góc phải: phân biệt rõ ĐANG DÙNG (đã lưu) vs ĐANG CHỌN (chờ bấm Lưu) — sáng bình thường, không nhấp nháy
  let badgeHtml = "";
  if (isSelected && isSaved) {
    badgeHtml = '<span class="ml-auto bg-emerald-100 text-emerald-700 border border-emerald-300 text-[9px] font-black px-2 py-0.5 rounded-full whitespace-nowrap shadow-sm flex items-center gap-1"><i class="fas fa-check text-[8px]"></i>ĐANG DÙNG</span>';
  } else if (isSelected && !isSaved) {
    badgeHtml = '<span class="ml-auto bg-indigo-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full whitespace-nowrap shadow-sm flex items-center gap-1"><i class="fas fa-hand-pointer text-[8px]"></i>ĐANG CHỌN</span>';
  } else if (!isSelected && isSaved) {
    badgeHtml = '<span class="ml-auto bg-slate-100 text-slate-600 text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap">HIỆN TẠI</span>';
  } else {
    badgeHtml = '<span class="ml-auto text-slate-400 text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 whitespace-nowrap">Bấm để chọn</span>';
  }

  return `
    <div onclick="selectMailProvider('${id}')" class="cursor-pointer border-2 transition-all duration-200 ${isSelected ? "border-indigo-600 bg-indigo-100 text-indigo-700 shadow-sm" : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50"} rounded-2xl p-3 flex flex-col gap-2 select-none">
      <div class="flex items-center gap-2">
        ${m.logo}
        <div class="min-w-0 flex-1">
          <div class="font-extrabold text-xs text-slate-800">${m.name}</div>
          <div class="text-[10px] text-slate-500">${m.sub}</div>
        </div>
        ${badgeHtml}
      </div>
      <div class="min-h-[32px] pt-1">
        ${body}
      </div>
    </div>
  `;
}

// Bấm vào thẻ: cập nhật lựa chọn tạm thời
function selectMailProvider(id) {
  selectedMailProv = id;
  renderMailProvCards();
}
const pickMailProvider = selectMailProvider; // Giữ alias dự phòng

// Bấm nút "LƯU CẤU HÌNH NHÀ CUNG CẤP MAIL" phía dưới
async function saveMailProvider() {
  const saved = (cmsDb && cmsDb.settings && cmsDb.settings.mailProvider) || localStorage.getItem(SITE_KEY + "_mailProv") || "google";
  const target = selectedMailProv || saved;

  if (!cmsDb.settings) cmsDb.settings = {};
  cmsDb.settings.mailProvider = target;
  localStorage.setItem(SITE_KEY + "_mailProv", target);

  const btn = $("btnSaveMailProv");
  const origText = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i>ĐANG LƯU...';
  }

  try {
    await saveCmsDb({ settings: { mailProvider: target } });
    selectedMailProv = null;
    const shortName = ({
      google: "Google app script",
      brevo: "Brevo",
      sendpulse: "Sendpulse"
    })[target] || target;
    toast("Đã lưu nhà cung cấp gửi mail: " + shortName);
    logEvent("ok", "Lưu cấu hình", "Nhà cung cấp mail: " + target);
    renderMailProvCards();
  } catch (e) {
    toast("Lỗi lưu cấu hình: " + e.message, "err");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origText;
    }
  }
}

function renderMailProvCards() {
  if (cmsDb && cmsDb.settings && cmsDb.settings.mailProvider) {
    localStorage.setItem(SITE_KEY + "_mailProv", cmsDb.settings.mailProvider);
  }

  const el = $("mailProvCards");
  if (el) el.innerHTML = ["google", "brevo", "sendpulse"].map(mailProvCard).join("");

  const saved = (cmsDb && cmsDb.settings && cmsDb.settings.mailProvider) || localStorage.getItem(SITE_KEY + "_mailProv") || "google";
  const active = selectedMailProv || saved;
  const btn = $("btnSaveMailProv");
  if (btn) {
    const shortName = ({
      google: "Google app script",
      brevo: "Brevo",
      sendpulse: "Sendpulse"
    })[active] || active;
    btn.className = "w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 rounded-xl text-xs shadow-md transition active:scale-95 mt-2 flex items-center justify-center gap-1.5";
    btn.innerHTML = `<i class="fas fa-floppy-disk mr-1.5"></i>Lưu cấu hình: ${shortName}`;
  }
}
async function loadQuota() {
  const el = $("quotaBody");
  if (!el) return;
  try {
    const j = await aj("/api/admin/quota", { soft: true });
    mailProvCfg = (j && j.cfg) || {};
    mailProvErr = (j && j.err) || {};
    mailProvQuota = {
      google: j && j.mail,
      brevo: j && j.brevo,
      sendpulse: j && j.sendpulse
    };
    renderMailProvCards();
    if (!j || !j.ok) {
      el.innerHTML = '<div class="text-red-500 font-bold lg:col-span-2">Không lấy được quota (Worker chưa có CF_API_TOKEN / CF_ACCOUNT_ID hoặc endpoint lỗi)</div>';
      return;
    }
    const h = j.nextReset ? Math.max(0, Math.round((j.nextReset - Date.now()) / 36e5)) : null, rs = h !== null ? h + " giờ" : "";
    const err = (k, t) => box(t, `<div class="text-[11px] text-slate-500">Không lấy được số liệu thật: <span class="text-red-500">${esc(j.err&&j.err[k]||"Worker chưa cấu hình nguồn này")}</span></div>`);
    let html = "";

    // Thẻ Quota Supabase (Hiển thị đầy đủ cả 2 Cơ chế)
    if (j.supabase && j.supabase.rpc) {
      const s = j.supabase.rpc;
      const mgmt = j.supabase.mgmt || null;
      const hasMgmt = !!j.supabase.hasMgmt;
      const mgmtError = j.supabase.mgmtError || "";
      const usedBytes = s.db_size_bytes || 0;
      const limitBytes = s.db_limit_bytes || 524288000;
      const pct = Math.min(100, Math.round(usedBytes / limitBytes * 10000) / 100);

      let mgmtSectionHtml = "";
      if (hasMgmt && mgmt) {
        const reqs = mgmt.requests || {};
        const reqTotal = Number.isFinite(Number(reqs.total))
          ? Number(reqs.total).toLocaleString("en-US")
          : (Number.isFinite(Number(reqs.totalCount)) ? Number(reqs.totalCount).toLocaleString("en-US") : "—");
        const hasRest = reqs.rest !== undefined && Number.isFinite(Number(reqs.rest));
        const restTotal = hasRest ? Number(reqs.rest).toLocaleString("en-US") : "—";
        const winLabel = esc(reqs.window || "7d");
        mgmtSectionHtml = hasRest
          ? `
        <div class="grid grid-cols-2 gap-2 text-center">
          <div class="bg-slate-50 p-2 rounded-xl border border-slate-100">
            <div class="text-sm font-black text-indigo-600">${esc(reqTotal)}</div>
            <div class="text-[10px] text-slate-400 font-bold">Tổng API Requests (${winLabel})</div>
          </div>
          <div class="bg-slate-50 p-2 rounded-xl border border-slate-100">
            <div class="text-sm font-black text-slate-700">${esc(restTotal)}</div>
            <div class="text-[10px] text-slate-400 font-bold">REST DB Requests (${winLabel})</div>
          </div>
        </div>
      `
          : `
        <div class="bg-slate-50 p-2 rounded-xl border border-slate-100 text-center">
          <div class="text-sm font-black text-indigo-600">${esc(reqTotal)}</div>
          <div class="text-[10px] text-slate-400 font-bold">Số lượt API Requests (${winLabel})</div>
        </div>
      `;
      } else if (hasMgmt) {
        mgmtSectionHtml = `
        <div class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
          Không lấy được số liệu Management API${mgmtError ? `: <b>${esc(mgmtError)}</b>` : " (kiểm tra SUPABASE_MGMT_TOKEN / scope analytics_read)"}
        </div>
      `;
      } else {
        mgmtSectionHtml = `
        <div class="text-[11px] text-amber-700 italic bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
          (Chưa cấu hình SUPABASE_MGMT_TOKEN trên Worker Secret)
        </div>
      `;
      }

      html += box("Supabase Database (ALL_ORDERS)", `
      <div class="space-y-3">
        <div>
          <div class="flex justify-between text-[11px] font-bold mb-1">
            <span class="text-slate-700">Dung lượng Database thật (Cơ chế 1)</span>
            <span class="text-emerald-600 font-black">${pct}%</span>
          </div>
          <div class="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full" style="width: ${Math.max(1, pct)}%"></div>
          </div>
          <div class="text-[10px] text-slate-500 mt-1 flex justify-between">
            <span>Đã dùng: <b>${s.db_size_pretty || "—"}</b> / 500 MB</span>
            <span>Kho thật: <b>${s.orders_count || 0}</b> đơn · Kho test: <b>${s.test_orders_count || 0}</b> đơn</span>
          </div>
        </div>
        <div class="border-t border-slate-100 pt-2 text-[11px] text-slate-600">
          <div class="font-bold text-slate-700 mb-1.5">Hạ tầng Supabase (Cơ chế 2 - Management API):</div>
          ${mgmtSectionHtml}
        </div>
      </div>
    `);
    } else {
      html += err("supabase", "Supabase Database (ALL_ORDERS)");
    }

    html += j.kv ? box("Cloudflare KV (chỉ web này, hôm nay)", qBar(j.kv.write || 0, QL.kvW, "Write", "lượt ghi", rs) + `<div class="h-2"></div>` + qBar(j.kv.read || 0, QL.kvR, "Read", "lượt đọc", rs) + `<div class="h-2"></div>` + qBar(j.kv.delete || 0, QL.kvD, "Delete", "lượt xóa", rs) + `<div class="text-[10px] text-slate-400 mt-2">Tổng = giới hạn gói Free của Cloudflare.</div>`) : err("kv", "Cloudflare KV");
    html += j.worker ? box("Cloudflare Worker (hôm nay)", qBar(j.worker.requests || 0, QL.wReq, "Requests", "requests", rs) + `<div class="grid grid-cols-2 gap-2 text-center mt-3"><div><div class="text-lg font-black text-red-500">${(j.worker.errors||0).toLocaleString("en-US")}</div><div class="text-[10px] text-slate-400 font-bold">Errors</div></div><div><div class="text-lg font-black text-slate-600">${(j.worker.subrequests||0).toLocaleString("en-US")}</div><div class="text-[10px] text-slate-400 font-bold">Subrequests</div></div></div>`) : err("worker", "Cloudflare Worker");
    html += j.d1 ? box("D1 Database (hôm nay)", qBar(j.d1.rowsRead || 0, QL.d1R, "Rows read", "rows", rs) + `<div class="h-2"></div>` + qBar(j.d1.rowsWritten || 0, QL.d1W, "Rows written", "rows", rs)) : err("d1", "D1 Database");
    el.innerHTML = html;
  } catch (e) {
    el.innerHTML = `<span class="text-red-600 lg:col-span-2">Lỗi tải quota: ${esc(e.message)}</span>`;
  }
}

// ---- nhật ký hợp nhất
async function loadLogs() {
  try {
    logsData = await aj("/api/admin/logs");
    renderLogs();
  } catch (e) {
    console.warn("[loadLogs]", e && e.message || e);
  }
}
function renderLogs() {
  const now = nowMs(), sevenDays = 7 * 864e5;
  const rows = [...arr(logsData.worker).map(x => ({
    ts: x.ts,
    lvl: x.lvl,
    src: x.src,
    act: x.act,
    msg: x.msg,
    ref: x.ref
  })), ...arr(logsData.d1).map(x => ({
    ts: parseAny(x.created_at),
    lvl: x.level || "info",
    src: "d1",
    act: fixMojibake(x.action),
    msg: fixMojibake(x.details),
    ref: x.ref
  }))]
    .filter(r => r.ts && (now - r.ts <= sevenDays))
    .sort((a, b) => b.ts - a.ts);
  const lv = $("logLvl").value, sr = $("logSrc").value, f = rows.filter(r => (!lv || r.lvl === lv) && (!sr || r.src === sr));
  $("logCount").textContent = `(${f.length}/${rows.length} dòng trong 7 ngày)`;
  const col = {
    ok: "bg-emerald-100 text-emerald-800 border border-emerald-200",
    info: "bg-blue-100 text-blue-800 border border-blue-200",
    warn: "bg-amber-100 text-amber-800 border border-amber-200",
    error: "bg-red-100 text-red-800 border border-red-200"
  }, nm = {
    ok: "Thành công",
    info: "Thông tin",
    warn: "Cảnh báo",
    error: "Lỗi"
  };
  $("logBody").innerHTML = f.length ? f.slice(0, 300).map(r => `<tr><td data-label="Thời gian" class="text-xs whitespace-nowrap text-slate-600">${fmtBank(r.ts)}</td><td data-label="Mức" class="whitespace-nowrap"><span class="${col[r.lvl]||col.info} whitespace-nowrap inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold">${nm[r.lvl]||"Thông tin"}</span></td><td data-label="Nguồn" class="text-xs font-bold text-slate-700">${esc(r.src)}</td><td data-label="Hành động" class="text-xs font-bold text-slate-800">${esc(r.act)}</td><td data-label="Chi tiết" class="text-xs text-slate-700 break-words min-w-0 md:min-w-[200px]">${esc(r.msg||"")}${r.ref?` <button type="button" class="whitespace-normal break-all text-left max-w-full font-mono text-indigo-700 font-bold underline decoration-dotted cp" onclick="cp(${q(r.ref)})">${esc(r.ref)}</button>`:""}</td></tr>`).join("") : `<tr><td colspan="5" class="text-center py-8 text-slate-600 italic">Chưa có nhật ký</td></tr>`;
}

// ---- thiết bị
function renderDev() {
  const tb = $("devBody");
  if (!devicesDb.length) {
    tb.innerHTML = `<div class="p-6 text-center text-slate-400 bg-white rounded-xl border shadow-sm font-bold">Trống</div>`;
    return;
  }
  tb.innerHTML = devicesDb.map(d => `<div class="bg-white border border-slate-200 rounded-xl p-3 shadow-sm flex items-center justify-between gap-3"><div class="min-w-0"><div class="font-mono font-bold text-xs text-indigo-600 cp truncate" onclick="cp(${q(d.id)})">${esc(d.id)}${d.id===myDev?` <span class="bg-green-100 text-green-700 px-1.5 py-0.5 rounded text-[9px] font-bold ml-1">Bạn</span>`:""}</div><div class="text-[10px] text-slate-500 truncate my-1">${esc(d.ua||"")}</div><div class="text-[11px] font-bold text-slate-400">Đăng nhập: ${fmtBank(d.ts||d.date)}</div></div><button onclick="delDev(${q(d.id)})" class="text-red-500 font-bold px-3 py-2 bg-red-50 rounded-lg text-xs hover:bg-red-500 hover:text-white shrink-0"><i class="fas fa-trash"></i></button></div>`).join("");
}
async function delDev(id) {
  devicesDb = devicesDb.filter(x => x.id !== id);
  renderDev();
  try {
    await aj("/api/devices", { method: "POST", body: devicesDb });
    if (id === myDev) doLogout();
    else toast("Đã xóa");
  } catch (e) {
    if (e && e.message !== "401") toast("Lỗi xóa thiết bị: " + (e.message || e), "err");
  }
}

// ---- chuẩn hóa dữ liệu KV (chỉ chạy khi admin bấm; có Quét thử)
async function migrateDates(apply) {
  if (apply && !confirm("Ghi đè định dạng thời gian trong KV (đơn, link, đã xóa, thiết bị, yêu cầu dung lượng)?\nNên bấm Quét thử trước.")) return;
  if (apply) {
    toast("Đang sao lưu All Orders sang Telegram trước khi chuẩn hóa ngày...");
    await triggerTelegramBackupNow("Sao lưu trước khi Chuẩn hóa định dạng thời gian");
  }
  $("migReport").innerHTML = "Đang xử lý...";
  try {
    const j = await aj("/api/admin/migrate_dates", { method: "POST", body: { apply } });
    $("migReport").innerHTML = (apply ? '<div class="font-bold text-emerald-700 mb-1">✔ Đã áp dụng</div>' : '<div class="font-bold text-slate-700 mb-1">Kết quả quét thử (chưa ghi gì)</div>') + Object.entries(j.report).map(([k, v]) => `<div><b>${k}:</b> ${v.changed}/${v.total} bản ghi cần đổi${v.sample.length?`<div class="font-mono text-[10px] text-slate-500 pl-3">${v.sample.map(esc).join("<br>")}</div>`:""}</div>`).join("");
    if (apply) fetchAll();
  } catch (e) {
    $("migReport").innerHTML = `<span class="text-red-600">Lỗi: ${esc(e.message)}</span>`;
  }
}
async function migratePkg(apply) {
  if (apply && !confirm("Ghi đè cách lưu tên gói của các đơn trong KV? Nên bấm Quét thử trước.")) return;
  if (apply) {
    toast("Đang sao lưu All Orders sang Telegram trước khi chuẩn hóa gói...");
    await triggerTelegramBackupNow("Sao lưu trước khi Chuẩn hóa hiển thị gói");
  }
  $("pkgReport").innerHTML = "Đang xử lý...";
  try {
    const j = await aj("/api/admin/migrate_pkg", { method: "POST", body: { apply } });
    $("pkgReport").innerHTML = (apply ? '<div class="font-bold text-emerald-700 mb-1">✔ Đã áp dụng</div>' : '<div class="font-bold text-slate-700 mb-1">Kết quả quét thử (chưa ghi gì)</div>') + `<div><b>Đơn hàng:</b> ${j.changed}/${j.total} bản ghi cần đổi${j.oldPrice?` · <span class="text-orange-500 font-bold">${j.oldPrice} đơn giá cũ được giữ nguyên</span>`:""}${j.sample.length?`<div class="font-mono text-[10px] text-slate-500 pl-3">${j.sample.map(esc).join("<br>")}</div>`:""}</div>`;
    if (apply) fetchAll();
  }
  catch (e) {
    $("pkgReport").innerHTML = `<span class="text-red-600">Lỗi: ${esc(e.message)}</span>`;
  }
}

// ===================== LOGIC FULFILLMENT CONFIG & LINK TRỘN =====================
let currentFulfillmentConfig = { mapping: {}, failover_pref: "lx" };

async function loadFulfillmentConfig() {
  try {
    const res = await aj("/api/admin/fulfillment_config");
    if (res && res.config) currentFulfillmentConfig = res.config;
  } catch (e) {
    currentFulfillmentConfig = { mapping: {}, failover_pref: "lx" };
  }
  renderFulfillmentUI();
}

const FULFILL_CARD_THEMES = [
  { row: "border-l-4 border-l-indigo-500 bg-indigo-50/25", badge: "bg-indigo-100 text-indigo-700 border-indigo-200" },
  { row: "border-l-4 border-l-emerald-500 bg-emerald-50/25", badge: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  { row: "border-l-4 border-l-sky-500 bg-sky-50/25", badge: "bg-sky-100 text-sky-700 border-sky-200" },
  { row: "border-l-4 border-l-amber-500 bg-amber-50/25", badge: "bg-amber-100 text-amber-800 border-amber-200" },
  { row: "border-l-4 border-l-purple-500 bg-purple-50/25", badge: "bg-purple-100 text-purple-700 border-purple-200" },
  { row: "border-l-4 border-l-rose-500 bg-rose-50/25", badge: "bg-rose-100 text-rose-700 border-rose-200" }
];

function renderFulfillmentUI() {
  const tb = $("fulfillMappingTableBody");
  if (!tb) return;
  const pkgs = adminPkgsList && adminPkgsList.length ? adminPkgsList : getDefaultAdminPkgs();
  const map = currentFulfillmentConfig.mapping || {};

  tb.innerHTML = pkgs.map((p, idx) => {
    const curVal = map[p.id] || "";
    const timeStr = p.time === "lifetime" ? "Vĩnh viễn" : (p.time ? p.time + " Tháng" : "1 Tháng");
    const isHidden = !!p.hidden;
    const theme = FULFILL_CARD_THEMES[idx % FULFILL_CARD_THEMES.length];
    return `
      <tr class="${isHidden ? 'opacity-55 bg-slate-100 border-l-4 border-l-slate-300 cursor-not-allowed select-none' : theme.row}">
        <td data-label="Mã gói">
          <span class="inline-flex items-center px-2 py-0.5 rounded-md border font-mono font-bold text-[11px] ${isHidden ? 'bg-slate-200 text-slate-600 border-slate-300' : theme.badge}">${esc(p.id)}</span>
          ${isHidden ? '<span class="text-[10px] block text-amber-800 font-bold mt-0.5">(Đã ẩn)</span>' : ''}
        </td>
        <td data-label="Gói">
          <div class="font-bold text-slate-800 text-xs">${esc(fmtPkgOptionFormat(p))}</div>
        </td>
        <td data-label="Thời hạn" class="text-xs font-semibold text-slate-700">${timeStr}</td>
        <td data-label="Nguồn cấp tự động" class="fulfill-select-cell">
          <!-- v1 — 2026-11-06 20:15 (UTC+7) — Bổ sung tùy chọn nguồn mở rộng Custom V7/V8 trong Fulfillment Mapping -->
          <select id="sel_fulfill_${p.id}" ${isHidden ? 'disabled' : ''} aria-label="Nguồn cấp tự động cho gói ${esc(p.name || p.id)}" class="w-full p-2 text-xs border border-slate-200 rounded-lg ${isHidden ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-white font-bold text-slate-700 outline-none focus:border-indigo-500'}">
            <option value="single_lx" ${curVal === "single_lx" || !curVal ? "selected" : ""}>Link đơn Liangxin (Mặc định - v1)</option>
            <option value="single_dj" ${curVal === "single_dj" ? "selected" : ""}>Link đơn DJJC (v2)</option>
            <option value="single_kt" ${curVal === "single_kt" ? "selected" : ""}>Link đơn Kitty (v3)</option>
            <option value="single_v7" ${curVal === "single_v7" ? "selected" : ""}>Link đơn Custom 1 (v7)</option>
            <option value="single_v8" ${curVal === "single_v8" ? "selected" : ""}>Link đơn Custom 2 (v8)</option>
            <option value="combo_lidj" ${curVal === "combo_lidj" || curVal === "combo" ? "selected" : ""}>Link Trộn (Liangxin + DJJC - v5)</option>
            <option value="combo_liki" ${curVal === "combo_liki" ? "selected" : ""}>Link Trộn (Liangxin + Kitty - v4)</option>
            <option value="combo_kidj" ${curVal === "combo_kidj" ? "selected" : ""}>Link Trộn (Kitty + DJJC - v6)</option>
          </select>
        </td>
      </tr>
    `;
  }).join("");

  updateFailoverPolicyUI(currentFulfillmentConfig.failover_pref || "lx");
}

function selectFailoverPolicy(pref) {
  currentFulfillmentConfig.failover_pref = pref;
  updateFailoverPolicyUI(pref);
}

function updateFailoverPolicyUI(pref) {
  const btnLx = $("btnFailoverLx"), btnDj = $("btnFailoverDj"), btnKt = $("btnFailoverKt");
  const dotLx = $("radioDotLx"), dotDj = $("radioDotDj"), dotKt = $("radioDotKt");
  const inLx = $("radioInnerLx"), inDj = $("radioInnerDj"), inKt = $("radioInnerKt");

  const resetBtn = (btn, dot, inDot) => {
    if (!btn) return;
    btn.className = "p-3.5 rounded-2xl border-2 font-bold text-left transition flex items-center justify-between border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 opacity-70";
    if (dot) dot.className = "w-5 h-5 rounded-full border-2 flex items-center justify-center border-slate-400 bg-white";
    if (inDot) inDot.className = "w-2.5 h-2.5 rounded-full bg-transparent";
  };

  resetBtn(btnLx, dotLx, inLx);
  resetBtn(btnDj, dotDj, inDj);
  resetBtn(btnKt, dotKt, inKt);

  if (pref === "lx" && btnLx) {
    btnLx.className = "p-3.5 rounded-2xl border-2 font-bold text-left transition flex items-center justify-between border-emerald-500 bg-emerald-50/80 shadow-sm ring-2 ring-emerald-400 text-emerald-950";
    if (dotLx) dotLx.className = "w-5 h-5 rounded-full border-2 flex items-center justify-center border-emerald-600 bg-white";
    if (inLx) inLx.className = "w-2.5 h-2.5 rounded-full bg-emerald-600";
  } else if (pref === "dj" && btnDj) {
    btnDj.className = "p-3.5 rounded-2xl border-2 font-bold text-left transition flex items-center justify-between border-blue-500 bg-blue-50/80 shadow-sm ring-2 ring-blue-400 text-blue-950";
    if (dotDj) dotDj.className = "w-5 h-5 rounded-full border-2 flex items-center justify-center border-blue-600 bg-white";
    if (inDj) inDj.className = "w-2.5 h-2.5 rounded-full bg-blue-600";
  } else if (pref === "kt" && btnKt) {
    // Nút Kitty Failover: màu đỏ tường minh, nổi bật hoàn toàn so với nền trắng
    btnKt.className = "p-3.5 rounded-2xl border-2 font-black text-left transition flex items-center justify-between border-red-500 bg-red-50 shadow-md ring-2 ring-red-500 text-red-950";
    if (dotKt) dotKt.className = "w-5 h-5 rounded-full border-2 flex items-center justify-center border-red-600 bg-white";
    if (inKt) inKt.className = "w-2.5 h-2.5 rounded-full bg-red-600";
    const badgeKt = btnKt.querySelector(".badge-kt");
    if (badgeKt) badgeKt.className = "badge-kt !bg-red-600 !text-white !border-red-600";
  }
}

async function saveFulfillmentMapping() {
  const pkgs = adminPkgsList && adminPkgsList.length ? adminPkgsList : getDefaultAdminPkgs();
  const mapping = {};
  pkgs.forEach(p => {
    const val = $("sel_fulfill_" + p.id)?.value || "";
    if (val) mapping[p.id] = val;
  });
  currentFulfillmentConfig.mapping = mapping;

  const btn = $("btnSaveFulfillMapping");
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>ĐANG LƯU...';

  try {
    await aj("/api/admin/fulfillment_config", { method: "POST", body: { config: currentFulfillmentConfig } });
    toast("Đã lưu bảng cấu hình Mapping Fulfillment vào KV!");
    logEvent("ok", "admin", "Lưu Mapping Fulfillment", `${Object.keys(mapping).length} gói cấu hình`);
  } catch (e) {
    toast("Lỗi lưu cấu hình: " + e.message, "err");
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-save mr-1"></i>LƯU MAPPING FULFILLMENT';
  }
}

async function saveFailoverPolicy() {
  try {
    await aj("/api/admin/fulfillment_config", { method: "POST", body: { config: currentFulfillmentConfig } });
    toast("Đã lưu Chính sách dự phòng (Failover Policy) vào KV!");
    logEvent("ok", "admin", "Lưu Failover Policy", `Ưu tiên: ${currentFulfillmentConfig.failover_pref === "lx" ? "Liangxin" : currentFulfillmentConfig.failover_pref === "kt" ? "Kitty" : "DJJC"}`);
  } catch (e) {
    toast("Lỗi lưu chính sách: " + e.message, "err");
  }
}

function mcSetMobilePane(mode) {
  const isPreview = mode === 'preview';
  const editCol = $('mailEditCol');
  const prevCol = $('mailPreviewCol');
  const btnEdit = $('btnMailMobEdit');
  const btnPrev = $('btnMailMobPreview');
  if (editCol) {
    editCol.classList.add('lg:block');
    editCol.classList.toggle('hidden', isPreview);
  }
  if (prevCol) {
    prevCol.classList.toggle('hidden', !isPreview);
  }
  if (btnEdit) {
    btnEdit.classList.toggle('active', !isPreview);
    btnEdit.setAttribute('aria-pressed', String(!isPreview));
  }
  if (btnPrev) {
    btnPrev.classList.toggle('active', isPreview);
    btnPrev.setAttribute('aria-pressed', String(isPreview));
  }
  if (isPreview && typeof mcPreview === 'function') mcPreview();
}

let adminModalA11yBound = false;
function initAdminModalAccessibility() {
  if (typeof document === 'undefined' || adminModalA11yBound) return;
  adminModalA11yBound = true;

  const modalSpecs = [['mOrd', 'mOrdHandle', () => closeAdminModal('mOrd')], ['mRootEdit', 'mRootEditHandle', () => closeAdminModal('mRootEdit')], ['mLnk', 'mLnkHandle', () => closeAdminModal('mLnk')], ['mCouponModal', 'mCouponModalHandle', () => closeCouponModal()], ['mGiftRuleModal', 'mGiftRuleModalHandle', () => closeGiftRuleModal()], ['mPrismColorSheet', 'mPrismColorSheetHandle', () => closeAdminModal('mPrismColorSheet')]];
  modalSpecs.forEach(([overlayId, handleId, closeFn]) => {
    bindVaulDialog(overlayId, { handleId, closeFn, breakpointPx: 640 });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const active = modalSpecs.find(([overlayId]) => {
      const el = $(overlayId);
      return el && !el.classList.contains('hidden');
    });
    if (!active) return;
    const overlay = $(active[0]);
    if (document.activeElement && overlay && overlay.contains(document.activeElement)) {
      try {
        document.activeElement.blur();
      } catch (_) {}
    }
    active[2]();
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdminModalAccessibility, { once: true });
  } else {
    initAdminModalAccessibility();
  }
}

// ===================== KHỞI ĐỘNG =====================
let started = false;
async function startApp(fresh) {
  $("loginWrap").classList.add("hidden");
  document.documentElement.classList.add("has-tok");
  $("hdr").classList.remove("hidden");
  $("hdr").style.display = "flex";
  $("main").classList.remove("hidden");
  if (started) {
    await checkTestModeStatus();
    fetchAll(false, false, isTestModeActive);
    return;
  }
  if (!started) {
    // Đảm bảo Vaul & Keyboard A11y sẵn sàng
    initAdminModalAccessibility();
  }
  started = true;
  setOnUnauthorized(() => toLogin("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại"));
  buildTabs();
  initAdminMobileSwipe();
  syncRelinkBackupUI();
  const savedOrdTab = localStorage.getItem(SITE_KEY + "_curOrdTab");
  const initOrdTab = fresh ? "success" : (VALID_ORD_TABS.includes(savedOrdTab) ? savedOrdTab : "success");
  switchOrdTab(initOrdTab);
  const initTab = localStorage.getItem(SITE_KEY + "_lastTab") || "t-ord";
  go(initTab, true);
  if (typeof history !== 'undefined' && history.replaceState) {
    try {
      history.replaceState(buildAdminHistoryState(initTab), '', '#' + initTab.replace('t-', ''));
    } catch (e) {}
  }
  if (!ordersDb.length && $("ordBody")) {
    $("ordBody").innerHTML = '<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-slate-200 shadow-sm font-bold"><i class="fas fa-spinner fa-spin mr-2 text-indigo-500"></i>Đang tải dữ liệu...</div>';
  }
  if (fresh) toast("Đăng nhập thành công!");
  await checkTestModeStatus();
  fetchAll(false, false, isTestModeActive);
  if (initTab !== "t-trans") loadTx(true);
  setTimeout(loadQuota, 1500);
  clearAdminIntervals();
  adminPollTimer = setInterval(pollMain, 10000);
  adminStatusTimer = setInterval(loadStatus, 120000);
  adminClockTimer = setInterval(tickClocks, 1000);
  if (!adminVisibilityBound) {
    adminVisibilityBound = true;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && TOKEN) {
        pollMain();
        loadTx();
      }
    });
  }
}

let adminScrollTimer = null;
window.addEventListener("scroll", () => {
  clearTimeout(adminScrollTimer);
  adminScrollTimer = setTimeout(() => {
    const curTab = localStorage.getItem(SITE_KEY + "_lastTab") || "t-ord";
    sessionStorage.setItem("adm_scroll_" + curTab, String(window.scrollY));
  }, 150);
});

function restoreAdminScroll(tabId, fromHistory = false) {
  if (!fromHistory && tabId === "t-settings") {
    try {
      sessionStorage.setItem("adm_scroll_t-settings", "0");
    } catch (e) {}
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'instant' }), 60);
    return;
  }
  const saved = sessionStorage.getItem("adm_scroll_" + tabId);
  if (saved !== null && !isNaN(Number(saved))) {
    setTimeout(() => window.scrollTo({ top: Number(saved), behavior: 'instant' }), 60);
  }
}

// LOGIC THAO TÁC TELEGRAM TRÊN ADMIN PANEL
// ====================================================================
async function testTelegramBot() {
  const logEl = $("tgActionLog");
  const btn = $("btnTgTest");
  btn.disabled = true;
  if (logEl) logEl.innerHTML = '<span class="text-sky-600"><i class="fas fa-spinner fa-spin mr-1"></i>Đang gửi tin nhắn test sang Telegram Channel...</span>';
  try {
    const res = await aj("/api/admin/telegram/test", { method: "POST" });
    if (res && res.ok) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã gửi tin nhắn test thành công vào Channel Telegram!</span>`;
      toast("Kết nối Telegram Bot thành công!");
    } else {
      if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Gửi thất bại: ${esc(res.description || res.error || "Kiểm tra lại Token/Chat ID")}</span>`;
      toast("Lỗi kết nối Telegram: " + (res.description || res.error), "err");
    }
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Lỗi: ${esc(e.message || e)}</span>`;
    toast("Lỗi: " + e.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function triggerTelegramKvBackupNow() {
  const logEl = $("tgActionLog");
  const btn = $("btnTgKvBackupNow");
  if (btn) btn.disabled = true;
  if (logEl) logEl.innerHTML = '<span class="text-indigo-600"><i class="fas fa-spinner fa-spin mr-1"></i>Đang đóng gói toàn bộ KV Space gửi sang Telegram...</span>';
  try {
    const res = await aj("/api/admin/telegram/backup_kv_now", { method: "POST" });
    if (res && res.ok) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã bắn file sao lưu KV Space (${res.keysCount} keys) [${res.keyTitle}] sang Telegram!</span>`;
      toast(`Đã gửi file sao lưu KV (${res.keysCount} keys)!`);
    } else {
      if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Gửi backup KV thất bại!</span>`;
      toast("Gửi backup KV thất bại!", "err");
    }
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Lỗi: ${esc(e.message || e)}</span>`;
    toast("Lỗi: " + e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function resetTelegramStt() {
  if (!confirm("Reset số thứ tự STT tin nhắn backup về 01? Lượt bắn backup tiếp theo trong ngày hôm nay sẽ có mã _01.")) return;
  const logEl = $("tgActionLog");
  try {
    const res = await aj("/api/admin/telegram/reset_stt", { method: "POST" });
    if (res && res.ok) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã reset STT về 0! Lượt bắn kế tiếp sẽ là _01.</span>`;
      toast("Đã reset STT thành công!");
    }
  } catch (e) {
    toast("Lỗi reset STT: " + e.message, "err");
  }
}

async function triggerTelegramBackupNow(reason = "Admin bấm Bắn Backup ngay", detail = "") {
  const logEl = $("tgActionLog");
  const btn = $("btnTgBackupNow");
  if (btn) btn.disabled = true;
  if (logEl) logEl.innerHTML = '<span class="text-sky-600"><i class="fas fa-spinner fa-spin mr-1"></i>Đang xuất dữ liệu Supabase và gửi file Backup sang Telegram...</span>';
  try {
    const res = await aj("/api/admin/telegram/backup_now", { method: "POST", body: { reason, detail } });
    if (res && res.ok) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã gửi 2 file Backup (${res.count} đơn) [${res.keyTitle}] sang Telegram!</span>`;
      toast(`Đã gửi backup (${res.count} đơn) sang Telegram!`);
    } else {
      if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Gửi backup thất bại!</span>`;
      toast("Gửi backup thất bại!", "err");
    }
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Lỗi: ${esc(e.message || e)}</span>`;
    toast("Lỗi: " + e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ==================== CHẾ ĐỘ THỬ NGHIỆM (TEST MODE / ALL_ORDERS_TEST) ====================
let isTestModeActive = (function () {
  try {
    return localStorage.getItem(SITE_KEY + "_testMode") === "1";
  } catch (e) {
    return false;
  }
})();

async function checkTestModeStatus() {
  const myEpoch = warehouseEpoch;
  try {
    const res = await aj("/api/admin/test/status?fast=1");
    if (myEpoch !== warehouseEpoch) return;
    if (res && res.active !== undefined) {
      isTestModeActive = !!res.active;
      setServerTestMode(isTestModeActive);
      try {
        localStorage.setItem(SITE_KEY + "_testMode", isTestModeActive ? "1" : "0");
        const url = new URL(window.location.href);
        if (isTestModeActive) url.searchParams.set("test", "1");
        else url.searchParams.delete("test");
        window.history.replaceState(window.history.state || {}, "", url.toString());
      } catch (e) {}
      if ($("toggleTestMode")) $("toggleTestMode").checked = isTestModeActive;
      updateTestModeUI();
    }
  } catch { setServerTestMode(isTestModeActive);
  }
}

function updateTestModeUI() {
  const b = $("hdrTestBadge");
  const lbl = $("testStatusLabel");
  if (b) b.classList.toggle("hidden", !isTestModeActive);
  if (lbl) {
    lbl.className = isTestModeActive ? "text-xs font-black px-2.5 py-1 rounded-full bg-amber-500 text-slate-900" : "text-xs font-black px-2.5 py-1 rounded-full bg-slate-200 text-slate-600";
    lbl.textContent = isTestModeActive ? "ĐANG BẬT (KHO TEST)" : "TẮT (KHO THẬT)";
  }
}

async function toggleTestMode(checked) {
  const toggleEl = $("toggleTestMode");
  if (switchingWarehouse) {
    if (toggleEl) toggleEl.checked = isTestModeActive;
    return;
  }
  const nextTest = !!checked;
  switchingWarehouse = true;
  if (toggleEl) toggleEl.disabled = true;
  try {
    const res = await aj("/api/admin/test/toggle", { method: "POST", body: { active: nextTest }, isTest: nextTest });
    if (!res || res.ok === false) {
      throw new Error(res?.error || "Không nhận được phản hồi hợp lệ từ server");
    }
    const statusRes = await aj("/api/admin/test/status?fast=1", { isTest: nextTest });
    const confirmedActive = !!statusRes?.active;
    if (confirmedActive !== nextTest) {
      throw new Error("Trạng thái trên server chưa đồng bộ (mong muốn: " + nextTest + ", thực tế: " + confirmedActive + ")");
    }
    resetWarehouseScopedState(nextTest);
    if ($("ordBody")) {
      $("ordBody").innerHTML = '<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-slate-200 shadow-sm font-bold"><i class="fas fa-spinner fa-spin mr-2 text-indigo-500"></i>Đang nạp dữ liệu kho...</div>';
    }

    const poll = await fetchAll(false, true, nextTest);
    if (!poll) {
      throw new Error("Không thể nạp dữ liệu từ server sau khi đổi chế độ");
    }
    if (poll.isTest !== undefined && !!poll.isTest !== nextTest) {
      throw new Error("Dữ liệu nạp từ server không khớp chế độ (mong muốn: " + (nextTest ? "Kho Test" : "Kho Thật") + ", thực tế nhận: " + (poll.isTest ? "Kho Test" : "Kho Thật") + ")");
    }

    updateTestModeUI();
    renderScanTab();
    try {
      const ch = new BroadcastChannel('vpn_trinhhg_sync');
      ch.postMessage({ type: 'test_mode_change', isTest: nextTest });
    } catch (e) {}
    try {
      localStorage.setItem('vpn_last_config_sync', String(Date.now()));
    } catch (e) {}
    toast(nextTest ? "Đã BẬT Chế độ Test (ALL_ORDERS_TEST) và nạp dữ liệu thành công" : "Đã chuyển về Kho Thật (ALL_ORDERS) và nạp dữ liệu thành công");
  } catch (e) {
    await checkTestModeStatus();
    toast("Lỗi chuyển chế độ: " + e.message, "err");
  } finally {
    switchingWarehouse = false;
    if (toggleEl) toggleEl.disabled = false;
  }
}

async function testPingProd() {
  const logEl = $("prodActionLog");
  const btn = $("btnPingProd");
  if (btn) btn.disabled = true;
  if (logEl) logEl.innerHTML = '<span class="text-emerald-700"><i class="fas fa-spinner fa-spin mr-1"></i>Đang kiểm tra kết nối Kho Thật...</span>';
  try {
    const res = await aj("/api/admin/test/status");
    const p = res.ping_prod || {};
    if (p.ok) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Kết nối Kho Thật thành công (${p.ms}ms) — Hiện có <b>${p.count}</b> đơn hàng trong ALL_ORDERS.</span>`;
      toast(`Kho Thật phản hồi tốt: ${p.ms}ms (${p.count} đơn)`);
    } else {
      const errMsg = p.error || (p.status ? `Mã lỗi HTTP ${p.status}` : "Không kết nối được");
      if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Kết nối Kho Thật thất bại: ${esc(errMsg)}</span>`;
      toast("Kho Thật thất bại: " + errMsg, "err");
    }
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Lỗi: ${esc(e.message)}</span>`;
    toast("Lỗi ping: " + e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}

const PROD_EXPORT_STRIP_KEYS = new Set([
  "pkgName", "pkgData", "originalVnd", "discountVnd", "couponCode", "coupon",
  "bonusText", "giftName", "giftRuleId", "isTest", "subLinkDecision", "targetLink",
  "renewOf", "fulfillResult", "fallbackNew"
]);

function sanitizeProdOrderForExport(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const out = {};
  for (const col of PROD_ORDERS_SCHEMA_COLS) {
    if (Object.prototype.hasOwnProperty.call(row, col) && row[col] !== undefined) {
      out[col] = row[col];
    }
  }
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined || PROD_EXPORT_STRIP_KEYS.has(k) || Object.prototype.hasOwnProperty.call(out, k)) continue;
    out[k] = v;
  }
  return out;
}

async function exportProdToJson() {
  const btn = $("btnExportProdJson");
  const logEl = $("prodActionLog");
  if (btn) btn.disabled = true;
  if (logEl) logEl.innerHTML = '<span class="text-emerald-700"><i class="fas fa-spinner fa-spin mr-1"></i>Đang tải dữ liệu Kho Thật (ALL_ORDERS)...</span>';
  try {
    let rawOrders = null;
    const directRes = await aj("/api/admin/prod/export", { method: "GET", isTest: false, soft: true });
    if (directRes && directRes.ok && Array.isArray(directRes.orders)) {
      rawOrders = directRes.orders;
    } else {
      const pollRes = await aj("/api/admin/poll", { method: "GET", isTest: false });
      if (!pollRes || pollRes.sbOk !== true || pollRes.isTest !== false || !Array.isArray(pollRes.orders)) {
        throw new Error((pollRes && pollRes.sbError) || "Không thể đọc dữ liệu Kho Thật (ALL_ORDERS)");
      }
      rawOrders = pollRes.orders;
    }
    const cleanedOrders = rawOrders.map(sanitizeProdOrderForExport);
    const now = new Date(Date.now() + 7 * 3600000);
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    const fileName = `Backup_Orders_PROD_${y}_${m}_${d}.json`;
    const jsonStr = JSON.stringify(cleanedOrders, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    if (logEl) {
      logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã xuất <b>${cleanedOrders.length}</b> đơn Kho Thật ra file <code>${esc(fileName)}</code>.</span>`;
    }
    toast(`Đã xuất ${cleanedOrders.length} đơn Kho Thật (${fileName})!`);
    return { ok: true, count: cleanedOrders.length, fileName, orders: cleanedOrders };
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Xuất JSON thất bại: ${esc(e.message)}</span>`;
    toast("Lỗi xuất JSON Kho Thật: " + e.message, "err");
    return { ok: false, error: e.message };
  } finally {
    if (btn) btn.disabled = false;
  }
}

const PROD_ORDERS_SCHEMA_COLS = [
  "id", "email", "nickname", "zalo", "method", "pkgId", "qty", "pkg", "totalVnd", "totalCny",
  "days", "expDate", "status", "createdTs", "date", "dateCreated", "expFinal", "fulfilledAt",
  "paidAt", "reason", "needSupport", "info1", "info2", "info3", "lockInfo", "orderType",
  "sourceWeb", "workerUrl", "isUpgrade", "upgradeStatus", "upgradedAt", "pendingUpgrade",
  "lastMailTrack", "created_at", "updated_at", "bonusDays"
];
const PROD_REQUIRED_COLS = ["id", "email", "pkg", "status"];
const PROD_LEGACY_COLS = ["pkgName", "pkgData"];
let pendingProdImportRows = null;
let pendingProdImportReport = null;

function evaluateOrdersImportJson(rawData, expectedPkgEntries = getOrdPkgEntries()) {
  const fatalErrors = [];
  const warnings = [];
  if (!Array.isArray(rawData)) {
    return {
      okToOverwrite: false,
      schemaType: "invalid",
      schemaLabel: "Không phải mảng JSON hợp lệ",
      totalRows: 0,
      validIds: 0,
      missingIdRows: 0,
      duplicateIds: [],
      presentCols: [],
      matchedSchemaCols: [],
      missingSchemaCols: [...PROD_ORDERS_SCHEMA_COLS],
      missingRequiredCols: [...PROD_REQUIRED_COLS],
      legacyColsFound: [],
      extraCols: [],
      matchedPkgCount: 0,
      nonStandardPkgCount: 0,
      pkgMismatchSamples: [],
      warnings,
      fatalErrors: ["Root file JSON phải là một mảng ([...]) chứa các đối tượng đơn hàng."]
    };
  }
  if (!rawData.length) {
    return {
      okToOverwrite: false,
      schemaType: "invalid",
      schemaLabel: "File JSON rỗng (0 đơn)",
      totalRows: 0,
      validIds: 0,
      missingIdRows: 0,
      duplicateIds: [],
      presentCols: [],
      matchedSchemaCols: [],
      missingSchemaCols: [...PROD_ORDERS_SCHEMA_COLS],
      missingRequiredCols: [...PROD_REQUIRED_COLS],
      legacyColsFound: [],
      extraCols: [],
      matchedPkgCount: 0,
      nonStandardPkgCount: 0,
      pkgMismatchSamples: [],
      warnings,
      fatalErrors: ["File JSON không có đơn hàng nào (0 phần tử)."]
    };
  }

  const colSet = new Set();
  const seenIds = new Set();
  const duplicateIds = [];
  let missingIdRows = 0;
  let nonObjectRows = 0;
  let invalidStatusRows = 0;
  const expectedLabels = new Set((expectedPkgEntries || []).map(e => e[1]));
  let matchedPkgCount = 0;
  let nonStandardPkgCount = 0;
  const pkgMismatchSamples = [];

  rawData.forEach((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      nonObjectRows++;
      return;
    }
    Object.keys(row).forEach(k => colSet.add(k));
    const id = normId(row.id);
    if (!id) missingIdRows++;
    else if (seenIds.has(id)) duplicateIds.push(id);
    else seenIds.add(id);

    const st = String(row.status || "").toLowerCase();
    if (!["success", "pending", "failed", "cancelled", "cancel", "refund"].includes(st)) {
      invalidStatusRows++;
    }
    const pkgVal = String(row.pkg || "").trim();
    if (pkgVal && expectedLabels.has(pkgVal)) {
      matchedPkgCount++;
    } else {
      nonStandardPkgCount++;
      if (pkgMismatchSamples.length < 3) {
        pkgMismatchSamples.push({ id: id || "(không có ID)", pkg: pkgVal || "(trống)" });
      }
    }
  });

  if (nonObjectRows > 0) fatalErrors.push(`${nonObjectRows} dòng không phải JSON object hợp lệ.`);
  if (missingIdRows > 0) fatalErrors.push(`${missingIdRows} đơn bị thiếu mã đơn (id).`);
  if (duplicateIds.length > 0) fatalErrors.push(`Phát hiện ${duplicateIds.length} mã đơn trùng lặp: ${duplicateIds.slice(0, 3).join(", ")}${duplicateIds.length > 3 ? "..." : ""}.`);

  const presentCols = [...colSet];
  const schemaSet = new Set(PROD_ORDERS_SCHEMA_COLS);
  const matchedSchemaCols = PROD_ORDERS_SCHEMA_COLS.filter(c => colSet.has(c));
  const missingSchemaCols = PROD_ORDERS_SCHEMA_COLS.filter(c => !colSet.has(c));
  const missingRequiredCols = PROD_REQUIRED_COLS.filter(c => !colSet.has(c));
  const legacyColsFound = PROD_LEGACY_COLS.filter(c => colSet.has(c));
  const extraCols = presentCols.filter(c => !schemaSet.has(c) && !PROD_LEGACY_COLS.includes(c));

  if (missingRequiredCols.length > 0) {
    fatalErrors.push(`Thiếu cột bắt buộc: ${missingRequiredCols.join(", ")}.`);
  }
  if (legacyColsFound.length > 0) {
    warnings.push(`Phát hiện cột cũ đã bỏ (${legacyColsFound.join(", ")}). Worker sẽ tự loại bỏ khi ghi vào ALL_ORDERS.`);
  }
  if (extraCols.length > 0) {
    warnings.push(`Có ${extraCols.length} cột lạ ngoài schema chuẩn: ${extraCols.join(", ")}.`);
  }
  if (missingSchemaCols.length > 0) {
    warnings.push(`Thiếu ${missingSchemaCols.length} cột phụ so với mẫu 36 cột: ${missingSchemaCols.slice(0, 6).join(", ")}${missingSchemaCols.length > 6 ? "..." : ""}.`);
  }
  if (invalidStatusRows > 0) {
    warnings.push(`${invalidStatusRows} đơn có trạng thái khác chuẩn (success/pending/failed).`);
  }
  if (nonStandardPkgCount > 0) {
    warnings.push(`${nonStandardPkgCount}/${rawData.length} đơn có tên gói (pkg) khác danh sách dropdown hiện tại.`);
  }

  let schemaType = "exact_1col";
  let schemaLabel = `Chuẩn Kho Thật 1 cột pkg (${matchedSchemaCols.length}/${PROD_ORDERS_SCHEMA_COLS.length} cột khớp)`;
  if (fatalErrors.length > 0) {
    schemaType = "invalid";
    schemaLabel = "Không đạt chuẩn — có lỗi nghiêm trọng";
  } else if (legacyColsFound.length > 0) {
    schemaType = "legacy_3col";
    schemaLabel = "Schema cũ (3 cột pkg/pkgName/pkgData — sẽ tự chuẩn hóa 1 cột)";
  } else if (missingSchemaCols.length > 0 || extraCols.length > 0) {
    schemaType = "partial_1col";
    schemaLabel = `Schema 1 cột pkg (khớp ${matchedSchemaCols.length}/${PROD_ORDERS_SCHEMA_COLS.length} cột${extraCols.length ? `, +${extraCols.length} cột thừa` : ""})`;
  }

  return {
    okToOverwrite: fatalErrors.length === 0 && rawData.length > 0,
    schemaType,
    schemaLabel,
    totalRows: rawData.length,
    validIds: seenIds.size,
    missingIdRows,
    duplicateIds,
    presentCols,
    matchedSchemaCols,
    missingSchemaCols,
    missingRequiredCols,
    legacyColsFound,
    extraCols,
    matchedPkgCount,
    nonStandardPkgCount,
    pkgMismatchSamples,
    warnings,
    fatalErrors
  };
}

function clearProdJsonSelection() {
  pendingProdImportRows = null;
  pendingProdImportReport = null;
  if ($("prodJsonFile")) $("prodJsonFile").value = "";
  if ($("prodJsonFileLabel")) $("prodJsonFileLabel").textContent = "Chọn file Backup_Orders_*.json để kiểm tra...";
  if ($("prodJsonReport")) {
    $("prodJsonReport").innerHTML = "";
    $("prodJsonReport").classList.add("hidden");
  }
  if ($("btnProdOverwriteJson")) $("btnProdOverwriteJson").disabled = true;
  if ($("btnProdClearJson")) $("btnProdClearJson").classList.add("hidden");
}

function renderProdJsonReport(report, fileName = "") {
  const box = $("prodJsonReport");
  if (!box) return;
  const badgeCls = report.schemaType === "exact_1col"
    ? "bg-emerald-100 text-emerald-800 border-emerald-300"
    : (report.schemaType === "invalid" ? "bg-red-100 text-red-800 border-red-300" : "bg-amber-100 text-amber-800 border-amber-300");
  const pkgLine = report.totalRows > 0
    ? `<div class="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100">
        <span>Khớp định dạng cột <b>pkg</b>:</span>
        <span class="font-bold ${report.nonStandardPkgCount === 0 ? "text-emerald-700" : "text-amber-700"}">${report.matchedPkgCount}/${report.totalRows} đơn chuẩn dropdown</span>
      </div>`
    : "";
  const errHtml = report.fatalErrors.length
    ? `<div class="bg-red-50 border border-red-200 rounded-lg p-2 text-red-700 space-y-0.5">${report.fatalErrors.map(e => `<div>✖ ${esc(e)}</div>`).join("")}</div>`
    : "";
  const warnHtml = report.warnings.length
    ? `<div class="bg-amber-50 border border-amber-200 rounded-lg p-2 text-amber-800 space-y-0.5">${report.warnings.map(w => `<div><i class="fas fa-triangle-exclamation mr-1"></i>${esc(w)}</div>`).join("")}</div>`
    : `<div class="text-emerald-700 font-bold">✔ Toàn bộ cấu trúc cột, mã đơn và tên gói đều khớp hoàn toàn với schema Kho Thật!</div>`;
  const sampleHtml = report.pkgMismatchSamples.length
    ? `<div class="text-[10px] text-slate-500">Mẫu gói khác chuẩn: ${report.pkgMismatchSamples.map(s => `<code>${esc(s.id)}</code>: ${esc(s.pkg)}`).join(" | ")}</div>`
    : "";

  box.innerHTML = `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <span class="font-extrabold text-slate-800 truncate">${esc(fileName || "JSON đã chọn")}</span>
      <span class="text-[10px] font-black px-2 py-0.5 rounded-full border ${badgeCls}">${esc(report.schemaLabel)}</span>
    </div>
    <div class="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 rounded-lg p-2 border border-slate-200">
      <div>Tổng đơn: <b>${report.totalRows}</b></div>
      <div>ID hợp lệ: <b>${report.validIds}</b></div>
      <div>Cột khớp: <b>${report.matchedSchemaCols.length}/${PROD_ORDERS_SCHEMA_COLS.length}</b></div>
      <div>Thiếu/Thừa: <b>${report.missingSchemaCols.length} thiếu / ${report.legacyColsFound.length + report.extraCols.length} thừa</b></div>
    </div>
    ${pkgLine}
    ${errHtml}
    ${warnHtml}
    ${sampleHtml}
  `;
  box.classList.remove("hidden");
}

async function handleProdJsonSelect(input) {
  const file = input?.files?.[0];
  if (!file) return clearProdJsonSelection();
  if ($("prodJsonFileLabel")) $("prodJsonFileLabel").textContent = file.name;
  if ($("btnProdClearJson")) $("btnProdClearJson").classList.remove("hidden");
  try {
    const rawText = await file.text();
    const parsed = JSON.parse(rawText);
    const report = evaluateOrdersImportJson(parsed);
    pendingProdImportRows = report.okToOverwrite ? parsed : null;
    pendingProdImportReport = report;
    renderProdJsonReport(report, file.name);
    if ($("btnProdOverwriteJson")) $("btnProdOverwriteJson").disabled = !report.okToOverwrite;
  } catch (e) {
    pendingProdImportRows = null;
    pendingProdImportReport = null;
    const errReport = evaluateOrdersImportJson(null);
    errReport.fatalErrors = ["Không đọc được JSON hợp lệ: " + (e?.message || e)];
    renderProdJsonReport(errReport, file.name);
    if ($("btnProdOverwriteJson")) $("btnProdOverwriteJson").disabled = true;
    toast("File JSON lỗi cú pháp: " + e.message, "err");
  }
}

async function overwriteProdFromJson() {
  if (!Array.isArray(pendingProdImportRows) || !pendingProdImportRows.length || !pendingProdImportReport?.okToOverwrite) {
    return toast("Vui lòng chọn file JSON hợp lệ trước khi đẩy lên Kho Thật!", "err");
  }
  const count = pendingProdImportRows.length;
  const legacyNote = pendingProdImportReport.legacyColsFound.length
    ? `\n• Cột thừa cũ (${pendingProdImportReport.legacyColsFound.join(", ")}) sẽ được Worker tự bỏ để giữ chuẩn 1 cột pkg.`
    : "";
  if (!confirm(`XÁC NHẬN GHI ĐÈ TOÀN BỘ KHO THẬT (ALL_ORDERS)?\n\n• Số lượng sẽ ghi đè: ${count} đơn hàng\n• Đánh giá schema: ${pendingProdImportReport.schemaLabel}${legacyNote}\n• Hệ thống sẽ tự bắn Backup Kho Thật sang Telegram trước khi xóa cũ & nạp mới.\n• Không đụng tới KV ALL_LINKS.\n\nBạn chắc chắn muốn thực hiện?`)) {
    return;
  }
  const btn = $("btnProdOverwriteJson");
  const logEl = $("prodActionLog");
  if (btn) btn.disabled = true;
  if (logEl) logEl.innerHTML = `<span class="text-red-700 font-bold"><i class="fas fa-spinner fa-spin mr-1"></i>Đang backup &amp; ghi đè ${count} đơn hàng lên ALL_ORDERS...</span>`;
  try {
    const res = await aj("/api/admin/prod/overwrite", {
      method: "POST",
      body: { orders: pendingProdImportRows },
      isTest: false
    });
    if (!res || res.ok === false) {
      throw new Error(res?.error || "Ghi đè ALL_ORDERS thất bại");
    }
    const pushedCount = res.count || count;
    if (logEl) {
      logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã ghi đè thành công <b>${pushedCount}</b> đơn hàng lên Kho Thật (ALL_ORDERS)${res.backupOk ? " · Đã bắn backup Telegram" : ""}.</span>`;
    }
    toast(`Đã ghi đè ${pushedCount} đơn hàng lên Kho Thật!`);
    clearProdJsonSelection();
    if (!isTestModeActive) await fetchAll(false, false, false);
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Ghi đè thất bại: ${esc(e.message)}</span>`;
    toast("Lỗi ghi đè Kho Thật: " + e.message, "err");
    if (btn && pendingProdImportRows?.length) btn.disabled = false;
  }
}

async function testPingTest() {
  const logEl = $("testActionLog");
  const btn = $("btnPingTest");
  if (btn) btn.disabled = true;
  if (logEl) logEl.innerHTML = '<span class="text-amber-800"><i class="fas fa-spinner fa-spin mr-1"></i>Đang kiểm tra kết nối Kho Test...</span>';
  try {
    const res = await aj("/api/admin/test/status");
    const p = res.ping_test || res.ping || {};
    if (p.ok) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Kết nối Kho Test thành công (${p.ms}ms) — Hiện có <b>${p.count}</b> đơn trong ALL_ORDERS_TEST.</span>`;
      toast(`Kho Test phản hồi tốt: ${p.ms}ms (${p.count} đơn)`);
    } else {
      const errMsg = p.error || (p.status ? `Mã lỗi HTTP ${p.status}` : "Không kết nối được");
      if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Kết nối Kho Test thất bại: ${esc(errMsg)}</span>`;
      toast("Kho Test thất bại: " + errMsg, "err");
    }
  } catch (e) {
    if (logEl) logEl.innerHTML = `<span class="text-red-600 font-bold">✘ Lỗi: ${esc(e.message)}</span>`;
    toast("Lỗi ping: " + e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function createFakeTestOrder() {
  const logEl = $("testActionLog");
  if (logEl) logEl.textContent = "Đang tạo đơn giả lập vào Kho Test...";
  try {
    const res = await aj("/api/admin/test/fake_order", { method: "POST" });
    if (res.ok && res.order) {
      if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã tạo đơn giả lập ${res.order.id} vào ALL_ORDERS_TEST thành công!</span>`;
      toast(`Đã tạo đơn test ${res.order.id}!`);
      if (isTestModeActive) fetchAll();
    }
  } catch (e) {
    if (logEl) logEl.textContent = "Lỗi tạo đơn giả: " + e.message;
  }
}

async function cloneProdOrdersToTest() {
  if (!confirm("Sao chép đơn hàng thật sang Kho Test? Các đơn hàng mới sẽ được cập nhật/thêm vào kho test mà không xóa trắng.")) return;
  const logEl = $("testActionLog");
  if (logEl) logEl.textContent = "Đang nhân bản đơn thật sang Kho Test...";
  try {
    const res = await aj("/api/admin/test/clone", { method: "POST" });
    if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã clone ${res.count} đơn từ kho thật sang ALL_ORDERS_TEST!</span>`;
    toast(`Đã sao chép ${res.count} đơn vào kho test!`);
    if (isTestModeActive) fetchAll();
  } catch (e) {
    if (logEl) logEl.textContent = "Lỗi sao chép: " + e.message;
  }
}

async function clearTestOrders() {
  if (!confirm("Xóa sạch toàn bộ đơn hàng trong Kho Test về 0?")) return;
  const logEl = $("testActionLog");
  if (logEl) logEl.textContent = "Đang dọn sạch Kho Test...";
  try {
    await aj("/api/admin/test/clear", { method: "POST" });
    if (logEl) logEl.innerHTML = `<span class="text-emerald-700 font-bold">✔ Đã xóa trắng ALL_ORDERS_TEST thành công!</span>`;
    toast("Đã dọn sạch kho test");
    if (isTestModeActive) fetchAll();
  } catch (e) {
    if (logEl) logEl.textContent = "Lỗi xóa kho test: " + e.message;
  }
}

// ==================== THÔNG BÁO ĐƠN HÀNG MỚI TELEGRAM ====================
async function saveTgOrderAlertSetting() {
  const chk = $("toggleTgOrderAlert");
  const fieldRad = document.querySelector('input[name="tgOrderLinkFieldRadio"]:checked');
  const selField = fieldRad ? fieldRad.value : "info1";
  const selDomain = $("tgOrderPortalDomainSelect");
  const validDomains = ["https://vpntrinhhg.pages.dev", "https://vpntrinhhg2.pages.dev", "https://vpntrinhhg3.pages.dev"];
  cmsDb.settings = cmsDb.settings || {};
  if (chk) cmsDb.settings.tgOrderAlert = chk.checked;
  cmsDb.settings.telegramOrderLinkField = selField;
  if (selDomain && validDomains.includes(selDomain.value)) {
    cmsDb.settings.telegramOrderPortalDomain = selDomain.value;
  }
  try {
    const tgPatch = {
      telegramOrderLinkField: selField,
      ...(chk ? { tgOrderAlert: chk.checked } : {}),
      ...(selDomain && validDomains.includes(selDomain.value) ? { telegramOrderPortalDomain: selDomain.value } : {})
    };
    await saveCmsDb({ settings: tgPatch });
    const savedLbl = $("tgOrderNotifySavedFieldText");
    if (savedLbl) {
      savedLbl.innerHTML = `Nguồn Link Sub đã lưu: <span class="text-emerald-700 font-mono font-black">${esc(selField)}</span>`;
    }
    toast(`Đã lưu cấu hình thông báo Telegram đơn hàng (Nguồn ${selField})!`);
    logEvent("ok", "Lưu cấu hình", `Telegram Order Alert: ${selField}`);
  } catch (e) {
    toast("Lỗi lưu cài đặt: " + e.message, "err");
  }
}
window.saveTgOrderAlertSetting = saveTgOrderAlertSetting;

async function testTelegramOrderAlert() {
  const btn = $("btnTgOrderTest");
  const st = $("tgOrderAlertStatus");
  if (btn) btn.disabled = true;
  if (st) st.innerHTML = '<span class="text-emerald-600"><i class="fas fa-spinner fa-spin mr-1"></i>Đang gửi test...</span>';
  try {
    const res = await aj("/api/admin/telegram/test_order_alert", { method: "POST" });
    if (res && res.ok) {
      if (st) st.innerHTML = '<span class="text-emerald-700 font-bold">✔ Đã bắn tin nhắn test đơn hàng!</span>';
      toast("Đã bắn tin nhắn đơn hàng mẫu sang Telegram!");
    } else {
      if (st) st.innerHTML = `<span class="text-red-600 font-bold">✘ Gửi thất bại: ${esc(res.description || res.error || "Lỗi")}</span>`;
      toast("Lỗi gửi thông báo: " + (res.description || res.error), "err");
    }
  } catch (e) {
    if (st) st.innerHTML = `<span class="text-red-600 font-bold">✘ Lỗi: ${esc(e.message || e)}</span>`;
    toast("Lỗi: " + e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.testTelegramOrderAlert = testTelegramOrderAlert;

// ==================== PRISM THEME ENGINE + SALES MODULE WIRING ====================
configurePrismHost({
  go,
  switchSettingsTab,
  pushAdminModalState,
  closeAdminModal
});

async function syncPublicPackagesPayload() {
  const pkgs = adminPkgsList && adminPkgsList.length ? adminPkgsList : (cmsDb && cmsDb.packages) || [];
  const flashSale = (cmsDb && cmsDb.sales && cmsDb.sales.campaign) || (cmsDb && cmsDb.settings && cmsDb.settings.flashSale) || null;
  const coupons = (cmsDb && Array.isArray(cmsDb.coupons)) ? cmsDb.coupons : [];
  const couponEnabled = (cmsDb && cmsDb.settings && cmsDb.settings.couponEnabled !== false);
  const giftRules = (cmsDb && Array.isArray(cmsDb.giftRules)) ? cmsDb.giftRules : [];
  const res = await aj("/api/packages", {
    method: "POST",
    body: { packages: pkgs, flashSale, coupons, couponEnabled, giftRules }
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Không thể đồng bộ gói cước và khuyến mãi sang máy chủ");
  }
  return res;
}
window.syncPublicPackagesPayload = syncPublicPackagesPayload;

const {
  broadcastAdminSync,
  renderFlashSaleAdmin,
  toggleFlashSale,
  saveFlashSaleConfig,
  renderCouponAdmin,
  openAddCouponModal,
  closeCouponModal,
  saveCouponModal,
  renderGiftRulesAdmin,
  updateGiftRulePkgCheckboxes,
  openAddGiftRuleModal,
  closeGiftRuleModal,
  saveGiftRuleModal,
  toggleGiftRuleStatus,
  deleteGiftRuleItem,
  toggleCouponStatus,
  deleteCouponItem,
  toggleCouponCheckout
} = createSalesModule({
  $,
  arr,
  esc,
  q,
  cp,
  toast,
  fmtVnd,
  nowMs,
  dmyOf,
  getCmsDb: () => cmsDb,
  getAdminPkgsList: () => adminPkgsList,
  saveCmsDb,
  syncPublicPackagesPayload,
  logEvent,
  pushAdminModalState,
  closeAdminModal
});
Object.assign(window, {
  renderFlashSaleAdmin,
  toggleFlashSale,
  saveFlashSaleConfig,
  renderCouponAdmin,
  openAddCouponModal,
  closeCouponModal,
  saveCouponModal,
  renderGiftRulesAdmin,
  updateGiftRulePkgCheckboxes,
  openAddGiftRuleModal,
  closeGiftRuleModal,
  saveGiftRuleModal,
  toggleGiftRuleStatus,
  deleteGiftRuleItem,
  toggleCouponStatus,
  deleteCouponItem,
  toggleCouponCheckout,
  toggleCouponCheckoutInput: toggleCouponCheckout
});

const revMod = createRevenueModule({
  $, arr, esc, toast, aj, fmtVnd, trimNum, nowMs, TZN, dmyOf, oTs, monthInfo, normSt,
  pkgOf, payOf, ordMonths, ordCard, saveCmsDb, saveAdminSubTab, replaceCurrentAdminNav,
  recordAdminNav, logEvent, syncPublicPackagesPayload, renderPkgAdmin, PKG_DB,
  getCmsDb: () => cmsDb,
  getOrdersDb: () => ordersDb,
  getAdminPkgsList: () => adminPkgsList
});
const {
  REV_TABS, PAYLBL,
  getCentralRates, cnyRate, curVal, shortN, monthLbl, kpi, box,
  getRevRates, revList, costSum, monthTotals,
  setRevMonth, setRevTab, setRevPayView, renderRevenue, revOver, revPay, revPayDetail, revCost,
  saveRevRates,
  selectCostQuickSource, toggleCostCustomSource, toggleCostGear, saveCostGear,
  toggleCostCommissionMode, useCommissionForSource, saveSourceCommission,
  delCostCapPreset, editCost, cancelEditCost, addCost, delCost, exportCostCsvToTelegram
} = revMod;

const mailMod = createMailComposerModule({
  $, esc, toast, aj, sleep, nowMs, expEnd, oTs, isLife, normSt, pkgOf, pkgLabel, payOf,
  htmlEscape, mailGrad, mailRender, getTpl, subjVars, orderVars, sendMailClient, isMailMaster,
  saveCmsDb, saveAdminSubTab, getAdminSubTab, replaceCurrentAdminNav, logEvent,
  SYS_TPL, PKG_DB, PKG_LIST,
  getPD: () => PD,
  getCmsDb: () => cmsDb,
  getOrdersDb: () => ordersDb,
  getAdminPkgsList: () => adminPkgsList
});
const {
  MC_COLORS, MC_BT, MC_VARS_BASE, MC_VARS_SYS, MC_SYS_KEYS, MC_SYS_NAMES, MC_PRESETS,
  mcColorName, mcClone, tplToMc, mcToTpl, mcSampleVars, mcRenderTabs, mcRenderPresetOptions,
  mcSetField, mcSelectBlock, mcRequestStop, mcToggleAllRecs, mcToggleRec, mcNewTemplate,
  mcLoadPreset, mcSwitchTab, renderMailComposer, mcInsertVar, mcRenderEditor, mcToHtml, mcPreview,
  mcSet, mcAdd, mcMove, mcDel, mcPickColor, mcColorInput, mcGrad, mcSaveTemplate, mcExtraAction,
  mcScan, mcRenderRecs, mcSend,
  loadPushStudioStatus, renderPushStudio, pushSelectTpl, pushSetField, pushToggleEvent, pushToggleMaster,
  pushInsertVar, pushResetTpl, pushSetPreviewMode, savePushStudioConfig, pushSelectSendMode,
  pushApplyQuickPreset, pushFillLatestOrderId, sendPushQuickTest, registerAdminPushDevice
} = mailMod;

const reconcileMod = createReconcileModule({
  $, arr, esc, q, toast, aj, fmtBank, fmtVnd, oTs, parseAny, normId, normSt, trimNum, pkgOf,
  fmtPkgOptionFormat, webLabel, fixMojibake, extractOrderPaymentNote,
  saveAdminSubTab, replaceCurrentAdminNav, go, logEvent, fetchAll, pollMain,
  getOrdersDb: () => ordersDb,
  getTxData: () => txData,
  setTxData: (v) => { txData = v; },
  getCurTxTab: () => curTxTab,
  setCurTxTab: (v) => { curTxTab = v; },
  getLastTxError: () => lastTxError,
  setLastTxError: (v) => { lastTxError = v; }
});
const {
  extractOrder, mergeTx, clearTxPoll, switchTxTab, loadTx, deleteTx, delBtn,
  renderTransactions, approveTransaction, renderExceptionsTab, manualMatchTx, rejectTxItem
} = reconcileMod;

const deadMod = createDeadSourcesModule({
  $, esc, q, toast, aj, api, nowMs, parseAny, fmtBank, detectProvider, PROV_LABELS,
  isLockedPoolUrl, linkBottom, saveAdminSubTab, replaceCurrentAdminNav,
  fetchAll, renderLinks, saveLinks, rmTomb, addTomb,
  getDeadDb: () => deadDb,
  setDeadDb: (v) => { deadDb = v; },
  getLinksDb: () => linksDb,
  setLinksDb: (v) => { linksDb = v; },
  getLinkPoolDb: () => linkPoolDb
});
const {
  switchDeadSubTab, deadLive, renderDead, renderDeadSources,
  hardDeleteSource, cleanUnusedSources, restoreLink, clearDeadLinks
} = deadMod;

const cmsMod = createCmsGuidesModule({
  $, arr, esc, q, toast, aj, cp, nowMs, fmtBank, buildAdminHistoryState, logEvent,
  getGuides: () => guides,
  getPD: () => PD
});
const {
  DEF_TABS, toSlug, safeUrl, guideTabList, artsOf,
  cmsEnsureTabs, ensureArts, initGuides, renderGuideAll, sanitizeCmsHtml, copyArtDeepLink,
  getEditorHtml, commitCms, cmsPersistGuideTabs, cmsUpdateTabField, cmsDelTabById, artDelInTab,
  setCms, openArt, artAdd, artDel, cmsAddTab, cmsDelTab, guideScroll, openLightbox,
  cmsGoto, cmsGotoArt, buildRichArticleView, scrollToHeadingText, toggleCmsLiveToc, cmsPrev,
  addArtFaqRow, delArtFaqRow, cmsUpdateArtFaq, renderArtFaqsUI, toggleRelatedArtPick,
  customCmsImageHandler, customCmsVideoHandler, openCmsCtaButtonModal, insertCmsDivider,
  renderCmsEditor, saveCms, closeCmsEditor, openCmsEditorForArt, addArticleToCategory,
  renderGuideCategoriesTree, moveGuideCatToPosition
} = cmsMod;

const faqFooterMod = createFaqFooterModule({
  $, esc, toast, saveCmsDb, broadcastAdminSync, logEvent,
  getCmsDb: () => cmsDb,
  getCurSettingsTab: () => curSettingsTab,
  switchSettingsTab
});
const {
  DEFAULT_FAQS, DEFAULT_SYS_ROUTES, FT_TEMPLATE, ftClone,
  loadAdminFaqs, renderFaqAdmin, addNewFaq, delFaq, toggleFaqVisibility, moveFaq, moveFaqToPosition,
  saveFaqs, switchFaqSubTab, switchFaqFooterPane, normRouteInput, loadRoutesConfigUI, saveRoutesConfig,
  ftColsFromDb, renderFtCols, ftAddCol, ftToggleColVis, ftDelCol, ftAddLink, ftDelLink,
  ftAddBackup, ftDelBackup, ftMoveBackup, ftAddSupportBtn, ftDelSupportBtn, ftMoveSupportBtn,
  renderFtSupportBtns,
  moveFtColToPosition, moveFtLinkToPosition, loadFooterConfigUI, saveFooterConfig,
  ftWpConvertFromLegacy, ftWpApplyPreset, ftWpToggleMode, ftWpUpdateTheme,
  ftWpSelect, ftWpSetGlobalThemeField,
  ftWpSetPreviewTheme, ftWpSetPreviewDevice, ftWpAddRow, ftWpDelRow, ftWpMoveRow, ftWpToggleRowVis,
  ftWpToggleRowDivider, ftWpSetRowLabel,
  ftWpAddCol, ftWpDelCol, ftWpSetColSpan, ftWpSetColMobile,
  ftWpAddWidget, ftWpAddBlockToSelected, ftWpDelWidget, ftWpDupWidget, ftWpMoveWidget,
  ftWpToggleWidget, ftWpToggleWidgetVis, ftWpUpdateWidgetField,
  ftWpMenuAddLink, ftWpMenuDelLink, ftWpMenuUpdateLink,
  ftWpMenuAddSubLink, ftWpMenuDelSubLink, ftWpMenuUpdateSubLink,
  renderFtWpStudio, renderFtWpInspector
} = faqFooterMod;
const addFaqRow = addNewFaq;
const saveFaqAdmin = saveFaqs;
const addFooterColumn = ftAddCol;

Object.assign(window, {
  mcSelectBlock, mcSetField, mcRequestStop, mcToggleAllRecs, mcToggleRec,
  loadPushStudioStatus, renderPushStudio, pushSelectTpl, pushSetField, pushToggleEvent, pushToggleMaster,
  pushInsertVar, pushResetTpl, pushSetPreviewMode, savePushStudioConfig, pushSelectSendMode,
  pushApplyQuickPreset, pushFillLatestOrderId, sendPushQuickTest, registerAdminPushDevice,
  cmsUpdateTabField, cmsDelTabById, artDelInTab,
  selectTopNoticeType, setTopNoticePreviewTheme, setTopNoticePreviewDevice,
  selectTopNoticeStyle, selectTopNoticePlacement, selectTopNoticeAccent, applyTopNoticePreset,
  addFaqRow, saveFaqAdmin, addNewFaq, saveFaqs, delFaq, moveFaq, toggleFaqVisibility,
  switchFaqFooterPane, addFooterColumn, ftAddCol, ftToggleColVis, ftDelCol, ftAddLink, ftDelLink,
  ftAddBackup, ftDelBackup, ftMoveBackup, ftAddSupportBtn, ftDelSupportBtn, ftMoveSupportBtn,
  renderFtSupportBtns,
  ftWpConvertFromLegacy, ftWpApplyPreset, ftWpToggleMode, ftWpUpdateTheme,
  ftWpSelect, ftWpSetGlobalThemeField,
  ftWpSetPreviewTheme, ftWpSetPreviewDevice, ftWpAddRow, ftWpDelRow, ftWpMoveRow, ftWpToggleRowVis,
  ftWpToggleRowDivider, ftWpSetRowLabel,
  ftWpAddCol, ftWpDelCol, ftWpSetColSpan, ftWpSetColMobile,
  ftWpAddWidget, ftWpAddBlockToSelected, ftWpDelWidget, ftWpDupWidget, ftWpMoveWidget,
  ftWpToggleWidget, ftWpToggleWidgetVis, ftWpUpdateWidgetField,
  ftWpMenuAddLink, ftWpMenuDelLink, ftWpMenuUpdateLink,
  ftWpMenuAddSubLink, ftWpMenuDelSubLink, ftWpMenuUpdateSubLink,
  renderFtWpStudio, renderFtWpInspector,
  saveFooterConfig, renderExceptionsTab, manualMatchTx, rejectTxItem, switchTxTab, switchDeadSubTab
});

function bootAdmin() {
  applyPrismTheme();
  if (TOKEN) startApp(false);
  else {
    buildTabs();
    $("loginWrap").classList.remove("hidden");
  }
}
if (document.readyState !== "loading") {
  bootAdmin();
} else {
  document.addEventListener("DOMContentLoaded", bootAdmin);
}

// Hàm tự động phục hồi tiếng Việt bị lỗi encoding Mojibake từ D1 Database
function fixMojibake(str) {
  if (!str || typeof str !== "string") return str || "";
  if (/Kh.*ng.*c.*m.*n.*v.*kh.*ng.*60.*ph.*t.*ti.*n/i.test(str)) {
    return "Không có mã đơn và không có đơn chờ nào trong vòng 60 phút trùng số tiền";
  }
  if (/Kh.*p.*t.*ng.*ti.*n.*v.*o.*tr.*c/i.test(str)) {
    return "Khớp tự động - tiền vào trước";
  }
  if (/Ch.*a.*c.*m.*n.*ch.*n.*t.*i/i.test(str)) {
    return "Chưa có mã đơn - chờ đơn tới rồi tự khớp";
  }
  if (/Thi.*u.*ti.*n/i.test(str)) {
    return str.replace(/Thi.*u\s+ti.*n/i, "Thiếu tiền");
  }
  if (/Th.*a.*ti.*n/i.test(str)) {
    return str.replace(/Th.*a\s+ti.*n/i, "Thừa tiền");
  }
  if (/[\u00C0-\u00DF][\u0080-\u00BF]|\u00C3|\u00C4|\u00C5|\u00C6|\u00E1|\u00E0/.test(str)) {
    try {
      const bytes = new Uint8Array([...str].map(c => c.charCodeAt(0) & 0xff));
      const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      if (decoded && !decoded.includes("\uFFFD")) return decoded;
    } catch (e) {}
  }
  return str;
}
window.fixMojibake = fixMojibake;

// Nút Làm sạch giao dịch D1: Xác nhận và xóa sạch dữ liệu đối soát mà không ảnh hưởng đơn hàng
async function clearAllTransactions() {
  if (!confirm("CẢNH BÁO: Thao tác này sẽ xóa toàn bộ dữ liệu giao dịch đối soát D1 (cả 2 tab Đối soát D1 và Ngoại lệ).\n\nĐơn hàng và luồng cấp link VPN vẫn được bảo vệ 100% không bị ảnh hưởng.\n\nBạn có chắc chắn muốn làm sạch toàn bộ?")) return;
  try {
    const res = await aj("/api/admin/tx/clear", { method: "POST" });
    if (!res || res.ok === false) throw new Error(res?.error || "D1 từ chối thao tác làm sạch");
    txData = [];
    renderTransactions();
    renderExceptionsTab();
    toast(`Đã làm sạch toàn bộ giao dịch D1 (${res.deleted || 0} dòng)!`);
    logEvent("warn", "admin", "Làm sạch toàn bộ giao dịch D1");
  } catch (e) {
    toast("Lỗi làm sạch D1: " + e.message, "err");
  }
}
window.clearAllTransactions = clearAllTransactions;


// Expose all admin functions and state to window for HTML inline event handlers
if (typeof window !== 'undefined') {
  const _exposed = [['mcSetMobilePane', typeof mcSetMobilePane !== 'undefined' ? mcSetMobilePane : undefined], ['closeAdminModal', typeof closeAdminModal !== 'undefined' ? closeAdminModal : undefined], ['renderGiftRulesAdmin', typeof renderGiftRulesAdmin !== 'undefined' ? renderGiftRulesAdmin : undefined], ['openAddGiftRuleModal', typeof openAddGiftRuleModal !== 'undefined' ? openAddGiftRuleModal : undefined], ['closeGiftRuleModal', typeof closeGiftRuleModal !== 'undefined' ? closeGiftRuleModal : undefined], ['saveGiftRuleModal', typeof saveGiftRuleModal !== 'undefined' ? saveGiftRuleModal : undefined], ['toggleGiftRuleStatus', typeof toggleGiftRuleStatus !== 'undefined' ? toggleGiftRuleStatus : undefined], ['deleteGiftRuleItem', typeof deleteGiftRuleItem !== 'undefined' ? deleteGiftRuleItem : undefined], ['updateGiftRulePkgCheckboxes', typeof updateGiftRulePkgCheckboxes !== 'undefined' ? updateGiftRulePkgCheckboxes : undefined], ['renderFlashSaleAdmin', typeof renderFlashSaleAdmin !== 'undefined' ? renderFlashSaleAdmin : undefined], ['saveFlashSaleConfig', typeof saveFlashSaleConfig !== 'undefined' ? saveFlashSaleConfig : undefined], ['renderCouponAdmin', typeof renderCouponAdmin !== 'undefined' ? renderCouponAdmin : undefined], ['toggleCouponStatus', typeof toggleCouponStatus !== 'undefined' ? toggleCouponStatus : undefined], ['deleteCouponItem', typeof deleteCouponItem !== 'undefined' ? deleteCouponItem : undefined], ['openAddCouponModal', typeof openAddCouponModal !== 'undefined' ? openAddCouponModal : undefined], ['closeCouponModal', typeof closeCouponModal !== 'undefined' ? closeCouponModal : undefined], ['saveCouponModal', typeof saveCouponModal !== 'undefined' ? saveCouponModal : undefined], ['saveRevRates', typeof saveRevRates !== 'undefined' ? saveRevRates : undefined], ['syncPublicPackagesPayload', typeof syncPublicPackagesPayload !== 'undefined' ? syncPublicPackagesPayload : undefined], ['toggleCouponCheckoutInput', typeof toggleCouponCheckoutInput !== 'undefined' ? toggleCouponCheckoutInput : undefined], ['renderExceptionsTab', typeof renderExceptionsTab !== 'undefined' ? renderExceptionsTab : undefined], ['manualMatchTx', typeof manualMatchTx !== 'undefined' ? manualMatchTx : undefined], ['rejectTxItem', typeof rejectTxItem !== 'undefined' ? rejectTxItem : undefined], ['toast', typeof toast !== 'undefined' ? toast : undefined], ['autoGrow', typeof autoGrow !== 'undefined' ? autoGrow : undefined], ['parseAny', typeof parseAny !== 'undefined' ? parseAny : undefined], ['tickClocks', typeof tickClocks !== 'undefined' ? tickClocks : undefined], ['paintTimeUI', typeof paintTimeUI !== 'undefined' ? paintTimeUI : undefined], ['pickTz', typeof pickTz !== 'undefined' ? pickTz : undefined], ['applySim', typeof applySim !== 'undefined' ? applySim : undefined], ['clearSim', typeof clearSim !== 'undefined' ? clearSim : undefined], ['pkgOf', typeof pkgOf !== 'undefined' ? pkgOf : undefined], ['ordMonths', typeof ordMonths !== 'undefined' ? ordMonths : undefined], ['webLabel', typeof webLabel !== 'undefined' ? webLabel : undefined], ['getMe', typeof getMe !== 'undefined' ? getMe : undefined], ['linkBottom', typeof linkBottom !== 'undefined' ? linkBottom : undefined], ['api', typeof api !== 'undefined' ? api : undefined], ['toLogin', typeof toLogin !== 'undefined' ? toLogin : undefined], ['doLogin', typeof doLogin !== 'undefined' ? doLogin : undefined], ['doLogout', typeof doLogout !== 'undefined' ? doLogout : undefined], ['resetAndHardReload', typeof resetAndHardReload !== 'undefined' ? resetAndHardReload : undefined], ['healLinks', typeof healLinks !== 'undefined' ? healLinks : undefined], ['applyPoll', typeof applyPoll !== 'undefined' ? applyPoll : undefined], ['fetchAll', typeof fetchAll !== 'undefined' ? fetchAll : undefined], ['pollMain', typeof pollMain !== 'undefined' ? pollMain : undefined], ['switchPkgSubTab', typeof switchPkgSubTab !== 'undefined' ? switchPkgSubTab : undefined], ['buildTabs', typeof buildTabs !== 'undefined' ? buildTabs : undefined], ['go', typeof go !== 'undefined' ? go : undefined], ['switchOrdTab', typeof switchOrdTab !== 'undefined' ? switchOrdTab : undefined], ['ordCard', typeof ordCard !== 'undefined' ? ordCard : undefined], ['renderOrd', typeof renderOrd !== 'undefined' ? renderOrd : undefined], ['updateOrderTogglesUI', typeof updateOrderTogglesUI !== 'undefined' ? updateOrderTogglesUI : undefined], ['autoFillNickname', typeof autoFillNickname !== 'undefined' ? autoFillNickname : undefined], ['updMonths', typeof updMonths !== 'undefined' ? updMonths : undefined], ['updAmountUi', typeof updAmountUi !== 'undefined' ? updAmountUi : undefined], ['fillAmount', typeof fillAmount !== 'undefined' ? fillAmount : undefined], ['getOrderAnchorTs', typeof getOrderAnchorTs !== 'undefined' ? getOrderAnchorTs : undefined], ['autoFillDays', typeof autoFillDays !== 'undefined' ? autoFillDays : undefined], ['onPkgChange', typeof onPkgChange !== 'undefined' ? onPkgChange : undefined], ['onMethodChange', typeof onMethodChange !== 'undefined' ? onMethodChange : undefined], ['recalcExpFromDays', typeof recalcExpFromDays !== 'undefined' ? recalcExpFromDays : undefined], ['recalcDaysFromExp', typeof recalcDaysFromExp !== 'undefined' ? recalcDaysFromExp : undefined], ['togSF', typeof togSF !== 'undefined' ? togSF : undefined], ['syncUpg', typeof syncUpg !== 'undefined' ? syncUpg : undefined], ['readModal', typeof readModal !== 'undefined' ? readModal : undefined], ['openOrdModal', typeof openOrdModal !== 'undefined' ? openOrdModal : undefined], ['saveOrd', typeof saveOrd !== 'undefined' ? saveOrd : undefined], ['delOrd', typeof delOrd !== 'undefined' ? delOrd : undefined], ['getMissingOrders', typeof getMissingOrders !== 'undefined' ? getMissingOrders : undefined], ['updateCheckBadge', typeof updateCheckBadge !== 'undefined' ? updateCheckBadge : undefined], ['renderCheckTab', typeof renderCheckTab !== 'undefined' ? renderCheckTab : undefined], ['saveCheckManual', typeof saveCheckManual !== 'undefined' ? saveCheckManual : undefined], ['healSingleOrder', typeof healSingleOrder !== 'undefined' ? healSingleOrder : undefined], ['healAllMissingWithProgress', typeof healAllMissingWithProgress !== 'undefined' ? healAllMissingWithProgress : undefined], ['mailRender', typeof mailRender !== 'undefined' ? mailRender : undefined], ['orderVars', typeof orderVars !== 'undefined' ? orderVars : undefined], ['sendExpMail', typeof sendExpMail !== 'undefined' ? sendExpMail : undefined], ['sendZaloMail', typeof sendZaloMail !== 'undefined' ? sendZaloMail : undefined], ['revList', typeof revList !== 'undefined' ? revList : undefined], ['costSum', typeof costSum !== 'undefined' ? costSum : undefined], ['monthTotals', typeof monthTotals !== 'undefined' ? monthTotals : undefined], ['renderRevenue', typeof renderRevenue !== 'undefined' ? renderRevenue : undefined], ['revOver', typeof revOver !== 'undefined' ? revOver : undefined], ['revPay', typeof revPay !== 'undefined' ? revPay : undefined], ['revPayDetail', typeof revPayDetail !== 'undefined' ? revPayDetail : undefined], ['revCost', typeof revCost !== 'undefined' ? revCost : undefined], ['addCost', typeof addCost !== 'undefined' ? addCost : undefined], ['delCost', typeof delCost !== 'undefined' ? delCost : undefined], ['tplToMc', typeof tplToMc !== 'undefined' ? tplToMc : undefined], ['mcSampleVars', typeof mcSampleVars !== 'undefined' ? mcSampleVars : undefined], ['mcRenderTabs', typeof mcRenderTabs !== 'undefined' ? mcRenderTabs : undefined], ['mcRenderPresetOptions', typeof mcRenderPresetOptions !== 'undefined' ? mcRenderPresetOptions : undefined], ['mcLoadPreset', typeof mcLoadPreset !== 'undefined' ? mcLoadPreset : undefined], ['mcSwitchTab', typeof mcSwitchTab !== 'undefined' ? mcSwitchTab : undefined], ['renderMailComposer', typeof renderMailComposer !== 'undefined' ? renderMailComposer : undefined], ['mcInsertVar', typeof mcInsertVar !== 'undefined' ? mcInsertVar : undefined], ['mcRenderEditor', typeof mcRenderEditor !== 'undefined' ? mcRenderEditor : undefined], ['mcPreview', typeof mcPreview !== 'undefined' ? mcPreview : undefined], ['mcSet', typeof mcSet !== 'undefined' ? mcSet : undefined], ['mcAdd', typeof mcAdd !== 'undefined' ? mcAdd : undefined], ['mcMove', typeof mcMove !== 'undefined' ? mcMove : undefined], ['mcDel', typeof mcDel !== 'undefined' ? mcDel : undefined], ['mcPickColor', typeof mcPickColor !== 'undefined' ? mcPickColor : undefined], ['mcColorInput', typeof mcColorInput !== 'undefined' ? mcColorInput : undefined], ['mcGrad', typeof mcGrad !== 'undefined' ? mcGrad : undefined], ['mcSaveTemplate', typeof mcSaveTemplate !== 'undefined' ? mcSaveTemplate : undefined], ['mcExtraAction', typeof mcExtraAction !== 'undefined' ? mcExtraAction : undefined], ['mcScan', typeof mcScan !== 'undefined' ? mcScan : undefined], ['mcRenderRecs', typeof mcRenderRecs !== 'undefined' ? mcRenderRecs : undefined], ['mcSend', typeof mcSend !== 'undefined' ? mcSend : undefined], ['dataPriceLabel', typeof dataPriceLabel !== 'undefined' ? dataPriceLabel : undefined], ['renderDataRequests', typeof renderDataRequests !== 'undefined' ? renderDataRequests : undefined], ['sendDataReport', typeof sendDataReport !== 'undefined' ? sendDataReport : undefined], ['delDataRequest', typeof delDataRequest !== 'undefined' ? delDataRequest : undefined], ['clearDataRequests', typeof clearDataRequests !== 'undefined' ? clearDataRequests : undefined], ['toggleDataRequestSeen', typeof toggleDataRequestSeen !== 'undefined' ? toggleDataRequestSeen : undefined], ['markAllDataRequestsSeen', typeof markAllDataRequestsSeen !== 'undefined' ? markAllDataRequestsSeen : undefined], ['switchTxTab', typeof switchTxTab !== 'undefined' ? switchTxTab : undefined], ['mergeTx', typeof mergeTx !== 'undefined' ? mergeTx : undefined], ['loadTx', typeof loadTx !== 'undefined' ? loadTx : undefined], ['deleteTx', typeof deleteTx !== 'undefined' ? deleteTx : undefined], ['renderTransactions', typeof renderTransactions !== 'undefined' ? renderTransactions : undefined], ['approveTransaction', typeof approveTransaction !== 'undefined' ? approveTransaction : undefined], ['detectProvider', typeof detectProvider !== 'undefined' ? detectProvider : undefined], ['buildMasked', typeof buildMasked !== 'undefined' ? buildMasked : undefined], ['openRootEditModal', typeof openRootEditModal !== 'undefined' ? openRootEditModal : undefined], ['toggleClusterSpecs', typeof toggleClusterSpecs !== 'undefined' ? toggleClusterSpecs : undefined], ['renderLinks', typeof renderLinks !== 'undefined' ? renderLinks : undefined], ['saveRootEdit', typeof saveRootEdit !== 'undefined' ? saveRootEdit : undefined], ['createLink', typeof createLink !== 'undefined' ? createLink : undefined], ['openLnkModal', typeof openLnkModal !== 'undefined' ? openLnkModal : undefined], ['saveLnkEdit', typeof saveLnkEdit !== 'undefined' ? saveLnkEdit : undefined], ['toggleLock', typeof toggleLock !== 'undefined' ? toggleLock : undefined], ['delLink', typeof delLink !== 'undefined' ? delLink : undefined], ['sortAllLinks', typeof sortAllLinks !== 'undefined' ? sortAllLinks : undefined], ['triggerGitHub', typeof triggerGitHub !== 'undefined' ? triggerGitHub : undefined], ['runGC', typeof runGC !== 'undefined' ? runGC : undefined], ['rebuildAllMAP', typeof rebuildAllMAP !== 'undefined' ? rebuildAllMAP : undefined], ['getDefaultAdminPkgs', typeof getDefaultAdminPkgs !== 'undefined' ? getDefaultAdminPkgs : undefined], ['hydrateTopNoticeForm', typeof hydrateTopNoticeForm !== 'undefined' ? hydrateTopNoticeForm : undefined], ['renderTopNoticeAdminPreview', typeof renderTopNoticeAdminPreview !== 'undefined' ? renderTopNoticeAdminPreview : undefined], ['onTopNoticeToggle', typeof onTopNoticeToggle !== 'undefined' ? onTopNoticeToggle : undefined], ['saveTopNotice', typeof saveTopNotice !== 'undefined' ? saveTopNotice : undefined], ['loadAdminPkgs', typeof loadAdminPkgs !== 'undefined' ? loadAdminPkgs : undefined], ['toggleHidePkg', typeof toggleHidePkg !== 'undefined' ? toggleHidePkg : undefined], ['renderPkgAdmin', typeof renderPkgAdmin !== 'undefined' ? renderPkgAdmin : undefined], ['addPkgFeature', typeof addPkgFeature !== 'undefined' ? addPkgFeature : undefined], ['updatePkgFeature', typeof updatePkgFeature !== 'undefined' ? updatePkgFeature : undefined], ['delPkgFeature', typeof delPkgFeature !== 'undefined' ? delPkgFeature : undefined], ['toggleLifetimePkg', typeof toggleLifetimePkg !== 'undefined' ? toggleLifetimePkg : undefined], ['togglePkgCat', typeof togglePkgCat !== 'undefined' ? togglePkgCat : undefined], ['addNewCustomPkg', typeof addNewCustomPkg !== 'undefined' ? addNewCustomPkg : undefined], ['delPkg', typeof delPkg !== 'undefined' ? delPkg : undefined], ['saveAllPkgs', typeof saveAllPkgs !== 'undefined' ? saveAllPkgs : undefined], ['relinkScanRun', typeof relinkScanRun !== 'undefined' ? relinkScanRun : undefined], ['relinkMapRun', typeof relinkMapRun !== 'undefined' ? relinkMapRun : undefined], ['relinkApply', typeof relinkApply !== 'undefined' ? relinkApply : undefined], ['switchDeadSubTab', typeof switchDeadSubTab !== 'undefined' ? switchDeadSubTab : undefined], ['renderDead', typeof renderDead !== 'undefined' ? renderDead : undefined], ['renderDeadSources', typeof renderDeadSources !== 'undefined' ? renderDeadSources : undefined], ['hardDeleteSource', typeof hardDeleteSource !== 'undefined' ? hardDeleteSource : undefined], ['cleanUnusedSources', typeof cleanUnusedSources !== 'undefined' ? cleanUnusedSources : undefined], ['restoreLink', typeof restoreLink !== 'undefined' ? restoreLink : undefined], ['clearDeadLinks', typeof clearDeadLinks !== 'undefined' ? clearDeadLinks : undefined], ['cmsEnsureTabs', typeof cmsEnsureTabs !== 'undefined' ? cmsEnsureTabs : undefined], ['ensureArts', typeof ensureArts !== 'undefined' ? ensureArts : undefined], ['initGuides', typeof initGuides !== 'undefined' ? initGuides : undefined], ['renderGuideAll', typeof renderGuideAll !== 'undefined' ? renderGuideAll : undefined], ['copyArtDeepLink', typeof copyArtDeepLink !== 'undefined' ? copyArtDeepLink : undefined], ['getEditorHtml', typeof getEditorHtml !== 'undefined' ? getEditorHtml : undefined], ['commitCms', typeof commitCms !== 'undefined' ? commitCms : undefined], ['setCms', typeof setCms !== 'undefined' ? setCms : undefined], ['openArt', typeof openArt !== 'undefined' ? openArt : undefined], ['artAdd', typeof artAdd !== 'undefined' ? artAdd : undefined], ['artDel', typeof artDel !== 'undefined' ? artDel : undefined], ['cmsAddTab', typeof cmsAddTab !== 'undefined' ? cmsAddTab : undefined], ['cmsDelTab', typeof cmsDelTab !== 'undefined' ? cmsDelTab : undefined], ['bStyle', typeof bStyle !== 'undefined' ? bStyle : undefined], ['guideScroll', typeof guideScroll !== 'undefined' ? guideScroll : undefined], ['openLightbox', typeof openLightbox !== 'undefined' ? openLightbox : undefined], ['cmsGoto', typeof cmsGoto !== 'undefined' ? cmsGoto : undefined], ['cmsGotoArt', typeof cmsGotoArt !== 'undefined' ? cmsGotoArt : undefined], ['buildRichArticleView', typeof buildRichArticleView !== 'undefined' ? buildRichArticleView : undefined], ['scrollToHeadingText', typeof scrollToHeadingText !== 'undefined' ? scrollToHeadingText : undefined], ['cmsPrev', typeof cmsPrev !== 'undefined' ? cmsPrev : undefined], ['addArtFaqRow', typeof addArtFaqRow !== 'undefined' ? addArtFaqRow : undefined], ['delArtFaqRow', typeof delArtFaqRow !== 'undefined' ? delArtFaqRow : undefined], ['renderArtFaqsUI', typeof renderArtFaqsUI !== 'undefined' ? renderArtFaqsUI : undefined], ['toggleRelatedArtPick', typeof toggleRelatedArtPick !== 'undefined' ? toggleRelatedArtPick : undefined], ['renderCmsEditor', typeof renderCmsEditor !== 'undefined' ? renderCmsEditor : undefined], ['saveCms', typeof saveCms !== 'undefined' ? saveCms : undefined], ['closeCmsEditor', typeof closeCmsEditor !== 'undefined' ? closeCmsEditor : undefined], ['openCmsEditorForArt', typeof openCmsEditorForArt !== 'undefined' ? openCmsEditorForArt : undefined], ['addArticleToCategory', typeof addArticleToCategory !== 'undefined' ? addArticleToCategory : undefined], ['renderGuideCategoriesTree', typeof renderGuideCategoriesTree !== 'undefined' ? renderGuideCategoriesTree : undefined], ['switchCheckSubTab', typeof switchCheckSubTab !== 'undefined' ? switchCheckSubTab : undefined], ['switchSettingsTab', typeof switchSettingsTab !== 'undefined' ? switchSettingsTab : undefined], ['showCronLog', typeof showCronLog !== 'undefined' ? showCronLog : undefined], ['renderRouteRows', typeof renderRouteRows !== 'undefined' ? renderRouteRows : undefined], ['saveRouting', typeof saveRouting !== 'undefined' ? saveRouting : undefined], ['checkBlurValidity', typeof checkBlurValidity !== 'undefined' ? checkBlurValidity : undefined], ['renderBlurRows', typeof renderBlurRows !== 'undefined' ? renderBlurRows : undefined], ['renderVerifyRows', typeof renderVerifyRows !== 'undefined' ? renderVerifyRows : undefined], ['saveBlur', typeof saveBlur !== 'undefined' ? saveBlur : undefined], ['saveVerifyConfig', typeof saveVerifyConfig !== 'undefined' ? saveVerifyConfig : undefined], ['renderDockRows', typeof renderDockRows !== 'undefined' ? renderDockRows : undefined], ['dockPv', typeof dockPv !== 'undefined' ? dockPv : undefined], ['readDockRows', typeof readDockRows !== 'undefined' ? readDockRows : undefined], ['addDockIcon', typeof addDockIcon !== 'undefined' ? addDockIcon : undefined], ['removeDockIcon', typeof removeDockIcon !== 'undefined' ? removeDockIcon : undefined], ['saveDock', typeof saveDock !== 'undefined' ? saveDock : undefined], ['loadAdminFaqs', typeof loadAdminFaqs !== 'undefined' ? loadAdminFaqs : undefined], ['renderFaqAdmin', typeof renderFaqAdmin !== 'undefined' ? renderFaqAdmin : undefined], ['addNewFaq', typeof addNewFaq !== 'undefined' ? addNewFaq : undefined], ['delFaq', typeof delFaq !== 'undefined' ? delFaq : undefined], ['moveFaq', typeof moveFaq !== 'undefined' ? moveFaq : undefined], ['saveFaqs', typeof saveFaqs !== 'undefined' ? saveFaqs : undefined], ['switchFaqSubTab', typeof switchFaqSubTab !== 'undefined' ? switchFaqSubTab : undefined], ['normRouteInput', typeof normRouteInput !== 'undefined' ? normRouteInput : undefined], ['loadRoutesConfigUI', typeof loadRoutesConfigUI !== 'undefined' ? loadRoutesConfigUI : undefined], ['saveRoutesConfig', typeof saveRoutesConfig !== 'undefined' ? saveRoutesConfig : undefined], ['ftColsFromDb', typeof ftColsFromDb !== 'undefined' ? ftColsFromDb : undefined], ['renderFtCols', typeof renderFtCols !== 'undefined' ? renderFtCols : undefined], ['ftAddCol', typeof ftAddCol !== 'undefined' ? ftAddCol : undefined], ['ftDelCol', typeof ftDelCol !== 'undefined' ? ftDelCol : undefined], ['ftAddLink', typeof ftAddLink !== 'undefined' ? ftAddLink : undefined], ['ftDelLink', typeof ftDelLink !== 'undefined' ? ftDelLink : undefined], ['loadFooterConfigUI', typeof loadFooterConfigUI !== 'undefined' ? loadFooterConfigUI : undefined], ['saveFooterConfig', typeof saveFooterConfig !== 'undefined' ? saveFooterConfig : undefined], ['ftToggleColVis', typeof ftToggleColVis !== 'undefined' ? ftToggleColVis : undefined], ['ftAddBackup', typeof ftAddBackup !== 'undefined' ? ftAddBackup : undefined], ['ftDelBackup', typeof ftDelBackup !== 'undefined' ? ftDelBackup : undefined], ['ftMoveBackup', typeof ftMoveBackup !== 'undefined' ? ftMoveBackup : undefined], ['ftAddSupportBtn', typeof ftAddSupportBtn !== 'undefined' ? ftAddSupportBtn : undefined], ['ftDelSupportBtn', typeof ftDelSupportBtn !== 'undefined' ? ftDelSupportBtn : undefined], ['ftMoveSupportBtn', typeof ftMoveSupportBtn !== 'undefined' ? ftMoveSupportBtn : undefined], ['toggleFaqVisibility', typeof toggleFaqVisibility !== 'undefined' ? toggleFaqVisibility : undefined], ['switchFaqFooterPane', typeof switchFaqFooterPane !== 'undefined' ? switchFaqFooterPane : undefined], ['mcSelectBlock', typeof mcSelectBlock !== 'undefined' ? mcSelectBlock : undefined], ['saveQrExpireSeconds', typeof saveQrExpireSeconds !== 'undefined' ? saveQrExpireSeconds : undefined], ['switchWebAdminTab', typeof switchWebAdminTab !== 'undefined' ? switchWebAdminTab : undefined], ['loadWebAdminUI', typeof loadWebAdminUI !== 'undefined' ? loadWebAdminUI : undefined], ['loadSettingsUI', typeof loadSettingsUI !== 'undefined' ? loadSettingsUI : undefined], ['saveEmailPerm', typeof saveEmailPerm !== 'undefined' ? saveEmailPerm : undefined], ['initAdminNotifyUI', typeof initAdminNotifyUI !== 'undefined' ? initAdminNotifyUI : undefined], ['updateAdminNotifyStatusUI', typeof updateAdminNotifyStatusUI !== 'undefined' ? updateAdminNotifyStatusUI : undefined], ['saveAdminNotifyPerm', typeof saveAdminNotifyPerm !== 'undefined' ? saveAdminNotifyPerm : undefined], ['saveCronCfg', typeof saveCronCfg !== 'undefined' ? saveCronCfg : undefined], ['runCronNow', typeof runCronNow !== 'undefined' ? runCronNow : undefined], ['loadStatus', typeof loadStatus !== 'undefined' ? loadStatus : undefined], ['qBar', typeof qBar !== 'undefined' ? qBar : undefined], ['mailProvCard', typeof mailProvCard !== 'undefined' ? mailProvCard : undefined], ['selectMailProvider', typeof selectMailProvider !== 'undefined' ? selectMailProvider : undefined], ['saveMailProvider', typeof saveMailProvider !== 'undefined' ? saveMailProvider : undefined], ['renderMailProvCards', typeof renderMailProvCards !== 'undefined' ? renderMailProvCards : undefined], ['loadQuota', typeof loadQuota !== 'undefined' ? loadQuota : undefined], ['loadLogs', typeof loadLogs !== 'undefined' ? loadLogs : undefined], ['renderLogs', typeof renderLogs !== 'undefined' ? renderLogs : undefined], ['renderDev', typeof renderDev !== 'undefined' ? renderDev : undefined], ['delDev', typeof delDev !== 'undefined' ? delDev : undefined], ['migrateDates', typeof migrateDates !== 'undefined' ? migrateDates : undefined], ['migratePkg', typeof migratePkg !== 'undefined' ? migratePkg : undefined], ['loadFulfillmentConfig', typeof loadFulfillmentConfig !== 'undefined' ? loadFulfillmentConfig : undefined], ['renderFulfillmentUI', typeof renderFulfillmentUI !== 'undefined' ? renderFulfillmentUI : undefined], ['selectFailoverPolicy', typeof selectFailoverPolicy !== 'undefined' ? selectFailoverPolicy : undefined], ['updateFailoverPolicyUI', typeof updateFailoverPolicyUI !== 'undefined' ? updateFailoverPolicyUI : undefined], ['saveFulfillmentMapping', typeof saveFulfillmentMapping !== 'undefined' ? saveFulfillmentMapping : undefined], ['saveFailoverPolicy', typeof saveFailoverPolicy !== 'undefined' ? saveFailoverPolicy : undefined], ['startApp', typeof startApp !== 'undefined' ? startApp : undefined], ['restoreAdminScroll', typeof restoreAdminScroll !== 'undefined' ? restoreAdminScroll : undefined], ['updateTestModeUI', typeof updateTestModeUI !== 'undefined' ? updateTestModeUI : undefined], ['testPingProd', typeof testPingProd !== 'undefined' ? testPingProd : undefined], ['testTelegramBot', typeof testTelegramBot !== 'undefined' ? testTelegramBot : undefined], ['triggerTelegramKvBackupNow', typeof triggerTelegramKvBackupNow !== 'undefined' ? triggerTelegramKvBackupNow : undefined], ['resetTelegramStt', typeof resetTelegramStt !== 'undefined' ? resetTelegramStt : undefined], ['triggerTelegramBackupNow', typeof triggerTelegramBackupNow !== 'undefined' ? triggerTelegramBackupNow : undefined], ['SITE_KEY', typeof SITE_KEY !== 'undefined' ? SITE_KEY : undefined], ['API', typeof API !== 'undefined' ? API : undefined], ['PDS', typeof PDS !== 'undefined' ? PDS : undefined], ['PD', typeof PD !== 'undefined' ? PD : undefined], ['GH_REPO', typeof GH_REPO !== 'undefined' ? GH_REPO : undefined], ['PKG_LIST', typeof PKG_LIST !== 'undefined' ? PKG_LIST : undefined], ['TABS', typeof TABS !== 'undefined' ? TABS : undefined], ['PKG_DB', typeof PKG_DB !== 'undefined' ? PKG_DB : undefined], ['$', typeof $ !== 'undefined' ? $ : undefined], ['arr', typeof arr !== 'undefined' ? arr : undefined], ['esc', typeof esc !== 'undefined' ? esc : undefined], ['q', typeof q !== 'undefined' ? q : undefined], ['cm', typeof closeAdminModal !== 'undefined' ? closeAdminModal : undefined], ['genId', typeof genId !== 'undefined' ? genId : undefined], ['genHex', typeof genHex !== 'undefined' ? genHex : undefined], ['normId', typeof normId !== 'undefined' ? normId : undefined], ['isLife', typeof isLife !== 'undefined' ? isLife : undefined], ['normSt', typeof normSt !== 'undefined' ? normSt : undefined], ['getT', typeof getT !== 'undefined' ? getT : undefined], ['trimNum', typeof trimNum !== 'undefined' ? trimNum : undefined], ['VND_SEP', typeof VND_SEP !== 'undefined' ? VND_SEP : undefined], ['fmtVnd', typeof fmtVnd !== 'undefined' ? fmtVnd : undefined], ['Toast', typeof Toast !== 'undefined' ? Toast : undefined], ['cp', typeof cp !== 'undefined' ? cp : undefined], ['sleep', typeof sleep !== 'undefined' ? sleep : undefined], ['off', typeof off !== 'undefined' ? off : undefined], ['TZN', typeof TZN !== 'undefined' ? TZN : undefined], ['nowMs', typeof nowMs !== 'undefined' ? nowMs : undefined], ['fmtBank', typeof fmtBank !== 'undefined' ? fmtBank : undefined], ['oTs', typeof oTs !== 'undefined' ? oTs : undefined], ['dmyOf', typeof dmyOf !== 'undefined' ? dmyOf : undefined], ['parseDmy', typeof parseDmy !== 'undefined' ? parseDmy : undefined], ['expEnd', typeof expEnd !== 'undefined' ? expEnd : undefined], ['monthInfo', typeof monthInfo !== 'undefined' ? monthInfo : undefined], ['fmtFull', typeof fmtFull !== 'undefined' ? fmtFull : undefined], ['OLD_BY_DATA', typeof OLD_BY_DATA !== 'undefined' ? OLD_BY_DATA : undefined], ['pkgLabel', typeof pkgLabel !== 'undefined' ? pkgLabel : undefined], ['fmtMonths', typeof fmtMonths !== 'undefined' ? fmtMonths : undefined], ['myWebIndex', typeof myWebIndex !== 'undefined' ? myWebIndex : undefined], ['payOf', typeof payOf !== 'undefined' ? payOf : undefined], ['TOKEN', typeof TOKEN !== 'undefined' ? TOKEN : undefined], ['myDev', typeof myDev !== 'undefined' ? myDev : undefined], ['aj', typeof aj !== 'undefined' ? aj : undefined], ['logEvent', typeof logEvent !== 'undefined' ? logEvent : undefined], ['ordersDb', typeof ordersDb !== 'undefined' ? ordersDb : undefined], ['curOrdTab', typeof curOrdTab !== 'undefined' ? curOrdTab : undefined], ['isMailMaster', typeof isMailMaster !== 'undefined' ? isMailMaster : undefined], ['expLocked', typeof expLocked !== 'undefined' ? expLocked : undefined], ['lockFulfillOn', typeof lockFulfillOn !== 'undefined' ? lockFulfillOn : undefined], ['mailOnSaveOn', typeof mailOnSaveOn !== 'undefined' ? mailOnSaveOn : undefined], ['manualEditOn', typeof manualEditOn !== 'undefined' ? manualEditOn : undefined], ['tombGet', typeof tombGet !== 'undefined' ? tombGet : undefined], ['tombSet', typeof tombSet !== 'undefined' ? tombSet : undefined], ['addTomb', typeof addTomb !== 'undefined' ? addTomb : undefined], ['rmTomb', typeof rmTomb !== 'undefined' ? rmTomb : undefined], ['isDeleted', typeof isDeleted !== 'undefined' ? isDeleted : undefined], ['isLockedPoolUrl', typeof isLockedPoolUrl !== 'undefined' ? isLockedPoolUrl : undefined], ['ordAmountTxt', typeof ordAmountTxt !== 'undefined' ? ordAmountTxt : undefined], ['curUpg', typeof curUpg !== 'undefined' ? curUpg : undefined], ['healAllMissing', typeof healAllMissing !== 'undefined' ? healAllMissing : undefined], ['htmlEscape', typeof htmlEscape !== 'undefined' ? htmlEscape : undefined], ['sendMailClient', typeof sendMailClient !== 'undefined' ? sendMailClient : undefined], ['mailGrad', typeof mailGrad !== 'undefined' ? mailGrad : undefined], ['mailShell', typeof mailShell !== 'undefined' ? mailShell : undefined], ['mailIdBox', typeof mailIdBox !== 'undefined' ? mailIdBox : undefined], ['mailPortal', typeof mailPortal !== 'undefined' ? mailPortal : undefined], ['mailBtn', typeof mailBtn !== 'undefined' ? mailBtn : undefined], ['mailSupport', typeof mailSupport !== 'undefined' ? mailSupport : undefined], ['TPL_THEME', typeof TPL_THEME !== 'undefined' ? TPL_THEME : undefined], ['P0', typeof P0 !== 'undefined' ? P0 : undefined], ['SYS_TPL', typeof SYS_TPL !== 'undefined' ? SYS_TPL : undefined], ['getTpl', typeof getTpl !== 'undefined' ? getTpl : undefined], ['subjVars', typeof subjVars !== 'undefined' ? subjVars : undefined], ['mailKeyOf', typeof mailKeyOf !== 'undefined' ? mailKeyOf : undefined], ['mailSuccess', typeof mailSuccess !== 'undefined' ? mailSuccess : undefined], ['mailFailed', typeof mailFailed !== 'undefined' ? mailFailed : undefined], ['mailExp', typeof mailExp !== 'undefined' ? mailExp : undefined], ['mailZalo', typeof mailZalo !== 'undefined' ? mailZalo : undefined], ['dataVars', typeof dataVars !== 'undefined' ? dataVars : undefined], ['mailData', typeof mailData !== 'undefined' ? mailData : undefined], ['revTab', typeof revTab !== 'undefined' ? revTab : undefined], ['REV_TABS', typeof REV_TABS !== 'undefined' ? REV_TABS : undefined], ['setRevTab', typeof setRevTab !== 'undefined' ? setRevTab : undefined], ['setRevPayView', typeof setRevPayView !== 'undefined' ? setRevPayView : undefined], ['setRevMonth', typeof setRevMonth !== 'undefined' ? setRevMonth : undefined], ['mcToHtml', typeof mcToHtml !== 'undefined' ? mcToHtml : undefined], ['addFaqRow', typeof addFaqRow !== 'undefined' ? addFaqRow : undefined], ['saveFaqAdmin', typeof saveFaqAdmin !== 'undefined' ? saveFaqAdmin : undefined], ['addFooterColumn', typeof addFooterColumn !== 'undefined' ? addFooterColumn : undefined], ['ftAddCol', typeof ftAddCol !== 'undefined' ? ftAddCol : undefined], ['ftDelCol', typeof ftDelCol !== 'undefined' ? ftDelCol : undefined], ['ftAddLink', typeof ftAddLink !== 'undefined' ? ftAddLink : undefined], ['ftDelLink', typeof ftDelLink !== 'undefined' ? ftDelLink : undefined], ['customCmsImageHandler', typeof customCmsImageHandler !== 'undefined' ? customCmsImageHandler : undefined], ['customCmsVideoHandler', typeof customCmsVideoHandler !== 'undefined' ? customCmsVideoHandler : undefined], ['recordAdminNav', typeof recordAdminNav !== 'undefined' ? recordAdminNav : undefined], ['closeCmsEditor', typeof closeCmsEditor !== 'undefined' ? closeCmsEditor : undefined], ['cnyRate', typeof cnyRate !== 'undefined' ? cnyRate : undefined], ['curVal', typeof curVal !== 'undefined' ? curVal : undefined], ['shortN', typeof shortN !== 'undefined' ? shortN : undefined], ['monthLbl', typeof monthLbl !== 'undefined' ? monthLbl : undefined], ['kpi', typeof kpi !== 'undefined' ? kpi : undefined], ['box', typeof box !== 'undefined' ? box : undefined], ['chartRevStacked', typeof revMod !== 'undefined' ? revMod.getChartRevStacked() : undefined], ['PAYLBL', typeof PAYLBL !== 'undefined' ? PAYLBL : undefined], ['MC_COLORS', typeof MC_COLORS !== 'undefined' ? MC_COLORS : undefined], ['MC_BT', typeof MC_BT !== 'undefined' ? MC_BT : undefined], ['MC_VARS_BASE', typeof MC_VARS_BASE !== 'undefined' ? MC_VARS_BASE : undefined], ['MC_VARS_SYS', typeof MC_VARS_SYS !== 'undefined' ? MC_VARS_SYS : undefined], ['MC_SYS_KEYS', typeof MC_SYS_KEYS !== 'undefined' ? MC_SYS_KEYS : undefined], ['MC_SYS_NAMES', typeof MC_SYS_NAMES !== 'undefined' ? MC_SYS_NAMES : undefined], ['MC_PRESETS', typeof MC_PRESETS !== 'undefined' ? MC_PRESETS : undefined], ['mc', typeof mailMod !== 'undefined' ? mailMod.getMc() : undefined], ['mcColorName', typeof mcColorName !== 'undefined' ? mcColorName : undefined], ['mcClone', typeof mcClone !== 'undefined' ? mcClone : undefined], ['mcToTpl', typeof mcToTpl !== 'undefined' ? mcToTpl : undefined], ['extractOrder', typeof extractOrder !== 'undefined' ? extractOrder : undefined], ['delBtn', typeof delBtn !== 'undefined' ? delBtn : undefined], ['saveLinks', typeof saveLinks !== 'undefined' ? saveLinks : undefined], ['FIXED_PKG_IDS', typeof FIXED_PKG_IDS !== 'undefined' ? FIXED_PKG_IDS : undefined], ['adminPkgsList', typeof adminPkgsList !== 'undefined' ? adminPkgsList : undefined], ['sortablePkgsInstance', typeof sortablePkgsInstance !== 'undefined' ? sortablePkgsInstance : undefined], ['delCustomPkg', typeof delCustomPkg !== 'undefined' ? delCustomPkg : undefined], ['rsItems', typeof rsItems !== 'undefined' ? rsItems : undefined], ['rlPicks', typeof rlPicks !== 'undefined' ? rlPicks : undefined], ['rlAll', typeof rlAll !== 'undefined' ? rlAll : undefined], ['deadLive', typeof deadLive !== 'undefined' ? deadLive : undefined], ['DEF_TABS', typeof DEF_TABS !== 'undefined' ? DEF_TABS : undefined], ['toSlug', typeof toSlug !== 'undefined' ? toSlug : undefined], ['guideTabList', typeof guideTabList !== 'undefined' ? guideTabList : undefined], ['artsOf', typeof artsOf !== 'undefined' ? artsOf : undefined], ['safeUrl', typeof safeUrl !== 'undefined' ? safeUrl : undefined], ['saveCmsDb', typeof saveCmsDb !== 'undefined' ? saveCmsDb : undefined], ['curCheckSubTab', typeof curCheckSubTab !== 'undefined' ? curCheckSubTab : undefined], ['BLUR_RULES', typeof BLUR_RULES !== 'undefined' ? BLUR_RULES : undefined], ['DEFAULT_FAQS', typeof DEFAULT_FAQS !== 'undefined' ? DEFAULT_FAQS : undefined], ['DEFAULT_SYS_ROUTES', typeof DEFAULT_SYS_ROUTES !== 'undefined' ? DEFAULT_SYS_ROUTES : undefined], ['FT_TEMPLATE', typeof FT_TEMPLATE !== 'undefined' ? FT_TEMPLATE : undefined], ['ftClone', typeof ftClone !== 'undefined' ? ftClone : undefined], ['yn', typeof yn !== 'undefined' ? yn : undefined], ['QL', typeof QL !== 'undefined' ? QL : undefined], ['MAIL_PROV_META', typeof MAIL_PROV_META !== 'undefined' ? MAIL_PROV_META : undefined], ['mailProvQuota', typeof mailProvQuota !== 'undefined' ? mailProvQuota : undefined], ['pickMailProvider', typeof pickMailProvider !== 'undefined' ? pickMailProvider : undefined], ['currentFulfillmentConfig', typeof currentFulfillmentConfig !== 'undefined' ? currentFulfillmentConfig : undefined], ['started', typeof started !== 'undefined' ? started : undefined], ['adminScrollTimer', typeof adminScrollTimer !== 'undefined' ? adminScrollTimer : undefined], ['isTestModeActive', typeof isTestModeActive !== 'undefined' ? isTestModeActive : undefined], ['toggleTestMode', typeof toggleTestMode !== 'undefined' ? toggleTestMode : undefined], ['testPingTest', typeof testPingTest !== 'undefined' ? testPingTest : undefined], ['createFakeTestOrder', typeof createFakeTestOrder !== 'undefined' ? createFakeTestOrder : undefined], ['cloneProdOrdersToTest', typeof cloneProdOrdersToTest !== 'undefined' ? cloneProdOrdersToTest : undefined], ['clearTestOrders', typeof clearTestOrders !== 'undefined' ? clearTestOrders : undefined], ['lastTxError', typeof lastTxError !== 'undefined' ? lastTxError : undefined],];
  _exposed.push(['toggleHideDpPkg', typeof toggleHideDpPkg !== 'undefined' ? toggleHideDpPkg : undefined], ['openOrdSafeguardsQuick', typeof openOrdSafeguardsQuick !== 'undefined' ? openOrdSafeguardsQuick : undefined], ['normalizePkgOrder', typeof normalizePkgOrder !== 'undefined' ? normalizePkgOrder : undefined], ['movePkgToPosition', typeof movePkgToPosition !== 'undefined' ? movePkgToPosition : undefined], ['moveGuideCatToPosition', typeof moveGuideCatToPosition !== 'undefined' ? moveGuideCatToPosition : undefined], ['moveFaqToPosition', typeof moveFaqToPosition !== 'undefined' ? moveFaqToPosition : undefined], ['moveFtColToPosition', typeof moveFtColToPosition !== 'undefined' ? moveFtColToPosition : undefined], ['moveFtLinkToPosition', typeof moveFtLinkToPosition !== 'undefined' ? moveFtLinkToPosition : undefined], ['quickToggleOrdSetting', typeof quickToggleOrdSetting !== 'undefined' ? quickToggleOrdSetting : undefined], ['mcNewTemplate', typeof mcNewTemplate !== 'undefined' ? mcNewTemplate : undefined], ['cmsUpdateArtFaq', typeof cmsUpdateArtFaq !== 'undefined' ? cmsUpdateArtFaq : undefined], ['getRelinkBackupEnabled', typeof getRelinkBackupEnabled !== 'undefined' ? getRelinkBackupEnabled : undefined], ['toggleRelinkBackup', typeof toggleRelinkBackup !== 'undefined' ? toggleRelinkBackup : undefined], ['adminBackFromDeepTab', typeof adminBackFromDeepTab !== 'undefined' ? adminBackFromDeepTab : undefined], ['MOBILE_MAIN_TABS', typeof MOBILE_MAIN_TABS !== 'undefined' ? MOBILE_MAIN_TABS : undefined], ['MORE_SUB_TABS', typeof MORE_SUB_TABS !== 'undefined' ? MORE_SUB_TABS : undefined], ['getAdminSwipeTargetTab', typeof getAdminSwipeTargetTab !== 'undefined' ? getAdminSwipeTargetTab : undefined], ['updateFooterDisplayBadge', typeof updateFooterDisplayBadge !== 'undefined' ? updateFooterDisplayBadge : undefined], ['saveFooterDisplayToggle', typeof saveFooterDisplayToggle !== 'undefined' ? saveFooterDisplayToggle : undefined], ['updateOneClickImportBadge', typeof updateOneClickImportBadge !== 'undefined' ? updateOneClickImportBadge : undefined], ['saveOneClickImportToggle', typeof saveOneClickImportToggle !== 'undefined' ? saveOneClickImportToggle : undefined], ['updateShowSubLinkInputBadge', typeof updateShowSubLinkInputBadge !== 'undefined' ? updateShowSubLinkInputBadge : undefined], ['saveShowSubLinkInputToggle', typeof saveShowSubLinkInputToggle !== 'undefined' ? saveShowSubLinkInputToggle : undefined], ['updateCollapseSubSlotsUI', typeof updateCollapseSubSlotsUI !== 'undefined' ? updateCollapseSubSlotsUI : undefined], ['saveCollapseSubSlotsSetting', typeof saveCollapseSubSlotsSetting !== 'undefined' ? saveCollapseSubSlotsSetting : undefined], ['fmtModalPkgLabel', typeof fmtModalPkgLabel !== 'undefined' ? fmtModalPkgLabel : undefined], ['fmtPkgOptionFormat', typeof fmtPkgOptionFormat !== 'undefined' ? fmtPkgOptionFormat : undefined], ['getOrdPkgEntries', typeof getOrdPkgEntries !== 'undefined' ? getOrdPkgEntries : undefined], ['evaluateOrdersImportJson', typeof evaluateOrdersImportJson !== 'undefined' ? evaluateOrdersImportJson : undefined], ['handleProdJsonSelect', typeof handleProdJsonSelect !== 'undefined' ? handleProdJsonSelect : undefined], ['clearProdJsonSelection', typeof clearProdJsonSelection !== 'undefined' ? clearProdJsonSelection : undefined], ['selectCostQuickSource', typeof selectCostQuickSource !== 'undefined' ? selectCostQuickSource : undefined], ['toggleCostCustomSource', typeof toggleCostCustomSource !== 'undefined' ? toggleCostCustomSource : undefined], ['toggleCostGear', typeof toggleCostGear !== 'undefined' ? toggleCostGear : undefined], ['saveCostGear', typeof saveCostGear !== 'undefined' ? saveCostGear : undefined], ['toggleCostCommissionMode', typeof toggleCostCommissionMode !== 'undefined' ? toggleCostCommissionMode : undefined], ['useCommissionForSource', typeof useCommissionForSource !== 'undefined' ? useCommissionForSource : undefined], ['saveSourceCommission', typeof saveSourceCommission !== 'undefined' ? saveSourceCommission : undefined], ['delCostCapPreset', typeof delCostCapPreset !== 'undefined' ? delCostCapPreset : undefined], ['editCost', typeof editCost !== 'undefined' ? editCost : undefined], ['cancelEditCost', typeof cancelEditCost !== 'undefined' ? cancelEditCost : undefined], ['exportCostCsvToTelegram', typeof exportCostCsvToTelegram !== 'undefined' ? exportCostCsvToTelegram : undefined], ['overwriteProdFromJson', typeof overwriteProdFromJson !== 'undefined' ? overwriteProdFromJson : undefined], ['exportProdToJson', typeof exportProdToJson !== 'undefined' ? exportProdToJson : undefined], ['sanitizeProdOrderForExport', typeof sanitizeProdOrderForExport !== 'undefined' ? sanitizeProdOrderForExport : undefined], ['onLinkModalSyncChange', typeof onLinkModalSyncChange !== 'undefined' ? onLinkModalSyncChange : undefined], ['applyOrderToLinkModal', typeof applyOrderToLinkModal !== 'undefined' ? applyOrderToLinkModal : undefined], ['unlinkOrderFromLinkModal', typeof unlinkOrderFromLinkModal !== 'undefined' ? unlinkOrderFromLinkModal : undefined], ['openPrismThemeQuick', typeof openPrismThemeQuick !== 'undefined' ? openPrismThemeQuick : undefined], ['loadPrismTheme', typeof loadPrismTheme !== 'undefined' ? loadPrismTheme : undefined], ['applyPrismTheme', typeof applyPrismTheme !== 'undefined' ? applyPrismTheme : undefined], ['savePrismTheme', typeof savePrismTheme !== 'undefined' ? savePrismTheme : undefined], ['updatePrismSetting', typeof updatePrismSetting !== 'undefined' ? updatePrismSetting : undefined], ['setPrismTextScaleEnabled', typeof setPrismTextScaleEnabled !== 'undefined' ? setPrismTextScaleEnabled : undefined], ['setPrismTextScaleValue', typeof setPrismTextScaleValue !== 'undefined' ? setPrismTextScaleValue : undefined], ['resetPrismThemeColors', typeof resetPrismThemeColors !== 'undefined' ? resetPrismThemeColors : undefined], ['resetPrismTextScale', typeof resetPrismTextScale !== 'undefined' ? resetPrismTextScale : undefined], ['renderPrismThemeSettings', typeof renderPrismThemeSettings !== 'undefined' ? renderPrismThemeSettings : undefined], ['setPrismPreviewTab', typeof setPrismPreviewTab !== 'undefined' ? setPrismPreviewTab : undefined], ['openPrismColorSheet', typeof openPrismColorSheet !== 'undefined' ? openPrismColorSheet : undefined], ['prismSetColorSheetMode', typeof prismSetColorSheetMode !== 'undefined' ? prismSetColorSheetMode : undefined], ['prismUpdateSheetHex', typeof prismUpdateSheetHex !== 'undefined' ? prismUpdateSheetHex : undefined], ['prismUpdateFromHsl', typeof prismUpdateFromHsl !== 'undefined' ? prismUpdateFromHsl : undefined], ['savePrismCustomColor', typeof savePrismCustomColor !== 'undefined' ? savePrismCustomColor : undefined], ['deletePrismCustomColor', typeof deletePrismCustomColor !== 'undefined' ? deletePrismCustomColor : undefined]);
  _exposed.forEach(([k, v]) => {
    if (v !== undefined) window[k] = v;
  });
  Object.defineProperty(window, 'adminPkgsList', {
    configurable: true,
    get: () => adminPkgsList,
    set: v => {
      adminPkgsList = Array.isArray(v) ? v : [];
    }
  });
  Object.defineProperty(window, 'isTestModeActive', {
    configurable: true,
    get: () => isTestModeActive,
    set: v => {
      isTestModeActive = !!v;
    }
  });
  Object.defineProperty(window, 'myWebIndex', {
    configurable: true,
    get: () => myWebIndex,
    set: v => {
      myWebIndex = v;
    }
  });
  Object.defineProperty(window, 'ordersDb', {
    configurable: true,
    get: () => ordersDb,
    set: v => {
      ordersDb = v;
    }
  });
  Object.defineProperty(window, 'linksDb', {
    configurable: true,
    get: () => linksDb,
    set: v => {
      linksDb = Array.isArray(v) ? v : [];
    }
  });
  Object.defineProperty(window, 'linkPoolDb', {
    configurable: true,
    get: () => linkPoolDb,
    set: v => {
      linkPoolDb = Array.isArray(v) ? v : [];
    }
  });
  Object.defineProperties(window, {
    revTab: {
      configurable: true,
      get: () => revMod.getRevTab(),
      set: v => { revMod.setRevTabState(v); }
    },
    curDeadTab: {
      configurable: true,
      get: () => deadMod.getCurDeadTab(),
      set: v => { deadMod.setCurDeadTab(v); }
    },
    curArtsReady: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtsReady'),
      set: () => {}
    },
    curArtHtml: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtHtml'),
      set: () => {}
    },
    quillInst: {
      configurable: true,
      get: () => cmsMod.getQuillInst(),
      set: () => {}
    },
    adminFaqsList: {
      configurable: true,
      get: () => faqFooterMod.getAdminFaqsList(),
      set: v => { faqFooterMod.setAdminFaqsList?.(v); }
    },
    ftCols: {
      configurable: true,
      get: () => faqFooterMod.getFtCols(),
      set: v => { faqFooterMod.setFtCols?.(v); }
    },
    ftBackups: {
      configurable: true,
      get: () => faqFooterMod.getFtBackups(),
      set: v => { faqFooterMod.setFtBackups?.(v); }
    },
    ftSupportBtns: {
      configurable: true,
      get: () => faqFooterMod.getFtSupportBtns(),
      set: v => { faqFooterMod.setFtSupportBtns?.(v); }
    },
    ftWpBuilder: {
      configurable: true,
      get: () => faqFooterMod.getFtWpBuilder(),
      set: v => { faqFooterMod.setFtWpBuilder?.(v); }
    },
    curCms: {
      configurable: true,
      get: () => cmsMod.getMeta('curCms'),
      set: v => { cmsMod.setMeta('curCms', v); }
    },
    curArt: {
      configurable: true,
      get: () => cmsMod.getMeta('curArt'),
      set: v => { cmsMod.setMeta('curArt', v); }
    },
    curArtSlug: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtSlug'),
      set: v => { cmsMod.setMeta('curArtSlug', v); }
    },
    curArtName: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtName'),
      set: v => { cmsMod.setMeta('curArtName', v); }
    },
    curArtAuthor: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtAuthor'),
      set: v => { cmsMod.setMeta('curArtAuthor', v); }
    },
    curArtWatermark: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtWatermark'),
      set: v => { cmsMod.setMeta('curArtWatermark', v); }
    },
    curArtWmOpacity: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtWmOpacity'),
      set: v => { cmsMod.setMeta('curArtWmOpacity', Number(v) || 12); }
    },
    curArtShowToc: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtShowToc'),
      set: v => { cmsMod.setMeta('curArtShowToc', !!v); }
    },
    curArtShowFaqs: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtShowFaqs'),
      set: v => { cmsMod.setMeta('curArtShowFaqs', !!v); }
    },
    curArtShowRelated: {
      configurable: true,
      get: () => cmsMod.getMeta('curArtShowRelated'),
      set: v => { cmsMod.setMeta('curArtShowRelated', !!v); }
    }
  });
}

export {
  MOBILE_MAIN_TABS,
  MORE_SUB_TABS,
  saveAdminSubTab,
  getAdminSubTab,
  getAdminSwipeTargetTab,
  buildAdminHistoryState,
  adminBackFromDeepTab,
  go,
  switchPkgSubTab,
  switchCheckSubTab,
  switchTxTab,
  switchSettingsTab,
  switchWebAdminTab,
  switchFaqSubTab,
  switchDeadSubTab,
  mcSwitchTab,
  mcNewTemplate,
  mcScan,
  openOrdModal,
  openLnkModal,
  cmsPersistGuideTabs,
  applyPoll,
  cmsUpdateArtFaq,
  pickTz,
  resetWarehouseScopedState,
  fmtModalPkgLabel,
  fmtPkgOptionFormat,
  getOrdPkgEntries,
  evaluateOrdersImportJson,
  renderFulfillmentUI,
  renderExceptionsTab,
  cmsPrev,
  toggleCmsLiveToc,
  exportProdToJson,
  sanitizeProdOrderForExport,
  loadPrismTheme,
  applyPrismTheme,
  savePrismTheme,
  quickToggleOrdSetting,
  openOrdSafeguardsQuick,
  normalizePkgOrder,
  loadAdminPkgs,
  toggleHideDpPkg,
  renderLinks,
  isPortalLinkRec,
  movePkgToPosition,
  moveGuideCatToPosition,
  moveFaqToPosition,
  moveFtColToPosition,
  moveFtLinkToPosition,
  renderFlashSaleAdmin,
  saveFlashSaleConfig,
  renderCouponAdmin,
  renderGiftRulesAdmin,
  extractOrderPaymentNote,
  NEUTRAL_PAYMENT_NOTES
};
