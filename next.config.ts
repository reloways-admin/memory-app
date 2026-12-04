import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (the local Postgres) loads its own WASM and data files at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Never ship the local database, local photos or env files with a build.
  outputFileTracingExcludes: {
    "*": ["data/**", ".env*"],
  },
  // The demo's door stores the demo's photos and recordings when it starts (lib/demo-reset.ts):
  // only that page carries them.
  outputFileTracingIncludes: {
    "/demo": ["./demo/photos/**", "./demo/audio/**"],
  },
  poweredByHeader: false,
  experimental: {
    // The AI suggestions send small photos (about 50 KB each, up to 12) to a server action.
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          // A private place: keep it out of search engines.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // The microphone only for the site's own pages ("Record here", components/add/RecordingForm.tsx); never for anything embedded.
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
