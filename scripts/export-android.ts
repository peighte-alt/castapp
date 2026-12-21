import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { buildAndroidProjectZip } from '../server/androidProject.ts';

async function main() {
  const outDir = path.resolve(process.cwd(), 'android-tv');
  const { buffer, config } = await buildAndroidProjectZip(
    {
      appName: process.env.ANDROID_APP_NAME || 'AirCast TV Offline',
      packageId: process.env.ANDROID_PACKAGE_ID || 'com.aircast.tv.offline',
      versionName: process.env.ANDROID_VERSION_NAME || '1.0.0',
      versionCode: Number(process.env.ANDROID_VERSION_CODE || 1),
      launchMode: 'offline_embedded',
      orientation: 'sensorLandscape',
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
