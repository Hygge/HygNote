import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import process from "node:process";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: "system-chinese-fonts",
      enforce: "pre",
      transform(css, id) {
        if (!id.endsWith("/animal-island-ui/dist/index.css")) return;
        // Keep Nunito and let the WebView use local CJK fonts.
        return css.replace(/@font-face\s*\{[^}]*font-family:\s*["']?Noto Sans SC["']?\s*;[^}]*\}/gi, "");
      },
    },
  ],

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
