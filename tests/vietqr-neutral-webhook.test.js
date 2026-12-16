import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import paymentWorker, {
  NEUTRAL_PAYMENT_NOTES,
  normalizeText,
  allocatePaymentNote,
  matchWebhookTransaction,
  sendTelegramAlert
} from '../payment-webhook/worker.js';

/**
 * In-memory SQLite-compatible Mock D1 DB supporting the exact queries used by
 * allocatePaymentNote & matchWebhookTransaction (no external dependencies).
 */
function createMockD1() {
  const orders = [];
  const transactions = [];
  const upgrades = [];
  const locks = [];
  const logs = [];
  let nextTxId = 1;
  let nextOrdRowId = 1;
  let nextUpId = 1;
  let nextLockId = 1;
  let nextLogId = 1;

  const parseOffsetNow = (offsetStr) => {
    const m = String(offsetStr || '').match(/(-?\d+)\s*(minute|minutes|hour|hours)/i);
    const deltaMs = m ? Number(m[1]) * (m[2].startsWith('hour') ? 3600000 : 60000) : 0;
    return Date.now() + 7 * 3600 * 1000 + deltaMs;
  };
  const toMs = (sqlStr) => {
    if (!sqlStr) return 0;
    const iso = String(sqlStr).trim().replace(' ', 'T') + 'Z';
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? 0 : ms;
  };

  const makeStmt = (sql) => {
    const params = [];
    const s = sql.replace(/\s+/g, ' ').trim();
    const api = {
      bind(...args) {
        params.push(...args);
        return api;
      },
      async first() {
        if (/^SELECT \* FROM orders WHERE order_id = \?/i.test(s)) {
          return orders.find(o => o.order_id === params[0]) || null;
        }
        if (/^SELECT \* FROM order_upgrades WHERE order_id = \? AND status = 'pending'/i.test(s)) {
          const list = upgrades.filter(u => u.order_id === params[0] && u.status === 'pending');
          return list[list.length - 1] || null;
        }
        if (/^SELECT \* FROM order_upgrades WHERE id = \?/i.test(s)) {
          return upgrades.find(u => u.id === Number(params[0])) || null;
        }
        if (/^SELECT \* FROM transactions WHERE id = \?/i.test(s)) {
          return transactions.find(t => t.id === Number(params[0])) || null;
        }
        if (/^SELECT payment_note FROM payment_note_locks/i.test(s)) {
          const [orderId, amt] = params;
          const nowVn = parseOffsetNow();
          return locks.find(l => l.order_id === orderId && l.amount === Number(amt) && toMs(l.expires_at) > nowVn) || null;
        }
        if (/^SELECT order_id FROM payment_note_locks WHERE amount = \? AND payment_note = \? AND order_id != \?/i.test(s)) {
          const [amt, note, excludeOrderId] = params;
          const nowVn = parseOffsetNow();
          return locks.find(l => l.amount === Number(amt) && l.payment_note === note && l.order_id !== excludeOrderId && toMs(l.expires_at) > nowVn) || null;
        }
        if (/^SELECT payment_note FROM orders/i.test(s)) {
          const [orderId, amt] = params;
          const nowVn = parseOffsetNow();
          return orders.find(o => o.order_id === orderId && o.status === 'pending' && o.total_vnd === Number(amt) && o.payment_note && toMs(o.expires_at || o.created_at) > nowVn - (o.expires_at ? 0 : 20 * 60000)) || null;
        }
        if (/^SELECT payment_note FROM order_upgrades/i.test(s)) {
          const [orderId, amt] = params;
          const nowVn = parseOffsetNow();
          return upgrades.find(u => u.order_id === orderId && u.status === 'pending' && u.upgrade_amount_vnd === Number(amt) && u.payment_note && toMs(u.expires_at || u.created_at) > nowVn - (u.expires_at ? 0 : 20 * 60000)) || null;
        }
        if (/^SELECT id, status, order_id FROM transactions WHERE external_tx_id/i.test(s)) {
          const [ext] = params;
          return transactions.find(t => t.external_tx_id && t.external_tx_id === ext) || null;
        }
        if (/^SELECT id FROM transactions WHERE notification/i.test(s)) {
          const [notif, excludeId] = params;
          return transactions.find(t => t.notification === notif && t.id !== Number(excludeId)) || null;
        }
        if (/^SELECT id FROM transactions WHERE status = 'unmatched' AND order_id = \? AND amount = \?/i.test(s)) {
          const [oid, amt] = params;
          return transactions.find(t => t.status === 'unmatched' && t.order_id === oid && Number(t.amount) === Number(amt)) || null;
        }
        if (/^SELECT id FROM transactions WHERE order_id = \? AND status = 'unmatched' AND amount = \?/i.test(s)) {
          const [oid, amt] = params;
          return transactions.find(t => t.status === 'unmatched' && t.order_id === oid && Number(t.amount) === Number(amt)) || null;
        }
        return null;
      },
      async all() {
        const nowVn = parseOffsetNow();
        if (/FROM orders WHERE status = 'pending' AND total_vnd = \? AND payment_note IS NOT NULL/i.test(s)) {
          const amt = Number(params[0]);
          const excludeOrderId = params.length > 1 ? params[1] : null;
          const results = orders
            .filter(o => o.status === 'pending' && o.total_vnd === amt && o.payment_note && (!excludeOrderId || o.order_id !== excludeOrderId) && (o.expires_at ? toMs(o.expires_at) > nowVn : toMs(o.created_at) >= nowVn - 20 * 60000))
            .map(o => ({ payment_note: o.payment_note, exp: o.expires_at || '' }));
          return { results };
        }
        if (/FROM order_upgrades WHERE status = 'pending' AND upgrade_amount_vnd = \? AND payment_note IS NOT NULL/i.test(s)) {
          const amt = Number(params[0]);
          const excludeOrderId = params.length > 1 ? params[1] : null;
          const results = upgrades
            .filter(u => u.status === 'pending' && u.upgrade_amount_vnd === amt && u.payment_note && (!excludeOrderId || u.order_id !== excludeOrderId) && (u.expires_at ? toMs(u.expires_at) > nowVn : toMs(u.created_at) >= nowVn - 20 * 60000))
            .map(u => ({ payment_note: u.payment_note, exp: u.expires_at || '' }));
          return { results };
        }
        if (/FROM payment_note_locks WHERE amount = \?/i.test(s)) {
          const amt = Number(params[0]);
          const excludeOrderId = params.length > 1 ? params[1] : null;
          const results = locks
            .filter(l => l.amount === amt && toMs(l.expires_at) > nowVn && (!excludeOrderId || l.order_id !== excludeOrderId))
            .map(l => ({ ...l, exp: l.expires_at }));
          return { results };
        }
        if (/^SELECT order_id, total_vnd, pkg_id, email, order_type, payment_note, expires_at, created_at FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          const results = orders.filter(o => o.status === 'pending' && o.total_vnd === amt && (o.expires_at ? toMs(o.expires_at) > nowVn : toMs(o.created_at) >= nowVn - 60 * 60000));
          return { results };
        }
        if (/^SELECT u\.id AS upgrade_id/i.test(s)) {
          const amt = Number(params[0]);
          const results = upgrades
            .filter(u => u.status === 'pending' && u.upgrade_amount_vnd === amt && (u.expires_at ? toMs(u.expires_at) > nowVn : toMs(u.created_at) >= nowVn - 60 * 60000))
            .map(u => ({ ...u, upgrade_id: u.id }));
          return { results };
        }
        if (/^SELECT order_id, total_vnd, status, payment_note, created_at FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          return { results: orders.filter(o => o.status === 'pending' && o.total_vnd === amt).slice(-5).reverse() };
        }
        if (/^SELECT order_id, total_vnd, email, payment_note, created_at FROM orders WHERE status = 'pending'/i.test(s)) {
          const amt = Number(params[0]);
          return { results: orders.filter(o => o.status === 'pending' && o.total_vnd === amt) };
        }
        if (/^SELECT t\.\*/i.test(s)) {
          let list = transactions.map(t => {
            const o = orders.find(x => x.order_id === t.order_id);
            return {
              ...t,
              o_email: o?.email || null,
              o_target_web: o?.target_web || null,
              o_status: o?.status || null,
              o_total: o?.total_vnd || null,
              o_created_at: o?.created_at || null,
              o_fulfill: o?.fulfillment_status || null,
              o_type: o?.order_type || null,
              o_worker_url: o?.worker_url || null,
              o_payment_note: o?.payment_note || null
            };
          });
          if (s.includes("IN ('success_review','review_required')")) {
            list = list.filter(x => x.status === 'review_required' || x.status === 'success_review');
          } else if (s.includes('t.status = ?')) {
            const st = params[0];
            list = list.filter(x => x.status === st);
          }
          return { results: list.slice().reverse() };
        }
        if (/^SELECT id, content, notification FROM transactions WHERE status = 'unmatched'/i.test(s)) {
          const amt = Number(params[0]);
          return { results: transactions.filter(t => t.status === 'unmatched' && Number(t.amount) === amt && !t.order_id) };
        }
        if (/^SELECT id, pkg_id FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          return { results: orders.filter(o => o.status === 'pending' && Number(o.total_vnd) === amt) };
        }
        if (/^SELECT \* FROM order_upgrades WHERE order_id = \?/i.test(s)) {
          return { results: upgrades.filter(u => u.order_id === params[0]).slice().reverse() };
        }
        return { results: [] };
      },
      async run() {
        const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
        if (/^INSERT INTO sys_logs/i.test(s)) {
          const [level, action, details, ref] = params;
          logs.push({ id: nextLogId++, level, action, details, ref, created_at: nowStr });
          return { meta: { last_row_id: nextLogId - 1, changes: 1 } };
        }
        if (/^INSERT INTO orders/i.test(s)) {
          const [orderId, totalVnd, email, targetWeb, workerUrl, orderType, pkgId, paymentNote, expiresAt] = params;
          const row = {
            id: nextOrdRowId++,
            order_id: orderId,
            total_vnd: Number(totalVnd),
            status: 'pending',
            created_at: nowStr,
            fulfillment_status: 'pending',
            email,
            target_web: targetWeb,
            worker_url: workerUrl || 'https://worker.example',
            order_type: orderType || 'new',
            pkg_id: pkgId,
            payment_note: paymentNote || null,
            expires_at: expiresAt || null
          };
          orders.push(row);
          return { meta: { last_row_id: row.id, changes: 1 } };
        }
        if (/^INSERT INTO order_upgrades/i.test(s)) {
          const [orderId, fromPrice, targetPkgId, amount, paymentNote, expiresAt] = params;
          const row = {
            id: nextUpId++,
            order_id: orderId,
            from_price_vnd: fromPrice,
            target_package_id: targetPkgId,
            upgrade_amount_vnd: Number(amount),
            status: 'pending',
            created_at: nowStr,
            fulfillment_status: 'pending',
            payment_note: paymentNote || null,
            expires_at: expiresAt || null
          };
          upgrades.push(row);
          return { meta: { last_row_id: row.id, changes: 1 } };
        }
        if (/^INSERT INTO transactions/i.test(s)) {
          const [orderId, amount, paymentMethod, content, notification, status, kind, externalTxId, senderName] = params;
          if (externalTxId && transactions.some(t => t.external_tx_id === externalTxId)) {
            throw new Error('UNIQUE constraint failed: transactions.external_tx_id');
          }
          const id = nextTxId++;
          transactions.push({
            id,
            order_id: orderId,
            amount,
            payment_method: paymentMethod,
            content,
            notification,
            status,
            kind,
            external_tx_id: externalTxId,
            sender_name: senderName,
            created_at: nowStr
          });
          return { meta: { last_row_id: id, changes: 1 } };
        }
        if (/^UPDATE transactions SET order_id = \?, status = 'success'/i.test(s)) {
          const [orderId, kindOrNote, noteOrRid, maybeRid] = params;
          const rid = Number(params[params.length - 1]);
          const row = transactions.find(t => t.id === rid);
          if (!row) return { meta: { changes: 0 } };
          row.order_id = orderId;
          row.status = 'success';
          row.review_note = maybeRid !== undefined ? noteOrRid : kindOrNote;
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE transactions SET status = 'success'/i.test(s)) {
          const row = transactions.find(t => t.id === Number(params[1]) && t.status === 'unmatched');
          if (!row) return { meta: { changes: 0 } };
          row.status = 'success';
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE transactions SET status =/i.test(s)) {
          const status = params[0];
          const txId = Number(params[params.length - 1]);
          const row = transactions.find(t => t.id === txId);
          if (!row) return { meta: { changes: 0 } };
          row.status = status;
          if (params.length >= 4 && params[params.length - 2]) row.order_id = params[params.length - 2];
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE orders SET fulfillment_status = \?/i.test(s)) {
          const [st, oid] = params;
          const row = orders.find(o => o.order_id === oid && o.fulfillment_status !== 'fulfilled');
          if (row) row.fulfillment_status = st;
          return { meta: { changes: row ? 1 : 0 } };
        }
        if (/^UPDATE orders SET status = 'success'/i.test(s)) {
          const orderId = params[params.length - 1];
          const row = orders.find(o => o.order_id === orderId && o.status === 'pending');
          if (!row) return { meta: { changes: 0 } };
          row.status = 'success';
          row.paid_at = nowStr;
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE order_upgrades SET fulfillment_status = \?/i.test(s)) {
          const [st, upId] = params;
          const row = upgrades.find(u => u.id === Number(upId));
          if (row) row.fulfillment_status = st;
          return { meta: { changes: row ? 1 : 0 } };
        }
        if (/^UPDATE order_upgrades SET status = 'success'/i.test(s)) {
          const [txId, upId] = params;
          const row = upgrades.find(u => u.id === Number(upId) && u.status === 'pending');
          if (!row) return { meta: { changes: 0 } };
          row.status = 'success';
          row.transaction_id = txId;
          return { meta: { changes: 1 } };
        }
        if (/^INSERT INTO payment_note_locks/i.test(s)) {
          const [orderId, amt, paymentNote, isUpgrade, expiresAt] = params;
          const ex = locks.find(l => l.order_id === orderId);
          if (ex) {
            ex.amount = amt;
            ex.payment_note = paymentNote;
            ex.is_upgrade = isUpgrade;
            ex.expires_at = expiresAt;
          } else {
            locks.push({ id: nextLockId++, order_id: orderId, amount: amt, payment_note: paymentNote, is_upgrade: isUpgrade, expires_at: expiresAt });
          }
          return { meta: { changes: 1 } };
        }
        if (/^DELETE FROM payment_note_locks WHERE order_id/i.test(s)) {
          const [orderId] = params;
          const idx = locks.findIndex(l => l.order_id === orderId);
          if (idx >= 0) locks.splice(idx, 1);
          return { meta: { changes: idx >= 0 ? 1 : 0 } };
        }
        return { meta: { changes: 0 } };
      }
    };
    return api;
  };

  return {
    orders,
    transactions,
    upgrades,
    locks,
    addOrder(o) {
      const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
      const expStr = o.expires_at || new Date(Date.now() + 7 * 3600 * 1000 + 20 * 60000).toISOString().slice(0, 19).replace('T', ' ');
      orders.push({
        id: nextOrdRowId++,
        status: 'pending',
        created_at: nowStr,
        expires_at: expStr,
        order_type: 'new',
        worker_url: 'https://worker.example',
        ...o
      });
    },
    addUpgrade(u) {
      const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
      const expStr = u.expires_at || new Date(Date.now() + 7 * 3600 * 1000 + 20 * 60000).toISOString().slice(0, 19).replace('T', ' ');
      upgrades.push({
        id: nextUpId++,
        status: 'pending',
        created_at: nowStr,
        expires_at: expStr,
        ...u
      });
    },
    prepare: makeStmt
  };
}

describe('Neutral 20-Phrase VietQR & D1 Automatic Webhook Engine', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Bộ 20 nội dung chuyển khoản cá nhân trung tính khớp đúng chuẩn & không chứa từ khóa nhạy cảm', () => {
    expect(NEUTRAL_PAYMENT_NOTES).toHaveLength(20);
    expect(NEUTRAL_PAYMENT_NOTES).toEqual([
      'chuyen tien', 'gui tien', 'chuyen khoan', 'ck', 'gui ban',
      'gui', 'chuyen', 'gui tien nhe', 'chuyen tien nhe', 'chuyen khoan nhe',
      'gui ban nhe', 'ck nhe', 'gui nhe', 'chuyen nhe', 'gui tien nha',
      'chuyen tien nha', 'gui ban nha', 'ck nha', 'gui nha', 'chuyen nha'
    ]);
    for (const phrase of NEUTRAL_PAYMENT_NOTES) {
      expect(phrase).not.toMatch(/dh|vpn|thanh toan|don hang/i);
    }
  });

  it('2. normalizeText() bỏ dấu tiếng Việt (kể cả đ/Đ), chuẩn hóa chữ thường & ký tự đặc biệt', () => {
    expect(normalizeText('MBVCB.123456 - Chuyển Khoản   Đơn Nhé!!')).toBe('mbvcb 123456 chuyen khoan don nhe');
    expect(normalizeText('  GỬI   BẠN--NHA / CK  ')).toBe('gui ban nha ck');
  });

  it('3. allocatePaymentNote(): xoay vòng theo cùng số tiền, cho phép trùng ở mức tiền khác, thu hồi sau 20p & tái sử dụng theo orderId', async () => {
    const db = createMockD1();
    const pastIso = new Date(Date.now() + 7 * 3600 * 1000 - 25 * 60000).toISOString().slice(0, 19).replace('T', ' ');

    // Đơn hết hạn giữ 'chuyen tien' không còn khóa pool
    db.addOrder({ order_id: 'DHEXP0000001', total_vnd: 70000, payment_note: 'chuyen tien', expires_at: pastIso });
    const a1 = await allocatePaymentNote(db, 70000, { orderId: 'DHORD0000001', persistLock: true });
    expect(a1.paymentNote).toBe('chuyen tien');

    // Đơn thứ 2 cùng 70,000đ -> phải nhận 'gui tien'
    const a2 = await allocatePaymentNote(db, 70000, { orderId: 'DHORD0000002', persistLock: true });
    expect(a2.paymentNote).toBe('gui tien');

    // Đơn khác mức tiền (130,000đ) -> được dùng lại 'chuyen tien'
    const b1 = await allocatePaymentNote(db, 130000, { orderId: 'DHORD0000003', persistLock: true });
    expect(b1.paymentNote).toBe('chuyen tien');

    // Gọi lại cùng orderId + cùng số tiền -> giữ nguyên cụm đã cấp
    const a2Reuse = await allocatePaymentNote(db, 70000, { orderId: 'DHORD0000002', persistLock: true });
    expect(a2Reuse.paymentNote).toBe('gui tien');
    expect(a2Reuse.reused).toBe(true);
  });

  it('4. matchWebhookTransaction(): Ưu tiên độ dài giảm dần ("chuyen khoan nhe" trước "chuyen khoan") & chống dính chữ bank ("vietcombank" vs "ck")', async () => {
    const db = createMockD1();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, results: { fulfilled: ['DHORDLONG0002'] } }), { status: 200 }));
    globalThis.fetch = fetchMock;

    db.addOrder({ order_id: 'DHORDSHORT01', total_vnd: 70000, payment_note: 'chuyen khoan', email: 'short@test.com' });
    db.addOrder({ order_id: 'DHORDLONG002', total_vnd: 70000, payment_note: 'chuyen khoan nhe', email: 'long@test.com' });
    db.addOrder({ order_id: 'DHORDCK00003', total_vnd: 70000, payment_note: 'ck', email: 'ck@test.com' });

    const env = { DB: db, TELEGRAM_BOT_TOKEN: 'tg_tok', TELEGRAM_CHAT_ID: '12345' };
    const cfg = { WEB_API_SECRET2: 'sec' };

    // Case A: Nội dung chứa "chuyen khoan nhe" -> PHẢI khớp đúng đơn dài DHORDLONG002
    const rLong = await matchWebhookTransaction(env, cfg, null, {
      transactionId: 'FT_LONG_01',
      transferAmount: 70000,
      content: 'NGUYEN VAN A - Chuyển khoản nhé! Ma tham chieu 998',
      senderName: 'NGUYEN VAN A'
    });
    expect(rLong.status).toBe('success');
    expect(rLong.orderId).toBe('DHORDLONG002');
    expect(rLong.matchedBy).toBe('payment_note');
    expect(db.orders.find(o => o.order_id === 'DHORDLONG002').status).toBe('success');
    expect(db.orders.find(o => o.order_id === 'DHORDSHORT01').status).toBe('pending');

    // Case B: Chữ "VIETCOMBANK" KHÔNG được phép khớp nhầm vào "ck"; đồng thời còn >= 2 đơn chờ nên fallback sang Telegram & review_required
    const rVcb = await matchWebhookTransaction(env, cfg, null, {
      transactionId: 'FT_VCB_02',
      transferAmount: 70000,
      content: 'VIETCOMBANK CT DEN 123456',
      senderName: 'TRAN THI B'
    });
    expect(rVcb.status).toBe('review_required');
    expect(db.orders.find(o => o.order_id === 'DHORDCK00003').status).toBe('pending');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('api.telegram.org/bottg_tok/sendMessage'), expect.objectContaining({ method: 'POST' }));

    // Case C: Chứa chữ "CK" đứng độc lập -> khớp đúng DHORDCK00003
    const rCk = await matchWebhookTransaction(env, cfg, null, {
      transactionId: 'FT_CK_03',
      transferAmount: 70000,
      content: 'MBVCB CK 999',
      senderName: 'TRAN THI B'
    });
    expect(rCk.status).toBe('success');
    expect(rCk.orderId).toBe('DHORDCK00003');
  });

  it('5. Idempotency: Bắn trùng transactionId từ Webhook chỉ xử lý thành công 1 lần duy nhất', async () => {
    const db = createMockD1();
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    db.addOrder({ order_id: 'DHORDIDEM001', total_vnd: 80000, payment_note: 'gui ban nha' });

    const env = { DB: db };
    const cfg = { WEB_API_SECRET2: 'sec' };
    const first = await matchWebhookTransaction(env, cfg, null, {
      transactionId: 'SEPAY_TX_888999',
      transferAmount: 80000,
      content: 'gui ban nha'
    });
    expect(first.status).toBe('success');
    expect(first.orderId).toBe('DHORDIDEM001');

    const second = await matchWebhookTransaction(env, cfg, null, {
      transactionId: 'SEPAY_TX_888999',
      transferAmount: 80000,
      content: 'gui ban nha'
    });
    expect(second.status).toBe('duplicate_payment');
    expect(second.duplicate).toBe(true);
    expect(db.transactions).toHaveLength(1);
  });

  it('6. Fallback (khách tự xóa nội dung CK): 1 đơn duy nhất -> tự khớp (hoặc review + nút Telegram); 0 đơn -> unmatched + cảnh báo Telegram', async () => {
    const db = createMockD1();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = fetchMock;

    db.addOrder({ order_id: 'DHORDONE0001', total_vnd: 120000, payment_note: 'chuyen tien', email: 'only@test.com' });

    // Review mode -> success_review + nút Duyệt 1 chạm Telegram
    const envReview = { DB: db, TELEGRAM_BOT_TOKEN: 'tg1', TELEGRAM_CHAT_ID: '99', AUTO_MATCH_SINGLE_FALLBACK: 'review' };
    const resRev = await matchWebhookTransaction(envReview, {}, null, {
      transactionId: 'FT_SINGLE_REV',
      transferAmount: 120000,
      content: 'KHACH TU XOA NOI DUNG',
      senderName: 'LE VAN C'
    });
    expect(resRev.status).toBe('success_review');
    expect(resRev.orderId).toBe('DHORDONE0001');
    const tgCallBody = JSON.parse(fetchMock.mock.calls.find(c => String(c[0]).includes('sendMessage'))[1].body);
    expect(tgCallBody.reply_markup.inline_keyboard[0][0].callback_data).toContain('DHORDONE0001');

    // Auto fallback mode -> khớp thẳng thành công
    const resAuto = await matchWebhookTransaction({ DB: db, TELEGRAM_BOT_TOKEN: 'tg1', TELEGRAM_CHAT_ID: '99' }, {}, null, {
      transactionId: 'FT_SINGLE_AUTO',
      transferAmount: 120000,
      content: 'khong co noi dung'
    });
    expect(resAuto.status).toBe('success');
    expect(resAuto.matchedBy).toBe('single_pending_fallback');

    // 0 đơn khớp -> unmatched + sendTelegramAlert
    const resNone = await matchWebhookTransaction({ DB: db, TELEGRAM_BOT_TOKEN: 'tg1', TELEGRAM_CHAT_ID: '99' }, {}, null, {
      transactionId: 'FT_ZERO_01',
      transferAmount: 555000,
      content: 'chuyen nham',
      senderName: 'NGUOI LA'
    });
    expect(resNone.status).toBe('unmatched');
    const tgCalls = fetchMock.mock.calls.filter(c => String(c[0]).includes('sendMessage'));
    expect(tgCalls).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('7. Frontend customer.js nhúng nội dung trung tính cho CẢ 3 cổng (Bank VN, Alipay, Weixin), hiển thị Mã đơn (DH...) riêng & có fallback ảnh QR EMVCo', () => {
    const custJs = fs.readFileSync(path.resolve(process.cwd(), 'src/customer.js'), 'utf8');
    expect(custJs).toContain("/api/public/payment_note");
    expect(custJs).toContain("addInfo=${encodeURIComponent(transferMemo)}");
    expect(custJs).toContain("t('order_id_label', lang)");
    expect(custJs).toContain("buildVietQrEmvPayload");
    expect(custJs).toContain("attachPaymentQrFallback");
    expect(custJs).not.toContain("api/vietqr-image?amount=${currentTotalVnd}&addInfo=${encodeURIComponent(dispId)}");
    expect(custJs).not.toContain("memo('text-2xl', 'uppercase', dispId");
  });

  it('8. HTTP E2E Pipeline (paymentWorker.fetch): cấp note -> tạo đơn -> Webhook SMS/JSON -> tiền vào trước -> nâng gói -> trùng giao dịch -> duyệt Admin & Telegram 1 chạm', async () => {
    const db = createMockD1();
    const bgTasks = [];
    const ctx = { waitUntil: (p) => bgTasks.push(p) };
    const calls = { fulfill: [], telegram: [] };

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const u = String(url);
      if (u.includes('/api/internal/auto_fulfill')) {
        const payload = JSON.parse(init.body || '{}');
        calls.fulfill.push(payload);
        return new Response(JSON.stringify({ ok: true, results: { fulfilled: payload.orderIds || [] } }), { status: 200 });
      }
      if (u.includes('api.telegram.org')) {
        calls.telegram.push({ url: u, body: JSON.parse(init.body || '{}') });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('ok', { status: 200 });
    });

    const env = {
      DB: db,
      WEB_API_SECRET: 'test-web-secret',
      WEB_API_SECRET2: 'test-web-secret-2',
      MB_WEBHOOK_SECRET: 'test-mb-secret',
      TELEGRAM_BOT_TOKEN: 'bot-token',
      TELEGRAM_CHAT_ID: 'chat-999'
    };

    const callWorker = async (pathUrl, method, body, secretHeader = 'test-web-secret') => {
      const req = new Request(`https://payment-webhook.laykurokawa.workers.dev${pathUrl}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(secretHeader ? { Authorization: `Bearer ${secretHeader}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
      const res = await paymentWorker.fetch(req, env, ctx);
      const data = await res.json();
      await Promise.all(bgTasks.splice(0));
      return { status: res.status, data };
    };

    // Auth guard check
    const unauth = await callWorker('/api/webhook/bank', 'POST', { transferAmount: 70000, content: 'chuyen tien' }, 'wrong-secret');
    expect(unauth.status).toBe(401);

    // 8A. Allocate neutral notes for 2 concurrent orders of same amount (70,000đ)
    const a1 = await callWorker('/api/payment_notes/allocate', 'POST', { orderId: 'DHE2E0000001', amount: 70000 });
    expect(a1.status).toBe(200);
    expect(a1.data.paymentNote).toBe('chuyen tien');

    const a2 = await callWorker('/api/payment_notes/allocate', 'POST', { orderId: 'DHE2E0000002', amount: 70000 });
    expect(a2.status).toBe(200);
    expect(a2.data.paymentNote).toBe('gui tien');

    // Create orders in D1
    const o1 = await callWorker('/api/orders', 'POST', {
      orderId: 'DHE2E0000001',
      totalVnd: 70000,
      email: 'khach1@test.com',
      workerUrl: 'https://worker.example',
      paymentNote: a1.data.paymentNote
    });
    expect(o1.data.status).toBe('created');
    expect(o1.data.orderStatus).toBe('pending');

    const o2 = await callWorker('/api/orders', 'POST', {
      orderId: 'DHE2E0000002',
      totalVnd: 70000,
      email: 'khach2@test.com',
      workerUrl: 'https://worker.example',
      paymentNote: a2.data.paymentNote
    });
    expect(o2.data.status).toBe('created');

    // 8B. MacroDroid SMS bank transfer for Order 2 ('gửi tiền') -> Auto-matched + fulfillment triggered
    const mb2 = await callWorker('/api/mbbank', 'POST', {
      transactionId: 'MB_SMS_001',
      notification: 'TK 0917678211 | GD: +70,000VND | ND: NGUYEN VAN B Gửi tiền nhé ac'
    }, 'test-mb-secret');
    expect(mb2.status).toBe(200);
    expect(mb2.data.status).toBe('success');
    expect(mb2.data.orderId).toBe('DHE2E0000002');
    expect(db.orders.find(o => o.order_id === 'DHE2E0000002').status).toBe('success');
    expect(db.orders.find(o => o.order_id === 'DHE2E0000001').status).toBe('pending');
    expect(calls.fulfill.some(f => f.orderIds.includes('DHE2E0000002'))).toBe(true);

    // 8C. Customer opens Order 3 (70,000đ -> 'gui tien' was freed when Order 2 succeeded!) and transfers BEFORE confirming
    const a3 = await callWorker('/api/payment_notes/allocate', 'POST', { orderId: 'DHE2E0000003', amount: 70000 });
    expect(a3.data.paymentNote).toBe('gui tien');
    const earlyPay = await callWorker('/api/webhook/bank', 'POST', {
      transactionId: 'EARLY_LOCK_003',
      transferAmount: 70000,
      content: 'TRAN C gui tien',
      senderName: 'TRAN C'
    }, 'test-mb-secret');
    expect(earlyPay.data.status).toBe('unmatched');
    expect(earlyPay.data.reason).toBe('awaiting_order_confirm');

    const o3Created = await callWorker('/api/orders', 'POST', {
      orderId: 'DHE2E0000003',
      totalVnd: 70000,
      email: 'khach3@test.com',
      workerUrl: 'https://worker.example',
      paymentNote: a3.data.paymentNote
    });
    expect(o3Created.data.orderStatus).toBe('success');
    expect(calls.fulfill.some(f => f.orderIds.includes('DHE2E0000003'))).toBe(true);

    // 8D. Upgrade flow for DHE2E0000002 (+50,000đ)
    const upAlloc = await callWorker('/api/payment_notes/allocate', 'POST', { orderId: 'DHE2E0000002', amount: 50000, isUpgrade: true });
    const upCreate = await callWorker('/api/upgrades', 'POST', {
      orderId: 'DHE2E0000002',
      targetPackageId: 'vip-2',
      amount: 50000,
      paymentNote: upAlloc.data.paymentNote
    });
    expect(upCreate.data.status).toBe('upgrade_pending');

    const upWebhook = await callWorker('/api/webhook/bank', 'POST', {
      transactionId: 'UP_TX_002',
      transferAmount: 50000,
      content: `MBBank ${upAlloc.data.paymentNote}`
    }, 'test-mb-secret');
    expect(upWebhook.data.status).toBe('upgrade_success');
    expect(upWebhook.data.orderId).toBe('DHE2E0000002');
    expect(calls.fulfill.some(f => f.upgrades && f.upgrades.length > 0 && f.orderIds.includes('DHE2E0000002'))).toBe(true);

    // 8E. Ambiguous transfer (customer creates a 2nd 70k order with empty memo) -> review_required -> Telegram 1-click approve
    const o4Alloc = await callWorker('/api/payment_notes/allocate', 'POST', { orderId: 'DHE2E0000004', amount: 70000 });
    await callWorker('/api/orders', 'POST', {
      orderId: 'DHE2E0000004',
      totalVnd: 70000,
      email: 'khach4@test.com',
      workerUrl: 'https://worker.example',
      paymentNote: o4Alloc.data.paymentNote
    });
    // At this moment, DHE2E0000001 and DHE2E0000004 are both pending at 70,000đ
    const ambig = await callWorker('/api/webhook/bank', 'POST', {
      transactionId: 'AMBIG_TX_70K',
      transferAmount: 70000,
      content: 'VIETCOMBANK CHUYEN NHAM NOI DUNG',
      senderName: 'PHAM D'
    }, 'test-mb-secret');
    expect(ambig.data.status).toBe('review_required');
    expect(ambig.data.candidates).toBe(2);

    const txList = await callWorker('/api/admin/transactions?status=review_required', 'GET');
    expect(txList.data.transactions.some(t => t.id === ambig.data.transactionId)).toBe(true);

    const tgApprove = await callWorker('/api/telegram/callback', 'POST', {
      callback_query: {
        id: 'cb_123',
        data: `approve_tx:${ambig.data.transactionId}:DHE2E0000004`
      }
    }, null);
    expect(tgApprove.data.status).toBe('approved');
    expect(db.orders.find(o => o.order_id === 'DHE2E0000004').status).toBe('success');

    // 8F. Admin approve remaining order DHE2E0000001 from unmatched transaction
    const unm = await callWorker('/api/webhook/bank', 'POST', {
      transactionId: 'MANUAL_TX_70K',
      transferAmount: 70000,
      content: 'khong ro don',
      senderName: 'HOANG E'
    }, 'test-mb-secret');
    const admApprove = await callWorker(`/api/admin/reviews/${unm.data.transactionId}/approve`, 'POST', {
      orderId: 'DHE2E0000001',
      note: 'Admin duyệt test'
    });
    expect(admApprove.data.status).toBe('approved');
    expect(db.orders.find(o => o.order_id === 'DHE2E0000001').status).toBe('success');
  });

  it('9. Xoay vòng đủ 20 mã nội dung chuyển khoản trung tính (21 lượt tuần tự xoay vòng + chống trùng khi cấp đồng thời)', async () => {
    const db = createMockD1();
    const seen = [];
    for (let i = 1; i <= 21; i++) {
      const oid = `DHROT${String(i).padStart(7, '0')}`;
      const res = await allocatePaymentNote(db, 77777, { orderId: oid, persistLock: true, ttlMinutes: 20 });
      seen.push(res.paymentNote);
    }
    expect(new Set(seen.slice(0, 20)).size).toBe(20);
    expect(seen[20]).toBe(seen[0]);

    // Cấp đồng thời 5 đơn cùng mức tiền -> không được trùng cụm
    const conc = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        allocatePaymentNote(db, 88888, { orderId: `DHCONC00000${i}`, persistLock: true, ttlMinutes: 20 })
      )
    );
    expect(new Set(conc.map(c => c.paymentNote)).size).toBe(5);
  });
});
