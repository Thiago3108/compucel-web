import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // En desarrollo /api va al backend local: mismo origen, la cookie de sesión funciona igual
    // que en producción (donde FastAPI sirve esta web).
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
