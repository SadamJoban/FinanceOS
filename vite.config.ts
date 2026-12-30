import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// GitHub Pages project-sites are served from a sub-path equal to the repo name.
// Builds default to "/FinanceOS/" (override with VITE_BASE_PATH); the dev
// server serves from "/" so sandbox previews and local dev work at the root.
export default defineConfig(({ command }) => ({
  base: command === "build" ? (process.env.VITE_BASE_PATH ?? "/FinanceOS/") : "/",
  plugins: [react()],
  server: {
    // Dev-only: allow the sandbox preview host. Production is static hosting.
    allowedHosts: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          firebase: ["firebase/app", "firebase/auth", "firebase/firestore", "firebase/app-check"],
          charts: ["recharts"],
        },
      },
    },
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
}));
