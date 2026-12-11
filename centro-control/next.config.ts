import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Nombres anteriores de rutas, para que enlaces y clientes viejos sigan funcionando.
  async redirects() {
    return [{ source: "/admin/empresas", destination: "/admin/bodegas", permanent: true }];
  },
  async rewrites() {
    return [{ source: "/api/v1/registro-empresa", destination: "/api/v1/registro-bodega" }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
