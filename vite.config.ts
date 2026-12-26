import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { devPort, host, loginPath, port } from "./src/server/address.ts";

export default defineConfig({
  plugins: [react()],
  server: {
    host,
    port: devPort,
    strictPort: true,
    proxy: { "/api": `http://${host}:${port}`, [loginPath]: `http://${host}:${port}` },
  },
  build: { outDir: "dist/web" },
});
