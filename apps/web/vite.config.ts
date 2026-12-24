import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const basePath = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Pakistan CF-I–IV & CMU Governance Workbench',
        short_name: 'CF-SOE Workbench',
        description:
          'Zero-API, offline-first workbench for Ministry of Finance Corporate Finance Wing & CMU.',
        theme_color: '#0b3d2e',
        background_color: '#f8faf9',
        display: 'standalone',
        start_url: basePath,
        scope: basePath,
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,json,svg,png,ico,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-charts': ['recharts'],
          'vendor-docs': ['docx', 'mammoth'],
          'vendor-sheets': ['xlsx'],
          'vendor-pdf': ['pdfjs-dist'],
        },
      },
    },
  },
});
