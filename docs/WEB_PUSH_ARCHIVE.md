# Tài liệu Lưu trữ Tích hợp Web Push (Webpushr) — VPNTrinhHg

> **Trạng thái:** Đã gỡ khỏi codebase hoạt động để giao diện Admin gọn gàng hơn (tài liệu này giữ lại để khôi phục nhanh khi lượng khách tự mua qua web tăng lên).
> **Lưu ý bảo mật:** KHÔNG lưu giá trị thật của `WEBPUSHR_KEY`, `WEBPUSHR_AUTH_TOKEN` hoặc tracking key trong file này. Luôn đặt chúng trong Cloudflare Worker Secrets hoặc lấy lại từ Dashboard Webpushr.

---

## 1. Kiến trúc tổng quan

Hệ thống trước đây dùng dịch vụ **Webpushr** (thay cho tự ký VAPID/RFC 8291 trong Worker) gồm 3 lớp:

1. **Service Worker tại root:** `public/webpushr-sw.js`
   ```js
   importScripts('https://cdn.webpushr.com/sw-server.min.js');
   ```
   Phải phục vụ công khai ở đường dẫn `/webpushr-sw.js` (`https://<domain>/webpushr-sw.js`).

2. **Frontend SDK (`index.html` & `admin.html`):**
   Chèn trước thẻ `</body>` với site tracking key lấy từ Webpushr Dashboard → Integration → Manual Integration:
   ```html
   <!-- start webpushr code -->
   <script>
   (function(w,d,s,id){
     if(typeof(w.webpushr)!=='undefined') return;
     w.webpushr=w.webpushr||function(){(w.webpushr.q=w.webpushr.q||[]).push(arguments)};
     var js,fjs=d.getElementsByTagName(s)[0];
     js=d.createElement(s);js.id=id;js.async=1;
     js.src="https://cdn.webpushr.com/app.min.js";
     fjs.parentNode.appendChild(js);
   }(window,document,'script','webpushr-jssdk'));
   webpushr('setup',{'key':'<YOUR_SITE_TRACKING_KEY>'});
   </script>
   <!-- end webpushr code -->
   ```

3. **Backend REST API (`worker.js`):**
   Gọi 2 endpoint của Webpushr với header `webpushrKey` và `webpushrAuthToken` (lấy từ **Integration → REST API Keys**):
   - Gửi theo nhóm/đơn hàng (`attribute`): `POST https://api.webpushr.com/v1/notification/send/attribute`
     ```json
     {
       "title": "VPNTrinhHg · Đơn {id} đã kích hoạt",
       "message": "Gói {pkg} đã sẵn sàng sử dụng (HSD: {expDate}).",
       "target_url": "https://<domain>/portal/order/{id}",
       "attribute": { "order_id": "DHXXXXXXXXXX" }
     }
     ```
   - Gửi cho Admin: dùng `"attribute": { "role": "admin" }`.
   - Gửi broadcast toàn bộ: `POST https://api.webpushr.com/v1/notification/send/all` (không truyền `attribute`).

---

## 2. Biến môi trường (Cloudflare Worker Secrets)

| Tên Secret | Nơi lấy trong Webpushr Dashboard |
|---|---|
| `WEBPUSHR_KEY` | Integration → REST API Keys → **Key** (Chìa khóa) |
| `WEBPUSHR_AUTH_TOKEN` | Integration → REST API Keys → **Auth Token** (Mã xác thực) |

Khi thiếu một trong hai biến, hàm gửi phải bỏ qua an toàn (`{ ok: false, skipped: true }`) để không làm lỗi luồng đơn hàng.

---

## 3. Lưu ý quan trọng đã rút ra khi triển khai thực tế

- **Nút xin quyền chủ động sau khi khách chọn "Not yet":**
  - `window.webpushr('showPrompt')` **không tồn tại** trong `app.min.js`.
  - Handler chính thức được Webpushr bind cho nút đăng ký là `window._webpushrRequestPermission()`.
  - Khi khách bấm "Not yet", Webpushr lưu `localStorage._webpushrPromptAction`. Muốn hiện lại hộp xin quyền khi khách chủ động bấm nút, cần gọi `localStorage.removeItem('_webpushrPromptAction')` trước rồi mới gọi `window._webpushrRequestPermission()`.
- **Gắn thẻ `attributes`:**
  - Chỉ gọi `window.webpushr('attributes', { order_id, email })` (khách) hoặc `window.webpushr('attributes', { role: 'admin' })` (Admin) khi `window.WebPushr?.endpoint` đã tồn tại; xóa cache `localStorage._webpushrCustomAttribute` nếu payload thay đổi.
- **Chuông nổi & Opt-in Prompt mặc định của Webpushr:**
  - Tắt chuông nổi và popup Opt-in Prompt trong Webpushr Dashboard (**Settings → Opt-in Prompt**) để tránh đụng giao diện với header/banner của web.
- **iOS Safari (16.4+):**
  - Web Push chỉ hoạt động sau khi người dùng đã **Thêm vào Màn hình chính (PWA)** rồi mở từ biểu tượng đó.
- **Đa website (1 tài khoản / 3 web):**
  - Webpushr cho phép thêm **không giới hạn số website** trên mọi gói (kể cả Free).
  - **Quota subscriber được dùng chung** trên toàn tài khoản (tổng gộp của Web 1 + Web 2 + Web 3, ví dụ Free 10.000 subscribers).

---

## 4. Danh sách sự kiện đã từng tích hợp

- **Khách hàng (`attribute: { order_id }`):**
  `new`, `renew`, `upgrade`, `exp` (cron nhắc D-1..D-3, chống gửi trùng qua KV key `PUSH_EXP_SENT`), `data_done`, `failed`, `support`.
- **Admin (`attribute: { role: "admin" }`):**
  `admin_new`, `admin_renew`, `admin_upgrade`, `admin_data`, `admin_paid`.
- **Biến mẫu đã hỗ trợ:** `{id}` / `{orderId}`, `{pkg}` / `{pkgName}`, `{expDate}` / `{exp}`, `{daysLeft}`, `{gb}`, `{email}`, `{total}`, `{method}`, `{reason}`.

---

## 5. Gợi ý nếu bật lại sau này

1. Cân nhắc quản lý số lượng subscriber thật qua Webpushr Dashboard hoặc API thống kê trước khi nhúng lại UI vào Admin.
2. Nên đặt toàn bộ cấu hình & nút bật/tắt gọn trong 1 phần nhỏ của Cài đặt thay vì trộn vào mọi màn hình Admin để tránh rối.
3. Gắn lại `public/webpushr-sw.js`, snippet SDK trong `index.html`, và gọi REST API từ Worker theo mục 1–2 ở trên.
