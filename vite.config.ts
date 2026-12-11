import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  },
  build: {
    rollupOptions: {
      output: {
        // Vite 8 bundles with Rolldown, which only accepts manualChunks as a function.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](recharts[\\/]|d3-|victory-vendor)/.test(id)) return "charts";
          if (/[\\/]node_modules[\\/](react[\\/]|react-dom[\\/]|@tanstack[\\/]react-query[\\/]|scheduler)/.test(id)) return "react";
          if (/[\\/]node_modules[\\/](lucide-react[\\/])/.test(id)) return "icons";
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:4174",
        changeOrigin: true
      }
    }
  },
  preview: {
    port: 4173
  }
});
