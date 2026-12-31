#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { createPng, iconPaint } = require('./png');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const CONVERTED = path.join(ROOT, 'data', 'converted-rules.json');
const DEMO_ONLY = process.argv.includes('--demo-only');

const RUNTIME_FILES = [
  'manifest.json',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'content.js',
  'lib/ns.js',
  'lib/domains.js',
  'lib/geometry.js',
  'lib/select-rules.js',
  'lib/state.js',
  'lib/theme.js',
  'lib/detect.js',
  'lib/overlay.js',
];

function rmrf(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function copyRuntimeFiles() {
  for (const relative of RUNTIME_FILES) {
    const from = path.join(SRC, relative);
    const to = path.join(DIST, relative);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

function writeIcons(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const size of [16, 48, 128]) {
    fs.writeFileSync(path.join(dir, 'icon' + size + '.png'), createPng(size, iconPaint));
  }
}

function loadRules() {
  if (fs.existsSync(CONVERTED)) {
    const parsed = JSON.parse(fs.readFileSync(CONVERTED, 'utf8'));
    if (parsed && Array.isArray(parsed.rules) && parsed.rules.length > 0) {
      parsed.meta = parsed.meta || {};
      parsed.meta.demoOnly = false;
      return parsed;
    }
  }
  if (DEMO_ONLY) {
    return {
      version: 1,
      fallback: [
        'ins.adsbygoogle',
        'iframe[id^="google_ads_iframe_"]',
        '[id^="div-gpt-ad-"]',
        'a[href^="https://apm.yahoo.co.jp/rd?ep="]',
        'a[href^="http://apm.yahoo.co.jp/rd?ep="]',
        'iframe[id^="yads_"]',
        'iframe[id^="yads-"]',
        'iframe#GDN_ad_frame',
      ],
      rules: [
        { selector: '.sponsor-box', include: [], exclude: [] },
        { selector: '.cb-demo-ad', include: [], exclude: [] },
      ],
      exceptions: [],
      meta: {
        demoOnly: true,
        source: 'builtin-demo',
        fetchedAt: new Date().toISOString(),
        adopted: 2,
        note: '自作データのみのデモビルドです。通常版ではありません。',
      },
    };
  }
  throw new Error(
    '変換済みフィルタがありません。先に npm run filters を実行するか、npm run build -- --demo-only を指定してください。'
  );
}

function writeRulesData(rules) {
  const banner =
    '// Static ad-candidate selector data bundled with the extension.\n' +
    '// Used only to identify regions that should remain fully visible.\n' +
    'globalThis.CB_RULES = ' +
    JSON.stringify(rules) +
    ';\n';
  fs.mkdirSync(path.join(DIST, 'data'), { recursive: true });
  fs.mkdirSync(path.join(SRC, 'data'), { recursive: true });
  fs.writeFileSync(path.join(DIST, 'data', 'rules-data.js'), banner);
  fs.writeFileSync(path.join(SRC, 'data', 'rules-data.js'), banner);
}

function main() {
  const rules = loadRules();
  rmrf(DIST);
  copyRuntimeFiles();
  writeIcons(path.join(DIST, 'icons'));
  writeIcons(path.join(SRC, 'icons'));
  writeRulesData(rules);

  const licenseSrc = path.join(ROOT, 'LICENSE');
  const noticeSrc = path.join(ROOT, 'NOTICE');
  if (fs.existsSync(licenseSrc)) fs.copyFileSync(licenseSrc, path.join(DIST, 'LICENSE'));
  if (fs.existsSync(noticeSrc)) fs.copyFileSync(noticeSrc, path.join(DIST, 'NOTICE'));

  if (rules.meta && rules.meta.demoOnly) {
    fs.writeFileSync(
      path.join(DIST, 'DEMO_ONLY.txt'),
      'このビルドは自作データのみのデモ版です。AdGuard リストを使った通常版ではありません。\n'
    );
    console.log('デモ専用ビルドを作成しました（通常版ではありません）');
  } else {
    console.log('通常ビルドを作成しました');
    console.log('採用ルール:', rules.rules.length, '例外:', (rules.exceptions || []).length);
  }
  console.log('出力先:', DIST);
}

try {
  main();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
