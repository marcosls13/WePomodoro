import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), basicSsl()],
  server: {
    allowedHosts: true,
    proxy: {
      "/api": "http://backend:3000",
      "/socket.io": { target: "http://backend:3000", ws: true },
    },
  },
});
