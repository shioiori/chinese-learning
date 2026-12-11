#!/usr/bin/env node
// Tạo / cập nhật tài khoản admin duy nhất (PLAN.md mục 16).
// Mật khẩu KHÔNG ghi vào repo: truyền qua biến môi trường ADMIN_PASSWORD.
//
//   (PowerShell) $env:ADMIN_PASSWORD = '...'; node scripts/create-admin.mjs --local  --username <tên> --email <email>
//   (PowerShell) $env:ADMIN_PASSWORD = '...'; node scripts/create-admin.mjs --remote --username <tên> --email <email>
//
// Chạy trong apps/worker. Băm PBKDF2-SHA256 đúng định dạng của src/lib/password.ts, ghi SQL ra file tạm,
// chạy `wrangler d1 execute`, rồi xoá file tạm.
// - Tên đăng nhập đã là admin: cập nhật email + mật khẩu.
// - Tên đăng nhập / email đang thuộc tài khoản người học: KHÔNG đụng tới (báo lỗi), để không biến tài khoản học thành admin.
// - Các admin khác (nếu có) bị hạ về người học, để chỉ còn đúng một admin.
import { execFileSync } from "node:child_process";
import { randomBytes, webcrypto } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const ITERATIONS = 100_000; // = PBKDF2_ITERATIONS trong src/lib/password.ts

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const remote = process.argv.includes("--remote");
const local = process.argv.includes("--local");
const username = arg("username")?.trim().toLowerCase();
const email = arg("email")?.trim().toLowerCase();
const displayName = arg("name")?.trim() || "Admin";
const password = process.env.ADMIN_PASSWORD;

if (remote === local || !username || !email || !password) {
  console.error("Cách dùng: ADMIN_PASSWORD=... node scripts/create-admin.mjs (--local | --remote) --username <tên> --email <email> [--name <tên hiển thị>]");
  process.exit(1);
}
if (!/^[a-z][a-z0-9_.]{2,31}$/.test(username)) {
  console.error("Tên đăng nhập không hợp lệ (3–32 ký tự a-z, số, _ hoặc ., bắt đầu bằng chữ cái).");
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Email không hợp lệ.");
  process.exit(1);
}
if (password.length < 8) {
  console.error("Mật khẩu tối thiểu 8 ký tự.");
  process.exit(1);
}

const salt = randomBytes(16);
const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256);
const hash = `pbkdf2-sha256$${ITERATIONS}$${Buffer.from(bits).toString("base64")}`;
const saltB64 = salt.toString("base64");

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = `
INSERT INTO users (username, email, display_name, password_hash, password_salt, role)
VALUES (${q(username)}, ${q(email)}, ${q(displayName)}, ${q(hash)}, ${q(saltB64)}, 'admin')
ON CONFLICT(username) DO UPDATE SET
  email = excluded.email, password_hash = excluded.password_hash, password_salt = excluded.password_salt
WHERE users.role = 'admin';
UPDATE users SET role = 'user'
WHERE role = 'admin' AND username <> ${q(username)}
  AND EXISTS (SELECT 1 FROM users WHERE username = ${q(username)} AND role = 'admin');
`;

// Gọi thẳng wrangler bằng node (không qua shell) để đường dẫn / câu lệnh có dấu cách không bị tách.
const wranglerBin = join(dirname(createRequire(import.meta.url).resolve("wrangler/package.json")), "bin", "wrangler.js");
const wrangler = (args) =>
  execFileSync(process.execPath, [wranglerBin, "d1", "execute", "DB", remote ? "--remote" : "--local", ...args], {
    encoding: "utf8",
    stdio: ["inherit", "pipe", "inherit"],
  });

const dir = mkdtempSync(join(tmpdir(), "cl-admin-"));
try {
  const file = join(dir, "admin.sql");
  writeFileSync(file, sql, "utf8");
  wrangler([`--file=${file}`, "--yes"]);
} catch (e) {
  console.error("Lỗi khi ghi vào D1 (email có thể đang thuộc tài khoản khác):", e.message);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const out = wrangler(["--json", "--command", `SELECT username, email, role FROM users WHERE username = ${q(username)} OR role = 'admin'`]);
const rows = JSON.parse(out)[0]?.results ?? [];
console.log(rows);
const me = rows.find((r) => r.username === username);
if (!me || me.role !== "admin") {
  console.error(
    me
      ? `Không tạo được admin: tên đăng nhập "${username}" đang là tài khoản người học. Không thay đổi gì.`
      : `Không tạo được admin: email "${email}" đang thuộc tài khoản khác. Không thay đổi gì.`,
  );
  process.exit(1);
}
console.log(`Xong: ${username} là admin duy nhất (${remote ? "production" : "local"}).`);
