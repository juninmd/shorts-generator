import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { addMissingOrigin } from "./dev-proxy";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
        configure: (proxy) => proxy.on("proxyReq", addMissingOrigin),
      },
    },
  },
});
