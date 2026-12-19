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
      subject: "VPN Trinh Hg - Thông báo bảo trì hệ thống",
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
      subject: "VPN Trinh Hg - Thông báo",
      title: "THÔNG BÁO\nTỪ VPN TRINH HG",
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
      subject: "VPN Trinh Hg - Ưu đãi dành cho bạn",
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
      subject: "VPN Trinh Hg - Hướng dẫn xử lý khi mất kết nối",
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
    ["sys", "free", "push"].forEach(t => { if ($("mcTab-" + t)) $("mcTab-" + t).classList.toggle("active", mcTab === t); });
    const isPush = mcTab === "push";
    if ($("mailComposerGrid")) $("mailComposerGrid").classList.toggle("hidden", isPush);
    if ($("mailMobileModeSwitch")) $("mailMobileModeSwitch").classList.toggle("hidden", isPush);
    if ($("mcRecipPanel")) $("mcRecipPanel").classList.toggle("hidden", mcTab !== "free");
    if ($("mailPushStudioPane")) $("mailPushStudioPane").classList.toggle("hidden", !isPush);
    if ($("mcHint")) {
      if (isPush) {
        $("mcHint").innerHTML = "Quản lý mẫu <b>Thông báo đẩy Webpushr</b> cho cả Khách hàng &amp; Admin, xem trước trực tiếp và gửi thử nhanh.";
      } else if (mcTab === "sys") {
        $("mcHint").innerHTML = "5 mẫu tự động của hệ thống. Bấm <b>Lưu mẫu</b> để áp dụng ngay cho Worker khi gửi mail.";
      } else {
        $("mcHint").innerHTML = "Soạn thông báo tự do hoặc sửa từ mẫu có sẵn, sau đó lọc danh sách bên dưới để gửi.";
      }
    }
    if ($("mcExtraBtn") && !isPush) $("mcExtraBtn").innerHTML = mcTab === "sys"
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
      subject: "VPN Trinh Hg - Thông báo mới",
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
  }

  function mcSwitchTab(t, fromHistory = false) {
    mcTab = t === "free" ? "free" : (t === "push" ? "push" : "sys");
    saveAdminSubTab("t-mail", mcTab);
    mcRenderTabs();
    if (mcTab === "push") {
      renderPushStudio();
      loadPushStudioStatus();
    } else {
      mcRenderPresetOptions();
      mcLoadPreset();
    }
    if (!fromHistory) replaceCurrentAdminNav("t-mail");
  }

  function renderMailComposer() {
    if (!mcInited) {
      mcInited = true;
      const saved = getAdminSubTab("t-mail", "sys");
      mcTab = saved === "free" ? "free" : (saved === "push" ? "push" : "sys");
      mcRenderTabs();
      if (mcTab === "push") {
        renderPushStudio();
        loadPushStudioStatus();
      } else {
        mcRenderPresetOptions();
        mcLoadPreset();
      }
      return;
    }
    mcRenderTabs();
    if (mcTab === "push") {
      renderPushStudio();
      loadPushStudioStatus();
    } else {
      mcRenderEditor();
    }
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
        await saveCmsDb({ mailSys: cmsDb.mailSys });
        toast("Đã lưu — trở thành mẫu production mặc định cho \"" + MC_SYS_NAMES[key].replace(/^\d\.\s/, "") + "\"");
        logEvent("ok", "Soạn mail", "Lưu mẫu hệ thống: " + key);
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
    if (!isMailMaster()) return toast("Web đang ở chế độ SLAVE Email, không được gửi mail", "err");
    const list = mcRecs.filter(r => r.sel);
    if (!list.length) return toast("Chưa chọn email nào (bấm Quét danh sách)", "err");
    const subj = (mc.subject || "").trim();
    if (!subj) return toast("Nhập tiêu đề (subject) mail", "err");
    if (!mc.blocks.length) return toast("Mail chưa có nội dung", "err");
    if (!confirm(`Bắn mail "${subj}" cho ${list.length} người?\nHệ thống gửi lần lượt từng người một, xong người này mới tới người kia.`)) return;
    mcSending = true;
    mcStop = false;
    if ($("mcProg")) $("mcProg").classList.remove("hidden");
    let ok = 0;
    const tpl = mcToTpl();
    const PD = getPD();
    const batchLogs = [];

    for (let i = 0; i < list.length; i++) {
      if (mcStop) {
        toast("Đã dừng theo yêu cầu", "warn");
        break;
      }
      const r = list[i];
      r.st = "sending";
      mcRenderRecs();
      if ($("mcProgTxt")) $("mcProgTxt").textContent = `Đang gửi ${i + 1}/${list.length}: ${r.email}`;
      try {
        const v = orderVars(r.o);
        await sendMailClient(r.email, subjVars(subj, v), mailRender(tpl, v, PD));
        r.st = "ok";
        ok++;
        batchLogs.push({ lvl: "ok", act: "Gửi mail", msg: `Thông báo "${subj}" → ${r.email}`, ref: r.id });
      } catch (e) {
        r.st = "err";
        batchLogs.push({ lvl: "error", act: "Gửi mail", msg: `Lỗi "${subj}" → ${r.email}`, ref: r.id });
      }
      if ($("mcBar")) $("mcBar").style.width = Math.round((i + 1) / list.length * 100) + "%";
      mcRenderRecs();
      await sleep(1500);
    }

    if (batchLogs.length) {
      try { await aj("/api/admin/log_batch", { method: "POST", body: { logs: batchLogs }, soft: true }); } catch (e) {}
    }

    mcSending = false;
    if ($("mcProgTxt")) $("mcProgTxt").textContent = `Hoàn tất: đã gửi ${ok}/${list.length} email.`;
    toast(`Đã gửi ${ok}/${list.length} email`);
  }

  // ==================== WEBPUSHR PUSH STUDIO ====================
  const PUSH_DEFAULT_EVENTS = {
    new: true, renew: true, upgrade: true, exp: true, data_done: true, failed: false,
    admin_new: true, admin_renew: true, admin_upgrade: true, admin_data: true, admin_paid: true
  };
  const PUSH_EVENT_LABELS = {
    new: "Kích hoạt mới",
    renew: "Gia hạn",
    upgrade: "Nâng gói",
    exp: "Nhắc hạn",
    data_done: "Kết quả data",
    failed: "Đơn lỗi",
    admin_new: "Ad: Đơn mới",
    admin_renew: "Ad: Gia hạn",
    admin_upgrade: "Ad: Nâng gói",
    admin_data: "Ad: Tra cứu data",
    admin_paid: "Ad: Đã TT"
  };
  const PUSH_DEFAULT_TPLS = {
    new: { title: "VPN Trinh Hg · Đơn {id} đã kích hoạt", message: "Gói {pkg} đã sẵn sàng sử dụng (HSD: {expDate}). Bấm để mở Portal lấy link.", target_url: "/portal/order/{id}" },
    renew: { title: "VPN Trinh Hg · Gia hạn {id} thành công", message: "Đơn {id} ({pkg}) đã được gia hạn đến {expDate}. Bấm để xem chi tiết.", target_url: "/portal/order/{id}" },
    upgrade: { title: "VPN Trinh Hg · Nâng gói {id} thành công", message: "Đơn {id} đã nâng cấp lên {pkg} (HSD: {expDate}). Bấm để xem link mới.", target_url: "/portal/order/{id}" },
    exp: { title: "VPN Trinh Hg · Sắp hết hạn ({daysLeft} ngày)", message: "Đơn {id} ({pkg}) sẽ hết hạn ngày {expDate}. Bấm để gia hạn giữ nguyên link.", target_url: "/portal/order/{id}" },
    data_done: { title: "VPN Trinh Hg · Kết quả dung lượng đơn {id}", message: "Đơn {id} ({pkg}) đã dùng khoảng {gb} GB. Bấm để xem chi tiết trong Portal.", target_url: "/portal/order/{id}" },
    failed: { title: "VPN Trinh Hg · Đơn {id} chưa thể kích hoạt", message: "Đơn {id} chưa hoàn tất xác nhận thanh toán. Bấm để kiểm tra hoặc liên hệ hỗ trợ.", target_url: "/portal/order/{id}" },
    admin_new: { title: "[ĐƠN MỚI] {id} · {pkg}", message: "Khách {email} vừa đặt {pkg} ({total}) qua {method}.", target_url: "/admin" },
    admin_renew: { title: "[GIA HẠN] {id} · {pkg}", message: "Khách {email} vừa tạo yêu cầu gia hạn {pkg} ({total}).", target_url: "/admin" },
    admin_upgrade: { title: "[NÂNG GÓI] {id} → {pkg}", message: "Khách {email} vừa yêu cầu nâng gói ({total}).", target_url: "/admin" },
    admin_data: { title: "[TRA CỨU DATA] Đơn {id}", message: "Khách {email} yêu cầu kiểm tra dung lượng gói {pkg}.", target_url: "/admin" },
    admin_paid: { title: "[ĐÃ THANH TOÁN] {id}", message: "Đơn {id} ({pkg}) của {email} đã tự động khớp & cấp link.", target_url: "/admin" }
  };
  const PUSH_VARS = ["{id}", "{pkg}", "{expDate}", "{daysLeft}", "{gb}", "{email}", "{total}", "{method}"];
  const PUSH_SAMPLE_VARS = {
    id: "DH99998888",
    pkg: "Gói 1 tháng VIP",
    expDate: "30/12/2026",
    daysLeft: "2",
    gb: "120",
    email: "khach@example.com",
    total: "60.000đ",
    method: "Ngân hàng VN"
  };

  let pushCurKey = "new";
  let pushPreviewMode = "desktop";
  let pushSendMode = "order";
  let pushLastFocusEl = null;

  function ensurePushCfg() {
    const cmsDb = getCmsDb();
    if (!cmsDb.pushConfig || typeof cmsDb.pushConfig !== "object") {
      cmsDb.pushConfig = { enabled: true, events: { ...PUSH_DEFAULT_EVENTS }, templates: {} };
    }
    if (!cmsDb.pushConfig.events || typeof cmsDb.pushConfig.events !== "object") {
      cmsDb.pushConfig.events = { ...PUSH_DEFAULT_EVENTS };
    }
    if (!cmsDb.pushConfig.templates || typeof cmsDb.pushConfig.templates !== "object") {
      cmsDb.pushConfig.templates = {};
    }
    return cmsDb.pushConfig;
  }

  function getPushTpl(key) {
    const cfg = ensurePushCfg();
    const def = PUSH_DEFAULT_TPLS[key] || { title: "VPN Trinh Hg", message: "", target_url: "/" };
    const cur = cfg.templates[key] || {};
    return {
      title: cur.title !== undefined && cur.title !== "" ? cur.title : def.title,
      message: cur.message !== undefined && cur.message !== "" ? cur.message : def.message,
      target_url: cur.target_url !== undefined && cur.target_url !== "" ? cur.target_url : def.target_url
    };
  }

  function isPushEvOn(key) {
    const cfg = ensurePushCfg();
    if (Object.prototype.hasOwnProperty.call(cfg.events, key)) return !!cfg.events[key];
    return !!PUSH_DEFAULT_EVENTS[key];
  }

  function formatPushSample(str) {
    return String(str || "").replace(/\{(id|pkg|expDate|daysLeft|gb|email|total|method)\}/g, (_, k) => PUSH_SAMPLE_VARS[k] || "");
  }

  function updatePushAdminDeviceBadge() {
    const el = $("pushAdminDeviceStatus");
    if (!el) return;
    const granted = typeof Notification !== "undefined" && Notification.permission === "granted";
    el.className = granted
      ? "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
      : "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200";
    el.innerHTML = granted
      ? '<i class="fas fa-circle-check text-[10px]"></i><span>Máy Admin: đã bật Push</span>'
      : '<i class="fas fa-bell-slash text-[10px]"></i><span>Máy Admin: chưa bật</span>';
  }

  async function loadPushStudioStatus() {
    updatePushAdminDeviceBadge();
    const badge = $("pushApiStatusBadge");
    if (!badge) return;
    try {
      const res = await aj("/api/admin/push/status", { soft: true });
      if (res && res.configured) {
        badge.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200";
        badge.innerHTML = '<i class="fas fa-plug-circle-check text-[10px]"></i><span>Webpushr Secret: Đã gắn</span>';
      } else {
        badge.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200";
        badge.innerHTML = '<i class="fas fa-triangle-exclamation text-[10px]"></i><span>Thiếu WEBPUSHR_KEY / TOKEN</span>';
      }
    } catch (e) {
      badge.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200";
      badge.innerHTML = '<i class="fas fa-circle-exclamation text-[10px]"></i><span>Không kiểm tra được Worker</span>';
    }
  }

  function renderPushPreview() {
    const box = $("pushPreviewCard");
    if (!box) return;
    const tpl = getPushTpl(pushCurKey);
    const title = formatPushSample(tpl.title) || "VPN Trinh Hg";
    const msg = formatPushSample(tpl.message) || "Nội dung thông báo đẩy...";
    const targetUrl = formatPushSample(tpl.target_url) || "/";
    const isMob = pushPreviewMode === "mobile";
    box.innerHTML = `
      <div class="${isMob ? "w-[300px]" : "w-full"} bg-white border border-slate-200 rounded-2xl shadow-md p-3 flex items-start gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-xs">
          <i class="fas fa-shield-halved text-sm"></i>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-extrabold text-slate-900 truncate">${esc(title)}</span>
            <span class="text-[9px] text-slate-400 shrink-0">vừa xong</span>
          </div>
          <p class="text-[11px] text-slate-600 leading-snug mt-0.5 break-words">${esc(msg)}</p>
          <div class="mt-1 text-[9px] font-mono text-indigo-600 truncate">${esc(targetUrl)}</div>
        </div>
      </div>`;
  }

  function renderPushEventsSummary() {
    const wrap = $("pushEventsSummary");
    if (!wrap) return;
    const cfg = ensurePushCfg();
    wrap.innerHTML = Object.keys(PUSH_EVENT_LABELS).map(k => {
      const on = cfg.enabled !== false && isPushEvOn(k);
      const active = pushCurKey === k;
      return `<button type="button" onclick="pushSelectTpl('${k}')" class="px-2 py-1 rounded-lg text-[10px] font-bold border transition ${active ? "ring-2 ring-indigo-300 " : ""}${on ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-500 border-slate-200"}">${on ? "● " : "○ "}${esc(PUSH_EVENT_LABELS[k])}</button>`;
    }).join("");
  }

  function renderPushStudio() {
    const cfg = ensurePushCfg();
    if ($("pushMasterEnabled")) $("pushMasterEnabled").checked = cfg.enabled !== false;
    if ($("pushTplSelect")) $("pushTplSelect").value = pushCurKey;
    if ($("pushEventEnabled")) $("pushEventEnabled").checked = isPushEvOn(pushCurKey);
    const tpl = getPushTpl(pushCurKey);
    if ($("pushTplTitle")) {
      $("pushTplTitle").value = tpl.title;
      $("pushTplTitle").onfocus = () => { pushLastFocusEl = $("pushTplTitle"); };
    }
    if ($("pushTplMessage")) {
      $("pushTplMessage").value = tpl.message;
      $("pushTplMessage").onfocus = () => { pushLastFocusEl = $("pushTplMessage"); };
    }
    if ($("pushTplUrl")) {
      $("pushTplUrl").value = tpl.target_url;
      $("pushTplUrl").onfocus = () => { pushLastFocusEl = $("pushTplUrl"); };
    }
    if ($("pushVarChips")) {
      $("pushVarChips").innerHTML = PUSH_VARS.map(v => `<button type="button" onclick="pushInsertVar('${v}')" class="px-2 py-1 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 font-mono text-[10px] font-bold transition">${esc(v)}</button>`).join("");
    }
    updatePushAdminDeviceBadge();
    renderPushEventsSummary();
    renderPushPreview();
    pushSelectSendMode(pushSendMode);
  }

  function pushSelectTpl(key) {
    if (!PUSH_DEFAULT_TPLS[key]) return;
    pushCurKey = key;
    renderPushStudio();
  }

  function pushSetField(field, val) {
    const cfg = ensurePushCfg();
    cfg.templates[pushCurKey] = { ...getPushTpl(pushCurKey), [field]: val };
    renderPushPreview();
  }

  function pushToggleMaster(on) {
    ensurePushCfg().enabled = !!on;
    renderPushEventsSummary();
  }

  function pushToggleEvent(on) {
    ensurePushCfg().events[pushCurKey] = !!on;
    renderPushEventsSummary();
  }

  function pushInsertVar(v) {
    const el = pushLastFocusEl && document.body.contains(pushLastFocusEl) ? pushLastFocusEl : $("pushTplMessage");
    if (!el) return;
    const s = el.selectionStart ?? el.value.length;
    const e = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, s) + v + el.value.slice(e);
    el.focus();
    el.selectionStart = el.selectionEnd = s + v.length;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function pushResetTpl() {
    const cfg = ensurePushCfg();
    delete cfg.templates[pushCurKey];
    cfg.events[pushCurKey] = !!PUSH_DEFAULT_EVENTS[pushCurKey];
    renderPushStudio();
    toast("Đã khôi phục mẫu mặc định (nhớ bấm Lưu cấu hình Push).");
  }

  function pushSetPreviewMode(m) {
    pushPreviewMode = m === "mobile" ? "mobile" : "desktop";
    if ($("btnPushPvDesk")) $("btnPushPvDesk").className = pushPreviewMode === "desktop" ? "px-2 py-1 rounded-md bg-white text-indigo-700 shadow-xs transition" : "px-2 py-1 rounded-md text-slate-500 transition";
    if ($("btnPushPvMob")) $("btnPushPvMob").className = pushPreviewMode === "mobile" ? "px-2 py-1 rounded-md bg-white text-indigo-700 shadow-xs transition" : "px-2 py-1 rounded-md text-slate-500 transition";
    renderPushPreview();
  }

  async function savePushStudioConfig() {
    const cfg = ensurePushCfg();
    try {
      await saveCmsDb({ pushConfig: cfg });
      toast("Đã lưu cấu hình Webpushr Push Studio!");
      logEvent("ok", "Push", "Lưu cấu hình Webpushr Push Studio");
    } catch (e) {
      toast("Lỗi lưu cấu hình Push: " + e.message, "err");
    }
  }

  function pushSelectSendMode(mode) {
    pushSendMode = mode === "all" ? "all" : (mode === "admin" ? "admin" : "order");
    const activeCls = "py-1.5 rounded-lg bg-white text-indigo-700 shadow-xs transition";
    const idleCls = "py-1.5 rounded-lg text-slate-500 transition";
    if ($("btnPushModeOrder")) $("btnPushModeOrder").className = pushSendMode === "order" ? activeCls : idleCls;
    if ($("btnPushModeAdmin")) $("btnPushModeAdmin").className = pushSendMode === "admin" ? activeCls : idleCls;
    if ($("btnPushModeAll")) $("btnPushModeAll").className = pushSendMode === "all" ? activeCls : idleCls;
    if ($("pushTestOrderWrap")) $("pushTestOrderWrap").classList.toggle("hidden", pushSendMode !== "order");
  }

  function pushFillLatestOrderId() {
    const orders = typeof getOrdersDb === "function" ? getOrdersDb() : [];
    const latest = Array.isArray(orders) ? orders.find(o => o && o.id) : null;
    if (!latest) return toast("Chưa có đơn hàng nào để điền.", "warn");
    if ($("pushTestOrderId")) $("pushTestOrderId").value = latest.id;
    toast("Đã điền mã đơn " + latest.id);
  }

  function pushApplyQuickPreset(kind) {
    const map = {
      test: { title: "VPN Trinh Hg · Test kết nối Push", message: "Hệ thống thông báo đẩy Webpushr đang hoạt động bình thường!", url: "/" },
      sale: { title: "Flash Sale · Ưu đãi VPN hôm nay", message: "Giảm giá đặc biệt cho các gói VPN tốc độ cao. Bấm để xem ngay!", url: "/#packages" },
      maint: { title: "Thông báo bảo trì ngắn", message: "Hệ thống sẽ tối ưu node trong ít phút. Các kết nối hiện tại vẫn ổn định.", url: "/portal/guide" },
      renew: { title: "Nhắc gia hạn gói VPN", message: "Gia hạn sớm để giữ nguyên link cài đặt cũ không gián đoạn.", url: "/portal/order" }
    };
    const p = map[kind] || map.test;
    if ($("pushTestTitle")) $("pushTestTitle").value = p.title;
    if ($("pushTestMessage")) $("pushTestMessage").value = p.message;
    if ($("pushTestUrl")) $("pushTestUrl").value = p.url;
  }

  async function sendPushQuickTest() {
    const title = ($("pushTestTitle")?.value || "").trim();
    const message = ($("pushTestMessage")?.value || "").trim();
    const target_url = ($("pushTestUrl")?.value || "").trim() || (pushSendMode === "admin" ? "/admin" : "/");
    const orderId = ($("pushTestOrderId")?.value || "").trim().toUpperCase();
    if (!title || !message) return toast("Nhập Tiêu đề và Nội dung thông báo!", "err");
    if (pushSendMode === "order" && !orderId) return toast("Nhập Mã đơn (DH...) hoặc chọn Máy Admin / Toàn bộ!", "err");
    if (pushSendMode === "all" && typeof confirm === "function" && !confirm("Gửi thông báo này tới TOÀN BỘ người đăng ký Webpushr?")) return;

    const btn = $("btnSendPushQuick");
    const box = $("pushTestResultBox");
    if (btn) btn.disabled = true;
    try {
      const res = await aj("/api/admin/push/send", {
        method: "POST",
        soft: true,
        body: { mode: pushSendMode, orderId, title, message, target_url }
      });
      if (box) {
        box.classList.remove("hidden");
        const ok = !!(res && res.ok);
        const skipped = !!(res && res.skipped);
        box.className = `rounded-xl p-2.5 text-[11px] font-mono break-words border ${ok ? "bg-emerald-50 border-emerald-200 text-emerald-800" : (skipped ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-rose-50 border-rose-200 text-rose-800")}`;
        box.textContent = JSON.stringify(res || { ok: false }, null, 2);
      }
      if (res && res.ok) toast("Đã gửi thông báo đẩy qua Webpushr!");
      else if (res && res.skipped) toast("Worker chưa cấu hình WEBPUSHR_KEY / WEBPUSHR_AUTH_TOKEN.", "warn");
      else toast("Gửi thông báo thất bại — xem chi tiết phản hồi bên dưới.", "err");
    } catch (e) {
      toast("Lỗi gọi API Push: " + e.message, "err");
    } finally {
      if (btn) btn.disabled = false;
    }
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
    renderPushStudio,
    pushSelectTpl,
    pushSetField,
    pushToggleEvent,
    pushToggleMaster,
    pushInsertVar,
    pushResetTpl,
    pushSetPreviewMode,
    savePushStudioConfig,
    pushSelectSendMode,
    pushApplyQuickPreset,
    pushFillLatestOrderId,
    sendPushQuickTest,
    registerAdminPushDevice,
    getMc: () => mc,
    getMcTab: () => mcTab
  };
}
