# Portal 1-Click Import & Admin Vốn Edit/Telegram CSV Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add email-verified 1-click subscription import buttons (`Hiddify`, `FlClash`, `Karing`) under each Portal subscription slot respecting Admin `emailVerifyTtlSeconds`, and add inline-form editing plus manual Telegram CSV cost report export in Admin Revenue -> Vốn.

**Architecture:** Reuse the existing `/api/public/verify_email`, `/api/public/sub_link`, and `EMAIL_VERIFY_STORAGE_KEY` flow in `src/customer.js` by extending `pendingEmailVerifyAction` with `mode: 'import'` and rendering a compact 3-column mobile-friendly row below each slot's Copy/QR controls. In Admin Vốn, reuse `src/cost-helpers.js` for pure CSV report generation and `src/admin.js` form state for editing existing entries, paired with a new authenticated `/api/admin/telegram/cost_report` `sendDocument` handler in `worker.js`.

**Tech Stack:** Vanilla ES Modules (`src/customer.js`, `src/admin.js`, `src/cost-helpers.js`), Tailwind CSS, Tabulator, Cloudflare Worker (`worker.js`), Vitest, Vite.

## Global Constraints
- Keep real link sub hidden from DOM before email verification; never expose real URLs in `publicOrder` or pre-populate `href` before `/api/public/sub_link` succeeds.
- Keep `Karing` on Worker's default Base64 output (no UA override needed in `worker.js`).
- Preserve existing `localStorage` keys, `cmsDb.costs` / `cmsDb.costMeta` schemas, and legacy non-CNY cost entries (`VND`, `USD`).
- Never commit, push, deploy, or mutate production KV/Supabase/Telegram during tests; run localhost E2E against an isolated local test server.

## Review Focus
- Deep-link opening blocked after `await fetch` on mobile Safari: render an inline synchronous `<a href="...">` fallback action bar inside the active slot after verification/import.
- Verification TTL clock skew: compute client token expiry from `ttlSeconds` when present (`Date.now() + ttlSeconds * 1000`), while server KV remains authoritative.
- Editing legacy `VND`/`USD` cost entries: preserve original currency (`cur`) during edit instead of silently treating a VND amount as CNY.
- CSV fields containing commas, quotes, newlines, or Vietnamese accents: emit UTF-8 BOM (`\uFEFF`) and RFC-4180 quoted cells.
- Slot lock/empty states: disable all 3 app buttons identically to `COPY` and `LẤY QR`, and clear any fallback deep-link banner on logout or expiration.

---

### Task 1: Portal 1-Click Import (`Hiddify`, `FlClash`, `Karing`)

**Files:**
- Modify: `src/customer.js`
- Modify: `admin.html` (update TTL helper description text only)
- Test: `tests/round3-commercial-audit.test.js` or new `tests/one-click-import.test.js`

**Interfaces:**
- Produces: `buildAppImportUrl(app, rawSubUrl) -> string`, `importToApp(id, app) -> Promise<void>`, `executeImportAppWithToken(idx, app, verifyToken, justVerified) -> Promise<void>`

- [ ] **Step 1: Add deep-link builder & extend `submitEmailVerifyModal` + `importToApp` in `src/customer.js`**
  - `buildAppImportUrl('hiddify' | 'flclash' | 'karing', rawSubUrl)`:
    - `hiddify`: `hiddify://import/${encodeURIComponent(cleanNoHash)}#VPNTrinhHg`
    - `flclash`: `flclash://install-config?url=${encodeURIComponent(cleanUrl)}&name=VPNTrinhHg`
    - `karing`: `karing://install-config?url=${encodeURIComponent(cleanUrl)}&name=VPNTrinhHg`
  - Update `submitEmailVerifyModal` to use `ttlSeconds` (`Date.now() + ttlSec * 1000`) when returned and dispatch `mode === 'import'` to `executeImportAppWithToken(idx, app, token, true)`.
  - Update slot HTML in `updatePortalInfo` to render the `grid grid-cols-3 gap-1.5` row (`btnImportHiddify${i}`, `btnImportFlclash${i}`, `btnImportKaring${i}`) plus `#subImportFallback${i}` underneath `COPY` + `LẤY QR`, and disable them when `slotData.isLock` or `!slotData.hasLink`.
  - Expose `importToApp` and `buildAppImportUrl` in `EXPOSED_FNS` and `export { ... }`.

- [ ] **Step 2: Update helper copy in `admin.html`**
  - Update `#emailVerifyTtlSecondsInp` description text to mention Copy Link Sub, QR, and 1-click import.

### Task 2: Pure CSV Cost Report Builder in `src/cost-helpers.js`

**Files:**
- Modify: `src/cost-helpers.js`
- Test: `tests/cost-helpers.test.js`

**Interfaces:**
- Produces: `buildCostReportCsv({ costs, costMeta, rates, nowMsVal, tzName, monthKey }) -> { filename, csvText, summary }`

- [ ] **Step 1: Write unit tests in `tests/cost-helpers.test.js`**
  - Verify UTF-8 BOM, CSV quoting/escaping, summary totals (`totalCashCny`, `totalCashVnd`, `totalCommissionUsedCny`, `totalCommissionRemainingCny`), per-source commission rows, cash purchase rows, commission 0-CNY purchase rows, and month filtering.
- [ ] **Step 2: Implement `buildCostReportCsv` in `src/cost-helpers.js`**
  - Organize into 4 clearly titled, readable sections: Tổng quan, Hoa hồng từng nguồn, Chi tiết mua tiền thật trả ngay, Chi tiết mua bằng hoa hồng (0 CNY).

### Task 3: Admin Vốn Edit & Telegram CSV Export

**Files:**
- Modify: `src/admin.js`
- Modify: `worker.js`

**Interfaces:**
- Consumes: `buildCostReportCsv` from `src/cost-helpers.js`
- Produces: `editCost(id)`, `cancelEditCost()`, `exportCostCsvToTelegram()` in `src/admin.js`, and `POST /api/admin/telegram/cost_report` in `worker.js`

- [ ] **Step 1: Add cost editing to `src/admin.js`**
  - Extend `costUiState` with `editingCostId: null` and `editingCur: 'CNY'`.
  - Add Edit button (`data-edit-cost`) next to Delete button in both `#tabCostBox` and `#tabCommBox`.
  - `editCost(id)` loads the selected entry into the existing Vốn form (source, capacity, price/commission value, date, note, legacy currency badge if non-CNY), switches form header & submit button to update mode, and shows `Hủy sửa`.
  - Update `addCost()` to edit the existing record in-place when `costUiState.editingCostId` is set (keeping original `id` and preserving legacy `cur` if applicable).
  - Clear `editingCostId` if that record is deleted or `cancelEditCost()` is called.
- [ ] **Step 2: Add manual Telegram CSV export button to `revCost()` in `src/admin.js`**
  - Add `[Xuất CSV → Telegram]` button in the Vốn section header calling `exportCostCsvToTelegram()`.
  - Generate CSV via `buildCostReportCsv`, POST to `/api/admin/telegram/cost_report`, show clear status toast (and offer local CSV download fallback if the remote endpoint returns 404/network error).
- [ ] **Step 3: Implement `POST /api/admin/telegram/cost_report` in `worker.js`**
  - Inside the authenticated `/api/admin/*` block, validate `csvContent` and `filename`, build `FormData` with `Blob`, send via Telegram `sendDocument` with HTML summary caption, log event, and return `{ ok: true, filename }`.

### Task 4: Automated Unit Tests, Build & Isolated Localhost E2E

**Files:**
- Create: `tests/one-click-import.test.js`
- Modify: `tests/cost-helpers.test.js`

- [ ] **Step 1: Run `npm test` and `npm run build` and confirm all pass**
- [ ] **Step 2: Run isolated local test Worker + Vite dev server and test via Browser Subagent (`browser`, Model `flash`) across Desktop & Mobile viewports.**
- [ ] **Step 3: Fix any defects discovered during testing, re-run verification, and deliver the audit report.**
