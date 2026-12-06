import { fileURLToPath } from "node:url";
import { build } from "esbuild";

await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  entryPoints: {
    "analytics-funnel.v2": "app/analytics-funnel.tsx",
    "plans-pricing.v1": "app/plans-pricing.tsx",
    "app-sidebar.v1": "app/sidebar.ts",
    "mobile-navigation.v1": "app/mobile-navigation.tsx",
    "app-referrals.v1": "app/referrals.js",
    "search-flux-loader.v1": "app/search-flux-loader.tsx",
    "landing-faq.v1": "app/landing-faq.tsx",
    "neon-auth-client.v1": "app/neon-auth-client.js",
    "auth-loader.v1": "app/auth-loader.tsx",
  },
  outdir: "public",
  format: "esm",
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "es2020",
});

