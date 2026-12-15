import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: 'src/app',
  base: './',
  publicDir: false,
  build: { outDir: '../../dist', emptyOutDir: true, target: 'chrome120', chunkSizeWarningLimit: 4000 },
  server: { port: 5186, strictPort: true },
});
