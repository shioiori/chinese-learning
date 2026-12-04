import { base64ToBytes, bytesToBase64, timingSafeEqual } from "./encoding";

// PLAN.md mục 10: PBKDF2-SHA256, ≥100k vòng, salt riêng, WebCrypto.
// Cloudflare Workers giới hạn PBKDF2 tối đa 100.000 vòng, nên dùng đúng mức này.
export const PBKDF2_ITERATIONS = 100_000;
const HASH_BITS = 256;
const SALT_BYTES = 16;

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** Trả về { hash, salt } để lưu vào users. hash có dạng "pbkdf2-sha256$<vòng>$<base64>". */
export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derive(password, salt, PBKDF2_ITERATIONS);
  return {
    hash: `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${bytesToBase64(derived)}`,
    salt: bytesToBase64(salt),
  };
}

export async function verifyPassword(password: string, stored: string, saltB64: string): Promise<boolean> {
  const [algo, iterStr, hashB64] = stored.split("$");
  const iterations = Number(iterStr);
  if (algo !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations <= 0 || !hashB64) {
    return false;
  }
  const derived = await derive(password, base64ToBytes(saltB64), iterations);
  return timingSafeEqual(derived, base64ToBytes(hashB64));
}

// Hash giả để khi tài khoản không tồn tại vẫn tốn thời gian như thật (không lộ tài khoản nào đã đăng ký).
const DUMMY_SALT = "AAAAAAAAAAAAAAAAAAAAAA==";
const DUMMY_HASH = `pbkdf2-sha256$${PBKDF2_ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;
export async function burnPasswordCheck(password: string): Promise<void> {
  await verifyPassword(password, DUMMY_HASH, DUMMY_SALT);
}
