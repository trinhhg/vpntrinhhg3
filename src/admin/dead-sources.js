/**
 * Deleted Links (48h History) & KV Source Pool Manager Module.
 */
export function createDeadSourcesModule(deps) {
  const {
    $,
    esc,
    q,
    toast,
    aj,
    api,
    nowMs,
    parseAny,
    fmtBank,
    detectProvider,
    PROV_LABELS,
    isLockedPoolUrl,
    linkBottom,
    saveAdminSubTab,
    replaceCurrentAdminNav,
    fetchAll,
    renderLinks,
    saveLinks,
    rmTomb,
    addTomb,
    getDeadDb,
    setDeadDb,
    getLinksDb,
    setLinksDb,
    getLinkPoolDb
  } = deps;

  let curDeadTab = "links";

  function switchDeadSubTab(t, fromHistory = false) {
    curDeadTab = t === "sources" ? "sources" : "links";
    saveAdminSubTab("t-dead", curDeadTab);
    if ($("pane-dead-links")) $("pane-dead-links").classList.toggle("hidden", curDeadTab !== "links");
    if ($("pane-dead-sources")) $("pane-dead-sources").classList.toggle("hidden", curDeadTab !== "sources");
    if ($("btn-dead-links")) $("btn-dead-links").classList.toggle("active", curDeadTab === "links");
    if ($("btn-dead-sources")) $("btn-dead-sources").classList.toggle("active", curDeadTab === "sources");
    renderDead();
    if (!fromHistory) replaceCurrentAdminNav("t-dead");
  }

  const deadLive = () => getDeadDb().filter(l => nowMs() - (Number(l.deadTs) || parseAny(l.deadDate) || nowMs()) <= 48 * 36e5);

  function renderDead() {
    if (curDeadTab === "sources") {
      renderDeadSources();
      return;
    }
    const list = deadLive(), tb = $("deadBody");
    if (!tb) return;
    if (!list.length) {
      tb.innerHTML = `<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-slate-200 text-xs font-semibold">Không có lịch sử xóa</div>`;
      return;
    }
    tb.innerHTML = list.map((l, i) => {
      const t = Number(l.deadTs) || parseAny(l.deadDate), left = Math.max(0, Math.ceil((t + 48 * 36e5 - nowMs()) / 36e5));
      return `<div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <span class="font-mono text-[11px] font-bold text-slate-400 shrink-0">#${i + 1}</span>
            <span class="font-bold text-slate-800 text-xs sm:text-sm cp truncate" onclick="cp(${q(l.email)})">${esc(l.email || "—")}</span>
          </div>
          <button type="button" onclick="restoreLink(${q(l.id)})" class="min-h-[36px] shrink-0 whitespace-nowrap bg-white hover:bg-slate-50 text-slate-700 font-semibold px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 transition active:scale-95 flex items-center gap-1.5"><i class="fas fa-rotate-left text-slate-400 text-[11px]"></i><span>Khôi phục</span></button>
        </div>
        <div class="dead-url-box space-y-1">
          <div class="cp break-all" onclick="cp(${q(l.orig)})"><span class="text-slate-400 mr-1.5">Gốc:</span>${esc(l.orig || "—")}</div>
          <div class="cp border-t border-slate-200/80 pt-1 text-indigo-700 break-all" onclick="cp(${q(l.masked)})"><span class="text-slate-400 mr-1.5">Sub:</span>${esc(l.masked || "—")}</div>
        </div>
        <div class="text-[11px] text-slate-500 font-medium flex items-center justify-between gap-2 flex-wrap">
          <span>Ngắt: ${fmtBank(t)}</span>
          <span class="text-amber-700">Tự xóa hẳn sau ${left}h</span>
        </div>
      </div>`;
    }).join("");
  }

  function renderDeadSources() {
    const container = $("deadSourcesBody");
    if (!container) return;

    const linkPoolDb = getLinkPoolDb();
    const linksDb = getLinksDb();

    const dedupedPool = [];
    const seenComboKeys = new Set();
    for (const p of linkPoolDb) {
      if (p.isCombo && p.url && p.url2) {
        const comboKey = [p.url.trim(), p.url2.trim(), (p.url3 || "").trim()].filter(Boolean).sort().join("|");
        if (seenComboKeys.has(comboKey)) continue;
        seenComboKeys.add(comboKey);
      }
      dedupedPool.push(p);
    }

    if ($("deadSourceCountBadge")) $("deadSourceCountBadge").textContent = dedupedPool.length;
    if (!dedupedPool.length) {
      container.innerHTML = `<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-slate-200 text-xs font-semibold">Kho link nguồn đang trống</div>`;
      return;
    }

    dedupedPool.sort((a, b) => {
      const aLocked = isLockedPoolUrl(a.url) || a.id === "POOL-179017008791528";
      const bLocked = isLockedPoolUrl(b.url) || b.id === "POOL-179017008791528";
      if (aLocked && !bLocked) return -1;
      if (!aLocked && bLocked) return 1;
      return 0;
    });

    container.innerHTML = dedupedPool.map((p, idx) => {
      const isLockedNode = isLockedPoolUrl(p.url) || p.id === "POOL-179017008791528";
      const isCombo = !!p.isCombo;

      const activeLinks = linksDb.filter(l => {
        if (!l) return false;
        if (isCombo) {
          const ck1 = [p.url.trim(), (p.url2 || "").trim(), (p.url3 || "").trim()].filter(Boolean).sort().join("|");
          const ck2 = [(l.orig || "").trim(), (l.orig2 || "").trim(), (l.orig3 || "").trim()].filter(Boolean).sort().join("|");
          return l.isCombo && ck1 === ck2;
        }
        if (isLockedNode) return !l.isCombo && isLockedPoolUrl(l.orig);
        return !l.isCombo && l.orig === p.url;
      });
      const count = activeLinks.length;
      const isUsing = count > 0;

      let provLabel = "Khác";
      let provCls = "bg-slate-100 text-slate-700 border-slate-200";
      if (isLockedNode) {
        provLabel = "dabikhoa · Khóa hệ thống";
        provCls = "bg-slate-200/80 text-slate-700 border-slate-300";
      } else if (isCombo) {
        const pNames = [p.url, p.url2, p.url3].filter(Boolean).map(u => PROV_LABELS[detectProvider(u)] || "Khác");
        provLabel = `Combo ${pNames.join(" + ")}`;
        provCls = "bg-purple-50 text-purple-700 border-purple-200";
      } else {
        const pr = detectProvider(p.url);
        provLabel = PROV_LABELS[pr] || "Khác";
        if (pr === "kt") provCls = "bg-pink-50 text-pink-700 border-pink-200";
        else if (pr === "lx") provCls = "bg-sky-50 text-sky-700 border-sky-200";
        else if (pr === "dj") provCls = "bg-indigo-50 text-indigo-700 border-indigo-200";
      }

      const statusBadge = isLockedNode
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>${count} khóa</span>`
        : isUsing
          ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>${count} link</span>`
          : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Không dùng</span>`;

      const deleteBtn = isLockedNode ? "" : `
        <button type="button" onclick="hardDeleteSource(${q(p.id)}, ${q(p.url)}, ${q(p.url2 || "")})" title="Xóa vĩnh viễn khỏi toàn bộ KV" class="h-7 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 font-bold px-2.5 rounded-lg text-[11px] transition active:scale-95 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
          <i class="fas fa-trash-can text-[10px]"></i><span>Xóa</span>
        </button>`;

      const urlsHtml = [p.url, p.url2, p.url3].filter(Boolean).map((u, uIdx) => {
        const dispUrl = isLockedNode ? "dabikhoa" : u;
        return `<div class="flex items-start gap-2 ${uIdx > 0 ? "pt-1.5 border-t border-slate-200/80" : ""} cp" onclick="${uIdx > 0 ? "event.stopPropagation();" : ""}cp(${q(dispUrl)})"><span class="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded shrink-0">[${uIdx + 1}]</span><span class="flex-1 min-w-0 break-all font-mono text-[11px] text-slate-700">${esc(dispUrl)}</span><i class="far fa-copy text-[10px] text-slate-400 shrink-0 mt-1"></i></div>`;
      }).join("");

      const remainLabel = `${esc(p.remainGb || "—")} / ${esc(p.gb || "—")} GB`;
      const expLabel = esc(p.exp || "Vĩnh viễn");
      const loadLabel = `${count}${p.max ? "/" + esc(p.max) : ""} máy`;

      const childLinksHtml = activeLinks.length ? `
        <details class="pt-1.5 border-t border-slate-100">
          <summary class="cursor-pointer select-none text-[11px] font-bold text-indigo-700 hover:text-indigo-800 py-1 flex items-center justify-between list-none">
            <span><i class="fas fa-chevron-right text-[9px] mr-1.5 text-indigo-400"></i>Xem ${activeLinks.length} link con đang chạy</span>
            <span class="text-[10px] text-slate-400 font-semibold">Chạm mở</span>
          </summary>
          <div class="mt-2 max-h-56 overflow-y-auto space-y-1.5 scroll-hide">
            ${activeLinks.map(l => `
              <div class="px-2.5 py-2 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
                <div class="flex items-center justify-between gap-2 min-w-0">
                  <div class="flex items-center gap-1.5 min-w-0 flex-1">
                    <span class="text-indigo-600 font-mono text-[11px] font-black shrink-0">#${l.linkIndex || 1}</span>
                    <span class="font-bold text-slate-800 text-xs truncate cp" onclick="cp(${q(l.email || "")})">${esc(l.email || "Khách")}</span>
                  </div>
                  <span class="text-[10px] font-bold text-slate-600 shrink-0 whitespace-nowrap">${linkBottom(l)}</span>
                </div>
                <div class="font-mono text-[10px] text-indigo-700 break-all cp leading-snug" onclick="cp(${q(l.masked)})">${esc(l.masked)}</div>
              </div>
            `).join("")}
          </div>
        </details>` : "";

      return `
        <div class="bg-white border ${isLockedNode ? "border-slate-300 bg-slate-50/70" : "border-slate-200"} rounded-2xl p-3.5 shadow-sm space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
              <span class="text-[11px] font-mono font-bold text-slate-400 shrink-0">#${idx + 1}</span>
              <span class="${provCls} border text-[11px] font-extrabold px-2 py-0.5 rounded-lg whitespace-nowrap">${esc(provLabel)}</span>
              ${statusBadge}
            </div>
            ${deleteBtn}
          </div>
          <div class="text-[10px] font-mono text-slate-400 break-all">${esc(p.id)}</div>
          <div class="dead-url-box space-y-1.5">${urlsHtml}</div>
          <div class="grid grid-cols-3 gap-1.5 text-center">
            <div class="bg-slate-50 border border-slate-200/70 rounded-xl py-1.5 px-2 min-w-0">
              <div class="text-[9px] font-bold text-slate-400 uppercase">Dung lượng</div>
              <div class="text-[11px] font-extrabold text-slate-700 truncate">${remainLabel}</div>
            </div>
            <div class="bg-slate-50 border border-slate-200/70 rounded-xl py-1.5 px-2 min-w-0">
              <div class="text-[9px] font-bold text-slate-400 uppercase">HSD</div>
              <div class="text-[11px] font-extrabold text-slate-700 truncate">${expLabel}</div>
            </div>
            <div class="bg-slate-50 border border-slate-200/70 rounded-xl py-1.5 px-2 min-w-0">
              <div class="text-[9px] font-bold text-slate-400 uppercase">Tải máy</div>
              <div class="text-[11px] font-extrabold text-slate-700 truncate">${loadLabel}</div>
            </div>
          </div>
          ${childLinksHtml}
        </div>`;
    }).join("");
  }

  async function hardDeleteSource(id, url, url2) {
    if (!confirm("Xóa vĩnh viễn link nguồn này khỏi Cloudflare KV?\n(Hệ thống sẽ xóa trong LINK_POOL, cache node GLOBAL_SUBS, link neo #1 trong ALL_LINKS và build lại GLOBAL_ROUTER).")) return;
    toast("Đang xóa nguồn khỏi KV...");
    try {
      await aj("/api/admin/source/delete", { method: "POST", body: { id, url, url2 } });
      toast("Đã xóa vĩnh viễn link nguồn khỏi KV!");
      fetchAll();
    } catch (e) {
      toast("Lỗi xóa nguồn: " + e.message, "err");
    }
  }

  async function cleanUnusedSources() {
    const isLegacyAnchor = (l) => l && !l.orderId && String(l.email || "").trim().toLowerCase() === "auto" && String(l.linkIndex) === "1";
    const linkPoolDb = getLinkPoolDb();
    const linksDb = getLinksDb();
    const unused = linkPoolDb.filter(p => {
      if (!p || !p.url || isLockedPoolUrl(p.url)) return false;
      const activeLinks = linksDb.filter(l => {
        if (!l || isLegacyAnchor(l)) return false;
        if (p.isCombo && p.url2) return (l.orig === p.url && l.orig2 === p.url2) || (l.orig === p.url2 && l.orig2 === p.url);
        return l.orig === p.url || l.orig2 === p.url;
      });
      return activeLinks.length === 0;
    });
    if (!unused.length) return toast("Tất cả link nguồn đều đang có link ẩn hoạt động!", "info");
    if (!confirm(`Tìm thấy ${unused.length} link nguồn không có bất kỳ link ẩn nào.\nXóa sạch toàn bộ ${unused.length} nguồn này khỏi Cloudflare KV?`)) return;
    toast("Đang quét dọn các nguồn không dùng...");
    try {
      const res = await aj("/api/admin/source/clean_unused", { method: "POST" });
      toast(`Đã quét sạch ${res.deleted || unused.length} link nguồn không dùng khỏi KV!`);
      fetchAll();
    } catch (e) {
      toast("Lỗi dọn nguồn: " + e.message, "err");
    }
  }

  async function restoreLink(id) {
    const deadDb = getDeadDb();
    const l = deadDb.find(x => x.id === id);
    if (!l) return;
    const c = { ...l };
    delete c.deadDate;
    delete c.deadTs;
    const nextDead = deadDb.filter(x => x.id !== id);
    setDeadDb(nextDead);
    rmTomb(id);
    const nextLinks = getLinksDb().filter(x => x.id !== id);
    nextLinks.unshift(c);
    setLinksDb(nextLinks);
    renderDead();
    renderLinks();
    try {
      await aj("/api/deadlinks", { method: "POST", body: nextDead });
      await saveLinks();
      toast("Đã khôi phục! Nhớ Rebuild MAP.");
    } catch (e) {
      toast("Lỗi khôi phục: " + e.message, "err");
    }
  }

  async function clearDeadLinks() {
    if (!confirm("Xóa hẳn toàn bộ lịch sử đã xóa?")) return;
    getDeadDb().forEach(addTomb);
    setDeadDb([]);
    renderDead();
    try {
      await api("/api/deadlinks", { method: "DELETE" });
      toast("Đã xóa lịch sử");
    } catch (e) {
      if (e && e.message !== "401") toast("Lỗi xóa lịch sử: " + e.message, "err");
    }
  }

  return {
    switchDeadSubTab,
    deadLive,
    renderDead,
    renderDeadSources,
    hardDeleteSource,
    cleanUnusedSources,
    restoreLink,
    clearDeadLinks,
    getCurDeadTab: () => curDeadTab,
    setCurDeadTab: (v) => { curDeadTab = v; }
  };
}
