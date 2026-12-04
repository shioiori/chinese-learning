# Kế hoạch: Web học tiếng Trung HSK 1 → 5 (trọng tâm HSK 3)

> Trạng thái: **xong giai đoạn 1** (khung dự án chạy local; chưa deploy). Ngày lập: 2026-12-04. Cập nhật: 2026-12-04 (chỉ dùng HSK 3.0, khảo sát trình độ, lộ trình cá nhân hoá; dùng npm workspaces thay pnpm; giai đoạn 3: cấp HSK theo đại cương 11/2025, nghĩa VI từ CVDICT, ngữ pháp/Unit/placement tách sang giai đoạn 3b).
>
> **Đây là tài liệu gốc của dự án.** Mọi session làm việc đều phải đọc file này trước. Khi có quyết định mới thì cập nhật file này.

## 1. Mục tiêu & phạm vi

- Web app React, deploy trên Cloudflare.
- Nội dung HSK 1 → 5, **chỉ theo chuẩn HSK 3.0** (《国际中文教育中文水平等级标准》, 2021). Không hỗ trợ HSK 2.0.
- **Khảo sát trình độ một lần** khi bắt đầu (sau khi đăng ký) để xác định trình độ thực tế. Lộ trình được dựng từ kết quả này.
- **Lộ trình bám theo trình độ người dùng là chính.** HSK 3 là mục tiêu mặc định và có nội dung được đầu tư kỹ nhất, nhưng điểm xuất phát, tốc độ và mục tiêu đều cá nhân hoá.
- Có bài tập mỗi ngày, được sinh **theo tiến độ học**: từ mới + ôn lại kiến thức cũ (SRS) + luyện kỹ năng còn yếu.
- Bốn dạng bài: Flashcard SRS, trắc nghiệm, nghe (TTS), sắp xếp câu / ngữ pháp. Không bắt buộc ngày nào cũng đủ 4 dạng; hệ thống tự phân phối.
- Thông báo qua **Zalo OA**:
  - 20:00 (giờ VN) mà bài hôm nay chưa xong thì gửi nhắc nhở.
  - Làm xong bài thì gửi tóm tắt kết quả.
- Hiện chỉ có 1 người dùng, nhưng vẫn có đăng ký / đăng nhập đầy đủ. Có cờ để khoá đăng ký sau khi đã tạo tài khoản.

## 2. Kiến trúc tổng thể

```
┌─────────────────────────── Cloudflare ────────────────────────────┐
│                                                                    │
│  Worker "chinese-learning"  (1 Worker duy nhất)                    │
│   ├─ Static assets: React SPA (Vite build)                         │
│   ├─ /api/*   : Hono router (auth, lessons, exercises, progress)   │
│   ├─ /webhook/zalo : nhận sự kiện follow / tin nhắn từ Zalo OA     │
│   └─ scheduled(): Cron Triggers                                    │
│        • 17:00 UTC (00:00 VN) : sinh bài tập ngày mới              │
│        • 13:00 UTC (20:00 VN) : kiểm tra & nhắc bài chưa làm       │
│        • mỗi 12h              : refresh Zalo OA access token       │
│                                                                    │
│  D1 (SQLite) : users, sessions, từ vựng, ngữ pháp, tiến độ, SRS... │
│  KV          : Zalo token, cache nhẹ                               │
│  R2 (tuỳ chọn, giai đoạn sau) : file audio TTS đã sinh sẵn         │
└────────────────────────────────────────────────────────────────────┘
          │                                   │
          ▼                                   ▼
   Zalo OA OpenAPI                     LLM API (Claude Haiku hoặc
   (gửi tin tư vấn)                    Workers AI) sinh câu hỏi
```

Lý do dùng 1 Worker (static assets + API) thay vì Pages + Worker riêng: Cloudflare đang dồn Pages vào Workers, một Worker thì deploy một lệnh, dùng chung binding D1/KV, cron chạy cùng chỗ.

## 3. Tech stack

| Phần | Lựa chọn |
|---|---|
| Frontend | React 19 + Vite + TypeScript, React Router, TanStack Query, Tailwind CSS |
| Backend | Hono trên Cloudflare Workers |
| DB | Cloudflare D1 + Drizzle ORM (migration bằng drizzle-kit / wrangler) |
| Validation | Zod (dùng chung schema FE/BE) |
| Auth | Tự làm: mật khẩu băm PBKDF2 (WebCrypto), session cookie HttpOnly lưu trong D1 |
| SRS | `ts-fsrs` (thuật toán FSRS) |
| TTS | Giai đoạn 1: Web Speech API (`zh-CN`) trên trình duyệt. Giai đoạn sau: sinh sẵn bằng Workers AI (MeloTTS) và lưu R2 |
| AI sinh bài | Claude Haiku qua API (hoặc Workers AI để tiết kiệm). Chạy batch ban đêm, không gọi lúc người dùng đang làm bài |
| Test | Vitest (test Hono qua `app.request()` với env giả). Cân nhắc `@cloudflare/vitest-pool-workers` khi cần D1 thật trong test. Playwright cho vài luồng chính |
| Monorepo | **npm workspaces** (máy dev không có pnpm/corepack): `apps/web`, `apps/worker`, `packages/shared` |

## 4. Nguồn nội dung

### 4.1 Dataset mở (seed vào D1)
- **Từ vựng HSK 3.0**: repo `complete-hsk-vocabulary` (MIT). Cấp HSK theo **đại cương HSK 3.0 sửa đổi 11/2025** (áp dụng thi từ 07/2026). Cấp theo chuẩn 2021 lưu ở cột phụ `hsk_level_2021`. Chỉ import cấp 1–5. Script: `scripts/seed/build-words.mjs`.
- **Nghĩa / pinyin**: CC-CEDICT (CC BY-SA, phải ghi nguồn).
- **Nghĩa tiếng Việt**: lấy từ **CVDICT** (từ điển Trung–Việt định dạng CC-CEDICT, CC BY-SA 4.0, phải ghi nguồn), không dùng AI. Lưu cờ `vi_reviewed=false`; sửa dần khi học (seed lại không ghi đè nghĩa đã duyệt).
- **Ngữ pháp**: bảng điểm ngữ pháp cấp 1–5 trong chuẩn HSK 3.0. Mỗi điểm có cấu trúc, giải thích tiếng Việt và 2–3 ví dụ (AI sinh, mình duyệt).
- **Chữ Hán**: chuẩn 3.0 có thêm danh sách chữ Hán theo cấp. Seed vào để theo dõi, chưa làm bài luyện viết. Dataset hiện dùng không có danh sách này, cần tìm nguồn khác (giai đoạn 3b).

Quy mô từ vựng (đại cương 11/2025, đếm theo dataset đã seed; đại cương công bố tròn 300 / 500 / 1000 / 2000 / 3600):

| Cấp | Cộng dồn | Từ mới của cấp |
|---|---|---|
| 1 | 294 | 294 |
| 2 | 491 | 197 |
| **3** | **978** | **487** |
| 4 | 1950 | 972 |
| 5 | 3497 | 1547 |

### 4.2 Bám giáo trình
- Mỗi cấp được chia thành **Unit theo chủ đề + điểm ngữ pháp** của chuẩn HSK 3.0. HSK 3 có nhiều Unit nhất và được làm kỹ nhất. Làm cùng ngữ pháp ở giai đoạn 3b.
- **Lưu ý bản quyền**: chỉ bám *chủ đề, danh sách từ và ngữ pháp* của chuẩn và giáo trình. Không chép bài khoá, hội thoại hay bài tập trong sách. Câu ví dụ và bài tập đều do AI sinh.

### 4.3 AI sinh bài tập
- Input: danh sách từ / ngữ pháp mục tiêu + **danh sách từ người học đã biết** (để câu chỉ dùng từ đã học, đúng kiểu i+1).
- Output JSON theo schema Zod, có validate: đáp án nằm trong lựa chọn, câu chỉ chứa từ thuộc cấp cho phép (tách từ và đối chiếu từ điển), không trùng câu cũ.
- Sinh **ngân hàng câu hỏi** (`question_bank`) theo batch ban đêm, tái sử dụng được. Câu bị người học báo lỗi thì đánh dấu loại bỏ.

## 5. Khảo sát trình độ (onboarding, làm 1 lần)

Bắt buộc làm ngay sau khi đăng ký, trước khi có bài tập hằng ngày. Có thể tạm dừng và làm tiếp. Không làm lại; về sau trình độ được hiệu chỉnh tự động (xem 6.3).

### 5.1 Phần A: hỏi đáp (khoảng 2 phút)
- Đã học tiếng Trung bao lâu, học ở đâu (tự học, trung tâm, đại học...).
- Tự đánh giá cấp HSK hiện tại (chưa biết gì, HSK 1 ... HSK 5) và có chứng chỉ chưa.
- **Mục tiêu**: cấp HSK muốn đạt (mặc định HSK 3) và **ngày dự thi** (nếu có).
- Thời gian học mỗi ngày (10 / 20 / 30 / 45 phút).
- Kỹ năng tự thấy yếu nhất (nghe / từ vựng / ngữ pháp / đọc).

Nếu chọn "chưa biết gì" thì bỏ qua phần B và bắt đầu từ HSK 1.

### 5.2 Phần B: bài kiểm tra thích ứng (khoảng 10–15 phút, 30–40 câu)
- Bắt đầu ở cấp người dùng tự đánh giá. Trả lời đúng thì lên cấp, sai thì xuống cấp (adaptive, kiểu bậc thang), trong phạm vi HSK 1–5.
- Trộn đủ 4 nhóm: **từ vựng** (chữ ↔ nghĩa), **nghe** (TTS), **ngữ pháp / sắp xếp câu**, **đọc hiểu câu ngắn**.
- Câu hỏi lấy từ một **bộ đề placement cố định**, duyệt kỹ trước. Không sinh AI tại chỗ, để kết quả ổn định.
- Từ vựng được kiểm tra theo **mẫu ngẫu nhiên có phân tầng** theo cấp và tần suất. Tỉ lệ đúng trên mẫu dùng để ước tính số từ đã biết ở từng cấp.

### 5.3 Kết quả
- **Trình độ theo từng kỹ năng** (vd từ vựng HSK 3, nghe HSK 2, ngữ pháp HSK 2), và **trình độ tổng** là mức thấp nhất mà kỹ năng chính đạt được.
- Từ trả lời đúng: đánh dấu `known`, đưa vào SRS với độ ổn định cao. Các từ cùng cấp nhưng tần suất cao hơn cũng được đánh dấu `probably_known` và kiểm tra lại nhanh trong vài tuần đầu.
- Màn hình kết quả hiện trình độ, điểm mạnh / yếu và **lộ trình đề xuất**. Người dùng có thể chỉnh mục tiêu hoặc tốc độ trước khi xác nhận.

## 6. Lộ trình học cá nhân hoá

### 6.1 Dựng lộ trình
- **Điểm xuất phát** = kết quả khảo sát (cấp và Unit đầu tiên còn hổng). Không bắt người dùng học lại phần đã biết.
- **Đích** = mục tiêu người dùng chọn (mặc định HSK 3).
- **Tốc độ** (số từ mới / ngày) = (số từ còn thiếu đến đích) / (số ngày còn lại đến ngày thi). Giá trị này bị giới hạn theo thời gian học mỗi ngày. Nếu không có ngày thi thì dùng tốc độ mặc định theo thời gian học (vd 20 phút ≈ 8–10 từ mới/ngày).
- Nếu tốc độ cần thiết vượt quá khả năng thì cảnh báo, đề xuất lùi ngày thi hoặc tăng thời gian học.
- **Lấp lỗ hổng trước**: những phần cấp dưới mà khảo sát cho thấy còn hổng (vd ngữ pháp HSK 2) được chèn vào trước hoặc xen kẽ với Unit của cấp hiện tại.
- **Kỹ năng yếu** (từ khảo sát + phần tự đánh giá) được tăng trọng số trong bài tập hằng ngày.

### 6.2 Cấu trúc theo cấp
- Mỗi Unit kết thúc bằng một bài kiểm tra Unit.
- Mỗi 4 Unit có một **đề thi thử rút gọn** của cấp đang học (nghe, đọc, sắp xếp câu).
- Xong cấp hiện tại thì tự chuyển sang cấp kế tiếp, cho đến khi đạt đích. Với HSK 3 (mặc định): 487 từ mới (cộng dồn 978), ở tốc độ 8–10 từ/ngày thì mất khoảng **1,5–2 tháng**; học từ đầu (978 từ) khoảng 3–4 tháng.

### 6.3 Hiệu chỉnh liên tục
- Hằng tuần, hệ thống xem lại độ chính xác và số review tồn đọng rồi **tự điều chỉnh tốc độ** (tăng hoặc giảm từ mới / ngày).
- Bài kiểm tra Unit hoặc đề thi thử đạt điểm rất cao: đề xuất **nhảy cóc** qua phần tiếp theo. Điểm thấp: chèn thêm Unit ôn tập.
- Người dùng chỉnh được mục tiêu, ngày thi và thời gian học trong Cài đặt. Khi đó lộ trình được dựng lại.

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
- **Ranh giới ngày** tính theo `Asia/Ho_Chi_Minh`.

## 8. Theo dõi tiến độ (Dashboard)

- Streak, lịch dạng heatmap (ngày nào đã hoàn thành).
- Trình độ hiện tại theo từng kỹ năng (so với kết quả khảo sát ban đầu).
- Tiến độ theo cấp: số từ đã học / thành thạo trên tổng từ của HSK 1–5 (chuẩn 3.0).
- Tiến độ lộ trình: Unit hiện tại, % đến mục tiêu, **ước tính ngày đạt mục tiêu** so với ngày thi (sớm / đúng / trễ hạn).
- Độ chính xác theo dạng bài (nghe, đọc, ngữ pháp) trong 7 và 30 ngày.
- Dự báo số review ngày mai.
- Lịch sử điểm đề thi thử.

## 9. Thông báo Zalo OA

### 9.1 Liên kết tài khoản
Zalo OA API **không gửi được tới số điện thoại**. Nó gửi tới `user_id` của người đã follow OA. Vì vậy:
1. Đăng ký web vẫn lưu số điện thoại (để hiển thị và phòng khi sau này chuyển sang ZNS).
2. Trang Cài đặt hiện mã liên kết, vd `LK-482913`, hết hạn sau 10 phút.
3. Người dùng follow OA và nhắn mã đó vào OA.
4. Webhook `/webhook/zalo` nhận tin, khớp mã, lưu `zalo_user_id` vào user. Webhook phải xác thực chữ ký (MAC) từ Zalo.

### 9.2 Sự kiện gửi tin
| Sự kiện | Khi nào | Nội dung |
|---|---|---|
| Nhắc bài | Cron 20:00 VN, nếu `daily_session.status != completed` | "Hôm nay bạn còn X câu chưa làm" + link |
| Hoàn thành | Ngay khi hoàn tất session (gọi trong `ctx.waitUntil`) | Điểm, số từ mới, streak, review ngày mai |

- Bảng `notification_log` có khoá unique `(user_id, date, type)` để không gửi trùng khi cron chạy lại.
- Access token OA được lưu trong KV; cron refresh mỗi 12h. Refresh token chỉ dùng được một lần nên phải lưu lại token mới ngay.
- Thiết kế interface `Notifier` để sau này thêm Telegram hoặc email làm kênh dự phòng mà không sửa logic.

### 9.3 ⚠️ Rủi ro chính sách Zalo (cần xác minh trước khi code phần này)
- **Khung tương tác**: theo tài liệu bên thứ ba, tin Tư vấn qua API chỉ gửi miễn phí trong khoảng **48 giờ** kể từ lần cuối người dùng tương tác với OA. Ngoài khung thì tính phí hoặc bị giới hạn. Nếu bạn không nhắn gì vào OA vài ngày, tin nhắc 20:00 có thể **không gửi được**.
  - Cách giảm thiểu: tin nhắn có nút trả lời nhanh (vd "👍 Đã nhận") để mỗi lần bấm là một lần tương tác.
- **Gói OA**: một số nguồn cho biết OpenAPI chỉ mở từ **gói trả phí** (khoảng 1–2,5 triệu đồng/năm). Các nguồn mâu thuẫn nhau, cần kiểm tra trên trang chính thức Zalo for Developers / OA Manager.
- Nếu chi phí hoặc giới hạn không chấp nhận được: dùng **Telegram bot** (miễn phí, không giới hạn khung) làm kênh chính, giữ Zalo làm tuỳ chọn.

## 10. Xác thực

- Đăng ký bằng email hoặc số điện thoại, mật khẩu, tên hiển thị.
- Mật khẩu băm PBKDF2-SHA256 (≥100k vòng, salt riêng), dùng WebCrypto nên không cần thư viện native.
- Session: token ngẫu nhiên, lưu **hash** trong D1, cookie `HttpOnly; Secure; SameSite=Lax`, hạn 30 ngày, tự gia hạn.
- Rate limit đăng nhập (đếm trong KV theo IP và tài khoản).
- Biến môi trường `ALLOW_SIGNUP=false` để khoá đăng ký khi đã có tài khoản.
- Đổi mật khẩu trong Cài đặt. Quên mật khẩu: giai đoạn đầu reset bằng lệnh `wrangler d1`, chưa cần email.

## 11. Schema D1 (phác thảo)

```
users(id, email, phone, display_name, password_hash, password_salt,
      daily_new_quota, daily_minutes,
      zalo_user_id, timezone, created_at)
sessions(id, user_id, token_hash, expires_at)
zalo_link_codes(code, user_id, expires_at)

words(id, hanzi UNIQUE, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi,
      vi_reviewed, pos, hsk_level, hsk_level_2021, frequency, alt_forms_json)   -- đã có (giai đoạn 3)
grammar_points(id, code, title, structure, explanation_vi, hsk_level)
units(id, level, order_no, title, topic)
unit_items(unit_id, item_type('word'|'grammar'), item_id, order_no)
examples(id, item_type, item_id, zh, pinyin, vi, source('ai'|'manual'))

question_bank(id, type('mcq'|'listening'|'reorder'|...), payload_json,
              target_item_type, target_item_id, level, quality_flag, created_at)

srs_cards(id, user_id, item_type, item_id, skill('recog'|'listen'|'recall'|'grammar'),
          fsrs_state_json, due_at, last_review_at)
user_items(user_id, item_type, item_id, status('new'|'learning'|'known'|'mastered'))
-- Khảo sát & lộ trình
onboarding_surveys(id, user_id, answers_json, completed_at)          -- phần A
placement_questions(id, level, skill, payload_json, difficulty)      -- bộ đề cố định
placement_attempts(id, user_id, question_id, correct, time_ms, created_at)
placement_results(user_id, overall_level, skill_levels_json,
                  est_known_words_json, completed_at)
learning_paths(id, user_id, start_level, target_level, target_date,
               daily_new_quota, daily_minutes, path_json, version, created_at)
user_progress(user_id, current_path_id, current_unit_id, placement_done)

daily_sessions(id, user_id, date, status('pending'|'in_progress'|'completed'),
               plan_json, score, started_at, completed_at)
attempts(id, user_id, session_id, question_id, srs_card_id, correct, answer_json,
         time_ms, created_at)
mock_tests(id, user_id, level, score_json, taken_at)

notification_log(id, user_id, date, type('reminder'|'completed'), channel,
                 status, error, sent_at)  UNIQUE(user_id, date, type)
```

## 12. Cấu trúc thư mục

```
chinese-learning/
├─ apps/
│  ├─ web/                 # React SPA
│  │  └─ src/
│  │     ├─ pages/         # Login, Register, Onboarding, Placement, Dashboard, Today, Learn, Review, Progress, Settings, MockTest
│  │     ├─ features/      # exercises/{flashcard,mcq,listening,reorder}, progress, auth
│  │     ├─ components/
│  │     └─ lib/           # api client, tts, pinyin utils
│  └─ worker/              # Cloudflare Worker (Hono)
│     ├─ src/
│     │  ├─ routes/        # auth, today, attempts, progress, settings, webhook-zalo
│     │  ├─ services/      # placement, path-builder, session-planner, srs, question-gen, notifier/{zalo,telegram}
│     │  ├─ cron/          # generate-daily, evening-reminder, refresh-zalo-token
│     │  └─ db/            # drizzle schema
│     ├─ migrations/
│     └─ wrangler.jsonc
├─ packages/shared/        # Zod schemas, types, hằng số
├─ scripts/seed/           # import dataset HSK 3.0, CC-CEDICT, sinh nghĩa VI, bộ đề placement
├─ .gitignore              # gồm .claude/, .dev.vars
├─ CLAUDE.md               # trỏ tới PLAN.md cho mọi session
└─ PLAN.md
```

Secrets (`ZALO_APP_SECRET`, `ZALO_OA_REFRESH_TOKEN`, `ANTHROPIC_API_KEY`...) để trong `wrangler secret` và `.dev.vars` (local, không commit).

## 13. Các giai đoạn triển khai

| # | Giai đoạn | Kết quả | Ước lượng |
|---|---|---|---|
| 0 | **Xác minh Zalo OA**: tạo OA, kiểm tra gói, quyền API, khung 48h | Quyết định Zalo hay Telegram làm kênh chính | 0,5 ngày |
| 1 | Khung dự án: monorepo, Vite + Hono + D1 + Drizzle, deploy "hello" lên Cloudflare | URL chạy được, CI deploy | 1 ngày |
| 2 | Auth: đăng ký, đăng nhập, đăng xuất, session, khoá đăng ký | Đăng nhập được trên production | 1–2 ngày |
| 3 | Seed từ vựng HSK 3.0 cấp 1–5 (đại cương 11/2025) + nghĩa EN (CC-CEDICT) + nghĩa VI (CVDICT) | Bảng `words` có 3497 từ | 1 ngày |
| 3b | Ngữ pháp cấp 1–5, Unit theo chủ đề, danh sách chữ Hán; soạn **bộ đề placement** | D1 có đủ dữ liệu cho onboarding | 2–3 ngày |
| 4 | Component 4 dạng bài (flashcard, trắc nghiệm, nghe TTS, sắp xếp câu) + FSRS + attempts | Làm được từng dạng bài | 3 ngày |
| 5 | **Onboarding**: khảo sát phần A + bài kiểm tra thích ứng phần B + màn kết quả + **path builder** | Có lộ trình cá nhân sau khi đăng ký | 3 ngày |
| 6 | Session planner theo lộ trình + trang "Hôm nay" + cron 00:00 | Có bài tập mỗi ngày | 2 ngày |
| 7 | AI sinh question bank (batch ban đêm) + validate | Bài tập đa dạng, không lặp | 2 ngày |
| 8 | Dashboard tiến độ + hiệu chỉnh lộ trình hằng tuần | Theo dõi tiến độ đầy đủ | 2 ngày |
| 9 | Thông báo: liên kết Zalo, webhook, cron 20:00, tin hoàn thành, refresh token | Nhận tin nhắn Zalo thật | 2 ngày |
| 10 | Bài kiểm tra Unit, đề thi thử, PWA (cài lên điện thoại), audio R2 | Hoàn thiện | 3 ngày |

Tổng: khoảng **4–5 tuần** làm part-time. Giai đoạn 0 nên làm trước vì nó quyết định thiết kế phần thông báo.

## 14. Chi phí dự kiến

- Cloudflare Workers / D1 / KV: **miễn phí** ở quy mô 1 người dùng.
- LLM sinh bài: batch ban đêm bằng model nhỏ, ước tính **dưới 1–2 USD/tháng**. Dùng Workers AI thì gần như miễn phí, nhưng chất lượng tiếng Trung cần thử.
- Zalo OA: **0đ đến vài triệu đồng/năm**, tuỳ kết quả giai đoạn 0.

## 15. Câu hỏi còn mở

1. Kênh thông báo chính: Zalo OA (có thể tốn phí, giới hạn 48h) hay Telegram? Chờ kết quả giai đoạn 0.
2. Đã có tên miền riêng chưa, hay dùng `*.workers.dev`?
3. LLM: Claude API (cần API key) hay Workers AI?
4. Có cần luyện viết chữ Hán (stroke order, vd `hanzi-writer`) không? Hiện chưa nằm trong phạm vi.
