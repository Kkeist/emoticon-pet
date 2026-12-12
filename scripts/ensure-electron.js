const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const electronPkgDir = path.join(projectRoot, 'node_modules', 'electron');
const distDir = path.join(electronPkgDir, 'dist');
const exePath = path.join(distDir, 'electron.exe');

async function main() {
  if (fs.existsSync(exePath)) {
    return;
  }
  if (!fs.existsSync(electronPkgDir)) {
    console.error('Electron package not installed. Run npm install first.');
    process.exit(1);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(electronPkgDir, 'package.json'), 'utf8'));
  const { downloadArtifact } = require(path.join(projectRoot, 'node_modules', '@electron', 'get'));

  console.log(`Downloading/locating Electron v${pkg.version}...`);
  const zipPath = await downloadArtifact({
    version: pkg.version,
    artifactName: 'electron',
    platform: process.platform,
    arch: process.arch
  });

  console.log('Extracting Electron runtime...');
  fs.rmSync(distDir, { recursive: true, force: true });
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${distDir.replace(/'/g, "''")}' -Force`
    ],
    { stdio: 'inherit' }
  );

  if (!fs.existsSync(exePath)) {
    console.error('Failed to extract electron.exe');
    process.exit(1);
  }
  fs.writeFileSync(path.join(electronPkgDir, 'path.txt'), 'electron.exe', 'ascii');
  console.log('Electron runtime ready.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
