import type { MetadataRoute } from "next";

// Para "Agregar a la pantalla de inicio" en Android: nombre, colores e íconos de la marca.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pistaklero",
    short_name: "Pistaklero",
    description: "Bolsa de empleo con perfil-portfolio, postulación en 1 clic y sistema anti-ghosting.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f7f4",
    theme_color: "#3d6b0a",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
  };
}
