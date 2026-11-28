# Design Doc: Thiết kế lại Sub-tab Chi Phí & Hoa Hồng (`Admin → Doanh thu → Vốn`)

**Date:** 2026-11-28  
**Repository:** `trinhhg/vpntrinhhg3`  
**Status:** Draft — awaiting owner approval

---

## 1. Intent & Why

Nâng cấp toàn diện sub-tab **Chi phí / Vốn** (`revCost` trong tab **Doanh thu**) để khớp quy trình nhập nguồn VPN thực tế bằng **CNY**, loại bỏ các bước nhập thừa (`Số lượng`, `VND`), thay thế `Grid.js` bằng `Tabulator` (`tabulator-tables`), và bổ sung hệ thống theo dõi **Hoa hồng theo từng nguồn** giúp nhận biết nguồn nào đang còn nhiều hoa hồng CNY để dùng mua gói `0 CNY` tránh lãng phí.

---

## 2. Goals, Non-Goals & Constraints

### Goals
1. **Thay thế `Grid.js` bằng `Tabulator` (`tabulator-tables`, MIT):** Gỡ `gridjs` (chỉ đang được dùng duy nhất tại `revCost`), lắp bảng Tabulator hoàn chỉnh (tìm kiếm, sắp xếp, phân trang, responsive) cho cả **Bảng Chi phí vốn** và **Bảng Hoa hồng**.
2. **Làm lại toàn bộ Form Thêm Chi Phí:**
   - **Nguồn mua:** Hàng nút bấm chọn nhanh (mặc định 3 nguồn `Liangxin`, `DJJC`, `Kitty` khai báo rõ qua hằng số `COST_SOURCE_DEFAULTS` ở đầu code để dễ chỉnh cứng) + nút `+ Khác` để tự nhập tên nguồn riêng + nút `⚙️` cho phép chọn hiện `1`, `2` hoặc `3` nút nhanh và chọn nguồn mặc định.
   - **Dung lượng (thay Tên gói/node gốc):** Định dạng dung lượng theo tháng/năm (VD: `100GB/tháng`, `200GB/năm`), tích hợp **dropdown tùy biến** lưu tự động các mức dung lượng đã nhập kèm nút `×` để xóa từng mục khỏi danh sách, đồng thời nhớ giá chuẩn CNY theo cặp `(Nguồn, Dung lượng)`.
   - **Xóa hẳn ô Số lượng.**
   - **Giá tiền (thay Đơn giá):** Chỉ dùng đơn vị **CNY (¥)** (bỏ VND khỏi form nhập mới). Có nút chọn nhanh **"Mua bằng Hoa hồng (0 CNY)"** — khi bật, thực chi = `0 CNY` và tự tra giá chuẩn của `(Nguồn, Dung lượng)` để tính vào `Hoa hồng đã tiêu` (cho phép sửa tay nếu cần).
   - **Ngày mua (Nhập nhanh thông minh):** Hỗ trợ `DD/MM/YYYY`, `DD/MM`, `DD/M` (và `D/M`), tự điền năm hiện tại theo `nowMs()` / `TZN()` khi thiếu `YYYY`, kiểm tra ngày hợp lệ theo lịch, chuẩn hóa và luôn hiển thị `DD/MM/YYYY` trong bảng.
   - **Ghi chú:** Đổi nhãn/placeholder từ `Ghi chú chi phí` thành `Ghi chú`.
3. **Bố cục Hoa hồng (Phương án 1 — Xếp dọc 1 luồng):**
   - Trên cùng: **Thẻ Hoa hồng theo từng nguồn** — cho phép nhập/lưu trực tiếp số **Hoa hồng còn lại (¥)** theo từng nguồn, tự động hiển thị **Đã dùng (¥)** (tổng giá trị các đơn `0 CNY` mua bằng hoa hồng của nguồn đó) và **Tổng đã nhận (¥) = Còn lại + Đã dùng**. Tô màu nổi bật nguồn còn số dư hoa hồng > 0 để dễ nhìn.
   - Giữa: **Form Thêm Chi Phí** + **3 KPI** (`Tổng Chi Phí Vốn` thực chi tiền mặt, `Doanh Thu Thuần`, `Lợi Nhuận Sau Vốn`).
   - Dưới: **Bảng Tabulator 1 (Danh sách Chi phí vốn)** và **Bảng Tabulator 2 (Chi tiết đơn 0 CNY đã dùng Hoa hồng)**.
4. **Tương thích ngược dữ liệu cũ:** Các khoản chi phí cũ trong `cmsDb.costs` (nếu có `cur: "VND"` hoặc `qty > 1`) vẫn hiển thị đúng giá trị tổng và cộng đúng vào `costSum()`.

### Non-Goals & Anti-Goals
- Không thay đổi các tab khác ngoài sub-tab Chi phí / Vốn (`revCost`) và các helper liên kết với `costSum()`/`renderRevenue()`.
- Không chỉnh sửa `worker.js` — lưu dữ liệu mới trong `cmsDb` qua `saveCmsDb({ _partial: true, ... })` (đã được Worker `/api/cms` hỗ trợ sẵn).
- Không ghi dữ liệu test vào `ALL_CMS` production khi chạy E2E (dùng server local test cô lập cho E2E trên `localhost`).
- Không `git commit`, `git push`, hay deploy lên Cloudflare.

### Constraints
- Tuân thủ `AGENTS.md`: pin version phụ thuộc mới (`tabulator-tables`, MIT), cập nhật `THIRD_PARTY_NOTICES.md` và `vite.config.js`.
- Escape toàn bộ chuỗi người dùng nhập (`esc()`) trước khi render vào HTML/Tabulator formatter để chống XSS.

---

## 3. Approaches Considered (Owner-Confirmed)

1. **Thư viện bảng:** Chọn **`tabulator-tables` (MIT)** thay thế hoàn toàn `gridjs` (loại `TanStack Table` và `Simple-DataTables` vì chủ dự án ưu tiên thư viện có sẵn UI/repo chỉ về lắp).
2. **Nghiệp vụ Hoa hồng:** Chọn **Mô hình đơn 0 CNY + Sổ dư nhập tay theo nguồn** — khi mua VPN bằng hoa hồng, lưu khoản chi phí với thực chi `0 CNY` và giá trị quy đổi `commValue` tự tra từ giá chuẩn của `(Nguồn, Dung lượng)` (có thể sửa tay). Số dư còn lại mỗi nguồn được nhập trực tiếp; `Tổng hoa hồng đã nhận = Còn lại + Đã dùng`. Khoản `0 CNY` không trừ vào Lợi nhuận ròng.
3. **Bố cục tổng thể:** Chọn **Phương án 1 (1 luồng dọc):** Thẻ Hoa hồng từng nguồn → Form Thêm Chi Phí → 3 KPI → Bảng Chi phí vốn (Tabulator) → Bảng Chi tiết Hoa hồng (Tabulator).
4. **Chọn Nguồn nhanh:** Chọn kết hợp **hằng số cấu hình mặc định trong code (`COST_SOURCE_DEFAULTS`) + nút `⚙️` trên UI** cho phép chọn số nút hiển thị (`1 | 2 | 3`) và nguồn mặc định + nút `+ Khác` để nhập nguồn tự do.
5. **Dữ liệu cũ:** Giữ tương thích ngược cho bản ghi VND / có SL cũ trong `cmsDb.costs`; chỉ áp dụng 100% CNY và bỏ SL cho bản ghi mới.

---

## 4. Technical Design Details

### 4.1. Cấu trúc dữ liệu (`cmsDb` trong KV `ALL_CMS`)
Worker `/api/cms` hiện tại ghi đè từng key top-level khi nhận `{ _partial: true, ...patch }`. Vì vậy ta lưu:
- **`cmsDb.costs`** *(mảng hiện có, mở rộng tương thích ngược)*:
  ```js
  {
    id: "C-1732800000000",
    ts: 1732726800000,         // Timestamp 00:00:00 tại TZN()
    src: "Liangxin",           // Tên nguồn
    cap: "200GB/năm",          // Dung lượng (thay item; fallback đọc item cho bản ghi cũ)
    unit: 50,                  // Giá tiền thực chi (0 nếu mua bằng hoa hồng)
    cur: "CNY",                // Luôn "CNY" với bản ghi mới
    total: 50,                 // Thực chi (= unit, 0 nếu mua bằng hoa hồng)
    payType: "cny",            // "cny" | "commission"
    commValue: 0,              // Giá trị CNY của gói khi payType === "commission"
    note: "..."                // Ghi chú
  }
  ```
- **`cmsDb.costMeta`** *(key top-level mới trong `cmsDb`, lưu qua `saveCmsDb({ costMeta: cmsDb.costMeta })`)*:
  ```js
  {
    visibleSources: 3,         // 1 | 2 | 3
    defaultSource: "Liangxin", // Nguồn được chọn sẵn khi mở form
    capacities: [              // Danh sách dropdown Dung lượng + giá chuẩn theo nguồn
      { label: "200GB/năm", prices: { Liangxin: 50, DJJC: 45 }, defaultPrice: 50 }
    ],
    commissions: {             // Số dư hoa hồng còn lại (CNY) nhập theo từng nguồn
      Liangxin: { remainingCny: 35.5, updatedAt: 1732800000000 },
      DJJC: { remainingCny: 0, updatedAt: 1732800000000 },
      Kitty: { remainingCny: 12, updatedAt: 1732800000000 }
    }
  }
  ```

### 4.2. Hằng số cấu hình nguồn mặc định trong code (`src/admin.js`)
```js
const COST_SOURCE_DEFAULTS = {
  sources: ["Liangxin", "DJJC", "Kitty"], // Danh sách nguồn mặc định (sửa trực tiếp tại đây)
  defaultSource: "Liangxin",              // Nguồn mặc định chọn sẵn
  visibleCount: 3                         // Số nút nguồn hiển thị mặc định (1, 2 hoặc 3)
};
```

### 4.3. Logic tính toán & chuẩn hóa
1. **`parseQuickCostDate(raw, nowMsVal, tzName)`:**
   - Chấp nhận `DD/MM/YYYY`, `DD/MM`, `DD/M`, `D/M/YYYY`, `D/M`.
   - Khi thiếu năm: lấy năm hiện tại theo `dayjs(nowMsVal).tz(tzName).year()`.
   - Kiểm tra hợp lệ lịch chính xác (VD: từ chối `31/02/2026`, `29/02/2026`, tháng `> 12`, ngày `< 1`).
   - Trả về `{ ok, ts, formatted: "DD/MM/YYYY" }` hoặc `{ ok: false, error }`.
2. **`costSum(selectedMonth)`:**
   - Bản ghi có `payType === "commission"` có chi phí thực chi tiền mặt = `0` (không cộng vào `totalPoolCost` hay trừ vào Lợi nhuận ròng).
   - Bản ghi cũ (`cur === "VND"`, `USD`, `CNY` hoặc có `qty`) giữ nguyên quy đổi `total` sang VND theo `getRevRates()`.
3. **`computeCommissionStats(costs, costMeta)`:**
   - Gom tất cả nguồn từ `COST_SOURCE_DEFAULTS.sources`, `Object.keys(costMeta.commissions)`, và các nguồn xuất hiện trong `costs`.
   - Với mỗi nguồn:
     - `remainingCny`: từ `costMeta.commissions[src]?.remainingCny || 0`
     - `spentCny`: tổng `commValue` (fallback lookup từ preset nếu thiếu) của các đơn `payType === "commission"` thuộc nguồn đó
     - `totalEarnedCny`: `remainingCny + spentCny`
4. **Tra giá gói chuẩn (`lookupCapacityPrice(costMeta, costs, src, cap)`):**
   - Ưu tiên `capacities.find(c => c.label === cap)?.prices?.[src]` → `defaultPrice` → lần mua trả tiền gần nhất cùng `(src, cap)` → lần mua trả tiền gần nhất cùng `cap`.

### 4.4. Kiểm thử & Cô lập E2E
- Thêm hỗ trợ `import.meta.env?.VITE_WORKER_URL` trong `src/api.js` (mặc định vẫn là `https://vpntrinhhg3worker.lucastanora.workers.dev` khi build production) để khi chạy E2E trên `localhost` có thể trỏ tới mock Worker API cục bộ tại `127.0.0.1`, đảm bảo test đầy đủ luồng đăng nhập, tạo/xóa chi phí, cập nhật hoa hồng, xóa preset dung lượng và reload kiểm tra dữ liệu **mà không ghi nhầm dữ liệu test vào `ALL_CMS` production**.
- Viết unit tests (`vitest`) cho toàn bộ hàm thuần (`parseQuickCostDate`, `computeCommissionStats`, `lookupCapacityPrice`, `costSum`, quản lý capacity preset).
- Kiểm thử E2E thực tế bằng **Browser Subagent** trên `localhost` ở cả Desktop (`1280x800`) và Mobile (`390x844`).
