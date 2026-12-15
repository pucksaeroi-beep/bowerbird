// Builds the one-file player that exported HTML pages embed (fonts inlined as data URIs).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'dist-player',
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    lib: { entry: 'src/player/embed.tsx', name: 'BowerbirdPlayer', formats: ['iife'], fileName: () => 'player.js' },
  },
});
