import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@shared": fileURLToPath(new URL("./shared", import.meta.url)),
      "@worker": fileURLToPath(new URL("./worker", import.meta.url)),
      "@db": fileURLToPath(new URL("./db", import.meta.url)),
    },
  },
  server: {
    port: 5173,
  },
  /**
   * Two HTML entries on purpose (Admin Console PRD §6.3): the console is a
   * separate document, so none of its code can end up in the product bundle even
   * though both share the same Worker and design tokens.
   *
   * Scoped to the `client` environment: the Cloudflare plugin builds the Worker
   * as a second Rollup environment, and a top-level `rollupOptions.input` would
   * also be applied there, where an HTML file is not a valid entry.
   */
  environments: {
    client: {
      build: {
        rollupOptions: {
          input: {
            main: "index.html",
            admin: "admin.html",
          },
        },
      },
    },
  },
});
