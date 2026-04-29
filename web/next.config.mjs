/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  // /api/* is now handled by Next.js Route Handlers under web/app/api/
  // which call Vertex Agent Engine directly via google-auth-library — no
  // Flask middleman.
};

export default nextConfig;
