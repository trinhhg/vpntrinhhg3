// v4.1 - Payment Webhook D1 (BIDV Open API via TinoPay Webhook + Layer 2 Pull Fallback)
// Secrets (Cloudflare Worker Settings > Variables & Secrets):
//   WEB_API_SECRET, WEB_API_SECRET2 (hoặc D1_SECRET), TINOPAY_WEBHOOK_TOKEN, ADMIN_DELETE_SECRET
// Optional secret (Layer 2 fallback khi webhook bị HTTP 0 / DNS lỗi):
//   TINOPAY_API_TOKEN (token tạo tại TinoPay > Tích hợp > API token)
// Optional variables:
//   WEBSITE_WORKER_URL, WORKER_URLS (phân tách dấu phẩy), TINOPAY_ALLOWED_VAS (vd: 963988TOCLYR),
//   TINOPAY_API_BASE (mặc định https://pay.tino.vn),
//   AUTO_MATCH_SINGLE_FALLBACK ("true" | "review" | "false"), TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID,
//   TELEGRAM_WEBHOOK_SECRET, ADMIN_URL
// Cron Trigger: "*/2 * * * *" (kéo dự phòng khi có đơn pending > 30s + khớp lại giao dịch unmatched + thử lại cấp link)

export function normalizeText(str) {
  return String(str || "")
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escHtml(v) {
  return String(v || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtVndPlain(v) {
  const n = Math.round(Number(v) || 0);
  return n.toLocaleString("vi-VN") + "đ";
}

const normalizeOrderId = (v) => String(v || "").trim().toUpperCase().replace(/[-_.\s]/g, "");
const isValidOrderId = (v) => /^DH[A-Z0-9]{10}$/.test(normalizeOrderId(v));
const NOW = "datetime('now', '+7 hours')";

function getConfig(env) {
  const sec = env.WEB_API_SECRET || env.WEB_API_SECRET2 || env.D1_SECRET || "";
  return {
    WEBSITE_WORKER_URL: String(env.WEBSITE_WORKER_URL || "").replace(/\/$/, ""),
    WORKER_URLS: String(env.WORKER_URLS || env.WEBSITE_WORKER_URL || "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean),
    WEB_API_SECRET: env.WEB_API_SECRET || sec,
    WEB_API_SECRET2: env.WEB_API_SECRET2 || sec,
    D1_SECRET: env.D1_SECRET || sec,
    TINOPAY_WEBHOOK_TOKEN: String(env.TINOPAY_WEBHOOK_TOKEN || "").trim(),
    TINOPAY_API_TOKEN: String(env.TINOPAY_API_TOKEN || "").trim(),
    TINOPAY_API_BASE: String(env.TINOPAY_API_BASE || "https://pay.tino.vn").trim().replace(/\/$/, ""),
    TINOPAY_ALLOWED_VAS: String(env.TINOPAY_ALLOWED_VAS || "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
    ADMIN_DELETE_SECRET: env.ADMIN_DELETE_SECRET || "",
    SUPABASE_URL: env.SUPABASE_URL || "",
    SUPABASE_KEY: env.SUPABASE_KEY || ""
  };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PUT, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, ALLPAY-TOKEN, X-Test-Mode"
};
const JH = {
  "Content-Type": "application/json; charset=UTF-8",
  "Cache-Control": "no-store",
  ...CORS
};
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: JH });

export function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const ba = enc.encode(String(a ?? ""));
  const bb = enc.encode(String(b ?? ""));
  const maxLen = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return maxLen > 0 && diff === 0;
}

export function authedTinoPay(req, token) {
  const expected = String(token || "").trim();
  if (!expected) return false;
  const authHdr = String(req.headers.get("Authorization") || "").trim();
  const apiKeyMatch = authHdr.match(/^Apikey\s+(.+)$/i);
  const bearerFromAuth = apiKeyMatch ? apiKeyMatch[1].trim() : "";
  const allpayHdr = String(req.headers.get("ALLPAY-TOKEN") || "").trim();
  const okAuth = bearerFromAuth ? timingSafeEqualStr(bearerFromAuth, expected) : false;
  const okAllpay = allpayHdr ? timingSafeEqualStr(allpayHdr, expected) : false;
  return okAuth || okAllpay;
}

function authed(req, secret, bodyObj, url) {
  if (!secret) return false;
  const h = req.headers.get("Authorization") || "";
  if (timingSafeEqualStr(h, `Bearer ${secret}`) || timingSafeEqualStr(h, secret) || timingSafeEqualStr(h.trim(), `Bearer ${secret}`.trim())) return true;
  if (url && url.searchParams && timingSafeEqualStr(url.searchParams.get("secret") || "", secret)) return true;
  if (bodyObj && typeof bodyObj.secret === "string" && timingSafeEqualStr(bodyObj.secret, secret)) return true;
  return false;
}

function parseAmount(val) {
  if (typeof val === "number") return Math.round(val);
  let s = String(val ?? "").replace(/[^\d.,-]/g, "");
  if (!s) return NaN;
  if (s.includes("-") && s.trim().startsWith("-")) return -Math.abs(parseAmount(s.slice(1)));
  s = s.replace(/-/g, "");
  if (s.includes(".") && s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/[,.]/g, "");
  return Number(s);
}

function extractOrderIdFromText(text) {
  if (!text) return null;
  const m = String(text).replace(/[-_.\s]/g, "").toUpperCase().match(/(DH[A-Z0-9]{10})/);
  return m ? normalizeOrderId(m[1]) : null;
}

// ------------------------------------------------------------ schema (giữ cột cũ tương thích ngược dữ liệu lịch sử D1)
const schemaPromises = new WeakMap();
async function ensureSchema(env) {
  const db = env && env.DB;
  if (!db) throw new Error("D1 binding DB is missing");
  if (schemaPromises.has(db)) return schemaPromises.get(db);
  const p = (async () => {
    const run = (sql) => env.DB.prepare(sql).run();
    await run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL UNIQUE, total_vnd INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT, paid_at TEXT, reviewed_at TEXT, review_note TEXT, fulfillment_status TEXT DEFAULT 'pending', fulfill_at TEXT, fulfill_tries INTEGER DEFAULT 0, email TEXT, target_web TEXT, worker_url TEXT, order_type TEXT DEFAULT 'new', pkg_id TEXT, payment_note TEXT, expires_at TEXT)`);
    await run(`CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT, amount INTEGER, payment_method TEXT, content TEXT, notification TEXT, status TEXT, kind TEXT DEFAULT 'new', created_at TEXT, updated_at TEXT, reviewed_at TEXT, review_note TEXT, external_tx_id TEXT, sender_name TEXT)`);
    await run(`CREATE TABLE IF NOT EXISTS order_upgrades (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL, from_price_vnd INTEGER NOT NULL, target_package_id TEXT NOT NULL, target_price_vnd INTEGER NOT NULL, upgrade_amount_vnd INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', transaction_id INTEGER, created_at TEXT NOT NULL, paid_at TEXT, review_note TEXT, fulfillment_status TEXT DEFAULT 'pending', fulfill_at TEXT, fulfill_tries INTEGER DEFAULT 0, payment_note TEXT, expires_at TEXT)`);
    await run(`CREATE TABLE IF NOT EXISTS sys_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT, action TEXT, details TEXT, ref TEXT, created_at TEXT)`);
    const addCol = async (t, c, d) => {
      try {
        const cols = (await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results || [];
        if (!cols.some((x) => x.name === c)) {
          try {
            await run(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`);
          } catch {}
        }
      } catch {}
    };
    for (const [t, c, d] of [
      ["orders", "fulfill_at", "TEXT"],
      ["orders", "fulfill_tries", "INTEGER DEFAULT 0"],
      ["orders", "email", "TEXT"],
      ["orders", "target_web", "TEXT"],
      ["orders", "worker_url", "TEXT"],
      ["orders", "order_type", "TEXT DEFAULT 'new'"],
      ["orders", "pkg_id", "TEXT"],
      ["orders", "payment_note", "TEXT"],
      ["orders", "expires_at", "TEXT"],
      ["transactions", "kind", "TEXT DEFAULT 'new'"],
      ["transactions", "updated_at", "TEXT"],
      ["transactions", "external_tx_id", "TEXT"],
      ["transactions", "sender_name", "TEXT"],
      ["order_upgrades", "fulfill_at", "TEXT"],
      ["order_upgrades", "fulfill_tries", "INTEGER DEFAULT 0"],
      ["order_upgrades", "payment_note", "TEXT"],
      ["order_upgrades", "expires_at", "TEXT"]
    ]) await addCol(t, c, d);
    for (const idxSql of [
      `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_order_id ON orders(order_id)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_pending_amt ON orders(status, total_vnd)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_pending_exp ON orders(status, total_vnd, expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_order_id ON transactions(order_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status)`,
      `CREATE INDEX IF NOT EXISTS idx_upgrades_order ON order_upgrades(order_id, status)`,
      `CREATE INDEX IF NOT EXISTS idx_upgrades_pending_exp ON order_upgrades(status, upgrade_amount_vnd, expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_updated_at ON transactions(updated_at, id)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_external_id ON transactions(external_tx_id) WHERE external_tx_id IS NOT NULL AND external_tx_id != ''`
    ]) {
      try {
        await run(idxSql);
      } catch {}
    }
    return true;
  })().catch((e) => {
    schemaPromises.delete(db);
    throw e;
  });
  schemaPromises.set(db, p);
  return p;
}

async function logSys(env, level, action, details, ref = null) {
  try {
    await env.DB.prepare(`INSERT INTO sys_logs (level, action, details, ref, created_at) VALUES (?, ?, ?, ?, ${NOW})`).bind(level, action, String(details || "").slice(0, 400), ref).run();
  } catch {}
}

// ------------------------------------------------------------ Telegram Alert
export async function sendTelegramAlert(env, payload = {}) {
  const token = (env && (env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN)) || "";
  const chatId = (env && (env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID)) || "";
  if (!token || !chatId) return { ok: false, skipped: true, reason: "missing_telegram_config" };

  const type = String(payload.type || "unmatched");
  const titleMap = {
    matched: "✅ <b>KHỚP CHUYỂN KHOẢN TỰ ĐỘNG (BIDV)</b>",
    single_fallback_matched: "⚡ <b>KHỚP FALLBACK (1 ĐƠN CHỜ DUY NHẤT)</b>",
    single_fallback_review: "🟡 <b>CÓ 1 ĐƠN CHỜ TRÙNG SỐ TIỀN — CẦN XÁC NHẬN</b>",
    multi_candidates: "🟠 <b>TRÙNG NHIỀU ĐƠN CHỜ — CẦN ADMIN DUYỆT TAY</b>",
    expired_candidates: "⏳ <b>TIỀN VỀ NHƯNG ĐƠN CHỜ ĐÃ HẾT HẠN</b>",
    amount_mismatch: "⚠️ <b>CHUYỂN KHOẢN SAI SỐ TIỀN — CẦN KIỂM TRA</b>",
    unmatched: "❓ <b>TIỀN VỀ CHƯA KHỚP ĐƯỢC ĐƠN NÀO</b>"
  };

  const lines = [titleMap[type] || "🔔 <b>THÔNG BÁO GIAO DỊCH</b>"];
  lines.push(`• Số tiền: <b>${escHtml(fmtVndPlain(payload.amount))}</b>`);
  if (payload.senderName) lines.push(`• Người chuyển: <b>${escHtml(payload.senderName)}</b>`);
  if (payload.virtualAccount) lines.push(`• VA nhận: <code>${escHtml(payload.virtualAccount)}</code>`);
  if (payload.content) lines.push(`• Nội dung CK: <code>${escHtml(payload.content)}</code>`);
  if (payload.transactionId) lines.push(`• Mã GD D1: <code>#${escHtml(payload.transactionId)}</code>`);
  if (payload.matchedOrderId) {
    lines.push(`• Đơn đã khớp: <b>${escHtml(payload.matchedOrderId)}</b>${payload.note ? ` (${escHtml(payload.note)})` : ""}`);
  }

  const cands = Array.isArray(payload.candidates) ? payload.candidates.slice(0, 6) : [];
  if (cands.length && !payload.matchedOrderId) {
    lines.push("");
    lines.push(`📋 <b>Danh sách đơn chờ (${cands.length}):</b>`);
    cands.forEach((c, idx) => {
      const emailTxt = c.email ? ` · ${escHtml(c.email)}` : "";
      lines.push(`${idx + 1}. <b>${escHtml(c.order_id)}</b>${emailTxt}`);
    });
  } else if (payload.note && !payload.matchedOrderId) {
    lines.push(`• Ghi chú: ${escHtml(payload.note)}`);
  }

  const inlineKeyboard = [];
  if (payload.transactionId && !payload.matchedOrderId && cands.length) {
    for (const c of cands.slice(0, 5)) {
      if (!c.order_id) continue;
      inlineKeyboard.push([
        { text: `✅ Duyệt ${c.order_id}`.slice(0, 64), callback_data: `approve_tx:${payload.transactionId}:${c.order_id}` }
      ]);
    }
  }
  const adminUrl = payload.adminUrl || (env && env.ADMIN_URL) || "";
  if (adminUrl && /^https?:\/\//i.test(adminUrl)) {
    inlineKeyboard.push([{ text: "🔎 Mở trang Đối soát Admin", url: adminUrl }]);
  }

  const body = {
    chat_id: chatId,
    text: lines.join("\n"),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(inlineKeyboard.length ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
  };

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const j = await res.json().catch(() => ({ ok: res.ok }));
    return j && typeof j === "object" ? j : { ok: res.ok };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// ------------------------------------------------------------ DB helpers
async function insertTransaction(env, {
  orderId = null,
  amount,
  paymentMethod = "BIDV",
  content = null,
  notification,
  status,
  kind = "new",
  externalTxId = null,
  senderName = null
}) {
  const r = await env.DB.prepare(`INSERT INTO transactions (order_id, amount, payment_method, content, notification, status, kind, external_tx_id, sender_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${NOW}, ${NOW})`).bind(orderId, amount, paymentMethod, content, notification, status, kind, externalTxId, senderName).run();
  return r.meta.last_row_id;
}

async function updateTx(env, txId, status, note = null, orderId = null, kind = null) {
  let q = `UPDATE transactions SET status = ?, updated_at = ${NOW}`;
  const p = [status];
  if (kind !== null) {
    q += `, kind = ?`;
    p.push(kind);
  }
  if (note !== null) {
    q += `, reviewed_at = ${NOW}, review_note = ?`;
    p.push(note);
  }
  if (orderId !== null) {
    q += `, order_id = ?`;
    p.push(orderId);
  }
  await env.DB.prepare(q + ` WHERE id = ?`).bind(...p, txId).run();
}

const getOrder = (env, id) => env.DB.prepare(`SELECT * FROM orders WHERE order_id = ? LIMIT 1`).bind(id).first();
const pendingUpgradeOf = (env, id) => env.DB.prepare(`SELECT * FROM order_upgrades WHERE order_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`).bind(id).first();

async function markOrderSuccess(env, orderId, note = null) {
  await env.DB.prepare(`UPDATE orders SET status = 'success', paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0, reviewed_at = CASE WHEN ? IS NOT NULL THEN ${NOW} ELSE reviewed_at END, review_note = CASE WHEN ? IS NOT NULL THEN ? ELSE review_note END WHERE order_id = ?`).bind(note, note, note, orderId).run();
}

// Tiền vào trước, đơn tạo sau
async function reconcileOrderAfterCreation(env, orderId, totalVnd) {
  const direct = await env.DB.prepare(`SELECT id FROM transactions WHERE status = 'unmatched' AND order_id = ? AND amount = ? ORDER BY id ASC LIMIT 1`).bind(orderId, totalVnd).first();
  if (direct) {
    const r = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = COALESCE((SELECT order_type FROM orders WHERE order_id = ?), 'new'), updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khớp tự động - tiền vào trước (mã đơn)' WHERE id = ? AND status = 'unmatched'`).bind(orderId, direct.id).run();
    if (r.meta.changes > 0) {
      await markOrderSuccess(env, orderId, "Khớp tự động - tiền vào trước (mã đơn)");
      return { matched: true, transactionId: direct.id, matchedBy: "order_id_and_amount" };
    }
  }
  const pend = (await env.DB.prepare(`SELECT id FROM orders WHERE status = 'pending' AND total_vnd = ? AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes')`).bind(totalVnd).all()).results || [];
  if (pend.length === 1) {
    const un = await env.DB.prepare(`SELECT id FROM transactions WHERE status = 'unmatched' AND amount = ? AND (order_id IS NULL OR order_id = '') AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes') ORDER BY id ASC LIMIT 1`).bind(totalVnd).first();
    if (un) {
      const r = await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = COALESCE((SELECT order_type FROM orders WHERE order_id = ?), 'new'), updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khớp tự động - tiền vào trước (duy nhất theo số tiền 60p)' WHERE id = ? AND status = 'unmatched'`).bind(orderId, orderId, un.id).run();
      if (r.meta.changes > 0) {
        await markOrderSuccess(env, orderId, "Khớp tự động - duy nhất theo số tiền");
        return { matched: true, transactionId: un.id, matchedBy: "unique_pending_order_and_amount" };
      }
    }
  }
  return { matched: false };
}

async function upgradeSuccess(env, upgradeId, txId) {
  const r = await env.DB.prepare(`UPDATE order_upgrades SET status = 'success', transaction_id = ?, paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE id = ? AND status = 'pending'`).bind(txId, upgradeId).run();
  return r.meta.changes > 0;
}

// ------------------------------------------------------------ fulfillment: gọi đúng worker của đơn
async function setOrderFulfill(env, id, status) {
  await env.DB.prepare(`UPDATE orders SET fulfillment_status = ?, fulfill_at = ${NOW} WHERE order_id = ? AND fulfillment_status != 'fulfilled'`).bind(status, id).run();
}
async function setUpgradeFulfill(env, id, status) {
  await env.DB.prepare(`UPDATE order_upgrades SET fulfillment_status = ?, fulfill_at = ${NOW} WHERE id = ? AND fulfillment_status != 'fulfilled'`).bind(status, id).run();
}

async function triggerFulfillment(env, cfg, { orderIds = [], upgradeIds = [] }) {
  const ups = [];
  for (const id of upgradeIds) {
    const u = await env.DB.prepare(`SELECT * FROM order_upgrades WHERE id = ?`).bind(id).first();
    if (u && u.status === "success") ups.push(u);
  }
  const all = [...new Set([...orderIds, ...ups.map((u) => u.order_id)].map(normalizeOrderId))];
  const groups = {};
  for (const oid of all) {
    const r = await getOrder(env, oid);
    if (!r || r.status !== "success") {
      await logSys(env, "warn", "Chặn fulfillment - đơn chưa xác nhận thanh toán hợp lệ", oid, oid);
      continue;
    }
    const w = String(r.worker_url || cfg.WEBSITE_WORKER_URL || "").replace(/\/$/, "");
    if (!w) {
      await logSys(env, "error", "Không biết worker nào cấp link", oid, oid);
      await setOrderFulfill(env, oid, "retry");
      continue;
    }
    (groups[w] = groups[w] || { orderIds: [], upgrades: [] }).orderIds.push(oid);
  }
  for (const u of ups) {
    const r = await getOrder(env, u.order_id);
    if (!r || r.status !== "success") continue;
    const w = String(r.worker_url || cfg.WEBSITE_WORKER_URL || "").replace(/\/$/, "");
    if (groups[w]) groups[w].upgrades.push({ id: u.id, orderId: u.order_id });
  }

  for (const [worker, g] of Object.entries(groups)) {
    for (const oid of g.orderIds) await setOrderFulfill(env, oid, "processing");
    for (const u of g.upgrades) await setUpgradeFulfill(env, u.id, "processing");
    const fail = async (why) => {
      for (const oid of g.orderIds) await env.DB.prepare(`UPDATE orders SET fulfillment_status = 'retry', fulfill_at = ${NOW} WHERE order_id = ? AND fulfillment_status = 'processing'`).bind(oid).run();
      for (const u of g.upgrades) await env.DB.prepare(`UPDATE order_upgrades SET fulfillment_status = 'retry', fulfill_at = ${NOW} WHERE id = ? AND fulfillment_status = 'processing'`).bind(u.id).run();
      await logSys(env, "warn", "Gọi worker cấp link lỗi", `${worker} · ${why}`, g.orderIds[0]);
    };
    let resp;
    try {
      resp = await fetch(`${worker}/api/internal/auto_fulfill`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.WEB_API_SECRET2}`
        },
        body: JSON.stringify({ orderIds: g.orderIds, upgrades: g.upgrades })
      });
    } catch (e) {
      await fail(String((e && e.message) || e));
      continue;
    }
    if (!resp.ok) {
      await fail("HTTP " + resp.status);
      continue;
    }
    let data;
    try {
      data = await resp.json();
    } catch {
      await fail("Phản hồi không phải JSON");
      continue;
    }
    const r = data.results || {};
    const done = new Set([...(r.fulfilled || []), ...(r.already_fulfilled || [])].map(normalizeOrderId));
    for (const oid of done) await setOrderFulfill(env, oid, "fulfilled");
    for (const oid of r.missing || []) await setOrderFulfill(env, normalizeOrderId(oid), "waiting_metadata");
    for (const oid of r.errors || []) await setOrderFulfill(env, normalizeOrderId(oid), "retry");
    for (const u of g.upgrades) await setUpgradeFulfill(env, u.id, done.has(normalizeOrderId(u.orderId)) ? "fulfilled" : (r.missing || []).includes(u.orderId) ? "waiting_metadata" : "retry");
    await logSys(env, (r.errors || []).length || (r.missing || []).length ? "warn" : "ok", "Cấp link", `ok ${done.size} · thiếu ${(r.missing || []).length} · lỗi ${(r.errors || []).length}`, g.orderIds[0]);
  }
}

async function notifyFulfillmentReady(env, cfg, ctx, args) {
  if (!args.orderIds?.length && !args.upgradeIds?.length) return { skipped: true };
  if (!ctx || typeof ctx.waitUntil !== "function") {
    try {
      await triggerFulfillment(env, cfg, args);
    } catch (e) {
      await logSys(env, "error", "Lỗi triggerFulfillment ngầm", String((e && e.message) || e), args.orderIds ? args.orderIds[0] : null);
    }
    return { triggered: true };
  }
  ctx.waitUntil((async () => {
    try {
      await triggerFulfillment(env, cfg, args);
    } catch (e) {
      await logSys(env, "error", "Lỗi triggerFulfillment ngầm", String((e && e.message) || e), args.orderIds ? args.orderIds[0] : null);
    }
  })());
  return { triggered: true };
}

// ------------------------------------------------------------ tìm đơn qua Worker nguồn
async function fetchOrderFromSource(env, cfg, orderId) {
  for (const w of cfg.WORKER_URLS || []) {
    try {
      const r = await fetch(`${w}/api/internal/order?id=${encodeURIComponent(orderId)}`, { headers: { Authorization: `Bearer ${cfg.WEB_API_SECRET2}` } });
      if (r.ok) {
        const j = await r.json();
        if (j && j.order) return { ...j.order, worker_url: j.order.workerUrl || w };
      }
    } catch (e) {
      console.warn("[payment-webhook] fetchOrderFromSource:", (e && e.message) || e);
    }
  }
  return null;
}

async function adoptOrderFromSource(env, ko, orderId, amount) {
  const done = ko.status === "success";
  const targetWeb = ko.targetWeb || ko.sourceWeb || ko.target_web || null;
  const workerUrl = ko.worker_url || ko.workerUrl || null;
  const pkgId = ko.pkgId || ko.pkg_id || null;
  const email = ko.email || null;
  const orderType = ko.orderType || ko.order_type || "new";
  const totalVnd = Number(ko.totalVnd || ko.total_vnd) || amount;
  await env.DB.prepare(`INSERT OR IGNORE INTO orders (order_id, total_vnd, status, created_at, paid_at, fulfillment_status, email, target_web, worker_url, order_type, pkg_id) VALUES (?, ?, ?, ${NOW}, ${done ? NOW : "NULL"}, ?, ?, ?, ?, ?, ?)`).bind(orderId, totalVnd, done ? "success" : "pending", done ? "fulfilled" : "pending", email, targetWeb, workerUrl, orderType, pkgId).run();
  await env.DB.prepare(`UPDATE orders SET email = COALESCE(email, ?), target_web = COALESCE(target_web, ?), worker_url = COALESCE(worker_url, ?), pkg_id = COALESCE(pkg_id, ?) WHERE order_id = ?`).bind(email, targetWeb, workerUrl, pkgId, orderId).run();
  const pu = ko.pendingUpgrade;
  if (done && pu && Number(pu.amount) > 0 && !(await pendingUpgradeOf(env, orderId))) {
    const targetPkgId = String(pu.targetPackageId || pu.targetPkgId || "unknown");
    await env.DB.prepare(`INSERT INTO order_upgrades (order_id, from_price_vnd, target_package_id, target_price_vnd, upgrade_amount_vnd, status, created_at, fulfillment_status) VALUES (?, ?, ?, 0, ?, 'pending', ${NOW}, 'pending')`).bind(orderId, Number(ko.totalVnd) || 0, targetPkgId, Number(pu.amount)).run();
  }
  return getOrder(env, orderId);
}

// ------------------------------------------------------------ TinoPay BIDV Webhook Matcher
export async function matchWebhookTransaction(env, cfg, ctx, payload = {}) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, statusCode: 400, error: "Invalid payload" };
  }

  // 1. Bỏ qua giao dịch tiền ra (luôn trả HTTP 200 để TinoPay không retry)
  const rawTransferType = payload.transferType !== undefined && payload.transferType !== null
    ? String(payload.transferType).trim().toLowerCase()
    : "";
  if (rawTransferType && rawTransferType !== "in") {
    return { ok: true, ignored: true, reason: "outgoing_transfer", transferType: rawTransferType };
  }

  // 2. Lọc theo danh sách Virtual Account được phép (nếu có cấu hình TINOPAY_ALLOWED_VAS)
  const virtualAccount = String(payload.virtualAccount || "").trim() || null;
  if (cfg && Array.isArray(cfg.TINOPAY_ALLOWED_VAS) && cfg.TINOPAY_ALLOWED_VAS.length > 0) {
    const vaUpper = String(virtualAccount || "").toUpperCase();
    if (!vaUpper || !cfg.TINOPAY_ALLOWED_VAS.includes(vaUpper)) {
      return { ok: true, ignored: true, reason: "virtual_account_not_allowed", virtualAccount };
    }
  }

  // 3. Kiểm tra số tiền hợp lệ
  const rawAmt = payload.transferAmount ?? payload.amount;
  const transferAmount = parseAmount(rawAmt);
  if (!Number.isSafeInteger(transferAmount) || transferAmount <= 0) {
    return { ok: false, statusCode: 400, error: "Amount not found or invalid" };
  }

  // 4. Chuẩn hóa metadata giao dịch TinoPay (luôn chấp nhận content rỗng để không bị HTTP 400 / retry thừa)
  const paymentMethod = String(payload.gateway || payload.paymentMethod || "BIDV").trim() || "BIDV";
  const referenceCode = String(payload.referenceCode || "").trim() || null;
  const senderName = String(payload.senderName ?? payload.accountName ?? payload.sender ?? "").trim() || null;
  const content = String(payload.content ?? payload.description ?? "").trim();
  const rawNotif = String(payload.notification || "").trim();
  const hasStructuredMeta = Boolean(
    payload.transaction_id ||
    payload.transactionId ||
    payload.gateway ||
    virtualAccount ||
    referenceCode ||
    payload.accountNumber
  );
  if (!content && !rawNotif && !hasStructuredMeta) {
    return { ok: false, statusCode: 400, error: "Missing transaction payload" };
  }
  const notification = rawNotif || `[${paymentMethod}${virtualAccount ? " VA:" + virtualAccount : ""}] ${content || "(không có nội dung CK)"}${referenceCode ? " · Ref:" + referenceCode : ""}`;

  // 5. Idempotency: ưu tiên transaction_id (snake_case từ TinoPay)
  const rawExtId = payload.transaction_id ?? payload.transactionId ?? payload.externalTxId ?? payload.referenceCode ?? payload.refId ?? (payload.id !== undefined ? payload.id : "");
  const externalTxId = String(rawExtId || "").trim() || null;

  const dispatchAlert = async (alertPayload) => {
    const withVa = { virtualAccount, ...alertPayload };
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(sendTelegramAlert(env, withVa));
    } else {
      await sendTelegramAlert(env, withVa);
    }
  };

  if (externalTxId) {
    const dupExt = await env.DB.prepare(`SELECT id, status, order_id FROM transactions WHERE external_tx_id = ? LIMIT 1`).bind(externalTxId).first();
    if (dupExt) {
      return {
        ok: true,
        status: "duplicate_payment",
        duplicate: true,
        transactionId: dupExt.id,
        orderId: dupExt.order_id || null
      };
    }
  }

  // 6. Trích mã đơn DHXXXXXXXXXX: ưu tiên trường `code` từ TinoPay, sau đó regex trong `content`
  const codeNorm = normalizeOrderId(payload.code || "");
  const parsedOrderId = isValidOrderId(codeNorm)
    ? codeNorm
    : (extractOrderIdFromText(content) || extractOrderIdFromText(rawNotif));

  let txId;
  try {
    txId = await insertTransaction(env, {
      orderId: parsedOrderId || null,
      amount: transferAmount,
      paymentMethod,
      content,
      notification,
      status: "received",
      externalTxId,
      senderName
    });
  } catch (insErr) {
    if (externalTxId && /UNIQUE/i.test(String((insErr && insErr.message) || insErr))) {
      const raceDup = await env.DB.prepare(`SELECT id, status, order_id FROM transactions WHERE external_tx_id = ? LIMIT 1`).bind(externalTxId).first();
      if (raceDup) {
        return {
          ok: true,
          status: "duplicate_payment",
          duplicate: true,
          transactionId: raceDup.id,
          orderId: raceDup.order_id || null
        };
      }
    }
    throw insErr;
  }

  await logSys(env, "info", "Nhận webhook TinoPay", `${paymentMethod}${virtualAccount ? " VA:" + virtualAccount : ""} · +${transferAmount} · ${content || "(trống)"}`, externalTxId || parsedOrderId);

  if (!externalTxId && notification) {
    const dup = await env.DB.prepare(`SELECT id FROM transactions WHERE notification = ? AND id != ? LIMIT 1`).bind(notification, txId).first();
    if (dup) {
      await updateTx(env, txId, "duplicate_payment", "Trùng giao dịch webhook");
      return { ok: true, status: "duplicate_payment", duplicate: true, transactionId: txId };
    }
  }

  // 7. Ưu tiên khớp đích danh theo mã đơn DHXXXXXXXXXX
  if (parsedOrderId) {
    let order = await getOrder(env, parsedOrderId);
    if (!order && cfg && Array.isArray(cfg.WORKER_URLS) && cfg.WORKER_URLS.length) {
      const ko = await fetchOrderFromSource(env, cfg, parsedOrderId);
      if (ko) order = await adoptOrderFromSource(env, ko, parsedOrderId, transferAmount);
    }
    if (!order) {
      await updateTx(env, txId, "unmatched", "Chưa có mã đơn - chờ đơn tới rồi tự khớp", parsedOrderId);
      await dispatchAlert({
        type: "unmatched",
        amount: transferAmount,
        senderName,
        content,
        transactionId: txId,
        note: `Mã đơn ${parsedOrderId} chưa có trên D1 — chờ đơn tới hoặc kiểm tra tay`,
        candidates: []
      });
      return { ok: true, status: "unmatched", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
    }
    if (order.status === "success") {
      let up = await pendingUpgradeOf(env, parsedOrderId);
      if (!up && cfg && Array.isArray(cfg.WORKER_URLS) && cfg.WORKER_URLS.length) {
        const ko2 = await fetchOrderFromSource(env, cfg, parsedOrderId);
        if (ko2 && ko2.pendingUpgrade) {
          await adoptOrderFromSource(env, ko2, parsedOrderId, transferAmount);
          up = await pendingUpgradeOf(env, parsedOrderId);
        }
      }
      if (up) {
        const exp = Number(up.upgrade_amount_vnd);
        if (transferAmount !== exp) {
          await updateTx(env, txId, "amount_mismatch", `Sai số tiền nâng gói (cần ${exp}, nhận ${transferAmount})`, parsedOrderId, "upgrade");
          await dispatchAlert({
            type: "amount_mismatch",
            amount: transferAmount,
            senderName,
            content,
            transactionId: txId,
            note: `Nâng gói ${parsedOrderId} cần ${fmtVndPlain(exp)}, nhận ${fmtVndPlain(transferAmount)}`,
            candidates: [{ order_id: parsedOrderId, email: order.email }]
          });
          return { ok: true, status: "upgrade_amount_mismatch", transactionId: txId, expected: exp, received: transferAmount };
        }
        if (!(await upgradeSuccess(env, up.id, txId))) {
          await updateTx(env, txId, "already_processed", "Yêu cầu nâng gói vừa được xử lý trước đó");
          return { ok: true, status: "already_processed", transactionId: txId };
        }
        await updateTx(env, txId, "success", "Khớp tự động nâng gói (TinoPay BIDV)", parsedOrderId, "upgrade");
        await logSys(env, "ok", "Khớp nâng gói", `${parsedOrderId} · ${transferAmount}`, parsedOrderId);
        await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [parsedOrderId], upgradeIds: [up.id] });
        await dispatchAlert({
          type: "matched",
          amount: transferAmount,
          senderName,
          content,
          transactionId: txId,
          matchedOrderId: parsedOrderId,
          note: "Nâng gói"
        });
        return { ok: true, status: "upgrade_success", matchedBy: "order_id", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
      }
      await updateTx(env, txId, "unmatched", "Đơn đã thanh toán từ trước (chờ yêu cầu nâng gói nếu có)", parsedOrderId, "upgrade");
      await dispatchAlert({
        type: "unmatched",
        amount: transferAmount,
        senderName,
        content,
        transactionId: txId,
        note: `Đơn ${parsedOrderId} đã success trước đó — có thể chuyển dư hoặc nâng gói`,
        candidates: []
      });
      return { ok: true, status: "unmatched", reason: "possible_upgrade", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
    }
    if (order.status === "failed" || order.status === "cancelled") {
      await updateTx(env, txId, "invalid_order_status", "Đơn hàng đã bị từ chối hoặc hủy", parsedOrderId);
      return { ok: true, status: "invalid_order_status", transactionId: txId };
    }
    if (transferAmount !== Number(order.total_vnd)) {
      const isUnder = transferAmount < Number(order.total_vnd);
      const note = isUnder
        ? `Thiếu tiền (Đơn: ${order.total_vnd}, Nhận: ${transferAmount})`
        : `Thừa tiền (Đơn: ${order.total_vnd}, Nhận: ${transferAmount}, Thừa: ${transferAmount - Number(order.total_vnd)})`;
      await updateTx(env, txId, "amount_mismatch", note, parsedOrderId);
      await dispatchAlert({
        type: "amount_mismatch",
        amount: transferAmount,
        senderName,
        content,
        transactionId: txId,
        note,
        candidates: [{ order_id: parsedOrderId, email: order.email }]
      });
      return {
        ok: true,
        status: "amount_mismatch",
        transactionId: txId,
        expected: Number(order.total_vnd),
        received: transferAmount,
        substatus: isUnder ? "underpaid" : "overpaid"
      };
    }
    const ur = await env.DB.prepare(`UPDATE orders SET status = 'success', paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE order_id = ? AND status = 'pending'`).bind(parsedOrderId).run();
    if (ur.meta.changes === 0) {
      await updateTx(env, txId, "already_processed", "Đơn vừa được xử lý trước đó");
      return { ok: true, status: "already_processed", transactionId: txId };
    }
    const kind = order.order_type === "renew" ? "renew" : "new";
    await updateTx(env, txId, "success", "Khớp tự động TinoPay BIDV (mã đơn)", parsedOrderId, kind);
    await logSys(env, "ok", "Khớp thanh toán TinoPay", `${parsedOrderId} · ${transferAmount}`, parsedOrderId);
    await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [parsedOrderId] });
    await dispatchAlert({
      type: "matched",
      amount: transferAmount,
      senderName,
      content,
      transactionId: txId,
      matchedOrderId: parsedOrderId,
      note: kind === "renew" ? "Gia hạn" : "Đơn mới"
    });
    return { ok: true, status: "success", matchedBy: "order_id", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
  }

  // 8. Fallback khi khách tự xóa hoặc gõ sai mã đơn DH... trong nội dung CK
  const pendingOrders = (await env.DB.prepare(
    `SELECT order_id, total_vnd, pkg_id, email, order_type, created_at FROM orders WHERE status = 'pending' AND total_vnd = ? AND ((expires_at IS NOT NULL AND datetime(expires_at) > ${NOW}) OR (expires_at IS NULL AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes'))) ORDER BY id ASC`
  ).bind(transferAmount).all()).results || [];

  const pendingUpgrades = (await env.DB.prepare(
    `SELECT u.id AS upgrade_id, u.order_id, u.upgrade_amount_vnd AS total_vnd, u.target_package_id AS pkg_id, u.created_at, o.email FROM order_upgrades u LEFT JOIN orders o ON o.order_id = u.order_id WHERE u.status = 'pending' AND u.upgrade_amount_vnd = ? AND ((u.expires_at IS NOT NULL AND datetime(u.expires_at) > ${NOW}) OR (u.expires_at IS NULL AND datetime(u.created_at) >= datetime('now', '+7 hours', '-60 minutes'))) ORDER BY u.id ASC`
  ).bind(transferAmount).all()).results || [];

  const candidates = [
    ...pendingOrders.map((o) => ({ ...o, isUpgrade: false })),
    ...pendingUpgrades.map((u) => ({ ...u, isUpgrade: true }))
  ];

  if (candidates.length === 1) {
    const single = candidates[0];
    const autoMode = String((env && env.AUTO_MATCH_SINGLE_FALLBACK) ?? "true").trim().toLowerCase();
    const shouldAuto = autoMode !== "false" && autoMode !== "0" && autoMode !== "review";
    if (shouldAuto) {
      if (single.isUpgrade) {
        if (!(await upgradeSuccess(env, single.upgrade_id, txId))) {
          await updateTx(env, txId, "already_processed", "Upgrade vừa được xử lý trước đó");
          return { ok: true, status: "already_processed", transactionId: txId };
        }
        await updateTx(env, txId, "success", "Khớp Fallback nâng gói (1 đơn duy nhất đúng số tiền)", single.order_id, "upgrade");
        await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [single.order_id], upgradeIds: [single.upgrade_id] });
        await dispatchAlert({ type: "single_fallback_matched", amount: transferAmount, senderName, content, transactionId: txId, matchedOrderId: single.order_id, note: "Fallback nâng gói" });
        return { ok: true, status: "upgrade_success", matchedBy: "single_pending_fallback", transactionId: txId, orderId: single.order_id, amount: transferAmount };
      }
      const ur = await env.DB.prepare(`UPDATE orders SET status = 'success', paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE order_id = ? AND status = 'pending'`).bind(single.order_id).run();
      if (ur.meta.changes === 0) {
        await updateTx(env, txId, "already_processed", "Đơn vừa được xử lý trước đó");
        return { ok: true, status: "already_processed", transactionId: txId };
      }
      await updateTx(env, txId, "success", "Khớp Fallback tự động (1 đơn duy nhất đúng số tiền)", single.order_id, single.order_type === "renew" ? "renew" : "new");
      await logSys(env, "ok", "Khớp Fallback", `${single.order_id} · ${transferAmount}`, single.order_id);
      await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [single.order_id] });
      await dispatchAlert({ type: "single_fallback_matched", amount: transferAmount, senderName, content, transactionId: txId, matchedOrderId: single.order_id, note: "Fallback 1 đơn duy nhất" });
      return { ok: true, status: "success", matchedBy: "single_pending_fallback", transactionId: txId, orderId: single.order_id, amount: transferAmount };
    }

    await updateTx(env, txId, "success_review", "1 đơn duy nhất trùng số tiền — chờ Admin xác nhận", single.order_id);
    await dispatchAlert({
      type: "single_fallback_review",
      amount: transferAmount,
      senderName,
      content,
      transactionId: txId,
      candidates: [single]
    });
    return { ok: true, status: "success_review", transactionId: txId, orderId: single.order_id, amount: transferAmount };
  }

  if (candidates.length >= 2) {
    await updateTx(env, txId, "review_required", `Có ${candidates.length} đơn chờ cùng số tiền — cần Admin duyệt`);
    await dispatchAlert({
      type: "multi_candidates",
      amount: transferAmount,
      senderName,
      content,
      transactionId: txId,
      candidates
    });
    return { ok: true, status: "review_required", transactionId: txId, candidates: candidates.length, amount: transferAmount };
  }

  const olderRows = (await env.DB.prepare(
    `SELECT order_id, total_vnd, email, created_at FROM orders WHERE status = 'pending' AND total_vnd = ? ORDER BY id DESC LIMIT 5`
  ).bind(transferAmount).all()).results || [];
  if (olderRows.length) {
    await updateTx(env, txId, "review_required", "Có đơn chờ cùng số tiền nhưng ngoài cửa sổ 60 phút — cần Admin kiểm tra");
    await dispatchAlert({
      type: "expired_candidates",
      amount: transferAmount,
      senderName,
      content,
      transactionId: txId,
      candidates: olderRows
    });
    return { ok: true, status: "review_required", reason: "expired_time_window", transactionId: txId, amount: transferAmount };
  }

  await updateTx(env, txId, "unmatched", "Không có mã đơn hoặc đơn chờ nào khớp số tiền");
  await dispatchAlert({
    type: "unmatched",
    amount: transferAmount,
    senderName,
    content,
    transactionId: txId,
    candidates: []
  });
  return { ok: true, status: "unmatched", transactionId: txId, amount: transferAmount };
}

// ------------------------------------------------------------ Layer 2 Pull Fallback (chỉ đọc D1 trước, 0 ghi nếu không có GD mới)
export async function syncMissedTinoPayTransactions(env, cfg, ctx) {
  if (!cfg || !cfg.TINOPAY_API_TOKEN) {
    return { checked: false, reason: "no_api_token", fetched: 0, processed: 0, matched: 0 };
  }

  // Guard 1 (chỉ đọc): không có đơn/nâng gói pending chờ >= 30s thì bỏ qua luôn (0 HTTP, 0 ghi D1)
  const pendingOrd = await env.DB.prepare(
    `SELECT 1 AS has_pending FROM orders WHERE status = 'pending' AND datetime(created_at) <= datetime('now', '+7 hours', '-30 seconds') AND datetime(created_at) >= datetime('now', '+7 hours', '-24 hours') LIMIT 1`
  ).first();
  const pendingUp = pendingOrd ? null : await env.DB.prepare(
    `SELECT 1 AS has_pending FROM order_upgrades WHERE status = 'pending' AND datetime(created_at) <= datetime('now', '+7 hours', '-30 seconds') AND datetime(created_at) >= datetime('now', '+7 hours', '-24 hours') LIMIT 1`
  ).first();
  if (!pendingOrd && !pendingUp) {
    return { checked: false, reason: "no_pending_orders", fetched: 0, processed: 0, matched: 0 };
  }

  const base = String(cfg.TINOPAY_API_BASE || "https://pay.tino.vn").replace(/\/$/, "");
  const params = new URLSearchParams({ type: "in", per_page: "20" });
  if (Array.isArray(cfg.TINOPAY_ALLOWED_VAS) && cfg.TINOPAY_ALLOWED_VAS.length === 1) {
    params.set("virtual_account", cfg.TINOPAY_ALLOWED_VAS[0]);
  }
  const apiUrl = `${base}/api/transactions?${params.toString()}`;

  let body;
  try {
    const fetchOpts = {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.TINOPAY_API_TOKEN}`,
        Accept: "application/json"
      }
    };
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
      fetchOpts.signal = AbortSignal.timeout(12000);
    }
    const res = await fetch(apiUrl, fetchOpts);
    if (!res.ok) {
      return { checked: true, error: `HTTP ${res.status}`, fetched: 0, processed: 0, matched: 0 };
    }
    body = await res.json();
  } catch (e) {
    return { checked: true, error: String((e && e.message) || e), fetched: 0, processed: 0, matched: 0 };
  }

  const rawList = Array.isArray(body && body.data)
    ? body.data
    : (Array.isArray(body && body.transactions) ? body.transactions : (Array.isArray(body) ? body : []));

  const candidates = [];
  for (const tx of rawList) {
    if (!tx || typeof tx !== "object") continue;
    const tType = tx.transferType !== undefined && tx.transferType !== null
      ? String(tx.transferType).trim().toLowerCase()
      : "in";
    if (tType && tType !== "in") continue;
    if (Array.isArray(cfg.TINOPAY_ALLOWED_VAS) && cfg.TINOPAY_ALLOWED_VAS.length > 0) {
      const va = String(tx.virtualAccount || "").trim().toUpperCase();
      if (!va || !cfg.TINOPAY_ALLOWED_VAS.includes(va)) continue;
    }
    const extId = String(tx.transaction_id ?? tx.transactionId ?? tx.referenceCode ?? tx.refId ?? (tx.id !== undefined ? tx.id : "")).trim();
    if (!extId) continue;
    candidates.push({ extId, tx });
  }
  if (!candidates.length) {
    return { checked: true, fetched: 0, processed: 0, matched: 0 };
  }

  // Guard 2 (chỉ đọc): kiểm tra hàng loạt external_tx_id trong 1 câu SELECT trước khi ghi bất kỳ dòng nào
  const ids = candidates.map((c) => c.extId);
  const placeholders = ids.map(() => "?").join(",");
  const existingRows = (await env.DB.prepare(
    `SELECT external_tx_id FROM transactions WHERE external_tx_id IN (${placeholders})`
  ).bind(...ids).all()).results || [];
  const seenSet = new Set(existingRows.map((r) => String(r && r.external_tx_id || "")));
  const unseen = candidates.filter((c) => !seenSet.has(c.extId)).reverse();
  if (!unseen.length) {
    return { checked: true, fetched: candidates.length, processed: 0, matched: 0 };
  }

  let processed = 0;
  let matched = 0;
  for (const item of unseen) {
    const r = await matchWebhookTransaction(env, cfg, ctx, item.tx);
    processed++;
    if (r && (r.status === "success" || r.status === "upgrade_success")) matched++;
  }
  return { checked: true, fetched: candidates.length, processed, matched };
}

export default {
  async fetch(request, env, ctx) {
    env.DB = env.DB || env["payment-db"] || env.payment_db || env.DATABASE || env.d1 || env.PAYMENT_DB || env.DB_PAYMENT || env.database;
    const url = new URL(request.url), CONFIG = getConfig(env), m = request.method, p = url.pathname;
    if (m === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (m === "GET" && p === "/") return new Response("PAYMENT WEBHOOK ONLINE (TINOPAY BIDV) - HANOI UTC+7", {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=UTF-8",
        "Cache-Control": "no-store",
        ...CORS
      }
    });
    if (!env.DB) return json({ ok: false, error: "D1 binding DB is missing" }, 500);
    if (!CONFIG.WEB_API_SECRET && !CONFIG.WEB_API_SECRET2 && !CONFIG.D1_SECRET) return json({
      ok: false,
      error: "Thiếu biến môi trường API secret (WEB_API_SECRET / WEB_API_SECRET2 / D1_SECRET)"
    }, 500);
    try {
      await ensureSchema(env);
    } catch (e) {
      return json({ ok: false, error: "Schema init failed", details: String((e && e.message) || e) }, 500);
    }

    const A = () => authed(request, CONFIG.WEB_API_SECRET) || authed(request, CONFIG.WEB_API_SECRET2) || (CONFIG.D1_SECRET && authed(request, CONFIG.D1_SECRET));
    const A2 = () => authed(request, CONFIG.WEB_API_SECRET2) || A();
    const body = async () => {
      try {
        return await request.json();
      } catch {
        return null;
      }
    };

    if (!p.startsWith("/api/") && p !== "/") {
      return new Response("Not Found", { status: 404, headers: CORS });
    }

    if (m === "POST" && p === "/api/admin/init-db") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      schemaPromises.delete(env.DB);
      await ensureSchema(env);
      return json({ ok: true, message: "D1 Schema initialized successfully" });
    }

    if (m === "POST" && p === "/api/test") {
      if (!authedTinoPay(request, CONFIG.TINOPAY_WEBHOOK_TOKEN) && !A()) return json({ ok: false, error: "Unauthorized" }, 401);
      return json({ ok: true, message: "Authenticated POST received", received: await body() });
    }

    // ---- POST /api/orders : worker website đăng ký đơn (idempotent)
    if (m === "POST" && p === "/api/orders") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body();
      if (!b) return json({ ok: false, error: "Invalid JSON" }, 400);
      const orderId = normalizeOrderId(b.orderId), totalVnd = Number(b.totalVnd);
      const email = b.email || null;
      const targetWeb = b.targetWeb || null;
      const workerUrl = String(b.workerUrl || "").replace(/\/$/, "") || null;
      const orderType = b.orderType === "renew" ? "renew" : "new";
      const pkgId = b.pkgId || b.pkg_id || null;
      if (!isValidOrderId(orderId)) return json({ ok: false, error: "Invalid orderId format" }, 400);
      if (!Number.isSafeInteger(totalVnd) || totalVnd <= 0) return json({ ok: false, error: "Invalid totalVnd" }, 400);
      const ex = await getOrder(env, orderId);
      if (ex) {
        await env.DB.prepare(`UPDATE orders SET email = COALESCE(email, ?), target_web = COALESCE(target_web, ?), worker_url = COALESCE(worker_url, ?), pkg_id = COALESCE(pkg_id, ?) WHERE order_id = ?`).bind(email, targetWeb, workerUrl, pkgId, orderId).run();
        if (ex.status === "pending") {
          const rc = await reconcileOrderAfterCreation(env, orderId, Number(ex.total_vnd));
          if (rc.matched) {
            await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
            return json({ ok: true, status: "reconciled", orderId, transactionId: rc.transactionId });
          }
        }
        return json({ ok: true, status: "exists", order: ex });
      }
      await env.DB.prepare(`INSERT INTO orders (order_id, total_vnd, status, created_at, fulfillment_status, email, target_web, worker_url, order_type, pkg_id) VALUES (?, ?, 'pending', ${NOW}, 'pending', ?, ?, ?, ?, ?)`).bind(orderId, totalVnd, email, targetWeb, workerUrl, orderType, pkgId).run();
      const rc = await reconcileOrderAfterCreation(env, orderId, totalVnd);
      await logSys(env, "info", "Nhận đơn từ website", `${orderId} · ${totalVnd}${pkgId ? " · " + pkgId : ""}`, orderId);
      if (rc.matched) {
        await logSys(env, "ok", "Khớp tự động (tiền vào trước)", orderId, orderId);
        await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
      }
      return json({
        ok: true,
        status: "created",
        orderId,
        orderStatus: rc.matched ? "success" : "pending",
        transactionId: rc.transactionId || null
      });
    }

    // ---- POST /api/upgrades : worker đăng ký nâng gói
    if (m === "POST" && p === "/api/upgrades") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body();
      if (!b) return json({ ok: false, error: "Invalid JSON" }, 400);
      const orderId = normalizeOrderId(b.orderId);
      const targetPackageId = String(b.targetPackageId || b.targetPkgId || "").trim();
      const amount = Number(b.amount);
      if (!isValidOrderId(orderId)) return json({ ok: false, error: "Invalid orderId format" }, 400);
      if (!targetPackageId) return json({ ok: false, error: "Missing targetPackageId" }, 400);
      if (!Number.isSafeInteger(amount) || amount <= 0) return json({ ok: false, error: "Invalid amount" }, 400);
      let order = await getOrder(env, orderId);
      if (!order && b.baseOrder) {
        const bo = b.baseOrder;
        await env.DB.prepare(`INSERT OR IGNORE INTO orders (order_id, total_vnd, status, created_at, paid_at, fulfillment_status, email, target_web, worker_url, order_type, pkg_id) VALUES (?, ?, 'success', ${NOW}, ${NOW}, 'fulfilled', ?, ?, ?, ?, ?)`).bind(orderId, Math.max(1, Number(bo.totalVnd) || 1), bo.email || null, bo.targetWeb || null, String(bo.workerUrl || "").replace(/\/$/, "") || null, bo.orderType === "renew" ? "renew" : "new", bo.pkgId || null).run();
        order = await getOrder(env, orderId);
      }
      if (!order) return json({ ok: false, error: "Order not found in D1 (chưa đăng ký)", orderId }, 404);
      if (order.status !== "success") return json({ ok: false, error: "Order is not eligible for upgrade", currentOrderStatus: order.status }, 409);
      const pend = await pendingUpgradeOf(env, orderId);
      if (pend) return json({ ok: true, status: "upgrade_already_pending", upgrade: pend });
      const r = await env.DB.prepare(`INSERT INTO order_upgrades (order_id, from_price_vnd, target_package_id, target_price_vnd, upgrade_amount_vnd, status, created_at, fulfillment_status) VALUES (?, ?, ?, 0, ?, 'pending', ${NOW}, 'pending')`).bind(orderId, Number(order.total_vnd), targetPackageId, amount).run();
      const upgradeId = r.meta.last_row_id;
      await logSys(env, "info", "Nhận yêu cầu nâng gói", `${orderId} → ${targetPackageId} · ${amount}`, orderId);
      const early = await env.DB.prepare(`SELECT id FROM transactions WHERE order_id = ? AND status = 'unmatched' AND amount = ? ORDER BY id ASC LIMIT 1`).bind(orderId, amount).first();
      if (early) {
        const tr = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khớp tự động - tiền nâng gói vào trước' WHERE id = ? AND status = 'unmatched'`).bind(early.id).run();
        if (tr.meta.changes > 0 && (await upgradeSuccess(env, upgradeId, early.id))) {
          await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId], upgradeIds: [upgradeId] });
          return json({ ok: true, status: "upgrade_success", upgradeId, orderId });
        }
      }
      return json({ ok: true, status: "upgrade_pending", upgradeId, orderId, upgradeAmountVnd: amount });
    }

    if (m === "POST" && p === "/api/admin/upgrades/resolve") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = (await body()) || {}, st = b.status === "success" ? "success" : "cancelled";
      await env.DB.prepare(`UPDATE order_upgrades SET status = ?, paid_at = ${NOW}, fulfillment_status = 'fulfilled', review_note = 'Admin xử lý tay' WHERE order_id = ? AND status = 'pending'`).bind(st, normalizeOrderId(b.orderId)).run();
      await logSys(env, "info", "Admin xử lý nâng gói", `${b.orderId} → ${st}`, b.orderId);
      return json({ ok: true });
    }

    if (m === "GET" && p.startsWith("/api/orders/")) {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const o = await getOrder(env, normalizeOrderId(decodeURIComponent(p.replace("/api/orders/", ""))));
      return o ? json({ ok: true, order: o }) : json({ ok: false, error: "Order not found" }, 404);
    }
    if (m === "GET" && p.startsWith("/api/upgrades/")) {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const id = normalizeOrderId(decodeURIComponent(p.replace("/api/upgrades/", "")));
      const ups = await env.DB.prepare(`SELECT * FROM order_upgrades WHERE order_id = ? ORDER BY id DESC`).bind(id).all();
      return json({ ok: true, orderId: id, upgrades: ups.results || [] });
    }

    // ---- GET /api/admin/transactions
    if (m === "GET" && p === "/api/admin/transactions") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const status = url.searchParams.get("status"), limit = Math.min(Number(url.searchParams.get("limit")) || 50, 100);
      const afterId = Number(url.searchParams.get("after_id")), beforeId = Number(url.searchParams.get("before_id")), since = url.searchParams.get("updated_since");
      const cond = [], prm = [];
      let order = "t.id DESC";
      if (status && status !== "all") {
        if (status === "review_required" || status === "success_review") cond.push(`t.status IN ('success_review','review_required')`);
        else {
          cond.push(`t.status = ?`);
          prm.push(status);
        }
      }
      if (since) {
        cond.push(`t.updated_at > ?`);
        prm.push(since);
        order = "t.updated_at ASC, t.id ASC";
      } else if (afterId) {
        cond.push(`t.id > ?`);
        prm.push(afterId);
        order = "t.id ASC";
      } else if (beforeId) {
        cond.push(`t.id < ?`);
        prm.push(beforeId);
      }
      const sql = `SELECT t.*, o.email AS o_email, o.target_web AS o_target_web, o.status AS o_status, o.total_vnd AS o_total, o.created_at AS o_created_at, o.fulfillment_status AS o_fulfill, o.order_type AS o_type, o.worker_url AS o_worker_url FROM transactions t LEFT JOIN orders o ON t.order_id = o.order_id ${cond.length ? "WHERE " + cond.join(" AND ") : ""} ORDER BY ${order} LIMIT ?`;
      let rows = [];
      try {
        rows = (await env.DB.prepare(sql).bind(...prm, limit).all()).results || [];
      } catch {
        const fallbackSql = `SELECT t.* FROM transactions t ${cond.length ? "WHERE " + cond.join(" AND ") : ""} ORDER BY ${order} LIMIT ?`;
        rows = (await env.DB.prepare(fallbackSql).bind(...prm, limit).all()).results || [];
      }
      const list = [];
      for (const r of rows) {
        let candidateOrders = [];
        if (r.status === "review_required" || r.status === "success_review") {
          try {
            candidateOrders = (await env.DB.prepare(`SELECT order_id, total_vnd, status, created_at FROM orders WHERE status = 'pending' AND total_vnd = ? ORDER BY id DESC LIMIT 5`).bind(r.amount).all()).results || [];
          } catch (e) {
            console.warn("[payment-webhook] candidateOrders query:", (e && e.message) || e);
          }
        }
        const tx = {
          id: r.id,
          order_id: r.order_id,
          amount: r.amount,
          payment_method: r.payment_method,
          content: r.content,
          notification: r.notification,
          status: r.status,
          kind: r.kind || "new",
          external_tx_id: r.external_tx_id || null,
          sender_name: r.sender_name || null,
          created_at: r.created_at,
          updated_at: r.updated_at,
          reviewed_at: r.reviewed_at,
          review_note: r.review_note
        };
        list.push({
          ...tx,
          candidateOrders,
          matchedOrder: r.order_id && r.o_status ? {
            order_id: r.order_id,
            email: r.o_email,
            target_web: r.o_target_web,
            status: r.o_status,
            total_vnd: r.o_total,
            created_at: r.o_created_at,
            fulfillment_status: r.o_fulfill,
            order_type: r.o_type,
            worker_url: r.o_worker_url
          } : null
        });
      }
      return json({ ok: true, count: list.length, transactions: list, serverTime: new Date().toISOString() });
    }

    if (m === "GET" && p === "/api/admin/logs") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const rows = (await env.DB.prepare(`SELECT * FROM sys_logs ORDER BY id DESC LIMIT ?`).bind(Math.min(Number(url.searchParams.get("limit")) || 100, 300)).all()).results || [];
      return json({ ok: true, logs: rows });
    }

    if (m === "GET" && p === "/api/admin/ready_to_fulfill") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const o = await env.DB.prepare(`SELECT order_id, total_vnd, status, paid_at, fulfillment_status, worker_url FROM orders WHERE status = 'success' AND (fulfillment_status IS NULL OR fulfillment_status != 'fulfilled') ORDER BY paid_at ASC`).all();
      const u = await env.DB.prepare(`SELECT id, order_id, status, fulfillment_status FROM order_upgrades WHERE status = 'success' AND (fulfillment_status IS NULL OR fulfillment_status != 'fulfilled')`).all();
      return json({ ok: true, newOrders: o.results || [], upgrades: u.results || [] });
    }

    if (m === "POST" && p === "/api/admin/reset_fulfillment") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = (await body()) || {};
      for (const id of b.orderIds || []) await env.DB.prepare(`UPDATE orders SET fulfillment_status = 'pending', fulfill_tries = 0 WHERE order_id = ? AND status = 'success' AND fulfillment_status != 'fulfilled'`).bind(normalizeOrderId(id)).run();
      return json({ ok: true });
    }

    if (m === "POST" && p === "/api/admin/push_fulfillment") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = (await body()) || {};
      return json({
        ok: true,
        notification: await notifyFulfillmentReady(env, CONFIG, ctx, {
          orderIds: (b.orderIds || []).map(normalizeOrderId),
          upgradeIds: b.upgradeIds || []
        })
      });
    }

    if (m === "POST" && p === "/api/admin/transactions/delete") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = (await body()) || {}, ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(Number).filter((x) => Number.isSafeInteger(x) && x > 0);
      if (!ids.length || ids.length > 200) return json({ ok: false, error: "ids phải là mảng 1-200 số" }, 400);
      const r = await env.DB.prepare(`DELETE FROM transactions WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).run();
      await logSys(env, "warn", "Admin xóa giao dịch", `${ids.join(",")} (${r.meta.changes} dòng)`);
      return json({ ok: true, requested: ids.length, deleted: r.meta.changes });
    }

    if (m === "POST" && p === "/api/admin/transactions/clear") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const r = await env.DB.prepare(`DELETE FROM transactions`).run();
      await logSys(env, "warn", "Admin làm sạch giao dịch D1", `Đã xóa sạch ${r.meta.changes} dòng giao dịch`);
      return json({ ok: true, deleted: r.meta.changes });
    }

    if (m === "POST" && p === "/api/admin/transactions/delete_batch") {
      if (!authed(request, CONFIG.ADMIN_DELETE_SECRET)) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body(), ids = (b && b.ids) || [];
      if (!Array.isArray(ids) || !ids.length || ids.length > 500) return json({ ok: false, error: "ids phải là mảng 1-500 phần tử" }, 400);
      const valid = ids.map(Number).filter((x) => Number.isSafeInteger(x) && x > 0);
      if (!valid.length) return json({ ok: false, error: "Không có ID hợp lệ" }, 400);
      const r = await env.DB.prepare(`DELETE FROM transactions WHERE id IN (${valid.map(() => "?").join(",")}) AND (order_id IS NULL OR order_id = '') AND datetime(created_at) <= datetime('now', '+7 hours', '-24 hours')`).bind(...valid).run();
      return json({ ok: true, requested: valid.length, deleted: r.meta.changes, blocked: valid.length - r.meta.changes });
    }

    if (m === "POST" && p === "/api/internal/fulfillment_callback") {
      if (!A2()) return json({ ok: false, error: "Unauthorized" }, 401);
      return json({ ok: true });
    }

    // ---- POST /api/webhook/tinopay & POST /api/webhook/bank (BIDV Open API Webhook từ TinoPay)
    if (m === "POST" && (p === "/api/webhook/tinopay" || p === "/api/webhook/bank")) {
      if (!CONFIG.TINOPAY_WEBHOOK_TOKEN) {
        return json({ ok: false, error: "Thiếu biến môi trường TINOPAY_WEBHOOK_TOKEN trong payment-webhook worker" }, 500);
      }
      if (!authedTinoPay(request, CONFIG.TINOPAY_WEBHOOK_TOKEN)) {
        return json({ ok: false, error: "Unauthorized" }, 401);
      }
      const b = await body();
      if (!b || typeof b !== "object") return json({ ok: false, error: "Invalid JSON" }, 400);
      const res = await matchWebhookTransaction(env, CONFIG, ctx, b);
      const httpStatus = res && res.statusCode ? res.statusCode : 200;
      const { statusCode, ...cleanRes } = res || {};
      return json(cleanRes, httpStatus);
    }

    // ---- POST /api/telegram/callback : Duyệt đơn 1 chạm từ nút inline Telegram
    if (m === "POST" && p === "/api/telegram/callback") {
      if (env.TELEGRAM_WEBHOOK_SECRET) {
        const hdr = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
        if (!timingSafeEqualStr(hdr, env.TELEGRAM_WEBHOOK_SECRET)) return json({ ok: false, error: "Unauthorized" }, 401);
      }
      const b = (await body()) || {};
      const cq = b.callback_query;
      if (!cq || !cq.data) return json({ ok: true, ignored: true });
      const dataStr = String(cq.data || "");
      const mCb = dataStr.match(/^approve_tx:(\d+):(DH[A-Z0-9]{10})$/);
      const token = env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN || "";
      const answerCb = async (text) => {
        if (!token || !cq.id) return;
        try {
          await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ callback_query_id: cq.id, text, show_alert: true })
          });
        } catch {}
      };
      if (!mCb) {
        await answerCb("Thao tác không hợp lệ");
        return json({ ok: true, ignored: true });
      }
      const rid = Number(mCb[1]);
      const orderId = normalizeOrderId(mCb[2]);
      const tx = await env.DB.prepare("SELECT * FROM transactions WHERE id = ?").bind(rid).first();
      if (!tx) {
        await answerCb("Không tìm thấy giao dịch D1");
        return json({ ok: false, error: "Transaction not found" }, 404);
      }
      let order = await getOrder(env, orderId);
      if (!order && CONFIG.WORKER_URLS.length) {
        const ko = await fetchOrderFromSource(env, CONFIG, orderId);
        if (ko) order = await adoptOrderFromSource(env, ko, orderId, Number(tx.amount));
      }
      if (!order) {
        await answerCb("Không tìm thấy đơn hàng " + orderId);
        return json({ ok: false, error: "Order not found" }, 404);
      }
      const note = "Duyệt 1 chạm qua Telegram";
      const up = order.status === "success" ? await pendingUpgradeOf(env, orderId) : null;
      if (up) {
        await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, note, rid).run();
        await upgradeSuccess(env, up.id, rid);
        await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId], upgradeIds: [up.id] });
        await answerCb(`Đã duyệt nâng gói cho ${orderId}`);
        return json({ ok: true, status: "approved_upgrade", transactionId: rid, orderId });
      }
      await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = ?, updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, order.order_type === "renew" ? "renew" : "new", note, rid).run();
      await markOrderSuccess(env, orderId, note);
      await logSys(env, "ok", "Telegram duyệt 1 chạm", `#${rid} -> ${orderId}`, orderId);
      await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
      await answerCb(`Đã kích hoạt đơn ${orderId}`);
      return json({ ok: true, status: "approved", transactionId: rid, orderId });
    }

    // ---- Admin ép khớp / từ chối
    let mt = p.match(/^\/api\/admin\/reviews\/(\d+)\/approve$/);
    if (m === "POST" && mt) {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const rid = Number(mt[1]), b = (await body()) || {};
      const tx = await env.DB.prepare(`SELECT * FROM transactions WHERE id = ?`).bind(rid).first();
      if (!tx) return json({ ok: false, error: "Không tìm thấy giao dịch" }, 404);
      const orderId = normalizeOrderId(b.orderId || tx.order_id || "");
      if (!isValidOrderId(orderId)) return json({ ok: false, error: "Mã đơn phải dạng DH + 10 ký tự" }, 400);
      const note = String(b.note || "Được Duyệt Ép bởi Admin").trim();
      let order = await getOrder(env, orderId);
      if (!order) {
        await env.DB.prepare(`INSERT INTO orders (order_id, total_vnd, status, created_at, fulfillment_status, worker_url, order_type) VALUES (?, ?, 'pending', ${NOW}, 'pending', ?, 'new')`).bind(orderId, Number(tx.amount), CONFIG.WEBSITE_WORKER_URL || null).run();
        order = await getOrder(env, orderId);
      }
      const up = order.status === "success" ? await pendingUpgradeOf(env, orderId) : null;
      if (up) {
        await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, note, rid).run();
        await upgradeSuccess(env, up.id, rid);
        await logSys(env, "ok", "Admin ép khớp nâng gói", `#${rid} → ${orderId}`, orderId);
        await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId], upgradeIds: [up.id] });
        return json({ ok: true, status: "approved_upgrade", orderId });
      }
      await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = ?, updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, order.order_type === "renew" ? "renew" : "new", note, rid).run();
      await markOrderSuccess(env, orderId, note);
      await logSys(env, "ok", "Admin ép khớp", `#${rid} → ${orderId}`, orderId);
      await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
      return json({ ok: true, status: "approved", transactionId: rid, orderId });
    }
    mt = p.match(/^\/api\/admin\/reviews\/(\d+)\/reject$/);
    if (m === "POST" && mt) {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const rid = Number(mt[1]), b = (await body()) || {}, note = String(b.note || "Bị Ép Từ Chối bởi Admin").trim();
      const tx = await env.DB.prepare(`SELECT * FROM transactions WHERE id = ?`).bind(rid).first();
      if (!tx) return json({ ok: false, error: "Không tìm thấy giao dịch" }, 404);
      await env.DB.prepare(`UPDATE transactions SET status = 'rejected', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(note, rid).run();
      if (tx.order_id) await env.DB.prepare(`UPDATE orders SET status = 'failed', reviewed_at = ${NOW}, review_note = ? WHERE order_id = ? AND status = 'pending'`).bind(note, normalizeOrderId(tx.order_id)).run();
      await logSys(env, "warn", "Admin từ chối giao dịch", `#${rid}`, tx.order_id);
      return json({ ok: true, status: "rejected", transactionId: rid });
    }

    return json({ ok: false, error: "Not found", path: p }, 404);
  },

  // Cron mỗi 2 phút: kéo dự phòng TinoPay API (0 ghi D1 nếu không có GD mới) + khớp lại unmatched + thử lại cấp link
  async scheduled(event, env, ctx) {
    env.DB = env.DB || env["payment-db"] || env.payment_db;
    const CONFIG = getConfig(env);
    if (!env.DB || (!CONFIG.WEB_API_SECRET2 && !CONFIG.D1_SECRET && !CONFIG.WEB_API_SECRET)) return;
    let matched = 0, retried = 0;

    // 0A. Lớp 2 dự phòng: chỉ đọc TinoPay GET /api/transactions khi có đơn pending > 30s
    const pullRes = await syncMissedTinoPayTransactions(env, CONFIG, ctx);
    matched += pullRes.matched || 0;

    // 0B. Phục hồi metadata đơn hàng từ Worker nguồn cho các giao dịch unmatched chưa có trong D1
    const orphanTxs = (await env.DB.prepare(`
      SELECT t.id AS tx_id, t.order_id, t.amount
      FROM transactions t
      LEFT JOIN orders o ON t.order_id = o.order_id
      WHERE t.status = 'unmatched' AND t.order_id IS NOT NULL AND o.order_id IS NULL
      LIMIT 10
    `).all()).results || [];

    for (const ot of orphanTxs) {
      try {
        const ko = await fetchOrderFromSource(env, CONFIG, ot.order_id);
        if (ko) {
          await adoptOrderFromSource(env, ko, ot.order_id, ot.amount);
          await logSys(env, "ok", "Cron phục hồi đơn D1", ot.order_id, ot.order_id);
        }
      } catch (e) {
        console.warn("[payment-webhook] orphanTx adopt:", ot.order_id, (e && e.message) || e);
      }
    }

    // 1. Khớp tự động đơn pending bằng INNER JOIN
    const matchedPending = (await env.DB.prepare(`
      SELECT t.id AS tx_id, o.order_id, o.order_type
      FROM transactions t
      INNER JOIN orders o ON t.order_id = o.order_id
      WHERE t.status = 'unmatched' AND o.status = 'pending' AND t.amount = o.total_vnd
      LIMIT 20
    `).all()).results || [];
    for (const row of matchedPending) {
      const r = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = ?, updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khớp tự động (cron)' WHERE id = ? AND status = 'unmatched'`).bind(row.order_type === "renew" ? "renew" : "new", row.tx_id).run();
      if (r.meta.changes > 0) {
        await markOrderSuccess(env, row.order_id, "Khớp tự động (cron)");
        await triggerFulfillment(env, CONFIG, { orderIds: [row.order_id] });
        matched++;
        await logSys(env, "ok", "Cron khớp lại giao dịch", `#${row.tx_id} → ${row.order_id}`, row.order_id);
      }
    }

    // 2. Khớp tự động nâng gói pending bằng INNER JOIN
    const matchedUpgrades = (await env.DB.prepare(`
      SELECT t.id AS tx_id, u.id AS upgrade_id, u.order_id
      FROM transactions t
      INNER JOIN order_upgrades u ON t.order_id = u.order_id
      WHERE t.status = 'unmatched' AND u.status = 'pending' AND t.amount = u.upgrade_amount_vnd
      LIMIT 10
    `).all()).results || [];
    for (const row of matchedUpgrades) {
      const r = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khớp nâng gói tự động (cron)' WHERE id = ? AND status = 'unmatched'`).bind(row.tx_id).run();
      if (r.meta.changes > 0 && (await upgradeSuccess(env, row.upgrade_id, row.tx_id))) {
        await triggerFulfillment(env, CONFIG, { orderIds: [row.order_id], upgradeIds: [row.upgrade_id] });
        matched++;
        await logSys(env, "ok", "Cron khớp lại nâng gói", `#${row.tx_id} → ${row.order_id}`, row.order_id);
      }
    }

    // 3. Thử lại cấp link cho đơn thành công
    const retry = `(fulfillment_status IN ('retry','waiting_metadata','pending') OR (fulfillment_status = 'processing' AND fulfill_at < datetime('now','+7 hours','-10 minutes'))) AND (fulfill_at IS NULL OR fulfill_at < datetime('now','+7 hours','-1 minutes')) AND fulfill_tries < 20`;
    const os = (await env.DB.prepare(`SELECT order_id FROM orders WHERE status = 'success' AND ${retry} LIMIT 15`).all()).results || [];
    const us = (await env.DB.prepare(`SELECT id FROM order_upgrades WHERE status = 'success' AND ${retry} LIMIT 10`).all()).results || [];
    for (const o of os) await env.DB.prepare(`UPDATE orders SET fulfill_tries = COALESCE(fulfill_tries,0) + 1 WHERE order_id = ?`).bind(o.order_id).run();
    for (const u of us) await env.DB.prepare(`UPDATE order_upgrades SET fulfill_tries = COALESCE(fulfill_tries,0) + 1 WHERE id = ?`).bind(u.id).run();
    if (os.length || us.length) {
      retried = os.length + us.length;
      await triggerFulfillment(env, CONFIG, {
        orderIds: os.map((o) => o.order_id),
        upgradeIds: us.map((u) => u.id)
      });
    }

    // 4. Dọn dẹp log cũ (chỉ chạy khi Cron thực sự có giao dịch mới/retry để giữ 0 lượt write lúc nhàn rỗi)
    if ((matched || retried || pullRes.processed) && Math.random() < 0.2) {
      await env.DB.prepare(`DELETE FROM sys_logs WHERE id < (SELECT COALESCE(MAX(id), 0) - 1500 FROM sys_logs)`).run();
    }
    if (matched || retried) await logSys(env, "info", "Cron D1", `kéo ${pullRes.processed || 0} · khớp lại ${matched} · thử lại cấp link ${retried}`);
  }
};
