import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "온길",
    short_name: "온길",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#007e70",
    icons: [{ src: "/apple-icon.png", sizes: "512x512", type: "image/png" }],
  };
}
