#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const manifestPath = path.join(DIST, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  console.error('dist/manifest.json がありません。先に npm run build を実行してください。');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const zipName = 'contents-blocker-' + manifest.version + '.zip';
const zipPath = path.join(ROOT, zipName);

if (fs.existsSync(path.join(DIST, 'DEMO_ONLY.txt'))) {
  console.error('デモ専用ビルドは配布用 ZIP にできません。通常ビルドを作成してください。');
  process.exit(1);
}

if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

const result = spawnSync('zip', ['-r', zipPath, '.'], {
  cwd: DIST,
  stdio: 'inherit',
});

if (result.status !== 0) {
  console.error('ZIP の作成に失敗しました。');
  process.exit(result.status || 1);
}

console.log('配布用 ZIP:', zipPath);
