import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DESKTOP_DIR = path.join(ROOT, 'desktop');
const WWW_DIR = path.join(DESKTOP_DIR, 'www');

if (!fs.existsSync(DIST_DIR)) {
  console.error('dist/ not found — run "npm run build" first.');
  process.exit(1);
}

fs.rmSync(WWW_DIR, { recursive: true, force: true });
fs.mkdirSync(WWW_DIR, { recursive: true });

function copyFiltered(src, dest, rel = '') {
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
    // Skip chat attachment images & nested zip bundles to keep AirCast-PC.exe lightweight
    if (entryRel === 'assets/aistudio' || entryRel.startsWith('assets/aistudio/')) continue;
    if (entry.name.toLowerCase().endsWith('.zip')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyFiltered(srcPath, destPath, entryRel);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

copyFiltered(DIST_DIR, WWW_DIR);

const iconSrc = path.join(ROOT, 'public', 'pwa-512x512.png');
const iconDest = path.join(DESKTOP_DIR, 'icon.png');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, iconDest);
}

console.log('Prepared desktop/www/ and desktop/icon.png for Windows .exe build.');
