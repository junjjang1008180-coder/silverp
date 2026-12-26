import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "로디로드",
    short_name: "로디로드",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#007e70",
    icons: [{ src: "/apple-icon.png", sizes: "512x512", type: "image/png" }],
  };
}
