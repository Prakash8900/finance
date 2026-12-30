/**
 * Configures the generated Capacitor Android project (idempotent).
 * Adds native permissions for Biometric Lock, Scheduled EMI Alarms,
 * Notifications, and Vibration, plus sets release versionCode / versionName.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const GRADLE_PATH = path.join(ROOT, 'android', 'app', 'build.gradle');
const VERSION_PATH = path.join(ROOT, 'version.json');

const REQUIRED_PERMISSIONS = [
    'android.permission.USE_BIOMETRIC',
    'android.permission.USE_FINGERPRINT',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.VIBRATE'
];

function patchManifest() {
    if (!fs.existsSync(MANIFEST_PATH)) {
        throw new Error(`AndroidManifest.xml not found at ${MANIFEST_PATH}`);
    }
    let xml = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const missing = REQUIRED_PERMISSIONS.filter(p => !xml.includes(`"${p}"`));
    if (missing.length > 0) {
        const block = missing.map(p => `    <uses-permission android:name="${p}" />`).join('\n');
        xml = xml.replace('</manifest>', `${block}\n</manifest>`);
    }
    // Ensure app uses allowBackup="false" for financial data privacy
    if (!xml.includes('android:allowBackup=')) {
        xml = xml.replace('<application', '<application android:allowBackup="false"');
    }
    // Disable Android 13/14+ predictive back override so Capacitor backButton works reliably
    if (!xml.includes('android:enableOnBackInvokedCallback=')) {
        xml = xml.replace('<application', '<application android:enableOnBackInvokedCallback="false"');
    }
    fs.writeFileSync(MANIFEST_PATH, xml, 'utf8');
    console.log(`AndroidManifest.xml updated (+${missing.length} permissions, back-invoked disabled).`);
}

function patchGradle() {
    if (!fs.existsSync(GRADLE_PATH)) {
        throw new Error(`build.gradle not found at ${GRADLE_PATH}`);
    }
    let verName = '2.4';
    if (fs.existsSync(VERSION_PATH)) {
        try {
            const v = JSON.parse(fs.readFileSync(VERSION_PATH, 'utf8'));
            if (v.version) verName = String(v.version);
        } catch (_e) {}
    }
    const verCode = process.env.BUILD_VERSION_CODE || '24';

    let gradle = fs.readFileSync(GRADLE_PATH, 'utf8');
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${verCode}`);
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${verName}"`);
    fs.writeFileSync(GRADLE_PATH, gradle, 'utf8');
    console.log(`build.gradle updated: versionCode=${verCode}, versionName="${verName}".`);
}

function main() {
    patchManifest();
    patchGradle();
}

main();
