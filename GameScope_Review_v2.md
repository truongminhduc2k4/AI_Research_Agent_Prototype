# Review lần 2 — GameScope Research

So sánh: `90f1275` (first commit) → `c0ff85c` "Add market research improvements" (11/11/2026 23:57 +07)
Thay đổi: 8 file, +1.068 / −253 dòng. Kiểm chứng: `tsc --noEmit` đạt, `eslint app` sạch, `next build` thành công (Next 16.4.5).

## Tính năng mới trong commit này

- Shared types (`app/types.ts`), confidence cho từng finding (Cao/Trung bình/Thấp) + badge trên UI và trong PDF
- Câu hỏi gợi ý tiếp theo (follow-up questions, tối đa 3)
- Lịch sử nghiên cứu ở localStorage (tối đa 20 mục, xem lại được)
- Dark mode theo `prefers-color-scheme`
- Export thêm Markdown và JSON (bên cạnh PDF)
- So sánh 2 thị trường song song (compare mode, 2 panel)
- Tìm kiếm song song: Tavily `general` (advanced, 7 kết quả) + `news` (basic, 5 kết quả), khử trùng theo URL giữa 2 tập, tối đa 10 nguồn
- Rate limit in-memory: 10 request/giờ/IP + header `X-RateLimit-Remaining` + hiển thị "lượt còn lại" trên UI
- README viết lại rõ hơn; Next bump 16.4.0 → 16.4.5
- `app/upgrade-plan.md`: kế hoạch 10 mục — đã làm 9, còn streaming (mục 8) chưa triển khai

## Đối chiếu 12 phát hiện của review trước

| # | Phát hiện cũ | Trạng thái |
|---|---|---|
| 1 | Không auth/rate limit | **Fix một phần** — có rate limit nhưng còn lỗ hổng (xem N1) |
| 2 | Timeout lệch (60s vs ~110s), client không timeout | **Chưa fix** — thông số giữ nguyên, client vẫn `response.json()` vô điều kiện |
| 3 | e2e mất source `.py`, không CI, `.gitignore` thiếu | **Chưa fix** — không thay đổi gì; `.pyc` và `tsconfig.tsbuildinfo` vẫn tracked |
| 4 | Dùng Opus cho cả phân loại | **Chưa fix** — cả 2 lần gọi vẫn `claude-opus-5-5` |
| 5 | Trả full `content` nguồn về client | **Chưa fix** — `types.ts` còn giữ `content`, export JSON còn đính kèm |
| 6 | Validate hở, trùng lặp | **Fix một phần** — dedupe URL giữa 2 tập nguồn; `source_ids` vẫn chưa dedupe, giới hạn vẫn chỉ ở prompt |
| 7 | Không lọc thời gian thật ở Tavily | **Chưa fix hẳn** — thêm topic `news` giúp tin mới hơn, nhưng vẫn không có `time_range` |
| 8 | README lệch code (PDF) | **Fix, nhưng lệch chỗ mới** — cuối README đã đúng về PDF, song lại ghi "chưa có lưu lịch sử" trong khi commit này vừa thêm history, và "tìm tối đa 8 nguồn" trong khi code nay lấy tối đa 10 |
| 9 | Tavily key trong body | **Chưa fix** — cả 2 call mới vẫn gửi `api_key` trong body |
| 10 | Lỗi nhỏ frontend (exportError, PDF `?.`) | **Chưa fix** — cả hai vẫn nguyên trạng |
| 11 | IP hard-code `192.168.56.1` | **Chưa fix** |
| 12 | Không log usage/observability | **Chưa fix** |

## Lỗi / rủi ro MỚI phát sinh từ commit này

### N1. Rate limiter còn qua mặt được và tự làm rò rỉ bộ nhớ — `route.ts`
- IP lấy từ `x-forwarded-for` do client gửi: ngoài môi trường có proxy tin cậy ghi đè header này, kẻ tấn công chỉ cần đổi giá trị header mỗi request là có quota mới; ngược lại, khi header vắng mặt mọi người dùng chung một xô `"unknown"` 10 lượt/giờ.
- `rateLimitStore` (Map) không bao giờ dọn entry hết hạn của IP không quay lại → số IP giả mạo tăng vô hạn = rò rỉ bộ nhớ trên process dài hạn.
- Trên serverless, mỗi instance/cold start có Map riêng → giới hạn thực tế là 10 × số instance, không phải 10/giờ toàn cục.
- Bộ đếm tăng ngay đầu handler, trước cả validate body và phân loại phạm vi: request lỗi 400 / ngoài phạm vi 422 / lỗi provider đều bị trừ lượt. Người dùng thật bị trừ oan vì lỗi server.
- **Hướng fix:** dùng store ngoài (Upstash Redis) với IP do platform cung cấp, chỉ đếm request hợp lệ/đi tới provider, thêm dọn dẹp TTL.

### N2. Xử lý lỗi Tavily bị nới lỏng quá tay — `route.ts`
- Trước đây Tavily lỗi là ném `ProviderRequestError`. Nay chỉ 401/403/429 mới ném; lỗi 500/400 hoặc timeout phía `general` bị nuốt lặng lẽ.
- Hệ quả: hoặc báo sai "Chưa tìm thấy nguồn phù hợp" (422) khi thật ra Tavily đang sập, hoặc âm thầm chạy tiếp chỉ với nguồn `news` mà báo cáo không hề ghi nhận độ bao phủ giảm.

### N3. Compare mode: lỗi hiển thị sai chỗ, kết quả một phía bị vứt — `page.tsx`
- `runResearch` khi compare dùng `Promise.all` và `catch` chỉ `setError(...)` — state `compareError` không bao giờ được set (chỉ được reset về `""`), nên vùng hiển thị lỗi trong section so sánh là dead code.
- Một trong hai phía lỗi là mất cả hai kết quả, dù phía còn lại đã tốn Tavily + Anthropic và đã bị trừ rate limit (mỗi lần bấm So sánh tốn 2 quota, 4 call Tavily, 4 call Anthropic).
- Hai `fetchResearch` song song cùng `setRateLimitRemaining` → số "lượt còn lại" hiển thị tùy thứ tự response về sau cùng, có thể nhảy ngược.

### N4. History đọc localStorage ngay trong `useState` initializer — nguy cơ hydration mismatch — `page.tsx`
- Server render ra `[]`, client render đầu tiên đọc được history từ localStorage → HTML hai phía lệch nhau, React có thể báo hydration mismatch và phải render lại phía client.
- Chuẩn nên dùng: khởi tạo `[]` rồi nạp trong `useEffect`.
- Kèm theo: dữ liệu nạp vào được cast thẳng `as HistoryEntry[]` không qua validate nào. localStorage hỏng/bị sửa → `ReportPanel` có thể crash khi `.map` trên trường undefined. Và 20 mục × toàn bộ `content` của ~10 nguồn rất dễ vượt quota ~5MB của localStorage — lỗi ghi bị nuốt (`catch {}`) nên history "có lúc lưu, có lúc không" mà không ai biết.

### N5. `crypto.randomUUID()` có thể làm hỏng cả lần nghiên cứu thành công — `page.tsx`
- `saveToHistory` gọi `crypto.randomUUID()`, API này chỉ có trong secure context (https/localhost). Mở app qua IP LAN bằng http (chính kịch bản `allowedDevOrigins: 192.168.56.1` đang phục vụ) thì hàm này không tồn tại → ném lỗi bên trong `try` của `runResearch` → người dùng thấy thông báo lỗi dù báo cáo đã tạo xong và đã bị trừ quota.
- **Hướng fix:** bọc `saveToHistory` trong try/catch riêng hoặc fallback id bằng timestamp + random.

### N6. Confidence hiển thị có thể nói quá bằng chứng
- Prompt định nghĩa `high` = 3+ nguồn mạnh, nhưng server không kiểm chứng: finding chỉ có 1 `source_id` vẫn được gắn nhãn "Cao" nếu model nói vậy. Phía client, `isResearchResponse` còn không validate trường `confidence` — `normalizeResponse` chỉ cast kiểu, giá trị lạ lọt qua history/tamper sẽ làm `ConfidenceBadge` crash khi tra `styles[confidence]`.

### N7. `types.ts` chưa thực sự "shared"
- `app/types.ts` mới chỉ được `page.tsx` dùng. `route.ts` vẫn tự định nghĩa trùng `SearchSource`/`ResearchReport` — hai nơi đã bắt đầu lệch nhau (route có `ParsedResearchReport`, client có `HistoryEntry`...). Mục tiêu chống drift của shared types chưa đạt.

### N8. Chi phí mỗi request tăng
- Từ 1 call Tavily → 2 call Tavily (song song) và từ tối đa 8 → 10 nguồn đưa vào prompt (mỗi nguồn 1.400 ký tự excerpt). Kết hợp N3, một cú bấm "So sánh" = 4 Tavily + 4 Anthropic Opus. Rate limit 10/giờ đỡ phần nào, nhưng chi phí/lượt đã cao hơn trước.

## Nhận xét chung

Commit đi đúng hướng sản phẩm (history, compare, confidence, follow-up, export) và giữ nguyên chất lượng tĩnh: typecheck/lint/build đều xanh.
Nhưng trong 12 phát hiện cũ, chỉ 1 mục được fix trọn (README về PDF — và lại lệch ở chi tiết mới), 2 mục fix một phần, 9 mục chưa động tới — trong đó có 3 mục mức Cao về timeout và test/CI. Rate limit mới tạo cảm giác an toàn nhưng với XFF spoof + store in-memory thì chưa đủ để deploy public.

## Kết quả kiểm thử lại — 15/11/2026

Phạm vi: kiểm tra trạng thái code hiện tại, tập trung vào trích dẫn nguồn/deep link và xuất PDF. Đây là kết quả bổ sung, không thay thế nội dung review lịch sử phía trên.

| Kiểm tra | Kết quả | Ghi chú |
|---|---|---|
| `npm run typecheck` | **Đạt** | Không có lỗi TypeScript. |
| `npm run lint` | **Đạt** | ESLint sạch. |
| `npm run build` | **Đạt** | Next.js 16.4.5 build thành công. |
| Trích dẫn trong giao diện | **Chưa có deep link** | Với API response giả lập, link trích dẫn và nguồn đều trỏ đến URL thường `https://example.com/article`; không có fragment/vị trí trang. |
| Hiển thị trích đoạn | **Chưa có** | Nội dung `content` được thêm vào response giả lập không xuất hiện trong giao diện. Mã server gửi excerpt của Tavily cho model, nhưng response API chỉ trả tiêu đề, URL và ngày đăng. |
| Xuất PDF trên trình duyệt | **Đạt** | Tạo được Blob `application/pdf` 23.881 byte, có chữ ký `%PDF-`; báo cáo vẫn hiển thị sau khi xuất và không có thông báo lỗi. |
| E2E tự động / provider thật | **Không chạy** | `package.json` không có script test; `e2e/` hiện chỉ còn `__pycache__`, không có test source. Smoke test dùng API giả lập để tránh gọi dịch vụ ngoài và phát sinh chi phí. |

### Kết luận cập nhật

- Hệ thống hiện có confidence, source IDs và liên kết mở bài viết nguồn; **chưa có đoạn trích hiển thị hoặc khả năng nhảy đến đúng vị trí trong nguồn**.
- Confidence cao không đồng nghĩa đã xác minh vị trí bằng chứng trong trang.
- Lỗi PDF do pdfmake làm biến đổi các mảng nội dung đã được khắc phục bằng cách truyền bản sao; kiểm thử smoke hiện tại xác nhận PDF tạo được và giao diện không bị sập.
