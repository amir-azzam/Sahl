import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Two pages in one project: the customer site (/) and the admin panel (/admin/).
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        customer: resolve(__dirname, "index.html"),
        admin: resolve(__dirname, "admin/index.html"),
      },
    },
  },
});
