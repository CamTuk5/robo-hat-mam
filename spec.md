# Đặc tả Dự án Game: Robo Hạt Mầm (3D Low Poly)

## 1. Tổng quan

**Robo Hạt Mầm** là game giải đố 3D Low Poly giúp học sinh tiểu học (6–11 tuổi) rèn tư duy lập trình bằng cách chọn và sắp xếp **thẻ lệnh** để điều khiển robot vượt chướng ngại vật, nhặt pin năng lượng và đi tới ô đích.

| Hạng mục | Yêu cầu |
| :--- | :--- |
| **Thể loại** | Giải đố theo lượt trên lưới 3D (Turn-based 3D Grid Puzzle) |
| **Đối tượng** | Học sinh tiểu học (Lớp 1–5) |
| **Đồ họa** | **3D Low Poly** tươi sáng, góc nhìn chéo từ trên xuống (Isometric / 3/4), ít chữ, dễ nhìn |
| **Nền tảng** | **Ưu tiên điện thoại (Mobile-first, màn hình dọc)**, chạy mượt trên cả trình duyệt di động và desktop |
| **Quy mô đề xuất** | 10–15 màn chơi (chia 3 mức độ tăng dần) |

## 2. Luồng chơi chính (Core Loop)

1. **Quan sát:** Người chơi nhìn bản đồ 3D (robot, hướng mặt, chướng ngại vật, pin và ô đích).
2. **Chọn thẻ lệnh:** Chạm vào các thẻ ở **Kho thẻ** để đưa vào **Thanh chương trình** theo thứ tự.
3. **Chạy & kiểm tra:** Bấm **Chạy (Play)** để robot thực thi lần lượt từng thẻ, hoặc **Từng bước (Step)** để xem từng lệnh một.
4. **Sửa lỗi / Qua màn:**
   - Nếu sai (đụng tường, rơi hố, hết lệnh chưa tới đích): robot có hoạt ảnh lắc đầu/chóng mặt vui nhộn, tô sáng thẻ gây lỗi và giữ nguyên chuỗi lệnh để sửa ngay.
   - Nếu tới đích: chấm điểm 1–3 sao và mở khóa màn tiếp theo.

## 3. Yêu cầu chức năng (Core Features)

### 3.1. Hệ thống thẻ lệnh

Mỗi nhóm thẻ có màu sắc và biểu tượng riêng biệt:

| Nhóm | Thẻ lệnh | Hành vi | Phạm vi |
| :--- | :--- | :--- | :--- |
| **Di chuyển (Xanh dương)** | Đi thẳng, Rẽ trái, Rẽ phải | Tiến 1 ô hoặc xoay tại chỗ 90° | Bắt buộc (MVP) |
| **Vượt cản (Xanh dương)** | Nhảy | Nhảy qua 1 ô hố nước/vũng bùn phía trước | Bắt buộc (MVP) |
| **Tương tác (Cam)** | Đẩy / Bấm công tắc | Đẩy thùng gỗ tiến 1 ô hoặc bật công tắc mở cửa/hạ cầu | Bắt buộc (MVP) |
| **Cấu trúc (Tím)** | Lặp lại (`x2`, `x3`, `x4`) | Lặp lại 1 thẻ hoặc nhóm thẻ liên tiếp | Mở rộng (Nice-to-have) |

### 3.2. Bản đồ 3D & Chướng ngại vật

- **Kích thước lưới:** `4×4` đến `7×7` ô vuông.
- **Thành phần bắt buộc (MVP):**
  - `FLOOR`: Ô đất đi bình thường.
  - `WALL`: Tường đá/cây chắn đường (không đi hay nhảy qua được).
  - `PIT`: Hố nước/vũng bùn (phải dùng thẻ **Nhảy** hoặc đẩy thùng lấp hố).
  - `CRATE` & `SWITCH` / `GATE`: Thùng gỗ đẩy được, công tắc mở cửa laser hoặc hạ cầu.
  - `COLLECTIBLE` & `GOAL`: Pin/hạt mầm để nhặt và ô đích kết thúc màn.
- **Thành phần mở rộng (tùy chọn):** Sàn băng trơn (trượt thẳng tới khi gặp vật cản) hoặc Băng chuyền tự đẩy 1 ô.

### 3.3. Hệ thống chấm điểm & Tiến trình

- **1 sao:** Robot tới được ô đích.
- **2 sao:** Tới đích và nhặt hết Pin/Hạt mầm trong màn.
- **3 sao:** Đạt 2 sao và tổng số thẻ dùng không vượt quá ngưỡng tối ưu của màn.
- Lưu tiến trình màn đã mở và số sao đạt được trên thiết bị (`localStorage` hoặc PlayerPrefs).

## 4. Yêu cầu 3D Low Poly & Trải nghiệm điện thoại (Mobile UX)

### 4.1. Đồ họa & Hoạt ảnh 3D Low Poly
- Dùng mô hình 3D ít đa giác (Low Poly) phong cách phẳng (flat shading), bảng màu tươi sáng, ánh sáng đơn giản (1 nguồn sáng chính + ambient light) để giữ FPS ổn định trên điện thoại.
- **Góc camera:** Cố định góc nhìn 3/4 nhìn rõ toàn bộ bàn cờ (có thể cho phép vuốt nhẹ để xoay nhẹ góc nhìn quanh bàn cờ).
- **Hoạt ảnh cơ bản cần có:** Robot di chuyển mượt giữa các ô, xoay 90°, nhảy vòng cung, nảy nhẹ khi đụng tường, và nhảy mừng khi thắng.
- Hướng mặt của robot phải thật rõ (mắt to phía trước + mũi tên chỉ hướng dưới chân).

### 4.2. Bố cục tối ưu cho điện thoại (Màn hình dọc)
- **Nửa trên (~55% màn hình):** Khu vực sân chơi 3D + thanh tiêu đề gọn (tên màn, số sao, nút chọn màn/âm thanh).
- **Nửa dưới (~45% màn hình):**
  - **Thanh chương trình:** Hiển thị chuỗi thẻ đã chọn, tô sáng thẻ đang chạy, chạm vào thẻ để xóa.
  - **Kho thẻ lệnh:** Các nút thẻ to, dễ bấm bằng ngón cái (**ưu tiên chạm 1 lần để thêm** thay vì bắt buộc kéo-thả trên màn hình nhỏ).
  - **Nút điều khiển:** **Chạy (Play)** nổi bật, **Từng bước (Step)**, **Đặt lại (Reset)** và **Xóa hết (Clear)**.

## 5. Gợi ý kỹ thuật cho sinh viên

- **Tech stack gợi ý (chọn 1 trong 2 hướng):**
  - *Web 3D (dễ chia sẻ qua link, chạy ngay trên điện thoại):* Three.js (hoặc React Three Fiber) + React/Vite.
  - *Game Engine (dễ làm animation & xuất APK/WebGL):* Unity (URP Mobile) hoặc Godot 4.
- **Kiến trúc nên tách 2 lớp độc lập:**
  - **Logic Engine:** Quản lý lưới 2D `(x, y)`, trạng thái robot, kiểm tra va chạm và thực thi từng lệnh (trả về danh sách bước di chuyển hoặc vị trí lỗi).
  - **3D Renderer & UI:** Đọc kết quả từ Logic Engine để phát hoạt ảnh 3D tương ứng.
- **Dữ liệu màn chơi:** Lưu cấu hình mỗi màn trong file JSON riêng (kích thước lưới, ma trận ô, vị trí robot, danh sách thẻ cho phép, số thẻ tối ưu 3 sao) để dễ thêm hoặc sửa màn mà không cần sửa code.

## 6. Tiêu chí nghiệm thu (Deliverables)

1. Chơi hoàn chỉnh ít nhất **10 màn** với độ khó tăng dần (từ đi thẳng/rẽ → nhảy hố → đẩy thùng/bấm công tắc → kết hợp).
2. Hiển thị đúng phong cách **3D Low Poly**, có hoạt ảnh di chuyển/xoay/nhảy/báo lỗi rõ ràng và âm thanh phản hồi cơ bản.
3. Thao tác mượt trên **màn hình điện thoại dọc** (không vỡ layout, nút bấm đủ lớn, không giật lag).
4. Không có lỗi logic kẹt màn (reset về đúng trạng thái ban đầu, chặn bấm sửa thẻ khi robot đang chạy, lưu được số sao sau khi tải lại game).