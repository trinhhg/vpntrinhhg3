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
