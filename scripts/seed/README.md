# Seed dữ liệu

## Từ vựng (`words`)

```
npm run db:migrate:local
npm run db:seed:local      # = build-words.mjs rồi nạp scripts/seed/out/words.sql vào D1 local
```

`build-words.mjs` tự tải dữ liệu vào `scripts/seed/.cache/` (không commit) và sinh `scripts/seed/out/words.sql` (không commit). Có thể chạy lại nhiều lần: dùng UPSERT theo `hanzi`, nghĩa VI đã duyệt (`vi_reviewed = 1`) được giữ nguyên.

- Cấp HSK: theo **đại cương HSK 3.0 sửa đổi 11/2025** (nhãn `newest-N` trong dataset), chỉ cấp 1–6. Cột `hsk_level_2021` lưu cấp theo chuẩn 2021 để tham khảo.
- Từ có nhiều cách đọc (vd 行, 长, 啊): cách đọc chính = pinyin trong **đại cương từ vựng 11/2025** ở đúng cấp của từ (vd 长 cấp 2 → *cháng*); pinyin và thanh điệu lưu theo đại cương (kể cả biến điệu 一 / 不). Nhiều mục cùng cấp (vd 系 *jì / xì*) thì ưu tiên cách đọc có nhiều nghĩa nhất. Từ dataset không khớp đại cương được sửa tay trong `OVERRIDES`. Các cách đọc còn lại nằm trong `alt_forms_json`. `--report` in danh sách từ đổi cách đọc / chỉnh thanh điệu.
- Nghĩa VI: bỏ nghĩa "họ [X]", thay "biến thể (cũ / sai) của X" bằng nghĩa của X, bỏ chú thích "(biến thể của X)". Từ vừa có mục thường vừa có mục tên riêng (pinyin viết hoa, vd 和平 [He2 ping2] "Quận Heping…") thì nghĩa thường đứng trước, của mục tên riêng chỉ giữ nghĩa ngắn ≤ 2 tiếng (vd 网络 "Internet", 西 "phương Tây").
- Âm Hán Việt (`hanviet`, vd "học tập"): tra từng chữ theo chữ phồn thể + pinyin của cách đọc chính; không có dòng khớp pinyin thì lấy dòng `*`, rồi cùng âm khác thanh, rồi cách đọc đầu tiên.

## Nội dung giai đoạn 3b (ngữ pháp, Unit, chữ Hán, placement)

```
npm run seed:check         # chỉ kiểm tra JSON, không sinh SQL
npm run db:seed:local      # build-words + build-content, rồi nạp words.sql → content.sql
```

Nội dung soạn tay (Claude soạn, người dùng duyệt) nằm trong `scripts/seed/content/`, mỗi cấp 3 file:

| File | Nội dung |
|---|---|
| `grammar-hsk{L}.json` | điểm ngữ pháp `G{L}-001…`: tiêu đề, cấu trúc, giải thích VI, 2–3 câu ví dụ (zh / pinyin / vi) |
| `units-hsk{L}.json` | Unit `U{L}-01…` theo chủ đề: danh sách từ mới của cấp + mã điểm ngữ pháp. Mỗi từ / điểm ngữ pháp thuộc đúng 1 Unit |
| `placement-hsk{L}.json` | bộ đề placement `P{L}-{V\|L\|G\|R}-01…` (từ vựng, nghe, ngữ pháp, đọc), trắc nghiệm hoặc sắp xếp câu |

`build-content.mjs` kiểm tra rồi sinh `scripts/seed/out/content.sql`:
- Câu tiếng Trung được tách từ (max-match) và đối chiếu từ điển: từ trên cấp cho phép là **warning** (`--verbose` để xem hết), lỗi cấu trúc là **error** và chặn sinh SQL. `--level N` chỉ kiểm tra một cấp.
- **Danh sách chữ Hán theo cấp được suy ra từ từ vựng** (cấp của chữ = cấp thấp nhất của từ chứa nó), vì dataset không có danh sách chữ Hán chính thức của chuẩn 3.0.
- Phải nạp `words.sql` trước `content.sql` (unit_items tra id từ theo `hanzi`). Chạy lại được: UPSERT theo `code`, ví dụ ngữ pháp nguồn `ai` và `unit_items` được dựng lại.
- Nạp `content.sql` buộc lộ trình mới nhất của mỗi người dựng lại (bỏ `fullTo`), vì nội dung bài có thể đã đổi.
- Bài bị xoá khỏi file `units-hsk{L}.json` mà còn bài kiểm tra / Unit ôn tập trỏ tới thì nạp sẽ lỗi khoá ngoại: phải có migration xử lý dữ liệu người học trước (vd `apps/worker/migrations/0016_resplit_units.sql` khi chia lại bài theo sách 2026-12-06). Thứ tự trên production: `npm run db:migrate:remote` (trong `apps/worker`) → nạp `words.sql` → nạp `content.sql` → deploy.

## Nguồn & giấy phép

| Dữ liệu | Nguồn | Giấy phép |
|---|---|---|
| Danh sách từ, cấp HSK, pinyin, nghĩa EN | [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (nghĩa EN lấy từ CC-CEDICT) | MIT; CC-CEDICT: CC BY-SA 4.0 |
| Nghĩa tiếng Việt | [CVDICT](https://github.com/ph0ngp/CVDICT) | CC BY-SA 4.0 |
| Pinyin đại cương HSK 3.0 bản 11/2025 (chọn cách đọc chính) | [krmanik/HSK-3.0](https://github.com/krmanik/HSK-3.0) (`Scripts and data/新版HSK考试大纲-词汇_cleaned.txt`) | CC BY-SA 4.0 |
| Âm Hán Việt | [hanviet-pinyin-wordlist](https://github.com/ph0ngp/hanviet-pinyin-wordlist) | MIT |

CC BY-SA yêu cầu ghi nguồn: app cần có trang/khối "Nguồn dữ liệu" nêu CC-CEDICT (MDBG) và CVDICT.
