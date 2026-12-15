// Bundles the Remotion composition once into dist-remotion/, which the renderer serves.
import { bundle } from '@remotion/bundler';
import path from 'node:path';

const outDir = path.resolve('dist-remotion');
await bundle({ entryPoint: path.resolve('src/remotion/index.ts'), outDir, onProgress: () => {} });
console.log('bundled →', outDir);

// source maps are only for debugging and double the app size; the renderer still asks for them, so keep stubs
import fs from 'node:fs';
for (const f of fs.readdirSync(outDir)) if (f.endsWith('.map')) fs.writeFileSync(path.join(outDir, f), '{"version":3,"sources":[],"names":[],"mappings":""}');
