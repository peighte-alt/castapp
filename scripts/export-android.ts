import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { buildAndroidProjectZip } from '../server/androidProject.ts';

function readDesktopVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'desktop', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    const raw = String(pkg.version || '1.0.0').trim().replace(/^v/i, '');
    return raw.replace(/[^0-9A-Za-z._-]/g, '') || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function computeVersionCode(version: string): number {
  const m = version.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return 1;
  return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
}

async function main() {
  const outDir = path.resolve(process.cwd(), 'android-tv');
  const resolvedVersion = (
    process.env.ANDROID_VERSION_NAME || readDesktopVersion()
  )
    .trim()
    .replace(/^v/i, '')
    .replace(/[^0-9A-Za-z._-]/g, '') || '1.0.0';
  const envCode = Number(process.env.ANDROID_VERSION_CODE || 0);
  const resolvedVersionCode =
    Number.isFinite(envCode) && envCode > 0 ? Math.floor(envCode) : computeVersionCode(resolvedVersion);

  const { buffer, config } = await buildAndroidProjectZip(
    {
      appName: process.env.ANDROID_APP_NAME || 'AirCast TV Offline',
      packageId: process.env.ANDROID_PACKAGE_ID || 'com.aircast.tv.offline',
      versionName: resolvedVersion,
      versionCode: resolvedVersionCode,
      launchMode: 'offline_embedded',
      orientation: 'fullSensor',
      keepScreenOn: true,
      allowCleartextLan: true,
      defaultReceiverMode: true,
    },
    process.cwd()
  );

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const zip = await JSZip.loadAsync(buffer);
  for (const [entryPath, entry] of Object.entries(zip.files)) {
    const dest = path.join(outDir, entryPath);
    if (entry.dir) {
      fs.mkdirSync(dest, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const content = await entry.async('nodebuffer');
      fs.writeFileSync(dest, content);
    }
  }

  console.log(`Exported Android TV project (${config.packageId} v${config.versionName}) to ${outDir}`);
}

main().catch((err) => {
  console.error('Failed to export Android TV project:', err);
  process.exit(1);
});
