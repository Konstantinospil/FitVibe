import { defineConfig } from "vite";
import prefresh from "@prefresh/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { configDefaults } from "vitest/config";
import { resolve as pathResolve } from "node:path";

// JSX for the Preact builds (client-only build, dev server, Preact test pilot).
// Set explicitly: without a runtime, @prefresh/vite falls back to classic JSX,
// which calls an `h` that no component imports.
export const PREACT_JSX = { runtime: "automatic", importSource: "preact" } as const;

// Font files are never inlined. Their @font-face rules use unicode-range, so the
// browser fetches a subset only when text in that range is rendered. Inlined as
// base64, a subset is downloaded with its script on every page instead: the
// 11 KB Greek Roboto Flex subset was the last request before LCP on every
// authenticated route in Lighthouse's simulation (issue 634, H13).
export const INLINE_ASSET_LIMIT_BYTES = 16384;
const FONT_FILE = /\.(woff2?|ttf|otf|eot)(\?.*)?$/i;
export function shouldInlineAsset(filePath: string, content: Buffer): boolean | undefined {
  if (FONT_FILE.test(filePath)) {
    return false;
  }
  return content.length < INLINE_ASSET_LIMIT_BYTES;
}

// "shared-small" groups small, shared leaf modules (icons, layout, form pieces,
// constants, math and unit helpers) into one chunk that every page loads with the
// shell, to save round trips (issue 634). The unit helpers import only
// config/trainingSurfaces and lib/math, which the shell already loads, so they add
// no request; outside it, Settings downloaded the whole "workout-editing" chunk
// for its body-weight field. The query keys and the planned start hold a constant or
// one function and import nothing; alone, each was a request of 60 to 130 bytes. The same
// goes for downloadBlob, which Insights and the consent dialog share, for returnPath,
// which the sign-in page and the signed-in routes share, and for the paths and names of
// share links, badges and workouts, and for the lists of Vibes and body parts (exerciseTerms).
// The nod icon and the idle scheduler are used by shared components, and the idempotency key
// by Settings and the live workout: alone, they were requests of 90 to 300 bytes.
const SHARED_SMALL_MODULES =
  /[\\/]((src[\\/](components|contexts|hooks|layouts|constants|lib[\\/](math|units))|node_modules[\\/].*lucide-react)[\\/]|src[\\/](exerciseTerms|assets[\\/]nod(_dark)?|utils[\\/](downloadBlob|idempotency|idleScheduler)|lib[\\/](auth[\\/]returnPath|badges[\\/]badgeText|social[\\/]shareLinks|measurements[\\/]queryKey|feed[\\/]feedQuery|scheduling[\\/]calendarQuery|sessions[\\/](plannedStart|sessionPaths)))\.)/;
// Small modules that import training or media libraries (set metrics,
// photo helpers, the exercise catalogue, the tracking and share link APIs) stay out of it, so their imports are not
// downloaded on every page. Grouped there, they pushed public and signed-in pages
// over the LCP budget; Rolldown now places them with the pages that use them.
const WORKOUT_EDITING_MODULES =
  /[\\/]src[\\/](components[\\/]composites[\\/](DistanceField|ExercisePicker|SetMetricInputFields)\.|hooks[\\/]useLoadUnit\.|lib[\\/]forms[\\/]|lib[\\/]units[\\/](distance|exerciseDistanceUnit|useSetUnits)\.)/;
const SHARED_MODULES_WITH_IMPORTS =
  /[\\/]src[\\/](components[\\/](composites[\\/](UnitField|DistanceField|ExercisePicker|ImageFilePicker|WorkoutPhotoField|SessionResultPanel|SessionIntakePanel|WorkoutEditor|WorkoutStructure|ShareLinkField|SetMetricInputFields|WorkoutTimeFields)\.|profile[\\/](?!loadMeasurementsPanel\.)|tracking[\\/]TrackingConsentGate\.)|hooks[\\/]useLoadUnit\.|lib[\\/]units[\\/](bodyWeight|height|pair|distance|exerciseDistanceUnit|useSetUnits)\.)/;

// The account form pieces Settings and Complete registration load together (image
// picker, date of birth, account limits), as one request instead of three. The body
// weight field is with them: as two requests of its own it cost Settings its LCP budget.
const ACCOUNT_FORM_MODULES =
  /[\\/]src[\\/](components[\\/]composites[\\/](UnitField|ImageFilePicker)\.|config[\\/](account|media)\.|lib[\\/](account[\\/]dateOfBirth|media[\\/]imageFile|units[\\/](bodyWeight|height|pair))\.)/;

// The query and mutation hooks and the pages' data settings, which every signed-in page
// needs at start-up. Without a group, Rolldown splits them by which pages use which hook,
// and each split costs all of these pages a request before their largest paint. The signed-in
// user's id belongs here too: it uses these hooks and the API client every page has anyway.
const PAGE_DATA_MODULES =
  /[\\/](src[\\/](config[\\/]trainingSurfaces|lib[\\/]auth[\\/]useCurrentUserId)|@tanstack[\\/](react-query|query-core)[\\/].*[\\/](QueryClientProvider|useQuery|useBaseQuery|useMutation|queryObserver|mutationObserver|suspense|errorBoundaryUtils|IsRestoringProvider|QueryErrorResetBoundary))\./;

// The Vibe level format, the Vibeform API and the base form codes, which Dashboard,
// Insights and Settings share in different pairs: one request instead of a tiny one each.
const VIBE_HELPER_MODULES =
  /[\\/]src[\\/]lib[\\/](vibes[\\/]level|vibeform[\\/](api|templates[\\/]codes))\./;

// The consent question, the tracking API and its query keys, which the Journal needs
// before its largest paint: one request instead of three small ones.
const TRACKING_MODULES =
  /[\\/]src[\\/](components[\\/]tracking[\\/]TrackingConsentGate|lib[\\/]tracking[\\/]tracking|services[\\/]trackingApi)\./;

export default defineConfig(async () => {
  const isVitest = process.env.VITEST === "true";
  const isSSR = process.env.SSR === "true";
  const coverageEnabled =
    process.env.VITEST_COVERAGE === "true" ||
    process.argv.includes("--coverage") ||
    process.argv.some((arg) => arg.startsWith("--coverage="));
  const root = fileURLToPath(new URL(".", import.meta.url));
  const workspaceRoot = pathResolve(root, "../..");

  // Vitest 4 removed poolOptions/maxThreads. Limit workers with maxWorkers instead.
  // Keep the old env var as a temporary compatibility fallback.
  const maxWorkers = process.env.VITEST_MAX_WORKERS
    ? parseInt(process.env.VITEST_MAX_WORKERS, 10)
    : process.env.VITEST_MAX_THREADS
      ? parseInt(process.env.VITEST_MAX_THREADS, 10)
      : 4;

  // For SSR, we need React (not Preact) since we're using react-dom/server
  // For tests, we use React
  // For client builds with SSR, we must use React for hydration to work
  // For client-only builds, we can use Preact for smaller bundle size
  // Note: When SSR is enabled, both server and client must use React
  const useReact = isVitest || isSSR || process.env.USE_REACT === "true";

  return {
    root,
    // Prefresh adds hot reload to the dev server; it does not change the build (ADR-060).
    plugins: useReact ? [react()] : [await prefresh()],
    ...(useReact
      ? {}
      : {
          oxc: { jsx: PREACT_JSX },
          // The app imports only preact/compat. Without this, Prefresh hooks into a
          // second, unbundled copy of preact and hot updates never reach the page.
          optimizeDeps: { include: ["preact"] },
        }),
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
        // Explicitly resolve testing libraries for setup files in tests/frontend/
        ...(isVitest
          ? {
              "react/jsx-dev-runtime": pathResolve(root, "node_modules/react/jsx-dev-runtime.js"),
              "react/jsx-runtime": pathResolve(root, "node_modules/react/jsx-runtime.js"),
              "react-dom": pathResolve(root, "node_modules/react-dom"),
              react: pathResolve(root, "node_modules/react"),
              "@testing-library/jest-dom": pathResolve(
                root,
                "node_modules/@testing-library/jest-dom",
              ),
              "@testing-library/react": pathResolve(root, "node_modules/@testing-library/react"),
              "@testing-library/user-event": pathResolve(
                root,
                "node_modules/@testing-library/user-event",
              ),
              "@testing-library/dom": pathResolve(root, "node_modules/@testing-library/dom"),
              "react-router-dom": pathResolve(root, "node_modules/react-router-dom"),
              "react-router": pathResolve(root, "node_modules/react-router"),
              "@remix-run/router": pathResolve(root, "node_modules/@remix-run/router"),
              i18next: pathResolve(root, "node_modules/i18next"),
              "react-i18next": pathResolve(root, "node_modules/react-i18next"),
              "@tanstack/react-query": pathResolve(root, "node_modules/@tanstack/react-query"),
              "axios-mock-adapter": pathResolve(root, "node_modules/axios-mock-adapter"),
              // Resolve relative imports from tests/frontend/ to apps/frontend/src/
              // This allows tests in tests/frontend/ to use ../src to import from apps/frontend/src/
              "../src": pathResolve(root, "src"),
              // Also handle imports from tests/frontend subdirectories
              "../../src": pathResolve(root, "src"),
            }
          : {}),
        // For SSR, we must use React (not Preact) for react-dom/server to work
        // Only use Preact aliases for client builds when not doing SSR
        ...(isVitest || isSSR
          ? {}
          : {
              react: "preact/compat",
              "react-dom/test-utils": "preact/test-utils",
              "react-dom": "preact/compat",
              "react/jsx-runtime": "preact/jsx-runtime",
            }),
      },
      // Ensure node_modules resolution works for setup files outside the app directory
      // Include both frontend's node_modules and workspace root node_modules
      // Prioritize frontend's node_modules for test dependencies
      modules: [
        pathResolve(root, "node_modules"),
        pathResolve(workspaceRoot, "node_modules"),
        "node_modules",
      ],
      preserveSymlinks: false,
      // Ensure proper resolution of dependencies when tests are in tests/frontend
      dedupe: ["@testing-library/react", "@testing-library/jest-dom", "axios-mock-adapter"],
    },
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: "../../tests/frontend/setupTests.ts",
      include: ["../../tests/frontend/**/*.test.{ts,tsx}"],
      exclude: [
        "../../tests/frontend/**/*.spec.{ts,tsx}",
        "../../tests/frontend/preact/**",
        "../../tests/frontend/visual/**",
        "../../tests/frontend/e2e/**",
        "archive/**",
      ],
      css: true,
      // Vitest 4 defaults to forks; use it explicitly because it is more robust
      // for jsdom-heavy suites on Windows than the old threads pool.
      pool: "forks",
      maxWorkers,
      isolate: true,
      // Enable test-level parallelization within files (use with caution if tests share state)
      sequence: {
        shuffle: false,
        concurrent: false, // Disabled to prevent DOM pollution from concurrent tests
      },
      testTimeout: 30000, // 30 second timeout per test (increased to catch slow tests)
      hookTimeout: 15000, // 15 second timeout for hooks (increased for i18n loading)
      teardownTimeout: 15000, // 15 second timeout for teardown (increased for cleanup)
      forceRerunTriggers: ["**/src/**", "**/tests/**"],
      // Ensure dependencies are resolved correctly for setup files
      // Inline all test dependencies to ensure they're resolved from the correct node_modules
      server: {
        deps: {
          inline: [
            // Explicit package names first
            "@testing-library/jest-dom",
            "@testing-library/react",
            "@testing-library/user-event",
            "@testing-library/dom",
            "react-router-dom",
            "react-router",
            "@remix-run/router",
            "i18next",
            "react-i18next",
            "@tanstack/react-query",
            "axios-mock-adapter",
            "axios",
            // Regex patterns to catch all sub-packages
            /^@testing-library\//,
            /^vitest\//,
            /^react-router/,
            /^@remix-run\//,
            /^@tanstack\//,
          ],
        },
      },
      coverage: {
        ...(coverageEnabled ? { enabled: true as const } : {}),
        provider: "istanbul" as const,
        reporter: ["text", "html", "json", "json-summary", "lcov"],
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          ...(configDefaults.coverage.exclude || []),
          "src/main.tsx",
          "archive/**",
          "src/components/admin/AdminStats.tsx",
        ],
        reportsDirectory: pathResolve(root, "coverage"),
        tempDirectory: pathResolve(root, "coverage", ".tmp"),
        clean: true,
        cleanOnRerun: true,
        reportOnFailure: true,
      },
    },
    server: {
      port: 5173,
      proxy: {
        "/api": "http://localhost:4000",
      },
    },
    preview: {
      // Allow Docker/CI hosts to hit `vite preview` (Vite 6 blocks unknown Host headers).
      allowedHosts: true as const,
    },
    build: {
      // Optimize build for performance
      minify: "esbuild" as const,
      target: "es2020",
      cssMinify: true,
      sourcemap: false,
      // SSR builds output to dist/server, client builds to dist/client
      outDir: isSSR ? "dist/server" : "dist/client",
      manifest: !isSSR,
      // Reduce bundle size by optimizing module resolution
      modulePreload: {
        polyfill: false, // Disable module preload polyfill to reduce size
      },
      // Improve performance with better chunk size limits
      chunkSizeWarningLimit: 250, // Reduce warning threshold to catch large chunks earlier
      // Improve loading performance with better chunking strategy
      rollupOptions: {
        // The session prefetch is its own import-free entry, loaded async from
        // <head> so its reads start before the app bundle has downloaded. The
        // app imports the same chunk, so both share one module instance.
        ...(isSSR
          ? {}
          : {
              input: {
                index: pathResolve(root, "index.html"),
                sessionPrefetch: pathResolve(root, "src/utils/authenticatedPrefetch.ts"),
              },
            }),
        output: {
          // Optimize chunk splitting for better caching and loading
          // Let Rollup derive dependency chunks from the actual module graph.
          // Manually forcing interdependent runtime packages into named vendor
          // chunks caused circular initialization order failures in production.
          // Optimize chunk file names for better caching
          // For SSR, output to server directory structure
          // Under the CI Lighthouse profile (HTTP/1.1, 6 connections, 150 ms
          // RTT) every request costs roughly a round trip, and most pages
          // loaded 13-16 shared chunks under 2 KB (icons, small components).
          // Group only *small, shared* app/icon modules into one chunk.
          // includeDependenciesRecursively: false keeps their dependencies
          // (React, router, ...) where Rolldown put them, so module
          // initialisation order is unchanged (issue 634).
          ...(isSSR
            ? {}
            : {
                codeSplitting: {
                  includeDependenciesRecursively: false,
                  groups: [
                    // The pieces the workout editor and Log always load together
                    // (exercise picker, load units, set fields), as one request
                    // instead of several tiny ones on Plan, Library and Log.
                    {
                      name: "workout-editing",
                      test: WORKOUT_EDITING_MODULES,
                      minShareCount: 2,
                      // Room for the set fields (lib/forms/setMetrics): left out, they
                      // become a chunk that imports this one and is imported by it.
                      maxModuleSize: 8192,
                    },
                    {
                      name: "account-forms",
                      test: ACCOUNT_FORM_MODULES,
                      minShareCount: 2,
                      maxModuleSize: 4096,
                    },
                    { name: "page-data", test: PAGE_DATA_MODULES, minShareCount: 2 },
                    {
                      name: "vibe-helpers",
                      test: VIBE_HELPER_MODULES,
                      minShareCount: 2,
                      maxModuleSize: 4096,
                    },
                    {
                      name: "tracking",
                      test: TRACKING_MODULES,
                      minShareCount: 2,
                      maxModuleSize: 4096,
                    },
                    {
                      name: "shared-small",
                      test: (id: string) =>
                        SHARED_SMALL_MODULES.test(id) && !SHARED_MODULES_WITH_IMPORTS.test(id),
                      minShareCount: 2,
                      maxModuleSize: 4096,
                    },
                  ],
                },
              }),
          chunkFileNames: isSSR ? "[name]-[hash].js" : "assets/js/[name]-[hash].js",
          entryFileNames: isSSR ? "[name]-[hash].js" : "assets/js/[name]-[hash].js",
          assetFileNames: isSSR
            ? "assets/[ext]/[name]-[hash].[ext]"
            : "assets/[ext]/[name]-[hash].[ext]",
        },
      },
      // Enable tree shaking with more aggressive settings
      treeshake: {
        moduleSideEffects: (id: string) => {
          // Preserve third-party package side effects. Some dependencies perform
          // runtime feature detection and adapter setup during module evaluation.
          if (id.includes("node_modules")) {
            return true;
          }
          // CSS and JSON imports are also intentionally side-effectful.
          if (id.includes(".css") || id.includes(".json")) {
            return true;
          }
          return false;
        },
        preset: "recommended",
        // Keep Rollup's safe defaults for property reads and try/catch blocks.
        // Over-aggressive deoptimization settings broke Axios in the production bundle.
        propertyReadSideEffects: true,
        tryCatchDeoptimization: true,
      },
      // Enable compression reporting for monitoring
      reportCompressedSize: true,
      // Inline assets smaller than 16KB to reduce HTTP requests, except fonts.
      assetsInlineLimit: shouldInlineAsset,
      // Enable CSS code splitting to load only necessary CSS per route, improving LCP
      cssCodeSplit: true,
      // Optimize for faster initial load by reducing initial bundle size
      commonjsOptions: {
        include: [/node_modules/],
        transformMixedEsModules: true,
      },
      // Reduce initial bundle size by using dynamic imports for non-critical code
      // This helps with code splitting and lazy loading
      experimental: {
        renderBuiltUrl(_filename: string) {
          // Use relative URLs for better caching
          return { relative: true };
        },
      },
    },
    // SSR configuration
    ssr: {
      // Don't externalize these packages for SSR - bundle them
      // These are needed for SSR rendering
      noExternal: [
        "react",
        "react-dom",
        "react-router-dom",
        "react-router",
        "@tanstack/react-query",
        "react-i18next",
        "i18next",
        "zustand",
        // Internal modules should be bundled
        /^@fitvibe\//,
      ],
      // Externalize large dependencies that don't need to be in the SSR bundle
      // These will be resolved from node_modules at runtime
      external: [
        // Express is provided by the server runtime
        "express",
        // Node.js built-ins
        "node:fs",
        "node:path",
        "node:url",
        "node:stream",
      ],
      // Optimize SSR bundle output
      resolve: {
        // Don't bundle dev dependencies for SSR
        conditions: ["node", "production"],
      },
    },
  };
});
