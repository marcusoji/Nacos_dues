import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: {
    port: 5173,
    proxy: {
      // Lets the dev server call relative /api/* paths without CORS
      // friction; production instead sets VITE_API_URL to the deployed
      // backend origin (see src/lib/api.ts).
      "/api": { target: "http://localhost:4000", changeOrigin: true },
    },
  },
});
