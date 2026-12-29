import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// GitHub Pages project-sites are served from a sub-path equal to the repo name.
// We default the base path to "/FinanceOS/" (repository name) and allow override
// via VITE_BASE_PATH. For local dev and custom domains the empty string works.
const base = process.env.VITE_BASE_PATH ?? "/FinanceOS/";

export default defineConfig({
  base,
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "tests/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "dist", "tests/rules/**"],
    coverage: {
      provider: "v8",
      include: ["src/domain/**"],
    },
  },
});
