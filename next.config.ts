import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Memoizes components and hooks at build time, so a state change re-renders only what depends on it.
  reactCompiler: true,
  // The backend needs the final slash on most paths and forbids it on a few, so `/api/...` must
  // arrive exactly as it was sent. proxy.ts still redirects page addresses that end in a slash.
  skipTrailingSlashRedirect: true,
  images: {
    // The logo lives on S3 as a 58 KB PNG with no cache headers; let next/image resize and cache it.
    remotePatterns: [new URL("https://eldorado-s3.s3.eu-north-1.amazonaws.com/**")],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  async redirects() {
    return [
      // Invitation emails link to /staff/set-password (FRONTEND_URL + "staff/set-password").
      // Older links used /set-password; forward them, keeping ?uid=…&token=….
      { source: "/set-password", destination: "/staff/set-password", permanent: false },
    ];
  },
};

export default nextConfig;
