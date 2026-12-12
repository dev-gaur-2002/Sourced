import type { NextConfig } from "next";

// The API is its own Vercel project. Proxying /api/* to it keeps the site on one origin: no CORS.
const config: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:4000"}/api/:path*` }];
  },
};

export default config;
