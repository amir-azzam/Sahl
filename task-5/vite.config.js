import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

// Used by "npm run dev": /admin goes to /admin/, and the terminal shows the admin address too.
const adminPage = {
  name: "admin-page",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const [path, query] = request.url.split("?");
      if (path !== "/admin") return next();
      response.writeHead(302, { Location: query ? `/admin/?${query}` : "/admin/" });
      response.end();
    });

    const printUrls = server.printUrls;
    server.printUrls = () => {
      printUrls();
      const urls = server.resolvedUrls;
      if (urls?.local[0]) console.log(`  ➜  Admin:   ${urls.local[0]}admin/`);
    };
  },
};

// Two pages in one project: the customer site (/) and the admin panel (/admin/).
export default defineConfig({
  plugins: [react(), tailwindcss(), adminPage],
  build: {
    rollupOptions: {
      input: {
        customer: resolve(__dirname, "index.html"),
        admin: resolve(__dirname, "admin/index.html"),
      },
    },
  },
});
