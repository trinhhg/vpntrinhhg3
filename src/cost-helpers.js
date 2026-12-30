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

// ── ĐỌC & KHÔI PHỤC BÁO CÁO CHI PHÍ VỐN TỪ EXCEL (.xlsx) / CSV ─────────────

function decodeXmlEntities(str) {
  return String(str ?? '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function colLettersToIndex(letters) {
  let idx = 0;
  const s = String(letters || '').toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 65 && code <= 90) idx = idx * 26 + (code - 64);
  }
  return Math.max(0, idx - 1);
}

function stripCsvFormulaGuard(val) {
  const s = String(val ?? '').trim();
  if (s.length >= 2 && s[0] === "'" && /^[=+\-@\t\r]/.test(s[1])) {
    return s.slice(1);
  }
  return s;
}

function parseReportNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const s = String(val ?? '').trim();
  if (!s) return 0;
  const cleaned = s.replace(/[¥₫đ,\s]/gi, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseReportDateToTs(val, tzName = 'Asia/Ho_Chi_Minh') {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 90000) {
    const utcMs = Math.round((val - 25569) * 86400000);
    const iso = new Date(utcMs).toISOString().slice(0, 10);
    const d = dayjs.tz(`${iso} 00:00:00`, 'YYYY-MM-DD HH:mm:ss', tzName);
    return d.isValid() ? d.valueOf() : 0;
  }
  const s = String(val).trim();
  if (!s || s === '-') return 0;
  if (/^\d{4,5}(?:\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 90000) {
      const utcMs = Math.round((serial - 25569) * 86400000);
      const iso = new Date(utcMs).toISOString().slice(0, 10);
      const d = dayjs.tz(`${iso} 00:00:00`, 'YYYY-MM-DD HH:mm:ss', tzName);
      return d.isValid() ? d.valueOf() : 0;
    }
  }
  const mDmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (mDmy) {
    const dd = mDmy[1].padStart(2, '0');
    const mm = mDmy[2].padStart(2, '0');
    const yyyy = mDmy[3].length === 2 ? `20${mDmy[3]}` : mDmy[3];
    const parsed = dayjs.tz(`${yyyy}-${mm}-${dd} 00:00:00`, 'YYYY-MM-DD HH:mm:ss', tzName);
    if (parsed.isValid()) return parsed.valueOf();
  }
  const mIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mIso) {
    const dd = mIso[3].padStart(2, '0');
    const mm = mIso[2].padStart(2, '0');
    const parsed = dayjs.tz(`${mIso[1]}-${mm}-${dd} 00:00:00`, 'YYYY-MM-DD HH:mm:ss', tzName);
    if (parsed.isValid()) return parsed.valueOf();
  }
  return 0;
}

function stableImportId(prefix, keyStr) {
  let h = 2166136261;
  const s = String(keyStr || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}-${(h >>> 0).toString(36).toUpperCase()}`;
}

function parseSharedStringsXml(xmlText) {
  const out = [];
  if (!xmlText) return out;
  const siRe = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xmlText)) !== null) {
    const inner = m[1];
    const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tm;
    let text = '';
    while ((tm = tRe.exec(inner)) !== null) {
      text += decodeXmlEntities(tm[1]);
    }
    out.push(text);
  }
  return out;
}

function parseSheetXmlToRows(sheetXml, sharedStrings = []) {
  const rows = [];
  const rowRe = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rm;
  while ((rm = rowRe.exec(sheetXml)) !== null) {
    const rowBody = rm[1] || '';
    if (!rowBody) {
      rows.push([]);
      continue;
    }
    const cells = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    let fallbackCol = 0;
    while ((cm = cellRe.exec(rowBody)) !== null) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const refM = attrs.match(/\br="([A-Za-z]+)\d+"/);
      const colIdx = refM ? colLettersToIndex(refM[1]) : fallbackCol;
      fallbackCol = colIdx + 1;
      const typeM = attrs.match(/\bt="([^"]+)"/);
      const cellType = typeM ? typeM[1] : '';
      let val = '';
      if (cellType === 'inlineStr') {
        const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRe.exec(body)) !== null) val += decodeXmlEntities(tm[1]);
      } else {
        const vM = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
        const rawV = vM ? decodeXmlEntities(vM[1]) : '';
        if (cellType === 's') {
          const sIdx = parseInt(rawV, 10);
          val = Number.isFinite(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : '';
        } else if (cellType === 'str') {
          val = rawV;
        } else if (cellType === 'b') {
          val = rawV === '1' ? 'TRUE' : 'FALSE';
        } else if (rawV !== '') {
          const num = Number(rawV);
          val = Number.isFinite(num) ? num : rawV;
        }
      }
      while (cells.length <= colIdx) cells.push('');
      cells[colIdx] = val;
    }
    rows.push(cells);
  }
  return rows;
}

async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  }
  throw new Error('Trình duyệt không hỗ trợ giải nén file Excel (.xlsx) nén DEFLATE. Vui lòng thử trình duyệt mới hơn hoặc nhập bản .csv.');
}

async function readZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new Error('File không đúng định dạng Excel (.xlsx)');
  // Tìm End of Central Directory (0x06054b50) từ cuối file
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('File Excel (.xlsx) bị hỏng hoặc không hợp lệ');

  const cdCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const td = new TextDecoder('utf-8');
  const entries = new Map();
  let ptr = cdOffset;

  for (let i = 0; i < cdCount && ptr + 46 <= bytes.length; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = td.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
    entries.set(name, { method, compSize, localOffset });
  }

  const readText = async (entryName) => {
    const info = entries.get(entryName);
    if (!info) return null;
    const lo = info.localOffset;
    if (lo + 30 > bytes.length || view.getUint32(lo, true) !== 0x04034b50) {
      throw new Error(`Không đọc được dữ liệu ${entryName} trong file Excel`);
    }
    const localNameLen = view.getUint16(lo + 26, true);
    const localExtraLen = view.getUint16(lo + 28, true);
    const dataStart = lo + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + info.compSize);
    if (info.method === 0) return td.decode(rawSlice);
    if (info.method === 8) return td.decode(await inflateRawBytes(rawSlice));
    throw new Error(`Phương thức nén ZIP (${info.method}) trong file Excel không được hỗ trợ`);
  };

  return { entries, readText };
}

function normHeader(s) {
  return String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function findColIdx(headers, patterns, fallback) {
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (patterns.some(p => h.includes(p))) return i;
  }
  return fallback;
}

/**
 * Parse mảng 2 chiều từ file báo cáo Chi phí vốn VPNTrinhHg (.xlsx hoặc .csv).
 * Hỗ trợ đầy đủ cả 4 phần (Tổng quan, Hoa hồng từng nguồn, Gói tiền thật, Gói hoa hồng 0 CNY).
 */
export function parseCostReportRows(rows, tzName = 'Asia/Ho_Chi_Minh') {
  if (!Array.isArray(rows) || !rows.length) {
    return { ok: false, error: 'File trống hoặc không có dữ liệu' };
  }

  let section = 0;
  let headers = null;
  let scopeLabel = '';
  let exportedAt = '';
  let sawValidStructure = false;
  let skippedRows = 0;
  const costs = [];
  const commissions = {};

  const resetHeaders = (r) => {
    headers = r.map(normHeader);
  };

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const rawRow = Array.isArray(rows[rIdx]) ? rows[rIdx] : [];
    const firstCell = String(rawRow[0] ?? '').trim();
    const firstUpper = firstCell.toUpperCase();
    const isEmpty = rawRow.every(c => String(c ?? '').trim() === '');
    if (isEmpty) {
      headers = null;
      continue;
    }

    if (firstUpper.includes('PHẦN 1:') && firstUpper.includes('TỔNG QUAN')) {
      section = 1;
      headers = null;
      sawValidStructure = true;
      continue;
    }
    if (firstUpper.includes('PHẦN 2:') && firstUpper.includes('HOA HỒNG')) {
      section = 2;
      headers = null;
      sawValidStructure = true;
      continue;
    }
    if (firstUpper.includes('PHẦN 3:') && firstUpper.includes('TIỀN THẬT')) {
      section = 3;
      headers = null;
      sawValidStructure = true;
      continue;
    }
    if (firstUpper.includes('PHẦN 4:') && firstUpper.includes('HOA HỒNG')) {
      section = 4;
      headers = null;
      sawValidStructure = true;
      continue;
    }

    // Tự nhận diện header khi không có dòng banner PHẦN 1..4
    const rowNorm = rawRow.map(normHeader);
    const looksLikeCashHeader = rowNorm.some(h => h.includes('ngày mua')) && rowNorm.some(h => h.includes('nguồn')) && rowNorm.some(h => h.includes('tiền tệ gốc') || h.includes('chi phí vốn'));
    const looksLikeCommOrderHeader = rowNorm.some(h => h.includes('ngày mua')) && rowNorm.some(h => h.includes('nguồn')) && rowNorm.some(h => h.includes('giá trị hoa hồng'));
    const looksLikeCommBalanceHeader = rowNorm.some(h => h.includes('hoa hồng còn dư')) && rowNorm.some(h => h.includes('nguồn'));

    if (looksLikeCashHeader) {
      section = 3;
      resetHeaders(rawRow);
      sawValidStructure = true;
      continue;
    }
    if (looksLikeCommOrderHeader) {
      section = 4;
      resetHeaders(rawRow);
      sawValidStructure = true;
      continue;
    }
    if (looksLikeCommBalanceHeader) {
      section = 2;
      resetHeaders(rawRow);
      sawValidStructure = true;
      continue;
    }

    if (section === 1) {
      if (firstCell.includes('Phạm vi dữ liệu')) scopeLabel = String(rawRow[1] ?? '').trim();
      else if (firstCell.includes('Thời gian xuất')) exportedAt = String(rawRow[1] ?? '').trim();
      continue;
    }

    if (section === 2) {
      if (!headers && rowNorm.some(h => h.includes('nguồn'))) {
        resetHeaders(rawRow);
        continue;
      }
      const sttNum = Number(firstCell);
      const srcIdx = headers ? findColIdx(headers, ['nguồn'], 1) : 1;
      const remIdx = headers ? findColIdx(headers, ['còn dư', 'còn lại'], 2) : 2;
      const src = String(rawRow[srcIdx] ?? '').trim();
      if (!Number.isFinite(sttNum) || sttNum <= 0 || !src || src.toUpperCase().includes('TỔNG CỘNG')) continue;
      const rem = parseReportNumber(rawRow[remIdx]);
      commissions[src] = Math.max(0, roundCny(rem));
      continue;
    }

    if (section === 3) {
      if (!headers && rowNorm.some(h => h.includes('ngày mua') || h.includes('nguồn'))) {
        resetHeaders(rawRow);
        continue;
      }
      const capIdx = headers ? findColIdx(headers, ['dung lượng', 'gói'], 4) : 4;
      const capCheck = String(rawRow[capIdx] ?? '').trim();
      if (/^không có gói/i.test(capCheck) || capCheck.toUpperCase().includes('TỔNG CHI PHÍ VỐN')) continue;
      const sttNum = Number(firstCell);
      if (firstCell !== '' && (!Number.isFinite(sttNum) || sttNum <= 0)) continue;

      const idIdx = headers ? findColIdx(headers, ['mã bản ghi', 'id'], 1) : 1;
      const dateIdx = headers ? findColIdx(headers, ['ngày mua', 'ngày'], 2) : 2;
      const srcIdx = headers ? findColIdx(headers, ['nguồn'], 3) : 3;
      const curIdx = headers ? findColIdx(headers, ['tiền tệ gốc', 'tiền tệ'], 7) : 7;
      const origAmtIdx = headers ? findColIdx(headers, ['số tiền gốc'], 8) : 8;
      const costCnyIdx = headers ? findColIdx(headers, ['chi phí vốn (cny)'], 6) : 6;
      const noteIdx = headers ? findColIdx(headers, ['ghi chú'], 10) : 10;

      const src = String(rawRow[srcIdx] ?? '').trim();
      const ts = parseReportDateToTs(rawRow[dateIdx], tzName);
      const rawCur = String(rawRow[curIdx] ?? 'CNY').trim().toUpperCase();
      const cur = ['CNY', 'VND', 'USD'].includes(rawCur) ? rawCur : 'CNY';
      const origAmt = parseReportNumber(rawRow[origAmtIdx]);
      const amt = origAmt > 0 ? origAmt : parseReportNumber(rawRow[costCnyIdx]);
      const capRaw = capCheck === '-' ? '' : capCheck;
      const note = stripCsvFormulaGuard(rawRow[noteIdx] ?? '');
      const rawId = stripCsvFormulaGuard(rawRow[idIdx] ?? '');

      if (!src || src === '-' || ts <= 0 || amt <= 0) {
        skippedRows++;
        continue;
      }

      const id = rawId || stableImportId('C-IMP', `cash|${ts}|${src}|${capRaw}|${cur}|${amt}|${note}`);
      costs.push({
        id,
        ts,
        src,
        cap: capRaw,
        unit: roundCny(amt),
        cur,
        total: roundCny(amt),
        payType: cur === 'CNY' ? 'cny' : cur.toLowerCase(),
        commValue: 0,
        note
      });
      continue;
    }

    if (section === 4) {
      if (!headers && rowNorm.some(h => h.includes('ngày mua') || h.includes('nguồn'))) {
        resetHeaders(rawRow);
        continue;
      }
      const capIdx = headers ? findColIdx(headers, ['dung lượng', 'gói'], 4) : 4;
      const capCheck = String(rawRow[capIdx] ?? '').trim();
      if (/^không có gói/i.test(capCheck) || capCheck.toUpperCase().includes('TỔNG GÓI MUA')) continue;
      const sttNum = Number(firstCell);
      if (firstCell !== '' && (!Number.isFinite(sttNum) || sttNum <= 0)) continue;

      const idIdx = headers ? findColIdx(headers, ['mã bản ghi', 'id'], 1) : 1;
      const dateIdx = headers ? findColIdx(headers, ['ngày mua', 'ngày'], 2) : 2;
      const srcIdx = headers ? findColIdx(headers, ['nguồn'], 3) : 3;
      const commValIdx = headers ? findColIdx(headers, ['giá trị hoa hồng', 'đã dùng'], 7) : 7;
      const noteIdx = headers ? findColIdx(headers, ['ghi chú'], 8) : 8;

      const src = String(rawRow[srcIdx] ?? '').trim();
      const ts = parseReportDateToTs(rawRow[dateIdx], tzName);
      const commValue = roundCny(Math.max(0, parseReportNumber(rawRow[commValIdx])));
      const capRaw = capCheck === '-' ? '' : capCheck;
      const note = stripCsvFormulaGuard(rawRow[noteIdx] ?? '');
      const rawId = stripCsvFormulaGuard(rawRow[idIdx] ?? '');

      if (!src || src === '-' || ts <= 0) {
        skippedRows++;
        continue;
      }

      const id = rawId || stableImportId('C-IMP', `comm|${ts}|${src}|${capRaw}|${commValue}|${note}`);
      costs.push({
        id,
        ts,
        src,
        cap: capRaw,
        unit: 0,
        cur: 'CNY',
        total: 0,
        payType: 'commission',
        commValue,
        note
      });
    }
  }

  if (!sawValidStructure) {
    return {
      ok: false,
      error: 'Không nhận diện được định dạng báo cáo Chi phí vốn VPNTrinhHg. Vui lòng chọn đúng file Excel (.xlsx) hoặc CSV do hệ thống xuất ra.'
    };
  }

  const cashCosts = costs.filter(c => c.payType !== 'commission');
  const commCosts = costs.filter(c => c.payType === 'commission');
  const cashCny = roundCny(cashCosts.filter(c => c.cur === 'CNY').reduce((a, c) => a + (Number(c.total) || 0), 0));
  const commUsedCny = roundCny(commCosts.reduce((a, c) => a + (Number(c.commValue) || 0), 0));
  const commSourceCount = Object.keys(commissions).length;

  return {
    ok: true,
    scopeLabel: scopeLabel || 'Không rõ phạm vi',
    exportedAt,
    costs,
    commissions,
    summary: {
      totalCount: costs.length,
      cashCount: cashCosts.length,
      cashCny,
      commCount: commCosts.length,
      commUsedCny,
      commSourceCount,
      skippedRows
    }
  };
}

/**
 * Đọc và phân tích file Excel (.xlsx) báo cáo Chi phí vốn (hỗ trợ cả STORE lẫn DEFLATE).
 */
export async function parseCostReportXlsx(arrayBuffer, tzName = 'Asia/Ho_Chi_Minh') {
  try {
    const bytes = arrayBuffer instanceof Uint8Array
      ? arrayBuffer
      : new Uint8Array(arrayBuffer);
    const { entries, readText } = await readZipEntries(bytes);
    const sheetPath = entries.has('xl/worksheets/sheet1.xml')
      ? 'xl/worksheets/sheet1.xml'
      : [...entries.keys()].find(k => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
    if (!sheetPath) {
      return { ok: false, error: 'File Excel (.xlsx) không chứa bảng tính hợp lệ.' };
    }
    const ssXml = await readText('xl/sharedStrings.xml');
    const sharedStrings = ssXml ? parseSharedStringsXml(ssXml) : [];
    const sheetXml = await readText(sheetPath);
    if (!sheetXml) {
      return { ok: false, error: 'Không đọc được nội dung bảng tính trong file Excel.' };
    }
    const rows = parseSheetXmlToRows(sheetXml, sharedStrings);
    return parseCostReportRows(rows, tzName);
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'Không thể đọc file Excel (.xlsx)' };
  }
}

/**
 * Đọc và phân tích file CSV (UTF-8 BOM) báo cáo Chi phí vốn.
 */
export function parseCostReportCsv(csvText, tzName = 'Asia/Ho_Chi_Minh') {
  const s = String(csvText ?? '').replace(/^\uFEFF/, '');
  if (!s.trim()) return { ok: false, error: 'File CSV trống.' };
  const rows = [];
  let row = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuote) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuote = false;
        }
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuote = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\r') {
      if (s[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else if (ch === '\n') {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return parseCostReportRows(rows, tzName);
}

/**
 * Áp dụng kết quả đã parse từ Excel/CSV vào danh sách `costs` và `costMeta`.
 * - `mode: 'merge'` (mặc định): gộp theo `id` (cập nhật nếu trùng, thêm mới nếu chưa có)
 * - `mode: 'replace'`: thay thế toàn bộ danh sách `costs`
 */
export function applyImportedCosts({
  existingCosts = [],
  existingCostMeta = {},
  imported,
  mode = 'merge',
  restoreCommissions = true,
  nowMsVal = Date.now()
} = {}) {
  const incoming = Array.isArray(imported?.costs) ? imported.costs : [];
  const current = Array.isArray(existingCosts) ? existingCosts.filter(Boolean) : [];
  let nextCosts = [];
  let added = 0;
  let updated = 0;
  let kept = 0;

  if (mode === 'replace') {
    const seen = new Set();
    for (const c of incoming) {
      if (!c) continue;
      if (c.id && seen.has(c.id)) continue;
      if (c.id) seen.add(c.id);
      nextCosts.push({ ...c });
      added++;
    }
  } else {
    const byId = new Map();
    const bySig = new Map();
    nextCosts = current.map((c, idx) => {
      const copy = { ...c };
      if (copy.id) byId.set(String(copy.id), idx);
      const sig = `${copy.ts}|${copy.src}|${copy.cap || copy.item || ''}|${copy.payType || ''}|${copy.total}|${copy.commValue || 0}`;
      bySig.set(sig, idx);
      return copy;
    });
    kept = nextCosts.length;
    for (const c of incoming) {
      if (!c) continue;
      const sig = `${c.ts}|${c.src}|${c.cap || c.item || ''}|${c.payType || ''}|${c.total}|${c.commValue || 0}`;
      const matchIdx = (c.id && byId.has(String(c.id)))
        ? byId.get(String(c.id))
        : (bySig.has(sig) ? bySig.get(sig) : -1);
      if (matchIdx >= 0) {
        nextCosts[matchIdx] = { ...nextCosts[matchIdx], ...c };
        updated++;
      } else {
        const newIdx = nextCosts.length;
        nextCosts.push({ ...c });
        if (c.id) byId.set(String(c.id), newIdx);
        bySig.set(sig, newIdx);
        added++;
      }
    }
    kept = Math.max(0, kept - updated);
  }

  let nextMeta = normalizeCostMeta(existingCostMeta);
  for (const c of incoming) {
    if (c && c.cap && (c.cur || 'CNY') === 'CNY') {
      const price = c.payType === 'commission' ? Number(c.commValue) : Number(c.total);
      if (price > 0) nextMeta = upsertCapacityPreset(nextMeta, c.src, c.cap, price);
    }
  }

  let restoredCommSources = 0;
  if (restoreCommissions && imported?.commissions && typeof imported.commissions === 'object') {
    Object.entries(imported.commissions).forEach(([src, remCny]) => {
      if (!src) return;
      nextMeta = setSourceCommissionRemaining(nextMeta, src, remCny, nowMsVal);
      restoredCommSources++;
    });
  }

  return {
    costs: nextCosts,
    costMeta: nextMeta,
    stats: {
      added,
      updated,
      kept,
      total: nextCosts.length,
      restoredCommSources
    }
  };
}
