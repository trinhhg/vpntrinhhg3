/**
 * Flash Sale, Coupon / Voucher, and Gift Rules Admin Module.
 */
export function createSalesModule(deps) {
  const {
    $,
    arr,
    esc,
    q,
    cp,
    toast,
    fmtVnd,
    nowMs,
    dmyOf,
    getCmsDb,
    getAdminPkgsList,
    saveCmsDb,
    syncPublicPackagesPayload,
    logEvent,
    pushAdminModalState,
    closeAdminModal
  } = deps;

  function broadcastAdminSync(type, payload = {}) {
    try {
      const ch = new BroadcastChannel('vpn_trinhhg_sync');
      ch.postMessage({ type, payload, ts: Date.now() });
      ch.close();
    } catch (e) {}
    try {
      localStorage.setItem('vpn_last_config_sync', JSON.stringify({ type, payload, ts: Date.now() }));
    } catch (e) {}
  }

  function renderFlashSaleAdmin() {
    const cmsDb = getCmsDb();
    const s = (cmsDb && cmsDb.sales && cmsDb.sales.campaign) || (cmsDb && cmsDb.settings && cmsDb.settings.flashSale) || {};
    if ($('saleCampaignTitle')) $('saleCampaignTitle').value = s.title || '';
    if ($('saleCampaignPercent')) $('saleCampaignPercent').value = s.discountPercent || '';
    if ($('saleCampaignActive')) $('saleCampaignActive').checked = !!s.enabled;
    if ($('saleCampaignStart')) $('saleCampaignStart').value = s.startDate || '';
    if ($('saleCampaignEnd')) $('saleCampaignEnd').value = s.endDate || '';
    if ($('saleCampaignScope')) $('saleCampaignScope').value = s.scope || 'all';
  }

  async function toggleFlashSale(checked) {
    const cmsDb = getCmsDb();
    cmsDb.sales = cmsDb.sales || {};
    cmsDb.sales.campaign = cmsDb.sales.campaign || {};
    const prev = !!cmsDb.sales.campaign.enabled;
    cmsDb.sales.campaign.enabled = checked;
    cmsDb.settings = cmsDb.settings || {};
    cmsDb.settings.flashSale = cmsDb.sales.campaign;
    if ($('saleCampaignActive')) $('saleCampaignActive').checked = checked;
    try {
      await saveCmsDb({
        sales: cmsDb.sales,
        settings: { flashSale: cmsDb.settings.flashSale }
      });
      await syncPublicPackagesPayload();
      broadcastAdminSync('flash_sale_toggle', { flashSale: cmsDb.sales.campaign });
      toast(checked ? 'Đã BẬT chiến dịch Flash Sale' : 'Đã TẮT chiến dịch Flash Sale');
    } catch (e) {
      cmsDb.sales.campaign.enabled = prev;
      cmsDb.settings.flashSale = cmsDb.sales.campaign;
      if ($('saleCampaignActive')) $('saleCampaignActive').checked = prev;
      toast('Lỗi lưu Flash Sale: ' + e.message, 'err');
    }
  }

  async function saveFlashSaleConfig() {
    const cmsDb = getCmsDb();
    cmsDb.sales = cmsDb.sales || {};
    const c = {
      title: $('saleCampaignTitle') ? $('saleCampaignTitle').value.trim() : '',
      discountPercent: Number($('saleCampaignPercent') ? $('saleCampaignPercent').value : 0) || 0,
      enabled: $('saleCampaignActive') ? $('saleCampaignActive').checked : false,
      startDate: $('saleCampaignStart') ? $('saleCampaignStart').value : '',
      endDate: $('saleCampaignEnd') ? $('saleCampaignEnd').value : '',
      scope: $('saleCampaignScope') ? $('saleCampaignScope').value : 'all'
    };
    cmsDb.sales.campaign = c;
    cmsDb.settings = cmsDb.settings || {};
    cmsDb.settings.flashSale = c;

    try {
      await saveCmsDb({ sales: cmsDb.sales, settings: { flashSale: c } });
      await syncPublicPackagesPayload();
      broadcastAdminSync('flash_sale_update', { flashSale: c });
      toast('Đã lưu chiến dịch Flash Sale thành công!');
      logEvent('ok', 'admin', 'Lưu Flash Sale: ' + (c.title || 'Chiến dịch mới'));
    } catch (e) {
      toast('Lỗi lưu Flash Sale: ' + e.message, 'err');
    }
  }

  function renderCouponAdmin() {
    const cmsDb = getCmsDb();
    if ($('couponCheckoutEnabledToggle')) $('couponCheckoutEnabledToggle').checked = (cmsDb && cmsDb.settings && cmsDb.settings.couponEnabled !== false);
    if ($('couponCheckoutStatusLabel')) $('couponCheckoutStatusLabel').textContent = (cmsDb && cmsDb.settings && cmsDb.settings.couponEnabled !== false) ? 'BẬT' : 'TẮT';
    const boxEl = $('couponListTbody');
    if (!boxEl) return;
    const list = arr(cmsDb && cmsDb.coupons);
    if (!list.length) {
      boxEl.innerHTML = '<div class="text-center py-6 text-slate-400 text-xs font-bold italic border border-slate-200 rounded-xl bg-slate-50">Chưa có mã giảm giá nào. Bấm "TẠO MÃ COUPON MỚI" ở trên để bắt đầu!</div>';
      return;
    }
    const now = nowMs();
    boxEl.innerHTML = list.map((c, idx) => {
      const isPct = c.type === 'percent';
      const valText = isPct ? `-${c.value}%` : `-${fmtVnd(c.value)} đ`;
      const minSpend = Number(c.minSpend || c.minOrder) || 0;
      const minText = minSpend > 0 ? `${fmtVnd(minSpend)} đ` : 'Không có';
      const maxUsage = Number(c.maxUsage || c.usageLimit) || 0;
      const usedCount = Number(c.usedCount) || 0;
      const usageText = maxUsage > 0 ? `${usedCount}/${maxUsage}` : `${usedCount}/∞`;
      const startStr = c.startDate || '';
      const expStr = c.endDate || c.expiry || '';
      const startMs = startStr ? new Date(startStr).getTime() : 0;
      const endMs = expStr ? new Date(expStr).getTime() : 0;
      const expText = (startStr || expStr) ? `${startMs && !isNaN(startMs) ? dmyOf(startMs) : 'Từ đầu'} → ${endMs && !isNaN(endMs) ? dmyOf(endMs) : 'Vô hạn'}` : 'Vĩnh viễn';
      const active = c.enabled !== false;
      const isNotStarted = !!(startMs && !isNaN(startMs) && now < startMs);
      const isExpired = !!(endMs && !isNaN(endMs) && now > endMs);
      const isUsedUp = !!(maxUsage > 0 && usedCount >= maxUsage);
      let condBadge = '';
      if (!active) condBadge = '';
      else if (isUsedUp) condBadge = '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">HẾT LƯỢT</span>';
      else if (isExpired) condBadge = '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">HẾT HẠN</span>';
      else if (isNotStarted) condBadge = '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">CHƯA ĐẾN HẠN</span>';
      const vipBadge = c.isVip ? '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300"><i class="fas fa-crown mr-0.5"></i>VIP</span>' : '';

      return `
        <div class="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5 hover:border-purple-200 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-wrap">
              <span class="font-mono font-black text-sm text-indigo-700 break-all cp" onclick="cp(${q(c.code)})">${esc(c.code)}</span>
              ${vipBadge}
              ${condBadge}
            </div>
            <button type="button" onclick="toggleCouponStatus(${idx})" class="text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 transition ${active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}">
              ${active ? 'HOẠT ĐỘNG' : 'ĐÃ TẮT'}
            </button>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-100">
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Mức giảm</span><span class="font-black text-rose-600">${valText}</span></div>
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Đơn tối thiểu</span><span class="font-bold text-slate-700">${minText}</span></div>
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Lượt dùng</span><span class="font-bold text-slate-700">${usageText}</span></div>
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Hạn dùng</span><span class="font-semibold text-slate-600 break-words">${expText}</span></div>
          </div>
          <div class="flex items-center justify-end gap-2">
            <button type="button" onclick="openAddCouponModal(${idx})" class="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center gap-1 transition"><i class="fas fa-edit"></i>Sửa</button>
            <button type="button" onclick="deleteCouponItem(${idx})" class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs flex items-center gap-1 transition"><i class="fas fa-trash"></i>Xóa</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function openAddCouponModal(editIdx = null) {
    const m = $('mCouponModal');
    if (!m) return;
    const cmsDb = getCmsDb();
    const list = arr(cmsDb && cmsDb.coupons);
    const hasIdx = editIdx !== null && editIdx !== undefined && !isNaN(Number(editIdx)) && !!list[Number(editIdx)];
    const c = hasIdx ? list[Number(editIdx)] : null;
    if ($('couponModalEditIdx')) $('couponModalEditIdx').value = hasIdx ? String(Number(editIdx)) : '';
    if ($('couponModalTitle')) $('couponModalTitle').textContent = hasIdx ? `Sửa Mã Coupon: ${c.code}` : 'Tạo Mã Giảm Giá Mới';
    if ($('couponModalCode')) $('couponModalCode').value = c ? (c.code || '') : '';
    if ($('couponModalType')) $('couponModalType').value = c ? (c.type || 'percent') : 'percent';
    if ($('couponModalValue')) $('couponModalValue').value = c ? (c.value ?? '') : '';
    if ($('couponModalMinSpend')) $('couponModalMinSpend').value = c ? (c.minSpend || c.minOrder || '') : '';
    if ($('couponModalMaxUsage')) $('couponModalMaxUsage').value = c ? (c.maxUsage || c.usageLimit || '') : '';
    if ($('couponModalStart')) $('couponModalStart').value = c ? (c.startDate || '') : '';
    if ($('couponModalEnd')) $('couponModalEnd').value = c ? (c.endDate || c.expiry || '') : '';
    if ($('couponModalEnabled')) $('couponModalEnabled').checked = c ? (c.enabled !== false) : true;
    if ($('couponModalVip')) $('couponModalVip').checked = !!(c && c.isVip);
    m.classList.remove('hidden');
    pushAdminModalState('mCouponModal');
  }

  function closeCouponModal() {
    closeAdminModal('mCouponModal');
  }

  async function saveCouponModal() {
    const cmsDb = getCmsDb();
    const codeInp = $('couponModalCode');
    const valInp = $('couponModalValue');
    if (!codeInp || !valInp) return;
    const cleanCode = codeInp.value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode) return toast('Vui lòng nhập mã coupon hợp lệ', 'warn');
    const numVal = Number(valInp.value);
    if (!numVal || numVal <= 0) return toast('Vui lòng nhập mức giảm lớn hơn 0', 'warn');

    const type = $('couponModalType') ? $('couponModalType').value : 'percent';
    const minSpend = Number($('couponModalMinSpend')?.value) || 0;
    const maxUsage = Number($('couponModalMaxUsage')?.value) || 0;
    const startDate = $('couponModalStart')?.value || '';
    const endDate = $('couponModalEnd')?.value || '';
    const enabled = $('couponModalEnabled') ? $('couponModalEnabled').checked : true;
    const isVip = $('couponModalVip') ? !!$('couponModalVip').checked : false;

    cmsDb.coupons = arr(cmsDb.coupons);
    const editIdxStr = $('couponModalEditIdx') ? $('couponModalEditIdx').value : '';
    const editIdx = (editIdxStr !== '' && !isNaN(Number(editIdxStr))) ? Number(editIdxStr) : -1;
    if (editIdx >= 0 && cmsDb.coupons.some((c, i) => i !== editIdx && String(c.code).toUpperCase() === cleanCode)) {
      return toast(`Mã coupon "${cleanCode}" đã tồn tại ở dòng khác!`, 'err');
    }
    const existIdx = editIdx >= 0 && cmsDb.coupons[editIdx] ? editIdx : cmsDb.coupons.findIndex(c => String(c.code).toUpperCase() === cleanCode);
    const couponObj = {
      code: cleanCode,
      type,
      value: numVal,
      minSpend,
      minOrder: minSpend,
      maxUsage,
      usageLimit: maxUsage,
      usedCount: existIdx >= 0 ? (cmsDb.coupons[existIdx].usedCount || 0) : 0,
      startDate,
      endDate,
      expiry: endDate,
      enabled,
      isVip
    };

    if (existIdx >= 0) {
      cmsDb.coupons[existIdx] = couponObj;
    } else {
      cmsDb.coupons.push(couponObj);
    }

    try {
      await saveCmsDb({ coupons: cmsDb.coupons });
      await syncPublicPackagesPayload();
      broadcastAdminSync('coupon_update', { coupons: cmsDb.coupons });
      closeCouponModal();
      renderCouponAdmin();
      toast(`Đã lưu thành công coupon: ${cleanCode} (-${type === 'percent' ? numVal + '%' : fmtVnd(numVal) + 'đ'})`);
      logEvent('ok', 'admin', 'Tạo/Sửa coupon', cleanCode);
    } catch (e) {
      toast('Lỗi lưu coupon: ' + e.message, 'err');
    }
  }

  function renderGiftRulesAdmin() {
    const cmsDb = getCmsDb();
    const adminPkgsList = getAdminPkgsList();
    const boxEl = $('giftRuleListTbody');
    if (!boxEl) return;
    const list = arr(cmsDb && cmsDb.giftRules);
    if (!list.length) {
      boxEl.innerHTML = '<div class="text-center py-6 text-slate-400 text-xs font-bold italic border border-slate-200 rounded-xl bg-slate-50">Chưa có quy tắc quà tặng nào. Bấm "TẠO QUY TẮC QUÀ TẶNG" ở trên để tạo quy tắc mới!</div>';
      return;
    }
    const now = nowMs();
    boxEl.innerHTML = list.map((r, idx) => {
      const pkgPills = (r.packageIds || []).map(pid => {
        const foundPkg = (adminPkgsList || []).find(p => p.id === pid);
        const label = foundPkg ? (foundPkg.name || pid) : pid;
        return `<span class="inline-block bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[10px] font-bold px-2 py-0.5 rounded-md">${esc(label)}</span>`;
      }).join(' ') || '<span class="text-slate-400 italic text-[11px]">Chưa chọn gói</span>';

      const bonusDaysText = Number(r.bonusDays) > 0 ? `+${r.bonusDays} ngày` : '0 ngày';
      const bonusTextDisplay = r.bonusText ? `"${esc(r.bonusText)}"` : '—';
      const startMs = r.startDate ? new Date(r.startDate).getTime() : 0;
      const endMs = r.endDate ? new Date(r.endDate).getTime() : 0;
      const expText = (r.startDate || r.endDate) ? `${startMs && !isNaN(startMs) ? dmyOf(startMs) : 'Từ đầu'} → ${endMs && !isNaN(endMs) ? dmyOf(endMs) : 'Vô hạn'}` : 'Vô thời hạn';
      const active = r.enabled !== false;
      const isNotStarted = !!(startMs && !isNaN(startMs) && now < startMs);
      const isExpired = !!(endMs && !isNaN(endMs) && now > endMs);
      let timeBadge = '';
      if (active && isExpired) timeBadge = '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">HẾT HẠN</span>';
      else if (active && isNotStarted) timeBadge = '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">CHƯA ĐẾN HẠN</span>';

      return `
        <div class="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5 hover:border-rose-200 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-wrap">
              <span class="font-extrabold text-sm text-rose-600 flex items-center gap-1.5 break-words"><i class="fas fa-gift text-xs shrink-0"></i>${esc(r.name || r.sticker || '')}</span>
              ${timeBadge}
            </div>
            <button type="button" onclick="toggleGiftRuleStatus(${idx})" class="text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 transition ${active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}">
              ${active ? 'HOẠT ĐỘNG' : 'ĐÃ TẮT'}
            </button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-100">
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Ngày tặng</span><span class="font-black text-purple-700">${bonusDaysText}</span></div>
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Chữ cạnh HSD</span><span class="font-medium text-indigo-700 break-words">${bonusTextDisplay}</span></div>
            <div><span class="block text-[10px] text-slate-400 font-bold uppercase">Thời gian áp dụng</span><span class="font-semibold text-slate-600">${expText}</span></div>
          </div>
          <div class="text-xs flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-bold uppercase text-slate-400 mr-1">Gói áp dụng:</span>
            ${pkgPills}
          </div>
          <div class="flex items-center justify-end gap-2 pt-0.5">
            <button type="button" onclick="openAddGiftRuleModal(${idx})" class="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center gap-1 transition"><i class="fas fa-edit"></i>Sửa</button>
            <button type="button" onclick="deleteGiftRuleItem(${idx})" class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs flex items-center gap-1 transition"><i class="fas fa-trash"></i>Xóa</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateGiftRulePkgCheckboxes() {
    const cmsDb = getCmsDb();
    const adminPkgsList = getAdminPkgsList();
    const container = $('giftRuleModalPkgs');
    if (!container) return;
    const editIdx = $('giftRuleModalEditIdx') ? $('giftRuleModalEditIdx').value : '';
    const curRuleIdx = (editIdx !== '' && !isNaN(Number(editIdx))) ? Number(editIdx) : null;
    const list = arr(cmsDb && cmsDb.giftRules);
    const curRule = curRuleIdx !== null ? list[curRuleIdx] : null;

    const conflictMap = new Map();
    list.forEach((r, idx) => {
      if (idx === curRuleIdx) return;
      if (r.enabled === false) return;
      (r.packageIds || []).forEach(pid => {
        conflictMap.set(pid, r.name || r.sticker || `Quy tắc #${idx + 1}`);
      });
    });

    const existingChecks = [...container.querySelectorAll('.gift-pkg-checkbox')];
    const domSelectedIds = existingChecks.length ? new Set(existingChecks.filter(cb => cb.checked).map(cb => cb.value)) : null;
    const pkgs = Array.isArray(adminPkgsList) && adminPkgsList.length ? adminPkgsList : (cmsDb?.packages || []);
    container.innerHTML = pkgs.map(p => {
      const isConflict = conflictMap.has(p.id);
      const conflictRuleName = conflictMap.get(p.id);
      const isChecked = domSelectedIds ? domSelectedIds.has(p.id) : (curRule ? (curRule.packageIds || []).includes(p.id) : false);

      return `
        <label class="flex items-center justify-between p-1.5 rounded-lg border ${isConflict ? 'border-slate-100 bg-slate-100/60 text-slate-400 cursor-not-allowed' : 'border-slate-200 bg-white hover:border-rose-300 cursor-pointer text-slate-700'}">
          <div class="flex items-center gap-2">
            <input type="checkbox" value="${esc(p.id)}" class="gift-pkg-checkbox accent-rose-600" ${isChecked ? 'checked' : ''} ${isConflict ? 'disabled' : ''}>
            <span class="font-bold text-xs ${isConflict ? 'line-through text-slate-400' : ''}">${esc(p.name || p.id)} (${esc(p.data || '')})</span>
          </div>
          ${isConflict ? `<span class="text-[10px] font-medium text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/50" title="Đang được áp dụng bởi quy tắc: ${esc(conflictRuleName)}">Khóa: ${esc(conflictRuleName)}</span>` : `<span class="text-[10px] text-slate-400">${fmtVnd(p.vnd || 0)} đ</span>`}
        </label>
      `;
    }).join('');
  }

  function openAddGiftRuleModal(editIdx = null) {
    const cmsDb = getCmsDb();
    const m = $('mGiftRuleModal');
    if (!m) return;
    const list = arr(cmsDb && cmsDb.giftRules);
    const isEdit = editIdx !== null && list[editIdx];
    const r = isEdit ? list[editIdx] : null;

    if ($('giftRuleModalTitle')) $('giftRuleModalTitle').textContent = isEdit ? 'Chỉnh Sửa Quy Tắc Quà Tặng' : 'Tạo Quy Tắc Quà Tặng Mới';
    if ($('giftRuleModalEditIdx')) $('giftRuleModalEditIdx').value = isEdit ? String(editIdx) : '';
    if ($('giftRuleModalName')) $('giftRuleModalName').value = r ? (r.name || r.sticker || '') : '';
    if ($('giftRuleModalBonusDays')) $('giftRuleModalBonusDays').value = r ? (r.bonusDays || 0) : '';
    if ($('giftRuleModalBonusText')) $('giftRuleModalBonusText').value = r ? (r.bonusText || '') : '';
    if ($('giftRuleModalStart')) $('giftRuleModalStart').value = r ? (r.startDate || '') : '';
    if ($('giftRuleModalEnd')) $('giftRuleModalEnd').value = r ? (r.endDate || '') : '';
    if ($('giftRuleModalEnabled')) $('giftRuleModalEnabled').checked = r ? (r.enabled !== false) : true;

    updateGiftRulePkgCheckboxes();
    m.classList.remove('hidden');
    pushAdminModalState('mGiftRuleModal');
  }

  function closeGiftRuleModal() {
    closeAdminModal('mGiftRuleModal');
  }

  async function saveGiftRuleModal() {
    const cmsDb = getCmsDb();
    const nameInp = $('giftRuleModalName');
    const daysInp = $('giftRuleModalBonusDays');
    if (!nameInp || !nameInp.value.trim()) return toast('Vui lòng nhập tên / tem quà tặng', 'warn');

    const bonusDays = Number(daysInp ? daysInp.value : 0) || 0;
    const selectedPkgs = Array.from(document.querySelectorAll('.gift-pkg-checkbox:checked')).map(cb => cb.value);

    cmsDb.giftRules = arr(cmsDb.giftRules);
    const editIdxStr = $('giftRuleModalEditIdx') ? $('giftRuleModalEditIdx').value : '';
    const curIdx = editIdxStr !== '' && !isNaN(Number(editIdxStr)) ? Number(editIdxStr) : null;

    const isEnabled = $('giftRuleModalEnabled') ? $('giftRuleModalEnabled').checked : true;
    if (isEnabled) {
      for (let i = 0; i < cmsDb.giftRules.length; i++) {
        if (i === curIdx) continue;
        const other = cmsDb.giftRules[i];
        if (other.enabled === false) continue;
        for (const pid of selectedPkgs) {
          if ((other.packageIds || []).includes(pid)) {
            return toast(`Gói cước ${pid} đang bị áp dụng bởi quy tắc "${other.name}". Vui lòng bỏ chọn gói này!`, 'err');
          }
        }
      }
    }

    const ruleObj = {
      id: curIdx !== null && cmsDb.giftRules[curIdx] ? cmsDb.giftRules[curIdx].id : ('GR-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
      name: nameInp.value.trim(),
      sticker: nameInp.value.trim(),
      bonusDays,
      bonusText: $('giftRuleModalBonusText') ? $('giftRuleModalBonusText').value.trim() : '',
      packageIds: selectedPkgs,
      startDate: $('giftRuleModalStart') ? $('giftRuleModalStart').value : '',
      endDate: $('giftRuleModalEnd') ? $('giftRuleModalEnd').value : '',
      enabled: isEnabled
    };

    if (curIdx !== null && cmsDb.giftRules[curIdx]) {
      cmsDb.giftRules[curIdx] = ruleObj;
    } else {
      cmsDb.giftRules.push(ruleObj);
    }

    try {
      await saveCmsDb({ giftRules: cmsDb.giftRules });
      await syncPublicPackagesPayload();
      renderGiftRulesAdmin();
      closeGiftRuleModal();
      broadcastAdminSync('gift_rules_update', { giftRules: cmsDb.giftRules });
      toast('Đã lưu quy tắc quà tặng thành công!');
      logEvent('ok', 'admin', 'Lưu quy tắc quà tặng: ' + ruleObj.name);
    } catch (e) {
      toast('Lỗi lưu quy tắc quà tặng: ' + e.message, 'err');
    }
  }

  async function toggleGiftRuleStatus(idx) {
    const cmsDb = getCmsDb();
    cmsDb.giftRules = arr(cmsDb.giftRules);
    if (!cmsDb.giftRules[idx]) return;
    const cur = cmsDb.giftRules[idx];
    cur.enabled = cur.enabled === false ? true : false;
    try {
      await saveCmsDb({ giftRules: cmsDb.giftRules });
      await syncPublicPackagesPayload();
      renderGiftRulesAdmin();
      broadcastAdminSync('gift_rules_toggle', { giftRules: cmsDb.giftRules });
      toast(`Đã ${cur.enabled ? 'BẬT' : 'TẮT'} quy tắc quà tặng "${cur.name}"`);
    } catch (e) {
      cur.enabled = !cur.enabled;
      toast('Lỗi cập nhật trạng thái: ' + e.message, 'err');
    }
  }

  async function deleteGiftRuleItem(idx) {
    const cmsDb = getCmsDb();
    cmsDb.giftRules = arr(cmsDb.giftRules);
    if (!cmsDb.giftRules[idx]) return;
    const name = cmsDb.giftRules[idx].name || 'quy tắc';
    if (!confirm(`Bạn có chắc chắn muốn xóa quy tắc quà tặng "${name}"?`)) return;
    const removed = cmsDb.giftRules.splice(idx, 1);
    try {
      await saveCmsDb({ giftRules: cmsDb.giftRules });
      await syncPublicPackagesPayload();
      renderGiftRulesAdmin();
      broadcastAdminSync('gift_rules_delete', { giftRules: cmsDb.giftRules });
      toast(`Đã xóa quy tắc "${name}"`);
    } catch (e) {
      if (removed && removed[0]) cmsDb.giftRules.splice(idx, 0, removed[0]);
      toast('Lỗi xóa quy tắc: ' + e.message, 'err');
    }
  }

  async function toggleCouponStatus(idx) {
    const cmsDb = getCmsDb();
    cmsDb.coupons = arr(cmsDb.coupons);
    if (!cmsDb.coupons[idx]) return;
    cmsDb.coupons[idx].enabled = cmsDb.coupons[idx].enabled === false ? true : false;
    try {
      await saveCmsDb({ coupons: cmsDb.coupons });
      await syncPublicPackagesPayload();
      broadcastAdminSync('coupon_toggle', { coupons: cmsDb.coupons });
      renderCouponAdmin();
      toast('Đã cập nhật trạng thái mã coupon');
    } catch (e) {
      toast('Lỗi: ' + e.message, 'err');
    }
  }

  async function deleteCouponItem(idx) {
    const cmsDb = getCmsDb();
    cmsDb.coupons = arr(cmsDb.coupons);
    const code = cmsDb.coupons[idx] ? cmsDb.coupons[idx].code : '';
    if (!confirm(`Xác nhận xóa mã coupon ${code}?`)) return;
    cmsDb.coupons.splice(idx, 1);
    try {
      await saveCmsDb({ coupons: cmsDb.coupons });
      await syncPublicPackagesPayload();
      broadcastAdminSync('coupon_delete', { coupons: cmsDb.coupons });
      renderCouponAdmin();
      toast('Đã xóa mã coupon: ' + code);
    } catch (e) {
      toast('Lỗi: ' + e.message, 'err');
    }
  }

  async function toggleCouponCheckout(checked) {
    const cmsDb = getCmsDb();
    const prev = (cmsDb && cmsDb.settings && cmsDb.settings.couponEnabled !== false);
    cmsDb.settings = cmsDb.settings || {};
    cmsDb.settings.couponEnabled = checked;
    if ($('couponCheckoutStatusLabel')) $('couponCheckoutStatusLabel').textContent = checked ? 'BẬT' : 'TẮT';
    try {
      await saveCmsDb({ settings: { couponEnabled: checked } });
      await syncPublicPackagesPayload();
      broadcastAdminSync('coupon_toggle', { couponEnabled: checked });
      toast(checked ? 'Đã BẬT ô nhập mã giảm giá tại trang thanh toán' : 'Đã TẮT ô nhập mã giảm giá tại trang thanh toán');
    } catch (e) {
      cmsDb.settings.couponEnabled = prev;
      if ($('couponCheckoutEnabledToggle')) $('couponCheckoutEnabledToggle').checked = prev;
      if ($('couponCheckoutStatusLabel')) $('couponCheckoutStatusLabel').textContent = prev ? 'BẬT' : 'TẮT';
      toast('Lỗi lưu cài đặt: ' + e.message, 'err');
    }
  }

  return {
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
  };
}
