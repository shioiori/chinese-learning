import { defineConfig } from "drizzle-kit";

// Chỉ dùng để sinh file SQL migration. Áp dụng migration bằng wrangler (xem package.json).
export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/db/schema.ts", "./src/db/schema-content.ts", "./src/db/schema-learning.ts"],
  out: "./migrations",
});
