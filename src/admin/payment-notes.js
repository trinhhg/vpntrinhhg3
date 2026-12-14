/**
 * Shared neutral VietQR payment-note constants & display helpers for Admin.
 */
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

/**
 * Extract neutral bank transfer memo from an order record (top-level or lockInfo._wf).
 */
export function extractOrderPaymentNote(o) {
  if (!o || typeof o !== "object") return "";
  if (o.paymentNote) return String(o.paymentNote).trim();
  if (o.payment_note) return String(o.payment_note).trim();
  let li = o.lockInfo;
  if (typeof li === "string") {
    try {
      li = JSON.parse(li);
    } catch {
      li = null;
    }
  }
  if (li && typeof li === "object" && li._wf && li._wf.paymentNote) {
    return String(li._wf.paymentNote).trim();
  }
  return "";
}

/**
 * Render compact badge showing allocated VietQR transfer memo for Admin cross-checking.
 */
export function renderPaymentNoteBadge(note, escFn = (v) => String(v || "")) {
  const clean = String(note || "").trim();
  if (!clean) return "";
  return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-bold" title="Nội dung chuyển khoản VietQR của đơn"><i class="fas fa-comment-dollar text-[9px]" aria-hidden="true"></i>CK: ${escFn(clean)}</span>`;
}
