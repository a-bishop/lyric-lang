import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

const WORKER = "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [svelte()],
  server: { proxy: { "/ingest": WORKER, "/jobs": WORKER, "/lyrics": WORKER, "/starters": WORKER, "/invites": WORKER, "/auth": WORKER } },
});
