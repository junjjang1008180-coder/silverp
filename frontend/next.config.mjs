const api = process.env.ONGIL_API_ORIGIN || "http://127.0.0.1:8787";
export default {
  devIndicators: false,
  allowedDevOrigins: ["*.e2b.app", "*.baze.cloud", "localhost", "127.0.0.1"],
  async rewrites() {
    return [
      "/docs",
      "/health",
      "/openapi.json",
      "/swagger/:path*",
      "/api/:path*",
    ].map((source) => ({ source, destination: api + source }));
  },
};
