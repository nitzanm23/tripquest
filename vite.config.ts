/**
 * TripQuest: Vite config.
 *
 * Build settings and the PWA: manifest, icons, and the precached app shell. DEPLOY_BASE sets the
 * base path, such as /tripquest/ on GitHub Pages.
 */

import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: process.env.DEPLOY_BASE || "/",
  plugins: [
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: [
        "favicon.svg",
        "favicon.ico",
        "apple-touch-icon.png",
        "brand/*.svg",
        "destinations/*.webp",
      ],
      manifest: {
        id: "./",
        name: "TripQuest - Your travel workspace",
        short_name: "TripQuest",
        description:
          "Make room for adventure. Your itinerary, budget, packing list and forecast in one thoughtful workspace.",
        theme_color: "#2563eb",
        background_color: "#f6f8fc",
        display: "standalone",
        start_url: "./",
        scope: "./",
        icons: [
          {
            src: "web-app-manifest-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "web-app-manifest-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "web-app-manifest-maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2,ico}"],
        // Only the Latin font files are needed offline. Other scripts fall back to system fonts
        globIgnores: [
          "**/*-{cyrillic,cyrillic-ext,greek,latin-ext,vietnamese}-*.woff2",
        ],
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        navigateFallback: "index.html",
        // Files opened directly, such as sitemap.xml, come from the server, not the app shell
        navigateFallbackDenylist: [/\/[^/?]+\.[^/?]+$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: { target: "es2022", sourcemap: false },
  // Vitest reads this file too. App tests opt into a simulated browser per file
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    restoreMocks: true,
  },
});
