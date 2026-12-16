// v3.2 - Payment webhook D1 (xÃ³a giao dá»ch tháº­t sá»±, nÃ¢ng gÃ³i khÃ¡c phÆ°Æ¡ng thá»©c ÄÆ¡n gá»c, nháº­n ÄÆ¡n tá»« KV ÄÃºng tráº¡ng thÃ¡i)
// Secret CHá» Äá»c tá»« env (Settings > Variables > Secret): WEB_API_SECRET, WEB_API_SECRET2, MB_WEBHOOK_SECRET, ADMIN_DELETE_SECRET
// Biáº¿n thÆ°á»ng: WEBSITE_WORKER_URL (worker máº·c Äá»nh), WORKER_URLS (danh sÃ¡ch worker 3 web, cÃ¡ch nhau dáº¥u pháº©y - dÃ¹ng Äá» tÃ¬m ÄÆ¡n khi D1 chÆ°a cÃ³)
// Cron Trigger: thÃªm "*/2 * * * *" cho worker nÃ y (quÃ©t khá»p láº¡i giao dá»ch + thá»­ láº¡i cáº¥p link)

// Há» thá»ng khÃ´ng fix cá»©ng báº£ng giÃ¡ gÃ³i cÆ°á»c. Má»i sá» tiá»n vÃ  mÃ£ gÃ³i Äá»u ÄÆ°á»£c nháº­n vÃ  so khá»p Äá»ng tá»« há» thá»ng.
export const NEUTRAL_PAYMENT_NOTES = [
  "chuyen tien",
  "gui tien",
  "chuyen khoan",
  "ck",
  "gui ban",
  "gui",
  "chuyen",
  "gui tien nhe",
  "chuyen tien nhe",
  "chuyen khoan nhe",
  "gui ban nhe",
  "ck nhe",
  "gui nhe",
  "chuyen nhe",
  "gui tien nha",
  "chuyen tien nha",
  "gui ban nha",
  "ck nha",
  "gui nha",
  "chuyen nha"
];
export const PAYMENT_NOTE_TTL_MINUTES = 20;

const normalizePkgCode = (v) => String(v || "").trim().toLowerCase();
function extractPkgCodeFromContent(text) {
  if (!text) return null;
  const m = String(text).toUpperCase().match(/\b(T1|T2|C1|C2|C3|C4|C5|C6|D1|D2|D3|CUSTOM)\b/);
  return m ? m[1].toLowerCase() : null;
}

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

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesPaymentNoteBoundary(cleanContent, paymentNote) {
  const norm = normalizeText(paymentNote);
  if (!norm || !cleanContent) return false;
  return new RegExp("(?:^|\\s)" + escapeRegex(norm) + "(?:\\s|$)").test(cleanContent);
}

function formatSqlDatetimeOffsetMinutes(offsetMinutes = 0) {
  const ms = Date.now() + 7 * 3600 * 1000 + (Number(offsetMinutes) || 0) * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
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
    MB_WEBHOOK_SECRET: env.MB_WEBHOOK_SECRET || "",
    ADMIN_DELETE_SECRET: env.ADMIN_DELETE_SECRET || "",
    SUPABASE_URL: env.SUPABASE_URL || "",
    SUPABASE_KEY: env.SUPABASE_KEY || ""
  };
}
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PUT, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Test-Mode"
};
const JH = {
  "Content-Type": "application/json; charset=UTF-8",
  "Cache-Control": "no-store",
  ...CORS
};
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: JH });
function authed(req, secret, bodyObj, url) {
  if (!secret) return false;
  const h = req.headers.get("Authorization") || "";
  if (h === `Bearer ${secret}` || h === secret || h.trim() === `Bearer ${secret}`.trim()) return true;
  if (url && url.searchParams && url.searchParams.get("secret") === secret) return true;
  if (bodyObj && bodyObj.secret === secret) return true;
  return false;
}

// ------------------------------------------------------------ bank parser
function parseAmount(str) {
  let s = String(str).replace(/[^\d.,]/g, "");
  if (s.includes(".") && s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/[,.]/g, "");
  return Number(s);
}
function parseBankNotification(notification) {
  const raw = String(notification || "").trim();
  if (!raw) return { amount: null, content: null, orderId: null, raw };
  const am = raw.match(/GD\s*:\s*\+?\s*([\d,.]+)/i) || raw.match(/\+\s*([\d,.]+)\s*(?:VND|VNĐ|vnđ|đ|d)\b/i) || raw.match(/\+\s*([\d,.]+)/);
  let amount = null;
  if (am) {
    const n = parseAmount(am[1]);
    if (Number.isSafeInteger(n) && n > 0) amount = n;
  }
  const cm = raw.match(/ND\s*[:|]\s*(.*)$/is) || raw.match(/\|ND\s*(.*)$/is);
  const om = raw.replace(/[-_.\s]/g, "").toUpperCase().match(/(DH[A-Z0-9]{10})/);
  const sm = raw.match(/(?:nguoi chuyen|tu|from)\s*[:\-]\s*([^|\n\r]+)/i);
  return {
    amount,
    content: cm ? cm[1].trim() : raw,
    orderId: om ? normalizeOrderId(om[1]) : null,
    senderName: sm ? sm[1].trim().slice(0, 120) : null,
    raw
  };
}

// ------------------------------------------------------------ schema (khá»p 100% vá»i SQL táº¡o báº£ng trong HUONG_DAN)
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
    await run(`CREATE TABLE IF NOT EXISTS payment_note_locks (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL UNIQUE, amount INTEGER NOT NULL, payment_note TEXT NOT NULL, is_upgrade INTEGER DEFAULT 0, expires_at TEXT NOT NULL, created_at TEXT)`);
    await run(`CREATE TABLE IF NOT EXISTS sys_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT, action TEXT, details TEXT, ref TEXT, created_at TEXT)`);
    // Bù cột cho DB cũ trước khi tạo chỉ mục trên cột mới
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
    // Tạo chỉ mục SQLite tăng tốc truy vấn D1 tức thì
    for (const idxSql of [
      `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_order_id ON orders(order_id)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_pending_amt ON orders(status, total_vnd)`,
      `CREATE INDEX IF NOT EXISTS idx_orders_pending_exp ON orders(status, total_vnd, expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_order_id ON transactions(order_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status)`,
      `CREATE INDEX IF NOT EXISTS idx_upgrades_order ON order_upgrades(order_id, status)`,
      `CREATE INDEX IF NOT EXISTS idx_upgrades_pending_exp ON order_upgrades(status, upgrade_amount_vnd, expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_note_locks_amt ON payment_note_locks(amount, expires_at)`,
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

// ------------------------------------------------------------ Neutral VietQR Note Allocation & Telegram Alert
export async function allocatePaymentNote(db, amount, options = {}) {
  const D = db && typeof db.prepare === "function" ? db : db && db.DB;
  if (!D) throw new Error("D1 binding DB is missing");
  const amt = Math.round(Number(amount));
  if (!Number.isSafeInteger(amt) || amt <= 0) throw new Error("Invalid amount");

  const ttlMinutes = Math.max(1, Math.min(180, Number(options.ttlMinutes) || PAYMENT_NOTE_TTL_MINUTES));
  const orderId = options.orderId ? normalizeOrderId(options.orderId) : "";
  const isUpgrade = !!options.isUpgrade;
  const persistLock = !!options.persistLock && !!orderId;
  const expiresAt = formatSqlDatetimeOffsetMinutes(ttlMinutes);

  if (orderId) {
    try {
      const existingLock = await D.prepare(
        `SELECT payment_note FROM payment_note_locks WHERE order_id = ? AND amount = ? AND datetime(expires_at) > ${NOW} LIMIT 1`
      ).bind(orderId, amt).first();
      if (existingLock && existingLock.payment_note) {
        if (persistLock) {
          await D.prepare(`UPDATE payment_note_locks SET expires_at = ? WHERE order_id = ?`).bind(expiresAt, orderId).run();
        }
        return { paymentNote: existingLock.payment_note, expiresAt, ttlMinutes, reused: true };
      }
    } catch {}
    try {
      const existingOrder = isUpgrade
        ? await D.prepare(
            `SELECT payment_note FROM order_upgrades WHERE order_id = ? AND status = 'pending' AND upgrade_amount_vnd = ? AND payment_note IS NOT NULL AND payment_note != '' AND ((expires_at IS NOT NULL AND datetime(expires_at) > ${NOW}) OR (expires_at IS NULL AND datetime(created_at) >= datetime('now', '+7 hours', '-${ttlMinutes} minutes'))) ORDER BY id DESC LIMIT 1`
          ).bind(orderId, amt).first()
        : await D.prepare(
            `SELECT payment_note FROM orders WHERE order_id = ? AND status = 'pending' AND total_vnd = ? AND payment_note IS NOT NULL AND payment_note != '' AND ((expires_at IS NOT NULL AND datetime(expires_at) > ${NOW}) OR (expires_at IS NULL AND datetime(created_at) >= datetime('now', '+7 hours', '-${ttlMinutes} minutes'))) LIMIT 1`
          ).bind(orderId, amt).first();
      if (existingOrder && existingOrder.payment_note) {
        return { paymentNote: existingOrder.payment_note, expiresAt, ttlMinutes, reused: true };
      }
    } catch {}
  }

  const lockedRows = [];
  const collect = (res) => {
    const arr = (res && res.results) || [];
    for (const r of arr) {
      if (r && r.payment_note) lockedRows.push(r);
    }
  };

  try {
    collect(
      await D.prepare(
        `SELECT payment_note, COALESCE(expires_at, datetime(created_at, '+${ttlMinutes} minutes')) AS exp FROM orders WHERE status = 'pending' AND total_vnd = ? AND payment_note IS NOT NULL AND payment_note != '' AND (${orderId ? "order_id != ? AND " : ""}((expires_at IS NOT NULL AND datetime(expires_at) > ${NOW}) OR (expires_at IS NULL AND datetime(created_at) >= datetime('now', '+7 hours', '-${ttlMinutes} minutes'))))`
      ).bind(...(orderId ? [amt, orderId] : [amt])).all()
    );
  } catch {}
  try {
    collect(
      await D.prepare(
        `SELECT payment_note, COALESCE(expires_at, datetime(created_at, '+${ttlMinutes} minutes')) AS exp FROM order_upgrades WHERE status = 'pending' AND upgrade_amount_vnd = ? AND payment_note IS NOT NULL AND payment_note != '' AND (${orderId ? "order_id != ? AND " : ""}((expires_at IS NOT NULL AND datetime(expires_at) > ${NOW}) OR (expires_at IS NULL AND datetime(created_at) >= datetime('now', '+7 hours', '-${ttlMinutes} minutes'))))`
      ).bind(...(orderId ? [amt, orderId] : [amt])).all()
    );
  } catch {}
  try {
    collect(
      await D.prepare(
        `SELECT payment_note, expires_at AS exp FROM payment_note_locks WHERE amount = ? AND datetime(expires_at) > ${NOW}${orderId ? " AND order_id != ?" : ""}`
      ).bind(...(orderId ? [amt, orderId] : [amt])).all()
    );
  } catch {}

  const usedSet = new Set(lockedRows.map((r) => normalizeText(r.payment_note)).filter(Boolean));
  const available = NEUTRAL_PAYMENT_NOTES.filter((phrase) => !usedSet.has(normalizeText(phrase)));
  let chosen = available[0];

  if (!chosen) {
    const earliestByNote = new Map();
    for (const r of lockedRows) {
      const norm = normalizeText(r.payment_note);
      if (!norm) continue;
      const prev = earliestByNote.get(norm);
      if (!prev || String(r.exp || "") < prev) earliestByNote.set(norm, String(r.exp || ""));
    }
    chosen = [...NEUTRAL_PAYMENT_NOTES].sort((a, b) => {
      const ta = earliestByNote.get(normalizeText(a)) || "";
      const tb = earliestByNote.get(normalizeText(b)) || "";
      return ta.localeCompare(tb);
    })[0] || NEUTRAL_PAYMENT_NOTES[0];
  }

  if (persistLock) {
    try {
      const upsertLock = (noteVal) => D.prepare(
        `INSERT INTO payment_note_locks (order_id, amount, payment_note, is_upgrade, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ${NOW})
         ON CONFLICT(order_id) DO UPDATE SET amount = excluded.amount, payment_note = excluded.payment_note, is_upgrade = excluded.is_upgrade, expires_at = excluded.expires_at`
      ).bind(orderId, amt, noteVal, isUpgrade ? 1 : 0, expiresAt).run();
      await upsertLock(chosen);

      // Chống trùng cụm khi nhiều request cùng mức tiền chạy đồng thời (SELECT trước INSERT không khóa)
      if (available.length > 1) {
        let hash = 0;
        for (let i = 0; i < orderId.length; i++) hash = (hash * 31 + orderId.charCodeAt(i)) >>> 0;
        for (let attempt = 0; attempt < 3; attempt++) {
          const dup = await D.prepare(
            `SELECT order_id FROM payment_note_locks WHERE amount = ? AND payment_note = ? AND order_id != ? AND datetime(expires_at) > ${NOW} ORDER BY id ASC LIMIT 1`
          ).bind(amt, chosen, orderId).first();
          if (!dup) break;
          const freshLocks = (await D.prepare(
            `SELECT payment_note FROM payment_note_locks WHERE amount = ? AND datetime(expires_at) > ${NOW}`
          ).bind(amt).all()).results || [];
          const freshUsed = new Set([
            ...usedSet,
            ...freshLocks.map((r) => normalizeText(r && r.payment_note)).filter(Boolean)
          ]);
          const remaining = NEUTRAL_PAYMENT_NOTES.filter((p) => !freshUsed.has(normalizeText(p)));
          if (!remaining.length) break;
          chosen = remaining[(hash + attempt) % remaining.length];
          await upsertLock(chosen);
        }
      }
    } catch {}
  }

  return { paymentNote: chosen, expiresAt, ttlMinutes, reused: false };
}

export async function sendTelegramAlert(env, payload = {}) {
  const token = (env && (env.TELEGRAM_BOT_TOKEN || env.TG_BOT_TOKEN)) || "";
  const chatId = (env && (env.TELEGRAM_CHAT_ID || env.TG_CHAT_ID)) || "";
  if (!token || !chatId) return { ok: false, skipped: true, reason: "missing_telegram_config" };

  const type = String(payload.type || "unmatched");
  const titleMap = {
    matched: "✅ <b>KHỚP CHUYỂN KHOẢN TỰ ĐỘNG</b>",
    single_fallback_matched: "⚡ <b>KHỚP FALLBACK (1 ĐƠN CHỜ DUY NHẤT)</b>",
    single_fallback_review: "🟡 <b>CÓ 1 ĐƠN CHỜ TRÙNG SỐ TIỀN — CẦN XÁC NHẬN</b>",
    multi_candidates: "🟠 <b>TRÙNG NHIỀU ĐƠN CHỜ — CẦN ADMIN DUYỆT TAY</b>",
    expired_candidates: "⏳ <b>TIỀN VỀ NHƯNG ĐƠN CHỜ ĐÃ HẾT HẠN</b>",
    unmatched: "❓ <b>TIỀN VỀ CHƯA KHỚP ĐƯỢC ĐƠN NÀO</b>"
  };

  const lines = [titleMap[type] || "🔔 <b>THÔNG BÁO GIAO DỊCH</b>"];
  lines.push(`• Số tiền: <b>${escHtml(fmtVndPlain(payload.amount))}</b>`);
  if (payload.senderName) lines.push(`• Người chuyển: <b>${escHtml(payload.senderName)}</b>`);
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
      const noteTxt = c.payment_note ? ` · CK: <code>${escHtml(c.payment_note)}</code>` : "";
      const emailTxt = c.email ? ` · ${escHtml(c.email)}` : "";
      lines.push(`${idx + 1}. <b>${escHtml(c.order_id)}</b>${noteTxt}${emailTxt}`);
    });
  } else if (payload.note && !payload.matchedOrderId) {
    lines.push(`• Ghi chú: ${escHtml(payload.note)}`);
  }

  const inlineKeyboard = [];
  if (payload.transactionId && !payload.matchedOrderId && cands.length) {
    for (const c of cands.slice(0, 5)) {
      if (!c.order_id) continue;
      const btnText = `✅ Duyệt ${c.order_id}${c.payment_note ? ` (${c.payment_note})` : ""}`;
      inlineKeyboard.push([
        { text: btnText.slice(0, 64), callback_data: `approve_tx:${payload.transactionId}:${c.order_id}` }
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

// ------------------------------------------------------------ helpers DB
async function insertTransaction(env, {
  orderId = null,
  amount,
  paymentMethod = "unknown",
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
/// giao dịch tiền vào trước, đơn tới sau
async function reconcileOrderAfterCreation(env, orderId, totalVnd, paymentNote = null) {
  const direct = await env.DB.prepare(`SELECT id FROM transactions WHERE status = 'unmatched' AND order_id = ? AND amount = ? ORDER BY id ASC LIMIT 1`).bind(orderId, totalVnd).first();
  if (direct) {
    const r = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = COALESCE((SELECT order_type FROM orders WHERE order_id = ?), 'new'), updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khớp tự động - tiền vào trước' WHERE id = ? AND status = 'unmatched'`).bind(orderId, direct.id).run();
    if (r.meta.changes > 0) {
      await markOrderSuccess(env, orderId, "Khớp tự động - tiền vào trước");
      try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(orderId).run(); } catch {}
      return {
        matched: true,
        transactionId: direct.id,
        matchedBy: "order_id_and_amount"
      };
    }
  }
  const cleanNote = normalizeText(paymentNote);
  if (cleanNote) {
    const unmatchedRecent = (await env.DB.prepare(
      `SELECT id, content, notification FROM transactions WHERE status = 'unmatched' AND amount = ? AND (order_id IS NULL OR order_id = '') AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes') ORDER BY id ASC LIMIT 20`
    ).bind(totalVnd).all()).results || [];
    for (const un of unmatchedRecent) {
      const cleanTx = normalizeText(un.content || un.notification);
      if (matchesPaymentNoteBoundary(cleanTx, cleanNote)) {
        const r = await env.DB.prepare(
          `UPDATE transactions SET order_id = ?, status = 'success', kind = COALESCE((SELECT order_type FROM orders WHERE order_id = ?), 'new'), updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ? AND status = 'unmatched'`
        ).bind(orderId, orderId, `Khớp tự động - tiền vào trước (${cleanNote})`, un.id).run();
        if (r.meta.changes > 0) {
          await markOrderSuccess(env, orderId, `Khớp tự động - tiền vào trước (${cleanNote})`);
          try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(orderId).run(); } catch {}
          return {
            matched: true,
            transactionId: un.id,
            matchedBy: "payment_note_early_transfer"
          };
        }
      }
    }
  }
  const pend = (await env.DB.prepare(`SELECT id, pkg_id FROM orders WHERE status = 'pending' AND total_vnd = ? AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes')`).bind(totalVnd).all()).results || [];
  if (pend.length === 1) {
    const un = await env.DB.prepare(`SELECT id, content FROM transactions WHERE status = 'unmatched' AND amount = ? AND (order_id IS NULL OR order_id = '') AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes') ORDER BY id ASC LIMIT 1`).bind(totalVnd).first();
    if (un) {
      const pkgInContent = extractPkgCodeFromContent(un.content);
      if (!pkgInContent || !pend[0].pkg_id || pkgInContent === normalizePkgCode(pend[0].pkg_id)) {
        const r = await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = COALESCE((SELECT order_type FROM orders WHERE order_id = ?), 'new'), updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khá»p tá»± Äá»ng - tiá»n vÃ o trÆ°á»c - khá»p duy nháº¥t theo sá» tiá»n trong 60 phÃºt' WHERE id = ? AND status = 'unmatched'`).bind(orderId, orderId, un.id).run();
        if (r.meta.changes > 0) {
          await markOrderSuccess(env, orderId, "Khá»p tá»± Äá»ng - khá»p duy nháº¥t theo sá» tiá»n");
          return {
            matched: true,
            transactionId: un.id,
            matchedBy: "unique_pending_order_and_amount"
          };
        }
      }
    }
  }
  return { matched: false };
}
async function upgradeSuccess(env, upgradeId, txId) {
  const r = await env.DB.prepare(`UPDATE order_upgrades SET status = 'success', transaction_id = ?, paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE id = ? AND status = 'pending'`).bind(txId, upgradeId).run();
  return r.meta.changes > 0;
}

// ------------------------------------------------------------ cáº¥p link: gá»i ÄÃºng worker cá»§a ÄÆ¡n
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
    // CHáº¶N Cá»¨NG (SPEC #1): chá» cho fulfillment náº¿u D1 ÄÃ£ xÃ¡c nháº­n order.status = 'success'
    // (tá»©c ÄÃ£ khá»p amountPaid === totalVnd qua cÃ¡c bÆ°á»c UPDATE ... WHERE status='pending'/'success' trÆ°á»c ÄÃ³).
    // KHÃNG bao giá» tin orderId truyá»n vÃ o mÃ  khÃ´ng tá»± kiá»m tra láº¡i tráº¡ng thÃ¡i tháº­t trong DB ngay táº¡i Äiá»m ná»i nÃ y.
    if (!r || r.status !== "success") {
      await logSys(env, "warn", "Cháº·n fulfillment - ÄÆ¡n chÆ°a xÃ¡c nháº­n thanh toÃ¡n há»£p lá» (unmatched/thiáº¿u tiá»n/khÃ´ng tá»n táº¡i)", oid, oid);
      continue;
    }
    const w = String(r.worker_url || cfg.WEBSITE_WORKER_URL || "").replace(/\/$/, "");
    if (!w) {
      await logSys(env, "error", "KhÃ´ng biáº¿t worker nÃ o cáº¥p link", oid, oid);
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
      await logSys(env, "warn", "Gá»i worker cáº¥p link lá»i", `${worker} Â· ${why}`, g.orderIds[0]);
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
    }
    catch (e) {
      await fail(String(e && e.message || e));
      continue;
    }
    if (!resp.ok) {
      await fail("HTTP " + resp.status);
      continue;
    }
    let data;
    try {
      data = await resp.json();
    } catch { await fail("pháº£n há»i khÃ´ng pháº£i JSON");
    continue;
    }
    const r = data.results || {}, done = new Set([...(r.fulfilled || []), ...(r.already_fulfilled || [])].map(normalizeOrderId));
    for (const oid of done) await setOrderFulfill(env, oid, "fulfilled");
    for (const oid of r.missing || []) await setOrderFulfill(env, normalizeOrderId(oid), "waiting_metadata");
    for (const oid of r.errors || []) await setOrderFulfill(env, normalizeOrderId(oid), "retry");
    for (const u of g.upgrades) await setUpgradeFulfill(env, u.id, done.has(normalizeOrderId(u.orderId)) ? "fulfilled" : (r.missing || []).includes(u.orderId) ? "waiting_metadata" : "retry");
    await logSys(env, (r.errors || []).length || (r.missing || []).length ? "warn" : "ok", "Cáº¥p link", `ok ${done.size} Â· thiáº¿u ${(r.missing || []).length} Â· lá»i ${(r.errors || []).length}`, g.orderIds[0]);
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
      await logSys(env, "error", "Lá»i triggerFulfillment ngáº§m", String(e && e.message || e), args.orderIds ? args.orderIds[0] : null);
    }
  })());
  return { triggered: true };
}

// ------------------------------------------------------------ tìm đơn qua Worker (/api/internal/order xác định bảng Supabase theo TEST_MODE_ACTIVE)
// v2 — 2026-11-06 22:00 (UTC+7) — Gọi qua Worker URL để Worker xác định đúng bảng ALL_ORDERS hoặc ALL_ORDERS_TEST theo TEST_MODE_ACTIVE
async function fetchOrderFromSource(env, cfg, orderId) {
  for (const w of cfg.WORKER_URLS) {
    try {
      const r = await fetch(`${w}/api/internal/order?id=${encodeURIComponent(orderId)}`, { headers: { Authorization: `Bearer ${cfg.WEB_API_SECRET2}` } });
      if (r.ok) {
        const j = await r.json();
        if (j && j.order) return { ...j.order, worker_url: j.order.workerUrl || w };
      }
    } catch (e) {
      console.warn("[payment-webhook] fetchOrderFromSource:", e && e.message || e);
    }
  }
  return null;
}

// D1 chưa có đơn nhưng Supabase có: nhận về ĐÚNG trạng thái đơn và đồng bộ đầy đủ metadata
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

export async function matchWebhookTransaction(env, cfg, ctx, payload = {}) {
  const rawNotification = String(payload.notification || "").trim();
  const parsed = rawNotification ? parseBankNotification(rawNotification) : { amount: null, content: null, orderId: null, senderName: null, raw: "" };
  const rawAmt = payload.transferAmount ?? payload.amount ?? parsed.amount;
  const transferAmount = typeof rawAmt === "number" ? Math.round(rawAmt) : parseAmount(String(rawAmt || ""));
  const content = String(payload.content ?? payload.description ?? parsed.content ?? rawNotification ?? "").trim();
  const notification = rawNotification || content;
  if (!notification) return { ok: false, statusCode: 400, error: "Missing notification/content" };
  if (!Number.isSafeInteger(transferAmount) || transferAmount <= 0) {
    return { ok: false, statusCode: 400, error: "Amount not found or invalid" };
  }

  const paymentMethod = String(payload.paymentMethod || payload.gateway || "MBBank").trim();
  const senderName = String(payload.senderName ?? payload.accountName ?? payload.sender ?? parsed.senderName ?? "").trim() || null;
  const rawExtId = payload.transactionId ?? payload.externalTxId ?? payload.referenceCode ?? payload.refId ?? (payload.id !== undefined ? payload.id : "");
  const externalTxId = String(rawExtId || "").trim() || null;

  const dispatchAlert = async (alertPayload) => {
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(sendTelegramAlert(env, alertPayload));
    } else {
      await sendTelegramAlert(env, alertPayload);
    }
  };

  // Chống race-condition & lặp webhook bằng external_tx_id (idempotency)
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

  //Bước 1: Chuẩn hóa nội dung chuyển khoản
  const cleanContent = normalizeText(content || notification);
  const parsedOrderId = parsed.orderId || (() => {
    const m = cleanContent.toUpperCase().replace(/\s+/g, "").match(/(DH[A-Z0-9]{10})/);
    return m ? normalizeOrderId(m[1]) : null;
  })();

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

  await logSys(env, "info", "Nhận biến động số dư", `+${transferAmount} · ${cleanContent || "trống"}`, externalTxId || parsedOrderId);

  if (!externalTxId && notification) {
    const dup = await env.DB.prepare(`SELECT id FROM transactions WHERE notification = ? AND id != ? LIMIT 1`).bind(notification, txId).first();
    if (dup) {
      await updateTx(env, txId, "duplicate_payment", "Trùng thông báo từ webhook/app điện thoại");
      return { ok: true, status: "duplicate_payment", duplicate: true, transactionId: txId };
    }
  }

  // Bước 2: Lọc ứng viên PENDING chưa hết hạn & đúng số tiền (cả đơn mới/gia hạn + nâng gói)
  const pendingOrders = (await env.DB.prepare(
    `SELECT order_id, total_vnd, pkg_id, email, order_type, payment_note, expires_at, created_at FROM orders WHERE status = 'pending' AND total_vnd = ? AND ((expires_at IS NOT NULL AND datetime(expires_at) > ${NOW}) OR (expires_at IS NULL AND datetime(created_at) >= datetime('now', '+7 hours', '-60 minutes'))) ORDER BY id ASC`
  ).bind(transferAmount).all()).results || [];

  const pendingUpgrades = (await env.DB.prepare(
    `SELECT u.id AS upgrade_id, u.order_id, u.upgrade_amount_vnd AS total_vnd, u.target_package_id AS pkg_id, u.payment_note, u.expires_at, u.created_at, o.email FROM order_upgrades u LEFT JOIN orders o ON o.order_id = u.order_id WHERE u.status = 'pending' AND u.upgrade_amount_vnd = ? AND ((u.expires_at IS NOT NULL AND datetime(u.expires_at) > ${NOW}) OR (u.expires_at IS NULL AND datetime(u.created_at) >= datetime('now', '+7 hours', '-60 minutes'))) ORDER BY u.id ASC`
  ).bind(transferAmount).all()).results || [];

  const candidates = [
    ...pendingOrders.map((o) => ({ ...o, isUpgrade: false })),
    ...pendingUpgrades.map((u) => ({ ...u, isUpgrade: true }))
  ];

  // Bước 3: Khớp ưu tiên độ dài payment_note giảm dần + ranh giới từ độc lập
  const noteSorted = candidates
    .filter((c) => normalizeText(c.payment_note).length > 0)
    .sort((a, b) => normalizeText(b.payment_note).length - normalizeText(a.payment_note).length);

  for (const cand of noteSorted) {
    if (!matchesPaymentNoteBoundary(cleanContent, cand.payment_note)) continue;

    if (cand.isUpgrade) {
      const okUp = await upgradeSuccess(env, cand.upgrade_id, txId);
      if (!okUp) {
        await updateTx(env, txId, "already_processed", "Yêu cầu nâng gói vừa được xử lý trước đó");
        return { ok: true, status: "already_processed", transactionId: txId };
      }
      await updateTx(env, txId, "success", `Khớp tự động nâng gói theo nội dung CK (${cand.payment_note})`, cand.order_id, "upgrade");
      try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(cand.order_id).run(); } catch {}
      await logSys(env, "ok", "Khớp nâng gói (ND trung tính)", `${cand.order_id} · ${transferAmount} · ${cand.payment_note}`, cand.order_id);
      await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [cand.order_id], upgradeIds: [cand.upgrade_id] });
      await dispatchAlert({
        type: "matched",
        amount: transferAmount,
        senderName,
        content,
        transactionId: txId,
        matchedOrderId: cand.order_id,
        note: cand.payment_note
      });
      return {
        ok: true,
        status: "upgrade_success",
        matchedBy: "payment_note",
        paymentNote: cand.payment_note,
        transactionId: txId,
        orderId: cand.order_id,
        amount: transferAmount
      };
    }

    const ur = await env.DB.prepare(
      `UPDATE orders SET status = 'success', paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE order_id = ? AND status = 'pending'`
    ).bind(cand.order_id).run();
    if (ur.meta.changes === 0) {
      await updateTx(env, txId, "already_processed", "Đơn vừa được xử lý trước đó");
      return { ok: true, status: "already_processed", transactionId: txId };
    }
    const kind = cand.order_type === "renew" ? "renew" : "new";
    await updateTx(env, txId, "success", `Khớp tự động theo nội dung CK (${cand.payment_note})`, cand.order_id, kind);
    try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(cand.order_id).run(); } catch {}
    await logSys(env, "ok", "Khớp thanh toán (ND trung tính)", `${cand.order_id} · ${transferAmount} · ${cand.payment_note}`, cand.order_id);
    await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [cand.order_id] });
    await dispatchAlert({
      type: "matched",
      amount: transferAmount,
      senderName,
      content,
      transactionId: txId,
      matchedOrderId: cand.order_id,
      note: cand.payment_note
    });
    return {
      ok: true,
      status: "success",
      matchedBy: "payment_note",
      paymentNote: cand.payment_note,
      transactionId: txId,
      orderId: cand.order_id,
      amount: transferAmount
    };
  }

  // Kiểm tra trường hợp khách chuyển tiền sau khi mở QR nhưng chưa kịp bấm "Tôi đã chuyển khoản"
  try {
    const activeLocks = (await env.DB.prepare(
      `SELECT order_id, payment_note FROM payment_note_locks WHERE amount = ? AND datetime(expires_at) > ${NOW}`
    ).bind(transferAmount).all()).results || [];
    activeLocks.sort((a, b) => normalizeText(b.payment_note).length - normalizeText(a.payment_note).length);
    const hitLock = activeLocks.find((l) => matchesPaymentNoteBoundary(cleanContent, l.payment_note));
    if (hitLock) {
      await updateTx(env, txId, "unmatched", `Tiền vào trước khi khách bấm xác nhận đơn (ND: ${hitLock.payment_note})`, hitLock.order_id);
      return {
        ok: true,
        status: "unmatched",
        reason: "awaiting_order_confirm",
        transactionId: txId,
        orderId: hitLock.order_id,
        paymentNote: hitLock.payment_note,
        amount: transferAmount
      };
    }
  } catch {}

  // Tương thích ngược nếu giao dịch vẫn mang mã DH...
  if (parsedOrderId) {
    let order = await getOrder(env, parsedOrderId);
    if (!order && cfg && Array.isArray(cfg.WORKER_URLS) && cfg.WORKER_URLS.length) {
      const ko = await fetchOrderFromSource(env, cfg, parsedOrderId);
      if (ko) order = await adoptOrderFromSource(env, ko, parsedOrderId, transferAmount);
    }
    if (!order) {
      await updateTx(env, txId, "unmatched", "Chưa có mã đơn - chờ đơn tới rồi tự khớp", parsedOrderId);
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
          return { ok: true, status: "upgrade_amount_mismatch", transactionId: txId, expected: exp, received: transferAmount };
        }
        await updateTx(env, txId, "success", "Khớp thanh toán nâng gói", parsedOrderId, "upgrade");
        if (!(await upgradeSuccess(env, up.id, txId))) {
          await updateTx(env, txId, "already_processed", "Upgrade đã được xử lý");
          return { ok: true, status: "already_processed", transactionId: txId };
        }
        await logSys(env, "ok", "Khớp nâng gói", `${parsedOrderId} · ${transferAmount}`, parsedOrderId);
        await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [parsedOrderId], upgradeIds: [up.id] });
        return { ok: true, status: "upgrade_success", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
      }
      await updateTx(env, txId, "unmatched", "Đơn đã thanh toán từ trước (chờ yêu cầu nâng gói nếu có)", parsedOrderId, "upgrade");
      return { ok: true, status: "unmatched", reason: "possible_upgrade", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
    }
    if (order.status === "failed") {
      await updateTx(env, txId, "invalid_order_status", "Đơn hàng đã bị từ chối", parsedOrderId);
      return { ok: true, status: "invalid_order_status", transactionId: txId };
    }
    if (transferAmount !== Number(order.total_vnd)) {
      const isUnder = transferAmount < Number(order.total_vnd);
      const note = isUnder ? `Thiếu tiền (Đơn: ${order.total_vnd}, Nhận: ${transferAmount})` : `Thừa tiền (Đơn: ${order.total_vnd}, Nhận: ${transferAmount}, Thừa: ${transferAmount - Number(order.total_vnd)})`;
      await updateTx(env, txId, "amount_mismatch", note, parsedOrderId);
      return { ok: true, status: "amount_mismatch", transactionId: txId, expected: Number(order.total_vnd), received: transferAmount, substatus: isUnder ? "underpaid" : "overpaid" };
    }
    await updateTx(env, txId, "success", "Khớp thanh toán thành công (mã đơn)", parsedOrderId, order.order_type === "renew" ? "renew" : "new");
    const ur = await env.DB.prepare(`UPDATE orders SET status = 'success', paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE order_id = ? AND status = 'pending'`).bind(parsedOrderId).run();
    if (ur.meta.changes === 0) {
      await updateTx(env, txId, "already_processed", "Đơn vừa được xử lý trước đó");
      return { ok: true, status: "already_processed", transactionId: txId };
    }
    await logSys(env, "ok", "Khớp thanh toán", `${parsedOrderId} · ${transferAmount}`, parsedOrderId);
    await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [parsedOrderId] });
    return { ok: true, status: "success", matchedBy: "order_id", transactionId: txId, orderId: parsedOrderId, amount: transferAmount };
  }

  // Bước 4: Xử lý ngoại lệ Fallback (khách tự xóa hoặc sửa nội dung CK)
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
        try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(single.order_id).run(); } catch {}
        await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [single.order_id], upgradeIds: [single.upgrade_id] });
        await dispatchAlert({ type: "single_fallback_matched", amount: transferAmount, senderName, content, transactionId: txId, matchedOrderId: single.order_id, note: single.payment_note });
        return { ok: true, status: "upgrade_success", matchedBy: "single_pending_fallback", transactionId: txId, orderId: single.order_id, amount: transferAmount };
      }
      const ur = await env.DB.prepare(`UPDATE orders SET status = 'success', paid_at = ${NOW}, fulfillment_status = 'pending', fulfill_at = ${NOW}, fulfill_tries = 0 WHERE order_id = ? AND status = 'pending'`).bind(single.order_id).run();
      if (ur.meta.changes === 0) {
        await updateTx(env, txId, "already_processed", "Đơn vừa được xử lý trước đó");
        return { ok: true, status: "already_processed", transactionId: txId };
      }
      await updateTx(env, txId, "success", "Khớp Fallback tự động (1 đơn duy nhất đúng số tiền)", single.order_id, single.order_type === "renew" ? "renew" : "new");
      try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(single.order_id).run(); } catch {}
      await logSys(env, "ok", "Khớp Fallback", `${single.order_id} · ${transferAmount}`, single.order_id);
      await notifyFulfillmentReady(env, cfg, ctx, { orderIds: [single.order_id] });
      await dispatchAlert({ type: "single_fallback_matched", amount: transferAmount, senderName, content, transactionId: txId, matchedOrderId: single.order_id, note: single.payment_note });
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
    `SELECT order_id, total_vnd, email, payment_note, created_at FROM orders WHERE status = 'pending' AND total_vnd = ? ORDER BY id DESC LIMIT 5`
  ).bind(transferAmount).all()).results || [];
  if (olderRows.length) {
    await updateTx(env, txId, "review_required", "Có đơn chờ cùng số tiền nhưng đã hết hiệu lực QR — cần Admin kiểm tra");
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

  await updateTx(env, txId, "unmatched", "Không có đơn chờ nào khớp nội dung hoặc số tiền");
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

export default {
  async fetch(request, env, ctx) {
    env.DB = env.DB || env["payment-db"] || env.payment_db || env.DATABASE || env.d1 || env.PAYMENT_DB || env.DB_PAYMENT || env.database;
    const url = new URL(request.url), CONFIG = getConfig(env), m = request.method, p = url.pathname;
    if (m === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (m === "GET" && p === "/") return new Response("PAYMENT WEBHOOK ONLINE - HANOI UTC+7", {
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
      return json({
        ok: false,
        error: "Schema init failed",
        details: String(e && e.message || e)
      }, 500);
    }

    const A = () => authed(request, CONFIG.WEB_API_SECRET) || authed(request, CONFIG.WEB_API_SECRET2) || (CONFIG.D1_SECRET && authed(request, CONFIG.D1_SECRET));
    const A2 = () => authed(request, CONFIG.WEB_API_SECRET2) || A();
    const body = async () => {
      try {
        return await request.json();
      } catch { return null;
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
      if (!authed(request, CONFIG.MB_WEBHOOK_SECRET)) return json({ ok: false, error: "Unauthorized" }, 401);
      return json({
        ok: true,
        message: "Authenticated POST received",
        received: await body()
      });
    }

    // ---- POST /api/payment_notes/allocate : Cấp phát nội dung chuyển khoản trung tính (giữ 20 phút theo từng mức tiền)
    if (m === "POST" && p === "/api/payment_notes/allocate") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body();
      if (!b) return json({ ok: false, error: "Invalid JSON" }, 400);
      const amount = Number(b.amount || b.totalVnd);
      if (!Number.isSafeInteger(amount) || amount <= 0) return json({ ok: false, error: "Invalid amount" }, 400);
      const orderId = b.orderId ? normalizeOrderId(b.orderId) : "";
      if (orderId && !isValidOrderId(orderId)) return json({ ok: false, error: "Invalid orderId format" }, 400);
      const alloc = await allocatePaymentNote(env.DB, amount, {
        orderId: orderId || null,
        isUpgrade: !!b.isUpgrade,
        persistLock: !!orderId,
        ttlMinutes: Number(b.ttlMinutes) || PAYMENT_NOTE_TTL_MINUTES
      });
      return json({ ok: true, ...alloc });
    }

    // ---- POST /api/orders : worker website ÄÄng kÃ½ ÄÆ¡n (idempotent & lÆ°u mÃ£ gÃ³i)
    if (m === "POST" && p === "/api/orders") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body();
      if (!b) return json({ ok: false, error: "Invalid JSON" }, 400);
      const orderId = normalizeOrderId(b.orderId), totalVnd = Number(b.totalVnd);
      const email = b.email || null, targetWeb = b.targetWeb || null, workerUrl = String(b.workerUrl || "").replace(/\/$/, "") || null, orderType = b.orderType === "renew" ? "renew" : "new";
      const pkgId = b.pkgId || b.pkg_id || null;
      const ttlMinutes = Math.max(1, Math.min(180, Number(b.ttlMinutes) || PAYMENT_NOTE_TTL_MINUTES));
      const reqPayNote = String(b.paymentNote || b.payment_note || "").trim();
      const reqExpiresAt = String(b.expiresAt || b.expires_at || "").trim();
      if (!isValidOrderId(orderId)) return json({ ok: false, error: "Invalid orderId format" }, 400);
      if (!Number.isSafeInteger(totalVnd) || totalVnd <= 0) return json({ ok: false, error: "Invalid totalVnd" }, 400);
      const ex = await getOrder(env, orderId);
      if (ex) {
        const exNote = ex.payment_note || reqPayNote || null;
        const exExp = ex.expires_at || reqExpiresAt || formatSqlDatetimeOffsetMinutes(ttlMinutes);
        await env.DB.prepare(`UPDATE orders SET email = COALESCE(email, ?), target_web = COALESCE(target_web, ?), worker_url = COALESCE(?, worker_url), pkg_id = COALESCE(pkg_id, ?), payment_note = COALESCE(payment_note, ?), expires_at = COALESCE(expires_at, ?) WHERE order_id = ?`).bind(email, targetWeb, workerUrl, pkgId, exNote, exExp, orderId).run();
        if (ex.status === "pending") {
          const rc = await reconcileOrderAfterCreation(env, orderId, Number(ex.total_vnd), exNote);
          if (rc.matched) {
            await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
            return json({
              ok: true,
              status: "reconciled",
              orderId,
              paymentNote: exNote,
              expiresAt: exExp,
              transactionId: rc.transactionId
            });
          }
        }
        return json({ ok: true, status: "exists", order: ex, paymentNote: ex.payment_note || exNote, expiresAt: ex.expires_at || exExp });
      }
      const alloc = reqPayNote
        ? { paymentNote: reqPayNote, expiresAt: reqExpiresAt || formatSqlDatetimeOffsetMinutes(ttlMinutes) }
        : await allocatePaymentNote(env.DB, totalVnd, { orderId, ttlMinutes });
      await env.DB.prepare(`INSERT INTO orders (order_id, total_vnd, status, created_at, fulfillment_status, email, target_web, worker_url, order_type, pkg_id, payment_note, expires_at) VALUES (?, ?, 'pending', ${NOW}, 'pending', ?, ?, ?, ?, ?, ?, ?)`).bind(orderId, totalVnd, email, targetWeb, workerUrl, orderType, pkgId, alloc.paymentNote, alloc.expiresAt).run();
      try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(orderId).run(); } catch {}
      const rc = await reconcileOrderAfterCreation(env, orderId, totalVnd, alloc.paymentNote);
      await logSys(env, "info", "Nháº­n ÄÆ¡n tá»« website", `${orderId} Â· ${totalVnd}${pkgId ? " Â· " + pkgId : ""}`, orderId);
      if (rc.matched) {
        await logSys(env, "ok", "Khá»p tá»± Äá»ng (tiá»n vÃ o trÆ°á»c)", orderId, orderId);
        await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
      }
      return json({
        ok: true,
        status: "created",
        orderId,
        orderStatus: rc.matched ? "success" : "pending",
        paymentNote: alloc.paymentNote,
        expiresAt: alloc.expiresAt,
        transactionId: rc.transactionId || null
      });
    }

    // ---- POST /api/upgrades : worker ÄÄng kÃ½ nÃ¢ng gÃ³i (hoÃ n toÃ n Äá»ng, khÃ´ng báº£ng giÃ¡ fix cá»©ng)
    if (m === "POST" && p === "/api/upgrades") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body();
      if (!b) return json({ ok: false, error: "Invalid JSON" }, 400);
      const orderId = normalizeOrderId(b.orderId), targetPackageId = String(b.targetPackageId || b.targetPkgId || "").trim(), amount = Number(b.amount);
      if (!isValidOrderId(orderId)) return json({ ok: false, error: "Invalid orderId format" }, 400);
      if (!targetPackageId) return json({ ok: false, error: "Missing targetPackageId" }, 400);
      if (!Number.isSafeInteger(amount) || amount <= 0) return json({ ok: false, error: "Invalid amount" }, 400);
      let order = await getOrder(env, orderId);
      if (!order && b.baseOrder) {
        const bo = b.baseOrder;
        await env.DB.prepare(`INSERT OR IGNORE INTO orders (order_id, total_vnd, status, created_at, paid_at, fulfillment_status, email, target_web, worker_url, order_type, pkg_id) VALUES (?, ?, 'success', ${NOW}, ${NOW}, 'fulfilled', ?, ?, ?, ?, ?)`).bind(orderId, Math.max(1, Number(bo.totalVnd) || 1), bo.email || null, bo.targetWeb || null, String(bo.workerUrl || "").replace(/\/$/, "") || null, bo.orderType === "renew" ? "renew" : "new", bo.pkgId || null).run();
        order = await getOrder(env, orderId);
      }
      if (!order) return json({
        ok: false,
        error: "Order not found in D1 (chÆ°a ÄÄng kÃ½)",
        orderId
      }, 404);
      if (order.status !== "success") return json({
        ok: false,
        error: "Order is not eligible for upgrade",
        currentOrderStatus: order.status
      }, 409);
      const pend = await pendingUpgradeOf(env, orderId);
      if (pend) return json({ ok: true, status: "upgrade_already_pending", upgrade: pend, paymentNote: pend.payment_note || null, expiresAt: pend.expires_at || null });
      const ttlMinutes = Math.max(1, Math.min(180, Number(b.ttlMinutes) || PAYMENT_NOTE_TTL_MINUTES));
      const reqPayNote = String(b.paymentNote || b.payment_note || "").trim();
      const reqExpiresAt = String(b.expiresAt || b.expires_at || "").trim();
      const alloc = reqPayNote
        ? { paymentNote: reqPayNote, expiresAt: reqExpiresAt || formatSqlDatetimeOffsetMinutes(ttlMinutes) }
        : await allocatePaymentNote(env.DB, amount, { orderId, isUpgrade: true, ttlMinutes });
      const r = await env.DB.prepare(`INSERT INTO order_upgrades (order_id, from_price_vnd, target_package_id, target_price_vnd, upgrade_amount_vnd, status, created_at, fulfillment_status, payment_note, expires_at) VALUES (?, ?, ?, 0, ?, 'pending', ${NOW}, 'pending', ?, ?)`).bind(orderId, Number(order.total_vnd), targetPackageId, amount, alloc.paymentNote, alloc.expiresAt).run();
      try { await env.DB.prepare(`DELETE FROM payment_note_locks WHERE order_id = ?`).bind(orderId).run(); } catch {}
      const upgradeId = r.meta.last_row_id;
      await logSys(env, "info", "Nháº­n yÃªu cáº§u nÃ¢ng gÃ³i", `${orderId} â ${targetPackageId} Â· ${amount}`, orderId);
      const early = await env.DB.prepare(`SELECT id FROM transactions WHERE order_id = ? AND status = 'unmatched' AND amount = ? ORDER BY id ASC LIMIT 1`).bind(orderId, amount).first();
      if (early) {
        const tr = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khá»p tá»± Äá»ng - tiá»n nÃ¢ng gÃ³i vÃ o trÆ°á»c' WHERE id = ? AND status = 'unmatched'`).bind(early.id).run();
        if (tr.meta.changes > 0 && (await upgradeSuccess(env, upgradeId, early.id))) {
          await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId], upgradeIds: [upgradeId] });
          return json({ ok: true, status: "upgrade_success", upgradeId, orderId });
        }
      }
      return json({
        ok: true,
        status: "upgrade_pending",
        upgradeId,
        orderId,
        upgradeAmountVnd: amount,
        paymentNote: alloc.paymentNote,
        expiresAt: alloc.expiresAt
      });
    }
    if (m === "POST" && p === "/api/admin/upgrades/resolve") { // admin xá»­ lÃ½ tay: success | cancelled
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = (await body()) || {}, st = b.status === "success" ? "success" : "cancelled";
      await env.DB.prepare(`UPDATE order_upgrades SET status = ?, paid_at = ${NOW}, fulfillment_status = 'fulfilled', review_note = 'Admin xá»­ lÃ½ tay' WHERE order_id = ? AND status = 'pending'`).bind(st, normalizeOrderId(b.orderId)).run();
      await logSys(env, "info", "Admin xá»­ lÃ½ nÃ¢ng gÃ³i", `${b.orderId} â ${st}`, b.orderId);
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

    // ---- GET /api/admin/transactions (1 cÃ¢u JOIN, há» trá»£ updated_since Äá» admin tháº¥y dÃ²ng cÅ© Äá»i tráº¡ng thÃ¡i)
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
      }
      else if (afterId) {
        cond.push(`t.id > ?`);
        prm.push(afterId);
        order = "t.id ASC";
      }
      else if (beforeId) {
        cond.push(`t.id < ?`);
        prm.push(beforeId);
      }
      const sql = `SELECT t.*, o.email AS o_email, o.target_web AS o_target_web, o.status AS o_status, o.total_vnd AS o_total, o.created_at AS o_created_at, o.fulfillment_status AS o_fulfill, o.order_type AS o_type, o.worker_url AS o_worker_url, o.payment_note AS o_payment_note FROM transactions t LEFT JOIN orders o ON t.order_id = o.order_id ${cond.length ? "WHERE " + cond.join(" AND ") : ""} ORDER BY ${order} LIMIT ?`;
      let rows = [];
      try {
        rows = (await env.DB.prepare(sql).bind(...prm, limit).all()).results || [];
      } catch (err) {
        const fallbackSql = `SELECT t.* FROM transactions t ${cond.length ? "WHERE " + cond.join(" AND ") : ""} ORDER BY ${order} LIMIT ?`;
        rows = (await env.DB.prepare(fallbackSql).bind(...prm, limit).all()).results || [];
      }
      const list = [];
      for (const r of rows) {
        let candidateOrders = [];
        if (r.status === "review_required" || r.status === "success_review") {
          try {
            // Tối ưu hóa: Dùng phép so khớp chính xác để tận dụng index idx_orders_pending_amt, giới hạn 5 ứng viên gần nhất
            candidateOrders = (await env.DB.prepare(`SELECT order_id, total_vnd, status, payment_note, created_at FROM orders WHERE status = 'pending' AND total_vnd = ? ORDER BY id DESC LIMIT 5`).bind(r.amount).all()).results || [];
          } catch (e) {
            console.warn("[payment-webhook] candidateOrders query:", e && e.message || e);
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
            worker_url: r.o_worker_url,
            payment_note: r.o_payment_note || null
          } : null
        });
      }
      return json({
        ok: true,
        count: list.length,
        transactions: list,
        serverTime: new Date().toISOString()
      });
    }
    if (m === "GET" && p === "/api/admin/logs") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const rows = (await env.DB.prepare(`SELECT * FROM sys_logs ORDER BY id DESC LIMIT ?`).bind(Math.min(Number(url.searchParams.get("limit")) || 100, 300)).all()).results || [];
      return json({ ok: true, logs: rows });
    }

    // ---- fulfill helpers (giá»¯ tÆ°Æ¡ng thÃ­ch)
    if (m === "GET" && p === "/api/admin/ready_to_fulfill") {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const o = await env.DB.prepare(`SELECT order_id, total_vnd, status, paid_at, fulfillment_status, worker_url FROM orders WHERE status = 'success' AND (fulfillment_status IS NULL OR fulfillment_status != 'fulfilled') ORDER BY paid_at ASC`).all();
      const u = await env.DB.prepare(`SELECT id, order_id, status, fulfillment_status FROM order_upgrades WHERE status = 'success' AND (fulfillment_status IS NULL OR fulfillment_status != 'fulfilled')`).all();
      return json({
        ok: true,
        newOrders: o.results || [],
        upgrades: u.results || []
      });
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
      // Chỉ xóa toàn bộ bảng transactions phục vụ đối soát, tuyệt đối không chạm vào bảng orders
      const r = await env.DB.prepare(`DELETE FROM transactions`).run();
      await logSys(env, "warn", "Admin làm sạch giao dịch D1", `Đã xóa sạch ${r.meta.changes} dòng giao dịch`);
      return json({ ok: true, deleted: r.meta.changes });
    }
    if (m === "POST" && p === "/api/admin/transactions/delete_batch") {
      if (!authed(request, CONFIG.ADMIN_DELETE_SECRET)) return json({ ok: false, error: "Unauthorized" }, 401);
      const b = await body(), ids = (b && b.ids) || [];
      if (!Array.isArray(ids) || !ids.length || ids.length > 500) return json({ ok: false, error: "ids pháº£i lÃ  máº£ng 1-500 pháº§n tá»­" }, 400);
      const valid = ids.map(Number).filter((x) => Number.isSafeInteger(x) && x > 0);
      if (!valid.length) return json({ ok: false, error: "KhÃ´ng cÃ³ ID há»£p lá»" }, 400);
      const r = await env.DB.prepare(`DELETE FROM transactions WHERE id IN (${valid.map(() => "?").join(",")}) AND (order_id IS NULL OR order_id = '') AND datetime(created_at) <= datetime('now', '+7 hours', '-24 hours')`).bind(...valid).run();
      return json({
        ok: true,
        requested: valid.length,
        deleted: r.meta.changes,
        blocked: valid.length - r.meta.changes
      });
    }
    if (m === "POST" && p === "/api/internal/fulfillment_callback") { // giá»¯ Äá» tÆ°Æ¡ng thÃ­ch, D1 tá»± cáº­p nháº­t tráº¡ng thÃ¡i rá»i
      if (!A2()) return json({ ok: false, error: "Unauthorized" }, 401);
      return json({ ok: true });
    }

    // ---- POST /api/mbbank & POST /api/webhook/bank (MacroDroid / SePay / VietQR Webhook)
    if (m === "POST" && (p === "/api/mbbank" || p === "/api/webhook/bank")) {
      if (!CONFIG.MB_WEBHOOK_SECRET) return json({
        ok: false,
        error: "Thiếu biến môi trường MB_WEBHOOK_SECRET trong payment-webhook worker"
      }, 500);
      const b = await body();
      if (!authed(request, CONFIG.MB_WEBHOOK_SECRET, b, url)) return json({ ok: false, error: "Unauthorized" }, 401);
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
        if (hdr !== env.TELEGRAM_WEBHOOK_SECRET) return json({ ok: false, error: "Unauthorized" }, 401);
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
        try { await env.DB.prepare("DELETE FROM payment_note_locks WHERE order_id = ?").bind(orderId).run(); } catch {}
        await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId], upgradeIds: [up.id] });
        await answerCb(`Đã duyệt nâng gói cho ${orderId}`);
        return json({ ok: true, status: "approved_upgrade", transactionId: rid, orderId });
      }
      await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = ?, updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, order.order_type === "renew" ? "renew" : "new", note, rid).run();
      await markOrderSuccess(env, orderId, note);
      try { await env.DB.prepare("DELETE FROM payment_note_locks WHERE order_id = ?").bind(orderId).run(); } catch {}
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
      if (!tx) return json({ ok: false, error: "KhÃ´ng tÃ¬m tháº¥y giao dá»ch" }, 404);
      const orderId = normalizeOrderId(b.orderId || tx.order_id || "");
      if (!isValidOrderId(orderId)) return json({ ok: false, error: "MÃ£ ÄÆ¡n pháº£i dáº¡ng DH + 10 kÃ½ tá»±" }, 400);
      const note = String(b.note || "ÄÆ°á»£c Duyá»t Ãp bá»i Admin").trim();
      let order = await getOrder(env, orderId);
      if (!order) {
        await env.DB.prepare(`INSERT INTO orders (order_id, total_vnd, status, created_at, fulfillment_status, worker_url, order_type) VALUES (?, ?, 'pending', ${NOW}, 'pending', ?, 'new')`).bind(orderId, Number(tx.amount), CONFIG.WEBSITE_WORKER_URL || null).run();
        order = await getOrder(env, orderId);
      }
      const up = order.status === "success" ? await pendingUpgradeOf(env, orderId) : null;
      if (up) {
        await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, note, rid).run();
        await upgradeSuccess(env, up.id, rid);
        await logSys(env, "ok", "Admin Ã©p khá»p nÃ¢ng gÃ³i", `#${rid} â ${orderId}`, orderId);
        await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId], upgradeIds: [up.id] });
        return json({ ok: true, status: "approved_upgrade", orderId });
      }
      await env.DB.prepare(`UPDATE transactions SET order_id = ?, status = 'success', kind = ?, updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(orderId, order.order_type === "renew" ? "renew" : "new", note, rid).run();
      await markOrderSuccess(env, orderId, note);
      await logSys(env, "ok", "Admin Ã©p khá»p", `#${rid} â ${orderId}`, orderId);
      await notifyFulfillmentReady(env, CONFIG, ctx, { orderIds: [orderId] });
      return json({ ok: true, status: "approved", transactionId: rid, orderId });
    }
    mt = p.match(/^\/api\/admin\/reviews\/(\d+)\/reject$/);
    if (m === "POST" && mt) {
      if (!A()) return json({ ok: false, error: "Unauthorized" }, 401);
      const rid = Number(mt[1]), b = (await body()) || {}, note = String(b.note || "Bá» Ãp Tá»« Chá»i bá»i Admin").trim();
      const tx = await env.DB.prepare(`SELECT * FROM transactions WHERE id = ?`).bind(rid).first();
      if (!tx) return json({ ok: false, error: "KhÃ´ng tÃ¬m tháº¥y giao dá»ch" }, 404);
      await env.DB.prepare(`UPDATE transactions SET status = 'rejected', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = ? WHERE id = ?`).bind(note, rid).run();
      if (tx.order_id) await env.DB.prepare(`UPDATE orders SET status = 'failed', reviewed_at = ${NOW}, review_note = ? WHERE order_id = ? AND status = 'pending'`).bind(note, normalizeOrderId(tx.order_id)).run();
      await logSys(env, "warn", "Admin tá»« chá»i giao dá»ch", `#${rid}`, tx.order_id);
      return json({ ok: true, status: "rejected", transactionId: rid });
    }

    return json({ ok: false, error: "Not found", path: p }, 404);
  },
  // Cron má»i 2 phÃºt: khá»p láº¡i giao dá»ch unmatched + thá»­ láº¡i cáº¥p link (Tá»i Æ°u CPU cá»±c tháº¥p)
  async scheduled(event, env, ctx) {
    env.DB = env.DB || env["payment-db"] || env.payment_db;
    const CONFIG = getConfig(env);
    if (!env.DB || (!CONFIG.WEB_API_SECRET2 && !CONFIG.D1_SECRET && !CONFIG.WEB_API_SECRET)) return;
    let matched = 0, retried = 0;

    // 0. Phục hồi metadata đơn hàng từ Supabase cho các giao dịch unmatched chưa có bản ghi trong D1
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
          await logSys(env, "ok", "Cron phục hồi đơn D1 từ Supabase", ot.order_id, ot.order_id);
        }
      } catch (e) {
        console.warn("[payment-webhook] orphanTx adopt:", ot.order_id, e && e.message || e);
      }
    }
    // 1. Khớp tự động đơn pending bằng 1 câu INNER JOIN duy nhất (không lặp SELECT)
    const matchedPending = (await env.DB.prepare(`
      SELECT t.id AS tx_id, o.order_id, o.order_type
      FROM transactions t
      INNER JOIN orders o ON t.order_id = o.order_id
      WHERE t.status = 'unmatched' AND o.status = 'pending' AND t.amount = o.total_vnd
      LIMIT 20
    `).all()).results || [];
    for (const row of matchedPending) {
      const r = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = ?, updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khá»p tá»± Äá»ng (cron)' WHERE id = ? AND status = 'unmatched'`).bind(row.order_type === "renew" ? "renew" : "new", row.tx_id).run();
      if (r.meta.changes > 0) {
        await markOrderSuccess(env, row.order_id, "Khá»p tá»± Äá»ng (cron)");
        await triggerFulfillment(env, CONFIG, { orderIds: [row.order_id] });
        matched++;
        await logSys(env, "ok", "Cron khá»p láº¡i giao dá»ch", `#${row.tx_id} â ${row.order_id}`, row.order_id);
      }
    }

    // 2. Khá»p tá»± Äá»ng nÃ¢ng gÃ³i pending báº±ng 1 cÃ¢u INNER JOIN duy nháº¥t
    const matchedUpgrades = (await env.DB.prepare(`
      SELECT t.id AS tx_id, u.id AS upgrade_id, u.order_id
      FROM transactions t
      INNER JOIN order_upgrades u ON t.order_id = u.order_id
      WHERE t.status = 'unmatched' AND u.status = 'pending' AND t.amount = u.upgrade_amount_vnd
      LIMIT 10
    `).all()).results || [];

    for (const row of matchedUpgrades) {
      const r = await env.DB.prepare(`UPDATE transactions SET status = 'success', kind = 'upgrade', updated_at = ${NOW}, reviewed_at = ${NOW}, review_note = 'Khá»p nÃ¢ng gÃ³i tá»± Äá»ng (cron)' WHERE id = ? AND status = 'unmatched'`).bind(row.tx_id).run();
      if (r.meta.changes > 0 && (await upgradeSuccess(env, row.upgrade_id, row.tx_id))) {
        await triggerFulfillment(env, CONFIG, { orderIds: [row.order_id], upgradeIds: [row.upgrade_id] });
        matched++;
        await logSys(env, "ok", "Cron khá»p láº¡i nÃ¢ng gÃ³i", `#${row.tx_id} â ${row.order_id}`, row.order_id);
      }
    }

    // 3. Thá»­ láº¡i cáº¥p link cho ÄÆ¡n thÃ nh cÃ´ng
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

    // 4. Dá»n dáº¹p log: Chá» cháº¡y ngáº«u nhiÃªn 5% (khoáº£ng 40 phÃºt má»i cháº¡y 1 láº§n Äá» tiáº¿t kiá»m CPU)
    if (Math.random() < 0.05) {
      await env.DB.prepare(`DELETE FROM sys_logs WHERE id < (SELECT COALESCE(MAX(id), 0) - 1500 FROM sys_logs)`).run();
    }
    if (matched || retried) await logSys(env, "info", "Cron D1", `khá»p láº¡i ${matched} Â· thá»­ láº¡i cáº¥p link ${retried}`);
  }
};
