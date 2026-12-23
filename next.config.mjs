/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  // Dit au navigateur si le paiement simulé est ouvert. Le serveur revérifie toujours.
  env: { NEXT_PUBLIC_PAYMENT_OPEN: process.env.PAYMENT_MODE === "simulation" ? "1" : "" },
  async headers() {
    return [{
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "geolocation=(self), camera=(self), microphone=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    }];
  },
};
