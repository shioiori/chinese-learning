# Chia lại bài theo sách (bước 5)

> **Đã duyệt và đã làm** (2026-12-06): HSK 1–3 chia lại theo bảng mục 3, HSK 5–6 sắp lại theo mục 4, HSK 4 giữ; điểm ngữ pháp ở mục 5 **đã thêm**. Danh sách từ từng bài nằm trong `scripts/seed/content/units-hsk{L}.json`.

## 1. Nguồn sách và mức tin cậy

| Cấp | Sách | Có gì | Tin cậy |
|---|---|---|---|
| HSK 1 | New HSK Course 1 (FLTRP, 01/2026), 15 bài, 40 điểm ngữ pháp | tên bài (nhà sách); ngữ pháp từng bài từ một trang sao chép sách, không chính thức | tên bài: cao; ngữ pháp: trung bình |
| HSK 2 | New HSK Course 2 (03/2026), 15 bài, 45 điểm | tên bài + ngữ pháp từng bài từ ảnh mục lục chính thức | cao |
| HSK 3 | New HSK Course 3 (03/2026), 18 bài, 63 điểm | tên bài + ngữ pháp từng bài từ ảnh mục lục chính thức | cao |
| HSK 4 | New HSK Course 4A + 4B (09–10/2026), 20 bài | chỉ thấy 6 bài của 4A (1–3, 8–10); 4B không có mục lục | thiếu |
| HSK 5, 6 | chưa có sách mới → tham chiếu 《HSK标准教程》5, 6 cũ (HSK 2.0) | xem mục 4 | — |

Sách **không** có cột chủ đề riêng: chủ đề dưới đây suy ra từ tên bài. Danh sách từ từng bài chỉ có ở trang sao chép sách, nên **không dùng**; từ được xếp theo chủ đề của bài và theo điểm ngữ pháp.

## 2. Đánh giá: giữ hay đổi

- **HSK 1 → đổi** (11 bài → 15 bài). Chủ đề gần giống, nhưng sách tách nhỏ hơn và thứ tự khác: sách học số đếm rải ở bài gia đình / ngày tháng / số điện thoại (mình có riêng bài "Số đếm" ở vị trí 2); 想 / 要, 会, 能, 可以 rải ở bài 5, 6, 8, 13 (mình gộp vào 2 bài); 了 ở bài 12, 14 (mình đặt ngay bài 4).
- **HSK 2 → đổi** (9 bài → 15 bài). Lệch nhiều nhất: bài "Mua sắm và màu sắc" của mình gom 13 điểm ngữ pháp, gồm mọi kiểu so sánh, còn sách rải so sánh qua bài 8, 9, 12, 13; bài "Ra vào, lên xuống" gom hết bổ ngữ xu hướng, còn sách tách ra bài 5 và 14.
- **HSK 3 → đổi** (20 bài → 18 bài). Chủ đề khá gần (sân bay, nhà hàng, khách sạn, quần áo, bệnh viện, thể thao, thư viện, thời tiết…), nhưng ngữ pháp lệch: câu chữ 把 của mình nằm ở bài "Nhà cửa" (bài 5), sách học 把 ở bài 10–13; câu bị động 被 của mình ở "Thể thao", sách ở "Thư viện" (bài 14).
- **HSK 4 → giữ** 23 bài hiện tại: chỉ có mục lục 6/20 bài, không đủ để đối chiếu. Có mục lục 4B thì làm sau.
- **HSK 5, 6 → giữ bài**, chỉ chỉnh thứ tự / tên chủ đề cho gần sách cũ (mục 4).

## 3. Bảng đối chiếu HSK 1–3

Mỗi bài mới mang mã `U{cấp}-{số bài sách}`. Cột "Điểm ngữ pháp của mình" là các điểm trong `grammar-hsk{L}.json` (giữ nguyên nội dung, chỉ đổi bài chứa nó); *(từ U…)* = điểm chuyển từ bài cũ khác sang. Mọi điểm ngữ pháp đều có chỗ, mỗi điểm đúng một bài. Từ vựng (296 / 198 / 487 từ) chia theo chủ đề bài, trung bình khoảng 20 / 13 / 27 từ một bài.

### HSK 1: 11 bài hiện tại → 15 bài theo sách

| Bài mới | Chủ đề (theo tên bài sách) | Ngữ pháp trong sách | Điểm ngữ pháp của mình gắn vào | Lấy từ chủ yếu từ bài cũ |
|---|---|---|---|---|
| U1-01 | Chào hỏi (AI小语，你好！) | không có (chỉ ghi chú 您) | G1-001 Đại từ nhân xưng<br>G1-048 Câu giao tiếp cố định | U1-01 Chào hỏi và giới thiệu |
| U1-02 | Tên gọi (我叫李文) | trật tự câu cơ bản; họ + tên | G1-018 Phủ định với 不<br>G1-005 Hỏi người và vật: 谁 / 什么 *(từ U1-03)* | U1-01 Chào hỏi và giới thiệu |
| U1-03 | Quốc tịch (我是中国人) | 是字句; 的; câu hỏi 吗 | G1-034 Câu chữ 是<br>G1-029 Trợ từ kết cấu 的<br>G1-030 Trợ từ ngữ khí 吗<br>G1-006 Hỏi nơi chốn và lựa chọn: 哪 / 哪儿 / 哪里 / 哪些 *(từ U1-06)*<br>G1-002 Đại từ chỉ thị 这 / 那 | U1-01 Chào hỏi và giới thiệu, U1-03 Gia đình |
| U1-04 | Gia đình (我有两个孩子) | 有字句(1); 呢(1); số + lượng từ + danh từ | G1-035 Câu chữ 有 chỉ sở hữu<br>G1-031 Trợ từ ngữ khí 呢 *(từ U1-01)*<br>G1-012 Lượng từ thường gặp: 个 / 本 / 件 / 口 / 块 / 岁<br>G1-009 Số đếm 零 – 千<br>G1-010 Phân biệt 二 và 两<br>G1-028 Liên từ 和 | U1-03 Gia đình, U1-02 Số đếm và tuổi |
| U1-05 | Ngày tháng (今天我休息) | cách nói thời gian(1); câu vị ngữ danh từ; 会 | G1-014 Cách nói thời gian: năm, tháng, ngày, thứ<br>G1-039 Câu vị ngữ danh từ<br>G1-025 Biết, có thể: 会 / 能 / 可以 *(từ U1-07)* | U1-04 Thời gian, U1-02 Số đếm và tuổi |
| U1-06 | Số điện thoại, mong muốn (你的手机号是多少？) | 想; câu liên động(1); 怎么 | G1-024 Muốn: 想 / 要<br>G1-045 Câu liên động: 去 / 来 + nơi chốn + làm gì *(từ U1-09)*<br>G1-008 Hỏi cách thức và tình trạng: 怎么 / 怎么样 *(từ U1-09)*<br>G1-007 Hỏi số lượng: 几 / 多少 | U1-02 Số đếm và tuổi, U1-05 Ăn uống, U1-11 Sinh hoạt và sở thích |
| U1-07 | Lịch sinh hoạt (我晚上六点半下班) | cách nói thời gian(2); 吧(1); vị trí trạng ngữ; 呢(2) | G1-015 Cách nói giờ: 点 / 分 / 半<br>G1-032 Trợ từ ngữ khí 吧 *(từ U1-05)*<br>G1-040 Câu vị ngữ động từ và vị trí trạng ngữ thời gian | U1-04 Thời gian, U1-11 Sinh hoạt và sở thích |
| U1-08 | Nơi làm việc (我爸爸也在医院工作) | từ phương vị; giới từ 在; 能 | G1-013 Danh từ phương vị 上 / 下 / 里 / 外 / 前 / 后 / 边<br>G1-026 Giới từ 在 chỉ nơi chốn<br>G1-037 Câu chỉ vị trí: người / vật + 在 + nơi chốn<br>G1-003 Đại từ chỉ nơi chốn 这儿 / 那儿 / 这里 / 那里 / 这边 / 那边<br>G1-020 Phó từ 也 / 都 *(từ U1-03)* | U1-08 Nơi chốn và công việc |
| U1-09 | Học ở đâu, khi nào (我明天上午在学校学习) | câu tồn tại(1); thứ tự trạng ngữ thời gian + nơi chốn; số thứ tự 第 | G1-036 Câu tồn tại: nơi chốn + 有 + người / vật<br>G1-011 Số thứ tự với 第 *(từ U1-02)* | U1-07 Trường học, U1-08 Nơi chốn và công việc |
| U1-10 | Mua sắm (这儿的苹果真便宜！) | nói số tiền; câu vị ngữ tính từ; 怎么样 | G1-016 Cách nói tiền: 块 / 元 / 毛 / 分<br>G1-038 Câu vị ngữ tính từ<br>G1-017 Phó từ chỉ mức độ 很 / 太 / 非常 / 真<br>G1-021 Phó từ 只<br>G1-004 Đại từ chỉ số nhiều 这些 / 那些 / 一些 / 有些 *(từ U1-03)* | U1-06 Mua sắm, U1-05 Ăn uống |
| U1-11 | Việc học (我读大学呢) | câu hỏi chính phản; 在 / 正在; 要 | G1-041 Câu hỏi chính phản *(từ U1-06)*<br>G1-023 Hành động đang diễn ra: 在 / 正在 … (呢) *(từ U1-11)* | U1-07 Trường học |
| U1-12 | Thời tiết (昨天下雪了) | câu không chủ ngữ; 了(1); 太……了 | G1-033 Trợ từ 了 (đã xảy ra / thay đổi) *(từ U1-04)*<br>G1-044 Câu cảm thán: 太 … 了 / 真 …<br>G1-046 有点儿 và 一点儿 | U1-10 Thời tiết và quần áo |
| U1-13 | Ở quán đồ uống (请给我一杯茶) | 可以; V + 一下; câu hai tân ngữ(1) | G1-027 Giới từ 给 *(từ U1-11)*<br>G1-042 Câu hỏi dùng 好吗 / 可以吗 / 对吗 *(từ U1-07)*<br>G1-043 Câu cầu khiến: 请 … / 不要 … *(từ U1-07)* | U1-05 Ăn uống |
| U1-14 | Giải trí (我看了一个电影) | 了(2); từ ly hợp(1); 都 | G1-019 Phủ định với 没(有) *(từ U1-09)*<br>G1-047 … 的时候 *(từ U1-04)* | U1-11 Sinh hoạt và sở thích |
| U1-15 | Đi xa, sân bay (大兴机场见！) | câu ghép ngang hàng ……，还 / 也…… | G1-022 Phó từ 再 / 还 *(từ U1-07)* | U1-09 Đi lại |

### HSK 2: 9 bài hiện tại → 15 bài theo sách

| Bài mới | Chủ đề (theo tên bài sách) | Ngữ pháp trong sách | Điểm ngữ pháp của mình gắn vào | Lấy từ chủ yếu từ bài cũ |
|---|---|---|---|---|
| U2-01 | Mời đi ăn (她请我们吃了北京烤鸭) | 吧(2); câu 是……的; câu kiêm ngữ | G2-010 吧 trong câu hỏi phỏng đoán<br>G2-076 Câu nhấn mạnh 是……的 *(từ U2-09)*<br>G2-016 Câu kiêm ngữ với 让 *(từ U2-02)*<br>G2-001 Hỏi và nói họ với 姓<br>G2-003 Lượng từ 位 (kính trọng) | U2-01 Gia đình và giới thiệu bản thân, U2-08 Du lịch và ăn uống |
| U2-02 | Đi taxi, đường đi (还是打车去北大吧) | 还是……吧; 多 chỉ số ước lượng; cụm động từ làm định ngữ | G2-073 还是 (vẫn; tốt hơn là) *(từ U2-08)*<br>G2-031 Số ước lượng với 多 *(từ U2-03)*<br>G2-040 Hỏi cách thức với 怎么 + V<br>G2-036 从……到……<br>G2-038 Giới từ 往 (về phía)<br>G2-039 Giới từ 跟 (cùng, với)<br>G2-045 Từ chỉ phương vị | U2-04 Đi lại và hỏi đường |
| U2-03 | Kế hoạch du lịch (我想去西安旅游) | bổ ngữ kết quả; lặp động từ(1)(2) | G2-054 Bổ ngữ kết quả 完<br>G2-055 Bổ ngữ kết quả 懂 / 见<br>G2-056 Bổ ngữ kết quả 错 / 对 / 好<br>G2-078 Bổ ngữ kết quả 坏<br>G2-034 Lặp lại động từ *(từ U2-03)* | U2-08 Du lịch và ăn uống, U2-06 Trường học và thi cử |
| U2-04 | Quần áo, màu sắc (你穿红色的很好看) | 过; 因为……所以……; cụm chữ 的 | G2-066 Trợ từ 过: kinh nghiệm *(từ U2-07)*<br>G2-012 因为……所以……<br>G2-029 Lượng từ 条<br>G2-013 Hỏi lý do với 为什么<br>G2-044 Tính từ + 一点儿 (yêu cầu) *(từ U2-04)* | U2-03 Mua sắm và màu sắc, U2-02 Sức khoẻ và cơ thể |
| U2-05 | Thăm nhà bạn (第一次去中国朋友家) | bổ ngữ xu hướng đơn(1)(2); 都……了 | G2-042 Bổ ngữ xu hướng đơn: 来 / 去 (回来, 回去)<br>G2-079 出 + nơi chốn (出国, 出门) *(từ U2-08)*<br>G2-052 Lượng từ 间 (gian phòng)<br>G2-008 这样 / 那样<br>G2-011 Hỏi tình trạng với 怎么了 *(từ U2-02)*<br>G2-015 Câu cấm đoán với 别 *(từ U2-02)* | U2-05 Ra vào, lên xuống, U2-01 Gia đình và giới thiệu bản thân |
| U2-06 | Sinh nhật (小雪，生日快乐！) | lặp tính từ; 什么的; trợ từ 地 | G2-083 Trợ từ kết cấu 地<br>G2-005 Trợ từ ngữ khí 啊<br>G2-002 Đại từ phản thân 自己<br>G2-009 从小 (từ nhỏ)<br>G2-017 希望 (hi vọng, mong) *(từ U2-02)* | U2-09 Thời gian, thời tiết và cảm xúc, U2-01 Gia đình và giới thiệu bản thân |
| U2-07 | Thể thao (他篮球打得很好) | 一……就……; bổ ngữ trạng thái(1)(2) | G2-072 一……就…… *(từ U2-09)*<br>G2-062 Bổ ngữ trình độ: V + 得 + tính từ *(từ U2-06)*<br>G2-063 Bổ ngữ trình độ có tân ngữ: V + O + V + 得<br>G2-064 一起 (cùng nhau)<br>G2-065 经常 / 有时 (tần suất) | U2-07 Thể thao và sở thích |
| U2-08 | Kỷ niệm, trí nhớ (虽然你忘了，但是我记得) | so sánh(1)(2); 虽然……但是…… | G2-023 So sánh hơn với 比<br>G2-025 So sánh kém: A 没有 B (那么) + tính từ<br>G2-032 虽然……但是……<br>G2-033 但 / 但是 (nhưng)<br>G2-018 记得 / 忘(了) | U2-02 Sức khoẻ và cơ thể, U2-03 Mua sắm và màu sắc |
| U2-09 | Mua đồ uống (我去买杯奶茶) | so sánh(3); động từ 离; bổ ngữ thời lượng(1) | G2-024 比 + tính từ + 一点儿 / 多了<br>G2-037 Giới từ 离 (cách)<br>G2-077 Bổ ngữ thời lượng: V + 了 + thời gian *(từ U2-09)*<br>G2-028 每 + lượng từ (+ 都)<br>G2-030 Số lớn với 万 | U2-08 Du lịch và ăn uống, U2-04 Đi lại và hỏi đường, U2-03 Mua sắm và màu sắc |
| U2-10 | Sắp thi (就要考试了) | câu vị ngữ chủ vị; câu hỏi lựa chọn; 要 / 快 / 快要 / 就要……了 | G2-006 Câu vị ngữ chủ vị *(từ U2-01)*<br>G2-068 Câu hỏi lựa chọn với 还是 *(từ U2-08)*<br>G2-080 快要……了 / 快……了 *(từ U2-09)*<br>G2-053 已经……了<br>G2-057 开始 + V<br>G2-058 准备 (chuẩn bị, định)<br>G2-060 等 (chờ, đợi)<br>G2-061 意思 trong các cách nói thường dùng | U2-06 Trường học và thi cử |
| U2-11 | Món Trung Quốc (我最喜欢吃中国菜) | 着(1)(2); 最 | G2-047 Trợ từ 着: trạng thái kéo dài<br>G2-048 V1 + 着 + V2 (vừa ở trạng thái… vừa làm…)<br>G2-026 So sánh nhất với 最 *(từ U2-03)*<br>G2-070 V + 一会儿 (một lát)<br>G2-075 Giới từ 给 (cho, đến) | U2-08 Du lịch và ăn uống, U2-05 Ra vào, lên xuống |
| U2-12 | So sánh thời tiết, thành phố (这里比北京冷多了) | so sánh(4)(5)(6) | G2-027 这么 / 那么 + tính từ<br>G2-035 一点儿也不 + tính từ<br>G2-041 多 + tính từ (hỏi mức độ) *(từ U2-04)*<br>G2-020 了 cuối câu: thay đổi trạng thái *(từ U2-02)*<br>G2-019 有点儿 + tính từ *(từ U2-02)*<br>G2-014 可能 (có lẽ, có thể) *(từ U2-02)* | U2-09 Thời gian, thời tiết và cảm xúc, U2-03 Mua sắm và màu sắc |
| U2-13 | Lớp tiếng Trung (我们爱上中文课) | câu hai tân ngữ(2); so sánh(7)(8) | G2-007 Câu có hai tân ngữ *(từ U2-01)*<br>G2-021 多 / 少 + động từ<br>G2-022 Giới từ 对 (đối với)<br>G2-004 Lượng từ 名 cho người *(từ U2-01)*<br>G2-069 V + 一下 (làm thử, làm một chút) *(từ U2-08)* | U2-06 Trường học và thi cử, U2-02 Sức khoẻ và cơ thể |
| U2-14 | Ăn Tết (一个人过年多没意思啊) | câu tồn tại(2); phó từ mức độ 多; bổ ngữ xu hướng kép | G2-046 Câu tồn tại: nơi chốn + 有 / 是 + N *(từ U2-04)*<br>G2-049 Bổ ngữ xu hướng 进来 / 进去 / 出来 / 出去<br>G2-050 Bổ ngữ xu hướng 上来 / 上去 / 下来 / 下去<br>G2-051 Bổ ngữ xu hướng kèm tân ngữ nơi chốn<br>G2-043 Bổ ngữ xu hướng 过来 / 过去<br>G2-067 Bổ ngữ xu hướng 起来<br>G2-071 Phó từ 就 (sớm, ngay, chính)<br>G2-082 ……的时候 / ……时 | U2-09 Thời gian, thời tiết và cảm xúc, U2-05 Ra vào, lên xuống |
| U2-15 | Muốn quay lại Trung Quốc (我想再去一次中国) | bổ ngữ động lượng(1)(2); 有字句(2) | G2-059 Động lượng từ 次<br>G2-074 帮 / 帮忙<br>G2-081 正 / 正在……(呢): đang *(từ U2-09)* | U2-08 Du lịch và ăn uống, U2-06 Trường học và thi cử |

### HSK 3: 20 bài hiện tại → 18 bài theo sách

| Bài mới | Chủ đề (theo tên bài sách) | Ngữ pháp trong sách | Điểm ngữ pháp của mình gắn vào | Lấy từ chủ yếu từ bài cũ |
|---|---|---|---|---|
| U3-01 | Đón ở sân bay (我们去机场接你们) | 看上去 / 看起来; đại từ nghi vấn phiếm chỉ(1); nhiều định ngữ | G3-001 咱们 (chúng ta, gồm cả người nghe)<br>G3-002 听说 (nghe nói)<br>G3-003 Bổ ngữ kết quả 到<br>G3-004 Câu kiêm ngữ với 请 / 叫 | U3-01 Gặp gỡ & làm quen |
| U3-02 | Gọi món ở nhà hàng (你们想吃什么就点什么) | 又……又……; đại từ nghi vấn phiếm chỉ(2)(3) | G3-020 又……又…… (vừa… vừa…)<br>G3-021 Tính từ + 极了 (cực kỳ)<br>G3-023 Lặp lại tính từ: AA的 / AABB<br>G3-065 Đại từ nghi vấn + 都 / 也 (phiếm chỉ) *(từ U3-17)* | U3-06 Ăn uống |
| U3-03 | Khu chung cư (这个小区挺好的) | 挺; bổ ngữ mức độ(1); 就 và 才 | G3-022 挺……的 (khá, rất) *(từ U3-06)*<br>G3-034 到处 (khắp nơi) *(từ U3-09)*<br>G3-041 才 và 就 chỉ thời gian *(từ U3-11)*<br>G3-075 当然 (đương nhiên) *(từ U3-19)* | U3-05 Nhà cửa, U3-02 Gia đình & hàng xóm |
| U3-04 | Khách sạn (这家宾馆跟别的都不一样) | 一……也 / 都 + 不 / 没; so sánh(9); 除了…… | G3-006 A 跟 B 一样 / 不一样<br>G3-047 除了……(以外)，还 / 也…… (ngoài… còn…) *(từ U3-12)*<br>G3-048 除了……(以外)，都…… (trừ… ra đều…) *(từ U3-12)*<br>G3-068 一 + lượng từ + (N) + 也 / 都 + 不 / 没 *(từ U3-17)* | U3-16 Du lịch & ngày lễ, U3-02 Gia đình & hàng xóm |
| U3-05 | Chụp ảnh (这样的照片才好看) | bổ ngữ mức độ(2); lặp lượng từ; câu tồn tại(3); ……了……就…… | G3-005 A 像 B 一样 *(từ U3-02)*<br>G3-011 好像 (hình như, giống như)<br>G3-019 Câu tồn tại với 着 *(từ U3-05)*<br>G3-046 Tính từ làm bổ ngữ kết quả: 清楚 / 干净 / 明白 *(từ U3-12)* | U3-15 Giải trí & nghệ thuật, U3-03 Ngoại hình |
| U3-06 | Tàu cao tốc (高铁上还可以点外卖) | 该……了; 如果……就……; 越来越 | G3-012 应该 / 该 (nên, phải)<br>G3-015 越来越 + tính từ / động từ tâm lý<br>G3-029 马上 (ngay lập tức)<br>G3-030 刚 / 刚刚 (vừa mới)<br>G3-061 如果……就…… (nếu… thì…) *(từ U3-16)* | U3-08 Giao thông, U3-04 Sức khỏe |
| U3-07 | Quần áo (那条裙子比短裤更好看) | câu liên động(2); so sánh(10); bổ ngữ mức độ(3); 不但……而且…… | G3-008 A 比 B 更 / 还 + tính từ<br>G3-009 A 比 B + tính từ + số lượng<br>G3-025 Lượng từ 双 / 种 / 斤 / 角<br>G3-026 比较 (tương đối, khá)<br>G3-027 差不多 (gần như, xấp xỉ)<br>G3-054 不但……而且…… (không những… mà còn…) *(từ U3-14)* | U3-07 Mua sắm, U3-03 Ngoại hình |
| U3-08 | Ra viện (今天我出院了) | nghĩa mở rộng bổ ngữ xu hướng(1); từ ly hợp(2); bổ ngữ thời lượng(2); ……以前 / 以后 | G3-013 必须 (bắt buộc phải)<br>G3-014 最好 (tốt nhất là)<br>G3-043 Bổ ngữ thời lượng có tân ngữ *(từ U3-11)*<br>G3-058 Nghĩa mở rộng của 出来 / 下去 *(từ U3-15)* | U3-04 Sức khỏe |
| U3-09 | Chơi thể thao (打不好没关系) | 为了; bổ ngữ khả năng; 越A越B | G3-010 So sánh với bổ ngữ trình độ: V 得比… *(từ U3-03)*<br>G3-036 越……越…… (càng… càng…) *(từ U3-10)*<br>G3-044 Bổ ngữ khả năng: V + 得 / 不 + kết quả<br>G3-045 Bổ ngữ khả năng với xu hướng và 了 (liǎo)<br>G3-050 为了 (để, vì mục đích) *(từ U3-13)*<br>G3-055 终于 (cuối cùng cũng) | U3-14 Thể thao, U3-12 Học ngoại ngữ |
| U3-10 | Mượn và trả đồ (你明天再把书还给我) | câu chữ 把(1)(2); 在……上 / 中 / 下 | G3-016 Câu chữ 把 cơ bản<br>G3-017 把 + O + V + 在 / 到 / 给…<br>G3-073 又 và 再 (lại, nữa) *(từ U3-19)* | U3-11 Trường học, U3-05 Nhà cửa |
| U3-11 | Giải quyết vấn đề (看来我没办法解决这个问题) | 还是 và 或者; 看来; 把(3); 对……来说 | G3-018 把 với phủ định và động từ năng nguyện *(từ U3-05)*<br>G3-024 或者 và 还是 (hoặc)<br>G3-049 需要 (cần)<br>G3-053 怎么办 (làm sao bây giờ)<br>G3-070 看来 (xem ra) *(từ U3-18)* | U3-13 Công việc, U3-07 Mua sắm |
| U3-12 | Mùa và thời tiết (这个季节天气变化很快) | 或者……或者……; nghĩa mở rộng bổ ngữ xu hướng(2)(3); 就 chỉ phạm vi | G3-028 Bổ ngữ xu hướng kèm tân ngữ chỉ vật *(từ U3-08)*<br>G3-037 突然 (đột nhiên)<br>G3-038 大概 (khoảng, có lẽ)<br>G3-081 变 / 变成 (thay đổi, biến thành) *(từ U3-20)* | U3-10 Thời tiết & mùa |
| U3-13 | Hàng xóm mới (我的新邻居来自英国) | ……的话，就……; 把(4); 一边……一边…… | G3-007 一直 (luôn, suốt, mãi)<br>G3-039 ……的话 (nếu… thì) *(từ U3-10)*<br>G3-057 一边……一边…… (vừa… vừa…)<br>G3-074 可 nhấn mạnh ngữ khí *(từ U3-19)* | U3-02 Gia đình & hàng xóm, U3-15 Giải trí & nghệ thuật |
| U3-14 | Thư viện (这本书被别人借走了) | câu bị động 被(1); 先……再 / 然后……; 什么(啊) | G3-042 Động lượng từ 遍 và 次<br>G3-051 先……然后 / 再…… (trước… sau đó…) *(từ U3-13)*<br>G3-056 Câu bị động với 被 *(từ U3-14)*<br>G3-063 然后 và 后来 *(từ U3-16)* | U3-11 Trường học, U3-18 Công nghệ & thông tin |
| U3-15 | Sống ở thành phố (我是半个南京人) | 根据; lặp số + lượng từ; 在……看来; 不一会儿 | G3-033 以上 / 以下 / 以外<br>G3-035 Phương hướng 东 / 西 / 南 / 北 và từ ghép<br>G3-069 Giới từ 根据 (căn cứ vào) *(từ U3-18)*<br>G3-079 以为 và 认为<br>G3-080 怎样 (thế nào, ra sao) | U3-09 Phương hướng & địa điểm, U3-20 Xã hội & thế giới |
| U3-16 | Gấu trúc, văn hoá (我听说有的熊猫出国了) | 一会儿……一会儿……; 关于; 一般来说; so sánh(11) | G3-059 Câu cảm thán: 多 + tính từ + 啊 *(từ U3-15)*<br>G3-060 Giới từ 关于 (về) *(từ U3-15)*<br>G3-066 特别 (đặc biệt, rất)<br>G3-067 几乎 (hầu như)<br>G3-077 其实 (thật ra) | U3-17 Thiên nhiên & động vật, U3-20 Xã hội & thế giới |
| U3-17 | Học hỏi người khác (我要多向认真的人学习) | 向; 不是……吗; ……，更……; 只有……才…… | G3-032 Giới từ 向 (về phía, hướng tới) *(từ U3-09)*<br>G3-040 只有……才…… (chỉ có… mới…) *(từ U3-11)*<br>G3-071 总 / 总是 (luôn luôn)<br>G3-072 常 / 常常 và 平时<br>G3-076 Câu hỏi tu từ 不是……吗？<br>G3-078 一定 (nhất định, chắc chắn) *(từ U3-20)* | U3-12 Học ngoại ngữ, U3-18 Công nghệ & thông tin, U3-19 Cảm xúc |
| U3-18 | Gói sủi cảo, ngày lễ (我学会了包饺子) | cách nói số ước lượng; 刚才 và 刚刚; 只要……就……; 从……起 | G3-031 刚才 và 刚 *(từ U3-08)*<br>G3-052 只要……就…… (chỉ cần… là…) *(từ U3-13)*<br>G3-062 直到 (mãi đến)<br>G3-064 愿意 (bằng lòng, muốn) | U3-06 Ăn uống, U3-16 Du lịch & ngày lễ |

## 4. HSK 5, 6: giữ bài, sắp lại thứ tự theo sách cũ

Sách cũ là sách bài đọc (truyện, bài viết), không chia theo nhóm từ, nên chỉ lấy **nhóm chủ đề và thứ tự** của sách để sắp lại các bài hiện có. Từ và ngữ pháp của mỗi bài giữ nguyên, chỉ đổi mã theo thứ tự mới. Nguồn mục lục: AllSet Learning (tên bài) và mandarin.ac.cn (nhóm chủ đề), mỗi tên bài có ít nhất 2 nguồn khớp nhau.

Lưu ý: hiện nay bài HSK 5 xếp các bài từ chức năng (giao tiếp, liên từ, mức độ, thời gian) lên đầu vì đó là từ hay gặp nhất; theo sách thì chúng lùi về giữa. HSK 6 giữ 3 bài từ trừu tượng / hư từ ở cuối vì không khớp chủ đề nào của sách.

### HSK 5: giữ 30 bài, sắp lại theo 12 nhóm chủ đề của 《HSK标准教程》5

| Nhóm chủ đề của sách | Các bài trong sách | Bài mới (mã mới ← mã cũ, tên giữ nguyên) |
|---|---|---|
| 1 了解生活 (hiểu cuộc sống) | 爱的细节; 留串钥匙给父母; 人生有选择，一切可改变 | U5-01 ← U5-19 Gia đình và tình cảm (50 từ)<br>U5-02 ← U5-17 Cảm xúc và tâm lý (54 từ)<br>U5-03 ← U5-18 Tính cách và phẩm chất (37 từ) |
| 2 谈古说今 (xưa và nay) | 子路背米; 济南的泉水; 除夕的由来 | U5-04 ← U5-20 Văn hóa và lễ tết (34 từ)<br>U5-05 ← U5-24 Giao thông và du lịch (55 từ) |
| 3 倾听故事 (nghe kể chuyện) | 成语故事两则; "朝三暮四"的古今义; 别样鲁迅 | U5-06 ← U5-01 Giao tiếp và lời nói (54 từ)<br>U5-07 ← U5-02 Liên từ và cách lập luận (55 từ) |
| 4 走近科学 (đến gần khoa học) | 争论的奇迹; 闹钟的危害; 海外用户玩儿微信 | U5-08 ← U5-11 Máy tính và internet (61 từ)<br>U5-09 ← U5-29 Tư duy và nhận thức (86 từ) |
| 5 放眼世界 (nhìn ra thế giới) | 锯掉生活的"筐底"; 北京的四合院; 纸上谈兵 | U5-10 ← U5-22 Nhà cửa và đồ dùng (54 từ) |
| 6 修养身心 (rèn thân tâm) | 体重与节食; 在最美好的时刻离开; 抽象艺术美不美 | U5-11 ← U5-15 Sức khỏe và y tế (46 từ)<br>U5-12 ← U5-16 Cơ thể và động tác (65 từ)<br>U5-13 ← U5-13 Nghệ thuật và giải trí (53 từ) |
| 7 交流文化 (giao lưu văn hoá) | 家乡的萝卜饼; 小人书摊; 汉字叔叔 | U5-14 ← U5-21 Ẩm thực (48 từ)<br>U5-15 ← U5-12 Báo chí và truyền thông (36 từ) |
| 8 体会教育 (giáo dục) | 阅读与思考; 放手; 支教行动 | U5-16 ← U5-10 Học tập và nghiên cứu (51 từ)<br>U5-17 ← U5-03 Mức độ và thái độ (49 từ) |
| 9 感受人生 (cảm nhận cuộc đời) | 给自己加满水; 你属于哪一种"忙"; 下棋 | U5-18 ← U5-04 Thời gian và trình tự (71 từ)<br>U5-19 ← U5-14 Thể thao và thi đấu (42 từ)<br>U5-20 ← U5-30 Cách làm và thành quả (38 từ) |
| 10 关注经济 (kinh tế) | 最受欢迎的毕业生; 培养对手; 竞争让市场更高效 | U5-21 ← U5-09 Công việc và nghề nghiệp (63 từ)<br>U5-22 ← U5-07 Kinh doanh và công ty (56 từ)<br>U5-23 ← U5-08 Tiền bạc và tiêu dùng (57 từ)<br>U5-24 ← U5-23 Quần áo và mua sắm (21 từ) |
| 11 观察社会 (quan sát xã hội) | 登门槛效应; 身边的环保; 以堵治堵 | U5-25 ← U5-06 Cộng đồng và dân cư (49 từ)<br>U5-26 ← U5-05 Chính trị và pháp luật (53 từ)<br>U5-27 ← U5-26 An toàn và sự cố (34 từ)<br>U5-28 ← U5-27 Phát triển và thay đổi (53 từ) |
| 12 亲近自然 (gần gũi thiên nhiên) | 鸟儿的护肤术; 植物会出汗; 老舍与养花 | U5-29 ← U5-25 Thiên nhiên và môi trường (49 từ)<br>U5-30 ← U5-28 Số lượng và đo lường (74 từ) |

### HSK 6: giữ 34 bài, sắp lại theo 10 nhóm chủ đề của 《HSK标准教程》6

| Nhóm chủ đề của sách | Các bài trong sách | Bài mới (mã mới ← mã cũ, tên giữ nguyên) |
|---|---|---|
| 1 生活点滴 (chuyện đời thường) | 孩子给我们的启示; 父母之爱; 一盒月饼; 完美的胜利 | U6-01 ← U6-01 Gia đình và người thân (26 từ)<br>U6-02 ← U6-02 Ẩm thực và dinh dưỡng (31 từ)<br>U6-03 ← U6-03 Nhà cửa và đô thị (61 từ)<br>U6-04 ← U6-24 Tính cách và phẩm chất (52 từ) |
| 2 不甘平庸 (không cam tầm thường) | 学一门外语需要理由吗; 当好职场插班生; 我的人生我做主; 遇见原来的我 | U6-05 ← U6-12 Học tập và giáo dục (44 từ)<br>U6-06 ← U6-11 Công việc và nhân sự (33 từ)<br>U6-07 ← U6-25 Giao tiếp và ứng xử (70 từ)<br>U6-08 ← U6-31 Phát triển, thay đổi và kết quả (70 từ) |
| 3 多彩社会 (xã hội muôn màu) | 不用手机的日子; 全球化视野中的中国饮食; 我不在时，猫在干什么; 我们都爱白噪音 | U6-09 ← U6-19 Xã hội và cộng đồng (48 từ)<br>U6-10 ← U6-14 Truyền thông và internet (44 từ)<br>U6-11 ← U6-27 Tính chất và đặc điểm (68 từ) |
| 4 走遍天下 (đi khắp nơi) | 从旅游指南看世事变迁; 背着电饭锅拍北极; 山脉上的雕刻; 徐健和他的野生动物摄影师们 | U6-12 ← U6-07 Giao thông và du lịch (42 từ)<br>U6-13 ← U6-28 Số lượng, đo lường và hình dạng (71 từ) |
| 5 美丽家园 (ngôi nhà chung) | 小动物眼中的慢世界; 神奇的丝瓜; 无阳光的深海世界; 金鸡窝 | U6-14 ← U6-16 Thiên nhiên và nông nghiệp (64 từ)<br>U6-15 ← U6-17 Năng lượng và môi trường (28 từ)<br>U6-16 ← U6-18 Thiên tai và sự cố (31 từ) |
| 6 趣味世界 (thế giới thú vị) | 未来商店; 2050年的汽车什么样; 大数据时代; 体育明星们的离奇遭遇 | U6-17 ← U6-15 Khoa học và công nghệ (50 từ)<br>U6-18 ← U6-08 Thể thao và giải trí (30 từ)<br>U6-19 ← U6-26 Chuyển động và biến đổi của vật (32 từ) |
| 7 经典阅读 (đọc tác phẩm kinh điển) | 草船借箭; 奇异的灯光; 完璧归赵; 高山流水遇知音 | U6-20 ← U6-22 Lịch sử và truyền thống (39 từ)<br>U6-21 ← U6-20 Nhà nước, ngoại giao và quân sự (53 từ)<br>U6-22 ← U6-13 Văn học và nghệ thuật (74 từ) |
| 8 人体探秘 (khám phá cơ thể) | "笑"的备忘录; 你睡好了吗; 运动的学问; 有时，不妨悲伤 | U6-23 ← U6-04 Cơ thể, ngoại hình và trang phục (56 từ)<br>U6-24 ← U6-05 Động tác tay chân (57 từ)<br>U6-25 ← U6-06 Sức khỏe và y tế (51 từ)<br>U6-26 ← U6-23 Cảm xúc và tâm trạng (52 từ) |
| 9 古今博览 (xưa nay) | 怀念慢生活; 为文物而生的人; 走近木版年画; 中国古代书院 | U6-27 ← U6-29 Thời gian và trình tự (63 từ) |
| 10 热点追踪 (vấn đề nóng) | 警察的故事; 慧眼捕捉商机; 互联网时代的生活; 人类超能力会改变世界纪录吗 | U6-28 ← U6-21 Pháp luật và trật tự (33 từ)<br>U6-29 ← U6-10 Tài chính và tiền tệ (32 từ)<br>U6-30 ← U6-09 Kinh doanh và tiêu dùng (49 từ)<br>U6-31 ← U6-30 Tổ chức, kế hoạch và quản lý (48 từ) |
| (không thuộc chủ đề nào: từ trừu tượng, hư từ) | — | U6-32 ← U6-32 Tư duy và nhận thức (76 từ)<br>U6-33 ← U6-33 Liên từ, giới từ và lập luận (50 từ)<br>U6-34 ← U6-34 Phó từ và cách diễn đạt (57 từ) |

## 5. Điểm ngữ pháp sách có mà bộ ngữ pháp của mình không có

Bộ ngữ pháp của mình soạn theo chuẩn HSK 3.0, sách đôi khi dạy thêm hoặc dạy ở cấp khác:

- HSK 1: V + 一下, câu hai tân ngữ (mình có ở HSK 2: G2-069, G2-007), từ ly hợp, trật tự câu cơ bản.
- HSK 2: lặp tính từ (mình có ở HSK 3: G3-023), 什么的, cụm chữ 的, cụm động từ làm định ngữ, 都……了.
- HSK 3: 看上去 / 看起来, nhiều định ngữ, từ ly hợp(2), 在……上 / 中 / 下, 对……来说, 一般来说, 在……看来, 从……起, cách nói số ước lượng, lặp lượng từ / số + lượng từ, 不一会儿, 什么(啊).

Đã chốt: **thêm**. Các điểm chưa có ở cấp nào được soạn mới: G1-049 (trật tự câu cơ bản), G1-050 (từ ly hợp 1), G2-084 (cụm chữ 的), G2-085 (什么的), G2-086 (都……了), G2-087 (cụm động từ làm định ngữ), G3-082…102 (看上去 / 看起来, đại từ nghi vấn hô ứng, nhiều định ngữ, bổ ngữ mức độ 得很 / 死了, lặp lượng từ, ……了……就……, 该……了, từ ly hợp 2, ……以前 / 以后, 在……上 / 中 / 下, 对……来说, 或者……或者……, 就 chỉ phạm vi, 什么(啊), lặp số lượng, 在……看来, 不一会儿, 一会儿……一会儿……, 一般来说, số ước lượng, 从……起). Điểm sách dạy mà mình đã có ở cấp khác (V + 一下, câu hai tân ngữ, lặp tính từ) thì giữ ở cấp cũ.

## 6. Ảnh hưởng tới dữ liệu người học và cách xử lý

Bài được nhận diện theo mã (`U1-05`…). Sau khi chia lại, cùng một mã sẽ là bài khác, nên:

- **Lộ trình**: dựng lại cho mọi người (thêm "phiên bản nội dung" vào lộ trình, như cách đã làm với `fullTo`), giữ mục tiêu, ngày thi, thời gian học, số từ / ngày. Từ đã học / đã biết giữ nguyên (gắn theo từ, không theo bài), bài đã biết ≥ 80% từ vẫn tự bị bỏ qua.
- **Thẻ ôn, từ, điểm ngữ pháp đã học**: không đổi.
- **Bài kiểm tra Unit đã làm** ở HSK 1–3: vẫn giữ trong lịch sử, nhưng **không hiện nhãn điểm (✓ / cần ôn / nhảy cóc) trên bài mới**, vì bài cũ và bài mới không còn trùng nhau. Đề thi thử không ảnh hưởng.
- **Unit ôn tập đang mở** ở HSK 1–3: đóng lại (các từ sai vẫn còn lịch ôn FSRS riêng).
- **Bài nhảy cóc** (`skippedUnitIds`) ở HSK 1–3: bỏ danh sách cũ; các từ đã được đánh dấu "chắc đã biết" nên bài mới tương ứng vẫn được bỏ qua nếu đã biết ≥ 80% từ.
- **Bài hôm nay** đã sinh thì giữ, thay đổi có hiệu lực từ lần sinh bài kế tiếp.
- Production: chạy migration `0016_resplit_units.sql` (chỉ sửa dữ liệu, không đổi bảng) **rồi** nạp lại `content.sql`. HSK 5–6 chỉ đổi mã bài nên bài kiểm tra / Unit ôn tập của HSK 5–6 được chuyển sang mã mới, nhãn vẫn đúng.
