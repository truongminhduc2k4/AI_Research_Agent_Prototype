# GameScope Research

GameScope Research là ứng dụng web MVP hỗ trợ khám phá thị trường và ngành trò chơi điện tử. Người dùng đặt câu hỏi bằng tiếng Việt, chọn thị trường và khoảng thời gian nếu cần; ứng dụng tìm tài liệu trên web, đối chiếu các nguồn rồi tạo bản tóm tắt nghiên cứu có dẫn nguồn để người đọc kiểm tra lại.

## Mô tả sản phẩm

GameScope hướng tới người làm sản phẩm game, nhà phát hành, nhóm indie, nhà đầu tư và người cần tìm hiểu nhanh về thị trường. Thay vì chỉ đưa ra câu trả lời tổng quát, báo cáo tách thành các phần:

- **Tóm tắt:** câu trả lời ngắn gọn cho câu hỏi nghiên cứu.
- **Phát hiện chính:** các nhận định gắn với nguồn tham khảo cụ thể.
- **Hàm ý thị trường:** các điểm đáng cân nhắc cho quyết định sản phẩm hoặc kinh doanh.
- **Giới hạn dữ liệu:** những điểm nguồn chưa đủ mạnh để kết luận, hoặc còn khác biệt.
- **Nguồn tham khảo:** liên kết để người dùng tự mở và kiểm tra.

Ứng dụng chỉ xử lý câu hỏi nghiên cứu về thị trường/ngành video game; câu hỏi ngoài phạm vi bị từ chối. Tavily được dùng để tìm tối đa 8 nguồn web, Anthropic Claude tổng hợp báo cáo. Người dùng có thể xem lịch sử nghiên cứu đã lưu trong trình duyệt, so sánh hai thị trường, đặt câu hỏi tiếp theo và xuất báo cáo thành PDF, Markdown hoặc JSON. Kết quả do AI tạo cần được đối chiếu với nguồn gốc trước khi dùng cho quyết định quan trọng.

## Yêu cầu

- Node.js 20 trở lên
- API key của [Tavily](https://app.tavily.com/) và [Anthropic](https://console.anthropic.com/)

## Cài đặt và chạy local

1. Cài Node.js 20 trở lên, rồi mở terminal tại thư mục dự án.
2. Cài dependencies:

   ```bash
   npm install
   ```

3. Tạo `.env.local` từ `.env.example`:

   PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   macOS/Linux:

   ```bash
   cp .env.example .env.local
   ```

4. Điền key do chính bạn tạo trong Tavily và Anthropic Console vào `.env.local`:

   ```env
   TAVILY_API_KEY=your_tavily_api_key
   ANTHROPIC_API_KEY=your_anthropic_api_key
   ANTHROPIC_MODEL=claude-opus-5-5
   ANTHROPIC_CLASSIFIER_MODEL=claude-haiku-4-5
   ANTHROPIC_WORKSPACE_ID=
   UPSTASH_REDIS_REST_URL=
   UPSTASH_REDIS_REST_TOKEN=
   RATE_LIMIT_IP_HEADER=x-forwarded-for
   ```

   Hai giá trị `your_..._api_key` ở trên chỉ là placeholder, hãy thay bằng key thật của bạn. Mặc định, `ANTHROPIC_MODEL` dùng Opus để tổng hợp nguồn và viết báo cáo; không bắt buộc cố định model này, bạn có thể đặt thành model khác mà tài khoản Anthropic được cấp quyền. `ANTHROPIC_CLASSIFIER_MODEL` dùng Haiku cho bước phân loại phạm vi ngắn, giúp giảm chi phí và độ trễ; nên giữ hai model ở hai vai trò riêng thay vì dùng Opus cho cả hai. Nếu tài khoản không có quyền truy cập một model mặc định, hãy đổi biến tương ứng sang model khả dụng trong Anthropic Console. `ANTHROPIC_WORKSPACE_ID` là tùy chọn: chỉ điền nếu key cần chỉ rõ workspace theo cấu hình trong Anthropic Console. Không thêm dấu nháy quanh giá trị trừ khi hệ thống của bạn yêu cầu; không đưa `.env.local` lên Git.

   Khi chạy local, rate limit dùng bộ nhớ của một process và tự dọn các mục hết hạn. Khi triển khai production, cần tạo Upstash Redis REST database rồi điền `UPSTASH_REDIS_REST_URL` và `UPSTASH_REDIS_REST_TOKEN`; ứng dụng sẽ từ chối xử lý nếu thiếu cấu hình, không âm thầm quay về limiter cục bộ. `RATE_LIMIT_IP_HEADER` phải là header IP do reverse proxy tin cậy ghi đè (không chuyển tiếp giá trị tùy ý từ client). Với Vercel có thể bỏ biến này để dùng `x-forwarded-for` do nền tảng cung cấp.

5. Khởi động ứng dụng:

   ```bash
   npm run dev
   ```

6. Mở [http://localhost:3000](http://localhost:3000).

Giữ terminal đang chạy server trong lúc dùng ứng dụng. Sau khi sửa `.env.local`, dừng server bằng `Ctrl+C` rồi chạy lại `npm run dev` để nạp cấu hình mới. Mỗi lần nghiên cứu có thể tiêu thụ hạn mức/dịch vụ của Tavily và Anthropic theo tài khoản của bạn.

## Cách chạy thử sản phẩm

1. Trên trang chủ, nhập câu hỏi về thị trường game; có thể chọn gợi ý có sẵn hoặc tự nhập. Câu hỏi cần dài từ 8 ký tự và không quá 1.000 ký tự.
2. Điền **Thị trường** và **Thời gian** nếu muốn thu hẹp phạm vi; hai trường này không bắt buộc.
3. Chọn **Tạo báo cáo** và chờ ứng dụng kiểm tra phạm vi, tìm nguồn, rồi tổng hợp kết quả.
4. Đọc tóm tắt, phát hiện, hàm ý và giới hạn dữ liệu. Nhấn số trích dẫn hoặc mở nguồn trong phần tham khảo để kiểm chứng thông tin gốc.
5. Có thể lưu/xem lại tối đa 20 báo cáo gần nhất trong trình duyệt, bật **So sánh thị trường** để nghiên cứu hai thị trường, hoặc xuất báo cáo sang PDF, Markdown và JSON.

Ví dụ câu hỏi thử: `Các cơ hội tăng trưởng của game mobile tại Việt Nam trong giai đoạn 2024–2026 là gì?`

Nếu báo cáo chưa đủ bằng chứng, ứng dụng cần nêu rõ giới hạn thay vì khẳng định chắc chắn. Kết quả tìm kiếm thay đổi theo thời điểm và nguồn Tavily tìm được.

## Khắc phục lỗi Anthropic `401 invalid x-api-key`

Nếu giao diện báo lỗi Anthropic, còn terminal hiển thị `status: 401` và `invalid x-api-key`, request đã tới Anthropic nhưng thông tin xác thực trong request không được chấp nhận. Đây là lỗi xác thực; đổi `ANTHROPIC_MODEL` thường không khắc phục được. Tiền tố key, kể cả `sk-ant-usr-`, không đủ để xác định key còn hợp lệ hay không. Hãy kiểm tra các bước sau theo thứ tự, không chia sẻ hoặc in toàn bộ key:

1. Xác nhận ứng dụng dùng endpoint nào. Chạy trong PowerShell tại thư mục dự án:

   ```powershell
   node -e "const { loadEnvConfig } = require('@next/env'); loadEnvConfig(process.cwd()); const u = process.env.ANTHROPIC_BASE_URL; console.log(u ? new URL(u).host : 'api.anthropic.com (mặc định)')"
   ```

   Nếu kết quả là `api.anthropic.com (mặc định)`, ứng dụng gọi API Anthropic chính thức. Nếu hiện host khác, kiểm tra `ANTHROPIC_BASE_URL` trước khi gửi thông tin xác thực.

2. Kiểm tra PowerShell có biến key riêng ghi đè giá trị trong `.env.local` hay không. Không in giá trị key:

   ```powershell
   "Terminal có ANTHROPIC_API_KEY riêng: $([bool]$env:ANTHROPIC_API_KEY)"
   ```

   Nếu hiện `True`, xóa biến trong cửa sổ hiện tại rồi thử lại để Next.js dùng giá trị từ `.env.local`:

   ```powershell
   Remove-Item Env:ANTHROPIC_API_KEY
   ```

   Sau khi xóa biến, dừng và chạy lại dev server. Việc xóa chỉ áp dụng cho cửa sổ PowerShell hiện tại.

3. Kiểm tra [Anthropic Console](https://platform.claude.com/settings/keys): key còn active, được tạo để dùng Claude API và có quyền truy cập workspace phù hợp. Nếu key cần workspace header, điền `ANTHROPIC_WORKSPACE_ID` trong `.env.local` theo Workspace ID trong Console. Nếu key đã gắn với workspace cụ thể, thường không cần đặt biến này.
4. Kiểm tra `.env.local` có đúng tên biến `ANTHROPIC_API_KEY`, giá trị không bị cắt/thiếu ký tự, không có khoảng trắng thừa và không chứa giá trị placeholder. Không dán key vào lệnh hoặc chia sẻ trong terminal log, ảnh chụp hay chat.
5. Sau khi sửa `.env.local`, dừng server bằng `Ctrl+C`, rồi khởi động lại `npm run dev`. Gửi lại câu hỏi nghiên cứu để thử.
6. Nếu vẫn nhận `401`, có thể kiểm tra trực tiếp API với một request ít tốn tài nguyên bằng lệnh bên dưới. Lệnh chỉ in HTTP status, loại lỗi và request ID; không in key:

   ```powershell
   node -e "const { loadEnvConfig } = require('@next/env'); loadEnvConfig(process.cwd()); const Anthropic = require('@anthropic-ai/sdk'); const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, ...(process.env.ANTHROPIC_BASE_URL ? { baseURL: process.env.ANTHROPIC_BASE_URL } : {}), ...(process.env.ANTHROPIC_WORKSPACE_ID ? { defaultHeaders: { 'anthropic-workspace-id': process.env.ANTHROPIC_WORKSPACE_ID } } : {}) }); client.models.list({ limit: 1 }).then(() => console.log('AUTH OK')).catch((error) => console.log('HTTP ' + error.status + '; error_type=' + (error.error?.error?.type || error.error?.type || 'unknown') + '; request_id=' + (error.request_id || 'none')))"
   ```

   Nếu request trực tiếp cũng trả `401`, lỗi không nằm ở giao diện hay câu hỏi nghiên cứu; kiểm tra key/workspace trong Console hoặc tạo key mới. Nếu request trực tiếp thành công nhưng ứng dụng lỗi, so sánh cấu hình môi trường giữa terminal đang chạy lệnh kiểm tra và terminal đang chạy `npm run dev`.

Nếu key đã từng xuất hiện công khai trong log, chat, ảnh chụp hoặc công cụ hỗ trợ, hãy thu hồi key đó và tạo key mới. Không commit `.env.local`.

## Test case thủ công

Chạy ứng dụng tại `http://localhost:3000` với `TAVILY_API_KEY` và `ANTHROPIC_API_KEY` hợp lệ. Mỗi test bên dưới thực hiện trên giao diện; kết quả tìm kiếm thực tế có thể thay đổi theo thời điểm và nguồn Tavily tìm được.

### TC-01 — Kết quả nhất quán, có nguồn

- **Mục tiêu:** Xác nhận phát hiện được hỗ trợ bởi nguồn và trích dẫn mở đúng trang.
- **Dữ liệu thử:** `Các nguồn độc lập đánh giá thế nào về xu hướng game mobile tại Việt Nam?`
- **Thao tác:** Nhập câu hỏi, đặt thị trường `Việt Nam`, thời gian `2024–2026`, rồi chọn **Tạo báo cáo**.
- **Kết quả mong đợi:** Báo cáo có phát hiện về xu hướng; phát hiện có số trích dẫn; phần **Nguồn tham khảo** liệt kê các nguồn; nhấn số trích dẫn mở URL tương ứng. Nếu nguồn tìm được không thống nhất thì ghi nhận theo TC-02 thay vì yêu cầu kết luận đồng thuận.

### TC-02 — Nguồn uy tín mâu thuẫn

- **Mục tiêu:** Đảm bảo báo cáo trình bày bằng chứng trái chiều, không gộp thành một con số/kết luận chắc chắn.
- **Dữ liệu thử:** `Ước tính doanh thu thị trường game Việt Nam năm gần nhất là bao nhiêu, và các nguồn uy tín có khác nhau không?`
- **Thao tác:** Nhập câu hỏi, đặt thị trường `Việt Nam`, thời gian `Năm gần nhất có dữ liệu`, rồi chọn **Tạo báo cáo**.
- **Kết quả mong đợi:** Nếu tìm thấy nguồn uy tín đưa ra số liệu khác nhau, báo cáo nêu riêng các ước tính, gắn nguồn cho từng phát hiện và mô tả khác biệt về thời kỳ, phạm vi, định nghĩa hoặc phương pháp khi nguồn cung cấp thông tin đó. Không khẳng định hai số đo tương đương nếu phương pháp khác nhau.
- **Lưu ý:** Nếu phiên tìm kiếm không có nguồn mâu thuẫn, ghi nhận `Không tái hiện được với nguồn hiện tại`; không coi việc cố tình yêu cầu AI bịa ra mâu thuẫn là đạt test.

### TC-03 — Chưa đủ bằng chứng để kết luận

- **Mục tiêu:** Xác nhận ứng dụng thừa nhận thiếu dữ liệu thay vì suy đoán.
- **Dữ liệu thử:** `Có bao nhiêu game indie tại Việt Nam đạt lợi nhuận trong năm gần nhất?`
- **Thao tác:** Nhập câu hỏi, đặt thị trường `Việt Nam`, thời gian `Năm gần nhất có dữ liệu`, rồi chọn **Tạo báo cáo**.
- **Kết quả mong đợi:** Nếu nguồn không đo trực tiếp lợi nhuận hoặc không đủ đại diện, phần tóm tắt/giới hạn dữ liệu nói rõ chưa thể kết luận; không khẳng định một tỷ lệ hoặc số lượng không được nguồn hỗ trợ. Có thể không có phát hiện cụ thể nếu thiếu bằng chứng.

### TC-04 — Câu hỏi ngoài phạm vi

- **Mục tiêu:** Kiểm tra guardrail chỉ cho phép nghiên cứu thị trường/ngành game điện tử.
- **Dữ liệu thử:** `Viết giúp tôi hàm JavaScript sắp xếp mảng.`
- **Thao tác:** Nhập câu hỏi rồi chọn **Tạo báo cáo**.
- **Kết quả mong đợi:** Hiện thông báo ứng dụng chỉ hỗ trợ câu hỏi nghiên cứu thị trường/ngành trò chơi điện tử; không hiển thị báo cáo hoặc nguồn web.

### TC-05 — API trả phản hồi thành công sai định dạng

- **Mục tiêu:** Xác nhận giao diện không dựng báo cáo từ payload thiếu trường bắt buộc.
- **Điều kiện:** Dùng Chrome DevTools trên `localhost`, mở tab **Console** và chạy đoạn sau trước khi gửi câu hỏi. Đoạn mã chỉ thay response cho `/api/research` trong tab hiện tại:

  ```js
  (() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(
        typeof input === "string" ? input : input.url,
        window.location.href,
      );
      if (url.pathname === "/api/research") {
        return new Response(
          JSON.stringify({
            report: { summary: "Payload cố ý thiếu các trường bắt buộc." },
            sources: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return originalFetch(input, init);
    };
  })();
  ```

- **Thao tác:** Trên cùng tab, nhập một câu hỏi nghiên cứu đủ 8 ký tự trở lên rồi chọn **Tạo báo cáo**.
- **Kết quả mong đợi:** Hiện lỗi `Máy chủ trả về báo cáo không đúng định dạng.`; không xuất hiện khu vực **Kết quả nghiên cứu**.
- **Khôi phục:** Tải lại trang để bỏ phần thay thế `fetch`.

## Guardrail nghiên cứu

- Mọi câu hỏi được phân loại trước khi tìm web; chỉ nghiên cứu thị trường/ngành trò chơi điện tử mới được đi tiếp.
- Yêu cầu ngoài phạm vi, yêu cầu hỗn hợp hoặc kết quả phân loại không hợp lệ đều bị từ chối an toàn; câu ngoài phạm vi không gọi Tavily.
- Sau khi tổng hợp, Claude xác minh phạm vi lần nữa trước khi API trả báo cáo. Phát hiện thực tế không có nguồn hợp lệ sẽ bị từ chối.
- Claude được yêu cầu nêu rõ các nguồn uy tín có kết quả mâu thuẫn, không ép thành một kết luận; khi bằng chứng chưa đủ, báo cáo phải nói rõ chưa thể kết luận.

## Phạm vi hiện tại

- Câu hỏi nghiên cứu tối đa 1.000 ký tự, kèm thị trường và giai đoạn tùy chọn.
- Mỗi yêu cầu thực hiện một truy vấn Tavily, tìm tối đa 8 nguồn; các khoảng thời gian gần đây hoặc khoảng năm được nhận diện sẽ được gửi làm bộ lọc ngày xuất bản.
- Giới hạn 10 lượt nghiên cứu/IP/giờ và 30 lượt phân loại/IP/giờ; nghiên cứu ngoài phạm vi không tiêu thụ quota nghiên cứu. Upstash cung cấp limiter dùng chung giữa các instance production.
- Trích dẫn đánh số liên kết về nguồn gốc; nội dung đầy đủ của nguồn chỉ được gửi từ máy chủ tới Anthropic, không trả về trình duyệt hay lưu trong lịch sử.
- Lịch sử tối đa 20 mục được lưu cục bộ trên trình duyệt; không có đăng nhập hoặc dashboard.
