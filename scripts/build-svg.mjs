// Bundles the SVG exporter into one Node file (dist-svg/svg.mjs): no node_modules needed at run time.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/svg/cli.tsx'],
  outfile: 'dist-svg/svg.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  jsx: 'automatic',
  loader: { '.woff2': 'base64', '.json': 'json' },
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  minify: true,
  logLevel: 'error',
});
console.log('bundled → dist-svg/svg.mjs');
