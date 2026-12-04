# Seed dữ liệu

## Từ vựng (`words`)

```
npm run db:migrate:local
npm run db:seed:local      # = build-words.mjs rồi nạp scripts/seed/out/words.sql vào D1 local
```

`build-words.mjs` tự tải dữ liệu vào `scripts/seed/.cache/` (không commit) và sinh `scripts/seed/out/words.sql` (không commit). Có thể chạy lại nhiều lần: dùng UPSERT theo `hanzi`, nghĩa VI đã duyệt (`vi_reviewed = 1`) được giữ nguyên.

- Cấp HSK: theo **đại cương HSK 3.0 sửa đổi 11/2025** (nhãn `newest-N` trong dataset), chỉ cấp 1–5. Cột `hsk_level_2021` lưu cấp theo chuẩn 2021 để tham khảo.
- Từ có nhiều cách đọc (vd 行, 长, 啊): chọn một cách đọc chính theo heuristic (bỏ tên riêng, nghĩa "họ"/"biến thể", lấy cách đọc nhiều nghĩa nhất). Các cách đọc còn lại nằm trong `alt_forms_json`. Heuristic có thể chọn sai (vd 长 ra *zhǎng* thay vì *cháng*), cần duyệt tay.

## Nguồn & giấy phép

| Dữ liệu | Nguồn | Giấy phép |
|---|---|---|
| Danh sách từ, cấp HSK, pinyin, nghĩa EN | [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (nghĩa EN lấy từ CC-CEDICT) | MIT; CC-CEDICT: CC BY-SA 4.0 |
| Nghĩa tiếng Việt | [CVDICT](https://github.com/ph0ngp/CVDICT) | CC BY-SA 4.0 |

CC BY-SA yêu cầu ghi nguồn: app cần có trang/khối "Nguồn dữ liệu" nêu CC-CEDICT (MDBG) và CVDICT.
