import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  build: {
    rollupOptions: {
      output: {
        // Merge any chunk under 20KB into a neighboring one. Without this,
        // Rollup's automatic code-splitting produces dozens of tiny
        // per-component/icon files (a few hundred bytes each) that each
        // cost a full network round-trip — negligible on fast connections,
        // but very costly on slow/high-latency ones since it's pure
        // request overhead, not transfer size.
        experimentalMinChunkSize: 20000,
        manualChunks: {
          // Core framework — changes rarely, cached long-term by the browser.
          "react-vendor": ["react", "react-dom", "react/jsx-runtime", "react-router-dom"],
          // All Radix UI primitives behind shadcn/ui components, grouped
          // since they're used across most pages together.
          "ui-vendor": [
            "@radix-ui/react-accordion",
            "@radix-ui/react-alert-dialog",
            "@radix-ui/react-aspect-ratio",
            "@radix-ui/react-avatar",
            "@radix-ui/react-checkbox",
            "@radix-ui/react-collapsible",
            "@radix-ui/react-context-menu",
            "@radix-ui/react-dialog",
            "@radix-ui/react-dropdown-menu",
            "@radix-ui/react-hover-card",
            "@radix-ui/react-label",
            "@radix-ui/react-menubar",
            "@radix-ui/react-navigation-menu",
            "@radix-ui/react-popover",
            "@radix-ui/react-progress",
            "@radix-ui/react-radio-group",
            "@radix-ui/react-scroll-area",
            "@radix-ui/react-select",
            "@radix-ui/react-separator",
            "@radix-ui/react-slider",
            "@radix-ui/react-slot",
            "@radix-ui/react-switch",
            "@radix-ui/react-tabs",
            "@radix-ui/react-toast",
            "@radix-ui/react-toggle",
            "@radix-ui/react-toggle-group",
            "@radix-ui/react-tooltip",
          ],
          // Heavy chart library — only needed on Insights/admin pages, so
          // isolating it keeps it out of the path for regular visitors.
          "charts-vendor": ["recharts"],
          // Forms — only needed on pages with real forms (contact, admin).
          "forms-vendor": ["react-hook-form", "zod", "@hookform/resolvers"],
          // Supabase client — used app-wide but large enough to isolate
          // for its own long-term browser cache lifetime.
          "supabase-vendor": ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
