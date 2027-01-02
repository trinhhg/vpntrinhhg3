// v8 — 2026-11-23 18:55 (UTC+7) — Đồng bộ Flash Sale & Coupon sang totalCny/amountCny (Alipay/Weixin min ¥0.5), đồng bộ fs.scope & parseVnBoundary trong /api/public/upgrade, trả pkgRates trong /api/public/config, hỗ trợ partial merge (_partial) & dọn cache trùng trong POST /api/cms
// v7 — 2026-11-21 20:42 (UTC+7) — Vá relinkMap bỏ qua đơn đã có link hợp lệ ở ô info web hiện tại, hỗ trợ backupBeforeAction có điều kiện + khóa KV GLOBAL_FULFILL_LOCK trong /api/admin/relink, chuẩn hóa runTelegramBackup & trả isTest trong /api/admin/heal
// v6 — 2026-11-21 19:05 (UTC+7) — Sửa lỗi PATCH xóa cột Supabase (cleanPartialOrderPatch + patchOrder), chặn thiếu subLinkDecision ở đơn 2 phương án, tách Web mẹ tự động / 2 Web vệ tinh bù link thủ công độc lập, khóa KV + single-field PATCH ở /api/admin/heal, vá auth /api/admin/test/* & fulfillment_config, bảo vệ link khách #1 khi dọn nguồn, sửa migrate_pkg/migrate_dates & SendPulse quota

const getKV = (env) => env && (env.VPN_KV3 || env.VPN_KV2 || env.VPN_KV);
// ====================================================================
// SUPABASE CLIENT ĐẦY ĐỦ TÍNH NĂNG (RPC QUOTA & DATABASE)
// ====================================================================
function cleanOrderForSupabase(o) {
  if (!o || typeof o !== "object") return o;
  const c = { ...o };
  // Chuẩn hóa kiểu tiền tệ: Tránh gửi chuỗi rỗng "" vào cột BIGINT / NUMERIC
  if (c.totalVnd === "" || c.totalVnd === undefined || c.totalVnd === null || isNaN(Number(c.totalVnd))) {
    c.totalVnd = null;
  } else {
    c.totalVnd = Math.round(Number(c.totalVnd));
  }
  if (c.totalCny === "" || c.totalCny === undefined || c.totalCny === null || isNaN(Number(c.totalCny))) {
    c.totalCny = null;
  } else {
    c.totalCny = Math.round(Number(c.totalCny) * 100) / 100;
  }
  // Chuẩn hóa bonusDays thành số nguyên hợp lệ (cột thứ 38 trong Schema)
  if (c.bonusDays !== undefined) {
    c.bonusDays = Math.max(0, parseInt(c.bonusDays) || 0);
  } else {
    c.bonusDays = 0;
  }
  // Bảo toàn thông tin workflow cần thiết cho fulfillment vào lockInfo trước khi gửi Supabase
  let li = {};
  if (typeof c.lockInfo === "string") {
    try {
      li = JSON.parse(c.lockInfo) || {};
    } catch (e) {
      li = {};
    }
  } else if (typeof c.lockInfo === "object" && c.lockInfo !== null) {
    li = { ...c.lockInfo };
  }
  const wf = { ...(li._wf || {}) };
  if (c.subLinkDecision) wf.subLinkDecision = c.subLinkDecision;
  if (c.targetLink) wf.targetLink = c.targetLink;
  if (c.renewOf) wf.renewOf = c.renewOf;
  if (c.fulfillResult) wf.fulfillResult = c.fulfillResult;
  if (c.fallbackNew !== undefined) wf.fallbackNew = !!c.fallbackNew;
  for (const k of ["startDate", "queuedOf", "groupId"]) {
    if (c[k] !== undefined) {
      const v = String(c[k] || "").trim();
      if (v) wf[k] = k === "queuedOf" ? normId(v) : v;
      else delete wf[k];
    }
  }
  if (Object.keys(wf).length) li._wf = wf;
  else delete li._wf;
  if (Object.keys(li).length > 0) {
    c.lockInfo = JSON.stringify(li);
  } else {
    c.lockInfo = null;
  }
  if (typeof c.expFinal === "boolean") {
    c.expFinal = c.expFinal ? "true" : "false";
  }
  // Chuẩn hóa duy nhất 1 cột pkg = [Tên gói - Giá VND / ¥CNY (GB)] theo dropdown; bỏ pkgName/pkgData khỏi payload Supabase
  const pkMap = (typeof PKGS === "object" && PKGS) ? PKGS : DEFAULT_PKGS;
  const detId = typeof detectPkg === "function" ? detectPkg(c).id : null;
  const resolvedId = (c.pkgId && c.pkgId !== "custom" && pkMap[c.pkgId]) ? c.pkgId : (detId && detId !== "custom" && pkMap[detId] ? detId : null);
  const dp = resolvedId ? pkMap[resolvedId] : null;
  if (dp) {
    const wantPkg = pkgStr(dp);
    if (!c.pkg || c.pkg !== wantPkg) c.pkg = wantPkg;
  } else if ((!c.pkg || /[đ$]/.test(String(c.pkg))) && (c.pkgName || c.pkgData)) {
    c.pkg = [c.pkgName, c.pkgData].filter(Boolean).join(" - ");
  }
  delete c.pkgName;
  delete c.pkgData;
  delete c.originalVnd;
  delete c.discountVnd;
  delete c.couponCode;
  delete c.coupon;
  delete c.bonusText;
  delete c.giftName;
  delete c.giftRuleId;
  delete c.isTest;
  delete c.subLinkDecision;
  delete c.targetLink;
  delete c.renewOf;
  delete c.fulfillResult;
  delete c.fallbackNew;
  delete c.paymentNote;
  delete c.paymentExpiresAt;
  delete c.startDate;
  delete c.queuedOf;
  delete c.groupId;
  return c;
}

function getSupabase(env, isTest = false) {
  // Chuẩn hóa URL: chấp nhận cả URL gốc lẫn URL đã có /rest/v1
  const rawUrl = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || (env.SUPABASE_PROJECT_REF ? `https://${env.SUPABASE_PROJECT_REF}.supabase.co` : "");

  const baseUrl = String(rawUrl)
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/rest\/v1$/i, "");

  const url = baseUrl ? `${baseUrl}/rest/v1` : "";

  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.SUPABASE_KEY || env.SUPABASE_ANON_KEY || "";

  if (!url || !key) return null;

  // isTest=true chỉ thao tác bảng test
  const table = isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS";

  const headers = { apikey: key, Authorization: `Bearer ${key}` };

  async function readError(res, fallback = "Supabase request failed") {
    const body = await res.text().catch(() => "");
    return `HTTP ${res.status}: ${body.slice(0, 500) || fallback}`;
  }

  return {
    async getAll() {
      const res = await fetch(`${url}/${table}?select=*&order=createdTs.desc&limit=5000`, { headers });

      if (!res.ok) {
        throw new Error(`Supabase getAll: ${await readError(res, "Không lấy được dữ liệu")}`);
      }

      return await res.json();
    },
    async getOrdersByEmail(email, limit = 100) {
      const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 200));
      const em = encodeURIComponent(String(email || "").trim());
      const res = await fetch(`${url}/${table}?select=*&email=ilike.${em}&order=createdTs.desc&limit=${safeLimit}`, { headers });

      if (!res.ok) {
        throw new Error(`Supabase getOrdersByEmail: ${await readError(res, "Không lấy được đơn theo email")}`);
      }

      return await res.json();
    },
    async listOrders({ status, search, limit = 50, offset = 0 } = {}) {
      const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 500));
      const safeOffset = Math.max(0, Number(offset) || 0);

      let query = `${url}/${table}?select=*&order=createdTs.desc` + `&limit=${safeLimit}&offset=${safeOffset}`;

      if (status && status !== "all") {
        query += `&status=eq.${encodeURIComponent(status)}`;
      }

      if (search) {
        const s = encodeURIComponent(`*${search}*`);
        query += `&or=(id.ilike.${s},email.ilike.${s},nickname.ilike.${s},zalo.ilike.${s})`;
      }

      const res = await fetch(query, { headers: { ...headers, Prefer: "count=exact" } });

      if (!res.ok) {
        throw new Error(`Supabase listOrders: ${await readError(res, "Không lấy được danh sách đơn")}`);
      }

      const contentRange = res.headers.get("content-range") || "";
      const totalPart = contentRange.split("/")[1];
      const count = totalPart && totalPart !== "*" ? Number(totalPart) : null;

      return {
        data: await res.json(),
        count,
        limit: safeLimit,
        offset: safeOffset
      };
    },
    async getOrder(id) {
      const res = await fetch(`${url}/${table}?id=eq.${encodeURIComponent(id)}&limit=1`, { headers });

      if (!res.ok) {
        throw new Error(`Supabase getOrder: ${await readError(res, "Không tìm được đơn")}`);
      }

      const items = await res.json();
      return Array.isArray(items) && items.length ? items[0] : null;
    },
    async upsert(order) {
      const cleaned = cleanOrderForSupabase(order);

      const res = await fetch(`${url}/${table}`, {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=representation"
        },
        body: JSON.stringify(cleaned)
      });

      // Không được trả null khi ghi thất bại:
      // lỗi phải được ném ra để giao diện không báo thành công giả.
      if (!res.ok) {
        throw new Error(`Supabase upsert: ${await readError(res, "Ghi dữ liệu thất bại")}`);
      }

      const result = await res.json().catch(() => []);
      return Array.isArray(result) ? (result[0] || cleaned) : cleaned;
    },
    async updateOrder(id, fields) {
      const cleaned = {};
      const src = fields && typeof fields === "object" ? fields : {};
      const STRIP_KEYS = new Set(["pkgName", "pkgData", "originalVnd", "discountVnd", "couponCode", "coupon", "bonusText", "giftName", "giftRuleId", "isTest", "subLinkDecision", "targetLink", "renewOf", "fulfillResult", "fallbackNew"]);
      for (const [k, v] of Object.entries(src)) {
        if (v === undefined || STRIP_KEYS.has(k)) continue;
        if (k === "totalVnd") {
          cleaned[k] = (v === "" || v === null || isNaN(Number(v))) ? null : Math.round(Number(v));
        } else if (k === "totalCny") {
          cleaned[k] = (v === "" || v === null || isNaN(Number(v))) ? null : Math.round(Number(v) * 100) / 100;
        } else if (k === "bonusDays") {
          cleaned[k] = Math.max(0, parseInt(v) || 0);
        } else if (k === "expFinal" && typeof v === "boolean") {
          cleaned[k] = v ? "true" : "false";
        } else if (k === "lockInfo") {
          if (v && typeof v === "object") {
            cleaned[k] = Object.keys(v).length ? JSON.stringify(v) : null;
          } else {
            cleaned[k] = v ? String(v) : null;
          }
        } else {
          cleaned[k] = v;
        }
      }
      if (!Object.keys(cleaned).length) return {};
      const res = await fetch(`${url}/${table}?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Prefer: "return=representation"
        },
        body: JSON.stringify(cleaned)
      });
      if (!res.ok) {
        throw new Error(`Supabase updateOrder: ${await readError(res, "Cập nhật đơn thất bại")}`);
      }
      const result = await res.json().catch(() => []);
      return Array.isArray(result) ? (result[0] || cleaned) : cleaned;
    },
    async patchOrder(id, fields) {
      return this.updateOrder(id, fields);
    },
    async delete (id, rawId) {
      const query = rawId && rawId !== id ? `or=(id.eq.${encodeURIComponent(rawId)},id.eq.${encodeURIComponent(id)})` : `id=eq.${encodeURIComponent(id)}`;

      const res = await fetch(`${url}/${table}?${query}`, { method: "DELETE", headers });

      if (!res.ok) {
        throw new Error(`Supabase delete: ${await readError(res, "Xóa dữ liệu thất bại")}`);
      }

      return true;
    },
    async ping() {
      const startedAt = Date.now();

      try {
        const res = await fetch(`${url}/${table}?select=id&limit=1`, { headers, signal: AbortSignal.timeout(8000) });

        if (!res.ok) {
          return {
            ok: false,
            status: res.status,
            error: await readError(res, "Không kết nối được bảng")
          };
        }

        const countRes = await fetch(`${url}/${table}?select=count`, {
          headers: { ...headers, Prefer: "count=exact" },
          signal: AbortSignal.timeout(8000)
        });

        let count = null;

        if (countRes.ok) {
          const contentRange = countRes.headers.get("content-range") || "";
          const totalPart = contentRange.split("/")[1];

          if (totalPart && totalPart !== "*") {
            count = Number(totalPart);
          }
        }

        return {
          ok: true,
          ms: Date.now() - startedAt,
          count,
          table,
          url: `${url}/${table}`
        };
      } catch (e) {
        return { ok: false, status: 0, error: e?.message || String(e) };
      }
    },
    async getRpcQuota() {
      const res = await fetch(`${url}/rpc/get_db_quota`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" }
      });

      if (!res.ok) {
        throw new Error(`Supabase getRpcQuota: ${await readError(res, "RPC quota thất bại")}`);
      }

      return await res.json();
    },
    async cloneProdToTest() {
      // Chỉ xóa dữ liệu trong bảng TEST.
      const clearRes = await fetch(`${url}/ALL_ORDERS_TEST?id=not.is.null`, { method: "DELETE", headers });

      if (!clearRes.ok) {
        throw new Error(`Clone: không xóa được kho TEST: ${
            await readError(clearRes, "Xóa kho test thất bại")
          }`);
      }

      // Đọc dữ liệu từ kho PROD.
      const prodRes = await fetch(`${url}/ALL_ORDERS?select=*&limit=5000`, { headers });

      if (!prodRes.ok) {
        throw new Error(`Clone: không đọc được kho PROD: ${
            await readError(prodRes, "Đọc kho thật thất bại")
          }`);
      }

      const prod = await prodRes.json();

      if (!Array.isArray(prod)) {
        throw new Error("Clone: dữ liệu PROD trả về không phải mảng");
      }

      if (prod.length === 0) {
        return 0;
      }

      // Ghi từng nhóm 100 đơn vào bảng TEST.
      for (let i = 0; i < prod.length; i += 100) {
        const batch = prod.slice(i, i + 100).map((row) => {
          if (!row || typeof row !== "object") return row;
          const { pkgName, pkgData, ...rest } = row;
          return rest;
        });

        const writeRes = await fetch(`${url}/ALL_ORDERS_TEST`, {
          method: "POST",
          headers: {
            ...headers,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal"
          },
          body: JSON.stringify(batch)
        });

        if (!writeRes.ok) {
          throw new Error(`Clone: ghi kho TEST thất bại ở nhóm ${i + 1}–${i + batch.length}: ${
              await readError(writeRes, "Ghi kho test thất bại")
            }`);
        }
      }

      // Kiểm tra số dòng thực tế sau khi ghi.
      const verifyRes = await fetch(`${url}/ALL_ORDERS_TEST?select=id`, { headers: { ...headers, Prefer: "count=exact" } });

      if (!verifyRes.ok) {
        throw new Error(`Clone: không xác minh được kho TEST: ${
            await readError(verifyRes, "Xác minh kho test thất bại")
          }`);
      }

      const contentRange = verifyRes.headers.get("content-range") || "";
      const totalPart = contentRange.split("/")[1];
      const actualCount = totalPart && totalPart !== "*" ? Number(totalPart) : null;

      if (actualCount !== null && actualCount < prod.length) {
        throw new Error(`Clone chưa đủ dữ liệu: PROD=${prod.length}, TEST=${actualCount}`);
      }

      return prod.length;
    },
    async clearTest() {
      const res = await fetch(`${url}/ALL_ORDERS_TEST?id=not.is.null`, { method: "DELETE", headers });

      if (!res.ok) {
        throw new Error(`Supabase clearTest: ${await readError(res, "Xóa kho test thất bại")}`);
      }

      return true;
    },
    async overwriteProdOrders(rows) {
      if (isTest || table !== "ALL_ORDERS") {
        throw new Error("Overwrite JSON chỉ được phép thực thi trên Kho Thật (ALL_ORDERS)");
      }
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error("Danh sách đơn hàng ghi đè rỗng");
      }
      const cleaned = rows.map((row) => cleanOrderForSupabase(row));
      const clearRes = await fetch(`${url}/ALL_ORDERS?id=not.is.null`, { method: "DELETE", headers });
      if (!clearRes.ok) {
        throw new Error(`Overwrite PROD: không xóa được dữ liệu cũ ALL_ORDERS: ${
          await readError(clearRes, "Xóa kho thật thất bại")
        }`);
      }
      for (let i = 0; i < cleaned.length; i += 100) {
        const batch = cleaned.slice(i, i + 100);
        const writeRes = await fetch(`${url}/ALL_ORDERS`, {
          method: "POST",
          headers: {
            ...headers,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal"
          },
          body: JSON.stringify(batch)
        });
        if (!writeRes.ok) {
          throw new Error(`Overwrite PROD: ghi nhóm ${i + 1}–${i + batch.length} thất bại: ${
            await readError(writeRes, "Ghi kho thật thất bại")
          }`);
        }
      }
      const verifyRes = await fetch(`${url}/ALL_ORDERS?select=id`, { headers: { ...headers, Prefer: "count=exact" } });
      if (!verifyRes.ok) {
        throw new Error(`Overwrite PROD: không xác minh được ALL_ORDERS: ${
          await readError(verifyRes, "Xác minh kho thật thất bại")
        }`);
      }
      const contentRange = verifyRes.headers.get("content-range") || "";
      const totalPart = contentRange.split("/")[1];
      const actualCount = totalPart && totalPart !== "*" ? Number(totalPart) : null;
      if (actualCount !== null && actualCount < cleaned.length) {
        throw new Error(`Ghi đè chưa đủ dữ liệu: JSON=${cleaned.length}, ALL_ORDERS=${actualCount}`);
      }
      return cleaned.length;
    }
  };
}

async function pingSupabase(env, isTest = false) {
  const sb = getSupabase(env, isTest);
  if (!sb) {
    const hasUrl = !!(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_PROJECT_REF);
    const hasKey = !!(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.SUPABASE_KEY || env.SUPABASE_ANON_KEY);
    return {
      ok: false,
      status: 0,
      error: !hasKey ? "Chưa cấu hình SUPABASE_KEY / SUPABASE_SERVICE_ROLE_KEY" : (!hasUrl ? "Chưa cấu hình SUPABASE_URL / SUPABASE_PROJECT_REF" : "Thiếu biến cấu hình Supabase")
    };
  }
  return await sb.ping();
}

// ====================================================================
// TELEGRAM BOT BACKUP & TEST MODULE
// ====================================================================
async function sendTelegramMessage(env, text) {
  if (!(env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN) || !(env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID)) return {
    ok: false,
    error: "Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID"
  };
  const res = await fetch(`https://api.telegram.org/bot${(env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN)}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: (env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID),
      text,
      parse_mode: "HTML"
    })
  });
  return res.json().catch(() => ({ ok: false }));
}

// ====================================================================
// TELEGRAM ORDER ACTIVATION NOTIFICATION MODULE (ĐỘC LẬP VỚI BACKUP)
// Chỉ dùng TELEGRAM_ORDER_BOT_TOKEN và TELEGRAM_ORDER_CHAT_ID
// ====================================================================
function getTelegramOrderEnvStatus(env) {
  const hasToken = !!(env && String(env.TELEGRAM_ORDER_BOT_TOKEN || "").trim());
  const hasChatId = !!(env && String(env.TELEGRAM_ORDER_CHAT_ID || "").trim());
  return { configured: hasToken && hasChatId, hasToken, hasChatId };
}

function maskOrderEmail(email) {
  const s = String(email || "").trim();
  const at = s.indexOf("@");
  if (at <= 2) return s ? "***" + (at >= 0 ? s.slice(at) : "") : "—";
  return s.slice(0, 2) + "***" + s.slice(at);
}

function normalizeTelegramOrderConfig(s) {
  const raw = (s && s.telegramOrderConfig && typeof s.telegramOrderConfig === "object") ? s.telegramOrderConfig : {};
  const ev = raw.events && typeof raw.events === "object" ? raw.events : {};
  const fl = raw.fields && typeof raw.fields === "object" ? raw.fields : {};
  return {
    events: {
      new: ev.new !== false,
      renew: ev.renew !== false,
      upgrade: ev.upgrade !== false
    },
    fields: {
      email: fl.email !== false,
      orderId: fl.orderId !== false,
      pkg: fl.pkg === true,
      amount: fl.amount === true,
      portal: fl.portal !== false,
      subLink: fl.subLink !== false,
      expDate: fl.expDate !== false,
      meta: fl.meta === true
    },
    maskEmail: raw.maskEmail === true,
    disablePreview: raw.disablePreview !== false,
    title: String(raw.title || "").trim().slice(0, 120),
    footer: String(raw.footer || "").trim().slice(0, 300)
  };
}

async function sendTelegramOrderActivationNotify(env, KV, cms, o, fulfillKind, log, isTestPing = false) {
  const envSt = getTelegramOrderEnvStatus(env);
  if (!envSt.configured) {
    const msg = "Chưa cấu hình TELEGRAM_ORDER_BOT_TOKEN hoặc TELEGRAM_ORDER_CHAT_ID trên Worker";
    if (typeof log === "function") log("warn", "telegram_order", "Bỏ qua thông báo đơn Telegram", msg, o && o.id ? o.id : "");
    return { ok: false, skipped: true, error: msg, envStatus: envSt };
  }

  const s = (cms && cms.settings) || {};
  if (!isTestPing && s.tgOrderAlert === false) {
    return { ok: true, skipped: true, disabled: true };
  }
  const tgCfg = normalizeTelegramOrderConfig(s);
  const kindNorm = fulfillKind === "renew" ? "renew" : (fulfillKind === "upgrade" ? "upgrade" : "new");
  if (!isTestPing && tgCfg.events[kindNorm] === false) {
    return { ok: true, skipped: true, eventDisabled: kindNorm };
  }

  const cfgField = ["info1", "info2", "info3"].includes(String(s.telegramOrderLinkField || "").trim()) ? String(s.telegramOrderLinkField).trim() : "";

  if (!cfgField) {
    const msg = "Website này chưa chọn nguồn Link Sub (info1 / info2 / info3) cho thông báo Telegram";
    if (typeof log === "function") log("warn", "telegram_order", "Chưa cấu hình trường Link Sub", msg, o && o.id ? o.id : "");
    return { ok: false, error: msg, field: "" };
  }

  if (!o || typeof o !== "object") {
    return { ok: false, error: "Dữ liệu đơn hàng không hợp lệ" };
  }

  const subLink = String(o[cfgField] || "").trim();
  if (tgCfg.fields.subLink && !subLink) {
    const msg = `Đơn ${o.id || ""} không có dữ liệu tại ô ${cfgField} đã cấu hình (không tự động lấy ô khác)`;
    if (typeof log === "function") log("error", "telegram_order", "Thiếu Link Sub ở ô đã chọn", msg, o.id || "");
    return { ok: false, error: msg, field: cfgField };
  }

  const cleanOrdId = normId(o.id || "");
  const expText = isLifetime(o.expDate) ? "Vĩnh viễn" : String(o.expDate || "—").trim();
  const idemKey = `TG_ORD_NOTIFY_${cleanOrdId}_${cfgField}_${expText.replace(/\s+/g, "")}_${kindNorm}`;

  if (!isTestPing && KV) {
    const existed = await KV.get(idemKey);
    if (existed === "sent") {
      return { ok: true, skipped: true, duplicate: true, field: cfgField };
    }
  }

  const ALLOWED_PORTAL_DOMAINS = ["https://vpntrinhhg.pages.dev", "https://vpntrinhhg2.pages.dev", "https://vpntrinhhg3.pages.dev"];
  let baseDomain = "";
  const cfgDomain = String(s.telegramOrderPortalDomain || "").trim();
  if (ALLOWED_PORTAL_DOMAINS.includes(cfgDomain)) {
    baseDomain = cfgDomain;
  }
  if (!baseDomain && o && o.sourceWeb) {
    const sw = String(o.sourceWeb).trim().replace(/\/$/, "");
    if (ALLOWED_PORTAL_DOMAINS.includes(sw)) {
      baseDomain = sw;
    }
  }
  if (!baseDomain) {
    const meN = (getMe(null, env, cms) || {}).n;
    baseDomain = PDS[meN] || "https://vpntrinhhg3.pages.dev";
  }
  const portalUrl = `${baseDomain}/${encodeURIComponent(cleanOrdId)}`;
  const defaultTitle = kindNorm === "renew"
    ? "🔄 ĐƠN HÀNG ĐÃ GIA HẠN"
    : (kindNorm === "upgrade" ? "🚀 ĐƠN HÀNG ĐÃ NÂNG GÓI" : "🎉 ĐƠN HÀNG ĐÃ KÍCH HOẠT");
  const headText = tgCfg.title || defaultTitle;
  const lines = [
    `${isTestPing ? "🧪 <b>[TEST] " : "<b>"}${htmlEscape(headText)}</b>`,
    "━━━━━━━━━━━━━━━"
  ];
  if (tgCfg.fields.email) {
    const emailDisp = tgCfg.maskEmail ? maskOrderEmail(o.email) : String(o.email || "—");
    lines.push(`📧 Email: <code>${htmlEscape(emailDisp)}</code>`);
  }
  if (tgCfg.fields.orderId) {
    lines.push(`🧾 Mã đơn: <code>${htmlEscape(cleanOrdId)}</code>`);
  }
  if (tgCfg.fields.pkg) {
    const pkgTxt = [o.pkgName || o.pkg || "", o.pkgData || ""].filter(Boolean).join(" · ") || "—";
    lines.push(`📦 Gói VPN: <b>${htmlEscape(pkgTxt)}</b>`);
  }
  if (tgCfg.fields.amount) {
    const amtTxt = Number(o.totalVnd) > 0
      ? `${Number(o.totalVnd).toLocaleString("en-US")}đ`
      : (Number(o.totalCny) > 0 ? `¥${o.totalCny}` : "—");
    const payTxt = o.method ? ` (${o.method})` : "";
    lines.push(`💰 Thanh toán: <b>${htmlEscape(amtTxt + payTxt)}</b>`);
  }
  if (tgCfg.fields.portal) {
    lines.push(`🌐 Portal: ${htmlEscape(portalUrl)}`);
  }
  if (tgCfg.fields.subLink && subLink) {
    lines.push(`🔗 Link Sub: <code>${htmlEscape(subLink)}</code>`);
  }
  if (tgCfg.fields.expDate) {
    lines.push(`⏳ Hạn sử dụng: <b>${htmlEscape(expText)}</b>`);
  }
  if (tgCfg.fields.meta) {
    lines.push(`🕒 Thời gian: ${htmlEscape(fmtBank(NOW()))} · Nguồn: <code>${htmlEscape(cfgField)}</code>`);
  }
  if (tgCfg.footer) {
    lines.push("━━━━━━━━━━━━━━━");
    lines.push(htmlEscape(tgCfg.footer));
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${String(env.TELEGRAM_ORDER_BOT_TOKEN).trim()}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: String(env.TELEGRAM_ORDER_CHAT_ID).trim(),
        text: lines.join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: tgCfg.disablePreview
      })
    });
    const data = await res.json().catch(() => ({ ok: false, description: "Invalid JSON from Telegram" }));
    if (!res.ok || !data || !data.ok) {
      const errDesc = (data && (data.description || data.error)) || `HTTP ${res.status}`;
      if (typeof log === "function") log("error", "telegram_order", "Lỗi gửi thông báo đơn Telegram", `${cleanOrdId} (${cfgField}): ${errDesc}`, cleanOrdId);
      return { ok: false, error: errDesc, field: cfgField };
    }
    if (!isTestPing && KV) {
      await KV.put(idemKey, "sent", { expirationTtl: 90 * 86400 });
    }
    if (typeof log === "function") log("ok", "telegram_order", isTestPing ? "Gửi test thông báo đơn Telegram" : "Đã gửi thông báo kích hoạt đơn Telegram", `${cleanOrdId} · nguồn ${cfgField}`, cleanOrdId);
    return { ok: true, field: cfgField };
  } catch (err) {
    const errMsg = (err && err.message) || String(err);
    if (typeof log === "function") log("error", "telegram_order", "Lỗi mạng khi gửi thông báo đơn Telegram", `${cleanOrdId}: ${errMsg}`, cleanOrdId);
    return { ok: false, error: errMsg, field: cfgField };
  }
}

// Gửi nhiều file gộp chung 1 bong bóng tin nhắn duy nhất bằng sendMediaGroup
async function sendTelegramMediaGroup(env, filesWithCaption) {
  if (!(env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN) || !(env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID)) return {
    ok: false,
    error: "Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID"
  };
  const formData = new FormData();
  formData.append("chat_id", (env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID));

  const mediaList = filesWithCaption.map((f, i) => {
    const attachName = `file_${i}`;
    const blob = new Blob([f.content], { type: f.mimeType || "application/octet-stream" });
    formData.append(attachName, blob, f.filename);
    const item = { type: "document", media: `attach://${attachName}` };
    if (f.caption) {
      item.caption = f.caption;
      item.parse_mode = "HTML";
    }
    return item;
  });

  formData.append("media", JSON.stringify(mediaList));
  try {
    const res = await fetch(`https://api.telegram.org/bot${(env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN)}/sendMediaGroup`, { method: "POST", body: formData });
    return await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status} từ Telegram` }));
  } catch (e) {
    return {
      ok: false,
      error: (e && e.message) || "Không kết nối được Telegram API"
    };
  }
}

async function runTelegramBackup(env, actionReason = "Admin gửi thủ công", detailDiff = "", isTestOverride = null) {
  const KV = getKV(env);
  const isTest = isTestOverride !== null ? !!isTestOverride : (KV ? (await KV.get("TEST_MODE_ACTIVE")) === "1" : false);
  const sb = getSupabase(env, isTest);
  let orders = [];
  if (sb) {
    try {
      orders = await sb.getAll();
    } catch (e) {
      console.warn("[worker] sb.getAll fallback:", e && e.message || e);
    }
  }

  const now = new Date(Date.now() + 7 * 36e5);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const dateStr = `${y}_${m}_${d}`;
  const dayKey = `${d}_${m}_${y}`;

  // v2 — 2026-11-06 22:00 (UTC+7) — Loại bỏ hoàn toàn fallback KV key TG_BACKUP_*_LAST_* lỗi thời, chỉ dùng TG_BACKUP_STATE_PROD / TG_BACKUP_STATE_TEST
  let stt = 1;
  let prevCount = null;
  const stateKey = isTest ? "TG_BACKUP_STATE_TEST" : "TG_BACKUP_STATE_PROD";
  if (KV) {
    const rawState = safeJson(await KV.get(stateKey), null);
    const lastDate = rawState && rawState.date ? String(rawState.date) : "";
    const lastStt = Number(rawState && rawState.stt) || 0;
    const lastCount = rawState && rawState.count !== undefined && rawState.count !== null ? Number(rawState.count) : NaN;
    if (!isNaN(lastCount)) prevCount = lastCount;
    if (lastDate === dayKey) {
      stt = lastStt + 1;
    }
  }
  const sttStr = String(stt).padStart(2, "0");
  const envTag = isTest ? "TEST" : "PROD";
  const keyTitle = `#ALL_ORDERS_${envTag}_${dayKey}_${sttStr}`;

  let diffNote = detailDiff;
  if (!diffNote) {
    if (prevCount === null) {
      diffNote = `Khởi tạo mốc theo dõi (${orders.length} đơn).`;
    } else {
      const diff = orders.length - prevCount;
      if (diff > 0) diffNote = `Tăng ${diff} đơn so với bản backup trước (${prevCount} → ${orders.length}).`;
      else if (diff < 0) diffNote = `Giảm ${Math.abs(diff)} đơn so với bản backup trước (${prevCount} → ${orders.length}).`;
      else diffNote = `Số lượng đơn không đổi (${orders.length} đơn), dữ liệu được cập nhật mới nhất.`;
    }
  }

  const caption = [`<b>${keyTitle}</b> ${isTest ? '🧪 [KHO TEST]' : '✅ [KHO THẬT]'}`, `📌 <b>Hành động:</b> ${actionReason}`, `📊 <b>Số lượng:</b> ${orders.length} đơn hàng`, `📝 <b>Chi tiết/Điểm mới:</b> ${diffNote}`, `⏰ <b>Thời gian:</b> ${fmtBank(Date.now())} (UTC+7)`].join("\n");

  const jsonContent = JSON.stringify(orders, null, 2);

  const headers = ["id", "email", "nickname", "zalo", "method", "pkgId", "qty", "pkg", "totalVnd", "totalCny", "days", "expDate", "status", "createdTs", "date"];
  const csvRows = [headers.join(",")];
  for (const o of orders) {
    csvRows.push(headers.map(h => {
      let val = o[h] ?? "";
      val = String(val).replace(/"/g, '""');
      return `"${val}"`;
    }).join(","));
  }
  const csvContent = "\uFEFF" + csvRows.join("\r\n");

  const resGroup = await sendTelegramMediaGroup(env, [{
    filename: `Backup_Orders_${envTag}_${dateStr}.json`,
    content: jsonContent,
    mimeType: "application/json"
  }, {
    filename: `Backup_Orders_${envTag}_${dateStr}.csv`,
    content: csvContent,
    mimeType: "text/csv",
    caption: caption
  }]);

  const ok = !!(resGroup && resGroup.ok);
  if (ok && KV) {
    await KV.put(stateKey, JSON.stringify({
      date: dayKey,
      stt: stt,
      count: orders.length,
      lastTs: Date.now()
    }));
  }
  const errMsg = !ok ? ((resGroup && (resGroup.error || resGroup.description)) || "Telegram Bot trả về lỗi khi gửi backup") : "";
  return {
    ok,
    isTest,
    count: orders.length,
    dateStr,
    keyTitle,
    ...(errMsg ? { error: errMsg } : {})
  };
}

const KV_BACKUP_CORE_KEYS = ["ALL_LINKS", "LINK_POOL", "ALL_CMS", "GLOBAL_ROUTER", "GLOBAL_SUBS", "ALL_PACKAGES", "FULFILLMENT_CONFIG", "GUIDES", "NOTICES"];

async function runTelegramKvBackup(env) {
  const KV = getKV(env);
  if (!KV) return { ok: false, error: "Không có KV" };
  const now = new Date(Date.now() + 7 * 36e5);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const dateStr = `${y}_${m}_${d}`;
  const dayKey = `${d}_${m}_${y}`;
  const keyTitle = `#KV_BACKUP_${dayKey}`;

  // Tách riêng từng file theo 8 key cốt lõi (bỏ nhật ký, thiết bị, last backup và danh sách đã xóa)
  const mediaFiles = [];
  const backedKeys = [];
  for (const kn of KV_BACKUP_CORE_KEYS) {
    const val = await KV.get(kn);
    if (val !== null) {
      let pretty = val;
      try {
        pretty = JSON.stringify(JSON.parse(val), null, 2);
      } catch {}
      backedKeys.push(kn);
      mediaFiles.push({
        filename: `${kn}_${dateStr}.json`,
        content: pretty,
        mimeType: "application/json"
      });
    }
  }

  const caption = [`<b>${keyTitle}</b>`, `📦 <b>Loại:</b> Sao lưu ${backedKeys.length} Key cốt lõi của KV Space`, `📊 <b>Gồm các file:</b> ${backedKeys.join(", ")}`, `⏰ <b>Thời gian:</b> ${fmtBank(Date.now())} (UTC+7)`].join("\n");

  if (mediaFiles.length > 0) {
    mediaFiles[mediaFiles.length - 1].caption = caption;
  }

  const res = await sendTelegramMediaGroup(env, mediaFiles);
  return {
    ok: !!(res && res.ok),
    keysCount: mediaFiles.length,
    dateStr,
    keyTitle
  };
}

const PDS = {
  1: "https://vpntrinhhg.pages.dev",
  2: "https://vpntrinhhg2.pages.dev",
  3: "https://vpntrinhhg3.pages.dev"
};
// Danh sách 9 gói mặc định của hệ thống (làm căn cứ fallback)
const DEFAULT_PKGS = {
  t1: {
    id: "t1",
    n: "Gói 1 tháng",
    d: "100GB",
    vnd: 60000,
    cny: 15.5,
    usd: 2.5,
    m: 1,
    dev: 1,
    tag1: "🔥 BÁN CHẠY",
    tag2: "✈️ Du lịch",
    category: ["cycle", "travel"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  t2: {
    id: "t2",
    n: "Gói 1 tháng",
    d: "500GB",
    vnd: 70000,
    cny: 18,
    usd: 3.0,
    m: 1,
    dev: 3,
    tag1: "🔥 BÁN CHẠY",
    tag2: "✈️ Du lịch",
    category: ["cycle", "travel"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  c1: {
    id: "c1",
    n: "Gói 1 tháng",
    d: "1000GB",
    vnd: 80000,
    cny: 20.5,
    usd: 3.5,
    m: 1,
    dev: "unlimited",
    tag1: "🔥 BÁN CHẠY",
    tag2: "✈️ Du lịch",
    category: ["cycle", "travel"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  c2: {
    id: "c2",
    n: "Gói Cao Cấp",
    d: "3000GB",
    vnd: 200000,
    cny: 50,
    usd: 8.0,
    m: 1,
    dev: "unlimited",
    category: ["cycle"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  c3: {
    id: "c3",
    n: "Gói 1 Năm",
    d: "300GB/tháng",
    vnd: 799000,
    cny: 199,
    usd: 30.0,
    m: 12,
    dev: "unlimited",
    tag3: "Khuyên dùng",
    category: ["cycle"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  d1: {
    id: "d1",
    n: "Không Giới Hạn",
    d: "200GB",
    vnd: 200000,
    cny: 52,
    usd: 8.0,
    m: 0,
    dev: "unlimited",
    category: ["usage"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  d2: {
    id: "d2",
    n: "Không Giới Hạn",
    d: "1000GB",
    vnd: 399000,
    cny: 102,
    usd: 16.0,
    m: 0,
    dev: "unlimited",
    category: ["usage"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  d3: {
    id: "d3",
    n: "Không Giới Hạn",
    d: "5000GB",
    vnd: 999000,
    cny: 256,
    usd: 40.0,
    m: 0,
    dev: "unlimited",
    category: ["usage"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  custom: {
    id: "custom",
    n: "Gói Tùy Chọn",
    d: "100GB - 100,000GB",
    vnd: 0,
    cny: 0,
    usd: 0,
    m: 1,
    dev: "custom",
    isCustom: true,
    category: ["travel", "cycle", "usage"],
    features: ["Băng thông lên đến 3Gbps"]
  },
  // GÓI GIÁ CŨ: chỉ để thống kê đơn cũ, không bán
  o1: {
    id: "o1",
    n: "Gói 1 tháng",
    d: "100GB",
    vnd: 50000,
    cny: 12.5,
    m: 1,
    old: true
  },
  o2: {
    id: "o2",
    n: "Gói 1 tháng",
    d: "500GB",
    vnd: 60000,
    cny: 15,
    m: 1,
    old: true
  },
  o3: {
    id: "o3",
    n: "Gói 1 tháng",
    d: "1000GB",
    vnd: 70000,
    cny: 17.5,
    m: 1,
    old: true
  }
};

let CACHED_PKGS = null;
let DYNAMIC_PKGS = { ...DEFAULT_PKGS };
async function getActivePkgs(KV) {
  if (CACHED_PKGS) return CACHED_PKGS;
  const raw = safeJson(await KV.get("ALL_PACKAGES"), null);
  if (Array.isArray(raw) && raw.length) {
    const map = { ...DEFAULT_PKGS };
    for (const p of raw) {
      if (p && p.id) {
        const { original_vnd, original_cny, original_usd, ...rest } = p;
        map[p.id] = {
          ...rest,
          n: p.name || p.n || "",
          d: p.data || p.d || "",
          m: p.m !== undefined ? Number(p.m) : (p.time === "lifetime" ? 0 : Number(p.time) || 1),
          vnd: Number(p.vnd) || 0,
          cny: Number(p.cny) || 0,
          usd: Number(p.usd) || 0
        };
      }
    }
    CACHED_PKGS = map;
    DYNAMIC_PKGS = map;
    return map;
  }
  CACHED_PKGS = DEFAULT_PKGS;
  DYNAMIC_PKGS = DEFAULT_PKGS;
  return DEFAULT_PKGS;
}

const PKGS = new Proxy(DEFAULT_PKGS, {
  get(target, prop) {
    return (DYNAMIC_PKGS && DYNAMIC_PKGS[prop]) !== undefined ? DYNAMIC_PKGS[prop] : target[prop];
  },
  has(target, prop) {
    return (DYNAMIC_PKGS && prop in DYNAMIC_PKGS) || (prop in target);
  },
  ownKeys() {
    return Array.from(new Set([...Reflect.ownKeys(DEFAULT_PKGS), ...Reflect.ownKeys(DYNAMIC_PKGS || {})]));
  },
  getOwnPropertyDescriptor(target, prop) {
    return {
      enumerable: true,
      configurable: true,
      value: this.get(target, prop)
    };
  }
});
const LOCK_ORIG = "dabikhoa";
const isLockOrig = (u) => {
  const s = String(u || "").trim().toLowerCase();
  return s === "dabikhoa" || s === "da_bi_khoa";
};
const MONTHLY = {
  "100GB": ["t1", "o1"],
  "500GB": ["t2", "o2"],
  "1000GB": ["c1", "o3"]
};
const VND = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const trimCnyStr = (v) => String(Math.round((Number(v) || 0) * 100) / 100);
const pkgStr = (pk) => {
  if (!pk) return "";
  const prefix = pk.old ? "[Giá cũ] " : "";
  const cnyPart = Number(pk.cny) > 0 ? ` / ¥${trimCnyStr(pk.cny)}` : "";
  const dataPart = pk.d ? ` (${pk.d})` : "";
  return `${prefix}${pk.n || ""} - ${VND(pk.vnd)}VND${cnyPart}${dataPart}`;
};
const monthsOf = (o) => {
  const pk = PKGS[o.pkgId];
  return pk && pk.m === 0 ? "Vĩnh viễn" : ((pk ? pk.m : 1) * (Number(o.qty) || 1)) + " tháng";
};
const linkDate = (exp, cts) => isLifetime(exp) ? "Vĩnh viễn" : exp;
// Nhận diện gói của 1 đơn (kể cả đơn cũ): đọc cả cột pkg chuẩn lẫn legacy pkgName/pkgData, phân tách giá cũ vs giá mới theo VND + GB.
function detectPkg(o) {
  const s = String(o.pkg || "");
  if (PKGS[o.pkgId] && (!s || s === pkgStr(PKGS[o.pkgId]))) return { id: o.pkgId, qty: Number(o.qty) || null };
  const cleanPrefix = s.split(/\s+-\s+|\s*\(/)[0].replace(/^\[Giá cũ\]\s*/i, "").trim();
  const gm = s.match(/\(([^)·]*GB[^)·]*)/i), pm = s.match(/(?:-|·)\s*([\d.,]+)\s*(?:đ|VND)/i);
  const data = String(o.pkgData || (gm && gm[1].trim()) || "").toUpperCase();
  const price = pm ? Number(pm[1].replace(/[.,]/g, "")) : 0, total = Number(o.totalVnd) || 0;
  const name = String(o.pkgName || cleanPrefix || ""), cand = MONTHLY[data];
  if (cand && (!name || /1 tháng/i.test(name))) {
    if (price) {
      const byP = cand.find((k) => PKGS[k].vnd === price);
      if (byP) return {
        id: byP,
        qty: total > 0 ? Math.max(1, Math.round(total / PKGS[byP].vnd)) : null
      };
    }
    if (total > 0) for (const id of cand) {
      const u = PKGS[id].vnd;
      if (total % u === 0 && total / u <= 36) return { id, qty: total / u };
    }
    return { id: cand[0], qty: null };
  }
  const id = (PKGS[o.pkgId] ? o.pkgId : null) || Object.keys(PKGS).find((k) => !PKGS[k].old && PKGS[k].n === name && PKGS[k].d.toUpperCase() === data) || (price ? Object.keys(PKGS).find((k) => !PKGS[k].old && PKGS[k].vnd === price) : null);
  return id ? {
    id,
    qty: total > 0 ? Math.round(total / PKGS[id].vnd) || null : null
  } : { id: null, qty: null };
}
// Mốc hết hạn chuẩn đồng bộ 100% với Cron khóa link (lockAt): đúng 00:00:00 giờ VN (UTC+7) của ngày hết hạn
const isExpiredOrder = (o, now) => {
  if (!o.expDate || isLifetime(o.expDate)) return false;
  const t = parseDmy(o.expDate);
  return !!t && t <= now;
};

// ---------------------------------------------------------------- helpers

// ---- Đồng hồ hệ thống: chạy trực tiếp theo giờ thực
const NOW = () => Date.now();
const pad = (n) => String(n).padStart(2, "0");
const normId = (v) => String(v || "").trim().toUpperCase().replace(/[-_.\s]/g, "");
const isLifetime = (s) => {
  const norm = String(s || "").trim().toLowerCase();
  return /^(v[i\u00EC\u00ED\u0129\u0128]nh\s*vi[e\u00EA\u1EC5\u1EC4]n|vinh\s*vien|lifetime)$/i.test(norm);
};
const arr = (v) => (Array.isArray(v) ? v : []);
const normStatus = (s) => (s === "paid" ? "success" : s === "rejected" ? "failed" : s || "pending");
const isBankMethod = (m) => !/alipay|wechat|weixin/i.test(String(m || ""));
const numOrEmpty = (v) => {
  if (v === "" || v === null || v === undefined) return "";
  const n = Number(String(v).replace(/[,\s]/g, ""));
  return isFinite(n) ? n : "";
};
function safeJson(value, fallback) {
  try {
    if (value === null || value === undefined || value === "") return fallback;
    return JSON.parse(value);
  } catch { return fallback;
  }
}
function safeEq(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function hex(len) {
  const b = new Uint8Array(Math.ceil(len / 2));
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, len);
}
function vn(ts) {
  const d = new Date(ts + 7 * 36e5);
  return {
    d: d.getUTCDate(),
    m: d.getUTCMonth() + 1,
    y: d.getUTCFullYear(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes()
  };
}
const dmy = (ts) => {
  const t = vn(ts);
  return `${pad(t.d)}/${pad(t.m)}/${t.y}`;
};
const fmtBank = (ts) => {
  const t = vn(ts);
  return `${pad(t.d)}/${pad(t.m)}/${t.y} ${pad(t.h)}:${pad(t.mi)}`;
};
const parseDmy = (s) => {
  const raw = String(s || "").trim();
  if (!raw || isLifetime(raw)) return 0;
  let d = 0, mo = 0, y = 0;
  const mDmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mDmy) {
    d = +mDmy[1];
    mo = +mDmy[2];
    y = +mDmy[3];
  } else {
    const mIso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mIso) {
      y = +mIso[1];
      mo = +mIso[2];
      d = +mIso[3];
    } else {
      const mAny = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      if (mAny) {
        d = +mAny[1];
        mo = +mAny[2];
        y = +mAny[3];
      }
    }
  }
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return 0;
  const utcMs = Date.UTC(y, mo - 1, d);
  const check = new Date(utcMs);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return 0;
  return utcMs - 7 * 36e5;
}; // 00:00 giờ VN
const day0 = (ts) => parseDmy(dmy(ts));
// Chuẩn hóa quy ước cứng: 1 tháng = 30 ngày (xóa bỏ hàm cộng theo tháng dương lịch)
function addDaysDmy(ts0, days) {
  return dmy(ts0 + (Number(days) || 0) * 864e5);
}
// Mốc khóa chuẩn: Đúng 00:00:00 giờ Việt Nam (UTC+7) của ngày hết hạn là khóa link sub ẩn
const lockAt = (exp) => {
  const t0 = parseDmy(exp);
  return t0 || Infinity;
};
// origBackup: URL gốc thật được cất khi link bị khóa (orig -> "dabikhoa", tương thích ngược Da_bi_khoa); gia hạn/mở khóa sẽ khôi phục từ đây.
function lockLink(l) {
  l.isLocked = true;
  if (l.orig && !isLockOrig(l.orig)) {
    l.origBackup = l.orig;
    l.orig = LOCK_ORIG;
  } else if (!l.orig || isLockOrig(l.orig)) {
    l.orig = LOCK_ORIG;
  }
  if (l.orig2 && !isLockOrig(l.orig2)) {
    l.origBackup2 = l.orig2;
    delete l.orig2;
  }
}
const linkTs = (l) => Number(l.createdTs) || Number(((l.id || "").match(/^LNK-(\d{13})/) || [])[1]) || 0;

// Parse mọi định dạng thời gian cũ -> epoch ms (dữ liệu cũ đều là giờ VN)
function parseAny(v) {
  if (typeof v === "number") return v;
  const s = String(v || "").trim();
  if (!s) return 0;
  let m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*-?\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    let y = +m[6];
    if (y < 100) y += 2000;
    return Date.UTC(y, m[5] - 1, +m[4], m[1] - 7, +m[2], +(m[3] || 0));
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += 2000;
    return Date.UTC(y, m[2] - 1, +m[1], m[4] - 7, +m[5], +(m[6] || 0));
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) return Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 7, +m[5], +(m[6] || 0));
  const t = Date.parse(s);
  return isNaN(t) ? 0 : t;
}

function parseVnBoundary(str, isEnd = false) {
  if (!str) return isEnd ? Infinity : 0;
  const raw = String(str).trim();
  const mTime = raw.match(/[T\s](\d{1,2}):(\d{1,2})/);
  if (mTime) {
    const t0 = parseDmy(raw);
    if (t0 > 0) return t0 + (+mTime[1]) * 36e5 + (+mTime[2]) * 60000;
  }
  const t0 = parseDmy(raw);
  if (t0 > 0) return isEnd ? (t0 + 864e5 - 1) : t0;
  const t = new Date(raw).getTime();
  return isNaN(t) ? (isEnd ? Infinity : 0) : t;
}

function getActiveGiftRule(rules, pkgId, now = Date.now()) {
  if (!Array.isArray(rules) || !pkgId) return null;
  for (const r of rules) {
    if (!r || r.enabled === false) continue;
    if (Array.isArray(r.packageIds) && r.packageIds.includes(pkgId)) {
      const start = parseVnBoundary(r.startDate, false);
      const end = parseVnBoundary(r.endDate, true);
      if (now >= start && now <= end) {
        return r;
      }
    }
  }
  return null;
}

function matchesFlashSaleScope(fs, pk, pkgId = "") {
  if (!fs || !pk) return false;
  const fsScope = fs.scope || "all";
  const pkgTime = pk.time !== undefined ? pk.time : (pk.m === 0 ? "lifetime" : (pk.m || 1));
  const isCyclePkg = pk.m !== 0 && pkgTime !== "lifetime" && (!pk.category || !pk.category.includes("usage"));
  const isDataPkg = pk.m === 0 || pkgTime === "lifetime" || (pk.category && pk.category.includes("usage"));
  if (fsScope === "all") return true;
  if ((fsScope === "monthly" || fsScope === "cycle") && isCyclePkg) return true;
  if ((fsScope === "data" || fsScope === "usage") && isDataPkg) return true;
  if (fsScope === "pkg") return Array.isArray(fs.pkgIds) && fs.pkgIds.includes(pkgId || pk.id);
  if (fsScope === "time") return Array.isArray(fs.times) && fs.times.map(String).includes(String(pkgTime));
  return false;
}

// v1 — 2026-11-06 20:15 (UTC+7) — Đồng bộ computeExp cho KEEP_EXISTING + Bộ nhận diện nguồn Hybrid & ưu tiên Fallback
function computeExp(o, orders, now, giftRules = []) {
  const pk = PKGS[o.pkgId];
  if (!pk) return o.expDate || "";
  if (pk.m === 0 || pk.time === "lifetime") return "Vĩnh viễn";
  const em = String(o.email || "").toLowerCase();
  let base = day0(now);

  // Chỉ cộng dồn hạn cũ khi thực sự là đơn gia hạn hợp lệ (orderType === "renew" và có đơn nguồn renewOf)
  if (o.orderType === "renew" && o.renewOf && em && o.subLinkDecision !== "CREATE_NEW" && !o.fallbackNew) {
    let targetOrd = orders.find(x => x && normId(x.id) === normId(o.renewOf));
    if (!targetOrd && o.targetLink) {
      targetOrd = orders.find(x => x && (x.info1 === o.targetLink || x.info2 === o.targetLink || x.info3 === o.targetLink));
    }
    if (targetOrd && targetOrd.expDate && !isLifetime(targetOrd.expDate)) {
      const targetT = parseDmy(targetOrd.expDate);
      // Nếu link/đơn cũ còn hạn (targetT >= day0(now)): cộng dồn từ HSD chuẩn của đơn nguồn
      if (targetT >= day0(now)) {
        base = targetT;
      } else {
        // Link/đơn cũ đã hết hạn: tính từ ngày duyệt hôm nay
        base = day0(now);
      }
    }
  }

  // Bonus days: Ưu tiên snapshot của chính đơn hàng -> Gift Rule đang hiệu lực -> fallback dữ liệu cũ
  let bonus = 0;
  if (o.bonusDays !== undefined) {
    bonus = Number(o.bonusDays) || 0;
  } else if (o.bonus_days !== undefined) {
    bonus = Number(o.bonus_days) || 0;
  } else {
    const activeRule = getActiveGiftRule(giftRules, o.pkgId, now);
    if (activeRule) {
      bonus = Number(activeRule.bonusDays) || 0;
    } else {
      bonus = Number(pk.bonus_days || pk.bonusDays || 0);
    }
  }

  // Chuẩn hóa: Nếu o.days đã có giá trị tổng ngày SD (đã gồm ngày tặng) thì dùng trực tiếp, tránh cộng dồn thưởng 2 lần
  const totalDays = (o.days !== undefined && o.days !== "" && !isNaN(Number(o.days))) ? Number(o.days) : (((pk.m === 12 ? 365 : 30 * pk.m) * (Number(o.qty) || 1)) + bonus);
  return addDaysDmy(base, totalDays);
}

// ---------------------------------------------------------------- node pool & source recognition
const todayVN0 = () => day0(NOW());
const PROTO_MAP_DEFAULT = {
  lx: "v1",
  dj: "v2",
  kt: "v3",
  custom_v7: "v7",
  custom_v8: "v8"
};
const PARAM_MAP_DEFAULT = {
  v1: "OwO",
  v2: "token",
  v3: "top",
  v4: "liki",
  v5: "lidj",
  v6: "kidj",
  v7: "hg",
  v8: "hg"
};

// v2 — 2026-11-06 22:00 (UTC+7) — Trích xuất token không phân biệt hoa/thường, giải mã URL-encoded và path token
function extractSourceToken(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || isLockOrig(s)) return "";
  try {
    const mKt = s.match(/\/oosaka\/([a-zA-Z0-9_%-]{8,})/i);
    if (mKt) {
      const decKt = safeDecode(mKt[1]).trim();
      if (decKt.length >= 6) return decKt;
    }
    const u = new URL(s);
    const keysLow = ["owo", "token", "top", "oos", "hg", "liki", "lidj", "kidj", "sub", "key", "auth", "id"];
    const entries = [...u.searchParams.entries()];
    for (const k of keysLow) {
      const found = entries.find(([ek]) => String(ek).toLowerCase() === k);
      if (found && found[1]) {
        const decVal = safeDecode(String(found[1])).trim();
        if (decVal.length >= 6) return decVal;
      }
    }
    for (const [, v] of entries) {
      const decVal = safeDecode(String(v || "")).trim();
      if (decVal && /^[a-zA-Z0-9_-]{12,}$/.test(decVal)) return decVal;
    }
    const segs = u.pathname.split("/").filter(Boolean);
    const last = safeDecode(segs[segs.length - 1] || "").trim();
    if (/^[a-zA-Z0-9_-]{16,}$/.test(last) && !/^(subscribe|liangxin|owo|v1|api|client)$/i.test(last)) return last;
    return "";
  } catch { return "";
  }
}

function detectUrlSourceMeta(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || isLockOrig(s)) return { provider: "other", protocol: "", token: "", verified: false };
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    const pathLow = u.pathname.toLowerCase();
    const paramKeysLow = new Set([...u.searchParams.keys()].map(k => String(k).toLowerCase()));
    const hasOwO = paramKeysLow.has("owo");
    const hasToken = paramKeysLow.has("token");
    const hasTop = paramKeysLow.has("top") || paramKeysLow.has("oos");
    const hasHg = paramKeysLow.has("hg");
    const tok = extractSourceToken(s);
    if (/\/oosaka\/[a-zA-Z0-9_%-]{8,}/i.test(u.pathname) || hasTop || /tohno-\d+\.top/i.test(host) || host.includes("kitty")) {
      return {
        provider: "kt",
        protocol: "v3",
        token: tok,
        verified: !!tok
      };
    }
    if (hasOwO || host.includes("liangxin") || host.includes("7777699.xyz") || /\/api\/v1\/(liangxin|owo)\b/i.test(pathLow)) {
      return {
        provider: "lx",
        protocol: "v1",
        token: tok,
        verified: !!(tok && hasOwO)
      };
    }
    if (host.includes("djjc") || (hasToken && pathLow.includes("/api/v1/client/subscribe"))) {
      return {
        provider: "dj",
        protocol: "v2",
        token: tok,
        verified: !!tok
      };
    }
    if (hasHg) {
      return {
        provider: "custom_v7",
        protocol: "v7",
        token: tok,
        verified: !!tok
      };
    }
    return { provider: "other", protocol: "", token: tok, verified: false };
  } catch {
    return { provider: "other", protocol: "", token: "", verified: false };
  }
}

function resolvePoolLegMeta(p, leg = 1) {
  if (!p) return { provider: "other", protocol: "", token: "", verified: false };
  const rawUrl = leg === 3 ? p.url3 : (leg === 2 ? p.url2 : p.url);
  const savedProv = leg === 3 ? p.provider3 : (leg === 2 ? p.provider2 : p.provider);
  const savedProto = leg === 3 ? p.protocol3 : (leg === 2 ? p.protocol2 : p.protocol);
  const savedMode = leg === 3 ? p.detectMode3 : (leg === 2 ? p.detectMode2 : p.detectMode);
  const savedVer = leg === 3 ? p.verified3 : (leg === 2 ? p.verified2 : p.verified);
  const savedStatus = leg === 3 ? p.status3 : (leg === 2 ? p.status2 : p.status);
  const auto = detectUrlSourceMeta(rawUrl);
  const tok = auto.token;
  if (!tok || savedStatus === "needs_check" || savedStatus === "unclassified" || savedStatus === "conflict") {
    return {
      provider: savedProv || auto.provider || "other",
      protocol: savedProto || auto.protocol || "",
      token: tok,
      verified: false
    };
  }
  if (savedMode === "manual" && savedProv && savedProv !== "other") {
    const pr = savedProto || PROTO_MAP_DEFAULT[savedProv] || "v7";
    return {
      provider: savedProv,
      protocol: pr,
      token: tok,
      verified: savedVer !== false
    };
  }
  if (savedProv && savedProv !== "other") {
    const pr = savedProto || PROTO_MAP_DEFAULT[savedProv] || auto.protocol || "v1";
    return {
      provider: savedProv,
      protocol: pr,
      token: tok,
      verified: savedVer !== false
    };
  }
  return auto;
}

function resolveUrlMetaFromPool(rawUrl, pool = [], fallbackLink = null, leg = 1) {
  if (!rawUrl || isLockOrig(rawUrl)) return { provider: "other", protocol: "", token: "", verified: false };
  for (const p of (pool || [])) {
    if (!p) continue;
    if (p.url === rawUrl) return resolvePoolLegMeta(p, 1);
    if (p.isCombo && p.url2 === rawUrl) return resolvePoolLegMeta(p, 2);
    if (p.isCombo && p.url3 === rawUrl) return resolvePoolLegMeta(p, 3);
  }
  if (fallbackLink) {
    const lProv = leg === 3 ? fallbackLink.provider3 : (leg === 2 ? fallbackLink.provider2 : fallbackLink.provider);
    const lProto = leg === 3 ? fallbackLink.protocol3 : (leg === 2 ? fallbackLink.protocol2 : fallbackLink.protocol);
    const tok = extractSourceToken(rawUrl);
    if (lProv && lProv !== "other" && tok) {
      return {
        provider: lProv,
        protocol: lProto || PROTO_MAP_DEFAULT[lProv] || "v1",
        token: tok,
        verified: true
      };
    }
  }
  return detectUrlSourceMeta(rawUrl);
}

// v2 — 2026-11-06 22:00 (UTC+7) — Sửa lỗi 0 GB (<= 0 hoặc NaN là hết/không hợp lệ), chặn auto-fallback Kitty cho Custom V7/V8 và chặn Combo Custom không tương thích
function isLegDying(p, leg = 1) {
  if (!p) return true;
  const u = leg === 2 ? p.url2 : p.url;
  if (!u || isLockOrig(u)) return true;
  const exp = leg === 2 ? (p.exp2 || p.exp) : p.exp;
  if (exp && !isLifetime(exp)) {
    const t = parseDmy(exp);
    if (t && t <= todayVN0() + 864e5) return true;
  }
  const rawRg = (leg === 2 ? p.remainGb2 : p.remainGb);
  const rg = String(rawRg ?? "").trim();
  if (rg === "") return false;
  const nRg = Number(rg);
  if (!Number.isFinite(nRg)) return true;
  return nRg < 100;
}

function isDying(p) {
  if (!p || !p.url) return false;
  if (isLegDying(p, 1)) return true;
  if (p.isCombo && p.url2 && isLegDying(p, 2)) return true;
  return false;
}

const poolOk = (p) => !!(p && p.url && !isLockOrig(p.url) && p.id !== "POOL-179017008791528") && (Number(p.used) || 0) < (Number(p.max) || 30) && !isDying(p);

function isSourceEligibleForAuto(p, reqProv = null, reqProto = null) {
  if (!poolOk(p) || p.isCombo) return false;
  const m = resolvePoolLegMeta(p, 1);
  if (!m.verified || !m.token || m.provider === "other") return false;
  if (reqProv && m.provider !== reqProv) return false;
  if (reqProto && m.protocol && m.protocol !== reqProto) return false;
  return true;
}

function pickNode(pool, exclude) {
  const c = pool.filter((p) => poolOk(p) && p.url !== exclude);
  if (!c.length) return null;
  c.sort((a, b) => {
    const sa = (Number(a.max) || 30) - (Number(a.used) || 0), sb = (Number(b.max) || 30) - (Number(b.used) || 0);
    if (sa !== sb) return sa - sb;
    const la = !a.exp || isLifetime(a.exp), lb = !b.exp || isLifetime(b.exp);
    if (la && !lb) return 1;
    if (!la && lb) return -1;
    if (la && lb) return 0;
    return parseDmy(a.exp) - parseDmy(b.exp);
  });
  return c[0];
}

// Thứ tự ưu tiên chọn nguồn Đơn:
// 1. Cùng nhà mạng & giao thức đủ điều kiện
// 2. Chỉ fallback sang Kitty (kt / v3) cho các gói tiêu chuẩn (lx / dj) khi allowKittyFallback = true; KHÔNG tự fallback Kitty cho gói yêu cầu đích danh Custom V7/V8
// 3. Nếu vẫn không có -> trả về null (Fail-Closed, không bốc bừa nguồn lạ)
function pickSingleWithPriority(pool, reqProv, reqProto = null, excludeUrl = "", allowKittyFallback = null) {
  const sameNet = (pool || []).filter(p => p.url !== excludeUrl && isSourceEligibleForAuto(p, reqProv, reqProto));
  const pickedSame = pickNode(sameNet, excludeUrl);
  if (pickedSame) return {
    node: pickedSame,
    meta: resolvePoolLegMeta(pickedSame, 1),
    fallbackUsed: false
  };

  const isCustomReq = reqProv === "custom_v7" || reqProv === "custom_v8" || reqProto === "v7" || reqProto === "v8";
  const canFallbackKt = allowKittyFallback !== null ? !!allowKittyFallback : (!isCustomReq && reqProv !== "kt");
  if (canFallbackKt && reqProv !== "kt") {
    const ktNet = (pool || []).filter(p => p.url !== excludeUrl && isSourceEligibleForAuto(p, "kt", "v3"));
    const pickedKt = pickNode(ktNet, excludeUrl);
    if (pickedKt) return {
      node: pickedKt,
      meta: resolvePoolLegMeta(pickedKt, 1),
      fallbackUsed: true
    };
  }
  return null;
}

// Chọn nguồn thay thế cho 1 chân bị hỏng trong Link Combo (chỉ trong tập nhà mạng hỗ trợ V4/V5/V6: lx, dj, kt)
function pickComboReplacementLeg(pool, brokenProv, healthyProv, healthyUrl = "", failoverPref = "kt") {
  const supportedComboProvs = new Set(["lx", "dj", "kt"]);
  if (!supportedComboProvs.has(healthyProv)) return null;
  if (brokenProv && supportedComboProvs.has(brokenProv) && brokenProv !== healthyProv) {
    const samePool = (pool || []).filter(p => p.url !== healthyUrl && isSourceEligibleForAuto(p, brokenProv, null));
    const nSame = pickNode(samePool, healthyUrl);
    if (nSame) return {
      node: nSame,
      meta: resolvePoolLegMeta(nSame, 1),
      sameNetwork: true
    };
  }
  const prefOrder = Array.from(new Set(["kt", failoverPref || "lx", "lx", "dj"])).filter(p => supportedComboProvs.has(p));
  for (const candProv of prefOrder) {
    if (!candProv || candProv === healthyProv) continue;
    const candPool = (pool || []).filter(p => p.url !== healthyUrl && isSourceEligibleForAuto(p, candProv, null));
    const nCand = pickNode(candPool, healthyUrl);
    if (nCand) return {
      node: nCand,
      meta: resolvePoolLegMeta(nCand, 1),
      sameNetwork: false
    };
  }
  return null;
}

async function fetchUpstreamSub(targetUrl) {
  if (!targetUrl) return { ok: false, rawText: "", userInfo: "" };
  for (const ua of ["FlClash/v0.9.3 clash-verge Platform/windows", "v2rayN/6.23"]) {
    try {
      const r = await fetch(targetUrl, {
        headers: { "User-Agent": ua },
        cf: { cacheTtl: 0, cacheEverything: false }
      });
      if (r.ok) {
        const rawText = (await r.text()).trim();
        if (rawText && rawText.length >= 20 && !/^ERROR/i.test(rawText)) {
          return {
            ok: true,
            rawText,
            userInfo: r.headers.get("subscription-userinfo") || "",
            ua
          };
        }
      }
    } catch {}
  }
  return { ok: false, rawText: "", userInfo: "" };
}

function getMe(url, env, cms, request = null) {
  let n = Number(env && env.WEB_INDEX) || 0;
  if (!n && url && url.searchParams) {
    const w = url.searchParams.get("web") || url.searchParams.get("schema");
    if (w && [1, 2, 3].includes(Number(w))) n = Number(w);
    const f = url.searchParams.get("field");
    if (f && /^info[1-3]$/.test(f)) n = Number(f.replace("info", ""));
  }
  if (!n && request && request.headers) {
    const hField = request.headers.get("X-Schema-Field");
    if (hField && /^info[1-3]$/.test(hField)) n = Number(hField.replace("info", ""));
    const hWeb = request.headers.get("X-Web-Index");
    if (hWeb && [1, 2, 3].includes(Number(hWeb))) n = Number(hWeb);
  }
  const s = (cms && cms.settings) || {}, h = (url && url.hostname) || "";
  if (!n) for (const i of [1, 2, 3]) {
    const r = String(s["routeWeb" + i] || "").trim();
    if (r && h.includes(r)) {
      n = i;
      break;
    }
  }
  if (!n) n = h.includes("doicucden") ? 1 : h.includes("onepiece") ? 2 : 3;
  return { n, field: "info" + n, PD: PDS[n] };
}

function getAutoFulfillLockState(env, cms) {
  const envRole = String((env && (env.AUTO_FULFILL_MODE || env.WEB_ROLE)) || "").trim().toLowerCase();
  const envRoleLocked = envRole === "manual" || envRole === "satellite" || envRole === "off" || envRole === "false";
  const envFlagLocked = String((env && env.DISABLE_AUTO_FULFILL) || "").trim().toLowerCase() === "true";
  const envLocked = envRoleLocked || envFlagLocked;
  const envReason = envFlagLocked
    ? "DISABLE_AUTO_FULFILL=true"
    : (envRoleLocked ? `${env.AUTO_FULFILL_MODE ? "AUTO_FULFILL_MODE" : "WEB_ROLE"}=${envRole}` : "");
  const s = (cms && cms.settings) || {};
  const kvLocked = s.lockAutoFulfillWeb === true;
  return { envLocked, envReason, kvLocked, disabled: envLocked || kvLocked };
}

function isAutoFulfillDisabled(env, cms) {
  return getAutoFulfillLockState(env, cms).disabled;
}

// ---------------------------------------------------------------- auth
const enc = (s) => new TextEncoder().encode(s);
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey("raw", enc(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc(msg)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function makeToken(env) {
  const exp = Date.now() + 30 * 864e5;
  return exp + "." + (await hmac(env.ADMIN_PASSWORD, "adm|" + exp));
}
async function isAdmin(request, env) {
  const a = request.headers.get("Authorization") || "";
  if (!a.startsWith("Bearer ") || !env.ADMIN_PASSWORD) return false;
  const [exp, sig] = a.slice(7).split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEq(sig, await hmac(env.ADMIN_PASSWORD, "adm|" + exp));
}
const isInternal = (request, env) => !!env.WEB_API_SECRET2 && safeEq(request.headers.get("Authorization") || "", "Bearer " + env.WEB_API_SECRET2);

// ---------------------------------------------------------------- log (lưu giữ 7 ngày, tự dọn bản ghi quá 7 ngày)
const LOG_TTL = 7 * 864e5; // 7 ngày = 7 * 24 * 60 * 60 * 1000 ms
function mkLog() {
  const q = [];
  const f = (lvl, src, act, msg, ref) => q.push({
    ts: NOW(),
    lvl,
    src,
    act,
    msg: String(msg || "").slice(0, 300),
    ref: ref || ""
  });
  f.q = q;
  return f;
}
async function flushLog(KV, log) {
  if (!log.q.length || !KV) return;
  try {
    const now = NOW();
    // Giữ lại các bản ghi trong vòng 7 ngày gần nhất
    const a = arr(safeJson(await KV.get("SYS_LOG"), [])).filter((x) => x && x.ts && (now - Number(x.ts) <= LOG_TTL));
    await KV.put("SYS_LOG", JSON.stringify([...log.q.slice().reverse(), ...a].slice(0, 3000)));
  } catch (e) {
    // Không bao giờ để lỗi KV rate-limit (1 write/s/key) trên SYS_LOG làm trả HTTP 500 cho thao tác đã thành công
    console.warn("flushLog skipped:", (e && e.message) || String(e));
  } finally {
    log.q.length = 0;
  }
}

// ---------------------------------------------------------------- D1 (gọi phía server, secret nằm trong env)
async function d1(env, path, opt = {}) {
  if (!env.D1_URL || !env.D1_SECRET) return {
    ok: false,
    status: 0,
    data: { error: "Chưa cấu hình D1_URL / D1_SECRET" }
  };
  try {
    const fullUrl = env.D1_URL.replace(/\/$/, "") + path;
    const r = await fetch(fullUrl, {
      method: opt.method || "GET",
      headers: {
        Authorization: "Bearer " + env.D1_SECRET,
        "Content-Type": "application/json"
      },
      body: opt.body ? JSON.stringify(opt.body) : undefined
    });
    let data = null;
    const rawText = await r.text().catch(() => "");
    try {
      data = JSON.parse(rawText);
    } catch {
      data = {
        error: rawText.replace(/<[^>]*>/g, " ").trim().slice(0, 300) || `Downstream HTTP ${r.status}`
      };
    }
    return { ok: r.ok, status: r.status, data, url: fullUrl };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      data: { error: String(e && e.message || e) }
    };
  }
}
const d1Register = (env, url, o, kind) => isBankMethod(o.method) ? d1(env, "/api/orders", {
  method: "POST",
  body: {
    orderId: o.id,
    totalVnd: o.totalVnd,
    email: o.email,
    targetWeb: o.sourceWeb || "",
    workerUrl: o.workerUrl || env.PUBLIC_WORKER_URL || (url && url.origin) || "",
    orderType: kind,
    pkgId: o.pkgId || null
  }
}) : Promise.resolve({ ok: true });
const d1Upgrade = (env, url, o, up) => isBankMethod(up.method || o.method) ? d1(env, "/api/upgrades", {
  method: "POST",
  body: {
    orderId: o.id,
    targetPackageId: up.targetPkgId,
    amount: up.amount,
    baseOrder: {
      email: o.email,
      totalVnd: o.totalVnd,
      workerUrl: o.workerUrl || env.PUBLIC_WORKER_URL || (url && url.origin) || "",
      targetWeb: o.sourceWeb || "",
      orderType: o.orderType || "new"
    }
  }
}) : Promise.resolve({ ok: true });

// ---------------------------------------------------------------- tombstone: link đã xóa KHÔNG được quay lại
// KV "DELETED_LINKS" = [{id, ts}] giữ 60 ngày. Mọi đường ghi ALL_LINKS (persist, POST /api/links, cron, update_sub.py) đều lọc theo danh sách này.
const TOMB_TTL = 60 * 864e5;
const loadTombs = async (KV) => arr(safeJson(await KV.get("DELETED_LINKS"), []));
const saveTombs = (KV, a) => KV.put("DELETED_LINKS", JSON.stringify(arr(a).filter((t) => t && t.id && Date.now() - (t.ts || 0) < TOMB_TTL).slice(-2000)));
const notTomb = (links, tb) => {
  if (!tb.length) return links;
  const s = new Set(tb.map((t) => t.id));
  return links.filter((l) => l && !s.has(l.id));
};

// ---------------------------------------------------------------- state
function hydrateOrderPkg(ord) {
  if (!ord || typeof ord !== "object") return ord;
  if (typeof ord.expFinal === "string") {
    const ef = ord.expFinal.trim().toLowerCase();
    ord.expFinal = ef === "true" || ef === "1";
  }
  if (typeof ord.lockInfo === "string") {
    try {
      ord.lockInfo = JSON.parse(ord.lockInfo) || {};
    } catch {
      ord.lockInfo = {};
    }
  }
  if (ord.lockInfo && ord.lockInfo._wf) {
    for (const k of ["subLinkDecision", "targetLink", "renewOf", "startDate", "queuedOf", "groupId"]) {
      if (!ord[k] && ord.lockInfo._wf[k]) ord[k] = ord.lockInfo._wf[k];
    }
  }
  if ((!ord.pkgName || !ord.pkgData) && (ord.pkg || ord.pkgId)) {
    const pkMap = (typeof PKGS === "object" && PKGS) ? PKGS : DEFAULT_PKGS;
    const pk = (ord.pkgId && pkMap[ord.pkgId]) || pkMap[detectPkg(ord).id];
    if (pk) {
      if (!ord.pkgName) ord.pkgName = pk.n;
      if (!ord.pkgData) ord.pkgData = pk.d;
    }
  }
  return ord;
}
// v2 — 2026-11-06 22:00 (UTC+7) — Supabase là nguồn đơn hàng duy nhất; loại bỏ hoàn toàn đọc/ghi ALL_ORDERS và ALL_ORDERS_TEST trong KV
async function loadAll(KV, env, isTestOverride = null) {
  const g = async (k, d) => safeJson(await KV.get(k), d);
  let isTest = isTestOverride;
  if (isTest === null) {
    isTest = (await KV.get("TEST_MODE_ACTIVE")) === "1";
  }
  const sb = env ? getSupabase(env, isTest) : null;
  let sbOk = false;
  let sbError = null;
  let orders = [];
  if (sb) {
    try {
      const res = await sb.getAll();
      if (Array.isArray(res)) {
        sbOk = true;
        orders = res.map(ord => {
          if (!ord) return ord;
          if (typeof ord.lockInfo === "string") {
            try {
              ord.lockInfo = JSON.parse(ord.lockInfo) || {};
            } catch (e) {
              ord.lockInfo = {};
            }
          }
          return hydrateOrderPkg(ord);
        });
      } else {
        sbOk = false;
        sbError = "Dữ liệu Supabase trả về không phải mảng";
      }
    } catch (err) {
      sbOk = false;
      sbError = err.message || String(err);
      orders = [];
    }
  } else {
    sbOk = false;
    sbError = "Chưa cấu hình SUPABASE_KEY / SUPABASE_URL";
  }
  const [links, pool, cms, fulfillCfgRaw] = await Promise.all([g("ALL_LINKS", []), g("LINK_POOL", []), g("ALL_CMS", {}), g("FULFILLMENT_CONFIG", { mapping: {}, failover_pref: "lx" })]);
  const st = {
    orders,
    links: arr(links),
    pool: arr(pool),
    cms: cms && typeof cms === "object" && !Array.isArray(cms) ? cms : {},
    fulfillment_config: fulfillCfgRaw && typeof fulfillCfgRaw === "object" ? fulfillCfgRaw : { mapping: {}, failover_pref: "lx" },
    dO: false,
    dL: false,
    dP: false,
    isTest,
    sbOk,
    sbError
  };
  for (const p of st.pool) p.used = st.links.filter((l) => l && (l.orig === p.url || l.orig2 === p.url)).length;
  return st;
}
async function persist(KV, st) {
  if (st.dL) {
    const tb = await loadTombs(KV);
    if (tb.length) st.links = notTomb(st.links, tb);
  }
  for (const p of st.pool) p.used = st.links.filter((l) => l && (l.orig === p.url || l.orig2 === p.url)).length;
  const w = [];
  if (st.dL) w.push(KV.put("ALL_LINKS", JSON.stringify(st.links)), KV.put("GLOBAL_ROUTER", JSON.stringify(buildGlobalRouter(st.links, st.orders, st.pool))));
  if (st.dP) w.push(KV.put("LINK_POOL", JSON.stringify(st.pool)));
  await Promise.all(w);
  st.dO = st.dL = st.dP = false;
}
async function acquire(KV) {
  for (let i = 0; i < 8; i++) {
    if (!(await KV.get("GLOBAL_FULFILL_LOCK"))) {
      await KV.put("GLOBAL_FULFILL_LOCK", String(Date.now()), { expirationTtl: 60 });
      return true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}
// Đổi Mã đơn của CHÍNH đơn đó (không tạo đơn trùng): cập nhật id, link.orderId, yêu cầu dung lượng. Trả về 1 (ok) / 0 (không thấy) / -1 (trùng id đích)
async function applyRename(KV, st, from, to) {
  const f = normId(from), t = normId(to);
  const o = st.orders.find((x) => x && normId(x.id) === f);
  if (!o) return 0;
  if (st.orders.some((x) => x && x !== o && normId(x.id) === t)) return -1;
  o.id = t;
  st.dO = true;
  for (const l of st.links) if (l && l.orderId && normId(l.orderId) === f) {
    l.orderId = t;
    st.dL = true;
  }
  const drs = arr(safeJson(await KV.get("ALL_DATA_REQUESTS"), []));
  let ch = false;
  for (const r of drs) if (r && normId(r.orderId) === f) {
    r.orderId = t;
    ch = true;
  }
  if (ch) await KV.put("ALL_DATA_REQUESTS", JSON.stringify(drs));
  return 1;
}

// ---------------------------------------------------------------- order helpers
function maskEmail(e) {
  const str = String(e || "").trim();
  if (!str) return "";
  const name = str.split("@")[0] || "";
  const prefix = name.slice(0, 3);
  return prefix + "***************";
}
const SLOT_ROUTE_REGEX = { 1: /doicucden/i, 2: /onepiecechapter/i, 3: /lucastanora/i };

function getSlotSecurityConfig(s, idx) {
  const cfg = s || {};
  const re = SLOT_ROUTE_REGEX[idx];
  const routeOk = !!(re && re.test(String(cfg["blurRoute" + idx] || "")));
  const collapsedLock = cfg.collapseSubSlots === true && getCollapsedSubSlotList(cfg).includes(idx);
  return {
    routeOk,
    lock: collapsedLock,
    verify: !!(routeOk && cfg["verifyOn" + idx])
  };
}

function getOrderRawSubLink(o, idx, schemaField) {
  if (!o || typeof o !== "object") return "";
  const f = "info" + idx;
  return String(o[f] || (idx === 1 ? (o.info || o.link) : (f === schemaField ? (o.info || o.link) : "")) || "").trim();
}

function getCollapsedSubSlotList(s) {
  const raw = s && s.collapsedSubSlotList;
  if (!Array.isArray(raw)) return [2, 3];
  return [...new Set(raw.map(Number).filter((n) => [1, 2, 3].includes(n)))].slice(0, 2);
}

function publicOrder(o, cms, links, field) {
  hydrateOrderPkg(o);
  const s = (cms && cms.settings) || {};
  const emailVerifyTtlSeconds = s.emailVerifyTtlSeconds !== undefined ? Math.max(1, parseInt(s.emailVerifyTtlSeconds) || 259200) : ((parseInt(s.emailVerifyTtlHours) || 72) * 3600);
  const emailVerifyTtlHours = Math.round(emailVerifyTtlSeconds / 3600);
  const out = {
    id: o.id,
    email: maskEmail(o.email),
    status: normStatus(o.status),
    method: o.method || "",
    pkgId: detectPkg(o).id || o.pkgId || "",
    pkgName: o.pkgName || "",
    pkgData: o.pkgData || "",
    pkg: o.pkg || "",
    totalVnd: o.totalVnd || 0,
    totalCny: o.totalCny || 0,
    days: o.days || "",
    expDate: o.expDate || "",
    startDate: o.startDate || "",
    queuedOf: o.queuedOf || "",
    groupId: o.groupId || "",
    createdTs: Number(o.createdTs) || (o.created_at ? new Date(o.created_at).getTime() : 0) || 0,
    reason: o.reason || "",
    isUpgrade: !!o.isUpgrade,
    upgradeStatus: o.upgradeStatus || null,
    upgradedAt: o.upgradedAt || 0,
    serverTime: NOW(),
    pendingUpgrade: o.pendingUpgrade ? {
      ts: o.pendingUpgrade.ts || 0,
      amount: o.pendingUpgrade.amount || 0,
      targetPkg: o.pendingUpgrade.targetPkg || "",
      method: o.pendingUpgrade.method || o.method || ""
    } : null,
    fulfillResult: o.fulfillResult || (o.subLinkDecision === "CREATE_NEW" ? "create_new" : (o.orderType === "renew" ? "keep_active" : null)),
    subLinkDecision: o.subLinkDecision || "",
    fallbackNew: !!o.fallbackNew,
    bonusDays: Number(o.bonusDays || o.bonus_days || 0),
    giftName: o.giftName || o.promo_sticker || "",
    emailVerifyTtlHours,
    oneClickImportEnabled: s.oneClickImportEnabled !== false,
    collapseSubSlots: s.collapseSubSlots === true,
    collapsedSubSlotList: getCollapsedSubSlotList(s)
  };

  const linkArr = Array.isArray(links) ? links : [];
  for (const i of [1, 2, 3]) {
    const sec = getSlotSecurityConfig(s, i);
    const rawVal = getOrderRawSubLink(o, i, field);
    const hasLink = !!rawVal;
    const foundRec = hasLink ? linkArr.find((l) => l && l.masked === rawVal) : null;
    const isLinkLocked = !!(foundRec && (foundRec.isLocked || isLockOrig(foundRec.orig)));

    out["lock" + i] = sec.lock;
    out["verify" + i] = sec.verify;
    out["hasInfo" + i] = hasLink;
    out["linkLocked" + i] = isLinkLocked;
    // Tuyệt đối không trả info1/info2/info3 (kể cả chuỗi chấm giả) khi tra cứu Portal; chỉ cấp link thật qua POST /api/public/sub_link sau khi xác minh
  }
  out["schemaField"] = field || "info3";
  return out;
}

async function authorizeSubLinkAccess(KV, env, url, request, isTestReq, orderId, infoIndex, verifyToken) {
  const oid = normId(orderId);
  const idx = Number(infoIndex);
  if (!oid || !/^DH[A-Z0-9]{6,20}$/i.test(oid) || ![1, 2, 3].includes(idx)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      error: "Thông tin truy vấn Link Sub không hợp lệ"
    };
  }

  const [cms, rawLinks] = await Promise.all([safeJson(await KV.get("ALL_CMS"), {}), safeJson(await KV.get("ALL_LINKS"), [])]);
  const s = (cms && cms.settings) || {};
  const sec = getSlotSecurityConfig(s, idx);

  // 1. Ưu tiên cao nhất: Kiểm tra trạng thái Khóa của ô trên website hiện tại
  if (sec.lock) {
    return {
      ok: false,
      status: 403,
      code: "SLOT_LOCKED",
      error: "Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!"
    };
  }

  const sb = getSupabase(env, isTestReq);
  if (!sb) {
    return {
      ok: false,
      status: 503,
      code: "DB_UNAVAILABLE",
      error: "Lỗi kết nối cơ sở dữ liệu đơn hàng"
    };
  }

  let o = null;
  try {
    o = await sb.getOrder(oid);
  } catch (e) {
    return {
      ok: false,
      status: 503,
      code: "DB_ERROR",
      error: "Không thể truy vấn đơn hàng lúc này"
    };
  }

  if (!o) {
    return {
      ok: false,
      status: 404,
      code: "ORDER_NOT_FOUND",
      error: "Không tìm thấy đơn hàng"
    };
  }

  // 2. Kiểm tra trạng thái đơn hàng
  if (normStatus(o.status) !== "success") {
    return {
      ok: false,
      status: 403,
      code: "ORDER_NOT_ACTIVE",
      error: "Đơn hàng chưa được kích hoạt"
    };
  }

  // 3. Kiểm tra hạn sử dụng của đơn hàng
  if (isExpiredOrder(o, NOW())) {
    return {
      ok: false,
      status: 403,
      code: "ORDER_EXPIRED",
      error: "Đơn hàng đã hết hạn sử dụng. Vui lòng gia hạn để tiếp tục dùng Link Sub!"
    };
  }

  const me = getMe(url, env, cms, request);
  const rawUrl = getOrderRawSubLink(o, idx, me.field);
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    return {
      ok: false,
      status: 404,
      code: "LINK_EMPTY",
      error: "Link chưa được khởi tạo hoặc đang chờ cấp, vui lòng thử lại sau!"
    };
  }

  // 4. Kiểm tra trạng thái khóa của bản ghi Link Sub trong kho cục bộ (nếu có)
  const links = arr(rawLinks);
  const foundRec = links.find((l) => l && l.masked === rawUrl);
  if (foundRec && (foundRec.isLocked || isLockOrig(foundRec.orig))) {
    return {
      ok: false,
      status: 403,
      code: "LINK_LOCKED",
      error: "Link Sub của đơn hàng này hiện đang bị khóa"
    };
  }

  // 5. Nếu bật Kiểm tra: bắt buộc có verifyToken hợp lệ trong KV cho đúng mã đơn + ô Link Sub
  if (sec.verify) {
    const cleanTok = String(verifyToken || "").trim().replace(/[^a-fA-F0-9]/g, "");
    if (!cleanTok || cleanTok.length < 16) {
      return {
        ok: false,
        status: 401,
        code: "NEED_EMAIL_VERIFY",
        needEmailVerify: true,
        error: "Vui lòng xác minh email đã dùng khi mua đơn hàng để tiếp tục."
      };
    }
    const kvKey = `EMAIL_VERIFY_${oid}_${idx}_${cleanTok}`;
    const verData = safeJson(await KV.get(kvKey), null);
    if (!verData || verData.orderId !== oid || Number(verData.infoIndex) !== idx || (verData.exp && Date.now() >= Number(verData.exp))) {
      return {
        ok: false,
        status: 401,
        code: "NEED_EMAIL_VERIFY",
        errorCode: "ERR_EMAIL_VERIFY_EXPIRED",
        needEmailVerify: true,
        error: "Phiên xác minh email đã hết hạn hoặc không hợp lệ. Vui lòng xác minh lại."
      };
    }
  }

  return { ok: true, url: rawUrl, order: o, cms, sec };
}
// v2 — 2026-11-06 21:10 (UTC+7) — Đồng bộ applyUpgrade(o, st) cập nhật gói Vĩnh viễn và tìm đúng Link Sub qua info1/2/3
function applyUpgrade(o, st = null) {
  const pu = o.pendingUpgrade || {}, pk = PKGS[pu.targetPkgId], cur = PKGS[o.pkgId];
  if (!pk) return false;
  Object.assign(o, {
    pkgId: pu.targetPkgId,
    pkgName: pk.n,
    pkgData: pk.d,
    pkg: pkgStr(pk)
  });
  if (pk.m === 0 || pk.time === "lifetime") {
    o.expDate = "Vĩnh viễn";
    o.days = 36500;
    o.expFinal = true;
  }
  if (isBankMethod(pu.method || o.method)) o.totalVnd = (Number(o.totalVnd) || 0) + (Number(pu.amount) || 0);
  else {
    const c = Number(pu.amountCny) || (cur ? Math.max(0, (pk.cny - cur.cny) * (Number(pu.qty) || 1)) : 0);
    if (c) o.totalCny = (Number(o.totalCny) || 0) + c;
  }
  o.pendingUpgrade = null;
  o.upgradeStatus = "success";
  o.isUpgrade = true;
  o.upgradedAt = NOW();

  // Đồng bộ nâng cấp cấu hình ngay trên chính Link Sub hiện tại (không tạo link mới)
  if (st && Array.isArray(st.links)) {
    const curLink = st.links.find(l => l && ((l.orderId && normId(l.orderId) === normId(o.id)) || (o.targetLink && l.masked === o.targetLink) || (o.info1 && l.masked === o.info1) || (o.info2 && l.masked === o.info2) || (o.info3 && l.masked === o.info3)));
    if (curLink) {
      curLink.pkg = o.pkgName || pk.n || "";
      if (isLifetime(o.expDate)) curLink.expDate = "Vĩnh viễn";
      if (curLink.isLocked) {
        curLink.isLocked = false;
        if (isLockOrig(curLink.orig) && curLink.origBackup) {
          curLink.orig = curLink.origBackup;
          delete curLink.origBackup;
        }
        if (curLink.isCombo && !curLink.orig2 && curLink.origBackup2) {
          curLink.orig2 = curLink.origBackup2;
          delete curLink.origBackup2;
        }
      }
      st.dL = true;
    }
  }
  return true;
}

function isOrderQueued(o, now = NOW()) {
  const sd = String(o?.startDate || "").trim();
  if (!sd) return false;
  const ts = parseDmy(sd);
  return ts > 0 && now < ts;
}

function applyQueuedSubDecision(st, o) {
  if (!o?.queuedOf || o.subLinkDecision) return;
  const parent = st.orders.find((x) => x && normId(x.id) === normId(o.queuedOf));
  if (parent && parent.pkgId && o.pkgId && parent.pkgId === o.pkgId) {
    o.renewOf = o.queuedOf;
    o.subLinkDecision = "KEEP_EXISTING";
  } else {
    o.subLinkDecision = "CREATE_NEW";
  }
}

// Cấp link cho 1 đơn (đã success) trên web này. Trả về: new | renew | already | queued | error | skip
function fulfillOrder(st, o, me, log) {
  const f = me.field, now = NOW(), today0 = day0(now);
  if (normStatus(o.status) !== "success") return "skip";
  if (isOrderQueued(o, now)) return "queued";
  if (!o.expFinal) {
    const calcNow = o.paidAt || now;
    if (o.orderType || !o.expDate) o.expDate = computeExp(o, st.orders, calcNow, st.cms?.giftRules);
    o.expFinal = true;
    st.dO = true;
  } // đơn cũ (không có orderType): giữ nguyên HSD
  if (o.lockInfo && o.lockInfo[f]) return "already"; // admin đã sửa tay ô này: web không tự sửa lại
  if (o[f] && st.links.some((l) => l && l.masked === o[f])) return "already";
  const em = String(o.email || "").toLowerCase(), cts = o.createdTs || now;
  let link = null;

  // Đọc cấu hình Mapping Fulfillment & Failover Policy
  const fulfillData = st.fulfillment_config || safeJson(st.cms?.fulfillment_config, {}) || {};
  const fulfillCfg = fulfillData.mapping || fulfillData;
  const failoverPref = fulfillData.failover_pref || "lx";

  // Lọc các đơn đang hoạt động theo HSD của email này (chuẩn mốc đầu ngày 00:00 UTC+7)
  const activeOrders = st.orders.filter(x => x && x !== o && normStatus(x.status) === "success" && String(x.email || "").toLowerCase() === em && (isLifetime(x.expDate) || parseDmy(x.expDate) >= today0));

  // Kiểm tra case B6: Email có >= 2 đơn đang hoạt động cùng lúc VÀ không phải luồng gia hạn đích danh từ portal
  const isMultiActive = activeOrders.length >= 2 && !o.renewOf;

  // 1. Tìm link theo chính orderId của đơn hiện tại (chống retry)
  link = st.links.find((l) => l && l.orderId && normId(l.orderId) === normId(o.id));

  if (!link && isMultiActive) {
    // B6: Email có >= 2 đơn đang cùng hoạt động -> Backend tự động cấp link mới độc lập
    link = null;
    o.subLinkDecision = "CREATE_NEW";
    o.fulfillResult = "multi_active_new";
    log("ok", "fulfill", `Email có ${activeOrders.length} đơn đang hoạt động -> Tự động cấp Link mới độc lập`, o.id, o.id);
  } else if (!link && o.subLinkDecision === "CREATE_NEW") {
    link = null;
    o.fulfillResult = "create_new";
  } else if (!link && (o.subLinkDecision === "KEEP_EXISTING" || o.orderType === "renew")) {
    let candidate = null;
    if (o.targetLink) {
      candidate = st.links.find(l => l && (l.masked === o.targetLink || l.id === o.targetLink));
      if (!candidate) {
        // Chỉ tìm trong đơn có trường schema tương ứng của web này, không lấy link từ web khác
        const srcOrd = st.orders.find(x => x && x[f] === o.targetLink);
        if (srcOrd && srcOrd[f]) candidate = st.links.find(l => l && l.masked === srcOrd[f]);
      }
    }
    if (!candidate && o.renewOf) {
      const srcOrd = st.orders.find(x => x && normId(x.id) === normId(o.renewOf));
      if (srcOrd) {
        if (srcOrd[f]) candidate = st.links.find(l => l && l.masked === srcOrd[f]);
        if (!candidate) candidate = st.links.find(l => l && l.orderId && normId(l.orderId) === normId(srcOrd.id));
      }
    }
    if (!candidate && em && activeOrders.length === 1) {
      const singleOrd = activeOrders[0];
      if (singleOrd[f]) candidate = st.links.find(l => l && l.masked === singleOrd[f]);
      if (!candidate) candidate = st.links.find(l => l && l.orderId && normId(l.orderId) === normId(singleOrd.id));
    }
    if (!candidate && em) {
      for (const x of st.orders) {
        if (!x || x === o || normStatus(x.status) !== "success" || String(x.email || "").toLowerCase() !== em) continue;
        if (x[f]) {
          const found = st.links.find(l => l && l.masked === x[f]);
          if (found) {
            candidate = found;
            break;
          }
        }
      }
    }

    if (candidate) {
      link = candidate;
    } else {
      // Fallback B2 / B5: Khách chọn giữ link cũ nhưng link cũ không tồn tại hoặc đã bị xóa -> Fallback cấp link mới & tính lại HSD từ hôm nay
      log("warn", "fulfill", "Khách chọn giữ link cũ nhưng link cũ không tồn tại hoặc đã bị xóa -> Fallback cấp link mới", o.id, o.id);
      o.fallbackNew = true;
      o.fulfillResult = "fallback_new";
      o.expDate = computeExp(o, st.orders, now, st.cms?.giftRules);
      st.dO = true;
      link = null;
    }
  }

  const life = isLifetime(o.expDate);

  if (link) {
    const isLocked = link.isLocked || isLockOrig(link.orig);
    if (link.isCombo) {
      // Xử lý mở khóa / kiểm tra 2 chân của Link Combo theo đúng thứ tự ưu tiên
      const orig1Candidate = isLocked ? (link.origBackup && !isLockOrig(link.origBackup) ? link.origBackup : "") : link.orig;
      const orig2Candidate = isLocked ? (link.origBackup2 && !isLockOrig(link.origBackup2) ? link.origBackup2 : "") : link.orig2;
      const meta1Old = resolveUrlMetaFromPool(orig1Candidate, st.pool, link, 1);
      const meta2Old = resolveUrlMetaFromPool(orig2Candidate, st.pool, link, 2);
      const reqProv1 = meta1Old.provider !== "other" ? meta1Old.provider : "lx";
      const reqProv2 = meta2Old.provider !== "other" ? meta2Old.provider : (reqProv1 === "lx" ? "dj" : "lx");

      let node1 = orig1Candidate ? st.pool.find(p => p && !p.isCombo && p.url === orig1Candidate && isSourceEligibleForAuto(p)) : null;
      let node2 = orig2Candidate ? st.pool.find(p => p && !p.isCombo && p.url === orig2Candidate && isSourceEligibleForAuto(p)) : null;

      if (!node1 && node2) {
        const m2 = resolvePoolLegMeta(node2, 1);
        const rep1 = pickComboReplacementLeg(st.pool, reqProv1, m2.provider, node2.url, failoverPref);
        if (rep1) node1 = rep1.node;
      } else if (node1 && !node2) {
        const m1 = resolvePoolLegMeta(node1, 1);
        const rep2 = pickComboReplacementLeg(st.pool, reqProv2, m1.provider, node1.url, failoverPref);
        if (rep2) node2 = rep2.node;
      } else if (!node1 && !node2) {
        const rep1 = pickSingleWithPriority(st.pool, reqProv1, null, "");
        if (rep1) {
          node1 = rep1.node;
          const m1 = rep1.meta;
          const rep2 = pickComboReplacementLeg(st.pool, reqProv2, m1.provider, node1.url, failoverPref);
          if (rep2) node2 = rep2.node;
        }
      }

      if (!node1 && !node2) {
        log("error", "fulfill", "Không tìm thấy nguồn đủ điều kiện để khôi phục Link Combo", o.id, o.id);
        o.fulfillResult = "no_matching_source";
        return "error";
      }

      if (node1 && node2) {
        const m1 = resolvePoolLegMeta(node1, 1), m2 = resolvePoolLegMeta(node2, 1);
        link.orig = node1.url;
        link.orig2 = node2.url;
        link.provider = m1.provider;
        link.protocol = m1.protocol;
        link.provider2 = m2.provider;
        link.protocol2 = m2.protocol;
        link.isCombo = true;
        node1.used = (Number(node1.used) || 0) + 1;
        node2.used = (Number(node2.used) || 0) + 1;
      } else {
        // Trường hợp bất khả kháng chỉ còn 1 mạng duy nhất trong kho -> rớt về 1 chân đủ điều kiện để khách không mất mạng
        const singleSurv = node1 || node2;
        const mSurv = resolvePoolLegMeta(singleSurv, 1);
        link.orig = singleSurv.url;
        delete link.orig2;
        link.isCombo = false;
        link.provider = mSurv.provider;
        link.protocol = mSurv.protocol;
        delete link.provider2;
        delete link.protocol2;
        singleSurv.used = (Number(singleSurv.used) || 0) + 1;
      }
      delete link.origBackup;
      delete link.origBackup2;
      link.isLocked = false;
      o.fulfillResult = isLocked ? "restore_locked" : "keep_active";
    } else if (isLocked) {
      // B8: Mở khóa link đơn -> ưu tiên cùng nguồn cũ -> cùng nhà mạng -> Kitty -> Fail-Closed
      const backupUrl = (link.origBackup && !isLockOrig(link.origBackup)) ? link.origBackup : "";
      const oldMeta = resolveUrlMetaFromPool(backupUrl, st.pool, link, 1);
      const reqProv = oldMeta.provider !== "other" ? oldMeta.provider : "lx";
      let eligibleNode = backupUrl ? st.pool.find(p => p && !p.isCombo && p.url === backupUrl && isSourceEligibleForAuto(p)) : null;
      if (!eligibleNode) {
        const picked = pickSingleWithPriority(st.pool, reqProv, null, "");
        if (picked) eligibleNode = picked.node;
      }
      if (!eligibleNode) {
        log("error", "fulfill", `Không tìm thấy nguồn ${reqProv} hoặc Kitty đủ điều kiện để mở khóa link`, o.id, o.id);
        o.fulfillResult = "no_matching_source";
        return "error";
      }
      const mPicked = resolvePoolLegMeta(eligibleNode, 1);
      link.orig = eligibleNode.url;
      link.provider = mPicked.provider;
      link.protocol = mPicked.protocol;
      eligibleNode.used = (Number(eligibleNode.used) || 0) + 1;
      delete link.origBackup;
      delete link.origBackup2;
      link.isLocked = false;
      o.fulfillResult = "restore_locked";
    } else {
      // Link đơn đang hoạt động bình thường: chỉ bù nguồn nếu nguồn cũ đã bị xóa khỏi kho
      if (!st.pool.some(p => p && p.url === link.orig)) {
        const oldMeta = resolveUrlMetaFromPool(link.orig, st.pool, link, 1);
        const reqProv = oldMeta.provider !== "other" ? oldMeta.provider : "lx";
        const picked = pickSingleWithPriority(st.pool, reqProv, null, "");
        if (picked && picked.node) {
          link.orig = picked.node.url;
          link.provider = picked.meta.provider;
          link.protocol = picked.meta.protocol;
          picked.node.used = (Number(picked.node.used) || 0) + 1;
        }
      }
      o.fulfillResult = "keep_active";
    }

    const setPortalPrimary = (targetLink) => {
      if (!targetLink) return;
      for (const x of st.links) {
        if (x && x !== targetLink && x.orderId && normId(x.orderId) === normId(o.id)) x.isPortal = false;
      }
      targetLink.isPortal = true;
    };

    Object.assign(link, {
      expDate: life ? "Vĩnh viễn" : o.expDate,
      createdTs: cts,
      date: linkDate(life ? "Vĩnh viễn" : o.expDate, cts),
      orderId: o.id,
      pkg: o.pkgName || "",
      email: o.email || link.email
    });
    setPortalPrimary(link);

    o[f] = link.masked;
    o.fulfilledAt = now;
    st.dL = st.dO = true;

    log("ok", "fulfill", `Fulfillment thành công [${o.fulfillResult}]: Link sub ${link.masked}`, o.id, o.id);
    return "renew";
  }

  const pkgTargetType = fulfillCfg[o.pkgId] || "single_lx"; // Chuẩn hóa mặc định: single_lx

  if (pkgTargetType === "combo" || pkgTargetType.startsWith("combo_")) {
    let reqP1 = "lx", reqP2 = "dj", cVer = "v5", cParam = "lidj", cName = "Liangxin + DJJC";
    if (pkgTargetType === "combo_liki") {
      reqP1 = "lx";
      reqP2 = "kt";
      cVer = "v4";
      cParam = "liki";
      cName = "Liangxin + Kitty";
    } else if (pkgTargetType === "combo_kidj") {
      reqP1 = "kt";
      reqP2 = "dj";
      cVer = "v6";
      cParam = "kidj";
      cName = "Kitty + DJJC";
    }

    // 1. Ưu tiên tìm nguồn đúng nhà mạng của từng chân
    let node1 = pickNode(st.pool.filter(p => isSourceEligibleForAuto(p, reqP1, null)));
    let node2 = pickNode(st.pool.filter(p => isSourceEligibleForAuto(p, reqP2, null)), node1 ? node1.url : "");

    // 2. Nếu 1 trong 2 chân hết nguồn cùng mạng -> thay chân thiếu bằng nguồn đủ điều kiện của mạng khác (ưu tiên Kitty / failover_pref)
    if (!node1 && node2) {
      const m2 = resolvePoolLegMeta(node2, 1);
      const rep1 = pickComboReplacementLeg(st.pool, reqP1, m2.provider, node2.url, failoverPref);
      if (rep1) node1 = rep1.node;
    } else if (node1 && !node2) {
      const m1 = resolvePoolLegMeta(node1, 1);
      const rep2 = pickComboReplacementLeg(st.pool, reqP2, m1.provider, node1.url, failoverPref);
      if (rep2) node2 = rep2.node;
    } else if (!node1 && !node2) {
      // Cả 2 mạng yêu cầu đều hết -> thử tìm cặp 2 mạng bất kỳ đủ điều kiện
      const firstPick = pickSingleWithPriority(st.pool, failoverPref, null, "");
      if (firstPick) {
        node1 = firstPick.node;
        const rep2 = pickComboReplacementLeg(st.pool, reqP2, firstPick.meta.provider, node1.url, failoverPref);
        if (rep2) node2 = rep2.node;
      }
    }

    if (!node1 || !node2) {
      log("error", "fulfill", `Không đủ 2 nguồn đã xác minh để ghép ${cName} (no_matching_source)`, o.id, o.id);
      o.fulfillResult = "no_matching_source";
      return "error";
    }

    const m1 = resolvePoolLegMeta(node1, 1), m2 = resolvePoolLegMeta(node2, 1);
    const pairSet = new Set([m1.provider, m2.provider]);
    if (pairSet.has("lx") && pairSet.has("kt")) {
      cVer = "v4";
      cParam = "liki";
      cName = "Liangxin + Kitty";
    } else if (pairSet.has("kt") && pairSet.has("dj")) {
      cVer = "v6";
      cParam = "kidj";
      cName = "Kitty + DJJC";
    } else {
      cVer = "v5";
      cParam = "lidj";
      cName = "Liangxin + DJJC";
    }

    const masked = `${me.PD}/${cVer}/VPNTrinhHg?${cParam}=${hex(32)}#VPNTrinhHg`;
    node1.used = (Number(node1.used) || 0) + 1;
    node2.used = (Number(node2.used) || 0) + 1;
    const existingComboIndices = st.links.filter(x => x && x.isCombo).map(x => parseInt(x.linkIndex) || 0);
    const idx = (existingComboIndices.length ? Math.max(...existingComboIndices) : 0) + 1;

    for (const x of st.links) {
      if (x && x.orderId && normId(x.orderId) === normId(o.id)) x.isPortal = false;
    }
    st.links.unshift({
      id: "LNK-" + now + "-" + hex(4),
      orderId: o.id,
      isPortal: true,
      pkg: o.pkgName || "",
      isCombo: true,
      orig: node1.url,
      orig2: node2.url,
      provider: m1.provider,
      protocol: m1.protocol,
      provider2: m2.provider,
      protocol2: m2.protocol,
      masked,
      email: o.email || "Khach",
      expDate: life ? "Vĩnh viễn" : o.expDate,
      linkIndex: String(idx),
      isLocked: false,
      createdTs: cts,
      date: linkDate(life ? "Vĩnh viễn" : o.expDate, cts)
    });
    o[f] = masked;
    o.fulfilledAt = now;
    st.dL = st.dO = true;
    log("ok", "fulfill", `Cấp Combo Trộn mới ${cName}`, `${o.id} → #${idx}`, o.id);
    return "new";
  }

  // Cấp Link Đơn theo thứ tự ưu tiên: Cùng mạng đã xác minh -> Kitty (kt) -> Fail-Closed (no_matching_source)
  let reqProv = "lx", reqProto = "v1";
  if (pkgTargetType === "single_kt") {
    reqProv = "kt";
    reqProto = "v3";
  } else if (pkgTargetType === "single_dj") {
    reqProv = "dj";
    reqProto = "v2";
  } else if (pkgTargetType === "single_v7") {
    reqProv = "custom_v7";
    reqProto = "v7";
  } else if (pkgTargetType === "single_v8") {
    reqProv = "custom_v8";
    reqProto = "v8";
  }

  const pickedSingle = pickSingleWithPriority(st.pool, reqProv, reqProto, "");
  if (!pickedSingle || !pickedSingle.node) {
    log("error", "fulfill", `Hết nguồn ${reqProv} (và nguồn dự phòng Kitty) đủ điều kiện đã xác minh (no_matching_source)`, o.id, o.id);
    o.fulfillResult = "no_matching_source";
    return "error";
  }
  const node = pickedSingle.node;
  const nMeta = pickedSingle.meta;
  const vNum = nMeta.protocol || PROTO_MAP_DEFAULT[nMeta.provider] || "v1";
  const pKey = PARAM_MAP_DEFAULT[vNum] || "OwO";
  const masked = `${me.PD}/${vNum}/VPNTrinhHg?${pKey}=${hex(32)}#VPNTrinhHg`;
  const existingNodeIndices = st.links.filter((x) => x && x.orig === node.url).map(x => parseInt(x.linkIndex) || 0);
  const idx = (existingNodeIndices.length ? Math.max(...existingNodeIndices) : 0) + 1;
  node.used = (Number(node.used) || 0) + 1;
  for (const x of st.links) {
    if (x && x.orderId && normId(x.orderId) === normId(o.id)) x.isPortal = false;
  }
  st.links.unshift({
    id: "LNK-" + now + "-" + hex(4),
    orderId: o.id,
    isPortal: true,
    pkg: o.pkgName || "",
    orig: node.url,
    provider: nMeta.provider,
    protocol: vNum,
    masked,
    email: o.email || "Khach",
    expDate: life ? "Vĩnh viễn" : o.expDate,
    linkIndex: String(idx),
    isLocked: false,
    createdTs: cts,
    date: linkDate(life ? "Vĩnh viễn" : o.expDate, cts)
  });
  o[f] = masked;
  o.fulfilledAt = now;
  st.dL = st.dO = true;
  log("ok", "fulfill", pickedSingle.fallbackUsed ? `Cấp link mới (Fallback sang Kitty từ ${reqProv})` : `Cấp link mới (${nMeta.provider}/${vNum})`, `${o.id} → node #${idx}`, o.id);
  return "new";
}
// ---------------------------------------------------------------- unified NOTICES store (1 key KV: NOTICES)
const ORDER_NOTICE_TTL_MS = 30 * 864e5; // 30 ngày: từ ngày thứ 31 tự động xóa trong KV
const ORDER_NOTICE_MAX_PER_ORDER = 20;
const ORDER_NOTICE_MAX_ORDERS = 500;

async function loadNoticesStore(KV) {
  const raw = KV ? safeJson(await KV.get("NOTICES"), null) : null;
  let system = [];
  let orders = {};
  let hadLegacyOrderKey = false;
  if (Array.isArray(raw)) {
    system = raw.filter(Boolean);
    const oldOrd = KV ? safeJson(await KV.get("ORDER_NOTICES"), null) : null;
    if (oldOrd && typeof oldOrd === "object" && !Array.isArray(oldOrd)) {
      orders = oldOrd;
      hadLegacyOrderKey = true;
    }
  } else if (raw && typeof raw === "object") {
    system = Array.isArray(raw.system) ? raw.system.filter(Boolean) : [];
    orders = (raw.orders && typeof raw.orders === "object" && !Array.isArray(raw.orders)) ? raw.orders : {};
    if (raw.v !== 2) {
      const oldOrd = KV ? safeJson(await KV.get("ORDER_NOTICES"), null) : null;
      if (oldOrd && typeof oldOrd === "object" && !Array.isArray(oldOrd)) {
        for (const [k, v] of Object.entries(oldOrd)) {
          if (!orders[k] && Array.isArray(v)) orders[k] = v;
        }
        hadLegacyOrderKey = true;
      }
    }
  } else {
    const oldOrd = KV ? safeJson(await KV.get("ORDER_NOTICES"), null) : null;
    if (oldOrd && typeof oldOrd === "object" && !Array.isArray(oldOrd)) {
      orders = oldOrd;
      hadLegacyOrderKey = true;
    }
  }
  return { v: 2, system, orders, _hadLegacyOrderKey: hadLegacyOrderKey };
}

async function saveNoticesStore(KV, store) {
  if (!KV) return;
  const payload = {
    v: 2,
    system: Array.isArray(store.system) ? store.system : [],
    orders: (store.orders && typeof store.orders === "object" && !Array.isArray(store.orders)) ? store.orders : {}
  };
  await KV.put("NOTICES", JSON.stringify(payload));
  if (store._hadLegacyOrderKey) {
    try { await KV.delete("ORDER_NOTICES"); } catch {}
    store._hadLegacyOrderKey = false;
  }
}

// CHỈ dọn thông báo đơn hàng (orders) quá 30 ngày / đơn đã xóa; KHÔNG BAO GIỜ tự xóa thông báo hệ thống (system)
function pruneOrderNotices(store, liveOrderIdsSet = null, now = Date.now()) {
  if (!store || !store.orders || typeof store.orders !== "object") {
    return { changed: false, removedMsgs: 0, removedOrders: 0 };
  }
  let changed = false;
  let removedMsgs = 0;
  let removedOrders = 0;
  for (const oid of Object.keys(store.orders)) {
    const list = Array.isArray(store.orders[oid]) ? store.orders[oid] : [];
    if (liveOrderIdsSet && !liveOrderIdsSet.has(normId(oid))) {
      removedMsgs += list.length;
      removedOrders++;
      delete store.orders[oid];
      changed = true;
      continue;
    }
    const kept = list.filter((it) => it && (now - (Number(it.ts) || 0) <= ORDER_NOTICE_TTL_MS)).slice(0, ORDER_NOTICE_MAX_PER_ORDER);
    if (kept.length !== list.length) {
      removedMsgs += (list.length - kept.length);
      changed = true;
    }
    if (!kept.length) {
      delete store.orders[oid];
      removedOrders++;
      changed = true;
    } else if (kept.length !== list.length) {
      store.orders[oid] = kept;
    }
  }
  const keys = Object.keys(store.orders);
  if (keys.length > ORDER_NOTICE_MAX_ORDERS) {
    keys
      .sort((a, b) => (Number(store.orders[b]?.[0]?.ts) || 0) - (Number(store.orders[a]?.[0]?.ts) || 0))
      .slice(ORDER_NOTICE_MAX_ORDERS)
      .forEach((oldK) => {
        removedMsgs += Array.isArray(store.orders[oldK]) ? store.orders[oldK].length : 0;
        removedOrders++;
        delete store.orders[oldK];
        changed = true;
      });
  }
  return { changed, removedMsgs, removedOrders };
}

async function appendOrderNotices(KV, rawItems) {
  if (!KV) return { ok: false, added: 0, notices: [] };
  const items = (Array.isArray(rawItems) ? rawItems : [rawItems]).filter(Boolean);
  if (!items.length) return { ok: true, added: 0, notices: [] };
  const store = await loadNoticesStore(KV);
  const now = Date.now();
  let added = 0;
  let lastOid = "";
  let lastItem = null;
  for (const raw of items) {
    const oid = normId(raw.orderId);
    if (!oid || !/^DH[A-Z0-9]{6,20}$/i.test(oid)) continue;
    const type = String(raw.type || "info").trim().slice(0, 24);
    const gb = raw.gb !== undefined && raw.gb !== null ? String(raw.gb).trim().slice(0, 30) : "";
    const title = String(raw.title || (gb ? `Báo cáo dung lượng đã sử dụng: ${gb} GB` : "Thông báo đơn hàng")).trim().slice(0, 180);
    const msgBody = String(raw.body || "").trim().slice(0, 1500);
    if (!title && !msgBody && !gb) continue;
    const dedupKey = raw.dedupKey ? String(raw.dedupKey).trim().slice(0, 80) : "";
    const list = Array.isArray(store.orders[oid]) ? store.orders[oid].filter((it) => it && (now - (Number(it.ts) || 0) <= ORDER_NOTICE_TTL_MS)) : [];
    const isDup = list.some((it) => (
      (dedupKey && it.dedupKey === dedupKey) ||
      (!dedupKey && it.type === type && it.title === title && Math.abs(now - (Number(it.ts) || 0)) < 60000)
    ));
    if (isDup) {
      lastOid = oid;
      continue;
    }
    const item = {
      id: "on_" + now.toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      type,
      gb,
      title,
      body: msgBody,
      ts: now,
      ...(dedupKey ? { dedupKey } : {})
    };
    list.unshift(item);
    store.orders[oid] = list.slice(0, ORDER_NOTICE_MAX_PER_ORDER);
    added++;
    lastOid = oid;
    lastItem = item;
  }
  const pr = pruneOrderNotices(store, null, now);
  if (added > 0 || pr.changed || store._hadLegacyOrderKey) {
    await saveNoticesStore(KV, store);
  }
  return { ok: true, added, item: lastItem, notices: lastOid ? (store.orders[lastOid] || []) : [] };
}

function buildOrderNoticeForKind(o, kind) {
  if (!o || !o.id) return null;
  const pkgTxt = o.pkg || (o.pkgName ? `${o.pkgName}${o.pkgData ? " (" + o.pkgData + ")" : ""}` : "");
  const expTxt = o.expDate ? (isLifetime(o.expDate) ? "Vĩnh viễn" : o.expDate) : "";
  if (kind === "renew") {
    return {
      orderId: o.id,
      type: "renew",
      title: "Gia hạn VPN thành công",
      body: [pkgTxt ? `Gói: ${pkgTxt}` : "", expTxt ? `Hạn sử dụng mới: ${expTxt}` : ""].filter(Boolean).join(" · "),
      dedupKey: `renew_${normId(o.id)}_${expTxt}`
    };
  }
  if (kind === "upgrade") {
    return {
      orderId: o.id,
      type: "upgrade",
      title: "Nâng cấp gói VPN thành công",
      body: [pkgTxt ? `Gói mới: ${pkgTxt}` : "", expTxt ? `Hạn sử dụng: ${expTxt}` : ""].filter(Boolean).join(" · "),
      dedupKey: `upg_${normId(o.id)}_${pkgTxt}`
    };
  }
  if (kind === "failed") {
    return {
      orderId: o.id,
      type: "failed",
      title: "Đơn hàng chưa được duyệt",
      body: o.reason ? `Lý do: ${o.reason}` : "Đơn hàng chưa hoàn tất xác nhận. Vui lòng liên hệ Zalo hỗ trợ nếu bạn đã thanh toán.",
      dedupKey: `failed_${normId(o.id)}_${String(o.reason || "").slice(0, 40)}`
    };
  }
  return {
    orderId: o.id,
    type: "new",
    title: "Đơn hàng đã kích hoạt thành công",
    body: [pkgTxt ? `Gói: ${pkgTxt}` : "", expTxt ? `Hạn sử dụng: ${expTxt}` : "", "Bạn có thể lấy Link kết nối ở mục Đơn hàng ngay bây giờ."].filter(Boolean).join(" · "),
    dedupKey: `new_${normId(o.id)}_${expTxt}`
  };
}

// ---------------------------------------------------------------- UI Secrets (ADMIN_SECRETS write-only KV -> fallback Cloudflare ENV)
const UI_SECRET_KEYS = [
  "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID",
  "TELEGRAM_ORDER_BOT_TOKEN", "TELEGRAM_ORDER_CHAT_ID",
  "BREVO_API_KEY", "BREVO_SENDER_NAME", "BREVO_SENDER_EMAIL",
  "SENDPULSE_API_ID", "SENDPULSE_API_SECRET", "SENDPULSE_SENDER_NAME", "SENDPULSE_SENDER_EMAIL",
  "ADMIN_EMAIL", "GH_PAT", "PUBLIC_WORKER_URL",
  "CF_API_TOKEN", "CF_ACCOUNT_ID", "KV_NAMESPACE_ID",
  "D1_ACCOUNT_ID", "D1_DATABASE_ID", "D1_CF_API_TOKEN",
  "SUPABASE_MGMT_TOKEN", "SUPABASE_PROJECT_REF"
];
const WRITE_ONLY_SECRET_KEYS = new Set([
  "TELEGRAM_BOT_TOKEN", "TELEGRAM_ORDER_BOT_TOKEN",
  "BREVO_API_KEY", "SENDPULSE_API_SECRET", "GH_PAT",
  "CF_API_TOKEN", "D1_CF_API_TOKEN", "SUPABASE_MGMT_TOKEN"
]);

async function loadRawUiSecrets(KV) {
  const saved = KV ? safeJson(await KV.get("ADMIN_SECRETS"), {}) : {};
  return (saved && typeof saved === "object" && !Array.isArray(saved)) ? saved : {};
}

async function withUiSecrets(rawEnv, KV) {
  if (!rawEnv || !KV) return rawEnv;
  const saved = await loadRawUiSecrets(KV);
  const overrides = {};
  for (const k of UI_SECRET_KEYS) {
    const v = typeof saved[k] === "string" ? saved[k].trim() : "";
    if (v) overrides[k] = v;
  }
  if (!Object.keys(overrides).length) return rawEnv;
  return new Proxy(rawEnv, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && Object.prototype.hasOwnProperty.call(overrides, prop)) {
        return overrides[prop];
      }
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      if (typeof prop === "string" && Object.prototype.hasOwnProperty.call(overrides, prop)) return true;
      return Reflect.has(target, prop);
    }
  });
}

function buildSecretsStatus(rawEnv, saved) {
  const out = {};
  for (const k of UI_SECRET_KEYS) {
    const kvVal = typeof saved[k] === "string" ? saved[k].trim() : "";
    const envVal = rawEnv && typeof rawEnv[k] === "string" ? rawEnv[k].trim() : "";
    const hasKv = !!kvVal;
    const hasEnv = !!envVal;
    const writeOnly = WRITE_ONLY_SECRET_KEYS.has(k);
    out[k] = {
      writeOnly,
      configured: hasKv || hasEnv,
      hasKv,
      hasEnv,
      source: hasKv ? "kv" : (hasEnv ? "env" : "none"),
      // Tuyệt đối KHÔNG trả giá trị thật của bất kỳ trường writeOnly nào về trình duyệt
      ...(writeOnly ? {} : { value: kvVal })
    };
  }
  return out;
}

async function testSecretGroup(group, mergedEnv, overrides = {}) {
  const pick = (k, fallbackKey = "") => {
    const ov = typeof overrides[k] === "string" ? overrides[k].trim() : "";
    if (ov) return ov;
    const mv = mergedEnv && typeof mergedEnv[k] === "string" ? mergedEnv[k].trim() : "";
    if (mv) return mv;
    if (fallbackKey && mergedEnv && typeof mergedEnv[fallbackKey] === "string") return mergedEnv[fallbackKey].trim();
    return "";
  };
  if (group === "tg_backup" || group === "tg_order") {
    const tokKey = group === "tg_order" ? "TELEGRAM_ORDER_BOT_TOKEN" : "TELEGRAM_BOT_TOKEN";
    const chatKey = group === "tg_order" ? "TELEGRAM_ORDER_CHAT_ID" : "TELEGRAM_CHAT_ID";
    const tok = pick(tokKey, group === "tg_backup" ? "TG_BOT_TOKEN" : "");
    const chatId = pick(chatKey, group === "tg_backup" ? "TG_CHAT_ID" : "");
    if (!tok) return { ok: false, error: `Chưa có ${tokKey}` };
    const rMe = await fetch(`https://api.telegram.org/bot${tok}/getMe`);
    const jMe = await rMe.json().catch(() => ({}));
    if (!rMe.ok || !jMe.ok) return { ok: false, error: `Bot Token không hợp lệ (${jMe.description || "HTTP " + rMe.status})` };
    const botName = jMe.result && jMe.result.username ? "@" + jMe.result.username : "Bot OK";
    if (!chatId) return { ok: false, error: `Bot ${botName} hợp lệ nhưng chưa có ${chatKey}` };
    const rChat = await fetch(`https://api.telegram.org/bot${tok}/getChat?chat_id=${encodeURIComponent(chatId)}`);
    const jChat = await rChat.json().catch(() => ({}));
    if (!rChat.ok || !jChat.ok) return { ok: false, error: `Bot ${botName} OK nhưng Chat ID lỗi: ${jChat.description || "HTTP " + rChat.status}` };
    const chatTitle = (jChat.result && (jChat.result.title || jChat.result.username || jChat.result.first_name)) || chatId;
    return { ok: true, message: `Kết nối thành công · Bot ${botName} → ${chatTitle}` };
  }
  if (group === "brevo") {
    const key = pick("BREVO_API_KEY");
    if (!key) return { ok: false, error: "Chưa có BREVO_API_KEY" };
    const r = await fetch("https://api.brevo.com/v3/account", { headers: { Accept: "application/json", "api-key": key } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: `Brevo từ chối kết nối (HTTP ${r.status}: ${j.message || "sai API Key"})` };
    return { ok: true, message: `Brevo OK · Tài khoản ${j.email || "hợp lệ"}` };
  }
  if (group === "sendpulse") {
    const id = pick("SENDPULSE_API_ID");
    const secret = pick("SENDPULSE_API_SECRET");
    if (!id || !secret) return { ok: false, error: "Thiếu SENDPULSE_API_ID hoặc SENDPULSE_API_SECRET" };
    const r = await fetch("https://api.sendpulse.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials", client_id: id, client_secret: secret })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) return { ok: false, error: `SendPulse từ chối (HTTP ${r.status}: ${j.message || "sai ID/Secret"})` };
    return { ok: true, message: "SendPulse OAuth kết nối thành công" };
  }
  if (group === "github") {
    const pat = pick("GH_PAT");
    if (!pat) return { ok: false, error: "Chưa có GH_PAT" };
    const r = await fetch("https://api.github.com/user", {
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${pat}`, "User-Agent": "VPN-TrinhHg-Worker" }
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: `GitHub PAT lỗi (HTTP ${r.status}: ${j.message || "không hợp lệ"})` };
    return { ok: true, message: `GitHub OK · @${j.login || "authenticated"}` };
  }
  if (group === "worker_url") {
    const u = pick("PUBLIC_WORKER_URL");
    if (!u || !/^https?:\/\/[^/\s]+/i.test(u)) return { ok: false, error: "URL Worker phải bắt đầu bằng https://..." };
    const r = await fetch(u.replace(/\/+$/, "") + "/api/public/config");
    if (!r.ok) return { ok: false, error: `Không truy cập được Worker URL (HTTP ${r.status})` };
    return { ok: true, message: `Worker URL hoạt động bình thường (${u.replace(/\/+$/, "")})` };
  }
  if (group === "quota") {
    const msgs = [];
    let anyOk = false;
    let anyFail = false;
    const cfTok = pick("CF_API_TOKEN");
    const cfAcc = pick("CF_ACCOUNT_ID");
    if (cfTok) {
      const rCf = await fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", {
        headers: { Authorization: "Bearer " + cfTok }
      });
      const jCf = await rCf.json().catch(() => ({}));
      if (rCf.ok && jCf.success) { anyOk = true; msgs.push(`CF Token OK${cfAcc ? "" : " (chưa có Account ID)"}`); }
      else { anyFail = true; msgs.push(`CF Token lỗi (HTTP ${rCf.status})`); }
    } else {
      msgs.push("CF Token: chưa đặt");
    }
    const sbTok = pick("SUPABASE_MGMT_TOKEN");
    const sbRef = pick("SUPABASE_PROJECT_REF");
    if (sbTok && sbRef) {
      const rSb = await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(sbRef)}`, {
        headers: { Authorization: "Bearer " + sbTok }
      });
      if (rSb.ok) { anyOk = true; msgs.push("Supabase Mgmt OK"); }
      else { anyFail = true; msgs.push(`Supabase Mgmt lỗi (HTTP ${rSb.status})`); }
    } else {
      msgs.push("Supabase Mgmt: chưa đủ Token/Ref");
    }
    return { ok: anyOk && !anyFail, message: msgs.join(" · "), ...(anyFail || !anyOk ? { error: msgs.join(" · ") } : {}) };
  }
  return { ok: false, error: "Nhóm kiểm tra không hợp lệ" };
}

function mailFor(ctx, env, st, o, kind, me, KV = null) {
  const targetKv = KV || getKV(env);
  const noticePayload = buildOrderNoticeForKind(o, kind);
  if (targetKv && noticePayload) {
    ctx.waitUntil(appendOrderNotices(targetKv, noticePayload).catch(() => {}));
  }
  if (!(st.cms.settings && st.cms.settings.emailRole === "master") || !o.email) return; // Slave: KHÔNG gửi mail automation nào
  ctx.waitUntil(sendMail(o.email, sysSubject(st.cms, kindKey(kind), o), buildSuccessMailHtml(o, me.PD, kind, st.cms), env, st.cms, targetKv));
}

// Kiểm tra quyền báo mail cho Admin khi khách thao tác trên Index
function shouldNotifyAdmin(cms, eventKey) {
  const s = (cms && cms.settings) || {};
  const role = s.adminNotifyRole || "master"; // Mặc định Master nếu chưa cài đặt
  if (role === "master") return true;
  // Nếu là Slave: chỉ gửi các sự kiện được tick chọn
  const ev = s.adminNotifyEvents || {};
  return !!ev[eventKey];
}

// ---------------------------------------------------------------- CORS helper
function resolveCorsOrigin(request, env, pathname) {
  const isRestricted = pathname.startsWith("/api/admin/") || pathname.startsWith("/api/internal/") || ["/api/orders", "/api/deadlinks", "/api/cms", "/api/devices", "/api/data_requests", "/api/link_pool", "/api/guides", "/api/notices", "/api/gc", "/api/trigger_github"].includes(pathname);
  const allowRaw = String((env && env.ADMIN_ALLOWED_ORIGINS) || "").trim();
  if (!isRestricted || !allowRaw) return { origin: "*", vary: false };
  const reqOrigin = String(request.headers.get("Origin") || "").trim();
  if (!reqOrigin) return { origin: allowRaw.split(",")[0].trim() || "*", vary: true };
  const list = allowRaw.split(",").map(s => s.trim()).filter(Boolean);
  const matched = list.some(rule => {
    if (rule === "*") return true;
    if (rule === reqOrigin) return true;
    if (rule.includes("localhost") && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)) return true;
    return false;
  });
  return { origin: matched ? reqOrigin : "null", vary: true };
}

// ---------------------------------------------------------------- main
export default {
  async fetch(request, rawEnv, ctx) {
    const url = new URL(request.url), p = url.pathname, m = request.method;
    const corsMeta = resolveCorsOrigin(request, rawEnv, p);
    const CORS = {
      "Access-Control-Allow-Origin": corsMeta.origin,
      "Access-Control-Allow-Methods": "GET,HEAD,POST,OPTIONS,DELETE",
      "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Test-Mode,Cache-Control,Pragma,Accept",
      "Access-Control-Max-Age": "86400",
      ...(corsMeta.vary ? { "Vary": "Origin" } : {})
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const KV = getKV(rawEnv);
    if (!KV) return new Response("LỖI: Chưa kết nối kho KV", { status: 500, headers: CORS });
    const env = p.startsWith("/api/") ? await withUiSecrets(rawEnv, KV) : rawEnv;
    // Đồng bộ nhận biết TEST/PROD từ query (?test=1/0), header (X-Test-Mode: 1/0) và fallback về KV TEST_MODE_ACTIVE
    let isTestKv = false;
    try {
      isTestKv = (await KV.get("TEST_MODE_ACTIVE")) === "1";
    } catch (e) {
      console.error("KV TEST_MODE_ACTIVE error:", e && e.message || e);
    }
    const qTest = url.searchParams.get("test");
    const hTest = request.headers.get("X-Test-Mode");
    const reqIsTest = qTest === "1" || hTest === "1" ? true : (qTest === "0" || hTest === "0" ? false : isTestKv);
    try {
      const J = (d, s = 200) => new Response(JSON.stringify(d), {
        status: s,
        headers: {
          ...CORS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
      const OK = () => new Response("OK", { status: 200, headers: CORS });
      const RAW = (txt) => new Response(txt, {
        status: 200,
        headers: {
          ...CORS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
      const body = async () => {
        try {
          return await request.json();
        } catch { return {};
        }
      };
      const getP = (u, ...keys) => {
        for (const k of keys) {
          const v = u.searchParams.get(k);
          if (v) return v;
        }
        return null;
      };
      const b64e = (str) => {
        const bytes = new TextEncoder().encode(str);
        let bin = "";
        for (const b of bytes) bin += String.fromCharCode(b);
        return btoa(bin);
      };

      // ================================================================ QR TICKET GATEWAY (/qr/...)
      if (p.startsWith("/qr/")) {
        const ticket = p.slice(4).trim();
        const rawTkt = ticket ? await KV.get("QR_TKT_" + ticket) : null;
        const tktData = safeJson(rawTkt, null);
        const ua = request.headers.get("User-Agent") || "";
        const isVpnClient = /clash|meta|stash|surfboard|flclash|mihomo|clashmeta|hiddify|sing-box|singbox|nekobox|nekoray|singbox-legacy|karing|shadowrocket|quantumult|surge|loon|v2ray|xray|streisand|subconverter/i.test(ua);
        const isBrowser = !isVpnClient && /mozilla|chrome|safari|firefox|edge|opera|msie|trident/i.test(ua);
        const isSingbox = /hiddify|sing-box|singbox|nekobox|nekoray|singbox-legacy|karing/i.test(ua);
        const isClash = !isSingbox && /clash|meta|stash|surfboard|flclash|mihomo|clashmeta/i.test(ua);
        const sbPinMode = detectSingboxPinMode(ua, url);
        const VP = "vless://00000000-0000-0000-0000-000000000000@127.0.0.1:1?type=tcp&security=tls&sni=vpntrinhhg.pages.dev#";
        if (!tktData || !tktData.url || Date.now() > Number(tktData.exp || 0)) {
          const expSecCfg = (tktData && tktData.sec) || 30;
          const EXP_QR_NODES = ["⛔ Mã QR đã tự hủy", `⏳ Hết hạn sau ${expSecCfg}s`, "🔄 Hãy bấm Lấy QR mới", "📞 Zalo: 0917678211"];
          const rh = new Headers({
            ...CORS,
            "profile-title": "VPNTrinhHg",
            "Profile-Title": "VPNTrinhHg",
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Access-Control-Expose-Headers": "profile-title,Profile-Title,subscription-userinfo,Content-Disposition"
          });
          if (isBrowser) {
            rh.set("Content-Disposition", "inline");
            rh.set("Content-Type", isSingbox ? "application/json; charset=utf-8" : isClash ? "text/yaml; charset=utf-8" : "text/plain; charset=utf-8");
            const bodyContent = isSingbox ? makeSimpleSingbox(EXP_QR_NODES) : isClash ? makeSimpleYaml(EXP_QR_NODES) : b64e(EXP_QR_NODES.map(n => VP + encodeURIComponent(n)).join("\n"));
            return new Response(bodyContent, { status: 200, headers: rh });
          }
          if (isSingbox) {
            rh.set("Content-Disposition", 'attachment; filename="VPNTrinhHg"');
            rh.set("Content-Type", "application/json; charset=utf-8");
            return new Response(makeSimpleSingbox(EXP_QR_NODES), { status: 200, headers: rh });
          }
          if (isClash) {
            rh.set("Content-Disposition", 'attachment; filename="VPNTrinhHg.yaml"');
            rh.set("Content-Type", "text/yaml; charset=utf-8");
            return new Response(makeSimpleYaml(EXP_QR_NODES), { status: 200, headers: rh });
          }
          rh.set("Content-Disposition", 'attachment; filename="VPNTrinhHg"');
          rh.set("Content-Type", "text/plain; charset=utf-8");
          return new Response(b64e(EXP_QR_NODES.map(n => VP + encodeURIComponent(n)).join("\n")), { status: 200, headers: rh });
        }
        return Response.redirect(tktData.url, 302);
      }

      // ================================================================ SUBSCRIPTION /v1 -> /v8
      // v1 — 2026-11-06 20:15 (UTC+7) — Mở rộng xử lý Subscription /v1->/v8, hỗ trợ ?hg= và giữ nguyên cấu hình gốc cho Custom V7/V8
      if (p.match(/^\/v[1-8]/)) {
        const reqToken = getP(url, "top", "liki", "lidj", "kidj", "OwO", "token", "oos", "hg");
        const routeVer = (p.match(/^\/(v[1-8])/i) || [])[1]?.toLowerCase() || "v1";
        const ua = request.headers.get("User-Agent") || "";
        const SUB_UPDATE_INTERVAL_HOURS = "1";
        const isSingbox = /hiddify|sing-box|singbox|nekobox|nekoray|singbox-legacy|karing/i.test(ua);
        const isClash = !isSingbox && /clash|meta|stash|surfboard|flclash|mihomo|clashmeta/i.test(ua);
        const sbPinMode = detectSingboxPinMode(ua, url);
        const rh = new Headers({ ...CORS });
        rh.set("profile-title", "VPNTrinhHg");
        rh.set("profile-update-interval", SUB_UPDATE_INTERVAL_HOURS);
        rh.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        rh.set("Access-Control-Expose-Headers", "profile-title,profile-update-interval,subscription-userinfo,Content-Disposition");

        const VP = "vless://00000000-0000-0000-0000-000000000000@127.0.0.1:1?type=tcp&security=tls&sni=vpntrinhhg.pages.dev#";

        // C. Node ảo khi ĐƠN BỊ KHÓA hoặc HẾT HẠN (Admin khóa tay hoặc Cron quét 00h00)
        const LOCKED_NODES = ["⛔ Gói cước đã hết hạn", "🌐 Gia hạn tại: vpntrinhhg.pages.dev", "📞 Zalo hỗ trợ: 0917678211"];
        const LOCKED_B64 = b64e(LOCKED_NODES.map(n => VP + encodeURIComponent(n)).join("\n"));
        const LOCKED_YAML = makeSimpleYaml(LOCKED_NODES);
        const LOCKED_SB = makeSimpleSingbox(LOCKED_NODES);

        // D. Node ảo khi LINK BỊ XÓA khỏi Link Sub / Không tồn tại
        const DEAD_NODES = ["❌ Gói cước không tồn tại", "🌐 Mua hàng tại: vpntrinhhg.pages.dev", "📞 Zalo hỗ trợ: 0917678211"];
        const DEAD_B64 = b64e(DEAD_NODES.map(n => VP + encodeURIComponent(n)).join("\n"));
        const DEAD_YAML = makeSimpleYaml(DEAD_NODES);
        const DEAD_SB = makeSimpleSingbox(DEAD_NODES);

        // Gắn DUY NHẤT tham số expire (Tuyệt đối KHÔNG có upload, download, total)
        const isVpnClientSub = /clash|meta|stash|surfboard|flclash|mihomo|clashmeta|hiddify|sing-box|singbox|nekobox|nekoray|singbox-legacy|karing|shadowrocket|quantumult|surge|loon|v2ray|xray|streisand|subconverter/i.test(ua);
        const isBrowserSub = !isVpnClientSub && /mozilla|chrome|safari|firefox|edge|opera|msie|trident/i.test(ua);
        const intervalDirective = `#profile-update-interval: ${SUB_UPDATE_INTERVAL_HOURS}`;
        const respond = (b, fmt, expireSec = null) => {
          let payload = b;
          if (fmt === "yaml" && typeof payload === "string" && payload && !payload.startsWith("#profile-update-interval:")) {
            payload = `${intervalDirective}\n${payload}`;
          } else if (fmt === "b64" && typeof payload === "string" && payload) {
            const dec = decB64(payload);
            if (dec && !dec.startsWith("#profile-update-interval:")) {
              payload = b64e(`${intervalDirective}\n${dec}`);
            }
          }
          if (expireSec !== null && expireSec !== undefined && Number(expireSec) > 0) {
            rh.set("subscription-userinfo", `expire=${expireSec}`);
          }
          if (isBrowserSub) {
            rh.set("Content-Disposition", 'inline; filename="VPNTrinhHg' + (fmt === "yaml" ? ".yaml" : "") + '"');
            rh.set("Content-Type", fmt === "yaml" ? "text/yaml; charset=utf-8" : fmt === "singbox" ? "application/json; charset=utf-8" : "text/plain; charset=utf-8");
          } else if (fmt === "yaml") {
            rh.set("Content-Disposition", 'attachment; filename="VPNTrinhHg.yaml"');
            rh.set("Content-Type", "text/yaml; charset=utf-8");
          }
          else if (fmt === "singbox") {
            rh.set("Content-Disposition", 'attachment; filename="VPNTrinhHg"');
            rh.set("Content-Type", "application/json; charset=utf-8");
          }
          else {
            rh.set("Content-Disposition", 'attachment; filename="VPNTrinhHg"');
            rh.set("Content-Type", "text/plain; charset=utf-8");
          }
          return new Response(payload, { status: 200, headers: rh });
        };
        const getFmt = () => (isSingbox ? "singbox" : isClash ? "yaml" : "b64");
        const getDead = () => {
          const f = getFmt();
          return respond(f === "singbox" ? DEAD_SB : f === "yaml" ? DEAD_YAML : DEAD_B64, f, 0);
        };
        const getLocked = (expSec = 0) => {
          const f = getFmt();
          return respond(f === "singbox" ? LOCKED_SB : f === "yaml" ? LOCKED_YAML : LOCKED_B64, f, expSec);
        };
        if (!reqToken) return getDead();
        try {
          let routerObj = safeJson(await KV.get("GLOBAL_ROUTER"), {});
          if (!routerObj || typeof routerObj !== "object") routerObj = {};
          const mapping = routerObj[reqToken];
          if (!mapping) return getDead();

          const expRaw = String(mapping.expDate || "").trim();
          const isLife = !!mapping.isLife || isLifetime(expRaw);
          const dayStart = parseDmy(expRaw);
          const hasValidDate = dayStart > 0;
          const now = NOW();

          let isExpired = false;
          let expireSec = null;
          let hsdNodeTitle = "⏰ HSD: Chưa xác định";

          if (isLife) {
            isExpired = false;
            expireSec = 4102444800;
            hsdNodeTitle = "⏰ HSD: Vĩnh viễn";
          } else if (hasValidDate) {
            const lockTs = dayStart;
            expireSec = Math.floor((dayStart + 864e5 - 1000) / 1000);
            isExpired = now >= lockTs;
            hsdNodeTitle = `⏰ HSD: ${expRaw}`;
          } else {
            isExpired = false;
            expireSec = null;
            hsdNodeTitle = "⏰ HSD: Chưa xác định";
          }

          if (mapping.isLocked || isExpired) return getLocked(expireSec);

          const ACTIVE_INFO_NAMES = [hsdNodeTitle, "🌐 Website: vpntrinhhg.pages.dev", "📞 Zalo hỗ trợ: 0917678211"];
          let subsObj = safeJson(await KV.get("GLOBAL_SUBS"), {});
          if (!subsObj || typeof subsObj !== "object") subsObj = {};

          const recleanCachedNodeLines = (lines, mode = "") => {
            const seen = new Set();
            const lxCounters = {};
            const isLx = String(mode || "").toLowerCase() === "liangxin";
            const out = [];
            for (const line of (lines || [])) {
              const hi = line.lastIndexOf("#");
              if (hi < 0) {
                out.push(line);
                continue;
              }
              const basePart = line.slice(0, hi);
              const rawName = safeDecode(line.slice(hi + 1)).replace(/\s+\(\d+\)$/, "");
              const cleaned = isLx ? cleanLiangxinNode(rawName, lxCounters) : normalizeRegionFlags(rawName);
              let uniqueName = cleaned || rawName;
              if (seen.has(uniqueName)) {
                let suffix = 2;
                while (seen.has(`${uniqueName} (${suffix})`)) suffix++;
                uniqueName = `${uniqueName} (${suffix})`;
              }
              seen.add(uniqueName);
              out.push(basePart + "#" + encodeURIComponent(uniqueName));
            }
            return out;
          };

          const extractNodes = (cd) => {
            if (!cd || !cd.body_b64) return [];
            const dec = decB64(cd.body_b64);
            return dec.split(/\r?\n/).map(l => l.trim()).filter(l => l.includes("://") && !l.includes("127.0.0.1"));
          };

          const modeFromProv = (prov, u, proto = "") => {
            if (prov === "custom_v7" || proto === "v7") return "custom_v7";
            if (prov === "custom_v8" || proto === "v8") return "custom_v8";
            if (prov === "kt" || proto === "v3") return "kitty";
            if (prov === "lx" || proto === "v1") return "liangxin";
            if (prov === "dj" || proto === "v2") return "djjc";
            if (routeVer === "v7") return "custom_v7";
            if (routeVer === "v8") return "custom_v8";
            const m = detectUrlSourceMeta(u);
            if (m.provider === "custom_v7") return "custom_v7";
            if (m.provider === "custom_v8") return "custom_v8";
            if (m.provider === "kt") return "kitty";
            if (m.provider === "lx") return "liangxin";
            if (m.provider === "dj") return "djjc";
            return "liangxin";
          };

          // XỬ LÝ LINK COMBO TRỘN REAL-TIME (Hỗ trợ 2 & 3 nguồn)
          if (mapping.isCombo && Array.isArray(mapping.tokens) && mapping.tokens.length) {
            const comboTokens = mapping.tokens.filter(Boolean);
            const comboOrigUrls = Array.isArray(mapping.origUrls) ? mapping.origUrls : [];
            const comboProviders = Array.isArray(mapping.providers) ? mapping.providers : [];
            const provList = comboOrigUrls.map((u, idx) => comboProviders[idx] || detectUrlSourceMeta(u).provider);
            const cachedLegs = comboTokens.map(tok => subsObj[tok]);

            if (cachedLegs.every(cd => !cd)) {
              const fulfillCfg = safeJson(await KV.get("FULFILLMENT_CONFIG"), {});
              const pref = fulfillCfg.failover_pref || "lx";
              let pickIdx = 0;
              const prefIdx = provList.indexOf(pref);
              if (prefIdx >= 0 && comboOrigUrls[prefIdx]) pickIdx = prefIdx;
              const targetUrl = comboOrigUrls[pickIdx];
              const targetProv = provList[pickIdx];
              if (!targetUrl) return getDead();
              const fetched = await fetchUpstreamSub(targetUrl);
              if (!fetched.ok) return getDead();
              const rawText = fetched.rawText;
              const provName = modeFromProv(targetProv, targetUrl);
              const { newB64, yamlStr, singboxStr, error: procErr } = processB64(rawText, ACTIVE_INFO_NAMES, VP, provName, sbPinMode);
              if (procErr || (!newB64 && !yamlStr && !singboxStr)) return getDead();
              return isSingbox ? respond(singboxStr, "singbox", expireSec) : isClash ? respond(yamlStr, "yaml", expireSec) : respond(newB64, "b64", expireSec);
            }

            const combinedNodeLines = [];
            const seenComboNames = new Set();
            for (let legIdx = 0; legIdx < cachedLegs.length; legIdx++) {
              const cd = cachedLegs[legIdx];
              const legMode = modeFromProv(provList[legIdx], comboOrigUrls[legIdx] || "");
              const legLines = recleanCachedNodeLines(extractNodes(cd), legMode);
              for (const line of legLines) {
                const hi = line.lastIndexOf("#");
                const rawName = hi >= 0 ? safeDecode(line.slice(hi + 1)) : "Node";
                let uniqueName = rawName;
                if (seenComboNames.has(uniqueName)) {
                  let suffix = 2;
                  while (seenComboNames.has(`${rawName} (${suffix})`)) suffix++;
                  uniqueName = `${rawName} (${suffix})`;
                }
                seenComboNames.add(uniqueName);
                const basePart = hi >= 0 ? line.slice(0, hi) : line;
                combinedNodeLines.push(basePart + "#" + encodeURIComponent(uniqueName));
              }
            }

            if (!combinedNodeLines.length) return getDead();

            const normalizedComboLines = normalizeHy2UriLines(combinedNodeLines);
            const infoLines = ACTIVE_INFO_NAMES.map(n => VP + encodeURIComponent(n));
            const allLines = [...infoLines, ...normalizedComboLines];
            const comboB64 = encB64(allLines.join("\n"));

            const proxies = [];
            for (const line of normalizedComboLines) {
              const p = parseURI(line);
              if (p && p.server && p.name) proxies.push(p);
            }

            const pairSet = new Set(provList);
            let comboMode = "combo_lidj";
            if (pairSet.has("lx") && pairSet.has("kt") && pairSet.has("dj")) comboMode = "combo_all";
            else if (pairSet.has("lx") && pairSet.has("kt")) comboMode = "combo_liki";
            else if (pairSet.has("kt") && pairSet.has("dj")) comboMode = "combo_kidj";

            if (isSingbox) {
              const sbStr = buildSingboxFull(proxies, ACTIVE_INFO_NAMES, comboMode, sbPinMode);
              return respond(sbStr, "singbox", expireSec);
            }
            if (isClash) {
              const yStr = buildYaml(proxies, ACTIVE_INFO_NAMES, comboMode);
              return respond(yStr, "yaml", expireSec);
            }
            return respond(comboB64, "b64", expireSec);
          }

          // XỬ LÝ LINK ĐƠN (LIANGXIN, DJJC, KITTY HOẶC CUSTOM V7/V8)
          const originToken = mapping.origTok, origUrl = mapping.origUrl;
          let cd = subsObj[originToken];
          const singleMode = modeFromProv(mapping.provider, origUrl, mapping.protocol);
          const isCustomMode = (singleMode === "custom_v7" || singleMode === "custom_v8");

          const serveSingleCached = (entry) => {
            if (!entry) return null;
            const rawNodes = recleanCachedNodeLines(extractNodes(entry), singleMode);
            const normalizedRawNodes = normalizeHy2UriLines(rawNodes);
            const proxies = [];
            for (const line of normalizedRawNodes) {
              const p = parseURI(line);
              if (p && p.server && p.name) proxies.push(p);
            }
            if (isCustomMode) {
              if (isSingbox && entry.body_singbox && entry.body_singbox.length > 200) {
                const sbOut = patchCustomSingboxStr(entry.body_singbox, proxies, sbPinMode);
                return respond(sbOut, "singbox", expireSec);
              }
              if (isClash && entry.body_yaml && entry.body_yaml.length > 100) return respond(entry.body_yaml, "yaml", expireSec);
            }
            if (!normalizedRawNodes.length) return null;
            const infoLines = ACTIVE_INFO_NAMES.map(n => VP + encodeURIComponent(n));
            const allLines = [...infoLines, ...normalizedRawNodes];
            const singleB64 = encB64(allLines.join("\n"));

            if (!isSingbox && !isClash) {
              return respond(singleB64, "b64", expireSec);
            }

            if (isSingbox) {
              const sbStr = buildSingboxFull(proxies, ACTIVE_INFO_NAMES, singleMode, sbPinMode);
              return respond(sbStr, "singbox", expireSec);
            }
            if (isClash) {
              const yStr = buildYaml(proxies, ACTIVE_INFO_NAMES, singleMode);
              return respond(yStr, "yaml", expireSec);
            }
            return null;
          };

          const hitRes = serveSingleCached(cd);
          if (hitRes) return hitRes;

          if (!cd && origUrl) {
            const fetched = await fetchUpstreamSub(origUrl);
            if (fetched.ok) {
              const rawText = fetched.rawText, ui = fetched.userInfo;
              if (rawText && rawText.length >= 20) {
                const { newB64, yamlStr, singboxStr, error: procErr } = processB64(rawText, ACTIVE_INFO_NAMES, VP, singleMode, sbPinMode);
                if (!procErr && (newB64 || yamlStr || singboxStr)) {
                  cd = isCustomMode
                    ? {
                        body_b64: newB64,
                        body_yaml: yamlStr,
                        body_singbox: singboxStr,
                        info: ui
                      }
                    : {
                        body_b64: newB64,
                        info: ui
                      };
                  subsObj[originToken] = cd;
                  ctx.waitUntil(KV.put("GLOBAL_SUBS", JSON.stringify(subsObj)));
                  const freshRes = serveSingleCached(cd);
                  if (freshRes) return freshRes;
                }
              }
            }
          }
          return getDead();
        } catch (e) {
          console.error("Sub error:", e && e.message || e);
          return getDead();
        }
      }

      try {
        await getActivePkgs(KV);
      } catch (e) {
        console.error("getActivePkgs error:", e && e.message || e);
      }
      const admin = await isAdmin(request, env), internal = isInternal(request, env), log = mkLog();
      const need = (ok) => (ok ? null : J({ ok: false, error: "Unauthorized" }, 401));
      const pub = (o, st) => publicOrder(o, st.cms, st.links, getMe(url, env, st.cms).field);

      // ================================================================ PUBLIC (khách)
      if (p === "/api/public/config" && m === "GET") {
        const cms = safeJson(await KV.get("ALL_CMS"), {}), s = cms.settings || {};
        let g = safeJson(await KV.get("GUIDES"), null);
        if (!g || !Object.keys(g).length) {
          g = {};
          for (const k of ["android", "windows", "macos", "ios"]) if (typeof cms[k] === "string" && cms[k]) g[k] = cms[k];
        }

        const sec1 = getSlotSecurityConfig(s, 1);
        const sec2 = getSlotSecurityConfig(s, 2);
        const sec3 = getSlotSecurityConfig(s, 3);
        const lock = [sec1.lock, sec2.lock, sec3.lock];
        const verify = [sec1.verify, sec2.verify, sec3.verify];
        const emailVerifyTtlSeconds = s.emailVerifyTtlSeconds !== undefined ? Math.max(1, parseInt(s.emailVerifyTtlSeconds) || 259200) : ((parseInt(s.emailVerifyTtlHours) || 72) * 3600);
        const emailVerifyTtlHours = Math.round(emailVerifyTtlSeconds / 3600);

        const httpOnly = (v) => (/^https?:\/\//i.test(String(v || "")) ? String(v) : "");
        const dock = Array.isArray(s.dock) ? s.dock.filter((d) => d && (httpOnly(d.img) || d.icon)).map((d) => ({
          name: String(d.name || "").slice(0, 40),
          img: httpOnly(d.img),
          url: httpOnly(d.url),
          icon: d.icon || "",
          bg: d.bg || ""
        })) : [];

        // Trả về danh sách gói động, FAQ, cấu hình routes động, footer và headerDrawer đã lưu trong KV
        const dynamicPkgs = safeJson(await KV.get("ALL_PACKAGES"), null);
        const noticesStore = await loadNoticesStore(KV);
        const publicNotices = arr(noticesStore.system).filter((n) => n && n.hidden !== true);
        const dynamicFaqs = Array.isArray(cms.faqs) && cms.faqs.length ? cms.faqs : null;
        const qrExpireSeconds = Math.max(5, Math.min(3600, Number(s.qrExpireSeconds) || 30));
        const routes = s.routes || null;
        const footer = cms.footer || null;
        const headerDrawer = s.headerDrawer || null;
        const couponEnabled = s.couponEnabled !== false;
        const coupons = Array.isArray(cms.coupons) ? cms.coupons.filter(c => c && c.enabled !== false) : [];
        const flashSale = (cms.sales && cms.sales.campaign) || s.flashSale || null;
        const giftRules = Array.isArray(cms.giftRules) ? cms.giftRules.filter(r => r && r.enabled !== false) : [];
        return J({
          ok: true,
          isTest: (await KV.get("TEST_MODE_ACTIVE")) === "1",
          guides: g,
          notices: publicNotices,
          lock,
          verify,
          emailVerifyTtlHours,
          dock: dock.length ? dock : null,
          packages: dynamicPkgs,
          faqs: dynamicFaqs,
          qrExpireSeconds,
          routes,
          footer,
          headerDrawer,
          couponEnabled,
          coupons,
          flashSale,
          giftRules,
          pkgRates: s.pkgRates || s.rates || null,
          oneClickImportEnabled: s.oneClickImportEnabled !== false,
          collapseSubSlots: s.collapseSubSlots === true,
          collapsedSubSlotList: getCollapsedSubSlotList(s)
        });
      }

      // Endpoint xác minh email mua hàng khi bật Kiểm tra trên ô Link Sub
      if (p === "/api/public/verify_email" && m === "POST") {
        const b = await body();
        const oid = normId(b.orderId);
        const idx = Number(b.infoIndex);
        const emailInp = String(b.email || "").trim().toLowerCase();
        if (!oid || !/^DH[A-Z0-9]{6,20}$/i.test(oid) || ![1, 2, 3].includes(idx)) {
          return J({
            ok: false,
            errorCode: "ERR_INVALID_ORDER_OR_SLOT",
            error: "Thông tin đơn hàng hoặc vị trí Link Sub không hợp lệ"
          }, 400);
        }
        if (!emailInp || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInp)) {
          return J({
            ok: false,
            errorCode: "ERR_INVALID_EMAIL",
            error: "Vui lòng nhập đúng định dạng email đã dùng khi mua đơn hàng"
          }, 400);
        }
        const sb = getSupabase(env, reqIsTest);
        if (!sb) return J({ ok: false, errorCode: "ERR_DB_UNAVAILABLE", error: "Lỗi kết nối cơ sở dữ liệu đơn hàng" }, 503);
        let o = null;
        try {
          o = await sb.getOrder(oid);
        } catch (e) {
          return J({
            ok: false,
            errorCode: "ERR_DB_ERROR",
            error: "Không thể truy vấn đơn hàng lúc này, vui lòng thử lại!"
          }, 503);
        }
        if (!o) return J({ ok: false, errorCode: "ERR_ORDER_NOT_FOUND", error: "Không tìm thấy đơn hàng" }, 404);
        const ordEmail = String(o.email || "").trim().toLowerCase();
        if (!ordEmail || ordEmail !== emailInp) {
          return J({
            ok: false,
            errorCode: "ERR_EMAIL_MISMATCH",
            error: "Email không khớp với đơn hàng này. Vui lòng kiểm tra lại!"
          }, 403);
        }
        const cms = safeJson(await KV.get("ALL_CMS"), {});
        const s = (cms && cms.settings) || {};
        const ttlSeconds = s.emailVerifyTtlSeconds !== undefined ? Math.max(1, parseInt(s.emailVerifyTtlSeconds) || 259200) : ((parseInt(s.emailVerifyTtlHours) || 72) * 3600);
        const token = hex(32);
        const expiresAt = Date.now() + ttlSeconds * 1000;
        await KV.put(`EMAIL_VERIFY_${oid}_${idx}_${token}`, JSON.stringify({ orderId: oid, infoIndex: idx, exp: expiresAt }), { expirationTtl: Math.max(60, ttlSeconds) });

        return J({
          ok: true,
          token,
          expiresAt,
          ttlSeconds,
          ttlHours: Math.round(ttlSeconds / 3600)
        });
      }

      // Endpoint cấp Link Sub thật cho thao tác Copy (Kiểm tra Khóa > Quyền đơn > Xác minh Email trên Server)
      if (p === "/api/public/sub_link" && m === "POST") {
        const b = await body();
        const auth = await authorizeSubLinkAccess(KV, env, url, request, reqIsTest, b.orderId, b.infoIndex, b.verifyToken);
        if (!auth.ok) {
          return J({
            ok: false,
            code: auth.code,
            errorCode: auth.errorCode || (auth.code ? "ERR_" + auth.code : undefined),
            needEmailVerify: !!auth.needEmailVerify,
            error: auth.error
          }, auth.status || 403);
        }
        return J({ ok: true, url: auth.url });
      }

      // Endpoint tạo Vé QR tạm thời (Tự hủy sau qrExpireSeconds giây; kiểm tra quyền trên Server theo orderId + infoIndex)
      if (p === "/api/public/qr_ticket" && m === "POST") {
        const b = await body();
        let targetUrl = "";
        let cms = null;

        if (b.orderId && b.infoIndex !== undefined) {
          const auth = await authorizeSubLinkAccess(KV, env, url, request, reqIsTest, b.orderId, b.infoIndex, b.verifyToken);
          if (!auth.ok) {
            return J({
              ok: false,
              code: auth.code,
              errorCode: auth.errorCode || (auth.code ? "ERR_" + auth.code : undefined),
              needEmailVerify: !!auth.needEmailVerify,
              error: auth.error
            }, auth.status || 403);
          }
          targetUrl = auth.url;
          cms = auth.cms;
        } else {
          targetUrl = String(b.url || "").trim();
          let allowedQrHost = false;
          try {
            const qHost = new URL(targetUrl).hostname.toLowerCase();
            const allowedHosts = new Set([url.hostname.toLowerCase()]);
            for (const pd of Object.values(PDS)) {
              try {
                allowedHosts.add(new URL(pd).hostname.toLowerCase());
              } catch {}
            }
            if (env.PUBLIC_WORKER_URL) {
              try {
                allowedHosts.add(new URL(env.PUBLIC_WORKER_URL).hostname.toLowerCase());
              } catch {}
            }
            allowedQrHost = allowedHosts.has(qHost) || qHost.endsWith(".pages.dev") || qHost.endsWith(".workers.dev");
          } catch {}
          if (!/^https?:\/\//i.test(targetUrl) || targetUrl.includes("••••") || !allowedQrHost) {
            return J({ ok: false, errorCode: "ERR_INVALID_LINK", error: "Link không hợp lệ" }, 400);
          }
          cms = safeJson(await KV.get("ALL_CMS"), {});
        }

        const sec = Math.max(5, Math.min(3600, Number(cms?.settings?.qrExpireSeconds) || 30));
        const ticket = hex(16);
        const exp = Date.now() + sec * 1000;
        await KV.put("QR_TKT_" + ticket, JSON.stringify({ url: targetUrl, exp, sec }), { expirationTtl: Math.max(60, sec + 30) });
        const workerBase = (env.PUBLIC_WORKER_URL || url.origin).replace(/\/$/, "");
        return J({
          ok: true,
          ticket,
          qrUrl: `${workerBase}/qr/${ticket}#VPNTrinhHg`,
          expireSeconds: sec,
          exp
        });
      }

      // Endpoint hủy vé QR ngay lập tức khi đóng x modal
      if (p === "/api/public/qr_cancel" && m === "POST") {
        const b = await body();
        const ticket = String(b.ticket || "").trim();
        if (ticket) await KV.delete("QR_TKT_" + ticket);
        return J({ ok: true });
      }

      // Endpoint quản lý Giá gói cho Admin (GET và POST)
      if (p === "/api/packages") {
        if (m === "GET") {
          const pkgs = safeJson(await KV.get("ALL_PACKAGES"), null);
          const cms = safeJson(await KV.get("ALL_CMS"), {});
          const s = cms.settings || {};
          const rawCoupons = Array.isArray(cms.coupons) ? cms.coupons : [];
          const rawGiftRules = Array.isArray(cms.giftRules) ? cms.giftRules : [];
          return J({
            ok: true,
            packages: pkgs,
            couponEnabled: s.couponEnabled !== false,
            coupons: admin ? rawCoupons : rawCoupons.filter(c => c && c.enabled !== false),
            flashSale: (cms.sales && cms.sales.campaign) || s.flashSale || null,
            giftRules: admin ? rawGiftRules : rawGiftRules.filter(r => r && r.enabled !== false)
          });
        }
        if (m === "POST") {
          const bad = need(admin);
          if (bad) return bad;
          const b = await body();
          const list = (Array.isArray(b.packages) ? b.packages : []).map(p => {
            if (!p || typeof p !== "object") return p;
            const { original_vnd, original_cny, original_usd, ...clean } = p;
            return clean;
          });
          await KV.put("ALL_PACKAGES", JSON.stringify(list));
          CACHED_PKGS = null; // Xóa cache in-memory
          await getActivePkgs(KV); // Cập nhật ngay lập tức vào DYNAMIC_PKGS

          // Đồng bộ lưu couponEnabled, flashSale, coupons & giftRules vào ALL_CMS
          const cms = safeJson(await KV.get("ALL_CMS"), {});
          cms.settings = cms.settings || {};
          if (b.couponEnabled !== undefined) cms.settings.couponEnabled = !!b.couponEnabled;
          if (b.flashSale !== undefined) {
            cms.sales = cms.sales || {};
            cms.sales.campaign = b.flashSale;
            cms.settings.flashSale = b.flashSale;
          }
          if (Array.isArray(b.coupons)) cms.coupons = b.coupons;
          if (b.giftRules !== undefined) {
            // Validate chống 2 quy tắc quà tặng cùng active trên 1 package
            const gList = Array.isArray(b.giftRules) ? b.giftRules : [];
            const activePkgMap = new Map();
            for (const r of gList) {
              if (!r || r.enabled === false) continue;
              for (const pid of (r.packageIds || [])) {
                if (activePkgMap.has(pid)) {
                  return J({
                    ok: false,
                    error: `Gói ${pid} đang bị áp dụng bởi nhiều hơn 1 quy tắc quà tặng đang hoạt động!`
                  }, 400);
                }
                activePkgMap.set(pid, r.id || r.name);
              }
            }
            cms.giftRules = gList;
          }
          await KV.put("ALL_CMS", JSON.stringify(cms));

          log("ok", "admin", "Lưu cấu hình Giá gói, Sale & Quà tặng", `${list.length} gói cước`);
          await flushLog(KV, log);
          return J({ ok: true, count: list.length });
        }
      }
      // Endpoint quản lý Cấu hình Mapping & Chính sách Failover Fulfillment
      if (p === "/api/admin/fulfillment_config") {
        if (m === "GET") {
          const bad = need(admin);
          if (bad) return bad;
          const cfg = safeJson(await KV.get("FULFILLMENT_CONFIG"), { mapping: {}, failover_pref: "lx" });
          return J({ ok: true, config: cfg });
        }
        if (m === "POST") {
          const bad = need(admin);
          if (bad) return bad;
          const b = await body();
          await KV.put("FULFILLMENT_CONFIG", JSON.stringify(b.config || {}));
          log("ok", "admin", "Lưu cấu hình", "Fulfillment Mapping & Failover Policy");
          await flushLog(KV, log);
          return J({ ok: true });
        }
      }

      if (p === "/api/public/translations" && m === "GET") {
        const t = await KV.get("translations", { cacheTtl: 60 });
        return RAW(t || '{"version":"","en":{},"zh":{}}');
      }
      // v3 — 2026-11-08 22:30 (UTC+7) — Phân biệt rõ tra cứu Portal (DH-only, 1 đơn duy nhất) và tra cứu lịch sử Email ở Checkout (không lộ Link Sub thật)
      if (p === "/api/public/lookup" && m === "POST") {
        const isTestReq = reqIsTest;
        const b = await body();
        const rawQ = String(b.q || "").trim();
        const mode = String(b.mode || "").trim().toLowerCase();
        const isEmailQuery = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawQ);
        const qOrderId = normId(rawQ);
        const isPortalMode = mode === "portal" || !isEmailQuery;

        if (mode === "portal" && (isEmailQuery || !/^DH[A-Z0-9]{6,20}$/i.test(qOrderId))) {
          return J({
            ok: false,
            found: false,
            errorCode: "ERR_INVALID_ORDER_ID",
            error: "invalid_order_id",
            message: "Vui lòng nhập Mã đơn hàng hợp lệ (bắt đầu bằng DH...) để mở Cổng Đơn Hàng."
          }, 400);
        }

        const sb = env ? getSupabase(env, isTestReq) : null;
        if (!sb) {
          return J({
            ok: false,
            errorCode: "ERR_DB_UNAVAILABLE",
            error: "Chưa cấu hình kết nối cơ sở dữ liệu đơn hàng (Supabase)"
          }, 503);
        }

        // 1. Xác định Web và trường schema tương ứng (Web 1 -> info1, Web 2 -> info2, Web 3 -> info3)
        const [cms, rawLinks, tb] = await Promise.all([safeJson(await KV.get("ALL_CMS"), {}), safeJson(await KV.get("ALL_LINKS"), []), loadTombs(KV)]);
        const links = arr(rawLinks);
        const stMini = {
          cms: cms && typeof cms === "object" && !Array.isArray(cms) ? cms : {},
          links
        };
        const me = getMe(url, env, stMini.cms, request);
        const schemaField = me.field;

        // Nhánh A: Tra cứu Portal theo Mã đơn hàng DH (Chỉ truy vấn đúng 1 đơn, không kéo lịch sử email)
        if (isPortalMode) {
          if (!/^DH[A-Z0-9]{6,20}$/i.test(qOrderId)) {
            return J({ ok: false, found: false, errorCode: "ERR_ORDER_NOT_FOUND", error: "not_found", schemaField }, 404);
          }
          let singleOrd = null, finalIsTest = isTestReq;
          try {
            singleOrd = await sb.getOrder(qOrderId);
            if (!singleOrd) {
              const sbAlt = env ? getSupabase(env, !isTestReq) : null;
              if (sbAlt) {
                const altOrd = await sbAlt.getOrder(qOrderId);
                if (altOrd) {
                  singleOrd = altOrd;
                  finalIsTest = !isTestReq;
                }
              }
            }
          } catch (err) {
            return J({
              ok: false,
              errorCode: "ERR_DB_ERROR",
              error: "Lỗi kết nối cơ sở dữ liệu tra cứu: " + (err.message || String(err))
            }, 503);
          }
          if (!singleOrd) {
            return J({ ok: false, found: false, errorCode: "ERR_ORDER_NOT_FOUND", error: "not_found", schemaField }, 404);
          }
          const noticesStore = await loadNoticesStore(KV);
          const ordKey = normId(singleOrd.id);
          const nowLookup = Date.now();
          const orderNotices = Array.isArray(noticesStore.orders[ordKey])
            ? noticesStore.orders[ordKey].filter((it) => it && (nowLookup - (Number(it.ts) || 0) <= ORDER_NOTICE_TTL_MS))
            : [];
          return J({
            ok: true,
            found: true,
            isTest: !!finalIsTest,
            order: {
              ...pub(singleOrd, stMini),
              orderNotices,
              schemaField,
              isTest: !!finalIsTest
            },
            orderNotices,
            schemaField
          });
        }

        // Nhánh B: Tra cứu lịch sử theo Email tại Checkout (Không trả Link Sub thật)
        let matchedOrders = [];
        let o = null;

        try {
          const emQuery = rawQ.toLowerCase().trim();
          const resOrders = await sb.getOrdersByEmail(emQuery, 100);
          matchedOrders = Array.isArray(resOrders) ? resOrders : [];
          matchedOrders = matchedOrders.filter(ord => ord && String(ord.email || "").toLowerCase() === emQuery);
          matchedOrders.sort((a, b) => (b.createdTs || 0) - (a.createdTs || 0));
          o = matchedOrders.find(ord => normStatus(ord.status) === "success") || matchedOrders[0] || null;
        } catch (err) {
          return J({
            ok: false,
            errorCode: "ERR_DB_ERROR",
            error: "Lỗi kết nối cơ sở dữ liệu tra cứu: " + (err.message || String(err))
          }, 503);
        }

        if (!o) {
          return J({
            ok: true,
            found: false,
            order: null,
            existingLinks: [],
            linkScenario: "none",
            schemaField,
            activeOrdersCount: 0,
            totalOrdersCount: 0
          }, 200);
        }

        // 2. Chuẩn hóa Set tra cứu tombstone theo đúng schema (hỗ trợ cả t.id, t.url hoặc chuỗi ID)
        const tombSet = new Set();
        for (const t of tb) {
          if (!t) continue;
          if (typeof t === "string") tombSet.add(t);
          else {
            if (t.id) tombSet.add(t.id);
            if (t.url) tombSet.add(t.url);
          }
        }
        const isTombId = (idOrUrl) => idOrUrl ? tombSet.has(idOrUrl) : false;

        // 3. Lọc danh sách đơn thành công của email từ matchedOrders
        const em = String(o.email || rawQ).toLowerCase();
        const userOrders = matchedOrders.filter(ord => {
          if (!ord || String(ord.email || "").toLowerCase() !== em) return false;
          return normStatus(ord.status) === "success";
        });

        // 4. Xác định các đơn còn hạn (chuẩn hóa mốc đầu ngày 00:00:00 UTC+7 để so khớp chính xác với parseDmy)
        const now = NOW();
        const todayStart = day0(now);
        const isOrderActive = (ord) => {
          if (!ord || normStatus(ord.status) !== "success") return false;
          if (!ord.expDate) return false;
          if (isLifetime(ord.expDate)) return true;
          const expT = parseDmy(ord.expDate);
          return !!expT && expT >= todayStart;
        };
        const activeOrders = userOrders.filter(isOrderActive);

        // 5. CHỈ ĐỌC ĐƠN ĐANG HOẠT ĐỘNG VÀ ĐÚNG TRƯỜNG INFO CỦA WEB NÀY (schemaField), KHÔNG FALLBACK SANG WEB KHÁC
        const existingLinks = [];
        const seenMasked = new Set();
        let hasTombstonedLink = false;

        for (const ord of activeOrders) {
          const lk = String(ord[schemaField] || "").trim();
          if (lk && !seenMasked.has(lk)) {
            seenMasked.add(lk);
            const foundRec = links.find(l => l && (l.masked === lk || l.id === lk));
            const isTomb = isTombId(lk) || (foundRec && isTombId(foundRec.id));
            if (isTomb) {
              hasTombstonedLink = true;
              continue;
            }
            const ordActive = true;
            let isLocked = false;
            let linkStatus = "active";
            if (foundRec) {
              isLocked = !!(foundRec.isLocked || isLockOrig(foundRec.orig) || (!isLifetime(ord.expDate) && parseDmy(ord.expDate) ? parseDmy(ord.expDate) < todayStart : false));
              linkStatus = isLocked ? "locked" : "active";
            } else {
              linkStatus = "unverified";
              isLocked = !ordActive;
            }
            hydrateOrderPkg(ord);
            existingLinks.push({
              url: `ORDER_REF:${ord.id}`,
              orderRef: ord.id,
              orderId: ord.id,
              pkgName: ord.pkgName || ord.pkg || "",
              expDate: ord.expDate || "",
              status: isLocked ? "locked" : "active",
              linkStatus
            });
          }
        }

        // 6. Quyết định linkScenario dựa trên số đơn còn hạn & lịch sử đơn
        let linkScenario = "none";
        if (userOrders.length === 0) {
          linkScenario = "none";
        } else if (activeOrders.length >= 2) {
          linkScenario = "multi_active";
        } else if (activeOrders.length === 1) {
          linkScenario = "single_link";
        } else {
          if (hasTombstonedLink && existingLinks.length === 0) {
            linkScenario = "deleted_links";
          } else {
            linkScenario = "expired";
          }
        }

        if (matchedOrders.length > 0) {
          const primaryOrder = (existingLinks.length > 0 && matchedOrders.find(x => normId(x.id) === normId(existingLinks[0].orderId))) || matchedOrders.find(ord => normStatus(ord.status) === "success" && isOrderActive(ord) && (ord[schemaField] || (schemaField === "info1" ? (ord.info || ord.link) : ""))) || matchedOrders.find(ord => normStatus(ord.status) === "success" && (ord[schemaField] || (schemaField === "info1" ? (ord.info || ord.link) : "")));
          if (primaryOrder) o = primaryOrder;
        }

        return J({
          ok: true,
          found: true,
          isTest: !!isTestReq,
          order: { ...pub(o, stMini), schemaField, isTest: !!isTestReq },
          existingLinks,
          linkScenario,
          schemaField,
          activeOrdersCount: activeOrders.length,
          totalOrdersCount: userOrders.length
        });
      }
      if (p === "/api/public/order" && m === "POST") {
        const isTestReq = reqIsTest;
        const b = await body(), id = normId(b.id), pk = PKGS[b.pkgId], qty = Math.max(1, Math.min(120, parseInt(b.qty) || 1));
        if (!/^DH[A-Z0-9]{10}$/.test(id) || !pk || pk.old) return J({ ok: false, errorCode: "ERR_INVALID_ORDER_DATA", error: "Dữ liệu đơn hàng không hợp lệ" }, 400);
        const st = await loadAll(KV, env, isTestReq), now = NOW();
        if (!st.sbOk) {
          log("error", "order", `Không thể tải dữ liệu Supabase (${isTestReq ? "ALL_ORDERS_TEST" : "ALL_ORDERS"}) khi tạo đơn`, `${id}: ${st.sbError || "Supabase unavailable"}`, id);
          await flushLog(KV, log);
          return J({
            ok: false,
            errorCode: "ERR_DB_UNAVAILABLE",
            error: "Hệ thống cơ sở dữ liệu đơn hàng đang bận hoặc lỗi kết nối. Vui lòng thử lại!"
          }, 503);
        }
        const dup = st.orders.find((o) => o && normId(o.id) === id);
        if (dup) return J({ ok: true, order: pub(dup, st), existed: true });
        // v1 — 2026-11-06 20:35 (UTC+7) — Đồng bộ day0(now), liên kết renewSrc khi KEEP_EXISTING, đồng bộ fs.scope, làm tròn 1,000đ và maxDiscount
        let email = String(b.email || "").trim(), zalo = String(b.zalo || "").trim();
        let renewSrc = b.renewOf ? st.orders.find((x) => x && normId(x.id) === normId(b.renewOf) && normStatus(x.status) === "success") : null;
        if (renewSrc) {
          if (!email && renewSrc.email) email = renewSrc.email;
          if (!zalo && renewSrc.zalo) zalo = renewSrc.zalo;
        }
        if (!email && !zalo) return J({ ok: false, errorCode: "ERR_CONTACT_REQUIRED", error: "Cần ít nhất Email hoặc Zalo" }, 400);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return J({ ok: false, errorCode: "ERR_INVALID_EMAIL", error: "Email không hợp lệ" }, 400);
        const method = String(b.method || "Ngân hàng VN"), bank = isBankMethod(method);

        // Xác định web và trường schema tương ứng của web này
        const me = getMe(url, env, st.cms, request);
        const f = me.field;

        // Tra cứu tất cả link sub hiện hữu của email này trong đúng ô schema của web này
        const emLower = email.toLowerCase();
        const existingSubLinks = [];
        const seenUrls = new Set();
        if (emLower) {
          for (const ord of st.orders) {
            if (!ord || String(ord.email || "").toLowerCase() !== emLower) continue;
            if (normStatus(ord.status) !== "success") continue;
            const lk = String(ord[f] || "").trim();
            if (lk && !seenUrls.has(lk)) {
              seenUrls.add(lk);
              existingSubLinks.push({ url: lk, orderId: ord.id });
            }
          }
        }

        // XÁC THỰC BẮT BUỘC VÒNG ĐỜI LINK SUB TRÊN SERVER (CHỈ DÙNG TRƯỜNG f CỦA WEB NÀY)
        let subLinkDecision = String(b.subLinkDecision || "").trim();
        let targetLink = String(b.targetLink || "").trim();

        // Hỗ trợ giải mã tham chiếu ORDER_REF:<orderId> sang URL Link Sub thật trên Server
        if (targetLink.startsWith("ORDER_REF:")) {
          const refOid = normId(targetLink.slice(10));
          const refOrd = st.orders.find(x => x && normId(x.id) === refOid && String(x.email || "").toLowerCase() === emLower);
          targetLink = refOrd ? String(refOrd[f] || "").trim() : "";
        }

        // Lọc các đơn thực sự còn hạn hoạt động của email này (HSD hợp lệ hoặc vĩnh viễn, loại trừ đơn thiếu/hỏng HSD)
        const today0 = day0(now);
        const activeUserOrders = st.orders.filter(x => x && normStatus(x.status) === "success" && String(x.email || "").toLowerCase() === emLower && x.expDate && (isLifetime(x.expDate) || (parseDmy(x.expDate) > 0 && parseDmy(x.expDate) >= today0)));

        const isLegitRenew = !!(b.renewOf && renewSrc && normStatus(renewSrc.status) === "success" && String(renewSrc.email || "").toLowerCase() === emLower && renewSrc.expDate && !isLifetime(renewSrc.expDate));

        if (!isLegitRenew) {
          renewSrc = null;
        }

        if (isLegitRenew && renewSrc) {
          // Gia hạn thực sự bắt đầu từ nút gia hạn portal -> 100% giữ link cũ đích danh của web này
          subLinkDecision = "KEEP_EXISTING";
          targetLink = String(renewSrc[f] || "").trim();
        } else if (activeUserOrders.length >= 2) {
          // Email có >= 2 đơn hoạt động -> Tự động cấp link mới độc lập
          subLinkDecision = "CREATE_NEW";
          targetLink = "";
        } else if (activeUserOrders.length === 1) {
          const singleActiveOrd = activeUserOrders[0];
          const candidateLink = String(singleActiveOrd[f] || "").trim();
          if (candidateLink) {
            const rawDecision = String(b.subLinkDecision || "").trim();
            if (rawDecision !== "KEEP_EXISTING" && rawDecision !== "CREATE_NEW") {
              return J({
                ok: false,
                errorCode: "ERR_SUBLINK_DECISION_REQUIRED",
                error: "Vui lòng chọn phương án Link Sub (Giữ link cũ hoặc Cấp link mới) trước khi tạo đơn."
              }, 400);
            }
            if (rawDecision === "CREATE_NEW") {
              subLinkDecision = "CREATE_NEW";
              targetLink = "";
            } else {
              // Khách chủ động chọn KEEP_EXISTING: chỉ giữ link cũ, KHÔNG biến thành đơn gia hạn và KHÔNG gắn renewSrc
              subLinkDecision = "KEEP_EXISTING";
              targetLink = candidateLink;
            }
          } else {
            // Web này chưa có link trong đơn (1 phương án duy nhất) -> Tự động cấp link mới riêng
            subLinkDecision = "CREATE_NEW";
            targetLink = "";
          }
        } else {
          // Không có đơn hoạt động -> Tự động cấp link mới
          subLinkDecision = "CREATE_NEW";
          targetLink = "";
        }
        const isRenew = isLegitRenew;

        // Snapshot Gift Rule đang có hiệu lực (quy định số ngày tặng trên một đơn vị gói)
        const giftRules = Array.isArray(st.cms?.giftRules) ? st.cms.giftRules : [];
        const activeGift = getActiveGiftRule(giftRules, b.pkgId, now);
        let bonusDaysPerUnit = 0;

        if (activeGift && pk.m !== 0 && pk.time !== "lifetime") {
          bonusDaysPerUnit = Number(activeGift.bonusDays) || 0;
        } else if (pk.m !== 0 && pk.time !== "lifetime") {
          bonusDaysPerUnit = Number(pk.bonus_days || pk.bonusDays || 0);
        }

        const totalBonusDays = bonusDaysPerUnit * qty;
        const baseDays = pk.m === 0 ? 0 : (pk.m === 12 ? 365 : 30 * pk.m) * qty;
        const totalDays = baseDays > 0 ? (baseDays + totalBonusDays) : (pk.m === 0 ? "" : totalBonusDays);

        // TÍNH TOÁN GIÁ TIỀN AUTHORITATIVE PHÍA SERVER (ĐỒNG BỘ 100% VỚI FRONTEND: VND MIN 2.000đ, CNY MIN ¥0.5)
        let baseVnd = pk.vnd * qty;
        let finalVnd = baseVnd;
        let finalCny = Math.round(Number(pk.cny || 0) * qty * 100) / 100;
        let appliedCouponCode = "";
        let discountVnd = 0;
        let discountCny = 0;

        // 1. Áp dụng Flash Sale nếu có hiệu lực và khớp phạm vi gói (all, monthly/cycle, data/usage, pkg, time) - UTC+7
        const fs = (st.cms && st.cms.sales && st.cms.sales.campaign) || (st.cms && st.cms.settings && st.cms.settings.flashSale);
        let flashSalePct = 0;
        if (fs && fs.enabled && Number(fs.discountPercent) > 0) {
          const fsStart = parseVnBoundary(fs.startDate, false);
          const fsEnd = parseVnBoundary(fs.endDate, true);
          if (now >= fsStart && now <= fsEnd && matchesFlashSaleScope(fs, pk, b.pkgId)) {
            flashSalePct = Math.min(90, Math.max(1, Number(fs.discountPercent)));
            const unitDiscountedVnd = Math.max(2000, Math.round(Number(pk.vnd || 0) * (100 - flashSalePct) / 100));
            finalVnd = unitDiscountedVnd * qty;
            const rawCny = Number(pk.cny || 0);
            const unitDiscountedCny = rawCny > 0 ? Math.max(0.5, Math.round(rawCny * (100 - flashSalePct) / 10) / 10) : 0;
            finalCny = Math.round(unitDiscountedCny * qty * 100) / 100;
          }
        }

        // 2. Xác thực và áp dụng mã giảm giá Coupon từ ALL_CMS phía Server - chuẩn múi giờ UTC+7
        const rawCode = String(b.couponCode || b.coupon || "").trim().toUpperCase();
        const couponsList = Array.isArray(st.cms?.coupons) ? st.cms.coupons : [];
        if (rawCode && st.cms?.settings?.couponEnabled !== false) {
          const foundC = couponsList.find(c => c && String(c.code).trim().toUpperCase() === rawCode && c.enabled !== false);
          if (foundC) {
            const cEnd = parseVnBoundary(foundC.endDate || foundC.expiry, true);
            const cStart = parseVnBoundary(foundC.startDate, false);
            const minSpend = Number(foundC.minSpend || foundC.minOrder) || 0;
            const maxUsage = Number(foundC.maxUsage || foundC.usageLimit) || 0;
            const curUsage = Number(foundC.usedCount) || 0;

            if (now >= cStart && now <= cEnd && finalVnd >= minSpend && (maxUsage === 0 || curUsage < maxUsage)) {
              appliedCouponCode = foundC.code;
              if (foundC.type === "percent") {
                discountVnd = Math.round(finalVnd * (Number(foundC.value) || 0) / 100);
              } else {
                discountVnd = Math.round(Number(foundC.value) || 0);
              }
              if (Number(foundC.maxDiscount) > 0 && discountVnd > Number(foundC.maxDiscount)) {
                discountVnd = Number(foundC.maxDiscount);
              }
              if (discountVnd > finalVnd - 2000) {
                discountVnd = Math.max(0, finalVnd - 2000);
              }
              finalVnd = Math.max(2000, finalVnd - discountVnd);

              // Quy đổi & áp dụng coupon cho cổng thanh toán CNY (Alipay / Weixin) đồng bộ với frontend
              if (finalCny > 0) {
                const vndCnyRate = Math.max(100, Number(st.cms?.settings?.pkgRates?.vndCny || st.cms?.settings?.rates?.vndCny || st.cms?.settings?.cnyRate) || 4000);
                if (foundC.type === "percent") {
                  discountCny = Math.round((finalCny * (Number(foundC.value) || 0) / 100) * 100) / 100;
                  if (Number(foundC.maxDiscount) > 0) {
                    const maxDiscCny = Math.round((Number(foundC.maxDiscount) / vndCnyRate) * 100) / 100;
                    if (discountCny > maxDiscCny) discountCny = maxDiscCny;
                  }
                } else {
                  const cappedFixedVnd = Number(foundC.maxDiscount) > 0 ? Math.min(Number(foundC.value) || 0, Number(foundC.maxDiscount)) : (Number(foundC.value) || 0);
                  discountCny = Math.round((cappedFixedVnd / vndCnyRate) * 100) / 100;
                }
                if (discountCny > finalCny - 0.5) {
                  discountCny = Math.max(0, Math.round((finalCny - 0.5) * 100) / 100);
                }
                finalCny = Math.max(0.5, Math.round((finalCny - discountCny) * 100) / 100);
              }

              // Ghi nhận số lượt dùng coupon
              foundC.usedCount = curUsage + 1;
              ctx.waitUntil(KV.put("ALL_CMS", JSON.stringify(st.cms)));
            }
          }
        }

        const o = {
          id,
          email,
          zalo,
          method,
          pkgId: b.pkgId,
          qty,
          pkgName: pk.n,
          pkgData: pk.d,
          pkg: pkgStr(pk),
          // Schema tiền chuẩn hóa (không rỗng): Bank VN lưu totalVnd, Cổng CNY lưu totalCny
          totalVnd: bank ? finalVnd : 0,
          totalCny: bank ? 0 : finalCny,
          days: totalDays,
          bonusDays: totalBonusDays,
          needSupport: !!b.needSupport,
          status: "pending",
          createdTs: now,
          date: fmtBank(now),
          dateCreated: dmy(now),
          expFinal: false,
          workerUrl: env.PUBLIC_WORKER_URL || url.origin,
          nickname: "",
          reason: "",
          info1: "",
          info2: "",
          info3: "",
          lockInfo: (appliedCouponCode || flashSalePct) ? {
            _wf: {
              ...(appliedCouponCode ? { couponCode: appliedCouponCode } : {}),
              ...(discountVnd ? { discountVnd } : {}),
              ...(discountCny ? { discountCny } : {}),
              ...(flashSalePct ? { flashSalePct } : {})
            }
          } : {},
          sourceWeb: String(b.sourceWeb || "").slice(0, 80),
          orderType: isRenew ? "renew" : "new",
          isTest: !!isTestReq,
          subLinkDecision,
          targetLink,
          renewOf: isLegitRenew && renewSrc ? renewSrc.id : ""
        };
        o.expDate = computeExp(o, st.orders, now, giftRules);
        const sb = getSupabase(env, st.isTest);
        if (!sb) {
          return J({
            ok: false,
            errorCode: "ERR_DB_UNAVAILABLE",
            error: "Chưa cấu hình cơ sở dữ liệu đơn hàng (Supabase)"
          }, 503);
        }
        try {
          await sb.upsert(o);
        } catch (sbErr1) {
          try {
            await sb.upsert(o);
          } catch (sbErr2) {
            const lErr = mkLog();
            lErr("error", "order", `Lỗi ghi đơn vào Supabase (${st.isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS"})`, `${o.id}: ${sbErr2.message || String(sbErr2)}`, o.id);
            await flushLog(KV, lErr);
            return J({
              ok: false,
              errorCode: "ERR_ORDER_SAVE_FAILED",
              error: "Không thể lưu đơn hàng vào cơ sở dữ liệu. Vui lòng thử lại!"
            }, 503);
          }
        }
        st.orders.unshift(o);
        ctx.waitUntil((async () => {
          try {
            const r = await d1Register(env, url, o, o.orderType), l2 = mkLog();
            l2(r.ok ? "ok" : "warn", "order", r.ok ? "Đăng ký đơn lên D1" : "Đăng ký D1 lỗi (cron sẽ thử lại)", `${o.id} ${r.data && r.data.error || r.status || ""}`, o.id);
            l2("info", "order", isRenew ? "Đơn gia hạn mới" : "Đơn mới", `${o.id} ${o.email} ${bank ? o.totalVnd : "¥" + o.totalCny}`, o.id);
            await flushLog(KV, l2);
            if (shouldNotifyAdmin(st.cms, isRenew ? "renew" : "new")) {
              await sendMail(env.ADMIN_EMAIL || "lucastanora@gmail.com", isRenew ? `[GIA HẠN] ${o.id} - ${o.email}` : `[ĐƠN MỚI] ${o.id} - ${o.email}`, buildAdminMail(isRenew ? "renew" : "new", o), env, st.cms, KV);
            }
          } catch (e) {
            const lErr = mkLog();
            lErr("error", "order", "Lỗi gửi thông báo đơn mới", String(e && e.message || e), o.id);
            await flushLog(KV, lErr);
          }
        })());
        return J({ ok: true, order: pub(o, st) });
      }
      // v3 — 2026-11-06 22:00 (UTC+7) — Bắt buộc lưu thành công vào Supabase trước khi trả ok trong /api/public/upgrade
      if (p === "/api/public/upgrade" && m === "POST") {
        const b = await body(), st = await loadAll(KV, env, reqIsTest);
        if (!st.sbOk) return J({ ok: false, errorCode: "ERR_DB_UNAVAILABLE", error: "Lỗi kết nối cơ sở dữ liệu đơn hàng" }, 503);
        const o = st.orders.find((x) => x && normId(x.id) === normId(b.orderId));
        const tg = PKGS[b.pkgId], qty = Math.max(1, Math.min(120, parseInt(b.qty) || 1));
        if (!o || !tg || tg.old) return J({ ok: false, errorCode: "ERR_UPGRADE_NOT_FOUND", error: "Không tìm thấy đơn hoặc gói" }, 404);
        if (normStatus(o.status) !== "success") return J({ ok: false, errorCode: "ERR_ORDER_NOT_ACTIVE", error: "Đơn chưa kích hoạt" }, 409);
        if (o.pendingUpgrade) return J({ ok: false, errorCode: "ERR_UPGRADE_PENDING", error: "Đang có yêu cầu nâng gói chờ xác minh" }, 409);
        const cur = PKGS[o.pkgId] || Object.values(PKGS).find((x) => x.n === o.pkgName && x.d === o.pkgData) || PKGS[detectPkg(o).id];
        const baseCurVnd = cur ? Number(cur.vnd || 0) : (Number(o.totalVnd) > 0 ? Math.round(Number(o.totalVnd) / Math.max(1, Number(o.qty) || 1)) : 0);
        const baseCurCny = cur ? Number(cur.cny || 0) : (Number(o.totalCny) > 0 ? Number(o.totalCny) / Math.max(1, Number(o.qty) || 1) : 0);

        // Tính giá gói đích chuẩn hóa (Áp dụng giảm giá Flash Sale theo UTC+7 cho cả VND và CNY)
        let targetVnd = Number(tg.vnd || 0);
        let targetCny = Number(tg.cny || 0);
        const fs = (st.cms && st.cms.sales && st.cms.sales.campaign) || (st.cms && st.cms.settings && st.cms.settings.flashSale);
        if (fs && fs.enabled && Number(fs.discountPercent) > 0) {
          const fsStart = parseVnBoundary(fs.startDate, false);
          const fsEnd = parseVnBoundary(fs.endDate, true);
          const nowMs = NOW();
          if (nowMs >= fsStart && nowMs <= fsEnd && matchesFlashSaleScope(fs, tg, b.pkgId)) {
            const pct = Math.min(90, Math.max(1, Number(fs.discountPercent)));
            targetVnd = Math.max(2000, Math.round(targetVnd * (100 - pct) / 100));
            if (targetCny > 0) targetCny = Math.max(0.5, Math.round(targetCny * (100 - pct) / 10) / 10);
          }
        }

        const diff = targetVnd - baseCurVnd;
        if (diff <= 0) return J({ ok: false, errorCode: "ERR_UPGRADE_HIGHER_REQUIRED", error: "Vui lòng chọn gói cao hơn gói hiện tại" }, 400);
        const upMethod = String(b.method || "Ngân hàng VN");
        o.pendingUpgrade = {
          ts: NOW(),
          targetPkg: tg.n,
          targetPkgData: tg.d,
          targetPkgId: b.pkgId,
          amount: diff * qty,
          amountCny: Math.round(Math.max(0, targetCny - baseCurCny) * qty * 100) / 100,
          qty,
          method: upMethod
        };
        o.upgradeStatus = "pending";
        o.isUpgrade = true;
        const sb = getSupabase(env, st.isTest);
        if (!sb) return J({
          ok: false,
          errorCode: "ERR_DB_UNAVAILABLE",
          error: "Chưa cấu hình cơ sở dữ liệu đơn hàng (Supabase)"
        }, 503);
        try {
          await sb.upsert(o);
        } catch (sbErr1) {
          try {
            await sb.upsert(o);
          } catch (sbErr2) {
            const lErr = mkLog();
            lErr("error", "order", `Lỗi ghi nâng gói vào Supabase (${st.isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS"})`, `${o.id}: ${sbErr2.message || String(sbErr2)}`, o.id);
            await flushLog(KV, lErr);
            return J({
              ok: false,
              errorCode: "ERR_UPGRADE_SAVE_FAILED",
              error: "Không thể lưu yêu cầu nâng gói vào cơ sở dữ liệu. Vui lòng thử lại!"
            }, 503);
          }
        }
        ctx.waitUntil((async () => {
          try {
            const r = await d1Upgrade(env, url, o, o.pendingUpgrade), l2 = mkLog();
            l2(r.ok ? "ok" : "warn", "upgrade", r.ok ? "Đăng ký nâng gói lên D1" : "Đăng ký nâng gói D1 lỗi", `${o.id} ${r.data && r.data.error || r.status || ""}`, o.id);
            await flushLog(KV, l2);
            if (shouldNotifyAdmin(st.cms, "upgrade")) {
              await sendMail(env.ADMIN_EMAIL || "lucastanora@gmail.com", `[NÂNG GÓI] ${o.id} - ${o.email}`, buildAdminMail("upgrade", o, { cur, tg, qty }), env, st.cms, KV);
            }
          } catch (e) {
            const lErr = mkLog();
            lErr("error", "upgrade", "Lỗi gửi thông báo nâng gói", String(e && e.message || e), o.id);
            await flushLog(KV, lErr);
          }
        })());
        return J({ ok: true, order: pub(o, st) });
      }
      if (p === "/api/public/data_request" && m === "POST") {
        const b = await body(), st = await loadAll(KV, env, reqIsTest);
        if (!st.sbOk) return J({ ok: false, errorCode: "ERR_DB_UNAVAILABLE", error: "Lỗi kết nối cơ sở dữ liệu đơn hàng" }, 503);
        const o = st.orders.find((x) => x && normId(x.id) === normId(b.orderId));
        if (!o) return J({ ok: false, errorCode: "ERR_ORDER_NOT_FOUND", error: "not_found" }, 404);
        let reqs = arr(safeJson(await KV.get("ALL_DATA_REQUESTS"), []));
        const old = reqs.find((r) => r.orderId === o.id && r.status === "pending");
        if (old) return J({ ok: true, existed: true });
        reqs.unshift({
          orderId: o.id,
          email: o.email,
          pkgName: o.pkgName || "Gói VPN",
          status: "pending",
          ts: NOW(),
          date: fmtBank(NOW())
        });
        await KV.put("ALL_DATA_REQUESTS", JSON.stringify(reqs.slice(0, 200)));
        if (shouldNotifyAdmin(st.cms, "data")) {
          ctx.waitUntil((async () => {
            try {
              await sendMail(env.ADMIN_EMAIL || "lucastanora@gmail.com", `[TRA CỨU DỮ LIỆU] ${o.id} - ${o.email}`, buildAdminMail("data", o), env, st.cms, KV);
            } catch (e) {
              const lErr = mkLog();
              lErr("error", "mail", "Lỗi gửi mail báo admin tra cứu data", String(e && e.message || e), o.id);
              await flushLog(KV, lErr);
            }
          })());
        }
        return J({ ok: true });
      }

      if (p === "/api/admin/test/toggle" && m === "POST") {
        const bad = need(admin);
        if (bad) return bad;
        const b = await body();
        await KV.put("TEST_MODE_ACTIVE", b.active ? "1" : "0");
        return J({ ok: true, active: !!b.active });
      }
      if (p === "/api/admin/test/status" && m === "GET") {
        const bad = need(admin);
        if (bad) return bad;
        const active = (await KV.get("TEST_MODE_ACTIVE")) === "1";
        const fast = url.searchParams.get("fast") === "1";
        if (fast) {
          return J({ ok: true, active, isTest: active, fast: true });
        }
        const [ping_prod, ping_test] = await Promise.all([pingSupabase(env, false), pingSupabase(env, true)]);
        return J({
          ok: true,
          active,
          isTest: active,
          ping: active ? ping_test : ping_prod,
          ping_prod,
          ping_test,
          pingProd: ping_prod,
          pingTest: ping_test
        });
      }
      if (p === "/api/admin/test/fake_order" && m === "POST") {
        const bad = need(admin);
        if (bad) return bad;
        const sb = getSupabase(env, true);
        if (!sb) return J({ ok: false, error: "Chưa cấu hình Supabase" }, 500);
        const now = NOW();
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        const rndBytes = new Uint8Array(10);
        crypto.getRandomValues(rndBytes);
        let fakeId = "DH";
        for (let i = 0; i < 10; i++) fakeId += chars[rndBytes[i] % chars.length];
        const fakeOrder = {
          id: fakeId,
          email: "khach_test@gmail.com",
          nickname: "Khách Ảo Test",
          zalo: "0917678211",
          method: "Ngân hàng VN",
          pkgId: "t1",
          qty: 1,
          pkg: pkgStr(PKGS.t1),
          totalVnd: 60000,
          days: 30,
          expDate: addDaysDmy(day0(now), 30),
          status: "success",
          createdTs: now,
          date: fmtBank(now),
          dateCreated: dmy(now),
          isTest: true,
          info1: "https://vpntrinhhg.pages.dev/v1/VPNTrinhHg?OwO=test1",
          info2: "",
          info3: ""
        };
        await sb.upsert(fakeOrder);
        return J({ ok: true, order: fakeOrder });
      }
      if (p === "/api/admin/test/clone" && m === "POST") {
        const bad = need(admin);
        if (bad) return bad;
        const sb = getSupabase(env, true);
        const count = sb ? await sb.cloneProdToTest() : 0;
        return J({ ok: true, count });
      }
      if (p === "/api/admin/test/clear" && m === "POST") {
        const bad = need(admin);
        if (bad) return bad;
        const sb = getSupabase(env, true);
        if (!sb) return J({ ok: false, error: "Chưa cấu hình Supabase" }, 500);
        await sb.clearTest();
        return J({ ok: true });
      }
      if (p === "/api/admin/prod/export" && m === "GET") {
        const bad = need(admin);
        if (bad) return bad;
        const sbProd = getSupabase(env, false);
        if (!sbProd) return J({ ok: false, error: "Chưa cấu hình Supabase" }, 500);
        const rows = await sbProd.getAll();
        const orders = (Array.isArray(rows) ? rows : []).map((row) => cleanOrderForSupabase(row));
        return J({ ok: true, table: "ALL_ORDERS", count: orders.length, orders });
      }
      if (p === "/api/admin/prod/overwrite" && m === "POST") {
        const bad = need(admin);
        if (bad) return bad;
        const b = await body();
        const rawOrders = Array.isArray(b?.orders) ? b.orders : null;
        if (!rawOrders || !rawOrders.length) {
          return J({ ok: false, error: "File JSON phải là mảng có ít nhất 1 đơn hàng" }, 400);
        }
        const seenIds = new Set();
        const cleaned = [];
        for (let i = 0; i < rawOrders.length; i++) {
          const item = rawOrders[i];
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            return J({
              ok: false,
              error: `Dòng #${i + 1} không phải đối tượng đơn hàng hợp lệ`
            }, 400);
          }
          const oid = normId(item.id);
          if (!oid) {
            return J({ ok: false, error: `Dòng #${i + 1} bị thiếu mã đơn (id)` }, 400);
          }
          if (seenIds.has(oid)) {
            return J({
              ok: false,
              error: `Phát hiện mã đơn trùng lặp trong JSON: ${oid}`
            }, 400);
          }
          seenIds.add(oid);
          cleaned.push(cleanOrderForSupabase({ ...item, id: oid }));
        }
        const sbProd = getSupabase(env, false);
        if (!sbProd) return J({ ok: false, error: "Chưa cấu hình Supabase" }, 500);
        let backup = { ok: false };
        try {
          backup = await runTelegramBackup(env, "Backup trước khi Ghi đè ALL_ORDERS từ JSON", `Chuẩn bị ghi đè ${cleaned.length} đơn hàng từ JSON Admin tải lên Kho Thật.`, false);
        } catch (_) {}
        const count = await sbProd.overwriteProdOrders(cleaned);
        log("warn", "admin", "Ghi đè toàn bộ Kho Thật (ALL_ORDERS) từ file JSON", `${count} đơn (backup TG: ${backup?.ok ? "OK" : "bỏ qua/lỗi"})`);
        await flushLog(KV, log);
        return J({ ok: true, count, backupOk: !!backup?.ok });
      }

      // ================================================================ ADMIN LOGIN
      if (p === "/api/admin/login" && m === "POST") {
        if (!env.ADMIN_PASSWORD) return J({ ok: false, error: "Worker chưa có biến ADMIN_PASSWORD" }, 500);
        const ip = request.headers.get("CF-Connecting-IP") || "x";
        if (await KV.get("LOCKED_IP_" + ip)) {
          return J({
            ok: false,
            error: "Bạn đã nhập sai quá 10 lần. Tài khoản bị tạm khóa 30 phút!"
          }, 429);
        }
        const b = await body();
        if (!safeEq(String(b.password || ""), env.ADMIN_PASSWORD)) {
          const fails = Number(await KV.get("FAIL_IP_" + ip)) || 0;
          const newFails = fails + 1;
          if (newFails >= 10) {
            await KV.put("LOCKED_IP_" + ip, "1", { expirationTtl: 1800 });
            await KV.delete("FAIL_IP_" + ip);
            return J({
              ok: false,
              error: "Bạn đã nhập sai 10 lần. IP bị tạm khóa 30 phút!"
            }, 429);
          }
          await KV.put("FAIL_IP_" + ip, String(newFails), { expirationTtl: 1800 });
          return J({
            ok: false,
            error: `Sai mật khẩu! Bạn còn ${10 - newFails} lần thử.`
          }, 401);
        }
        await Promise.all([KV.delete("FAIL_IP_" + ip), KV.delete("LOCKED_IP_" + ip)]);
        if (b.dev && b.dev.id) {
          const devs = arr(safeJson(await KV.get("ADMIN_DEVICES"), []));
          if (!devs.find((d) => d.id === b.dev.id)) {
            devs.push({
              id: String(b.dev.id).slice(0, 40),
              ua: String(b.dev.ua || "").slice(0, 80),
              ts: NOW()
            });
            await KV.put("ADMIN_DEVICES", JSON.stringify(devs));
          }
        }
        log("info", "auth", "Admin đăng nhập", String(b.dev && b.dev.id || ""));
        await flushLog(KV, log);
        return J({ ok: true, token: await makeToken(env) });
      }

      // ================================================================ INTERNAL (D1 / web khác / cron ngoài)
      // v3 — 2026-11-06 22:00 (UTC+7) — Xác định bảng Supabase theo TEST_MODE_ACTIVE của Worker, tra cứu trực tiếp theo mã đơn, bỏ hoàn toàn fallback KV & PENDING_ORD_*
      if (p === "/api/internal/order" && m === "GET") {
        const bad = need(internal);
        if (bad) return bad;
        const targetId = normId(url.searchParams.get("id"));
        if (!targetId) return J({ ok: false, error: "Missing id" }, 400);
        const sb = getSupabase(env, reqIsTest);
        if (!sb) return J({ ok: false, error: "Chưa cấu hình Supabase" }, 503);
        let o = null, foundInTest = reqIsTest;
        try {
          o = await sb.getOrder(targetId);
          if (!o) {
            const sbAlt = getSupabase(env, !reqIsTest);
            if (sbAlt) {
              const oAlt = await sbAlt.getOrder(targetId);
              if (oAlt) {
                o = oAlt;
                foundInTest = !reqIsTest;
              }
            }
          }
        } catch (err) {
          return J({ ok: false, error: err.message || String(err) }, 503);
        }
        if (o) hydrateOrderPkg(o);
        return o ? J({
          ok: true,
          order: {
            id: o.id,
            email: o.email,
            totalVnd: o.totalVnd,
            totalCny: o.totalCny,
            method: o.method,
            pkgId: o.pkgId || "",
            pkgName: o.pkgName || "",
            createdTs: o.createdTs,
            orderType: o.orderType || "new",
            status: normStatus(o.status),
            workerUrl: o.workerUrl || "",
            pendingUpgrade: o.pendingUpgrade ? {
              amount: o.pendingUpgrade.amount,
              targetPkgId: o.pendingUpgrade.targetPkgId,
              method: o.pendingUpgrade.method || ""
            } : null
          }
        }) : J({ ok: false }, 404);
      }
      if (p === "/api/internal/cron" && m === "POST") {
        const bad = need(internal);
        if (bad) return bad;
        return J({ ok: true, details: await runCron(env, ctx, {}) });
      }

      if (p === "/api/internal/auto_fulfill" && m === "POST") {
        const bad = need(internal);
        if (bad) return bad;
        if (!(await acquire(KV))) return J({ ok: false, error: "Hệ thống đang bận", status: "locked" }, 429);
        try {
          const b = await body();
          const ids = [...new Set(arr(b.orderIds).map(normId).filter(Boolean))];
          if (!ids.length) return J({ ok: true, skipped: true });
          // Xác định bảng Supabase theo TEST_MODE_ACTIVE của chính Worker nhận request
          const st = await loadAll(KV, env, reqIsTest), me = getMe(url, env, st.cms);
          const sb = getSupabase(env, st.isTest);
          if (!sb || !st.sbOk) {
            log("error", "fulfill", `Supabase không sẵn sàng khi chạy auto_fulfill (${st.isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS"})`, st.sbError || "Supabase unavailable", ids[0]);
            await flushLog(KV, log);
            return J({ ok: false, error: st.sbError || "Supabase unavailable" }, 503);
          }
          const upOrders = new Set(arr(b.upgrades).map((u) => normId(u.orderId)));
          const results = {
            fulfilled: [],
            already_fulfilled: [],
            missing: [],
            errors: []
          };
          for (const oid of ids) {
            let o = st.orders.find((x) => x && normId(x.id) === oid);
            if (!o) {
              try {
                const directOrd = await sb.getOrder(oid);
                if (directOrd && directOrd.id) {
                  o = hydrateOrderPkg(directOrd);
                  st.orders.unshift(o);
                }
              } catch (sbGetErr) {
                results.errors.push(oid);
                log("error", "fulfill", "Lỗi truy vấn trực tiếp đơn trên Supabase", `${oid}: ${sbGetErr.message || String(sbGetErr)}`, oid);
                continue;
              }
            }
            if (!o) {
              results.missing.push(oid);
              log("warn", "fulfill", `Không tìm thấy đơn trong bảng ${st.isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS"}`, oid, oid);
              continue;
            }
            // Chặn tuyệt đối đơn đã hủy / thất bại
            if (normStatus(o.status) === "failed") {
              results.errors.push(oid);
              log("warn", "fulfill", "Chặn fulfillment - Đơn đã ở trạng thái failed/hủy", oid, oid);
              continue;
            }
            // Xác minh trạng thái thanh toán trước khi fulfillment (Fail-Closed khi D1 chưa xác nhận success hoặc lỗi kết nối D1)
            if (normStatus(o.status) !== "success") {
              if (env.D1_URL && env.D1_SECRET) {
                const d1Check = await d1(env, `/api/orders/${oid}`);
                if (!d1Check.ok) {
                  results.errors.push(oid);
                  log("warn", "fulfill", "Chặn fulfillment - Lỗi xác minh thanh toán D1 (fail-closed)", `${oid} HTTP ${d1Check.status}`, oid);
                  continue;
                }
                const d1St = normStatus(d1Check.data && d1Check.data.order && d1Check.data.order.status ? d1Check.data.order.status : "");
                if (!d1Check.data || !d1Check.data.order || (d1St && d1St !== "success")) {
                  results.errors.push(oid);
                  log("warn", "fulfill", `Chặn fulfillment - D1 báo trạng thái ${d1St || "empty"}`, oid, oid);
                  continue;
                }
              }
              o.status = "success";
              o.paidAt = NOW();
              o.reason = "";
              st.dO = true;
            }
            let kind = null;
            if (upOrders.has(oid)) {
              if (o.pendingUpgrade) {
                applyUpgrade(o, st);
                st.dO = true;
                kind = "upgrade";
                log("ok", "upgrade", "Nâng gói thành công", `${oid} → ${o.pkgName} ${o.pkgData}`, oid);
              }
              else log("warn", "upgrade", "D1 báo nâng gói nhưng không có yêu cầu chờ", oid, oid);
            }

            const manualOnlyWeb = isAutoFulfillDisabled(env, st.cms);
            let r = "skip_manual";
            if (manualOnlyWeb) {
              // 2 Web vệ tinh: KHÔNG tự động tạo Link Sub; chỉ chốt trạng thái thanh toán & HSD để đơn vào Tab Kiểm tra bù link
              if (!o.expFinal) {
                const calcNow = o.paidAt || NOW();
                if (o.orderType || !o.expDate) o.expDate = computeExp(o, st.orders, calcNow, st.cms?.giftRules);
                o.expFinal = true;
                st.dO = true;
              }
              log("info", "fulfill", `Bỏ qua cấp link tự động trên ${me.field} (chế độ bù link thủ công vệ tinh)`, oid, oid);
            } else {
              r = fulfillOrder(st, o, me, log);
              if (r === "error") {
                results.errors.push(oid);
                continue;
              }
            }

            // Lưu KV (ALL_LINKS/GLOBAL_ROUTER/LINK_POOL) trước khi PATCH Supabase để tránh link 404 nếu KV lỗi
            if (st.dL || st.dP) {
              await persist(KV, st);
              st.dL = false;
              st.dP = false;
            }

            // Chỉ PATCH đúng các cột thay đổi (tuyệt đối không upsert full row để không ghi đè info của web khác)
            const patchPayload = {
              status: o.status,
              paidAt: o.paidAt,
              expDate: o.expDate,
              expFinal: o.expFinal
            };
            if (!manualOnlyWeb) {
              patchPayload[me.field] = o[me.field];
              patchPayload.fulfilledAt = o.fulfilledAt;
            }
            if (o.isUpgrade) {
              patchPayload.isUpgrade = true;
              patchPayload.upgradeStatus = o.upgradeStatus;
              patchPayload.upgradedAt = o.upgradedAt;
              patchPayload.pkgId = o.pkgId;
              patchPayload.pkgName = o.pkgName;
              patchPayload.pkgData = o.pkgData;
              patchPayload.pkg = o.pkg;
              patchPayload.totalVnd = o.totalVnd;
              patchPayload.totalCny = o.totalCny;
              patchPayload.pendingUpgrade = o.pendingUpgrade || null;
            }
            let sbSaved = false;
            try {
              await sb.patchOrder(o.id, patchPayload);
              sbSaved = true;
            } catch (sbSaveErr) {
              log("error", "fulfill", `Lỗi PATCH kết quả fulfillment vào Supabase (${st.isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS"})`, `${oid}: ${sbSaveErr.message || String(sbSaveErr)}`, oid);
            }
            if (!sbSaved) {
              results.errors.push(oid);
              continue;
            }

            const mailKind = o.orderType === "renew" ? "renew" : "new";
            if (!manualOnlyWeb && (r === "new" || r === "renew")) {
              results.fulfilled.push(oid);
              mailFor(ctx, env, st, o, mailKind, me);
              ctx.waitUntil(sendTelegramOrderActivationNotify(env, KV, st.cms, o, r, log));
            } else {
              results.already_fulfilled.push(oid);
              if (kind === "upgrade") {
                mailFor(ctx, env, st, o, "upgrade", me);
                ctx.waitUntil(sendTelegramOrderActivationNotify(env, KV, st.cms, o, "upgrade", log));
              }
            }
          }
          if (st.dL || st.dP) await persist(KV, st);
          await flushLog(KV, log);
          const done = [...results.fulfilled, ...results.already_fulfilled];
          if (done.length) {
            ctx.waitUntil(runTelegramBackup(env, `Đơn hàng #${done[0]} thanh toán tự động thành công (Auto Fulfill)`));
          }
          return J({ ok: true, results });
        } catch (e) {
          return J({
            ok: false,
            error: (e && e.message) || "Auto fulfillment error"
          }, 500);
        }
        finally {
          await KV.delete("GLOBAL_FULFILL_LOCK");
        }
      }

      // link + link_pool (GET) + push_data_batch: admin hoặc internal (update_sub.py gửi kèm Bearer WEB_API_SECRET2)
      if (p === "/api/link_pool" && m === "GET" && internal && !admin) {
        return RAW((await KV.get("LINK_POOL")) || "[]");
      }
      if (p === "/api/links") {
        const bad = need(admin || internal);
        if (bad) return bad;
        if (m === "GET") return RAW((await KV.get("ALL_LINKS")) || "[]");
        if (m === "POST") {
          try {
            let links = JSON.parse(await request.text());
            if (!Array.isArray(links)) return J({ error: "ALL_LINKS must be an array" }, 400);
            const [tb, rawPool] = await Promise.all([loadTombs(KV), KV.get("LINK_POOL")]);
            links = notTomb(links, tb); // link đã xóa không thể được ghi lại từ bản cũ (admin cũ / update_sub.py)
            const pool = arr(safeJson(rawPool, []));
            for (const pl of pool) pl.used = links.filter((l) => l && (l.orig === pl.url || l.orig2 === pl.url)).length;
            await Promise.all([KV.put("ALL_LINKS", JSON.stringify(links)), KV.put("LINK_POOL", JSON.stringify(pool)), KV.put("GLOBAL_ROUTER", JSON.stringify(buildGlobalRouter(links, [], pool)))]);
            return OK();
          } catch (e) {
            return J({ error: (e && e.message) || "Links error" }, 400);
          }
        }
      }
      if (p === "/api/push_data_batch" && m === "POST") {
        const bad = need(admin || internal);
        if (bad) return bad;
        try {
          const t = await request.text();
          if (!t) return J({ error: "Empty" }, 400);
          const parsed = JSON.parse(t);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Object.keys(parsed).length) {
            return J({ error: "Payload must be a non-empty object" }, 400);
          }
          await KV.put("GLOBAL_SUBS", t);
          return OK();
        }
        catch (e) {
          return J({ error: (e && e.message) || "Push error" }, 500);
        }
      }

      // ================================================================ ADMIN
      if (p.startsWith("/api/admin/") || ["/api/orders", "/api/deadlinks", "/api/cms", "/api/devices", "/api/data_requests", "/api/link_pool", "/api/guides", "/api/notices", "/api/gc", "/api/trigger_github"].includes(p)) {
        const bad = need(admin);
        if (bad) return bad;
        const st0 = () => loadAll(KV, env, reqIsTest);
        // Xóa triệt để 1 link nguồn khỏi KV (LINK_POOL, GLOBAL_SUBS, ALL_LINKS neo #1, GLOBAL_ROUTER)
        if (p === "/api/admin/source/delete" && m === "POST") {
          const b = await body();
          const targetUrl = String(b.url || "").trim();
          const targetId = String(b.id || "").trim();
          const targetUrl2 = String(b.url2 || "").trim();
          if (!targetUrl && !targetId) return J({ ok: false, error: "Thiếu url hoặc id nguồn" }, 400);

          const st = await st0();
          const poolItem = st.pool.find(p => (targetId && p.id === targetId) || (targetUrl && p.url === targetUrl && (targetUrl2 ? p.url2 === targetUrl2 : !p.isCombo && !p.url2)));
          const pUrl1 = poolItem ? poolItem.url : targetUrl;
          const pUrl2 = poolItem ? poolItem.url2 : targetUrl2;

          st.pool = st.pool.filter(p => p !== poolItem && p.id !== targetId && !(p.url === pUrl1 && (pUrl2 ? p.url2 === pUrl2 : !p.isCombo && !p.url2)));

          // Chỉ xóa link neo kỹ thuật "auto" (tuyệt đối KHÔNG xóa link khách thật có linkIndex === "1")
          const isLegacyAnchor = (l) => l && !l.orderId && String(l.email || "").trim().toLowerCase() === "auto" && String(l.linkIndex) === "1";
          st.links = st.links.filter(l => !(isLegacyAnchor(l) && ((l.orig === pUrl1 && (!pUrl2 || l.orig2 === pUrl2)) || (pUrl2 && l.orig === pUrl2))));

          // Chỉ xóa token trong GLOBAL_SUBS nếu không còn nguồn/link nào khác đang tham chiếu token đó
          let subsObj = safeJson(await KV.get("GLOBAL_SUBS"), {});
          const getTokSafe = (u) => extractSourceToken(u) || null;
          const stillUsedTokens = new Set();
          for (const rp of st.pool) {
            if (!rp) continue;
            const rt1 = getTokSafe(rp.url), rt2 = getTokSafe(rp.url2);
            if (rt1) stillUsedTokens.add(rt1);
            if (rt2) stillUsedTokens.add(rt2);
          }
          for (const rl of st.links) {
            if (!rl) continue;
            const lt1 = getTokSafe(rl.orig), lt2 = getTokSafe(rl.orig2);
            if (lt1) stillUsedTokens.add(lt1);
            if (lt2) stillUsedTokens.add(lt2);
          }
          const tok1 = getTokSafe(pUrl1);
          const tok2 = getTokSafe(pUrl2);
          if (tok1 && !stillUsedTokens.has(tok1) && subsObj[tok1]) delete subsObj[tok1];
          if (tok2 && !stillUsedTokens.has(tok2) && subsObj[tok2]) delete subsObj[tok2];
          await KV.put("GLOBAL_SUBS", JSON.stringify(subsObj));

          st.dL = true;
          st.dP = true;
          await persist(KV, st);

          log("warn", "admin", "Xóa triệt để Link Nguồn KV", `${pUrl1}${pUrl2 ? " + " + pUrl2 : ""}`);
          await flushLog(KV, log);
          return J({ ok: true });
        }

        // Dọn sạch toàn bộ link nguồn thực sự không còn bất kỳ link khách nào (bảo toàn link #1 khách thật & dabikhoa)
        if (p === "/api/admin/source/clean_unused" && m === "POST") {
          const st = await st0();
          let subsObj = safeJson(await KV.get("GLOBAL_SUBS"), {});
          let deletedCount = 0;

          const getTokSafe = (u) => extractSourceToken(u) || null;
          const isLegacyAnchor = (l) => l && !l.orderId && String(l.email || "").trim().toLowerCase() === "auto" && String(l.linkIndex) === "1";
          const unusedPool = st.pool.filter(p => {
            if (!p || !p.url || isLockOrig(p.url)) return false;
            const activeLinks = st.links.filter(l => {
              if (!l || isLegacyAnchor(l)) return false;
              if (p.isCombo && p.url2) {
                return (l.orig === p.url && l.orig2 === p.url2) || (l.orig === p.url2 && l.orig2 === p.url);
              }
              return l.orig === p.url || l.orig2 === p.url;
            });
            return activeLinks.length === 0;
          });

          const unusedSet = new Set(unusedPool);
          st.pool = st.pool.filter(p => !unusedSet.has(p));

          for (const p of unusedPool) {
            deletedCount++;
            st.links = st.links.filter(l => !(isLegacyAnchor(l) && (l.orig === p.url || (p.url2 && l.orig2 === p.url2))));
          }

          const stillUsedTokens = new Set();
          for (const rp of st.pool) {
            if (!rp) continue;
            const rt1 = getTokSafe(rp.url), rt2 = getTokSafe(rp.url2);
            if (rt1) stillUsedTokens.add(rt1);
            if (rt2) stillUsedTokens.add(rt2);
          }
          for (const rl of st.links) {
            if (!rl) continue;
            const lt1 = getTokSafe(rl.orig), lt2 = getTokSafe(rl.orig2);
            if (lt1) stillUsedTokens.add(lt1);
            if (lt2) stillUsedTokens.add(lt2);
          }
          for (const p of unusedPool) {
            const tok1 = getTokSafe(p.url);
            const tok2 = getTokSafe(p.url2);
            if (tok1 && !stillUsedTokens.has(tok1) && subsObj[tok1]) delete subsObj[tok1];
            if (tok2 && !stillUsedTokens.has(tok2) && subsObj[tok2]) delete subsObj[tok2];
          }

          await KV.put("GLOBAL_SUBS", JSON.stringify(subsObj));
          st.dL = true;
          st.dP = true;
          await persist(KV, st);

          log("warn", "admin", "Dọn sạch Link Nguồn không dùng", `Đã xóa ${deletedCount} nguồn mồ côi`);
          await flushLog(KV, log);
          return J({ ok: true, deleted: deletedCount });
        }

        // ----- Xóa link ATOMIC: khỏi ALL_LINKS + vào DEAD_LINKS + tombstone + rebuild MAP + gỡ khỏi Info của đơn trên Supabase
        if (p === "/api/admin/link/delete" && m === "POST") {
          const b = await body(), st = await st0();
          const idx = st.links.findIndex((l) => l && ((b.id && l.id === b.id) || (!b.id && b.masked && l.masked === b.masked)));
          const link = idx >= 0 ? st.links[idx] : (b.link && typeof b.link === "object" ? b.link : null), lid = (link && link.id) || b.id;
          if (!link || !lid) return J({ ok: false, error: "Không tìm thấy link" }, 404);
          const tb = await loadTombs(KV);
          if (!tb.some((t) => t.id === lid)) tb.push({ id: lid, ts: Date.now() });
          await saveTombs(KV, tb);
          if (idx >= 0) {
            st.links.splice(idx, 1);
            st.dL = true;
          }
          const masked = link.masked || b.masked;
          const touchedOrders = masked ? clearMasked(st, [masked]) : [];
          if (touchedOrders.length) {
            const sb = getSupabase(env, st.isTest);
            if (sb) {
              for (const od of touchedOrders) await sb.upsert(od).catch(() => {});
            }
          }
          await persist(KV, st);
          let dead = arr(safeJson(await KV.get("DEAD_LINKS"), [])).filter((d) => d && d.id !== lid);
          dead.unshift({
            ...(b.link || {}),
            ...link,
            deadTs: NOW(),
            deadDate: new Date(NOW()).toISOString()
          });
          await KV.put("DEAD_LINKS", JSON.stringify(dead));
          log("info", "admin", "Xóa link (cục bộ)", `${link.email || ""} · gỡ ${touchedOrders.length} đơn`, lid);
          await flushLog(KV, log);
          return J({ ok: true, cleared: touchedOrders.length });
        }
        if (p === "/api/admin/poll") {
          const isTest = reqIsTest;
          const sb = getSupabase(env, isTest);
          let ordersList = [];
          let sbOk = false;
          let sbError = null;
          if (sb) {
            try {
              const sbOrders = await sb.getAll();
              if (Array.isArray(sbOrders)) {
                ordersList = sbOrders.map(ord => {
                  if (!ord) return ord;
                  if (typeof ord.lockInfo === "string") {
                    try {
                      ord.lockInfo = JSON.parse(ord.lockInfo) || {};
                    } catch { ord.lockInfo = {};
                    }
                  }
                  return hydrateOrderPkg(ord);
                });
                sbOk = true;
              } else {
                sbError = "Dữ liệu Supabase trả về không phải mảng";
              }
            } catch (e) {
              sbError = e.message || String(e);
            }
          } else {
            sbError = "Chưa cấu hình SUPABASE_KEY / SUPABASE_URL";
          }
          const ordersData = JSON.stringify(ordersList);
          let l = "[]", pl = "[]", dr = "[]";
          try {
            const res = await Promise.all(["ALL_LINKS", "LINK_POOL", "ALL_DATA_REQUESTS"].map((k) => KV.get(k)));
            l = res[0] || "[]";
            pl = res[1] || "[]";
            dr = res[2] || "[]";
          } catch (e) {
            console.error("Poll KV read error:", e && e.message || e);
          }
          return RAW(`{"orders":${ordersData},"links":${l || "[]"},"pool":${pl || "[]"},"data_requests":${dr || "[]"}${sbError ? `,"sbError":${JSON.stringify(sbError)}` : ""},"sbOk":${sbOk},"isTest":${isTest}}`);
        }
        if (p === "/api/admin/status") {
          let cron = null;
          try {
            cron = safeJson(await KV.get("CRON_LAST_RUN"), null);
          } catch (e) {
            console.error("Status CRON_LAST_RUN error:", e && e.message || e);
          }
          let r = { ok: false, status: 0, data: { error: "Chưa kiểm tra D1" } };
          try {
            r = await d1(env, "/api/admin/logs?limit=1");
          } catch (e) {
            r = {
              ok: false,
              status: 0,
              data: { error: String(e && e.message || e) }
            };
          }
          let tgOrdEnv = { configured: false, hasToken: false, hasChatId: false };
          try {
            tgOrdEnv = getTelegramOrderEnvStatus(env);
          } catch (e) {
            console.error("Status tgOrdEnv error:", e && e.message || e);
          }
          let webIdx = 3;
          try {
            webIdx = (getMe(url, env, {}) || {}).n || 3;
          } catch (e) {
            console.error("Status getMe error:", e && e.message || e);
          }
          let afLock = { envLocked: false, envReason: "", kvLocked: false, disabled: false };
          try {
            const cmsNow = safeJson(await KV.get("ALL_CMS"), {});
            afLock = getAutoFulfillLockState(env, cmsNow);
          } catch {}
          return J({
            ok: true,
            cron,
            d1: !!(r && r.ok),
            d1Error: (r && r.ok) ? "" : ((r && r.data && r.data.error) || (r && ("HTTP " + r.status)) || "Lỗi D1"),
            web: webIdx,
            hasPassword: !!(env && env.ADMIN_PASSWORD),
            hasSecret2: !!(env && env.WEB_API_SECRET2),
            hasTgOrderBot: !!(tgOrdEnv && tgOrdEnv.configured),
            tgOrderEnv: tgOrdEnv,
            autoFulfillEnvLocked: afLock.envLocked,
            autoFulfillEnvReason: afLock.envReason,
            autoFulfillKvLocked: afLock.kvLocked,
            autoFulfillDisabled: afLock.disabled,
            cronEveryMin: 15
          });
        }
        if (p === "/api/admin/log" && m === "POST") {
          const b = await body();
          log(["ok", "warn", "error"].includes(b.lvl) ? b.lvl : "info", /^Gửi mail/.test(String(b.act || "")) ? "mail" : "admin", String(b.act || "").slice(0, 80), b.msg, b.ref);
          await flushLog(KV, log);
          return OK();
        }
        // Endpoint ghi nhật ký gom khối (Batching 1 lần ghi KV) từ Admin UI
        if (p === "/api/admin/log_batch" && m === "POST") {
          const b = await body();
          for (const item of arr(b.logs)) {
            log(["ok", "warn", "error"].includes(item.lvl) ? item.lvl : "info", /^Gửi mail/.test(String(item.act || "")) ? "mail" : "admin", String(item.act || "").slice(0, 80), item.msg, item.ref);
          }
          await flushLog(KV, log);
          return OK();
        }
        // Endpoint gộp lưu Link Sub và Kho Nguồn trong 1 request duy nhất (giảm 1/2 lượt ghi KV Write)
        if (p === "/api/admin/save_links_and_pool" && m === "POST") {
          const b = await body();
          const tb = await loadTombs(KV);
          let links = arr(b.links);
          links = notTomb(links, tb);
          const pool = arr(b.pool);
          for (const pl of pool) pl.used = links.filter((l) => l && (l.orig === pl.url || l.orig2 === pl.url)).length;
          await Promise.all([KV.put("ALL_LINKS", JSON.stringify(links)), KV.put("LINK_POOL", JSON.stringify(pool)), KV.put("GLOBAL_ROUTER", JSON.stringify(buildGlobalRouter(links, [], pool)))]);
          return OK();
        }

        if (p === "/api/admin/logs") {
          const [w, r] = await Promise.all([KV.get("SYS_LOG"), d1(env, "/api/admin/logs?limit=200")]);
          return J({
            ok: true,
            worker: arr(safeJson(w, [])),
            d1: r.ok ? arr(r.data && r.data.logs) : []
          });
        }

        if (p === "/api/admin/cron" && m === "POST") {
          try {
            const b = await body();
            const details = await runCron(env, ctx, { force: !!b.force });
            return J({ ok: true, details });
          } catch (e) {
            return J({ ok: false, error: e.message || String(e) }, 500);
          }
        }

        // Endpoint bù link thủ công theo yêu cầu từ tab Kiểm tra (độc lập 100% cho duy nhất ô me.field của Web này)
        if (p === "/api/admin/heal" && m === "POST") {
          if (!(await acquire(KV))) {
            return J({
              ok: false,
              error: "Hệ thống đang xử lý bù link, vui lòng đợi vài giây rồi thử lại!"
            }, 429);
          }
          try {
            const b = await body();
            const ids = [...new Set(arr(b.orderIds).map(normId).filter(Boolean))];
            let details = [];
            const st = await st0();
            const me = getMe(url, env, st.cms);
            if (!st.sbOk) {
              return J({
                ok: false,
                error: st.sbError || "Lỗi kết nối Supabase, không thể bù link"
              }, 503);
            }
            if (ids.length) {
              const sb = getSupabase(env, st.isTest);
              if (!sb) return J({ ok: false, error: "Chưa cấu hình Supabase" }, 503);
              const now = NOW();
              const idsSet = new Set(ids);
              const ordersToProcess = st.orders.filter((x) => x && idsSet.has(normId(x.id)) && normStatus(x.status) === "success");
              let localCapped = 0;
              for (const o of ordersToProcess) {
                // Kiểm tra lại dữ liệu mới nhất trực tiếp trên Supabase để chống tạo trùng link khi thao tác song song / refresh
                let freshOrd = null;
                try {
                  freshOrd = await sb.getOrder(o.id);
                } catch (getErr) {
                  details.push({
                    id: o.id,
                    email: o.email,
                    field: me.field,
                    success: false,
                    link: "",
                    wasMissing: true,
                    error: "Lỗi đọc đơn từ Supabase"
                  });
                  continue;
                }
                if (!freshOrd || normStatus(freshOrd.status) !== "success") {
                  details.push({
                    id: o.id,
                    email: o.email,
                    field: me.field,
                    success: false,
                    link: "",
                    wasMissing: false,
                    error: "Đơn không ở trạng thái thành công"
                  });
                  continue;
                }
                const existingLink = String(freshOrd[me.field] || "").trim();
                if (existingLink) {
                  o[me.field] = existingLink;
                  details.push({
                    id: o.id,
                    email: o.email,
                    field: me.field,
                    success: true,
                    link: existingLink,
                    wasMissing: false
                  });
                  continue;
                }
                if (isExpiredOrder(freshOrd, now)) {
                  details.push({
                    id: o.id,
                    email: o.email,
                    field: me.field,
                    success: false,
                    link: "",
                    wasMissing: true,
                    error: "Đơn đã hết hạn"
                  });
                  continue;
                }
                const r = fulfillOrder(st, o, me, log);
                const newLink = String(o[me.field] || "").trim();
                if ((r === "new" || r === "renew" || r === "already") && newLink) {
                  // Lưu KV (ALL_LINKS/GLOBAL_ROUTER/LINK_POOL) TRƯỚC, rồi mới PATCH duy nhất 1 cột me.field lên Supabase
                  if (st.dL || st.dP) {
                    await persist(KV, st);
                    st.dL = false;
                    st.dP = false;
                  }
                  try {
                    await sb.patchOrder(o.id, { [me.field]: newLink });
                    localCapped++;
                    details.push({
                      id: o.id,
                      email: o.email,
                      field: me.field,
                      success: true,
                      link: newLink,
                      wasMissing: true
                    });
                  } catch (patchErr) {
                    log("error", "heal", `Lỗi PATCH ${me.field} lên Supabase`, `${o.id}: ${patchErr.message || String(patchErr)}`, o.id);
                    details.push({
                      id: o.id,
                      email: o.email,
                      field: me.field,
                      success: false,
                      link: "",
                      wasMissing: true,
                      error: "Lỗi ghi Supabase (có thể thử lại an toàn)"
                    });
                  }
                } else {
                  details.push({
                    id: o.id,
                    email: o.email,
                    field: me.field,
                    success: false,
                    link: "",
                    wasMissing: true,
                    error: "Hết nguồn trống phù hợp trong kho"
                  });
                }
              }
              if (st.dL || st.dP) await persist(KV, st);
              log("ok", "heal", "Bù link cục bộ", `Xử lý ${ordersToProcess.length} đơn | Cấp bù ${me.field}: ${localCapped}`);
              await flushLog(KV, log);
            }
            return J({
              ok: true,
              isTest: st.isTest,
              field: me.field,
              count: ids.length,
              details
            });
          } finally {
            await KV.delete("GLOBAL_FULFILL_LOCK");
          }
        }

        // Endpoint nhận lệnh bắn mail từ Admin UI (nút thủ công, nút nhắc Zalo, nút gửi dung lượng...)
        if (p === "/api/admin/send_mail" && m === "POST") {
          const b = await body();
          const st = await st0();
          ctx.waitUntil(sendMail(b.to, b.subject, b.html, env, st.cms, KV));
          return OK();
        }

        // Endpoint Test kết nối Telegram Bot
        if (p === "/api/admin/telegram/test" && m === "POST") {
          const res = await sendTelegramMessage(env, `🔔 <b>VPNTrinhHg</b>: Kiểm tra kết nối Telegram Bot thành công!\n⏰ Thời gian: ${fmtBank(NOW())}`);
          return J(res);
        }

        // Endpoint Test thông báo kích hoạt đơn hàng Telegram (Dùng TELEGRAM_ORDER_BOT_TOKEN & TELEGRAM_ORDER_CHAT_ID)
        if (p === "/api/admin/telegram/test_order_alert" && m === "POST") {
          const st = await st0();
          const me = getMe(url, env, st.cms);
          const s = (st.cms && st.cms.settings) || {};
          const cfgField = ["info1", "info2", "info3"].includes(String(s.telegramOrderLinkField || "").trim()) ? String(s.telegramOrderLinkField).trim() : me.field;
          if (!s.telegramOrderLinkField) {
            st.cms.settings = s;
            st.cms.settings.telegramOrderLinkField = cfgField;
          }
          const sampleOrd = st.orders.find(o => o && normStatus(o.status) === "success" && o[cfgField]) || {
            id: "DHTEST888888",
            email: "khachhang_mau@gmail.com",
            pkgId: "t1",
            pkgName: "Gói 1 tháng",
            pkgData: "100GB",
            qty: 1,
            expDate: addDaysDmy(day0(NOW()), 30),
            [cfgField]: `${me.PD}/v1/VPNTrinhHg?OwO=sample_test_token#VPNTrinhHg`
          };
          const res = await sendTelegramOrderActivationNotify(env, KV, st.cms, sampleOrd, "new", log, true);
          await flushLog(KV, log);
          return J(res, res.ok ? 200 : 400);
        }

        // Endpoint Kích hoạt gửi Backup sang Telegram Channel ngay lập tức
        if (p === "/api/admin/telegram/backup_now" && m === "POST") {
          const b = await body();
          const actionReason = b.reason || "Admin gửi thủ công";
          const detailDiff = b.detail || "";
          const res = await runTelegramBackup(env, actionReason, detailDiff, reqIsTest);
          log(res.ok ? "ok" : "warn", "admin", "Bắn Backup Telegram", `${actionReason} · ${res.keyTitle}`);
          await flushLog(KV, log);
          return J(res, res.ok ? 200 : 502);
        }
        // Xuất báo cáo Chi phí Vốn & Hoa hồng (.xlsx chuẩn Excel hoặc fallback .csv) sang Telegram Channel
        if (p === "/api/admin/telegram/cost_report" && m === "POST") {
          const b = await body();
          const xlsxBase64 = typeof b.xlsxBase64 === "string" ? b.xlsxBase64.trim() : "";
          const csvContent = typeof b.csvContent === "string" ? b.csvContent : "";
          if ((!xlsxBase64 && !csvContent.trim()) || xlsxBase64.length > 7 * 1024 * 1024 || csvContent.length > 5 * 1024 * 1024) {
            return J({ ok: false, error: "Nội dung báo cáo chi phí không hợp lệ" }, 400);
          }
          const botToken = String(env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN || "").trim();
          const chatId = String(env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID || "").trim();
          if (!botToken || !chatId) {
            return J({
              ok: false,
              error: "Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID"
            }, 400);
          }
          const isXlsx = Boolean(xlsxBase64);
          const rawName = String(b.filename || (isXlsx ? "Bao_Cao_Chi_Phi_Von.xlsx" : "Bao_Cao_Chi_Phi_Von.csv")).replace(/[^a-zA-Z0-9._-]/g, "_");
          const filename = isXlsx
            ? (rawName.toLowerCase().endsWith(".xlsx") ? rawName : `${rawName}.xlsx`)
            : (rawName.toLowerCase().endsWith(".csv") ? rawName : `${rawName}.csv`);
          let fileBlob;
          if (isXlsx) {
            const bin = atob(xlsxBase64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            fileBlob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
          } else {
            fileBlob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
          }
          const sm = b.summary && typeof b.summary === "object" ? b.summary : {};
          const captionLines = ["📊 <b>BÁO CÁO CHI PHÍ VỐN & HOA HỒNG</b>", `📅 <b>Phạm vi:</b> ${htmlEscape(String(sm.scopeLabel || "Tất cả thời gian"))}`, `💰 <b>Tổng chi phí vốn (tiền thật):</b> <b>¥${htmlEscape(String(sm.totalCostCny ?? 0))} CNY</b> (${Number(sm.cashVnd || 0).toLocaleString("en-US")} đ · ${Number(sm.cashCount || 0)} gói)`, `🎁 <b>Gói mua bằng hoa hồng (0 CNY):</b> ¥${htmlEscape(String(sm.commUsedCny ?? 0))} CNY (${Number(sm.commCount || 0)} gói)`, `🪙 <b>Hoa hồng còn dư hiện tại:</b> ¥${htmlEscape(String(sm.commRemainingCny ?? 0))} CNY`, `⏰ <b>Xuất lúc:</b> ${htmlEscape(String(sm.exportedAt || fmtBank(Date.now())))} (UTC+7)`];
          const formData = new FormData();
          formData.append("chat_id", chatId);
          formData.append("caption", captionLines.join("\n"));
          formData.append("parse_mode", "HTML");
          formData.append("document", fileBlob, filename);
          try {
            const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, { method: "POST", body: formData });
            const tgData = await tgRes.json().catch(() => ({ ok: false, description: `HTTP ${tgRes.status}` }));
            if (!tgRes.ok || !tgData || !tgData.ok) {
              const errMsg = (tgData && (tgData.description || tgData.error)) || `HTTP ${tgRes.status}`;
              log("warn", "admin", "Xuất Excel báo cáo Vốn Telegram lỗi", errMsg);
              await flushLog(KV, log);
              return J({ ok: false, error: errMsg }, 502);
            }
            log("ok", "admin", "Xuất Excel báo cáo Vốn Telegram", `${filename} · ¥${sm.totalCostCny ?? 0} CNY`);
            await flushLog(KV, log);
            return J({
              ok: true,
              filename,
              messageId: tgData.result?.message_id || null
            });
          } catch (err) {
            return J({
              ok: false,
              error: (err && err.message) || "Không kết nối được Telegram API"
            }, 502);
          }
        }
        if (p === "/api/admin/telegram/backup_kv_now" && m === "POST") {
          const res = await runTelegramKvBackup(env);
          log(res.ok ? "ok" : "warn", "admin", "Bắn Backup KV Telegram", `${res.keysCount} keys`);
          await flushLog(KV, log);
          return J(res);
        }
        if (p === "/api/admin/telegram/reset_stt" && m === "POST") {
          for (const sk of ["TG_BACKUP_STATE_PROD", "TG_BACKUP_STATE_TEST"]) {
            const stObj = safeJson(await KV.get(sk), null);
            if (stObj && typeof stObj === "object") {
              stObj.stt = 0;
              await KV.put(sk, JSON.stringify(stObj));
            }
          }
          log("warn", "admin", "Reset STT Telegram Backup về 01");
          await flushLog(KV, log);
          return J({ ok: true });
        }
        // ----- Quota hệ thống (Cloudflare GraphQL Analytics + Google Script)
        if (p === "/api/admin/quota" && m === "GET") return J(await quotaReport(env));

        // ----- Xóa giao dịch khỏi D1 thật sự (từng dòng, dùng cho nút Xóa ở admin.html)
        const delTxM = p.match(/^\/api\/admin\/tx\/(\d+)\/delete$/);
        if (delTxM && m === "POST") {
          const id = Number(delTxM[1]);
          const r = await d1(env, "/api/admin/transactions/delete", { method: "POST", body: { ids: [id] } });
          log(r.ok ? "warn" : "error", "admin", "Xóa giao dịch D1", `#${id} ${r.ok ? "" : (r.data && r.data.error) || r.status}`);
          await flushLog(KV, log);
          return J(r.data || { ok: false }, r.ok ? 200 : r.status || 502);
        }
        if (p === "/api/admin/tx/delete" && m === "POST") {
          const b = await body();
          const ids = [...new Set(arr(b.ids).map(x => Number(x)).filter(n => Number.isFinite(n) && n > 0))];
          if (!ids.length) return J({ ok: false, error: "Danh sách ID cần xóa đang trống" }, 400);
          const r = await d1(env, "/api/admin/transactions/delete", { method: "POST", body: { ids } });
          const summary = ids.length > 8 ? `${ids.length} dòng (#${ids[0]}..#${ids[ids.length - 1]})` : ids.join(",");
          log(r.ok ? "warn" : "error", "admin", "Xóa hàng loạt giao dịch D1", `${summary} ${r.ok ? "" : (r.data && r.data.error) || r.status}`);
          await flushLog(KV, log);
          return J(r.data || { ok: false }, r.ok ? 200 : r.status || 502);
        }

        // ----- Rà quét (làm sạch Info) / Map lại link vào ô info của đơn hàng (CHỈ CỤC BỘ TRÊN WEB NÀY)
        if (p === "/api/admin/relink" && m === "POST") {
          const b = await body(), st = await st0(), me = getMe(url, env, st.cms);
          const myNum = Number(me.field.slice(4));
          const opts = {
            fields: [myNum],
            scope: b.scope === "all" ? "all" : "dead",
            expired: b.expired || "all",
            includeManual: !!b.includeManual
          };
          const picks = new Set(arr(b.picks).map((x) => x.id + "|" + x.field)), apply = b.mode === "apply";
          if (!apply) {
            if (b.action === "remap") {
              const { items } = await relinkMap(env, url, st, me, opts);
              return J({
                ok: true,
                isTest: st.isTest,
                field: me.field,
                items,
                remoteOk: true
              });
            }
            const { items } = await relinkScan(env, url, st, opts);
            return J({
              ok: true,
              isTest: st.isTest,
              field: me.field,
              items,
              remoteOk: true
            });
          }

          if (!st.sbOk) {
            return J({
              ok: false,
              isTest: st.isTest,
              error: st.sbError || "Lỗi kết nối Supabase, không thể áp dụng thay đổi"
            }, 503);
          }
          if (!(await acquire(KV))) {
            return J({
              ok: false,
              isTest: st.isTest,
              error: "Hệ thống đang xử lý thao tác Quét / Map lại, vui lòng đợi vài giây rồi thử lại!"
            }, 429);
          }
          try {
            if (b.backupBeforeAction === true) {
              const actionReason = b.action === "remap" ? "Áp dụng Map lại link" : "Áp dụng Làm sạch ô Info";
              const bk = await runTelegramBackup(env, `${actionReason} (Cục bộ ${me.field})`, "", st.isTest);
              if (!bk || !bk.ok) {
                log("error", "admin", "Hủy Quét/Map lại do backup Telegram thất bại", (bk && bk.error) || "Lỗi Telegram");
                await flushLog(KV, log);
                return J({
                  ok: false,
                  isTest: st.isTest,
                  backupFailed: true,
                  error: (bk && bk.error) || "Gửi backup Telegram thất bại! Thao tác Làm sạch / Map lại đã bị chặn để bảo vệ dữ liệu."
                }, 502);
              }
            }
            if (b.action === "remap") {
              const { items } = await relinkMap(env, url, st, me, opts);
              let n = 0;
              const appliedItems = [];
              const sb = getSupabase(env, st.isTest);
              for (const it of items) {
                if (!picks.has(it.id + "|" + it.field)) continue;
                const od = st.orders.find((x) => x && normId(x.id) === normId(it.id));
                if (!od) continue;
                od[it.field] = it.to;
                if (od.lockInfo) delete od.lockInfo[it.field];
                n++;
                appliedItems.push({ id: od.id, field: it.field, to: it.to });
                // v1 — 2026-11-06 20:15 (UTC+7) — Khôi phục cả origBackup2 cho Link Combo khi Map lại link
                const lTarget = st.links.find(l => l && String(l.masked || "").trim() === it.to);
                if (lTarget) {
                  lTarget.orderId = od.id;
                  if (od.expDate) {
                    lTarget.expDate = isLifetime(od.expDate) ? "Vĩnh viễn" : od.expDate;
                  }
                  if (!isExpiredOrder(od, NOW()) && (lTarget.isLocked || isLockOrig(lTarget.orig))) {
                    lTarget.isLocked = false;
                    if (isLockOrig(lTarget.orig) && lTarget.origBackup) {
                      lTarget.orig = lTarget.origBackup;
                      delete lTarget.origBackup;
                    }
                    if (lTarget.isCombo && !lTarget.orig2 && lTarget.origBackup2) {
                      lTarget.orig2 = lTarget.origBackup2;
                      delete lTarget.origBackup2;
                    }
                  }
                  st.dL = true;
                }
                if (sb) await sb.patchOrder(od.id, {
                  [it.field]: od[it.field],
                  ...(od.lockInfo ? { lockInfo: od.lockInfo } : {})
                });
              }
              if (st.dL) await persist(KV, st);
              log("ok", "admin", "Map lại link vào đơn hàng (cục bộ)", `${n} ô`);
              await flushLog(KV, log);
              return J({
                ok: true,
                isTest: st.isTest,
                applied: n,
                field: me.field,
                items: appliedItems
              });
            }
            const { items } = await relinkScan(env, url, st, opts);
            let n = 0;
            const appliedItems = [];
            const sb = getSupabase(env, st.isTest);
            for (const it of items) {
              if (!picks.has(it.id + "|" + it.field)) continue;
              const od = st.orders.find((x) => x && normId(x.id) === normId(it.id));
              if (!od) continue;
              od[it.field] = "";
              if (od.lockInfo) delete od.lockInfo[it.field];
              n++;
              appliedItems.push({ id: od.id, field: it.field, to: "" });
              if (sb) await sb.patchOrder(od.id, {
                [it.field]: "",
                ...(od.lockInfo ? { lockInfo: od.lockInfo } : {})
              });
            }
            log("ok", "admin", "Làm sạch URL trong ô info của đơn (cục bộ)", `${n} ô`);
            await flushLog(KV, log);
            return J({
              ok: true,
              isTest: st.isTest,
              applied: n,
              field: me.field,
              items: appliedItems
            });
          } finally {
            await KV.delete("GLOBAL_FULFILL_LOCK");
          }
        }

        // Giao dịch D1 (worker giữ secret, trình duyệt không cần biết)
        if (p === "/api/admin/tx" && m === "GET") {
          const r = await d1(env, "/api/admin/transactions" + url.search);
          if (!r.ok) {
            const detail = (r.data && (r.data.details || r.data.error)) || (r.status === 0 ? "Không thể kết nối đến D1 Payment Webhook" : `D1 trả về lỗi HTTP ${r.status}`);
            const errMsg = `[D1 /api/admin/transactions] ${detail}`;
            return J({
              ok: false,
              error: errMsg,
              transactions: [],
              status: r.status
            }, r.status >= 400 && r.status < 600 ? r.status : 502);
          }
          return J(r.data || { ok: true, transactions: [] }, 200);
        }
        const tm = p.match(/^\/api\/admin\/tx\/(\d+)\/(approve|reject)$/);
        if (tm && m === "POST") {
          const b = await body(), r = await d1(env, `/api/admin/reviews/${tm[1]}/${tm[2]}`, { method: "POST", body: b });
          log(r.ok ? "ok" : "error", "admin", tm[2] === "approve" ? "Ép khớp giao dịch" : "Từ chối giao dịch", `#${tm[1]} ${b.orderId || ""} ${r.ok ? "" : (r.data && r.data.error) || r.status}`, b.orderId);
          await flushLog(KV, log);
          if (r.ok && tm[2] === "approve" && b.orderId) {
            const st = await st0(), o = st.orders.find((x) => x && normId(x.id) === normId(b.orderId));
            if (o && normStatus(o.status) !== "success") {
              o.status = "success";
              const sb = getSupabase(env, st.isTest);
              if (sb) await sb.upsert(o).catch(() => {});
            }
          }
          return J(r.data || { ok: false }, r.ok ? 200 : r.status || 502);
        }
        if (p === "/api/admin/tx/clear" && m === "POST") {
          const r = await d1(env, "/api/admin/transactions/clear", { method: "POST" });
          log("warn", "admin", "Làm sạch giao dịch D1", r.ok ? `Đã xóa ${r.data && r.data.deleted} dòng` : "Lỗi D1");
          await flushLog(KV, log);
          return J(r.data || { ok: false }, r.ok ? 200 : r.status || 502);
        }

        // ===== Đơn hàng: upsert 1 đơn theo admin.html v2
        //  · newId: đổi Mã đơn của chính đơn đó (đồng bộ link/yêu cầu dung lượng/vệ tinh) · lockAuto: KHÔNG chạy automation (cấp link, sync 3 web)
        //  · lockExpiry (hoặc settings.lockExpiry): expDate của đơn có sẵn KHÔNG bao giờ đổi (vẫn cho sửa riêng days/bonusDays) · unlockInfo: ["info1",...] mở khóa ô đã sửa tay
        //  · Bank -> totalVnd, Alipay/Weixin -> totalCny · KHÔNG tự sửa totalVnd/totalCny/days/expDate của dữ liệu cũ
        if (p === "/api/admin/order" && m === "POST") {
          const b = await body(), id = normId(b.id);
          const st = await st0(), me = getMe(url, env, st.cms), s = st.cms.settings || {};
          let o = st.orders.find((x) => x && normId(x.id) === id);
          const isNew = !o;
          if (isNew && !/^DH[A-Z0-9]{10}$/.test(id)) return J({ ok: false, error: "Mã đơn phải dạng DH + 10 ký tự" }, 400);
          const lockAuto = b.lockAuto === true || s.lockFulfill === true || isAutoFulfillDisabled(env, st.cms), lockExp = !isNew && (b.lockExpiry === true || !!s.lockExpiry);
          let renamedFrom = "", nid = id;
          if (!isNew && b.newId !== undefined && normId(b.newId) !== id) {
            nid = normId(b.newId);
            if (!/^DH[A-Z0-9]{10}$/.test(nid)) return J({ ok: false, error: "Mã đơn mới phải dạng DH + 10 ký tự" }, 400);
            const r = await applyRename(KV, st, id, nid);
            if (r < 0) return J({ ok: false, error: "Mã đơn mới đã tồn tại" }, 409);
            renamedFrom = id;
            o = st.orders.find((x) => x && normId(x.id) === nid);
            log("warn", "admin", "Đổi mã đơn", `${id} → ${nid}`, nid);
          }
          if (isNew) {
            const now = NOW();
            o = {
              id,
              createdTs: now,
              date: fmtBank(now),
              dateCreated: dmy(now),
              orderType: "new",
              email: "",
              nickname: "",
              zalo: "",
              method: "Ngân hàng VN",
              pkg: "",
              pkgName: "",
              pkgData: "",
              totalVnd: "",
              totalCny: "",
              days: "",
              expDate: "",
              status: "pending",
              info1: "",
              info2: "",
              info3: "",
              reason: "",
              needSupport: false,
              lockInfo: {}
            };
            st.orders.unshift(o);
          }
          const prevExp = o.expDate, prevDays = o.days, hadPrevDays = "days" in o;
          const prevStatus = normStatus(o.status);
          const isManualEdit = b.manualEdit === true;
          for (const k of ["email", "nickname", "zalo", "method", "status", "expDate", "days", "bonusDays", "reason", "info1", "info2", "info3", "totalVnd", "totalCny", "qty", "startDate", "queuedOf", "groupId"]) {
            if (b[k] === undefined) continue;
            if (lockExp && k === "expDate") continue;
            if (k.startsWith("info")) {
              // Server-side Routing Check: Chỉ cho phép lưu ô thuộc quyền sở hữu của Web này (me.field)
              if (k !== me.field) {
                continue; // Bỏ qua hoàn toàn, bảo vệ dữ liệu của web khác
              }
              o[k] = String(b[k]);
              if (isManualEdit && o[k]) {
                (o.lockInfo = o.lockInfo || {})[k] = true;
              } else if (isManualEdit && !o[k] && o.lockInfo) {
                delete o.lockInfo[k];
              }
              continue;
            }
            if (k === "totalVnd" || k === "totalCny" || k === "days" || k === "qty" || k === "bonusDays") {
              o[k] = numOrEmpty(b[k]);
              continue;
            }
            if (k === "startDate" || k === "queuedOf" || k === "groupId") {
              const v = String(b[k] || "").trim();
              o[k] = k === "queuedOf" && v ? normId(v) : v;
              continue;
            }
            o[k] = b[k];
          }
          for (const k of arr(b.unlockInfo)) if (k === me.field && o.lockInfo) delete o.lockInfo[k];
          if (b.pkgId && PKGS[b.pkgId]) {
            const pk = PKGS[b.pkgId];
            Object.assign(o, {
              pkgId: b.pkgId,
              pkgName: pk.n,
              pkgData: pk.d,
              pkg: pkgStr(pk)
            });
          }
          if (b.expDate && !lockExp && b.expDate !== prevExp) o.expFinal = true;
          const u = b.upg;
          if (u === "verify") {
            o.isUpgrade = true;
            o.pendingUpgrade = o.pendingUpgrade || { ts: NOW(), amount: 0 };
            o.upgradeStatus = "pending";
          }
          else if (u === "success") {
            if (o.pendingUpgrade) {
              applyUpgrade(o, st);
              ctx.waitUntil(d1(env, "/api/admin/upgrades/resolve", { method: "POST", body: { orderId: o.id, status: "success" } }));
            } else {
              o.isUpgrade = true;
              o.upgradeStatus = "success";
            }
          }
          else if (u === "reject") {
            o.isUpgrade = true;
            o.pendingUpgrade = null;
            o.upgradeStatus = "failed";
            ctx.waitUntil(d1(env, "/api/admin/upgrades/resolve", {
              method: "POST",
              body: { orderId: o.id, status: "cancelled" }
            }));
          }
          else if (u === "none") {
            o.isUpgrade = false;
            o.pendingUpgrade = null;
            o.upgradeStatus = null;
          }
          if (lockExp) {
            o.expDate = prevExp;
            o.expFinal = true;
          }
          let kind = null;
          if (normStatus(o.status) === "success") {
            o.status = "success";
            // Khi đơn chuyển từ trạng thái khác sang success: ghi nhận paidAt nếu chưa có
            if (prevStatus !== "success" && !o.paidAt) {
              o.paidAt = NOW();
              // Cho phép fulfillOrder tính lại HSD chính xác theo ngày duyệt thành công (trừ khi Admin đã khóa hạn hoặc sửa tay)
              if (!lockExp && b.expDate === prevExp) {
                o.expFinal = false;
              }
            }
            if (isOrderQueued(o, NOW())) {
              if (o.expDate) o.expFinal = true;
              kind = "queued";
            } else if (!lockAuto) {
              applyQueuedSubDecision(st, o);
              kind = fulfillOrder(st, o, me, log);
            }
          }
          if (!lockExp && o.expDate !== undefined) {
            const normExp = isLifetime(o.expDate) ? "Vĩnh viễn" : String(o.expDate || "").trim();
            for (const l of st.links) {
              if (l && (normId(l.orderId) === normId(o.id) || l.masked === o.info1 || l.masked === o.info2 || l.masked === o.info3)) {
                if (l.expDate !== normExp) {
                  l.expDate = normExp;
                  st.dL = true;
                }
              }
            }
          }
          const stNorm = normStatus(o.status);
          if (stNorm === "pending") {
            for (const l of st.links) {
              if (l && normId(l.orderId) === normId(o.id) && !l.isLocked) {
                lockLink(l);
                st.dL = true;
              }
            }
          } else if (stNorm === "failed") {
            const before = st.links.length;
            st.links = st.links.filter((l) => !(l && normId(l.orderId) === normId(o.id)));
            if (st.links.length !== before) st.dL = true;
          }
          const sb = getSupabase(env, st.isTest);
          if (!sb) {
            return J({ ok: false, error: "Chưa cấu hình SUPABASE_KEY / SUPABASE_URL" }, 503);
          }
          if (renamedFrom) await sb.delete(renamedFrom, renamedFrom).catch(() => {});
          try {
            await sb.upsert(o);
          } catch (sbErr) {
            log("error", "order", `Lỗi Supabase khi Admin lưu đơn (${st.isTest ? "ALL_ORDERS_TEST" : "ALL_ORDERS"})`, `${o.id}: ${sbErr.message || String(sbErr)}`, o.id);
            await flushLog(KV, log);
            return J({
              ok: false,
              error: "Lỗi lưu đơn vào Supabase: " + (sbErr.message || String(sbErr))
            }, 503);
          }
          if (st.dL || st.dP) await persist(KV, st);
          log("info", "admin", "Lưu đơn", `${o.id} → ${o.status}${kind ? " / " + kind : ""}${lockAuto ? " [khóa fulfillment]" : ""}${isManualEdit ? " [sửa tay]" : ""}${lockExp ? " [khóa hạn]" : ""}`, o.id);
          await flushLog(KV, log);
          if (stNorm === "success" && b.sendMail === true) {
            mailFor(ctx, env, st, o, o.orderType === "renew" ? "renew" : "new", me, KV);
          } else if (stNorm === "success" && prevStatus !== "success") {
            const np = buildOrderNoticeForKind(o, o.orderType === "renew" ? "renew" : "new");
            if (np) ctx.waitUntil(appendOrderNotices(KV, np).catch(() => {}));
          } else if (stNorm === "failed" && prevStatus !== "failed") {
            const fp = buildOrderNoticeForKind(o, "failed");
            if (fp) ctx.waitUntil(appendOrderNotices(KV, fp).catch(() => {}));
          }
          if (renamedFrom) {
            if (stNorm === "pending" && isBankMethod(o.method)) ctx.waitUntil(d1Register(env, url, o, o.orderType || "new"));
          }
          return J({
            ok: true,
            order: o,
            kind,
            renamedFrom: renamedFrom || undefined
          });
        }
        if (p === "/api/admin/order" && m === "DELETE") {
          const rawParamId = String(url.searchParams.get("id") || "").trim();
          const id = normId(rawParamId), st = await st0();
          const isTest = reqIsTest;
          const sb = getSupabase(env, isTest);
          if (!sb) return J({ ok: false, error: "Chưa cấu hình SUPABASE_KEY / SUPABASE_URL" }, 503);
          const oTarget = st.orders.find((x) => x && (normId(x.id) === id || x.id === rawParamId));
          const rawId = oTarget ? oTarget.id : rawParamId;

          // Xóa đơn trên Supabase đồng bộ trước khi thu hồi link và phản hồi
          try {
            await sb.delete(id, rawId);
          } catch (sbDelErr) {
            log("error", "admin", "Lỗi xóa đơn trên Supabase", `${rawId}: ${sbDelErr.message || String(sbDelErr)}`, id);
            await flushLog(KV, log);
            return J({
              ok: false,
              error: "Lỗi xóa đơn trên Supabase: " + (sbDelErr.message || String(sbDelErr))
            }, 503);
          }

          // Thu hồi và chuyển tất cả link sub của đơn này sang DEAD_LINKS
          const orderLinks = st.links.filter((l) => l && (normId(l.orderId) === id || (oTarget && [oTarget.info1, oTarget.info2, oTarget.info3].includes(l.masked))));
          if (orderLinks.length) {
            const tb = await loadTombs(KV);
            let dead = arr(safeJson(await KV.get("DEAD_LINKS"), []));
            for (const l of orderLinks) {
              lockLink(l);
              if (l.id && !tb.some((t) => t.id === l.id)) tb.push({ id: l.id, ts: Date.now() });
              dead = dead.filter((d) => d && d.id !== l.id);
              dead.unshift({
                ...l,
                deadTs: NOW(),
                deadDate: new Date(NOW()).toISOString()
              });
            }
            await saveTombs(KV, tb);
            await KV.put("DEAD_LINKS", JSON.stringify(dead));
            st.links = st.links.filter((l) => !orderLinks.includes(l));
            st.dL = true;
          }

          st.orders = st.orders.filter((x) => !(x && (normId(x.id) === id || x.id === rawId)));
          st.dO = true;
          await persist(KV, st);

          log("warn", "admin", "Xóa đơn & Thu hồi Link", `${rawId} (${id}) · Thu hồi ${orderLinks.length} link sub`, id);
          await flushLog(KV, log);
          return OK();
        }

        if (p === "/api/trigger_github" && m === "POST") {
          try {
            const { repo, workflow } = await body();
            if (!env.GH_PAT) return J({ error: "Chưa cấu hình GH_PAT!" }, 500);
            if (!repo || !workflow) return J({ error: "Thiếu repo hoặc workflow!" }, 400);
            const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
              method: "POST",
              headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${env.GH_PAT}`,
                "User-Agent": "VPN-TrinhHg-Cloudflare-Worker",
                "Content-Type": "application/json"
              },
              body: JSON.stringify({ ref: "main" })
            });
            if (!r.ok) return J({ error: await r.text() }, r.status);
            return OK();
          } catch (e) {
            return J({ error: (e && e.message) || "GitHub error" }, 500);
          }
        }
        if (p === "/api/gc" && m === "POST") {
          try {
            const reqBody = await request.json().catch(() => ({}));
            const dryRun = !!(reqBody && reqBody.dryRun);
            const legacy = ["MAP_", "SUB_DATA_", "ORIG_URL_", "LOCK_"], del = [];
            const counts = { MAP_: 0, SUB_DATA_: 0, ORIG_URL_: 0, LOCK_: 0 };
            let cursor = "";
            do {
              const list = await KV.list({ cursor: cursor || undefined });
              for (const k of list.keys) {
                const matchedPrefix = legacy.find((x) => k.name.startsWith(x));
                if (matchedPrefix) {
                  del.push(k.name);
                  counts[matchedPrefix]++;
                }
              }
              cursor = list.list_complete ? "" : list.cursor || "";
            } while (cursor);
            if (dryRun) {
              return J({
                ok: true,
                dryRun: true,
                total: del.length,
                counts,
                keys: del.slice(0, 200),
                truncated: del.length > 200
              });
            }
            for (let i = 0; i < del.length; i += 50) await Promise.all(del.slice(i, i + 50).map((k) => KV.delete(k)));
            log("ok", "admin", "Dọn KV", `${del.length} key rác`);
            await flushLog(KV, log);
            return J({ ok: true, dryRun: false, deleted: del.length, total: del.length, counts });
          } catch (e) {
            return J({ error: (e && e.message) || "GC error" }, 500);
          }
        }

        // ----- Link đã xóa (tab "Đã xóa"): ghi/khôi phục đồng bộ với tombstone
        if (p === "/api/deadlinks" && m === "POST") {
          const text = await request.text();
          let list;
          try {
            list = JSON.parse(text);
            if (!Array.isArray(list)) throw 0;
          } catch { return J({ error: "JSON không hợp lệ" }, 400);
          }
          const prev = arr(safeJson(await KV.get("DEAD_LINKS"), [])), prevIds = new Set(prev.map((d) => d && d.id)), newIds = new Set(list.map((d) => d && d.id));
          let tb = await loadTombs(KV);
          const have = new Set(tb.map((t) => t.id));
          for (const id of newIds) if (id && !have.has(id)) tb.push({ id, ts: Date.now() }); // vừa bị xóa -> tombstone
          tb = tb.filter((t) => !(prevIds.has(t.id) && !newIds.has(t.id))); // bị gỡ khỏi "Đã xóa" (Khôi phục) -> bỏ tombstone
          await saveTombs(KV, tb);
          await KV.put("DEAD_LINKS", text);
          return OK();
        }
        if (p === "/api/deadlinks" && m === "DELETE") { // Xóa hết lịch sử: vẫn GIỮ tombstone để link không sống lại
          const prev = arr(safeJson(await KV.get("DEAD_LINKS"), [])), tb = await loadTombs(KV), have = new Set(tb.map((t) => t.id));
          for (const d of prev) if (d && d.id && !have.has(d.id)) tb.push({ id: d.id, ts: Date.now() });
          await saveTombs(KV, tb);
          await KV.delete("DEAD_LINKS");
          return OK();
        }

        // Quản lý cấu hình Kết nối & API (write-only cho secret keys, ưu tiên KV -> fallback Cloudflare ENV)
        if (p === "/api/admin/secrets" && m === "GET") {
          const saved = await loadRawUiSecrets(KV);
          return J({ ok: true, secrets: buildSecretsStatus(rawEnv, saved) });
        }
        if (p === "/api/admin/secrets" && m === "POST") {
          const b = await body();
          const saved = await loadRawUiSecrets(KV);
          const updatedKeys = [];
          const clearedKeys = [];
          const incoming = (b && b.values && typeof b.values === "object") ? b.values : {};
          for (const k of UI_SECRET_KEYS) {
            if (!Object.prototype.hasOwnProperty.call(incoming, k)) continue;
            const val = String(incoming[k] ?? "").trim();
            if (WRITE_ONLY_SECRET_KEYS.has(k)) {
              // Write-only: bỏ trống = giữ nguyên giá trị cũ trong KV (không xóa nhầm)
              if (val) {
                saved[k] = val;
                updatedKeys.push(k);
              }
            } else {
              if (val) {
                saved[k] = val;
                updatedKeys.push(k);
              } else if (Object.prototype.hasOwnProperty.call(saved, k)) {
                delete saved[k];
                clearedKeys.push(k);
              }
            }
          }
          for (const ck of arr(b && b.clear)) {
            if (UI_SECRET_KEYS.includes(ck) && Object.prototype.hasOwnProperty.call(saved, ck)) {
              delete saved[ck];
              clearedKeys.push(ck);
            }
          }
          await KV.put("ADMIN_SECRETS", JSON.stringify(saved));
          if (updatedKeys.length || clearedKeys.length) {
            log("ok", "admin", "Cập nhật Kết nối & API", [updatedKeys.length ? `lưu: ${updatedKeys.join(", ")}` : "", clearedKeys.length ? `xóa KV: ${clearedKeys.join(", ")}` : ""].filter(Boolean).join(" · "));
            await flushLog(KV, log);
          }
          return J({ ok: true, updated: updatedKeys, cleared: clearedKeys, secrets: buildSecretsStatus(rawEnv, saved) });
        }
        if (p === "/api/admin/secrets/test" && m === "POST") {
          const b = await body();
          try {
            const res = await testSecretGroup(String(b.group || ""), env, (b && b.values && typeof b.values === "object") ? b.values : {});
            return J(res, 200);
          } catch (e) {
            return J({ ok: false, error: (e && e.message) || String(e) }, 200);
          }
        }

        // Thông báo riêng theo từng đơn hàng (gộp chung trong 1 key KV duy nhất: NOTICES.orders, hỗ trợ đơn lẻ & hàng loạt)
        if (p === "/api/admin/order_notice" && m === "POST") {
          const b = await body();
          const listToPush = Array.isArray(b.items) ? b.items : [b];
          const valid = listToPush.filter((it) => it && /^DH[A-Z0-9]{6,20}$/i.test(normId(it.orderId)));
          if (!valid.length) {
            return J({ ok: false, error: "Mã đơn hàng không hợp lệ" }, 400);
          }
          const res = await appendOrderNotices(KV, valid);
          return J({ ok: true, added: res.added, item: res.item, notices: res.notices });
        }

        // Thông báo hệ thống (/api/notices) đọc/ghi vào NOTICES.system, giữ nguyên NOTICES.orders
        if (p === "/api/notices") {
          if (m === "GET") {
            const store = await loadNoticesStore(KV);
            return J(store.system);
          }
          if (m === "POST") {
            const parsed = await body();
            if (!Array.isArray(parsed)) return J({ error: "NOTICES system must be an array" }, 400);
            const store = await loadNoticesStore(KV);
            store.system = parsed;
            await saveNoticesStore(KV, store);
            return OK();
          }
        }

        const MAP = {
          "/api/deadlinks": ["DEAD_LINKS", "[]"],
          "/api/cms": ["ALL_CMS", "{}"],
          "/api/devices": ["ADMIN_DEVICES", "[]"],
          "/api/data_requests": ["ALL_DATA_REQUESTS", "[]"],
          "/api/link_pool": ["LINK_POOL", "[]"],
          "/api/guides": ["GUIDES", "{}"]
        };
        if (MAP[p]) {
          const [key, def] = MAP[p];
          if (m === "GET") return RAW((await KV.get(key)) || def);
          if (m === "POST") {
            const text = await request.text();
            let parsed;
            try {
              parsed = JSON.parse(text);
            } catch { return J({ error: "JSON không hợp lệ" }, 400);
            }
            let finalText = text;
            if (p === "/api/cms" && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              let outObj = { ...parsed };
              if (parsed._partial === true) {
                const cur = safeJson(await KV.get(key), {}) || {};
                const { _partial, ...patch } = parsed;
                outObj = { ...cur };
                for (const [pk, pv] of Object.entries(patch)) {
                  if ((pk === "settings" || pk === "sales" || pk === "footer") && pv && typeof pv === "object" && !Array.isArray(pv)) {
                    outObj[pk] = {
                      ...(cur[pk] && typeof cur[pk] === "object" ? cur[pk] : {}),
                      ...pv
                    };
                  } else {
                    outObj[pk] = pv;
                  }
                }
              }
              delete outObj.guides;
              delete outObj.packages;
              finalText = JSON.stringify(outObj);
            }
            await KV.put(key, finalText);
            return OK();
          }
          if (m === "DELETE") {
            await KV.delete(key);
            return OK();
          }
        }

        return J({ ok: false, error: "Not found", path: p }, 404);
      }

      // ================================================================ FRONTEND ASSETS
      try {
        if (env.ASSETS && typeof env.ASSETS.fetch === "function") return await env.ASSETS.fetch(request);
      }
      catch (e) {
        console.error("ASSETS error:", e && e.message || e);
      }
      return new Response("API Online - " + p, { status: 200, headers: CORS });
    } catch (unhandledErr) {
      console.error("Worker unhandled fetch error:", unhandledErr && (unhandledErr.stack || unhandledErr.message) || unhandledErr);
      return new Response(JSON.stringify({
        ok: false,
        error: "Worker internal error",
        message: String(unhandledErr && unhandledErr.message || unhandledErr)
      }), {
        status: 500,
        headers: {
          ...CORS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runCron(env, ctx, {}));
  }
};

// ====================================================================
// CRON (mỗi 15 phút): khóa link, luân chuyển node (MỖI LẦN CRON CHẠY), mail (19h), dọn "Đã xóa" > 48h, thử lại đăng ký D1
// persist() đã tự lọc tombstone nên link vừa bị admin xóa không thể bị cron ghi sống lại, kể cả khi state được load trước lúc admin xóa.
// ====================================================================
async function runCron(rawEnv, ctx, opt) {
  const KV = getKV(rawEnv), log = mkLog();
  const env = await withUiSecrets(rawEnv, KV);
  const now = NOW();
  const st = await loadAll(KV, env), s = st.cms.settings || {}, me = getMe(null, env, st.cms);
  const hr = vn(now).h, today = dmy(now);
  let locked = 0, migrated = 0, delNodes = 0, mails = 0, d1Retry = 0, deadDel = 0, noticesPruned = 0;

  // Đồng bộ HSD chuẩn từ Supabase vào st.links theo orderId (hoặc fallback theo link masked) trước khi quét hạn
  if (st.sbOk && st.orders.length > 0) {
    const orderMap = new Map();
    const orderByLink = new Map();
    for (const o of st.orders) {
      if (o && o.id) orderMap.set(normId(o.id), o);
      if (o) {
        ["info1", "info2", "info3"].forEach((kf) => {
          if (o[kf]) orderByLink.set(String(o[kf]).trim(), o);
        });
      }
    }
    for (const l of st.links) {
      if (!l || l.manualExp === true) continue;
      const od = (l.orderId && orderMap.get(normId(l.orderId))) || (l.masked && orderByLink.get(String(l.masked).trim()));
      if (od && od.expDate !== undefined) {
        const odExp = isLifetime(od.expDate) ? "Vĩnh viễn" : String(od.expDate || "").trim();
        if (l.expDate !== odExp) {
          l.expDate = odExp;
          st.dL = true;
        }
      }
    }
  }

  // 1. Khóa link: đúng 00:00:00 UTC+7 ngày hết hạn là khóa link sub ẩn và đổi nguồn dabikhoa
  for (const l of st.links) {
    if (!l || l.isLocked || !l.expDate || isLifetime(l.expDate)) continue;
    if (now >= lockAt(l.expDate)) {
      lockLink(l);
      locked++;
      st.dL = true;
      log("warn", "cron", "Khóa link hết hạn", `${l.email} · HSD ${l.expDate}`, l.orderId);
    }
  }

  // 1.5. Kích hoạt tự động Đơn gối đầu khi đã tới ngày bắt đầu (startDate <= hôm nay)
  if (st.sbOk && !isAutoFulfillDisabled(env, st.cms)) {
    const sbQ = getSupabase(env, st.isTest);
    for (const o of st.orders) {
      if (!o || normStatus(o.status) !== "success" || !o.startDate || isOrderQueued(o, now)) continue;
      if (o[me.field] || (o.lockInfo && o.lockInfo[me.field])) continue;
      if (o.expDate && !isLifetime(o.expDate) && now >= lockAt(o.expDate)) continue;
      applyQueuedSubDecision(st, o);
      const qKind = fulfillOrder(st, o, me, log);
      if (qKind === "new" || qKind === "renew") {
        if (sbQ) await sbQ.upsert(o).catch(() => {});
        log("ok", "cron", "Kích hoạt đơn gối đầu", `${o.id} (${o.startDate} → ${o.expDate || "—"})`, o.id);
      }
    }
  }

  if (opt.force) {
    const live = st.links.filter((l) => l && !l.isLocked && l.expDate && !isLifetime(l.expDate)), next = live.length ? Math.min(...live.map((l) => lockAt(l.expDate, linkTs(l) || now))) : 0;
    log("info", "cron", "Kiểm tra khóa link", `giờ hệ thống ${fmtBank(now)} · ${live.length} link còn hoạt động${next ? " · sắp khóa gần nhất lúc " + fmtBank(next) : ""}`);
  }
  // v1 — 2026-11-06 20:15 (UTC+7) — Luân chuyển node sắp hết hạn theo đúng thứ tự ưu tiên cho cả Link Đơn và từng chân Link Combo
  // 2. Luân chuyển node sắp hết hạn: Link con chuyển đi, Neo Index #1 bị khóa, Node nguồn VẪN GIỮ NGUYÊN
  if (s.autoMigrateNode !== false) {
    const failoverPref = (st.fulfillment_config && st.fulfillment_config.failover_pref) || "lx";
    const dying = st.pool.filter((p) => !p.isCombo && isDying(p));
    for (const dn of dying) {
      const dnMeta = resolvePoolLegMeta(dn, 1);
      const reqProv = dnMeta.provider !== "other" ? dnMeta.provider : "lx";

      const isAnchor = (x) => x && String(x.linkIndex) === "1" && (!x.orderId || String(x.email || "").trim().toLowerCase() === "auto");
      // Khóa neo kỹ thuật Index #1 tại node dying (tuyệt đối không khóa link khách thật)
      for (const l of st.links.filter((x) => !x.isCombo && x.orig === dn.url && isAnchor(x) && !x.isLocked)) {
        lockLink(l);
        st.dL = true;
      }

      // 2a. Chuyển các Link Đơn đang chạy trên dn: Ưu tiên Cùng nhà mạng -> Kitty -> Dừng (cấp linkIndex trống kế tiếp tránh đụng #1)
      const nextClusterIdx = (origUrl, orig2Url = "", skipLink = null) => {
        const usedIdx = new Set(st.links
          .filter((x) => x && x !== skipLink && (orig2Url ? (x.isCombo && x.orig === origUrl && x.orig2 === orig2Url) : (!x.isCombo && x.orig === origUrl)))
          .map((x) => parseInt(x.linkIndex, 10))
          .filter((n) => n > 0));
        let n = 1;
        while (usedIdx.has(n)) n++;
        return String(n);
      };
      for (const l of st.links.filter((x) => x && !x.isCombo && x.orig === dn.url && !x.isLocked && !isAnchor(x))) {
        const picked = pickSingleWithPriority(st.pool, reqProv, null, dn.url);
        if (picked && picked.node && picked.node.url !== l.orig) {
          l.linkIndex = nextClusterIdx(picked.node.url, "", l);
          l.orig = picked.node.url;
          l.provider = picked.meta.provider;
          l.protocol = picked.meta.protocol;
          dn.used = Math.max(0, (Number(dn.used) || 0) - 1);
          picked.node.used = (Number(picked.node.used) || 0) + 1;
          migrated++;
          st.dL = st.dP = true;
        }
      }

      // 2b. Chuyển riêng chân bị ảnh hưởng của các Link Combo đang tham chiếu tới dn.url
      for (const l of st.links.filter((x) => x && x.isCombo && !x.isLocked && (x.orig === dn.url || x.orig2 === dn.url))) {
        if (l.orig === dn.url) {
          const healthyMeta = resolveUrlMetaFromPool(l.orig2, st.pool, l, 2);
          const rep = pickComboReplacementLeg(st.pool, reqProv, healthyMeta.provider, l.orig2 || "", failoverPref);
          if (rep && rep.node && rep.node.url !== l.orig) {
            l.linkIndex = nextClusterIdx(rep.node.url, l.orig2 || "", l);
            l.orig = rep.node.url;
            l.provider = rep.meta.provider;
            l.protocol = rep.meta.protocol;
            dn.used = Math.max(0, (Number(dn.used) || 0) - 1);
            rep.node.used = (Number(rep.node.used) || 0) + 1;
            migrated++;
            st.dL = st.dP = true;
          }
        } else if (l.orig2 === dn.url) {
          const healthyMeta = resolveUrlMetaFromPool(l.orig, st.pool, l, 1);
          const rep = pickComboReplacementLeg(st.pool, reqProv, healthyMeta.provider, l.orig || "", failoverPref);
          if (rep && rep.node && rep.node.url !== l.orig2) {
            l.linkIndex = nextClusterIdx(l.orig, rep.node.url, l);
            l.orig2 = rep.node.url;
            l.provider2 = rep.meta.provider;
            l.protocol2 = rep.meta.protocol;
            dn.used = Math.max(0, (Number(dn.used) || 0) - 1);
            rep.node.used = (Number(rep.node.used) || 0) + 1;
            migrated++;
            st.dL = st.dP = true;
          }
        }
      }
      // Node nguồn dn VẪN GIỮ NGUYÊN TRONG KHO để Admin theo dõi, tuyệt đối không xóa
    }
    if (migrated > 0) log("ok", "cron", "Luân chuyển node", `${migrated} link sang node mới`);
  }

  // 2.1 Telegram Backup định kỳ lúc 08:00 AM VN (01:00 UTC)
  if (hr === 8 || opt.force === "telegram_backup") {
    const backupKey = `TELEGRAM_BACKUP_CRON_${today}`;
    const alreadyDone = await KV.get(backupKey);
    if (!alreadyDone) {
      ctx.waitUntil((async () => {
        await KV.put(backupKey, String(Date.now()), { expirationTtl: 86400 });
        const prodState = safeJson(await KV.get("TG_BACKUP_STATE_PROD"), null);
        const lastOrderBackupTs = Number(prodState && prodState.lastTs) || 0;
        if (!lastOrderBackupTs || (Date.now() - lastOrderBackupTs >= 24 * 36e5)) {
          const resOrders = await runTelegramBackup(env, "Tự động định kỳ 8h sáng (24h qua chưa có biến động)");
          log(resOrders.ok ? "ok" : "warn", "cron", "Tự động sao lưu Đơn hàng 8h sáng", `Gửi ${resOrders.count} đơn`);
        }
        const resKv = await runTelegramKvBackup(env);
        log(resKv.ok ? "ok" : "warn", "cron", "Tự động sao lưu KV Space 8h sáng", `${resKv.keysCount} keys`);
        await flushLog(KV, log);
      })());
    }
  }

  // 3. Mail nhắc hết hạn (19h VN, D-2 và D-1) — chỉ chạy khi Master và cập nhật lastMailTrack lên Supabase
  if ((hr === 19 || opt.force === "mail") && s.autoMailEnabled && s.emailRole === "master") {
    const t0 = day0(now);
    const sb = getSupabase(env, st.isTest);
    for (const o of st.orders) {
      if (!o || normStatus(o.status) !== "success" || !o.email || !o.expDate || isLifetime(o.expDate) || isOrderQueued(o, now)) continue;
      const dl = Math.round((parseDmy(o.expDate) - t0) / 864e5);
      if (dl !== 1 && dl !== 2) continue;
      const key = `${dl}D_${today}`;
      if (o.lastMailTrack === key) continue;
      const msg = dl === 1 ? "**ngày mai hết hạn**" : `còn **${dl} ngày** (hết hạn **${o.expDate}**)`;
      ctx.waitUntil(sendMail(o.email, sysSubject(st.cms, "exp", o, { expText: msg.replace(/\*\*/g, "") }), buildExpMailHtml(o, msg, me.PD, st.cms), env, st.cms, KV));
      ctx.waitUntil(appendOrderNotices(KV, {
        orderId: o.id,
        type: "exp",
        title: dl === 1 ? "Gói VPN sẽ hết hạn vào ngày mai" : `Gói VPN còn ${dl} ngày hết hạn`,
        body: `Gói ${o.pkg || o.pkgName || "VPN"} của bạn sẽ hết hạn vào ngày ${o.expDate}. Gia hạn sớm để không gián đoạn kết nối.`,
        dedupKey: `exp_${key}`
      }).catch(() => {}));
      o.lastMailTrack = key;
      if (sb) await sb.upsert(o).catch(() => {});
      mails++;
      log("ok", "mail", "Gửi mail nhắc hết hạn", `${o.email} (D-${dl})`, o.id);
    }
  }

  // 4. Dọn tab "Đã xóa" quá 48h (giữ tombstone dài hơn — xem TOMB_TTL)
  let dead = arr(safeJson(await KV.get("DEAD_LINKS"), []));
  const keep = dead.filter((d) => now - (Number(d.deadTs) || parseAny(d.deadDate) || now) <= 48 * 36e5);
  if (keep.length !== dead.length) {
    deadDel = dead.length - keep.length;
    await KV.put("DEAD_LINKS", JSON.stringify(keep));
    log("info", "cron", "Dọn link đã xóa quá 48h", `${deadDel} link`);
  }

  // 4B. Dọn tự động thông báo riêng đơn hàng quá 30 ngày (từ ngày thứ 31) hoặc đơn đã xóa — KHÔNG động vào thông báo hệ thống
  try {
    const nStore = await loadNoticesStore(KV);
    const liveOrdIds = st.sbOk ? new Set(st.orders.filter((o) => o && o.id).map((o) => normId(o.id))) : null;
    const pr = pruneOrderNotices(nStore, liveOrdIds, now);
    if (pr.changed || nStore._hadLegacyOrderKey) {
      await saveNoticesStore(KV, nStore);
      noticesPruned = pr.removedMsgs;
      if (pr.removedMsgs > 0 || pr.removedOrders > 0) {
        log("info", "cron", "Dọn thông báo đơn > 30 ngày", `Đã xóa ${pr.removedMsgs} tin (${pr.removedOrders} đơn hết hạn/đã xóa)`);
      }
    }
  } catch (e) {
    console.error("Prune notices error:", e && e.message || e);
  }

  // 5. Thử lại đăng ký D1 cho đơn chuyển khoản còn chờ (24h gần nhất) và yêu cầu nâng gói chờ
  const myWorkerOrigin = String(env.PUBLIC_WORKER_URL || "").trim().replace(/\/+$/, "");
  let myHost = "";
  try {
    if (myWorkerOrigin) myHost = new URL(myWorkerOrigin).hostname.toLowerCase();
  } catch {}
  const pend = st.orders.filter((o) => {
    if (!o || normStatus(o.status) !== "pending" || !isBankMethod(o.method) || now - (o.createdTs || 0) >= 864e5) return false;
    if (myHost && o.workerUrl) {
      try {
        if (new URL(o.workerUrl).hostname.toLowerCase() !== myHost) return false;
      } catch {}
    }
    return true;
  }).slice(0, 12);
  for (const o of pend) {
    const r = await d1Register(env, { origin: o.workerUrl || env.PUBLIC_WORKER_URL || "" }, o, o.orderType || "new");
    if (r.ok) d1Retry++;
  }
  for (const o of st.orders.filter((x) => x && x.pendingUpgrade && isBankMethod(x.pendingUpgrade.method || x.method) && x.pendingUpgrade.amount).slice(0, 6)) await d1Upgrade(env, null, o, o.pendingUpgrade);

  // Chỉ persist vào KV khi st.dL hoặc st.dP thực sự có thay đổi
  if (st.dL || st.dP) {
    await persist(KV, st);
  }

  const hasEvents = !!(locked || migrated || delNodes || mails || deadDel || noticesPruned || opt.force);
  const sum = {
    ts: now,
    real: Date.now(),
    locked,
    migrated,
    delNodes,
    mails,
    deadDel,
    noticesPruned,
    d1Retry
  };

  // Chỉ ghi CRON_LAST_RUN khi có sự kiện HOẶC mỗi 60 phút/lần (giảm từ 96 xuống 24 writes/ngày/web)
  const prevCron = safeJson(await KV.get("CRON_LAST_RUN"), null);
  if (hasEvents || !prevCron || (Date.now() - (Number(prevCron.real || prevCron.ts) || 0) >= 55 * 60000)) {
    await KV.put("CRON_LAST_RUN", JSON.stringify(sum));
  }

  // Chỉ ghi SYS_LOG khi thực sự có sự kiện (tiết kiệm 100% lượt ghi log khi hệ thống đứng yên)
  if (hasEvents) {
    log("ok", "cron", "Cron chạy có sự kiện", `khóa ${locked} · luân chuyển ${migrated} · xóa node ${delNodes} · mail ${mails} · dọn ${deadDel} · thử lại D1 ${d1Retry}`);
  }
  await flushLog(KV, log);
  return sum;
}

// v2 — 2026-11-06 22:00 (UTC+7) — Ưu tiên manual metadata từ LINK_POOL và ALL_LINKS trong buildGlobalRouter, hỗ trợ getParam không phân biệt hoa/thường
function buildGlobalRouter(links, orders = [], pool = []) {
  const r = {};
  if (!Array.isArray(links)) return r;
  const now = NOW();
  const orderMap = new Map();
  if (Array.isArray(orders)) {
    for (const o of orders) {
      if (o && o.id) orderMap.set(normId(o.id), o);
    }
  }

  for (const l of links) {
    try {
      if (!l || !l.masked) continue;
      const mt = getParam(new URL(l.masked), "top", "liki", "lidj", "kidj", "OwO", "token", "oos", "hg");
      if (!mt) continue;

      let effectiveExp = l.expDate;
      if (l.orderId && l.manualExp !== true) {
        const od = orderMap.get(normId(l.orderId));
        if (od && od.expDate !== undefined) {
          effectiveExp = isLifetime(od.expDate) ? "Vĩnh viễn" : String(od.expDate || "").trim();
          l.expDate = effectiveExp;
        }
      }

      const isLife = isLifetime(effectiveExp);
      const dayStart = parseDmy(effectiveExp);
      const lockTs = isLife ? 4102444800000 : (dayStart || 0);
      const isLocked = !!l.isLocked || (!isLife && lockTs > 0 && now >= lockTs) || isLockOrig(l.orig);

      if (l.isCombo) {
        if (isLocked || isLockOrig(l.orig)) {
          r[mt] = {
            isCombo: true,
            tokens: [],
            origUrls: [LOCK_ORIG],
            isLocked: true,
            expDate: effectiveExp || (isLife ? "Vĩnh viễn" : ""),
            lockTs,
            isLife
          };
          continue;
        }
        const origList = [{ raw: l.orig, prov: l.provider, leg: 1 }, { raw: l.orig2, prov: l.provider2, leg: 2 }, { raw: l.orig3, prov: l.provider3, leg: 3 }, ...(Array.isArray(l.origUrls) ? l.origUrls.map((u, idx) => ({
          raw: u,
          prov: Array.isArray(l.providers) ? l.providers[idx] : "",
          leg: idx + 1
        })) : [])];
        const tokens = [];
        const origUrls = [];
        const providers = [];
        const seenOrig = new Set();
        for (const item of origList) {
          if (!item.raw || isLockOrig(item.raw) || seenOrig.has(item.raw)) continue;
          seenOrig.add(item.raw);
          const ot = extractSourceToken(item.raw);
          const meta = resolveUrlMetaFromPool(item.raw, pool, l, item.leg);
          const pv = (item.prov && item.prov !== "other") ? item.prov : meta.provider;
          if (ot) tokens.push(ot);
          origUrls.push(item.raw);
          providers.push(pv);
        }
        r[mt] = {
          isCombo: true,
          tokens,
          origUrls,
          providers,
          isLocked,
          expDate: effectiveExp || (isLife ? "Vĩnh viễn" : ""),
          lockTs,
          isLife
        };
        continue;
      }
      if (!l.orig) continue;
      if (isLocked || isLockOrig(l.orig)) {
        r[mt] = {
          origTok: "",
          origUrl: LOCK_ORIG,
          isLocked: true,
          isCombo: false,
          expDate: effectiveExp || (isLife ? "Vĩnh viễn" : ""),
          lockTs,
          isLife
        };
        continue;
      }
      const ot = extractSourceToken(l.orig);
      const meta1 = resolveUrlMetaFromPool(l.orig, pool, l, 1);
      const finalProv = (meta1.provider && meta1.provider !== "other") ? meta1.provider : (l.provider || meta1.provider);
      const finalProto = meta1.protocol || l.protocol || PROTO_MAP_DEFAULT[finalProv] || "v1";
      if (ot) r[mt] = {
        origTok: ot,
        origUrl: l.orig,
        provider: finalProv,
        protocol: finalProto,
        isLocked,
        isCombo: false,
        expDate: effectiveExp || (isLife ? "Vĩnh viễn" : ""),
        lockTs,
        isLife
      };
    } catch {
      /* bỏ qua link lỗi */
    }
  }
  return r;
}
function getParam(url, ...keys) {
  const entries = [...url.searchParams.entries()];
  for (const k of keys) {
    const vDirect = url.searchParams.get(k);
    if (vDirect) return safeDecode(vDirect).trim();
    const kLow = String(k).toLowerCase();
    const found = entries.find(([ek]) => String(ek).toLowerCase() === kLow);
    if (found && found[1]) return safeDecode(found[1]).trim();
  }
  return null;
}

// ====================================================================
// Rà quét / map lại link trong ô info của đơn hàng
// ====================================================================
function clearMasked(st, list) {
  const set = new Set(arr(list).filter(Boolean));
  const touched = [];
  for (const o of st.orders) {
    if (!o) continue;
    let mod = false;
    for (const f of ["info1", "info2", "info3"]) {
      if (o[f] && set.has(o[f])) {
        o[f] = "";
        if (o.lockInfo) delete o.lockInfo[f];
        mod = true;
      }
    }
    if (mod) touched.push(o);
  }
  return touched;
}
// Rà quét độc lập 100%: nhận diện chuẩn xác link không tồn tại, link hỏng cú pháp, và link bị khóa
async function relinkScan(env, url, st, o) {
  const now = NOW(), me = getMe(url, env, st.cms);
  const myNum = Number(me.field.slice(4));
  const fields = [myNum]; // Chỉ quét duy nhất ô info tương ứng của chính web này
  const items = [];
  for (const od of st.orders) {
    if (!od) continue;
    const expired = isExpiredOrder(od, now);
    if (o.expired === "expired" && !expired) continue;
    if (o.expired === "active" && expired) continue;
    for (const i of fields) {
      const f = "info" + i, v = String(od[f] || "").trim();
      if (!v) continue;
      const manual = !!(od.lockInfo && od.lockInfo[f]);
      if (manual && !o.includeManual) continue;
      const isUrl = /^https?:\/\//i.test(v);
      const ownLink = st.links.find((l) => l && String(l.masked || "").trim() === v);
      const isLockedRec = !!(ownLink && (ownLink.isLocked || isLockOrig(ownLink.orig)));
      // Link coi là chết nếu: sai cú pháp URL, hoặc thuộc web này nhưng không có trong ALL_LINKS hoặc link đã bị khóa
      const isDead = !isUrl || (f === me.field && (!ownLink || isLockedRec));
      if (o.scope === "dead" && !isDead) continue;
      items.push({
        id: od.id,
        email: od.email || "",
        field: f,
        link: v,
        expired,
        dead: isDead,
        manual,
        isLocked: isLockedRec
      });
    }
  }
  return { items, remoteOk: true };
}

// Tìm link còn sống khớp nhất cho 1 đơn: ưu tiên URL đang có trong ô info của đơn, rồi orderId trùng, rồi cùng email duy nhất không nhập nhằng.
function matchLink(links, od, field, allOrders = []) {
  const isLockedRec = (x) => !!(x && (x.isLocked || isLockOrig(x.orig)));
  const isValidMasked = (x) => !!(x && /^https?:\/\//i.test(String(x.masked || "").trim()));
  const canRecover = (x) => !!(isValidMasked(x) && (!isLockedRec(x) || (x.origBackup && !isLockOrig(x.origBackup))));
  const rankLinks = (list) => [...list].sort((a, b) => (Number(!!a.manualExp) - Number(!!b.manualExp)) || (linkTs(b) - linkTs(a)));
  const oid = normId(od.id);

  // 1. Ưu tiên tuyệt đối link được Admin tick "Làm link Portal" (isPortal === true)
  const oidLinks = links.filter((x) => x && x.orderId && normId(x.orderId) === oid);
  const portalAlive = oidLinks.find((x) => x.isPortal === true && !isLockedRec(x) && isValidMasked(x));
  if (portalAlive) return portalAlive;
  const portalRec = oidLinks.find((x) => x.isPortal === true && canRecover(x));
  if (portalRec) return portalRec;

  // 2. Nếu ô info của đơn đang giữ 1 link hợp lệ/khôi phục được -> giữ ưu tiên
  const curUrl = field ? String(od[field] || "").trim() : "";
  if (curUrl) {
    const byUrl = links.find((x) => canRecover(x) && String(x.masked || "").trim() === curUrl);
    if (byUrl) return byUrl;
  }

  // 3. Nếu chưa có link nào tick Portal -> xếp hạng các link cùng mã đơn (bỏ qua manualExp nếu có link thường, ưu tiên mới nhất)
  const aliveByOid = rankLinks(oidLinks.filter((x) => !isLockedRec(x) && isValidMasked(x)));
  if (aliveByOid.length) return aliveByOid[0];
  const recByOid = rankLinks(oidLinks.filter((x) => canRecover(x)));
  if (recByOid.length) return recByOid[0];

  const em = String(od.email || "").trim().toLowerCase();
  if (!em) return null;

  // 4. Chỉ ghép theo email khi không nhập nhằng: ưu tiên link có isPortal nếu có, hoặc chỉ có 1 ứng viên duy nhất
  const candLinks = rankLinks(links.filter((x) => canRecover(x) && String(x.email || "").trim().toLowerCase() === em && (!x.orderId || normId(x.orderId) === oid)));
  const candPortal = candLinks.find((x) => x.isPortal === true);
  if (candPortal) return candPortal;
  if (candLinks.length === 1) {
    const sameEmailActiveOrders = arr(allOrders).filter((ord) => ord && normStatus(ord.status) === "success" && String(ord.email || "").trim().toLowerCase() === em);
    if (sameEmailActiveOrders.length <= 1) return candLinks[0];
    // Nếu có nhiều đơn cùng email, chỉ khớp khi hạn sử dụng trùng khớp duy nhất
    const wantExp = isLifetime(od.expDate) ? "Vĩnh viễn" : String(od.expDate || "").trim();
    if (wantExp && candLinks[0].expDate === wantExp) return candLinks[0];
  }
  return null;
}

// Map lại độc lập 100%: Chỉ đưa vào danh sách cần map lại nếu ô info của web hiện tại đang trống, link sai định dạng, nằm trong danh sách chết/tombstone, hoặc bản ghi ALL_LINKS đang bị khóa. Nếu đã có link hợp lệ trong ô info của web hiện tại -> BỎ QUA ngay.
async function relinkMap(env, url, st, me, o) {
  const KV = getKV(env);
  const now = NOW(), fields = arr(o.fields).length ? o.fields.map(Number) : [1, 2, 3], items = [];
  const myNum = Number(me.field.slice(4));
  if (!fields.includes(myNum)) return { items: [], remoteOk: true };

  const deadSet = new Set();
  const tombIdSet = new Set();
  if (KV) {
    const [deadRaw, tbRaw] = await Promise.all([KV.get("DEAD_LINKS"), loadTombs(KV)]);
    for (const d of arr(safeJson(deadRaw, []))) {
      const m = d && (d.masked || d.url);
      if (m) deadSet.add(String(m).trim());
    }
    for (const t of arr(tbRaw)) {
      if (typeof t === "string") {
        deadSet.add(t.trim());
        tombIdSet.add(t.trim());
      } else if (t && typeof t === "object") {
        if (t.url) deadSet.add(String(t.url).trim());
        if (t.id) tombIdSet.add(String(t.id).trim());
      }
    }
  }

  for (const od of st.orders) {
    if (!od || normStatus(od.status) !== "success" || isExpiredOrder(od, now) || !od.email) continue;
    const f = me.field;
    if (!o.includeManual && od.lockInfo && od.lockInfo[f]) continue;
    const cur = String(od[f] || "").trim();
    const isUrl = /^https?:\/\//i.test(cur);
    const curLinkRec = cur ? st.links.find((l) => l && String(l.masked || "").trim() === cur) : null;
    const curLocked = !!(curLinkRec && (curLinkRec.isLocked || isLockOrig(curLinkRec.orig)));
    const curDead = !!(cur && (deadSet.has(cur) || (curLinkRec && curLinkRec.id && tombIdSet.has(String(curLinkRec.id).trim()))));

    // Nếu ô info của Web hiện tại ĐÃ có link hợp lệ (không bị khóa, không thuộc DEAD_LINKS/tombstone) thì bỏ qua ngay, bất kể web khác rỗng hay orderId/HSD lệch
    if (cur && isUrl && !curLocked && !curDead) {
      continue;
    }

    const l = matchLink(st.links, od, f, st.orders);
    if (l) {
      const toUrl = String(l.masked || "").trim();
      const targetLocked = !!(l.isLocked || isLockOrig(l.orig));
      if (toUrl && (toUrl !== cur || targetLocked)) {
        items.push({
          id: od.id,
          email: od.email,
          field: f,
          link: cur || "",
          to: toUrl,
          syncMetaOnly: toUrl === cur
        });
      }
    }
  }
  return { items, remoteOk: true };
}

// ====================================================================
// QUOTA: Cloudflare GraphQL Analytics (KV của web này,
// Worker này, D1) + Google Script (mail). Không có nguồn = báo lỗi rõ,
// không bịa số.
// ====================================================================

async function cfGql(env, query, variables, token) {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + (token || env.CF_API_TOKEN),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ query, variables })
  });

  const j = await r.json().catch(() => null);
  if (!j) throw new Error("HTTP " + r.status);
  if (j.errors && j.errors.length) {
    throw new Error(j.errors[0].message);
  }

  const a = j.data && j.data.viewer && j.data.viewer.accounts;
  return (a && a[0]) || {};
}

async function quotaReport(env) {
  const now = new Date(), day = now.toISOString().slice(0, 10), from = day + "T00:00:00Z", to = now.toISOString(), acc = env.CF_ACCOUNT_ID,
  // Dynamic fallback: Không có D1_ACCOUNT_ID -> dùng chung acc; Không có D1_CF_API_TOKEN -> dùng chung CF_API_TOKEN
  d1Acc = env.D1_ACCOUNT_ID || acc, d1Token = env.D1_CF_API_TOKEN || env.CF_API_TOKEN;

  const out = {
    ok: true,
    ts: Date.now(),
    day,
    nextReset: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
    cfg: {
      token: !!env.CF_API_TOKEN,
      account: !!acc,
      kv: !!env.KV_NAMESPACE_ID,
      script: !!env.WORKER_SCRIPT_NAME,
      d1: !!env.D1_DATABASE_ID,
      d1Account: !!d1Acc,
      d1Token: !!d1Token,
      d1Shared: !env.D1_ACCOUNT_ID || env.D1_ACCOUNT_ID === acc,
      brevo: !!env.BREVO_API_KEY,
      sendpulse: !!(env.SENDPULSE_API_ID && env.SENDPULSE_API_SECRET)
    },
    kv: null,
    worker: null,
    d1: null,
    mail: null,
    brevo: null,
    sendpulse: null,
    err: {}
  };

  const T = [];

  if (!env.CF_API_TOKEN || !acc) {
    out.err.kv = out.err.worker = out.err.d1 = "Worker chưa cấu hình CF_API_TOKEN / CF_ACCOUNT_ID";
  } else {
    // ================================================================
    // KV
    // ================================================================
    if (env.KV_NAMESPACE_ID) {
      T.push((async () => {
        try {
          const a = await cfGql(env, "query($a:String!,$ns:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){kvOperationsAdaptiveGroups(limit:20,filter:{namespaceId:$ns,date_geq:$d,date_leq:$d}){sum{requests} dimensions{actionType}}}}}", { a: acc, ns: env.KV_NAMESPACE_ID, d: day });

          const k = { read: 0, write: 0, delete: 0, list: 0 };

          for (const g of arr(a.kvOperationsAdaptiveGroups)) {
            const t = String(g.dimensions && g.dimensions.actionType || "").toLowerCase();

            if (t in k) {
              k[t] += (g.sum && g.sum.requests) || 0;
            }
          }

          out.kv = k;
        } catch (e) {
          out.err.kv = String(e.message || e);
        }
      })());
    } else {
      out.err.kv = "Worker chưa cấu hình KV_NAMESPACE_ID";
    }

    // ================================================================
    // WORKER
    // ================================================================
    if (env.WORKER_SCRIPT_NAME) {
      T.push((async () => {
        try {
          const a = await cfGql(env, "query($a:String!,$s:String!,$f:Time!,$t:Time!){viewer{accounts(filter:{accountTag:$a}){workersInvocationsAdaptive(limit:50,filter:{scriptName:$s,datetime_geq:$f,datetime_leq:$t}){sum{requests errors subrequests}}}}}", { a: acc, s: env.WORKER_SCRIPT_NAME, f: from, t: to });

          const w = { requests: 0, errors: 0, subrequests: 0 };

          for (const g of arr(a.workersInvocationsAdaptive)) {
            for (const k of Object.keys(w)) {
              w[k] += (g.sum && g.sum[k]) || 0;
            }
          }

          out.worker = w;
        } catch (e) {
          out.err.worker = String(e.message || e);
        }
      })());
    } else {
      out.err.worker = "Worker chưa cấu hình WORKER_SCRIPT_NAME";
    }

    // ================================================================
    // D1 (Tự động nhận diện: Cùng Account hoặc Khác Account)
    // ================================================================
    if (env.D1_DATABASE_ID && d1Acc && d1Token) {
      T.push((async () => {
        try {
          const a = await cfGql(env, "query($a:String!,$db:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){d1AnalyticsAdaptiveGroups(limit:50,filter:{databaseId:$db,date_geq:$d,date_leq:$d}){sum{readQueries writeQueries rowsRead rowsWritten}}}}}", { a: d1Acc, db: env.D1_DATABASE_ID, d: day }, d1Token);

          const d = { readQueries: 0, writeQueries: 0, rowsRead: 0, rowsWritten: 0 };

          for (const g of arr(a.d1AnalyticsAdaptiveGroups)) {
            for (const k of Object.keys(d)) {
              d[k] += (g.sum && g.sum[k]) || 0;
            }
          }

          out.d1 = d;
        } catch (e) {
          out.err.d1 = String(e.message || e);
        }
      })());
    } else if (!env.D1_DATABASE_ID) {
      out.err.d1 = "Worker chưa cấu hình D1_DATABASE_ID";
    } else if (!d1Acc) {
      out.err.d1 = env.D1_ACCOUNT_ID !== undefined ? "Worker chưa cấu hình D1_ACCOUNT_ID" : "Worker chưa cấu hình CF_ACCOUNT_ID";
    } else {
      out.err.d1 = env.D1_CF_API_TOKEN !== undefined ? "Worker chưa cấu hình D1_CF_API_TOKEN" : "Worker chưa cấu hình CF_API_TOKEN";
    }
  }
  // ---- Supabase Quota (Cơ chế 1: RPC Database thật; Cơ chế 2: Management API)
  if (env.SUPABASE_URL && env.SUPABASE_KEY) {
    T.push((async () => {
      try {
        const sb = getSupabase(env, false);
        const rpcData = sb ? await sb.getRpcQuota() : null;
        let mgmtData = null;
        let mgmtError = "";
        const hasMgmt = !!(env.SUPABASE_MGMT_TOKEN && env.SUPABASE_PROJECT_REF);
        if (hasMgmt) {
          const mgmtHeaders = { Authorization: `Bearer ${env.SUPABASE_MGMT_TOKEN}` };
          const baseMgmt = `https://api.supabase.com/v1/projects/${env.SUPABASE_PROJECT_REF}`;
          const [countsRes, reqTotalRes] = await Promise.all([
            fetch(`${baseMgmt}/analytics/endpoints/usage.api-counts?interval=7day`, { headers: mgmtHeaders }).catch(() => null),
            fetch(`${baseMgmt}/analytics/endpoints/usage.api-requests-count`, { headers: mgmtHeaders }).catch(() => null)
          ]);
          let rest = 0, auth = 0, storage = 0, realtime = 0, sumCounts = 0, hasCounts = false;
          let totalCount = null;
          if (countsRes && countsRes.ok) {
            const cj = await countsRes.json().catch(() => null);
            const rows = Array.isArray(cj && cj.result) ? cj.result : [];
            hasCounts = true;
            for (const row of rows) {
              const rN = Number(row && row.total_rest_requests) || 0;
              const aN = Number(row && row.total_auth_requests) || 0;
              const sN = Number(row && row.total_storage_requests) || 0;
              const rtN = Number(row && row.total_realtime_requests) || 0;
              rest += rN;
              auth += aN;
              storage += sN;
              realtime += rtN;
              sumCounts += rN + aN + sN + rtN;
            }
          }
          if (reqTotalRes && reqTotalRes.ok) {
            const tj = await reqTotalRes.json().catch(() => null);
            const tRow = Array.isArray(tj && tj.result) ? tj.result[0] : null;
            if (tRow && tRow.count !== undefined && tRow.count !== null) totalCount = Number(tRow.count) || 0;
          }
          if (hasCounts || totalCount !== null) {
            mgmtData = {
              requests: {
                total: hasCounts ? sumCounts : totalCount,
                rest: hasCounts ? rest : undefined,
                auth: hasCounts ? auth : undefined,
                storage: hasCounts ? storage : undefined,
                realtime: hasCounts ? realtime : undefined,
                totalCount,
                window: hasCounts ? "7d" : "recent"
              },
              egressSupported: false
            };
          } else {
            const st1 = countsRes ? `HTTP ${countsRes.status}` : "network";
            const st2 = reqTotalRes ? `HTTP ${reqTotalRes.status}` : "network";
            mgmtError = `usage.api-counts: ${st1}, api-requests-count: ${st2}`;
          }
        }
        out.supabase = { rpc: rpcData, mgmt: mgmtData, mgmtError, hasMgmt, connected: !!rpcData };
      } catch (e) {
        out.err.supabase = String(e.message || e);
      }
    })());
  } else {
    out.err.supabase = "Worker chưa cấu hình SUPABASE_URL / SUPABASE_KEY";
  }

  // ---- Brevo quota
  if (env.BREVO_API_KEY) {
    T.push((async () => {
      try {
        const r = await fetch("https://api.brevo.com/v3/account", {
          headers: { Accept: "application/json", "api-key": env.BREVO_API_KEY }
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j) {
          out.err.brevo = "HTTP " + r.status;
          return;
        }
        const plans = arr(j.plan);
        const plan = plans.find(p => p.creditsType === "sendLimit") || plans[0];
        out.brevo = plan ? {
          credits: plan.credits ?? null,
          creditsType: plan.creditsType || "",
          planType: plan.type || ""
        } : { credits: null };
      } catch (e) {
        out.err.brevo = String(e.message || e);
      }
    })());
  } else out.err.brevo = "Worker chưa cấu hình BREVO_API_KEY";

  // ---- SendPulse quota (định mức Free: 12.000/tháng, 50 mail/giờ + Bộ đếm 60 phút tự hủy trong KV)
  if (env.SENDPULSE_API_ID && env.SENDPULSE_API_SECRET) {
    T.push((async () => {
      try {
        const tok = await spToken(env);
        const [rBal, rTotal] = await Promise.all([fetch("https://api.sendpulse.com/user/balance/detail", { headers: { Authorization: "Bearer " + tok } }), fetch("https://api.sendpulse.com/smtp/emails/total", { headers: { Authorization: "Bearer " + tok } })]);
        const jBal = await rBal.json().catch(() => ({}));
        const jTotal = await rTotal.json().catch(() => ({}));

        if (!rBal.ok) {
          out.err.sendpulse = "HTTP " + rBal.status + " " + (jBal.message || "");
          return;
        }

        const tariffName = (jBal.smtp && jBal.smtp.tariff_name) || (jBal.email && jBal.email.tariff_name) || "SMTP Free";
        const isFree = /free/i.test(tariffName);
        const totalSent = (jTotal && typeof jTotal.total === "number") ? jTotal.total : 0;

        // Quét bộ nhớ 1 giờ trong KV SP_HOUR_TRACKER & tự dọn các mốc > 60 phút
        let hourSent = 0;
        if (getKV(env)) {
          try {
            const kvDb = getKV(env);
            const now = Date.now();
            let tracker = arr(safeJson(await kvDb.get("SP_HOUR_TRACKER"), []));
            const valid = tracker.filter(ts => typeof ts === "number" && now - ts < 3600000);
            hourSent = valid.length;
            if (valid.length !== tracker.length) {
              if (valid.length > 0) await kvDb.put("SP_HOUR_TRACKER", JSON.stringify(valid), { expirationTtl: 3600 });
              else await kvDb.delete("SP_HOUR_TRACKER");
            }
          } catch {}
        }

        out.sendpulse = {
          tariff: tariffName,
          status: "connected",
          // Định mức tháng & giờ của SendPulse Free
          monthTotal: isFree ? 12000 : null,
          monthLeft: isFree ? Math.max(0, 12000 - totalSent) : (jBal.email && jBal.email.emails_left) || null,
          hourLimit: 50,
          hourSent: hourSent,
          hourLeft: Math.max(0, 50 - hourSent),
          dayTotal: isFree ? 50 : null,
          dayLeft: isFree ? 50 : null,
          emailsLeftFallback: isFree ? 12000 : null,
          totalSent: totalSent,
          balance: (jBal.balance && jBal.balance.main) ?? "0",
          currency: (jBal.balance && jBal.balance.currency) || "USD"
        };
      } catch (e) {
        out.err.sendpulse = String(e.message || e);
      }
    })());
  } else out.err.sendpulse = "Worker chưa cấu hình SENDPULSE_API_ID / SENDPULSE_API_SECRET";

  // Google Apps Script phải deploy doGet trả JSON khi có ?quota=1 (xem hướng dẫn); nếu Google trả về trang HTML thì báo lỗi rõ thay vì crash.
  T.push((async () => {
    try {
      const r = await fetch(MAIL_URL + "?quota=1", { redirect: "follow" }), ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) {
        out.err.mail = "Apps Script trả về " + (ct || "không rõ định dạng") + " thay vì JSON — kiểm tra doGet(e) đã xử lý ?quota=1 và đã Deploy bản mới (quyền Anyone) chưa";
        return;
      }
      const j = await r.json();
      if (j && typeof j.remaining === "number") out.mail = { remaining: j.remaining, limit: j.limit || 100 };
      else out.err.mail = "Apps Script chưa trả trường 'remaining'";
    } catch (e) {
      out.err.mail = String(e.message || e);
    }
  })());
  await Promise.all(T);
  return out;
}

// ====================================================================
// EMAIL
// ====================================================================
function htmlEscape(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const MAIL_URL = "https://script.google.com/macros/s/AKfycbyTwS_udF6JbVXkE-PRYf1keRA00DqHMC2-lcH6dU2rvD8KVLBX99Yl_4HpxODDnMrU/exec"; // Google Apps Script — mặc định/dự phòng

// ---- Gửi mail đa nhà cung cấp. Chọn ở Admin > Cài đặt > Set Web > "Nhà cung cấp gửi mail" (lưu vào cms.settings.mailProvider: google|brevo|sendpulse)
let SP_TOKEN = "", SP_TOKEN_EXP = 0;
async function spToken(env) {
  if (SP_TOKEN && Date.now() < SP_TOKEN_EXP) return SP_TOKEN;
  const r = await fetch("https://api.sendpulse.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: env.SENDPULSE_API_ID,
      client_secret: env.SENDPULSE_API_SECRET
    })
  });
  const j = await r.json().catch(() => null);
  if (!j || !j.access_token) throw new Error("SendPulse: không lấy được access_token — kiểm tra SENDPULSE_API_ID/SECRET");
  SP_TOKEN = j.access_token;
  SP_TOKEN_EXP = Date.now() + 55 * 60000;
  return SP_TOKEN;
}
function b64eUtf8(s) {
  const bytes = new TextEncoder().encode(String(s ?? ""));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
async function sendMailGoogle(to, subject, html) {
  await fetch(MAIL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to, subject, html })
  });
}
async function sendMailBrevo(env, to, subject, html) {
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "api-key": env.BREVO_API_KEY
    },
    body: JSON.stringify({
      sender: {
        name: env.BREVO_SENDER_NAME || "VPNTrinhHg",
        email: env.BREVO_SENDER_EMAIL
      },
      to: [{ email: to }],
      subject,
      htmlContent: html
    })
  });
  if (!r.ok) throw new Error("Brevo HTTP " + r.status + " " + (await r.text().catch(() => "")));
}
const SENDPULSE_HOUR_SAFE_LIMIT = 48;

// Đọc & lọc bộ đếm 1 giờ SendPulse trong KV SP_HOUR_TRACKER
async function getSendPulseRecentTimestamps(KV) {
  if (!KV) return [];
  try {
    const now = Date.now();
    const tracker = arr(safeJson(await KV.get("SP_HOUR_TRACKER"), []));
    return tracker.filter(ts => typeof ts === "number" && now - ts < 3600000);
  } catch {
    return [];
  }
}

// Ghi nhận mốc thời gian gửi mail của SendPulse vào KV SP_HOUR_TRACKER và tự dọn dẹp các mốc quá 60 phút
async function recordSendPulseSent(KV) {
  if (!KV) return;
  try {
    const tracker = await getSendPulseRecentTimestamps(KV);
    tracker.push(Date.now());
    await KV.put("SP_HOUR_TRACKER", JSON.stringify(tracker), { expirationTtl: 3600 });
  } catch {}
}

async function sendMailFallback(env, to, subject, html) {
  if (env && env.BREVO_API_KEY) {
    try {
      await sendMailBrevo(env, to, subject, html);
      return { ok: true, provider: "brevo", fallback: true };
    } catch (e) {
      console.error("Mail fallback (brevo -> google)", e && e.message || e);
    }
  }
  await sendMailGoogle(to, subject, html);
  return { ok: true, provider: "google", fallback: true };
}

async function sendMailSendpulse(env, to, subject, html, KV) {
  const tok = await spToken(env);
  const body = {
    email: {
      html: b64eUtf8(html),
      subject,
      from: {
        name: env.SENDPULSE_SENDER_NAME || "VPNTrinhHg",
        email: env.SENDPULSE_SENDER_EMAIL
      },
      to: [{ email: to }]
    }
  };
  const r = await fetch("https://api.sendpulse.com/smtp/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + tok
    },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error("SendPulse HTTP " + r.status + " " + (await r.text().catch(() => "")));
  if (KV) await recordSendPulseSent(KV);
}

async function sendMail(to, subject, html, env, cms, KV) {
  const prov = (cms && cms.settings && cms.settings.mailProvider) || "google";
  try {
    if (prov === "brevo" && env.BREVO_API_KEY) {
      await sendMailBrevo(env, to, subject, html);
      return { ok: true, provider: "brevo", fallback: false };
    }
    if (prov === "sendpulse") {
      if (!env.SENDPULSE_API_ID || !env.SENDPULSE_API_SECRET) {
        return await sendMailFallback(env, to, subject, html);
      }
      const recent = await getSendPulseRecentTimestamps(KV);
      if (recent.length >= SENDPULSE_HOUR_SAFE_LIMIT) {
        console.warn(`SendPulse 1h quota reached (${recent.length}/50), switching immediately to fallback`);
        return await sendMailFallback(env, to, subject, html);
      }
      try {
        await sendMailSendpulse(env, to, subject, html, KV);
        return { ok: true, provider: "sendpulse", fallback: false };
      } catch (spErr) {
        console.error("Mail error (sendpulse -> fallback)", spErr && spErr.message || spErr);
        return await sendMailFallback(env, to, subject, html);
      }
    }
    await sendMailGoogle(to, subject, html);
    return { ok: true, provider: "google", fallback: false };
  } catch (e) {
    console.error("Mail error (" + prov + ")", e && e.message || e);
    return { ok: false, provider: prov, error: e && e.message || String(e) };
  }
}

// ---- Lõi mail dùng chung Admin + Worker (khớp 100% hàm mailRender phía admin.html để "xem trước" = "gửi thật")
const mailGrad = (c1, c2, ang, stop) => {
  const s2 = Math.max(5, Math.min(100, Number(stop) || 100));
  const s1 = Math.max(0, Math.min(80, s2 - 55));
  return `linear-gradient(${Number(ang) || 135}deg,${c1} ${s1}%,${c2} ${s2}%)`;
};
const mailShell = (c1, c2, title, inner, ang, stop) => `<div style="font-family:Arial,Helvetica,sans-serif;width:100%;max-width:480px;margin:auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden"><div style="background:${c1};background-image:${mailGrad(c1, c2, ang, stop)};padding:22px 16px;text-align:center"><h2 style="color:#ffffff;margin:0;font-size:18px;font-weight:800;line-height:1.4;text-transform:uppercase;letter-spacing:.5px;font-family:Arial,Helvetica,sans-serif">${title}</h2></div><div style="padding:20px;font-family:Arial,Helvetica,sans-serif">${inner}</div></div>`;
const mailIdBox = (label, id, color) => `<div style="background:#f1f5f9;border-left:4px solid ${color};padding:15px;border-radius:8px;margin:18px 0;text-align:center"><p style="margin:0;font-size:11px;color:#64748b;font-weight:bold;text-transform:uppercase">${label}</p><p style="margin:8px 0 0;font-size:22px;font-weight:900;color:${color};letter-spacing:1px;word-break:break-word">${htmlEscape(id)}</p></div>`;
const mailPortal = (PD, label, orderId) => {
  const base = String(PD || "https://vpntrinhhg.pages.dev").replace(/\/$/, "");
  const cleanId = normId(orderId || "");
  const targetHref = cleanId && /^DH[A-Z0-9]{6,20}$/i.test(cleanId) ? `${base}/portal/order/${encodeURIComponent(cleanId)}` : base;
  return `<div style="text-align:center;margin:24px 0 6px"><a href="${htmlEscape(targetHref)}" style="display:block;background:#1e293b;color:#ffffff;padding:13px 15px;border-radius:10px;text-decoration:none;font-weight:900;font-size:14px">${label}</a></div><p style="margin:10px 0 0;font-size:12px;color:#64748b;text-align:center;line-height:1.5">👉 <i>Lưu lại <b>Mã Đơn Hàng (${htmlEscape(cleanId || "DH...")})</b> hoặc bấm nút trên để mở thẳng Cổng Đơn Hàng</i></p>`;
};
const mailBtn = (href, bg, label) => `<td width="50%" style="padding:4px"><a href="${htmlEscape(href)}" style="display:block;background:${bg};color:#ffffff;padding:10px 0;border-radius:8px;text-decoration:none;font-weight:bold;font-size:12px;text-align:center">${label}</a></td>`;
const mailSupport = (PD) => `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-top:22px;text-align:center"><p style="margin:0 0 12px;color:#475569;font-size:13px;line-height:1.5">Cần hỗ trợ? Đội ngũ của chúng tôi luôn sẵn sàng 24/7 để hỗ trợ bạn ❤️</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse"><tr>${mailBtn("https://zalo.me/0917678211", "#0068ff", "Chat Zalo")}${mailBtn("https://www.facebook.com/trinh.hg.57", "#0668E1", "Messenger")}</tr><tr>${mailBtn("https://t.me/hoaian57", "#0088cc", "Telegram")}${mailBtn(String(PD).replace(/\/$/, "") + "/#wechat", "#07C160", "WeChat")}</tr></table></div>`;
const TPL_THEME = {
  red: ["#fef2f2", "#fca5a5", "#991b1b", "#b91c1c"],
  amber: ["#fefce8", "#facc15", "#a16207", "#ca8a04"],
  purple: ["#f5f3ff", "#a78bfa", "#6d28d9", "#7c3aed"],
  blue: ["#eff6ff", "#93c5fd", "#1e40af", "#2563eb"],
  green: ["#f0fdf4", "#86efac", "#166534", "#16a34a"]
};
const P0 = { t: "portal", x: "TRUY CẬP CỔNG KHÁCH HÀNG" }, S0 = { t: "support" };
const SYS_TPL = {
  success: {
    name: "Kích hoạt thành công",
    subject: "VPNTrinhHg - Kích hoạt thành công",
    title: "KÍCH HOẠT THÀNH CÔNG",
    c1: "#4f46e5",
    c2: "#8b5cf6",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn đã sẵn sàng."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN" }, P0, S0]
  },
  renew: {
    name: "Gia hạn thành công",
    subject: "VPNTrinhHg - Gia hạn thành công",
    title: "GIA HẠN THÀNH CÔNG",
    c1: "#4f46e5",
    c2: "#8b5cf6",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn đã được gia hạn thành công."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN" }, P0, S0]
  },
  upgrade: {
    name: "Nâng cấp thành công",
    subject: "VPNTrinhHg - Nâng cấp thành công",
    title: "NÂNG CẤP THÀNH CÔNG",
    c1: "#4f46e5",
    c2: "#8b5cf6",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn đã được nâng cấp thành công."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN" }, P0, S0]
  },
  failed: {
    name: "Kích hoạt thất bại",
    subject: "VPNTrinhHg - Kích hoạt thất bại",
    title: "KÍCH HOẠT THẤT BẠI",
    c1: "#ef4444",
    c2: "#b91c1c",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn không thể kích hoạt."
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG CỦA BẠN", color: "#4f46e5" }, {
      t: "box",
      label: "LÝ DO TỪ CHỐI",
      x: "{reason}",
      theme: "red"
    }, P0, S0]
  },
  exp: {
    name: "Gói VPN sắp hết hạn",
    subject: "VPNTrinhHg - Gói VPN sắp hết hạn",
    title: "GÓI VPN SẮP HẾT HẠN",
    c1: "#f59e0b",
    c2: "#d97706",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Xin chào, Gói VPN **{pkgName}** của bạn {expText}.",
      al: "c"
    }, { t: "orderid", label: "MÃ ĐƠN HÀNG HIỆN TẠI", color: "#d97706" }, {
      t: "text",
      x: "Gia hạn ngay để không bị gián đoạn dịch vụ.",
      al: "c",
      sz: "m"
    }, { t: "portal", x: "GIA HẠN NGAY TẠI WEBSITE" }, S0]
  },
  support: {
    name: "Hỗ trợ cài đặt",
    subject: "VPNTrinhHg - Hỗ trợ cài đặt",
    title: "HỖ TRỢ CÀI ĐẶT",
    c1: "#2563eb",
    c2: "#1d4ed8",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Vui lòng liên hệ Admin qua Zalo để được hỗ trợ gói VPN mã đơn **{orderId}** nhé!",
      al: "c"
    }, {
      t: "box",
      label: "ZALO ADMIN",
      x: "0917678211",
      theme: "amber"
    }, P0, S0]
  },
  data: {
    name: "Báo cáo dung lượng",
    subject: "VPNTrinhHg - Báo cáo dung lượng {orderId}",
    title: "KẾT QUẢ TRA CỨU\nDUNG LƯỢNG",
    c1: "#8b5cf6",
    c2: "#6d28d9",
    ang: 135,
    stop: 100,
    blocks: [{
      t: "text",
      x: "Đây là dung lượng của đơn hàng **{orderId}**.",
      al: "c"
    }, {
      t: "box",
      label: "DUNG LƯỢNG CÒN LẠI",
      x: "{gb} GB",
      theme: "purple"
    }, {
      t: "text",
      x: "Nếu tốc độ chậm, có thể gói đã dùng hết dung lượng.",
      al: "c",
      sz: "m"
    }, P0, S0]
  }
};
const getTpl = (cms, key) => ({
  ...SYS_TPL[key],
  ...((((cms && cms.mailSys) || {})[key]) || {})
});
const subjVars = (t, v) => String(t ?? "").replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined && v[k] !== null ? String(v[k]) : m));
function mailRender(tpl, v, PD) {
  const rp = (t) => subjVars(t, v);
  const tx = (t) => htmlEscape(rp(t)).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
  const al = (b) => (b.al === "c" ? "center" : b.al === "r" ? "right" : "left"), fs = { s: "12px", m: "14px", l: "17px", xl: "22px" };
  const inner = arr(tpl.blocks).map((b) => {
    if (b.t === "text") return `<p style="margin:0 0 12px;font-size:${fs[b.sz] || "15px"};line-height:1.6;color:#334155;text-align:${al(b)};white-space:pre-wrap;${b.b ? "font-weight:bold;" : ""}${b.i ? "font-style:italic;" : ""}${b.ul ? "text-decoration:underline;" : ""}">${tx(b.x)}</p>`;
    if (b.t === "orderid") return mailIdBox(htmlEscape(rp(b.label || "MÃ ĐƠN HÀNG CỦA BẠN")), v.orderId || "", b.color || tpl.c1);
    if (b.t === "box") {
      const t = TPL_THEME[b.theme] || TPL_THEME.amber;
      return `<div style="background:${t[0]};border:2px dashed ${t[1]};padding:18px;border-radius:12px;text-align:center;margin:14px 0"><p style="margin:0;font-size:12px;color:${t[2]};font-weight:bold;text-transform:uppercase">${htmlEscape(rp(b.label))}</p><p style="margin:10px 0 0;font-size:${fs[b.sz] || "26px"};font-weight:900;color:${t[3]};word-break:break-word">${tx(b.x)}</p></div>`;
    }
    if (b.t === "info") return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:10px 0">${[["✉️", "Email", v.email], ["#️⃣", "Mã đơn", v.orderId], ["📦", "Gói VPN", v.pkg], ["⏰", "HSD", v.exp]].map(([ic, lb, val]) => `<tr><td style="padding:9px 6px;border-bottom:1px solid #f1f5f9;width:34%;font-size:13px;color:#64748b">${ic} ${lb}</td><td style="padding:9px 6px;border-bottom:1px solid #f1f5f9;font-size:14px;font-weight:bold;color:#0f172a;word-break:break-word">${htmlEscape(val || "—")}</td></tr>`).join("")}</table>`;
    if (b.t === "portal") return mailPortal(PD, htmlEscape(rp(b.x || "TRUY CẬP CỔNG KHÁCH HÀNG")), v.orderId);
    if (b.t === "support") return mailSupport(PD);
    if (b.t === "img") return /^https?:\/\//i.test(b.u || "") ? `<div style="text-align:${al(b)};margin:10px 0"><img src="${htmlEscape(b.u)}" style="max-width:100%;border-radius:8px"></div>` : "";
    if (b.t === "divider") return '<hr style="border:0;border-top:1px solid #e2e8f0;margin:16px 0">';
    if (b.t === "spacer") return `<div style="height:${Math.max(4, Math.min(200, parseInt(b.h) || 16))}px"></div>`;
    return "";
  }).join("");
  return mailShell(tpl.c1, tpl.c2, htmlEscape(rp(tpl.title)).replace(/\n/g, "<br>"), inner, tpl.ang, tpl.stop);
}
function orderVars(o, extra) {
  const pk = (typeof PKGS === "object" && PKGS ? PKGS[o.pkgId] || PKGS[detectPkg(o).id] : null) || DEFAULT_PKGS[o.pkgId] || DEFAULT_PKGS[detectPkg(o).id], dl = o.expDate && !isLifetime(o.expDate) ? Math.ceil((parseDmy(o.expDate) + 864e5 - NOW()) / 864e5) : "";
  return {
    email: o.email || "",
    orderId: o.id || "",
    pkgName: o.pkgName || (pk ? pk.n : ""),
    pkg: pk ? pkgStr(pk) : (o.pkg || o.pkgName || ""),
    exp: o.expDate || "",
    daysLeft: dl,
    nickname: o.nickname || "",
    zalo: o.zalo || "",
    reason: o.reason || "Vui lòng liên hệ Admin",
    ...(extra || {})
  };
}
const kindKey = (kind) => (kind === "upgrade" ? "upgrade" : kind === "renew" ? "renew" : "success");
function buildSuccessMailHtml(o, PD, kind, cms) {
  return mailRender(getTpl(cms, kindKey(kind)), orderVars(o), PD);
}
function buildExpMailHtml(o, expText, PD, cms) {
  return mailRender(getTpl(cms, "exp"), orderVars(o, { expText }), PD);
}
const sysSubject = (cms, key, o, extra) => subjVars(getTpl(cms, key).subject, orderVars(o, extra));

// ---- Mail báo cho Admin
const adminRows = (rows) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows.map(([ic, lb, v]) => `<tr><td style="padding:10px 6px;border-bottom:1px solid #f1f5f9;width:34%;font-size:13px;color:#64748b;vertical-align:top">${ic} ${lb}</td><td style="padding:10px 6px;border-bottom:1px solid #f1f5f9;font-size:14px;font-weight:bold;color:#0f172a;word-break:break-word">${v}</td></tr>`).join("")}</table>`;
function buildAdminMail(kind, o, x) {
  const pk = PKGS[o.pkgId] || PKGS[detectPkg(o).id], pkg = pk ? pkgStr(pk) : htmlEscape(o.pkgName || "—"), bank = isBankMethod(o.method);
  const E = htmlEscape, base = [["✉️", "Email", E(o.email || "—")], ["#️⃣", "Mã Đơn", `<span style="color:#ef4444;font-family:monospace">${E(o.id)}</span>`]];
  if (kind === "upgrade") {
    const cur = x && x.cur, tg = x && x.tg, qty = (x && x.qty) || 1, amtTxt = bank ? VND(o.pendingUpgrade ? o.pendingUpgrade.amount : 0) + "VND" : "¥" + (o.pendingUpgrade ? o.pendingUpgrade.amountCny || 0 : 0);
    return mailShell("#7e22ce", "#a855f7", "YÊU CẦU NÂNG GÓI", adminRows([...base, ["📦", "Gói VPN cũ", `${cur ? `${cur.n} - ${VND(cur.vnd)}VND` : pkg} x ${monthsOf(o)}`], ["🚀", "Gói VPN muốn nâng", `${tg ? `${tg.n} - ${VND(tg.vnd)}VND` : "—"} x ${qty} tháng`], ["💵", "Số tiền chênh lệch", `<span style="color:#16a34a">${amtTxt}</span>`], ["💬", "Zalo", E(o.zalo || "Không nhập")]]));
  }
  if (kind === "data") return mailShell("#2563eb", "#6366f1", "YÊU CẦU KIỂM TRA<br>DUNG LƯỢNG", adminRows([...base, ["📦", "Gói VPN", pkg], ["💬", "Zalo", E(o.zalo || "Không nhập")]]) + `<p style="margin:16px 0 0;font-size:12px;color:#1e40af;background:#eff6ff;padding:10px;border-radius:8px;text-align:center">Mở tab "Dung lượng" trên Admin để báo số GB cho khách.</p>`);
  const isRenew = kind === "renew", amtTxt = bank ? VND(o.totalVnd) + "VND" : "¥" + (o.totalCny || 0);
  return mailShell(isRenew ? "#0891b2" : "#2563eb", isRenew ? "#06b6d4" : "#6366f1", isRenew ? "KHÁCH GIA HẠN GÓI" : "KHÁCH BÁO ĐÃ CHUYỂN KHOẢN", adminRows([...base, ["📦", "Gói VPN", pkg], ["💵", "Số tiền", `<span style="color:#16a34a">${amtTxt}</span>`], ["📅", "Số tháng", monthsOf(o)], ["💬", "Zalo", E(o.zalo || "Không nhập")]]));
}

// ====================================================================
// YAML
// ====================================================================

function yamlQuote(value) {
  return JSON.stringify(String(value ?? ""));
}

function makeSimpleYaml(names) {
  const proxies = names.map(name => {
    return `    - ${JSON.stringify({ name, type: "vless", server: "127.0.0.1", port: 1, uuid: "00000000-0000-0000-0000-000000000000", udp: false, tls: true, servername: "vpntrinhhg.pages.dev", "skip-cert-verify": false })}`;
  });
  return ["mixed-port: 7890", "allow-lan: false", "bind-address: '*'", "mode: rule", "log-level: info", "proxies:", ...proxies, "proxy-groups:", `    - { name: "VPN Trinh Hg", type: select, proxies: [${names.map(yamlQuote).join(", ")}] }`, "rules:", '    - "MATCH,VPN Trinh Hg"'].join("\n");
}

// ====================================================================
// SIMPLE SING-BOX
// ====================================================================

function makeSimpleSingbox(names) {
  const outbounds = [{ type: "selector", tag: "VPN Trinh Hg", outbounds: names }, { type: "direct", tag: "direct" }, { type: "block", tag: "block" }, { type: "dns", tag: "dns-out" }];
  for (const name of names) {
    outbounds.push({
      type: "vless",
      tag: name,
      server: "127.0.0.1",
      server_port: 1,
      uuid: "00000000-0000-0000-0000-000000000000",
      tls: {
        enabled: true,
        server_name: "vpntrinhhg.pages.dev"
      }
    });
  }
  return JSON.stringify({
    log: { level: "info" },
    dns: {
      servers: [{ tag: "dns-direct", address: "223.5.5.5", detour: "direct" }],
      final: "dns-direct"
    },
    inbounds: [{
      type: "mixed",
      tag: "mixed-in",
      listen: "127.0.0.1",
      listen_port: 2080
    }],
    outbounds,
    route: {
      auto_detect_interface: true,
      rules: [{ protocol: "dns", outbound: "dns-out" }],
      final: "VPN Trinh Hg"
    }
  }, null, 2);
}

// ====================================================================
// BASE64
// ====================================================================

function decB64(str) {
  try {
    const clean = String(str || "").replace(/\s+/g, "");
    if (!clean) return "";
    const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  } catch { return "";
  }
}

function encB64(str) {
  const bytes = new TextEncoder().encode(String(str ?? ""));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// ====================================================================
// SUB PROCESS & CHUẨN HÓA NODE ĐỘC LẬP
// ====================================================================

// v2 — 2026-11-06 22:00 (UTC+7) — Thay từ khóa đơn âm "群", "频道" quá rộng bằng cụm từ cụ thể để không làm rơi node thật ("集群", "群马")
const INFO_SKIP = ["剩余流量", "已用流量", "套餐总量", "距离下次重置", "套餐到期", "认准官网", "官网地址", "官网", "kitty.fo", "SKYLUMO", "如果现在只能看到", "立即更新教程", "交流群", "官方群", "电报群", "TG群", "售后群", "官方频道", "通知频道", "公告"];
const ISP_DROP_KEYWORDS = new Set(["CUCM", "CMCU", "CTCUCM", "CTCU"]);
const REGION_FLAG_RULES = [
  [/香港|hong\s*kong|(?<![a-zA-Z])hk(?![a-zA-Z])/i, "🇭🇰", "HK"],
  [/[台臺][湾灣]|台北|臺北|新北|高雄|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義|taiwan|(?<![a-zA-Z])tw(?![a-zA-Z])/i, "🇹🇼", "TW"],
  [/日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩|japan|tokyo|osaka|(?<![a-zA-Z])jp(?![a-zA-Z])/i, "🇯🇵", "JP"],
  [/新加坡|狮城|獅城|singapore|(?<![a-zA-Z])sg(?![a-zA-Z])/i, "🇸🇬", "SG"],
  [/韩国|韓國|首尔|首爾|春川|korea|seoul|(?<![a-zA-Z])kr(?![a-zA-Z])/i, "🇰🇷", "KR"],
  [/美国|美國|洛杉矶|洛杉磯|圣何塞|聖何塞|西雅图|西雅圖|硅谷|纽约|紐約|达拉斯|芝加哥|united\s*states|america|(?<![a-zA-Z])us(?![a-zA-Z])/i, "🇺🇸", "US"],
  [/英国|英國|伦敦|倫敦|united\s*kingdom|(?<![a-zA-Z])uk(?![a-zA-Z])/i, "🇬🇧", "UK"],
  [/德国|德國|法兰克福|法蘭克福|germany|frankfurt|(?<![a-zA-Z])de(?![a-zA-Z])/i, "🇩🇪", "DE"],
  [/荷兰|荷蘭|阿姆斯特丹|netherlands|(?<![a-zA-Z])nl(?![a-zA-Z])/i, "🇳🇱", "NL"],
  [/马来西亚|馬來西亞|吉隆坡|malaysia|(?<![a-zA-Z])my(?![a-zA-Z])/i, "🇲🇾", "MY"],
];
const FLAG_EMOJI_RE = /(?:[\uD83C][\uDDE6-\uDDFF]){2}/g;
const LX_STRIP_MULT_RE = /新加坡|狮城|獅城|singapore|(?<![a-zA-Z])sg(?![a-zA-Z])|🇸🇬|日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩|japan|tokyo|osaka|(?<![a-zA-Z])jp(?![a-zA-Z])|🇯🇵/i;
const LX_DROP_TAGS = new Set(["BGP", "CUCM", "CMCU", "CTCUCM", "CTCU"]);
const LX_STREAM_RE = /流媒体|流媒體|解锁|解鎖|🎬/gi;
const LX_MULT_SEG_RE = /^[(\[【]?\s*(?:(\d+(?:\.\d+)?)\s*(?:[xX×]|倍率?)|[xX×]\s*(\d+(?:\.\d+)?))\s*[)\]】]?$/;
const LX_MULT_BRACKET_RE = /[\s\-_]*[(\[【]\s*(?:(\d+(?:\.\d+)?)\s*(?:[xX×]|倍率?)|[xX×]\s*(\d+(?:\.\d+)?))\s*[)\]】]/g;
const LX_MULT_INLINE_RE = /(?:^|[\s\-_])(?:(\d+(?:\.\d+)?)\s*(?:[xX×]|倍率?)|[xX×]\s*(\d+(?:\.\d+)?))(?=$|[\s\-_])/g;
const LX_NUM_RE = /(?<![\d.xX×vV(])(\d{1,3})(?:\s*号)?(?![\d.xX×倍GMKk)])/;
const LX_COUNTRY_CANONICAL = [
  [/香港|hong\s*kong|(?<![a-zA-Z])hk(?![a-zA-Z])/i, "🇭🇰", "香港", null],
  [/[台臺][湾灣]|台北|臺北|新北|高雄|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義|taiwan|(?<![a-zA-Z])tw(?![a-zA-Z])/i, "🇹🇼", "台湾", /台北|臺北|新北|高雄|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義/g],
  [/日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩|japan|tokyo|osaka|(?<![a-zA-Z])jp(?![a-zA-Z])/i, "🇯🇵", "日本", /东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩/g],
  [/新加坡|狮城|獅城|singapore|(?<![a-zA-Z])sg(?![a-zA-Z])/i, "🇸🇬", "新加坡", /狮城|獅城/g],
  [/美国|美國|洛杉矶|洛杉磯|圣何塞|聖何塞|西雅图|西雅圖|硅谷|纽约|紐約|达拉斯|芝加哥|凤凰城|亚特兰大|迈阿密|华盛顿|united\s*states|america|(?<![a-zA-Z])us(?![a-zA-Z])/i, "🇺🇸", "美国", /洛杉矶|洛杉磯|圣何塞|聖何塞|西雅图|西雅圖|硅谷|纽约|紐約|达拉斯|芝加哥|凤凰城|亚特兰大|迈阿密|华盛顿/g],
  [/英国|英國|伦敦|倫敦|曼彻斯特|united\s*kingdom|(?<![a-zA-Z])uk(?![a-zA-Z])/i, "🇬🇧", "英国", /伦敦|倫敦|曼彻斯特/g],
  [/韩国|韓國|首尔|首爾|春川|釜山|korea|seoul|(?<![a-zA-Z])kr(?![a-zA-Z])/i, "🇰🇷", "韩国", /首尔|首爾|春川|釜山/g],
  [/德国|德國|法兰克福|法蘭克福|柏林|germany|frankfurt|(?<![a-zA-Z])de(?![a-zA-Z])/i, "🇩🇪", "德国", /法兰克福|法蘭克福|柏林/g],
  [/荷兰|荷蘭|阿姆斯特丹|netherlands|(?<![a-zA-Z])nl(?![a-zA-Z])/i, "🇳🇱", "荷兰", /阿姆斯特丹/g],
  [/马来西亚|馬來西亞|吉隆坡|malaysia|(?<![a-zA-Z])my(?![a-zA-Z])/i, "🇲🇾", "马来西亚", /吉隆坡/g],
  [/法国|法國|巴黎|马赛|france|paris|(?<![a-zA-Z])fr(?![a-zA-Z])/i, "🇫🇷", "法国", /巴黎|马赛/g],
  [/加拿大|多伦多|温哥华|蒙特利尔|canada|(?<![a-zA-Z])ca(?![a-zA-Z])/i, "🇨🇦", "加拿大", /多伦多|温哥华|蒙特利尔/g],
  [/澳大利亚|澳洲|悉尼|墨尔本|australia|(?<![a-zA-Z])au(?![a-zA-Z])/i, "🇦🇺", "澳大利亚", /悉尼|墨尔本/g],
  [/越南|胡志明|河内|vietnam|(?<![a-zA-Z])vn(?![a-zA-Z])/i, "🇻🇳", "越南", /胡志明|河内/g],
  [/泰国|泰國|曼谷|thailand|(?<![a-zA-Z])th(?![a-zA-Z])/i, "🇹🇭", "泰国", /曼谷/g],
  [/印度|孟买|新德里|india|(?<![a-zA-Z])in(?![a-zA-Z])/i, "🇮🇳", "印度", /孟买|新德里/g],
  [/俄罗斯|俄羅斯|莫斯科|圣彼得堡|russia|(?<![a-zA-Z])ru(?![a-zA-Z])/i, "🇷🇺", "俄罗斯", /莫斯科|圣彼得堡/g],
  [/土耳其|伊斯坦布尔|turkey|(?<![a-zA-Z])tr(?![a-zA-Z])/i, "🇹🇷", "土耳其", /伊斯坦布尔/g],
];

function normalizeRegionFlags(name) {
  let s = String(name || "");
  if (!s) return s;
  s = s.replace(/(?:中国|中國)[\s\-·|]*(?=香港|[台臺][湾灣]|台北|臺北|高雄|新北|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義|hong\s*kong|taiwan|(?<![a-zA-Z])(?:hk|tw)(?![a-zA-Z]))/gi, "");
  const matched = [];
  for (const [re, flag, code] of REGION_FLAG_RULES) {
    if (re.test(s)) matched.push([flag, code]);
  }
  if (!matched.length) return s.replace(/\s{2,}/g, " ").trim();
  const hasHK = matched.some(([, c]) => c === "HK");
  const hasTW = matched.some(([, c]) => c === "TW");
  if (matched.length === 1) {
    const [targetFlag] = matched[0];
    if (hasHK || hasTW) {
      s = s.replace(/^(?:中国|中國)[\s\-·|]*/g, "");
    }
    const hasAnyFlag = /(?:[\uD83C][\uDDE6-\uDDFF]){2}/.test(s);
    if (hasAnyFlag) {
      s = s.replace(FLAG_EMOJI_RE, targetFlag);
      s = s.replace(new RegExp(`(?:${targetFlag}\\s*){2,}`, "g"), `${targetFlag} `);
    } else {
      s = `${targetFlag} ${s.trimStart()}`;
    }
  } else {
    if (hasHK && !hasTW) s = s.replace(/🇨🇳\s*/g, "🇭🇰");
    else if (hasTW && !hasHK) s = s.replace(/🇨🇳\s*/g, "🇹🇼");
  }
  return s.replace(/\s{2,}/g, " ").trim();
}

function cleanLiangxinNode(rawName, groupCounters = null) {
  if (!rawName) return "Liangxin - VPNTrinhHg";
  try {
    let s = String(rawName).replace(/\s*-\s*VPNTrinhHg(?:\s*\(\d+\))?$/g, "").trim();
    s = normalizeRegionFlags(s);
    const isSgOrJp = LX_STRIP_MULT_RE.test(s);
    let hasStream = false;
    let mult = "";
    const keptParts = [];

    for (let rawPart of s.split("|")) {
      let p = rawPart.trim();
      if (!p || LX_DROP_TAGS.has(p.toUpperCase())) continue;
      if (LX_STREAM_RE.test(p)) {
        hasStream = true;
        p = p.replace(LX_STREAM_RE, " ").replace(/\s{2,}/g, " ").trim();
      }
      LX_STREAM_RE.lastIndex = 0;
      if (!p || LX_DROP_TAGS.has(p.toUpperCase())) continue;

      const mSeg = p.match(LX_MULT_SEG_RE);
      if (mSeg) {
        const val = mSeg[1] || mSeg[2];
        if (!isSgOrJp && !mult && val) mult = `${val}x`;
        continue;
      }

      p = p.replace(LX_MULT_BRACKET_RE, (_, a, b) => {
        const val = a || b;
        if (!isSgOrJp && !mult && val) mult = `${val}x`;
        return "";
      });
      p = p.replace(LX_MULT_INLINE_RE, (_, a, b) => {
        const val = a || b;
        if (!isSgOrJp && !mult && val) mult = `${val}x`;
        return " ";
      });
      p = p.replace(/^[\s\-_]+|[\s\-_]+$/g, "").replace(/\s{2,}/g, " ").trim();
      if (p) keptParts.push(p);
    }

    let core = keptParts.join(" ").replace(/\s{2,}/g, " ").trim();
    if (!core) {
      const fb = normalizeRegionFlags(String(rawName).replace(/\s*-\s*VPNTrinhHg(?:\s*\(\d+\))?$/g, "").trim());
      return fb ? `${fb} - VPNTrinhHg` : "Liangxin - VPNTrinhHg";
    }

    const numMatch = core.match(LX_NUM_RE);
    const origNum = numMatch ? numMatch[1] : "";
    if (numMatch) {
      core = core.replace(LX_NUM_RE, " ").replace(/^[\s\-_]+|[\s\-_]+$/g, "").replace(/\s{2,}/g, " ").trim();
    }

    const matchedCountries = LX_COUNTRY_CANONICAL.filter(([re]) => re.test(core));
    const flagHeadMatch = core.match(/^((?:[\uD83C][\uDDE6-\uDDFF]){2})\s*(.*)$/);
    let baseLabel = core;
    let hasFlag = Boolean(flagHeadMatch);

    if (matchedCountries.length === 1) {
      const [countryRe, targetFlag, canonName, cityRe] = matchedCountries[0];
      hasFlag = true;
      let rest = core.replace(FLAG_EMOJI_RE, " ");
      rest = rest.replace(new RegExp(countryRe.source, "gi"), " ");
      if (cityRe) rest = rest.replace(cityRe, " ");
      rest = rest.replace(/^[\s\-_·]+|[\s\-_·]+$/g, "").replace(/\s{2,}/g, " ").trim();
      baseLabel = rest ? `${targetFlag} ${canonName}${rest}` : `${targetFlag} ${canonName}`;
    } else if (flagHeadMatch) {
      const f = flagHeadMatch[1];
      const r = flagHeadMatch[2].replace(/^[\s\-_·]+|[\s\-_·]+$/g, "").replace(/\s{2,}/g, " ").trim();
      baseLabel = r ? `${f} ${r}` : f;
    }

    const badges = [hasStream ? "🎬" : "", mult].filter(Boolean).join(" ");
    let numStr = "";
    if (groupCounters && typeof groupCounters === "object") {
      if (origNum || hasFlag) {
        const groupKey = `${baseLabel}|${badges}`;
        groupCounters[groupKey] = (groupCounters[groupKey] || 0) + 1;
        numStr = String(groupCounters[groupKey]).padStart(3, "0");
      }
    } else if (origNum) {
      numStr = origNum.padStart(3, "0");
    }

    const finalBody = [baseLabel, numStr, badges].filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim();
    return `${finalBody} - VPNTrinhHg`;
  } catch (e) {
    const fallback = normalizeRegionFlags(String(rawName).trim());
    return fallback.includes("VPNTrinhHg") ? fallback : `${fallback} - VPNTrinhHg`;
  }
}
function cleanDjjcNode(rawName) {
  if (!rawName) return "DJJC - VPNTrinhHg";
  try {
    let s = String(rawName).replace(/\s*-\s*VPNTrinhHg$/g, "").trim();
    s = s.replace(/(\d+(?:\.\d+)?)\s*倍率?/g, "$1x");
    s = s.replace(/(?<![\d.xX])(\d{1,2})(?:\s*号)?(?![\d.xX])/g, (_, num) => {
      return num.length === 2 ? num.padStart(3, "0") : num.padStart(2, "0");
    });
    return `${normalizeRegionFlags(s)} - VPNTrinhHg`;
  } catch (e) {
    const fallback = normalizeRegionFlags(String(rawName).trim());
    return fallback.includes("VPNTrinhHg") ? fallback : `${fallback} - VPNTrinhHg`;
  }
}

const KITTY_COUNTRY_MAP = [["United States", "美国", "🇺🇸"], ["Malaysia", "马来西亚", "🇲🇾"], ["Singapore", "新加坡", "🇸🇬"], ["Japan", "日本", "🇯🇵"], ["Korea", "韩国", "🇰🇷"], ["Netherlands", "荷兰", "🇳🇱"], ["United Kingdom", "英国", "🇬🇧"], ["Hong Kong", "香港", "🇭🇰"], ["Hongkong", "香港", "🇭🇰"], ["Taiwan", "台湾", "🇹🇼"], ["Germany", "德国", "🇩🇪"]];

function cleanKittyNode(rawName) {
  if (!rawName) return "Kitty - VPNTrinhHg";
  try {
    let s = String(rawName).replace(/\s*-\s*VPNTrinhHg$/g, "").trim();
    for (const [eng, cn, defaultFlag] of KITTY_COUNTRY_MAP) {
      const re = new RegExp("(" + eng + ")\\s*(\\d+)", "i");
      const m = s.match(re);
      if (m) {
        const num = m[2];
        return `${defaultFlag} VIP ${cn} ${num} - VPNTrinhHg`;
      }
    }
    const fallback = normalizeRegionFlags(String(rawName).trim());
    return fallback.includes("VPNTrinhHg") ? fallback : `${fallback} - VPNTrinhHg`;
  } catch (e) {
    const fallback = normalizeRegionFlags(String(rawName).trim());
    return fallback.includes("VPNTrinhHg") ? fallback : `${fallback} - VPNTrinhHg`;
  }
}

function cleanUniversalNode(rawName) {
  if (!rawName) return "VPN - VPNTrinhHg";
  let s = String(rawName).replace(/\s*-\s*VPNTrinhHg$/g, "").trim();
  return `${normalizeRegionFlags(s)} - VPNTrinhHg`;
}
// v1 — 2026-11-06 20:15 (UTC+7) — Hỗ trợ nhận diện Liangxin mới (7777699.xyz / lx) và bảo toàn Sing-box JSON gốc cho Custom V7/V8
function formatNodeName(rawName, prov = "liangxin", lxCounters = null) {
  const p = String(prov).toLowerCase();
  if (p.includes("custom")) return cleanUniversalNode(rawName);
  if (p.includes("kitty") || p === "kt" || /tohno-\d+\.top/i.test(p) || p.includes("oosaka")) return cleanKittyNode(rawName);
  if (p === "true" || p === "lx" || p.includes("liangxin") || p.includes("7777699.xyz")) return cleanLiangxinNode(rawName, lxCounters);
  if (p === "dj" || p.includes("djjc")) return cleanDjjcNode(rawName);
  return cleanUniversalNode(rawName);
}

// v2 — 2026-11-06 22:00 (UTC+7) — Hỗ trợ đầu vào Sing-box JSON, YAML, URI list (Base64 hoặc plain-text), cập nhật tag tham chiếu Sing-box và bắt lỗi định dạng rõ ràng
function processB64(rawB64, infoNames, vp, isLiangxin, sbPinMode = "none") {
  const rawTrim = String(rawB64 || "").trim();
  if (!rawTrim) return {
    newB64: "",
    yamlStr: "",
    singboxStr: "",
    error: "empty_subscription_input"
  };

  const isPlainJson = rawTrim.startsWith("{") && rawTrim.includes('"outbounds"');
  const isPlainYaml = /(?:^|\n)\s*proxies\s*:/m.test(rawTrim);
  const isPlainUriList = /^(?:vmess|vless|trojan|ss|hysteria2|hy2|tuic|anytls):\/\//im.test(rawTrim);

  const decoded = (isPlainJson || isPlainYaml || isPlainUriList) ? rawTrim : decB64(rawTrim);
  if (!decoded) return {
    newB64: "",
    yamlStr: "",
    singboxStr: "",
    error: "invalid_base64_or_format"
  };

  const newB64Lines = infoNames.map(n => vp + encodeURIComponent(n));
  const proxies = [];
  const seenNames = {};
  const lxCounters = {};
  const isCustomMode = /^custom/i.test(String(isLiangxin || ""));
  let customSingboxStr = "";
  let customYamlStr = "";

  const decTrim = decoded.trim();
  if (decTrim.startsWith("{") && decTrim.includes('"outbounds"')) {
    let sbData;
    try {
      sbData = JSON.parse(decTrim);
    } catch (e) {
      return {
        newB64: "",
        yamlStr: "",
        singboxStr: "",
        error: "invalid_singbox_json: " + (e.message || String(e))
      };
    }
    const keptOutbounds = [];
    const renamedMap = {};
    const removedSpamTags = new Set();

    for (const ob of (sbData.outbounds || [])) {
      if (!ob || typeof ob !== "object") continue;
      const oldName = String(ob.tag || "");
      const pType = String(ob.type || "");
      if (["selector", "urltest", "direct", "block", "dns"].includes(pType)) {
        keptOutbounds.push({ ...ob });
        continue;
      }
      if (!oldName || INFO_SKIP.some(k => oldName.includes(k)) || ob.server === "127.0.0.1" || ob.server === "1.1.1.1") {
        if (oldName) removedSpamTags.add(oldName);
        continue;
      }
      let newName = formatNodeName(oldName, isLiangxin, lxCounters);
      if (seenNames[newName]) {
        seenNames[newName]++;
        newName = `${newName} (${seenNames[newName]})`;
      } else {
        seenNames[newName] = 1;
      }
      renamedMap[oldName] = newName;
      keptOutbounds.push({ ...ob, tag: newName });

      if (pType === "vless") {
        const tlsObj = ob.tls || {};
        const trObj = ob.transport || {};
        const realityObj = tlsObj.reality || {};
        const flow = ob.flow || "";
        const sni = tlsObj.server_name || "";
        const fp = tlsObj.utls?.fingerprint || "";
        let secType = "none";

        const px = {
          name: newName,
          type: "vless",
          server: ob.server,
          port: Number(ob.server_port) || 443,
          uuid: ob.uuid,
          udp: true
        };
        if (flow) px.flow = flow;
        if (fp) px["client-fingerprint"] = fp;
        if (sni) px.servername = sni;

        if (tlsObj.enabled) {
          px.tls = true;
          if (realityObj.enabled || realityObj.public_key) {
            secType = "reality";
            const ro = {};
            if (realityObj.public_key) ro["public-key"] = realityObj.public_key;
            if (realityObj.short_id) ro["short-id"] = realityObj.short_id;
            if (Object.keys(ro).length) px["reality-opts"] = ro;
          } else {
            secType = "tls";
          }
          if (tlsObj.insecure) px["skip-cert-verify"] = true;
          if (tlsObj.alpn) px.alpn = Array.isArray(tlsObj.alpn) ? tlsObj.alpn : [String(tlsObj.alpn)];
        }

        const trType = trObj.type || "tcp";
        const params = [];
        if (trType === "ws") {
          px.network = "ws";
          const wsPath = trObj.path || "/";
          const wsHost = trObj.headers?.Host || sni || px.server;
          px["ws-opts"] = { path: wsPath, headers: { Host: wsHost } };
          params.push("type=ws", `path=${encodeURIComponent(wsPath)}`);
          if (wsHost) params.push(`host=${encodeURIComponent(wsHost)}`);
        } else if (trType === "grpc") {
          px.network = "grpc";
          const sn = trObj.service_name || "";
          px["grpc-opts"] = { "grpc-service-name": sn };
          params.push("type=grpc");
          if (sn) params.push(`serviceName=${encodeURIComponent(sn)}`);
        } else {
          px.network = "tcp";
          params.push("type=tcp");
        }

        params.push(`security=${secType}`);
        if (secType === "reality") {
          if (realityObj.public_key) params.push(`pbk=${realityObj.public_key}`);
          if (realityObj.short_id) params.push(`sid=${realityObj.short_id}`);
          if (sni) params.push(`sni=${sni}`);
          if (fp) params.push(`fp=${fp}`);
        } else if (secType === "tls") {
          if (sni) params.push(`sni=${sni}`);
          if (fp) params.push(`fp=${fp}`);
          if (tlsObj.insecure) params.push("insecure=1");
        }
        if (flow) params.push(`flow=${flow}`);

        proxies.push(px);
        newB64Lines.push(`vless://${encodeURIComponent(px.uuid)}@${px.server}:${px.port}?${params.join("&")}#${encodeURIComponent(newName)}`);
      } else if (pType === "hysteria2" || pType === "hy2") {
        const tlsObj = ob.tls || {};
        const obfsObj = ob.obfs || {};
        const px = {
          name: newName,
          type: "hysteria2",
          server: ob.server,
          port: Number(ob.server_port) || 443,
          password: ob.password,
          udp: true,
          "skip-cert-verify": Boolean(tlsObj.insecure)
        };
        if (tlsObj.server_name) px.sni = tlsObj.server_name;
        const fpVal = tlsObj.fingerprint || tlsObj.utls?.fingerprint;
        if (fpVal) px.fingerprint = String(fpVal);
        if (tlsObj.alpn) px.alpn = Array.isArray(tlsObj.alpn) ? tlsObj.alpn : [String(tlsObj.alpn)];
        if (obfsObj.type) px.obfs = obfsObj.type;
        if (obfsObj.password) px["obfs-password"] = obfsObj.password;
        let mport = ob.mport || ob.ports || ob.server_ports;
        if (mport) {
          if (Array.isArray(mport)) mport = mport.map(x => String(x).replace(":", "-")).join(",");
          px.mport = String(mport);
          px.ports = String(mport);
        }
        proxies.push(px);
        newB64Lines.push(proxyToUri(px));
      }
    }

    if (isCustomMode && keptOutbounds.length) {
      const infoOutbounds = infoNames.map((n, idx) => ({
        type: "vless",
        tag: `${n} § ${idx}`,
        server: "127.0.0.1",
        server_port: 1,
        uuid: "00000000-0000-0000-0000-000000000000",
        packet_encoding: "xudp",
        tls: {
          enabled: true,
          server_name: "vpntrinhhg.pages.dev"
        }
      }));
      const infoTags = infoOutbounds.map(x => x.tag);
      for (const ob of keptOutbounds) {
        if (Array.isArray(ob.outbounds)) {
          const mapped = ob.outbounds
            .filter(t => !removedSpamTags.has(t))
            .map(t => renamedMap[t] || t);
          if (ob.type === "selector") {
            ob.outbounds = [...infoTags, ...mapped.filter(t => !infoTags.includes(t))];
          } else {
            ob.outbounds = mapped;
          }
          if (ob.default && renamedMap[ob.default]) ob.default = renamedMap[ob.default];
        }
      }
      if (sbData.route && typeof sbData.route === "object") {
        if (sbData.route.final && renamedMap[sbData.route.final]) {
          sbData.route.final = renamedMap[sbData.route.final];
        }
        if (Array.isArray(sbData.route.rules)) {
          for (const r of sbData.route.rules) {
            if (r && r.outbound && renamedMap[r.outbound]) r.outbound = renamedMap[r.outbound];
          }
        }
      }
      if (sbData.dns && typeof sbData.dns === "object" && Array.isArray(sbData.dns.servers)) {
        for (const s of sbData.dns.servers) {
          if (s && s.detour && renamedMap[s.detour]) s.detour = renamedMap[s.detour];
        }
      }
      const preserved = { ...sbData, outbounds: [...infoOutbounds, ...keptOutbounds] };
      customSingboxStr = JSON.stringify(preserved, null, 2);
    }
  } else if (/(?:^|\n)\s*proxies\s*:/m.test(decTrim)) {
    const parsedProxies = parseYamlProxiesBlock(decTrim);
    for (const pxObj of parsedProxies) {
      const oldName = String(pxObj.name || "");
      if (!oldName || INFO_SKIP.some(k => oldName.includes(k)) || pxObj.server === "127.0.0.1") continue;
      let newName = formatNodeName(oldName, isLiangxin, lxCounters);
      if (seenNames[newName]) {
        seenNames[newName]++;
        newName = `${newName} (${seenNames[newName]})`;
      } else {
        seenNames[newName] = 1;
      }
      pxObj.name = newName;
      pxObj.port = Number(pxObj.port) || 443;
      if (typeof pxObj.alpn === "string") pxObj.alpn = pxObj.alpn.split(",").map(s => s.trim()).filter(Boolean);
      const portHop = pxObj.ports || pxObj.mport;
      if (portHop) {
        pxObj.ports = String(portHop);
        pxObj.mport = String(portHop);
      }
      proxies.push(pxObj);
      const uriLine = proxyToUri(pxObj);
      if (uriLine) newB64Lines.push(uriLine);
    }
    if (isCustomMode) {
      customYamlStr = decTrim;
    }
    if (!proxies.length && !customYamlStr) {
      return {
        newB64: "",
        yamlStr: "",
        singboxStr: "",
        error: "invalid_yaml_proxies"
      };
    }
  } else {
    const lines = decTrim.split(/\r?\n/).map(l => l.trim()).filter(l => l.includes("://"));
    if (!lines.length) {
      return {
        newB64: "",
        yamlStr: "",
        singboxStr: "",
        error: "invalid_uri_list"
      };
    }
    for (const line of lines) {
      if (line.includes("127.0.0.1")) continue;
      const hi = line.lastIndexOf("#");
      let name = hi >= 0 ? safeDecode(line.slice(hi + 1)) : "";
      if (!name) name = "VPN Node";
      if (INFO_SKIP.some(k => name.includes(k))) continue;

      const base = hi >= 0 ? line.slice(0, hi) : line;
      let newName = formatNodeName(name, isLiangxin, lxCounters);
      if (seenNames[newName]) {
        seenNames[newName]++;
        newName = `${newName} (${seenNames[newName]})`;
      } else {
        seenNames[newName] = 1;
      }

      const newLine = base + "#" + encodeURIComponent(newName);
      const proxy = parseURI(newLine);
      if (proxy && proxy.server && proxy.name) {
        proxies.push(proxy);
        newB64Lines.push((proxy.type === "hysteria2" && normalizeHexFingerprint(proxy.fingerprint)) ? (proxyToUri(proxy) || newLine) : newLine);
      } else {
        newB64Lines.push(newLine);
      }
    }
  }

  const newB64 = encB64(newB64Lines.join("\n"));
  const yamlStr = customYamlStr || (proxies.length ? buildYaml(proxies, infoNames, isLiangxin) : "");
  const singboxStr = customSingboxStr
    ? (sbPinMode === "v15" ? patchCustomSingboxStr(customSingboxStr, proxies, sbPinMode) : customSingboxStr)
    : (proxies.length ? buildSingboxFull(proxies, infoNames, isLiangxin, sbPinMode) : "");

  return { newB64, yamlStr, singboxStr };
}

// ====================================================================
// URI PARSER
// ====================================================================

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch { return value;
  }
}

function splitTopLevel(str, sep = ",") {
  const out = [];
  let cur = "", depth = 0, quote = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      cur += ch;
      if (ch === "\\" && i + 1 < str.length) {
        cur += str[++i];
        continue;
      }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") depth = Math.max(0, depth - 1);
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() || out.length) out.push(cur);
  return out;
}

function parseYamlScalar(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("{") && s.endsWith("}")) return parseInlineYamlObject(s);
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    return inner ? splitTopLevel(inner, ",").map(v => parseYamlScalar(v)) : [];
  }
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      const normalized = s
        .replace(/\\U([0-9a-fA-F]{8})/g, (m, hex) => {
        const cp = parseInt(hex, 16);
        return cp <= 0x10FFFF ? String.fromCodePoint(cp) : m;
      })
        .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      try {
        return JSON.parse(normalized);
      } catch {}
      return normalized.slice(1, -1);
    }
    return s.slice(1, -1);
  }
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~") return null;
  if (/^-?\d+$/.test(s)) return Number(s);
  return s;
}

function parseInlineYamlObject(block) {
  const s = String(block || "").trim();
  if (!s.startsWith("{") || !s.endsWith("}")) return {};
  try {
    return JSON.parse(s);
  } catch {}
  const inner = s.slice(1, -1).trim();
  const obj = {};
  if (!inner) return obj;
  for (const part of splitTopLevel(inner, ",")) {
    let idx = -1, quote = "";
    for (let i = 0; i < part.length; i++) {
      const ch = part[i];
      if (quote) {
        if (ch === "\\" && i + 1 < part.length) {
          i++;
          continue;
        }
        if (ch === quote) quote = "";
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === ":") {
        idx = i;
        break;
      }
    }
    if (idx < 0) continue;
    const rawKey = part.slice(0, idx).trim();
    const key = rawKey.replace(/^["']|["']$/g, "");
    const val = part.slice(idx + 1).trim();
    if (key) obj[key] = parseYamlScalar(val);
  }
  return obj;
}

function parseYamlProxiesBlock(yamlText) {
  const lines = String(yamlText || "").split(/\r?\n/);
  const result = [];
  let inProxies = false, proxiesIndent = -1, itemIndent = -1, curObj = null, stack = [];

  const flushCur = () => {
    if (curObj && Object.keys(curObj).length) result.push(curObj);
    curObj = null;
    itemIndent = -1;
    stack = [];
  };
  const assignKey = (target, lineStr, baseIndent) => {
    const cIdx = lineStr.indexOf(":");
    if (cIdx < 0) return;
    const k = lineStr.slice(0, cIdx).trim().replace(/^["']|["']$/g, "");
    const v = lineStr.slice(cIdx + 1).trim();
    if (!k) return;
    if (v === "") {
      target[k] = {};
      stack.push({ indent: baseIndent, obj: target[k], parent: target, key: k });
    } else {
      target[k] = parseYamlScalar(v);
    }
  };

  for (const raw of lines) {
    const noComment = raw.trim();
    if (!noComment || noComment.startsWith("#")) continue;
    const indent = raw.search(/\S/);
    if (!inProxies) {
      if (/^proxies\s*:/i.test(noComment)) { inProxies = true; proxiesIndent = indent; }
      continue;
    }
    if (indent <= proxiesIndent && !noComment.startsWith("-") && /^[a-zA-Z0-9_-]+\s*:/.test(noComment)) {
      flushCur();
      inProxies = false;
      continue;
    }
    if (noComment.startsWith("-")) {
      const afterDash = noComment.slice(1).trim();
      if (curObj && stack.length && indent > itemIndent) {
        while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
        const top = stack[stack.length - 1];
        if (!Array.isArray(top.obj)) { top.obj = []; top.parent[top.key] = top.obj; }
        top.obj.push(parseYamlScalar(afterDash));
        continue;
      }
      flushCur();
      if (afterDash.startsWith("{") && afterDash.endsWith("}")) {
        const inlineObj = parseInlineYamlObject(afterDash);
        if (inlineObj && Object.keys(inlineObj).length) result.push(inlineObj);
        continue;
      }
      curObj = {};
      itemIndent = indent;
      assignKey(curObj, afterDash, indent + 2);
      continue;
    }
    if (!curObj || !noComment.includes(":")) continue;
    while (stack.length && indent <= stack[stack.length - 1].indent) stack.pop();
    const target = stack.length ? stack[stack.length - 1].obj : curObj;
    if (target && typeof target === "object" && !Array.isArray(target)) {
      assignKey(target, noComment, indent);
    }
  }
  flushCur();
  return result;
}

function proxyToUri(p) {
  if (!p || !p.type || !p.server) return "";
  const port = Number(p.port) || 443;
  const frag = encodeURIComponent(p.name || "VPN Node");
  if (p.type === "hysteria2" || p.type === "hy2") {
    const qp = [];
    const fpHex = normalizeHexFingerprint(p.fingerprint);
    if (p.sni) qp.push(`sni=${encodeURIComponent(p.sni)}`);
    if (fpHex) {
      qp.push("insecure=0");
      qp.push(`pinSHA256=${encodeURIComponent(fpHex)}`);
    } else {
      if (p["skip-cert-verify"] === true) qp.push("insecure=1");
      else if (p["skip-cert-verify"] === false) qp.push("insecure=0");
      if (p.fingerprint) qp.push(`pinSHA256=${encodeURIComponent(p.fingerprint)}`);
    }
    if (p.alpn) {
      const alpnStr = Array.isArray(p.alpn) ? p.alpn.join(",") : String(p.alpn);
      if (alpnStr) qp.push(`alpn=${encodeURIComponent(alpnStr)}`);
    }
    if (p.obfs) qp.push(`obfs=${encodeURIComponent(p.obfs)}`);
    if (p["obfs-password"]) qp.push(`obfs-password=${encodeURIComponent(p["obfs-password"])}`);
    const hop = p.mport || p.ports;
    if (hop) qp.push(`mport=${encodeURIComponent(hop)}`, `ports=${encodeURIComponent(hop)}`);
    const qs = qp.length ? `?${qp.join("&")}` : "";
    return `hysteria2://${encodeURIComponent(p.password || "")}@${p.server}:${port}${qs}#${frag}`;
  }
  if (p.type === "vless" && p.uuid) {
    const qp = [`type=${encodeURIComponent(p.network || "tcp")}`];
    const hasReality = !!(p["reality-opts"] && p["reality-opts"]["public-key"]);
    if (hasReality) {
      qp.push("security=reality");
      qp.push(`pbk=${encodeURIComponent(p["reality-opts"]["public-key"])}`);
      if (p["reality-opts"]["short-id"]) qp.push(`sid=${encodeURIComponent(p["reality-opts"]["short-id"])}`);
      if (p["reality-opts"]["support-x25519mlkem768"]) qp.push("pq=1");
    } else if (p.tls) {
      qp.push("security=tls");
      if (p["skip-cert-verify"]) qp.push("insecure=1");
    } else {
      qp.push("security=none");
    }
    if (p.servername) qp.push(`sni=${encodeURIComponent(p.servername)}`);
    if (p["client-fingerprint"]) qp.push(`fp=${encodeURIComponent(p["client-fingerprint"])}`);
    if (p.flow) qp.push(`flow=${encodeURIComponent(p.flow)}`);
    if (p.network === "ws" && p["ws-opts"]) {
      qp.push(`path=${encodeURIComponent(p["ws-opts"].path || "/")}`);
      if (p["ws-opts"].headers?.Host) qp.push(`host=${encodeURIComponent(p["ws-opts"].headers.Host)}`);
    } else if (p.network === "grpc" && p["grpc-opts"]?.["grpc-service-name"]) {
      qp.push(`serviceName=${encodeURIComponent(p["grpc-opts"]["grpc-service-name"])}`);
    }
    return `vless://${encodeURIComponent(p.uuid)}@${p.server}:${port}?${qp.join("&")}#${frag}`;
  }
  if (p.type === "trojan" && p.password !== undefined) {
    const qp = [];
    if (p.sni) qp.push(`sni=${encodeURIComponent(p.sni)}`);
    if (p["skip-cert-verify"]) qp.push("allowInsecure=1");
    const qs = qp.length ? `?${qp.join("&")}` : "";
    return `trojan://${encodeURIComponent(p.password)}@${p.server}:${port}${qs}#${frag}`;
  }
  if (p.type === "anytls" && p.password !== undefined) {
    const qp = [];
    if (p.sni) qp.push(`sni=${encodeURIComponent(p.sni)}`);
    if (p["client-fingerprint"]) qp.push(`fp=${encodeURIComponent(p["client-fingerprint"])}`);
    if (p.alpn) qp.push(`alpn=${encodeURIComponent(Array.isArray(p.alpn) ? p.alpn.join(",") : p.alpn)}`);
    if (p["skip-cert-verify"]) qp.push("insecure=1");
    const qs = qp.length ? `?${qp.join("&")}` : "";
    return `anytls://${encodeURIComponent(p.password)}@${p.server}:${port}${qs}#${frag}`;
  }
  return "";
}

function parseURI(line) {
  try {
    const hi = line.lastIndexOf("#");
    const name = hi >= 0 ? safeDecode(line.slice(hi + 1)) : "";
    const base = hi >= 0 ? line.slice(0, hi) : line;
    const u = new URL(base);
    const p = {};
    u.searchParams.forEach((v, k) => {
      p[k] = v;
    });
    const proto = u.protocol.replace(":", "").toLowerCase();

    // v2 — 2026-11-06 21:10 (UTC+7) — Gán cả ports + mport cho Hysteria2 và network: tcp cho VLESS
    if (proto === "hysteria2" || proto === "hy2") {
      const insecureRaw = p.insecure ?? p.allowInsecure;
      const skipCert = insecureRaw !== undefined ? (insecureRaw === "1" || insecureRaw === "true") : false;
      const proxy = {
        name,
        type: "hysteria2",
        server: u.hostname,
        port: parseInt(u.port) || 443,
        password: safeDecode(u.username || ""),
        udp: true,
        "skip-cert-verify": skipCert
      };
      if (p.sni || p.peer) proxy.sni = p.sni || p.peer;
      const fpVal = p.pinSHA256 || p.fingerprint || p.fp;
      if (fpVal) proxy.fingerprint = fpVal;
      if (p.alpn) proxy.alpn = p.alpn.split(",").map(s => s.trim()).filter(Boolean);
      if (p.obfs) proxy.obfs = p.obfs;
      if (p["obfs-password"]) proxy["obfs-password"] = safeDecode(p["obfs-password"]);
      const portHop = p.ports || p.mport;
      if (portHop) {
        proxy.ports = portHop;
        proxy.mport = portHop;
      }
      return proxy;
    }

    if (proto === "vless") {
      const sec = (p.security || "none").toLowerCase();
      const net = (p.type || "tcp").toLowerCase();
      const proxy = {
        name,
        type: "vless",
        server: u.hostname,
        port: parseInt(u.port) || 443,
        uuid: safeDecode(u.username || ""),
        udp: true,
        network: net || "tcp"
      };

      proxy.tls = sec === "tls" || sec === "reality";
      if (p.insecure === "1") proxy["skip-cert-verify"] = true;
      if (p.flow) proxy.flow = p.flow;
      if (p.fp) proxy["client-fingerprint"] = p.fp;
      if (p.sni) proxy.servername = p.sni;

      if (sec === "reality") {
        const ro = {};
        if (p.pbk) ro["public-key"] = p.pbk;
        if (p.sid) ro["short-id"] = p.sid;
        if (p.pq === "1" || p["support-x25519mlkem768"] === "1" || p["support-x25519mlkem768"] === "true") ro["support-x25519mlkem768"] = true;
        if (Object.keys(ro).length) proxy["reality-opts"] = ro;
      }

      if (net === "ws") {
        proxy.network = "ws";
        proxy["ws-opts"] = {
          path: safeDecode(p.path || "/"),
          headers: { Host: p.host || u.hostname }
        };
      } else if (net === "grpc") {
        proxy.network = "grpc";
        proxy["grpc-opts"] = { "grpc-service-name": p.serviceName || "" };
      }
      return proxy;
    }

    if (proto === "trojan") {
      return {
        name,
        type: "trojan",
        server: u.hostname,
        port: parseInt(u.port) || 443,
        password: safeDecode(u.username || ""),
        udp: true,
        ...(p.sni ? { sni: p.sni } : {}),
        ...(p.allowInsecure === "1" ? { "skip-cert-verify": true } : {})
      };
    }
    if (proto === "anytls") {
      return {
        name,
        type: "anytls",
        server: u.hostname,
        port: parseInt(u.port) || 443,
        password: safeDecode(u.username || ""),
        udp: true,
        "skip-cert-verify": true,
        ...(p.sni ? { sni: p.sni } : {}),
        ...(p.fp ? { "client-fingerprint": p.fp } : {}),
        ...(p.alpn ? { alpn: p.alpn.split(",") } : {})
      };
    }
  } catch { return null;
  }
  return null;
}

// ====================================================================
// 3 BỘ DNS & RULES ĐỘC LẬP TƯỜNG MINH 100% (LIANGXIN, DJJC, COMBO)
// ====================================================================

const LIANGXIN_DNS_STR = `
dns:
  enable: true
  ipv6: false
  default-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  use-hosts: true
  respect-rules: true
  proxy-server-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
  nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
  fallback: [1.1.1.1, 8.8.8.8]
  fallback-filter:
    geoip: true
    geoip-code: CN
    geosite: [gfw]
    ipcidr: [240.0.0.0/4]
    domain: [+.google.com, +.facebook.com, +.youtube.com]
`.trim();

const DJJC_DNS_STR = LIANGXIN_DNS_STR;

const COMBO_DNS_STR = `
dns:
  enable: true
  ipv6: false
  default-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  use-hosts: true
  respect-rules: true
  proxy-server-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
  nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114, 'https://doh.pub/dns-query', 'https://dns.alidns.com/dns-query']
  fallback: [1.1.1.1, 8.8.8.8, 'https://doh.dns.sb/dns-query', 'https://dns.cloudflare.com/dns-query', 'https://dns.twnic.tw/dns-query', 'tls://8.8.4.4:853']
  fallback-filter:
    geoip: true
    geoip-code: CN
    geosite: [gfw]
    ipcidr: [240.0.0.0/4, 0.0.0.0/32]
    domain: [+.google.com, +.facebook.com, +.youtube.com]
`.trim();

const KITTY_DNS_STR = `
dns:
  enable: true
  prefer-h3: false
  ipv6: false
  ipv6-timeout: 100
  use-hosts: true
  use-system-hosts: false
  respect-rules: true
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
  proxy-server-nameserver:
    - https://dns.alidns.com/dns-query
    - https://doh.pub/dns-query
    - 223.5.5.5
    - 119.29.29.29
  direct-nameserver:
    - https://doh.pub/dns-query
    - https://dns.alidns.com/dns-query
    - 223.5.5.5
    - 119.29.29.29
  nameserver:
    - https://dns.alidns.com/dns-query
    - https://doh.pub/dns-query
    - 223.5.5.5
    - 119.29.29.29
  fallback:
    - https://dns.cloudflare.com/dns-query
    - https://dns.google/dns-query
    - 1.1.1.1
    - 8.8.8.8
  fallback-filter:
    geoip: true
    geoip-code: "CN"
    ipcidr:
      - 240.0.0.0/4
    domain:
      - "+.google.com"
      - "+.facebook.com"
      - "+.youtube.com"
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter:
    - "*.lan"
    - "*.local"
    - "*.direct"
    - "*.localhost"
    - "time.*.com"
    - "ntp.*.com"
    - "time.*.gov"
    - "time.*.apple.com"
    - "time.windows.com"
    - "time.nist.gov"
    - "+.pool.ntp.org"
    - "*.msftconnecttest.com"
    - "*.msftncsi.com"
    - "localhost.ptlogin2.qq.com"
    - "*.cmpassport.com"
    - "*.mcdn.bilivideo.cn"
    - "*.battlenet.com.cn"
    - "+.wotgame.cn"
    - "+.wggames.cn"
    - "+.wowsgame.cn"
    - "id6.me"
    - "lens.l.google.com"
    - "captive.apple.com"
    - "connectivitycheck.gstatic.com"
  fake-ip-filter-mode: blacklist
  fake-ip-ttl: 1
  cache-algorithm: arc
  cache-max-size: 0
`.trim();

// ====================================================================
// 4 BỘ RULES CLASH/SINGBOX THÔ TÁCH RIÊNG TỪNG NGUỒN (KHỚP 100% GỐC)
// ====================================================================
const KITTY_RULES_RAW = `
IP-CIDR,1.1.1.1/32,VPN Trinh Hg,no-resolve
IP-CIDR,8.8.8.8/32,VPN Trinh Hg,no-resolve
DOMAIN,dns.google,VPN Trinh Hg
DOMAIN,dns.cloudflare.com,VPN Trinh Hg
DOMAIN,m1.tohno-1.top,DIRECT
DOMAIN-SUFFIX,tohno-1.top,DIRECT
DOMAIN,m1.tohno-2.top,DIRECT
DOMAIN-SUFFIX,tohno-2.top,DIRECT
DOMAIN-SUFFIX,oh-node.com,DIRECT
DST-PORT,123,DIRECT
IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
IP-CIDR,10.0.0.0/8,DIRECT,no-resolve
IP-CIDR,172.16.0.0/12,DIRECT,no-resolve
IP-CIDR,192.168.0.0/16,DIRECT,no-resolve
IP-CIDR,100.64.0.0/10,DIRECT,no-resolve
IP-CIDR,169.254.0.0/16,DIRECT,no-resolve
IP-CIDR6,::1/128,DIRECT,no-resolve
IP-CIDR6,fc00::/7,DIRECT,no-resolve
IP-CIDR6,fe80::/10,DIRECT,no-resolve
DOMAIN-SUFFIX,trace.qq.com,REJECT
DOMAIN-SUFFIX,beacon.qq.com,REJECT
DOMAIN-SUFFIX,report.qq.com,REJECT
DOMAIN-SUFFIX,pingtas.qq.com,REJECT
DOMAIN-SUFFIX,pingtcss.qq.com,REJECT
DOMAIN-SUFFIX,stats.g.qq.com,REJECT
DOMAIN-SUFFIX,isdspeed.qq.com,REJECT
DOMAIN-SUFFIX,tp.linksgo.qq.com,REJECT
DOMAIN-SUFFIX,webpush.wx.qq.com,REJECT
DOMAIN-SUFFIX,mi.gdt.qq.com,REJECT
DOMAIN-SUFFIX,t.gdt.qq.com,REJECT
DOMAIN-SUFFIX,e.qq.com,REJECT
DOMAIN-SUFFIX,l.qq.com,REJECT
DOMAIN-SUFFIX,btrace.qq.com,REJECT
DOMAIN-SUFFIX,gdt.qq.com,REJECT
DOMAIN-SUFFIX,pgdt.gtimg.cn,REJECT
DOMAIN-SUFFIX,adsmind.gdtimg.com,REJECT
DOMAIN-KEYWORD,admarvel,REJECT
DOMAIN-KEYWORD,admaster,REJECT
DOMAIN-KEYWORD,adsage,REJECT
DOMAIN-KEYWORD,adwords,REJECT
DOMAIN-SUFFIX,doubleclick.net,REJECT
DOMAIN-SUFFIX,appsflyer.com,REJECT
DOMAIN-SUFFIX,openai.com,VPN Trinh Hg
DOMAIN-SUFFIX,chatgpt.com,VPN Trinh Hg
DOMAIN-SUFFIX,oaistatic.com,VPN Trinh Hg
DOMAIN-SUFFIX,oaiusercontent.com,VPN Trinh Hg
DOMAIN-SUFFIX,anthropic.com,VPN Trinh Hg
DOMAIN-SUFFIX,claude.ai,VPN Trinh Hg
DOMAIN-SUFFIX,gemini.google.com,VPN Trinh Hg
DOMAIN-SUFFIX,bard.google.com,VPN Trinh Hg
DOMAIN-SUFFIX,aistudio.google.com,VPN Trinh Hg
DOMAIN-SUFFIX,notebooklm.google.com,VPN Trinh Hg
DOMAIN-SUFFIX,makersuite.google.com,VPN Trinh Hg
DOMAIN-SUFFIX,ai.google.dev,VPN Trinh Hg
DOMAIN-SUFFIX,generativelanguage.googleapis.com,VPN Trinh Hg
DOMAIN-SUFFIX,grok.com,VPN Trinh Hg
DOMAIN-SUFFIX,x.ai,VPN Trinh Hg
DOMAIN-SUFFIX,midjourney.com,VPN Trinh Hg
DOMAIN-SUFFIX,poe.com,VPN Trinh Hg
DOMAIN-SUFFIX,cursor.sh,VPN Trinh Hg
DOMAIN-SUFFIX,cursor.com,VPN Trinh Hg
DOMAIN-SUFFIX,perplexity.ai,VPN Trinh Hg
DOMAIN-SUFFIX,sora.com,VPN Trinh Hg
DOMAIN-SUFFIX,v0.dev,VPN Trinh Hg
DOMAIN-SUFFIX,cohere.ai,VPN Trinh Hg
DOMAIN-SUFFIX,cohere.com,VPN Trinh Hg
DOMAIN-SUFFIX,huggingface.co,VPN Trinh Hg
DOMAIN-SUFFIX,openrouter.ai,VPN Trinh Hg
DOMAIN-SUFFIX,groq.com,VPN Trinh Hg
DOMAIN-SUFFIX,mistral.ai,VPN Trinh Hg
DOMAIN-SUFFIX,character.ai,VPN Trinh Hg
DOMAIN-SUFFIX,civitai.com,VPN Trinh Hg
DOMAIN-SUFFIX,elevenlabs.io,VPN Trinh Hg
DOMAIN-SUFFIX,suno.com,VPN Trinh Hg
DOMAIN-SUFFIX,deepseek.com,VPN Trinh Hg
DOMAIN,api.githubcopilot.com,VPN Trinh Hg
DOMAIN,api.jetbrains.ai,VPN Trinh Hg
DOMAIN-SUFFIX,tiktok.com,VPN Trinh Hg
DOMAIN-SUFFIX,tiktokcdn.com,VPN Trinh Hg
DOMAIN-SUFFIX,tiktokv.com,VPN Trinh Hg
DOMAIN-SUFFIX,byteoversea.com,VPN Trinh Hg
DOMAIN-SUFFIX,ibytedtos.com,VPN Trinh Hg
DOMAIN-SUFFIX,musical.ly,VPN Trinh Hg
DOMAIN-SUFFIX,snssdk.com,VPN Trinh Hg
DOMAIN-SUFFIX,google.com,VPN Trinh Hg
DOMAIN-SUFFIX,youtube.com,VPN Trinh Hg
DOMAIN-SUFFIX,youtu.be,VPN Trinh Hg
DOMAIN-SUFFIX,googlevideo.com,VPN Trinh Hg
DOMAIN-SUFFIX,googleapis.com,VPN Trinh Hg
DOMAIN-SUFFIX,gstatic.com,VPN Trinh Hg
DOMAIN-SUFFIX,googleusercontent.com,VPN Trinh Hg
DOMAIN-SUFFIX,g.co,VPN Trinh Hg
DOMAIN-SUFFIX,gmail.com,VPN Trinh Hg
DOMAIN-SUFFIX,ggpht.com,VPN Trinh Hg
DOMAIN-SUFFIX,ytimg.com,VPN Trinh Hg
DOMAIN-SUFFIX,googleapis.cn,VPN Trinh Hg
DOMAIN-SUFFIX,google.cn,VPN Trinh Hg
DOMAIN-SUFFIX,xn--ngstr-lra8j.com,VPN Trinh Hg
DOMAIN-KEYWORD,facebook,VPN Trinh Hg
DOMAIN-SUFFIX,fb.me,VPN Trinh Hg
DOMAIN-SUFFIX,fbcdn.net,VPN Trinh Hg
DOMAIN-KEYWORD,twitter,VPN Trinh Hg
DOMAIN-SUFFIX,x.com,VPN Trinh Hg
DOMAIN-SUFFIX,t.co,VPN Trinh Hg
DOMAIN-KEYWORD,instagram,VPN Trinh Hg
DOMAIN-SUFFIX,twimg.com,VPN Trinh Hg
DOMAIN-KEYWORD,whatsapp,VPN Trinh Hg
DOMAIN-SUFFIX,whatsapp.com,VPN Trinh Hg
DOMAIN-SUFFIX,whatsapp.net,VPN Trinh Hg
DOMAIN-SUFFIX,discord.com,VPN Trinh Hg
DOMAIN-SUFFIX,discordapp.com,VPN Trinh Hg
DOMAIN-SUFFIX,discord.gg,VPN Trinh Hg
DOMAIN-SUFFIX,reddit.com,VPN Trinh Hg
DOMAIN-SUFFIX,redd.it,VPN Trinh Hg
DOMAIN-KEYWORD,github,VPN Trinh Hg
DOMAIN-SUFFIX,github.com,VPN Trinh Hg
DOMAIN-SUFFIX,githubusercontent.com,VPN Trinh Hg
DOMAIN-KEYWORD,telegram,VPN Trinh Hg
DOMAIN-SUFFIX,t.me,VPN Trinh Hg
DOMAIN-SUFFIX,telegra.ph,VPN Trinh Hg
DOMAIN-SUFFIX,telegram.org,VPN Trinh Hg
IP-CIDR,91.108.4.0/22,VPN Trinh Hg,no-resolve
IP-CIDR,91.108.8.0/21,VPN Trinh Hg,no-resolve
IP-CIDR,91.108.16.0/22,VPN Trinh Hg,no-resolve
IP-CIDR,91.108.56.0/22,VPN Trinh Hg,no-resolve
IP-CIDR,149.154.160.0/20,VPN Trinh Hg,no-resolve
IP-CIDR6,2001:67c:4e8::/48,VPN Trinh Hg,no-resolve
IP-CIDR6,2001:b28:f23d::/48,VPN Trinh Hg,no-resolve
IP-CIDR6,2001:b28:f23f::/48,VPN Trinh Hg,no-resolve
DOMAIN-SUFFIX,netflix.com,VPN Trinh Hg
DOMAIN-SUFFIX,netflix.net,VPN Trinh Hg
DOMAIN-SUFFIX,nflximg.net,VPN Trinh Hg
DOMAIN-SUFFIX,nflxvideo.net,VPN Trinh Hg
DOMAIN-SUFFIX,spotify.com,VPN Trinh Hg
DOMAIN-SUFFIX,cm.steampowered.com,DIRECT
DOMAIN-SUFFIX,steamcontent.com,DIRECT
DOMAIN-SUFFIX,steamstatic.com,DIRECT
DOMAIN-SUFFIX,steamchina.com,DIRECT
DOMAIN-SUFFIX,steamserver.net,DIRECT
DOMAIN-SUFFIX,apple.com,DIRECT
DOMAIN-SUFFIX,icloud.com,DIRECT
DOMAIN-SUFFIX,icloud-content.com,DIRECT
DOMAIN-SUFFIX,aaplimg.com,DIRECT
DOMAIN-SUFFIX,cdn-apple.com,DIRECT
DOMAIN-SUFFIX,mzstatic.com,DIRECT
DOMAIN-SUFFIX,apple-dns.net,DIRECT
DOMAIN-SUFFIX,microsoft.com,DIRECT
DOMAIN-SUFFIX,windows.com,DIRECT
DOMAIN-SUFFIX,windowsupdate.com,DIRECT
DOMAIN-SUFFIX,msedge.net,DIRECT
DOMAIN-SUFFIX,office.com,DIRECT
DOMAIN-SUFFIX,office365.com,DIRECT
DOMAIN-KEYWORD,officecdn,DIRECT
DOMAIN-SUFFIX,cn,DIRECT
DOMAIN-KEYWORD,-cn,DIRECT
DOMAIN-SUFFIX,126.com,DIRECT
DOMAIN-SUFFIX,163.com,DIRECT
DOMAIN-SUFFIX,baidu.com,DIRECT
DOMAIN-SUFFIX,bilibili.com,DIRECT
DOMAIN-SUFFIX,qq.com,DIRECT
DOMAIN-SUFFIX,taobao.com,DIRECT
DOMAIN-SUFFIX,weibo.com,DIRECT
DOMAIN-SUFFIX,zhihu.com,DIRECT
GEOIP,CN,DIRECT,no-resolve
MATCH,VPN Trinh Hg
`;

const LIANGXIN_RULES_RAW = `
IP-CIDR,1.1.1.1/32,VPN Trinh Hg,no-resolve
IP-CIDR,8.8.8.8/32,VPN Trinh Hg,no-resolve
DOMAIN-SUFFIX,services.googleapis.cn,VPN Trinh Hg
DOMAIN-SUFFIX,xn--ngstr-lra8j.com,VPN Trinh Hg
DOMAIN,safebrowsing.urlsec.qq.com,DIRECT
DOMAIN,safebrowsing.googleapis.com,DIRECT
DOMAIN,developer.apple.com,VPN Trinh Hg
DOMAIN-SUFFIX,digicert.com,VPN Trinh Hg
DOMAIN,ocsp.apple.com,VPN Trinh Hg
DOMAIN,ocsp.comodoca.com,VPN Trinh Hg
DOMAIN,ocsp.usertrust.com,VPN Trinh Hg
DOMAIN,ocsp.sectigo.com,VPN Trinh Hg
DOMAIN,ocsp.verisign.net,VPN Trinh Hg
DOMAIN-SUFFIX,apple-dns.net,VPN Trinh Hg
DOMAIN,testflight.apple.com,VPN Trinh Hg
DOMAIN,sandbox.itunes.apple.com,VPN Trinh Hg
DOMAIN,itunes.apple.com,VPN Trinh Hg
DOMAIN-SUFFIX,apps.apple.com,VPN Trinh Hg
DOMAIN-SUFFIX,blobstore.apple.com,VPN Trinh Hg
DOMAIN,cvws.icloud-content.com,VPN Trinh Hg
DOMAIN-SUFFIX,mzstatic.com,DIRECT
DOMAIN-SUFFIX,itunes.apple.com,DIRECT
DOMAIN-SUFFIX,icloud.com,DIRECT
DOMAIN-SUFFIX,icloud-content.com,DIRECT
DOMAIN-SUFFIX,me.com,DIRECT
DOMAIN-SUFFIX,aaplimg.com,DIRECT
DOMAIN-SUFFIX,cdn20.com,DIRECT
DOMAIN-SUFFIX,cdn-apple.com,DIRECT
DOMAIN-SUFFIX,akadns.net,DIRECT
DOMAIN-SUFFIX,akamaiedge.net,DIRECT
DOMAIN-SUFFIX,edgekey.net,DIRECT
DOMAIN-SUFFIX,mwcloudcdn.com,DIRECT
DOMAIN-SUFFIX,mwcname.com,DIRECT
DOMAIN-SUFFIX,apple.com,DIRECT
DOMAIN-SUFFIX,apple-cloudkit.com,DIRECT
DOMAIN-SUFFIX,apple-mapkit.com,DIRECT
DOMAIN,cn.bing.com,DIRECT
DOMAIN-SUFFIX,126.com,DIRECT
DOMAIN-SUFFIX,126.net,DIRECT
DOMAIN-SUFFIX,127.net,DIRECT
DOMAIN-SUFFIX,163.com,DIRECT
DOMAIN-SUFFIX,360buyimg.com,DIRECT
DOMAIN-SUFFIX,36kr.com,DIRECT
DOMAIN-SUFFIX,acfun.tv,DIRECT
DOMAIN-SUFFIX,air-matters.com,DIRECT
DOMAIN-SUFFIX,aixifan.com,DIRECT
DOMAIN-KEYWORD,alicdn,DIRECT
DOMAIN-KEYWORD,alipay,DIRECT
DOMAIN-KEYWORD,taobao,DIRECT
DOMAIN-SUFFIX,amap.com,DIRECT
DOMAIN-SUFFIX,autonavi.com,DIRECT
DOMAIN-KEYWORD,baidu,DIRECT
DOMAIN-SUFFIX,bdimg.com,DIRECT
DOMAIN-SUFFIX,bdstatic.com,DIRECT
DOMAIN-SUFFIX,bilibili.com,DIRECT
DOMAIN-SUFFIX,bilivideo.com,DIRECT
DOMAIN-SUFFIX,caiyunapp.com,DIRECT
DOMAIN-SUFFIX,clouddn.com,DIRECT
DOMAIN-SUFFIX,cnbeta.com,DIRECT
DOMAIN-SUFFIX,cnbetacdn.com,DIRECT
DOMAIN-SUFFIX,cootekservice.com,DIRECT
DOMAIN-SUFFIX,csdn.net,DIRECT
DOMAIN-SUFFIX,ctrip.com,DIRECT
DOMAIN-SUFFIX,dgtle.com,DIRECT
DOMAIN-SUFFIX,dianping.com,DIRECT
DOMAIN-SUFFIX,douban.com,DIRECT
DOMAIN-SUFFIX,doubanio.com,DIRECT
DOMAIN-SUFFIX,duokan.com,DIRECT
DOMAIN-SUFFIX,easou.com,DIRECT
DOMAIN-SUFFIX,ele.me,DIRECT
DOMAIN-SUFFIX,feng.com,DIRECT
DOMAIN-SUFFIX,fir.im,DIRECT
DOMAIN-SUFFIX,frdic.com,DIRECT
DOMAIN-SUFFIX,g-cores.com,DIRECT
DOMAIN-SUFFIX,godic.net,DIRECT
DOMAIN-SUFFIX,gtimg.com,DIRECT
DOMAIN,cdn.hockeyapp.net,DIRECT
DOMAIN-SUFFIX,hongxiu.com,DIRECT
DOMAIN-SUFFIX,hxcdn.net,DIRECT
DOMAIN-SUFFIX,iciba.com,DIRECT
DOMAIN-SUFFIX,ifeng.com,DIRECT
DOMAIN-SUFFIX,ifengimg.com,DIRECT
DOMAIN-SUFFIX,ipip.net,DIRECT
DOMAIN-SUFFIX,iqiyi.com,DIRECT
DOMAIN-SUFFIX,jd.com,DIRECT
DOMAIN-SUFFIX,jianshu.com,DIRECT
DOMAIN-SUFFIX,knewone.com,DIRECT
DOMAIN-SUFFIX,le.com,DIRECT
DOMAIN-SUFFIX,lecloud.com,DIRECT
DOMAIN-SUFFIX,lemicp.com,DIRECT
DOMAIN-SUFFIX,licdn.com,DIRECT
DOMAIN-SUFFIX,luoo.net,DIRECT
DOMAIN-SUFFIX,meituan.com,DIRECT
DOMAIN-SUFFIX,meituan.net,DIRECT
DOMAIN-SUFFIX,mi.com,DIRECT
DOMAIN-SUFFIX,miaopai.com,DIRECT
DOMAIN-SUFFIX,microsoft.com,DIRECT
DOMAIN-SUFFIX,microsoftonline.com,DIRECT
DOMAIN-SUFFIX,miui.com,DIRECT
DOMAIN-SUFFIX,miwifi.com,DIRECT
DOMAIN-SUFFIX,mob.com,DIRECT
DOMAIN-SUFFIX,netease.com,DIRECT
DOMAIN-SUFFIX,office.com,DIRECT
DOMAIN-SUFFIX,office365.com,DIRECT
DOMAIN-KEYWORD,officecdn,DIRECT
DOMAIN-SUFFIX,oschina.net,DIRECT
DOMAIN-SUFFIX,ppsimg.com,DIRECT
DOMAIN-SUFFIX,pstatp.com,DIRECT
DOMAIN-SUFFIX,qcloud.com,DIRECT
DOMAIN-SUFFIX,qdaily.com,DIRECT
DOMAIN-SUFFIX,qdmm.com,DIRECT
DOMAIN-SUFFIX,qhimg.com,DIRECT
DOMAIN-SUFFIX,qhres.com,DIRECT
DOMAIN-SUFFIX,qidian.com,DIRECT
DOMAIN-SUFFIX,qihucdn.com,DIRECT
DOMAIN-SUFFIX,qiniu.com,DIRECT
DOMAIN-SUFFIX,qiniucdn.com,DIRECT
DOMAIN-SUFFIX,qiyipic.com,DIRECT
DOMAIN-SUFFIX,qq.com,DIRECT
DOMAIN-SUFFIX,qqurl.com,DIRECT
DOMAIN-SUFFIX,rarbg.to,DIRECT
DOMAIN-SUFFIX,ruguoapp.com,DIRECT
DOMAIN-SUFFIX,segmentfault.com,DIRECT
DOMAIN-SUFFIX,sinaapp.com,DIRECT
DOMAIN-SUFFIX,smzdm.com,DIRECT
DOMAIN-SUFFIX,snapdrop.net,DIRECT
DOMAIN-SUFFIX,sogou.com,DIRECT
DOMAIN-SUFFIX,sogoucdn.com,DIRECT
DOMAIN-SUFFIX,sohu.com,DIRECT
DOMAIN-SUFFIX,soku.com,DIRECT
DOMAIN-SUFFIX,speedtest.net,DIRECT
DOMAIN-SUFFIX,sspai.com,DIRECT
DOMAIN-SUFFIX,suning.com,DIRECT
DOMAIN-SUFFIX,taobao.com,DIRECT
DOMAIN-SUFFIX,tencent.com,DIRECT
DOMAIN-SUFFIX,tenpay.com,DIRECT
DOMAIN-SUFFIX,tianyancha.com,DIRECT
DOMAIN-SUFFIX,tmall.com,DIRECT
DOMAIN-SUFFIX,tudou.com,DIRECT
DOMAIN-SUFFIX,umetrip.com,DIRECT
DOMAIN-SUFFIX,upaiyun.com,DIRECT
DOMAIN-SUFFIX,upyun.com,DIRECT
DOMAIN-SUFFIX,veryzhun.com,DIRECT
DOMAIN-SUFFIX,weather.com,DIRECT
DOMAIN-SUFFIX,weibo.com,DIRECT
DOMAIN-SUFFIX,xiami.com,DIRECT
DOMAIN-SUFFIX,xiami.net,DIRECT
DOMAIN-SUFFIX,xiaomicp.com,DIRECT
DOMAIN-SUFFIX,ximalaya.com,DIRECT
DOMAIN-SUFFIX,xmcdn.com,DIRECT
DOMAIN-SUFFIX,xunlei.com,DIRECT
DOMAIN-SUFFIX,yhd.com,DIRECT
DOMAIN-SUFFIX,yihaodianimg.com,DIRECT
DOMAIN-SUFFIX,yinxiang.com,DIRECT
DOMAIN-SUFFIX,ykimg.com,DIRECT
DOMAIN-SUFFIX,youdao.com,DIRECT
DOMAIN-SUFFIX,youku.com,DIRECT
DOMAIN-SUFFIX,zealer.com,DIRECT
DOMAIN-SUFFIX,zhihu.com,DIRECT
DOMAIN-SUFFIX,zhimg.com,DIRECT
DOMAIN-SUFFIX,zimuzu.tv,DIRECT
DOMAIN-SUFFIX,zoho.com,DIRECT
DOMAIN-KEYWORD,amazon,VPN Trinh Hg
DOMAIN-KEYWORD,google,VPN Trinh Hg
DOMAIN-KEYWORD,gmail,VPN Trinh Hg
DOMAIN-KEYWORD,youtube,VPN Trinh Hg
DOMAIN-KEYWORD,facebook,VPN Trinh Hg
DOMAIN-SUFFIX,fb.me,VPN Trinh Hg
DOMAIN-SUFFIX,fbcdn.net,VPN Trinh Hg
DOMAIN-KEYWORD,twitter,VPN Trinh Hg
DOMAIN-KEYWORD,instagram,VPN Trinh Hg
DOMAIN-KEYWORD,dropbox,VPN Trinh Hg
DOMAIN-SUFFIX,twimg.com,VPN Trinh Hg
DOMAIN-KEYWORD,blogspot,VPN Trinh Hg
DOMAIN-SUFFIX,youtu.be,VPN Trinh Hg
DOMAIN-KEYWORD,whatsapp,VPN Trinh Hg
DOMAIN-SUFFIX,telegra.ph,VPN Trinh Hg
DOMAIN-SUFFIX,telegram.org,VPN Trinh Hg
DOMAIN-KEYWORD,admarvel,REJECT
DOMAIN-KEYWORD,admaster,REJECT
DOMAIN-KEYWORD,adsage,REJECT
DOMAIN-KEYWORD,adsmogo,REJECT
DOMAIN-KEYWORD,adsrvmedia,REJECT
DOMAIN-KEYWORD,adwords,REJECT
DOMAIN-KEYWORD,adservice,REJECT
DOMAIN-SUFFIX,appsflyer.com,REJECT
DOMAIN-KEYWORD,domob,REJECT
DOMAIN-SUFFIX,doubleclick.net,REJECT
DOMAIN-KEYWORD,duomeng,REJECT
DOMAIN-KEYWORD,dwtrack,REJECT
DOMAIN-KEYWORD,guanggao,REJECT
DOMAIN-KEYWORD,lianmeng,REJECT
DOMAIN-SUFFIX,mmstat.com,REJECT
DOMAIN-KEYWORD,mopub,REJECT
DOMAIN-KEYWORD,omgmta,REJECT
DOMAIN-KEYWORD,openx,REJECT
DOMAIN-KEYWORD,partnerad,REJECT
DOMAIN-KEYWORD,pingfore,REJECT
DOMAIN-KEYWORD,supersonicads,REJECT
DOMAIN-KEYWORD,uedas,REJECT
DOMAIN-KEYWORD,umeng,REJECT
DOMAIN-KEYWORD,usage,REJECT
DOMAIN-SUFFIX,vungle.com,REJECT
DOMAIN-KEYWORD,wlmonitor,REJECT
DOMAIN-KEYWORD,zjtoolbar,REJECT
DOMAIN-SUFFIX,9to5mac.com,VPN Trinh Hg
DOMAIN-SUFFIX,abpchina.org,VPN Trinh Hg
DOMAIN-SUFFIX,adblockplus.org,VPN Trinh Hg
DOMAIN-SUFFIX,adobe.com,VPN Trinh Hg
DOMAIN-SUFFIX,akamaized.net,VPN Trinh Hg
DOMAIN-SUFFIX,android.com,VPN Trinh Hg
DOMAIN-SUFFIX,appspot.com,VPN Trinh Hg
DOMAIN-SUFFIX,archive.org,VPN Trinh Hg
DOMAIN-SUFFIX,awsstatic.com,VPN Trinh Hg
DOMAIN-SUFFIX,azureedge.net,VPN Trinh Hg
DOMAIN-SUFFIX,azurewebsites.net,VPN Trinh Hg
DOMAIN-SUFFIX,bing.com,VPN Trinh Hg
DOMAIN-SUFFIX,bit.ly,VPN Trinh Hg
DOMAIN-SUFFIX,bitbucket.org,VPN Trinh Hg
DOMAIN-SUFFIX,blogger.com,VPN Trinh Hg
DOMAIN-SUFFIX,blogspot.com,VPN Trinh Hg
DOMAIN-SUFFIX,bloomberg.com,VPN Trinh Hg
DOMAIN-SUFFIX,box.com,VPN Trinh Hg
DOMAIN-SUFFIX,cachefly.net,VPN Trinh Hg
DOMAIN-SUFFIX,chromium.org,VPN Trinh Hg
DOMAIN-SUFFIX,cloudflare.com,VPN Trinh Hg
DOMAIN-SUFFIX,cloudfront.net,VPN Trinh Hg
DOMAIN-SUFFIX,docker.com,VPN Trinh Hg
DOMAIN-SUFFIX,dribbble.com,VPN Trinh Hg
DOMAIN-SUFFIX,duckduckgo.com,VPN Trinh Hg
DOMAIN-SUFFIX,evernote.com,VPN Trinh Hg
DOMAIN-SUFFIX,fast.com,VPN Trinh Hg
DOMAIN-SUFFIX,fastly.net,VPN Trinh Hg
DOMAIN-SUFFIX,feedly.com,VPN Trinh Hg
DOMAIN-SUFFIX,firebaseio.com,VPN Trinh Hg
DOMAIN-SUFFIX,flickr.com,VPN Trinh Hg
DOMAIN-SUFFIX,g.co,VPN Trinh Hg
DOMAIN-SUFFIX,ggpht.com,VPN Trinh Hg
DOMAIN-SUFFIX,git.io,VPN Trinh Hg
DOMAIN-KEYWORD,github,VPN Trinh Hg
DOMAIN-SUFFIX,golang.org,VPN Trinh Hg
DOMAIN-SUFFIX,goo.gl,VPN Trinh Hg
DOMAIN-SUFFIX,goodreads.com,VPN Trinh Hg
DOMAIN-SUFFIX,gravatar.com,VPN Trinh Hg
DOMAIN-SUFFIX,gstatic.com,VPN Trinh Hg
DOMAIN-SUFFIX,hotmail.com,VPN Trinh Hg
DOMAIN-SUFFIX,imgur.com,VPN Trinh Hg
DOMAIN-SUFFIX,instapaper.com,VPN Trinh Hg
DOMAIN-SUFFIX,linkedin.com,VPN Trinh Hg
DOMAIN-SUFFIX,live.com,VPN Trinh Hg
DOMAIN-SUFFIX,live.net,VPN Trinh Hg
DOMAIN-SUFFIX,medium.com,VPN Trinh Hg
DOMAIN-SUFFIX,mega.nz,VPN Trinh Hg
DOMAIN-SUFFIX,microsofttranslator.com,VPN Trinh Hg
DOMAIN-SUFFIX,msedge.net,VPN Trinh Hg
DOMAIN-SUFFIX,onedrive.com,VPN Trinh Hg
DOMAIN-SUFFIX,onenote.com,VPN Trinh Hg
DOMAIN-SUFFIX,openvpn.net,VPN Trinh Hg
DOMAIN-SUFFIX,outlook.com,VPN Trinh Hg
DOMAIN-SUFFIX,pinterest.com,VPN Trinh Hg
DOMAIN-SUFFIX,pixiv.net,VPN Trinh Hg
DOMAIN-SUFFIX,playstation.com,VPN Trinh Hg
DOMAIN-SUFFIX,playstation.net,VPN Trinh Hg
DOMAIN-SUFFIX,shadowsocks.org,VPN Trinh Hg
DOMAIN-SUFFIX,skype.com,VPN Trinh Hg
DOMAIN-SUFFIX,soundcloud.com,VPN Trinh Hg
DOMAIN-SUFFIX,sourceforge.net,VPN Trinh Hg
DOMAIN-SUFFIX,spotify.com,VPN Trinh Hg
DOMAIN-SUFFIX,stackoverflow.com,VPN Trinh Hg
DOMAIN-SUFFIX,steamcommunity.com,VPN Trinh Hg
DOMAIN-SUFFIX,techcrunch.com,VPN Trinh Hg
DOMAIN-SUFFIX,theverge.com,VPN Trinh Hg
DOMAIN-SUFFIX,todoist.com,VPN Trinh Hg
DOMAIN-SUFFIX,trello.com,VPN Trinh Hg
DOMAIN-SUFFIX,tumblr.com,VPN Trinh Hg
DOMAIN-SUFFIX,twitch.tv,VPN Trinh Hg
DOMAIN-SUFFIX,v2ex.com,VPN Trinh Hg
DOMAIN-SUFFIX,vimeo.com,VPN Trinh Hg
DOMAIN-SUFFIX,vultr.com,VPN Trinh Hg
DOMAIN-SUFFIX,w.org,VPN Trinh Hg
DOMAIN-SUFFIX,wikipedia.org,VPN Trinh Hg
DOMAIN-SUFFIX,windows.com,VPN Trinh Hg
DOMAIN-SUFFIX,windows.net,VPN Trinh Hg
DOMAIN-SUFFIX,wordpress.com,VPN Trinh Hg
DOMAIN-SUFFIX,wsj.com,VPN Trinh Hg
DOMAIN-SUFFIX,yahoo.com,VPN Trinh Hg
DOMAIN-SUFFIX,ytimg.com,VPN Trinh Hg
IP-CIDR,91.108.4.0/22,VPN Trinh Hg,no-resolve
IP-CIDR,91.108.8.0/21,VPN Trinh Hg,no-resolve
IP-CIDR,91.108.16.0/22,VPN Trinh Hg,no-resolve
IP-CIDR,91.108.56.0/22,VPN Trinh Hg,no-resolve
IP-CIDR,149.154.160.0/20,VPN Trinh Hg,no-resolve
IP-CIDR6,2001:67c:4e8::/48,VPN Trinh Hg,no-resolve
IP-CIDR6,2001:b28:f23d::/48,VPN Trinh Hg,no-resolve
IP-CIDR6,2001:b28:f23f::/48,VPN Trinh Hg,no-resolve
DOMAIN,injections.adguard.org,DIRECT
DOMAIN,local.adguard.org,DIRECT
DOMAIN-SUFFIX,local,DIRECT
IP-CIDR,127.0.0.0/8,DIRECT
IP-CIDR,172.16.0.0/12,DIRECT
IP-CIDR,192.168.0.0/16,DIRECT
IP-CIDR,10.0.0.0/8,DIRECT
IP-CIDR,17.0.0.0/8,DIRECT
IP-CIDR,100.64.0.0/10,DIRECT
IP-CIDR,224.0.0.0/4,DIRECT
IP-CIDR6,fe80::/10,DIRECT
DOMAIN-SUFFIX,cn,DIRECT
DOMAIN-KEYWORD,-cn,DIRECT
GEOIP,CN,DIRECT
MATCH,VPN Trinh Hg
`;

const DJJC_RULES_RAW = `
DOMAIN,dns.google,VPN Trinh Hg
DOMAIN,dns.cloudflare.com,VPN Trinh Hg
IP-CIDR,17.0.0.0/8,DIRECT,no-resolve
${LIANGXIN_RULES_RAW}`;

const parseRules = (raw) => raw.trim().split("\n").map(l => l.trim()).filter(Boolean);

function mergeSubscriptionRules(...ruleLists) {
  const seen = new Map();
  const specific = [];
  const directs = [];
  const geoips = [];

  for (const list of ruleLists) {
    for (const rule of (list || [])) {
      const r = String(rule || "").trim();
      if (!r) continue;
      const parts = r.split(",");
      const rtype = parts[0] || "";
      if (rtype === "MATCH") continue;
      const key = `${rtype},${parts[1] || ""}`;
      if (seen.has(key)) continue;
      seen.set(key, r);
      const target = (parts[2] || "").trim();
      if (rtype === "GEOIP") geoips.push(r);
      else if (target === "DIRECT") directs.push(r);
      else specific.push(r);
    }
  }
  return [...specific, ...directs, ...geoips, "MATCH,VPN Trinh Hg"];
}

const P2P_DIRECT_RULES = [
  "PROCESS-NAME,qbittorrent.exe,DIRECT", "PROCESS-NAME,qbittorrent,DIRECT", "PROCESS-NAME,qbittorrent-nox,DIRECT",
  "PROCESS-NAME,BitComet.exe,DIRECT", "PROCESS-NAME,uTorrent.exe,DIRECT", "PROCESS-NAME,BitTorrent.exe,DIRECT",
  "PROCESS-NAME,Transmission,DIRECT", "PROCESS-NAME,transmission-qt.exe,DIRECT", "PROCESS-NAME,transmission-daemon,DIRECT",
  "PROCESS-NAME,Thunder.exe,DIRECT", "PROCESS-NAME,tailscaled.exe,DIRECT", "PROCESS-NAME,tailscaled,DIRECT",
  "PROCESS-NAME,zerotier-one_x64.exe,DIRECT", "PROCESS-NAME,zerotier-one,DIRECT"
];
const KITTY_RULES = mergeSubscriptionRules(parseRules(KITTY_RULES_RAW), P2P_DIRECT_RULES);
const LIANGXIN_RULES = mergeSubscriptionRules(parseRules(LIANGXIN_RULES_RAW), P2P_DIRECT_RULES);
const DJJC_RULES = mergeSubscriptionRules(parseRules(DJJC_RULES_RAW), P2P_DIRECT_RULES);
const COMBO_RULES = mergeSubscriptionRules(LIANGXIN_RULES, DJJC_RULES);
const COMBO_ALL_RULES = mergeSubscriptionRules(LIANGXIN_RULES, DJJC_RULES, KITTY_RULES);

function resolveSubMode(mode = "liangxin") {
  const mLow = String(mode).toLowerCase();
  if (mLow === "kitty" || mLow === "kt" || mLow === "single_kt" || /tohno-\d+\.top|oosaka/i.test(mLow)) return { dnsStr: KITTY_DNS_STR, rules: KITTY_RULES, kind: "kitty" };
  if (mLow === "combo_liki") return {
    dnsStr: KITTY_DNS_STR,
    rules: mergeSubscriptionRules(LIANGXIN_RULES, KITTY_RULES),
    kind: "combo_kitty"
  };
  if (mLow === "combo_kidj") return {
    dnsStr: KITTY_DNS_STR,
    rules: mergeSubscriptionRules(DJJC_RULES, KITTY_RULES),
    kind: "combo_kitty"
  };
  if (mLow === "combo_all") return { dnsStr: COMBO_DNS_STR, rules: COMBO_ALL_RULES, kind: "combo" };
  if (mLow === "combo" || mLow === "combo_lidj") return { dnsStr: COMBO_DNS_STR, rules: COMBO_RULES, kind: "combo" };
  if (mLow === "djjc" || mLow === "single_dj" || mode === false) return { dnsStr: DJJC_DNS_STR, rules: DJJC_RULES, kind: "default" };
  return {
    dnsStr: LIANGXIN_DNS_STR,
    rules: LIANGXIN_RULES,
    kind: "default"
  };
}

function proxyToInline(p) {
  const out = {
    name: p.name,
    type: p.type,
    server: p.server,
    port: Number(p.port)
  };
  if (p.type === "vless") {
    out.uuid = p.uuid;
    out.udp = p.udp !== false;
    if (p.tls) out.tls = true;
    if (p["skip-cert-verify"] === true) out["skip-cert-verify"] = true;
    else if (p["skip-cert-verify"] === false) out["skip-cert-verify"] = false;
    if (p.flow) out.flow = p.flow;
    if (p["client-fingerprint"]) out["client-fingerprint"] = p["client-fingerprint"];
    if (p.servername) out.servername = p.servername;
    if (p["reality-opts"]) {
      const ro = { ...p["reality-opts"] };
      if (ro["public-key"] !== undefined) ro["public-key"] = String(ro["public-key"]);
      if (ro["short-id"] !== undefined) ro["short-id"] = String(ro["short-id"]);
      out["reality-opts"] = ro;
    }
    if (p.network) out.network = p.network;
    if (p["ws-opts"]) out["ws-opts"] = p["ws-opts"];
    if (p["grpc-opts"]) out["grpc-opts"] = p["grpc-opts"];
  } else if (p.type === "hysteria2") {
    out.password = p.password;
    out.udp = p.udp !== false;
    const fpHex = normalizeHexFingerprint(p.fingerprint);
    if (p.sni) out.sni = p.sni;
    if (fpHex) {
      out["skip-cert-verify"] = false;
      out.fingerprint = fpHex;
    } else {
      if (p["skip-cert-verify"] === true) out["skip-cert-verify"] = true;
      else if (p["skip-cert-verify"] === false) out["skip-cert-verify"] = false;
      if (p.fingerprint) out.fingerprint = p.fingerprint;
    }
    if (p.alpn) out.alpn = Array.isArray(p.alpn) ? p.alpn : String(p.alpn).split(",").map(s => s.trim()).filter(Boolean);
    if (p.obfs) out.obfs = p.obfs;
    if (p["obfs-password"]) out["obfs-password"] = p["obfs-password"];
    if (p.ports || p.mport) {
      out.ports = p.ports || p.mport;
      out.mport = p.mport || p.ports;
    }
  } else if (p.type === "trojan") {
    out.password = p.password;
    out.udp = p.udp !== false;
    if (p.sni) out.sni = p.sni;
    if (p["skip-cert-verify"]) out["skip-cert-verify"] = true;
  } else if (p.type === "anytls") {
    out.password = p.password;
    out.udp = p.udp !== false;
    if (p.sni) out.sni = p.sni;
    if (p["skip-cert-verify"]) out["skip-cert-verify"] = true;
    if (p.alpn) out.alpn = p.alpn;
    if (p["client-fingerprint"]) out["client-fingerprint"] = p["client-fingerprint"];
  }
  return `    - ${JSON.stringify(out)}`;
}

function buildYaml(proxies, infoNames, mode = "liangxin") {
  const allProxies = [];
  for (const n of infoNames) {
    allProxies.push(`    - ${JSON.stringify({ name: n, type: "vless", server: "127.0.0.1", port: 1, uuid: "00000000-0000-0000-0000-000000000000", udp: false, tls: true, servername: "vpntrinhhg.pages.dev", "skip-cert-verify": false })}`);
  }
  for (const p of proxies) allProxies.push(proxyToInline(p));

  const realNames = proxies.map(p => yamlQuote(p.name)).join(", ");
  const allNames = [...infoNames.map(n => yamlQuote(n)), ...proxies.map(p => yamlQuote(p.name))].join(", ");

  const { dnsStr, rules, kind } = resolveSubMode(mode);

  const snifferStr = [
    "sniffer:",
    "  enable: true",
    "  force-dns-mapping: true",
    "  override-destination: true",
    "  parse-pure-ip: true",
    '  skip-domain: ["Mijia Cloud", "+.apple.com"]',
    "  sniff:",
    '    HTTP: { ports: [80, "8080-8880"] }',
    "    TLS: { ports: [443, 8443] }",
    "    QUIC: { ports: [443, 8443] }"
  ].join("\n");
  const lines = [
    "mixed-port: 7890", "allow-lan: false", "bind-address: '*'", "mode: rule", "log-level: info",
    "external-controller: '127.0.0.1:9090'", "unified-delay: true", "tcp-concurrent: true",
    `ipv6: ${kind === "kitty" ? "false" : "true"}`, "keep-alive-idle: 15", "keep-alive-interval: 30",
    snifferStr, dnsStr, "proxies:", ...allProxies, "proxy-groups:"
  ];

  if (kind === "kitty") {
    lines.push(`    - { name: "VPN Trinh Hg", type: select, proxies: ["Auto Select", "DIRECT", ${allNames}] }`);
    lines.push(`    - { name: "Auto Select", type: url-test, proxies: [${realNames}], url: "http://cp.cloudflare.com/generate_204", interval: 300, tolerance: 50, lazy: true }`);
  } else if (kind === "combo_kitty") {
    lines.push(`    - { name: "VPN Trinh Hg", type: select, proxies: ["Auto Select", "Fallback", "DIRECT", ${allNames}] }`);
    lines.push(`    - { name: "Auto Select", type: url-test, proxies: [${realNames}], url: "http://cp.cloudflare.com/generate_204", interval: 300, tolerance: 50, lazy: true }`);
    lines.push(`    - { name: "Fallback", type: fallback, proxies: [${realNames}], url: "http://cp.cloudflare.com/generate_204", interval: 7200 }`);
  } else {
    lines.push(`    - { name: "VPN Trinh Hg", type: select, proxies: ["Auto Select", "Fallback", ${allNames}] }`);
    lines.push(`    - { name: "Auto Select", type: url-test, proxies: [${realNames}], url: "http://www.gstatic.com/generate_204", interval: 86400, tolerance: 50, lazy: true }`);
    lines.push(`    - { name: "Fallback", type: fallback, proxies: [${realNames}], url: "http://www.gstatic.com/generate_204", interval: 7200 }`);
  }

  lines.push("rules:");
  for (const r of rules) lines.push(`    - ${JSON.stringify(r)}`);
  return lines.join("\n");
}

function buildSingboxFull(proxies, infoNames, mode = "liangxin", sbPinMode = "none") {
  const realNames = proxies.map(p => p.name).filter(Boolean);
  const { rules: activeRules } = resolveSubMode(mode);

  const dns = {
    servers: [{
      tag: "proxy-dns",
      address: "https://8.8.8.8/dns-query",
      detour: "节点选择"
    }, {
      tag: "direct-dns",
      address: "https://223.5.5.5/dns-query",
      detour: "direct"
    }, { tag: "block-dns", address: "rcode://success" }],
    rules: [{ outbound: "any", server: "direct-dns" }, { clash_mode: "Direct", server: "direct-dns" }, { clash_mode: "Global", server: "proxy-dns" }],
    final: "proxy-dns",
    independent_cache: true
  };

  const inbounds = [{
    type: "mixed",
    tag: "mixed-in",
    listen: "127.0.0.1",
    listen_port: 2080,
    sniff: true,
    sniff_override_destination: true
  }, {
    type: "tun",
    tag: "tun-in",
    inet4_address: "172.19.0.1/30",
    inet6_address: "fdfe:dcba:9876::1/126",
    mtu: 9000,
    auto_route: true,
    strict_route: true,
    sniff: true,
    sniff_override_destination: true,
    domain_strategy: "prefer_ipv4"
  }];

  const outbounds = [{
    type: "selector",
    tag: "节点选择",
    outbounds: ["自动选择", ...realNames],
    default: "自动选择"
  }, {
    type: "urltest",
    tag: "自动选择",
    outbounds: realNames,
    url: "https://www.gstatic.com/generate_204",
    interval: "1m",
    tolerance: 50,
    idle_timeout: "30m"
  }, { type: "direct", tag: "direct" }, { type: "block", tag: "block" }, { type: "dns", tag: "dns-out" }];

  infoNames.forEach((n, i) => outbounds.push({
    type: "vless",
    tag: `${n} § ${i}`,
    server: "127.0.0.1",
    server_port: 1,
    uuid: "00000000-0000-0000-0000-000000000000",
    packet_encoding: "xudp",
    tls: {
      enabled: true,
      server_name: "vpntrinhhg.pages.dev"
    }
  }));

  for (const p of proxies) {
    const sb = proxyToSingbox(p, sbPinMode);
    if (sb) outbounds.push(sb);
  }

  const direct_domain = [], direct_suffix = [], direct_kw = [], direct_ip = [], direct_geoip = [], direct_proc = [], direct_port = [];
  const proxy_domain = [], proxy_suffix = [], proxy_kw = [], proxy_ip = [];
  const block_domain = [], block_suffix = [], block_kw = [];

  for (const rule_str of activeRules) {
    const parts = rule_str.split(",");
    if (parts.length < 3) continue;
    const [rtype, value, target] = [parts[0], parts[1], parts[2]];
    const isDirect = target === "DIRECT";
    const isBlock = target === "REJECT" || target === "REJECT-DROP";

    if (rtype === "DOMAIN") {
      if (isDirect) direct_domain.push(value);
      else if (isBlock) block_domain.push(value);
      else proxy_domain.push(value);
    } else if (rtype === "DOMAIN-SUFFIX") {
      if (isDirect) direct_suffix.push(value);
      else if (isBlock) block_suffix.push(value);
      else proxy_suffix.push(value);
    } else if (rtype === "DOMAIN-KEYWORD") {
      if (isDirect) direct_kw.push(value);
      else if (isBlock) block_kw.push(value);
      else proxy_kw.push(value);
    } else if (rtype === "IP-CIDR" || rtype === "IP-CIDR6") {
      if (isDirect) direct_ip.push(value);
      else proxy_ip.push(value);
    } else if (rtype === "GEOIP") {
      if (isDirect) direct_geoip.push(value.toLowerCase());
    } else if (rtype === "PROCESS-NAME" && isDirect) {
      direct_proc.push(value);
    } else if (rtype === "DST-PORT" && isDirect) {
      const pn = parseInt(value, 10);
      if (pn > 0) direct_port.push(pn);
    }
  }

  const routeRules = [{ protocol: "dns", outbound: "dns-out" }];
  if (block_domain.length || block_suffix.length || block_kw.length) {
    const r = { outbound: "block" };
    if (block_domain.length) r.domain = block_domain;
    if (block_suffix.length) r.domain_suffix = block_suffix;
    if (block_kw.length) r.domain_keyword = block_kw;
    routeRules.push(r);
  }
  if (proxy_domain.length || proxy_suffix.length || proxy_kw.length) {
    const r = { outbound: "节点选择" };
    if (proxy_domain.length) r.domain = proxy_domain;
    if (proxy_suffix.length) r.domain_suffix = proxy_suffix;
    if (proxy_kw.length) r.domain_keyword = proxy_kw;
    routeRules.push(r);
  }
  if (proxy_ip.length) routeRules.push({ ip_cidr: proxy_ip, outbound: "节点选择" });
  if (direct_domain.length || direct_suffix.length || direct_kw.length) {
    const r = { outbound: "direct" };
    if (direct_domain.length) r.domain = direct_domain;
    if (direct_suffix.length) r.domain_suffix = direct_suffix;
    if (direct_kw.length) r.domain_keyword = direct_kw;
    routeRules.push(r);
  }
  if (direct_proc.length) routeRules.push({ process_name: direct_proc, outbound: "direct" });
  if (direct_port.length) routeRules.push({ port: direct_port, outbound: "direct" });
  if (direct_ip.length) routeRules.push({ ip_cidr: direct_ip, outbound: "direct" });
  if (direct_geoip.length) routeRules.push({ geoip: direct_geoip, outbound: "direct" });
  else routeRules.push({ geoip: ["cn"], outbound: "direct" });

  return JSON.stringify({
    log: { level: "info", timestamp: true },
    dns,
    inbounds,
    outbounds,
    route: {
      rules: routeRules,
      final: "节点选择",
      auto_detect_interface: true,
      override_android_vpn: true
    },
    experimental: {
      cache_file: { enabled: true, path: "cache.db", store_fakeip: true },
      clash_api: {
        external_controller: "127.0.0.1:9090",
        external_ui: "ui",
        secret: ""
      }
    }
  }, null, 2);
}

function normalizeHexFingerprint(fp) {
  const clean = String(fp || "").replace(/[\s:]+/g, "").toLowerCase();
  return /^[0-9a-f]{64}$/.test(clean) ? clean : "";
}

function hexToBase64(hex) {
  const norm = normalizeHexFingerprint(hex);
  if (!norm) return "";
  let bin = "";
  for (let i = 0; i < 64; i += 2) {
    bin += String.fromCharCode(parseInt(norm.slice(i, i + 2), 16));
  }
  return btoa(bin);
}

function detectSingboxPinMode(ua = "", url = null) {
  try {
    if (url && url.searchParams && url.searchParams.get("sb_pin") === "1") return "v15";
  } catch {}
  const s = String(ua || "");
  const hm = s.match(/hiddify(?:next)?\/(\d+)/i);
  if (hm && parseInt(hm[1], 10) >= 5) return "v15";
  const sm = s.match(/sing-box\/(\d+)\.(\d+)/i);
  if (sm) {
    const major = parseInt(sm[1], 10);
    const minor = parseInt(sm[2], 10);
    if (major > 1 || (major === 1 && minor >= 15)) return "v15";
  }
  return "none";
}

function normalizeHy2UriLines(lines) {
  return (lines || []).map((line) => {
    if (!/^(?:hysteria2|hy2):\/\//i.test(line)) return line;
    const p = parseURI(line);
    if (p && normalizeHexFingerprint(p.fingerprint)) {
      return proxyToUri(p) || line;
    }
    return line;
  });
}

function patchCustomSingboxStr(rawJson, parsedProxies = [], sbPinMode = "none") {
  if (!rawJson) return rawJson;
  try {
    const sbObj = JSON.parse(rawJson);
    if (!sbObj || !Array.isArray(sbObj.outbounds)) return rawJson;
    const byTag = new Map();
    const byHostPort = new Map();
    if (sbPinMode === "v15") {
      for (const p of (parsedProxies || [])) {
        if (!p || p.type !== "hysteria2") continue;
        const fp = normalizeHexFingerprint(p.fingerprint);
        if (!fp) continue;
        if (p.name) byTag.set(p.name, fp);
        if (p.server) byHostPort.set(`${String(p.server).toLowerCase()}:${Number(p.port) || 443}`, fp);
      }
    }
    let changed = false;
    const renamedTags = {};
    for (const ob of sbObj.outbounds) {
      if (!ob) continue;
      if (ob.type === "vless" && ob.server === "127.0.0.1" && (!ob.tls || !ob.tls.enabled)) {
        ob.tls = { enabled: true, server_name: "vpntrinhhg.pages.dev" };
        changed = true;
        continue;
      }
      if (!["selector", "urltest", "direct", "block", "dns"].includes(ob.type) && ob.server !== "127.0.0.1" && ob.tag) {
        const normTag = normalizeRegionFlags(ob.tag);
        if (normTag && normTag !== ob.tag) {
          renamedTags[ob.tag] = normTag;
          ob.tag = normTag;
          changed = true;
        }
      }
      if (sbPinMode !== "v15" || ob.type !== "hysteria2" || !ob.tls) continue;
      const hpKey = ob.server ? `${String(ob.server).toLowerCase()}:${Number(ob.server_port) || 443}` : "";
      const fp = normalizeHexFingerprint(ob.tls.fingerprint || ob.tls.utls?.fingerprint)
        || (ob.tag ? byTag.get(ob.tag) : "")
        || (hpKey ? byHostPort.get(hpKey) : "");
      const certB64 = fp ? hexToBase64(fp) : "";
      if (certB64) {
        ob.tls.insecure = false;
        ob.tls.certificate_sha256 = [certB64];
        changed = true;
      }
    }
    if (Object.keys(renamedTags).length) {
      for (const ob of sbObj.outbounds) {
        if (!ob) continue;
        if (Array.isArray(ob.outbounds)) {
          ob.outbounds = ob.outbounds.map(t => renamedTags[t] || t);
        }
        if (ob.default && renamedTags[ob.default]) ob.default = renamedTags[ob.default];
      }
    }
    return changed ? JSON.stringify(sbObj, null, 2) : rawJson;
  } catch {
    return rawJson;
  }
}

function proxyToSingbox(p, sbPinMode = "none") {
  if (!p || !p.type) return null;
  if (p.type === "vless") {
    const out = {
      type: "vless",
      tag: p.name,
      server: p.server,
      server_port: Number(p.port) || 443,
      uuid: p.uuid
    };
    out.packet_encoding = "xudp";
    if (p.flow) out.flow = p.flow;
    if (p.network === "ws" && p["ws-opts"]) out.transport = {
      type: "ws",
      path: p["ws-opts"].path || "/",
      headers: p["ws-opts"].headers || {},
      max_early_data: 2048,
      early_data_header_name: "Sec-WebSocket-Protocol"
    };
    else if (p.network === "grpc" && p["grpc-opts"]) out.transport = {
      type: "grpc",
      service_name: p["grpc-opts"]["grpc-service-name"] || ""
    };
    if (p.tls) {
      const tls = { enabled: true };
      if (p.servername) tls.server_name = p.servername;
      if (p["skip-cert-verify"]) tls.insecure = true;
      if (p["client-fingerprint"]) tls.utls = { enabled: true, fingerprint: p["client-fingerprint"] };
      if (p["reality-opts"]) tls.reality = {
        enabled: true,
        public_key: String(p["reality-opts"]["public-key"] ?? ""),
        short_id: String(p["reality-opts"]["short-id"] ?? "")
      };
      out.tls = tls;
    }
    return out;
  }
  if (p.type === "hysteria2") {
    const out = {
      type: "hysteria2",
      tag: p.name,
      server: p.server,
      server_port: Number(p.port) || 443,
      password: p.password || ""
    };
    const hop = p.mport || p.ports;
    if (hop) {
      out.server_ports = String(hop).split(",").map(s => s.trim().replace("-", ":")).filter(Boolean);
    }
    const fpHex = normalizeHexFingerprint(p.fingerprint);
    const certB64 = sbPinMode === "v15" && fpHex ? hexToBase64(fpHex) : "";
    out.tls = certB64
      ? {
          enabled: true,
          server_name: p.sni || "",
          insecure: false,
          certificate_sha256: [certB64]
        }
      : {
          enabled: true,
          server_name: p.sni || "",
          insecure: Boolean(p["skip-cert-verify"] || fpHex)
        };
    if (p.alpn) out.tls.alpn = Array.isArray(p.alpn) ? p.alpn : String(p.alpn).split(",").map(s => s.trim()).filter(Boolean);
    if (p.obfs) out.obfs = { type: p.obfs, password: p["obfs-password"] || "" };
    return out;
  }
  if (p.type === "trojan") {
    const out = {
      type: "trojan",
      tag: p.name,
      server: p.server,
      server_port: Number(p.port) || 443,
      password: p.password || ""
    };
    out.tls = {
      enabled: true,
      server_name: p.sni || "",
      insecure: !!p["skip-cert-verify"]
    };
    return out;
  }
  return null;
}

export {
  LOCK_ORIG,
  isLockOrig,
  pkgStr,
  detectPkg,
  hydrateOrderPkg,
  cleanOrderForSupabase,
  matchesFlashSaleScope,
  fetchUpstreamSub,
  parseURI,
  normalizeHexFingerprint,
  hexToBase64,
  detectSingboxPinMode,
  processB64,
  buildYaml,
  buildSingboxFull,
  proxyToInline,
  proxyToSingbox,
  proxyToUri,
  parseYamlProxiesBlock,
  mergeSubscriptionRules,
  buildGlobalRouter,
  isOrderQueued,
  normalizeRegionFlags,
  cleanLiangxinNode,
  cleanDjjcNode,
  cleanKittyNode,
  cleanUniversalNode,
  KV_BACKUP_CORE_KEYS,
  runTelegramKvBackup,
  SENDPULSE_HOUR_SAFE_LIMIT,
  sendMail,
  ORDER_NOTICE_TTL_MS,
  loadNoticesStore,
  pruneOrderNotices,
  appendOrderNotices,
  withUiSecrets,
  buildSecretsStatus
};
