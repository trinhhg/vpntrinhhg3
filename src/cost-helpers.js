import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';

dayjs.extend(customParseFormat);
dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Cấu hình Nguồn mặc định cho form Chi phí vốn.
 * Sửa trực tiếp `sources`, `defaultSource`, `visibleCount` tại đây để thay đổi mặc định gốc trong code.
 */
export const COST_SOURCE_DEFAULTS = {
  sources: ['Liangxin', 'DJJC', 'Kitty'],
  defaultSource: 'Liangxin',
  visibleCount: 3
};

const roundCny = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Parse chuỗi ngày nhập nhanh (`DD/MM/YYYY`, `DD/MM`, `DD/M`, `D/M`, `D/M/YYYY`).
 * Tự điền năm hiện tại theo `nowMsVal` tại múi giờ `tzName` nếu người dùng bỏ trống năm.
 */
export function parseQuickCostDate(raw, nowMsVal = Date.now(), tzName = 'Asia/Ho_Chi_Minh') {
  const s = String(raw || '').trim();
  if (!s) return { ok: false, error: 'Vui lòng nhập ngày mua' };

  const m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if (!m) {
    return { ok: false, error: 'Định dạng ngày hợp lệ: DD/MM/YYYY, DD/MM hoặc DD/M' };
  }

  const dayNum = parseInt(m[1], 10);
  const monthNum = parseInt(m[2], 10);
  const yearNum = m[3] ? parseInt(m[3], 10) : dayjs(nowMsVal).tz(tzName).year();

  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31 || yearNum < 2000 || yearNum > 2100) {
    return { ok: false, error: 'Ngày hoặc tháng không hợp lệ' };
  }

  const dd = String(dayNum).padStart(2, '0');
  const mm = String(monthNum).padStart(2, '0');
  const isoDate = `${yearNum}-${mm}-${dd}`;
  const parsed = dayjs.tz(`${isoDate} 00:00:00`, 'YYYY-MM-DD HH:mm:ss', tzName);

  if (!parsed.isValid() || parsed.year() !== yearNum || parsed.month() + 1 !== monthNum || parsed.date() !== dayNum) {
    return { ok: false, error: `Ngày ${dd}/${mm}/${yearNum} không tồn tại trong lịch` };
  }

  return {
    ok: true,
    ts: parsed.valueOf(),
    formatted: `${dd}/${mm}/${yearNum}`
  };
}

/**
 * Chuẩn hóa cấu trúc `cmsDb.costMeta` với giá trị mặc định an toàn.
 */
export function normalizeCostMeta(rawMeta) {
  const m = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};
  const rawVis = Number(m.visibleSources);
  const visibleSources = Number.isFinite(rawVis)
    ? Math.min(COST_SOURCE_DEFAULTS.sources.length, Math.max(1, Math.round(rawVis)))
    : COST_SOURCE_DEFAULTS.visibleCount;

  const defaultSource = String(m.defaultSource || '').trim() || COST_SOURCE_DEFAULTS.defaultSource;

  const capacities = Array.isArray(m.capacities)
    ? m.capacities
      .filter(c => c && String(c.label || '').trim())
      .map(c => {
        const prices = {};
        if (c.prices && typeof c.prices === 'object') {
          Object.entries(c.prices).forEach(([k, v]) => {
            const num = Number(v);
            if (k && Number.isFinite(num) && num > 0) prices[k] = roundCny(num);
          });
        }
        const dp = Number(c.defaultPrice);
        return {
          label: String(c.label).trim(),
          prices,
          defaultPrice: Number.isFinite(dp) && dp > 0 ? roundCny(dp) : 0
        };
      })
    : [];

  const commissions = {};
  if (m.commissions && typeof m.commissions === 'object') {
    Object.entries(m.commissions).forEach(([src, info]) => {
      const cleanSrc = String(src || '').trim();
      if (!cleanSrc || !info || typeof info !== 'object') return;
      const rem = Number(info.remainingCny);
      commissions[cleanSrc] = {
        remainingCny: Number.isFinite(rem) && rem >= 0 ? roundCny(rem) : 0,
        updatedAt: Number(info.updatedAt) || 0
      };
    });
  }

  return { visibleSources, defaultSource, capacities, commissions };
}

/**
 * Lấy danh sách nút nguồn chọn nhanh (1, 2 hoặc 3 nguồn) dựa trên cấu hình hiện tại.
 */
export function getVisibleQuickSources(costMeta) {
  const meta = normalizeCostMeta(costMeta);
  return COST_SOURCE_DEFAULTS.sources.slice(0, meta.visibleSources);
}

/**
 * Tra giá chuẩn (CNY) của một gói theo cặp `(Nguồn, Dung lượng)` từ preset hoặc lịch sử chi phí.
 */
export function lookupCapacityPrice(costMeta, costs, src, cap) {
  const cleanCap = String(cap || '').trim().toLowerCase();
  const cleanSrc = String(src || '').trim();
  if (!cleanCap) return 0;

  const meta = normalizeCostMeta(costMeta);
  const preset = meta.capacities.find(c => c.label.toLowerCase() === cleanCap);
  if (preset) {
    if (cleanSrc && preset.prices[cleanSrc] > 0) return preset.prices[cleanSrc];
    if (preset.defaultPrice > 0) return preset.defaultPrice;
    const anyPrice = Object.values(preset.prices).find(v => v > 0);
    if (anyPrice) return anyPrice;
  }

  const list = Array.isArray(costs) ? [...costs].sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0)) : [];
  const samePair = list.find(c =>
    c && c.payType !== 'commission' && (c.cur || 'CNY') === 'CNY' &&
    String(c.src || '').trim() === cleanSrc &&
    String(c.cap || c.item || '').trim().toLowerCase() === cleanCap &&
    Number(c.total || c.unit) > 0
  );
  if (samePair) return roundCny(samePair.total || samePair.unit);

  const anyPair = list.find(c =>
    c && c.payType !== 'commission' && (c.cur || 'CNY') === 'CNY' &&
    String(c.cap || c.item || '').trim().toLowerCase() === cleanCap &&
    Number(c.total || c.unit) > 0
  );
  return anyPair ? roundCny(anyPair.total || anyPair.unit) : 0;
}

/**
 * Lưu hoặc cập nhật mẫu Dung lượng + giá chuẩn CNY theo nguồn vào `costMeta`.
 */
export function upsertCapacityPreset(costMeta, src, cap, priceCny = 0) {
  const meta = normalizeCostMeta(costMeta);
  const cleanCap = String(cap || '').trim();
  const cleanSrc = String(src || '').trim();
  if (!cleanCap) return meta;

  const numPrice = Number(priceCny);
  const validPrice = Number.isFinite(numPrice) && numPrice > 0 ? roundCny(numPrice) : 0;

  const nextCapacities = meta.capacities.map(c => ({ ...c, prices: { ...c.prices } }));
  let existing = nextCapacities.find(c => c.label.toLowerCase() === cleanCap.toLowerCase());
  if (!existing) {
    existing = { label: cleanCap, prices: {}, defaultPrice: 0 };
    nextCapacities.push(existing);
  } else {
    existing.label = cleanCap;
  }

  if (validPrice > 0) {
    if (cleanSrc) existing.prices[cleanSrc] = validPrice;
    existing.defaultPrice = validPrice;
  }

  return { ...meta, capacities: nextCapacities };
}

/**
 * Xóa một mẫu Dung lượng khỏi danh sách dropdown `costMeta.capacities`.
 */
export function removeCapacityPreset(costMeta, capLabel) {
  const meta = normalizeCostMeta(costMeta);
  const target = String(capLabel || '').trim().toLowerCase();
  if (!target) return meta;
  return {
    ...meta,
    capacities: meta.capacities.filter(c => c.label.toLowerCase() !== target)
  };
}

/**
 * Cập nhật số dư hoa hồng còn lại (CNY) cho một nguồn cụ thể.
 */
export function setSourceCommissionRemaining(costMeta, src, remainingCny, nowMsVal = Date.now()) {
  const meta = normalizeCostMeta(costMeta);
  const cleanSrc = String(src || '').trim();
  if (!cleanSrc) return meta;
  const val = Math.max(0, roundCny(remainingCny));
  return {
    ...meta,
    commissions: {
      ...meta.commissions,
      [cleanSrc]: { remainingCny: val, updatedAt: Number(nowMsVal) || Date.now() }
    }
  };
}

/**
 * Tính thống kê Hoa hồng theo từng nguồn:
 * - `remainingCny`: Hoa hồng hiện còn (do người dùng nhập trực tiếp)
 * - `spentCny`: Tổng giá trị quy đổi CNY của các đơn 0 CNY mua bằng hoa hồng
 * - `totalEarnedCny`: Tổng hoa hồng đã nhận = remainingCny + spentCny
 */
export function computeCommissionStats(costs, costMeta) {
  const meta = normalizeCostMeta(costMeta);
  const list = Array.isArray(costs) ? costs : [];
  const sourceSet = new Set(COST_SOURCE_DEFAULTS.sources);

  Object.keys(meta.commissions).forEach(s => sourceSet.add(s));
  list.forEach(c => {
    if (c && c.src && (c.payType === 'commission' || Number(c.commValue) > 0)) {
      sourceSet.add(String(c.src).trim());
    }
  });

  return [...sourceSet].map(src => {
    const remainingCny = meta.commissions[src]?.remainingCny || 0;
    let spentCny = 0;
    let orderCount = 0;

    list.forEach(c => {
      if (!c || String(c.src || '').trim() !== src) return;
      if (c.payType === 'commission') {
        orderCount++;
        const val = Number(c.commValue);
        const resolved = Number.isFinite(val) && val > 0
          ? val
          : lookupCapacityPrice(meta, list, src, c.cap || c.item);
        spentCny += resolved;
      }
    });

    spentCny = roundCny(spentCny);
    return {
      src,
      remainingCny,
      spentCny,
      totalEarnedCny: roundCny(remainingCny + spentCny),
      orderCount
    };
  });
}

/**
 * Tính tổng chi phí tiền mặt thực chi (quy đổi VND và tổng CNY tiền mặt).
 * Đơn `payType === "commission"` (0 CNY) không cộng vào chi phí vốn thực chi.
 * Giữ tương thích ngược cho các bản ghi cũ (`VND`, `USD`, `CNY`).
 */
export function calcCashCostSummary(costs, rates = { vndCny: 3600, vndUsd: 26100 }) {
  const vndCny = Number(rates.vndCny) || 3600;
  const vndUsd = Number(rates.vndUsd) || 26100;
  let totalVnd = 0;
  let totalCashCny = 0;
  const by = {};

  (Array.isArray(costs) ? costs : []).forEach(c => {
    if (!c || c.payType === 'commission') return;
    const rawTotal = Number(c.total) || 0;
    const cur = c.cur || 'CNY';
    let vnd = rawTotal;
    if (cur === 'CNY') {
      totalCashCny += rawTotal;
      vnd = rawTotal * vndCny;
    } else if (cur === 'USD') {
      vnd = rawTotal * vndUsd;
    }
    totalVnd += vnd;
    const src = c.src || 'Khác';
    by[src] = (by[src] || 0) + vnd;
  });

  return {
    totalVnd: Math.round(totalVnd),
    totalCashCny: roundCny(totalCashCny),
    by
  };
}

function csvCell(val) {
  let s = val === null || val === undefined ? '' : String(val);
  // Prevent Excel/Sheets formula injection while preserving plain negative numbers
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function csvRow(cells) {
  return cells.map(csvCell).join(',');
}

/**
 * Tạo nội dung CSV (UTF-8 BOM) báo cáo Chi phí vốn & Hoa hồng với bố cục rõ ràng cho Excel/Google Sheets:
 * - Phần 1: Tổng quan & Tổng chi phí vốn bằng CNY / VND
 * - Phần 2: Tiền hoa hồng dư & đã dùng theo từng nguồn
 * - Phần 3: Chi tiết các gói mua bằng tiền thật trả ngay
 * - Phần 4: Chi tiết các gói mua bằng tiền hoa hồng (0 CNY)
 */
function buildCostReportRows({
  costs = [],
  costMeta = {},
  rates = { vndCny: 3600, vndUsd: 26100 },
  nowMsVal = Date.now(),
  tzName = 'Asia/Ho_Chi_Minh',
  monthKey = 'all',
  monthLabel = ''
} = {}) {
  const allCosts = Array.isArray(costs) ? costs.filter(Boolean) : [];
  const meta = normalizeCostMeta(costMeta);
  const vndCny = Number(rates && rates.vndCny) || 3600;
  const vndUsd = Number(rates && rates.vndUsd) || 26100;

  const formatTsDate = (ts) => {
    const n = Number(ts) || 0;
    return n > 0 ? dayjs(n).tz(tzName).format('DD/MM/YYYY') : '-';
  };
  const getYmKey = (ts) => {
    const n = Number(ts) || 0;
    return n > 0 ? dayjs(n).tz(tzName).format('YYYYMM') : '000000';
  };

  const cleanMonthKey = String(monthKey || 'all').trim();
  const scopedCosts = (cleanMonthKey === 'all'
    ? [...allCosts]
    : allCosts.filter(c => getYmKey(c.ts) === cleanMonthKey)
  ).sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));

  const cashCosts = scopedCosts.filter(c => c.payType !== 'commission');
  const commCosts = scopedCosts.filter(c => c.payType === 'commission');
  const cashSummary = calcCashCostSummary(scopedCosts, { vndCny, vndUsd });
  const commStats = computeCommissionStats(allCosts, meta);

  let totalCommUsedScopedCny = 0;
  const commRows = commCosts.map((c, i) => {
    const capText = String(c.cap || c.item || '-');
    const rawVal = Number(c.commValue);
    const usedCny = Number.isFinite(rawVal) && rawVal > 0
      ? roundCny(rawVal)
      : lookupCapacityPrice(meta, allCosts, c.src, capText);
    totalCommUsedScopedCny = roundCny(totalCommUsedScopedCny + usedCny);
    return [
      i + 1,
      c.id || '',
      formatTsDate(c.ts),
      c.src || '-',
      capText,
      'Mua bằng hoa hồng (0 CNY)',
      0,
      usedCny,
      c.note || ''
    ];
  });

  const cashRows = cashCosts.map((c, i) => {
    const cur = String(c.cur || 'CNY').toUpperCase();
    const rawTotal = Number(c.total) || 0;
    const capText = String(c.cap || c.item || '-');
    const legacyQty = !c.cap && Number(c.qty) > 1 ? ` (SL: ${Number(c.qty)})` : '';
    const vndAmt = cur === 'CNY'
      ? Math.round(rawTotal * vndCny)
      : cur === 'USD'
        ? Math.round(rawTotal * vndUsd)
        : Math.round(rawTotal);
    const cnyEq = cur === 'CNY' ? roundCny(rawTotal) : roundCny(vndAmt / vndCny);
    return [
      i + 1,
      c.id || '',
      formatTsDate(c.ts),
      c.src || '-',
      capText + legacyQty,
      'Tiền thật trả ngay',
      cur === 'CNY' ? roundCny(rawTotal) : cnyEq,
      cur,
      roundCny(rawTotal),
      vndAmt,
      c.note || ''
    ];
  });

  const totalCashEqCny = roundCny(cashRows.reduce((acc, r) => acc + (Number(r[6]) || 0), 0));
  const totalCommRemainingCny = roundCny(commStats.reduce((acc, s) => acc + s.remainingCny, 0));
  const totalCommSpentAllCny = roundCny(commStats.reduce((acc, s) => acc + s.spentCny, 0));
  const totalCommEarnedAllCny = roundCny(commStats.reduce((acc, s) => acc + s.totalEarnedCny, 0));
  const totalCommOrdersAll = commStats.reduce((acc, s) => acc + s.orderCount, 0);

  const exportedAt = dayjs(nowMsVal).tz(tzName).format('DD/MM/YYYY HH:mm:ss');
  const fileStamp = dayjs(nowMsVal).tz(tzName).format('YYYYMMDD_HHmm');
  const scopeLabel = cleanMonthKey === 'all' ? 'Tất cả thời gian' : (monthLabel || cleanMonthKey);
  const scopeSlug = cleanMonthKey === 'all' ? 'TatCa' : `Thang_${cleanMonthKey}`;

  const rows = [
    { cells: ['PHẦN 1: TỔNG QUAN BÁO CÁO CHI PHÍ VỐN VPNTRINHHG'], bold: true },
    { cells: ['Hạng mục', 'Giá trị (CNY)', 'Quy đổi (VND)', 'Ghi chú'], bold: true },
    { cells: ['Thời gian xuất báo cáo (UTC+7)', exportedAt, '', 'Xuất thủ công từ Admin'] },
    { cells: ['Phạm vi dữ liệu', scopeLabel, '', cleanMonthKey === 'all' ? 'Bao gồm toàn bộ lịch sử' : 'Lọc theo tháng đang chọn'] },
    { cells: ['Tỷ giá quy đổi áp dụng', '1 CNY', vndCny, 'Theo cài đặt Admin'] },
    { cells: ['TỔNG CHI PHÍ VỐN THỰC CHI (TIỀN THẬT)', totalCashEqCny, cashSummary.totalVnd, `${cashCosts.length} gói mua bằng tiền thật trả ngay (CNY trực tiếp: ${cashSummary.totalCashCny} CNY)`], bold: true },
    { cells: ['Tổng giá trị gói mua bằng hoa hồng (0 CNY)', totalCommUsedScopedCny, 0, `${commCosts.length} gói dùng hoa hồng trong phạm vi báo cáo (tiền mặt = 0)`] },
    { cells: ['Tổng hoa hồng còn dư hiện tại (tất cả nguồn)', totalCommRemainingCny, '', `Số dư hoa hồng chưa sử dụng trên ${commStats.length} nguồn`] },
    { cells: [] },

    { cells: ['PHẦN 2: TIỀN HOA HỒNG DƯ & ĐÃ DÙNG THEO TỪNG NGUỒN (TOÀN THỜI GIAN)'], bold: true },
    { cells: ['STT', 'Nguồn', 'Hoa hồng còn dư (CNY)', 'Đã dùng mua gói 0 CNY (CNY)', 'Số gói mua bằng hoa hồng', 'Tổng hoa hồng đã nhận (CNY)'], bold: true },
    ...commStats.map((st, idx) => ({ cells: [idx + 1, st.src, st.remainingCny, st.spentCny, st.orderCount, st.totalEarnedCny] })),
    { cells: ['', 'TỔNG CỘNG HOA HỒNG', totalCommRemainingCny, totalCommSpentAllCny, totalCommOrdersAll, totalCommEarnedAllCny], bold: true },
    { cells: [] },

    { cells: ['PHẦN 3: CHI TIẾT CÁC GÓI MUA BẰNG TIỀN THẬT TRẢ NGAY'], bold: true },
    { cells: ['STT', 'Mã bản ghi', 'Ngày mua', 'Nguồn', 'Dung lượng / Gói', 'Hình thức thanh toán', 'Chi phí vốn (CNY)', 'Tiền tệ gốc', 'Số tiền gốc', 'Quy đổi (VND)', 'Ghi chú'], bold: true },
    ...(cashRows.length
      ? cashRows.map(r => ({ cells: r }))
      : [{ cells: ['', '', '', '', 'Không có gói mua bằng tiền thật trong phạm vi này', '', 0, 'CNY', 0, 0, ''] }]),
    { cells: ['', '', '', '', 'TỔNG CHI PHÍ VỐN TIỀN THẬT', `${cashCosts.length} gói`, totalCashEqCny, 'CNY', cashSummary.totalCashCny, cashSummary.totalVnd, ''], bold: true },
    { cells: [] },

    { cells: ['PHẦN 4: CHI TIẾT CÁC GÓI MUA BẰNG TIỀN HOA HỒNG (0 CNY)'], bold: true },
    { cells: ['STT', 'Mã bản ghi', 'Ngày mua', 'Nguồn', 'Dung lượng / Gói', 'Hình thức thanh toán', 'Tiền mặt thực chi (CNY)', 'Giá trị hoa hồng đã dùng (CNY)', 'Ghi chú'], bold: true },
    ...(commRows.length
      ? commRows.map(r => ({ cells: r }))
      : [{ cells: ['', '', '', '', 'Không có gói mua bằng hoa hồng trong phạm vi này', '', 0, 0, ''] }]),
    { cells: ['', '', '', '', 'TỔNG GÓI MUA BẰNG HOA HỒNG', `${commCosts.length} gói`, 0, totalCommUsedScopedCny, ''], bold: true }
  ];

  return {
    scopeSlug,
    fileStamp,
    rows,
    summary: {
      scopeLabel,
      exportedAt,
      vndCny,
      cashCount: cashCosts.length,
      cashCny: cashSummary.totalCashCny,
      totalCostCny: totalCashEqCny,
      cashVnd: cashSummary.totalVnd,
      commCount: commCosts.length,
      commUsedCny: totalCommUsedScopedCny,
      commRemainingCny: totalCommRemainingCny,
      commBySource: commStats.map(s => ({
        src: s.src,
        remainingCny: s.remainingCny,
        spentCny: s.spentCny
      }))
    }
  };
}

export function buildCostReportCsv(opts = {}) {
  const { scopeSlug, fileStamp, rows, summary } = buildCostReportRows(opts);
  const lines = rows.map(r => csvRow(r.cells));
  return {
    filename: `Bao_Cao_Chi_Phi_Von_${scopeSlug}_${fileStamp}.csv`,
    csvText: '\uFEFF' + lines.join('\r\n'),
    summary
  };
}

function escXmlText(val) {
  return String(val ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetters(idx) {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function crc32Bytes(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipStore(entries) {
  const te = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = te.encode(entry.name);
    const dataBytes = typeof entry.data === 'string' ? te.encode(entry.data) : entry.data;
    const crc = crc32Bytes(dataBytes);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true);      // STORE (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, dataBytes);
    centralParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  let cdSize = 0;
  for (const p of centralParts) cdSize += p.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) { out.set(p, pos); pos += p.length; }
  for (const p of centralParts) { out.set(p, pos); pos += p.length; }
  out.set(eocd, pos);
  return out;
}

function uint8ToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Tạo file Excel .xlsx thật (pure-JS OOXML) cho báo cáo Chi phí vốn & Hoa hồng:
 * - Cỡ chữ 12 toàn bộ bảng tính
 * - Căn lề trái mặc định cho mọi cột
 * - Tự động tính độ rộng từng cột vừa khít nội dung dài nhất
 */
export function buildCostReportXlsx(opts = {}) {
  const { scopeSlug, fileStamp, rows, summary } = buildCostReportRows(opts);

  const maxCols = rows.reduce((m, r) => Math.max(m, r.cells.length), 1);
  const colWidths = new Array(maxCols).fill(8);
  for (const row of rows) {
    // Bỏ qua các dòng tiêu đề PHẦN 1..4 chỉ có 1 ô dài để tránh kéo rộng quá mức cột A
    const isSectionBanner = row.bold && row.cells.length === 1;
    if (isSectionBanner) continue;
    row.cells.forEach((val, ci) => {
      const len = String(val ?? '').length;
      const weighted = Math.ceil(len * 1.18) + 4;
      if (weighted > colWidths[ci]) colWidths[ci] = weighted;
    });
  }
  const colsXml = colWidths
    .map((w, ci) => `<col min="${ci + 1}" max="${ci + 1}" width="${Math.min(72, Math.max(10, w))}" customWidth="1"/>`)
    .join('');

  const sheetRowsXml = rows.map((row, rIdx) => {
    const rNum = rIdx + 1;
    if (!row.cells.length) return `<row r="${rNum}"/>`;
    const styleId = row.bold ? 1 : 0;
    const cellsXml = row.cells.map((val, cIdx) => {
      const ref = `${colLetters(cIdx)}${rNum}`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        return `<c r="${ref}" s="${styleId}" t="n"><v>${val}</v></c>`;
      }
      return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escXmlText(val)}</t></is></c>`;
    }).join('');
    return `<row r="${rNum}" ht="${row.bold ? 22 : 20}" customHeight="1">${cellsXml}</row>`;
  }).join('');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="ChiPhiVon" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="12"/><name val="Arial"/></font>
    <font><b/><sz val="12"/><color rgb="FF1E1B4B"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`;

  const xlsxBytes = buildZipStore([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
  ]);

  return {
    filename: `Bao_Cao_Chi_Phi_Von_${scopeSlug}_${fileStamp}.xlsx`,
    xlsxBytes,
    xlsxBase64: uint8ToBase64(xlsxBytes),
    summary
  };
}
