/** Builds the signed app for phones: release/ClinicMate.apk */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const android = join(import.meta.dirname, '..', 'android');
if (!existsSync(join(android, 'signing.properties'))) {
  console.error('android/signing.properties is missing. Without the signing key, the app can’t be updated on phones: see README.md.');
  process.exit(1);
}
const windows = process.platform === 'win32';
const built = spawnSync(windows ? '.\\gradlew.bat' : './gradlew', [':app:assembleRelease', '--console=plain'], { cwd: android, stdio: 'inherit', shell: windows });
if (built.status !== 0) process.exit(built.status ?? 1);

const release = join(android, '..', 'release');
mkdirSync(release, { recursive: true });
copyFileSync(join(android, 'app/build/outputs/apk/release/app-release.apk'), join(release, 'ClinicMate.apk'));
console.log('\nReady: release/ClinicMate.apk');
