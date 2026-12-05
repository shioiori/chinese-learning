// Sinh cặp khoá VAPID (EC P-256) cho Web Push, xuất khoá riêng dạng JWK một dòng.
// Khoá công khai được server suy ra từ JWK (x, y) và gửi cho trình duyệt, không cần cấu hình riêng.
//
// Cách dùng (trong apps/worker):
//   node scripts/vapid-keygen.mjs --dev-vars                              # ghi / thay VAPID_PRIVATE_JWK trong .dev.vars (local)
//   node scripts/vapid-keygen.mjs | npx wrangler secret put VAPID_PRIVATE_JWK   # đặt secret cho production
//
// Khoá không bao giờ được in ra màn hình khi dùng --dev-vars. Đổi khoá thì mọi thiết bị đã bật thông báo
// phải bật lại (đăng ký cũ gắn với khoá công khai cũ).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const { kty, crv, x, y, d } = await crypto.subtle.exportKey("jwk", privateKey);
const jwk = JSON.stringify({ kty, crv, x, y, d });

if (process.argv.includes("--dev-vars")) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".dev.vars");
  const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/) : [];
  const kept = lines.filter((l) => !l.startsWith("VAPID_PRIVATE_JWK="));
  while (kept.length && kept.at(-1) === "") kept.pop();
  kept.push(`VAPID_PRIVATE_JWK='${jwk}'`, "");
  fs.writeFileSync(file, kept.join("\n"));
  console.error(`Đã ghi VAPID_PRIVATE_JWK vào ${path.relative(process.cwd(), file)}`);
} else {
  process.stdout.write(jwk);
}
