# Design System - Digital Curator Style

Vibe Platform được thiết kế theo phong cách hiện đại với: **Dark Mode, Glassmorphism, Neon Blue/Purple**. 🔮✨

## 🎨 Bảng màu (Colors)
Tất cả màu sắc được khai báo tập trung tại `src/assets/styles/variables.css`.

| Token | Giá trị | Cách dùng |
| :---| :---| :---|
| `--bg` | `#060e20` | Full page background |
| `--bg-sidebar` | `#091328` | Thanh bên (Sidebar) |
| `--bg-card` | `#141f38` | Dashboard cards, popups |
| `--primary` | `#6dddff` | Màu nhấn lạnh (Xanh neon) |
| `--accent` | `#d277ff` | Màu nhấn nóng (Tím neon) |
| `--text` | `#dee5ff` | Nội dung chính (Chữ sáng) |
| `--text-dim` | `#a3aac4` | Nội dung phụ, metadata |

## 📐 Quy tắc thiết kế (The Design Rules)
1. **Glassmorphism**:
   - Sử dụng `backdrop-filter: blur(12px)`.
   - Kết hợp `background: rgba(var(--bg-card), 0.7)`.
   - Border cực mỏng (`1px solid var(--outline)`).
2. **Typography**:
   - **Body**: [Inter](https://fonts.google.com/specimen/Inter) (Sạch sẽ, dễ đọc).
   - **Heading**: [Manrope](https://fonts.google.com/specimen/Manrope) (Bold, cá tính, mạnh mẽ).
3. **Animations**:
   - **Hover**: Biến đổi nhẹ nhàng (`transform: translateY(-4px)`).
   - **Transitions**: Dùng Cubic-bezier (`cubic-bezier(0.4, 0, 0.2, 1)`) cho mượt mà (smooth action).
4. **Icons**:
   - Ưu tiên dùng Emoji (nhẹ nhàng, vui vẻ) hoặc SVG Icons đơn giản.

## 🖥️ Quy chuẩn Viewport & Chống Tràn Khung (Desktop & Mobile)
- **Ngân sách chiều cao Laptop (`<= 680px`):** Mọi màn hình Game/App tương tác (`intro`, `create`, `gameplay`, `end`) phải lọt gọn trong khung nhìn `1280×720` / `1366×720` / `1536×729` (không bị đẩy nút chính ra khỏi màn hình); không bóp nhỏ vùng chơi chính (bàn cờ/canvas phải giữ tỷ lệ cân xứng `~70–85%` chiều cao viewport và đẩy panel phụ sang cột bên cạnh).
- **Ưu tiên lưới ngang trên Desktop:** Bọc dashboard/đồ thị + chỉ số thành lưới 2 cột rộng (`max-width: 1040–1180px`) thay vì xếp dọc 1 cột hẹp `780px`. Với danh sách 3 nút lựa chọn thì dùng 3 cột đều `repeat(3, minmax(0, 1fr))` trên desktop (dưới `960px` chuyển 1 cột).
- **Không chồng padding cha–con:** Wrapper ngoài (`.screen-center`, layout) và thẻ con (`.end-container`, `.create-card`) không cộng dồn padding dọc lớn.
- **Mobile `360px+`, chống tràn Flex & Focus an toàn:** Luôn dùng `minmax(0, 1fr)` cho mọi grid, đặt `min-width: 0` (kèm `overflow-wrap: anywhere` / `text-overflow: ellipsis`) cho flex-child và `overflow-x: clip`/`hidden` ở wrapper ngoài; `:key` gắn ID sự kiện cho nút động và `outline-offset: -2px` cho `:focus-visible`.

---
🚀 **Thiết kế phải mang lại cảm giác "Wow" ngay từ giây đầu tiên.**
