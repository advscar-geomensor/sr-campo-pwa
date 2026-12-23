import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: "prompt",
      includeAssets: ["assets/icon-app.svg", "assets/logo-samuel-reis.svg"],
      manifest: {
        name: "SR-CAMPO | SAMUEL REIS — Geomensura & Topografia",
        short_name: "SR-CAMPO",
        description:
          "PWA de campo para geomensura, KML/KMZ/GeoJSON/GPX/DXF, fusos UTM SIRGAS 2000 e mapas offline.",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "any",
        background_color: "#081624",
        theme_color: "#132B43",
        lang: "pt-BR",
        icons: [
          {
            src: "./assets/icon-app.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
        file_handlers: [
          {
            action: "./",
            accept: {
              "application/vnd.google-earth.kml+xml": [".kml"],
              "application/vnd.google-earth.kmz": [".kmz"],
              "application/geo+json": [".geojson"],
              "application/gpx+xml": [".gpx"],
              "text/csv": [".csv", ".txt"],
            },
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,json,webmanifest}"],
        navigateFallback: "index.html",
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/api/geo/") ||
              url.hostname.includes("arcgisonline.com") ||
              url.hostname.includes("opentopomap.org") ||
              url.hostname.includes("openstreetmap.org"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url }) =>
              url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com",
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "sr-campo-fonts-v2",
              expiration: { maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
});
