import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://apis.google.com https://accounts.google.com https://*.gstatic.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://res.cloudinary.com https://lh3.googleusercontent.com https://*.gstatic.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.web.app https://*.cloudfunctions.net https://api.cloudinary.com https://res.cloudinary.com https://accounts.google.com https://challenges.cloudflare.com wss://*.firebaseio.com wss://*.googleapis.com",
  "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://*.web.app https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
];

const nextConfig: NextConfig = {
  devIndicators: false,
  compress: true,
  serverExternalPackages: ["firebase-admin", "cloudinary", "nodemailer"],
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    const privateNoStore = [
      { key: "Cache-Control", value: "private, no-store, max-age=0" },
    ];
    return [
      {
        source: "/(.*)",
        headers: SECURITY_HEADERS,
      },
      {
        source: "/logo-mark.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/icon.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/api/public/showcase",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
          },
        ],
      },
      { source: "/api/admin/:path*", headers: privateNoStore },
      { source: "/api/auth/:path*", headers: privateNoStore },
      { source: "/api/leads/:path*", headers: privateNoStore },
      { source: "/api/orders", headers: privateNoStore },
      { source: "/api/orders/:path*", headers: privateNoStore },
      { source: "/api/deliverables/:path*", headers: privateNoStore },
      { source: "/api/messages/:path*", headers: privateNoStore },
      { source: "/api/cloudinary/:path*", headers: privateNoStore },
      { source: "/api/cron/:path*", headers: privateNoStore },
      { source: "/api/upload/:path*", headers: privateNoStore },
      { source: "/api/setup/:path*", headers: privateNoStore },
      { source: "/api/public/chat", headers: privateNoStore },
      { source: "/api/feedback/:path*", headers: privateNoStore },
      { source: "/api/telemetry/:path*", headers: privateNoStore },
      { source: "/api/health/:path*", headers: privateNoStore },
    ];
  },
};

export default nextConfig;
