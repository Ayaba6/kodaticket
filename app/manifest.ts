import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Kodaticket", short_name: "Kodaticket", lang: "fr", start_url: "/", scope: "/", display: "standalone",
    description: "Votre ticket de car, sans faire la queue.", categories: ["travel"],
    background_color: "#fff7dc", theme_color: "#b3161d",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Mes tickets", url: "/mes-tickets" }, { name: "Espace pro", url: "/espace" }],
  };
}
