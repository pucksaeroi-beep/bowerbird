// Copy the built Bowerbird.app into /Applications (run `npm run dist` first).
import { cpSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const src = 'src-tauri/target/release/bundle/macos/Bowerbird.app';
if (!existsSync(src)) { console.error('Build first: npm run dist'); process.exit(1); }
try { execFileSync('osascript', ['-e', 'quit app "Bowerbird"']); } catch {}
rmSync('/Applications/Bowerbird.app', { recursive: true, force: true });
cpSync(src, '/Applications/Bowerbird.app', { recursive: true, verbatimSymlinks: true });
console.log('Installed /Applications/Bowerbird.app');
