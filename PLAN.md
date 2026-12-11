# Kế hoạch: Web học tiếng Trung HSK 1 → 6 (trọng tâm HSK 3) — tên web: 学汉语

> Trạng thái: **xong giai đoạn 2, 3, 3b, 4, 5, 6, 7, 8, 9 và 10; đã deploy** (khung dự án + auth: đăng ký, đăng nhập, đăng xuất, session, khoá đăng ký, đổi mật khẩu; seed 5187 từ vựng HSK 3.0 cấp 1–6; 467 điểm ngữ pháp, 135 Unit, 1928 chữ Hán, 144 câu placement; 4 dạng bài + FSRS + attempts ở trang `/practice`; onboarding khảo sát + placement thích ứng + lộ trình ở trang `/onboarding`, `/path`; session planner + trang `/` "Mỗi ngày" + cron 00:00 sinh bài; AI (Gemini) sinh ngân hàng câu hỏi `question_bank` lúc 23:30 + dạng bài điền từ + nút báo lỗi câu; Dashboard tiến độ gộp vào trang `/path` + hiệu chỉnh tốc độ mỗi thứ Hai; thông báo đẩy qua Web Push (đã bỏ 2026-12-11, nay thông báo chỉ qua app Android theo dõi); giai đoạn 10: kiểm tra cuối Unit, kiểm tra vượt (nhảy cóc), Unit ôn tập, đề thi thử rút gọn, tự nâng / hạ cấp nghe / ngữ pháp / đọc, lịch sử đề thi thử, PWA, audio TTS sinh sẵn lưu R2; đã deploy lên `chinese-learning.pna7702.workers.dev`, sinh câu bằng Workers AI (Gemma 4), chưa chạy thử với Gemini key thật). Ngày lập: 2026-12-04. Cập nhật: 2026-12-12 (đã làm: trang admin thêm nút **Sửa** thông báo (tiêu đề + nội dung, tuỳ chọn hiện lại cho người đã xem) và **Hiện lại** (retrigger: hiện lại cho mọi người nhận cũ), xem 16); 2026-12-11 (đổi luật xu, xem 17: Luyện tập trắc nghiệm / nghe / điền từ / sắp xếp câu đúng **+1**, sai 0; flashcard Được **+5**, Dễ **+10**, mỗi từ 1 lần / ngày; nộp bài kiểm tra **5 xu × số câu**; cửa hàng ghi 1 xu = 10 đồng); 2026-12-11 (đã làm: mục **"Cửa hàng"** ở menu chính, xem 17); 2026-12-11 (đã làm: **cửa hàng** `/shop` (mục 17): kiếm **xu** khi luyện tập ở trang Luyện tập (đúng +4, sai +1, flashcard chỉ Được / Dễ +4; bài Mỗi ngày không tính) và khi nộp bài kiểm tra cuối Unit / kiểm tra vượt / đề thi thử (số câu × 2 × 10 xu), không trần; đổi voucher trà sữa 3.000 xu, trà sữa lớn 5.000, vé mua sắm 10.000; admin trao quà thật rồi đánh dấu "Đã trao", huỷ thì hoàn xu); 2026-12-11 (đã làm: **bỏ hẳn Web Push** (mục 9): bỏ mục "Thông báo trên điện thoại" trong Cài đặt, nhắc bài 20:00, tin hoàn thành, cảnh báo 7 ngày, tin báo admin có đơn đổi quà, trang `/notice`, API `/api/notifications`, secret VAPID; migration 0020 xoá bảng `push_subscriptions`, `notification_log` và cột `users.notify_reminder` / `notify_completed`; service worker tự huỷ đăng ký push cũ; nhắc / báo bài nay chỉ qua app Android theo dõi (9.4), đổi tên app thành **"Theo dõi học tập"**); 2026-12-11 (đã làm: **trang admin** `/admin` (mục 16): một tài khoản admin duy nhất chỉ để quản trị (không học), tạo bằng `apps/worker/scripts/create-admin.mjs`, mật khẩu không nằm trong repo; admin gửi **thông báo trong web** ngay lập tức tới mọi người học hoặc người được chọn, tin hiện dạng hộp nổi khi người nhận mở web (đã đăng nhập) tới khi bấm "Đã biết và không hiện lại"; không hẹn giờ, không gửi Web Push); 2026-12-11 (chốt, chưa làm: **luyện nói** — nói câu chứa từ mới, đối đáp ngữ pháp, phần nói trong bài kiểm tra; nhận dạng bằng Whisper của Workers AI, Gemma 4 chấm câu đối đáp ngay lúc trả lời, nói là kỹ năng thứ 5, 20% bài mỗi ngày, xem 7 và `docs/luyen-noi.md`; đã làm: **app Android theo dõi** `apps/android` (Kotlin): nhập tên đăng nhập / email + **mã theo dõi** tạo trong Cài đặt web, đặt giờ nhắc; đến giờ mà bài chưa xong thì báo "Người dùng {tên} chưa hoàn thành bài tập của hôm nay" (kèm dòng số ngày liền chưa xong, cảnh báo ≥ 7 ngày), làm xong bài thì báo; app tự hỏi server ~15 phút / lần (WorkManager) + báo thức đúng giờ nhắc, không dùng Firebase / dịch vụ cloud; kênh thông báo mức cao nhất (banner nổi, chuông, rung); API `POST /api/watch/status`, xem 9.4); 2026-12-06 (đã làm: **chia lại bài theo sách** — HSK 1–3 theo New HSK Course (15 / 15 / 18 bài), thêm 27 điểm ngữ pháp sách có mà bộ cũ chưa có, HSK 4 giữ, HSK 5–6 giữ bài nhưng sắp lại thứ tự theo nhóm chủ đề 《HSK标准教程》5 / 6 và đánh số lại; dữ liệu người học xử lý bằng migration 0016, lộ trình tự dựng lại sau khi nạp nội dung, xem 4.2 và `docs/chia-lai-bai-theo-sach.md`; thông báo Web Push gửi với mức ưu tiên **high** thay vì normal để điện thoại đang nghỉ nhận ngay, xem 9.2; đã làm: **Sổ từ → Sổ tay** có tab Ngữ pháp (điểm đã học, mở xem giải thích + ví dụ), xem 8.1; **cấp đích chỉ để tham khảo**, lộ trình luôn tới cấp cao nhất, lộ trình cũ tự dựng lại, xem 6.1; đã làm: **thêm HSK 6** đầy đủ như HSK 5 (1685 từ, 72 điểm ngữ pháp, 34 bài, 24 câu khảo sát), lộ trình luôn tới HSK 6, xem 1, 4; dữ liệu từ: nghĩa chính không còn là tên địa danh / tên hãng (65 từ, vd 和平 "hòa bình"), thêm 6 dạng của mục gộp trong đại cương (没, 有一点儿, 有时候, 差一点儿, 要不然, 凡), xem 4.1; chốt, chưa làm: chia lại Unit theo New HSK Course cho HSK 1–4, **HSK 5 giữ Unit hiện tại + tham chiếu chủ đề / thứ tự 《HSK标准教程》5 cũ** (ngoại lệ có chủ đích, từ / ngữ pháp vẫn HSK 3.0), xem 1, 4.2; đã làm: **tách trang Lộ trình** thành **Tiến độ** `/progress` (các mục gốc, cả Kiểm tra & thi thử, Kết quả khảo sát) và **Lộ trình** `/path` (tóm tắt lộ trình + mục lục toàn bộ 93 bài theo cấp, bài ngoài lộ trình mờ đi, bấm bài xem từ + ngữ pháp), xem 8; **chia lại Unit tham chiếu sách New HSK Course** cho HSK 1–5, xem 4.2, 6.1, 8, 8.1; đã làm **ngữ pháp trong bài hằng ngày**: thẻ giới thiệu + luyện ngay, nhịp theo tiến độ Unit không giới hạn, lịch ôn FSRS theo điểm, hiện điểm ngữ pháp sau câu sắp xếp, xem 7; giao diện bài tập: từ mới ở trang "Mỗi ngày" hiện thẻ một mặt như Sổ từ; bài nghe trả lời xong hiện pinyin / Hán Việt / nghĩa của cả 4 lựa chọn, bỏ nút nghe trùng và dòng "Ôn lại"; sắp xếp câu nền trắng → xanh / đỏ, bỏ chữ "Chính xác", tự đọc câu đúng; thay emoji bằng bộ icon nét, xem 3 và 7; **làm bù theo ngày nghỉ trong tuần**: mỗi tuần thứ Hai–Chủ nhật được bỏ 1 ngày, ngày nghỉ được miễn, từ ngày bỏ thứ 2 trong tuần (liền nhau hay không) thì phần chưa làm của ngày đó thành nợ, thay luật "bỏ 2 ngày liền"; trang "Mỗi ngày" báo "Bạn đã sử dụng hết ngày nghỉ trong tuần, hãy làm bài để tránh bị dồn bài tập nhé." khi đã dùng ngày nghỉ mà bài hôm nay chưa xong, xem 7; Sổ từ: thẻ từ hiện **âm Hán Việt**, bỏ dòng "chỉ xem lại, không đổi lịch ôn" ở đầu trang; tab "Các từ cần học" ở Luyện tập có **lọc theo cấp HSK và bài học (Unit)**, xem 8.1 và 8.2; nghĩa VI bỏ ký hiệu CC-CEDICT còn sót như "LT:個|个[ge4]", "您[nin2]" (929 từ), xem 4.1); 2026-12-05 (service worker không lưu nhầm index.html thay cho file JS / CSS sau deploy (làm app trắng trang); **làm bù khi bỏ bài** (đổi 2026-12-06 sang 1 ngày nghỉ / tuần): bỏ bài (bài chưa xong) từ 2 ngày liền thì phần chưa làm của các ngày đó, kể cả từ mới, thành nợ cộng vào bài các ngày sau, mỗi ngày thêm tối đa 1 bài, nợ tối đa 7 ngày bài, trang "Mỗi ngày" báo phần bù / nợ còn lại; liên tục ≥ 7 ngày chưa xong bài thì mỗi tối 20:00 gửi thêm tin cảnh báo "X đã liên tục N ngày không hoàn thành bài tập" tới các thiết bị đã bật thông báo, xem 7 và 9.2; tin nhắc bài 20:00 thêm dòng "Bạn đã X ngày liền chưa xong bài / chưa học câu nào" khi bỏ bài từ 2 ngày liền, xem 9.2; bấm vào thông báo mở trang `/notice` hiện lại nội dung tin, không cần đăng nhập; thêm trang **Sổ từ** `/words` ở menu chính: xem lại mọi từ đã có trạng thái (cả `probably_known`), dạng danh sách hoặc **thẻ một mặt** chỉ xem (không lật; trái là chữ Hán tự viết từng nét, phải là pinyin + nút nghe, nghĩa Việt đầy đủ, cấp, trạng thái, Unit; màn hẹp thì chữ trên, thông tin dưới; không chấm, không đổi FSRS, không xáo trộn, không hiện nghĩa tiếng Anh), lọc theo cấp / Unit, tìm kiếm ở dạng danh sách, xem 8.1; mọi flashcard: mặt trước chữ Hán **tự viết từng nét** khi hiện thẻ (`hanzi-writer`, dữ liệu nét tải từ CDN jsdelivr), bỏ hai dòng hướng dẫn trong / dưới thẻ, nút nghe chỉ còn icon, không viền, nằm cạnh pinyin ở mặt sau, mặt sau vẽ chữ bằng cùng nét `hanzi-writer` (tĩnh) để hai mặt cùng kiểu chữ; thông báo: **bỏ ntfy, chuyển sang Web Push** (ntfy.sh miễn phí bị 429 trên production kể cả có token), bật trên từng thiết bị, danh sách thiết bị trong Cài đặt, khoá VAPID là secret `VAPID_PRIVATE_JWK`; trang Luyện tập `/practice` chia **2 tab** (`?tab=`): **"Các từ cần học"** (mặc định) = từ mới còn phải học **theo thứ tự lộ trình**, đúng thứ tự bài hằng ngày lấy từ mới (`GET /api/practice/path-words`, nhóm theo Unit, tải thêm 30 từ / lần, tối đa 200), mỗi từ có nút **"Đánh dấu là từ đã học"** (từ bị bỏ qua từ bài ngày mai, bài hôm nay giữ nguyên) và **"Ôn luyện"** = chọn cấp + dạng bài như trước; bỏ bước "Từ sắp học" theo cấp (API `/api/practice/upcoming` vẫn giữ); trang "Mỗi ngày" có dòng gợi ý "Cảm thấy học quá chậm vì nhiều từ vựng đã biết rồi? Đánh dấu những từ đã học →" link sang tab đó; thêm trang **Sổ từ** `/words` ở menu chính: xem lại mọi từ đã có trạng thái (cả `probably_known`), dạng danh sách hoặc flashcard chỉ xem (không chấm, không đổi FSRS), lọc theo cấp / Unit, tìm kiếm ở dạng danh sách, xem 8.1; **khoá đăng ký** `ALLOW_SIGNUP=false`; dữ liệu từ: cách đọc chính chọn theo **pinyin đại cương 11/2025** (sửa ~120 từ đa âm bị chọn sai, vd 雨 yǔ, 长 cháng, 吧 ba, kéo theo sai nghĩa VI), nghĩa VI bỏ "họ …" và "biến thể của …", thêm cột **`hanviet`** (âm Hán Việt, nguồn hanviet-pinyin-wordlist), chưa hiện trên giao diện; đã nạp lên D1 production; tên web đổi thành **学汉语** (cạnh logo dấu 学 chỉ ghi 汉语, đọc liền thành 学汉语); logo dấu son 学 có animation đóng dấu khi hiện và mỗi lần rê chuột / chạm; Cài đặt: card rộng hết cột, sửa được tên hiển thị / email (`POST /api/auth/profile`, đổi email cần mật khẩu hiện tại), bỏ nút đăng xuất cuối trang (máy tính: ở menu trái; điện thoại: ở góc thẻ Tài khoản); giao diện: chốt theme **Mực và son** (nền giấy ngà, chữ đen mực, màu chính đỏ son), học bố cục từ web mẫu `bjt-niwa.vercel.app`, giữ ô chữ điền 田字格 ở flashcard, nút chấm điểm ít màu, ô nhập gạch chân; chế độ tối để sau; phải responsive cho điện thoại; **deploy lần đầu** lên `https://chinese-learning.pna7702.workers.dev` (tên miền `workers.dev`), D1 / KV thật, `main` gộp mọi nhánh; LLM sinh câu đổi sang **Workers AI, model Gemma 4 26B** (`LLM_PROVIDER=workers-ai`) sau khi đánh giá 6 model; Gemini vẫn dùng được khi có key; phát hiện ntfy.sh chặn tin gửi từ IP Cloudflare (hết hạn mức ngày, lỗi 429); giai đoạn 10: bài kiểm tra Unit ~20 câu ở trang riêng `/test/:id`, mở khi học hết từ mới của Unit, chấm 1 lần, không đổi FSRS; < 60% tự chèn **Unit ôn tập**, ≥ 90% đề xuất **kiểm tra vượt** Unit kế tiếp, đạt ≥ 80% thì bỏ Unit đó khỏi lộ trình; đề thi thử mỗi 4 Unit, dùng dữ liệu có sẵn (câu ví dụ, kho câu); nghe / đọc / ngữ pháp nâng cấp khi một phần ≥ 80% ở cấp cao hơn, **hạ 1 cấp** khi < 50% ở cấp ≤ cấp hiện tại hai đề liên tiếp; PWA cài được + cache giao diện và audio đã nghe; audio TTS: Workers AI không còn model tiếng Trung (MeloTTS ngừng 2026-11-20) nên chốt **Gemini TTS** (dùng `GEMINI_API_KEY`, lưu WAV ở R2, cron 01:00 VN sinh dần); test tự động cho giai đoạn 10 **để sau**; giai đoạn 9: **bỏ Telegram** (tạo tài khoản Telegram tốn tiền), chuyển sang thông báo đẩy qua **app ntfy** trên điện thoại Android: server sinh topic bí mật cho mỗi người, Worker publish lên ntfy.sh, Cài đặt có bật / tắt, tạo topic mới, gửi tin thử; nhắc bài 20:00 chỉ khi còn câu chưa qua; tin hoàn thành gửi nền khi phiên vừa xong; `notification_log` giữ chỗ trước khi gửi để không trùng; lỗi gửi báo trên Dashboard; trang `/practice`: nút **"Đánh dấu là từ đã học"** = lưu `known` + thẻ `recog`/`listen` độ ổn định 30 ngày, từ khác được đưa vào thay (nay nằm ở tab "Các từ cần học", xem trên); chọn dạng bài nào cũng hiện danh sách của lượt trước (sắp xếp câu / điền từ: chỉ từ / điểm ngữ pháp mục tiêu của câu), bấm **"Bắt đầu"** mới vào học; tốc độ thực tế ở Dashboard chỉ đếm thẻ đã có lượt trả lời; trang Lộ trình có menu dọc bên trái, mỗi lần một card; ẩn card chuỗi ngày học; bỏ ghi chú dưới trình độ theo kỹ năng; trang "Hôm nay" đổi tên thành **"Mỗi ngày"**; bài hằng ngày chỉ xong khi mọi câu đã qua: câu sai, kể cả flashcard "Quên", phải luyện lại đúng **2 lần liên tiếp**; giai đoạn 8: Dashboard **gộp vào trang Lộ trình** `/path`; hiệu chỉnh tốc độ mỗi thứ Hai 00:00 VN, xét 7 ngày qua: tăng +2 khi đúng ≥ 90% và thẻ quá hạn < 1 ngày ôn, giảm −2 khi đúng < 75% hoặc quá hạn > 2 ngày ôn hoặc hoàn thành < 50% bài, cần ≥ 3 ngày học; quota tự tính thì **tự đổi**, quota người dùng tự đặt thì **chỉ đề xuất**; trình độ hiện tại: từ vựng tính lại, kỹ năng khác giữ cấp khảo sát kèm độ chính xác 30 ngày; giai đoạn 7: LLM = **Gemini 2.5 Flash** qua Gemini API, key `GEMINI_API_KEY` là secret; sinh 2 dạng: sắp xếp câu + điền từ; batch bù kho theo nhu cầu, tối đa 3 lần gọi/đêm; validate: tách từ, mọi từ cấp ≤ cấp mục tiêu; kho trống thì dùng 14 câu mẫu (đã chuyển vào `question_bank`, `source='manual'`); điền từ ôn thẻ `recog`, thay ~50% câu trắc nghiệm khi kho có câu cho từ đó; giai đoạn 6: bài hằng ngày = ngân sách 2 câu/phút học, ôn tối đa 60%, mỗi từ mới = flashcard + nghe, sắp xếp câu ~10%, kỹ năng yếu +15%, phiên lưu trong `daily_sessions`, tiến độ suy ra từ `attempts.session_id`; chỉ dùng HSK 3.0, khảo sát trình độ, lộ trình cá nhân hoá; dùng npm workspaces thay pnpm; thông báo: Zalo OA → SMS → Telegram bot → chốt **app ntfy**; giai đoạn 2 auth xong local, test bằng `@cloudflare/vitest-plugin` với D1 thật; bỏ SĐT, đăng ký bằng tên đăng nhập + email, đăng nhập bằng tên đăng nhập hoặc email; giai đoạn 3: cấp HSK theo đại cương 11/2025, nghĩa VI từ CVDICT, ngữ pháp/Unit/placement tách sang giai đoạn 3b; giai đoạn 4: chấm bài trên server, flashcard/trắc nghiệm dùng thẻ `recog`, nghe dùng thẻ `listen` riêng, sắp xếp câu chưa gắn SRS và tạm dùng 14 câu mẫu cho tới giai đoạn 7; giai đoạn 3b: nội dung do Claude soạn một lần thành JSON trong `scripts/seed/content/`, có script kiểm tra, người dùng duyệt lại toàn bộ sau khi hoàn thành mọi giai đoạn; danh sách chữ Hán suy ra từ từ vựng; 2026-12-05 giai đoạn 5: placement 32 câu (10/8/8/6), bậc thang riêng từng kỹ năng, qua cấp khi đúng ≥60%, trình độ tổng = min(từ vựng, ngữ pháp), bảng tốc độ theo thời gian học, ngưỡng lấp lỗ hổng 20% / bỏ qua Unit 80%, bắt buộc xong onboarding mới vào trang học; ước tính số từ đã biết ép đơn điệu theo cấp; khảo sát bỏ câu thời gian học, mặc định 30 phút; placement có nút "Không biết" tính là sai; form chỉnh lộ trình chuyển sang Cài đặt; flashcard lật có hiệu ứng, lật qua lại được).
>
> **Đây là tài liệu gốc của dự án.** Mọi session làm việc đều phải đọc file này trước. Khi có quyết định mới thì cập nhật file này.

## 1. Mục tiêu & phạm vi

- Web app React, deploy trên Cloudflare.
- Nội dung HSK 1 → 5, **chỉ theo chuẩn HSK 3.0** (《国际中文教育中文水平等级标准》, 2021). Không hỗ trợ HSK 2.0. **Mở rộng thêm HSK 6** (chốt và làm 2026-12-06): làm đầy đủ như HSK 5 — seed từ cấp 6 theo đại cương 11/2025 + nghĩa Việt (CVDICT) + Hán Việt, Claude soạn ngữ pháp cấp 6 + câu ví dụ, chia Unit theo chủ đề, thêm câu khảo sát cấp 6, mọi chỗ đang giới hạn cấp 1–5 (schema Zod, khảo sát, lộ trình, tiến độ, cài đặt, kiểm tra, đề thi thử, sinh câu AI, TTS) mở tới 6; lộ trình luôn học tới HSK 6 (cấp cao nhất). Chưa có sách mới cho cấp 6 nên chia Unit như HSK 5 (xem 4.2). Đã làm: `HSK_LEVELS` = 1–6, `MAX_HSK_LEVEL` = 6, mọi chỗ giới hạn cấp (schema Zod, khảo sát phần A, form chỉnh lộ trình, bậc thang placement, tiến độ theo cấp, tách từ khi cắt câu ví dụ, prompt sinh câu) dùng hai hằng số này; nội dung cấp 6 xem 4.1, 4.2, 5.2.
- **Khảo sát trình độ một lần** khi bắt đầu (sau khi đăng ký) để xác định trình độ thực tế. Lộ trình được dựng từ kết quả này.
- **Lộ trình bám theo trình độ người dùng là chính.** HSK 3 là mục tiêu mặc định và có nội dung được đầu tư kỹ nhất, nhưng điểm xuất phát, tốc độ và mục tiêu đều cá nhân hoá.
- Có bài tập mỗi ngày, được sinh **theo tiến độ học**: từ mới + ôn lại kiến thức cũ (SRS) + luyện kỹ năng còn yếu.
- Bốn dạng bài: Flashcard SRS, trắc nghiệm, nghe (TTS), sắp xếp câu / ngữ pháp. Từ giai đoạn 7 có thêm **điền từ vào chỗ trống** (câu do AI sinh). Không bắt buộc ngày nào cũng đủ 4 dạng; hệ thống tự phân phối.
- ~~Thông báo đẩy qua **Web Push**~~ (đã bỏ 2026-12-11, mục 9). Thông báo lên điện thoại chỉ còn qua **app Android theo dõi** (thêm 2026-12-11, mục 9.4): một điện thoại (vd của phụ huynh hoặc của chính người học) theo dõi bài hằng ngày của một tài khoản bằng mã theo dõi, nhắc đúng giờ tự đặt mà bài chưa xong và báo khi làm xong.
- Hiện chỉ có 1 người dùng, nhưng vẫn có đăng ký / đăng nhập đầy đủ. Có cờ để khoá đăng ký sau khi đã tạo tài khoản.

## 2. Kiến trúc tổng thể

```
┌─────────────────────────── Cloudflare ────────────────────────────┐
│                                                                    │
│  Worker "chinese-learning"  (1 Worker duy nhất)                    │
│   ├─ Static assets: React SPA (Vite build)                         │
│   ├─ /api/*   : Hono router (auth, lessons, exercises, progress)   │
│   └─ scheduled(): Cron Triggers                                    │
│        • 17:00 UTC (00:00 VN) : sinh bài tập ngày mới              │
│          (thứ Hai: hiệu chỉnh tốc độ hằng tuần trước)              │
│        • 16:30 UTC (23:30 VN) : AI sinh ngân hàng câu hỏi          │
│        • 18:00 UTC (01:00 VN) : sinh audio TTS (Gemini) → R2       │
│                                                                    │
│  D1 (SQLite) : users, sessions, từ vựng, ngữ pháp, tiến độ, SRS... │
│  KV          : rate limit đăng nhập, cache nhẹ                     │
│  R2 (AUDIO)  : file audio TTS đã sinh sẵn (giai đoạn 10)           │
└────────────────────────────────────────────────────────────────────┘
          │                                   │
          ▼                                   ▼
   App Android theo dõi (hỏi ~15 phút) Workers AI (Gemma 4) / Gemini API
   POST /api/watch/status              sinh câu hỏi (batch ban đêm)
```

Lý do dùng 1 Worker (static assets + API) thay vì Pages + Worker riêng: Cloudflare đang dồn Pages vào Workers, một Worker thì deploy một lệnh, dùng chung binding D1/KV, cron chạy cùng chỗ.

## 3. Tech stack

| Phần | Lựa chọn |
|---|---|
| Frontend | React 19 + Vite + TypeScript, React Router, TanStack Query, Tailwind CSS. PWA (giai đoạn 10): `manifest.webmanifest`, icon, service worker viết tay `public/sw.js` (chỉ đăng ký ở bản build): điều hướng lấy mạng trước, mất mạng trả giao diện đã lưu; `/assets/*` và audio `/api/audio` lấy cache trước (giữ tối đa 600 file audio), không lưu phản hồi HTML vào cache `/assets/*` (ngay sau deploy file mới có thể chưa có, Worker trả index.html; bản HTML đã lưu nhầm thì tự bỏ); API khác luôn đi mạng. Mất mạng thì hiện thanh báo cần mạng để làm bài. Giao diện (chốt và làm 2026-12-05): theme **Mực và son**, màu khai báo theo vai trò trong `@theme` (`src/index.css`: `paper`, `surface`, `ink-*`, `son-*`; green / amber / orange / sky / violet ghi đè cho dịu) + lớp dùng chung `.card`, `.btn-*`, `.chip`, `.seg`, `.tianzige`; font Be Vietnam Pro (Google Fonts); bố cục học từ web mẫu `bjt-niwa.vercel.app`: header có dấu son 学 + ô chuỗi ngày / câu còn lại, menu dọc bên trái (máy tính), thanh tab dưới đáy (điện thoại, có vùng an toàn); flashcard / trắc nghiệm hiện chữ Hán trong ô 田字格 (mặt trước flashcard tự viết từng nét khi hiện thẻ bằng `hanzi-writer` (MIT), mặt sau dùng cùng nét (tĩnh), dữ liệu nét Make Me a Hanzi tải từ CDN jsdelivr, phải ghi nguồn; mất mạng thì hiện chữ tĩnh; giảm chuyển động thì không vẽ; nút nghe chỉ có icon, cạnh pinyin ở mặt sau); icon: bộ icon nét vẽ tay `components/icons.tsx` (24×24, stroke theo màu chữ), không dùng emoji làm icon trong giao diện (nghe, đọc chậm, đúng / sai, báo lỗi, Unit ôn tập, cảnh báo, chuỗi ngày; chỉ giữ 🎉 trong câu chúc mừng); nút chấm điểm ít màu; ô nhập gạch chân; nút cao ≥ 44px; icon PWA đổi sang đỏ son; chế độ tối để sau |
| Backend | Hono trên Cloudflare Workers |
| DB | Cloudflare D1 + Drizzle ORM (migration bằng drizzle-kit / wrangler) |
| Validation | Zod (dùng chung schema FE/BE) |
| Auth | Tự làm: mật khẩu băm PBKDF2 (WebCrypto), session cookie HttpOnly lưu trong D1 |
| SRS | `ts-fsrs` (thuật toán FSRS) |
| TTS | Web Speech API (`zh-CN`) trên trình duyệt làm dự phòng. Giai đoạn 10: audio sinh sẵn bằng **Gemini TTS** (model `gemini-2.5-flash-preview-tts`, giọng `Kore`, chỉnh bằng `TTS_MODEL` / `TTS_VOICE`), lưu WAV ở R2. Workers AI MeloTTS đã ngừng 2026-11-20 và Workers AI không còn model tiếng Trung; code vẫn giữ nguồn `workers-ai` (biến `TTS_PROVIDER`) để đổi lại khi có |
| AI sinh bài | **Workers AI, `@cf/google/gemma-4-26b-a4b-it`** qua binding `AI` (chốt 2026-12-05 sau khi đánh giá, xem 4.3), không cần key; chọn bằng biến `LLM_PROVIDER` (`workers-ai` / `gemini`), model `WORKERS_AI_MODEL`. Gemini 2.5 Flash (`GEMINI_MODEL`, secret `GEMINI_API_KEY`) vẫn dùng được. Client nằm sau interface `LlmClient` (`services/llm.ts`) để test dùng LLM giả. Chạy batch ban đêm, không gọi lúc người dùng đang làm bài — **ngoại lệ** (chốt 2026-12-11): chấm câu đối đáp của bài luyện nói gọi Gemma 4 ngay khi trả lời (mục 7) |
| Test | Vitest + `@cloudflare/vitest-plugin` (test chạy trong runtime Workers, D1/KV thật, migration áp trước mỗi lần chạy). Playwright cho vài luồng chính |
| Monorepo | **npm workspaces** (máy dev không có pnpm/corepack): `apps/web`, `apps/worker`, `packages/shared` |

## 4. Nguồn nội dung

### 4.1 Dataset mở (seed vào D1)
- **Từ vựng HSK 3.0**: repo `complete-hsk-vocabulary` (MIT). Cấp HSK theo **đại cương HSK 3.0 sửa đổi 11/2025** (áp dụng thi từ 07/2026). Cấp theo chuẩn 2021 lưu ở cột phụ `hsk_level_2021`. Import cấp 1–6 (cấp 6 thêm 2026-12-06). Mục gộp của đại cương ("没（有）", "爸爸｜爸") mà dataset chỉ gắn cấp cho một dạng thì dạng còn lại lấy cấp theo đại cương (thêm 没, 有一点儿, 有时候, 差一点儿, 要不然, 凡; trước đó câu AI có 没 bị loại vì "ngoài từ điển"); `build-content.mjs` dùng cùng quy tắc. Script: `scripts/seed/build-words.mjs`.
- **Nghĩa / pinyin**: CC-CEDICT (CC BY-SA, phải ghi nguồn). Từ có nhiều cách đọc: cách đọc chính = pinyin trong **đại cương từ vựng HSK 3.0 bản 11/2025** (file của repo `krmanik/HSK-3.0`, CC BY-SA 4.0) ở đúng cấp của từ; pinyin lưu theo đại cương (kể cả biến điệu 一 / 不, vd *yìqǐ*, *búcuò*). 5 từ dataset không khớp được sửa tay (`OVERRIDES` trong `build-words.mjs`, gồm 小偷儿 *xiǎo tōu r* của cấp 6).
- **Âm Hán Việt**: cột `words.hanviet` (vd "học tập"), tra theo chữ phồn thể + pinyin từ `ph0ngp/hanviet-pinyin-wordlist` (MIT), nên phân biệt được 长 *trường / trưởng*, 行 *hành / hàng*. Hiện ở thẻ từ của Sổ từ (8.1).
- **Nghĩa tiếng Việt**: lấy từ **CVDICT** (từ điển Trung–Việt định dạng CC-CEDICT, CC BY-SA 4.0, phải ghi nguồn), không dùng AI. Lưu cờ `vi_reviewed=false`; sửa dần khi học (seed lại không ghi đè nghĩa đã duyệt). Khi seed: bỏ nghĩa "họ [X]", thay "biến thể (cũ / sai) của X" bằng nghĩa của X; từ vừa có mục thường vừa có mục tên riêng (pinyin viết hoa, vd 和平 [He2 ping2] "Quận Heping…") thì nghĩa thường đứng trước, của mục tên riêng chỉ giữ nghĩa ngắn ≤ 2 tiếng (vd 网络 "…; Internet", 西 "tây; phương Tây") (2026-12-06, 65 từ đổi nghĩa); bỏ chú thích "(biến thể của X)"; bỏ ký hiệu CC-CEDICT còn sót (chốt 2026-12-06, `tidyRefs`): "LT:個|个[ge4],隻|只[zhi1]" → "lượng từ: 个, 只", tham chiếu "安於|安于[an1 yu2]" / "您[nin2]" → chữ giản thể, ghi chú cách đọc "[wai4 mian5]" → pinyin có dấu "wài mian".
- **Ngữ pháp**: bảng điểm ngữ pháp cấp 1–6 dựng theo đại cương ngữ pháp HSK 3.0 (2021). Mỗi điểm có cấu trúc, giải thích tiếng Việt và 2–3 ví dụ. Giai đoạn 3b: Claude soạn một lần thành JSON (`scripts/seed/content/grammar-hsk{L}.json`), người dùng duyệt, không sinh lại khi học. Số điểm: 50 / 87 / 102 / 84 / 72 / 72 (2026-12-06 thêm G1-049…050, G2-084…087, G3-082…102: điểm sách New HSK Course 1–3 có mà bộ cũ chưa có; G3-083 "đại từ nghi vấn hô ứng" trùng ý với G6-004, cần xem lại khi duyệt). **Cấp 6** (2026-12-06): Claude soạn theo hiểu biết về các nhóm điểm ngữ pháp cấp 6 của chuẩn, không có bản danh sách chính thức để đối chiếu, ưu tiên điểm có từ khoá thuộc từ vựng cấp 6 và không trùng cấp 1–5; một số điểm hay gặp bị bỏ vì từ khoá nằm ở cấp 7–9 (vd 况且, 尚且, 固然, 偏偏, 难怪) — **cần duyệt lại theo danh sách chính thức**. Script `scripts/seed/build-content.mjs` kiểm tra câu ví dụ chỉ dùng từ thuộc cấp ≤ cấp của điểm ngữ pháp.
- **Chữ Hán**: chuẩn 3.0 có danh sách chữ Hán theo cấp nhưng dataset không có. Tạm **suy ra từ từ vựng**: cấp của chữ = cấp thấp nhất của từ chứa nó (248 / 123 / 282 / 439 / 432 / 404 chữ mới). Seed vào để theo dõi, chưa làm bài luyện viết. Có nguồn chính thức thì thay sau.

Quy mô từ vựng (đại cương 11/2025, đếm theo dataset đã seed; đại cương công bố tròn 300 / 500 / 1000 / 2000 / 3600 / 5400):

| Cấp | Cộng dồn | Từ mới của cấp |
|---|---|---|
| 1 | 296 | 296 |
| 2 | 494 | 198 |
| **3** | **981** | **487** |
| 4 | 1954 | 973 |
| 5 | 3502 | 1548 |
| 6 | 5187 | 1685 |

### 4.2 Bám giáo trình
- Mỗi cấp được chia thành **Unit theo chủ đề + điểm ngữ pháp** của chuẩn HSK 3.0. HSK 3 có nhiều Unit nhất và được làm kỹ nhất. Giai đoạn 3b làm 11 / 9 / 20 / 23 / 30 Unit cho cấp 1–5 (cấp 6: 34 Unit, thêm 2026-12-06); từ 2026-12-06 là **15 / 15 / 18 / 23 / 30 / 34** sau khi chia lại theo sách (dưới), mỗi từ mới và mỗi điểm ngữ pháp thuộc đúng 1 Unit (`units-hsk{L}.json`).
- **Chia lại Unit tham chiếu sách** (chốt và **đã làm** 2026-12-06, bảng đối chiếu ở `docs/chia-lai-bai-theo-sach.md`): đối chiếu với bộ **新HSK教程 / New HSK Course** (soạn theo HSK 3.0, CTI cấp phép; quyển 3 có 18 bài, ~500 từ, 63 điểm ngữ pháp) cho HSK 1–4 (bộ sách hiện mới có quyển 1, 2, 3, 4A, 4B; không tìm thấy quyển 5 trở lên). Bài nào của mình không quá lệch với bài của sách thì giữ; lệch nhiều (chủ đề, nhóm từ, ngữ pháp) thì chia lại theo sách. Vẫn chỉ dùng chủ đề + danh sách từ / ngữ pháp, không chép bài khoá. Đang tìm mục lục sách; cấp nào không có sách thì giữ Unit hiện tại. Đổi Unit thì phải dựng lại lộ trình và kiểm tra dữ liệu đã gắn Unit (`unit_items`, `review_units`, `assessments.unit_id`, `skippedUnitIds`).
  - Kết quả: HSK 1, 2, 3 **đổi** thành 15 / 15 / 18 bài theo đúng bài sách (mã `U{L}-{số bài sách}`, tên / chủ đề theo tên bài), điểm ngữ pháp gắn theo ngữ pháp từng bài của sách, từ vựng xếp theo chủ đề bài (sách không công bố danh sách từ từng bài chính thức). HSK 4 **giữ** 23 bài (mới thấy mục lục 6/20 bài của 4A, 4B chưa có; có thì làm sau).
  - Điểm ngữ pháp sách có mà bộ của mình chưa có: **thêm** (27 điểm, xem 4.1).
  - Dữ liệu người học (migration `0016_resplit_units.sql`, phải chạy **trước** khi nạp `content.sql` mới; mỗi câu lệnh tự kiểm tra bảng `units` còn bố cục cũ): HSK 5–6 chỉ đổi mã nên bài kiểm tra / Unit ôn tập / bài hiện tại được chuyển sang mã mới; HSK 1–3: Unit ôn tập đang mở đóng lại (`replaced`, Unit ôn tập của U3-19 / U3-20 bị xoá), bài kiểm tra / kiểm tra vượt làm dở bị bỏ, bài đã làm giữ trong lịch sử nhưng bỏ gắn bài (`unit_id = NULL`: không hiện nhãn, không tính nhảy cóc), đề xuất kiểm tra vượt còn treo bị bỏ. Từ, thẻ ôn, điểm ngữ pháp đã học không đổi.
  - Lộ trình: `content.sql` (khi có Unit) bỏ `fullTo` ở lộ trình mới nhất của mỗi người → `ensureFullPath` dựng lại (giữ mục tiêu, ngày thi, thời gian học, cách tính số từ / ngày). `ensureFullPath` chạy khi sinh bài, ở `GET /api/units`, `/api/onboarding/result`, `/api/assessments`, `/api/progress`, `/api/practice/path-words`. Bài hôm nay đã sinh thì giữ. Nạp `content.sql` cũng gỡ `user_progress.current_unit_id` trỏ tới bài bị xoá.
- **HSK 5 (và HSK 6)** (chốt và **đã làm** 2026-12-06): chưa có sách mới nên **giữ Unit hiện tại**, chỉ **tham chiếu chủ đề / thứ tự bài của bộ cũ 《HSK标准教程》5** (北语社, soạn theo HSK 2.0) để chỉnh thứ tự và chủ đề cho gần sách. **Ngoại lệ có chủ đích** với quy tắc "chỉ dùng HSK 3.0": chỉ lấy chủ đề / thứ tự bài làm tham chiếu; danh sách từ, cấp từ và ngữ pháp vẫn hoàn toàn theo chuẩn HSK 3.0. HSK 6 chia Unit theo chủ đề của chuẩn, tham chiếu 《HSK标准教程》6 theo cùng cách (mặc định, chưa hỏi lại). **Đã làm cấp 6** (2026-12-06): 34 Unit `U6-01…U6-34` từ cụ thể (gia đình, ẩm thực, nhà cửa…) tới trừu tượng (tư duy, liên từ, phó từ), 26–76 từ / Unit, 72 điểm ngữ pháp gắn theo chủ đề (1–5 điểm / Unit). **Sắp lại thứ tự** (2026-12-06): HSK 5 theo 12 nhóm chủ đề, HSK 6 theo 10 nhóm chủ đề của sách cũ (3 bài trừu tượng / hư từ của HSK 6 để cuối), nội dung từng bài giữ nguyên, mã đánh số lại theo thứ tự mới.
- **Lưu ý bản quyền**: chỉ bám *chủ đề, danh sách từ và ngữ pháp* của chuẩn và giáo trình. Không chép bài khoá, hội thoại hay bài tập trong sách. Câu ví dụ và bài tập đều do AI sinh.

### 4.3 AI sinh bài tập
- Input: danh sách từ / ngữ pháp mục tiêu + **danh sách từ người học đã biết** (để câu chỉ dùng từ đã học, đúng kiểu i+1).
- Output JSON theo schema Zod, có validate: đáp án nằm trong lựa chọn, câu chỉ chứa từ thuộc cấp cho phép (tách từ và đối chiếu từ điển), không trùng câu cũ.
- Sinh **ngân hàng câu hỏi** (`question_bank`) theo batch ban đêm, tái sử dụng được. Câu bị người học báo lỗi thì đánh dấu loại bỏ.
- **Đã làm (giai đoạn 7, `services/question-gen.ts`, `services/question-bank.ts`, `services/llm.ts`)**:
  - LLM: mặc định **Workers AI** (`WorkersAiClient`, binding `AI`, model `WORKERS_AI_MODEL` = Gemma 4 26B, tắt bước suy nghĩ, JSON theo `response_format: json_schema`). Hoặc Gemini 2.5 Flash (`LLM_PROVIDER=gemini`, `responseSchema`, secret `GEMINI_API_KEY`; không có key thì cron bỏ qua bước sinh câu).
  - **Đánh giá Workers AI (2026-12-05, `apps/worker/scripts/llm-eval.ts`)**: cùng prompt + bộ kiểm tra của cron, HSK 3, 5 điểm ngữ pháp × 2 câu sắp xếp + 10 từ điền, không ghi vào kho. Kết quả (câu qua kiểm tra tự động; rồi chấm tay độ tự nhiên):
    - `gemma-4-26b-a4b-it` (tắt suy nghĩ): sắp xếp 10/10, điền từ 9/10, ~15 s / lần gọi, ~32 neuron. Câu tự nhiên, bám đúng điểm ngữ pháp, dịch Việt mượt. Yếu: vài từ nhiễu điền vào vẫn đúng (vd 页 / 本) → đã thêm yêu cầu kiểm từ nhiễu vào prompt, cải thiện nhưng chưa hết. `alts` luôn rỗng.
    - `llama-3.3-70b-instruct-fp8-fast`: 10/10, 8/10, nhưng vài câu gượng, từ nhiễu lấy luôn các từ mục tiêu khác (quá dễ), `alts` hỏng. Phải có `minItems` thì mới không trả mảng rỗng.
    - `qwen3.8-27b`: hỏng sắp xếp câu (mảnh không khớp câu, chèn từ vượt cấp), điền từ 7/10; bật suy nghĩ thì quá 3 phút.
    - `gpt-oss-120b`: gộp 2 câu vào một mục nên hỏng sắp xếp; điền từ 8/10. `glm-4.7-flash`: điền từ 4/11, sắp xếp 0/5.
    - `deepseek-v4.1-flash`, `glm-5.3`: không có ở gói Workers Free.
  - Chưa đánh giá: cấp 1–2 và 4–5; so trực tiếp với Gemini (chưa có key).
  - Hai dạng câu: **sắp xếp câu** (mục tiêu là điểm ngữ pháp hoặc từ; LLM trả `tokens`, `vi`, `alts` = thứ tự khác cũng đúng) và **điền từ** (mục tiêu là từ; LLM trả câu + 3 từ nhiễu). Schema Zod ở `packages/shared`.
  - Validate từng câu (câu hỏng bị loại, không làm hỏng cả batch): đúng mã mục tiêu; dấu câu hợp lệ; sắp xếp 3–12 mảnh, mỗi mảnh ≤ 6 chữ; mọi mảnh **tách được** (khớp dài nhất) thành từ trong bảng `words` có cấp ≤ cấp mục tiêu (chữ số, chữ Latin, tên riêng bị loại); `alts` chỉ giữ thứ tự dùng đúng các mảnh; điền từ: từ mục tiêu là đúng 1 mảnh và chỉ xuất hiện 1 lần, nhiễu phải là từ có trong `words` cấp ≤ cấp mục tiêu và không có trong câu, cần ≥ 2 nhiễu hợp lệ; đáp án luôn nằm trong lựa chọn. Chống trùng bằng khoá unique `(type, text_key)` (câu bỏ dấu câu; điền từ thêm `|đáp án`), prompt cũng gửi câu đã có để tránh lặp.
  - i+1: prompt gửi tối đa 250 từ người học đã biết / đang học (cấp ≤ cấp mục tiêu, tần suất cao trước) và yêu cầu ưu tiên dùng các từ đó. Kiểm tra cứng theo cấp, không theo danh sách đã biết.
  - Batch "bù kho theo nhu cầu" (cron 16:30 UTC = 23:30 VN, trước khi sinh bài 00:00): xét Unit hiện tại + 2 Unit kế tiếp trong lộ trình. Sắp xếp câu: chỉ sinh khi kho câu AI người học chưa làm (cấp ≤ cấp các Unit đó) < 30; ưu tiên điểm ngữ pháp còn < 2 câu, rồi tới từ của Unit chưa có câu; 2 câu / mục tiêu, ≤ 10 mục tiêu / lần gọi. Điền từ: từ có thẻ `recog` đến hạn trong 7 ngày + từ của các Unit đó, chưa có câu nào; ≤ 20 từ / lần gọi. Mỗi lần gọi chỉ một cấp. Luân phiên sắp xếp / điền từ, **tối đa 3 lần gọi mỗi đêm**. Lỗi HTTP 429/5xx thử lại 2 lần; lỗi một lần gọi không chặn lần sau. Log số câu nhận / loại theo lý do.
  - Báo lỗi: nút "Báo lỗi câu" sau khi trả lời (sắp xếp / điền từ) gọi `POST /api/practice/questions/:id/report`, đặt `quality_flag='reported'` + lý do; câu này không được chọn cho bài mới (phiên đã lên kế hoạch vẫn dựng được để hoàn thành). Chưa có trang duyệt câu bị báo.
  - Chưa làm: dạng câu khác (nghe câu, đọc hiểu), sinh theo yêu cầu khi kho cạn giữa ngày, trang quản trị kho câu.

## 5. Khảo sát trình độ (onboarding, làm 1 lần)

Bắt buộc làm ngay sau khi đăng ký, trước khi có bài tập hằng ngày. Có thể tạm dừng và làm tiếp. Không làm lại; về sau trình độ được hiệu chỉnh tự động (xem 6.3).

### 5.1 Phần A: hỏi đáp (khoảng 2 phút)
- Đã học tiếng Trung bao lâu, học ở đâu (tự học, trung tâm, đại học...).
- Tự đánh giá cấp HSK hiện tại (chưa biết gì, HSK 1 ... HSK 5) và có chứng chỉ chưa.
- **Mục tiêu**: cấp HSK muốn đạt (mặc định HSK 3) và **ngày dự thi** (nếu có).
- Thời gian học mỗi ngày: **không hỏi trong khảo sát** (bỏ ngày 2026-12-05), mặc định **30 phút**; người dùng chỉnh ở trang lộ trình / Cài đặt (10 / 20 / 30 / 45 phút).
- Kỹ năng tự thấy yếu nhất (nghe / từ vựng / ngữ pháp / đọc).

Nếu chọn "chưa biết gì" thì bỏ qua phần B và bắt đầu từ HSK 1.

### 5.2 Phần B: bài kiểm tra thích ứng (khoảng 10–15 phút, 30–40 câu)
- Bắt đầu ở cấp người dùng tự đánh giá. Trả lời đúng thì lên cấp, sai thì xuống cấp (adaptive, kiểu bậc thang), trong phạm vi HSK 1–6 (cấp 6 thêm 2026-12-06).
- Trộn đủ 4 nhóm: **từ vựng** (chữ ↔ nghĩa), **nghe** (TTS), **ngữ pháp / sắp xếp câu**, **đọc hiểu câu ngắn**.
- Câu hỏi lấy từ một **bộ đề placement cố định**, duyệt kỹ trước. Không sinh AI tại chỗ, để kết quả ổn định. Đã soạn ở giai đoạn 3b: 24 câu mỗi cấp (từ vựng 8, nghe 6, ngữ pháp 6, đọc 4; độ khó 1–3), tổng 144 câu cho 6 cấp (`placement-hsk{L}.json`; cấp 6 thêm 2026-12-06). Bài 30–40 câu chỉ dùng một phần ngân hàng này.
- **Đã làm (giai đoạn 5)**: mỗi bài 32 câu, chia theo kỹ năng từ vựng 10 / nghe 8 / ngữ pháp 8 / đọc 6, hỏi xen kẽ đều. Mỗi kỹ năng có bậc thang riêng: đúng thì câu sau lên 1 cấp, sai thì xuống 1 cấp. Trình độ một kỹ năng = cấp cao nhất có ≥ 2 câu và tỉ lệ đúng ≥ 60% (không cấp nào đủ 2 câu thì xét cả cấp chỉ có 1 câu; không đạt cấp nào = dưới HSK 1). Chấm trên server, có thể dừng giữa chừng và làm tiếp. Mỗi câu có nút **"Không biết, bỏ qua"**: tính là sai (bậc thang xuống cấp) và hiện đáp án, để người dùng không phải đoán bừa.
- Từ vựng được kiểm tra theo **mẫu ngẫu nhiên có phân tầng** theo cấp và tần suất. Tỉ lệ đúng trên mẫu dùng để ước tính số từ đã biết ở từng cấp.

### 5.3 Kết quả
- **Trình độ theo từng kỹ năng** (vd từ vựng HSK 3, nghe HSK 2, ngữ pháp HSK 2), và **trình độ tổng** là mức thấp nhất mà kỹ năng chính đạt được.
- Từ trả lời đúng: đánh dấu `known`, đưa vào SRS với độ ổn định cao. Các từ cùng cấp nhưng tần suất cao hơn cũng được đánh dấu `probably_known` và kiểm tra lại nhanh trong vài tuần đầu.
- **Đã làm (giai đoạn 5)**: trình độ tổng = min(từ vựng, ngữ pháp). Từ trả lời đúng: thẻ `recog` độ ổn định 30 ngày. Từ suy ra `probably_known` (ước tính ~90% từ ở cấp dưới trình độ từ vựng, ~70% ở đúng cấp, ưu tiên tần suất cao; cấp có câu hỏi thì dùng tỉ lệ đúng thực tế; ước tính được ép đơn điệu: tỉ lệ cấp thấp không thấp hơn cấp cao hơn): độ ổn định 10 ngày, đến hạn rải đều trong tuần 1–3. Không ghi đè thẻ đã có, không hạ trạng thái `known`/`mastered`.
- Màn hình kết quả hiện trình độ, điểm mạnh / yếu và **lộ trình đề xuất**. Người dùng chỉnh mục tiêu hoặc tốc độ trong **Cài đặt** (trang kết quả có link sang).

## 6. Lộ trình học cá nhân hoá

### 6.1 Dựng lộ trình
- **Điểm xuất phát** = kết quả khảo sát (cấp và Unit đầu tiên còn hổng). Không bắt người dùng học lại phần đã biết.
- **Đích** = mục tiêu người dùng chọn (mặc định HSK 3). **Chỉ để tham khảo** (chốt và làm 2026-12-06): lộ trình luôn học tới **cấp cao nhất của web** (`MAX_HSK_LEVEL` = HSK 6 từ 2026-12-06), không dừng ở cấp đích. Cấp đích + ngày thi vẫn dùng để tính % tới mục tiêu, ngày dự kiến đạt (`estFinishDate`) và số từ mới / ngày cần để kịp ngày thi (tính trên `targetNewWords` = từ tới hết cấp đích); thêm `allFinishDate` = ngày xong cả lộ trình. Lộ trình lưu `fullTo` = cấp cao nhất đã bao phủ; lộ trình cũ (không có hoặc nhỏ hơn cấp cao nhất hiện tại) được dựng lại tự động trước lần sinh bài kế tiếp (`ensureFullPath`, giữ mục tiêu, ngày thi, thời gian, cách tính số từ / ngày).
- **Tốc độ** (số từ mới / ngày) = (số từ còn thiếu đến đích) / (số ngày còn lại đến ngày thi). Giá trị này bị giới hạn theo thời gian học mỗi ngày. Nếu không có ngày thi thì dùng tốc độ mặc định theo thời gian học (vd 20 phút ≈ 8–10 từ mới/ngày).
- Nếu tốc độ cần thiết vượt quá khả năng thì cảnh báo, đề xuất lùi ngày thi hoặc tăng thời gian học.
- **Lấp lỗ hổng trước**: những phần cấp dưới mà khảo sát cho thấy còn hổng (vd ngữ pháp HSK 2) được chèn vào trước hoặc xen kẽ với Unit của cấp hiện tại.
- **Kỹ năng yếu** (từ khảo sát + phần tự đánh giá) được tăng trọng số trong bài tập hằng ngày.
- **Đã làm (giai đoạn 5, `services/path-builder.ts`)**:
  - Tốc độ mặc định / tối đa theo thời gian học: 10 phút 5/7, 20 phút 9/12, 30 phút 13/17, 45 phút 18/24 từ mới/ngày; tối thiểu 3. Có ngày thi thì tính theo số từ còn thiếu / số ngày còn lại, vượt mức tối đa thì cảnh báo.
  - Unit lấp lỗ hổng: Unit ở cấp ≤ trình độ tổng còn ≥ 20% từ chưa biết, xếp trước. Unit chính: từ cấp trình độ + 1 đến cấp đích (đích tối thiểu là trình độ + 1, tối đa HSK 5); Unit đã biết ≥ 80% từ thì bỏ qua.
  - Trọng số kỹ năng: gốc 1, +0,5 cho kỹ năng tự nhận yếu, +0,5 cho mỗi cấp thấp hơn trình độ tổng, tối đa 2.
  - Trang `/progress?tab=placement` hiện kết quả khảo sát, trang `/path` hiện lộ trình (mục 8). Form chỉnh mục tiêu / ngày thi / thời gian / số từ mới nằm ở trang **Cài đặt** (`/settings`, mục "Chỉnh lộ trình"); mỗi lần chỉnh tạo phiên bản lộ trình mới (`learning_paths.version`). Các trang học yêu cầu xong onboarding.

### 6.2 Cấu trúc theo cấp
- Mỗi Unit kết thúc bằng một bài kiểm tra Unit.
- Mỗi 4 Unit có một **đề thi thử rút gọn** của cấp đang học (nghe, đọc, sắp xếp câu).
- **Đã làm (giai đoạn 10, `services/assessment.ts`, `routes/assessments.ts`, trang `/test/:id`)**:
  - **Kiểm tra cuối Unit** mở khi mọi từ của Unit đã có thẻ nhận diện hoặc đã biết (lần lượt theo thứ tự lộ trình, mỗi lần một Unit). Hiện ở trang "Mỗi ngày" và tab **"Kiểm tra & thi thử"** của trang Lộ trình. ~20 câu: từ vựng 8 (chữ ↔ nghĩa), nghe 5 (nghe từ chọn chữ), ngữ pháp 4 (sắp xếp câu: câu trong kho có mục tiêu là ngữ pháp / từ của Unit, thiếu thì cắt câu ví dụ ngữ pháp của Unit bằng bộ tách từ), đọc 3 (câu ví dụ → chọn nghĩa; thiếu thì câu điền từ). Kiểm tra vượt dùng cùng cấu trúc cho Unit chưa học.
  - **Đề thi thử rút gọn** mở khi đã kiểm tra đủ 4 Unit (khác nhau) kể từ đề gần nhất, cấp = cấp của Unit vừa kiểm tra, lấy nội dung cả cấp: nghe 8 (4 từ + 4 câu ví dụ nghe → chọn nghĩa), đọc 8 (4 câu ví dụ → nghĩa + 4 câu điền từ), sắp xếp câu 6. Dùng dữ liệu có sẵn, chưa có AI sinh đọc hiểu.
  - Đề (kèm đáp án) lưu trong `assessments.plan_json`, client chỉ nhận câu hỏi (cùng dạng câu khảo sát). Mỗi câu chấm một lần (`assessment_answers`), có nút "Không biết" (tính sai) và giải thích sau khi trả lời. Làm dở thì làm tiếp được; có nút bỏ bài. **Không ghi `attempts`, không đổi lịch FSRS.**
- Xong cấp hiện tại thì tự chuyển sang cấp kế tiếp, cho đến khi đạt đích. Với HSK 3 (mặc định): 487 từ mới (cộng dồn 978), ở tốc độ 8–10 từ/ngày thì mất khoảng **1,5–2 tháng**; học từ đầu (978 từ) khoảng 3–4 tháng.

### 6.3 Hiệu chỉnh liên tục
- Hằng tuần, hệ thống xem lại độ chính xác và số review tồn đọng rồi **tự điều chỉnh tốc độ** (tăng hoặc giảm từ mới / ngày).
- Bài kiểm tra Unit hoặc đề thi thử đạt điểm rất cao: đề xuất **nhảy cóc** qua phần tiếp theo. Điểm thấp: chèn thêm Unit ôn tập.
- Người dùng chỉnh được mục tiêu, ngày thi và thời gian học trong Cài đặt. Khi đó lộ trình được dựng lại.
- **Đã làm (giai đoạn 10, `services/assessment.ts`, `services/review-units.ts`)** — nhảy cóc / Unit ôn tập / đổi cấp kỹ năng:
  - Kiểm tra Unit **< 60%**: tự chèn **Unit ôn tập** (`review_units`) = các từ làm sai, ít hơn 6 thì bù từ của Unit có độ ổn định FSRS thấp nhất, tối đa 15. Bài hằng ngày (từ lần sinh bài kế tiếp) dành tối đa 20% ngân sách: mỗi từ chưa ôn xong = 1 câu trắc nghiệm / điền từ + 1 câu nghe. Một từ ôn xong khi có lượt đúng nhận diện **và** lượt đúng nghe kể từ lúc tạo. Ôn xong hết thì mở **làm lại** bài kiểm tra; đạt ≥ 60% thì Unit ôn tập đóng (`passed`), vẫn trượt thì có Unit ôn tập mới thay (`replaced`). Trang Lộ trình hiện Unit ôn tập ngay sau Unit gốc, kèm tiến độ.
  - Kiểm tra Unit **≥ 90%**: đề xuất **kiểm tra vượt** Unit kế tiếp trong lộ trình còn từ chưa học (người học bấm làm hoặc bỏ qua). Kiểm tra vượt **≥ 80%**: từ chưa học của Unit đó → `probably_known` (thẻ `recog` độ ổn định 10 ngày, đến hạn rải trong tuần 1–3, như khảo sát), Unit bị loại khỏi mọi phiên bản lộ trình sau (`skippedUnitIds`), lộ trình dựng lại ngay (giữ cách tính số từ mới / ngày). Dưới 80% thì học bình thường.
  - Đề thi thử đổi cấp nghe / đọc / ngữ pháp (phần sắp xếp câu): phần đạt **≥ 80%** ở cấp cao hơn cấp hiện tại → nâng lên cấp đề; phần **< 50%** ở cấp ≤ cấp hiện tại **hai đề liên tiếp** → hạ 1 cấp (chuỗi trượt lưu trong `outcome_json.downStreak`, đổi cấp xong về 0). Lịch sử ở `skill_level_changes`; cấp hiện tại = lần đổi mới nhất, chưa có thì cấp khảo sát. Trọng số kỹ năng của lộ trình dùng cấp hiện tại khi dựng lại; cấu trúc lộ trình (lấp lỗ hổng / Unit chính) vẫn theo trình độ tổng lúc khảo sát.
- **Đã làm (giai đoạn 8, `services/calibration.ts`)** — phần tự điều chỉnh tốc độ:
  - Chạy trong cron 00:00 VN mỗi **thứ Hai**, trước khi sinh bài ngày mới. Xét 7 ngày trước đó. Mỗi người mỗi tuần 1 dòng `path_calibrations` (chạy lại không trùng).
  - Cần ≥ 3 ngày có học, nếu không thì bỏ qua. Tỉ lệ đúng tính trên mọi lượt trả lời trừ flashcard (tự chấm). Thẻ quá hạn = thẻ `recog`/`listen` đến hạn lúc chạy; "1 ngày ôn" = thời gian học × 2 × 60%.
  - **Giảm 2** nếu đúng < 75%, hoặc quá hạn > 2 ngày ôn, hoặc hoàn thành < 50% số phiên. Không thì **tăng 2** nếu đúng ≥ 90% và quá hạn < 1 ngày ôn. Còn lại giữ nguyên. Luôn trong [3, mức tối đa theo thời gian học].
  - Nguồn số từ mới / ngày lưu ở `path_json.quota.source` (`auto` / `user` / `calibrated`; lộ trình cũ thì suy ra). `auto`/`calibrated`: **tự đổi** bằng cách dựng phiên bản lộ trình mới (`source='calibrated'`). `user` (tự nhập trong Cài đặt): **chỉ đề xuất**, người dùng bấm Áp dụng / Bỏ qua trên Dashboard (áp dụng thì quota vẫn là `user`). Để trống ô số từ mới trong Cài đặt thì quay về tự tính.
  - Dashboard hiện kết quả lần hiệu chỉnh gần nhất (trong 8 ngày) kèm lý do.

## 7. Bài tập hằng ngày: thuật toán sinh

Chạy lúc 00:00 VN, hoặc lazily khi mở app nếu cron chưa chạy:

```
budget = thời lượng mục tiêu (vd 20 phút ≈ 40 item)
1. Reviews  = các thẻ SRS đến hạn (ưu tiên quá hạn lâu), tối đa 60% budget
2. New      = từ/ngữ pháp tiếp theo trong Unit hiện tại, theo quota từ mới/ngày
             (giảm quota nếu số review tồn quá nhiều)
3. Weakness = 10–20% budget cho kỹ năng có accuracy thấp nhất 7 ngày qua
4. Phân phối dạng bài theo trọng số động:
     flashcard   : mặc định cho từ mới + review đơn giản
     trắc nghiệm : nghĩa ↔ chữ Hán ↔ pinyin
     nghe        : tăng trọng số nếu accuracy nghe thấp
     sắp xếp câu : khi Unit có điểm ngữ pháp mới hoặc ngữ pháp đến hạn ôn
   → Không ép đủ 4 dạng/ngày; chỉ cần mỗi dạng xuất hiện ít nhất 2 lần/tuần
5. Trộn thứ tự, lưu daily_session (status = pending)
```

- **SRS theo từng kỹ năng**: một từ có thể có các thẻ riêng (nhận diện chữ, nghe, viết pinyin), để biết chính xác kỹ năng nào yếu.
- Mỗi lượt trả lời ghi vào `attempts` rồi cập nhật FSRS.
- **Chấm điểm và rating FSRS** (đã làm ở giai đoạn 4, mọi bài chấm trên server):

  | Dạng bài | Thẻ SRS | Rating |
  |---|---|---|
  | Flashcard | `recog` | người học tự chọn 1–4 (Quên / Khó / Được / Dễ) |
  | Trắc nghiệm | `recog` | đúng = 3, sai = 1 |
  | Nghe | `listen` (thẻ riêng) | đúng = 3, sai = 1 |
  | Sắp xếp câu | chưa gắn SRS | chỉ ghi `attempts` (`question_id`) |
  | Điền từ (giai đoạn 7) | `recog` của từ mục tiêu | đúng = 3, sai = 1 |

  `user_items.status` chỉ tăng (new → learning → known → mastered), không bị hạ khi trả lời sai. Sắp xếp câu chấp nhận nhiều thứ tự đúng ngữ pháp (mỗi câu có danh sách đáp án thay thế). Giai đoạn 7: câu sắp xếp / điền từ lấy từ `question_bank`; 14 câu mẫu viết tay được chuyển vào kho (`source='manual'`, giữ id 1–14) làm dự phòng khi kho AI chưa đủ.
- **Ranh giới ngày** tính theo `Asia/Ho_Chi_Minh`.

- **Đã làm (giai đoạn 6, `services/session-planner.ts`, `routes/today.ts`)**:
  - Ngân sách = thời gian học × 2 câu/phút (20 phút = 40 câu). Ôn tập: thẻ `recog`/`listen` đến hạn, quá hạn lâu nhất trước, tối đa 60% (thẻ nhận diện luân phiên trắc nghiệm 60% / flashcard 40%, thẻ nghe → câu nghe). Ôn tồn quá trần thì quota từ mới giảm một nửa.
  - Từ mới lấy theo thứ tự Unit trong lộ trình (bỏ từ đã có thẻ `recog` hoặc đã `known`/`probably_known`/`mastered`); mỗi từ mới = 1 flashcard + 1 câu nghe. Flashcard từ mới xếp đầu để làm quen, phần còn lại xáo trộn.
  - **Giao diện bài ở trang "Mỗi ngày"** (chốt 2026-12-06): flashcard **từ mới** không lật mà hiện ngay thẻ một mặt giống thẻ Sổ từ (`WordInfoCard`: chữ viết từng nét, pinyin + nút nghe, Hán Việt, nghĩa Việt đầy đủ, HSK, nhãn "Từ mới", Unit; item flashcard có thêm `unit`), bên dưới là nút chấm; flashcard ôn tập (và ở Luyện tập) vẫn là thẻ lật. **Bài nghe** (cả Luyện tập): trả lời xong thì 4 lựa chọn hiện thêm pinyin, Hán Việt, nghĩa Việt (tối đa 3 nghĩa) — lựa chọn bài nghe mang sẵn `word`; bỏ khối đáp án riêng (có nút nghe thứ hai) và dòng "Ôn lại: …", giữ nút Nghe lại / Chậm ở trên. **Sắp xếp câu** (cả Luyện tập): mảnh đã chọn nền trắng, kiểm tra xong cả khung và mảnh chuyển xanh (đúng) / đỏ (sai), bỏ dòng "Chính xác / Chưa đúng", hiện đáp án thì tự đọc câu đúng một lần.
  - Sắp xếp câu ~10% (tối thiểu 2). Giai đoạn 7: lấy từ `question_bank`, cấp ≤ cấp Unit đang học, thứ tự: câu chưa làm trước (câu AI trước câu mẫu, cấp cao trước), rồi câu làm lâu nhất; bỏ câu bị báo lỗi.
  - Điền từ (giai đoạn 7): thẻ `recog` lẽ ra ra trắc nghiệm (ôn tập hoặc kỹ năng yếu) mà từ đó có câu điền từ trong kho thì ~50% đổi sang điền từ (câu người học làm ít lần nhất). Kế hoạch lưu `{type:'fill_blank', id: wordId, qid}`. Khi chọn kỹ năng yếu, điền từ tính chung với trắc nghiệm. Kỹ năng yếu = dạng bài (trắc nghiệm / nghe / sắp xếp) accuracy thấp nhất 7 ngày qua (cần ≥ 5 lượt và < 90%): thêm ~15% câu loại đó, lấy từ thẻ sắp đến hạn.
  - **Ngữ pháp trong bài hằng ngày** (chốt và làm 2026-12-06, `services/grammar.ts`, `withGrammarBlocks` trong `services/session-planner.ts`, `features/exercises/Grammar.tsx`). Trước đó ngữ pháp chỉ được luyện gián tiếp: câu sắp xếp chọn theo cấp (không theo điểm ngữ pháp của Unit), không có lịch ôn, không hiện giải thích ở đâu.
    - **Giới thiệu điểm mới = thẻ + luyện ngay**: thẻ ngữ pháp một mặt (tên, cấu trúc, giải thích tiếng Việt, 2–3 câu ví dụ có pinyin + nghĩa + nút nghe), bấm "Đã hiểu"; ngay sau là 1–2 câu sắp xếp có mục tiêu là đúng điểm đó.
    - **Nhịp theo tiến độ Unit, không giới hạn số điểm / ngày**: điểm ngữ pháp của một Unit chia theo số từ mới của Unit đã học (học được x% từ của Unit thì đã gặp x% điểm ngữ pháp, theo thứ tự trong Unit); học hết từ của Unit thì đã gặp hết điểm của Unit đó. Chỉ xét điểm thuộc Unit có trong lộ trình (Unit bỏ qua / nhảy cóc thì không dạy).
    - **Lịch ôn FSRS cho từng điểm** (thẻ `srs_cards` skill `grammar`, `item_type='grammar'`): bấm "Đã hiểu" tạo thẻ; câu sắp xếp có mục tiêu là điểm ngữ pháp chấm thẻ đó (đúng = 3, sai = 1). Thẻ ngữ pháp đến hạn → câu sắp xếp của điểm đó, tính vào phần ôn tập (trần 60%). Kho thiếu câu cho điểm đó thì dùng câu ví dụ của điểm cắt thành mảnh (bộ tách từ như bài kiểm tra Unit).
    - **Sau khi trả lời câu sắp xếp** có mục tiêu là điểm ngữ pháp: hiện tên + cấu trúc dưới đáp án, bấm để mở giải thích + ví dụ.
    - Chi tiết đã làm: mục kế hoạch `{type:'grammar', id}` (loại `PLAN_ITEM_TYPES`, khác dạng bài ở Luyện tập), thẻ + 2 câu sắp xếp (`GRAMMAR_INTRO_REORDERS`) chèn ngay sau nhóm flashcard từ mới, **ngoài budget**; câu của điểm đó đã nằm chỗ khác trong bài thì chuyển về sau thẻ. Bấm "Đã hiểu" = `POST /api/practice/attempts {type:'grammar', grammarId}` (attempt `exercise_type='grammar'`, `item_type='grammar'`), tạo thẻ `srs_cards` (`item_type='grammar'`, skill `grammar`, chưa ôn, đến hạn ngay) + `user_items` `learning`. Câu sắp xếp có mục tiêu là điểm ngữ pháp chấm thẻ đó **chỉ khi đã giới thiệu** (không tạo thẻ), trả `grammar` trong kết quả. Thẻ đến hạn → câu sắp xếp làm ít nhất của điểm đó, tối đa nửa phần ôn tập. Kho thiếu câu thì cắt câu ví dụ (`exampleToReorder`: dấu câu giữa câu thành mảnh riêng, ≤ 7 mảnh chữ, mỗi mảnh ≤ 6 chữ; câu có tên riêng / số / ký tự lạ thì bỏ) và lưu vào `question_bank` (`source='manual'`, `model='example'`). Thẻ giới thiệu chưa làm không thành nợ làm bù (điểm chưa giới thiệu tự được xếp lại). Lượt "Đã hiểu" không tính vào độ chính xác (hiệu chỉnh tuần, Dashboard).
  - **Luyện nói** (chốt 2026-12-11, **chưa làm**; nghiên cứu và thiết kế chi tiết ở `docs/luyen-noi.md`):
    - Công cụ: chỉ dùng AI của Cloudflare. Nhận dạng giọng nói = Workers AI `@cf/openai/whisper-large-v3-turbo` (`language: 'zh'`, kết quả đổi sang giản thể); `@cf/deepgram/nova-3` **không dùng được** (thử 2026-12-11: Workers AI báo không hỗ trợ tiếng Trung). Script đo: `apps/worker/scripts/speech-eval.ts` (thu âm + đo, bộ chấm `services/speech-score.ts`). Workers AI không có model nhận audio để nghe phát âm nên **không chấm được thanh điệu**, chỉ biết máy có nghe ra đúng chữ không; người học nghe lại giọng mình cạnh giọng mẫu để tự so. Trước khi làm: chạy script đo với 32 câu thu giọng thật (chưa chạy; thử bằng giọng máy thì câu đọc chuẩn nghe đúng, câu chỉ một chữ nghe sai → bài nói dùng câu, không dùng chữ đơn). Thu âm ở trình duyệt, đổi sang WAV 16 kHz mono, tối đa 15 giây; server không lưu audio.
    - **Nói câu chứa từ mới** (`speak_sentence`): câu ví dụ / câu trong kho có chứa từ, chỉ gồm từ cấp ≤ cấp của từ; đạt khi từ mục tiêu được nhận ra (chữ khác nhưng cùng pinyin bỏ thanh = gần đúng) và câu khớp ≥ 70% chữ. Chấm bằng so chữ, không gọi LLM. Thẻ FSRS skill `speak` mới.
    - **Đối đáp ngữ pháp** (`speak_dialog`): batch đêm sinh lượt hội thoại cho từng điểm ngữ pháp (`question_bank` type `dialog`: câu hỏi, gợi ý tiếng Việt, câu trả lời mẫu, dấu hiệu cấu trúc). **Mọi câu đối đáp** gọi Gemma 4 ngay khi trả lời để chấm (có dùng cấu trúc không, đúng ngữ pháp / nghĩa không) và sửa câu; LLM lỗi thì chấm theo quy tắc (dấu hiệu cấu trúc + độ gần câu mẫu). Chấm thẻ `grammar` của điểm đó.
    - Tỉ lệ: câu nói chiếm **20%** số câu bài hằng ngày. Nút "Bây giờ không nói được": câu nói **dời sang mai**, không thành nợ làm bù. Câu nói sai phải luyện lại đúng 2 lần liên tiếp như các dạng khác.
    - **Kiểm tra**: kiểm tra Unit thêm phần nói 3 câu (đọc to 2 + đối đáp 1), đề thi thử 4 câu (đọc to 2 + đối đáp 2); phản hồi từng câu (câu mẫu tô màu đúng / sai / thiếu + "Máy nghe được") và tổng kết lỗi hay gặp.
    - **Kỹ năng thứ 5 `speaking`**: có trình độ riêng (ban đầu = trình độ tổng của khảo sát), nâng / hạ cấp theo phần nói của đề thi thử như nghe / đọc / ngữ pháp, có trọng số trong lộ trình.
  - Unit ôn tập (giai đoạn 10): từ chưa ôn xong được thêm sau phần ôn tập, tối đa 20% ngân sách (xem 6.3).
  - **Làm bù khi bỏ bài** (chốt 2026-12-05, đổi sang ngày nghỉ theo tuần 2026-12-06; `makeupDebt`, `makeupAllocation`, `missedThisWeek` trong `services/session-planner.ts`):
    - "Bỏ bài" = bài ngày đó chưa xong (còn câu chưa qua, kể cả đã làm dở). Ngày không có phiên (cron không chạy, cũng không mở app) cũng tính là bỏ bài. Không tính các ngày trước phiên đầu tiên.
    - **Mỗi tuần (thứ Hai–Chủ nhật, giờ VN) được nghỉ 1 ngày** (`MAKEUP_FREE_DAYS_PER_WEEK` trong `packages/shared`): ngày bỏ bài đầu tiên trong tuần là ngày nghỉ, phần chưa làm của nó **được miễn**. Từ ngày bỏ thứ 2 trong tuần (liền nhau hay không) thì phần chưa qua của ngày đó thành **nợ**: số từ mới (đếm theo từ) + số câu khác. Sang tuần mới có lại ngày nghỉ, nợ cũ vẫn giữ. Nợ tính lúc sinh bài ngày kế tiếp, chỉ xét phiên gần nhất, nên mỗi phiên chỉ tính một lần. Phiên sinh trước khi có tính năng (không có `makeup_json`) không tạo nợ.
    - Nợ tối đa **7 ngày bài** (7 × số từ mới / ngày, 7 × ngân sách câu). Mỗi ngày cộng thêm tối đa **1 bài** (= ngân sách) phần bù, ngoài bài thường; nợ vượt thì chia theo tỉ lệ từ mới / câu, phần còn lại dồn sang các ngày sau tới khi hết, kể cả khi đã đi học lại. Phần bù chưa làm xong của một phiên được trả lại vào nợ.
    - Từ mới bù = các từ kế tiếp trong lộ trình (sau từ mới thường của hôm nay), mỗi từ = flashcard + nghe. Câu bù = thẻ đến hạn chưa xếp, rồi câu sắp xếp, rồi thẻ sắp đến hạn (ôn sớm); không ôn một thẻ hai lần trong cùng bài. Không còn từ / câu để bù thì xoá phần nợ đó.
    - Câu bù có `carry: true` trong `plan_json`. Trạng thái lưu ở `daily_sessions.makeup_json` = `{missedWeek, debtNew, debtItems, carriedNew, carriedItems}` (`missedWeek` = số ngày bỏ trong tuần lúc sinh phiên; phiên cũ có `missedBefore`) (debt* là nợ còn lại sau khi đã xếp phần bù vào phiên đó). Lưu chung dòng với phiên nên cron và người dùng cùng sinh bài cũng không lệch nợ.
    - `GET /api/today` trả `makeup` (null nếu không có phần bù và không còn nợ) và `missedThisWeek` (số ngày bỏ bài trong tuần trước hôm nay, tính lại mỗi lần gọi). Trang "Mỗi ngày" hiện khung báo: đã dùng hết ngày nghỉ (`missedThisWeek ≥ 1`) mà bài hôm nay chưa xong thì "Bạn đã sử dụng hết ngày nghỉ trong tuần, hãy làm bài để tránh bị dồn bài tập nhé."; có phần bù thì "Tuần này bạn đã bỏ bài N ngày, nên bài hôm nay có thêm … làm bù" (N > 1; còn lại "… làm bù cho những ngày bỏ bài trước"); và nợ còn lại.
  - `GET /api/today` sinh phiên lazily nếu cron chưa chạy (unique `(user_id, date)`, ngày theo giờ VN). Cron 17:00 UTC gọi `generateDaily` cho mọi người đã xong onboarding. `POST /api/practice/attempts` nhận thêm `sessionId`; một câu **qua** khi đúng ngay lần đầu, hoặc (đã từng sai, kể cả flashcard "Quên") đúng **2 lần liên tiếp** sau lần sai cuối; tính lại từ `attempts` (`itemState`, `RETRY_STREAK`). Mọi câu qua thì `completed`; điểm = số câu đúng ngay lần đầu. Trang "Mỗi ngày" đưa câu sai trở lại hàng đợi sau ~3 câu; `GET /api/today` trả các câu chưa qua và `retries` (key → số lần đúng còn cần) để làm tiếp sau khi tải lại. Phiên đã `completed` theo luật cũ mà còn câu chưa qua thì được mở lại. Mỗi lần luyện lại vẫn ghi `attempts` và cập nhật FSRS như lượt thường. (Tin hoàn thành qua Web Push đã bỏ 2026-12-11; app Android theo dõi tự phát hiện bài đã xong, mục 9.4.)

## 8. Theo dõi tiến độ (Dashboard)

**Tách trang** (chốt và làm 2026-12-06): trang `/path` cũ tách thành hai mục ở menu chính (menu có 7 mục: Mỗi ngày, Lộ trình, Tiến độ, Luyện tập, Sổ tay, Cửa hàng (thêm 2026-12-11), Cài đặt):
- **Tiến độ** (`/progress`, `pages/ProgressPage.tsx`): giữ mọi mục gốc (Tiến độ đến mục tiêu, Trình độ theo kỹ năng, Từ vựng theo cấp, Độ chính xác & ôn tập, Kiểm tra & thi thử, Kết quả khảo sát), menu dọc + `?tab=` như trước, thông báo hiệu chỉnh tuần và sự cố thông báo ở trên. Xong khảo sát thì vào `/progress?tab=placement`; tin "Xong bài hôm nay" mở `/progress`. Đường dẫn cũ `/path?tab=<mục tiến độ>` tự chuyển sang `/progress?tab=…`.
- **Lộ trình** (`/path`, `pages/PathPage.tsx`): trên cùng là tóm tắt lộ trình (phạm vi, số từ mới / ngày, tổng số bài / từ, ngày dự kiến đạt cấp đích và xong cả lộ trình, trọng số kỹ năng, cảnh báo tốc độ). Dưới là **mục lục toàn bộ bài** của web (135 bài HSK 1–6) theo cấp, chọn cấp bằng thanh HSK 1…6 (mặc định cấp của bài đang xem); mỗi bài: mã, tên, số từ / ngữ pháp, nhãn **Đang học** / **Đã học xong** / **x/y từ** / **Đã biết** (bài ngoài lộ trình, mờ đi nhưng vẫn bấm được) / **Lấp lỗ hổng** + nhãn kết quả kiểm tra (✓ điểm / cần ôn / nhảy cóc), Unit ôn tập hiện ngay dưới bài gốc. Bấm bài (`?unit=`) thì hiện **chi tiết bài**: chủ đề, các từ theo thứ tự trong bài (chữ Hán bấm để nghe, pinyin, Hán Việt, nghĩa, trạng thái học) và các điểm ngữ pháp (bấm mở cấu trúc, giải thích, ví dụ; nhãn đã học / chưa học). Đây là chỗ xem toàn bộ ngữ pháp. Máy tính: mục lục bên trái (dính khi cuộn), chi tiết bên phải, mặc định bài đang học; điện thoại: mục lục, bấm bài thì chi tiết thay chỗ (nút "← Mục lục", nút Back quay lại).
- API (`routes/units.ts`): `GET /api/units` = mọi Unit + số từ / ngữ pháp, số đã học (từ có trạng thái khác `new` hoặc có thẻ `recog`; điểm ngữ pháp có thẻ `grammar`), có trong lộ trình không (`inPath`, `kind`, `pathIndex`) và `currentUnitId` (Unit bài hằng ngày đang lấy từ mới, không có thì Unit đầu tiên trong lộ trình còn từ chưa học); `GET /api/units/:id` = chi tiết bài. Hai API `GET /api/units`, `GET /api/onboarding/result` gọi `ensureFullPath` trước để lộ trình cũ được dựng lại tới cấp cao nhất (không thì bài cấp trên bị coi là "đã biết").

- Streak, lịch dạng heatmap (ngày nào đã hoàn thành).
- Trình độ hiện tại theo từng kỹ năng (so với kết quả khảo sát ban đầu).
- Tiến độ theo cấp: số từ đã học / thành thạo trên tổng từ của HSK 1–6 (chuẩn 3.0).
- Tiến độ lộ trình: Unit hiện tại, % đến mục tiêu, **ước tính ngày đạt mục tiêu** so với ngày thi (sớm / đúng / trễ hạn).
- Độ chính xác theo dạng bài (nghe, đọc, ngữ pháp) trong 7 và 30 ngày.
- Dự báo số review ngày mai.
- Lịch sử điểm đề thi thử.

**Đã làm (giai đoạn 8, `services/progress.ts`, `GET /api/progress`)**: Dashboard **gộp vào trang Lộ trình** (`/path`, tiêu đề "Tiến độ & lộ trình học"; từ 2026-12-06 tách sang trang **Tiến độ** `/progress`, xem trên). Trang có **menu dọc bên trái**, mỗi lần hiện một card (lưu ở `?tab=`): Tiến độ đến mục tiêu, Trình độ theo kỹ năng, Từ vựng theo cấp, Độ chính xác & ôn tập, Lộ trình, Kết quả khảo sát. Trên điện thoại menu thành hàng ngang cuộn được. Thông báo hiệu chỉnh tuần hiện phía trên menu.
- **Card "Chuỗi ngày học" (chuỗi + heatmap) đang ẩn** (chốt 2026-12-05); server vẫn tính và trả về trong `/api/progress`. Card "Trình độ theo kỹ năng" không còn dòng ghi chú cách tính.
- Chuỗi ngày = số ngày liên tiếp hoàn thành bài (hôm nay chưa xong chưa tính là đứt); chuỗi dài nhất. Heatmap 20 tuần, bắt đầu thứ Hai: xong bài / có học / không học.
- Trình độ theo kỹ năng: **từ vựng tính lại** = cấp cao nhất mà số từ đã biết (`known`/`probably_known`/`mastered`) đạt ≥ 80% từ cộng dồn cấp 1..L. Nghe / ngữ pháp / đọc = cấp khảo sát, **nâng / hạ theo đề thi thử** (giai đoạn 10, xem 6.3), kèm độ chính xác 30 ngày của dạng bài tương ứng (nghe / sắp xếp câu / trắc nghiệm + điền từ).
- Theo cấp: số từ đang học / đã biết / thành thạo trên tổng từ mỗi cấp.
- Mục tiêu: % từ đã học (trạng thái ≠ `new`) trên tổng từ HSK 1..cấp đích, Unit hiện tại, ước tính ngày đạt = số từ còn lại / tốc độ. Tốc độ thực tế = số thẻ `recog` tạo trong 14 ngày qua và đã có lượt trả lời (trừ thẻ gieo từ khảo sát và từ tự đánh dấu "đã học" ở trang Luyện tập), cần ≥ 3 ngày; không đủ thì dùng số từ mới / ngày của lộ trình. So với ngày thi: sớm / đúng hạn / trễ N ngày.
- Độ chính xác 7 / 30 ngày theo dạng bài (trắc nghiệm, điền từ, nghe, sắp xếp; flashcard không tính). Số thẻ đến hạn bây giờ và đến hết ngày mai.
- **Đề thi thử (giai đoạn 10)**: tab "Kiểm tra & thi thử" hiện bài đang mở, Unit ôn tập và **lịch sử điểm đề thi thử** (ngày, cấp, tổng, từng phần, kỹ năng đổi cấp; `progress.mockTests`). Danh sách Unit trong tab Lộ trình có nhãn kết quả kiểm tra (✓ điểm / cần ôn / nhảy cóc).

### 8.1 Sổ từ (xem lại từ đã học)
**Đổi thành "Sổ tay"** (chốt và làm 2026-12-06): menu và tiêu đề là "Sổ tay", trang vẫn ở `/words`, hai tab **Từ vựng** (như dưới) và **Ngữ pháp** (`?tab=grammar`, `features/notebook/GrammarNotebook.tsx`, API `GET /api/words/grammar`). Phần ngữ pháp: **ngữ pháp đã học** (điểm ngữ pháp đã gặp trong bài hằng ngày, tức đã có thẻ ôn `grammar`), tra cứu theo tên / cấu trúc / giải thích, lọc theo cấp / Unit. Toàn bộ ngữ pháp xem ở trang Lộ trình (mục 8), không ở Sổ tay.

Chốt và làm 2026-12-05. Trang riêng `/words`, mục **"Sổ từ"** ở menu chính (menu trái trên máy tính, thanh tab dưới đáy trên điện thoại).
- Từ hiện ra: **mọi từ đã có trạng thái** khác `new` trong `user_items` (`learning`, `probably_known` suy ra từ khảo sát, `known` kể cả tự đánh dấu "đã học", `mastered`), cộng từ đã có thẻ `recog` mà chưa có trạng thái (coi là `learning`). Sắp theo cấp → thứ tự Unit → thứ tự từ trong Unit.
- API `GET /api/words/learned` (`routes/words.ts`): trả hết một lần (từ + trạng thái + Unit, và danh sách Unit chứa các từ đó); lọc ở client.
- Hai cách xem: **Danh sách** (chữ Hán bấm để nghe, pinyin, nghĩa, nhãn cấp / trạng thái, hiện dần 100 từ một lần) và **Thẻ từ** (`?view=cards`): thẻ một mặt, không lật; bên trái chữ Hán trong ô 田字格 tự viết từng nét khi hiện thẻ, bên phải pinyin + nút nghe (icon), âm Hán Việt (chữ in hoa, ẩn nếu chưa có), nghĩa Việt đầy đủ (mỗi nghĩa một dòng), cấp HSK, trạng thái, Unit; màn hẹp (điện thoại) thì chữ ở trên, thông tin ở dưới; Trước / Sau, phím ← →.
- Thẻ từ **chỉ để xem lại**: không chấm điểm, không ghi `attempts`, không đổi lịch FSRS. Không có nút xáo trộn, không hiện nghĩa tiếng Anh (Sổ từ không hiện / tìm theo nghĩa Anh; từ chưa có nghĩa Việt thì vẫn hiện nghĩa Anh làm nghĩa chính). Flashcard khi học vẫn là thẻ lật để tự nhớ rồi chấm, trừ flashcard từ mới ở trang Mỗi ngày dùng chung thẻ một mặt này (mục 7).
- Bộ lọc: cấp HSK (`?level=`, chỉ hiện cấp có từ, kèm số từ), Unit (`?unit=`, danh sách Unit theo cấp đang chọn); ô tìm kiếm (chữ Hán, pinyin hoặc nghĩa, không phân biệt dấu) chỉ có ở dạng danh sách.

### 8.2 Luyện tập: tab "Các từ cần học"
Trang `/practice?tab=words`: từ mới còn phải học theo đúng thứ tự bài hằng ngày lấy từ mới, nhóm theo Unit, tải thêm 30 từ / lần (tối đa 200), mỗi từ có nút "Đánh dấu là từ đã học" (xem 7).
- **Bộ lọc** (chốt 2026-12-06): cấp HSK (`?level=`, chỉ hiện cấp còn từ, kèm số từ) và bài học = Unit (`?unit=`, danh sách Unit theo cấp đang chọn, kèm số từ còn lại). Lọc trên server: `GET /api/practice/path-words?limit=&level=&unit=` trả `total` sau khi lọc và `units` = mọi Unit còn từ mới (không theo bộ lọc) để dựng bộ lọc. Đổi bộ lọc thì về trang đầu.

## 9. Thông báo

**Web Push đã bỏ hẳn** (chốt và làm 2026-12-11). Lịch sử: Telegram bot (bỏ vì tạo tài khoản tốn tiền) → app ntfy (bỏ 2026-12-05 vì ntfy.sh trả 429 cho tin gửi từ IP Cloudflare) → Web Push (2026-12-05 → 2026-12-11: bật trên từng thiết bị trong Cài đặt, nhắc bài cron 20:00 VN, tin hoàn thành, cảnh báo ≥ 7 ngày, tin thử, trang `/notice`; tự viết RFC 8291 / VAPID RFC 8292) → nay chỉ còn **app Android theo dõi** (9.4). Thông báo trong web do admin gửi xem mục 16.

Đã gỡ: mục "Thông báo trên điện thoại" ở Cài đặt (và dòng "Thông báo" ở thẻ Tài khoản), banner lỗi gửi tin ở trang Tiến độ, trang `/notice`, API `/api/notifications/*`, cron 13:00 UTC, tin báo admin khi có đơn đổi quà (admin xem đơn ở `/admin`), `services/notifier/*`, `services/notify.ts` (phần đếm ngày bỏ bài chuyển sang `services/missed-days.ts` cho app theo dõi), biến `NOTIFIER` / `APP_URL`, secret `VAPID_PRIVATE_JWK`, `scripts/vapid-keygen.mjs`, `PublicUser.notificationsEnabled`, `progress.notifyIssue`. Migration `0020_drop_web_push.sql` xoá bảng `push_subscriptions`, `notification_log` và cột `users.notify_reminder`, `users.notify_completed`. Service worker bỏ các sự kiện `push` / `notificationclick` / `pushsubscriptionchange`, khi kích hoạt thì huỷ đăng ký push cũ còn trên trình duyệt.

### 9.4 App Android theo dõi (chốt và làm 2026-12-11)
Theo dõi bài hằng ngày của một tài khoản trên một điện thoại Android (vd của phụ huynh). Tên app: **"Theo dõi học tập"** (đổi 2026-12-11, trước là "学汉语 Theo dõi"). Từ 2026-12-11 đây là **kênh thông báo duy nhất** (Web Push đã bỏ, mục 9).
- **Xác thực bằng mã theo dõi**: người học vào Cài đặt → "App Android theo dõi" → tạo mã dạng `XXXX-XXXX-XXXX` (12 ký tự, bỏ I O 0 1, ~60 bit). Mã chỉ hiện một lần, server lưu SHA-256 (`users.watch_code_hash`, `watch_code_created_at`, migration 0017). Tạo mã mới thì mã cũ hết hiệu lực; có nút thu hồi. Mã chỉ đọc được tình trạng bài, không đăng nhập được.
- API (`routes/watch.ts`): `GET /api/watch/code`, `POST /api/watch/code` (tạo / tạo lại, trả mã), `POST /api/watch/code/revoke` (cần đăng nhập); `POST /api/watch/status` **không cần đăng nhập**, body `{account, code}` (tên đăng nhập hoặc email; mã gõ thường / bỏ gạch vẫn khớp). Sai tài khoản hay sai mã cùng một lỗi 401; chỉ lần sai bị đếm giới hạn (10 lần / tài khoản, 30 lần / IP, 15 phút → 429). Trả: tên hiển thị, ngày (giờ VN), bài hôm nay (`completed`, `total`, `done`, `remaining`, `correct`, `newWords`, `completedAt`; null nếu chưa xong onboarding), chuỗi ngày, `missed` / `idle` (`services/missed-days.ts`), `inactiveAlertDays` = 7. Chưa có phiên hôm nay thì sinh luôn (như cron nhắc bài).
- **App** (`apps/android`, Kotlin, minSdk 26, targetSdk 34, chỉ dùng androidx core / activity / work; không Firebase, không dịch vụ cloud nào ngoài Worker của web):
  - Màn hình: nhập tên đăng nhập / email + mã (kiểm tra với server trước khi lưu), "Nâng cao" đổi địa chỉ web (mặc định `https://chinese-learning.pna7702.workers.dev`; http chỉ cho `10.0.2.2` / `localhost` khi thử với máy ảo), giờ nhắc (mặc định 20:00, giờ của máy), tình trạng hôm nay + nút kiểm tra ngay, gửi thông báo thử, cho phép chạy nền (tắt tối ưu pin), mở web, ngừng theo dõi.
  - Lịch: WorkManager hỏi server ~15 phút / lần (mức tối thiểu của Android) → **tin hoàn thành trễ tối đa ~15 phút** (có thể lâu hơn khi máy tiết kiệm pin); AlarmManager báo thức chính xác (`setExactAndAllowWhileIdle`, quyền `USE_EXACT_ALARM`) đúng giờ nhắc, đọc lỗi thì thử lại khi có mạng (chỉ trong ngày); qua giờ nhắc mà báo thức bị lỡ thì lần kiểm tra định kỳ kế tiếp nhắc bù. Khởi động lại máy / cập nhật app / đổi giờ hệ thống thì đặt lại báo thức.
  - Tin (mỗi loại tối đa 1 lần / ngày theo ngày của server): **nhắc bài** khi tới giờ mà chưa xong: "📚 {tên} chưa xong bài hôm nay — Người dùng {tên} chưa hoàn thành bài tập của hôm nay. Còn N câu chưa làm (đã qua d/t)." + dòng "Đã X ngày liền chưa xong bài / chưa học câu nào" khi từ 2 ngày; **cảnh báo** cùng lúc khi liên tục ≥ 7 ngày chưa xong (`INACTIVE_ALERT_DAYS`); **hoàn thành** ngay lần kiểm tra đầu tiên thấy bài đã xong: "🎉 {tên} đã hoàn thành bài hôm nay — Đúng c/t · +n từ mới · chuỗi s ngày 🔥" (gỡ tin nhắc còn trên máy); mã sai / bị thu hồi thì báo một lần. Lưu tài khoản không báo lại những gì đã xảy ra trước đó (đã xong bài, hoặc đã qua giờ nhắc thì từ mai mới nhắc).
  - Mức ưu tiên: kênh `IMPORTANCE_HIGH` (cao nhất cho thông báo thường) + `PRIORITY_MAX`: banner nổi, chuông, rung, hiện trên màn hình khoá. Không vượt chế độ Không làm phiền.
  - Build: `apps/android/build-apk.ps1` (JDK 17 + Android SDK; chạy unit test rồi ra `app/build/outputs/apk/debug/app-debug.apk`, cài tay). Máy dev có tên user Windows chứa dấu cách nên script đặt `jdk.net.unixdomain.tmpdir` sang thư mục không dấu cách (lỗi "Unable to establish loopback connection"). Chưa có bản ký release, chưa đưa lên Play.
  - Chưa làm: thử trên điện thoại thật / máy ảo (máy dev chưa có máy ảo), theo dõi nhiều tài khoản, nhiều giờ nhắc.

## 10. Xác thực

- Đăng ký: **tên hiển thị, tên đăng nhập, email, mật khẩu — tất cả bắt buộc**. Tên đăng nhập 3–32 ký tự (a-z, số, `_`, `.`; bắt đầu bằng chữ cái), lưu chữ thường; email cũng lưu chữ thường. Cả hai đều unique.
- Đăng nhập bằng **tên đăng nhập hoặc email** trong cùng một ô (có `@` thì coi là email). Không thu thập số điện thoại; thông báo qua app Android theo dõi (mục 9.4).
- Mật khẩu băm PBKDF2-SHA256 (≥100k vòng, salt riêng), dùng WebCrypto nên không cần thư viện native.
- Session: token ngẫu nhiên, lưu **hash** trong D1, cookie `HttpOnly; Secure; SameSite=Lax`, hạn 30 ngày, tự gia hạn.
- Rate limit đăng nhập (đếm trong KV theo IP và tài khoản).
- Biến môi trường `ALLOW_SIGNUP=false` để khoá đăng ký khi đã có tài khoản. **Đã khoá từ 2026-12-05** (`wrangler.jsonc`): trang đăng nhập không còn link Đăng ký, `/register` báo đang khoá, API trả 403. Test vẫn mở đăng ký qua binding trong `vitest.config.ts`.
- Đổi mật khẩu trong Cài đặt. Sửa tên hiển thị / email trong Cài đặt (`POST /api/auth/profile`): đổi tên không cần mật khẩu; đổi email phải nhập mật khẩu hiện tại (dùng chung giới hạn sai mật khẩu theo tài khoản), email không được trùng người khác. Tên đăng nhập không đổi được. Quên mật khẩu: giai đoạn đầu reset bằng lệnh `wrangler d1`, chưa cần email.

## 11. Schema D1 (phác thảo)

```
users(id, username, email, display_name, password_hash, password_salt,
      daily_new_quota, daily_minutes,
      timezone,
      watch_code_hash, watch_code_created_at,                    -- mã theo dõi cho app Android (9.4)
      role('user'|'admin'), created_at)                            -- admin: mục 16
sessions(id, user_id, token_hash, expires_at)

words(id, hanzi UNIQUE, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi,
      vi_reviewed, hanviet, pos, hsk_level, hsk_level_2021, frequency, alt_forms_json)   -- đã có (giai đoạn 3; hanviet thêm 2026-12-05)
grammar_points(id, code UNIQUE, hsk_level, order_no, category, title, structure,
               explanation_vi)                                        -- đã có (giai đoạn 3b)
units(id, code UNIQUE, level, order_no, title, topic)                 -- đã có (3b)
unit_items(unit_id, item_type('word'|'grammar'), item_id, order_no)   -- đã có (3b)
examples(id, item_type, item_id, order_no, zh, pinyin, vi, source('ai'|'manual'))  -- đã có (3b)
hanzi(char PK, hsk_level, first_word, word_count)                     -- suy ra từ words (3b)

question_bank(id, type('reorder'|'fill_blank'), payload_json,
              target_item_type, target_item_id, level, text_key, source('ai'|'manual'), model,
              quality_flag('ok'|'reported'|'rejected'), flag_reason, flagged_by, flagged_at, created_at)
              UNIQUE(type, text_key)                                  -- đã có (giai đoạn 7)

srs_cards(id, user_id, item_type, item_id, skill('recog'|'listen'|'recall'|'grammar'),
          fsrs_state_json, due_at, last_review_at)
user_items(user_id, item_type, item_id, status('new'|'learning'|'known'|'mastered'))
-- Khảo sát & lộ trình
onboarding_surveys(id, user_id, answers_json, completed_at)          -- phần A
placement_questions(id, code UNIQUE, level, skill, type('mcq'|'reorder'),
                    payload_json, difficulty)                        -- bộ đề cố định (3b)
placement_attempts(id, user_id, question_id, correct, time_ms, created_at)
placement_results(user_id, overall_level, skill_levels_json,
                  est_known_words_json, completed_at)
learning_paths(id, user_id, start_level, target_level, target_date,
               daily_new_quota, daily_minutes, path_json, version, created_at)
user_progress(user_id, current_path_id, current_unit_id, placement_done)

daily_sessions(id, user_id, date, status('pending'|'in_progress'|'completed'),
               plan_json, score, started_at, completed_at, makeup_json)   -- makeup_json: làm bù (mục 7)
attempts(id, user_id, session_id, question_id, srs_card_id, correct, answer_json,
         time_ms, coins, created_at)                                    -- coins: xu từ lượt Luyện tập (mục 17)
-- Giai đoạn 10 (thay mock_tests dự kiến): kiểm tra Unit, kiểm tra vượt, đề thi thử dùng chung một bảng
assessments(id, user_id, kind('unit'|'skip'|'mock'), unit_id, level,
            status('in_progress'|'completed'|'abandoned'), plan_json, total, score,
            sections_json, outcome_json, created_at, completed_at, coins)   -- coins: thưởng khi nộp (mục 17)
assessment_answers(assessment_id, idx, correct, answer_json, time_ms, created_at)  PK(assessment_id, idx)
review_units(id, user_id, unit_id, assessment_id, word_ids_json,
             status('active'|'passed'|'replaced'), created_at, resolved_at)
skill_level_changes(id, user_id, skill, old_level, new_level, assessment_id, created_at)
shop_orders(id, user_id, item_code, item_name, price, status('pending'|'delivered'|'cancelled'),
            created_at, resolved_at, resolved_by)                    -- cửa hàng (mục 17)
tts_audio(text PK, r2_key, status('ok'|'failed'), model, bytes, attempts, error, created_at, updated_at)

path_calibrations(id, user_id, week_start, old_quota, new_quota,
                  decision('increase'|'decrease'|'keep'|'skip'),
                  status('applied'|'proposed'|'accepted'|'dismissed'|'none'),
                  stats_json, path_id, created_at, resolved_at)
                  UNIQUE(user_id, week_start)                         -- đã có (giai đoạn 8)

announcements(id, title, body, audience('all'|'selected'), created_by, created_at)       -- mục 16
announcement_recipients(announcement_id, user_id, dismissed_at)  PK(announcement_id, user_id)
```

## 12. Cấu trúc thư mục

```
chinese-learning/
├─ apps/
│  ├─ web/                 # React SPA
│  │  └─ src/
│  │     ├─ pages/         # Login, Register, Onboarding, Placement, Dashboard, Today, Learn, Review, Settings, MockTest, Words (Sổ tay), Admin, Path (Lộ trình: mục lục bài), Progress (Tiến độ)
│  │     ├─ features/      # exercises/{flashcard,mcq,listening,reorder,fill_blank}, progress, auth
│  │     ├─ components/
│  │     └─ lib/           # api client, tts, pinyin utils
│  ├─ android/             # App Android theo dõi (Kotlin, Gradle; không thuộc npm workspaces), mục 9.4
│  └─ worker/              # Cloudflare Worker (Hono)
│     ├─ src/
│     │  ├─ routes/        # auth, today, practice, progress, onboarding, assessments, audio, words, units, watch, admin, announcements
│     │  ├─ services/      # placement, path-builder, path-store, calibration, progress, session-planner, srs, llm, question-gen, question-bank, missed-days, assessment, review-units, tts
│     │  ├─ cron/          # index.ts: generate-daily, question-gen, tts-gen
│     │  └─ db/            # drizzle schema
│     ├─ migrations/
│     └─ wrangler.jsonc
├─ packages/shared/        # Zod schemas, types, hằng số
├─ scripts/seed/           # import dataset HSK 3.0, CC-CEDICT, sinh nghĩa VI, bộ đề placement
├─ scripts/pwa/            # make-icons.ps1: sinh icon PWA (apps/web/public/icons)
├─ .gitignore              # gồm .claude/, .dev.vars
├─ CLAUDE.md               # trỏ tới PLAN.md cho mọi session
└─ PLAN.md
```

Secrets (`GEMINI_API_KEY`...) để trong `wrangler secret` và `.dev.vars` (local, không commit).

## 13. Các giai đoạn triển khai

| # | Giai đoạn | Kết quả | Ước lượng |
|---|---|---|---|
| 0 | ~~Tạo Telegram bot / cài app ntfy~~ (bỏ 2026-12-05): Web Push không cần chuẩn bị gì | — | — |
| 1 | Khung dự án: monorepo, Vite + Hono + D1 + Drizzle, deploy "hello" lên Cloudflare | URL chạy được, CI deploy | 1 ngày |
| 2 | Auth: đăng ký, đăng nhập, đăng xuất, session, khoá đăng ký | Đăng nhập được trên production | 1–2 ngày |
| 3 | Seed từ vựng HSK 3.0 cấp 1–5, thêm cấp 6 ngày 2026-12-06 (đại cương 11/2025) + nghĩa EN (CC-CEDICT) + nghĩa VI (CVDICT) | Bảng `words` có 5187 từ (cấp 1–6) | 1 ngày |
| 3b | Ngữ pháp cấp 1–5, Unit theo chủ đề, danh sách chữ Hán; soạn **bộ đề placement** | D1 có đủ dữ liệu cho onboarding ✅ (xong local; duyệt nội dung sau khi xong mọi giai đoạn) | 2–3 ngày |
| 4 | Component 4 dạng bài (flashcard, trắc nghiệm, nghe TTS, sắp xếp câu) + FSRS + attempts | Làm được từng dạng bài ✅ (xong local, trang `/practice`) | 3 ngày |
| 5 | **Onboarding**: khảo sát phần A + bài kiểm tra thích ứng phần B + màn kết quả + **path builder** | Có lộ trình cá nhân sau khi đăng ký ✅ (xong local, trang `/onboarding`, `/path`) | 3 ngày |
| 6 | Session planner theo lộ trình + trang "Mỗi ngày" + cron 00:00 | Có bài tập mỗi ngày ✅ (xong local, trang `/`) | 2 ngày |
| 7 | AI sinh question bank (batch ban đêm) + validate | Bài tập đa dạng, không lặp ✅ (xong local: Gemini, sắp xếp + điền từ, báo lỗi câu; chưa chạy với key thật) | 2 ngày |
| 8 | Dashboard tiến độ + hiệu chỉnh lộ trình hằng tuần | Theo dõi tiến độ đầy đủ ✅ (xong local: Dashboard trong `/path`, hiệu chỉnh tốc độ thứ Hai; nhảy cóc chờ giai đoạn 10) | 2 ngày |
| 9 | Thông báo: Web Push (VAPID, mã hoá RFC 8291, nhiều thiết bị), cron 20:00, tin hoàn thành, công tắc bật/tắt | ~~Nhận thông báo thật trên điện thoại~~ (ntfy → Web Push 2026-12-05; **Web Push bỏ 2026-12-11**, thay bằng app Android theo dõi, mục 9.4) | 1,5 ngày |
| 10 | Bài kiểm tra Unit, kiểm tra vượt, Unit ôn tập, đề thi thử, tự đổi cấp kỹ năng, PWA (cài lên điện thoại), audio R2 | Hoàn thiện ✅ (xong local; audio dùng Gemini TTS, chưa chạy với key thật; test tự động để sau) | 3 ngày |

Tổng: khoảng **4–5 tuần** làm part-time. Giai đoạn 0 không còn việc gì (Web Push không cần app ngoài).

## 14. Chi phí dự kiến

- Cloudflare Workers / D1 / KV: **miễn phí** ở quy mô 1 người dùng.
- LLM sinh bài: Workers AI (Gemma 4), batch ban đêm tối đa 3 lần gọi × ~32 neuron ≈ 100 neuron / đêm, trong 10.000 neuron / ngày miễn phí của gói Workers Free. (Gemini 2.5 Flash nếu dùng: thường trong hạn mức miễn phí, trả phí thì **dưới 1 USD/tháng**.)
- Thông báo: app Android theo dõi hỏi thẳng Worker, **miễn phí** (Web Push đã bỏ 2026-12-11). ntfy.sh đã bỏ: gửi từ Worker bị 429 "daily message quota reached" ngay tin thứ hai, kể cả có token tài khoản miễn phí (thử 2026-12-05).
- Audio TTS (giai đoạn 10): Gemini TTS theo hạn mức miễn phí của API (thấp, gặp 429 thì dừng, đêm sau làm tiếp; tối đa `TTS_PER_RUN` file / đêm). File WAV ~50 KB / giây, cả kho (~3500 từ + câu ví dụ + câu trong kho) cỡ vài trăm MB, nằm trong 10 GB miễn phí của R2.

## 15. Câu hỏi còn mở

1. ~~Tên miền riêng hay `*.workers.dev`?~~ Đã chốt 2026-12-05: **`*.workers.dev`** — `https://chinese-learning.pna7702.workers.dev`.
2. ~~LLM: Claude API hay Workers AI?~~ Đã chốt 2026-12-05: **Workers AI (Gemma 4 26B)** sau khi đánh giá; Gemini 2.5 Flash là phương án dự phòng khi có key.
3. Có cần luyện viết chữ Hán (stroke order, vd `hanzi-writer`) không? 2026-12-05: đã có **hiệu ứng viết từng nét** ở mặt trước mọi flashcard (chỉ xem). Bài luyện tự viết (quiz vẽ nét) vẫn chưa nằm trong phạm vi.

## 16. Trang admin (chốt và làm 2026-12-11)

- **Một tài khoản admin duy nhất**, chỉ để quản trị: cột `users.role` (`user` / `admin`, migration 0018). Admin đăng nhập ở trang đăng nhập thường, được chuyển thẳng tới `/admin`; menu chỉ có **Quản trị** và **Cài đặt** (Cài đặt chỉ còn Tài khoản + Đổi mật khẩu). Admin không làm khảo sát, không có bài hằng ngày, không nhận thông báo; trang học chuyển về `/admin`.
- **Tạo admin**: `apps/worker/scripts/create-admin.mjs` (chạy trong `apps/worker`): `$env:ADMIN_PASSWORD='…'; node scripts/create-admin.mjs --remote --username <tên> --email <email>` (`--local` cho DB local). Mật khẩu chỉ truyền qua biến môi trường, **không ghi vào repo**; băm PBKDF2 như `lib/password.ts`. Tên đăng nhập đã là admin thì cập nhật email + mật khẩu; tên đăng nhập / email đang thuộc người học thì không đụng tới (báo lỗi); admin khác bị hạ về người học để chỉ còn một. Production: admin `shioiori` (tạo 2026-12-11). Local: email của admin đang trùng tài khoản học thử `mit` nên chưa tạo admin local.
- **Thông báo trong web** (không phải Web Push, không hẹn giờ): admin nhập tiêu đề (≤ 120 ký tự) + nội dung (≤ 2000, giữ xuống dòng), chọn **Tất cả** (mọi người học hiện có lúc gửi, người đăng ký sau không nhận) hoặc **chọn người nhận**, bấm **Gửi ngay**. Người nhận mở web (đã đăng nhập, ở bất kỳ trang nào) thì thấy **hộp nổi giữa màn hình**, nhiều tin thì lần lượt (cũ trước, có "1 / N"); bấm **"Đã biết và không hiện lại"** thì tin đó không hiện nữa. Trang admin có danh sách tin đã gửi (100 tin gần nhất): số người đã xem / tổng, ai đã xem lúc nào, nút **Thu hồi** (xoá tin, người chưa xem không thấy nữa), nút **Sửa** và **Hiện lại** (thêm 2026-12-12):
  - **Sửa**: chỉ sửa tiêu đề + nội dung, người nhận giữ nguyên; người chưa xem thấy bản mới; ô tích "Hiện lại cho người đã xem" (mặc định tắt) thì người đã bấm "Đã biết" cũng thấy lại tin.
  - **Hiện lại** (retrigger): xoá trạng thái "đã xem" của mọi người nhận cũ, tin hiện lại khi họ mở web; không thêm người nhận mới (kể cả tin gửi "Tất cả").
- API: `GET /api/admin/users`, `GET /api/admin/announcements`, `POST /api/admin/announcements`, `POST /api/admin/announcements/:id/update {title, body, reshow?}`, `POST /api/admin/announcements/:id/retrigger` (cả hai trả `reshown` = số người được hiện lại), `POST /api/admin/announcements/:id/delete` (cần admin, người học nhận 403); `GET /api/announcements`, `POST /api/announcements/:id/dismiss` (người học). `PublicUser` có thêm `role`.

## 17. Cửa hàng (chốt và làm 2026-12-11)

Trang `/shop` ("Cửa hàng"), mở bằng mục **"Cửa hàng"** ở menu chính (thêm 2026-12-11, đứng trước Cài đặt; menu thành 7 mục, thanh tab điện thoại chữ 10px, nhãn một dòng) hoặc ô **số xu** trên header (cạnh ô chuỗi ngày / câu còn lại). Chỉ người học đã xong onboarding; admin không mua.

- **Kiếm xu** (đổi 2026-12-11; hằng số `COINS_CORRECT`, `COINS_WRONG`, `COINS_FLASHCARD_GOOD`, `COINS_FLASHCARD_EASY`, `coinsForAttempt`, `ASSESSMENT_COINS_PER_QUESTION` trong `packages/shared`):
  - **Luyện tập** (`POST /api/practice/attempts` không có `sessionId`, tức trang Luyện tập): trắc nghiệm / nghe / điền từ / sắp xếp câu đúng **+1**, sai **0** (mỗi lần đúng đều tính). Flashcard: **Được +5**, **Dễ +10**, Quên / Khó = 0; **mỗi từ chỉ được xu flashcard 1 lần / ngày** (giờ VN; lần đầu được xu trong ngày quyết định số xu, chọn lại Dễ sau Được cũng không thêm). Lưu ở `attempts.coins`; phản hồi có `coins: {earned, balance}`, giao diện hiện "+N xu" nổi lên một lúc.
  - **Bài Mỗi ngày không cho xu** (câu có `sessionId`); thẻ giới thiệu ngữ pháp, nút "Đánh dấu là từ đã học" cũng không.
  - **Nộp bài kiểm tra** (cuối Unit, kiểm tra vượt, đề thi thử): **5 xu × số câu** (bài 20 câu = 100 xu), đúng hay sai như nhau, mỗi bài một lần lúc nộp (kể cả làm lại bài kiểm tra Unit sau Unit ôn tập), bỏ bài thì không có. Lưu ở `assessments.coins`, màn kết quả hiện "+N xu".
  - **Không có trần** mỗi ngày (ngoài luật flashcard 1 lần / từ / ngày).
  - Xu đã nhận trước khi đổi luật giữ nguyên.
  - Trang Cửa hàng ghi quy đổi **1 xu = 10 đồng** (voucher trà sữa 3.000 xu ≈ 30.000 đồng).
- **Món** (`SHOP_ITEMS`): Voucher trà sữa **3.000 xu**, Voucher trà sữa lớn **5.000 xu**, Vé mua sắm **10.000 xu**. Đổi giá chỉ ảnh hưởng đơn sau (đơn lưu tên + giá lúc mua).
- **Số dư** không lưu riêng: = tổng `attempts.coins` + tổng `assessments.coins` − tổng giá các đơn chưa huỷ (`services/coins.ts`). Mua (`POST /api/shop/buy`) kiểm tra số dư ngay trong câu `INSERT … SELECT … WHERE số dư ≥ giá` nên bấm nhiều lần cùng lúc cũng không âm xu; thiếu xu trả 409.
- **Sau khi mua**: đơn vào **Túi đồ** với trạng thái *Chờ trao*. Trang Quản trị có mục **Đơn đổi quà** (chờ trao lên trước): admin trao quà thật rồi bấm **"Đã trao"**; **"Huỷ"** thì xu tự hoàn (đơn huỷ không tính vào đã tiêu). Không có thông báo đẩy cho admin (Web Push đã bỏ, mục 9).
- API: `GET /api/shop` (số dư, xu đã nhận tổng / hôm nay, món, đơn của mình), `POST /api/shop/buy {itemCode}`; admin: `GET /api/admin/orders`, `POST /api/admin/orders/:id/deliver`, `POST /api/admin/orders/:id/cancel` (chỉ đơn đang chờ, không thì 409). Migration 0019 (`shop_orders`, `attempts.coins`), 0021 (`assessments.coins`). Test: `apps/worker/test/shop.test.ts`.
