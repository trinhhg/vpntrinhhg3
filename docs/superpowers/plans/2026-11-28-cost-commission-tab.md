# Redesign Sub-tab Chi phí & Hoa hồng (Admin → Doanh thu → Vốn) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign sub-tab `Chi phí / Vốn` (`revCost`) in `Admin → Doanh thu`: replace `gridjs` with `tabulator-tables` (MIT), overhaul the add-cost form (quick source buttons + custom + `1|2|3` visibility & default config, capacity preset dropdown with `×` delete & price memory, no quantity, CNY-only price, smart quick date `DD/MM/YYYY | DD/MM | DD/M`, note), and add per-source Commission tracking (`Còn lại`, `Đã dùng` from `0 CNY` orders, `Tổng = Còn lại + Đã dùng`) with Tabulator tables.

**Architecture:** Extract pure cost/date/capacity/commission domain helpers into `src/cost-helpers.js` (so unit tests import and verify them cleanly without DOM mocking overhead) and wire UI + Tabulator tables into `src/admin.js` (`revCost`, `costSum`, `addCost`, `delCost`, commission save/preset handlers) and `src/admin.css`. Store new metadata in `cmsDb.costMeta` via `saveCmsDb({ costMeta })` using existing Worker `/api/cms` `_partial: true` support—zero changes to `worker.js`.

**Tech Stack:** Vanilla HTML/CSS/JS, Vite 5, Tailwind CSS 3, Day.js (`customParseFormat`, `utc`, `timezone`), Currency.js, Tabulator (`tabulator-tables`, MIT), Vitest + jsdom, Browser Subagent E2E against isolated local mock backend (`VITE_WORKER_URL`).

**Spec:** [2026-11-28-cost-commission-tab-design.md](file:///c:/Users/Trinh%20Hg/.gemini/antigravity/scratch/vpntrinhhg3/docs/superpowers/specs/2026-11-28-cost-commission-tab-design.md)

## Global Constraints

- Pin `tabulator-tables` exact version (no floating `latest`), MIT license; remove `gridjs` completely from `package.json`, `vite.config.js`, `src/admin.js`, and update `THIRD_PARTY_NOTICES.md`.
- Only `CNY` currency for all new cost entries; preserve backward compatibility in `costSum()` and table rendering for legacy `VND`/`USD`/multi-`qty` records.
- `0 CNY` commission-purchased orders (`payType === "commission"`) deduct `0đ` from Cash Cost (`costSum`) and Net Profit, while contributing `commValue` to `Hoa hồng đã tiêu`.
- Escape all user-provided strings (`src`, `cap`, `note`) with `esc()` before rendering into HTML or Tabulator formatters.
- Preserve all existing `localStorage` keys, API contracts, `worker.js` routes, and production `ALL_CMS` safety (E2E tests MUST use isolated local test server via `VITE_WORKER_URL`).
- No `git commit`, `git push`, or deploy unless explicitly authorized.

## Review Focus

- Quick date inputs with missing year near year boundaries (`28/11`, `5/3`, `29/02` in non-leap year vs `29/02/2024`, `32/13`, empty string) must never silently wrap `Date` overflow or use local OS timezone instead of `nowMs()` in `TZN()`.
- Custom source names containing HTML special characters (`<script>`, quotes `&"`) must be safely escaped in quick pills, Tabulator cells, and mobile/commission cards without breaking `onclick` handlers (avoid inline string interpolation in `onclick`; bind data attributes or index/ID lookup!).
- Removing a capacity preset via `×` inside the custom dropdown must NOT trigger dropdown selection or submit the form, and deleting a cost row must immediately update KPIs, Commission `Đã dùng` / `Tổng đã nhận`, and both Tabulator tables.
- Switching `revMonth` (month filter vs `"all"`) must consistently filter the Cost table, Commission ledger table, and Cash Cost KPI while keeping each source's current `Còn lại (¥)` clear.
- Tabulator instances (`costTable`, `commTable`) must properly destroy/clean up before re-rendering on tab switches and support both Desktop (`1280px`) and Mobile (`390px`) without horizontal overflow or clipped delete buttons.

---

### Task 1: Replace `gridjs` with pinned `tabulator-tables` and add `VITE_WORKER_URL` E2E override

**Files:**
- Modify: `package.json`
- Modify: `vite.config.js`
- Modify: `THIRD_PARTY_NOTICES.md`
- Modify: `src/api.js:7`

- [ ] **Step 1: Swap dependencies (`npm uninstall gridjs && npm install --save-exact tabulator-tables@<version>`)**
- [ ] **Step 2: Update `vite.config.js` manual chunk `gridjs` → `tabulator-tables` (`vendor-tabulator`)**
- [ ] **Step 3: Update `THIRD_PARTY_NOTICES.md` row from `gridjs` to `tabulator-tables`**
- [ ] **Step 4: Update `src/api.js` line 7 to `export const WORKER_URL = import.meta.env?.VITE_WORKER_URL || "https://vpntrinhhg3worker.lucastanora.workers.dev";`**
- [ ] **Step 5: Verify `npm run build` succeeds and `gridjs` is gone from bundle**

---

### Task 2: Pure Cost, Capacity, Date & Commission Helpers (`src/cost-helpers.js`) — TDD

**Files:**
- Create: `src/cost-helpers.js`
- Create: `tests/cost-helpers.test.js`

**Interfaces:**
- Produces:
  - `COST_SOURCE_DEFAULTS = { sources: ["Liangxin", "DJJC", "Kitty"], defaultSource: "Liangxin", visibleCount: 3 }`
  - `parseQuickCostDate(raw, nowMsVal, tzName)` -> `{ ok: boolean, ts?: number, formatted?: string, error?: string }`
  - `normalizeCostMeta(rawMeta)` -> `{ visibleSources, defaultSource, capacities, commissions }`
  - `getVisibleQuickSources(costMeta)` -> `string[]`
  - `lookupCapacityPrice(costMeta, costs, src, cap)` -> `number`
  - `upsertCapacityPreset(costMeta, src, cap, priceCny)` -> updated `costMeta`
  - `removeCapacityPreset(costMeta, capLabel)` -> updated `costMeta`
  - `setSourceCommissionRemaining(costMeta, src, remainingCny, nowMsVal)` -> updated `costMeta`
  - `computeCommissionStats(costs, costMeta)` -> `Array<{ src, remainingCny, spentCny, totalEarnedCny, orderCount }>`
  - `calcCashCostVnd(costs, rates, selectedMonth, ordersDb, pkgOfFn, normStFn, oTsFn, monthInfoFn)` (or clean helper used by `costSum`)

- [ ] **Step 1: Write failing unit tests in `tests/cost-helpers.test.js`** covering:
  - `parseQuickCostDate`: `28/11/2026`, `28/11`, `5/3`, `05/03` using `nowMs` year in `Asia/Ho_Chi_Minh` & `Asia/Shanghai`, rejecting `31/02/2026`, `29/02/2026`, `32/12`, `0/5`, `abc`.
  - `normalizeCostMeta` & `getVisibleQuickSources`: clamps `visibleCount` to `1..3`, respects `defaultSource`, falls back cleanly when empty.
  - `upsertCapacityPreset` & `removeCapacityPreset` & `lookupCapacityPrice`: stores per-source price (`Liangxin`, `200GB/năm`, `50`), retrieves price for `0 CNY` commission order, deletes preset without mutating others.
  - `computeCommissionStats`: computes `spentCny` from `payType === "commission"` rows, `totalEarnedCny = remainingCny + spentCny`, handles custom sources + `> 0` detection.
  - `costSum` behavior: excludes `payType === "commission"` (`0 CNY`) from cash cost while keeping legacy `VND`/`USD`/`CNY` rows intact.
- [ ] **Step 2: Run `npm run test -- tests/cost-helpers.test.js` and verify FAIL**
- [ ] **Step 3: Implement `src/cost-helpers.js`** with minimal, clean, single-purpose functions and JSDoc docstrings.
- [ ] **Step 4: Run `npm run test -- tests/cost-helpers.test.js` and verify PASS**

---

### Task 3: Redesign `revCost`, `costSum`, Commission UI & Tabulator Integration (`src/admin.js`, `src/admin.css`)

**Files:**
- Modify: `src/admin.js:83-99,2298-2335,2388,2923-3046,10217+`
- Modify: `src/admin.css` (Tabulator clean Tailwind-compatible styling & dark-mode/responsive rules)
- Modify: `tests/cost-helpers.test.js` (or add `tests/cost-ui.test.js` for DOM rendering & handlers)

**Interfaces:**
- Consumes all exports from `src/cost-helpers.js` + `TabulatorFull` from `tabulator-tables` (and its CSS `'tabulator-tables/dist/css/tabulator_simple.min.css'` or customized `'tabulator-tables/dist/css/tabulator.min.css'` styled in `src/admin.css`).
- Produces / exposes on `window`: `revCost`, `costSum`, `addCost`, `delCost`, `selectCostSource`, `toggleCostCustomSource`, `toggleCostGear`, `saveCostGear`, `toggleCostCapDropdown`, `selectCostCapPreset`, `delCostCapPreset`, `toggleCostCommissionMode`, `saveSourceCommission`, `useCommissionForSource`.

- [ ] **Step 1: Replace `gridjs` imports in `src/admin.js` with `TabulatorFull` from `tabulator-tables` and its stylesheet; remove `window.gridjs`.**
- [ ] **Step 2: Update `costSum(selectedMonth)` to delegate cash-cost exclusion of `payType === "commission"` while preserving legacy VND/USD/CNY & Service Unit month allocation.**
- [ ] **Step 3: Implement `revCost(R, b)` following Layout Option 1:**
  - Section 1: **Hoa hồng theo nguồn** cards (with `Còn lại ¥` input + Save button, `Đã dùng ¥`, `Tổng đã nhận ¥`, highlighted badge when `remainingCny > 0`, quick button `"Dùng hoa hồng"`).
  - Section 2: **Form Thêm Chi Phí Vốn** (Source quick pills `1|2|3` + `+ Khác` + `⚙️` popover, Capacity input + custom dropdown with `×` buttons + remembered price indicator, CNY-only `Giá tiền` + `"Mua bằng Hoa hồng (0 CNY)"` toggle + editable `commValue` field when active, smart `Ngày mua` input auto-normalizing `DD/MM`/`DD/M` -> `DD/MM/YYYY`, `Ghi chú` input, Submit button).
  - Section 3: **3 KPI Cards** (`Tổng Chi Phí Vốn` showing VND + cash CNY, `Doanh Thu Thuần`, `Lợi Nhuận Sau Vốn`).
  - Section 4: **Bảng Chi phí vốn (Tabulator)** — search input, sortable columns (`Ngày mua`, `Nguồn`, `Dung lượng`, `Giá tiền`, `Ghi chú`, `Thao tác`), pagination (10 rows), responsive layout, clean delete action via DOM event delegation / Tabulator `cellClick` (no unsafe inline string escaping!).
  - Section 5: **Bảng Chi tiết Hoa hồng (Tabulator)** — lists `0 CNY` commission-purchased orders (`Ngày mua`, `Nguồn`, `Dung lượng`, `Hoa hồng đã dùng (¥)`, `Ghi chú`, `Thao tác`).
- [ ] **Step 4: Implement all interactive handlers (`addCost`, `delCost`, `saveSourceCommission`, `delCostCapPreset`, `saveCostGear`, etc.) using `saveCmsDb({ costs })` / `saveCmsDb({ costMeta })` and re-rendering cleanly.**
- [ ] **Step 5: Add Tabulator theme/responsive CSS overrides in `src/admin.css` (matching Admin light/dark mode and mobile readability).**
- [ ] **Step 6: Run `npm run test` and `npm run build` — verify zero errors and all tests pass.**

---

### Task 4: Isolated Local Test Server + Browser Subagent E2E Verification (Desktop & Mobile)

**Files:**
- Scratch only (in `<appDataDir>/brain/<conversation-id>/scratch/mock-worker.mjs`) — NO polluted workspace files!

- [ ] **Step 1: Start isolated local mock Worker API (`127.0.0.1:8787`) in scratch dir implementing `/api/admin/login`, `/api/admin/poll`, `/api/cms`, `/api/packages`, `/api/deadlinks`, `/api/devices`, `/api/guides`, `/api/admin/status`, `/api/admin/logs`, `/api/admin/tx`, `/api/admin/fulfillment_config`, `/api/admin/quota` with in-memory JSON persistence across browser reloads.**
- [ ] **Step 2: Start Vite dev/preview server with `VITE_WORKER_URL=http://127.0.0.1:8787` on `127.0.0.1:4173`.**
- [ ] **Step 3: Invoke `browser` subagent to test the REAL Admin UI end-to-end on Desktop (`1280x800`) and Mobile (`390x844`):**
  - Log into `/admin.html`, navigate to `Doanh thu → Vốn`.
  - Verify `Grid.js` is absent and `Tabulator` renders both tables.
  - Test Source quick buttons (`Liangxin`, `DJJC`, `Kitty`), `⚙️` config (`2` buttons + change default source), `+ Khác` custom source input (`TestVPN`), reload & verify persistence.
  - Test Capacity input (`200GB/năm`), verify saved into custom dropdown, test `×` delete button, verify removed.
  - Test quick date inputs (`5/3`, `28/11`, `15/10/2026`, invalid `31/02`) and verify `DD/MM/YYYY` display in Tabulator table + current year auto-fill (`2026`).
  - Verify `Số lượng` and `VND` currency selector are gone; `CNY` only + `Ghi chú` placeholder.
  - Test adding a paid CNY cost (`200GB/năm` · `50 CNY`) -> verify KPIs & Tabulator row -> test editing Commission `Còn lại (¥)` on `Liangxin` (`100`) -> toggle `"Mua bằng Hoa hồng (0 CNY)"` with `200GB/năm` -> verify auto-filled `commValue = 50 CNY` & cash cost = `0 CNY` -> submit -> verify `Đã dùng = 50 ¥`, `Tổng đã nhận = 150 ¥`, Cash Cost KPI unchanged (`50 CNY`), and row appears in both Cost table (`0 CNY · Hoa hồng`) and Commission table (`50 ¥`).
  - Test Tabulator search, sort, delete cost row (verify Commission `Đã dùng` recalculates back to `0`!), reload page, check zero Console/JS errors and clean mobile layout without overflow.
- [ ] **Step 4: If any visual, UX, or functional bug is found, fix it, rebuild/restart, and re-test via Browser Subagent until 100% PASS.**
- [ ] **Step 5: Run final `npm run test` and `npm run build` (`verification-before-completion`), clean up background server tasks, and report evidence.**
