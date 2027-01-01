/**
 * D1 Bank Reconciliation (TinoPay BIDV Open API) Module.
 */
export function createReconcileModule(deps) {
  const {
    $,
    arr,
    esc,
    q,
    toast,
    aj,
    fmtBank,
    fmtVnd,
    oTs,
    parseAny,
    normId,
    normSt,
    trimNum,
    pkgOf,
    fmtPkgOptionFormat,
    webLabel,
    fixMojibake,
    saveAdminSubTab,
    replaceCurrentAdminNav,
    go,
    logEvent,
    fetchAll,
    pollMain,
    getOrdersDb,
    getTxData,
    setTxData,
    getCurTxTab,
    setCurTxTab,
    getLastTxError,
    setLastTxError
  } = deps;

  let txPollT = null;
  let txSince = "";
  let txFails = 0;
  let txLoading = false;
  let txLoadedOnce = false;
  let txInFlight = null;
  const selectedTxIds = new Set();

  function getActiveTxList() {
    const all = arr(getTxData());
    if (getCurTxTab() === "exception") {
      return all.filter(t => t && /unmatched|review|mismatch|duplicate/.test(String(t.status || "")));
    }
    return all;
  }

  function pruneSelectedTx() {
    const valid = new Set(arr(getTxData()).map(t => String(t.id)));
    for (const id of [...selectedTxIds]) {
      if (!valid.has(id)) selectedTxIds.delete(id);
    }
  }

  function syncTxSelectionUI() {
    pruneSelectedTx();
    const visible = getActiveTxList();
    const visIds = visible.map(t => String(t.id));
    const selVisCount = visIds.filter(id => selectedTxIds.has(id)).length;
    const totalSel = selectedTxIds.size;

    const btn = $("btnDelSelectedTx");
    const txt = $("btnDelSelectedTxTxt");
    if (txt) txt.textContent = `Xóa đã chọn (${totalSel})`;
    if (btn) btn.disabled = totalSel === 0;

    ["txSelectAllChk", "txMobileSelectAllChk", "txExcSelectAllChk"].forEach(id => {
      const el = $(id);
      if (!el) return;
      el.checked = visIds.length > 0 && selVisCount === visIds.length;
      el.indeterminate = selVisCount > 0 && selVisCount < visIds.length;
    });
    const mobBar = $("txSelectAllBar");
    if (mobBar) {
      mobBar.classList.toggle("hidden", visible.length === 0);
    }
    const mobCnt = $("txSelectedCountMob");
    if (mobCnt) mobCnt.textContent = totalSel > 0 ? `(${totalSel})` : "";

    document.querySelectorAll(".tx-row-chk").forEach(el => {
      const id = String(el.getAttribute("data-tx-id") || "");
      el.checked = selectedTxIds.has(id);
    });
  }

  function toggleSelectTx(id, checked) {
    const k = String(id);
    if (checked) selectedTxIds.add(k);
    else selectedTxIds.delete(k);
    syncTxSelectionUI();
  }

  function toggleSelectAllTx(checked) {
    const visible = getActiveTxList();
    visible.forEach(tx => {
      if (!tx) return;
      const k = String(tx.id);
      if (checked) selectedTxIds.add(k);
      else selectedTxIds.delete(k);
    });
    syncTxSelectionUI();
  }

  async function deleteSelectedTx() {
    pruneSelectedTx();
    const ids = [...selectedTxIds];
    if (!ids.length) return toast("Chưa chọn giao dịch nào để xóa!", "warn");
    if (!confirm(`Xóa hẳn ${ids.length} giao dịch đã chọn khỏi D1?\n\nĐơn hàng và luồng cấp link VPN vẫn giữ nguyên, hành động xóa D1 không thể hoàn tác.`)) return;

    const btn = $("btnDelSelectedTx");
    const txt = $("btnDelSelectedTxTxt");
    if (btn) btn.disabled = true;
    let okCount = 0;
    let failCount = 0;
    const deletedSet = new Set();

    try {
      // Dùng API xóa hàng loạt 1 request / batch 50 ID (tránh bắn hàng chục request song song làm KV SYS_LOG vượt 1 write/giây gây 500)
      const numIds = ids.map(x => Number(x)).filter(n => Number.isFinite(n) && n > 0);
      for (let i = 0; i < numIds.length; i += 50) {
        const batch = numIds.slice(i, i + 50);
        if (txt) txt.textContent = `Đang xóa ${Math.min(i + batch.length, numIds.length)}/${numIds.length}...`;
        let batchHandled = false;
        try {
          const j = await aj("/api/admin/tx/delete", { method: "POST", body: { ids: batch } });
          if (j && j.ok !== false) {
            batch.forEach(id => {
              okCount++;
              deletedSet.add(String(id));
              selectedTxIds.delete(String(id));
            });
            batchHandled = true;
          }
        } catch {
          batchHandled = false;
        }
        // Fallback tuần tự 1-by-1 nếu Worker/D1 bản cũ chưa hỗ trợ /api/admin/tx/delete
        if (!batchHandled) {
          for (const id of batch) {
            try {
              const j = await aj("/api/admin/tx/" + encodeURIComponent(id) + "/delete", { method: "POST" });
              if (j && j.ok !== false) {
                okCount++;
                deletedSet.add(String(id));
                selectedTxIds.delete(String(id));
              } else {
                failCount++;
              }
            } catch {
              failCount++;
            }
          }
        }
      }
      if (deletedSet.size) {
        setTxData(getTxData().filter(t => !deletedSet.has(String(t.id))));
      }
      if (getCurTxTab() === "exception") renderExceptionsTab();
      else renderTransactions();
      syncTxSelectionUI();
      if (failCount === 0) {
        toast(`Đã xóa sạch ${okCount} giao dịch đã chọn khỏi D1!`);
      } else {
        toast(`Đã xóa ${okCount} giao dịch · lỗi ${failCount} giao dịch`, "warn");
      }
      await loadTx(true);
    } finally {
      syncTxSelectionUI();
    }
  }

  function syncTxBadges(list) {
    const exCnt = arr(list).filter(t => /unmatched|review|mismatch|duplicate/.test(t.status)).length;
    if ($("txExceptionBadge")) {
      $("txExceptionBadge").textContent = exCnt;
      $("txExceptionBadge").classList.toggle("hidden", exCnt === 0);
    }
    if ($("transBadge")) {
      $("transBadge").innerText = exCnt;
      $("transBadge").classList.toggle("hidden", exCnt === 0);
    }
    if ($("transBadgeMobile")) {
      $("transBadgeMobile").innerText = exCnt;
      $("transBadgeMobile").classList.toggle("hidden", exCnt === 0);
    }
  }

  const extractOrder = raw => {
    if (!raw) return null;
    const m = String(raw).replace(/[-_.\s]/g, "").toUpperCase().match(/(DH[A-Z0-9]{10})/);
    return m ? m[1] : null;
  };

  function mergeTx(list) {
    const map = new Map(getTxData().map(t => [t.id, t]));
    list.forEach(t => {
      map.set(t.id, t);
      if (t.updated_at && t.updated_at > txSince) txSince = t.updated_at;
    });
    setTxData([...map.values()].sort((a, b) => b.id - a.id).slice(0, 300));
  }

  function clearTxPoll() {
    clearTimeout(txPollT);
  }

  function switchTxTab(t, fromHistory = false) {
    if (t === "rev") {
      go("t-rev");
      return;
    }
    const normTab = (t === "exception" || t === "ngoai_le") ? "exception" : "giamsat";
    setCurTxTab(normTab);
    saveAdminSubTab("t-trans", normTab);
    document.querySelectorAll("#t-trans .settings-sub-tab").forEach(b => {
      b.classList.remove("active");
      b.setAttribute("aria-selected", "false");
    });
    const btn = $("tx-" + normTab);
    if (btn) {
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
    }
    const isExc = normTab === "exception";
    const listPanel = $("txListPanel");
    if (listPanel) {
      listPanel.classList.toggle("hidden", isExc);
      listPanel.hidden = isExc;
    }
    const excWrap = $("txExceptionWrap");
    if (excWrap) {
      excWrap.classList.toggle("hidden", !isExc);
      excWrap.hidden = !isExc;
    }
    if (isExc) renderExceptionsTab();
    else renderTransactions();
    syncTxSelectionUI();
    if (!fromHistory) replaceCurrentAdminNav("t-trans");
  }

  async function loadTx(force) {
    if (txInFlight) return txInFlight;
    clearTimeout(txPollT);
    txLoading = true;
    if (!txLoadedOnce && !getTxData().length && $("t-trans") && !$("t-trans").classList.contains("hidden")) {
      if (getCurTxTab() === "exception") renderExceptionsTab();
      else renderTransactions();
    }
    txInFlight = (async () => {
      try {
        const txDataNow = getTxData();
        const first = force || !txDataNow.length;
        const j = await aj(first ? "/api/admin/tx?status=all&limit=100" : `/api/admin/tx?status=all&limit=100&updated_since=${encodeURIComponent(txSince || "2000-01-01 00:00:00")}`);
        if (j && j.ok === false) throw new Error(j.error || "D1 trả về lỗi");
        if (first) {
          setTxData([]);
          txSince = "";
        }
        mergeTx(arr(j && j.transactions));
        txFails = 0;
        txLoadedOnce = true;
        txLoading = false;
        setLastTxError("");
        syncTxBadges(getTxData());
        if ($("t-trans") && !$("t-trans").classList.contains("hidden")) {
          if (getCurTxTab() === "exception") renderExceptionsTab();
          else renderTransactions();
        }
      } catch (e) {
        txFails++;
        txLoading = false;
        const errMsg = e.message || String(e);
        setLastTxError(errMsg);
        if (!getTxData().length) {
          if (getCurTxTab() === "exception") renderExceptionsTab();
          else renderTransactions();
        }
      } finally {
        txLoading = false;
        txInFlight = null;
      }
      const active = $("t-trans") && !$("t-trans").classList.contains("hidden");
      txPollT = setTimeout(() => {
        if (typeof document !== "undefined" && document.hidden) return;
        loadTx();
      }, Math.min(30000, (active ? 5000 : 20000) * (1 + txFails)));
    })();
    return txInFlight;
  }

  async function deleteTx(id) {
    if (!confirm(`Xóa hẳn giao dịch #${id} khỏi D1? Hành động này không thể hoàn tác.`)) return;
    try {
      const j = await aj("/api/admin/tx/" + id + "/delete", { method: "POST" });
      if (j && j.ok === false) throw new Error(j.error || "D1 từ chối xóa");
      setTxData(getTxData().filter(t => t.id !== id));
      renderTransactions();
      toast("Đã xóa giao dịch #" + id);
      logEvent("warn", "admin", "Xóa giao dịch D1", "#" + id);
      await loadTx(true);
    } catch (e) {
      toast("Lỗi xóa: " + e.message, "err");
    }
  }

  const delBtn = id => `<button type="button" onclick="deleteTx(${id})" title="Xóa hẳn khỏi D1" class="bg-red-50 text-red-600 border border-red-100 hover:bg-red-500 hover:text-white font-bold w-8 h-7 rounded-lg text-xs inline-flex items-center justify-center"><i class="fas fa-trash"></i></button>`;

  const TX_BADGE_MAP = {
    emerald: { cls: "bg-emerald-100 text-emerald-800 border-emerald-200", text: "success" },
    orange: { cls: "bg-amber-100 text-amber-800 border-amber-200", text: "pending" },
    slate: { cls: "bg-slate-100 text-slate-700 border-slate-300", text: "unmatched" },
    rose: { cls: "bg-rose-100 text-rose-800 border-rose-200", text: "failed" },
    yellow: { cls: "bg-yellow-100 text-yellow-800 border-yellow-200", text: "" }
  };

  function txRowViewModel(tx) {
    const ordersDb = getOrdersDb();
    const oId = tx.order_id || "Trống", oi = ordersDb.find(o => normId(o.id) === normId(oId)), mo = tx.matchedOrder || {};
    const email = oi?.email || mo.email || "Chưa xác định";
    const tc = oi ? fmtBank(oTs(oi)) : (mo.created_at ? fmtBank(mo.created_at) : "—");
    const web = webLabel(oi?.sourceWeb || oi?.target_web || mo.target_web, mo.worker_url);
    const amt = Number(tx.amount);
    const sl = oi && oi.qty ? Number(oi.qty) : 1;
    const rx = extractOrder(tx.notification || tx.content), s = tx.status;
    const badgeKey = /^(success|paid)$/.test(s) ? ["emerald", "success"] : s === "pending" ? ["orange", "pending"] : s === "unmatched" ? ["slate", "unmatched"] : /reject|invalid|failed|mismatch/.test(s) ? ["rose", s === "amount_mismatch" ? "sai tiền" : "failed"] : ["yellow", s];
    const badgeCls = (TX_BADGE_MAP[badgeKey[0]] || TX_BADGE_MAP.slate).cls;
    const badgeLabel = badgeKey[1] || s;
    const kind = tx.kind || mo.order_type || (oi?.isUpgrade ? "upgrade" : (oi?.orderType === "renew" ? "renew" : "new"));
    let oIdBadge = "bg-slate-100 text-slate-600 border-slate-200";
    if (oId === "Trống" || !oId) oIdBadge = "bg-slate-100 text-slate-600 border-slate-200";
    else if (kind === "upgrade") oIdBadge = "bg-purple-100 text-purple-800 border-purple-200";
    else if (kind === "renew") oIdBadge = "bg-sky-100 text-sky-800 border-sky-200";
    else oIdBadge = "bg-emerald-100 text-emerald-800 border-emerald-200";
    const canApprove = !/^(success|paid|rejected)$/.test(s);
    const gateway = String(tx.payment_method || "BIDV").trim();
    const rawDetail = tx.notification || tx.content || "";
    return { oId, email, tc, web, amt, sl, rx, gateway, rawDetail, s, badgeCls, badgeLabel, oIdBadge, canApprove };
  }

  function renderTransactions() {
    const th = $("transHead"), tb = $("transBody"), mob = $("txMobileCards");
    if (!th || !tb || getCurTxTab() === "rev") return;
    const txData = getTxData();
    const lastTxError = getLastTxError();
    if (!txData.length) {
      th.innerHTML = "";
      syncTxSelectionUI();
      if (txLoading && !txLoadedOnce) {
        tb.innerHTML = '<tr><td colspan="11" class="text-center py-8 text-slate-500 font-bold"><i class="fas fa-spinner fa-spin mr-2 text-indigo-500"></i>Đang tải dữ liệu đối soát D1...</td></tr>';
        if (mob) mob.innerHTML = '<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-slate-500 font-bold text-xs"><i class="fas fa-spinner fa-spin mr-2 text-indigo-500"></i>Đang tải dữ liệu đối soát D1...</div>';
        return;
      }
      if (lastTxError) {
        tb.innerHTML = `<tr><td colspan="11" class="text-center py-8 text-rose-500 font-bold"><i class="fas fa-exclamation-triangle mr-2"></i> Không thể tải giao dịch: ${esc(lastTxError)}<br><button type="button" onclick="loadTx(true)" class="mt-3 px-3 py-1 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs hover:bg-rose-100 font-bold"><i class="fas fa-sync-alt mr-1"></i> Thử lại</button></td></tr>`;
        if (mob) mob.innerHTML = `<div class="bg-white border border-rose-200 rounded-2xl p-5 text-center text-rose-600 font-bold text-xs space-y-2"><div><i class="fas fa-exclamation-triangle mr-1.5"></i>Không thể tải giao dịch: ${esc(lastTxError)}</div><button type="button" onclick="loadTx(true)" class="px-4 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold"><i class="fas fa-sync-alt mr-1"></i>Thử lại</button></div>`;
      } else {
        tb.innerHTML = '<tr><td colspan="11" class="text-center py-8 text-slate-500 font-bold">Không có giao dịch nào</td></tr>';
        if (mob) mob.innerHTML = '<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-slate-500 font-bold text-xs">Không có giao dịch nào</div>';
      }
      return;
    }

    th.innerHTML = '<tr><th class="w-9 text-center"><input type="checkbox" id="txSelectAllChk" aria-label="Chọn tất cả giao dịch" title="Chọn tất cả" onchange="toggleSelectAllTx(this.checked)" class="w-4 h-4 accent-indigo-600 cursor-pointer align-middle"></th><th>STT</th><th>Mã Đơn</th><th>Giờ Tạo</th><th>Email Khách</th><th>Tiền &amp; SL</th><th>Web / Nguồn</th><th>Nội Dung CK / Webhook</th><th>Trạng Thái</th><th class="col-ok">Khớp</th><th class="col-x">Xóa</th></tr>';
    tb.innerHTML = txData.map((tx, i) => {
      const m = txRowViewModel(tx);
      const isSel = selectedTxIds.has(String(tx.id));
      const ckTag = m.rx
        ? `<span class="font-mono font-bold text-[11px] cp text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200" onclick="cp('${m.rx}')">${m.rx}</span>`
        : '<span class="text-slate-500 font-bold text-xs">Trống</span>';
      return `<tr>
        <td class="w-9 text-center"><input type="checkbox" class="tx-row-chk w-4 h-4 accent-indigo-600 cursor-pointer align-middle" data-tx-id="${tx.id}" ${isSel ? "checked" : ""} aria-label="Chọn giao dịch #${tx.id}" onchange="toggleSelectTx(${tx.id}, this.checked)"></td>
        <td class="text-xs font-bold text-slate-500">${i + 1}</td>
        <td><span class="font-mono font-black text-[11px] px-1.5 py-0.5 rounded-md border cp inline-block ${m.oIdBadge}" onclick="cp(${q(m.oId)})">${esc(m.oId)}</span></td>
        <td class="text-[11px] text-slate-600 whitespace-nowrap">${m.tc}</td>
        <td class="text-xs font-bold text-slate-700 cp max-w-[160px] break-words" onclick="cp(${q(m.email)})">${esc(m.email)}</td>
        <td><span class="font-black text-rose-600 whitespace-nowrap">${m.amt.toLocaleString("en-US")}đ</span> <span class="text-xs text-slate-600 font-bold">x${m.sl}</span></td>
        <td class="text-xs font-bold text-slate-600 whitespace-nowrap">${esc(m.web)}<div class="mt-0.5"><span class="inline-block bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.2 rounded text-[9.5px] font-black">${esc(m.gateway)}</span></div></td>
        <td class="min-w-[240px] max-w-[340px]">${ckTag}${m.rawDetail ? `<div class="mt-1 flex items-start gap-1.5 min-w-0"><button type="button" class="flex-1 min-w-0 text-left font-mono text-[10.5px] text-slate-500 hover:text-slate-800 leading-snug truncate cursor-pointer bg-transparent border-0 p-0" title="Bấm để xem đầy đủ / thu gọn" onclick="const ex=this.dataset.exp==='1';this.dataset.exp=ex?'0':'1';this.classList.toggle('truncate',ex);this.classList.toggle('whitespace-normal',!ex);this.classList.toggle('break-all',!ex);">${esc(m.rawDetail)}</button><button type="button" onclick="cp(${q(m.rawDetail)})" title="Sao chép nội dung gốc" aria-label="Sao chép nội dung gốc" class="shrink-0 text-slate-400 hover:text-indigo-600 p-0.5 leading-none"><i class="far fa-copy text-[11px]" aria-hidden="true"></i></button></div>` : ""}</td>
        <td><span class="${m.badgeCls} border px-1.5 py-0.5 rounded text-[10px] font-bold uppercase whitespace-nowrap" title="${esc(tx.review_note || "")}">${esc(m.badgeLabel)}</span></td>
        <td class="col-ok">${!m.canApprove ? '<span class="text-slate-400">—</span>' : `<button type="button" onclick="approveTransaction(${tx.id})" title="Ép khớp giao dịch" aria-label="Ép khớp giao dịch #${tx.id}" class="bg-indigo-600 hover:bg-indigo-700 text-white font-bold w-8 h-7 rounded-lg shadow text-xs flex items-center justify-center mx-auto transition active:scale-95"><i class="fas fa-bolt" aria-hidden="true"></i></button>`}</td>
        <td class="col-x">${delBtn(tx.id)}</td>
      </tr>`;
    }).join("");

    if (mob) {
      mob.innerHTML = txData.map((tx, i) => {
        const m = txRowViewModel(tx);
        const isSel = selectedTxIds.has(String(tx.id));
        const ckDisplay = m.rx || "Trống";
        return `<div class="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm space-y-2">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 min-w-0">
              <input type="checkbox" class="tx-row-chk w-4 h-4 accent-indigo-600 cursor-pointer shrink-0" data-tx-id="${tx.id}" ${isSel ? "checked" : ""} aria-label="Chọn giao dịch #${tx.id}" onchange="toggleSelectTx(${tx.id}, this.checked)">
              <span class="text-[11px] font-bold text-slate-400">#${i + 1}</span>
              <span class="font-mono font-black text-xs px-2 py-0.5 rounded-md border cp ${m.oIdBadge}" onclick="cp(${q(m.oId)})">${esc(m.oId)}</span>
              <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded text-[10px] font-black">${esc(m.gateway)}</span>
              <span class="${m.badgeCls} border px-2 py-0.5 rounded text-[10px] font-bold uppercase">${esc(m.badgeLabel)}</span>
            </div>
            <span class="font-black text-sm text-rose-700 whitespace-nowrap">${m.amt.toLocaleString("en-US")}đ <span class="text-xs text-slate-500 font-bold">×${m.sl}</span></span>
          </div>
          <div class="text-xs font-bold text-slate-800 break-all cp" onclick="cp(${q(m.email)})">${esc(m.email)}</div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-600">
            <span><i class="fas fa-clock mr-1 text-slate-400" aria-hidden="true"></i>${m.tc} · <b>${esc(m.web)}</b></span>
            <span>Mã CK: <b class="font-mono">${esc(ckDisplay)}</b></span>
          </div>
          ${m.rawDetail ? `<details class="text-[10.5px] bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5"><summary class="cursor-pointer select-none font-bold text-slate-500 flex items-center justify-between list-none"><span><i class="fas fa-plug mr-1 text-slate-400"></i>Chi tiết biến động gốc</span><span class="text-[10px] text-indigo-600">Xem</span></summary><div class="mt-1 pt-1 border-t border-slate-200/70 font-mono text-slate-700 break-all cp" onclick="cp(${q(m.rawDetail)})">${esc(m.rawDetail)}</div></details>` : ""}
          ${tx.review_note ? (() => {
            const isOkNote = /^(success|paid)$/i.test(String(m.s || ""));
            const noteCls = isOkNote ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-rose-700 bg-rose-50 border-rose-200";
            return `<div class="text-[11px] font-semibold border rounded-lg px-2.5 py-1.5 ${noteCls}">${esc(fixMojibake(tx.review_note))}</div>`;
          })() : ""}
          <div class="flex items-center gap-2 pt-1.5 border-t border-slate-100">
            ${m.canApprove ? `<button type="button" onclick="approveTransaction(${tx.id})" class="flex-1 h-8 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-95"><i class="fas fa-bolt" aria-hidden="true"></i>Khớp giao dịch</button>` : `<span class="flex-1 text-[11px] text-slate-500 font-bold">Đã đối soát xong</span>`}
            <button type="button" onclick="deleteTx(${tx.id})" aria-label="Xóa giao dịch #${tx.id}" class="w-9 h-8 bg-rose-50 hover:bg-rose-500 text-rose-600 hover:text-white border border-rose-200 font-bold rounded-lg text-xs flex items-center justify-center transition"><i class="fas fa-trash" aria-hidden="true"></i></button>
          </div>
        </div>`;
      }).join("");
    }
    syncTxSelectionUI();
  }

  async function approveTransaction(id) {
    const tx = getTxData().find(t => t.id === id);
    let oid = extractOrder(tx?.notification || tx?.content) || tx?.order_id || "";
    if (oid) {
      if (!confirm(`ÉP KHỚP giao dịch #${id} cho đơn ${oid}?\nHệ thống sẽ chuyển Success và cấp link.`)) return;
    } else {
      oid = prompt("Nhập Mã Đơn (DHXXXXXXXXXX) muốn chốt cho giao dịch này:", "");
      if (!oid) return;
    }
    oid = normId(oid);
    toast("Đang ép khớp...");
    try {
      await aj("/api/admin/tx/" + id + "/approve", {
        method: "POST",
        body: { orderId: oid, note: "Duyệt tay qua Admin UI" }
      });
      toast("Đã ép khớp, hệ thống đang cấp link");
      if (tx) {
        tx.status = "success";
        tx.order_id = oid;
      }
      renderTransactions();
      setTimeout(pollMain, 2500);
      setTimeout(() => loadTx(), 1500);
    } catch (e) {
      if (e.message !== "401") toast("Lỗi: " + e.message, "err");
    }
  }

  function renderExceptionsTab() {
    const wrap = $("txExceptionWrap");
    if (!wrap) return;
    const txData = getTxData();
    const lastTxError = getLastTxError();
    const exceptions = txData.filter(t => /unmatched|review|mismatch|duplicate/.test(t.status));
    syncTxBadges(txData);

    if (!txData.length && txLoading && !txLoadedOnce) {
      wrap.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-slate-500 font-bold text-xs"><i class="fas fa-spinner fa-spin mr-2 text-indigo-500"></i>Đang tải dữ liệu ngoại lệ D1...</div>`;
      return;
    }
    if (!txData.length && lastTxError) {
      wrap.innerHTML = `<div class="bg-white border border-rose-200 rounded-2xl p-6 text-center text-rose-600 font-bold text-xs space-y-2"><div><i class="fas fa-exclamation-triangle mr-1.5"></i>Không thể tải giao dịch ngoại lệ: ${esc(lastTxError)}</div><button type="button" onclick="loadTx(true)" class="px-4 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold"><i class="fas fa-sync-alt mr-1"></i>Thử lại</button></div>`;
      return;
    }

    if (!exceptions.length) {
      wrap.innerHTML = `
        <div class="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
          <div class="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-xl mx-auto mb-3"><i class="fas fa-check-double"></i></div>
          <h3 class="font-extrabold text-base text-slate-800">Không có giao dịch ngoại lệ nào!</h3>
          <p class="text-xs text-slate-500 mt-1">Toàn bộ biến động số dư D1 đã được đối soát khớp xong với đơn hàng.</p>
        </div>`;
      return;
    }

    const pendingOrders = getOrdersDb().filter(o => normSt(o.status) === "pending");

    wrap.innerHTML = `
      <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between flex-wrap gap-2 min-w-0 max-w-full">
        <div class="flex items-center gap-2 min-w-0">
          <i class="fas fa-triangle-exclamation text-amber-600 text-base shrink-0"></i>
          <div class="min-w-0">
            <div class="font-extrabold text-xs md:text-sm text-amber-900">Có ${exceptions.length} giao dịch chưa khớp / sai lệch cần duyệt</div>
            <div class="text-[11px] text-amber-700">Chọn đơn đang chờ tương ứng bên dưới để ghép và kích hoạt tự động.</div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <label class="inline-flex items-center gap-1.5 bg-white text-amber-900 border border-amber-300 font-bold px-2.5 py-1.5 rounded-xl text-xs cursor-pointer select-none shadow-xs"><input type="checkbox" id="txExcSelectAllChk" onchange="toggleSelectAllTx(this.checked)" class="w-4 h-4 accent-indigo-600"><span>Chọn tất cả</span></label>
          <button type="button" onclick="loadTx(true)" class="bg-white text-amber-800 border border-amber-300 font-bold px-3 py-1.5 rounded-xl text-xs shadow-sm hover:bg-amber-100 transition shrink-0"><i class="fas fa-sync-alt mr-1"></i>Quét lại</button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 min-w-0 max-w-full">
        ${exceptions.map(tx => {
          const isSel = selectedTxIds.has(String(tx.id));
          const amt = Number(tx.amount);
          const time = tx.created_at ? fmtBank(parseAny(tx.created_at)) : "—";
          let statusBadge = '<span class="bg-rose-100 text-rose-700 px-2 py-0.5 rounded text-[10px] font-black uppercase">CHƯA KHỚP</span>';
          if (tx.status === "amount_mismatch") statusBadge = '<span class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-[10px] font-black uppercase">SAI SỐ TIỀN</span>';
          if (tx.status === "review_required") statusBadge = '<span class="bg-purple-100 text-purple-700 px-2 py-0.5 rounded text-[10px] font-black uppercase">CẦN DUYỆT</span>';
          if (tx.status === "duplicate_payment") statusBadge = '<span class="bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[10px] font-black uppercase">TRÙNG THÔNG BÁO</span>';

          return `
            <div class="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm space-y-2.5 min-w-0 max-w-full overflow-hidden">
              <div class="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-2">
                <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <input type="checkbox" class="tx-row-chk w-4 h-4 accent-indigo-600 cursor-pointer shrink-0" data-tx-id="${tx.id}" ${isSel ? "checked" : ""} aria-label="Chọn giao dịch ngoại lệ #${tx.id}" onchange="toggleSelectTx(${tx.id}, this.checked)">
                  <span class="font-black text-xs text-slate-500">#${tx.id}</span>
                  <span class="font-bold text-xs text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg">${esc(tx.payment_method || "BIDV")}</span>
                  ${statusBadge}
                </div>
                <div class="text-[11px] text-slate-400 font-medium"><i class="fas fa-clock mr-1"></i>${time}</div>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs min-w-0">
                <div class="bg-slate-50 p-2.5 rounded-xl border border-slate-100 min-w-0">
                  <div class="text-[10px] font-bold text-slate-400 uppercase">Số tiền nhận được</div>
                  <div class="text-base font-black text-emerald-600 mt-0.5">${fmtVnd(amt)} đ</div>
                  ${tx.review_note ? `<div class="text-[10px] text-rose-500 font-bold mt-1 break-words">${esc(fixMojibake(tx.review_note))}</div>` : ""}
                </div>
                <div class="md:col-span-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 min-w-0">
                  <div class="text-[10px] font-bold text-slate-400 uppercase">Nội dung CK / Webhook TinoPay</div>
                  <div class="font-mono text-slate-800 text-[11px] mt-0.5 break-all font-medium">${esc(tx.content || tx.notification || "Không có nội dung")}</div>
                </div>
              </div>
              <div class="bg-indigo-50/50 border border-indigo-100 rounded-xl p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 min-w-0 max-w-full">
                <div class="flex-1 flex items-center gap-2 min-w-0 max-w-full">
                  <span class="text-xs font-bold text-indigo-900 shrink-0">Ghép vào:</span>
                  <select id="selExcOrder_${tx.id}" class="flex-1 min-w-0 max-w-full w-full truncate p-2 border border-indigo-200 rounded-lg text-xs bg-white font-bold outline-none focus:border-indigo-500">
                    <option value="">-- Chọn đơn chờ (${pendingOrders.length} đơn) --</option>
                    ${pendingOrders.map(o => {
                      const po = pkgOf(o);
                      const fallbackPkg = `${o.pkgName || o.pkg || "Gói VPN"} – ${fmtVnd(o.totalVnd || 0)}VND${Number(o.totalCny) > 0 ? `/¥${trimNum(o.totalCny)}` : ""}${o.pkgData ? ` (${o.pkgData})` : ""}`;
                      const pkgText = po ? fmtPkgOptionFormat(po) : fallbackPkg;
                      return `<option value="${esc(o.id)}" ${tx.order_id && normId(tx.order_id) === normId(o.id) ? "selected" : ""}>${esc(o.id)} ${esc(o.email || "")} | ${esc(pkgText)}</option>`;
                    }).join("")}
                  </select>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <button type="button" onclick="manualMatchTx(${tx.id})" class="flex-1 sm:flex-none bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-2 rounded-xl text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-95"><i class="fas fa-link"></i>GHÉP &amp; KÍCH HOẠT</button>
                  <button type="button" onclick="rejectTxItem(${tx.id})" class="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 font-bold px-2.5 py-2 rounded-xl text-xs transition active:scale-95" title="Từ chối"><i class="fas fa-ban"></i></button>
                </div>
              </div>
            </div>`;
        }).join("")}
      </div>`;
    syncTxSelectionUI();
  }

  async function manualMatchTx(txId) {
    const sel = $("selExcOrder_" + txId);
    const orderId = sel ? sel.value.trim() : "";
    if (!orderId) return toast("Vui lòng chọn hoặc nhập mã đơn hàng hợp lệ (DH...)", "warn");
    if (!confirm(`Xác nhận ghép giao dịch #${txId} vào đơn hàng ${orderId} và kích hoạt tự động cấp link?`)) return;
    try {
      const res = await aj("/api/admin/tx/" + txId + "/approve", { method: "POST", body: { orderId, note: "Ghép thủ công qua Admin" } });
      if (res && res.ok === false) throw new Error(res.error || "Không thể ghép giao dịch");
      toast(`Đã ghép thành công giao dịch #${txId} vào đơn ${orderId}!`);
      logEvent("ok", "admin", "Ghép giao dịch ngoại lệ", `#${txId} → ${orderId}`);
      await Promise.all([loadTx(true), fetchAll(true)]);
      renderExceptionsTab();
    } catch (e) {
      toast("Lỗi ghép giao dịch: " + e.message, "err");
    }
  }

  async function rejectTxItem(txId) {
    if (!confirm(`Từ chối giao dịch #${txId}?`)) return;
    try {
      const res = await aj("/api/admin/tx/" + txId + "/reject", { method: "POST", body: { note: "Từ chối bởi Admin" } });
      if (res && res.ok === false) throw new Error(res.error || "Không thể từ chối");
      toast(`Đã từ chối giao dịch #${txId}`);
      logEvent("warn", "admin", "Từ chối giao dịch D1", `#${txId}`);
      await loadTx(true);
      renderExceptionsTab();
    } catch (e) {
      toast("Lỗi: " + e.message, "err");
    }
  }

  return {
    extractOrder,
    mergeTx,
    clearTxPoll,
    switchTxTab,
    loadTx,
    deleteTx,
    toggleSelectTx,
    toggleSelectAllTx,
    deleteSelectedTx,
    delBtn,
    renderTransactions,
    approveTransaction,
    renderExceptionsTab,
    manualMatchTx,
    rejectTxItem
  };
}
