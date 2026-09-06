import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Closer",
    short_name: "Closer",
    description: "Private family moments",
    start_url: "/home",
    display: "standalone",
    background_color: "#F7F1E8",
    theme_color: "#2F6B4F",
  };
}
