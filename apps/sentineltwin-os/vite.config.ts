import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5105,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4105",
        changeOrigin: true,
      },
    },
  },
});
