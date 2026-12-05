CREATE TABLE `question_bank` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`payload_json` text NOT NULL,
	`target_item_type` text,
	`target_item_id` integer,
	`level` integer NOT NULL,
	`text_key` text NOT NULL,
	`source` text DEFAULT 'ai' NOT NULL,
	`model` text,
	`quality_flag` text DEFAULT 'ok' NOT NULL,
	`flag_reason` text,
	`flagged_by` integer,
	`flagged_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `question_bank_type_text_uq` ON `question_bank` (`type`,`text_key`);--> statement-breakpoint
CREATE INDEX `question_bank_type_level_idx` ON `question_bank` (`type`,`quality_flag`,`level`);--> statement-breakpoint
CREATE INDEX `question_bank_target_idx` ON `question_bank` (`target_item_type`,`target_item_id`);--> statement-breakpoint
CREATE INDEX `attempts_user_question_idx` ON `attempts` (`user_id`,`question_id`);
--> statement-breakpoint
-- 14 câu sắp xếp mẫu viết tay (giai đoạn 4), giữ id 1–14 để phiên / attempts cũ vẫn trỏ đúng. Dùng khi kho AI chưa đủ.
INSERT INTO `question_bank` (`id`, `type`, `payload_json`, `level`, `text_key`, `source`) VALUES
(1, 'reorder', '{"tokens":["我","是","学生","。"],"vi":"Tôi là học sinh.","alts":[]}', 1, '我是学生', 'manual'),
(2, 'reorder', '{"tokens":["你","叫","什么","名字","？"],"vi":"Bạn tên là gì?","alts":[]}', 1, '你叫什么名字', 'manual'),
(3, 'reorder', '{"tokens":["我","今天","不","去","学校","。"],"vi":"Hôm nay tôi không đi học.","alts":["今天我不去学校"]}', 1, '我今天不去学校', 'manual'),
(4, 'reorder', '{"tokens":["他","在","家","看","书","。"],"vi":"Anh ấy đọc sách ở nhà.","alts":[]}', 1, '他在家看书', 'manual'),
(5, 'reorder', '{"tokens":["这","是","我","的","朋友","。"],"vi":"Đây là bạn của tôi.","alts":[]}', 1, '这是我的朋友', 'manual'),
(6, 'reorder', '{"tokens":["我们","明天","一起","吃饭","吧","。"],"vi":"Ngày mai chúng ta cùng ăn cơm nhé.","alts":["明天我们一起吃饭吧"]}', 1, '我们明天一起吃饭吧', 'manual'),
(7, 'reorder', '{"tokens":["你","想","喝","茶","吗","？"],"vi":"Bạn có muốn uống trà không?","alts":[]}', 1, '你想喝茶吗', 'manual'),
(8, 'reorder', '{"tokens":["妈妈","在","医院","工作","。"],"vi":"Mẹ làm việc ở bệnh viện.","alts":[]}', 1, '妈妈在医院工作', 'manual'),
(9, 'reorder', '{"tokens":["我","已经","吃","过","早饭","了","。"],"vi":"Tôi đã ăn sáng rồi.","alts":[]}', 2, '我已经吃过早饭了', 'manual'),
(10, 'reorder', '{"tokens":["他","比","我","高","一点儿","。"],"vi":"Anh ấy cao hơn tôi một chút.","alts":[]}', 2, '他比我高一点儿', 'manual'),
(11, 'reorder', '{"tokens":["你","从","哪儿","来","的","？"],"vi":"Bạn từ đâu đến?","alts":[]}', 2, '你从哪儿来的', 'manual'),
(12, 'reorder', '{"tokens":["外面","正在","下雨","呢","。"],"vi":"Bên ngoài đang mưa.","alts":[]}', 2, '外面正在下雨呢', 'manual'),
(13, 'reorder', '{"tokens":["因为","太","累","了","，","所以","我","想","休息","。"],"vi":"Vì mệt quá nên tôi muốn nghỉ ngơi.","alts":[]}', 2, '因为太累了所以我想休息', 'manual'),
(14, 'reorder', '{"tokens":["我","每天","早上","跑步","半","个","小时","。"],"vi":"Mỗi sáng tôi chạy bộ nửa tiếng.","alts":["每天早上我跑步半个小时"]}', 2, '我每天早上跑步半个小时', 'manual');
