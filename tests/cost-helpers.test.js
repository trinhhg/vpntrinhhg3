import { describe, it, expect } from 'vitest';
import {
  COST_SOURCE_DEFAULTS,
  parseQuickCostDate,
  normalizeCostMeta,
  getVisibleQuickSources,
  lookupCapacityPrice,
  upsertCapacityPreset,
  removeCapacityPreset,
  setSourceCommissionRemaining,
  computeCommissionStats,
  calcCashCostSummary,
  buildCostReportCsv,
  buildCostReportXlsx
} from '../src/cost-helpers.js';

describe('cost-helpers: Nguồn mặc định & Cấu hình nút nhanh', () => {
  it('có đủ 3 nguồn mặc định và cấu hình mặc định rõ ràng', () => {
    expect(COST_SOURCE_DEFAULTS.sources).toEqual(['Liangxin', 'DJJC', 'Kitty']);
    expect(COST_SOURCE_DEFAULTS.defaultSource).toBe('Liangxin');
    expect(COST_SOURCE_DEFAULTS.visibleCount).toBe(3);
  });

  it('clamp visibleSources trong khoảng 1..3 và trả về đúng số nút nhanh', () => {
    expect(getVisibleQuickSources(normalizeCostMeta({ visibleSources: 1 }))).toEqual(['Liangxin']);
    expect(getVisibleQuickSources(normalizeCostMeta({ visibleSources: 2 }))).toEqual(['Liangxin', 'DJJC']);
    expect(getVisibleQuickSources(normalizeCostMeta({ visibleSources: 9 }))).toEqual(['Liangxin', 'DJJC', 'Kitty']);
    expect(getVisibleQuickSources(normalizeCostMeta({ visibleSources: 0 }))).toEqual(['Liangxin']);
  });
});

describe('cost-helpers: parseQuickCostDate (DD/MM/YYYY, DD/MM, DD/M)', () => {
  // 2026-11-28T13:40:00Z -> 20:40 +07:00 (28/11/2026)
  const now2026 = Date.UTC(2026, 10, 28, 13, 40, 0);

  it('parse chuẩn DD/MM/YYYY', () => {
    const r = parseQuickCostDate('05/03/2025', now2026, 'Asia/Ho_Chi_Minh');
    expect(r.ok).toBe(true);
    expect(r.formatted).toBe('05/03/2025');
    expect(typeof r.ts).toBe('number');
  });

  it('tự động lấy năm hiện tại theo nowMs khi nhập DD/MM hoặc DD/M', () => {
    const r1 = parseQuickCostDate('28/11', now2026, 'Asia/Ho_Chi_Minh');
    expect(r1.ok).toBe(true);
    expect(r1.formatted).toBe('28/11/2026');

    const r2 = parseQuickCostDate('5/3', now2026, 'Asia/Ho_Chi_Minh');
    expect(r2.ok).toBe(true);
    expect(r2.formatted).toBe('05/03/2026');

    const r3 = parseQuickCostDate('15/9', now2026, 'Asia/Ho_Chi_Minh');
    expect(r3.ok).toBe(true);
    expect(r3.formatted).toBe('15/09/2026');
  });

  it('tôn trọng múi giờ khi chuyển giao năm (UTC 31/12 18:00 -> VN 01/01 năm mới)', () => {
    const nyeUtc = Date.UTC(2026, 11, 31, 18, 0, 0); // 2027-01-01 01:00 VN
    const r = parseQuickCostDate('1/1', nyeUtc, 'Asia/Ho_Chi_Minh');
    expect(r.ok).toBe(true);
    expect(r.formatted).toBe('01/01/2027');
  });

  it('từ chối ngày không hợp lệ theo lịch thực tế', () => {
    expect(parseQuickCostDate('31/02/2026', now2026, 'Asia/Ho_Chi_Minh').ok).toBe(false);
    expect(parseQuickCostDate('29/02/2026', now2026, 'Asia/Ho_Chi_Minh').ok).toBe(false);
    expect(parseQuickCostDate('29/02/2024', now2026, 'Asia/Ho_Chi_Minh').ok).toBe(true);
    expect(parseQuickCostDate('32/12', now2026, 'Asia/Ho_Chi_Minh').ok).toBe(false);
    expect(parseQuickCostDate('0/5', now2026, 'Asia/Ho_Chi_Minh').ok).toBe(false);
    expect(parseQuickCostDate('abc', now2026, 'Asia/Ho_Chi_Minh').ok).toBe(false);
  });
});

describe('cost-helpers: Dung lượng preset & Giá chuẩn CNY', () => {
  it('lưu mẫu dung lượng + giá chuẩn theo nguồn và xóa bằng ×', () => {
    let meta = normalizeCostMeta({});
    meta = upsertCapacityPreset(meta, 'Liangxin', '200GB/năm', 50);
    meta = upsertCapacityPreset(meta, 'DJJC', '200GB/năm', 45);
    meta = upsertCapacityPreset(meta, 'Liangxin', '100GB/tháng', 15);

    expect(meta.capacities.map(c => c.label)).toEqual(['200GB/năm', '100GB/tháng']);
    expect(lookupCapacityPrice(meta, [], 'Liangxin', '200GB/năm')).toBe(50);
    expect(lookupCapacityPrice(meta, [], 'DJJC', '200GB/năm')).toBe(45);
    expect(lookupCapacityPrice(meta, [], 'Kitty', '200GB/năm')).toBe(45); // fallback latest defaultPrice

    meta = removeCapacityPreset(meta, '200GB/năm');
    expect(meta.capacities.map(c => c.label)).toEqual(['100GB/tháng']);
  });

  it('fallback tìm giá từ lịch sử chi phí trả tiền nếu chưa có trong preset', () => {
    const meta = normalizeCostMeta({});
    const costs = [
      { id: '1', ts: 100, src: 'Kitty', cap: '500GB/năm', unit: 88, cur: 'CNY', total: 88, payType: 'cny' }
    ];
    expect(lookupCapacityPrice(meta, costs, 'Kitty', '500GB/năm')).toBe(88);
  });
});

describe('cost-helpers: Hoa hồng & Tính toán Chi phí thực chi', () => {
  it('tính Hoa hồng còn lại, Đã dùng từ đơn 0 CNY, Tổng = Còn lại + Đã dùng', () => {
    let meta = normalizeCostMeta({});
    meta = upsertCapacityPreset(meta, 'Liangxin', '200GB/năm', 50);
    meta = setSourceCommissionRemaining(meta, 'Liangxin', 100, 1000);
    meta = setSourceCommissionRemaining(meta, 'DJJC', 25.5, 1000);

    const costs = [
      { id: 'c1', ts: 100, src: 'Liangxin', cap: '200GB/năm', unit: 50, cur: 'CNY', total: 50, payType: 'cny' },
      { id: 'c2', ts: 200, src: 'Liangxin', cap: '200GB/năm', unit: 0, cur: 'CNY', total: 0, payType: 'commission', commValue: 50 },
      { id: 'c3', ts: 300, src: 'CustomVPN', cap: '100GB/tháng', unit: 0, cur: 'CNY', total: 0, payType: 'commission', commValue: 18 }
    ];

    const stats = computeCommissionStats(costs, meta);
    const lx = stats.find(s => s.src === 'Liangxin');
    const dj = stats.find(s => s.src === 'DJJC');
    const cv = stats.find(s => s.src === 'CustomVPN');

    expect(lx).toMatchObject({ src: 'Liangxin', remainingCny: 100, spentCny: 50, totalEarnedCny: 150, orderCount: 1 });
    expect(dj).toMatchObject({ src: 'DJJC', remainingCny: 25.5, spentCny: 0, totalEarnedCny: 25.5, orderCount: 0 });
    expect(cv).toMatchObject({ src: 'CustomVPN', remainingCny: 0, spentCny: 18, totalEarnedCny: 18, orderCount: 1 });
  });

  it('calcCashCostSummary không cộng đơn 0 CNY hoa hồng vào Chi phí vốn và giữ tương thích bản ghi VND cũ', () => {
    const costs = [
      { id: 'old-vnd', ts: 100, src: 'Liangxin', item: 'Gói cũ', qty: 2, unit: 100000, cur: 'VND', total: 200000 },
      { id: 'new-cny', ts: 200, src: 'DJJC', cap: '200GB/năm', unit: 50, cur: 'CNY', total: 50, payType: 'cny' },
      { id: 'comm-0', ts: 300, src: 'Liangxin', cap: '200GB/năm', unit: 0, cur: 'CNY', total: 0, payType: 'commission', commValue: 50 }
    ];
    const summary = calcCashCostSummary(costs, { vndCny: 3600, vndUsd: 26000 });
    expect(summary.totalVnd).toBe(200000 + 50 * 3600);
    expect(summary.totalCashCny).toBe(50);
  });

  it('buildCostReportCsv xuất CSV UTF-8 BOM đủ 4 phần, tổng CNY, hoa hồng dư từng nguồn và escape an toàn', () => {
    let meta = normalizeCostMeta({});
    meta = setSourceCommissionRemaining(meta, 'Liangxin', 80.5, 1000);
    meta = setSourceCommissionRemaining(meta, 'DJJC', 12, 1000);
    const costs = [
      { id: 'c1', ts: Date.UTC(2026, 10, 15, 3, 0, 0), src: 'Liangxin', cap: '200GB/năm', unit: 50, cur: 'CNY', total: 50, payType: 'cny', note: 'Gói thường, "promo"' },
      { id: 'c2', ts: Date.UTC(2026, 10, 20, 3, 0, 0), src: 'DJJC', cap: '100GB/tháng', unit: 0, cur: 'CNY', total: 0, payType: 'commission', commValue: 15, note: '=SUM(A1)' },
      { id: 'c3', ts: Date.UTC(2026, 9, 10, 3, 0, 0), src: 'Kitty', cap: '500GB/năm', unit: 88, cur: 'CNY', total: 88, payType: 'cny', note: 'Tháng 10' }
    ];

    const fullReport = buildCostReportCsv({
      costs,
      costMeta: meta,
      rates: { vndCny: 3600, vndUsd: 26100 },
      nowMsVal: Date.UTC(2026, 10, 29, 13, 0, 0),
      tzName: 'Asia/Ho_Chi_Minh',
      monthKey: 'all'
    });

    expect(fullReport.filename).toMatch(/^Bao_Cao_Chi_Phi_Von_TatCa_\d{8}_\d{4}\.csv$/);
    expect(fullReport.csvText.startsWith('\uFEFF')).toBe(true);
    expect(fullReport.summary.totalCostCny).toBe(138);
    expect(fullReport.summary.commUsedCny).toBe(15);
    expect(fullReport.summary.commRemainingCny).toBe(92.5);
    expect(fullReport.csvText).toContain('PHẦN 1: TỔNG QUAN BÁO CÁO CHI PHÍ VỐN VPNTRINHHG');
    expect(fullReport.csvText).not.toContain("'=== PHẦN");
    expect(fullReport.csvText).toContain('PHẦN 2: TIỀN HOA HỒNG DƯ & ĐÃ DÙNG THEO TỪNG NGUỒN');
    expect(fullReport.csvText).toContain('PHẦN 3: CHI TIẾT CÁC GÓI MUA BẰNG TIỀN THẬT TRẢ NGAY');
    expect(fullReport.csvText).toContain('PHẦN 4: CHI TIẾT CÁC GÓI MUA BẰNG TIỀN HOA HỒNG (0 CNY)');
    expect(fullReport.csvText).toContain('"Gói thường, ""promo"""');
    expect(fullReport.csvText).toContain("'=SUM(A1)");

    const novReport = buildCostReportCsv({
      costs,
      costMeta: meta,
      rates: { vndCny: 3600, vndUsd: 26100 },
      nowMsVal: Date.UTC(2026, 10, 29, 13, 0, 0),
      tzName: 'Asia/Ho_Chi_Minh',
      monthKey: '202611',
      monthLabel: 'Tháng 11/2026'
    });
    expect(novReport.summary.cashCount).toBe(1);
    expect(novReport.summary.totalCostCny).toBe(50);
    expect(novReport.summary.commRemainingCny).toBe(92.5);
  });

  it('buildCostReportXlsx xuất file .xlsx ZIP chuẩn với font size 12, căn lề trái và độ rộng cột tự fit nội dung', () => {
    const report = buildCostReportXlsx({
      costs: [
        { id: 'c1', ts: Date.UTC(2026, 10, 15, 3, 0, 0), src: 'Liangxin', cap: '1000GB', cur: 'CNY', total: 50, payType: 'cash', note: 'Ghi chú dài để kiểm tra tự động fit độ rộng cột Excel' }
      ],
      costMeta: { commissions: { Kitty: { remainingCny: 25 } } },
      rates: { vndCny: 3600, vndUsd: 26100 },
      nowMsVal: Date.UTC(2026, 10, 29, 13, 0, 0),
      tzName: 'Asia/Ho_Chi_Minh'
    });

    expect(report.filename).toMatch(/^Bao_Cao_Chi_Phi_Von_TatCa_\d{8}_\d{4}\.xlsx$/);
    expect(report.xlsxBytes).toBeInstanceOf(Uint8Array);
    expect(report.xlsxBytes[0]).toBe(0x50);
    expect(report.xlsxBytes[1]).toBe(0x4b);
    expect(report.xlsxBase64.length).toBeGreaterThan(200);

    const decoded = new TextDecoder('utf-8').decode(report.xlsxBytes);
    expect(decoded).toContain('<sz val="12"/>');
    expect(decoded).toContain('horizontal="left"');
    expect(decoded).toContain('customWidth="1"');
    expect(decoded).toContain('Ghi chú dài để kiểm tra tự động fit độ rộng cột Excel');
  });
});
