import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kodaticket", short_name: "Kodaticket", lang: "fr", start_url: "/", display: "standalone",
    background_color: "#f4f6f1", theme_color: "#0d4f3c",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
