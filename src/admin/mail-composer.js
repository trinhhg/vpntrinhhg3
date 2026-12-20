/**
 * Email Composer Module (System Templates & Free Broadcast).
 */
export function createMailComposerModule(deps) {
  const {
    $,
    esc,
    toast,
    aj,
    sleep,
    nowMs,
    expEnd,
    oTs,
    isLife,
    normSt,
    pkgOf,
    pkgLabel,
    payOf,
    htmlEscape,
    mailGrad,
    mailRender,
    getTpl,
    subjVars,
    orderVars,
    sendMailClient,
    isMailMaster,
    saveCmsDb,
    saveAdminSubTab,
    getAdminSubTab,
    replaceCurrentAdminNav,
    logEvent,
    SYS_TPL,
    PKG_DB,
    PKG_LIST,
    getPD,
    getCmsDb,
    getOrdersDb,
    getAdminPkgsList
  } = deps;

  const MC_COLORS = {
    indigo: ["#4f46e5", "#8b5cf6"],
    red: ["#ef4444", "#b91c1c"],
    green: ["#10b981", "#059669"],
    blue: ["#2563eb", "#6366f1"],
    amber: ["#f59e0b", "#d97706"],
    purple: ["#7e22ce", "#a855f7"]
  };
  const MC_BT = [
    ["text", "Đoạn văn", "fa-paragraph"],
    ["orderid", "Mã đơn hàng", "fa-hashtag"],
    ["box", "Khung nổi bật", "fa-square"],
    ["info", "Bảng thông tin", "fa-table-list"],
    ["portal", "Nút vào cổng", "fa-arrow-up-right-from-square"],
    ["support", "Khối hỗ trợ", "fa-headset"],
    ["img", "Ảnh", "fa-image"],
    ["divider", "Đường kẻ", "fa-minus"],
    ["spacer", "Cách dòng", "fa-arrows-up-down"]
  ];
  const MC_VARS_BASE = [["{email}", "Email khách"], ["{orderId}", "Mã đơn hàng"], ["{pkg}", "Gói VPN"], ["{exp}", "Ngày hết hạn"]];
  const MC_VARS_SYS = [["{pkgName}", "Tên gói"], ["{daysLeft}", "Số ngày còn lại"], ["{expText}", "Câu nhắc hạn (mẫu sắp hết hạn)"], ["{reason}", "Lý do từ chối (mẫu thất bại)"], ["{gb}", "Số GB (mẫu dung lượng)"]];
  const MC_SYS_KEYS = ["support", "success", "failed", "exp", "data"];
  const MC_SYS_NAMES = {
    support: "1. Hỗ trợ cài đặt",
    success: "2. Kích hoạt thành công",
    failed: "3. Kích hoạt thất bại",
    exp: "4. VPN sắp hết hạn",
    data: "5. Báo cáo dung lượng"
  };
  const MC_PRESETS = {
    maint: {
      name: "Thông báo bảo trì",
      subject: "VPNTrinhHg - Thông báo bảo trì hệ thống",
      title: "THÔNG BÁO\nBẢO TRÌ HỆ THỐNG",
      c1: MC_COLORS.amber[0],
      c2: MC_COLORS.amber[1],
      blocks: [
        { t: "text", x: "Xin chào {email}," },
        { t: "text", x: "Hệ thống sẽ bảo trì từ [giờ bắt đầu] đến [giờ kết thúc] ngày [ngày]. Trong thời gian này dịch vụ có thể gián đoạn ngắn, rất mong bạn thông cảm." },
        { t: "orderid" },
        { t: "portal", x: "TRUY CẬP CỔNG KHÁCH HÀNG" },
        { t: "support" }
      ]
    },
    info: {
      name: "Thông báo chung",
      subject: "VPNTrinhHg - Thông báo",
      title: "THÔNG BÁO\nTỪ VPNTRINHHG",
      c1: MC_COLORS.indigo[0],
      c2: MC_COLORS.indigo[1],
      blocks: [
        { t: "text", x: "Xin chào {email}," },
        { t: "text", x: "Nội dung thông báo..." },
        { t: "orderid" },
        { t: "portal", x: "TRUY CẬP CỔNG KHÁCH HÀNG" },
        { t: "support" }
      ]
    },
    promo: {
      name: "Ưu đãi / khuyến mãi",
      subject: "VPNTrinhHg - Ưu đãi dành cho bạn",
      title: "ƯU ĐÃI\nDÀNH RIÊNG CHO BẠN",
      c1: MC_COLORS.green[0],
      c2: MC_COLORS.green[1],
      blocks: [
        { t: "text", x: "Xin chào {email},", b: 1 },
        { t: "text", x: "Gói {pkg} của bạn sẽ hết hạn ngày {exp}. Gia hạn sớm để nhận ưu đãi..." },
        { t: "portal", x: "GIA HẠN NGAY TẠI WEBSITE" },
        { t: "support" }
      ]
    },
    troubleshoot: {
      name: "Mất kết nối VPN",
      subject: "VPNTrinhHg - Hướng dẫn xử lý khi mất kết nối",
      title: "HƯỚNG DẪN\nKHẮC PHỤC KẾT NỐI",
      c1: "#e11d48",
      c2: "#f43f5e",
      blocks: [
        { t: "text", x: "Xin chào {email}," },
        { t: "text", x: "Nếu app VPN đột ngột không vào được mạng, bạn thử 3 bước nhanh sau:\n1. Tắt/Bật lại 4G hoặc đổi Wi-Fi khác để loại trừ lỗi nhà mạng.\n2. Mở app VPN và bấm **Cập nhật (Update) gói đăng ký** để lấy máy chủ mới nhất.\n3. Copy lại Link Sub mới nhất trong Cổng Khách Hàng bên dưới và chọn node còn tải thấp.", b: 0 },
        { t: "orderid" },
        { t: "portal", x: "MỞ CỔNG KHÁCH HÀNG & CẬP NHẬT LINK" },
        { t: "text", x: "Vẫn chưa vào được? Nhắn ngay Zalo **0917678211** hoặc Telegram **@hoaian57** kèm ảnh màn hình để shop xử lý ngay nhé!", sz: "m" },
        { t: "support" }
      ]
    }
  };

  let mc = { subject: "", title: "", color: "indigo", c1: "#4f46e5", c2: "#8b5cf6", ang: 135, stop: 100, blocks: [] };
  let mcTab = "sys", mcInited = false, mcCurKey = "", mcRecs = [], mcStop = false, mcSending = false, mcSel = -1, mcLastFocusEl = null;

  if (typeof document !== "undefined") {
    document.addEventListener("focusin", e => {
      const t = e.target;
      if (t && t.classList && t.classList.contains("mc-ins")) mcLastFocusEl = t;
    });
  }

  const mcColorName = (c1, c2) => Object.keys(MC_COLORS).find(k => MC_COLORS[k][0].toLowerCase() === String(c1).toLowerCase() && MC_COLORS[k][1].toLowerCase() === String(c2).toLowerCase()) || "custom";
  const mcClone = b => JSON.parse(JSON.stringify(b || []));

  function tplToMc(t) {
    const c1 = t.c1 || "#4f46e5", c2 = t.c2 || "#8b5cf6";
    return {
      subject: t.subject || "",
      title: String(t.title || "").replace(/\\n/g, "\n"),
      c1,
      c2,
      color: mcColorName(c1, c2),
      ang: Number(t.ang) || 135,
      stop: Number(t.stop) || 100,
      blocks: mcClone(t.blocks)
    };
  }
  const mcToTpl = () => ({
    subject: mc.subject,
    title: mc.title,
    color: mc.color || mcColorName(mc.c1, mc.c2),
    c1: mc.c1,
    c2: mc.c2,
    ang: Number(mc.ang) || 135,
    stop: Number(mc.stop) || 100,
    blocks: mcClone(mc.blocks)
  });

  function mcSampleVars() {
    return {
      email: "khachhang@gmail.com",
      orderId: "DHXXXXXXXXXX",
      pkgName: "Gói 1 tháng",
      pkg: "Gói 1 tháng - 60,000VND",
      exp: "30/10/2026",
      daysLeft: 2,
      nickname: "",
      zalo: "",
      reason: "Không nhận được thanh toán",
      expText: "còn **2 ngày** (hết hạn **30/10/2026**)",
      gb: "120"
    };
  }

  function mcRenderTabs() {
    ["sys", "free"].forEach(t => { if ($("mcTab-" + t)) $("mcTab-" + t).classList.toggle("active", mcTab === t); });
    if ($("mailComposerGrid")) $("mailComposerGrid").classList.remove("hidden");
    if ($("mailMobileModeSwitch")) $("mailMobileModeSwitch").classList.remove("hidden");
    if ($("mcRecipPanel")) $("mcRecipPanel").classList.toggle("hidden", mcTab !== "free");
    if ($("mcHint")) {
      $("mcHint").innerHTML = mcTab === "sys"
        ? "6 mẫu tự động của hệ thống (Mail + Webpushr Push đồng bộ 1-1). Bấm <b>Lưu mẫu</b> để áp dụng ngay."
        : "Soạn Mail &amp; Push tự do, sau đó lọc người nhận bên dưới để gửi cả Mail + Push (hoặc riêng từng kênh).";
    }
    if ($("mcExtraBtn")) $("mcExtraBtn").innerHTML = mcTab === "sys"
      ? '<i class="fas fa-rotate-left"></i><span>Mặc định</span>'
      : '<i class="fas fa-trash"></i><span>Xóa mẫu</span>';
  }

  function mcRenderPresetOptions(keep) {
    const cmsDb = getCmsDb();
    const sys = cmsDb.mailSys || {}, fr = cmsDb.mailFree || {};
    const sel = $("mcPreset");
    if (!sel) return;
    sel.innerHTML = mcTab === "sys"
      ? MC_SYS_KEYS.map(k => `<option value="sys:${k}">${esc(MC_SYS_NAMES[k])}${sys[k] ? " · đã tùy chỉnh" : ""}</option>`).join("")
      : (keep === "free:new" ? `<option value="free:new">-- Tạo mẫu mới (chưa lưu) --</option>` : "") + `<optgroup label="Mẫu có sẵn">${Object.keys(MC_PRESETS).map(k => `<option value="builtin:${k}">${esc(MC_PRESETS[k].name)}</option>`).join("")}</optgroup>` + (Object.keys(fr).length ? `<optgroup label="Mẫu đã lưu">${Object.entries(fr).map(([id, f]) => `<option value="saved:${esc(id)}">${esc(f.name || id)}</option>`).join("")}</optgroup>` : "");
    if (keep && [...sel.options].some(o => o.value === keep)) sel.value = keep;
  }

  function mcSetField(field, value) {
    if (mc && typeof mc === "object") mc[field] = value;
    if (typeof window !== "undefined") window.mc = mc;
  }
  function mcSelectBlock(idx) { mcSel = idx; }
  function mcRequestStop() { mcStop = true; }
  function mcToggleAllRecs(checked) { mcRecs.forEach(r => { r.sel = !!checked; }); mcRenderRecs(); }
  function mcToggleRec(idx, checked) { if (mcRecs[idx]) mcRecs[idx].sel = !!checked; mcRenderRecs(); }

  function mcNewTemplate() {
    if (mcTab !== "free") {
      mcTab = "free";
      saveAdminSubTab("t-mail", "free");
      mcRenderTabs();
    }
    mcCurKey = "free:new";
    mc = {
      subject: "VPNTrinhHg - Thông báo mới",
      title: "THÔNG BÁO MỚI",
      color: "indigo",
      c1: MC_COLORS.indigo[0],
      c2: MC_COLORS.indigo[1],
      ang: 135,
      stop: 85,
      blocks: [
        { t: "text", x: "Xin chào {email}," },
        { t: "text", x: "Nội dung thông báo..." },
        { t: "orderid" },
        { t: "portal", x: "TRUY CẬP CỔNG KHÁCH HÀNG" },
        { t: "support" }
      ]
    };
    if (typeof window !== "undefined") window.mc = mc;
    mcSel = -1;
    mcRenderPresetOptions("free:new");
    mcRenderEditor();
    syncInlinePushPanel();
  }

  function mcLoadPreset() {
    const sel = $("mcPreset");
    if (!sel) return;
    const v = sel.value, i = v.indexOf(":"), kind = v.slice(0, i), key = v.slice(i + 1);
    if (v === "free:new") return mcNewTemplate();
    mcCurKey = v;
    if (kind === "sys") mc = tplToMc(getTpl(key));
    else if (kind === "saved") {
      const f = ((getCmsDb().mailFree) || {})[key];
      if (!f) return toast("Không tìm thấy mẫu đã lưu", "err");
      mc = tplToMc(f.tpl);
    }
    else mc = tplToMc(MC_PRESETS[key] || MC_PRESETS.info);
    if (typeof window !== "undefined") window.mc = mc;
    mcSel = -1;
    mcRenderEditor();
    if (kind === "sys") pushCurKey = MAIL_TO_PUSH_KEY[key] || (key === "success" ? "new" : (key === "data" ? "data_done" : key));
    syncInlinePushPanel();
  }

  function mcSwitchTab(t, fromHistory = false) {
    mcTab = t === "free" ? "free" : "sys";
    saveAdminSubTab("t-mail", mcTab);
    mcRenderTabs();
    mcRenderPresetOptions();
    mcLoadPreset();
    loadPushStudioStatus();
    if (!fromHistory) replaceCurrentAdminNav("t-mail");
  }

  function renderMailComposer() {
    if (!mcInited) {
      mcInited = true;
      mcTab = getAdminSubTab("t-mail", "sys") === "free" ? "free" : "sys";
      mcRenderTabs();
      mcRenderPresetOptions();
      mcLoadPreset();
      loadPushStudioStatus();
      return;
    }
    mcRenderTabs();
    mcRenderEditor();
    syncInlinePushPanel();
    loadPushStudioStatus();
  }

  function mcInsertVar(v) {
    const el = mcLastFocusEl && document.body.contains(mcLastFocusEl) ? mcLastFocusEl : $("mcSubject");
    if (!el) return;
    const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, s) + v + el.value.slice(e);
    el.focus();
    el.selectionStart = el.selectionEnd = s + v.length;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function mcRenderEditor() {
    const vars = mcTab === "sys" ? [...MC_VARS_BASE, ...MC_VARS_SYS] : MC_VARS_BASE;
    if ($("mcVarBtns")) {
      $("mcVarBtns").innerHTML = vars.map(([v, l]) => `<button type="button" onmousedown="event.preventDefault()" onclick="mcInsertVar('${v}')" class="bg-indigo-50 text-indigo-600 font-mono font-bold text-[10px] px-2 py-1 rounded-lg hover:bg-indigo-100" title="${esc(l)}">${v}</button>`).join("");
    }
    if ($("mcSubject")) $("mcSubject").value = mc.subject;
    if ($("mcTitle")) $("mcTitle").value = mc.title;
    if ($("mcColor")) $("mcColor").value = mc.color;
    if ($("mcC1")) $("mcC1").value = mc.c1;
    if ($("mcC2")) $("mcC2").value = mc.c2;
    if ($("mcStop")) $("mcStop").value = mc.stop;
    if ($("mcStopV")) $("mcStopV").textContent = mc.stop;
    if ($("mcAng")) $("mcAng").value = mc.ang;
    if ($("mcAngV")) $("mcAngV").textContent = mc.ang;
    if ($("mcAddBtns")) {
      $("mcAddBtns").innerHTML = `<span class="text-[10px] font-bold text-slate-400 px-1 shrink-0">THÊM KHỐI:</span>` + MC_BT.map(([t, l, ic]) => `<button type="button" onclick="mcAdd('${t}')" class="bg-white border border-slate-200 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap"><i class="fas ${ic} mr-1" aria-hidden="true"></i>${l}</button>`).join("");
    }
    const tb = (i, k, on, ic) => `<button type="button" onclick="mcSet(${i},'${k}',${on ? 0 : 1},true)" class="w-6 h-6 rounded-md border text-[10px] ${on ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-500"}"><i class="fas ${ic}"></i></button>`;
    if ($("mcList")) {
      $("mcList").innerHTML = mc.blocks.map((b, i) => {
        const nm = (MC_BT.find(x => x[0] === b.t) || [b.t, b.t])[1];
        const txt = b.t === "text" || b.t === "box";
        const ab = (txt || b.t === "img") ? [["l", "fa-align-left"], ["c", "fa-align-center"], ["r", "fa-align-right"]].map(([a, ic]) => `<button type="button" onclick="mcSet(${i},'al','${a}',true)" class="w-6 h-6 rounded-md border text-[10px] ${(b.al || "l") === a ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-500"}"><i class="fas ${ic}"></i></button>`).join("") : "";
        const tf = b.t === "text" ? tb(i, "b", b.b, "fa-bold") + tb(i, "i", b.i, "fa-italic") + tb(i, "ul", b.ul, "fa-underline") : "";
        const sz = (b.t === "text" || b.t === "box") ? `<select onchange="mcSet(${i},'sz',this.value,true)" class="h-6 text-[10px] border rounded-md bg-white"><option value="">Cỡ</option>${[["s", "Nhỏ"], ["m", "Vừa"], ["l", "Lớn"], ["xl", "R.lớn"]].map(([v, l]) => `<option value="${v}" ${b.sz === v ? "selected" : ""}>${l}</option>`).join("")}</select>` : "";
        const inp = (k, ph, cls) => `<input value="${esc(b[k] || "")}" oninput="mcSet(${i},'${k}',this.value)" placeholder="${ph}" class="mc-ins w-full p-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none ${cls || ""}">`;
        let body = "";
        if (b.t === "text") body = `<textarea rows="3" oninput="mcSet(${i},'x',this.value)" class="mc-ins w-full p-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none">${esc(b.x || "")}</textarea><div class="text-[10px] text-slate-400">Hỗ trợ **chữ đậm** · chèn biến ở trên</div>`;
        else if (b.t === "box") body = inp("label", "Nhãn khung (VD: LÝ DO TỪ CHỐI)") + `<textarea rows="2" oninput="mcSet(${i},'x',this.value)" class="mc-ins w-full p-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none">${esc(b.x || "")}</textarea><select onchange="mcSet(${i},'theme',this.value,true)" class="h-7 text-[11px] border rounded-lg bg-white">${[["amber", "Vàng"], ["red", "Đỏ"], ["purple", "Tím"], ["blue", "Xanh dương"], ["green", "Xanh lá"]].map(([v, l]) => `<option value="${v}" ${(b.theme || "amber") === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
        else if (b.t === "orderid") body = inp("label", "Nhãn (mặc định: MÃ ĐƠN HÀNG CỦA BẠN)") + `<div class="flex items-center gap-2 text-[11px] text-slate-500">Màu số mã <input type="color" value="${esc(b.color || mc.c1)}" oninput="mcSet(${i},'color',this.value)" class="h-7 w-10 border rounded"></div>`;
        else if (b.t === "portal") body = inp("x", "Chữ trên nút");
        else if (b.t === "img") body = inp("u", "https://... (link ảnh)", "font-mono");
        else if (b.t === "spacer") body = `<input type="number" value="${b.h || 16}" oninput="mcSet(${i},'h',this.value)" class="w-20 p-1 text-xs border rounded-lg bg-white"> px`;
        else body = `<div class="text-[10px] text-slate-400">${b.t === "info" ? "Bảng Email / Mã đơn / Gói / HSD — tự điền theo đơn" : b.t === "support" ? "Khối hỗ trợ Zalo / Messenger / Telegram / WeChat" : "—"}</div>`;
        return `<div onclick="mcSelectBlock(${i})" class="bg-white border ${mcSel === i ? "border-indigo-400" : "border-slate-200"} rounded-xl p-2.5 space-y-1.5"><div class="flex items-center gap-1 flex-wrap"><span class="text-[11px] font-black text-slate-600 mr-1">${nm}</span>${ab}${tf}${sz}<div class="ml-auto flex gap-1"><button type="button" onclick="mcMove(${i},-1)" class="w-6 h-6 rounded-md border text-[10px] text-slate-500"><i class="fas fa-arrow-up"></i></button><button type="button" onclick="mcMove(${i},1)" class="w-6 h-6 rounded-md border text-[10px] text-slate-500"><i class="fas fa-arrow-down"></i></button><button type="button" onclick="mcDel(${i})" class="w-6 h-6 rounded-md border text-[10px] text-red-500"><i class="fas fa-xmark"></i></button></div></div>${body}</div>`;
      }).join("") || '<div class="text-xs text-slate-400 italic p-3 text-center">Chưa có khối nào</div>';
    }
    mcPreview();
  }

  function mcToHtml() {
    try {
      return mailRender(mcToTpl(), mcSampleVars(), getPD());
    } catch (e) {
      console.error("Lỗi mcToHtml:", e);
      return "<div style='color:red;padding:12px;'>Lỗi render mail preview: " + htmlEscape(e.message) + "</div>";
    }
  }

  function mcPreview() {
    const iframe = $("mcPreviewIframe");
    const rendered = mcToHtml();
    if (iframe) {
      iframe.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet"><style>@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap'); body{margin:0;padding:12px;background:#f1f5f9;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;} h2{font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif !important; font-weight:700 !important; letter-spacing:normal !important; text-rendering:optimizeLegibility !important;} *{box-sizing:border-box;}</style></head><body>${rendered}</body></html>`;
    }
    const el = $("mcPreview");
    if (el) el.innerHTML = rendered;
    if ($("mcGradBar")) $("mcGradBar").style.background = mailGrad(mc.c1, mc.c2, mc.ang, mc.stop);
  }

  function mcSet(i, k, v, re) {
    mc.blocks[i][k] = v;
    if (re) mcRenderEditor();
    else mcPreview();
  }

  function mcAdd(t) {
    const nb = { t };
    if (t === "text") nb.x = "";
    if (t === "portal") nb.x = "TRUY CẬP CỔNG KHÁCH HÀNG";
    if (t === "box") { nb.label = "TIÊU ĐỀ"; nb.x = "Nội dung"; nb.theme = "amber"; }
    if (t === "spacer") nb.h = 16;
    if (t === "img") nb.u = "";
    const at = mcSel >= 0 ? mcSel + 1 : mc.blocks.length;
    mc.blocks.splice(at, 0, nb);
    mcSel = at;
    mcRenderEditor();
  }

  function mcMove(i, d) {
    const j = i + d;
    if (j < 0 || j >= mc.blocks.length) return;
    [mc.blocks[i], mc.blocks[j]] = [mc.blocks[j], mc.blocks[i]];
    mcSel = j;
    mcRenderEditor();
  }

  function mcDel(i) {
    mc.blocks.splice(i, 1);
    mcSel = -1;
    mcRenderEditor();
  }

  function mcPickColor(k) {
    mc.color = k;
    if (MC_COLORS[k]) {
      mc.c1 = MC_COLORS[k][0];
      mc.c2 = MC_COLORS[k][1];
    }
    if ($("mcC1")) $("mcC1").value = mc.c1;
    if ($("mcC2")) $("mcC2").value = mc.c2;
    mcPreview();
  }

  function mcColorInput(k, v) {
    mc[k] = v;
    mc.color = mcColorName(mc.c1, mc.c2);
    if ($("mcColor")) $("mcColor").value = mc.color;
    mcPreview();
  }

  function mcGrad(k, v) {
    mc[k] = Number(v);
    const lbl = $(k === "stop" ? "mcStopV" : "mcAngV");
    if (lbl) lbl.textContent = v;
    mcPreview();
  }

  async function mcSaveTemplate() {
    const cmsDb = getCmsDb();
    const i = mcCurKey.indexOf(":"), kind = mcCurKey.slice(0, i), key = mcCurKey.slice(i + 1);
    if (kind === "sys") {
      cmsDb.mailSys = cmsDb.mailSys || {};
      cmsDb.mailSys[key] = mcToTpl();
      if (!cmsDb.mailSys[key].subject) cmsDb.mailSys[key].subject = SYS_TPL[key].subject;
      try {
        await saveCmsDb({ mailSys: cmsDb.mailSys, pushConfig: ensurePushCfg() });
        toast("Đã lưu Mail + Push đồng bộ cho \"" + MC_SYS_NAMES[key].replace(/^\d\.\s/, "") + "\"");
        logEvent("ok", "Soạn mail", "Lưu mẫu hệ thống + Push: " + key);
        mcRenderPresetOptions(mcCurKey);
      } catch (e) {
        toast("Lỗi lưu: " + e.message, "err");
      }
      return;
    }
    const cur = kind === "saved" ? (cmsDb.mailFree || {})[key] : null;
    let name = cur && cur.name ? cur.name : "";
    if (!name) {
      name = prompt("Đặt tên mẫu mail để lưu:", mc.subject || "Mẫu thông báo mới");
      if (!name || !name.trim()) return;
    }
    const id = cur ? key : "f" + Date.now().toString(36);
    cmsDb.mailFree = cmsDb.mailFree || {};
    cmsDb.mailFree[id] = { name: name.trim(), tpl: mcToTpl(), ts: nowMs() };
    try {
      await saveCmsDb({ mailFree: cmsDb.mailFree });
      toast("Đã lưu mẫu \"" + name.trim() + "\"");
      mcCurKey = "saved:" + id;
      mcRenderPresetOptions(mcCurKey);
    } catch (e) {
      toast("Lỗi lưu: " + e.message, "err");
    }
  }

  async function mcExtraAction() {
    const cmsDb = getCmsDb();
    const i = mcCurKey.indexOf(":"), kind = mcCurKey.slice(0, i), key = mcCurKey.slice(i + 1);
    if (mcTab === "sys") {
      if (!(cmsDb.mailSys || {})[key]) return toast("Mẫu này đang là mặc định", "warn");
      if (!confirm("Khôi phục mẫu này về mặc định của hệ thống?")) return;
      delete cmsDb.mailSys[key];
      try {
        await saveCmsDb({ mailSys: cmsDb.mailSys });
        toast("Đã khôi phục mặc định");
        mcRenderPresetOptions(mcCurKey);
        mcLoadPreset();
      } catch (e) {
        toast("Lỗi lưu: " + e.message, "err");
      }
      return;
    }
    if (kind !== "saved") return toast("Chỉ xóa được mẫu do bạn đã lưu", "warn");
    if (!confirm("Xóa mẫu đã lưu này?")) return;
    delete cmsDb.mailFree[key];
    try {
      await saveCmsDb({ mailFree: cmsDb.mailFree });
      toast("Đã xóa mẫu");
      mcRenderPresetOptions();
      mcLoadPreset();
    } catch (e) {
      toast("Lỗi lưu: " + e.message, "err");
    }
  }

  function mcScan(silent = false) {
    const pkgSel = $("mcScanPkgFilter");
    const adminPkgsList = getAdminPkgsList();
    if (pkgSel && pkgSel.options.length <= 1) {
      const dyn = Array.isArray(adminPkgsList) && adminPkgsList.length
        ? adminPkgsList.map(p => [p.id, `${p.name || p.id} (${p.data || ""})`])
        : PKG_LIST.map(([id, lbl]) => [id, lbl]);
      const seen = new Set();
      dyn.forEach(([id, lbl]) => {
        if (!id || seen.has(id)) return;
        seen.add(id);
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = lbl;
        pkgSel.appendChild(opt);
      });
    }
    const qText = ($("mcScanSearch")?.value || "").trim().toLowerCase();
    const expMode = $("mcScanExpFilter")?.value || "active";
    const pkgFilter = $("mcScanPkgFilter")?.value || "all";
    const methodFilter = $("mcScanMethodFilter")?.value || "all";
    const now = nowMs();
    const m = new Map();
    getOrdersDb().filter(o => normSt(o.status) === "success" && o.email).forEach(o => {
      const life = isLife(o.expDate), end = life ? Infinity : expEnd(o.expDate);
      const dl = life ? Infinity : (end ? Math.ceil((end - now) / 864e5) : -1);
      if (expMode === "active" && !life && (!end || end < now)) return;
      if (expMode === "expiring" && (life || !end || end < now || dl > 3)) return;
      if (expMode === "expired" && (life || (end && end >= now))) return;
      if (expMode === "lifetime" && !life) return;
      if (pkgFilter !== "all") {
        const pObj = pkgOf(o);
        const oid = o.pkgId || (pObj ? Object.keys(PKG_DB).find(k => PKG_DB[k] === pObj) : "");
        if (oid !== pkgFilter) return;
      }
      if (methodFilter !== "all" && payOf(o) !== methodFilter) return;
      if (qText) {
        const hay = `${o.email || ""} ${o.id || ""} ${o.zalo || ""} ${o.nickname || ""} ${o.pkg || ""} ${pkgLabel(o)}`.toLowerCase();
        if (!hay.includes(qText)) return;
      }
      const k = o.email.toLowerCase(), c = m.get(k);
      if (!c || oTs(o) > oTs(c)) m.set(k, o);
    });
    mcRecs = [...m.values()].map(o => {
      const life = isLife(o.expDate), end = life ? Infinity : expEnd(o.expDate);
      const dl = life ? Infinity : (end ? Math.ceil((end - now) / 864e5) : -999);
      return {
        email: o.email,
        id: o.id,
        exp: life ? "Vĩnh viễn" : (o.expDate || "—"),
        daysLeft: dl,
        life,
        method: payOf(o) || "Bank",
        zalo: o.zalo || "",
        pkg: pkgLabel(o),
        o,
        sel: true,
        st: ""
      };
    }).sort((a, c) => a.email.localeCompare(c.email));
    mcRenderRecs();
    if (!silent) toast(`Tìm thấy ${mcRecs.length} khách phù hợp bộ lọc`);
  }

  function mcRenderRecs() {
    const el = $("mcRecs");
    if (!el) return;
    if (!mcRecs.length) {
      el.innerHTML = '<div class="text-xs text-slate-400 italic py-2">Không có khách hàng nào khớp bộ lọc hiện tại.</div>';
      return;
    }
    const n = mcRecs.filter(r => r.sel).length, ic = {
      "": "",
      sending: '<i class="fas fa-spinner fa-spin text-indigo-500"></i>',
      ok: '<i class="fas fa-circle-check text-emerald-500"></i>',
      err: '<i class="fas fa-circle-xmark text-red-500"></i>'
    };
    el.innerHTML = `<label class="flex items-center gap-2 text-xs font-bold text-slate-700 mb-2"><input type="checkbox" ${n === mcRecs.length ? "checked" : ""} onchange="mcToggleAllRecs(this.checked)" class="w-4 h-4 accent-indigo-600">Chọn tất cả (${n}/${mcRecs.length})</label><div class="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">${mcRecs.map((r, i) => {
      const expBadge = r.life
        ? '<span class="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 font-bold text-[10px]">Vĩnh viễn</span>'
        : r.daysLeft < 0
          ? `<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">Hết hạn (${esc(r.exp)})</span>`
          : r.daysLeft <= 3
            ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">Còn ${r.daysLeft}n (${esc(r.exp)})</span>`
            : `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold text-[10px]">HSD ${esc(r.exp)}</span>`;
      return `<label class="flex flex-wrap sm:flex-nowrap items-start sm:items-center gap-2 px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50">
        <input type="checkbox" ${r.sel ? "checked" : ""} onchange="mcToggleRec(${i}, this.checked)" class="w-4 h-4 accent-indigo-600 mt-0.5 sm:mt-0 shrink-0">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="font-bold text-slate-800 break-all">${esc(r.email)}</div>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span class="font-mono font-bold text-indigo-600">${esc(r.id)}</span>
            <span>·</span>
            <span class="font-medium text-slate-700">${esc(r.pkg)}</span>
            <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold text-[10px]">${esc(r.method)}</span>
            ${r.zalo ? `<span class="text-sky-600 font-medium">Zalo: ${esc(r.zalo)}</span>` : ""}
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0 ml-6 sm:ml-0">${expBadge}<span class="w-4 text-center">${ic[r.st] || ""}</span></div>
      </label>`;
    }).join("")}</div>`;
  }

  async function mcSend() {
    if (mcSending) return;
    if (mcTab !== "free") return;
    const channel = $("mcSendChannel")?.value || "both";
    const sendMailNow = channel === "mail" || channel === "both";
    const sendPushNow = channel === "push" || channel === "both";
    if (sendMailNow && !isMailMaster()) return toast("Web đang ở chế độ SLAVE Email, hãy chọn 'Chỉ gửi Push' hoặc bật Master", "err");
    const list = mcRecs.filter(r => r.sel);
    if (!list.length) return toast("Chưa chọn khách nào (bấm Quét & Lọc danh sách)", "err");
    const subj = (mc.subject || "").trim();
    if (sendMailNow && !subj) return toast("Nhập tiêu đề (subject) mail", "err");
    if (sendMailNow && !mc.blocks.length) return toast("Mail chưa có nội dung", "err");
    const pTitleRaw = ($("pushTplTitle")?.value || "").trim() || subj;
    const pMsgRaw = ($("pushTplMessage")?.value || "").trim();
    const pUrlRaw = ($("pushTplUrl")?.value || "").trim() || "/portal/order/{orderId}";
    if (sendPushNow && (!pTitleRaw || !pMsgRaw)) return toast("Nhập Tiêu đề & Nội dung thông báo đẩy (hoặc bấm 'Lấy từ nội dung Mail')", "err");
    const chLabel = channel === "both" ? "Mail + Push" : (channel === "push" ? "Push cá nhân hóa" : "Email");
    if (!confirm(`Gửi ${chLabel} cho ${list.length} khách đã chọn?`)) return;
    mcSending = true;
    mcStop = false;
    if ($("mcProg")) $("mcProg").classList.remove("hidden");
    let okMail = 0, okPush = 0;
    const tpl = mcToTpl();
    const PD = getPD();
    const batchLogs = [];
    const subVars = (s, v) => String(s || "").replace(/\{(id|orderId|pkg|pkgName|exp|expDate|daysLeft|email)\}/g, (_, k) => {
      if (k === "id" || k === "orderId") return v.orderId || "";
      if (k === "pkg" || k === "pkgName") return v.pkgName || v.pkg || "";
      if (k === "exp" || k === "expDate") return v.exp || "";
      if (k === "daysLeft") return v.daysLeft !== undefined ? String(v.daysLeft) : "";
      if (k === "email") return v.email || "";
      return "";
    });

    for (let i = 0; i < list.length; i++) {
      if (mcStop) {
        toast("Đã dừng theo yêu cầu", "warn");
        break;
      }
      const r = list[i];
      r.st = "sending";
      mcRenderRecs();
      if ($("mcProgTxt")) $("mcProgTxt").textContent = `Đang gửi (${chLabel}) ${i + 1}/${list.length}: ${r.email}`;
      let anyOk = false;
      const v = orderVars(r.o, { daysLeft: r.daysLeft >= 0 && r.daysLeft < 9999 ? r.daysLeft : "" });
      if (sendMailNow) {
        try {
          await sendMailClient(r.email, subjVars(subj, v), mailRender(tpl, v, PD));
          okMail++;
          anyOk = true;
        } catch (e) {}
      }
      if (sendPushNow && r.id) {
        try {
          const pRes = await aj("/api/admin/push/send", {
            method: "POST",
            soft: true,
            body: { mode: "order", orderId: r.id, title: subVars(pTitleRaw, v), message: subVars(pMsgRaw, v), target_url: subVars(pUrlRaw, v) }
          });
          if (pRes && pRes.ok) { okPush++; anyOk = true; }
        } catch (e) {}
      }
      r.st = anyOk ? "ok" : "err";
      batchLogs.push({ lvl: anyOk ? "ok" : "error", act: `Gửi ${chLabel}`, msg: `${subj || pTitleRaw} → ${r.email}`, ref: r.id });
      if ($("mcBar")) $("mcBar").style.width = Math.round((i + 1) / list.length * 100) + "%";
      mcRenderRecs();
      await sleep(sendMailNow ? 1200 : 250);
    }

    if (batchLogs.length) {
      try { await aj("/api/admin/log_batch", { method: "POST", body: { logs: batchLogs }, soft: true }); } catch (e) {}
    }

    mcSending = false;
    const summary = `Hoàn tất: ${sendMailNow ? `${okMail}/${list.length} Mail` : ""}${sendMailNow && sendPushNow ? " · " : ""}${sendPushNow ? `${okPush}/${list.length} Push` : ""}`;
    if ($("mcProgTxt")) $("mcProgTxt").textContent = summary;
    toast(summary);
  }

  // ==================== UNIFIED WEBPUSHR PUSH (SYNCED 1-1 WITH MAIL) ====================
  const MAIL_TO_PUSH_KEY = {
    success: "new",
    failed: "failed",
    exp: "exp",
    support: "support",
    data: "data_done"
  };
  const PUSH_DEFAULT_EVENTS = {
    new: true, renew: true, upgrade: true, exp: true, data_done: true, failed: false, support: true,
    admin_new: true, admin_renew: true, admin_upgrade: true, admin_data: true, admin_paid: true
  };
  const ADMIN_PUSH_LABELS = {
    admin_new: "Ad: Đơn mới",
    admin_renew: "Ad: Gia hạn",
    admin_upgrade: "Ad: Nâng gói",
    admin_data: "Ad: Tra cứu data",
    admin_paid: "Ad: Đã TT"
  };
  const PUSH_DEFAULT_TPLS = {
    new: { title: "VPNTrinhHg · Đơn {id} đã kích hoạt", message: "Gói {pkg} đã sẵn sàng sử dụng (HSD: {expDate}). Bấm để mở Portal lấy link.", target_url: "/portal/order/{id}" },
    renew: { title: "VPNTrinhHg · Gia hạn {id} thành công", message: "Đơn {id} ({pkg}) đã được gia hạn đến {expDate}. Bấm để xem chi tiết.", target_url: "/portal/order/{id}" },
    upgrade: { title: "VPNTrinhHg · Nâng gói {id} thành công", message: "Đơn {id} đã nâng cấp lên {pkg} (HSD: {expDate}). Bấm để xem link mới.", target_url: "/portal/order/{id}" },
    exp: { title: "VPNTrinhHg · Sắp hết hạn ({daysLeft} ngày)", message: "Đơn {id} ({pkg}) sẽ hết hạn ngày {expDate}. Bấm để gia hạn giữ nguyên link.", target_url: "/portal/order/{id}" },
    data_done: { title: "VPNTrinhHg · Kết quả dung lượng đơn {id}", message: "Đơn {id} ({pkg}) đã dùng khoảng {gb} GB. Bấm để xem chi tiết trong Portal.", target_url: "/portal/order/{id}" },
    failed: { title: "VPNTrinhHg · Đơn {id} chưa thể kích hoạt", message: "Đơn {id} chưa hoàn tất xác nhận thanh toán. Bấm để kiểm tra hoặc liên hệ hỗ trợ.", target_url: "/portal/order/{id}" },
    support: { title: "VPNTrinhHg · Hỗ trợ cài đặt đơn {id}", message: "Chúng tôi đã sẵn sàng hỗ trợ cài đặt VPN cho đơn {id} ({pkg}). Bấm để xem chi tiết.", target_url: "/portal/order/{id}" },
    admin_new: { title: "[ĐƠN MỚI] {id} · {pkg}", message: "Khách {email} vừa đặt {pkg} ({total}) qua {method}.", target_url: "/admin" },
    admin_renew: { title: "[GIA HẠN] {id} · {pkg}", message: "Khách {email} vừa tạo yêu cầu gia hạn {pkg} ({total}).", target_url: "/admin" },
    admin_upgrade: { title: "[NÂNG GÓI] {id} → {pkg}", message: "Khách {email} vừa yêu cầu nâng gói ({total}).", target_url: "/admin" },
    admin_data: { title: "[TRA CỨU DATA] Đơn {id}", message: "Khách {email} yêu cầu kiểm tra dung lượng gói {pkg}.", target_url: "/admin" },
    admin_paid: { title: "[ĐÃ THANH TOÁN] {id}", message: "Đơn {id} ({pkg}) của {email} đã tự động khớp & cấp link.", target_url: "/admin" }
  };
  const PUSH_SAMPLE_VARS = { id: "DH99998888", orderId: "DH99998888", pkg: "Gói 1 tháng VIP", pkgName: "Gói 1 tháng VIP", expDate: "30/12/2026", exp: "30/12/2026", daysLeft: "2", gb: "120", email: "khach@example.com", total: "60.000đ", method: "Bank", reason: "Chưa nhận được tiền" };
  let pushCurKey = "new";
  let freePushDraft = { title: "", message: "", target_url: "/portal/order/{orderId}" };

  function ensurePushCfg() {
    const cmsDb = getCmsDb();
    if (!cmsDb.pushConfig || typeof cmsDb.pushConfig !== "object") cmsDb.pushConfig = { enabled: true, events: { ...PUSH_DEFAULT_EVENTS }, templates: {} };
    if (!cmsDb.pushConfig.events || typeof cmsDb.pushConfig.events !== "object") cmsDb.pushConfig.events = { ...PUSH_DEFAULT_EVENTS };
    if (!cmsDb.pushConfig.templates || typeof cmsDb.pushConfig.templates !== "object") cmsDb.pushConfig.templates = {};
    return cmsDb.pushConfig;
  }
  function getPushTpl(key) {
    const def = PUSH_DEFAULT_TPLS[key] || { title: "VPNTrinhHg", message: "", target_url: "/" };
    const cur = ensurePushCfg().templates[key] || {};
    return {
      title: cur.title !== undefined && cur.title !== "" ? cur.title : def.title,
      message: cur.message !== undefined && cur.message !== "" ? cur.message : def.message,
      target_url: cur.target_url !== undefined && cur.target_url !== "" ? cur.target_url : def.target_url
    };
  }
  function isPushEvOn(key) {
    const ev = ensurePushCfg().events;
    return Object.prototype.hasOwnProperty.call(ev, key) ? !!ev[key] : !!PUSH_DEFAULT_EVENTS[key];
  }
  function formatPushSample(str) {
    return String(str || "").replace(/\{(id|orderId|pkg|pkgName|expDate|exp|daysLeft|gb|email|total|method|reason)\}/g, (_, k) => PUSH_SAMPLE_VARS[k] || "");
  }
  function updatePushAdminDeviceBadge() {
    const el = $("pushAdminDeviceStatus");
    if (!el) return;
    const granted = typeof Notification !== "undefined" && Notification.permission === "granted";
    el.className = granted
      ? "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
      : "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200";
    el.innerHTML = granted ? '<i class="fas fa-circle-check text-[9px]"></i><span>Admin: Bật</span>' : '<i class="fas fa-bell-slash text-[9px]"></i><span>Admin: Tắt</span>';
  }
  async function loadPushStudioStatus() {
    updatePushAdminDeviceBadge();
    const badge = $("pushApiStatusBadge");
    if (!badge) return;
    try {
      const res = await aj("/api/admin/push/status", { soft: true });
      badge.className = res && res.configured
        ? "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
        : "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200";
      badge.innerHTML = res && res.configured
        ? '<i class="fas fa-plug-circle-check text-[9px]"></i><span>Webpushr: Sẵn sàng</span>'
        : '<i class="fas fa-triangle-exclamation text-[9px]"></i><span>Thiếu Key/Token</span>';
    } catch (e) {
      badge.innerHTML = '<i class="fas fa-circle-exclamation text-[9px]"></i><span>Webpushr: Lỗi</span>';
    }
  }
  function renderPushPreview() {
    const box = $("pushPreviewCard");
    if (!box) return;
    const src = mcTab === "free" ? freePushDraft : getPushTpl(pushCurKey);
    const title = formatPushSample(src.title) || "VPNTrinhHg";
    const msg = formatPushSample(src.message) || "Nội dung thông báo đẩy...";
    const url = formatPushSample(src.target_url) || "/";
    box.innerHTML = `<div class="bg-white border border-orange-200/80 rounded-xl shadow-xs p-2.5 flex items-start gap-2"><div class="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center shrink-0"><i class="fas fa-bell text-xs"></i></div><div class="min-w-0 flex-1"><div class="flex items-center justify-between gap-2"><span class="text-[11px] font-extrabold text-slate-900 truncate">${esc(title)}</span><span class="text-[9px] text-slate-400 shrink-0">vừa xong</span></div><p class="text-[10.5px] text-slate-600 leading-snug mt-0.5 break-words">${esc(msg)}</p><div class="mt-0.5 text-[9px] font-mono text-indigo-600 truncate">${esc(url)}</div></div></div>`;
  }
  function syncInlinePushPanel() {
    const cfg = ensurePushCfg();
    if ($("pushMasterEnabled")) $("pushMasterEnabled").checked = cfg.enabled !== false;
    const isFree = mcTab === "free";
    if ($("mcPushSysControls")) $("mcPushSysControls").classList.toggle("hidden", isFree);
    if ($("mcPushFreeTools")) $("mcPushFreeTools").classList.toggle("hidden", !isFree);
    if ($("mcPushAdminStrip")) $("mcPushAdminStrip").classList.toggle("hidden", isFree);
    if ($("mcPushBoxTitle")) $("mcPushBoxTitle").textContent = isFree ? "Thông báo đẩy phát sóng (từ mẫu tự do)" : `Thông báo đẩy đi kèm (${pushCurKey})`;
    const mailKey = mcCurKey.includes(":") ? mcCurKey.split(":")[1] : "";
    const subWrap = $("mcPushSubPills");
    if (subWrap) {
      if (!isFree && mailKey === "success") {
        subWrap.classList.remove("hidden");
        subWrap.innerHTML = [["new", "Kích hoạt mới"], ["renew", "Gia hạn"], ["upgrade", "Nâng gói"]].map(([k, lbl]) =>
          `<button type="button" onclick="pushSelectTpl('${k}')" class="px-2 py-1 rounded-lg text-[10px] font-bold border transition ${pushCurKey === k ? "bg-orange-500 text-white border-orange-500" : "bg-white text-slate-600 border-slate-200 hover:border-orange-300"}">${lbl}</button>`
        ).join("");
      } else {
        subWrap.classList.add("hidden");
      }
    }
    const pill = $("mcPushStatePill");
    if (pill) {
      const on = isFree ? !!(freePushDraft.title && freePushDraft.message) : (cfg.enabled !== false && isPushEvOn(pushCurKey));
      pill.className = `px-2 py-0.5 rounded-full text-[10px] font-bold ${on ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`;
      pill.textContent = isFree ? (on ? "Sẵn sàng" : "Chưa soạn") : (on ? "Bật" : "Tắt");
    }
    if (!isFree && $("pushEventEnabled")) $("pushEventEnabled").checked = isPushEvOn(pushCurKey);
    const tpl = isFree ? freePushDraft : getPushTpl(pushCurKey);
    if ($("pushTplTitle")) $("pushTplTitle").value = tpl.title || "";
    if ($("pushTplMessage")) $("pushTplMessage").value = tpl.message || "";
    if ($("pushTplUrl")) $("pushTplUrl").value = tpl.target_url || "";
    const sum = $("pushEventsSummary");
    if (sum && !isFree) {
      sum.innerHTML = Object.keys(ADMIN_PUSH_LABELS).map(k => {
        const on = cfg.enabled !== false && isPushEvOn(k);
        return `<button type="button" onclick="pushSelectTpl('${k}')" class="px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${pushCurKey === k ? "ring-2 ring-orange-300 " : ""}${on ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-white text-slate-500 border-slate-200"}">${on ? "● " : "○ "}${esc(ADMIN_PUSH_LABELS[k])}</button>`;
      }).join("");
    }
    renderPushPreview();
  }
  function pushSelectTpl(key) {
    if (!PUSH_DEFAULT_TPLS[key]) return;
    pushCurKey = key;
    syncInlinePushPanel();
  }
  function pushSetField(field, val) {
    if (mcTab === "free") freePushDraft[field] = val;
    else ensurePushCfg().templates[pushCurKey] = { ...getPushTpl(pushCurKey), [field]: val };
    renderPushPreview();
    if (mcTab === "free" && $("mcPushStatePill")) {
      const ok = !!(freePushDraft.title && freePushDraft.message);
      $("mcPushStatePill").className = `px-2 py-0.5 rounded-full text-[10px] font-bold ${ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`;
      $("mcPushStatePill").textContent = ok ? "Sẵn sàng" : "Chưa soạn";
    }
  }
  function pushToggleMaster(on) {
    const cfg = ensurePushCfg();
    cfg.enabled = !!on;
    saveCmsDb({ pushConfig: cfg }).catch(() => {});
    syncInlinePushPanel();
  }
  function pushToggleEvent(on) {
    ensurePushCfg().events[pushCurKey] = !!on;
    syncInlinePushPanel();
  }
  function pushResetTpl() {
    const cfg = ensurePushCfg();
    delete cfg.templates[pushCurKey];
    cfg.events[pushCurKey] = !!PUSH_DEFAULT_EVENTS[pushCurKey];
    syncInlinePushPanel();
    toast("Đã khôi phục Push mặc định (bấm Lưu mẫu để áp dụng).");
  }
  function mcCopyMailToPush() {
    const firstTxt = (mc.blocks || []).find(b => b && b.t === "text" && b.x && !/^xin chào/i.test(String(b.x).trim()));
    freePushDraft.title = (mc.subject || mc.title || "VPNTrinhHg · Thông báo").replace(/\n/g, " ").trim();
    freePushDraft.message = firstTxt ? String(firstTxt.x).replace(/\*\*/g, "").slice(0, 180) : "Bấm để xem chi tiết thông báo mới trong Portal.";
    freePushDraft.target_url = "/portal/order/{orderId}";
    syncInlinePushPanel();
    toast("Đã chép nội dung từ mẫu Mail sang Push!");
  }
  async function mcBroadcastAllPush() {
    const title = ($("pushTplTitle")?.value || "").trim();
    const message = ($("pushTplMessage")?.value || "").trim();
    const target_url = ($("pushTplUrl")?.value || "").trim() || "/";
    if (!title || !message) return toast("Nhập Tiêu đề & Nội dung Push (hoặc bấm 'Lấy từ nội dung Mail')", "err");
    if (typeof confirm === "function" && !confirm(`Gửi Push "${title}" tới TOÀN BỘ thiết bị đã đăng ký Webpushr?`)) return;
    try {
      const res = await aj("/api/admin/push/send", { method: "POST", soft: true, body: { mode: "all", title, message, target_url } });
      if (res && res.ok) toast("Đã phát sóng Push tới toàn bộ thiết bị!");
      else if (res && res.skipped) toast("Thiếu WEBPUSHR_KEY / WEBPUSHR_AUTH_TOKEN.", "warn");
      else toast("Gửi Push thất bại — kiểm tra Webpushr Key/Token.", "err");
    } catch (e) { toast("Lỗi gọi Push API: " + e.message, "err"); }
  }

  async function registerAdminPushDevice() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return toast("Trình duyệt không hỗ trợ Web Push.", "warn");
    }
    if (Notification.permission === "denied") {
      return toast("Quyền thông báo đang bị chặn trên trình duyệt. Hãy bật lại cạnh thanh địa chỉ.", "warn");
    }
    try {
      localStorage.removeItem("_webpushrPromptAction");
      localStorage.removeItem("_webpushrCustomAttribute");
    } catch (e) {}
    try {
      if ("serviceWorker" in navigator && !(window.WebPushr && window.WebPushr.swRegistration)) {
        const reg = await navigator.serviceWorker.register("/webpushr-sw.js", { scope: "/" });
        if (window.WebPushr && reg) window.WebPushr.swRegistration = reg;
      }
    } catch (e) {}

    const tagAdmin = () => {
      try {
        if (typeof window.webpushr === "function") {
          window.webpushr("attributes", { role: "admin" });
        }
      } catch (e) {}
      updatePushAdminDeviceBadge();
    };

    if (Notification.permission === "granted") {
      try {
        if (window.WebPushr && !window.WebPushr.endpoint && typeof window._webpushrSubscribeNow === "function") {
          await window._webpushrSubscribeNow();
        }
      } catch (e) {}
      tagAdmin();
      return toast("Đã gắn thẻ máy Admin (role=admin) thành công!");
    }

    if (typeof window._webpushrRequestPermission === "function") {
      window._webpushrRequestPermission();
      setTimeout(() => {
        if (Notification.permission === "granted") {
          tagAdmin();
          toast("Đã bật Push Admin trên thiết bị này!");
        }
      }, 1500);
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        if (typeof window._webpushrSubscribeNow === "function") {
          try { await window._webpushrSubscribeNow(); } catch (e) {}
        }
        tagAdmin();
        toast("Đã bật Push Admin trên thiết bị này!");
      } else {
        toast("Chưa cấp quyền thông báo.", "warn");
      }
    } catch (e) {
      toast("Không thể bật thông báo — kiểm tra AdBlock.", "warn");
    }
  }

  return {
    MC_COLORS,
    MC_BT,
    MC_VARS_BASE,
    MC_VARS_SYS,
    MC_SYS_KEYS,
    MC_SYS_NAMES,
    MC_PRESETS,
    mcColorName,
    mcClone,
    tplToMc,
    mcToTpl,
    mcSampleVars,
    mcRenderTabs,
    mcRenderPresetOptions,
    mcSetField,
    mcSelectBlock,
    mcRequestStop,
    mcToggleAllRecs,
    mcToggleRec,
    mcNewTemplate,
    mcLoadPreset,
    mcSwitchTab,
    renderMailComposer,
    mcInsertVar,
    mcRenderEditor,
    mcToHtml,
    mcPreview,
    mcSet,
    mcAdd,
    mcMove,
    mcDel,
    mcPickColor,
    mcColorInput,
    mcGrad,
    mcSaveTemplate,
    mcExtraAction,
    mcScan,
    mcRenderRecs,
    mcSend,
    loadPushStudioStatus,
    syncInlinePushPanel,
    pushSelectTpl,
    pushSetField,
    pushToggleEvent,
    pushToggleMaster,
    pushResetTpl,
    mcCopyMailToPush,
    mcBroadcastAllPush,
    registerAdminPushDevice,
    getMc: () => mc,
    getMcTab: () => mcTab
  };
}
