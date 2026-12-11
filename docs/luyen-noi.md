# Nghiên cứu: luyện nói trong bài hằng ngày

> Trạng thái: **đề xuất, chưa chốt** (2026-12-11). Chưa đưa vào PLAN.md. Chốt các câu hỏi ở mục 7 thì cập nhật PLAN.md.

Ba yêu cầu:
1. Học từ bằng cách **nói một câu có chứa từ đó**, kiểm tra từ đó có được phát âm đúng không.
2. **Tập đối đáp** dùng điểm ngữ pháp vừa học.
3. **Phần nói trong bài kiểm tra** (kiểm tra Unit, đề thi thử) kèm phản hồi.

## 1. Bài toán kỹ thuật

Luyện nói cần ba khâu: **thu âm** trên trình duyệt → **nhận dạng / chấm** → **phản hồi**. Khâu khó nhất là chấm **thanh điệu**.

| Cách chấm | Biết được gì | Không biết được gì |
|---|---|---|
| Nhận dạng giọng nói (ASR) ra chữ Hán, rồi so với câu mẫu | Người học có nói ra đúng các âm tiết / từ không (máy "nghe ra" đúng chữ) | Thanh điệu chỉ gián tiếp: ASR có mô hình ngôn ngữ nên hay **tự sửa** thanh sai về chữ đúng trong ngữ cảnh → chấm dễ dãi |
| Chấm phát âm chuyên dụng (pronunciation assessment) | Điểm từng âm vị / từ / cả câu, độ trôi chảy, độ đầy đủ | Tốn tài khoản ngoài; thanh điệu có được chấm riêng hay không chưa xác nhận được |
| LLM nghe audio (Gemini) | Nhận xét tự nhiên, giải thích bằng tiếng Việt | Không đáng tin khi chấm thanh điệu (thử nghiệm không chính thức cho thấy chỉ "nghe" được thanh một phần) |
| Phân tích cao độ (pitch) ngay trên trình duyệt | Đường cao độ từng âm tiết, so với đường của câu mẫu TTS | Phải tự làm, nhiễu với giọng thật, cần tách âm tiết; mức nghiên cứu |

## 2. Các lựa chọn công nghệ

### 2.1 Workers AI — `@cf/openai/whisper-large-v3-turbo` (đề xuất làm nguồn chính)
- Đã có binding `AI`, không cần tài khoản / key mới. Giá niêm yết **$0.000513 / phút audio**: 40 câu × 5 giây ≈ 3,3 phút / ngày, gần như không đáng kể (chưa đối chiếu ra neuron của gói Free, cần đo thật).
- Có tham số `language` (đặt `zh`), `initial_prompt`, `vad_filter`. Trả `text`, `segments`, `vtt`; **không có điểm tin cậy theo từ**.
- Trang model **không ghi rõ** hỗ trợ tiếng Trung, dù Whisper gốc là đa ngôn ngữ. Phải thử bằng script đánh giá (như `scripts/llm-eval.ts`).
- Lưu ý đã biết của Whisper với tiếng Trung: hay ra **chữ phồn thể** → đổi sang giản thể bằng cột `words.traditional` (hoặc thêm hướng dẫn giản thể vào `initial_prompt`). **Không** đưa câu mẫu vào `initial_prompt`: sẽ kéo kết quả về đúng câu mẫu, chấm sai thành đúng.
- Nhược: không chấm thanh điệu, chỉ biết "nghe ra chữ gì".

### 2.1b Các model khác của Workers AI (kiểm tra 2026-12-11)
- `@cf/openai/whisper` (bản cũ, ~$0.00045 / phút): có `words[]` nhưng không có điểm tin cậy.
- `@cf/deepgram/nova-3` ($0.0052 / phút qua HTTP, đắt gấp ~10 lần Whisper): có tham số `language` (BCP-47), trang Cloudflare không liệt kê ngôn ngữ, chưa rõ có tiếng Trung và có điểm tin cậy theo từ hay không → thử cùng lúc với Whisper trong script đánh giá. Nếu có điểm tin cậy theo từ thì chấm "từ mục tiêu" chặt hơn Whisper.
- `@cf/deepgram/flux`: chỉ WebSocket, không có tham số ngôn ngữ → không hợp.
- **Không có LLM nào của Workers AI nhận audio** (Gemma 4 chỉ nhận ảnh). Nên phản hồi bằng AI phải đi theo đường: ASR ra chữ → **Gemma 4 chấm trên chữ** (ngữ pháp, nghĩa, có dùng cấu trúc không). Gemma **không nghe** được phát âm / thanh điệu.
- Workers AI có ở gói Free (10.000 neuron / ngày), model nhận dạng giọng nói không nằm trong danh sách chỉ dành cho gói trả phí.
- Kết luận: **làm được hoàn toàn bằng Cloudflare** (Whisper + Gemma 4), không cần tài khoản mới; đánh đổi là **không chấm được thanh điệu** — chỉ biết máy có "nghe ra" đúng chữ không.

### 2.2 Web Speech API (`SpeechRecognition`, `lang='zh-CN'`) — dự phòng / bản thử nhanh
- Miễn phí, chạy ở client, có kết quả tạm thời khi đang nói. Chrome (cả Android) gửi audio lên máy chủ Google, không chạy offline; Android chưa hỗ trợ nhận dạng trên máy (`processLocally`). Firefox không có. Safari / iOS có `webkitSpeechRecognition` nhưng hay lỗi trong PWA.
- Kết quả phụ thuộc trình duyệt, khó kiểm soát → không dùng làm nguồn chấm chính, có thể dùng khi server lỗi.

### 2.3 Azure Speech — Pronunciation Assessment (nâng cấp tuỳ chọn cho thanh điệu / âm vị)
- Có `zh-CN`: điểm Accuracy, Fluency, Completeness, PronScore; mức `Phoneme` / `Word` / `FullText`; chấm theo câu mẫu (`ReferenceText`) hoặc tự do. Tên âm vị `zh-CN` dùng bảng SAPI (chưa xác nhận có số thanh điệu hay không). **Prosody chỉ có ở `en-US`**.
- Gói miễn phí F0: 5 giờ audio / tháng cho speech-to-text (chấm phát âm tính chung giá speech-to-text, nhiều khả năng dùng chung 5 giờ này, trang giá không ghi rõ). Đủ cho 1 người dùng.
- Nhược: phải **tạo tài khoản Azure** (thường cần thẻ thanh toán), thêm secret; dự án từng bỏ Telegram / ntfy vì lý do tương tự.

### 2.4 Gemini (audio → văn bản) — phản hồi chi tiết, không dùng để chấm điểm
- Dùng chung `GEMINI_API_KEY` (hiện **chưa có key thật**). Hợp để viết nhận xét tiếng Việt cho phần nói của đề thi thử. Không đáng tin khi chấm thanh điệu.

### 2.5 Đề xuất
- **Giai đoạn 1**: Whisper (Workers AI) chấm "nói ra đúng chữ"; người học **nghe lại giọng mình cạnh giọng mẫu** để tự so thanh điệu. Không cần tài khoản mới.
- **Giai đoạn 2 (tuỳ chọn)**: thêm Azure để có điểm âm vị nếu người dùng chịu tạo tài khoản, hoặc thử vẽ **đường cao độ** của người học chồng lên câu mẫu (chỉ để xem, không chấm).
- **Trước khi làm**: viết `scripts/speech-eval.ts`, thu ~30 câu tự đọc (đúng, sai thanh, sai âm, đọc thiếu từ) để đo Whisper có phân biệt được hay không. Nếu Whisper "tự sửa" quá nhiều thì chuyển hướng sang Azure.

## 3. Thu âm trên trình duyệt

- `getUserMedia` + `MediaRecorder` (Chrome ra webm/opus, Safari ra mp4/aac). Để server chỉ phải xử lý một định dạng: giải mã bằng `AudioContext`, resample **16 kHz mono**, đóng thành **WAV** ở client (~32 KB / giây, câu 5 giây ≈ 160 KB). Giới hạn 15 giây / lần.
- Nút "Giữ để nói" hoặc bấm–bấm; hiện mức âm lượng khi đang thu; tự dừng khi im lặng 1,5 giây.
- Xin quyền micro lần đầu; từ chối thì ẩn bài nói và báo trong Cài đặt.
- Nút **"Bây giờ không nói được"**: bỏ qua câu nói hôm nay (đang ở nơi công cộng). Cách tính xem mục 7.
- API mới: `POST /api/speech/check` (multipart: audio + `itemKey`), Worker gọi Whisper, chấm, ghi `attempts`. **Không lưu audio** trên server (riêng tư, không tốn R2); bản thu chỉ giữ trong bộ nhớ trình duyệt để nghe lại.

## 4. Thiết kế 3 tính năng

### 4.1 Nói câu chứa từ mới (`speak_sentence`)
- **Khi nào**: trong bài hằng ngày, sau flashcard + nghe của từ mới (ngày đầu), và khi ôn thẻ nói đến hạn.
- **Câu dùng**: câu ví dụ có sẵn (`examples`) hoặc câu điền từ / sắp xếp trong `question_bank` có chứa từ đó, chỉ gồm từ cấp ≤ cấp của từ (đã có bộ tách từ). Thiếu câu thì batch đêm sinh thêm (cùng cơ chế giai đoạn 7).
- **Màn hình**: câu chữ Hán, từ mục tiêu tô màu, pinyin + nghĩa Việt; nút nghe mẫu; thu âm.
- **Chấm**:
  1. Đổi kết quả ASR sang giản thể, bỏ dấu câu.
  2. **Từ mục tiêu**: có trong kết quả → đạt. Không có thì so **pinyin bỏ thanh** của kết quả với pinyin của từ (chấp nhận chữ đồng âm do ASR chọn nhầm) → "gần đúng".
  3. **Cả câu**: căn chỉnh từng chữ (khoảng cách chỉnh sửa) với câu mẫu → % chữ khớp; hiện câu mẫu tô xanh (đúng) / đỏ (sai) / xám (thiếu) và dòng "Máy nghe được: …".
  4. Đạt = từ mục tiêu đúng **và** câu khớp ≥ 70% (ngưỡng chỉnh sau khi đo).
- **SRS**: thẻ mới skill `speak` (FSRS riêng như `listen`), đúng = 3, gần đúng = 2, sai = 1. Câu nói sai cũng vào luật "luyện lại 2 lần liên tiếp" như các câu khác — hoặc không (mục 7).

### 4.2 Đối đáp với ngữ pháp vừa học (`speak_dialog`)
- **Khi nào**: sau thẻ giới thiệu điểm ngữ pháp + 2 câu sắp xếp (mục 7 PLAN.md), và khi thẻ `grammar` đến hạn.
- **Nội dung**: batch đêm (Gemma 4 / Gemini) sinh **lượt hội thoại** cho từng điểm ngữ pháp, lưu `question_bank` type mới `dialog`:
  `{ prompt: câu hỏi của "bạn", promptVi, hintVi: gợi ý nên trả lời gì, expected: [2–4 câu trả lời mẫu dùng điểm ngữ pháp], pattern: dấu hiệu nhận biết cấu trúc (vd 把 … V 了, 比) }`. Validate như giai đoạn 7 (từ cấp ≤ cấp, câu mẫu phải chứa pattern).
- **Màn hình**: nghe câu hỏi (audio TTS sinh sẵn), xem gợi ý tiếng Việt, nói câu trả lời.
- **Chấm ngay, không cần LLM lúc làm bài** (giữ nguyên tắc "không gọi LLM khi người dùng đang làm bài"):
  - Câu trả lời có **dùng cấu trúc** không (khớp `pattern` trên chữ ASR);
  - Gần câu mẫu nào nhất (% khớp chữ / pinyin bỏ thanh);
  - Kết quả: dùng đúng cấu trúc + gần câu mẫu → đạt; dùng cấu trúc nhưng khác câu mẫu → "chấp nhận" (có thể đúng theo cách khác); không thấy cấu trúc → chưa đạt, hiện câu mẫu.
- **Phản hồi LLM (tuỳ chọn)**: câu trả lời tự do khác hẳn câu mẫu có thể gửi LLM chấm ngữ pháp + sửa câu, trả sau vài giây. Việc này **trái với PLAN.md** (LLM chỉ chạy ban đêm) → cần chốt (mục 7).
- Chấm thẻ `grammar` của điểm đó (như câu sắp xếp).

### 4.3 Phần nói trong bài kiểm tra
- **Kiểm tra Unit** (~20 câu hiện tại): thêm phần **nói 3 câu**: đọc to 2 câu (từ / câu ví dụ của Unit) + 1 lượt đối đáp với ngữ pháp của Unit. Tính điểm như các phần khác (`sections_json.speaking`).
- **Đề thi thử**: phần nói 4 câu: đọc to 2, đối đáp 2 (tham khảo dạng **HSKK**, kỳ thi nói tách riêng khỏi HSK; chỉ lấy dạng bài, không chép đề).
- **Phản hồi sau bài**: từng câu hiện câu mẫu tô màu + "Máy nghe được"; tổng kết các âm / chữ hay sai (gom từ các lần chấm: vd hay nhầm *zh/z*, *-n/-ng*, từ nào sai nhiều). Đề thi thử có thể thêm đoạn nhận xét tiếng Việt do LLM viết (chạy khi nộp bài, cùng câu hỏi ở mục 7).
- **Có tính là kỹ năng thứ 5 không**: nếu có thì thêm `speaking` vào trình độ theo kỹ năng, nâng / hạ cấp theo đề thi thử, trọng số trong lộ trình. Khảo sát đầu vào đã làm xong nên cấp nói ban đầu = trình độ tổng.

## 5. Thay đổi dữ liệu / code (ước lượng)

- `packages/shared`: `EXERCISE_TYPES` thêm `speak_sentence`, `speak_dialog`; skill SRS `speak`; schema `dialog`.
- Migration: không cần bảng mới cho giai đoạn 1 (`attempts.answer_json` lưu `{transcript, score, targetOk}`; `question_bank.type` thêm `dialog`).
- Worker: `services/speech.ts` (gọi Whisper, đổi giản thể, căn chỉnh chữ, chấm), `routes/speech.ts`, planner chèn câu nói (~10% ngân sách), batch đêm sinh `dialog`, assessment thêm phần `speaking`.
- Web: `features/exercises/Speak.tsx` (thu âm, WAV encoder, hiện kết quả), `lib/recorder.ts`.
- Test: chấm (căn chỉnh, đồng âm, phồn → giản) với transcript giả, không gọi Whisper thật.
- Ước lượng: đánh giá Whisper 0,5 ngày; 4.1 ~2 ngày; 4.2 ~2 ngày; 4.3 ~1,5 ngày.

## 6. Rủi ro

- **Whisper chấm dễ dãi** (tự sửa thanh / âm) hoặc **chấm khó** với câu ngắn 2–3 chữ (hay ra rỗng / bịa chữ). Câu quá ngắn nên ghép thêm chữ, và phải đo trước.
- Ồn nền, micro điện thoại kém → điểm thấp oan. Cần nút "Thu lại" không tính lần sai.
- iOS Safari / PWA: quyền micro hỏi lại mỗi lần mở, `MediaRecorder` định dạng khác (đã xử lý bằng WAV ở client).
- Bỏ qua câu nói quá dễ → người học né mãi; cần giới hạn số lần bỏ.

## 6a. Script đo nhận dạng (2026-12-11)

- Bộ chấm: `apps/worker/src/services/speech-score.ts` (đổi phồn → giản, chỉ giữ chữ Hán, căn chỉnh từng chữ, đồng âm bỏ thanh = nửa lỗi, kết quả `pass` / `near` / `fail`), test ở `test/speech-score.test.ts`. Sẽ dùng lại cho API chấm thật.
- Bộ câu: `apps/worker/scripts/speech-eval/cases.json`, 32 câu HSK 1–3: đọc đúng 13 (có 2 câu chỉ một từ / một chữ), sai thanh 8, sai âm 6, thiếu từ mục tiêu 3, câu khác / im lặng 2.
- Thu âm: `cd apps/worker && npx tsx scripts/speech-eval.ts record`, mở http://localhost:8790, mỗi câu bấm Ghi / Dừng theo hướng dẫn màu đỏ. File lưu ở `scripts/speech-eval/recordings/` (WAV 16 kHz mono, đổi ở trình duyệt như app sau này), **không commit** (đã thêm vào `.gitignore`).
- Đo: `npx tsx scripts/speech-eval.ts run` (gọi Workers AI thật). Ra bảng: mỗi biến thể, mỗi loại câu, bao nhiêu câu bộ chấm ra đúng kết quả mong muốn, thời gian trung bình; chi tiết ở `scripts/speech-eval/out/`.
- **Chạy thử với giọng máy** (Windows TTS Huihui, 7 câu, không phải giọng người học nên chưa đánh giá được gì về sai thanh):
  - `whisper-large-v3-turbo`, có / không `initial_prompt`, và `whisper` cũ đều nghe đúng câu đọc chuẩn, ra giản thể sẵn. ~2–5 giây / câu (`whisper` cũ nhanh nhất, ~2,4 giây).
  - Câu **chỉ một chữ** (书) cả 3 đều nghe sai (说 / 秀) → câu nói trong app nên là câu, không phải một chữ đơn.
  - **Deepgram nova-3 không hỗ trợ tiếng Trung** trên Workers AI: lỗi 8007 "No such model/language/tier combination" với `zh` và `zh-CN`. Đã để thành tuỳ chọn (`--variants nova3-zh`), mặc định không chạy.

## 7a. Đã trả lời (2026-12-11)

- Công cụ: muốn dùng **AI của Cloudflare** → Whisper (Workers AI) nhận dạng, Gemma 4 chấm trên chữ; nova-3 thử so sánh. Không dùng Azure.
- Nút "Bây giờ không nói được": câu đó **dời sang mai**, không tính nợ làm bù.
- Câu nói sai: **luyện lại đúng 2 lần liên tiếp** như các dạng khác.
- Nói là **kỹ năng thứ 5** (`speaking`): có trình độ riêng, nâng / hạ cấp theo đề thi thử, có trọng số trong lộ trình; cấp ban đầu = trình độ tổng của khảo sát.
- Gọi LLM lúc làm bài: **mọi câu đối đáp** gọi Gemma 4 ngay khi trả lời để chấm + sửa câu (chờ vài giây; lỗi / quá hạn thì dùng chấm theo quy tắc ở 4.2). Câu nói câu mẫu của từ mới vẫn chấm bằng so chữ, không gọi LLM. Đây là ngoại lệ có chủ đích với quy tắc "LLM chỉ chạy ban đêm".
- Tỉ lệ: câu nói chiếm **20%** số câu bài hằng ngày (30 phút = 60 câu → ~12 câu nói).
- Đã chép vào PLAN.md mục 7 ("Luyện nói", chốt, chưa làm).

## 7. Câu hỏi cần chốt

1. **Công cụ chấm**: Whisper (Workers AI) trước, chưa chấm thanh điệu — hay muốn chấm âm vị ngay bằng Azure (phải tạo tài khoản Azure)?
2. **LLM lúc làm bài**: cho phép gọi LLM ngay khi trả lời (phản hồi đối đáp tự do, nhận xét đề thi thử) không? PLAN.md hiện chỉ cho chạy ban đêm.
3. **Nói có bắt buộc trong bài hằng ngày không**: nút "Bây giờ không nói được" thì câu đó dời sang mai (không tính nợ), hay tính như bỏ câu?
4. **Câu nói sai** có phải luyện lại 2 lần liên tiếp như các dạng khác không (sẽ tốn thời gian hơn)?
5. **Nói có thành kỹ năng thứ 5** (trình độ, nâng / hạ cấp, trọng số lộ trình) không?
6. Tỉ lệ câu nói trong bài hằng ngày (đề xuất ~10%, từ mới mỗi từ thêm 1 câu nói)?

## Nguồn

- Workers AI Whisper large v3 turbo: https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo
- Workers AI Deepgram nova-3: https://developers.cloudflare.com/workers-ai/models/nova-3/
- Workers AI Gemma 4 26B: https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
- Workers AI giá: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Azure Pronunciation Assessment: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment
- Azure hỗ trợ ngôn ngữ: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=pronunciation-assessment
- Azure giá Speech: https://azure.microsoft.com/en-us/pricing/details/speech/
- Gemini hiểu audio: https://ai.google.dev/gemini-api/docs/audio
- Thử nghiệm LLM nghe thanh điệu: https://yunusabd.github.io/mandarin-tones/
- Web Speech API `processLocally`: https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally
