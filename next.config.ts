import type { NextConfig } from "next";
const config: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  async headers() {
    const base = (imgSrc: string) => [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Content-Security-Policy",
        value: `default-src 'self'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src ${imgSrc}; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://checkout.stripe.com`,
      },
    ];
    return [
      // Site public : inchangé.
      { source: "/((?!admin).*)", headers: base("'self' data:") },
      // Administration : les e-mails reçus peuvent afficher des images
      // distantes, uniquement à la demande, dans une iframe sandbox sans scripts.
      { source: "/admin", headers: base("'self' data: blob: https:") },
      { source: "/admin/:path*", headers: base("'self' data: blob: https:") },
      { source: "/admin-app/:path*", headers: base("'self' data:") },
      {
        source: "/admin-app/sw.js",
        headers: [
          { key: "Service-Worker-Allowed", value: "/admin" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
    ];
  },
};
export default config;
