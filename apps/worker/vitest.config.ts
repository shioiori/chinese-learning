import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL("./migrations", import.meta.url)));
  // Khoá VAPID riêng cho mỗi lần chạy test (không dùng khoá trong .dev.vars).
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const { kty, crv, x, y, d } = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // wrangler.jsonc khoá đăng ký; test cần tạo tài khoản nên mở lại (có test riêng cho trạng thái khoá).
            ALLOW_SIGNUP: "true",
            // Giai đoạn 9: test không gửi Web Push thật (test riêng của WebPushApi dùng fetch giả).
            NOTIFIER: "console",
            VAPID_PRIVATE_JWK: JSON.stringify({ kty, crv, x, y, d }),
          },
        },
      }),
    ],
    test: {
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/apply-migrations.ts"],
    },
  };
});
