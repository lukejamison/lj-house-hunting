import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["node:sqlite"],
  transpilePackages: ["mapbox-gl"],
};

export default nextConfig;
