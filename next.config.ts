import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Invitation emails link to /staff/set-password (FRONTEND_URL + "staff/set-password").
      // Older links used /set-password; forward them, keeping ?uid=…&token=….
      { source: "/set-password", destination: "/staff/set-password", permanent: false },
    ];
  },
};

export default nextConfig;
