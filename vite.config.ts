import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/backend": {
        target: process.env.RAHA_DEV_API_TARGET || "http://127.0.0.1:4100",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/backend/, ""),
        // Local Vite proxy only; deployed cross-origin clients use ALLOWED_ORIGINS.
        configure: (proxy) => {
          proxy.on("proxyReq", (request) => request.removeHeader("origin"));
        },
      },
    },
  },
  build: { target: "es2020", sourcemap: false },
});
