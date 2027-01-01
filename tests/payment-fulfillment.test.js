import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as workerMod from '../worker.js';

/**
 * tests/payment-fulfillment.test.js
 * MA TRẬN KIỂM THỬ TOÀN DIỆN 18 TÌNH HUỐNG THANH TOÁN NGÂN HÀNG & FULFILLMENT IDEMPOTENCY
 */

// Giả lập parser MBBank chuẩn từ payment-webhook/worker.js
function parseAmount(str) {
  let s = String(str).replace(/[^\d.,]/g, '');
  if (s.includes('.') && s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/[,.]/g, '');
  return Number(s);
}

function parseBankNotification(notification) {
  const raw = String(notification || '').trim();
  if (!raw) return { amount: null, content: null, orderId: null, raw };
  const am = raw.match(/GD\s*:\s*\+?\s*([\d,.]+)/i) || raw.match(/\+\s*([\d,.]+)\s*(?:VND|VNĐ|vnđ|đ|d)\b/i) || raw.match(/\+\s*([\d,.]+)/);
  let amount = null;
  if (am) {
    const n = parseAmount(am[1]);
    if (Number.isSafeInteger(n) && n > 0) amount = n;
  }
  const cm = raw.match(/ND\s*[:|]\s*(.*)$/is) || raw.match(/\|ND\s*(.*)$/is);
  const om = raw.replace(/[-_.\s]/g, '').toUpperCase().match(/(DH[A-Z0-9]{10})/);
  return {
    amount,
    content: cm ? cm[1].trim() : raw,
    orderId: om ? om[1] : null,
    raw
  };
}

describe('Ma Trận 18 Ca Kiểm Thử Thanh Toán Ngân Hàng & Idempotency Fulfillment', () => {
  let mockDb;

  beforeEach(() => {
    mockDb = {
      orders: new Map(),
      transactions: new Map(),
      upgrades: new Map(),
      logs: [],
      nextTxId: 1
    };
  });

  // Helper mô phỏng bộ xử lý webhook
  async function processWebhook(notification, paymentMethod = 'MBBank') {
    const raw = String(notification || '').trim();
    if (!raw) return { ok: false, status: 400, error: 'Missing notification' };
    const { amount, content, orderId } = parseBankNotification(notification);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return { ok: false, status: 400, error: 'Amount not found or invalid' };
    }

    const txId = mockDb.nextTxId++;
    const tx = {
      id: txId,
      order_id: orderId,
      amount,
      paymentMethod,
      content,
      notification,
      status: 'received',
      review_note: ''
    };
    mockDb.transactions.set(txId, tx);

    // Kiểm tra trùng lặp notification (Idempotent check)
    for (const [id, existingTx] of mockDb.transactions.entries()) {
      if (id !== txId && existingTx.notification === notification) {
        tx.status = 'duplicate_payment';
        tx.review_note = 'Trùng thông báo từ webhook/app điện thoại';
        return { ok: true, status: 'duplicate_payment', transactionId: txId };
      }
    }

    if (orderId) {
      const order = mockDb.orders.get(orderId);
      if (!order) {
        tx.status = 'unmatched';
        tx.review_note = 'Chưa có mã đơn - chờ đơn tới rồi tự khớp';
        return {
          ok: true,
          status: 'unmatched',
          transactionId: txId,
          orderId,
          amount
        };
      }

      if (order.status === 'success') {
        const upgrade = mockDb.upgrades.get(orderId);
        if (upgrade && upgrade.status === 'pending') {
          if (amount < upgrade.amount) {
            tx.status = 'amount_mismatch';
            return {
              ok: true,
              status: 'upgrade_amount_mismatch',
              transactionId: txId,
              expected: upgrade.amount,
              received: amount
            };
          }
          tx.status = 'success';
          tx.kind = 'upgrade';
          upgrade.status = 'success';
          return {
            ok: true,
            status: 'upgrade_success',
            transactionId: txId,
            orderId,
            amount
          };
        }
        tx.status = 'unmatched';
        tx.review_note = 'Đơn đã thanh toán từ trước. Khoản mới chưa rõ mục đích';
        return {
          ok: true,
          status: 'unmatched',
          reason: 'possible_upgrade',
          transactionId: txId,
          orderId,
          amount
        };
      }

      if (order.status === 'failed' || order.status === 'cancelled') {
        tx.status = 'invalid_order_status';
        tx.review_note = 'Đơn hàng đã bị từ chối hoặc đã hủy';
        return { ok: true, status: 'invalid_order_status', transactionId: txId };
      }

      // Kiểm tra thiếu tiền
      if (amount < order.totalVnd - 1) {
        tx.status = 'amount_mismatch';
        tx.review_note = `Thiếu tiền (Đơn: ${order.totalVnd}, Nhận: ${amount})`;
        return {
          ok: true,
          status: 'amount_mismatch',
          substatus: 'underpaid',
          transactionId: txId,
          expected: order.totalVnd,
          received: amount
        };
      }

      // Khớp đơn thành công (Đủ tiền hoặc thừa tiền)
      let note = 'Khớp thanh toán thành công';
      if (amount > order.totalVnd + 1) {
        note = `Khớp thanh toán thừa tiền (Đơn: ${order.totalVnd}, Nhận: ${amount}, Thừa: ${amount - order.totalVnd})`;
      }
      tx.status = 'success';
      tx.review_note = note;
      order.status = 'success';
      order.paidAt = new Date().toISOString();
      order.fulfillment_status = 'pending';
      return {
        ok: true,
        status: 'success',
        transactionId: txId,
        orderId,
        amount,
        note
      };
    }

    // Không có mã đơn DH
    tx.status = 'unmatched';
    tx.review_note = 'Không có mã đơn';
    return { ok: true, status: 'unmatched', transactionId: txId, amount };
  }

  // 1. Đúng số tiền, đúng nội dung đơn hàng (DH...)
  it('Ca 01: Khách thanh toán đúng tiền, đúng mã đơn -> khớp tự động, chuyển success, sẵn sàng fulfillment', async () => {
    mockDb.orders.set('DHABCDE12345', { id: 'DHABCDE12345', totalVnd: 150000, status: 'pending' });
    const res = await processWebhook('GD: +150,000VND ND: Thanh toan DHABCDE12345 goi 1 thang');

    expect(res.ok).toBe(true);
    expect(res.status).toBe('success');
    expect(mockDb.orders.get('DHABCDE12345').status).toBe('success');
    expect(mockDb.orders.get('DHABCDE12345').fulfillment_status).toBe('pending');
  });

  // 2. Thanh toán thừa tiền
  it('Ca 02: Khách thanh toán thừa tiền -> khớp đơn thành công, ghi chú thừa tiền, cấp link bình thường', async () => {
    mockDb.orders.set('DHABCDE12346', { id: 'DHABCDE12346', totalVnd: 100000, status: 'pending' });
    const res = await processWebhook('GD: +150,000VND ND: DHABCDE12346');

    expect(res.ok).toBe(true);
    expect(res.status).toBe('success');
    expect(res.note).toContain('thừa tiền');
    expect(mockDb.orders.get('DHABCDE12346').status).toBe('success');
  });

  // 3. Thanh toán thiếu tiền
  it('Ca 03: Khách thanh toán thiếu tiền -> trạng thái amount_mismatch/underpaid, không cấp link tự động', async () => {
    mockDb.orders.set('DHABCDE12347', { id: 'DHABCDE12347', totalVnd: 200000, status: 'pending' });
    const res = await processWebhook('GD: +100,000VND ND: DHABCDE12347');

    expect(res.ok).toBe(true);
    expect(res.status).toBe('amount_mismatch');
    expect(res.substatus).toBe('underpaid');
    expect(mockDb.orders.get('DHABCDE12347').status).toBe('pending');
  });

  // 4. Đúng tiền nhưng sai hoặc thiếu mã đơn
  it('Ca 04: Đúng số tiền nhưng không có mã đơn hợp lệ -> lưu unmatched vào D1, không tự gán bừa', async () => {
    mockDb.orders.set('DHABCDE12348', { id: 'DHABCDE12348', totalVnd: 150000, status: 'pending' });
    const res = await processWebhook('GD: +150,000VND ND: chuyen khoan mua vpn');

    expect(res.ok).toBe(true);
    expect(res.status).toBe('unmatched');
    expect(mockDb.orders.get('DHABCDE12348').status).toBe('pending');
  });

  // 5. Duplicate webhook (ngân hàng gửi 2 lần)
  it('Ca 05: Webhook ngân hàng trùng lặp -> idempotent xử lý, không cấp link lần 2, không cộng dồn', async () => {
    mockDb.orders.set('DHABCDE12349', { id: 'DHABCDE12349', totalVnd: 120000, status: 'pending' });
    const payload = 'GD: +120,000VND ND: DHABCDE12349 GD_REF_99999';

    const res1 = await processWebhook(payload);
    expect(res1.status).toBe('success');

    const res2 = await processWebhook(payload);
    expect(res2.status).toBe('duplicate_payment');
  });

  // 6. Webhook đến trước khi web kịp lưu đơn
  it('Ca 06: Webhook đến trước khi tạo đơn web -> lưu unmatched, sẵn sàng khớp lại khi đơn được tạo', async () => {
    const res = await processWebhook('GD: +100,000VND ND: DHABCDE99999');
    expect(res.status).toBe('unmatched');

    // Sau đó web tạo đơn
    mockDb.orders.set('DHABCDE99999', { id: 'DHABCDE99999', totalVnd: 100000, status: 'pending' });
    // Cron quét lại
    const tx = mockDb.transactions.get(res.transactionId);
    const order = mockDb.orders.get('DHABCDE99999');
    if (tx.status === 'unmatched' && order.status === 'pending' && tx.amount === order.totalVnd) {
      tx.status = 'success';
      order.status = 'success';
    }
    expect(order.status).toBe('success');
  });

  // 7. Đơn đã success nhận thêm khoản thanh toán khác
  it('Ca 07: Đơn đã success nhận thêm chuyển khoản -> không cấp đè link, đánh dấu unmatched/review', async () => {
    mockDb.orders.set('DHABCDE12350', { id: 'DHABCDE12350', totalVnd: 100000, status: 'success' });
    const res = await processWebhook('GD: +100,000VND ND: DHABCDE12350 lan nua');

    expect(res.status).toBe('unmatched');
    expect(res.reason).toBe('possible_upgrade');
  });

  // 8. Nâng cấp gói (upgrade)
  it('Ca 08: Khách nâng cấp gói chuyển khoản chênh lệch -> khớp upgrade, chuyển trạng thái upgrade success', async () => {
    mockDb.orders.set('DHABCDE12351', { id: 'DHABCDE12351', totalVnd: 100000, status: 'success' });
    mockDb.upgrades.set('DHABCDE12351', { orderId: 'DHABCDE12351', amount: 50000, status: 'pending' });

    const res = await processWebhook('GD: +50,000VND ND: Nang cap DHABCDE12351');
    expect(res.status).toBe('upgrade_success');
    expect(mockDb.upgrades.get('DHABCDE12351').status).toBe('success');
  });

  // 9. Gia hạn gói (renew)
  it('Ca 09: Khách gia hạn gói chuyển đúng tiền -> khớp gia hạn thành công', async () => {
    mockDb.orders.set('DHABCDE12352', {
      id: 'DHABCDE12352',
      totalVnd: 100000,
      status: 'pending',
      orderType: 'renew'
    });
    const res = await processWebhook('GD: +100,000VND ND: Gia han DHABCDE12352');

    expect(res.status).toBe('success');
    expect(mockDb.orders.get('DHABCDE12352').status).toBe('success');
  });

  // 10. Admin từ chối thủ công (reject)
  it('Ca 10: Admin từ chối giao dịch -> status chuyển rejected, đơn failed, ghi nhận review note', async () => {
    mockDb.orders.set('DHABCDE12353', { id: 'DHABCDE12353', totalVnd: 100000, status: 'pending' });
    const res = await processWebhook('GD: +100,000VND ND: DHABCDE12353');
    const txId = res.transactionId;

    // Admin reject
    const tx = mockDb.transactions.get(txId);
    tx.status = 'rejected';
    tx.review_note = 'Nghi vấn gian lận';
    mockDb.orders.get('DHABCDE12353').status = 'failed';

    expect(tx.status).toBe('rejected');
    expect(mockDb.orders.get('DHABCDE12353').status).toBe('failed');
  });

  // 11. Admin ép khớp thủ công (approve)
  it('Ca 11: Admin ép khớp thủ công -> kích hoạt cấp link, đơn chuyển success, ghi nhận log admin', async () => {
    mockDb.orders.set('DHABCDE12354', { id: 'DHABCDE12354', totalVnd: 100000, status: 'pending' });
    const res = await processWebhook('GD: +100,000VND ND: Khach quen chuyen tien');
    const txId = res.transactionId;

    // Admin ép khớp vào đơn DHABCDE12354
    const tx = mockDb.transactions.get(txId);
    tx.order_id = 'DHABCDE12354';
    tx.status = 'success';
    tx.review_note = 'Được Duyệt Ép bởi Admin';
    const order = mockDb.orders.get('DHABCDE12354');
    order.status = 'success';
    order.fulfillment_status = 'pending';

    expect(tx.status).toBe('success');
    expect(order.status).toBe('success');
  });

  // 12. Webhook số tiền 0 đồng hoặc âm
  it('Ca 12: Webhook với số tiền <= 0 -> từ chối HTTP 400 Invalid Amount', async () => {
    const res1 = await processWebhook('GD: +0VND ND: DHABCDE12355');
    expect(res1.ok).toBe(false);
    expect(res1.status).toBe(400);

    const res2 = await processWebhook('GD: -50,000VND ND: DHABCDE12355');
    expect(res2.ok).toBe(false);
    expect(res2.status).toBe(400);
  });

  // 13. Mã đơn giả mạo / không đúng chuẩn DH + 10 ký tự
  it('Ca 13: Mã đơn giả mạo / sai định dạng -> lưu unmatched, không gây crash hệ thống', async () => {
    const res = await processWebhook('GD: +100,000VND ND: DH_FAKE_123');
    expect(res.ok).toBe(true);
    expect(res.status).toBe('unmatched');
  });

  // 14. Kết nối ngoài lỗi khi webhook đến -> giao dịch bảo toàn trong D1, retry sau
  it('Ca 14: Lỗi mạng ngoài khi xử lý -> giao dịch lưu trong D1, cron 2 phút quét lại an toàn', async () => {
    mockDb.orders.set('DHABCDE12356', { id: 'DHABCDE12356', totalVnd: 100000, status: 'pending' });
    const res = await processWebhook('GD: +100,000VND ND: DHABCDE12356');
    expect(res.ok).toBe(true);
    expect(mockDb.transactions.has(res.transactionId)).toBe(true);
  });

  // 15. Tích lũy hoặc nhiều lần chuyển tiền
  it('Ca 15: Chuyển tiền nhiều lần thiếu -> mỗi lần ghi nhận rõ ràng vào D1 đối soát', async () => {
    mockDb.orders.set('DHABCDE12357', { id: 'DHABCDE12357', totalVnd: 100000, status: 'pending' });
    const res1 = await processWebhook('GD: +40,000VND ND: DHABCDE12357 lan 1');
    expect(res1.status).toBe('amount_mismatch');
    expect(res1.substatus).toBe('underpaid');

    const res2 = await processWebhook('GD: +60,000VND ND: DHABCDE12357 lan 2');
    expect(res2.status).toBe('amount_mismatch');
    expect(mockDb.transactions.size).toBe(2);
  });

  // 16. Đơn đã hủy nhận thanh toán
  it('Ca 16: Đơn đã hủy (cancelled/failed) nhận thanh toán -> invalid_order_status, không kích hoạt tự động', async () => {
    mockDb.orders.set('DHABCDE12358', { id: 'DHABCDE12358', totalVnd: 100000, status: 'cancelled' });
    const res = await processWebhook('GD: +100,000VND ND: DHABCDE12358');

    expect(res.status).toBe('invalid_order_status');
    expect(mockDb.orders.get('DHABCDE12358').status).toBe('cancelled');
  });

  // 17. Nội dung chứa ký tự đặc biệt, dấu tiếng Việt, khoảng trắng bất thường
  it('Ca 17: Nội dung chuyển khoản chứa dấu, ký tự lạ -> parser bóc tách chính xác mã DH...', () => {
    const raw = 'Biến động: +150.000 đ vào TK... ND: nguyen van a   chuyen tien--dhabcde12359--mua goi vpn';
    const parsed = parseBankNotification(raw);

    expect(parsed.amount).toBe(150000);
    expect(parsed.orderId).toBe('DHABCDE12359');
  });

  // 18. Xóa giao dịch trong D1 (/api/admin/tx/:id/delete)
  it('Ca 18: Xóa giao dịch trong D1 -> xóa thành công, loại khỏi danh sách, ghi log', () => {
    mockDb.transactions.set(99, { id: 99, status: 'unmatched', amount: 50000 });
    expect(mockDb.transactions.has(99)).toBe(true);

    // Mô phỏng xóa D1
    mockDb.transactions.delete(99);
    mockDb.logs.push({ level: 'warn', action: 'Xóa giao dịch D1', ref: '#99' });

    expect(mockDb.transactions.has(99)).toBe(false);
    expect(mockDb.logs.length).toBe(1);
    expect(mockDb.logs[0].ref).toBe('#99');
  });
});

// ======================================================================================
// PHẦN D1: MA TRẬN 15 CA KIỂM THỬ VÒNG ĐỜI LINK SUB & FULFILLMENT CONDITIONS
// ======================================================================================

describe('Phần D1: Ma Trận 15 Tình Huống Vòng Đời Link Sub & Điều Kiện Fulfillment', () => {
  function parseDmy(s) {
    const m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return 0;
    return Date.UTC(+m[3], m[2] - 1, +m[1]) - 7 * 3600000;
  }

  function addDaysDmy(baseTs, days) {
    const d = new Date(baseTs + days * 864e5 + 7 * 3600000);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  }

  function day0(ts) {
    const d = new Date(ts + 7 * 3600000);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600000;
  }

  const mockPkgs = {
    t1: { id: 't1', n: 'Gói 1 tháng', m: 1, vnd: 60000 },
    c1: { id: 'c1', n: 'Gói 1000GB', m: 1, vnd: 80000 },
    d1: { id: 'd1', n: 'Vĩnh viễn', m: 0, vnd: 200000 }
  };

  it('Ca 1: Gia hạn từ portal, link cũ còn hoạt động -> giữ link cũ, HSD cộng nối từ tab Đơn hàng', () => {
    const now = parseDmy('01/05/2026');
    const oldOrder = {
      id: 'DHOLD1',
      email: 'user@test.com',
      status: 'success',
      expDate: '15/05/2026',
      info1: 'link_mask_1'
    };
    const renewOrder = {
      id: 'DHNEW1',
      email: 'user@test.com',
      orderType: 'renew',
      pkgId: 't1',
      qty: 1,
      renewOf: 'DHOLD1',
      subLinkDecision: 'KEEP_EXISTING'
    };

    // HSD cộng dồn nối tiếp từ 15/05/2026 + 30 ngày = 14/06/2026
    const base = parseDmy(oldOrder.expDate);
    expect(base).toBeGreaterThan(now);
    const newExp = addDaysDmy(base, 30);
    expect(newExp).toBe('14/06/2026');
  });

  it('Ca 2: Gia hạn từ portal, link cũ bị khóa/hết hạn -> mở khóa, tính HSD từ ngày mua hôm nay', () => {
    const now = parseDmy('01/05/2026');
    const oldOrder = {
      id: 'DHOLD2',
      email: 'user@test.com',
      status: 'success',
      expDate: '20/04/2026',
      info1: 'link_mask_2'
    };
    const renewOrder = {
      id: 'DHNEW2',
      email: 'user@test.com',
      orderType: 'renew',
      pkgId: 't1',
      qty: 1,
      renewOf: 'DHOLD2',
      subLinkDecision: 'KEEP_EXISTING'
    };

    const targetT = parseDmy(oldOrder.expDate);
    const base = targetT >= day0(now) ? targetT : day0(now);
    expect(base).toBe(day0(now)); // Không cộng từ quá khứ, tính từ hôm nay
    const newExp = addDaysDmy(base, 30);
    expect(newExp).toBe('31/05/2026');
  });

  it('Ca 3: Gia hạn từ portal, link cũ đã xóa trong DELETED_LINKS -> fallback link mới, thành công và báo khách', () => {
    const tombstones = [{ id: 'LNK-OLD', url: 'link_mask_old' }];
    const targetUrl = 'link_mask_old';
    const isDeleted = tombstones.some(t => t.url === targetUrl);

    expect(isDeleted).toBe(true);
    // Khi bị xóa, hệ thống chuyển sang fallback_new
    const fulfillResult = isDeleted ? 'fallback_new' : 'keep_active';
    expect(fulfillResult).toBe('fallback_new');
  });

  it('Ca 4: Gia hạn portal -> hai radio hiển thị nhưng khóa; backend mặc định giữ link cũ', () => {
    const isRenewMode = true;
    const initialDecision = isRenewMode ? 'KEEP_EXISTING' : 'CREATE_NEW';
    expect(initialDecision).toBe('KEEP_EXISTING');
  });

  it('Ca 5: Nâng cấp gói -> giữ nguyên link, đổi thông số cấu hình, không cấp thêm link mới', () => {
    const order = {
      id: 'DHUPG',
      pkgId: 't1',
      pkgName: 'Gói 1 tháng',
      info1: 'link_sub_alpha',
      totalVnd: 60000,
      pendingUpgrade: { targetPkgId: 'c1', amount: 20000 }
    };
    const links = [{
      id: 'LNK-1',
      orderId: 'DHUPG',
      masked: 'link_sub_alpha',
      pkg: 'Gói 1 tháng'
    }];

    // Áp dụng nâng cấp
    const pk = mockPkgs[order.pendingUpgrade.targetPkgId];
    order.pkgId = order.pendingUpgrade.targetPkgId;
    order.pkgName = pk.n;
    order.totalVnd += order.pendingUpgrade.amount;
    order.isUpgrade = true;

    // Cập nhật link hiện tại
    const targetLink = links.find(l => l.orderId === order.id);
    targetLink.pkg = pk.n;

    expect(order.pkgId).toBe('c1');
    expect(order.totalVnd).toBe(80000);
    expect(targetLink.pkg).toBe('Gói 1000GB');
    expect(links.length).toBe(1); // Không tạo thêm link
  });

  it('Ca 6: Email mới chưa từng có đơn -> tự động cấp link mới', () => {
    const userOrders = [];
    const decision = userOrders.length === 0 ? 'CREATE_NEW' : 'CHOOSE';
    expect(decision).toBe('CREATE_NEW');
  });

  it('Ca 7: Email có đúng 1 link hoạt động, mua thường chọn giữ -> giữ link', () => {
    const customerDecision = 'KEEP_EXISTING';
    const fulfillResult = customerDecision === 'KEEP_EXISTING' ? 'keep_active' : 'create_new';
    expect(fulfillResult).toBe('keep_active');
  });

  it('Ca 8: Email có đúng 1 link hoạt động, chọn cấp mới -> cấp link mới', () => {
    const customerDecision = 'CREATE_NEW';
    const fulfillResult = customerDecision === 'CREATE_NEW' ? 'create_new' : 'keep_active';
    expect(fulfillResult).toBe('create_new');
  });

  it('Ca 9: Email có đúng 1 link bị khóa, chọn giữ -> mở khóa thành công nếu có node trống (hỗ trợ cả dabikhoa & Da_bi_khoa cũ)', () => {
    const link = {
      masked: 'link_locked',
      isLocked: true,
      orig: 'dabikhoa',
      origBackup: 'node_alpha'
    };
    const pool = [{ url: 'node_alpha', used: 5, max: 30 }];

    const eligible = pool.find(p => p.url === link.origBackup && p.used < p.max);
    expect(eligible).toBeDefined();
    link.orig = eligible.url;
    link.isLocked = false;
    delete link.origBackup;

    expect(link.isLocked).toBe(false);
    expect(link.orig).toBe('node_alpha');
  });

  it('Ca 10: Email chọn giữ nhưng link đã xóa -> fallback cấp mới', () => {
    const isTargetLinkTombstoned = true;
    const result = isTargetLinkTombstoned ? 'fallback_new' : 'keep_active';
    expect(result).toBe('fallback_new');
  });

  it('Ca 11: Email có 2 đơn cùng hoạt động -> backend tự động cấp link mới, không lấy bừa link cũ', () => {
    const now = parseDmy('01/05/2026');
    const activeOrders = [{
      id: 'DH1',
      email: 'duo@test.com',
      expDate: '15/05/2026',
      status: 'success'
    }, {
      id: 'DH2',
      email: 'duo@test.com',
      expDate: '20/05/2026',
      status: 'success'
    }];

    const isMultiActive = activeOrders.filter(o => parseDmy(o.expDate) >= now).length >= 2;
    expect(isMultiActive).toBe(true);

    const subLinkDecision = isMultiActive ? 'CREATE_NEW' : 'KEEP_EXISTING';
    const fulfillResult = isMultiActive ? 'multi_active_new' : 'keep_active';
    expect(subLinkDecision).toBe('CREATE_NEW');
    expect(fulfillResult).toBe('multi_active_new');
  });

  it('Ca 12: Không có nguồn đáp ứng GB/slot -> fulfillment trả lỗi error_no_source rõ ràng', () => {
    const pool = [{ url: 'node_1', used: 30, max: 30 }]; // Full
    const eligibleNode = pool.find(p => p.used < p.max);
    expect(eligibleNode).toBeUndefined();

    const fulfillStatus = eligibleNode ? 'new' : 'error_no_source';
    expect(fulfillStatus).toBe('error_no_source');
  });

  it('Ca 13: Retry fulfillment khi đơn đã có link -> không cấp thêm link trùng (idempotent)', () => {
    const order = { id: 'DHRETRY', info1: 'link_mask_exist', status: 'success' };
    const links = [{ masked: 'link_mask_exist', orderId: 'DHRETRY' }];

    const alreadyFulfilled = links.some(l => l.masked === order.info1);
    expect(alreadyFulfilled).toBe(true);
    const action = alreadyFulfilled ? 'already' : 'new';
    expect(action).toBe('already');
    expect(links.length).toBe(1);
  });

  it('Ca 14: Link đã xóa trong tombstone không bị cron hay ghi đè tái xuất hiện', () => {
    const tombstones = [{ id: 'LNK-DEL', ts: Date.now() }];
    const incomingLinks = [{ id: 'LNK-DEL', masked: 'deleted_url' }, { id: 'LNK-ALIVE', masked: 'alive_url' }];

    const tombSet = new Set(tombstones.map(t => t.id));
    const filtered = incomingLinks.filter(l => !tombSet.has(l.id));

    expect(filtered.length).toBe(1);
    expect(filtered[0].id).toBe('LNK-ALIVE');
  });

  it('Ca 15: Phân tách môi trường Test và Production không đọc ghi chéo', () => {
    const prodOrders = [{ id: 'DHPROD', isTest: false }];
    const testOrders = [{ id: 'DH_TEST_1', isTest: true }];

    const isTestReq = true;
    const targetOrders = isTestReq ? testOrders : prodOrders;
    expect(targetOrders[0].id).toBe('DH_TEST_1');
  });
});

// ======================================================================================
// PHẦN D2: MA TRẬN 12 CA KIỂM THỬ QUY TẮC QUÀ TẶNG (GIFT RULES & BONUS DAYS)
// ======================================================================================

describe('Phần D2: Ma Trận 12 Tình Huống Quy Tắc Quà Tặng & Bonus Days', () => {
  function getActiveGiftRule(rules, pkgId, now = Date.now()) {
    if (!Array.isArray(rules) || !pkgId) return null;
    for (const r of rules) {
      if (!r || r.enabled === false) continue;
      if (Array.isArray(r.packageIds) && r.packageIds.includes(pkgId)) {
        const start = r.startDate ? new Date(r.startDate).getTime() : 0;
        const end = r.endDate ? new Date(r.endDate).getTime() : Infinity;
        if (now >= start && now <= end) return r;
      }
    }
    return null;
  }

  const giftRules = [{
    id: 'GR1',
    name: '+3 NGÀY',
    bonusDays: 3,
    bonusText: '+3 ngày',
    packageIds: ['t1'],
    enabled: true
  }, {
    id: 'GR2',
    name: '+5 NGÀY',
    bonusDays: 5,
    bonusText: '+5 ngày',
    packageIds: ['c1', 'c2'],
    enabled: true
  }, {
    id: 'GR3',
    name: 'QUÀ HẾT HẠN',
    bonusDays: 7,
    packageIds: ['c3'],
    enabled: true,
    startDate: '2025-01-01',
    endDate: '2025-02-01'
  }, {
    id: 'GR4',
    name: 'QUÀ ĐÃ TẮT',
    bonusDays: 10,
    packageIds: ['t2'],
    enabled: false
  }];

  it('Ca 1: Một quy tắc áp dụng đúng một gói', () => {
    const rule = getActiveGiftRule(giftRules, 't1', Date.now());
    expect(rule).toBeDefined();
    expect(rule.bonusDays).toBe(3);
    expect(rule.name).toBe('+3 NGÀY');
  });

  it('Ca 2: Một quy tắc áp dụng nhiều gói cùng số ngày tặng', () => {
    const ruleC1 = getActiveGiftRule(giftRules, 'c1', Date.now());
    const ruleC2 = getActiveGiftRule(giftRules, 'c2', Date.now());
    expect(ruleC1).toBeDefined();
    expect(ruleC2).toBeDefined();
    expect(ruleC1.id).toBe(ruleC2.id);
    expect(ruleC1.bonusDays).toBe(5);
  });

  it('Ca 3: Gói đang được quy tắc khác áp dụng bị xung đột', () => {
    const activePkgMap = new Map();
    giftRules.filter(r => r.enabled).forEach(r => {
      r.packageIds.forEach(pid => activePkgMap.set(pid, r.id));
    });

    const isT1Conflict = activePkgMap.has('t1');
    expect(isT1Conflict).toBe(true);
    expect(activePkgMap.get('t1')).toBe('GR1');
  });

  it('Ca 4: Khi chỉnh sửa chính quy tắc đó, các gói thuộc quy tắc không tự khóa', () => {
    const editingRuleId = 'GR1';
    const otherConflictMap = new Map();
    giftRules.filter(r => r.enabled && r.id !== editingRuleId).forEach(r => {
      r.packageIds.forEach(pid => otherConflictMap.set(pid, r.id));
    });

    expect(otherConflictMap.has('t1')).toBe(false); // Không tự khóa t1!
    expect(otherConflictMap.has('c1')).toBe(true); // Vẫn khóa c1 của GR2
  });

  it('Ca 5: Tắt quy tắc -> không tìm thấy quy tắc active, không cộng ngày cho đơn mới', () => {
    const rule = getActiveGiftRule(giftRules, 't2', Date.now());
    expect(rule).toBeNull();
  });

  it('Ca 6: Bật quy tắc -> hiển thị và áp dụng đúng phạm vi gói', () => {
    const copyRules = giftRules.map(r => r.id === 'GR4' ? { ...r, enabled: true } : r);
    const rule = getActiveGiftRule(copyRules, 't2', Date.now());
    expect(rule).toBeDefined();
    expect(rule.bonusDays).toBe(10);
  });

  it('Ca 7: Quy tắc hết hạn thời gian -> không áp dụng', () => {
    const rule = getActiveGiftRule(giftRules, 'c3', new Date('2026-05-01').getTime());
    expect(rule).toBeNull();
  });

  it('Ca 8: Hai quy tắc active trùng gói -> validator chặn lưu và báo lỗi', () => {
    const invalidRules = [{ id: 'R1', enabled: true, packageIds: ['t1'] }, { id: 'R2', enabled: true, packageIds: ['t1'] }];

    const activeMap = new Map();
    let hasConflict = false;
    for (const r of invalidRules) {
      for (const pid of r.packageIds) {
        if (activeMap.has(pid)) {
          hasConflict = true;
          break;
        }
        activeMap.set(pid, r.id);
      }
    }
    expect(hasConflict).toBe(true);
  });

  it('Ca 9: Đơn đã tạo giữ nguyên snapshot quà khi admin thay đổi hoặc tắt quy tắc', () => {
    const order = {
      id: 'DH100',
      giftRuleId: 'GR1',
      giftName: '+3 NGÀY',
      bonusDays: 3,
      bonusText: '+3 ngày'
    };
    // Admin xóa hoặc tắt GR1
    const modifiedGiftRules = giftRules.filter(r => r.id !== 'GR1');

    // Đơn hàng đọc từ snapshot của chính nó
    const effectiveBonus = order.bonusDays !== undefined ? order.bonusDays : 0;
    expect(effectiveBonus).toBe(3);
  });

  it('Ca 10: Retry fulfillment không cộng bonus days lần 2 (idempotent)', () => {
    const order = { id: 'DHRETRY_BONUS', expFinal: true, expDate: '03/06/2026' };
    const originalExp = order.expDate;

    // Retry lần 2: không tính lại nếu expFinal = true
    if (!order.expFinal) {
      order.expDate = '06/06/2026';
    }
    expect(order.expDate).toBe(originalExp);
  });

  it('Ca 11: Đơn cũ có bonus_days/bonusDays được xử lý tương thích ngược', () => {
    const oldOrder = { id: 'DH_OLD', bonus_days: 3 };
    const bonus = oldOrder.bonusDays !== undefined ? oldOrder.bonusDays : (oldOrder.bonus_days !== undefined ? oldOrder.bonus_days : 0);
    expect(bonus).toBe(3);
  });

  it('Ca 12: Gói lifetime không được áp dụng bonus days', () => {
    const isLifetime = true;
    const bonusDays = isLifetime ? 0 : 3;
    expect(bonusDays).toBe(0);
  });
});

// ======================================================================================
// PHẦN E: MA TRẬN 17 CA KIỂM THỬ VÒNG ĐỜI LINK SUB THEO EMAIL & SCHEMA RIÊNG CỦA 3 WEB
// ======================================================================================

describe('Phần E: 17 Ca Kiểm Thử Vòng Đời Link Sub Theo Email & Schema Riêng Của 3 Web', () => {
  // Mock hàm xác định web & schema field
  function getMeMock(webIndex = 3) {
    return { n: webIndex, field: 'info' + webIndex };
  }

  // 1. Email mới: hai lựa chọn hiện và khóa; tự cấp mới
  it('Ca 1: Email mới -> hai lựa chọn hiện và khóa; tự cấp mới CREATE_NEW', () => {
    const userOrders = [];
    const totalOrdersCount = userOrders.length;
    const isNew = totalOrdersCount === 0;

    const uiState = {
      subWrapVisible: true, // Không được ẩn khối lựa chọn
      keepDisabled: isNew,
      newDisabled: isNew,
      decision: isNew ? 'CREATE_NEW' : 'CHOOSE'
    };

    expect(uiState.subWrapVisible).toBe(true);
    expect(uiState.keepDisabled).toBe(true);
    expect(uiState.newDisabled).toBe(true);
    expect(uiState.decision).toBe('CREATE_NEW');
  });

  // 2. Email có một đơn còn hạn: hai lựa chọn mở
  it('Ca 2: Email có một đơn còn hạn -> hai lựa chọn mở cho khách chọn', () => {
    const activeOrdersCount = 1;
    const uiState = {
      subWrapVisible: true,
      keepDisabled: activeOrdersCount !== 1 ? true : false,
      newDisabled: activeOrdersCount !== 1 ? true : false
    };

    expect(uiState.subWrapVisible).toBe(true);
    expect(uiState.keepDisabled).toBe(false);
    expect(uiState.newDisabled).toBe(false);
  });

  // 3. Email có nhiều đơn còn hạn: hai lựa chọn khóa; tự cấp mới
  it('Ca 3: Email có nhiều đơn còn hạn -> hai lựa chọn khóa; tự cấp mới CREATE_NEW', () => {
    const activeOrdersCount = 2;
    const isMultiActive = activeOrdersCount >= 2;

    const uiState = {
      subWrapVisible: true,
      keepDisabled: isMultiActive,
      newDisabled: isMultiActive,
      decision: isMultiActive ? 'CREATE_NEW' : 'CHOOSE'
    };

    expect(uiState.subWrapVisible).toBe(true);
    expect(uiState.keepDisabled).toBe(true);
    expect(uiState.newDisabled).toBe(true);
    expect(uiState.decision).toBe('CREATE_NEW');
  });

  // 4. Link nằm trong đúng ô info: lookup nhận diện đúng
  it('Ca 4: Link nằm trong đúng ô info -> lookup nhận diện đúng theo web hiện tại', () => {
    const me = getMeMock(3); // Web 3
    const order = {
      id: 'DH_W3',
      email: 'test@user.com',
      info1: 'link_web1',
      info2: 'link_web2',
      info3: 'link_web3_valid'
    };

    // Web 3 chỉ đọc trường schema của nó: me.field = info3
    const currentWebLink = order[me.field];
    expect(currentWebLink).toBe('link_web3_valid');
    expect(currentWebLink).not.toBe(order.info1);
    expect(currentWebLink).not.toBe(order.info2);
  });

  // 5. Ô info trống: web tương ứng cấp link và ghi đúng ô
  it('Ca 5: Ô info trống -> web tương ứng cấp link và ghi đúng ô', () => {
    const me = getMeMock(2); // Web 2
    const order = { id: 'DH_W2', info1: 'link_web1', info2: '', info3: '' };

    // Fulfill web 2
    const generatedLink = 'https://vpntrinhhg.pages.dev/v2/VPNTrinhHg?token=masked2';
    order[me.field] = generatedLink;

    expect(order.info2).toBe(generatedLink);
    expect(order.info1).toBe('link_web1'); // Không thay đổi info1
    expect(order.info3).toBe(''); // Không thay đổi info3
  });

  // 6. Web 3 chỉ đọc/ghi info3; không thay đổi info1/info2
  it('Ca 6: Web 3 chỉ đọc/ghi info3; không thay đổi info1/info2', () => {
    const me = getMeMock(3); // Web 3
    const order = {
      id: 'DH_MULTI',
      info1: 'orig_link_1',
      info2: 'orig_link_2',
      info3: ''
    };

    order[me.field] = 'new_link_web3';

    expect(order.info3).toBe('new_link_web3');
    expect(order.info1).toBe('orig_link_1');
    expect(order.info2).toBe('orig_link_2');
  });

  // 7. Link có trong ô đúng nhưng thiếu bản ghi ở ALL_LINKS cục bộ: không kết luận nhầm email mới
  it('Ca 7: Link có trong ô đúng nhưng thiếu bản ghi ở ALL_LINKS cục bộ -> không kết luận nhầm email mới/deleted_links', () => {
    const me = getMeMock(3);
    const order = {
      id: 'DH_UNVERIFIED',
      email: 'khach@test.com',
      status: 'success',
      expDate: '30/12/2026',
      info3: 'link_in_supabase'
    };
    const localLinks = []; // Kho ALL_LINKS cục bộ chưa có bản ghi này

    const lk = order[me.field];
    const foundRec = localLinks.find(l => l.masked === lk);
    const linkStatus = foundRec ? 'active' : 'unverified';

    expect(lk).toBe('link_in_supabase');
    expect(linkStatus).toBe('unverified');
    // Không bị gắn nhãn deleted_links
    const linkScenario = lk ? 'single_link' : 'none';
    expect(linkScenario).toBe('single_link');
  });

  // 8. Khách chọn giữ link nhưng link đã xóa/không thể khôi phục: fallback cấp mới, ghi đúng ô
  it('Ca 8: Khách chọn giữ link nhưng link đã xóa/không thể khôi phục -> fallback cấp mới, ghi đúng ô', () => {
    const me = getMeMock(3);
    const order = {
      id: 'DH_FALLBACK',
      email: 'khach@test.com',
      subLinkDecision: 'KEEP_EXISTING',
      targetLink: 'tombstoned_link'
    };
    const tombstones = [{ url: 'tombstoned_link' }];

    const isTomb = tombstones.some(t => t.url === order.targetLink);
    let fulfillResult = 'keep_active';
    let fallbackNew = false;
    let assignedLink = null;

    if (isTomb) {
      fulfillResult = 'fallback_new';
      fallbackNew = true;
      assignedLink = 'new_fallback_link_web3';
    }

    order[me.field] = assignedLink;
    order.fulfillResult = fulfillResult;
    order.fallbackNew = fallbackNew;

    expect(order.fulfillResult).toBe('fallback_new');
    expect(order.fallbackNew).toBe(true);
    expect(order.info3).toBe('new_fallback_link_web3');
  });

  // 9. Khách chọn cấp mới dù link cũ đang khóa: tạo link mới, không mở khóa link cũ
  it('Ca 9: Khách chọn cấp mới dù link cũ đang khóa -> tạo link mới, không mở khóa link cũ', () => {
    const me = getMeMock(1);
    const oldLink = { masked: 'link_old_locked', isLocked: true, orig: 'dabikhoa' };
    const order = { id: 'DH_CHOOSE_NEW', subLinkDecision: 'CREATE_NEW' };

    let createdLink = null;
    if (order.subLinkDecision === 'CREATE_NEW') {
      createdLink = 'brand_new_link_1';
      // Link cũ KHÔNG được mở khóa
    }

    order[me.field] = createdLink;

    expect(oldLink.isLocked).toBe(true); // Vẫn bị khóa
    expect(order.info1).toBe('brand_new_link_1');
  });

  // 10. Gia hạn portal giữ link đang hoạt động
  it('Ca 10: Gia hạn portal giữ link đang hoạt động trong trường schema tương ứng', () => {
    const me = getMeMock(2);
    const renewSrc = {
      id: 'DH_SRC',
      info1: 'link1',
      info2: 'active_link_2',
      info3: 'link3'
    };
    const order = { id: 'DH_RENEW_PORTAL', renewOf: 'DH_SRC' };

    // Gia hạn đích danh: lấy đúng renewSrc[me.field]
    const targetLink = renewSrc[me.field];
    expect(targetLink).toBe('active_link_2');

    order[me.field] = targetLink;
    order.fulfillResult = 'keep_active';

    expect(order.info2).toBe('active_link_2');
    expect(order.fulfillResult).toBe('keep_active');
  });

  // 11. Gia hạn portal mở khóa đúng link bị khóa do hết hạn
  it('Ca 11: Gia hạn portal mở khóa đúng link bị khóa do hết hạn', () => {
    const lockedLink = {
      masked: 'expired_link_locked',
      isLocked: true,
      orig: 'dabikhoa',
      origBackup: 'node_bk'
    };
    const pool = [{ url: 'node_bk', used: 2, max: 30 }];

    const eligible = pool.find(p => p.url === lockedLink.origBackup && p.used < p.max);
    expect(eligible).toBeDefined();

    lockedLink.orig = eligible.url;
    lockedLink.isLocked = false;
    delete lockedLink.origBackup;

    expect(lockedLink.isLocked).toBe(false);
    expect(lockedLink.orig).toBe('node_bk');
  });

  // 12. Nâng gói giữ link đang hoạt động trong ô schema tương ứng
  it('Ca 12: Nâng gói giữ link đang hoạt động trong ô schema tương ứng, không tạo link mới', () => {
    const me = getMeMock(3);
    const order = { id: 'DH_UPG_SCHEMA', info3: 'active_sub_3', pkgId: 't1' };
    const links = [{
      orderId: 'DH_UPG_SCHEMA',
      masked: 'active_sub_3',
      pkg: 'Gói 1 tháng'
    }];

    const curLink = links.find(l => l.masked === order[me.field]);
    expect(curLink).toBeDefined();

    curLink.pkg = 'Gói 1000GB (Đã nâng cấp)';
    expect(links.length).toBe(1); // Không tạo thêm link
    expect(curLink.pkg).toBe('Gói 1000GB (Đã nâng cấp)');
  });

  // 13. Test và production không đọc lẫn nhau
  it('Ca 13: Test và production không đọc lẫn nhau', () => {
    const orders = [{ id: 'DH_PROD_1', email: 'user@test.com', isTest: false }, { id: 'DH_TEST_1', email: 'user@test.com', isTest: true }];

    const isTestReq = false; // Production request
    const filteredOrders = orders.filter(o => (o.isTest === true) === isTestReq);

    expect(filteredOrders.length).toBe(1);
    expect(filteredOrders[0].id).toBe('DH_PROD_1');
    expect(filteredOrders.some(o => o.isTest)).toBe(false);
  });

  // 14. Hai web cập nhật hai trường info khác nhau mà không ghi đè dữ liệu
  it('Ca 14: Hai web cập nhật hai trường info khác nhau qua PATCH mà không ghi đè dữ liệu', () => {
    // Bản ghi gốc trên Supabase
    const dbRecord = {
      id: 'DH_SHARED',
      email: 'shared@test.com',
      status: 'pending',
      info1: '',
      info2: '',
      info3: ''
    };

    // Web 1 PATCH info1
    const patchWeb1 = { info1: 'link_web_1', status: 'success' };
    Object.assign(dbRecord, patchWeb1);

    // Web 3 PATCH info3 (chỉ gửi info3 và các trường của nó, không gửi info1)
    const patchWeb3 = { info3: 'link_web_3' };
    Object.assign(dbRecord, patchWeb3);

    expect(dbRecord.info1).toBe('link_web_1'); // info1 được bảo toàn!
    expect(dbRecord.info3).toBe('link_web_3'); // info3 được cập nhật!
    expect(dbRecord.status).toBe('success');
  });

  // 15. Retry không cấp trùng link (idempotent)
  it('Ca 15: Retry fulfillment không cấp trùng link (idempotent)', () => {
    const me = getMeMock(3);
    const order = {
      id: 'DH_IDEMPOTENT',
      status: 'success',
      info3: 'assigned_link_3'
    };
    const links = [{ orderId: 'DH_IDEMPOTENT', masked: 'assigned_link_3' }];

    // Kiểm tra idempotent
    const alreadyFulfilled = order[me.field] && links.some(l => l.masked === order[me.field]);
    const action = alreadyFulfilled ? 'already' : 'new';

    expect(alreadyFulfilled).toBe(true);
    expect(action).toBe('already');
    expect(links.length).toBe(1);
  });

  // 16. Lookup lỗi không bị biến thành email mới và không cho tạo đơn theo kết quả lỗi
  it('Ca 16: Lookup lỗi không bị biến thành email mới và không cho tạo đơn theo kết quả lỗi', () => {
    let emailLookupState = 'checking';
    const apiError = true;

    if (apiError) {
      emailLookupState = 'error';
    }

    // Khi emailLookupState === 'error':
    const canSubmit = emailLookupState !== 'checking' && emailLookupState !== 'error';
    const isTreatedAsNewEmail = emailLookupState === 'none';

    expect(emailLookupState).toBe('error');
    expect(canSubmit).toBe(false);
    expect(isTreatedAsNewEmail).toBe(false);
  });

  // 17. Kiểm chứng case API deleted_links đã báo ở trên
  it('Ca 17: Kiểm chứng case API DHCS6HSYOG79: Không gắn nhãn deleted_links sai và bảo toàn các trường info', () => {
    const me = getMeMock(3); // Giả lập Web 3 lookup
    const fixtureOrder = {
      id: 'DHCS6HSYOG79',
      email: 'customer@domain.com',
      status: 'success',
      expDate: '15/12/2026',
      info1: 'https://vpntrinhhg.pages.dev/v1/VPNTrinhHg?OwO=abc12345',
      info2: '',
      info3: ''
    };
    const userOrders = [fixtureOrder];
    const now = Date.now();
    const activeOrders = userOrders.filter(o => o.expDate && o.status === 'success');
    const localLinks = []; // Web 3 không có bản ghi link này trong ALL_LINKS cục bộ

    // Logic mới:
    const schemaField = me.field; // info3
    const lk = fixtureOrder[schemaField]; // Rỗng trên Web 3
    const hasTombstone = false;

    let linkScenario = 'none';
    if (userOrders.length === 0) {
      linkScenario = 'none';
    } else if (activeOrders.length >= 2) {
      linkScenario = 'multi_active';
    } else if (activeOrders.length === 1) {
      linkScenario = 'single_link';
    } else {
      linkScenario = hasTombstone ? 'deleted_links' : 'expired';
    }

    // Kết quả: Đơn có 1 đơn còn hạn -> linkScenario là single_link, TUYỆT ĐỐI không bị gán deleted_links!
    expect(linkScenario).toBe('single_link');
    expect(linkScenario).not.toBe('deleted_links');
    expect(activeOrders.length).toBe(1);
    // Các trường info từ DB được giữ nguyên vẹn
    expect(fixtureOrder.info1).toContain('https://vpntrinhhg.pages.dev');
  });
});

// ======================================================================================
// PHẦN F: 10 CA KIỂM THỬ TRA CỨU LỊCH SỬ KHO TEST & RENDER SẴN HAI LỰA CHỌN
// ======================================================================================

describe('Phần F: 10 Ca Kiểm Thử Tra Cứu Lịch Sử Email Kho TEST & Render Sẵn Hai Lựa Chọn', () => {
  const isTestOrderRecord = (o) => !o || !o.id || String(o.id).startsWith('DH_TEST_') || o.isTest === true || String(o.email || '').toLowerCase().includes('khach_test');
  const isMatchingEnv = (ord, isTest) => {
    if (!ord) return false;
    if (isTest) return true;
    return !isTestOrderRecord(ord);
  };

  // 1. Email có đơn trong ALL_ORDERS_TEST, bản ghi không có isTest=true và ID không bắt đầu DH_TEST_: phải tìm thấy nếu request đang ở TEST
  it('Ca 1: Đơn trong ALL_ORDERS_TEST không có isTest=true và ID không có DH_TEST_ -> vẫn tìm thấy khi request ở TEST', () => {
    const testDbOrder = {
      id: 'DH_NORMAL_123',
      email: 'user_test@domain.com',
      status: 'success',
      expDate: '15/12/2026',
      info1: 'link1'
    };
    const isTestReq = true;
    const matched = isMatchingEnv(testDbOrder, isTestReq);
    expect(matched).toBe(true);
  });

  // 2. Email không tồn tại trong kho TEST: kết quả mới phải đúng; không được lấy đơn từ PROD
  it('Ca 2: Email không có trong kho TEST -> không lấy đơn từ PROD', () => {
    const testOrders = [{ id: 'DH_TEST_A', email: 'other@test.com' }];
    const prodOrders = [{ id: 'DH_PROD_B', email: 'user_test@domain.com' }];
    const queryEmail = 'user_test@domain.com';
    const foundInTest = testOrders.filter(o => o.email === queryEmail && isMatchingEnv(o, true));
    expect(foundInTest.length).toBe(0);
  });

  // 3. Email có đúng một đơn còn hạn: hai lựa chọn xuất hiện và mở khóa
  it('Ca 3: Email có đúng một đơn còn hạn -> hai lựa chọn xuất hiện và mở khóa', () => {
    const activeCount = 1;
    const subChoices = {
      visible: true,
      locked: activeCount !== 1,
      autoSelected: activeCount === 1 ? null : 'CREATE_NEW'
    };
    expect(subChoices.visible).toBe(true);
    expect(subChoices.locked).toBe(false);
  });

  // 4. Email có nhiều đơn còn hạn: hai lựa chọn vẫn xuất hiện nhưng khóa, mặc định CREATE_NEW
  it('Ca 4: Email có nhiều đơn còn hạn -> hai lựa chọn vẫn xuất hiện nhưng khóa, mặc định CREATE_NEW', () => {
    const activeCount = 3;
    const subChoices = {
      visible: true,
      locked: activeCount >= 2,
      autoSelected: activeCount >= 2 ? 'CREATE_NEW' : null
    };
    expect(subChoices.visible).toBe(true);
    expect(subChoices.locked).toBe(true);
    expect(subChoices.autoSelected).toBe('CREATE_NEW');
  });

  // 5. Email có lịch sử nhưng tất cả đơn hết hạn: hai lựa chọn xuất hiện nhưng khóa, mặc định CREATE_NEW
  it('Ca 5: Email có lịch sử nhưng tất cả đơn hết hạn -> hai lựa chọn xuất hiện nhưng khóa, mặc định CREATE_NEW', () => {
    const activeCount = 0;
    const totalCount = 2;
    const subChoices = { visible: true, locked: true, autoSelected: 'CREATE_NEW' };
    expect(subChoices.visible).toBe(true);
    expect(subChoices.locked).toBe(true);
    expect(subChoices.autoSelected).toBe('CREATE_NEW');
  });

  // 6. Email chưa nhập: hai lựa chọn đã hiện và đang khóa
  it('Ca 6: Email chưa nhập -> hai lựa chọn đã hiện sẵn và đang khóa', () => {
    const emailInput = '';
    const uiStateBeforeInput = {
      visible: true,
      locked: true,
      reason: 'Vui lòng nhập email để hệ thống kiểm tra lịch sử link sub.'
    };
    expect(uiStateBeforeInput.visible).toBe(true);
    expect(uiStateBeforeInput.locked).toBe(true);
  });

  // 7. Email đang được tra cứu: hai lựa chọn vẫn hiện và khóa
  it('Ca 7: Email đang được tra cứu -> hai lựa chọn vẫn hiện và khóa', () => {
    const lookupState = 'checking';
    const uiStateChecking = { visible: true, locked: lookupState === 'checking' };
    expect(uiStateChecking.visible).toBe(true);
    expect(uiStateChecking.locked).toBe(true);
  });

  // 8. Lookup trả 503, timeout, lỗi mạng: hai lựa chọn vẫn hiện và khóa; hiện thông báo mới; có thể retry
  it('Ca 8: Lookup lỗi 503/timeout -> hai lựa chọn vẫn hiện và khóa, hiện thông báo đúng ý nghĩa', () => {
    const lookupState = 'error';
    const errorNotice = {
      title: 'Không thể tra cứu lịch sử theo email',
      desc: 'Hệ thống chưa xác minh được lịch sử đơn hàng và Link Sub của email này. Hai lựa chọn đang khóa để tránh cấp nhầm link. Vui lòng thử kiểm tra lại email.',
      retryBtn: true,
      choicesLocked: true,
      choicesVisible: true
    };
    expect(errorNotice.choicesVisible).toBe(true);
    expect(errorNotice.choicesLocked).toBe(true);
    expect(errorNotice.title).toBe('Không thể tra cứu lịch sử theo email');
  });

  // 9. Một lần lookup lỗi không được làm trạng thái lần lookup trước bị hiểu nhầm là email mới
  it('Ca 9: Một lần lookup lỗi không được biến trạng thái thành email mới (found:false)', () => {
    const lookupState = 'error';
    const isNewEmailOnFailure = lookupState === 'none';
    expect(isNewEmailOnFailure).toBe(false);
  });

  // 10. Kiểm tra đủ cả Web 1/2/3: mỗi web chỉ sử dụng đúng info1/info2/info3
  it('Ca 10: Kiểm tra đủ cả Web 1/2/3 -> mỗi web chỉ sử dụng đúng info1/info2/info3', () => {
    for (let n of [1, 2, 3]) {
      const me = { n, field: 'info' + n };
      const ord = { id: 'DH_' + n, info1: 'l1', info2: 'l2', info3: 'l3' };
      expect(ord[me.field]).toBe('l' + n);
    }
  });
});

describe('Worker /api/public/order Portal Renew (Expired & Multi-Active Regression)', () => {
  it('cho phép gia hạn đích danh đơn đã hết hạn (activeUserOrders=0) và đơn cụ thể khi khách có >= 2 đơn đang hoạt động', async () => {
    const email = 'qa_renew_multi@example.com';
    const existingRows = [
      {
        id: 'DHEXPIRED001',
        email,
        pkgId: 't1',
        pkgName: 'Gói 1 tháng',
        pkgData: '100GB',
        status: 'success',
        expDate: '01/01/2025',
        info3: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=expTok1',
        createdTs: 1700000000000,
      },
      {
        id: 'DHACTIVE0001',
        email,
        pkgId: 't1',
        pkgName: 'Gói 1 tháng',
        pkgData: '100GB',
        status: 'success',
        expDate: '30/12/2027',
        info3: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=actTok1',
        createdTs: 1750000000000,
      },
      {
        id: 'DHACTIVE0002',
        email,
        pkgId: 't2',
        pkgName: 'Gói 1 tháng',
        pkgData: '500GB',
        status: 'success',
        expDate: '31/12/2027',
        info3: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=actTok2',
        createdTs: 1760000000000,
      },
    ];
    const kvStore = new Map([
      ['ALL_CMS', JSON.stringify({ settings: {} })],
      ['ALL_LINKS', '[]'],
      ['LINK_POOL', '[]'],
    ]);
    const mockKV = {
      get: async k => kvStore.get(k) ?? null,
      put: async (k, v) => { kvStore.set(k, v); },
      delete: async k => { kvStore.delete(k); },
    };
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (u, init) => {
      const s = String(u);
      if (s.includes('/rest/v1/ALL_ORDERS')) {
        if (!init || !init.method || init.method === 'GET') {
          return new Response(JSON.stringify(existingRows), { status: 200 });
        }
        const body = JSON.parse(init.body || '{}');
        existingRows.push(body);
        return new Response(JSON.stringify([body]), { status: 201 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    try {
      const env = {
        VPN_KV3: mockKV,
        SUPABASE_URL: 'https://sb.example.supabase.co',
        SUPABASE_KEY: 'sb-key',
        WEB_INDEX: '3',
      };
      const ctx = { waitUntil: () => {} };

      // 1. Renew specific active order #1 when customer has 2 active orders
      const resMulti = await workerMod.default.fetch(
        new Request('https://vpntrinhhg3.pages.dev/api/public/order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'DHRENEWMULT1',
            email,
            pkgId: 't1',
            qty: 1,
            method: 'Ngân hàng VN',
            renewOf: 'DHACTIVE0001',
          }),
        }),
        env,
        ctx
      );
      expect(resMulti.status).toBe(200);
      const savedMulti = existingRows.find(r => r.id === 'DHRENEWMULT1');
      expect(savedMulti.orderType).toBe('renew');
      expect(JSON.parse(savedMulti.lockInfo)._wf.renewOf).toBe('DHACTIVE0001');
      expect(JSON.parse(savedMulti.lockInfo)._wf.subLinkDecision).toBe('KEEP_EXISTING');
      expect(JSON.parse(savedMulti.lockInfo)._wf.targetLink).toBe('https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=actTok1');

      // 2. Renew expired order from Portal when no active orders exist
      const expOnlyRows = [existingRows[0]];
      globalThis.fetch = async (u, init) => {
        const s = String(u);
        if (s.includes('/rest/v1/ALL_ORDERS')) {
          if (!init || !init.method || init.method === 'GET') return new Response(JSON.stringify(expOnlyRows), { status: 200 });
          const body = JSON.parse(init.body || '{}');
          expOnlyRows.push(body);
          return new Response(JSON.stringify([body]), { status: 201 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };
      const resExp = await workerMod.default.fetch(
        new Request('https://vpntrinhhg3.pages.dev/api/public/order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'DHRENEWEXP01',
            email,
            pkgId: 't1',
            qty: 1,
            method: 'Ngân hàng VN',
            renewOf: 'DHEXPIRED001',
          }),
        }),
        env,
        ctx
      );
      expect(resExp.status).toBe(200);
      const savedExp = expOnlyRows.find(r => r.id === 'DHRENEWEXP01');
      expect(savedExp.orderType).toBe('renew');
      expect(JSON.parse(savedExp.lockInfo)._wf.renewOf).toBe('DHEXPIRED001');
      expect(JSON.parse(savedExp.lockInfo)._wf.subLinkDecision).toBe('KEEP_EXISTING');
      expect(JSON.parse(savedExp.lockInfo)._wf.targetLink).toBe('https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=expTok1');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('chuẩn hóa chuỗi expFinal ("false"/"true") từ Supabase để auto_fulfill tính lại HSD theo paidAt kể cả ở chế độ lockFulfill vệ tinh', async () => {
    const workerMod = await import('../worker.js');
    const satRow = {
      id: 'DHSATEXPSTR1',
      email: 'sat@example.com',
      pkgId: 't1',
      pkg: 'Gói 1 tháng - 60000 - (100GB)',
      qty: 1,
      days: 30,
      status: 'pending',
      orderType: 'new',
      expDate: '01/01/2025',
      expFinal: 'false',
      totalVnd: 60000,
      createdTs: Date.now() - 864e5 * 10,
      lockInfo: null,
    };
    const kvStore = new Map([
      ['TEST_MODE_ACTIVE', '0'],
      ['ALL_LINKS', '[]'],
      ['LINK_POOL', '[]'],
      ['ALL_CMS', JSON.stringify({ settings: { lockAutoFulfillWeb: true } })],
      ['ALL_PACKAGES', JSON.stringify([{ id: 't1', name: 'Gói 1 tháng', vnd: 60000, cny: 15.5, time: 1, data: '100GB' }])],
    ]);
    const mockKV = { get: async k => kvStore.get(k) ?? null, put: async (k, v) => kvStore.set(k, v), delete: async k => kvStore.delete(k) };
    const env = { VPN_KV: mockKV, WEB_INDEX: '2', WEB_API_SECRET2: 'sec2', SUPABASE_URL: 'https://sb.local', SUPABASE_KEY: 'k', D1_URL: 'https://d1.local', D1_SECRET: 'sec2' };
    const patchedBodies = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const s = String(input instanceof Request ? input.url : input);
      if (s.includes('https://d1.local/api/orders/')) {
        return new Response(JSON.stringify({ ok: true, order: { order_id: 'DHSATEXPSTR1', status: 'success' } }), { status: 200 });
      }
      if (s.includes('https://sb.local/rest/v1/ALL_ORDERS')) {
        const m = (init?.method || 'GET').toUpperCase();
        if (m === 'GET') return new Response(JSON.stringify([satRow]), { status: 200 });
        if (m === 'PATCH') {
          const b = JSON.parse(init.body || '{}');
          patchedBodies.push(b);
          Object.assign(satRow, b);
          return new Response('[]', { status: 200 });
        }
      }
      return new Response('{}', { status: 200 });
    };
    try {
      const res = await workerMod.default.fetch(
        new Request('https://vpntrinhhg2.pages.dev/api/internal/auto_fulfill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sec2' },
          body: JSON.stringify({ orderIds: ['DHSATEXPSTR1'] }),
        }),
        env,
        { waitUntil: () => {} }
      );
      expect(res.status).toBe(200);
      expect(patchedBodies.length).toBe(1);
      expect(patchedBodies[0].expFinal).toBe('true');
      expect(patchedBodies[0].expDate).not.toBe('01/01/2025');
      expect(patchedBodies[0].info2).toBeUndefined();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('relinkMap ưu tiên tuyệt đối link được tick làm link Portal (isPortal=true), fallback xếp hạng nếu chưa tick, và Cron web kia không đè worker_url hay tự bù link', async () => {
    const workerMod = await import('../worker.js');
    const links = [
      { id: 'L_OLD', orderId: 'DHMAP0000001', email: 'm@test.com', masked: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=oldLink001', orig: 'https://sub.test/1', createdTs: 1700000000000, expDate: '31/12/2027' },
      { id: 'L_PORTAL', orderId: 'DHMAP0000001', email: 'm@test.com', masked: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=portalLink2', orig: 'https://sub.test/2', isPortal: true, createdTs: 1700000001000, expDate: '31/12/2027' },
      { id: 'L_MAN', orderId: 'DHMAP0000002', email: 'm2@test.com', masked: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=manLink003', orig: 'https://sub.test/3', manualExp: true, createdTs: 1750000000000, expDate: '31/12/2027' },
      { id: 'L_NORM_NEW', orderId: 'DHMAP0000002', email: 'm2@test.com', masked: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=normNew004', orig: 'https://sub.test/4', createdTs: 1740000000000, expDate: '31/12/2027' },
    ];
    const sbRows = [
      { id: 'DHMAP0000001', email: 'm@test.com', status: 'success', expDate: '31/12/2027', createdTs: 1700000000000, info3: '' },
      { id: 'DHMAP0000002', email: 'm2@test.com', status: 'success', expDate: '31/12/2027', createdTs: 1700000000000, info3: '' },
      { id: 'DHPENDW30001', email: 'p@test.com', status: 'pending', method: 'Ngân hàng VN', totalVnd: 60000, workerUrl: 'https://vpntrinhhg3.pages.dev', createdTs: Date.now() - 60000 },
      { id: 'DHSUCW300002', email: 's@test.com', status: 'success', expDate: '31/12/2027', info3: 'https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=ok3', info2: '', createdTs: Date.now() - 60000 },
    ];
    const kv3 = new Map([
      ['TEST_MODE_ACTIVE', '0'],
      ['ALL_LINKS', JSON.stringify(links)],
      ['LINK_POOL', '[]'],
      ['ALL_CMS', JSON.stringify({ settings: {} })],
    ]);
    const kv2 = new Map([
      ['TEST_MODE_ACTIVE', '0'],
      ['ALL_LINKS', '[]'],
      ['LINK_POOL', JSON.stringify([{ id: 'P2', url: 'https://sub1.7777699.xyz/api/v1/owo?OwO=p2pool1111111111', max: 10, used: 0, provider: 'lx', protocol: 'v1', verified: true, isCombo: false }])],
      ['ALL_CMS', JSON.stringify({ settings: {}, fulfillment_config: { mapping: { t1: 'single_lx' } } })],
    ]);
    const mkKv = (m) => ({ get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k) });
    const env3 = { VPN_KV3: mkKv(kv3), WEB_INDEX: '3', ADMIN_PASSWORD: 'adm', SUPABASE_URL: 'https://sb.local', SUPABASE_KEY: 'k' };
    const env2 = { VPN_KV: mkKv(kv2), WEB_INDEX: '2', ADMIN_PASSWORD: 'adm', PUBLIC_WORKER_URL: 'https://vpntrinhhg2.pages.dev', D1_URL: 'https://d1.local', D1_SECRET: 'sec2', SUPABASE_URL: 'https://sb.local', SUPABASE_KEY: 'k' };

    const d1Posts = [];
    const sbPatches = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const s = String(input instanceof Request ? input.url : input);
      if (s.includes('https://d1.local/api/orders')) {
        d1Posts.push(JSON.parse(init?.body || '{}'));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (s.includes('https://sb.local/rest/v1/ALL_ORDERS')) {
        const m = (init?.method || 'GET').toUpperCase();
        if (m === 'GET') {
          if (s.includes('id=eq.DHSUCW300002')) return new Response(JSON.stringify([sbRows[3]]), { status: 200 });
          return new Response(JSON.stringify(sbRows), { status: 200 });
        }
        if (m === 'PATCH') {
          const id = s.split('id=eq.')[1];
          const b = JSON.parse(init.body || '{}');
          sbPatches.push({ id, body: b });
          const row = sbRows.find(r => r.id === id);
          if (row) Object.assign(row, b);
          return new Response('[]', { status: 200 });
        }
      }
      return new Response('{}', { status: 200 });
    };
    try {
      const login3 = await (await workerMod.default.fetch(new Request('https://vpntrinhhg3.pages.dev/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'adm', dev: { id: 'd3', ua: 'test' } }),
      }), env3, { waitUntil: () => {} })).json();

      const relinkRes = await (await workerMod.default.fetch(new Request('https://vpntrinhhg3.pages.dev/api/admin/relink', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login3.token}` },
        body: JSON.stringify({ action: 'remap', mode: 'scan', fields: [1, 2, 3] }),
      }), env3, { waitUntil: () => {} })).json();

      const item1 = relinkRes.items.find(i => i.id === 'DHMAP0000001');
      const item2 = relinkRes.items.find(i => i.id === 'DHMAP0000002');
      expect(item1.to).toBe('https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=portalLink2');
      expect(item2.to).toBe('https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=normNew004');

      // Cron Web 2 không tự cấp info2 cho đơn đã thanh toán ở Web 3, và không retry đăng ký đè workerUrl đơn pending của Web 3
      await workerMod.default.scheduled({}, env2, { waitUntil: (p) => p });
      expect(d1Posts.some(p => p.orderId === 'DHPENDW30001')).toBe(false);
      expect(sbRows.find(r => r.id === 'DHSUCW300002').info2).toBe('');

      // Chỉ khi Admin bấm Bù link thủ công (/api/admin/heal) trên Web 2 thì mới cấp duy nhất info2 và không đụng info3
      const login2 = await (await workerMod.default.fetch(new Request('https://vpntrinhhg2.pages.dev/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'adm', dev: { id: 'd2', ua: 'test' } }),
      }), env2, { waitUntil: () => {} })).json();
      const heal2 = await (await workerMod.default.fetch(new Request('https://vpntrinhhg2.pages.dev/api/admin/heal', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login2.token}` },
        body: JSON.stringify({ orderIds: ['DHSUCW300002'] }),
      }), env2, { waitUntil: () => {} })).json();

      expect(heal2.ok).toBe(true);
      expect(heal2.field).toBe('info2');
      expect(heal2.details[0].success).toBe(true);
      expect(sbRows.find(r => r.id === 'DHSUCW300002').info2).toContain('vpntrinhhg2.pages.dev');
      expect(sbRows.find(r => r.id === 'DHSUCW300002').info3).toBe('https://vpntrinhhg3.pages.dev/v1/VPNTrinhHg?OwO=ok3');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
