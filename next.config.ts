import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (the local Postgres) loads its own WASM and data files at runtime; the face models'
  // runtime (onnxruntime-node) and sharp are native and stay outside the bundle too.
  serverExternalPackages: ["@electric-sql/pglite", "onnxruntime-node", "sharp"],
  // Never ship the local database, local photos or env files with a build. Of the face models'
  // runtime, only the Linux x64 files are needed on the server (Vercel); the rest would pass its size limit.
  outputFileTracingExcludes: {
    "*": [
      "data/**",
      ".env*",
      "node_modules/onnxruntime-node/bin/napi-v6/darwin/**",
      "node_modules/onnxruntime-node/bin/napi-v6/win32/**",
      "node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**",
    ],
  },
  // The demo's door stores the demo's photos and recordings when it starts (lib/demo-reset.ts):
  // only that page carries them.
  outputFileTracingIncludes: {
    "/demo": ["./demo/photos/**", "./demo/audio/**"],
    // The face model (lib/face-server.ts): only the job and the look while adding photos carry the models.
    // Its runtime loads its Linux x64 files by a path made at run time, which the tracing can't follow.
    "/api/news/faces": ["./models/faces/*.onnx", "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*"],
    "/api/faces/look": ["./models/faces/*.onnx", "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*"],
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
      {
        // A memory's page may show inside the site itself, beside the timeline (components/SidePeek.tsx);
        // never inside another site. (A later rule wins over the one above for the same header.)
        source: "/m/:id",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
      {
        // A note's own page, beside the timeline in the same panel (app/notes/[id]).
        source: "/notes/:id",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
};

export default nextConfig;
