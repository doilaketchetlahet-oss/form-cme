import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Compress responses
  compress: true,

  // Optimize images
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },

  // Keep sharp native binaries external to the server bundle
  serverExternalPackages: ["sharp", "nodemailer", "@vladmandic/human"],

  // sharp loads its linux binaries via dynamic require, which file tracing
  // cannot follow. Include them (and the overlay fonts) in the lambdas that
  // compose invitation images or optimize uploaded event landing assets.
  outputFileTracingIncludes: {
    "/api/admin/events/[id]/landing/assets": ["./node_modules/@img/**"],
    "/api/admin/prize-draw/asset": ["./node_modules/@img/**"],
    "/api/qr": ["./node_modules/@img/**", "./public/logo_qr.png"],
    "/api/send-checkin-email": ["./node_modules/@img/**", "./public/fonts/**", "./public/logo_qr.png"],
    "/api/payos/webhook": ["./node_modules/@img/**", "./public/fonts/**", "./public/logo_qr.png"],
    "/api/vnpay/ipn": ["./node_modules/@img/**", "./public/fonts/**", "./public/logo_qr.png"],
    "/api/vnpay/status": ["./node_modules/@img/**", "./public/fonts/**", "./public/logo_qr.png"],
    "/api/admin/forms/[id]/email/test": ["./node_modules/@img/**", "./public/fonts/**", "./public/logo_qr.png"],
    "/api/admin/mail-merge": ["./node_modules/@img/**", "./public/fonts/**"],
    "/api/cron/email-campaigns": ["./node_modules/@img/**", "./public/fonts/**", "./public/logo_qr.png"],
    // Static EventPlay bundle served by the auth-gated studio route.
    "/studio/[[...slug]]": ["./studio/**"],
  },

  // Experimental: optimize package imports (tree-shake heavy libs)
  experimental: {
    optimizePackageImports: [
      "framer-motion",
      "lucide-react",
      "recharts",
      "@supabase/supabase-js",
    ],
  },
};

export default nextConfig;
