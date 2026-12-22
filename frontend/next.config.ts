import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const isProd = process.env.NODE_ENV === "production";

// The address of the API (only its origin): the browser may talk to it, and
// to nobody else
const apiOrigin = (() => {
  try {
    return new URL(
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api"
    ).origin;
  } catch {
    return "";
  }
})();

// Content-Security-Policy: the browser refuses to load or run anything that is
// not listed here, so a script injected into a page cannot load code from, or
// send data to, another website.
// - script 'unsafe-inline': Next.js writes small inline scripts into every page.
//   (Removing it needs a nonce on every request, which would stop pages from being
//   cached. 'unsafe-eval' is only added for `next dev`.)
// - form-action 'self': a form can only post to this site. When the SATIM payment
//   is added, redirect with window.location (not a form post) or add its address here.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  // Product videos (played from Cloudinary)
  "media-src 'self' blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  // api.cloudinary.com: the browser sends photos and videos straight to Cloudinary
  `connect-src 'self' ${apiOrigin} https://api.cloudinary.com${
    isProd ? "" : " ws: wss:"
  }`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Forbids showing the site inside someone else's page (clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // HTTPS only (one year). Ignored by browsers on http://localhost
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000",
  },
];

const nextConfig: NextConfig = {
  // Do not announce "X-Powered-By: Next.js"
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  images: {
    // Cloudinary resizes and compresses the pictures itself (lib/image-loader.ts):
    // the website server and Vercel's paid image optimizer are not used
    loader: "custom",
    loaderFile: "./lib/image-loader.ts",
    // Fewer sizes = fewer copies of each picture for Cloudinary to build and keep
    deviceSizes: [360, 640, 828, 1080, 1440, 1920],
    imageSizes: [64, 128, 256, 384],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
