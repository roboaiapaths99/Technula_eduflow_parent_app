/**
 * Patches @expo/metro-file-map to handle Windows OneDrive reparse-point files
 * where fs.promises.readlink throws EINVAL instead of treating them as regular files.
 */
const fs = require('fs');
const path = require('path');

const targetFile = path.join(
  __dirname,
  '..',
  'node_modules',
  '@expo',
  'metro-file-map',
  'build',
  'index.js'
);

if (!fs.existsSync(targetFile)) {
  process.exit(0);
}

let content = fs.readFileSync(targetFile, 'utf8');
const marker = "/* ONEDRIVE_EINVAL_PATCH */";
if (content.includes(marker)) {
  console.log('[fix-onedrive-metro] Patch already applied.');
  process.exit(0);
}

const needle = `            if ([
                'ENOENT',
                'EACCESS'
            ].includes(error.code ?? '')) {`;

const replacement = `            ${marker}
            if ((error.code ?? '') === 'EINVAL') {
                const fd = changedFiles.get(normalFilePath);
                if (fd) {
                    fd[_constants.default.SYMLINK] = 0;
                }
            } else if ([
                'ENOENT',
                'EACCESS'
            ].includes(error.code ?? '')) {`;

if (!content.includes(needle)) {
  console.warn('[fix-onedrive-metro] Target pattern not found in @expo/metro-file-map/build/index.js');
  process.exit(0);
}

content = content.replace(needle, replacement);
fs.writeFileSync(targetFile, content, 'utf8');
console.log('[fix-onedrive-metro] Successfully patched @expo/metro-file-map for OneDrive EINVAL.');
