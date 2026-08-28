/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      // Albion Online item render CDN — used later for item icons.
      { protocol: "https", hostname: "render.albiononline.com" },
    ],
  },
  experimental: {
    // Screenshots (≤10MB) + OC break videos (≤25MB). Route handlers don't
    // consult this value but server actions do — keep them aligned so a
    // future refactor to actions doesn't silently start rejecting uploads.
    serverActions: { bodySizeLimit: "30mb" },
  },
};

export default nextConfig;
