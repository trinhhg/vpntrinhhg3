# Portal Sub-Link Visibility, Collapsible Slots & Official App Logos Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Admin controls to toggle showing the Portal masked `<input>` (`showSubLinkInput`, default `false`) and collapsing selected secondary Subscription URL slots (`collapseSubSlots`, `collapsedSubSlotList`) behind a `▾/▴` drawer, and upgrade the 3 1-click import buttons with official local app logos (`Hiddify`, `FlClash`, `Karing`) and a clean neutral UI.

**Architecture:** Persist `showSubLinkInput`, `collapseSubSlots`, and `collapsedSubSlotList` in `ALL_CMS.settings` via Admin `Quản trị Web -> Giao diện & Tiện ích`, expose them in `worker.js` (`publicOrder` & `/api/public/config`), and render Portal slots dynamically in `src/customer.js` with preserved accordion state across order polling and a frosted maintenance lock overlay when the `<input>` is hidden.

**Tech Stack:** Vanilla ES Modules (`src/customer.js`, `src/admin.js`), Tailwind CSS, Cloudflare Worker (`worker.js`), local static assets (`public/assets/apps/`), Vitest, Vite.

## Global Constraints
- Keep Admin Order Edit modal (`#mOLink1/2/3`), Link Pool, and all fulfillment/sub_link/verify_email API contracts unchanged.
- Default `showSubLinkInput = false` (hidden `<input>` on Portal) and `collapseSubSlots = false` (show all 3 slots unless Admin turns collapsing on).
- Never allow collapsing all 3 slots simultaneously in Admin (keep at least 1 primary slot visible).
- Use official local logos under `/assets/apps/` (`hiddify.svg`, `flclash.png`, `karing.png`) with zero external CDN dependencies.

## Review Focus
- Polling (`refreshOrder` -> `updatePortalInfo`) snapping the secondary slot accordion shut while the customer is viewing `#2`/`#3`: store `portalExtraSlotsExpanded` per order session and reset on `logout()` or order ID change.
- Locked slot (`lockOn`) when `showSubLinkInput` is `false`: render a frosted backdrop overlay blocking clicks across the slot's action area with a soft amber/slate maintenance banner (never bright harsh red).
- Admin selecting all 3 slots in collapse checkboxes: guard in UI/save handler so at least 1 slot remains uncollapsed.

---

### Task 1: Worker Config Exposure (`worker.js`)
- Modify `publicOrder` and `GET /api/public/config` in `worker.js` to return `showSubLinkInput: s.showSubLinkInput === true`, `collapseSubSlots: s.collapseSubSlots === true`, and `collapsedSubSlotList: normalizeCollapsedSlots(s.collapsedSubSlotList)`.

### Task 2: Admin Toggle Cards (`admin.html`, `src/admin.js`)
- Add 2 cards in `admin.html` (`#wpane-ui`):
  1. `Hiển thị ô Link Sub ở Portal (Index)` (`#toggleShowSubLinkInput`, `#showSubLinkInputBadge`, `#btnSaveShowSubLinkInput`).
  2. `Thu gọn các mục Subscription URL phụ` (`#toggleCollapseSubSlots`, `#collapseSubSlotsBadge`, checkboxes `#chkCollapseSlot1..3`, `#btnSaveCollapseSubSlots`).
- Wire hydration & save handlers in `src/admin.js` and expose on `window`.

### Task 3: Portal Slot Redesign, Lock Overlay & Collapsible Drawer (`src/customer.js`)
- Render clean neutral 1-click cards using `/assets/apps/hiddify.svg`, `/assets/apps/flclash.png`, `/assets/apps/karing.png` with 2-tier labels (`Nhập vào` + app name).
- Conditionally render `<input id="subLink${i}">` only when `showSubLinkInput === true`; when `false`, use a balanced 2-column `COPY` + `LẤY QR` row and a harmonious frosted lock overlay on the slot card when `slotData.isLock` is true.
- Group Admin-selected secondary slots into `#portalExtraSlotsToggle` (`Xem thêm Link dự phòng (#2, #3)`) + `#portalExtraSlotsBody`, preserving `portalExtraSlotsExpanded`.

### Task 4: Tests, Build & Real-Browser Verification
- Update `tests/one-click-import.test.js`, run `npm test`, `npm run build`, `node --check worker.js`, and run Browser Subagent E2E on Desktop + Mobile `375x812`.
