import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4173,
    strictPort: true,
    // Canonical demo content lives in `demo/data/` at the repo root.
    fs: { allow: [resolve(__dirname, "..", "..")] }
  }
});
