/** One HTML file that opens from disk, for a computer with no internet. See scripts/inline-offline.mjs. */
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      './pdfWorkerSetup': fileURLToPath(new URL('./src/lib/pdfWorkerSetup.offline.ts', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist-offline',
    sourcemap: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 10_000,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
