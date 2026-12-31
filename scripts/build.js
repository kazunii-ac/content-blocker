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

function rmrf(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const srcPath = path.join(from, entry.name);
    const destPath = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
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

function main() {
  const rules = loadRules();
  rmrf(DIST);
  copyDir(SRC, DIST);
  writeIcons(path.join(DIST, 'icons'));
  writeIcons(path.join(SRC, 'icons'));
  const banner =
    'globalThis.CB_RULES = ' + JSON.stringify(rules) + ';\n';
  fs.writeFileSync(path.join(DIST, 'data', 'rules-data.js'), banner);
  fs.writeFileSync(path.join(SRC, 'data', 'rules-data.js'), banner);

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
