#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { parseFilterText, compileRules } = require('../src/lib/parse-filter');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.CB_DATA_DIR
  ? path.resolve(process.env.CB_DATA_DIR)
  : path.join(ROOT, 'data');
const OUT_FILE = path.join(DATA_DIR, 'converted-rules.json');
const META_FILE = path.join(DATA_DIR, 'filter-meta.json');
const RAW_FILE = path.join(DATA_DIR, 'filter_7_Japanese.txt');
const SOURCE_URL =
  'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry/master/filters/filter_7_Japanese/filter.txt';

function parseArgs(argv) {
  const args = { file: null, url: SOURCE_URL };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--file' && argv[i + 1]) {
      args.file = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--url' && argv[i + 1]) {
      args.url = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function looksLikeHtml(text, contentType) {
  const type = String(contentType || '').toLowerCase();
  if (type.includes('text/html')) return true;
  const head = String(text || '').slice(0, 200).trim().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

function existingIsValid() {
  try {
    const parsed = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    return parsed && Array.isArray(parsed.rules) && parsed.rules.length > 0;
  } catch (err) {
    return false;
  }
}

function writeOutputs(rawText, sourceLabel, extraMeta) {
  const parsed = parseFilterText(rawText);
  if (!parsed.stats.adopted) {
    throw new Error('採用件数が 0 のため、既存データを維持します');
  }
  const fetchedAt = new Date().toISOString();
  const compiled = compileRules(parsed, {
    meta: {
      source: sourceLabel,
      fetchedAt,
      sha256: sha256(rawText),
      adopted: parsed.stats.adopted,
      adoptedCosmetic: parsed.stats.adoptedCosmetic,
      adoptedException: parsed.stats.adoptedException,
      excluded: parsed.stats.excluded,
      totalLines: parsed.stats.totalLines,
      ...extraMeta,
    },
  });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = OUT_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(compiled, null, 2));
  fs.renameSync(tmp, OUT_FILE);
  fs.writeFileSync(RAW_FILE, rawText);
  fs.writeFileSync(META_FILE, JSON.stringify(compiled.meta, null, 2));
  return compiled;
}

async function readSource(args) {
  if (args.file) {
    const filePath = path.resolve(args.file);
    const rawText = fs.readFileSync(filePath, 'utf8');
    if (looksLikeHtml(rawText, '')) {
      throw new Error('指定ファイルが HTML のため変換できません');
    }
    return { rawText, sourceLabel: filePath, extraMeta: { mode: 'file' } };
  }
  const response = await fetch(args.url, {
    redirect: 'follow',
    headers: { Accept: 'text/plain,*/*' },
  });
  if (!response.ok) {
    throw new Error('HTTP エラー: ' + response.status);
  }
  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();
  if (looksLikeHtml(rawText, contentType)) {
    throw new Error('HTML 応答のため変換できません');
  }
  return {
    rawText,
    sourceLabel: args.url,
    extraMeta: { mode: 'network', contentType },
  };
}

async function main() {
  const args = parseArgs(process.argv);
  try {
    const source = await readSource(args);
    const compiled = writeOutputs(source.rawText, source.sourceLabel, source.extraMeta);
    console.log('フィルタを変換しました');
    console.log('取得元:', compiled.meta.source);
    console.log('取得日時:', compiled.meta.fetchedAt);
    console.log('SHA-256:', compiled.meta.sha256);
    console.log('採用:', compiled.meta.adopted);
    console.log('  要素候補:', compiled.meta.adoptedCosmetic);
    console.log('  例外:', compiled.meta.adoptedException);
    console.log('除外:', JSON.stringify(compiled.meta.excluded));
  } catch (err) {
    console.error('フィルタ取得または変換に失敗しました:', err.message);
    if (existingIsValid()) {
      console.error('有効な既存データを維持します:', OUT_FILE);
      process.exitCode = 0;
      return;
    }
    console.error('有効な既存データがありません。自作データのみで試す場合は npm run build -- --demo-only を使ってください。');
    process.exitCode = 1;
  }
}

main();
