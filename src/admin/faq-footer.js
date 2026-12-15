/**
 * FAQ & Studio Footer Management Module (Zero-Hardcoding Full Customization).
 */
export function createFaqFooterModule(deps) {
  const {
    $,
    esc,
    toast,
    saveCmsDb,
    logEvent,
    getCmsDb,
    getCurSettingsTab,
    switchSettingsTab
  } = deps;

  const DEFAULT_FAQS = [
    { id: "faq_1", q: "Làm sao lấy Link cài đặt?", a: "Nhập Mã Đơn hoặc Email vào thanh tìm kiếm trên cùng." },
    { id: "faq_2", q: "VPN hỗ trợ những app nào?", a: "TikTok, Facebook, Messenger, Instagram, Telegram, Zalo, YouTube... Nhắn Admin để test." },
    { id: "faq_3", q: "Có những phương thức thanh toán nào?", a: "Ngân hàng VN (VietQR), Alipay, Weixin." },
    { id: "faq_4", q: "Đổi máy có dùng tiếp được không?", a: "Có. Tra cứu lại Mã Đơn trên web." },
    { id: "refund", q: "Hoàn tiền", a: "Website không áp dụng hoàn tiền cho đơn hàng đã mua, khách hàng vui lòng chú ý và cân nhắc khi thanh toán." }
  ];

  const DEFAULT_SYS_ROUTES = {
    order: "/portal/order",
    packages: "/portal/packages",
    guide: "/portal/guide",
    policy: "/policy"
  };

  const DEFAULT_BRAND = {
    visible: true,
    name: "VPN Trinh Hg",
    desc: "Chặn thì vượt. Lướt mượt như gió. Hệ thống hạ tầng VPN tự động hóa 100%, bảo mật & ẩn danh tuyệt đối.",
    showStatusBadge: true,
    statusText: "Hệ thống trực tuyến 24/7",
    statusColor: "emerald"
  };

  const DEFAULT_SUPPORT_BUTTONS = [
    { label: "Zalo Support", url: "https://zalo.me/0917678211", type: "link", icon: "fas fa-phone", style: "zalo" },
    { label: "Mess Support", url: "https://www.facebook.com/trinh.hg.57", type: "link", icon: "fab fa-facebook-messenger", style: "messenger" },
    { label: "WeChat", url: "", type: "wechat_modal", icon: "fab fa-weixin", style: "wechat" },
    { label: "Telegram", url: "https://t.me/hoaian57", type: "link", icon: "fab fa-telegram-plane", style: "telegram" }
  ];

  const FT_TEMPLATE = [
    {
      title: "Dịch vụ",
      visible: true,
      links: [
        { title: "Bảng giá gói cước", url: "/portal/packages", newTab: false },
        { title: "Tra cứu đơn hàng", url: "/portal/order", newTab: false },
        { title: "Kiểm tra dung lượng", url: "/portal/order", newTab: false }
      ]
    },
    {
      title: "Hướng dẫn",
      visible: true,
      links: [
        { title: "Cài đặt Android", url: "/portal/guide/android", newTab: false },
        { title: "Cài đặt iOS (iPhone/iPad)", url: "/portal/guide/ios", newTab: false },
        { title: "Cài đặt Windows", url: "/portal/guide/windows", newTab: false },
        { title: "Cài đặt macOS", url: "/portal/guide/macos", newTab: false }
      ]
    },
    {
      title: "Pháp lý",
      visible: true,
      links: [
        { title: "Chính sách sử dụng", url: "/policy/terms", newTab: false },
        { title: "Miễn trừ trách nhiệm", url: "/policy/disclaimer", newTab: false },
        { title: "Quy định hoàn tiền", url: "/policy/refund", newTab: false }
      ]
    }
  ];

  const SUPPORT_STYLES = [
    ["zalo", "Xanh Zalo"],
    ["messenger", "Xanh Facebook"],
    ["wechat", "Xanh WeChat"],
    ["telegram", "Xanh Telegram"],
    ["indigo", "Tím Indigo"],
    ["emerald", "Xanh Ngọc"],
    ["amber", "Cam Vàng"],
    ["rose", "Đỏ Hồng"],
    ["slate", "Trung tính"]
  ];

  const ftClone = (x) => JSON.parse(JSON.stringify(x));

  let adminFaqsList = [];
  let sortableFaqInstance = null;
  let ftCols = [];
  let ftBackups = [];
  let ftSupportBtns = [];
  let sortableFtColsInstance = null;
  let sortableFtLinkInstances = [];
  let curStudioPane = "footer";

  function syncExpose() {
    if (typeof window !== "undefined") {
      window.adminFaqsList = adminFaqsList;
      window.ftCols = ftCols;
      window.ftBackups = ftBackups;
      window.ftSupportBtns = ftSupportBtns;
    }
  }

  function switchFaqFooterPane(pane) {
    curStudioPane = pane === "faq" ? "faq" : "footer";
    const pFooter = $("subpane-footer");
    const pFaq = $("subpane-faq");
    const bFooter = $("btnStudioFooterPane");
    const bFaq = $("btnStudioFaqPane");
    if (pFooter) pFooter.classList.toggle("hidden", curStudioPane !== "footer");
    if (pFaq) pFaq.classList.toggle("hidden", curStudioPane !== "faq");
    if (bFooter) bFooter.classList.toggle("active", curStudioPane === "footer");
    if (bFaq) bFaq.classList.toggle("active", curStudioPane === "faq");
  }

  function loadAdminFaqs() {
    const cmsDb = getCmsDb();
    if (Array.isArray(cmsDb.faqs) && cmsDb.faqs.length) {
      adminFaqsList = cmsDb.faqs;
    } else {
      adminFaqsList = ftClone(DEFAULT_FAQS);
    }
    syncExpose();
  }

  function renderFaqAdmin() {
    if (!Array.isArray(adminFaqsList) || !adminFaqsList.length) loadAdminFaqs();
    const c = $("faqAdminRows") || $("faqListContainer");
    if (!c) return;
    c.innerHTML = adminFaqsList.map((item, idx) => {
      const hidden = item.hidden === true;
      return `
      <div data-faq-idx="${idx}" class="faq-admin-item ${hidden ? "bg-slate-50/70 opacity-75" : "bg-white"} border border-slate-200 rounded-xl p-3.5 shadow-sm space-y-2 hover:border-indigo-300 transition">
        <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="grip-faq cursor-grab text-slate-400 hover:text-indigo-600 px-1" title="Kéo để đổi vị trí"><i class="fas fa-grip-vertical"></i></span>
            <label class="prism-stt-wrap" title="Nhập số STT để đổi vị trí FAQ">#<input type="number" min="1" max="${adminFaqsList.length}" value="${idx + 1}" aria-label="Thứ tự FAQ ${idx + 1}" class="prism-stt-input" onchange="moveFaqToPosition(${idx}, this.value)" onkeydown="if(event.key==='Enter'){this.blur()}"></label>
            <span class="font-bold text-xs text-indigo-700 font-mono truncate">${esc(item.id || "faq")}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="toggleFaqVisibility(${idx})" title="${hidden ? "Đang ẩn — bấm để hiện" : "Đang hiện — bấm để ẩn"}" class="h-7 px-2 rounded-lg text-[10px] font-bold border transition ${hidden ? "bg-slate-200 text-slate-600 border-slate-300" : "bg-emerald-50 text-emerald-700 border-emerald-200"}">${hidden ? "Đang ẩn" : "Hiện"}</button>
            <button type="button" onclick="moveFaq(${idx}, -1)" ${idx === 0 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30 hover:bg-slate-200"><i class="fas fa-arrow-up text-xs"></i></button>
            <button type="button" onclick="moveFaq(${idx}, 1)" ${idx === adminFaqsList.length - 1 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30 hover:bg-slate-200"><i class="fas fa-arrow-down text-xs"></i></button>
            <button type="button" onclick="delFaq(${idx})" class="w-7 h-7 rounded-lg bg-red-50 text-red-500 hover:bg-red-500 hover:text-white transition"><i class="fas fa-trash text-xs"></i></button>
          </div>
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Câu hỏi (Q):</label>
          <input type="text" value="${esc(item.q || "")}" oninput="adminFaqsList[${idx}].q = this.value" class="w-full p-2 text-xs border border-slate-200 rounded-lg font-bold bg-white outline-none focus:border-indigo-500">
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Câu trả lời (A):</label>
          <textarea rows="2" oninput="adminFaqsList[${idx}].a = this.value" class="w-full p-2 text-xs border border-slate-200 rounded-lg bg-white outline-none focus:border-indigo-500 leading-relaxed">${esc(item.a || "")}</textarea>
        </div>
      </div>`;
    }).join("") || '<div class="text-xs text-slate-400 italic p-4 text-center">Chưa có câu hỏi FAQ nào. Bấm "+ Thêm câu hỏi" để thêm mới.</div>';

    if (typeof Sortable !== "undefined") {
      if (sortableFaqInstance) sortableFaqInstance.destroy();
      sortableFaqInstance = new Sortable(c, {
        handle: ".grip-faq",
        animation: 150,
        delay: 80,
        delayOnTouchOnly: true,
        touchStartThreshold: 4,
        onEnd: (evt) => {
          if (evt.oldIndex === evt.newIndex) return;
          const [moved] = adminFaqsList.splice(evt.oldIndex, 1);
          adminFaqsList.splice(evt.newIndex, 0, moved);
          setTimeout(() => renderFaqAdmin(), 0);
        }
      });
    }
  }

  function addNewFaq() {
    const nextId = "faq_" + (adminFaqsList.length + 1);
    adminFaqsList.push({ id: nextId, q: "Câu hỏi thường gặp mới", a: "Câu trả lời...", hidden: false });
    renderFaqAdmin();
    toast("Đã thêm câu hỏi mới, hãy nhập nội dung và bấm LƯU FAQ.");
  }

  function delFaq(idx) {
    if (!confirm(`Xóa câu hỏi #${idx + 1}?`)) return;
    adminFaqsList.splice(idx, 1);
    renderFaqAdmin();
    toast("Đã xóa câu hỏi.");
  }

  function toggleFaqVisibility(idx) {
    if (!adminFaqsList[idx]) return;
    adminFaqsList[idx].hidden = !adminFaqsList[idx].hidden;
    renderFaqAdmin();
  }

  function moveFaq(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= adminFaqsList.length) return;
    const [item] = adminFaqsList.splice(idx, 1);
    adminFaqsList.splice(target, 0, item);
    renderFaqAdmin();
  }

  function moveFaqToPosition(fromIdx, rawPos) {
    const total = adminFaqsList.length;
    if (fromIdx < 0 || fromIdx >= total) return;
    const parsed = parseInt(String(rawPos || "").trim(), 10);
    if (isNaN(parsed)) {
      renderFaqAdmin();
      return;
    }
    const targetIdx = Math.min(Math.max(parsed, 1), total) - 1;
    if (targetIdx !== fromIdx) {
      const [moved] = adminFaqsList.splice(fromIdx, 1);
      adminFaqsList.splice(targetIdx, 0, moved);
    }
    renderFaqAdmin();
  }

  async function saveFaqs() {
    const cmsDb = getCmsDb();
    cmsDb.faqs = ftClone(adminFaqsList);
    try {
      await saveCmsDb({ faqs: cmsDb.faqs });
      toast(`Đã lưu ${adminFaqsList.length} câu hỏi FAQ và đồng bộ sang Trang chủ thành công!`);
      logEvent("ok", "FAQ", `Lưu ${adminFaqsList.length} câu hỏi`);
    } catch (e) {
      toast("Lỗi lưu FAQ: " + e.message, "err");
    }
  }

  function switchFaqSubTab(tab, fromHistory = false) {
    if (getCurSettingsTab() !== "faqfooter") switchSettingsTab("faqfooter", fromHistory);
    else {
      renderFaqAdmin();
      loadFooterConfigUI();
    }
    switchFaqFooterPane(tab === "faq" ? "faq" : "footer");
  }

  function normRouteInput(val, def) {
    if (!val || typeof val !== "string") return def;
    let s = val.trim();
    if (!s) return def;
    if (!s.startsWith("/")) s = "/" + s;
    s = s.replace(/\/+$/, "");
    return s || def;
  }

  function loadRoutesConfigUI() {
    const cmsDb = getCmsDb();
    const r = (cmsDb && cmsDb.settings && cmsDb.settings.routes) || {};
    if ($("rtOrder")) $("rtOrder").value = r.order || "";
    if ($("rtPackages")) $("rtPackages").value = r.packages || "";
    if ($("rtGuide")) $("rtGuide").value = r.guide || "";
    if ($("rtPolicy")) $("rtPolicy").value = r.policy || "";
  }

  async function saveRoutesConfig() {
    const o = normRouteInput($("rtOrder")?.value, DEFAULT_SYS_ROUTES.order);
    const p = normRouteInput($("rtPackages")?.value, DEFAULT_SYS_ROUTES.packages);
    const g = normRouteInput($("rtGuide")?.value, DEFAULT_SYS_ROUTES.guide);
    const pol = normRouteInput($("rtPolicy")?.value, DEFAULT_SYS_ROUTES.policy);

    const set = new Set([o, p, g, pol]);
    if (set.size < 4) {
      toast("Lỗi: Các đường dẫn không được trùng nhau!", "err");
      return;
    }

    const cmsDb = getCmsDb();
    cmsDb.settings = cmsDb.settings || {};
    cmsDb.settings.routes = { order: o, packages: p, guide: g, policy: pol };
    if ($("rtOrder")) $("rtOrder").value = o === DEFAULT_SYS_ROUTES.order ? "" : o;
    if ($("rtPackages")) $("rtPackages").value = p === DEFAULT_SYS_ROUTES.packages ? "" : p;
    if ($("rtGuide")) $("rtGuide").value = g === DEFAULT_SYS_ROUTES.guide ? "" : g;
    if ($("rtPolicy")) $("rtPolicy").value = pol === DEFAULT_SYS_ROUTES.policy ? "" : pol;

    try {
      await saveCmsDb({ settings: { routes: cmsDb.settings.routes } });
      toast("Đã lưu Cấu hình Đường dẫn Hệ thống thành công!");
      logEvent("ok", "Routes", `Cấu hình routes: ${o}, ${p}, ${g}, ${pol}`);
    } catch (e) {
      toast("Lỗi lưu routes: " + e.message, "err");
    }
  }

  function ftColsFromDb(ft) {
    if (Array.isArray(ft.columns) && ft.columns.length) {
      return ftClone(ft.columns).map(c => ({ visible: true, ...c }));
    }
    const legacy = [["Dịch vụ", ft.services], ["Hướng dẫn", ft.guides], ["Pháp lý", ft.legal]]
      .filter(x => Array.isArray(x[1]) && x[1].length)
      .map(x => ({ title: x[0], visible: true, links: ftClone(x[1]) }));
    if (legacy.length) return legacy;
    return ftClone(FT_TEMPLATE);
  }

  function renderFtCols() {
    const w = $("footerColsWrap") || $("ftColsWrap");
    if (!w) return;
    if (sortableFtColsInstance) { sortableFtColsInstance.destroy(); sortableFtColsInstance = null; }
    sortableFtLinkInstances.forEach(s => { try { s.destroy(); } catch {} });
    sortableFtLinkInstances = [];
    if ($("ftColCountBadge")) $("ftColCountBadge").textContent = `${ftCols.length} cột`;
    w.innerHTML = ftCols.map((c, ci) => {
      const colVisible = c.visible !== false;
      return `
      <div data-col-idx="${ci}" class="ft-col-item border border-slate-200 rounded-2xl p-3 ${colVisible ? "bg-slate-50/70" : "bg-slate-100/80 opacity-75"} space-y-2.5 transition hover:border-indigo-300">
        <div class="flex items-center gap-1.5 pb-2 border-b border-slate-200">
          <span class="grip-ft-col cursor-grab text-slate-400 hover:text-indigo-600 px-0.5" title="Kéo để đổi vị trí cột"><i class="fas fa-grip-vertical"></i></span>
          <label class="prism-stt-wrap" title="Nhập STT để đổi vị trí cột">#<input type="number" min="1" max="${ftCols.length}" value="${ci + 1}" aria-label="Thứ tự cột ${ci + 1}" class="prism-stt-input" onchange="moveFtColToPosition(${ci}, this.value)" onkeydown="if(event.key==='Enter'){this.blur()}"></label>
          <input value="${esc(c.title || "")}" oninput="ftCols[${ci}].title=this.value" placeholder="Tên cột..." class="flex-1 min-w-0 p-1.5 text-xs font-black border border-slate-200 rounded-lg bg-white uppercase outline-none focus:border-indigo-500">
          <button type="button" onclick="ftToggleColVis(${ci})" title="${colVisible ? "Ẩn cột" : "Hiện cột"}" class="h-7 px-2 rounded-lg text-[10px] font-bold border transition shrink-0 ${colVisible ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-200 text-slate-600 border-slate-300"}">${colVisible ? "Hiện" : "Ẩn"}</button>
          <button type="button" onclick="ftDelCol(${ci})" title="Xóa cả cột" class="w-7 h-7 rounded-lg bg-red-50 text-red-500 hover:bg-red-500 hover:text-white flex items-center justify-center text-xs shrink-0 transition"><i class="fas fa-trash"></i></button>
        </div>
        <div class="ft-links-wrap space-y-2" data-col="${ci}">${(c.links || []).map((l, li) => `
          <div class="ft-link-item bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs space-y-1.5 transition hover:border-indigo-300">
            <div class="flex items-center gap-1.5">
              <span class="grip-ft-link cursor-grab text-slate-300 hover:text-indigo-600 px-0.5"><i class="fas fa-grip-vertical text-xs"></i></span>
              <label class="prism-stt-wrap" title="Nhập STT để đổi vị trí liên kết">#<input type="number" min="1" max="${(c.links || []).length}" value="${li + 1}" aria-label="Thứ tự liên kết ${li + 1}" class="prism-stt-input" onchange="moveFtLinkToPosition(${ci}, ${li}, this.value)" onkeydown="if(event.key==='Enter'){this.blur()}"></label>
              <input value="${esc(l.title || "")}" oninput="ftCols[${ci}].links[${li}].title=this.value" placeholder="Tên hiển thị..." class="flex-1 min-w-0 p-1 text-xs border border-slate-200 rounded-lg outline-none font-bold text-slate-800 focus:border-indigo-500">
              <button type="button" onclick="ftDelLink(${ci},${li})" title="Xóa liên kết" class="text-red-400 hover:text-red-600 px-1 text-xs shrink-0"><i class="fas fa-times"></i></button>
            </div>
            <div class="flex items-center gap-1.5 pl-4">
              <span class="text-[10px] font-bold text-indigo-500 shrink-0">URL:</span>
              <input list="ftUrlPresets" value="${esc(l.url || "")}" oninput="ftCols[${ci}].links[${li}].url=this.value" placeholder="/portal/guide hoặc https://..." class="flex-1 min-w-0 p-1 text-xs border border-slate-200 rounded-lg outline-none font-mono text-indigo-700 focus:border-indigo-500 bg-slate-50 focus:bg-white">
              <label class="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 shrink-0 cursor-pointer select-none" title="Mở liên kết trong tab mới">
                <input type="checkbox" ${l.newTab ? "checked" : ""} onchange="ftCols[${ci}].links[${li}].newTab=this.checked" class="accent-indigo-600">
                <span>Tab mới</span>
              </label>
            </div>
          </div>`).join("") || '<div class="text-[10px] text-slate-400 italic text-center py-2">Cột trống</div>'}</div>
        <button type="button" onclick="ftAddLink(${ci})" class="w-full text-xs font-bold text-indigo-600 border border-dashed border-indigo-300 rounded-xl py-1.5 hover:bg-indigo-50 transition"><i class="fas fa-plus mr-1"></i>Thêm liên kết</button>
      </div>`;
    }).join("") || '<div class="col-span-full text-xs text-slate-400 italic p-3 border border-dashed border-slate-300 rounded-xl text-center">Chưa có cột nào.</div>';

    if (typeof Sortable !== "undefined") {
      sortableFtColsInstance = new Sortable(w, {
        handle: ".grip-ft-col",
        animation: 150,
        delay: 80,
        delayOnTouchOnly: true,
        touchStartThreshold: 4,
        onEnd: (evt) => {
          if (evt.oldIndex === evt.newIndex) return;
          const [moved] = ftCols.splice(evt.oldIndex, 1);
          ftCols.splice(evt.newIndex, 0, moved);
          setTimeout(() => renderFtCols(), 0);
        }
      });
      w.querySelectorAll(".ft-links-wrap").forEach(el => {
        const colIdx = Number(el.dataset.col);
        sortableFtLinkInstances.push(new Sortable(el, {
          handle: ".grip-ft-link",
          animation: 150,
          delay: 80,
          delayOnTouchOnly: true,
          touchStartThreshold: 4,
          onEnd: (evt) => {
            if (evt.oldIndex === evt.newIndex) return;
            const [movedLink] = ftCols[colIdx].links.splice(evt.oldIndex, 1);
            ftCols[colIdx].links.splice(evt.newIndex, 0, movedLink);
            setTimeout(() => renderFtCols(), 0);
          }
        }));
      });
    }
  }

  function renderFtBackups() {
    const w = $("ftBackupsWrap");
    if (!w) return;
    if ($("ftBackupCountBadge")) $("ftBackupCountBadge").textContent = `${ftBackups.length} web`;
    w.innerHTML = ftBackups.map((b, i) => `
      <div class="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5">
        <div class="flex items-center gap-1.5">
          <span class="font-mono text-[10px] font-bold text-slate-400">#${i + 1}</span>
          <input type="text" value="${esc(b.name || "")}" oninput="ftBackups[${i}].name=this.value" placeholder="Tên: Web ${i + 1}" class="flex-1 min-w-0 p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white outline-none focus:border-indigo-500">
          <button type="button" onclick="ftMoveBackup(${i},-1)" ${i === 0 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30"><i class="fas fa-arrow-up text-[10px]"></i></button>
          <button type="button" onclick="ftMoveBackup(${i},1)" ${i === ftBackups.length - 1 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30"><i class="fas fa-arrow-down text-[10px]"></i></button>
          <button type="button" onclick="ftDelBackup(${i})" class="w-7 h-7 rounded-lg bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition"><i class="fas fa-trash text-[10px]"></i></button>
        </div>
        <input type="text" value="${esc(b.url || "")}" oninput="ftBackups[${i}].url=this.value" placeholder="https://..." class="w-full p-1.5 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white font-mono text-[11px] text-indigo-700 outline-none focus:border-indigo-500">
      </div>
    `).join("") || '<div class="text-xs text-slate-400 italic text-center py-3 border border-dashed border-slate-300 rounded-xl">Chưa có web dự phòng nào. Bấm "Thêm web" để tạo mới.</div>';
  }

  function renderFtSupportBtns() {
    const w = $("ftSupportBtnsWrap");
    if (!w) return;
    if ($("ftSupportCountBadge")) $("ftSupportCountBadge").textContent = `${ftSupportBtns.length} nút`;
    w.innerHTML = ftSupportBtns.map((btn, i) => `
      <div class="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
        <div class="flex items-center gap-1.5">
          <span class="font-mono text-[10px] font-bold text-slate-400">#${i + 1}</span>
          <input type="text" value="${esc(btn.label || "")}" oninput="ftSupportBtns[${i}].label=this.value" placeholder="Nhãn nút (VD: Zalo Support)" class="flex-1 min-w-0 p-1.5 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-indigo-500">
          <button type="button" onclick="ftMoveSupportBtn(${i},-1)" ${i === 0 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30"><i class="fas fa-arrow-up text-[10px]"></i></button>
          <button type="button" onclick="ftMoveSupportBtn(${i},1)" ${i === ftSupportBtns.length - 1 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30"><i class="fas fa-arrow-down text-[10px]"></i></button>
          <button type="button" onclick="ftDelSupportBtn(${i})" class="w-7 h-7 rounded-lg bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition"><i class="fas fa-trash text-[10px]"></i></button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          <select onchange="ftSupportBtns[${i}].type=this.value;renderFtSupportBtns()" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-slate-50">
            <option value="link" ${btn.type !== "wechat_modal" ? "selected" : ""}>Mở URL / Liên kết</option>
            <option value="wechat_modal" ${btn.type === "wechat_modal" ? "selected" : ""}>Popup QR WeChat</option>
          </select>
          <input type="text" value="${esc(btn.icon || "fas fa-headset")}" oninput="ftSupportBtns[${i}].icon=this.value" placeholder="Icon FA (VD: fab fa-telegram-plane)" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono bg-slate-50">
          <select onchange="ftSupportBtns[${i}].style=this.value" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-slate-50">
            ${SUPPORT_STYLES.map(([k, lbl]) => `<option value="${k}" ${(btn.style || "indigo") === k ? "selected" : ""}>${lbl}</option>`).join("")}
          </select>
        </div>
        ${btn.type === "wechat_modal" ? '<div class="text-[10px] text-emerald-700 font-semibold px-1"><i class="fas fa-qrcode mr-1"></i>Bấm vào sẽ mở modal quét mã QR WeChat của web</div>' : `<input type="text" value="${esc(btn.url || "")}" oninput="ftSupportBtns[${i}].url=this.value" placeholder="URL đích (https://..., mailto:..., tel:...)" class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono text-indigo-700 bg-slate-50 focus:bg-white outline-none focus:border-indigo-500">`}
      </div>
    `).join("") || '<div class="text-xs text-slate-400 italic text-center py-3 border border-dashed border-slate-300 rounded-xl">Chưa có nút hỗ trợ nào.</div>';
  }

  function ftAddCol() { ftCols.push({ title: "Cột mới", visible: true, links: [] }); renderFtCols(); }
  function ftToggleColVis(ci) { if (ftCols[ci]) { ftCols[ci].visible = ftCols[ci].visible === false; renderFtCols(); } }
  function ftDelCol(ci) { if (!confirm("Xóa cả cột này và mọi link trong cột?")) return; ftCols.splice(ci, 1); renderFtCols(); }
  function ftAddLink(ci) { (ftCols[ci].links = ftCols[ci].links || []).push({ title: "Liên kết mới", url: "/portal/guide", newTab: false }); renderFtCols(); }
  function ftDelLink(ci, li) { ftCols[ci].links.splice(li, 1); renderFtCols(); }

  function ftAddBackup() { ftBackups.push({ name: `Web ${ftBackups.length + 1}`, url: "" }); renderFtBackups(); }
  function ftDelBackup(i) { ftBackups.splice(i, 1); renderFtBackups(); }
  function ftMoveBackup(i, d) {
    const j = i + d;
    if (j < 0 || j >= ftBackups.length) return;
    [ftBackups[i], ftBackups[j]] = [ftBackups[j], ftBackups[i]];
    renderFtBackups();
  }

  function ftAddSupportBtn() {
    ftSupportBtns.push({ label: "Hỗ trợ mới", url: "https://", type: "link", icon: "fas fa-headset", style: "indigo" });
    renderFtSupportBtns();
  }
  function ftDelSupportBtn(i) { ftSupportBtns.splice(i, 1); renderFtSupportBtns(); }
  function ftMoveSupportBtn(i, d) {
    const j = i + d;
    if (j < 0 || j >= ftSupportBtns.length) return;
    [ftSupportBtns[i], ftSupportBtns[j]] = [ftSupportBtns[j], ftSupportBtns[i]];
    renderFtSupportBtns();
  }

  function moveFtColToPosition(fromIdx, rawPos) {
    const total = ftCols.length;
    if (fromIdx < 0 || fromIdx >= total) return;
    const parsed = parseInt(String(rawPos || "").trim(), 10);
    if (isNaN(parsed)) { renderFtCols(); return; }
    const targetIdx = Math.min(Math.max(parsed, 1), total) - 1;
    if (targetIdx !== fromIdx) {
      const [moved] = ftCols.splice(fromIdx, 1);
      ftCols.splice(targetIdx, 0, moved);
    }
    renderFtCols();
  }

  function moveFtLinkToPosition(colIdx, fromIdx, rawPos) {
    const col = ftCols[colIdx];
    if (!col || !Array.isArray(col.links)) return;
    const total = col.links.length;
    if (fromIdx < 0 || fromIdx >= total) return;
    const parsed = parseInt(String(rawPos || "").trim(), 10);
    if (isNaN(parsed)) { renderFtCols(); return; }
    const targetIdx = Math.min(Math.max(parsed, 1), total) - 1;
    if (targetIdx !== fromIdx) {
      const [moved] = col.links.splice(fromIdx, 1);
      col.links.splice(targetIdx, 0, moved);
    }
    renderFtCols();
  }

  function loadFooterConfigUI() {
    loadRoutesConfigUI();
    const cmsDb = getCmsDb();
    const ft = cmsDb.footer || {};
    const br = { ...DEFAULT_BRAND, ...(ft.brand && typeof ft.brand === "object" ? ft.brand : {}) };
    if ($("ftBrandVisible")) $("ftBrandVisible").checked = br.visible !== false;
    if ($("ftBrandName")) $("ftBrandName").value = br.name || "";
    if ($("ftBrandDesc")) $("ftBrandDesc").value = br.desc || "";
    if ($("ftBrandBadgeShow")) $("ftBrandBadgeShow").checked = br.showStatusBadge !== false;
    if ($("ftBrandBadgeText")) $("ftBrandBadgeText").value = br.statusText || "";
    if ($("ftBrandBadgeColor")) $("ftBrandBadgeColor").value = br.statusColor || "emerald";
    if ($("ftCopyright")) $("ftCopyright").value = ft.copyright !== undefined ? ft.copyright : "© 2026 VPN Trinh Hg. All rights reserved.";
    if ($("ftBottomNote")) $("ftBottomNote").value = ft.bottomNote || "";

    const bkSec = ft.backupsSection && typeof ft.backupsSection === "object" ? ft.backupsSection : {};
    if ($("ftBackupsVisible")) $("ftBackupsVisible").checked = bkSec.visible !== false;
    if ($("ftBackupsTitle")) $("ftBackupsTitle").value = bkSec.title || "Web dự phòng";
    const bkList = Array.isArray(bkSec.items) ? bkSec.items : (Array.isArray(ft.backups) ? ft.backups : []);
    ftBackups = bkList.length ? ftClone(bkList) : [];

    const supSec = ft.supportButtons && typeof ft.supportButtons === "object" ? ft.supportButtons : {};
    if ($("ftSupportVisible")) $("ftSupportVisible").checked = supSec.visible !== false;
    ftSupportBtns = Array.isArray(supSec.items) ? ftClone(supSec.items) : ftClone(DEFAULT_SUPPORT_BUTTONS);

    if ($("ftTermsText")) $("ftTermsText").value = ft.terms || "";
    if ($("ftDisclaimerText")) $("ftDisclaimerText").value = ft.disclaimer || "";
    if ($("ftRefundText")) $("ftRefundText").value = ft.refund || "";

    ftCols = ftColsFromDb(ft);
    syncExpose();
    renderFtCols();
    renderFtBackups();
    renderFtSupportBtns();
  }

  async function saveFooterConfig() {
    if ($("rtOrder")) await saveRoutesConfig();
    const cmsDb = getCmsDb();
    const cleanBackups = ftBackups
      .map((b, idx) => ({ name: (b.name || "").trim() || `Web ${idx + 1}`, url: (b.url || "").trim() }))
      .filter(b => b.url);
    const cleanSupport = ftSupportBtns
      .map(s => ({
        label: (s.label || "").trim(),
        type: s.type === "wechat_modal" ? "wechat_modal" : "link",
        url: (s.url || "").trim(),
        icon: (s.icon || "fas fa-headset").trim(),
        style: s.style || "indigo"
      }))
      .filter(s => s.label && (s.type === "wechat_modal" || s.url));

    const prev = cmsDb.footer && typeof cmsDb.footer === "object" ? cmsDb.footer : {};
    cmsDb.footer = {
      ...prev,
      showFullFooter: prev.showFullFooter !== false,
      brand: {
        visible: $("ftBrandVisible") ? !!$("ftBrandVisible").checked : true,
        name: ($("ftBrandName")?.value || "").trim() || DEFAULT_BRAND.name,
        desc: ($("ftBrandDesc")?.value || "").trim(),
        showStatusBadge: $("ftBrandBadgeShow") ? !!$("ftBrandBadgeShow").checked : true,
        statusText: ($("ftBrandBadgeText")?.value || "").trim(),
        statusColor: $("ftBrandBadgeColor")?.value || "emerald"
      },
      backups: cleanBackups,
      backupsSection: {
        visible: $("ftBackupsVisible") ? !!$("ftBackupsVisible").checked : true,
        title: ($("ftBackupsTitle")?.value || "").trim() || "Web dự phòng",
        items: cleanBackups
      },
      supportButtons: {
        visible: $("ftSupportVisible") ? !!$("ftSupportVisible").checked : true,
        items: cleanSupport
      },
      copyright: ($("ftCopyright")?.value || "").trim(),
      bottomNote: ($("ftBottomNote")?.value || "").trim(),
      columns: ftCols.map(c => ({
        title: (c.title || "").trim(),
        visible: c.visible !== false,
        links: (c.links || []).filter(l => (l.title || "").trim()).map(l => ({
          title: l.title.trim(),
          url: (l.url || "").trim() || "#",
          newTab: !!l.newTab
        }))
      })),
      terms: ($("ftTermsText")?.value || "").trim(),
      disclaimer: ($("ftDisclaimerText")?.value || "").trim(),
      refund: ($("ftRefundText")?.value || "").trim()
    };

    try {
      await saveCmsDb({ footer: cmsDb.footer });
      toast("Đã lưu toàn bộ cấu hình Footer, Routes & Pháp lý thành công!");
      logEvent("ok", "Footer", "Lưu cấu hình Studio Footer & Routes");
    } catch (e) {
      toast("Lỗi lưu footer: " + e.message, "err");
    }
  }

  return {
    DEFAULT_FAQS,
    DEFAULT_SYS_ROUTES,
    FT_TEMPLATE,
    ftClone,
    loadAdminFaqs,
    renderFaqAdmin,
    addNewFaq,
    delFaq,
    toggleFaqVisibility,
    moveFaq,
    moveFaqToPosition,
    saveFaqs,
    switchFaqSubTab,
    switchFaqFooterPane,
    normRouteInput,
    loadRoutesConfigUI,
    saveRoutesConfig,
    ftColsFromDb,
    renderFtCols,
    ftAddCol,
    ftToggleColVis,
    ftDelCol,
    ftAddLink,
    ftDelLink,
    ftAddBackup,
    ftDelBackup,
    ftMoveBackup,
    ftAddSupportBtn,
    ftDelSupportBtn,
    ftMoveSupportBtn,
    moveFtColToPosition,
    moveFtLinkToPosition,
    loadFooterConfigUI,
    saveFooterConfig,
    getAdminFaqsList: () => adminFaqsList,
    setAdminFaqsList: (v) => { adminFaqsList = Array.isArray(v) ? v : []; },
    getFtCols: () => ftCols,
    setFtCols: (v) => { ftCols = Array.isArray(v) ? v : []; }
  };
}
