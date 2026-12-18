/**
 * FAQ & Studio Footer Management Module (Zero-Hardcoding Full Customization).
 */
export function createFaqFooterModule(deps) {
  const {
    $,
    esc,
    toast,
    saveCmsDb,
    broadcastAdminSync,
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

  const WP_WIDGET_META = {
    brand: { label: "Thương hiệu & Trạng thái", icon: "fas fa-shield-halved", color: "text-indigo-600 bg-indigo-50 border-indigo-200" },
    menu: { label: "Menu Liên kết", icon: "fas fa-list-ul", color: "text-sky-600 bg-sky-50 border-sky-200" },
    text_html: { label: "Văn bản / HTML", icon: "fas fa-align-left", color: "text-slate-700 bg-slate-100 border-slate-300" },
    image_qr: { label: "Ảnh / Mã QR", icon: "fas fa-qrcode", color: "text-purple-600 bg-purple-50 border-purple-200" },
    cta_box: { label: "Hộp CTA Nổi bật", icon: "fas fa-bullhorn", color: "text-emerald-600 bg-emerald-50 border-emerald-200" },
    support_btns: { label: "Cụm nút Hỗ trợ", icon: "fas fa-headset", color: "text-teal-600 bg-teal-50 border-teal-200" },
    backups: { label: "Web dự phòng", icon: "fas fa-server", color: "text-amber-600 bg-amber-50 border-amber-200" }
  };

  let ftWpBuilder = {
    enabled: false,
    theme: { style: "default", paddingY: "normal", showTopBorder: true },
    rows: [],
    bottomBar: { layout: "split", showSupportBtns: true, showCopyright: true }
  };
  let ftWpPreviewTheme = "light";
  let ftWpPreviewDevice = "desktop";
  let sortableFtWpWidgetInstances = [];

  const uid = (p) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  function makeDefaultWpWidget(type) {
    const id = uid("w");
    if (type === "brand") {
      return { id, type, collapsed: false, data: { name: DEFAULT_BRAND.name, desc: DEFAULT_BRAND.desc, showStatusBadge: true, statusText: DEFAULT_BRAND.statusText, statusColor: "emerald" } };
    }
    if (type === "menu") {
      return { id, type, collapsed: false, data: { title: "Liên kết nhanh", links: [{ title: "Bảng giá VPN", url: "/portal/packages", newTab: false }, { title: "Hướng dẫn cài đặt", url: "/portal/guide", newTab: false }] } };
    }
    if (type === "text_html") {
      return { id, type, collapsed: false, data: { title: "Giới thiệu & Hỗ trợ", align: "left", html: "<p>Hỗ trợ kỹ thuật trực tuyến <strong>08:00 – 23:00</strong> hàng ngày.</p>" } };
    }
    if (type === "image_qr") {
      return { id, type, collapsed: false, data: { title: "Quét mã liên hệ", imageUrl: "/assets/qr/weixin.jpg", caption: "Quét bằng ứng dụng để kết nối", linkUrl: "", size: "md", rounded: true } };
    }
    if (type === "cta_box") {
      return { id, type, collapsed: false, data: { title: "Cần tư vấn gói phù hợp?", desc: "Xem ngay hướng dẫn cài đặt hoặc mở cổng tra cứu đơn hàng.", btnText: "Mở Cổng Đơn Hàng", btnUrl: "/portal/order", theme: "indigo" } };
    }
    if (type === "support_btns") {
      return { id, type, collapsed: false, data: { title: "Kênh hỗ trợ nhanh", layout: "pills" } };
    }
    if (type === "backups") {
      return { id, type, collapsed: false, data: { title: "Web dự phòng" } };
    }
    return { id, type: "text_html", collapsed: false, data: { title: "Block", html: "" } };
  }

  function syncExpose() {
    if (typeof window !== "undefined") {
      window.adminFaqsList = adminFaqsList;
      window.ftCols = ftCols;
      window.ftBackups = ftBackups;
      window.ftSupportBtns = ftSupportBtns;
      window.ftWpBuilder = ftWpBuilder;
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

    const prev = cmsDb.footer && typeof cmsDb.footer === "object" ? cmsDb.footer : {};
    ftWpBuilder = {
      enabled: $("ftWpEnabled") ? !!$("ftWpEnabled").checked : !!ftWpBuilder.enabled,
      theme: {
        style: $("ftWpThemeStyle") ? $("ftWpThemeStyle").value : (ftWpBuilder.theme?.style || "default"),
        paddingY: $("ftWpPaddingY") ? $("ftWpPaddingY").value : (ftWpBuilder.theme?.paddingY || "normal"),
        showTopBorder: true
      },
      rows: ftClone(Array.isArray(ftWpBuilder.rows) ? ftWpBuilder.rows : []),
      bottomBar: {
        layout: $("ftWpBottomLayout") ? $("ftWpBottomLayout").value : (ftWpBuilder.bottomBar?.layout || "split"),
        showSupportBtns: $("ftWpShowBottomSupport") ? !!$("ftWpShowBottomSupport").checked : true,
        showCopyright: $("ftWpShowBottomCopyright") ? !!$("ftWpShowBottomCopyright").checked : true
      }
    };

    ftCols = ftColsFromDb(ft);
    syncExpose();
    renderFtCols();
    renderFtBackups();
    renderFtSupportBtns();
    renderFtWpStudio();
  }

  function ftWpConvertFromLegacy(notify = true) {
    const brandData = {
      name: ($("ftBrandName")?.value || "").trim() || DEFAULT_BRAND.name,
      desc: ($("ftBrandDesc")?.value || "").trim() || DEFAULT_BRAND.desc,
      showStatusBadge: $("ftBrandBadgeShow") ? !!$("ftBrandBadgeShow").checked : true,
      statusText: ($("ftBrandBadgeText")?.value || "").trim() || DEFAULT_BRAND.statusText,
      statusColor: $("ftBrandBadgeColor")?.value || "emerald"
    };
    const activeCols = (Array.isArray(ftCols) && ftCols.length ? ftCols : FT_TEMPLATE).filter(c => c.visible !== false);
    const hasBk = Array.isArray(ftBackups) && ftBackups.some(b => b && b.url);
    const cols = [{ id: uid("col"), span: 4, widgets: [{ id: uid("w"), type: "brand", collapsed: false, data: brandData }] }];
    const linkColCount = activeCols.length + (hasBk ? 1 : 0);
    const perSpan = linkColCount > 0 ? Math.max(2, Math.floor(8 / Math.min(4, linkColCount))) : 4;
    activeCols.slice(0, 4).forEach(c => {
      cols.push({
        id: uid("col"),
        span: perSpan,
        widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: c.title || "Liên kết", links: ftClone(c.links || []) } }]
      });
    });
    if (hasBk) {
      cols.push({
        id: uid("col"),
        span: perSpan,
        widgets: [{ id: uid("w"), type: "backups", collapsed: false, data: { title: ($("ftBackupsTitle")?.value || "").trim() || "Web dự phòng" } }]
      });
    }
    ftWpBuilder.rows = [{ id: uid("row"), label: "Hàng chính", visible: true, columns: cols }];
    syncExpose();
    renderFtWpStudio();
    if (notify) toast("Đã chuyển đổi cấu trúc Footer cũ sang WordPress Builder!");
  }

  function ftWpApplyPreset(key) {
    const brandW = { id: uid("w"), type: "brand", collapsed: false, data: ftClone(DEFAULT_BRAND) };
    if (key === "saas_4col") {
      ftWpBuilder.rows = [{
        id: uid("row"), label: "4 Cột SaaS chuẩn", visible: true,
        columns: [
          { id: uid("c"), span: 4, widgets: [brandW] },
          { id: uid("c"), span: 3, widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: "Dịch vụ", links: ftClone(FT_TEMPLATE[0].links) } }] },
          { id: uid("c"), span: 3, widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: "Hướng dẫn", links: ftClone(FT_TEMPLATE[1].links) } }] },
          { id: uid("c"), span: 2, widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: "Pháp lý", links: ftClone(FT_TEMPLATE[2].links) } }] }
        ]
      }];
      ftWpBuilder.theme = { style: "default", paddingY: "normal", showTopBorder: true };
      ftWpBuilder.bottomBar = { layout: "split", showSupportBtns: true, showCopyright: true };
    } else if (key === "brand_cta_3col") {
      ftWpBuilder.rows = [{
        id: uid("row"), label: "3 Cột Thương mại + CTA", visible: true,
        columns: [
          { id: uid("c"), span: 4, widgets: [brandW, makeDefaultWpWidget("support_btns")] },
          { id: uid("c"), span: 4, widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: "Dịch vụ & Hướng dẫn", links: [...ftClone(FT_TEMPLATE[0].links), ...ftClone(FT_TEMPLATE[1].links.slice(0, 2))] } }] },
          { id: uid("c"), span: 4, widgets: [makeDefaultWpWidget("cta_box")] }
        ]
      }];
      ftWpBuilder.theme = { style: "tinted", paddingY: "spacious", showTopBorder: true };
      ftWpBuilder.bottomBar = { layout: "centered", showSupportBtns: false, showCopyright: true };
    } else {
      ftWpBuilder.rows = [{
        id: uid("row"), label: "2 Cột Gọn nhẹ", visible: true,
        columns: [
          { id: uid("c"), span: 6, widgets: [brandW] },
          { id: uid("c"), span: 3, widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: "Hướng dẫn", links: ftClone(FT_TEMPLATE[1].links.slice(0, 3)) } }] },
          { id: uid("c"), span: 3, widgets: [{ id: uid("w"), type: "menu", collapsed: false, data: { title: "Pháp lý", links: ftClone(FT_TEMPLATE[2].links) } }] }
        ]
      }];
      ftWpBuilder.theme = { style: "default", paddingY: "compact", showTopBorder: true };
      ftWpBuilder.bottomBar = { layout: "split", showSupportBtns: true, showCopyright: true };
    }
    ftWpBuilder.enabled = true;
    syncExpose();
    renderFtWpStudio();
    toast("Đã áp dụng bố cục mẫu WordPress Footer!");
  }

  function ftWpToggleMode(on) {
    ftWpBuilder.enabled = !!on;
    if (ftWpBuilder.enabled && (!Array.isArray(ftWpBuilder.rows) || !ftWpBuilder.rows.length)) {
      ftWpConvertFromLegacy(false);
    } else {
      syncExpose();
      renderFtWpStudio();
    }
  }

  function ftWpUpdateTheme() {
    ftWpBuilder.theme = {
      style: $("ftWpThemeStyle")?.value || "default",
      paddingY: $("ftWpPaddingY")?.value || "normal",
      showTopBorder: true
    };
    ftWpBuilder.bottomBar = {
      layout: $("ftWpBottomLayout")?.value || "split",
      showSupportBtns: $("ftWpShowBottomSupport") ? !!$("ftWpShowBottomSupport").checked : true,
      showCopyright: $("ftWpShowBottomCopyright") ? !!$("ftWpShowBottomCopyright").checked : true
    };
    ftWpRenderPreview();
  }

  function ftWpSetPreviewTheme(t) {
    ftWpPreviewTheme = t === "dark" ? "dark" : "light";
    if ($("btnFtPvLight") && $("btnFtPvDark")) {
      $("btnFtPvLight").className = ftWpPreviewTheme === "light" ? "px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 transition" : "px-2.5 py-1 rounded-md text-slate-500 transition";
      $("btnFtPvDark").className = ftWpPreviewTheme === "dark" ? "px-2.5 py-1 rounded-md bg-slate-900 text-white transition" : "px-2.5 py-1 rounded-md text-slate-500 transition";
    }
    ftWpRenderPreview();
  }

  function ftWpSetPreviewDevice(d) {
    ftWpPreviewDevice = d === "mobile" ? "mobile" : "desktop";
    if ($("btnFtPvDesktop") && $("btnFtPvMobile")) {
      $("btnFtPvDesktop").className = ftWpPreviewDevice === "desktop" ? "px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 transition" : "px-2 py-1 rounded-md text-slate-500 transition";
      $("btnFtPvMobile").className = ftWpPreviewDevice === "mobile" ? "px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 transition" : "px-2 py-1 rounded-md text-slate-500 transition";
    }
    ftWpRenderPreview();
  }

  function ftWpAddRow() {
    ftWpBuilder.rows = ftWpBuilder.rows || [];
    ftWpBuilder.rows.push({
      id: uid("row"),
      label: `Hàng #${ftWpBuilder.rows.length + 1}`,
      visible: true,
      columns: [
        { id: uid("c"), span: 6, widgets: [] },
        { id: uid("c"), span: 6, widgets: [] }
      ]
    });
    renderFtWpStudio();
  }
  function ftWpDelRow(ri) {
    if (!confirm("Xóa cả Hàng này và mọi Cột/Widget bên trong?")) return;
    ftWpBuilder.rows.splice(ri, 1);
    renderFtWpStudio();
  }
  function ftWpMoveRow(ri, delta) {
    const j = ri + delta;
    if (j < 0 || j >= ftWpBuilder.rows.length) return;
    [ftWpBuilder.rows[ri], ftWpBuilder.rows[j]] = [ftWpBuilder.rows[j], ftWpBuilder.rows[ri]];
    renderFtWpStudio();
  }
  function ftWpToggleRowVis(ri) {
    if (!ftWpBuilder.rows[ri]) return;
    ftWpBuilder.rows[ri].visible = ftWpBuilder.rows[ri].visible === false;
    renderFtWpStudio();
  }
  function ftWpAddCol(ri) {
    const row = ftWpBuilder.rows[ri];
    if (!row) return;
    row.columns = row.columns || [];
    if (row.columns.length >= 6) return toast("Mỗi hàng tối đa 6 cột để giữ bố cục cân đối", "warn");
    row.columns.push({ id: uid("c"), span: 3, widgets: [] });
    renderFtWpStudio();
  }
  function ftWpDelCol(ri, ci) {
    const row = ftWpBuilder.rows[ri];
    if (!row || !row.columns[ci]) return;
    if (row.columns[ci].widgets?.length && !confirm("Xóa cột này cùng các widget bên trong?")) return;
    row.columns.splice(ci, 1);
    renderFtWpStudio();
  }
  function ftWpSetColSpan(ri, ci, spanVal) {
    const col = ftWpBuilder.rows[ri]?.columns?.[ci];
    if (!col) return;
    col.span = Math.min(12, Math.max(1, parseInt(spanVal, 10) || 3));
    renderFtWpStudio();
  }
  function ftWpAddWidget(ri, ci, type) {
    const col = ftWpBuilder.rows[ri]?.columns?.[ci];
    if (!col) return;
    col.widgets = col.widgets || [];
    col.widgets.push(makeDefaultWpWidget(type || "menu"));
    renderFtWpStudio();
  }
  function ftWpDelWidget(ri, ci, wi) {
    const col = ftWpBuilder.rows[ri]?.columns?.[ci];
    if (!col || !col.widgets) return;
    col.widgets.splice(wi, 1);
    renderFtWpStudio();
  }
  function ftWpDupWidget(ri, ci, wi) {
    const w = ftWpBuilder.rows[ri]?.columns?.[ci]?.widgets?.[wi];
    if (!w) return;
    const copy = ftClone(w);
    copy.id = uid("w");
    ftWpBuilder.rows[ri].columns[ci].widgets.splice(wi + 1, 0, copy);
    renderFtWpStudio();
  }
  function ftWpToggleWidget(ri, ci, wi) {
    const w = ftWpBuilder.rows[ri]?.columns?.[ci]?.widgets?.[wi];
    if (!w) return;
    w.collapsed = !w.collapsed;
    renderFtWpBuilderCanvas();
  }
  function ftWpUpdateWidgetField(ri, ci, wi, field, val) {
    const w = ftWpBuilder.rows[ri]?.columns?.[ci]?.widgets?.[wi];
    if (!w) return;
    w.data = w.data || {};
    w.data[field] = val;
    ftWpRenderPreview();
  }
  function ftWpMenuAddLink(ri, ci, wi) {
    const w = ftWpBuilder.rows[ri]?.columns?.[ci]?.widgets?.[wi];
    if (!w) return;
    w.data.links = w.data.links || [];
    w.data.links.push({ title: "Liên kết mới", url: "/portal/guide", newTab: false });
    renderFtWpStudio();
  }
  function ftWpMenuDelLink(ri, ci, wi, li) {
    const links = ftWpBuilder.rows[ri]?.columns?.[ci]?.widgets?.[wi]?.data?.links;
    if (!Array.isArray(links)) return;
    links.splice(li, 1);
    renderFtWpStudio();
  }
  function ftWpMenuUpdateLink(ri, ci, wi, li, field, val) {
    const l = ftWpBuilder.rows[ri]?.columns?.[ci]?.widgets?.[wi]?.data?.links?.[li];
    if (!l) return;
    l[field] = val;
    ftWpRenderPreview();
  }

  function renderWidgetEditorBody(w, ri, ci, wi) {
    const d = w.data || {};
    const onFld = (fld, isChk = false) => `ftWpUpdateWidgetField(${ri},${ci},${wi},'${fld}',${isChk ? "this.checked" : "this.value"})`;
    if (w.type === "brand") {
      return `
        <input type="text" value="${esc(d.name || "")}" oninput="${onFld("name")}" placeholder="Tên thương hiệu" class="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white">
        <textarea rows="2" oninput="${onFld("desc")}" placeholder="Mô tả thương hiệu..." class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] bg-white">${esc(d.desc || "")}</textarea>
        <div class="grid grid-cols-2 gap-1.5">
          <input type="text" value="${esc(d.statusText || "")}" oninput="${onFld("statusText")}" placeholder="Trạng thái 24/7..." class="p-1.5 border border-slate-200 rounded-lg text-[11px] bg-white">
          <select onchange="${onFld("statusColor")}" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-white">
            ${[["emerald", "Xanh lá"], ["indigo", "Tím"], ["amber", "Vàng"], ["rose", "Đỏ"]].map(([k, l]) => `<option value="${k}" ${(d.statusColor || "emerald") === k ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer"><input type="checkbox" ${d.showStatusBadge !== false ? "checked" : ""} onchange="${onFld("showStatusBadge", true)}" class="accent-indigo-600">Hiện badge trạng thái</label>`;
    }
    if (w.type === "menu") {
      const links = Array.isArray(d.links) ? d.links : [];
      return `
        <input type="text" value="${esc(d.title || "")}" oninput="${onFld("title")}" placeholder="Tiêu đề cột menu" class="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-extrabold uppercase bg-white">
        <div class="space-y-1.5">${links.map((l, li) => `
          <div class="bg-slate-50 border border-slate-200 rounded-lg p-1.5 space-y-1">
            <div class="flex items-center gap-1">
              <input type="text" value="${esc(l.title || "")}" oninput="ftWpMenuUpdateLink(${ri},${ci},${wi},${li},'title',this.value)" placeholder="Tên link" class="flex-1 min-w-0 p-1 border border-slate-200 rounded text-[11px] font-bold bg-white">
              <button type="button" onclick="ftWpMenuDelLink(${ri},${ci},${wi},${li})" class="text-rose-500 hover:text-rose-700 px-1.5 text-xs"><i class="fas fa-times"></i></button>
            </div>
            <div class="flex items-center gap-1">
              <input list="ftUrlPresets" type="text" value="${esc(l.url || "")}" oninput="ftWpMenuUpdateLink(${ri},${ci},${wi},${li},'url',this.value)" placeholder="/portal/guide" class="flex-1 min-w-0 p-1 border border-slate-200 rounded text-[10px] font-mono text-indigo-700 bg-white">
              <label class="inline-flex items-center gap-1 text-[10px] text-slate-500 shrink-0"><input type="checkbox" ${l.newTab ? "checked" : ""} onchange="ftWpMenuUpdateLink(${ri},${ci},${wi},${li},'newTab',this.checked)" class="accent-indigo-600">Tab</label>
            </div>
          </div>`).join("")}</div>
        <button type="button" onclick="ftWpMenuAddLink(${ri},${ci},${wi})" class="w-full py-1 border border-dashed border-indigo-300 text-indigo-600 rounded-lg text-[11px] font-bold hover:bg-indigo-50">+ Thêm link</button>`;
    }
    if (w.type === "text_html") {
      return `
        <div class="grid grid-cols-3 gap-1.5">
          <input type="text" value="${esc(d.title || "")}" oninput="${onFld("title")}" placeholder="Tiêu đề" class="col-span-2 p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white">
          <select onchange="${onFld("align")}" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-white">
            <option value="left" ${d.align !== "center" && d.align !== "right" ? "selected" : ""}>Căn trái</option>
            <option value="center" ${d.align === "center" ? "selected" : ""}>Căn giữa</option>
            <option value="right" ${d.align === "right" ? "selected" : ""}>Căn phải</option>
          </select>
        </div>
        <textarea rows="3" oninput="${onFld("html")}" placeholder="Văn bản hoặc HTML an toàn (<b>, <br>, <a href=...>)" class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono bg-white">${esc(d.html || "")}</textarea>`;
    }
    if (w.type === "image_qr") {
      return `
        <input type="text" value="${esc(d.title || "")}" oninput="${onFld("title")}" placeholder="Tiêu đề ảnh / QR" class="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white">
        <input type="text" value="${esc(d.imageUrl || "")}" oninput="${onFld("imageUrl")}" placeholder="/assets/qr/weixin.jpg hoặc https://..." class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono text-indigo-700 bg-white">
        <div class="grid grid-cols-2 gap-1.5">
          <input type="text" value="${esc(d.caption || "")}" oninput="${onFld("caption")}" placeholder="Chú thích ngắn" class="p-1.5 border border-slate-200 rounded-lg text-[11px] bg-white">
          <select onchange="${onFld("size")}" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-white">
            <option value="sm" ${d.size === "sm" ? "selected" : ""}>Nhỏ (80px)</option>
            <option value="md" ${d.size !== "sm" && d.size !== "lg" ? "selected" : ""}>Vừa (112px)</option>
            <option value="lg" ${d.size === "lg" ? "selected" : ""}>Lớn (144px)</option>
          </select>
        </div>
        <input type="text" value="${esc(d.linkUrl || "")}" oninput="${onFld("linkUrl")}" placeholder="URL khi bấm ảnh (tuỳ chọn)" class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono bg-white">`;
    }
    if (w.type === "cta_box") {
      return `
        <input type="text" value="${esc(d.title || "")}" oninput="${onFld("title")}" placeholder="Tiêu đề CTA" class="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white">
        <input type="text" value="${esc(d.desc || "")}" oninput="${onFld("desc")}" placeholder="Mô tả ngắn" class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] bg-white">
        <div class="grid grid-cols-2 gap-1.5">
          <input type="text" value="${esc(d.btnText || "")}" oninput="${onFld("btnText")}" placeholder="Chữ nút" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-white">
          <select onchange="${onFld("theme")}" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-white">
            ${[["indigo", "Tím Indigo"], ["emerald", "Xanh Ngọc"], ["amber", "Vàng Cam"], ["rose", "Đỏ Hồng"]].map(([k, l]) => `<option value="${k}" ${(d.theme || "indigo") === k ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <input type="text" value="${esc(d.btnUrl || "")}" oninput="${onFld("btnUrl")}" placeholder="/portal/order hoặc #packages" class="w-full p-1.5 border border-slate-200 rounded-lg text-[11px] font-mono text-indigo-700 bg-white">`;
    }
    if (w.type === "support_btns") {
      return `
        <div class="grid grid-cols-2 gap-1.5">
          <input type="text" value="${esc(d.title || "")}" oninput="${onFld("title")}" placeholder="Tiêu đề" class="p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white">
          <select onchange="${onFld("layout")}" class="p-1.5 border border-slate-200 rounded-lg text-[11px] font-bold bg-white">
            <option value="pills" ${d.layout !== "grid" && d.layout !== "list" ? "selected" : ""}>Dạng viên ngang</option>
            <option value="grid" ${d.layout === "grid" ? "selected" : ""}>Lưới 2 cột</option>
            <option value="list" ${d.layout === "list" ? "selected" : ""}>Xếp dọc 1 cột</option>
          </select>
        </div>
        <div class="text-[10px] text-slate-500">Tự động lấy danh sách nút từ mục 3 bên dưới.</div>`;
    }
    return `
      <input type="text" value="${esc(d.title || "")}" oninput="${onFld("title")}" placeholder="Tiêu đề Web dự phòng" class="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white">
      <div class="text-[10px] text-slate-500">Tự động lấy danh sách Web dự phòng từ mục 4 bên dưới.</div>`;
  }

  function renderFtWpBuilderCanvas() {
    const canvas = $("ftWpBuilderCanvas");
    if (!canvas) return;
    sortableFtWpWidgetInstances.forEach(s => { try { s.destroy(); } catch {} });
    sortableFtWpWidgetInstances = [];

    const rows = Array.isArray(ftWpBuilder.rows) ? ftWpBuilder.rows : [];
    const widgetOpts = Object.entries(WP_WIDGET_META).map(([k, m]) => `<option value="${k}">+ ${m.label}</option>`).join("");

    canvas.innerHTML = rows.map((row, ri) => {
      const cols = Array.isArray(row.columns) ? row.columns : [];
      const totalSpan = cols.reduce((sum, c) => sum + (Number(c?.span) || 0), 0);
      const rowVis = row.visible !== false;
      return `
      <div class="border ${rowVis ? "border-indigo-200/80 bg-indigo-50/20" : "border-slate-200 bg-slate-100/70 opacity-75"} rounded-2xl p-3 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
          <div class="flex items-center gap-2 min-w-0">
            <span class="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase">Hàng ${ri + 1}</span>
            <input type="text" value="${esc(row.label || "")}" oninput="ftWpBuilder.rows[${ri}].label=this.value" class="p-1 px-2 border border-slate-200 rounded-lg text-xs font-bold bg-white w-36 sm:w-44">
            <span class="text-[11px] font-mono font-bold ${totalSpan === 12 ? "text-emerald-600" : (totalSpan > 12 ? "text-rose-600" : "text-amber-600")}">${totalSpan}/12 cột</span>
          </div>
          <div class="flex items-center gap-1">
            <button type="button" onclick="ftWpAddCol(${ri})" class="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-[11px] font-bold"><i class="fas fa-columns mr-1"></i>+ Cột</button>
            <button type="button" onclick="ftWpToggleRowVis(${ri})" class="px-2 py-1 rounded-lg text-[11px] font-bold border ${rowVis ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-200 text-slate-600 border-slate-300"}">${rowVis ? "Hiện" : "Ẩn"}</button>
            <button type="button" onclick="ftWpMoveRow(${ri},-1)" ${ri === 0 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-600 disabled:opacity-30"><i class="fas fa-arrow-up text-[10px]"></i></button>
            <button type="button" onclick="ftWpMoveRow(${ri},1)" ${ri === rows.length - 1 ? "disabled" : ""} class="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-600 disabled:opacity-30"><i class="fas fa-arrow-down text-[10px]"></i></button>
            <button type="button" onclick="ftWpDelRow(${ri})" class="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white transition"><i class="fas fa-trash text-[10px]"></i></button>
          </div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
          ${cols.map((col, ci) => {
            const span = Math.min(12, Math.max(1, Number(col?.span) || 3));
            const adminSpanCls = span >= 6 ? "lg:col-span-6" : (span >= 4 ? "lg:col-span-4" : "lg:col-span-3");
            const widgets = Array.isArray(col.widgets) ? col.widgets : [];
            return `
            <div class="${adminSpanCls} bg-white border border-slate-200 rounded-xl p-2.5 space-y-2 min-w-0">
              <div class="flex items-center justify-between gap-1 pb-1.5 border-b border-slate-100">
                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] font-extrabold text-slate-700">Cột ${ci + 1}</span>
                  <select onchange="ftWpSetColSpan(${ri},${ci},this.value)" title="Độ rộng Desktop (trên 12)" class="p-0.5 px-1.5 border border-slate-200 rounded-md text-[10px] font-mono font-bold bg-slate-50 text-indigo-700">
                    ${[2, 3, 4, 5, 6, 8, 12].map(n => `<option value="${n}" ${span === n ? "selected" : ""}>${n}/12</option>`).join("")}
                  </select>
                </div>
                <button type="button" onclick="ftWpDelCol(${ri},${ci})" class="text-rose-400 hover:text-rose-600 text-xs px-1" title="Xóa cột"><i class="fas fa-times"></i></button>
              </div>
              <div class="wp-ft-col-dropzone space-y-2 min-h-[42px]" data-ri="${ri}" data-ci="${ci}">
                ${widgets.map((w, wi) => {
                  const meta = WP_WIDGET_META[w.type] || WP_WIDGET_META.text_html;
                  return `
                  <div class="wp-ft-widget-card border border-slate-200 rounded-xl bg-slate-50/70 p-2 space-y-2">
                    <div class="flex items-center justify-between gap-1">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="wp-ft-grip cursor-grab text-slate-400 hover:text-indigo-600 px-0.5"><i class="fas fa-grip-vertical text-xs"></i></span>
                        <span class="px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold inline-flex items-center gap-1 truncate ${meta.color}"><i class="${meta.icon} text-[9px]"></i><span>${meta.label}</span></span>
                      </div>
                      <div class="flex items-center gap-0.5 shrink-0">
                        <button type="button" onclick="ftWpToggleWidget(${ri},${ci},${wi})" class="w-6 h-6 rounded hover:bg-slate-200 text-slate-500 text-[10px]" title="Thu gọn / Mở"><i class="fas fa-chevron-${w.collapsed ? "down" : "up"}"></i></button>
                        <button type="button" onclick="ftWpDupWidget(${ri},${ci},${wi})" class="w-6 h-6 rounded hover:bg-indigo-100 text-indigo-600 text-[10px]" title="Nhân bản"><i class="fas fa-copy"></i></button>
                        <button type="button" onclick="ftWpDelWidget(${ri},${ci},${wi})" class="w-6 h-6 rounded hover:bg-rose-100 text-rose-500 text-[10px]" title="Xóa widget"><i class="fas fa-trash"></i></button>
                      </div>
                    </div>
                    ${w.collapsed ? "" : `<div class="space-y-1.5 pt-1 border-t border-slate-200/70">${renderWidgetEditorBody(w, ri, ci, wi)}</div>`}
                  </div>`;
                }).join("")}
              </div>
              <select onchange="if(this.value){ftWpAddWidget(${ri},${ci},this.value);this.value='';}" class="w-full p-1.5 border border-dashed border-indigo-300 rounded-lg text-[11px] font-bold text-indigo-700 bg-indigo-50/40 hover:bg-indigo-50 cursor-pointer outline-none">
                <option value="">+ Thêm Widget vào cột này...</option>
                ${widgetOpts}
              </select>
            </div>`;
          }).join("") || '<div class="col-span-full text-xs text-slate-400 italic text-center py-3">Chưa có cột nào — bấm "+ Cột".</div>'}
        </div>
      </div>`;
    }).join("") || '<div class="text-xs text-slate-400 italic text-center py-4 border border-dashed border-slate-300 rounded-2xl">Chưa có Hàng nào. Chọn "Bố cục mẫu" hoặc bấm "Thêm Hàng (Row)".</div>';

    if (typeof Sortable !== "undefined") {
      canvas.querySelectorAll(".wp-ft-col-dropzone").forEach(zone => {
        sortableFtWpWidgetInstances.push(new Sortable(zone, {
          group: "wp-ft-widgets",
          handle: ".wp-ft-grip",
          animation: 150,
          delay: 80,
          delayOnTouchOnly: true,
          onEnd: (evt) => {
            const fromRi = Number(evt.from.dataset.ri), fromCi = Number(evt.from.dataset.ci);
            const toRi = Number(evt.to.dataset.ri), toCi = Number(evt.to.dataset.ci);
            if (isNaN(fromRi) || isNaN(fromCi) || isNaN(toRi) || isNaN(toCi)) return;
            const fromW = ftWpBuilder.rows[fromRi]?.columns?.[fromCi]?.widgets;
            const toW = ftWpBuilder.rows[toRi]?.columns?.[toCi]?.widgets;
            if (!fromW || !toW) return;
            const [moved] = fromW.splice(evt.oldIndex, 1);
            if (moved) toW.splice(evt.newIndex, 0, moved);
            setTimeout(() => renderFtWpStudio(), 0);
          }
        }));
      });
    }
  }

  function ftWpRenderPreview() {
    const box = $("ftWpPreviewBox");
    if (!box) return;
    const isDark = ftWpPreviewTheme === "dark" || ftWpBuilder.theme?.style === "dark_always";
    const isMob = ftWpPreviewDevice === "mobile";
    const bgCls = ftWpBuilder.theme?.style === "dark_always"
      ? "bg-slate-950 text-slate-200 border-slate-800"
      : (isDark
        ? (ftWpBuilder.theme?.style === "tinted" ? "bg-[#080b16] text-slate-200 border-slate-800" : "bg-black text-slate-200 border-slate-800")
        : (ftWpBuilder.theme?.style === "tinted" ? "bg-slate-50 text-slate-800 border-slate-200" : "bg-white text-slate-800 border-slate-200"));
    const padCls = ftWpBuilder.theme?.paddingY === "compact" ? "p-3" : (ftWpBuilder.theme?.paddingY === "spacious" ? "p-6" : "p-4");
    const rows = (Array.isArray(ftWpBuilder.rows) ? ftWpBuilder.rows : []).filter(r => r && r.visible !== false);
    const pur = typeof DOMPurify !== "undefined" ? DOMPurify : (typeof window !== "undefined" ? window.DOMPurify : null);

    const renderPvWidget = (w) => {
      const d = w.data || {};
      const title = d.title ? `<div class="font-extrabold text-[11px] uppercase tracking-wider mb-1 ${isDark ? "text-white" : "text-slate-900"}">${esc(d.title)}</div>` : "";
      if (w.type === "brand") {
        return `<div class="space-y-1"><div class="font-extrabold text-sm ${isDark ? "text-indigo-400" : "text-indigo-700"}">${esc(d.name || "VPN Trinh Hg")}</div><div class="text-[10px] opacity-75">${esc(d.desc || "")}</div>${d.showStatusBadge !== false && d.statusText ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[9px] font-bold">● ${esc(d.statusText)}</span>` : ""}</div>`;
      }
      if (w.type === "menu") {
        return `<div>${title}<ul class="space-y-0.5 text-[10px] opacity-80">${(d.links || []).map(l => `<li>› ${esc(l.title)}</li>`).join("")}</ul></div>`;
      }
      if (w.type === "text_html") {
        const clean = pur?.sanitize ? pur.sanitize(String(d.html || "")) : esc(String(d.html || ""));
        return `<div>${title}<div class="text-[10px] opacity-80 ${d.align === "center" ? "text-center" : (d.align === "right" ? "text-right" : "")}">${clean}</div></div>`;
      }
      if (w.type === "image_qr") {
        return `<div>${title}<div class="inline-flex flex-col items-center p-1.5 rounded-lg border ${isDark ? "border-white/15 bg-white/5" : "border-slate-200 bg-slate-50"}"><i class="fas fa-qrcode text-lg opacity-70"></i><span class="text-[9px] mt-0.5 opacity-75">${esc(d.caption || d.imageUrl || "Ảnh/QR")}</span></div></div>`;
      }
      if (w.type === "cta_box") {
        return `<div class="rounded-xl p-2.5 border ${isDark ? "bg-indigo-950/60 border-indigo-700/40" : "bg-indigo-50 border-indigo-200"} space-y-1"><div class="font-extrabold text-[11px]">${esc(d.title || "CTA")}</div><div class="text-[10px] opacity-80">${esc(d.desc || "")}</div>${d.btnText ? `<span class="inline-block px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[10px] font-bold">${esc(d.btnText)} →</span>` : ""}</div>`;
      }
      if (w.type === "support_btns") {
        return `<div>${title}<div class="flex flex-wrap gap-1">${(ftSupportBtns || []).slice(0, 4).map(b => `<span class="px-2 py-0.5 rounded-lg text-[9px] font-bold ${isDark ? "bg-white/10" : "bg-indigo-50 text-indigo-700"}">${esc(b.label)}</span>`).join("")}</div></div>`;
      }
      return `<div>${title}<ul class="space-y-0.5 text-[10px] opacity-80">${(ftBackups || []).map(b => `<li>› ${esc(b.name || b.url)}</li>`).join("") || "<li>(Chưa thêm web dự phòng)</li>"}</ul></div>`;
    };

    box.innerHTML = `
      <div class="${isMob ? "max-w-[360px] mx-auto" : "w-full"} rounded-xl border ${bgCls} ${padCls} space-y-4">
        ${rows.map(row => `
          <div class="${isMob ? "grid grid-cols-1 gap-3" : "grid grid-cols-12 gap-4 items-start"}">
            ${(row.columns || []).map(c => {
              const span = Math.min(12, Math.max(1, Number(c?.span) || 3));
              return `<div ${isMob ? "" : `style="grid-column: span ${span} / span ${span}"`} class="space-y-2.5 min-w-0">${(c.widgets || []).map(renderPvWidget).join("")}</div>`;
            }).join("")}
          </div>`).join("") || '<div class="text-center text-xs opacity-50 py-3">Chưa có hàng widget nào</div>'}
        <div class="pt-2.5 border-t ${isDark ? "border-white/10" : "border-slate-200"} flex ${ftWpBuilder.bottomBar?.layout === "centered" || isMob ? "flex-col text-center" : "justify-between"} items-center gap-2 text-[10px] opacity-75">
          ${ftWpBuilder.bottomBar?.showSupportBtns !== false ? `<div class="flex flex-wrap gap-1 justify-center">${(ftSupportBtns || []).map(b => `<span class="px-2 py-0.5 rounded bg-indigo-500/15 font-bold">${esc(b.label)}</span>`).join("")}</div>` : "<span></span>"}
          ${ftWpBuilder.bottomBar?.showCopyright !== false ? `<div>${esc($("ftCopyright")?.value || "© 2026 VPN Trinh Hg")}</div>` : ""}
        </div>
      </div>`;
  }

  function renderFtWpStudio() {
    const enabled = !!ftWpBuilder.enabled;
    if ($("ftWpEnabled")) $("ftWpEnabled").checked = enabled;
    if ($("ftWpThemeStyle")) $("ftWpThemeStyle").value = ftWpBuilder.theme?.style || "default";
    if ($("ftWpPaddingY")) $("ftWpPaddingY").value = ftWpBuilder.theme?.paddingY || "normal";
    if ($("ftWpBottomLayout")) $("ftWpBottomLayout").value = ftWpBuilder.bottomBar?.layout || "split";
    if ($("ftWpShowBottomSupport")) $("ftWpShowBottomSupport").checked = ftWpBuilder.bottomBar?.showSupportBtns !== false;
    if ($("ftWpShowBottomCopyright")) $("ftWpShowBottomCopyright").checked = ftWpBuilder.bottomBar?.showCopyright !== false;
    $("ftWpControlsWrap")?.classList.toggle("hidden", !enabled);
    $("ftLegacySecBrand")?.classList.toggle("hidden", enabled);
    $("ftLegacySecCols")?.classList.toggle("hidden", enabled);
    if (enabled) {
      renderFtWpBuilderCanvas();
      ftWpRenderPreview();
    }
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
      wpBuilder: ftClone({
        enabled: $("ftWpEnabled") ? !!$("ftWpEnabled").checked : !!ftWpBuilder.enabled,
        theme: {
          style: $("ftWpThemeStyle")?.value || ftWpBuilder.theme?.style || "default",
          paddingY: $("ftWpPaddingY")?.value || ftWpBuilder.theme?.paddingY || "normal",
          showTopBorder: true
        },
        rows: Array.isArray(ftWpBuilder.rows) ? ftWpBuilder.rows : [],
        bottomBar: {
          layout: $("ftWpBottomLayout")?.value || ftWpBuilder.bottomBar?.layout || "split",
          showSupportBtns: $("ftWpShowBottomSupport") ? !!$("ftWpShowBottomSupport").checked : true,
          showCopyright: $("ftWpShowBottomCopyright") ? !!$("ftWpShowBottomCopyright").checked : true
        }
      }),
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
      if (typeof broadcastAdminSync === "function") broadcastAdminSync("footer_update", { footer: cmsDb.footer });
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
    renderFtSupportBtns,
    moveFtColToPosition,
    moveFtLinkToPosition,
    loadFooterConfigUI,
    saveFooterConfig,
    ftWpConvertFromLegacy,
    ftWpApplyPreset,
    ftWpToggleMode,
    ftWpUpdateTheme,
    ftWpSetPreviewTheme,
    ftWpSetPreviewDevice,
    ftWpAddRow,
    ftWpDelRow,
    ftWpMoveRow,
    ftWpToggleRowVis,
    ftWpAddCol,
    ftWpDelCol,
    ftWpSetColSpan,
    ftWpAddWidget,
    ftWpDelWidget,
    ftWpDupWidget,
    ftWpToggleWidget,
    ftWpUpdateWidgetField,
    ftWpMenuAddLink,
    ftWpMenuDelLink,
    ftWpMenuUpdateLink,
    renderFtWpStudio,
    getAdminFaqsList: () => adminFaqsList,
    setAdminFaqsList: (v) => { adminFaqsList = Array.isArray(v) ? v : []; },
    getFtCols: () => ftCols,
    setFtCols: (v) => { ftCols = Array.isArray(v) ? v : []; },
    getFtBackups: () => ftBackups,
    setFtBackups: (v) => { ftBackups = Array.isArray(v) ? v : []; },
    getFtSupportBtns: () => ftSupportBtns,
    setFtSupportBtns: (v) => { ftSupportBtns = Array.isArray(v) ? v : []; },
    getFtWpBuilder: () => ftWpBuilder,
    setFtWpBuilder: (v) => { if (v && typeof v === "object") ftWpBuilder = v; }
  };
}
