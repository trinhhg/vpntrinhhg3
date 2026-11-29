// v1 — 2026-11-21 20:42 (UTC+7) — Chặn rò rỉ cache vpn_portal_last_order từ trang khách sang /admin
/**
 * src/api.js — Module giao tiếp API tập trung duy nhất của VPNTrinhHg3
 * Tuân thủ 100% hợp đồng API của Worker Backend và các quy tắc an toàn AGENTS.md
 */

export const WORKER_URL = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_WORKER_URL) || "https://vpntrinhhg3worker.lucastanora.workers.dev";

export function getSiteKey() {
  return typeof location !== "undefined" ? location.hostname.replace(/\./g, "_") : "vpntrinhhg";
}

let onUnauthorizedCallback = null;
export function setOnUnauthorized(cb) {
  onUnauthorizedCallback = cb;
}

export function getAdminToken() {
  if (typeof localStorage === "undefined") return "";
  const key = getSiteKey() + "_tok";
  return localStorage.getItem(key) || "";
}

export function setAdminToken(token) {
  if (typeof localStorage === "undefined") return;
  const key = getSiteKey() + "_tok";
  if (token) {
    localStorage.setItem(key, token);
  } else {
    localStorage.removeItem(key);
  }
}

export function clearAdminToken() {
  setAdminToken("");
}

let serverTestMode = null;

export function setServerTestMode(active) {
  serverTestMode = typeof active === "boolean" ? active : null;
}

export function isTestMode() {
  if (typeof location === "undefined") return false;
  const urlParam = new URLSearchParams(location.search).get("test");
  if (urlParam === "1") return true;
  if (urlParam === "0") return false;

  // 1. Nhận diện từ cấu hình Worker Server (đồng bộ qua loadConfig mà không cần ?test=1 trên URL)
  if (serverTestMode !== null) return serverTestMode;

  // 2. Nhận diện từ localStorage theo domain hiện tại
  try {
    const siteKey = getSiteKey();
    const adminTest = localStorage.getItem(siteKey + "_testMode");
    if (adminTest === "1") return true;
    if (adminTest === "0") return false;
  } catch {}

  // 3. Nhận diện từ đơn hàng gần nhất trong session cache nếu là đơn test (chỉ áp dụng cho trang khách, tránh rò rỉ sang /admin)
  if (!/\/admin/i.test(location.pathname || "")) {
    try {
      const cached = localStorage.getItem("vpn_portal_last_order");
      if (cached) {
        const co = JSON.parse(cached);
        if (co && co.isTest === true) return true;
      }
    } catch {}
  }

  return false;
}

/**
 * Universal Request Helper
 */

export async function request(path, options = {}) {
  const isAbs = /^https?:\/\//i.test(path);
  let urlStr = isAbs ? path : `${WORKER_URL}${path.startsWith('/') ? '' : '/'}${path}`;

  const testActive = options.isTest !== undefined ? !!options.isTest : isTestMode();
  if (testActive) {
    urlStr += (urlStr.includes('?') ? '&' : '?') + 'test=1';
  } else {
    urlStr += (urlStr.includes('?') ? '&' : '?') + 'test=0';
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (testActive) {
    headers['X-Test-Mode'] = '1';
  } else {
    headers['X-Test-Mode'] = '0';
  }

  const token = options.token || getAdminToken();
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const timeoutMs = options.timeout || 25000;
  const controller = new AbortController();
  const extSignal = options.signal;
  let callerAborted = false;
  const onExtAbort = () => {
    callerAborted = true;
    controller.abort();
  };
  if (extSignal) {
    if (extSignal.aborted) {
      callerAborted = true;
      controller.abort();
    } else {
      extSignal.addEventListener('abort', onExtAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let body = options.body;
  if (body && typeof body === 'object' && !(body instanceof FormData) && !(body instanceof Blob)) {
    body = JSON.stringify(body);
  }

  try {
    const res = await fetch(urlStr, {
      method: options.method || 'GET',
      headers,
      body,
      cache: options.cache || 'no-store',
      signal: controller.signal
    });

    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onExtAbort);

    if (res.status === 401 && !options.noRedirect) {
      if (typeof onUnauthorizedCallback === 'function') {
        onUnauthorizedCallback();
      }
    }

    return res;
  } catch (err) {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
    if (callerAborted || (extSignal && extSignal.aborted)) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      abortErr.isCallerAbort = true;
      throw abortErr;
    }
    if (err.name === 'AbortError') {
      throw new Error(`Yêu cầu mạng quá thời gian (${timeoutMs / 1000}s)`);
    }
    throw err;
  }
}

/**
 * Customer wpost Helper
 * Trả về đúng object contract cũ: { ok: boolean, status: number, data: object }
 */

export async function wpost(path, body, options = {}) {
  try {
    const res = await request(path, { ...options, method: 'POST', body, noRedirect: true });
    let data = {};
    let isJson = true;
    try {
      data = await res.json();
    } catch { isJson = false;
    }

    if (!isJson) {
      console.warn(`[API Parse Error] Phản hồi từ ${path} không phải JSON hợp lệ (HTTP ${res.status})`);
      return {
        ok: false,
        status: res.status,
        data: {
          error: 'Phản hồi từ máy chủ không đúng định dạng JSON',
          isJson: false
        }
      };
    }

    if (!res.ok) {
      const errDetail = data && (data.error || data.message) ? String(data.error || data.message) : `HTTP ${res.status}`;
      console.warn(`[API Server Error] ${path} trả về mã ${res.status}: ${errDetail}`);
    }

    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    if (err && err.isCallerAbort) {
      return {
        ok: false,
        aborted: true,
        status: 0,
        data: {}
      };
    }
    const isTimeout = err.name === 'AbortError' || String(err.message || '').includes('quá thời gian');
    const errType = isTimeout ? 'Timeout' : 'Network/CORS';
    console.warn(`[API ${errType} Error] Không thể kết nối tới ${path}: ${err.message || String(err)}`);
    return {
      ok: false,
      status: 0,
      data: {
        error: err.message || String(err),
        isNetworkError: true,
        isTimeout
      }
    };
  }
}

/**
 * Customer wpostRetry Helper
 * QUY TẮC AN TOÀN 41 & 8.3: Không tự động retry mù quáng cho POST tạo đơn hoặc nâng cấp
 * để tránh phát sinh giao dịch thứ hai khi mạng rớt sau khi backend đã xử lý xong.
 */

export async function wpostRetry(path, body, n = 3) {
  const isOrderCreation = path.includes('/api/public/order') || path.includes('/api/public/upgrade');
  const attempts = isOrderCreation ? 1 : n;

  let last = { ok: false, status: 0, data: {} };
  for (let i = 0; i < attempts; i++) {
    try {
      last = await wpost(path, body);
      if (last.ok || (last.status > 0 && last.status < 500)) {
        return last;
      }
    } catch (e) {
      last = { ok: false, status: 0, data: { error: String(e) } };
    }
    if (i < attempts - 1) {
      await new Promise(r => setTimeout(r, 800 * (i + 1)));
    }
  }
  return last;
}

/**
 * Admin api() Helper
 * Giữ nguyên 100% hợp đồng với admin.html cũ
 */

export async function api(path, opts = {}) {
  return request(path, opts);
}

/**
 * Admin aj() Helper
 * JSON API caller kèm xử lý lỗi và soft-fail flag
 */

export async function aj(path, opts = {}) {
  const res = await api(path, opts);
  let json = null;
  try {
    json = await res.json();
  } catch {}
  if (!res.ok && !opts.soft) {
    const errMsg = (json && (json.error || json.message)) || (`HTTP ${res.status}`);
    throw new Error(errMsg);
  }
  return json;
}
