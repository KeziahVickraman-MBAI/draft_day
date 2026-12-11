import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // prompts/ is read at runtime by the API routes
  outputFileTracingIncludes: { "/api/**": ["./prompts/**"] },
};

export default nextConfig;
