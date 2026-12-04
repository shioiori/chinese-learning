# Học tiếng Trung HSK (1 → 5, chuẩn HSK 3.0)

Kế hoạch và quyết định thiết kế: xem [PLAN.md](PLAN.md).

## Cấu trúc

```
apps/web        React SPA (Vite, Tailwind, React Router, TanStack Query)
apps/worker     Cloudflare Worker (Hono) — API, cron, phục vụ SPA đã build; D1 + Drizzle
packages/shared Zod schema, kiểu dữ liệu, hằng số dùng chung
```

## Chạy local

```bash
npm install
npm run db:migrate:local   # tạo bảng trong D1 local (.wrangler/)
npm run dev                # web: http://localhost:5173 ; worker: http://127.0.0.1:8787
```

Thử cron khi dev (giờ UTC):

```bash
curl "http://127.0.0.1:8787/__scheduled?cron=0+13+*+*+*"
```

## Kiểm tra

```bash
npm run typecheck
npm test
npm run build
```

## Database

- Sửa schema trong `apps/worker/src/db/schema.ts`
- `npm run db:generate` → sinh file SQL trong `apps/worker/migrations/`
- `npm run db:migrate:local` / `npm run db:migrate:remote`

## Deploy lên Cloudflare (lần đầu)

```bash
npx wrangler login
npx wrangler d1 create chinese-learning     # dán database_id vào apps/worker/wrangler.jsonc
npx wrangler kv namespace create KV         # dán id vào kv_namespaces trong wrangler.jsonc (rate limit đăng nhập)
npm run db:migrate:remote
npm run deploy
```

## Đăng nhập & khoá đăng ký

- Đăng ký cần tên hiển thị, tên đăng nhập, email, mật khẩu (đều bắt buộc). Đăng nhập bằng tên đăng nhập hoặc email. Mật khẩu tối thiểu 8 ký tự.
- Sau khi tạo xong tài khoản của mình, đặt `ALLOW_SIGNUP` thành `"false"` trong `apps/worker/wrangler.jsonc` (mục `vars`) rồi deploy lại để khoá đăng ký.
- Quên mật khẩu: tạm thời reset bằng `wrangler d1 execute` (chưa có gửi email).
