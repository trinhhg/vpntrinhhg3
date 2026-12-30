/**
 * Revenue, Exchange Rates, Commission & Capital Cost Module
 */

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
  buildCostReportXlsx,
  parseCostReportXlsx,
  parseCostReportCsv,
  applyImportedCosts
} from '../cost-helpers.js';

export function createRevenueModule(deps) {
  const {
    $, arr, esc, toast, aj, fmtVnd, trimNum, nowMs, TZN, dmyOf, oTs, monthInfo, normSt,
    pkgOf, payOf, ordMonths, ordCard, saveCmsDb, saveAdminSubTab, replaceCurrentAdminNav,
    recordAdminNav, logEvent, syncPublicPackagesPayload, renderPkgAdmin, PKG_DB,
    getCmsDb, getOrdersDb, getAdminPkgsList
  } = deps;

  let revTab = 'over';
  let revMonth = 'all';
  let revPayView = null;
  const REV_TABS = [['over', 'Tổng quan'], ['pay', 'Thanh toán & Tỷ giá'], ['cost', 'Vốn']];
  const PAYLBL = { Bank: 'Ngân hàng VN', Alipay: 'Alipay', Weixin: 'WeChat' };

  let chartRevStacked = null;
  let chartPayDonut = null;
  let chartProfitArea = null;
  let chartCtorPromise = null;
  const loadChartJs = () => {
    if (typeof window !== 'undefined' && window.Chart) return Promise.resolve(window.Chart);
    if (!chartCtorPromise) {
      chartCtorPromise = import('chart.js/auto').then((m) => {
        const C = m.default || m;
        if (typeof window !== 'undefined') window.Chart = C;
        return C;
      });
    }
    return chartCtorPromise;
  };
  let tabCostTable = null;
  let tabCommTable = null;

  const costUiState = {
    selectedSrc: '',
    isCustomSrc: false,
    gearOpen: false,
    payType: 'cny',
    capDropdownOpen: false,
    editingCostId: null,
    editingCur: 'CNY'
  };

  function getCentralRates() {
    const cmsDb = getCmsDb();
    const s = (cmsDb && cmsDb.settings) || {};
    s.rates = s.rates || {};
    return {
      vndCny: Number(s.rates.vndCny || s.cnyRate) || 3600,
      cnyUsd: Number(s.rates.cnyUsd) || 7.25,
      vndUsd: Number(s.rates.vndUsd) || 26100
    };
  }

  const cnyRate = () => getCentralRates().vndCny;
  const curVal = (v, prec = 0) => {
    const f = Math.pow(10, prec);
    const val = Math.round((Number(v) || 0) * f) / f;
    return {
      value: val,
      add: (x) => curVal(val + (Number(x) || 0), prec),
      subtract: (x) => curVal(val - (Number(x) || 0), prec)
    };
  };
  const shortN = (v) => (v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'tr' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v)));
  const monthLbl = (k) => (k === '000000' ? 'Không rõ' : `${+k.slice(4)}/${k.slice(2, 4)}`);
  const kpi = (l, v, sub, c) => `<div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm"><div class="text-[11px] font-bold text-slate-500 uppercase">${l}</div><div class="text-xl md:text-2xl font-black ${c || 'text-indigo-600'} mt-1 break-words">${v}</div>${sub ? `<div class="text-[11px] text-slate-400 mt-0.5">${sub}</div>` : ''}</div>`;
  const box = (t, inner) => `<div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm"><div class="font-bold text-sm text-slate-800 mb-3">${t}</div>${inner}</div>`;

  function getRevRates() {
    const cmsDb = getCmsDb();
    const s = (cmsDb && cmsDb.settings) || {};
    const r = s.revRates || s.rates || {};
    return {
      vndCny: Number(r.vndCny) || Number(s.cnyRate) || 3600,
      vndUsd: Number(r.vndUsd) || 26100
    };
  }

  function revList(all) {
    const r = getRevRates();
    const ordersDb = getOrdersDb();
    return ordersDb.filter((o) => normSt(o.status) === 'success').map((o) => {
      const p = pkgOf(o);
      const pay = payOf(o);
      const qty = Number(o.qty) || 1;
      let cny = 0;
      let vnd = 0;
      if (pay === 'Bank') {
        vnd = Number(o.totalVnd) || (p ? curVal(p.vnd).value * qty : 0);
      } else {
        cny = Number(o.totalCny) || (p ? curVal(p.cny, 2).value * qty : 0);
        vnd = curVal(cny, 2).value * r.vndCny;
      }
      return {
        o,
        p,
        pay,
        qty,
        months: ordMonths(o),
        cny,
        vnd,
        key: monthInfo(oTs(o)).key
      };
    }).filter((x) => all || revMonth === 'all' || x.key === revMonth);
  }

  function costSum(selectedMonth = 'all') {
    const cmsDb = getCmsDb();
    const ordersDb = getOrdersDb();
    const r = getRevRates();
    const { totalVnd: totalPoolCost, totalCashCny, by } = calcCashCostSummary(cmsDb.costs || [], r);
    if (selectedMonth === 'all') {
      return { total: totalPoolCost, totalCashCny, by };
    }
    const getOrderUnits = (o) => {
      const pk = pkgOf(o);
      if (!pk) return 1;
      if (pk.m === 0) return 24;
      return Math.max(1, Number(pk.m) || 1) * (Number(o.qty) || 1);
    };
    const succOrders = ordersDb.filter((o) => normSt(o.status) === 'success');
    const totalUnits = succOrders.reduce((acc, o) => acc + getOrderUnits(o), 0);
    if (totalUnits <= 0) return { total: 0, totalCashCny, by };
    const unitCost = totalPoolCost / totalUnits;
    const monthOrders = succOrders.filter((o) => monthInfo(oTs(o)).key === selectedMonth);
    const monthUnits = monthOrders.reduce((acc, o) => acc + getOrderUnits(o), 0);
    return { total: Math.round(monthUnits * unitCost), totalCashCny, by };
  }

  function monthTotals() {
    const m = {};
    revList(true).forEach((x) => {
      const k = x.key;
      if (!m[k]) m[k] = { k, vnd: 0, n: 0, bank: 0, alipay: 0, weixin: 0 };
      m[k].vnd += x.vnd;
      m[k].n++;
      if (x.pay === 'Bank') m[k].bank += x.vnd;
      else if (x.pay === 'Alipay') m[k].alipay += x.vnd;
      else if (x.pay === 'Weixin') m[k].weixin += x.vnd;
    });
    return m;
  }

  function setRevMonth(val) {
    revMonth = val;
    renderRevenue();
    replaceCurrentAdminNav('t-rev');
  }

  function setRevTab(k, fromHistory = false) {
    revTab = k;
    saveAdminSubTab('t-rev', k);
    revPayView = null;
    renderRevenue();
    if (!fromHistory) replaceCurrentAdminNav('t-rev');
  }

  function setRevPayView(k, fromHistory = false) {
    revPayView = k;
    renderRevenue();
    if (!fromHistory && typeof recordAdminNav === 'function') {
      recordAdminNav({ tab: 't-rev', revTab, revMonth, revPayView: k });
    }
  }

  function renderRevenue() {
    const cmsDb = getCmsDb();
    const ordersDb = getOrdersDb();
    if ($('revTabs')) {
      $('revTabs').innerHTML = REV_TABS.map(([k, l]) => `<button onclick="setRevTab('${k}')" class="settings-sub-tab text-center !px-3 font-bold ${revTab === k ? 'active' : ''}">${l}</button>`).join('');
    }
    const ms = new Set(ordersDb.map((o) => monthInfo(oTs(o)).key));
    (cmsDb.costs || []).forEach((c) => ms.add(monthInfo(c.ts).key));
    if ($('revMonth')) {
      $('revMonth').innerHTML = `<option value="all">Tất cả các tháng</option>` + [...ms].sort().reverse().map((k) => `<option value="${k}" ${revMonth === k ? 'selected' : ''}>Tháng ${monthLbl(k)}</option>`).join('');
    }
    const R = revList();
    const b = $('revBody');
    if (b) ({ over: revOver, pay: revPay, cost: revCost }[revTab])(R, b);
  }

  function revOver(R, b) {
    const sum = R.reduce((a, x) => a + x.vnd, 0);
    const cost = costSum(revMonth).total;
    const profit = sum - cost;
    const margin = sum ? Math.round((profit / sum) * 100) : 0;
    const mt = monthTotals();
    const keys = Object.keys(mt).sort().slice(-12);
    const by = { Bank: 0, Alipay: 0, Weixin: 0 };
    R.forEach((x) => { by[x.pay] += x.vnd; });

    let chartLabels = [];
    let chartDataBank = [];
    let chartDataAlipay = [];
    let chartDataWeChat = [];
    let chartStackedTitle = 'Cơ cấu doanh thu 12 tháng (Stacked Column)';

    if (revMonth !== 'all') {
      chartStackedTitle = `Doanh thu các ngày trong Tháng ${monthLbl(revMonth)} (VND)`;
      const yr = parseInt(revMonth.slice(0, 4), 10) || 2026;
      const mo = parseInt(revMonth.slice(4, 6), 10) || 1;
      const daysInMonth = new Date(yr, mo, 0).getDate();
      const dayTotals = {};
      for (let d = 1; d <= daysInMonth; d++) {
        dayTotals[d] = { bank: 0, alipay: 0, weixin: 0 };
        chartLabels.push(String(d));
      }
      R.forEach((x) => {
        const d = new Date(oTs(x.o)).getDate();
        if (dayTotals[d]) {
          if (x.pay === 'Bank') dayTotals[d].bank += x.vnd;
          else if (x.pay === 'Alipay') dayTotals[d].alipay += x.vnd;
          else if (x.pay === 'Weixin') dayTotals[d].weixin += x.vnd;
        }
      });
      for (let d = 1; d <= daysInMonth; d++) {
        chartDataBank.push(dayTotals[d].bank);
        chartDataAlipay.push(dayTotals[d].alipay);
        chartDataWeChat.push(dayTotals[d].weixin);
      }
    } else {
      chartLabels = keys.map((k) => monthLbl(k));
      chartDataBank = keys.map((k) => mt[k].bank || 0);
      chartDataAlipay = keys.map((k) => mt[k].alipay || 0);
      chartDataWeChat = keys.map((k) => mt[k].weixin || 0);
    }

    b.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${kpi('Tổng Doanh Thu', fmtVnd(sum) + 'đ', `${R.length} đơn thành công`)}
        ${kpi('Chi Phí Vốn VPN', fmtVnd(cost) + 'đ', 'Tổng vốn nhập nguồn Liangxin/DJJC/Kitty', 'text-orange-500')}
        ${kpi('Lợi Nhuận Ròng', fmtVnd(profit) + 'đ', 'Doanh thu - Chi phí vốn', profit >= 0 ? 'text-emerald-600' : 'text-rose-600')}
        ${kpi('Tỷ Suất Lợi Nhuận', margin + '%', 'Lãi ròng / Tổng doanh thu', margin >= 50 ? 'text-indigo-600' : 'text-amber-600')}
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
          <div class="font-bold text-sm text-slate-800 flex items-center justify-between">
            <span class="flex items-center gap-2"><i class="fas fa-chart-column text-indigo-600"></i>${chartStackedTitle}</span>
            <span class="text-[10px] font-bold text-slate-400">Đơn vị: VND</span>
          </div>
          <div id="chartRevStackedBox" class="min-h-[280px]"></div>
        </div>
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
          <div class="font-bold text-sm text-slate-800 flex items-center gap-2"><i class="fas fa-chart-pie text-purple-600"></i>Tỷ lệ 3 Cổng thanh toán ${revMonth !== 'all' ? `(Tháng ${monthLbl(revMonth)})` : ''}</div>
          <div id="chartPayDonutBox" class="min-h-[280px] flex items-center justify-center"></div>
        </div>
      </div>
      <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
        <div class="font-bold text-sm text-slate-800 flex items-center justify-between">
          <span class="flex items-center gap-2"><i class="fas fa-chart-area text-emerald-600"></i>Doanh thu vs Chi phí vốn → Lợi nhuận ròng 12 tháng</span>
          <span class="text-[10px] font-bold text-slate-400">Chart.js</span>
        </div>
        <div id="chartProfitAreaBox" class="min-h-[260px]"></div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div class="font-bold text-sm text-slate-800 mb-3 flex items-center gap-2"><i class="fas fa-table-list text-indigo-600"></i>Bảng Doanh thu theo Gói cước</div>
          <div id="gridPkgBox"></div>
        </div>
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div class="font-bold text-sm text-slate-800 mb-3 flex items-center gap-2"><i class="fas fa-ranking-star text-amber-500"></i>Xếp hạng doanh thu theo Tháng</div>
          <div id="gridRankBox"></div>
        </div>
      </div>
    `;

    setTimeout(() => {
      loadChartJs().then((Chart) => {
        if (typeof Chart !== 'undefined') {
          if (chartRevStacked) { try { chartRevStacked.destroy(); } catch {} }
          const el1 = document.getElementById('chartRevStackedBox');
          if (el1) {
            el1.innerHTML = '<canvas id="cvRevStacked" style="max-height:280px; width:100%;"></canvas>';
            const ctx1 = document.getElementById('cvRevStacked').getContext('2d');
            chartRevStacked = new Chart(ctx1, {
              type: 'bar',
              data: {
                labels: chartLabels,
                datasets: [
                  { label: 'Ngân hàng VN', data: chartDataBank, backgroundColor: '#4f46e5', borderRadius: 4 },
                  { label: 'Alipay', data: chartDataAlipay, backgroundColor: '#0284c7', borderRadius: 4 },
                  { label: 'WeChat', data: chartDataWeChat, backgroundColor: '#10b981', borderRadius: 4 }
                ]
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  x: { stacked: true, grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } },
                  y: { stacked: true, ticks: { callback: (v) => shortN(v) } }
                },
                plugins: {
                  legend: { position: 'top', align: 'end', labels: { font: { size: 11, weight: 'bold' }, boxWidth: 12 } },
                  tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${fmtVnd(ctx.raw)} đ` } }
                }
              }
            });
          }

          if (chartPayDonut) { try { chartPayDonut.destroy(); } catch {} }
          const el2 = document.getElementById('chartPayDonutBox');
          if (el2) {
            el2.innerHTML = '<canvas id="cvPayDonut" style="max-height:280px; width:100%;"></canvas>';
            const ctx2 = document.getElementById('cvPayDonut').getContext('2d');
            chartPayDonut = new Chart(ctx2, {
              type: 'doughnut',
              data: {
                labels: ['Ngân hàng VN', 'Alipay', 'WeChat'],
                datasets: [{
                  data: [by.Bank || 0, by.Alipay || 0, by.Weixin || 0],
                  backgroundColor: ['#4f46e5', '#0284c7', '#10b981'],
                  borderWidth: 2,
                  borderColor: '#ffffff'
                }]
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom', labels: { font: { size: 11, weight: 'bold' }, boxWidth: 12 } },
                  tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${fmtVnd(ctx.raw)} đ` } }
                }
              }
            });
          }

          if (chartProfitArea) { try { chartProfitArea.destroy(); } catch {} }
          const el3 = document.getElementById('chartProfitAreaBox');
          if (el3) {
            el3.innerHTML = '<canvas id="cvProfitArea" style="max-height:260px; width:100%;"></canvas>';
            const ctx3 = document.getElementById('cvProfitArea').getContext('2d');
            chartProfitArea = new Chart(ctx3, {
              type: 'line',
              data: {
                labels: keys.map((k) => monthLbl(k)),
                datasets: [
                  { label: 'Doanh thu', data: keys.map((k) => mt[k].vnd || 0), borderColor: '#4f46e5', backgroundColor: 'rgba(79, 70, 229, 0.1)', fill: true, tension: 0.3 },
                  { label: 'Chi phí vốn', data: keys.map((k) => costSum(k).total || 0), borderColor: '#f97316', backgroundColor: 'transparent', borderDash: [4, 4], tension: 0.3 },
                  { label: 'Lợi nhuận ròng', data: keys.map((k) => (mt[k].vnd || 0) - (costSum(k).total || 0)), borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.15)', fill: true, tension: 0.3 }
                ]
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  x: { grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } },
                  y: { ticks: { callback: (v) => shortN(v) } }
                },
                plugins: {
                  legend: { position: 'top', align: 'end', labels: { font: { size: 11, weight: 'bold' }, boxWidth: 12 } },
                  tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${fmtVnd(ctx.raw)} đ` } }
                }
              }
            });
          }
        }
      }).catch(() => {});

      const g = {};
      R.forEach((x) => {
        const p = x.p;
        const pid = (x.o && x.o.pkgId && PKG_DB[x.o.pkgId]) ? x.o.pkgId : (p ? Object.keys(PKG_DB).find((id) => PKG_DB[id] === p) || '' : '');
        const k = p ? `${pid || p.n}|${p.vnd}|${p.d || ''}|${p.old ? 'old' : 'new'}` : (x.o.pkg || x.o.pkgName || 'Gói khác');
        const label = p ? `${p.old ? '[Giá cũ] ' : ''}${p.n} - ${fmtVnd(p.vnd)}VND (${p.d || ''})` : (x.o.pkg || [x.o.pkgName, x.o.pkgData].filter(Boolean).join(' - ') || 'Gói khác');
        const e = g[k] = g[k] || { l: label, n: 0, vnd: 0 };
        e.n++;
        e.vnd += x.vnd;
      });
      const pkgList = Object.values(g).sort((a, c) => c.vnd - a.vnd);
      const elPkg = document.getElementById('gridPkgBox');
      if (elPkg) {
        elPkg.innerHTML = `<div class="overflow-x-auto rounded-xl border border-slate-100"><table class="w-full text-xs text-left"><thead class="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200"><tr><th class="px-3 py-2.5">Gói cước</th><th class="px-3 py-2.5 text-center">Số đơn</th><th class="px-3 py-2.5 text-right">Doanh thu</th></tr></thead><tbody class="divide-y divide-slate-100">${pkgList.length ? pkgList.map((it) => `<tr class="hover:bg-slate-50/80 transition"><td class="px-3 py-2 font-bold text-slate-800">${esc(it.l)}</td><td class="px-3 py-2 text-center font-bold text-indigo-600 bg-indigo-50/30 rounded">${it.n}</td><td class="px-3 py-2 text-right font-black text-slate-900">${fmtVnd(it.vnd)} đ</td></tr>`).join('') : '<tr><td colspan="3" class="text-center py-4 text-slate-400 italic">Chưa có đơn hàng trong tháng này</td></tr>'}</tbody></table></div>`;
      }

      const monthRankList = Object.values(mt).sort((a, c) => c.vnd - a.vnd);
      const elRank = document.getElementById('gridRankBox');
      if (elRank) {
        elRank.innerHTML = `<div class="overflow-x-auto rounded-xl border border-slate-100"><table class="w-full text-xs text-left"><thead class="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200"><tr><th class="px-3 py-2.5">Xếp hạng</th><th class="px-3 py-2.5 text-center">Số đơn</th><th class="px-3 py-2.5 text-right">Doanh thu</th></tr></thead><tbody class="divide-y divide-slate-100">${monthRankList.length ? monthRankList.map((it, idx) => `<tr class="hover:bg-slate-50/80 transition"><td class="px-3 py-2 font-bold text-slate-800 flex items-center gap-1.5"><span class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${idx === 0 ? 'bg-amber-100 text-amber-700' : idx === 1 ? 'bg-slate-200 text-slate-700' : idx === 2 ? 'bg-amber-50 text-amber-900' : 'text-slate-400'}">#${idx + 1}</span><span>Tháng ${monthLbl(it.k)}</span></td><td class="px-3 py-2 text-center font-bold text-indigo-600">${it.n}</td><td class="px-3 py-2 text-right font-black text-slate-900">${fmtVnd(it.vnd)} đ</td></tr>`).join('') : '<tr><td colspan="3" class="text-center py-4 text-slate-400 italic">Chưa có dữ liệu</td></tr>'}</tbody></table></div>`;
      }
    }, 60);
  }

  async function saveRevRates() {
    const cmsDb = getCmsDb();
    const vndCny = Number($('revRateVndCny') ? $('revRateVndCny').value : 0) || 0;
    if (vndCny <= 0) return toast('Vui lòng nhập tỷ giá doanh thu lớn hơn 0', 'warn');
    cmsDb.settings = cmsDb.settings || {};
    cmsDb.settings.revRates = { ...(cmsDb.settings.revRates || {}), vndCny };
    cmsDb.settings.cnyRate = vndCny;
    try {
      await saveCmsDb({ settings: { revRates: cmsDb.settings.revRates, cnyRate: vndCny } });
      toast('Đã lưu Bảng Tỷ Giá Quy Đổi Doanh Thu thành công!');
      logEvent('ok', 'Tỷ giá doanh thu', `VND/CNY: ${vndCny}`);
      renderRevenue();
    } catch (e) {
      toast('Lỗi: ' + e.message, 'err');
    }
  }

  function revPay(R, b) {
    if (revPayView) {
      revPayDetail(b);
      return;
    }
    const revR = getRevRates();
    const m = { Bank: { n: 0, vnd: 0, cny: 0 }, Alipay: { n: 0, vnd: 0, cny: 0 }, Weixin: { n: 0, vnd: 0, cny: 0 } };
    R.forEach((x) => {
      const e = m[x.pay];
      e.n++;
      e.vnd += x.vnd;
      e.cny += x.cny;
    });
    const total = m.Bank.vnd + m.Alipay.vnd + m.Weixin.vnd;
    const cardPay = (title, k, colorCls, icon) => `
      <div onclick="setRevPayView('${k}')" class="cursor-pointer bg-white border border-slate-200 hover:border-indigo-400 hover:shadow-md transition rounded-2xl p-4 shadow-sm">
        <div class="flex justify-between items-center mb-1">
          <div class="font-extrabold text-sm ${colorCls} flex items-center gap-1.5"><i class="${icon}"></i>${title}</div>
          <i class="fas fa-arrow-right text-slate-300 text-xs"></i>
        </div>
        <div class="text-[11px] text-slate-500 mb-2">${m[k].n} đơn thành công · bấm để xem chi tiết</div>
        ${k === 'Bank' ? `<div class="text-xl font-black text-slate-800">${fmtVnd(m[k].vnd)}đ</div>` : `
          <div class="text-xl font-black text-slate-800">¥${(Math.round(m[k].cny * 100) / 100).toLocaleString('en-US')}</div>
          <div class="text-[11px] font-bold text-slate-500 mt-0.5">≈ ${fmtVnd(m[k].vnd)}đ (tỷ giá ${fmtVnd(revR.vndCny)})</div>
        `}
      </div>`;

    b.innerHTML = `
      <div class="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border-2 border-emerald-200 rounded-2xl p-4 md:p-5 shadow-sm space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2 border-b border-emerald-100 pb-2.5">
          <div>
            <div class="font-black text-sm md:text-base text-emerald-950 flex items-center gap-2"><i class="fas fa-file-invoice-dollar text-emerald-600 text-base"></i>Bảng Tỷ Giá Báo Cáo Doanh Thu</div>
            <p class="text-[11px] text-slate-500 mt-0.5">Quy đổi đơn Alipay, WeChat (CNY) sang VND thực thu trong báo cáo doanh thu.</p>
          </div>
          <button type="button" onclick="saveRevRates()" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"><i class="fas fa-save"></i>LƯU TỶ GIÁ DOANH THU</button>
        </div>
        <div class="grid grid-cols-1 gap-3 text-xs">
          <div class="bg-white p-3.5 rounded-xl border border-emerald-100 shadow-sm">
            <label class="block font-bold text-slate-700 mb-1">Tỷ giá Thực thu CNY ⟷ VND (Alipay / WeChat):</label>
            <div class="relative">
              <input type="number" id="revRateVndCny" step="10" value="${revR.vndCny}" placeholder="VD: 3600" class="w-full p-2 border border-slate-200 rounded-lg font-mono font-bold text-emerald-700 outline-none pr-14 text-sm">
              <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">VND/¥</span>
            </div>
            <span class="text-[10px] text-slate-400 mt-1 block">1 CNY nhận = ${fmtVnd(revR.vndCny)} VND doanh thu</span>
          </div>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        ${cardPay('Ngân hàng VN', 'Bank', 'text-indigo-600', 'fas fa-building-columns')}
        ${cardPay('Alipay', 'Alipay', 'text-sky-600', 'fab fa-alipay')}
        ${cardPay('WeChat', 'Weixin', 'text-emerald-600', 'fab fa-weixin')}
      </div>
      <div class="bg-gradient-to-r from-indigo-600 to-violet-600 rounded-2xl p-5 text-white shadow-lg flex items-center justify-between flex-wrap gap-3">
        <div>
          <div class="text-xs font-bold opacity-80 uppercase tracking-wide">Tổng Doanh Thu Tất Cả Các Cổng (Đã quy đổi VND)</div>
          <div class="text-3xl font-black mt-1">${fmtVnd(total)}đ</div>
        </div>
        <div class="text-xs font-bold bg-white/20 px-3 py-1.5 rounded-xl backdrop-blur-sm">${R.length} đơn thành công</div>
      </div>
    `;
  }

  function revPayDetail(b) {
    const ordersDb = getOrdersDb();
    const k = revPayView;
    const list = ordersDb.filter((o) => payOf(o) === k && normSt(o.status) === 'success' && (revMonth === 'all' || monthInfo(oTs(o)).key === revMonth)).sort((a, c) => oTs(c) - oTs(a));
    b.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <button onclick="setRevPayView(null)" class="bg-white border border-slate-200 text-slate-700 font-bold px-3 py-2 rounded-xl text-xs shadow-sm hover:bg-slate-50 transition flex items-center gap-1.5"><i class="fas fa-arrow-left"></i>Quay lại danh sách cổng</button>
        <div class="text-xs font-bold text-slate-600">${PAYLBL[k] || k} · ${list.length} đơn thành công · <span class="text-indigo-600 font-bold">Chế độ xem thẻ (chỉ đọc)</span></div>
      </div>
      <div class="space-y-3">${list.length ? list.map((o) => ordCard(o, true)).join('') : '<div class="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200 shadow-sm font-bold">Không có đơn hàng thành công nào cho cổng này trong tháng đã chọn.</div>'}</div>
    `;
  }

  function getCostMetaState() {
    const cmsDb = getCmsDb();
    cmsDb.costMeta = normalizeCostMeta(cmsDb.costMeta);
    return cmsDb.costMeta;
  }

  function getActiveCostSource() {
    const meta = getCostMetaState();
    if (costUiState.isCustomSrc) {
      const customEl = $('cSrcCustom');
      return customEl ? customEl.value.trim() : (costUiState.selectedSrc || '');
    }
    return costUiState.selectedSrc || meta.defaultSource || COST_SOURCE_DEFAULTS.defaultSource;
  }

  function syncCostPriceFromCap(forceCashFill = false) {
    const cmsDb = getCmsDb();
    const src = getActiveCostSource();
    const cap = $('cCap') ? $('cCap').value.trim() : '';
    const suggested = lookupCapacityPrice(getCostMetaState(), cmsDb.costs || [], src, cap);
    if (costUiState.payType === 'commission') {
      const commEl = $('cCommVal');
      if (commEl && suggested > 0) commEl.value = String(suggested);
      const hint = $('cCommPriceHint');
      if (hint) {
        hint.textContent = suggested > 0
          ? `Tự lấy từ giá gói ${cap || 'đã lưu'} (${src || 'chung'}): ¥${trimNum(suggested)}`
          : (cap ? `Chưa có giá chuẩn cho "${cap}" — nhập giá trị CNY đã dùng hoa hồng` : 'Chọn hoặc nhập Dung lượng để tự tra giá gói');
      }
      return;
    }
    const unitEl = $('cUnit');
    if (!unitEl) return;
    if (suggested > 0 && (forceCashFill || unitEl.dataset.autoFilled === '1' || !unitEl.value.trim())) {
      unitEl.value = String(suggested);
      unitEl.dataset.prevCash = String(suggested);
      unitEl.dataset.autoFilled = '1';
    }
  }

  const syncCommissionAutoPrice = () => syncCostPriceFromCap(false);

  function renderCostSourceControls() {
    const meta = getCostMetaState();
    const visSources = getVisibleQuickSources(meta);
    if (!costUiState.selectedSrc) {
      costUiState.selectedSrc = meta.defaultSource;
      costUiState.isCustomSrc = !visSources.includes(costUiState.selectedSrc);
    }
    const activeSrc = costUiState.selectedSrc;
    const pillsEl = $('costSourcePills');
    if (pillsEl) {
      const btns = visSources.map((s, idx) => {
        const isAct = !costUiState.isCustomSrc && activeSrc === s;
        return `<button type="button" data-cost-src-idx="${idx}" onclick="selectCostQuickSource(${idx})" class="px-3 py-1.5 rounded-xl text-xs font-bold border transition active:scale-95 ${isAct ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50'}">${esc(s)}</button>`;
      }).join('');
      const customBtn = `<button type="button" onclick="toggleCostCustomSource()" class="px-3 py-1.5 rounded-xl text-xs font-bold border transition active:scale-95 ${costUiState.isCustomSrc ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-600 border-dashed border-slate-300 hover:border-indigo-400'}"><i class="fas fa-plus mr-1 text-[10px]"></i>Khác</button>`;
      pillsEl.innerHTML = btns + customBtn;
    }
    if ($('cSrcCustomWrap')) $('cSrcCustomWrap').classList.toggle('hidden', !costUiState.isCustomSrc);
    const customInput = $('cSrcCustom');
    if (customInput && costUiState.isCustomSrc && !visSources.includes(activeSrc) && !customInput.value) customInput.value = activeSrc || '';
  }

  function renderCostCapDropdownList(filterText = '') {
    const dd = $('costCapDropdown');
    if (!dd) return;
    const meta = getCostMetaState();
    const src = getActiveCostSource();
    const qText = String(filterText || '').trim().toLowerCase();
    const items = meta.capacities.filter((c) => !qText || c.label.toLowerCase().includes(qText));
    if (!items.length) {
      dd.innerHTML = `<div class="px-3 py-2.5 text-[11px] text-slate-400 italic">${meta.capacities.length ? 'Không khớp mẫu dung lượng nào' : 'Chưa có mẫu dung lượng — nhập lần đầu sẽ tự lưu'}</div>`;
      return;
    }
    dd.innerHTML = items.map((c) => {
      const idx = meta.capacities.indexOf(c);
      const p = (src && c.prices[src]) || c.defaultPrice || 0;
      return `<div class="flex items-center justify-between gap-2 px-3 py-2 hover:bg-indigo-50/70 transition border-b border-slate-100 last:border-b-0"><button type="button" data-cap-pick="${idx}" class="flex-1 text-left text-xs font-bold text-slate-800 flex items-center justify-between gap-2 min-w-0"><span class="truncate">${esc(c.label)}</span>${p > 0 ? `<span class="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded shrink-0">¥${trimNum(p)}</span>` : ''}</button><button type="button" data-cap-del="${idx}" aria-label="Xóa dung lượng ${esc(c.label)}" title="Xóa khỏi danh sách" class="w-6 h-6 shrink-0 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center text-xs font-black transition">×</button></div>`;
    }).join('');
  }

  function setCostCapDropdownOpen(open, showAll = false) {
    costUiState.capDropdownOpen = !!open;
    const dd = $('costCapDropdown');
    if (!dd) return;
    dd.classList.toggle('hidden', !costUiState.capDropdownOpen);
    if (costUiState.capDropdownOpen) renderCostCapDropdownList(showAll ? '' : ($('cCap') ? $('cCap').value : ''));
  }

  function selectCostQuickSource(idx) {
    const vis = getVisibleQuickSources(getCostMetaState());
    if (!vis[idx]) return;
    costUiState.selectedSrc = vis[idx];
    costUiState.isCustomSrc = false;
    renderCostSourceControls();
    syncCommissionAutoPrice();
    if (costUiState.capDropdownOpen) renderCostCapDropdownList($('cCap') ? $('cCap').value : '');
  }

  function toggleCostCustomSource() {
    costUiState.isCustomSrc = true;
    renderCostSourceControls();
    if ($('cSrcCustom')) $('cSrcCustom').focus();
    syncCommissionAutoPrice();
  }

  function toggleCostGear() {
    costUiState.gearOpen = !costUiState.gearOpen;
    if ($('costGearPanel')) $('costGearPanel').classList.toggle('hidden', !costUiState.gearOpen);
  }

  async function saveCostGear() {
    const cmsDb = getCmsDb();
    const meta = getCostMetaState();
    const nextVisible = Math.min(COST_SOURCE_DEFAULTS.sources.length, Math.max(1, Number($('cGearVisible')?.value || meta.visibleSources) || 3));
    const nextDefault = String($('cGearDefault')?.value || meta.defaultSource).trim() || COST_SOURCE_DEFAULTS.defaultSource;
    cmsDb.costMeta = normalizeCostMeta({ ...meta, visibleSources: nextVisible, defaultSource: nextDefault });
    costUiState.selectedSrc = cmsDb.costMeta.defaultSource;
    costUiState.isCustomSrc = !getVisibleQuickSources(cmsDb.costMeta).includes(costUiState.selectedSrc);
    costUiState.gearOpen = false;
    try {
      await saveCmsDb({ costMeta: cmsDb.costMeta });
      toast('Đã lưu tùy chọn nút nguồn mặc định!');
      renderRevenue();
    } catch (e) {
      toast('Lỗi lưu tùy chọn nguồn: ' + e.message, 'err');
    }
  }

  function toggleCostCommissionMode(forceOn) {
    const next = typeof forceOn === 'boolean' ? forceOn : costUiState.payType !== 'commission';
    costUiState.payType = next ? 'commission' : 'cny';
    const isComm = costUiState.payType === 'commission';
    const btn = $('btnCostCommMode');
    const unitInp = $('cUnit');
    const subBtn = $('btnAddCostSubmit');
    if (btn) {
      btn.className = isComm
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold border bg-amber-500 text-white border-amber-500 shadow-sm transition active:scale-95 flex items-center gap-1'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 transition active:scale-95 flex items-center gap-1';
    }
    if (unitInp) {
      const curLabel = costUiState.editingCostId && costUiState.editingCur ? costUiState.editingCur : 'CNY';
      if ($('cUnitCurLabel')) $('cUnitCurLabel').textContent = curLabel === 'CNY' ? 'CNY ¥' : curLabel;
      if (isComm) {
        unitInp.dataset.prevCash = unitInp.value || '';
        unitInp.value = '0';
        unitInp.readOnly = true;
        unitInp.classList.add('bg-slate-100', 'text-slate-500');
      } else {
        unitInp.readOnly = false;
        unitInp.value = unitInp.dataset.prevCash || '';
        unitInp.classList.remove('bg-slate-100', 'text-slate-500');
      }
    }
    if ($('cCommValWrap')) $('cCommValWrap').classList.toggle('hidden', !isComm);
    if (subBtn) {
      subBtn.innerHTML = costUiState.editingCostId
        ? (isComm ? '<i class="fas fa-save"></i>LƯU SỬA ĐƠN HOA HỒNG (0 CNY)' : '<i class="fas fa-save"></i>LƯU THAY ĐỔI CHI PHÍ')
        : (isComm ? '<i class="fas fa-gift"></i>GHI NHẬN ĐƠN HOA HỒNG (0 CNY)' : '<i class="fas fa-plus"></i>GHI NHẬN CHI PHÍ VỐN');
    }
    if (isComm && !costUiState.editingCostId) syncCommissionAutoPrice();
  }

  function useCommissionForSource(src) {
    const vis = getVisibleQuickSources(getCostMetaState());
    costUiState.selectedSrc = src;
    costUiState.isCustomSrc = !vis.includes(src);
    renderCostSourceControls();
    if (costUiState.isCustomSrc && $('cSrcCustom')) $('cSrcCustom').value = src;
    toggleCostCommissionMode(true);
    if ($('cCap')) {
      $('cCap').focus();
      $('cCap').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async function saveSourceCommission(src, rawVal) {
    const cmsDb = getCmsDb();
    const val = Number(rawVal);
    if (!src || isNaN(val) || val < 0) return toast('Vui lòng nhập số dư hoa hồng CNY hợp lệ (>= 0)', 'warn');
    cmsDb.costMeta = setSourceCommissionRemaining(getCostMetaState(), src, val, nowMs());
    try {
      await saveCmsDb({ costMeta: cmsDb.costMeta });
      toast(`Đã cập nhật hoa hồng còn lại của ${src}: ¥${trimNum(val)}`);
      logEvent('ok', 'Hoa hồng nguồn', `${src} còn ¥${trimNum(val)}`);
      renderRevenue();
    } catch (e) {
      toast('Lỗi lưu hoa hồng: ' + e.message, 'err');
    }
  }

  function normalizeCostDateInput() {
    const inp = $('cDate');
    if (!inp) return;
    const raw = inp.value.trim();
    if (!raw) {
      inp.value = dmyOf(nowMs());
      inp.classList.remove('border-rose-400');
      return;
    }
    const parsed = parseQuickCostDate(raw, nowMs(), TZN());
    if (parsed.ok) {
      inp.value = parsed.formatted;
      inp.classList.remove('border-rose-400');
    } else {
      inp.classList.add('border-rose-400');
    }
  }

  function buildCostTableFilter(term) {
    const qLow = String(term || '').trim().toLowerCase();
    if (!qLow) return () => true;
    return (row) => (
      String(row.dateStr || '').toLowerCase().includes(qLow)
      || String(row.src || '').toLowerCase().includes(qLow)
      || String(row.cap || '').toLowerCase().includes(qLow)
      || String(row.priceSearch || '').toLowerCase().includes(qLow)
      || String(row.note || '').toLowerCase().includes(qLow)
    );
  }

  function revCost(R, b) {
    const cmsDb = getCmsDb();
    if (tabCostTable) { try { tabCostTable.destroy(); } catch {} tabCostTable = null; }
    if (tabCommTable) { try { tabCommTable.destroy(); } catch {} tabCommTable = null; }

    const meta = getCostMetaState();
    const cs = costSum(revMonth);
    const sum = R.reduce((a, x) => a + x.vnd, 0);
    const allCosts = arr(cmsDb.costs);
    const list = [...allCosts]
      .filter((c) => revMonth === 'all' || monthInfo(c.ts).key === revMonth)
      .sort((a, c) => (Number(c.ts) || 0) - (Number(a.ts) || 0));

    const commStats = computeCommissionStats(allCosts, meta);
    const commOrders = list.filter((c) => c && c.payType === 'commission');

    if (!costUiState.selectedSrc) {
      costUiState.selectedSrc = meta.defaultSource;
      costUiState.isCustomSrc = !getVisibleQuickSources(meta).includes(costUiState.selectedSrc);
    }
    const sourceChoicesForGear = [...new Set([...COST_SOURCE_DEFAULTS.sources, meta.defaultSource])];
    const fmtLegacyAmt = (c) => {
      const val = Number(c.total) || 0;
      const cur = c.cur || 'CNY';
      if (cur === 'CNY') return `¥${trimNum(val)}`;
      if (cur === 'USD') return `$${trimNum(val)}`;
      return `${fmtVnd(val)} đ`;
    };

    b.innerHTML = `
      <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="font-bold text-sm text-slate-800 flex items-center gap-2"><i class="fas fa-coins text-amber-500"></i>Hoa Hồng Theo Nguồn (Mua VPN 0 CNY)</div>
            <p class="text-[11px] text-slate-500 mt-0.5">Nhập số hoa hồng còn lại (¥) trên từng nguồn. Tổng đã nhận = Còn lại + Đã dùng mua đơn 0 CNY.</p>
          </div>
          <span class="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Tổng còn lại: ¥${trimNum(commStats.reduce((a, s) => a + s.remainingCny, 0))}</span>
        </div>
        <div id="commSourceCards" class="grid grid-cols-1 md:grid-cols-3 gap-3">
          ${commStats.map((st, idx) => {
            const hasRem = st.remainingCny > 0;
            return `<div data-comm-card="${idx}" class="rounded-xl border p-3 transition space-y-2.5 ${hasRem ? 'border-emerald-300 bg-emerald-50/40 shadow-sm' : 'border-slate-200 bg-slate-50/60'}">
              <div class="flex items-center justify-between gap-2">
                <div class="font-extrabold text-sm text-slate-900 flex items-center gap-1.5 truncate"><span class="w-2 h-2 rounded-full ${hasRem ? 'bg-emerald-500' : 'bg-slate-300'}"></span><span class="truncate">${esc(st.src)}</span></div>
                <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full ${hasRem ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}">${hasRem ? `Còn ¥${trimNum(st.remainingCny)}` : 'Hết số dư'}</span>
              </div>
              <div class="flex items-center gap-1.5">
                <div class="relative flex-1"><input type="number" step="any" min="0" data-comm-input="${idx}" value="${st.remainingCny}" aria-label="Hoa hồng còn lại của ${esc(st.src)}" class="w-full p-2 pr-9 border border-slate-200 rounded-lg bg-white text-xs font-mono font-bold text-slate-900 outline-none focus:border-emerald-500"><span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-extrabold text-slate-400">CNY</span></div>
                <button type="button" data-comm-save="${idx}" class="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0 transition active:scale-95">Lưu</button>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/80 text-[11px]">
                <div><span class="text-slate-500 block">Đã dùng (${st.orderCount} đơn 0¥)</span><strong class="text-amber-700 font-extrabold">¥${trimNum(st.spentCny)}</strong></div>
                <div class="text-right"><span class="text-slate-500 block">Tổng đã nhận</span><strong class="text-indigo-700 font-extrabold">¥${trimNum(st.totalEarnedCny)}</strong></div>
              </div>
              <button type="button" data-comm-use="${idx}" class="w-full py-1.5 rounded-lg text-[11px] font-bold border transition active:scale-95 ${hasRem ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600' : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'}"><i class="fas fa-bolt mr-1"></i>Dùng hoa hồng ${esc(st.src)} (0 CNY)</button>
            </div>`;
          }).join('')}
        </div>
      </div>

      <div id="costFormCard" class="bg-white border ${costUiState.editingCostId ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-slate-200'} rounded-2xl p-4 shadow-sm space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="font-bold text-sm text-slate-800 flex items-center gap-2"><i class="fas ${costUiState.editingCostId ? 'fa-pen-to-square text-indigo-600' : 'fa-file-invoice text-orange-500'}"></i><span>${costUiState.editingCostId ? 'Chỉnh Sửa Khoản Chi Phí Vốn' : 'Thêm Khoản Chi Phí Vốn (CNY)'}</span></div>
          <div class="flex items-center gap-2 flex-wrap">
            ${costUiState.editingCostId ? `<button type="button" id="btnCancelCostEdit" onclick="cancelEditCost()" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200 transition active:scale-95 flex items-center gap-1"><i class="fas fa-xmark"></i>Hủy sửa</button>` : ''}
            <button type="button" id="btnCostCommMode" onclick="toggleCostCommissionMode()" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 transition active:scale-95 flex items-center gap-1"><i class="fas fa-gift"></i>Mua bằng Hoa hồng (0 CNY)</button>
          </div>
        </div>
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-bold text-slate-700">Nguồn mua</label>
            <button type="button" id="btnCostGear" onclick="toggleCostGear()" class="text-[11px] font-bold text-slate-600 hover:text-indigo-600 px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 transition flex items-center gap-1"><i class="fas fa-gear"></i><span>Tùy chỉnh nút (${meta.visibleSources} nguồn · mặc định: ${esc(meta.defaultSource)})</span></button>
          </div>
          <div id="costGearPanel" class="${costUiState.gearOpen ? '' : 'hidden'} p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end text-xs">
            <div><label class="block text-[11px] font-bold text-slate-600 mb-1">Số nút hiện nhanh</label><select id="cGearVisible" class="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold text-slate-800 outline-none"><option value="1" ${meta.visibleSources === 1 ? 'selected' : ''}>Hiện 1 nguồn</option><option value="2" ${meta.visibleSources === 2 ? 'selected' : ''}>Hiện 2 nguồn</option><option value="3" ${meta.visibleSources === 3 ? 'selected' : ''}>Hiện 3 nguồn</option></select></div>
            <div><label class="block text-[11px] font-bold text-slate-600 mb-1">Nguồn mặc định</label><select id="cGearDefault" class="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold text-slate-800 outline-none">${sourceChoicesForGear.map((s) => `<option value="${esc(s)}" ${meta.defaultSource === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
            <button type="button" onclick="saveCostGear()" class="py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition">Lưu cấu hình nút</button>
          </div>
          <div id="costSourcePills" class="flex flex-wrap items-center gap-1.5"></div>
          <div id="cSrcCustomWrap" class="hidden"><input id="cSrcCustom" type="text" placeholder="Nhập tên nguồn riêng (VD: NodeMoi, PanelX...)" class="w-full p-2 border border-indigo-200 rounded-xl bg-slate-50 text-xs outline-none focus:border-indigo-500"></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div class="relative">
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Dung lượng (GB/tháng hoặc năm)</label>
            <div class="flex"><input id="cCap" type="text" autocomplete="off" placeholder="VD: 100GB/tháng, 200GB/năm" class="w-full p-2 border border-slate-200 rounded-l-xl bg-slate-50 outline-none focus:border-indigo-500"><button type="button" id="btnCapDropdown" aria-label="Chọn mẫu dung lượng đã lưu" class="px-2.5 border border-l-0 border-slate-200 rounded-r-xl bg-white hover:bg-slate-100 text-slate-600 transition"><i class="fas fa-chevron-down text-[10px]"></i></button></div>
            <div id="costCapDropdown" class="hidden absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto"></div>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Giá tiền (${esc(costUiState.editingCostId && costUiState.editingCur ? costUiState.editingCur : 'CNY')})</label>
            <div class="relative"><input id="cUnit" type="number" step="any" min="0" placeholder="VD: 50" class="w-full p-2 pr-14 border border-slate-200 rounded-xl bg-slate-50 outline-none focus:border-indigo-500 font-mono font-bold"><span id="cUnitCurLabel" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-extrabold text-slate-500 bg-slate-200/70 px-1.5 py-0.5 rounded">${esc(costUiState.editingCostId && costUiState.editingCur && costUiState.editingCur !== 'CNY' ? costUiState.editingCur : 'CNY ¥')}</span></div>
          </div>
          <div><label class="block text-[11px] font-bold text-slate-600 mb-1">Ngày mua (DD/MM/YYYY, DD/MM, DD/M)</label><input id="cDate" type="text" value="${dmyOf(nowMs())}" placeholder="VD: 28/11 hoặc 5/3" class="w-full p-2 border border-slate-200 rounded-xl bg-slate-50 outline-none focus:border-indigo-500 text-center font-mono"></div>
          <div><label class="block text-[11px] font-bold text-slate-600 mb-1">Ghi chú</label><input id="cNote" type="text" placeholder="Ghi chú" class="w-full p-2 border border-slate-200 rounded-xl bg-slate-50 outline-none focus:border-indigo-500"></div>
        </div>
        <div id="cCommValWrap" class="hidden p-3 rounded-xl border border-amber-300 bg-amber-50/70 grid grid-cols-1 sm:grid-cols-2 gap-2 items-center text-xs">
          <div><div class="font-extrabold text-amber-900"><i class="fas fa-gift mr-1"></i>Đơn 0 CNY dùng Hoa hồng</div><div id="cCommPriceHint" class="text-[11px] text-amber-800 mt-0.5">Chọn Dung lượng để tự tra giá gói đã tiêu hoa hồng</div></div>
          <div class="relative"><input id="cCommVal" type="number" step="any" min="0" placeholder="Giá trị gói quy đổi CNY" class="w-full p-2 pr-14 border border-amber-300 rounded-xl bg-white outline-none focus:border-amber-500 font-mono font-bold text-amber-900"><span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-extrabold text-amber-700">¥ Hoa hồng</span></div>
        </div>
        <button type="button" id="btnAddCostSubmit" onclick="addCost()" class="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-2.5 rounded-xl text-xs transition shadow-sm flex items-center justify-center gap-1.5 active:scale-[0.99]"><i class="fas fa-plus"></i>GHI NHẬN CHI PHÍ VỐN</button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        ${kpi('Tổng Chi Phí Vốn', fmtVnd(cs.total) + 'đ', `Thực chi tiền mặt: ¥${trimNum(cs.totalCashCny || 0)} · Đã quy đổi VND`, 'text-orange-500')}
        ${kpi('Doanh Thu Thuần', fmtVnd(sum) + 'đ', `${R.length} đơn thành công`)}
        ${kpi('Lợi Nhuận Sau Vốn', fmtVnd(sum - cs.total) + 'đ', sum ? Math.round((sum - cs.total) / sum * 100) + '% doanh thu' : '', sum - cs.total >= 0 ? 'text-emerald-600' : 'text-rose-600')}
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="font-bold text-sm text-slate-800 flex items-center gap-2"><i class="fas fa-list-check text-indigo-600"></i>Danh sách Chi phí vốn (${list.length})</div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="btnExportCostCsvTg" onclick="exportCostCsvToTelegram()" class="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-sm transition active:scale-95 flex items-center gap-1.5 shrink-0"><i class="fab fa-telegram-plane"></i><span>Xuất Excel → Telegram</span></button>
            <button type="button" id="btnImportCostExcel" onclick="triggerImportCostExcel()" class="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition active:scale-95 flex items-center gap-1.5 shrink-0"><i class="fas fa-file-import"></i><span>Nhập Excel khôi phục</span></button>
            <input id="costImportFileInput" type="file" accept=".xlsx,.csv" class="hidden">
            <input id="costSearchInput" type="search" placeholder="Tìm nguồn, dung lượng, ngày, ghi chú..." class="w-full sm:w-64 p-2 border border-slate-200 rounded-xl bg-slate-50 text-xs outline-none focus:border-indigo-500">
          </div>
        </div>
        <div id="tabCostBox" class="hidden md:block w-full overflow-x-auto rounded-xl border border-slate-200"></div>
        <div id="mobileCostList" class="md:hidden space-y-2.5"></div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div class="font-bold text-sm text-slate-800 flex items-center gap-2"><i class="fas fa-award text-amber-500"></i>Lịch sử đơn 0 CNY đã dùng Hoa hồng (${commOrders.length})</div>
            <p class="text-[11px] text-slate-500 mt-0.5">Các gói VPN mua miễn phí bằng hoa hồng (chi phí tiền mặt = 0đ).</p>
          </div>
          <input id="commSearchInput" type="search" placeholder="Tìm nguồn, dung lượng, ngày..." class="w-full sm:w-60 p-2 border border-slate-200 rounded-xl bg-slate-50 text-xs outline-none focus:border-amber-500">
        </div>
        <div id="tabCommBox" class="hidden md:block w-full overflow-x-auto rounded-xl border border-slate-200"></div>
        <div id="mobileCommList" class="md:hidden space-y-2.5"></div>
      </div>
    `;

    renderCostSourceControls();
    toggleCostCommissionMode(costUiState.payType === 'commission');

    const fileInp = $('costImportFileInput');
    if (fileInp) {
      fileInp.onchange = async () => {
        const file = fileInp.files && fileInp.files[0];
        fileInp.value = '';
        if (file) await handleCostImportFile(file);
      };
    }

    const commCardsEl = $('commSourceCards');
    if (commCardsEl) {
      commCardsEl.addEventListener('click', (e) => {
        const saveBtn = e.target.closest('[data-comm-save]');
        if (saveBtn) {
          const idx = Number(saveBtn.dataset.commSave);
          const st = commStats[idx];
          const inp = commCardsEl.querySelector(`[data-comm-input="${idx}"]`);
          if (st && inp) saveSourceCommission(st.src, inp.value);
          return;
        }
        const useBtn = e.target.closest('[data-comm-use]');
        if (useBtn) {
          const idx = Number(useBtn.dataset.commUse);
          const st = commStats[idx];
          if (st) useCommissionForSource(st.src);
        }
      });
    }

    const capInput = $('cCap');
    const btnCapDd = $('btnCapDropdown');
    const capDd = $('costCapDropdown');
    if (capInput) {
      capInput.addEventListener('focus', () => setCostCapDropdownOpen(true, true));
      capInput.addEventListener('input', () => {
        if (costUiState.capDropdownOpen) renderCostCapDropdownList(capInput.value);
        syncCommissionAutoPrice();
      });
    }
    if (btnCapDd) {
      btnCapDd.addEventListener('click', (e) => {
        e.stopPropagation();
        setCostCapDropdownOpen(!costUiState.capDropdownOpen, true);
      });
    }
    if (capDd) {
      capDd.addEventListener('click', (e) => {
        e.stopPropagation();
        const delBtn = e.target.closest('[data-cap-del]');
        if (delBtn) {
          const item = getCostMetaState().capacities[Number(delBtn.dataset.capDel)];
          if (item) delCostCapPreset(item.label);
          return;
        }
        const pickBtn = e.target.closest('[data-cap-pick]');
        if (pickBtn) {
          const item = getCostMetaState().capacities[Number(pickBtn.dataset.capPick)];
          if (item && capInput) {
            capInput.value = item.label;
            setCostCapDropdownOpen(false);
            syncCostPriceFromCap(true);
          }
        }
      });
    }
    if (!window.__costCapOutsideBound) {
      window.__costCapOutsideBound = true;
      document.addEventListener('click', (e) => {
        const dd = $('costCapDropdown');
        if (!dd || !costUiState.capDropdownOpen) return;
        if (!dd.contains(e.target) && e.target !== $('cCap') && !($('btnCapDropdown')?.contains(e.target))) setCostCapDropdownOpen(false);
      });
    }
    if ($('cUnit')) $('cUnit').addEventListener('input', () => { delete $('cUnit').dataset.autoFilled; });
    if ($('cSrcCustom')) $('cSrcCustom').addEventListener('input', () => syncCostPriceFromCap(false));
    if ($('cDate')) $('cDate').addEventListener('blur', normalizeCostDateInput);

    const costRows = list.map((c) => {
      const isComm = c.payType === 'commission';
      const capText = String(c.cap || c.item || '-');
      const legacyQty = !c.cap && Number(c.qty) > 1 ? ` (SL: ${Number(c.qty)})` : '';
      const resolvedComm = isComm ? (Number(c.commValue) > 0 ? Number(c.commValue) : lookupCapacityPrice(meta, allCosts, c.src, capText)) : 0;
      const priceSearch = isComm ? `0 cny hoa hong ${resolvedComm}` : `${trimNum(Number(c.total) || 0)} ${c.cur || 'CNY'}`;
      return {
        id: c.id,
        ts: Number(c.ts) || 0,
        dateStr: dmyOf(c.ts),
        src: c.src || '-',
        cap: capText + legacyQty,
        payType: isComm ? 'commission' : (c.cur || 'CNY'),
        totalNum: isComm ? 0 : (Number(c.total) || 0),
        priceDisplay: isComm ? `0 ¥ (Hoa hồng: ¥${trimNum(resolvedComm)})` : fmtLegacyAmt(c),
        priceSearch,
        commValue: resolvedComm,
        note: c.note || ''
      };
    });
    const commRows = costRows.filter((r) => r.payType === 'commission');

    const makeCostActionBtnsHtml = (id, label) => `<div class="inline-flex items-center gap-1.5"><button type="button" data-edit-cost="${esc(id)}" aria-label="Sửa chi phí ${esc(label)}" title="Chỉnh sửa" class="text-indigo-700 hover:text-white bg-indigo-50 hover:bg-indigo-600 font-bold px-2 py-1 rounded-lg transition text-xs"><i class="fas fa-pen" aria-hidden="true"></i></button><button type="button" data-del-cost="${esc(id)}" aria-label="Xóa chi phí ${esc(label)}" title="Xóa" class="text-rose-700 hover:text-white bg-rose-50 hover:bg-rose-600 font-bold px-2 py-1 rounded-lg transition text-xs"><i class="fas fa-trash" aria-hidden="true"></i></button></div>`;
    const bindCostTableActions = (boxEl) => {
      if (!boxEl) return;
      boxEl.onclick = (e) => {
        const editBtn = e.target.closest('[data-edit-cost]');
        if (editBtn?.dataset.editCost) return editCost(editBtn.dataset.editCost);
        const delBtn = e.target.closest('[data-del-cost]');
        if (delBtn?.dataset.delCost) delCost(delBtn.dataset.delCost);
      };
    };

    const renderMobileCostCards = (rows, containerEl, searchVal = '', emptyText = 'Chưa có chi phí vốn nào') => {
      if (!containerEl) return;
      const matcher = buildCostTableFilter(searchVal);
      const filtered = rows.filter((r) => matcher(r));
      if (!filtered.length) {
        containerEl.innerHTML = `<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-6 text-center text-xs text-slate-500 italic">${esc(emptyText)}</div>`;
        return;
      }
      const srcTone = (src) => {
        const s = String(src || '').toLowerCase();
        if (s.includes('liangxin') || s.includes('lx')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (s.includes('djjc') || s.includes('dj')) return 'bg-sky-50 text-sky-700 border-sky-200';
        if (s.includes('kitty') || s.includes('kt')) return 'bg-rose-50 text-rose-700 border-rose-200';
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      };
      containerEl.innerHTML = filtered.map((d) => {
        const isComm = d.payType === 'commission';
        const priceEl = isComm
          ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-[11px] whitespace-nowrap">0 ¥ · HH ¥${trimNum(d.commValue)}</span>`
          : `<span class="font-bold text-indigo-700 text-sm whitespace-nowrap">${esc(d.priceDisplay)}</span>`;
        return `<div class="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs space-y-2"><div class="flex items-center justify-between gap-2"><span class="inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${srcTone(d.src)}">${esc(d.src)}</span><span class="text-[11px] text-slate-500 font-mono">${esc(d.dateStr)}</span></div><div class="flex items-baseline justify-between gap-2"><span class="text-[13px] font-medium text-slate-800 break-words min-w-0">${esc(d.cap || '-')}</span>${priceEl}</div><div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100"><span class="text-[11px] text-slate-500 min-w-0 flex-1 break-words leading-snug">${d.note ? esc(d.note) : '<span class="italic text-slate-400">Không có ghi chú</span>'}</span><div class="inline-flex items-center gap-1.5 shrink-0"><button type="button" data-edit-cost="${esc(d.id)}" aria-label="Sửa chi phí ${esc(d.src + ' ' + d.cap)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-semibold"><i class="fas fa-pen text-[10px]" aria-hidden="true"></i><span>Sửa</span></button><button type="button" data-del-cost="${esc(d.id)}" aria-label="Xóa chi phí ${esc(d.src + ' ' + d.cap)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold"><i class="fas fa-trash text-[10px]" aria-hidden="true"></i><span>Xóa</span></button></div></div></div>`;
      }).join('');
    };

    const createCostDesktopTable = (boxEl, rows, { paginationSize = 10, placeholder = 'Chưa có dữ liệu', columns = [] }) => {
      let filterFn = () => true;
      let sortCol = null;
      let sortDir = 1;
      let page = 1;

      const getFiltered = () => {
        const out = rows.filter((r) => filterFn(r));
        if (sortCol && sortCol.sorter) {
          out.sort((a, b) => sortDir * sortCol.sorter(a, b));
        } else if (sortCol && sortCol.field) {
          const f = sortCol.field;
          out.sort((a, b) => {
            const va = a[f];
            const vb = b[f];
            if (typeof va === 'number' && typeof vb === 'number') return sortDir * (va - vb);
            return sortDir * String(va ?? '').localeCompare(String(vb ?? ''), 'vi');
          });
        }
        return out;
      };

      const render = () => {
        const filtered = getFiltered();
        const totalPages = Math.max(1, Math.ceil(filtered.length / paginationSize));
        if (page > totalPages) page = totalPages;
        const start = (page - 1) * paginationSize;
        const slice = filtered.slice(start, start + paginationSize);

        const thead = columns.map((col, idx) => {
          const active = sortCol === col;
          const arrow = col.sortable === false ? '' : (active ? (sortDir > 0 ? ' ▲' : ' ▼') : ' ↕');
          const cls = col.sortable === false ? '' : 'cursor-pointer select-none hover:bg-slate-100';
          return `<th data-sort-idx="${idx}" class="px-3 py-2.5 text-[11px] font-bold text-slate-600 uppercase whitespace-nowrap ${col.align === 'center' ? 'text-center' : 'text-left'} ${cls}">${esc(col.title)}${arrow}</th>`;
        }).join('');

        const tbody = slice.length
          ? slice.map((d) => `<tr class="border-t border-slate-100 hover:bg-slate-50/70 transition">${columns.map((col) => `<td class="px-3 py-2.5 align-middle ${col.align === 'center' ? 'text-center' : 'text-left'}">${col.render ? col.render(d) : esc(d[col.field] ?? '-')}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${columns.length}" class="px-3 py-6 text-center text-xs text-slate-400 italic">${esc(placeholder)}</td></tr>`;

        const pager = totalPages > 1
          ? `<div class="flex items-center justify-end gap-2 px-3 py-2 border-t border-slate-100 bg-slate-50/60 text-[11px] font-bold text-slate-600"><button type="button" data-pg="prev" ${page <= 1 ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100">Trước</button><span>Trang ${page}/${totalPages} (${filtered.length})</span><button type="button" data-pg="next" ${page >= totalPages ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100">Sau</button></div>`
          : '';

        boxEl.innerHTML = `<div class="overflow-x-auto"><table class="w-full text-xs border-collapse"><thead class="bg-slate-50 border-b border-slate-200"><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>${pager}`;
        boxEl.querySelectorAll('th[data-sort-idx]').forEach((th) => {
          const col = columns[Number(th.dataset.sortIdx)];
          if (!col || col.sortable === false) return;
          th.onclick = () => {
            if (sortCol === col) sortDir = -sortDir;
            else { sortCol = col; sortDir = 1; }
            page = 1;
            render();
          };
        });
        const prevBtn = boxEl.querySelector('button[data-pg="prev"]');
        const nextBtn = boxEl.querySelector('button[data-pg="next"]');
        if (prevBtn) prevBtn.onclick = () => { if (page > 1) { page--; render(); } };
        if (nextBtn) nextBtn.onclick = () => { if (page < totalPages) { page++; render(); } };
      };

      render();
      return {
        setFilter(fn) {
          filterFn = typeof fn === 'function' ? fn : () => true;
          page = 1;
          render();
        },
        redraw() {},
        destroy() { boxEl.innerHTML = ''; }
      };
    };

    const mobileCostEl = $('mobileCostList');
    bindCostTableActions(mobileCostEl);
    renderMobileCostCards(costRows, mobileCostEl, $('costSearchInput')?.value || '', 'Chưa có chi phí vốn nào');

    const costBox = $('tabCostBox');
    if (costBox) {
      bindCostTableActions(costBox);
      tabCostTable = createCostDesktopTable(costBox, costRows, {
        paginationSize: 10,
        placeholder: 'Chưa có chi phí vốn nào',
        columns: [
          { title: 'Ngày mua', field: 'dateStr', sorter: (a, b) => (a.ts || 0) - (b.ts || 0) },
          { title: 'Nguồn', field: 'src', render: (d) => `<span class="font-bold text-slate-800">${esc(d.src)}</span>` },
          { title: 'Dung lượng', field: 'cap', render: (d) => esc(d.cap || '-') },
          { title: 'Giá tiền', field: 'totalNum', render: (d) => (d.payType === 'commission' ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">0 ¥ · Hoa hồng ¥${trimNum(d.commValue)}</span>` : `<span class="font-extrabold text-indigo-700">${esc(d.priceDisplay)}</span>`) },
          { title: 'Ghi chú', field: 'note', render: (d) => `<span class="text-slate-600">${esc(d.note || '-')}</span>` },
          { title: 'Thao tác', field: 'id', sortable: false, align: 'center', render: (d) => makeCostActionBtnsHtml(d.id, `${d.src} ${d.cap}`) }
        ]
      });
      const searchEl = $('costSearchInput');
      if (searchEl) {
        searchEl.oninput = () => {
          if (tabCostTable) tabCostTable.setFilter(buildCostTableFilter(searchEl.value));
          renderMobileCostCards(costRows, mobileCostEl, searchEl.value, 'Chưa có chi phí vốn nào');
        };
      }
    }

    const mobileCommEl = $('mobileCommList');
    bindCostTableActions(mobileCommEl);
    renderMobileCostCards(commRows, mobileCommEl, $('commSearchInput')?.value || '', 'Chưa có đơn 0 CNY dùng hoa hồng nào');

    const commBox = $('tabCommBox');
    if (commBox) {
      bindCostTableActions(commBox);
      tabCommTable = createCostDesktopTable(commBox, commRows, {
        paginationSize: 8,
        placeholder: 'Chưa có đơn 0 CNY dùng hoa hồng nào',
        columns: [
          { title: 'Ngày mua', field: 'dateStr', sorter: (a, b) => (a.ts || 0) - (b.ts || 0) },
          { title: 'Nguồn', field: 'src', render: (d) => `<span class="font-bold text-slate-800">${esc(d.src)}</span>` },
          { title: 'Dung lượng', field: 'cap', render: (d) => esc(d.cap || '-') },
          { title: 'Hoa hồng đã dùng', field: 'commValue', render: (d) => `<span class="font-extrabold text-amber-700">¥${trimNum(d.commValue)}</span>` },
          { title: 'Ghi chú', field: 'note', render: (d) => `<span class="text-slate-600">${esc(d.note || '-')}</span>` },
          { title: 'Thao tác', field: 'id', sortable: false, align: 'center', render: (d) => makeCostActionBtnsHtml(d.id, `${d.src} ${d.cap}`) }
        ]
      });
      const commSearchEl = $('commSearchInput');
      if (commSearchEl) {
        commSearchEl.oninput = () => {
          if (tabCommTable) tabCommTable.setFilter(buildCostTableFilter(commSearchEl.value));
          renderMobileCostCards(commRows, mobileCommEl, commSearchEl.value, 'Chưa có đơn 0 CNY dùng hoa hồng nào');
        };
      }
    }
  }

  async function delCostCapPreset(capLabel) {
    const cmsDb = getCmsDb();
    cmsDb.costMeta = removeCapacityPreset(getCostMetaState(), capLabel);
    renderCostCapDropdownList($('cCap') ? $('cCap').value : '');
    try {
      await saveCmsDb({ costMeta: cmsDb.costMeta });
      toast(`Đã xóa mẫu "${capLabel}"`);
    } catch (e) {
      toast('Lỗi xóa mẫu dung lượng: ' + e.message, 'err');
    }
  }

  function editCost(id) {
    const cmsDb = getCmsDb();
    const item = arr(cmsDb.costs).find((c) => c && c.id === id);
    if (!item) return toast('Không tìm thấy khoản chi phí cần sửa', 'warn');
    const meta = getCostMetaState();
    const vis = getVisibleQuickSources(meta);
    const src = String(item.src || meta.defaultSource || '').trim();
    const isComm = item.payType === 'commission';
    const cur = isComm ? 'CNY' : String(item.cur || 'CNY').toUpperCase();
    costUiState.editingCostId = item.id;
    costUiState.editingCur = cur;
    costUiState.selectedSrc = src;
    costUiState.isCustomSrc = !vis.includes(src);
    costUiState.payType = isComm ? 'commission' : 'cny';
    renderRevenue();
    if (costUiState.isCustomSrc && $('cSrcCustom')) $('cSrcCustom').value = src;
    if ($('cCap')) $('cCap').value = String(item.cap || item.item || '');
    if ($('cDate')) { $('cDate').value = dmyOf(item.ts); $('cDate').classList.remove('border-rose-400'); }
    if ($('cNote')) $('cNote').value = String(item.note || '');
    if (isComm) {
      const resolvedComm = Number(item.commValue) > 0 ? Number(item.commValue) : lookupCapacityPrice(meta, cmsDb.costs || [], src, item.cap || item.item || '');
      if ($('cCommVal')) $('cCommVal').value = resolvedComm > 0 ? String(resolvedComm) : '';
    } else if ($('cUnit')) {
      const amt = Number(item.total || item.unit) || 0;
      const valStr = amt > 0 ? String(amt) : '';
      $('cUnit').value = valStr;
      $('cUnit').dataset.prevCash = valStr;
      delete $('cUnit').dataset.autoFilled;
    }
    if ($('costFormCard')) $('costFormCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function cancelEditCost() {
    costUiState.editingCostId = null;
    costUiState.editingCur = 'CNY';
    costUiState.payType = 'cny';
    renderRevenue();
  }

  async function addCost() {
    const cmsDb = getCmsDb();
    const src = getActiveCostSource();
    if (!src) return toast('Vui lòng chọn hoặc nhập tên nguồn mua', 'warn');
    const cap = $('cCap') ? $('cCap').value.trim() : '';
    const isComm = costUiState.payType === 'commission';
    const isEdit = !!costUiState.editingCostId;
    const activeCur = isEdit && !isComm ? (costUiState.editingCur || 'CNY') : 'CNY';
    const unit = isComm ? 0 : (Number($('cUnit') ? $('cUnit').value : 0) || 0);
    const commValue = isComm ? (Number($('cCommVal') ? $('cCommVal').value : 0) || 0) : 0;
    if (!isComm && unit <= 0) return toast(`Vui lòng nhập giá tiền ${activeCur} lớn hơn 0 (hoặc bật Mua bằng Hoa hồng 0 CNY)`, 'warn');
    if (isComm && commValue <= 0) return toast('Vui lòng nhập giá trị gói quy đổi (CNY) để thống kê hoa hồng đã dùng', 'warn');

    const rawDate = $('cDate') ? $('cDate').value.trim() : '';
    const dateRes = parseQuickCostDate(rawDate, nowMs(), TZN());
    if (!dateRes.ok) {
      if ($('cDate')) $('cDate').focus();
      return toast(dateRes.error || 'Ngày mua không hợp lệ', 'warn');
    }
    if ($('cDate')) $('cDate').value = dateRes.formatted;

    const note = $('cNote') ? $('cNote').value.trim() : '';
    cmsDb.costs = arr(cmsDb.costs);
    const nextRecord = {
      id: isEdit ? costUiState.editingCostId : 'C-' + Date.now(),
      ts: dateRes.ts,
      src,
      cap,
      unit: isComm ? 0 : unit,
      cur: activeCur,
      total: isComm ? 0 : unit,
      payType: isComm ? 'commission' : (activeCur === 'CNY' ? 'cny' : activeCur.toLowerCase()),
      commValue: isComm ? commValue : 0,
      note
    };
    if (isEdit) {
      const idx = cmsDb.costs.findIndex((c) => c && c.id === costUiState.editingCostId);
      if (idx >= 0) cmsDb.costs[idx] = { ...cmsDb.costs[idx], ...nextRecord };
      else cmsDb.costs.push(nextRecord);
    } else {
      cmsDb.costs.push(nextRecord);
    }
    if (cap && activeCur === 'CNY') cmsDb.costMeta = upsertCapacityPreset(getCostMetaState(), src, cap, isComm ? commValue : unit);
    try {
      await saveCmsDb({ costs: cmsDb.costs, costMeta: getCostMetaState() });
      toast(isEdit ? 'Đã cập nhật khoản chi phí vốn thành công!' : (isComm ? 'Đã ghi nhận đơn 0 CNY dùng hoa hồng!' : 'Đã thêm khoản chi phí vốn thành công!'));
      logEvent('ok', isEdit ? 'Sửa chi phí vốn' : 'Chi phí vốn', isComm ? `${src} · ${cap || '-'} · 0 CNY (Hoa hồng ¥${trimNum(commValue)})` : `${src} · ${cap || '-'} · ${trimNum(unit)} ${activeCur}`);
      costUiState.editingCostId = null;
      costUiState.editingCur = 'CNY';
      costUiState.payType = 'cny';
      renderRevenue();
    } catch (e) {
      toast('Lỗi lưu chi phí: ' + e.message, 'err');
    }
  }

  async function delCost(id) {
    const cmsDb = getCmsDb();
    if (!confirm('Bạn có chắc muốn xóa khoản chi phí vốn này?')) return;
    cmsDb.costs = arr(cmsDb.costs).filter((c) => c.id !== id);
    if (costUiState.editingCostId === id) {
      costUiState.editingCostId = null;
      costUiState.editingCur = 'CNY';
      costUiState.payType = 'cny';
    }
    try {
      await saveCmsDb({ costs: cmsDb.costs });
      toast('Đã xóa khoản chi phí thành công!');
      renderRevenue();
    } catch (e) {
      toast('Lỗi xóa: ' + e.message, 'err');
    }
  }

  async function exportCostCsvToTelegram() {
    const cmsDb = getCmsDb();
    const btn = $('btnExportCostCsvTg');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i><span>Đang xuất Excel...</span>`; }
    try {
      const report = buildCostReportXlsx({
        costs: arr(cmsDb.costs),
        costMeta: getCostMetaState(),
        rates: getRevRates(),
        nowMsVal: nowMs(),
        tzName: TZN(),
        monthKey: revMonth,
        monthLabel: revMonth === 'all' ? 'Tất cả thời gian' : `Tháng ${monthLbl(revMonth)}`
      });
      await aj('/api/admin/telegram/cost_report', {
        method: 'POST',
        body: { filename: report.filename, xlsxBase64: report.xlsxBase64, summary: report.summary }
      });
      toast(`Đã xuất file ${report.filename} về kênh Telegram!`);
      logEvent('ok', 'Xuất Excel Vốn', `${report.filename} · ¥${report.summary.totalCostCny} CNY`);
    } catch (e) {
      const rawMsg = String((e && e.message) || e || '');
      const msg = /csv báo cáo chi phí không hợp lệ/i.test(rawMsg)
        ? 'Worker chưa cập nhật bản hỗ trợ Excel (.xlsx) — vui lòng deploy lại worker.js trên Cloudflare'
        : rawMsg;
      toast('Lỗi xuất Excel sang Telegram: ' + msg, 'err');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  }

  function triggerImportCostExcel() {
    const inp = $('costImportFileInput');
    if (inp) inp.click();
  }

  function closeCostImportModal() {
    const modal = document.getElementById('costImportModal');
    if (modal) modal.remove();
    if (window.__costImportEscHandler) {
      document.removeEventListener('keydown', window.__costImportEscHandler);
      window.__costImportEscHandler = null;
    }
  }

  function openCostImportConfirmModal(fileName, imported) {
    closeCostImportModal();
    const s = imported.summary || {};
    const hasComm = s.commSourceCount > 0;
    const isPartialScope = s.scopeLabel && !/tất cả/i.test(s.scopeLabel);
    const wrap = document.createElement('div');
    wrap.id = 'costImportModal';
    wrap.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4';
    wrap.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="costImportModalTitle" class="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-emerald-50/70">
          <div id="costImportModalTitle" class="font-extrabold text-sm text-emerald-900 flex items-center gap-2"><i class="fas fa-file-excel text-emerald-600"></i>Xác nhận khôi phục danh sách vốn</div>
          <button type="button" id="btnCloseCostImportModal" aria-label="Đóng" class="w-8 h-8 rounded-full hover:bg-emerald-100 text-slate-600 flex items-center justify-center"><i class="fas fa-xmark"></i></button>
        </div>
        <div class="p-5 space-y-3.5 text-xs text-slate-700 max-h-[75vh] overflow-y-auto">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div class="font-bold text-slate-900 truncate" title="${esc(fileName)}"><i class="fas fa-paperclip mr-1 text-slate-400"></i>${esc(fileName)}</div>
            <div class="text-[11px] text-slate-500">Phạm vi file: <strong class="text-slate-800">${esc(imported.scopeLabel || 'Không rõ')}</strong>${imported.exportedAt ? ` · Xuất lúc ${esc(imported.exportedAt)}` : ''}</div>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="rounded-xl border border-indigo-100 bg-indigo-50/60 p-2.5"><div class="text-[10px] font-bold text-indigo-600 uppercase">Tiền thật</div><div class="text-base font-black text-indigo-900">${s.cashCount || 0}</div><div class="text-[10px] text-indigo-700">¥${trimNum(s.cashCny || 0)} CNY</div></div>
            <div class="rounded-xl border border-amber-100 bg-amber-50/60 p-2.5"><div class="text-[10px] font-bold text-amber-700 uppercase">Hoa hồng 0¥</div><div class="text-base font-black text-amber-900">${s.commCount || 0}</div><div class="text-[10px] text-amber-700">¥${trimNum(s.commUsedCny || 0)} đã dùng</div></div>
            <div class="rounded-xl border border-emerald-100 bg-emerald-50/60 p-2.5"><div class="text-[10px] font-bold text-emerald-700 uppercase">Nguồn HH dư</div><div class="text-base font-black text-emerald-900">${s.commSourceCount || 0}</div><div class="text-[10px] text-emerald-700">từ PHẦN 2</div></div>
          </div>
          ${s.skippedRows > 0 ? `<div class="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800"><i class="fas fa-triangle-exclamation mr-1"></i>Đã bỏ qua <b>${s.skippedRows}</b> dòng thiếu thông tin bắt buộc (nguồn/ngày/số tiền).</div>` : ''}
          <div class="space-y-2">
            <div class="font-bold text-slate-800">Chế độ khôi phục</div>
            <label class="flex items-start gap-2.5 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/40 cursor-pointer">
              <input type="radio" name="costImportMode" value="merge" checked class="mt-0.5 accent-indigo-600">
              <div><div class="font-bold text-slate-900">Gộp thông minh (Khuyên dùng)</div><div class="text-[11px] text-slate-500">Cập nhật bản ghi trùng mã, thêm mới bản ghi chưa có, giữ nguyên các khoản khác hiện tại.</div></div>
            </label>
            <label class="flex items-start gap-2.5 p-2.5 rounded-xl border border-rose-200 bg-rose-50/30 cursor-pointer">
              <input type="radio" name="costImportMode" value="replace" class="mt-0.5 accent-rose-600">
              <div><div class="font-bold text-rose-800">Ghi đè toàn bộ danh sách vốn</div><div class="text-[11px] text-rose-700/80">Xóa danh sách vốn hiện tại và thay hoàn toàn bằng dữ liệu trong file.${isPartialScope ? ' <b>Lưu ý: file này không phải "Tất cả thời gian"!</b>' : ''}</div></div>
            </label>
          </div>
          ${hasComm ? `<label class="flex items-center gap-2 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 cursor-pointer"><input type="checkbox" id="costImportRestoreComm" checked class="accent-emerald-600"><span class="text-[11px] font-bold text-emerald-900">Khôi phục luôn số dư hoa hồng còn lại (${s.commSourceCount} nguồn)</span></label>` : ''}
        </div>
        <div class="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button type="button" id="btnCancelCostImport" class="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs">Hủy</button>
          <button type="button" id="btnConfirmCostImport" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5"><i class="fas fa-check"></i><span>Xác nhận khôi phục</span></button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) closeCostImportModal();
    });
    const closeBtn = wrap.querySelector('#btnCloseCostImportModal');
    const cancelBtn = wrap.querySelector('#btnCancelCostImport');
    const confirmBtn = wrap.querySelector('#btnConfirmCostImport');
    if (closeBtn) closeBtn.onclick = closeCostImportModal;
    if (cancelBtn) cancelBtn.onclick = closeCostImportModal;
    window.__costImportEscHandler = (e) => {
      if (e.key === 'Escape') closeCostImportModal();
    };
    document.addEventListener('keydown', window.__costImportEscHandler);

    if (confirmBtn) {
      confirmBtn.onclick = async () => {
        const modeEl = wrap.querySelector('input[name="costImportMode"]:checked');
        const mode = modeEl ? modeEl.value : 'merge';
        const commEl = wrap.querySelector('#costImportRestoreComm');
        const restoreCommissions = !!(commEl && commEl.checked);
        const cmsDb = getCmsDb();
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Đang lưu...</span>';
        try {
          const result = applyImportedCosts({
            existingCosts: arr(cmsDb.costs),
            existingCostMeta: getCostMetaState(),
            imported,
            mode,
            restoreCommissions,
            nowMsVal: nowMs()
          });
          cmsDb.costs = result.costs;
          cmsDb.costMeta = result.costMeta;
          await saveCmsDb({ costs: cmsDb.costs, costMeta: cmsDb.costMeta });
          closeCostImportModal();
          toast(`Khôi phục thành công: +${result.stats.added} mới, ${result.stats.updated} cập nhật (tổng ${result.stats.total} khoản)${result.stats.restoredCommSources ? ` · ${result.stats.restoredCommSources} nguồn hoa hồng` : ''}!`);
          logEvent('ok', 'Khôi phục Excel Vốn', `${fileName} (${mode}) · +${result.stats.added}/${result.stats.updated} · tổng ${result.stats.total}`);
          renderRevenue();
        } catch (e) {
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = '<i class="fas fa-check"></i><span>Xác nhận khôi phục</span>';
          toast('Lỗi lưu dữ liệu khôi phục: ' + (e.message || e), 'err');
        }
      };
    }
  }

  async function handleCostImportFile(file) {
    if (!file) return;
    const name = String(file.name || '');
    const ext = name.toLowerCase().split('.').pop();
    if (!['xlsx', 'csv'].includes(ext)) {
      return toast('Chỉ hỗ trợ file báo cáo Excel (.xlsx) hoặc CSV (.csv)', 'warn');
    }
    if (file.size > 10 * 1024 * 1024) {
      return toast('File vượt quá giới hạn 10MB', 'warn');
    }
    try {
      let imported;
      if (ext === 'xlsx') {
        const buf = await file.arrayBuffer();
        imported = await parseCostReportXlsx(buf, TZN());
      } else {
        const txt = await file.text();
        imported = parseCostReportCsv(txt, TZN());
      }
      if (!imported || !imported.ok) {
        return toast((imported && imported.error) || 'File không hợp lệ', 'err');
      }
      if (!imported.summary.totalCount && !imported.summary.commSourceCount) {
        return toast('File báo cáo không có khoản chi phí hay số dư hoa hồng nào để khôi phục', 'warn');
      }
      openCostImportConfirmModal(name, imported);
    } catch (e) {
      toast('Lỗi đọc file: ' + ((e && e.message) || e), 'err');
    }
  }

  if (typeof window !== 'undefined') {
    window.saveRevRates = saveRevRates;
    window.setRevMonth = setRevMonth;
    window.setRevTab = setRevTab;
    window.setRevPayView = setRevPayView;
    window.selectCostQuickSource = selectCostQuickSource;
    window.toggleCostCustomSource = toggleCostCustomSource;
    window.toggleCostGear = toggleCostGear;
    window.saveCostGear = saveCostGear;
    window.toggleCostCommissionMode = toggleCostCommissionMode;
    window.useCommissionForSource = useCommissionForSource;
    window.saveSourceCommission = saveSourceCommission;
    window.delCostCapPreset = delCostCapPreset;
    window.editCost = editCost;
    window.cancelEditCost = cancelEditCost;
    window.exportCostCsvToTelegram = exportCostCsvToTelegram;
    window.triggerImportCostExcel = triggerImportCostExcel;
  }

  return {
    REV_TABS, PAYLBL,
    getRevTab: () => revTab,
    setRevTabState: (v) => { revTab = v; },
    getRevMonth: () => revMonth,
    setRevMonthState: (v) => { revMonth = v; },
    getRevPayView: () => revPayView,
    setRevPayViewState: (v) => { revPayView = v; },
    getChartRevStacked: () => chartRevStacked,
    getTabCostTable: () => tabCostTable,
    getTabCommTable: () => tabCommTable,
    getCentralRates, cnyRate, curVal, shortN, monthLbl, kpi, box,
    getRevRates,
    revList, costSum, monthTotals,
    setRevMonth, setRevTab, setRevPayView,
    renderRevenue, revOver, revPay, revPayDetail, revCost,
    saveRevRates,
    selectCostQuickSource, toggleCostCustomSource, toggleCostGear, saveCostGear,
    toggleCostCommissionMode, useCommissionForSource, saveSourceCommission,
    delCostCapPreset, editCost, cancelEditCost, addCost, delCost, exportCostCsvToTelegram,
    triggerImportCostExcel, handleCostImportFile, closeCostImportModal
  };
}
