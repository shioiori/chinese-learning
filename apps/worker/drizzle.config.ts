import { defineConfig } from "drizzle-kit";

// Chỉ dùng để sinh file SQL migration. Áp dụng migration bằng wrangler (xem package.json).
export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/db/schema.ts", "./src/db/schema-content.ts", "./src/db/schema-learning.ts", "./src/db/schema-onboarding.ts", "./src/db/schema-daily.ts", "./src/db/schema-questions.ts", "./src/db/schema-progress.ts", "./src/db/schema-notify.ts", "./src/db/schema-assessment.ts"],
  out: "./migrations",
});
