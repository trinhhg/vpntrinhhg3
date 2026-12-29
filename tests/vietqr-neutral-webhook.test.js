import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import paymentWorker, {
  timingSafeEqualStr,
  authedTinoPay,
  matchWebhookTransaction,
  syncMissedTinoPayTransactions
} from '../payment-webhook/worker.js';

/**
 * In-memory SQLite-compatible Mock D1 DB supporting TinoPay BIDV Open API webhook tests.
 */
function createMockD1() {
  const orders = [];
  const transactions = [];
  const upgrades = [];
  const logs = [];
  let writeCount = 0;
  let nextTxId = 1;
  let nextOrdRowId = 1;
  let nextUpId = 1;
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
        if (/^SELECT 1 AS has_pending FROM orders/i.test(s)) {
          const nowVn = parseOffsetNow();
          const hit = orders.find((o) => {
            if (o.status !== 'pending') return false;
            const t = toMs(o.created_at);
            return t <= nowVn - 30000 && t >= nowVn - 24 * 3600000;
          });
          return hit ? { has_pending: 1 } : null;
        }
        if (/^SELECT 1 AS has_pending FROM order_upgrades/i.test(s)) {
          const nowVn = parseOffsetNow();
          const hit = upgrades.find((u) => {
            if (u.status !== 'pending') return false;
            const t = toMs(u.created_at);
            return t <= nowVn - 30000 && t >= nowVn - 24 * 3600000;
          });
          return hit ? { has_pending: 1 } : null;
        }
        if (/^SELECT \* FROM orders WHERE order_id = \?/i.test(s)) {
          return orders.find((o) => o.order_id === params[0]) || null;
        }
        if (/^SELECT \* FROM order_upgrades WHERE order_id = \? AND status = 'pending'/i.test(s)) {
          const list = upgrades.filter((u) => u.order_id === params[0] && u.status === 'pending');
          return list[list.length - 1] || null;
        }
        if (/^SELECT \* FROM order_upgrades WHERE id = \?/i.test(s)) {
          return upgrades.find((u) => u.id === Number(params[0])) || null;
        }
        if (/^SELECT \* FROM transactions WHERE id = \?/i.test(s)) {
          return transactions.find((t) => t.id === Number(params[0])) || null;
        }
        if (/^SELECT id, status, order_id FROM transactions WHERE external_tx_id/i.test(s)) {
          const [ext] = params;
          return transactions.find((t) => t.external_tx_id && t.external_tx_id === ext) || null;
        }
        if (/^SELECT id FROM transactions WHERE notification/i.test(s)) {
          const [notif, excludeId] = params;
          return transactions.find((t) => t.notification === notif && t.id !== Number(excludeId)) || null;
        }
        if (/^SELECT id FROM transactions WHERE status = 'unmatched' AND order_id = \? AND amount = \?/i.test(s)) {
          const [oid, amt] = params;
          return transactions.find((t) => t.status === 'unmatched' && t.order_id === oid && Number(t.amount) === Number(amt)) || null;
        }
        if (/^SELECT id FROM transactions WHERE order_id = \? AND status = 'unmatched' AND amount = \?/i.test(s)) {
          const [oid, amt] = params;
          return transactions.find((t) => t.status === 'unmatched' && t.order_id === oid && Number(t.amount) === Number(amt)) || null;
        }
        if (/^SELECT id FROM transactions WHERE status = 'unmatched' AND amount = \? AND \(order_id IS NULL/i.test(s)) {
          const [amt] = params;
          return transactions.find((t) => t.status === 'unmatched' && !t.order_id && Number(t.amount) === Number(amt)) || null;
        }
        return null;
      },
      async all() {
        const nowVn = parseOffsetNow();
        if (/^SELECT external_tx_id FROM transactions WHERE external_tx_id IN/i.test(s)) {
          const idSet = new Set(params.map(String));
          return {
            results: transactions
              .filter((t) => t.external_tx_id && idSet.has(String(t.external_tx_id)))
              .map((t) => ({ external_tx_id: t.external_tx_id }))
          };
        }
        if (/^SELECT order_id, total_vnd, pkg_id, email, order_type, created_at FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          const results = orders.filter((o) => o.status === 'pending' && o.total_vnd === amt && (o.expires_at ? toMs(o.expires_at) > nowVn : toMs(o.created_at) >= nowVn - 60 * 60000));
          return { results };
        }
        if (/^SELECT u\.id AS upgrade_id/i.test(s)) {
          const amt = Number(params[0]);
          const results = upgrades
            .filter((u) => u.status === 'pending' && u.upgrade_amount_vnd === amt && (u.expires_at ? toMs(u.expires_at) > nowVn : toMs(u.created_at) >= nowVn - 60 * 60000))
            .map((u) => ({ ...u, upgrade_id: u.id }));
          return { results };
        }
        if (/^SELECT order_id, total_vnd, email, created_at FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          return { results: orders.filter((o) => o.status === 'pending' && o.total_vnd === amt).slice(-5).reverse() };
        }
        if (/^SELECT order_id, total_vnd, status, created_at FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          return { results: orders.filter((o) => o.status === 'pending' && o.total_vnd === amt).slice(-5).reverse() };
        }
        if (/^SELECT id FROM orders WHERE status = 'pending' AND total_vnd = \?/i.test(s)) {
          const amt = Number(params[0]);
          return { results: orders.filter((o) => o.status === 'pending' && Number(o.total_vnd) === amt) };
        }
        if (/^SELECT t\.\*/i.test(s)) {
          let list = transactions.map((t) => {
            const o = orders.find((x) => x.order_id === t.order_id);
            return {
              ...t,
              o_email: o?.email || null,
              o_target_web: o?.target_web || null,
              o_status: o?.status || null,
              o_total: o?.total_vnd || null,
              o_created_at: o?.created_at || null,
              o_fulfill: o?.fulfillment_status || null,
              o_type: o?.order_type || null,
              o_worker_url: o?.worker_url || null
            };
          });
          if (s.includes("IN ('success_review','review_required')")) {
            list = list.filter((x) => x.status === 'review_required' || x.status === 'success_review');
          } else if (s.includes('t.status = ?')) {
            const st = params[0];
            list = list.filter((x) => x.status === st);
          }
          return { results: list.slice().reverse() };
        }
        return { results: [] };
      },
      async run() {
        if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(s)) writeCount++;
        const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
        if (/^INSERT INTO sys_logs/i.test(s)) {
          const [level, action, details, ref] = params;
          logs.push({ id: nextLogId++, level, action, details, ref, created_at: nowStr });
          return { meta: { last_row_id: nextLogId - 1, changes: 1 } };
        }
        if (/^INSERT INTO orders/i.test(s)) {
          const [orderId, totalVnd, email, targetWeb, workerUrl, orderType, pkgId] = params;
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
            pkg_id: pkgId || null
          };
          orders.push(row);
          return { meta: { last_row_id: row.id, changes: 1 } };
        }
        if (/^INSERT INTO order_upgrades/i.test(s)) {
          const [orderId, fromPrice, targetPkgId, amount] = params;
          const row = {
            id: nextUpId++,
            order_id: orderId,
            from_price_vnd: fromPrice,
            target_package_id: targetPkgId,
            upgrade_amount_vnd: Number(amount),
            status: 'pending',
            created_at: nowStr,
            fulfillment_status: 'pending'
          };
          upgrades.push(row);
          return { meta: { last_row_id: row.id, changes: 1 } };
        }
        if (/^INSERT INTO transactions/i.test(s)) {
          const [orderId, amount, paymentMethod, content, notification, status, kind, externalTxId, senderName] = params;
          if (externalTxId && transactions.some((t) => t.external_tx_id === externalTxId)) {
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
          const orderId = params[0];
          const rid = Number(params[params.length - 1]);
          const row = transactions.find((t) => t.id === rid);
          if (!row) return { meta: { changes: 0 } };
          row.order_id = orderId;
          row.status = 'success';
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE transactions SET status = 'success'/i.test(s)) {
          const rid = Number(params[params.length - 1]);
          const row = transactions.find((t) => t.id === rid && t.status === 'unmatched');
          if (!row) return { meta: { changes: 0 } };
          row.status = 'success';
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE transactions SET status =/i.test(s)) {
          const status = params[0];
          const txId = Number(params[params.length - 1]);
          const row = transactions.find((t) => t.id === txId);
          if (!row) return { meta: { changes: 0 } };
          row.status = status;
          if (params.length >= 4 && params[params.length - 2]) row.order_id = params[params.length - 2];
          if (params.length >= 3 && typeof params[1] === 'string') row.review_note = params[1];
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE orders SET fulfillment_status = \?/i.test(s)) {
          const [st, oid] = params;
          const row = orders.find((o) => o.order_id === oid && o.fulfillment_status !== 'fulfilled');
          if (row) row.fulfillment_status = st;
          return { meta: { changes: row ? 1 : 0 } };
        }
        if (/^UPDATE orders SET status = 'success'/i.test(s)) {
          const orderId = params[params.length - 1];
          const row = orders.find((o) => o.order_id === orderId && o.status === 'pending');
          if (!row) return { meta: { changes: 0 } };
          row.status = 'success';
          row.paid_at = nowStr;
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE order_upgrades SET fulfillment_status = \?/i.test(s)) {
          const [st, upId] = params;
          const row = upgrades.find((u) => u.id === Number(upId));
          if (row) row.fulfillment_status = st;
          return { meta: { changes: row ? 1 : 0 } };
        }
        if (/^UPDATE order_upgrades SET status = 'success'/i.test(s)) {
          const [txId, upId] = params;
          const row = upgrades.find((u) => u.id === Number(upId) && u.status === 'pending');
          if (!row) return { meta: { changes: 0 } };
          row.status = 'success';
          row.transaction_id = txId;
          return { meta: { changes: 1 } };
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
    logs,
    getWriteCount: () => writeCount,
    resetWriteCount: () => { writeCount = 0; },
    addOrder(o) {
      const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
      orders.push({
        id: nextOrdRowId++,
        status: 'pending',
        created_at: nowStr,
        order_type: 'new',
        worker_url: 'https://worker.example',
        ...o
      });
    },
    addUpgrade(u) {
      const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
      upgrades.push({
        id: nextUpId++,
        status: 'pending',
        created_at: nowStr,
        ...u
      });
    },
    prepare: makeStmt
  };
}

describe('TinoPay BIDV Open API Webhook & VietQR (VA 963988TOCLYR)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Constant-time auth: chấp nhận Authorization: Apikey & ALLPAY-TOKEN, từ chối sai token / Bearer', () => {
    const token = 'tp_secret_token_32_chars_minimum_ok';
    expect(timingSafeEqualStr(token, token)).toBe(true);
    expect(timingSafeEqualStr(token, 'wrong')).toBe(false);
    expect(timingSafeEqualStr('', '')).toBe(false);

    const reqApiKey = new Request('https://example.com/api/webhook/tinopay', {
      headers: { Authorization: `Apikey ${token}` }
    });
    const reqAllpay = new Request('https://example.com/api/webhook/tinopay', {
      headers: { 'ALLPAY-TOKEN': token }
    });
    const reqBearer = new Request('https://example.com/api/webhook/tinopay', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const reqWrong = new Request('https://example.com/api/webhook/tinopay', {
      headers: { 'ALLPAY-TOKEN': 'wrong-token' }
    });

    expect(authedTinoPay(reqApiKey, token)).toBe(true);
    expect(authedTinoPay(reqAllpay, token)).toBe(true);
    expect(authedTinoPay(reqBearer, token)).toBe(false);
    expect(authedTinoPay(reqWrong, token)).toBe(false);
  });

  it('2. Payload TinoPay BIDV mẫu khớp đơn chính xác theo code (DH...) + transferAmount & idempotency transaction_id', async () => {
    const db = createMockD1();
    const bgTasks = [];
    const ctx = { waitUntil: (p) => bgTasks.push(p) };
    const fulfillCalls = [];
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      if (String(url).includes('/api/internal/auto_fulfill')) {
        fulfillCalls.push(JSON.parse(init.body || '{}'));
        return new Response(JSON.stringify({ ok: true, results: { fulfilled: ['DH1234567890'] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    db.addOrder({ order_id: 'DH1234567890', total_vnd: 150000, email: 'bidv@test.com' });
    const env = {
      DB: db,
      WEB_API_SECRET: 'web-sec',
      WEB_API_SECRET2: 'web-sec-2',
      TINOPAY_WEBHOOK_TOKEN: 'tp_tok_123456',
      TINOPAY_ALLOWED_VAS: '963988TOCLYR'
    };

    const samplePayload = {
      transaction_id: '20261227203338000006',
      gateway: 'BIDV',
      transactionDate: '2026-12-27 20:33:38',
      accountNumber: '8847917598',
      code: 'DH1234567890',
      content: 'DH1234567890 chuyen tien mua goi',
      transferType: 'in',
      transferAmount: 150000,
      referenceCode: '0551dTCO-82LiomOss',
      virtualAccount: '963988TOCLYR'
    };

    // Route cũ /api/mbbank & /api/payment_notes/allocate phải trả 404 (đã dọn sạch)
    const oldMb = await paymentWorker.fetch(
      new Request('https://pay.example/api/mbbank', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(samplePayload) }),
      env,
      ctx
    );
    expect(oldMb.status).toBe(404);
    const oldAlloc = await paymentWorker.fetch(
      new Request('https://pay.example/api/payment_notes/allocate', { method: 'POST', headers: { Authorization: 'Bearer web-sec' }, body: '{}' }),
      env,
      ctx
    );
    expect(oldAlloc.status).toBe(404);

    // Sai token -> 401
    const unauth = await paymentWorker.fetch(
      new Request('https://pay.example/api/webhook/tinopay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'ALLPAY-TOKEN': 'bad' },
        body: JSON.stringify(samplePayload)
      }),
      env,
      ctx
    );
    expect(unauth.status).toBe(401);

    // Lần 1: hợp lệ -> 200, khớp đơn + cấp link
    const okRes = await paymentWorker.fetch(
      new Request('https://pay.example/api/webhook/tinopay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Apikey tp_tok_123456' },
        body: JSON.stringify(samplePayload)
      }),
      env,
      ctx
    );
    await Promise.all(bgTasks.splice(0));
    const okJson = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okJson.status).toBe('success');
    expect(okJson.orderId).toBe('DH1234567890');
    expect(okJson.matchedBy).toBe('order_id');
    expect(db.orders.find((o) => o.order_id === 'DH1234567890').status).toBe('success');
    expect(fulfillCalls).toHaveLength(1);

    // Lần 2: TinoPay retry trùng transaction_id -> 200 duplicate, không tạo thêm dòng D1, không cấp link lần 2
    const dupRes = await paymentWorker.fetch(
      new Request('https://pay.example/api/webhook/tinopay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'ALLPAY-TOKEN': 'tp_tok_123456' },
        body: JSON.stringify(samplePayload)
      }),
      env,
      ctx
    );
    await Promise.all(bgTasks.splice(0));
    const dupJson = await dupRes.json();
    expect(dupRes.status).toBe(200);
    expect(dupJson.status).toBe('duplicate_payment');
    expect(dupJson.duplicate).toBe(true);
    expect(db.transactions).toHaveLength(1);
    expect(fulfillCalls).toHaveLength(1);
  });

  it('3. Bỏ qua tiền ra (transferType: "out") và lọc VA ngoài TINOPAY_ALLOWED_VAS (đều trả HTTP 200)', async () => {
    const db = createMockD1();
    db.addOrder({ order_id: 'DHOUT0000001', total_vnd: 100000 });
    const env = { DB: db };
    const cfg = { TINOPAY_ALLOWED_VAS: ['963988TOCLYR'] };

    const outRes = await matchWebhookTransaction(env, cfg, null, {
      transaction_id: 'TX_OUT_01',
      gateway: 'BIDV',
      transferType: 'out',
      transferAmount: 100000,
      code: 'DHOUT0000001',
      virtualAccount: '963988TOCLYR'
    });
    expect(outRes.ok).toBe(true);
    expect(outRes.ignored).toBe(true);
    expect(outRes.reason).toBe('outgoing_transfer');

    const wrongVaRes = await matchWebhookTransaction(env, cfg, null, {
      transaction_id: 'TX_VA_02',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 100000,
      code: 'DHOUT0000001',
      virtualAccount: '963988OTHER9'
    });
    expect(wrongVaRes.ok).toBe(true);
    expect(wrongVaRes.ignored).toBe(true);
    expect(wrongVaRes.reason).toBe('virtual_account_not_allowed');

    expect(db.transactions).toHaveLength(0);
    expect(db.orders[0].status).toBe('pending');
  });

  it('4. Nội dung CK rỗng (content: "", code: null) KHÔNG trả 400 — lưu D1, fallback 1 đơn hoặc báo Telegram', async () => {
    const db = createMockD1();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = fetchMock;

    db.addOrder({ order_id: 'DHONLY000001', total_vnd: 90000, email: 'only@test.com' });
    const envReview = { DB: db, TELEGRAM_BOT_TOKEN: 'tg_t', TELEGRAM_CHAT_ID: 'chat_1', AUTO_MATCH_SINGLE_FALLBACK: 'review' };
    const rRev = await matchWebhookTransaction(envReview, {}, null, {
      transaction_id: 'TX_EMPTY_01',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 90000,
      content: '',
      code: null,
      virtualAccount: '963988TOCLYR'
    });
    expect(rRev.ok).toBe(true);
    expect(rRev.status).toBe('success_review');
    expect(db.transactions).toHaveLength(1);
    expect(db.transactions[0].notification).toContain('963988TOCLYR');

    // Auto fallback khi 1 đơn duy nhất trùng số tiền
    const rAuto = await matchWebhookTransaction({ DB: db }, {}, null, {
      transaction_id: 'TX_EMPTY_02',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 90000,
      content: '',
      code: null,
      virtualAccount: '963988TOCLYR'
    });
    expect(rAuto.status).toBe('success');
    expect(rAuto.matchedBy).toBe('single_pending_fallback');

    // 0 đơn khớp -> unmatched + Telegram alert
    const rZero = await matchWebhookTransaction({ DB: db, TELEGRAM_BOT_TOKEN: 'tg_t', TELEGRAM_CHAT_ID: 'chat_1' }, {}, null, {
      transaction_id: 'TX_EMPTY_03',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 777000,
      content: '',
      code: null,
      virtualAccount: '963988TOCLYR'
    });
    expect(rZero.status).toBe('unmatched');
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes('sendMessage'))).toHaveLength(2);
  });

  it('5. Tiền vào trước, nâng gói, ưu tiên DH... chính xác khi nhiều đơn trùng tiền, duyệt Telegram & Admin', async () => {
    const db = createMockD1();
    const bgTasks = [];
    const ctx = { waitUntil: (p) => bgTasks.push(p) };
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true, results: { fulfilled: [] } }), { status: 200 }));

    const env = {
      DB: db,
      WEB_API_SECRET: 'ws',
      WEB_API_SECRET2: 'ws2',
      TINOPAY_WEBHOOK_TOKEN: 'tp_e2e_tok'
    };
    const call = async (urlPath, method, body, hdr = { Authorization: 'Bearer ws' }) => {
      const res = await paymentWorker.fetch(
        new Request(`https://pay.example${urlPath}`, {
          method,
          headers: { 'Content-Type': 'application/json', ...hdr },
          body: body ? JSON.stringify(body) : undefined
        }),
        env,
        ctx
      );
      const data = await res.json();
      await Promise.all(bgTasks.splice(0));
      return { status: res.status, data };
    };

    // 5A. 2 đơn cùng 70.000đ -> webhook mang mã đơn B phải khớp đích danh đơn B
    await call('/api/orders', 'POST', { orderId: 'DHAORDER0001', totalVnd: 70000, email: 'a@test.com' });
    await call('/api/orders', 'POST', { orderId: 'DHBORDER0002', totalVnd: 70000, email: 'b@test.com' });
    const matchB = await call('/api/webhook/tinopay', 'POST', {
      transaction_id: 'TP_B_01',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 70000,
      code: 'DHBORDER0002',
      content: 'DHBORDER0002 chuyen tien',
      virtualAccount: '963988TOCLYR'
    }, { Authorization: 'Apikey tp_e2e_tok' });
    expect(matchB.data.status).toBe('success');
    expect(matchB.data.orderId).toBe('DHBORDER0002');
    expect(db.orders.find((o) => o.order_id === 'DHAORDER0001').status).toBe('pending');

    // 5B. Tiền vào trước, đơn tạo sau -> tự khớp khi /api/orders tới
    await call('/api/webhook/tinopay', 'POST', {
      transaction_id: 'TP_EARLY_01',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 80000,
      code: 'DHEARLY00003',
      content: 'DHEARLY00003',
      virtualAccount: '963988TOCLYR'
    }, { Authorization: 'Apikey tp_e2e_tok' });
    const createdEarly = await call('/api/orders', 'POST', { orderId: 'DHEARLY00003', totalVnd: 80000, email: 'e@test.com' });
    expect(createdEarly.data.orderStatus).toBe('success');

    // 5C. Nâng gói
    await call('/api/upgrades', 'POST', { orderId: 'DHBORDER0002', targetPackageId: 'vip-2', amount: 50000 });
    const upRes = await call('/api/webhook/tinopay', 'POST', {
      transaction_id: 'TP_UP_01',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 50000,
      code: 'DHBORDER0002',
      content: 'DHBORDER0002',
      virtualAccount: '963988TOCLYR'
    }, { Authorization: 'Apikey tp_e2e_tok' });
    expect(upRes.data.status).toBe('upgrade_success');

    // 5D. Duyệt 1 chạm Telegram cho đơn A còn chờ
    const unm = await call('/api/webhook/tinopay', 'POST', {
      transaction_id: 'TP_UNM_01',
      gateway: 'BIDV',
      transferType: 'in',
      transferAmount: 70000,
      content: 'khach quen ghi ma',
      virtualAccount: '963988TOCLYR'
    }, { Authorization: 'Apikey tp_e2e_tok' });
    const tgCb = await call('/api/telegram/callback', 'POST', {
      callback_query: { id: 'cb1', data: `approve_tx:${unm.data.transactionId}:DHAORDER0001` }
    }, {});
    expect(tgCb.data.status).toBe('approved');
    expect(db.orders.find((o) => o.order_id === 'DHAORDER0001').status).toBe('success');
  });

  it('6. Làm sạch mã nguồn: dùng BIDV VA 963988TOCLYR / BIN 970418, không còn tàn dư MBBank/MacroDroid/20 câu trung tính & giữ nguyên Zalo 0917678211', () => {
    const custJs = fs.readFileSync(path.resolve(process.cwd(), 'src/customer.js'), 'utf8');
    const proxyJs = fs.readFileSync(path.resolve(process.cwd(), 'public/_worker.js'), 'utf8');
    const viteCfg = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.js'), 'utf8');
    const adminHtml = fs.readFileSync(path.resolve(process.cwd(), 'admin.html'), 'utf8');
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

    expect(custJs).toContain("bin: '970418'");
    expect(custJs).toContain("accountNumber: '963988TOCLYR'");
    expect(custJs).toContain('api.tino.vn/vietqr/img');
    expect(custJs).toContain('buildVietQrEmvPayload');
    expect(custJs).not.toMatch(/mbbank|MB BANK|970422|ensureBankPaymentNote|payment_note|orderIdRowHtml/i);

    // Kiểm tra thứ tự thông tin Bank: Ngân hàng -> Chủ TK -> Số TK -> Số tiền (bỏ Mã đơn)
    const paySection = custJs.slice(custJs.indexOf("if (m === 'bank') {"), custJs.indexOf('} else {', custJs.indexOf("if (m === 'bank') {")));
    const idxName = paySection.indexOf("t('bank_name', lang)");
    const idxOwner = paySection.indexOf("t('bank_owner', lang)");
    const idxNum = paySection.indexOf("t('bank_num', lang)");
    const idxAmt = paySection.indexOf("t('copy_amount', lang)");
    expect(idxName).toBeGreaterThan(-1);
    expect(idxOwner).toBeGreaterThan(idxName);
    expect(idxNum).toBeGreaterThan(idxOwner);
    expect(idxAmt).toBeGreaterThan(idxNum);
    expect(paySection).not.toContain("order_id_label");

    expect(viteCfg).toContain('bidv-963988TOCLYR-compact.png');
    expect(viteCfg).not.toMatch(/mbbank|0917678211/i);

    expect(proxyJs).toContain('963988TOCLYR');
    expect(proxyJs).toContain('api.tino.vn/vietqr/img');
    const vietQrSection = proxyJs.slice(proxyJs.indexOf('/api/vietqr-image'), proxyJs.indexOf('/assets/qr/alipay.jpg'));
    expect(vietQrSection).not.toMatch(/mbbank|0917678211/i);
    expect(proxyJs).toContain('Zalo: 0917678211');

    expect(adminHtml).not.toMatch(/MacroDroid|mOPaymentNoteRow/i);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/admin/payment-notes.js'))).toBe(false);

    // Giữ nguyên số Zalo hỗ trợ
    expect(indexHtml).toContain('https://zalo.me/0917678211');
    expect(custJs).toContain('https://zalo.me/0917678211');
  });

  it('7. Lớp 2 Pull Fallback (TINOPAY_API_TOKEN): 0 ghi D1 khi nhàn rỗi hoặc không có GD mới; cứu được webhook HTTP 0 & chống trùng khi webhook bắn trễ', async () => {
    const db = createMockD1();
    const bgTasks = [];
    const ctx = { waitUntil: (p) => bgTasks.push(p) };
    const env = {
      DB: db,
      WEB_API_SECRET: 'ws',
      WEB_API_SECRET2: 'ws2',
      TINOPAY_WEBHOOK_TOKEN: 'tp_wh_tok',
      TINOPAY_API_TOKEN: 'tp_api_tok_64',
      TINOPAY_ALLOWED_VAS: '963988TOCLYR'
    };
    const cfg = {
      WEB_API_SECRET2: 'ws2',
      TINOPAY_API_TOKEN: 'tp_api_tok_64',
      TINOPAY_API_BASE: 'https://pay.tino.vn',
      TINOPAY_ALLOWED_VAS: ['963988TOCLYR']
    };

    // 7A. Không có đơn pending -> 0 gọi API TinoPay, 0 ghi D1
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
    db.resetWriteCount();
    const idleRes = await syncMissedTinoPayTransactions(env, cfg, ctx);
    expect(idleRes.checked).toBe(false);
    expect(idleRes.reason).toBe('no_pending_orders');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.getWriteCount()).toBe(0);

    // 7B. Có đơn pending > 30s, TinoPay chỉ trả GD đã có trong D1 -> có gọi GET nhưng 0 ghi D1
    const olderTs = new Date(Date.now() + 7 * 3600 * 1000 - 120000).toISOString().slice(0, 19).replace('T', ' ');
    db.addOrder({ order_id: 'DHPULL000001', total_vnd: 80000, created_at: olderTs, email: 'pull@test.com' });
    db.transactions.push({
      id: 1,
      order_id: 'DHOLD0000001',
      amount: 50000,
      external_tx_id: 'TX_ALREADY_SEEN',
      status: 'success',
      created_at: olderTs
    });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      data: [{
        transaction_id: 'TX_ALREADY_SEEN',
        gateway: 'bidv',
        transferType: 'in',
        transferAmount: 50000,
        virtualAccount: '963988TOCLYR',
        code: 'DHOLD0000001',
        content: 'DHOLD0000001'
      }]
    }), { status: 200 }));

    db.resetWriteCount();
    const noNewRes = await syncMissedTinoPayTransactions(env, cfg, ctx);
    expect(noNewRes.checked).toBe(true);
    expect(noNewRes.processed).toBe(0);
    expect(noNewRes.matched).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('https://pay.tino.vn/api/transactions');
    expect(String(fetchMock.mock.calls[0][0])).toContain('virtual_account=963988TOCLYR');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tp_api_tok_64');
    expect(db.getWriteCount()).toBe(0);

    // 7C. Webhook bị HTTP 0 -> Cron scheduled() kéo GD mới về, khớp đơn DHPULL000001 & gọi auto_fulfill 1 lần
    const fulfillCalls = [];
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const u = String(url);
      if (u.includes('pay.tino.vn/api/transactions')) {
        return new Response(JSON.stringify({
          data: [{
            transaction_id: 'TX_MISSED_BY_HTTP0',
            gateway: 'bidv',
            transferType: 'in',
            transferAmount: 80000,
            virtualAccount: '963988TOCLYR',
            code: 'DHPULL000001',
            content: 'ZP999 DHPULL000001',
            referenceCode: 'REF_MISS_01'
          }]
        }), { status: 200 });
      }
      if (u.includes('/api/internal/auto_fulfill')) {
        fulfillCalls.push(JSON.parse(init.body || '{}'));
        return new Response(JSON.stringify({ ok: true, results: { fulfilled: ['DHPULL000001'] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await paymentWorker.scheduled({}, env, ctx);
    await Promise.all(bgTasks.splice(0));
    expect(db.orders.find((o) => o.order_id === 'DHPULL000001').status).toBe('success');
    expect(fulfillCalls).toHaveLength(1);

    // 7D. Sau đó TinoPay retry Webhook lần 2 gửi lại ĐÚNG TX_MISSED_BY_HTTP0 -> 200 duplicate, 0 ghi thêm, không fulfill lần 2
    db.resetWriteCount();
    const lateWh = await paymentWorker.fetch(
      new Request('https://pay.example/api/webhook/tinopay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Apikey tp_wh_tok' },
        body: JSON.stringify({
          transaction_id: 'TX_MISSED_BY_HTTP0',
          gateway: 'bidv',
          transferType: 'in',
          transferAmount: 80000,
          virtualAccount: '963988TOCLYR',
          code: 'DHPULL000001',
          content: 'ZP999 DHPULL000001',
          referenceCode: 'REF_MISS_01'
        })
      }),
      env,
      ctx
    );
    await Promise.all(bgTasks.splice(0));
    const lateJson = await lateWh.json();
    expect(lateWh.status).toBe(200);
    expect(lateJson.duplicate).toBe(true);
    expect(lateJson.status).toBe('duplicate_payment');
    expect(db.getWriteCount()).toBe(0);
    expect(fulfillCalls).toHaveLength(1);
  });

  it('8. Giao diện quá 5 phút trấn an khách & sửa dứt điểm lỗi kẹt header .nav-hidden', async () => {
    const custJs = fs.readFileSync(path.resolve(process.cwd(), 'src/customer.js'), 'utf8');
    const i18nJs = fs.readFileSync(path.resolve(process.cwd(), 'src/i18n.js'), 'utf8');

    // UI quá 5 phút có copy mã đơn + nút Kiểm tra lại ngay + thông điệp trấn an (không hỏi "Bạn đã chuyển khoản chưa?")
    expect(custJs).toContain('id="pendingTimeoutOrderWrap"');
    expect(custJs).toContain('id="btnRecheckPendingOrder"');
    expect(custJs).toContain('recheckPendingOrderNow');
    expect(i18nJs).toContain('Đang chờ đồng bộ xác nhận từ ngân hàng');
    expect(i18nJs).toContain('tiền của bạn hoàn toàn an toàn');
    expect(i18nJs).not.toContain('Bạn đã chuyển khoản chưa?');
    expect(i18nJs).toContain('pending_recheck_btn');
    expect(i18nJs).toContain('pending_timeout_order_label');

    // Header refresh được gọi khi rời checkout / chuyển portal / sau applyRouteScroll
    expect(custJs).toContain('co.closest(\'#view-store\')?.classList.contains(\'active\')');
    const enterPortalBlock = custJs.slice(custJs.indexOf('function enterPortal('), custJs.indexOf('async function openPortalByOrderId('));
    expect(enterPortalBlock).toContain('updateFloatingSupportVisibility()');
    const showLandingBlock = custJs.slice(custJs.indexOf('function showLandingPage('), custJs.indexOf('function scrollToPolicySection('));
    expect(showLandingBlock).toContain('updateFloatingSupportVisibility()');
    const applyScrollBlock = custJs.slice(custJs.indexOf('function applyRouteScroll('), custJs.indexOf('function updateFloatingSupportVisibility('));
    expect(applyScrollBlock).toContain('updateFloatingSupportVisibility()');
  });
});
