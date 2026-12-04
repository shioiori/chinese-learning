import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Khi dev: Vite phục vụ SPA ở :5173, chuyển /api và /webhook sang `wrangler dev` (:8787).
// Khi deploy: Worker phục vụ cả SPA (thư mục dist) lẫn API.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/webhook": "http://127.0.0.1:8787",
    },
  },
});
