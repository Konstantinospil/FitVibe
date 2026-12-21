import { defineConfig } from "vite";
import prefresh from "@prefresh/vite";
import { fileURLToPath } from "node:url";

export default defineConfig(async () => {
  const root = fileURLToPath(new URL(".", import.meta.url));

  return {
    root,
    // Prefresh adds hot reload to the dev server; it does not change the build (ADR-060).
    plugins: [await prefresh()],
    // Set explicitly: without a runtime, @prefresh/vite falls back to classic JSX,
    // which calls an `h` that no component imports.
    oxc: { jsx: { runtime: "automatic" as const, importSource: "preact" } },
    // The app imports only preact/compat. Without this, Prefresh hooks into a
    // second, unbundled copy of preact and hot updates never reach the page.
    optimizeDeps: { include: ["preact"] },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
        react: "preact/compat",
        "react-dom/test-utils": "preact/test-utils",
        "react-dom": "preact/compat",
        "react/jsx-runtime": "preact/jsx-runtime",
      },
    },
    server: {
      port: 5174,
      proxy: {
        "/api": "http://localhost:4000",
      },
    },
    build: {
      minify: "esbuild" as const,
      target: "es2020",
      cssMinify: true,
      sourcemap: false,
    },
  };
});
