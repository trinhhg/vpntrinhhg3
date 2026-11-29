# Portal Search, Fast F5 Boot, Hiddify URI & Locked Slot UI Fix Plan

> **For agentic workers:** Implement directly in local workspace files, verify with Vitest + Vite build + Worker syntax check + Browser Subagent E2E on isolated localhost (`local-test-servers.mjs`), without committing, pushing, or touching live production.

**Goal:** Fix all 4 customer-portal issues confirmed from live site inspection and source audit:
1. Hiddify 1-click import URI parsing failure (`No host specified in URI https%3A%2F%2F...`).
2. Slow F5 reload on `/portal/order/DH...` flashing `#view-store` while `#loginInput` already displays `DH...`.
3. Order switching race conditions, stale grayed-out/disabled sub buttons, and missed/unresponsive `#loginSearchBtn` / Enter search actions.
4. Frosted overlay rectangle `#subActionLockOverlay` covering buttons when `showSubLinkInput === false` (replace with disabled gray buttons + clean 1-line notice below buttons).

---

### Task 1: Fix Hiddify Deep Link & Locked Slot UI (`src/customer.js`)
- In `buildAppImportUrl('hiddify', rawSubUrl)`: stop wrapping `baseUrl` with `encodeURIComponent(...)`; return `hiddify://import/${baseUrl}#VPNTrinhHg` (raw `https://...` URL, fragment preserved cleanly). Keep `encodeURIComponent` for `flclash://install-config?url=...` and `karing://install-config?url=...`.
- In `fillDashboard` (`renderSubSlotHtml` + slot state wiring):
  - When `showSubLinkInput === false`: remove `#subActionLockOverlay${i}` completely.
  - Add `<p id="subLockNotice${i}" class="hidden mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300/90 leading-snug">Link này sẽ được admin mở khi website thực hiện bảo trì. Xin cảm ơn!</p>` neatly below the buttons inside `#subSlotActionsWrap${i}`.
  - When `slotData.isLock` is true (or `!slotData.hasLink`): set `btn.disabled = true` and dim/gray out buttons cleanly (`opacity-50 grayscale cursor-not-allowed`), toggling `#subLockNotice${i}` visible only when `slotData.isLock` is true. Keep `subBlurOverlay${i}` behavior untouched when `showSubLinkInput === true`.

### Task 2: Fast F5 Portal Boot & Zero Storefront Flash (`index.html`, `src/customer.css`, `src/customer.js`)
- In `index.html` `<head>`: synchronously inspect `location.pathname` for `/\/?(?:portal\/order\/|)(DH[A-Za-z0-9_-]{6,25})/i`. If matched:
  - Add `portal-boot-route` class to `<html>` before first paint.
  - Inject minimal critical CSS hiding `#view-store`, showing `#view-portal`, disabling boot fade delay, and revealing `#portalContentLoading` skeleton cleanly until order lookup resolves.
- Add `#portalContentLoading` spinner/skeleton block inside `#p-home` card in `index.html`.
- In `src/customer.js`:
  - Prefill `#loginInput` with the route `DH...` ID immediately on DOM ready.
  - Replace `window.onload` waterfall with `DOMContentLoaded` (or immediate execution if `readyState !== 'loading'`) so images/banners never delay Portal initialization.
  - Fire `loadConfig()` in parallel with initial `setupAppRoutes(); router.resolve();` instead of blocking `router.resolve()` until `/api/public/config` completes. Re-apply custom CMS routes if `cfgCache.routes` overrides defaults, and only clear `portal-boot-route` after portal/landing view transition settles.

### Task 3: Search Reliability & Order-Switching Concurrency (`src/api.js`, `index.html`, `src/customer.js`)
- In `src/api.js`: allow optional `signal` in `wpost(path, body, options)` and return `{ ok: false, aborted: true, status: 0, data: {} }` when caller-aborted (without spurious timeout/network warning).
- In `index.html`: wrap `#loginInput` + `#loginSearchBtn` in `<form id="loginSearchForm" onsubmit="event.preventDefault(); login();">` with `type="submit"` and `w-9 h-9` tap target (`z-10`) so click + mobile/desktop Enter submit reliably.
- In `src/customer.js`:
  - Maintain monotonic `portalLookupSeq` and `portalLookupAbort` controller in `openPortalByOrderId`.
  - Cancel `pollT`, `childPollT`, and `stopTick()` immediately at the start of `openPortalByOrderId` and `logout`, and abort any superseded lookup request.
  - Toggle `#loginSearchBtn` spinner (`setSearchBtnLoading(true/false)`) and show `#portalContentLoading` cleanly when switching orders so users get immediate feedback and old slot cards cannot linger or race.
  - Guard `openPortalByOrderId`, `refreshOrder`, `pollChildOrderLoop`, and `initAdminRealtimeSync` / `loadConfig()` re-renders against `portalLookupSeq` and `oCache.id` identity so stale responses never revert `oCache` or overwrite buttons after switching orders.
  - Reset stale `pendingChildOrder` and `portalExtraSlotsExpanded` cleanly when switching to a different `o.id` in `enterPortal`.

### Task 4: Automated & Localhost Browser Verification
- Update & expand `tests/one-click-import.test.js` covering Hiddify raw URI, locked slot 1-line notice below grayed buttons (no frosted box), and concurrent Order A -> Order B switching / stale `refreshOrder` isolation.
- Run `npm test`, `npm run build`, `node --check worker.js`.
- Seed `local-test-servers.mjs` with active Order A (`DHORDERAAA01`), active Order B (`DHORDERBBB02`), and locked slot #1/#2 so localhost Browser Subagent tests F5 reload on `/portal/order/DH...`, 1st-click `#loginSearchBtn`, Enter submit, switching Order A <-> Order B (buttons active cleanly), locked UI below buttons, and Hiddify raw `href` / modal behavior across Desktop + Mobile viewports.
