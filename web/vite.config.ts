import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs separately on :8080 (npm run dev:server).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8080" } },
  build: { sourcemap: false },
});
