# QUY TẮC LẬP TRÌNH BẮT BUỘC: ROBO HẠT MẦM (3D LOW POLY)

## 1. Tech Stack & Ràng buộc
- Chỉ sử dụng: React + Vite + TypeScript (`strict: true`) + Three.js (`three`, `@types/three`).
- KHÔNG dùng `any`, KHÔNG tắt kiểm tra lỗi TypeScript (`@ts-ignore`, `@ts-nocheck`).
- KHÔNG tự ý cài thêm thư viện ngoài (như `@react-three/fiber`, `gsap`, `lucide-react`, `tailwindcss`...) nếu không được yêu cầu rõ.
- KHÔNG xóa hoặc sửa đổi `spec.md` và file quy tắc này.

## 2. Kiến trúc 2 lớp tách biệt (Cấm trộn lẫn)
- `src/types/`: Chứa toàn bộ interface/type dùng chung (`TileType`, `Direction`, `CommandType`, `LevelData`, `StepResult`, `GameState`).
- `src/logic/`: Thuần TypeScript. TUYỆT ĐỐI KHÔNG import `three`, `react`, hay động đến DOM. Chỉ xử lý lưới 2D `(x, y)`, trạng thái robot, va chạm và trả về danh sách `StepResult[]`.
- `src/render/`: Three.js Low Poly (`flatShading: true`, 1 `DirectionalLight` + 1 `AmbientLight`). Chỉ nhận dữ liệu từ `src/logic/` để vẽ và chạy hoạt ảnh. Bắt buộc `dispose()` geometry/material khi hủy scene để tránh rò rỉ bộ nhớ.
- `src/data/levels.json`: Dữ liệu 10 màn chơi tăng dần độ khó. Không hardcode bản đồ trong file `.ts`/`.tsx`.
- `src/systems/`: `AudioManager.ts` (Web Audio API, không dùng file `.mp3`) và `SaveManager.ts` (lưu tiến trình bằng `localStorage`).

## 3. Chống lỗi Logic & Game State
- Khi robot đang chạy chuỗi lệnh (`isRunning === true`), bắt buộc khóa mọi thao tác thêm/xóa thẻ lệnh và đổi màn chơi.
- Khi bấm **Reset** hoặc gặp lỗi (đụng tường, rơi hố, hết lệnh chưa tới đích): đưa robot, thùng, công tắc, cổng và pin về đúng trạng thái ban đầu của màn, nhưng **giữ nguyên chuỗi thẻ lệnh** để người chơi sửa lỗi ngay.
- Mọi màn chơi trong `levels.json` phải có lời giải hợp lệ và đạt được 3 sao (số thẻ tối ưu chính xác).

## 4. Mobile-First UX (Màn hình dọc)
- Bố cục khóa gọn trong `100dvh` (`overflow: hidden` trên `body`), không vỡ layout trên desktop.
- Nửa trên (~55%): Canvas 3D góc nhìn 3/4 + thanh tiêu đề gọn.
- Nửa dưới (~45%): Thanh chương trình (tô sáng thẻ đang chạy, tô đỏ thẻ lỗi), Kho thẻ lệnh (nút to dễ bấm, chạm 1 lần để thêm), và cụm nút Chạy / Từng bước / Đặt lại / Xóa hết.

## 5. Quy trình làm việc & Kiểm tra
- Chỉ làm đúng phạm vi từng bước được giao, không tự ý viết tràn sang bước khác hoặc refactor ngoài yêu cầu.
- Code sạch, ngắn gọn, không comment thừa.
l